// Telas do diário de oração: o painel ao lado da sessão diária e dos motivos, e o caderno com todas as orações.
import { JOURNAL_KEY, JOURNAL_SIDE_KEY, TITLE_MAX, TEXT_MAX, createJournal, entryLabel, isBlankEntry, searchEntries } from './prayer-journal.js';
import { createEmbeddedHandwritingPad, normalizeHandwritingData } from './handwriting-notes.js';
import { DOCK_ICONS, askPanelSide, oppositeSide } from './panel-side.js';
import { mergeText, setFieldKeepingCaret } from './share-merge.js';
import { dayKey } from './prayer.js';
import { addTextSize, textSizeBar } from './text-size.js';
import { plainMarkdown } from './markdown-field.js';

const svg = (body, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const JOURNAL_ICON = svg('<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M8 3v18M11.5 8H16M11.5 12H16"/>');
const ICONS = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'), close: svg('<path d="M18 6 6 18M6 6l12 12"/>', 14),
  prev: svg('<path d="m15 18-6-6 6-6"/>'), next: svg('<path d="m9 18 6-6-6-6"/>'),
  trash: svg('<path d="M5 7h14M9 7V4h6v3m-8 0 1 13h8l1-13"/>'),
  expand: svg('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>'), shrink: svg('<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>'),
  book: JOURNAL_ICON, pen: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/>', 14)
};
// A folha tem sempre esta largura; em telas menores ela aparece reduzida, sem cortar o que foi escrito.
const PAGE_WIDTH = 680;
const OPEN_KEY = 'teleios-prayer-journal-open', MODE_KEY = 'teleios-prayer-journal-mode';
const recall = key => { try { return localStorage.getItem(key); } catch { return null; } };
const remember = (key, value) => { try { localStorage.setItem(key, value); } catch { /* Sem espaço, a escolha só vale agora. */ } };
const formatDay = (day, options) => new Intl.DateTimeFormat('pt-BR', options).format(new Date(`${day}T12:00:00`));
const longDay = day => formatDay(day, { weekday: 'long', day: 'numeric', month: 'long', ...(day.slice(0, 4) === dayKey().slice(0, 4) ? {} : { year: 'numeric' }) });
const saveError = error => error?.name === 'QuotaExceededError' ? 'Não há espaço neste navegador para salvar.' : 'Não foi possível salvar.';

export function createPrayerJournal({ escapeHtml, confirmDialog, showToast, isReadOnly = () => false, ink, onPanelChange = () => {}, onOpenBook = () => {}, onPageChange = () => {} }) {
  const journal = createJournal(), esc = value => escapeHtml(String(value ?? ''));
  let panel = null, book = null, panelOpen = recall(OPEN_KEY) === '1', panelShown = false, bookShown = false;
  let query = '', month = dayKey().slice(0, 7), reading = false;
  const todayEntry = () => journal.entries().find(entry => entry.date === dayKey()) || null;

  /** Uma entrada aberta para ler e escrever, digitada ou à mão. É usada no painel e no caderno. */
  function createEditor({ onSaved = () => {}, onGone = () => {} } = {}) {
    const element = document.createElement('article');
    element.className = 'pj-entry';
    element.innerHTML = `
      <div class="pj-entry-head"><div><h2 class="pj-date"></h2><span class="pj-status" role="status"></span></div>
        <div class="bs-field-mode-switch pj-modes" role="group" aria-label="Como escrever"><button type="button" data-pj-mode="text">Digitar</button><button type="button" data-pj-mode="ink">Manuscrito</button></div></div>
      <input class="pj-title" maxlength="${TITLE_MAX}" autocomplete="off" placeholder="Título (opcional)" aria-label="Título da oração">
      <textarea data-markdown class="pj-text" rows="6" maxlength="${TEXT_MAX}" aria-label="Oração" placeholder="Escreva a sua oração…"></textarea>
      <div class="pj-ink" hidden></div>`;
    const title = element.querySelector('.pj-title'), text = element.querySelector('.pj-text'), box = element.querySelector('.pj-ink'), status = element.querySelector('.pj-status');
    let id = '', date = dayKey(), known = { title: '', text: '' }, mode = 'text', pad = null, sheet = null, timer = 0, typed = false, turn = 0, statusTimer = 0;

    const say = (message, keep = false) => { clearTimeout(statusTimer); status.textContent = message; if (!keep) statusTimer = setTimeout(() => { status.textContent = ''; }, 2500); };
    // A folha cresce com o texto; quem rola é a página em volta.
    const grow = () => { if (!text.offsetParent) return; const scroller = element.closest('.pj-panel-body, .prayer-screen'), top = scroller?.scrollTop; text.style.height = 'auto'; text.style.height = `${text.scrollHeight + 2}px`; if (scroller) scroller.scrollTop = top; };
    const paintModes = entry => {
      const filled = { text: Boolean(text.value.trim()), ink: Boolean(entry?.strokes) };
      for (const button of element.querySelectorAll('[data-pj-mode]')) { const active = button.dataset.pjMode === mode; button.classList.toggle('is-active', active); button.classList.toggle('has-content', filled[button.dataset.pjMode]); button.setAttribute('aria-pressed', String(active)); }
    };
    const store = patch => {
      try {
        const fresh = !id || !journal.get(id), entry = journal.save(id, { ...patch, ...(fresh ? { date } : {}) });
        id = entry.id;
        say('Salvo');
        onSaved(entry);
        return entry;
      } catch (error) { say(saveError(error), true); return null; }
    };
    /** Grava o que foi digitado, junto com o que outro aparelho tenha mudado no mesmo texto. */
    function flushText() {
      clearTimeout(timer);
      if (!typed) return;
      const now = id && journal.get(id), mine = { title: title.value, text: text.value };
      if (!id && !mine.title.trim() && !mine.text.trim()) { typed = false; return; }
      const patch = now ? { title: mergeText(known.title, mine.title, now.title), text: mergeText(known.text, mine.text, now.text) } : mine;
      const entry = store(patch);
      if (!entry) return;
      typed = false;
      show(entry);
    }
    const flush = () => { flushText(); pad?.flush(); };
    function show(entry) {
      known = { title: entry?.title || '', text: entry?.text || '' };
      if (title.value !== known.title) setFieldKeepingCaret(title, known.title);
      if (text.value !== known.text) { setFieldKeepingCaret(text, known.text); grow(); }
      paintModes(entry);
    }
    function saveInk(data) {
      if (isReadOnly()) { say('Conecte-se à internet para alterar o seu caderno.', true); return; }
      const next = normalizeHandwritingData(data), rev = ink.newRev();
      if (!id && !next.strokes.length) return;
      sheet = next;
      const entry = store({ strokes: next.strokes.length, inkAt: rev });
      if (!entry) return;
      paintModes(entry);
      ink.save(entry.id, next, rev).catch(error => say(saveError(error), true));
    }
    function closePad() { pad?.destroy(); pad = null; box.innerHTML = ''; }
    async function openPad() {
      closePad();
      const mine = ++turn, entry = id && journal.get(id), found = entry ? await ink.load(id).catch(() => ({ data: null, ready: false })) : { data: null, ready: true };
      if (mine !== turn || mode !== 'ink') return;
      if (!found.ready) void ink.sync();
      if (!found.data && !found.ready) {
        box.innerHTML = `<p class="pj-wait">${navigator.onLine === false ? 'Este manuscrito ainda não foi baixado neste aparelho. Ele aparece quando a internet voltar.' : 'Baixando o manuscrito…'}</p>`;
        return;
      }
      sheet = found.data || undefined;
      pad = createEmbeddedHandwritingPad({
        handwritingKey: `prayer:${id || 'nova'}:${mine}`, title: `Oração de ${formatDay(date, { dateStyle: 'medium' })}`, value: sheet, read: () => sheet, pageWidth: PAGE_WIDTH, minHeight: 640,
        emptyText: 'Escreva a sua oração com a S Pen ou o mouse.', onSave: saveInk,
        confirmClear: onConfirm => confirmDialog({ title: 'Limpar o manuscrito?', message: 'Os traços desta oração serão removidos. O título e o texto digitado continuam.', confirmLabel: 'Limpar', onConfirm })
      });
      box.append(pad.element);
      pad.resize();
    }
    function setMode(next) {
      if (mode === 'ink' && next !== 'ink') { pad?.flush(); turn++; closePad(); }
      mode = next;
      text.hidden = mode !== 'text';
      box.hidden = mode !== 'ink';
      paintModes(id && journal.get(id));
      if (mode === 'ink') void openPad(); else grow();
    }
    /** Abre uma entrada ou, sem ela, uma folha em branco para `day`. Nada é gravado antes de a pessoa escrever. */
    function open(entry, day = dayKey()) {
      close();
      id = entry?.id || ''; date = entry?.date || day; sheet = null;
      element.querySelector('.pj-date').textContent = longDay(date);
      title.value = text.value = '';
      show(entry);
      const locked = isReadOnly();
      title.readOnly = text.readOnly = locked;
      setMode(entry?.text?.trim() ? 'text' : entry?.strokes ? 'ink' : locked ? 'text' : recall(MODE_KEY) === 'ink' ? 'ink' : 'text');
    }
    function close() {
      flush();
      turn++; closePad();
      mode = 'text';
      const entry = id && journal.get(id);
      // Uma folha em que tudo foi apagado não fica no caderno.
      if (entry && isBlankEntry(entry) && !isReadOnly()) removeEntry(entry);
      id = '';
      status.textContent = '';
    }
    /** Mudança vinda de outro aparelho: entra sem tirar do lugar quem está escrevendo. */
    function refresh() {
      if (!id) return;
      const entry = journal.get(id);
      if (!entry) { if (typed) return; id = ''; turn++; closePad(); mode = 'text'; onGone(); return; }
      if (typed) flushText(); else show(entry);
    }
    async function refreshInk(changed) {
      if (changed !== id || mode !== 'ink') return;
      if (!pad) { void openPad(); return; }
      const { data } = await ink.load(id).catch(() => ({}));
      if (!data || changed !== id || !pad) return;
      sheet = data;
      pad.reload();
    }
    element.addEventListener('input', event => {
      if (event.target !== title && event.target !== text) return;
      typed = true;
      if (event.target === text) grow();
      say('Salvando…', true);
      clearTimeout(timer);
      timer = setTimeout(flushText, 500);
    });
    element.addEventListener('keydown', event => { if (event.target === title && event.key === 'Enter' && !event.isComposing) { event.preventDefault(); if (mode === 'text') text.focus(); } });
    element.addEventListener('focusout', event => { if (event.target === title || event.target === text) flushText(); });
    element.addEventListener('click', event => {
      const next = event.target.closest('[data-pj-mode]')?.dataset.pjMode;
      if (!next || next === mode) return;
      flushText();
      remember(MODE_KEY, next);
      setMode(next);
      if (next === 'text') text.focus({ preventScroll: true });
    });
    new ResizeObserver(() => grow()).observe(element);
    window.addEventListener('teleios:text-size', grow);
    return { element, open, close, flush, refresh, refreshInk, get id() { return id; }, get date() { return date; }, get blank() { return !id && !typed; }, focus: () => (mode === 'text' ? text : title).focus({ preventScroll: true }) };
  }

  function removeEntry(entry) {
    journal.remove(entry.id);
    if (entry.inkAt) void ink.forget(entry.id, entry.inkAt).catch(() => {});
  }

  /* Painel */
  // O lado é o mesmo em todos os aparelhos da conta; em pé, a escolha é entre em cima e embaixo.
  const stacked = window.matchMedia('(max-width: 559px), (max-width: 859px) and (min-height: 501px), (orientation: portrait)');
  function sideChoice() {
    let saved = null;
    try { saved = JSON.parse(recall(JOURNAL_SIDE_KEY)); } catch { /* Sem escolha guardada, vale o padrão. */ }
    return { side: saved?.side === 'left' ? 'left' : 'right', portraitSide: saved?.portraitSide === 'top' ? 'top' : 'bottom', asked: { landscape: saved?.asked?.landscape === true, portrait: saved?.asked?.portrait === true } };
  }
  const currentSide = () => sideChoice()[stacked.matches ? 'portraitSide' : 'side'];
  function paintSide() {
    if (!panel) return;
    const side = currentSide(), next = oppositeSide(side), button = panel.querySelector('[data-pj="side"]'), label = `Mover o diário para ${{ left: 'a esquerda', right: 'a direita', top: 'cima', bottom: 'baixo' }[next]}`;
    panel.closest('.prayer-screen').dataset.journalSide = side;
    button.innerHTML = DOCK_ICONS[next]; button.title = label; button.setAttribute('aria-label', label);
  }
  function moveTo(portrait, side) {
    const saved = sideChoice();
    remember(JOURNAL_SIDE_KEY, JSON.stringify({ ...saved, [portrait ? 'portraitSide' : 'side']: side, asked: { ...saved.asked, [portrait ? 'portrait' : 'landscape']: true } }));
    paintSide();
  }
  async function askSide() {
    const portrait = stacked.matches;
    if (!panelShown || sideChoice().asked[portrait ? 'portrait' : 'landscape']) return;
    moveTo(portrait, await askPanelSide({ title: 'Onde você prefere o diário?', portrait, current: currentSide() }));
  }
  function buildPanel(screen) {
    panel = document.createElement('aside');
    panel.id = 'prayer-journal-panel';
    panel.className = 'pj-panel';
    panel.hidden = true;
    panel.setAttribute('aria-label', 'Diário de oração');
    panel.innerHTML = `<header class="pj-panel-head"><strong>Diário de oração</strong>
        <button type="button" class="pj-icon" data-pj="new" aria-label="Escrever outra oração hoje" title="Escrever outra oração hoje">${ICONS.plus}</button>
        <button type="button" class="pj-icon" data-pj="book" aria-label="Abrir o caderno de oração" title="Abrir o caderno de oração">${ICONS.book}</button>
        <button type="button" class="pj-icon" data-pj="side"></button>
        <button type="button" class="pj-icon" data-pj="expand" aria-pressed="false" aria-label="Ampliar o diário" title="Ampliar">${ICONS.expand}</button>
        <button type="button" class="pj-icon" data-pj="close" aria-label="Fechar o diário" title="Fechar">${ICONS.close}</button></header>
      <div class="pj-panel-body"></div>`;
    addTextSize(panel, { justify: true });
    const editor = createEditor({ onGone: () => editor.open(todayEntry()) });
    panel.editor = editor;
    panel.querySelector('.pj-panel-body').append(editor.element);
    panel.addEventListener('click', event => {
      const action = event.target.closest('[data-pj]')?.dataset.pj;
      if (action === 'close') toggle(false);
      else if (action === 'side') { if (panel.classList.contains('is-expanded')) setExpanded(false); moveTo(stacked.matches, oppositeSide(currentSide())); }
      else if (action === 'expand') setExpanded(!panel.classList.contains('is-expanded'));
      else if (action === 'new') {
        if (editor.blank) { editor.focus(); return; }
        editor.open(null); editor.focus();
      } else if (action === 'book') { const { id } = editor; editor.flush(); onOpenBook(id); }
    });
    panel.addEventListener('keydown', event => { if (event.key === 'Escape' && !event.defaultPrevented && !event.target.matches('input, textarea, [contenteditable="true"]')) { event.preventDefault(); if (panel.classList.contains('is-expanded')) setExpanded(false); else toggle(false); } });
    // Com o teclado aberto, o painel ocupa o espaço que sobra acima dele.
    const fit = () => {
      const view = window.visualViewport, typing = panelShown && panel.contains(document.activeElement) && document.activeElement.matches('input, textarea, [contenteditable="true"]') && view && window.innerHeight - view.height > 120;
      panel.classList.toggle('is-typing', Boolean(typing));
      if (typing) { panel.style.setProperty('--pj-top', `${view.offsetTop}px`); panel.style.setProperty('--pj-typing', `${view.height}px`); }
    };
    window.visualViewport?.addEventListener('resize', fit);
    window.visualViewport?.addEventListener('scroll', fit);
    panel.addEventListener('focusin', fit);
    panel.addEventListener('focusout', () => setTimeout(fit, 60));
    screen.querySelector('.sermon-library-shell').append(panel);
    stacked.addEventListener('change', paintSide);
  }
  function setExpanded(value) {
    panel.classList.toggle('is-expanded', value);
    panel.closest('.prayer-screen').classList.toggle('is-journal-expanded', value);
    const button = panel.querySelector('[data-pj="expand"]'), label = value ? 'Voltar a dividir a tela' : 'Ampliar o diário';
    button.innerHTML = value ? ICONS.shrink : ICONS.expand;
    button.setAttribute('aria-pressed', String(value)); button.setAttribute('aria-label', label); button.title = label;
  }
  function toggle(value = !panelOpen) {
    panelOpen = value;
    remember(OPEN_KEY, value ? '1' : '0');
    onPanelChange(value);
    if (value) void askSide();
  }
  /** Divide a tela com o painel, quando ele está aberto e a tela da vez aceita. */
  function place(screen, allowed) {
    const shown = panelOpen && allowed;
    if (shown && !panel) buildPanel(screen);
    screen.classList.toggle('has-journal', shown);
    if (shown) paintSide();
    if (shown === panelShown) return;
    panelShown = shown;
    if (shown) { panel.hidden = false; panel.editor.open(todayEntry()); }
    else { panel.editor.close(); panel.hidden = true; setExpanded(false); }
  }

  /* Caderno */
  function buildBook() {
    book = document.createElement('div');
    book.className = 'pj-book';
    book.innerHTML = `<div class="pj-side">
        <div class="pj-side-bar"><input type="search" class="rp-search-input" data-pj-search aria-label="Buscar no caderno de oração" placeholder="Buscar oração"><button type="button" class="rp-secondary-btn" data-pj="write">${ICONS.pen}<span>Escrever hoje</span></button></div>
        <section class="pr-card pr-calendar" aria-label="Orações por data"></section>
        <div class="pj-list" aria-live="polite"></div></div>
      <section class="pj-page" aria-label="Página do caderno">
        <div class="pj-page-nav"><button type="button" class="rp-secondary-btn pj-back" data-pj="back" aria-label="Voltar ao caderno">${ICONS.prev}<span>Caderno</span></button>
          <button type="button" class="pj-icon" data-pj="older" aria-label="Oração anterior" title="Oração anterior">${ICONS.prev}</button><span class="pj-place"></span><button type="button" class="pj-icon" data-pj="newer" aria-label="Próxima oração" title="Próxima oração">${ICONS.next}</button>
          <button type="button" class="pj-icon" data-pj="delete" aria-label="Excluir esta oração" title="Excluir">${ICONS.trash}</button></div>
      </section>`;
    const editor = createEditor({ onSaved: () => paintBook(), onGone: () => openPage(journal.entries()[0]) });
    book.editor = editor;
    book.querySelector('.pj-page').append(editor.element);
    book.querySelector('.pj-page').insertAdjacentHTML('beforeend', textSizeBar({ justify: true }));
    book.querySelector('[data-pj-search]').addEventListener('input', event => { query = event.target.value; paintList(); });
    book.addEventListener('click', event => {
      const button = event.target.closest('[data-pj]');
      if (!button) return;
      const { pj: action, id } = button.dataset, entries = journal.entries(), at = entries.findIndex(entry => entry.id === editor.id);
      if (action === 'entry') openPage(journal.get(id), { read: true });
      else if (action === 'day') { const same = entries.filter(entry => entry.date === id); openPage(same[0], { day: id, read: true }); }
      else if (action === 'month') { const [year, number] = month.split('-').map(Number); month = dayKey(new Date(year, number - 1 + Number(id), 1)).slice(0, 7); paintCalendar(); book.querySelector(`[data-pj="month"][data-id="${id}"]`).focus({ preventScroll: true }); }
      else if (action === 'write') { const today = todayEntry(); openPage(today?.id === editor.id ? null : today, { read: true }); editor.focus(); }
      else if (action === 'back') setReading(false);
      else if (action === 'older') openPage(at < 0 ? entries.find(entry => entry.date < editor.date) : entries[at + 1]);
      else if (action === 'newer') openPage(at < 0 ? entries.findLast(entry => entry.date > editor.date) : entries[at - 1]);
      else if (action === 'delete') confirmDelete(journal.get(editor.id));
    });
  }
  function confirmDelete(entry) {
    if (!entry) return;
    if (isReadOnly()) { showToast('Conecte-se à internet para alterar o seu caderno.'); return; }
    confirmDialog({ title: 'Excluir esta oração?', message: `“${entryLabel(entry)}”, de ${formatDay(entry.date, { dateStyle: 'medium' })}, sairá do caderno.`, confirmLabel: 'Excluir', onConfirm: () => {
      const entries = journal.entries(), at = entries.findIndex(item => item.id === entry.id), next = entries[at + 1] || entries[at - 1];
      book.editor.close();
      removeEntry(entry);
      openPage(next); setReading(false);
      showToast('Oração excluída.');
    } });
  }
  // Em telas estreitas aparece uma coisa por vez: a lista ou a página.
  function setReading(value) {
    if (reading === value) return;
    reading = value;
    book.classList.toggle('is-reading', value);
    if (!value) book.editor.flush();
    const screen = book.closest('.prayer-screen'); if (screen) screen.scrollTop = 0;
    onPageChange();
  }
  function openPage(entry, { day = dayKey(), read = false } = {}) {
    book.editor.open(entry || null, day);
    month = book.editor.date.slice(0, 7);
    if (read) setReading(true);
    paintBook();
  }
  function paintBook() { paintCalendar(); paintList(); paintNav(); }
  function paintNav() {
    const entries = journal.entries(), { id, date } = book.editor, at = entries.findIndex(entry => entry.id === id);
    book.querySelector('.pj-place').textContent = at < 0 ? 'Nova oração' : `${entries.length - at} de ${entries.length}`;
    book.querySelector('[data-pj="older"]').disabled = at < 0 ? !entries.some(entry => entry.date < date) : at === entries.length - 1;
    book.querySelector('[data-pj="newer"]').disabled = at < 0 ? !entries.some(entry => entry.date > date) : at === 0;
    book.querySelector('[data-pj="delete"]').hidden = at < 0;
  }
  function paintCalendar() {
    const entries = journal.entries(), days = new Map(), today = dayKey(), [year, number] = month.split('-').map(Number);
    for (const entry of entries) days.set(entry.date, (days.get(entry.date) || 0) + 1);
    const cells = Array.from({ length: new Date(year, number, 0).getDate() }, (_, index) => {
      const day = `${month}-${String(index + 1).padStart(2, '0')}`, count = days.get(day) || 0;
      return `<button type="button" class="pr-day${count ? ' has-events' : ''}${day === today ? ' is-today' : ''}" data-pj="day" data-id="${day}" aria-pressed="${day === book.editor.date}" aria-label="${esc(formatDay(day, { day: 'numeric', month: 'long' }))}, ${count ? count === 1 ? '1 oração' : `${count} orações` : 'sem registro'}"${day > today && !count ? ' disabled' : ''}${index ? '' : ` style="grid-column-start:${new Date(year, number - 1, 1).getDay() + 1}"`}>${index + 1}</button>`;
    }).join('');
    book.querySelector('.pr-calendar').innerHTML = `<div class="pr-calendar-head"><button type="button" class="pr-icon" data-pj="month" data-id="-1" aria-label="Mês anterior">${ICONS.prev}</button><strong aria-live="polite">${esc(formatDay(`${month}-01`, { month: 'long', year: 'numeric' }))}</strong><button type="button" class="pr-icon" data-pj="month" data-id="1" aria-label="Próximo mês">${ICONS.next}</button></div>
      <div class="pr-calendar-grid">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(name => `<small aria-hidden="true">${name}</small>`).join('')}${cells}</div>`;
  }
  function paintList() {
    const entries = journal.entries(), found = searchEntries(entries, query), searching = Boolean(query.trim()), box = book.querySelector('.pj-list');
    if (!entries.length) { box.innerHTML = '<p class="pj-empty">As orações que você escrever ficam guardadas aqui, por data.</p>'; return; }
    if (!found.length) { box.innerHTML = '<p class="pj-empty">Nenhuma oração encontrada.</p>'; return; }
    let group = '';
    box.innerHTML = found.map(({ entry, snippet }) => {
      const label = formatDay(entry.date, { month: 'long', year: 'numeric' }), head = searching || label === group ? '' : `<h3>${esc(label)}</h3>`, body = snippet || (entry.title?.trim() ? plainMarkdown(entry.text).trim().replace(/\s+/g, ' ').slice(0, 140) : '');
      group = label;
      return `${head}<button type="button" class="pj-item" data-pj="entry" data-id="${esc(entry.id)}" aria-current="${entry.id === book.editor.id}"><time datetime="${entry.date}"><strong>${Number(entry.date.slice(8))}</strong>${esc(formatDay(entry.date, searching ? { month: 'short', year: '2-digit' } : { weekday: 'short' }).replace(/\./g, ''))}</time><span><strong>${esc(entryLabel(entry))}</strong>${body ? `<span>${esc(body)}</span>` : ''}${entry.strokes ? `<small>${ICONS.pen} Manuscrito</small>` : ''}</span></button>`;
    }).join('');
  }
  /** O caderno mora fora do que a tela de oração redesenha; aqui ele só entra no lugar dele. */
  function mountBook(slot) {
    const shown = Boolean(slot);
    if (shown) {
      if (!book) buildBook();
      if (book.parentElement !== slot) slot.append(book);
      if (!bookShown) { bookShown = true; openPage(todayEntry()); }
    } else if (bookShown) { bookShown = false; reading = false; book.classList.remove('is-reading'); book.editor.close(); }
  }
  function writeToday() { if (!book || !bookShown) return; openPage(todayEntry(), { read: true }); book.editor.focus(); }
  function openEntry(id) { const entry = journal.get(id); if (book && bookShown && entry) openPage(entry, { read: true }); }

  const flush = () => { panel?.editor.flush(); book?.editor.flush(); };
  function refresh() {
    if (panelShown) { panel.editor.refresh(); if (panel.editor.blank && todayEntry()) panel.editor.open(todayEntry()); }
    if (bookShown) { book.editor.refresh(); paintBook(); }
  }
  /** Sai da tela de oração. */
  function leave(screen) { place(screen, false); mountBook(null); }
  // O app pode ter ficado aberto de um dia para o outro: a folha em branco passa a ser a de hoje.
  function newDay() { if (panelShown && panel.editor.date !== dayKey()) panel.editor.open(todayEntry()); }

  ink.onChange(id => { if (panelShown) void panel.editor.refreshInk(id); if (bookShown) { void book.editor.refreshInk(id); paintBook(); } });
  window.addEventListener('teleios:flush-edits', flush);
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('storage', event => { if (event.key === JOURNAL_KEY) refresh(); });

  return {
    place, mountBook, leave, toggle, refresh, newDay, openEntry, writeToday, setReading,
    isOpen: () => panelOpen, count: () => journal.entries().length,
    // Só em telas estreitas a página do caderno é um lugar a que o Voltar retorna.
    isReading: () => bookShown && reading && getComputedStyle(book.querySelector('.pj-side')).display === 'none',
    searchEntries: () => journal.entries().map(entry => ({ id: entry.id, title: entryLabel(entry), detail: formatDay(entry.date, { dateStyle: 'long' }), notes: entry.text?.trim() ? [{ key: entry.id, label: 'Oração', text: plainMarkdown(entry.text) }] : [] }))
  };
}
