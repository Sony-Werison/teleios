// Tela de oração: sessão do dia, pessoas e motivos, respostas e histórico.
import { createPrayerStore, progressOf, prayables, activeMotives, isInboxGroup, isMandatory, isResolved, isOverdue, updatesOf, daysUntil, dayKey, elapsedText, pickMemory } from './prayer.js';
import { isSharedId } from './cloud-codec.js';
import { mergeText } from './share-merge.js';
import { markdownHtml, plainMarkdown } from './markdown-field.js';
import { HISTORY_ICON } from './share-history.js';
import { createPrayerJournal, JOURNAL_ICON } from './prayer-journal-ui.js';
import { FIXED_LOOKS, envelopeMarkup, fastenerMarkup, openEnvelopeDialog, playOpening } from './prayer-envelopes.js';

const svg = (body, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
// Mãos em oração: uma metade desenhada e a outra espelhada.
const PRAYER_HALF = '<path d="M12 4c-.4-1.6-2.5-1.5-2.8.2L8 11l-2 3.7M12 18c-.5 1-1.4 1.5-2.6 1.6"/><path d="M2.8 15.2 6 14.7l3.4 4.9-2.3 1.9c-2.2-1.4-3.6-3.5-4.3-6.3ZM6 5.6 4.4 4.7M5.3 8.9l-1.8-.3"/>';
export const PRAYER_ICON = `<path d="M12 4v14"/>${PRAYER_HALF}<g transform="matrix(-1 0 0 1 24 0)">${PRAYER_HALF}</g>`;
const ICONS = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 13),
  more: svg('<circle cx="5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="19" cy="12" r="1.2" fill="currentColor"/>'),
  list: svg('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'),
  person: svg('<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
  tag: svg('<path d="M4 4h8l8 8-8 8-8-8Z"/><path d="M8.5 8.5h.01"/>'),
  trash: svg('<path d="M5 7h14M9 7V4h6v3m-8 0 1 13h8l1-13"/>'),
  star: svg('<path d="m12 4 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8Z"/>'),
  prayed: svg(PRAYER_ICON),
  answered: svg('<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.3 2.4 2.4 4.6-5"/>'),
  reopen: svg('<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5"/><path d="M4 4v4.5h4.5"/>'),
  swap: svg('<path d="M4 8h14l-3-3M20 16H6l3 3"/>'),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>', 14),
  edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/>', 14),
  prayer: svg(PRAYER_ICON, 28),
  share: svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 19a6 6 0 0 1 12 0"/><path d="M18 8v6m-3-3h6"/>'),
  story: svg('<path d="M6 4v16M6 7h.01M6 13h.01M10 7h9M10 13h6"/><circle cx="6" cy="7" r="1.6" fill="currentColor"/><circle cx="6" cy="13" r="1.6" fill="currentColor"/>'),
  prev: svg('<path d="m15 18-6-6 6-6"/>'),
  shuffle: svg('<path d="M4 7h3l9 10h4M4 17h3l2.5-2.8M13 9.8 16 7h4M18 4.5 20.5 7 18 9.5M18 14.5l2.5 2.5-2.5 2.5"/>', 20),
  next: svg('<path d="m9 18 6-6-6-6"/>'),
  down: svg('<path d="m6 9 6 6 6-6"/>')
};
const WALL_KEY = 'canvas-biblico-prayer-wall-v1', WALLS = [{ id: 'cortica', label: 'Cortiça' }, { id: 'parede', label: 'Parede clara' }, { id: 'feltro', label: 'Feltro escuro' }];
const readWall = () => { try { return WALLS.find(item => item.id === localStorage.getItem(WALL_KEY))?.id || 'cortica'; } catch { return 'cortica'; } };
const SIZES = [1, 3, 5, 7, 10, 15, 20, 30, 50];
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const formatDay = (day, options = { dateStyle: 'medium' }) => new Intl.DateTimeFormat('pt-BR', options).format(new Date(`${day}T12:00:00`));

export function createPrayerController({ escapeHtml, attachHeader, confirmDialog, showToast, syncNav, isReadOnly = () => false, share = null, ink }) {
  const store = createPrayerStore();
  let screen = null, tab = 'list', query = '', folder = '', shareFilter = 'all', rootTop = 0, wall = readWall();
  let month = dayKey().slice(0, 7), selectedDay = dayKey(), adding = null, focusMode = false, wakeLock = null, renderedDay = '';
  // draft é a escolha dos pedidos do dia enquanto a pessoa ainda não confirmou.
  let draft = null, doneOpen = false, settling = new Set();
  let guide = [], step = 0, swipe = null, menu = null, stale = false, expanded = new Set(), seen = { byItem: new Map(), streak: 0 };
  // O diário cuida das próprias telas; aqui ficam só o botão, a aba e o espaço que ele ocupa.
  const journal = createPrayerJournal({ escapeHtml, confirmDialog, showToast, isReadOnly, ink, onPanelChange: () => { render(); (screen.querySelector('[data-pr="journal"]'))?.focus({ preventScroll: true }); }, onOpenBook: openJournalEntry, onPageChange: () => syncNav('prayer') });
  function openJournalEntry(id) { if (focusMode) setFocus(false); setTab('journal'); if (id) journal.openEntry(id); }
  const journalButton = kind => `<button type="button" class="${kind}" data-pr="journal" data-pr-key="journal" aria-pressed="${journal.isOpen()}" aria-label="Diário de oração" title="Escrever no diário ao lado">${JOURNAL_ICON}<span>Diário</span></button>`;
  const todayGroups = () => store.today({ peek: isReadOnly() });
  const esc = value => escapeHtml(String(value ?? ''));

  // O que veio de outra pessoa: quem só pode ver marca as próprias orações, mas não muda o motivo.
  const parentsOf = item => isSharedId(item.id) ? [item.categoryId, item.personId].filter(Boolean) : [item.categoryId && `c:${item.categoryId}`, item.personId && `i:${item.personId}`].filter(Boolean);
  const shareId = (id, kind) => isSharedId(id) ? id : `${kind === 'category' ? 'c' : 'i'}:${id}`;
  const ownerOf = id => isSharedId(id) ? id.split('~')[1] : '';
  const isOrphan = id => /^s~[^~]+~c:$/.test(id);
  const canEdit = item => !item?.id || !share || share.canEdit('prayer', item.id, parentsOf(item));
  const canAdd = category => !isOrphan(category.id) && canEdit(category);
  const badge = (item, kind = 'item') => share && !isOrphan(item.id) ? share.badge('prayer', shareId(item.id, kind), isSharedId(item.id) ? parentsOf(item) : []) : '';
  const isShared = item => Boolean(share) && share.isShared('prayer', shareId(item.id), parentsOf(item));
  const passesShare = (item, filter) => filter === 'all' || isShared(item) === (filter === 'shared');
  const listedUnderOwner = item => tab === 'list' && isSharedId(item.categoryId) && !isOrphan(item.categoryId);

  function ensureScreen() {
    if (screen) return;
    screen = document.createElement('section');
    screen.id = 'prayer-screen';
    screen.className = 'sermon-library-screen prayer-screen';
    screen.hidden = true;
    screen.setAttribute('aria-labelledby', 'prayer-title');
    screen.innerHTML = `
      <div class="sermon-library-shell">
        <header class="library-header">
          <a href="#" class="library-brand"><img src="./assets/teleios-icon.png" alt="" class="library-brand-icon"><span class="library-brand-label">Téleios</span></a>
          <div class="library-header-actions"></div>
        </header>
        <main class="sermon-library-main bookshelf-main prayer-main" data-pr-main></main>
      </div>`;
    // Fica fora do conteúdo redesenhado, para a luz passar de um motivo ao outro sem recomeçar.
    screen.insertAdjacentHTML('afterbegin', '<div class="pr-aura" aria-hidden="true"><div><i></i><i></i><i></i></div></div>');
    document.body.append(screen);
    attachHeader(screen, 'prayer-header-nav');
    // O diário mora dentro da tela, mas escrever nele não troca o motivo nem fecha a oração guiada.
    const inJournal = event => Boolean(event.target.closest?.('.pj-panel'));
    screen.addEventListener('click', onClick);
    screen.addEventListener('submit', onSubmit);
    screen.addEventListener('input', event => {
      if (!event.target.matches('[data-pr-search]')) return;
      query = event.target.value;
      screen.querySelector('[data-pr-list]').innerHTML = listMarkup();
      markLongNotes();
    });
    screen.addEventListener('keydown', event => {
      if (inJournal(event)) return;
      if (menu) {
        const buttons = [...menu.element.querySelectorAll('button')], at = buttons.indexOf(document.activeElement);
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(true); }
        else if (event.key === 'Tab') closeMenu(true);
        else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); buttons.at((at + (event.key === 'ArrowDown' ? 1 : -1)) % buttons.length).focus(); }
        return;
      }
      if (focusMode && !event.altKey && ['ArrowRight', 'ArrowLeft'].includes(event.key)) { moveGuide(event.key === 'ArrowRight' ? 1 : -1); return; }
      if (event.key !== 'Escape') return;
      if (adding) { adding = null; render(); } else if (focusMode) setFocus(false);
    });
    screen.addEventListener('scroll', () => closeMenu(), { passive: true });
    screen.addEventListener('contextmenu', event => {
      if (inJournal(event) || event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      const target = event.target.closest?.('.pr-folder, .pr-folder-head, .pr-reason, .pr-moment, .pr-card.is-person');
      if (!target) return;
      const anchor = target.matches('.pr-card.is-person')
        ? target.querySelector(':scope > .pr-person > [data-pr="menu"]')
        : target.matches('.pr-moment')
          ? target.querySelector(':scope > .pr-answer > [data-pr="menu"]')
          : target.querySelector(':scope > [data-pr="menu"]');
      if (!anchor) return;
      event.preventDefault();
      openMenu(anchor, event.clientX, event.clientY);
    });
    screen.addEventListener('pointerdown', event => { swipe = focusMode && event.isPrimary && !inJournal(event) ? { x: event.clientX, y: event.clientY, at: event.timeStamp } : null; });
    screen.addEventListener('pointercancel', () => { swipe = null; });
    screen.addEventListener('pointerup', event => {
      if (!swipe || !event.isPrimary) return;
      const x = event.clientX - swipe.x, y = event.clientY - swipe.y;
      swipe.moved = Math.hypot(x, y) > 12;
      swipe.held = event.timeStamp - swipe.at > 600;
      if (focusMode && Math.abs(x) > 48 && Math.abs(x) > Math.abs(y) * 1.5) moveGuide(x < 0 ? 1 : -1);
    });
    window.addEventListener('resize', () => {
      closeMenu();
      if (screen.hidden) return;
      if (focusMode) fitGuide(); else markLongNotes();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || screen.hidden) return;
      if (focusMode) void keepAwake();
      // O app pode ter ficado aberto de um dia para o outro.
      if (renderedDay !== dayKey() && !adding) { journal.newDay(); render(); }
    });
  }

  function mutate(action, message) {
    if (isReadOnly()) { showToast('Conecte-se à internet para alterar suas orações.'); return false; }
    try { action(); } catch (error) {
      showToast(error?.name === 'QuotaExceededError' ? 'Não há espaço neste navegador para salvar.' : error.message);
      return false;
    }
    if (message) showToast(message);
    render();
    return true;
  }

  // Redesenha mantendo a rolagem e o foco do teclado no mesmo controle.
  function render() {
    if (!screen) return;
    // O envelope aberto pode ter sido excluído ou esvaziado, aqui ou em outro aparelho.
    if (folder && !folders('all').some(entry => entry.id === folder)) folder = '';
    if (!screen.hidden) syncNav('prayer');
    const main = screen.querySelector('[data-pr-main]'), top = screen.scrollTop, guideTop = main.querySelector('.pr-guide-scroll')?.scrollTop || 0, focused = main.contains(document.activeElement) ? document.activeElement.dataset.prKey : '';
    renderedDay = dayKey();
    stale = false;
    closeMenu();
    seen = store.insights();
    journal.place(screen, !screen.hidden && (focusMode || ['today', 'list'].includes(tab)));
    if (tab !== 'journal' || focusMode) journal.mountBook(null);
    main.innerHTML = focusMode ? guideMarkup() : `${headMarkup()}${{ today: todayMarkup, list: listTabMarkup, answered: answeredMarkup, history: historyMarkup, journal: () => '<div data-pj-slot></div>' }[tab]()}`;
    if (tab === 'journal' && !focusMode && !screen.hidden) journal.mountBook(main.querySelector('[data-pj-slot]'));
    screen.classList.toggle('is-focus', focusMode);
    if (focusMode) { paintAura(); fitGuide(); main.querySelector('.pr-guide-scroll').scrollTop = guideTop; }
    markLongNotes();
    screen.scrollTop = top;
    // Quem acabou de ser lembrado pode ter ido para o grupo recolhido.
    if (focused) (main.querySelector(`[data-pr-key="${CSS.escape(focused)}"]`) || focused.startsWith('pray-') && main.querySelector('[data-pr-key="done"]') || null)?.focus({ preventScroll: true });
  }

  // Com pouco conteúdo, o texto da oração guiada cresce até ocupar bem a tela.
  function fitGuide() {
    const body = screen.querySelector('.pr-guide-body:not(.is-end)');
    if (!body) return;
    const room = body.closest('.pr-guide-scroll').clientHeight * .8;
    const tall = () => { const first = body.firstElementChild.getBoundingClientRect(), last = body.lastElementChild.getBoundingClientRect(); return last.bottom - first.top; };
    for (let size = body.clientWidth >= 700 ? 1.8 : 1.6; size >= 1; size -= .1) {
      body.style.setProperty('--fit', size.toFixed(1));
      if (tall() <= room) return;
    }
  }

  // "Ver mais" só aparece onde a anotação foi mesmo cortada, o que depende da largura do cartão.
  function markLongNotes() {
    const notes = [...screen.querySelectorAll('.pr-notes')], long = notes.map(note => expanded.has(note.dataset.id) || note.scrollHeight > note.clientHeight + 1);
    notes.forEach((note, index) => { note.nextElementSibling.hidden = !long[index]; });
  }

  // Mudança vinda de outra pessoa: mantém o que está sendo digitado e não fecha um menu aberto.
  function refresh() {
    if (!screen || screen.hidden || tab === 'journal' && !focusMode) return;
    if (menu) { stale = true; return; }
    const active = document.activeElement, selector = !screen.contains(active) ? '' : active.matches('[data-pr-search]') ? '[data-pr-search]' : active.matches('.pr-inline-add input') ? '.pr-inline-add input' : '';
    const text = screen.querySelector('.pr-inline-add input')?.value, caret = active?.selectionStart;
    render();
    const input = screen.querySelector('.pr-inline-add input'), next = selector && screen.querySelector(selector);
    if (input && text) input.value = text;
    if (next) { next.focus({ preventScroll: true }); next.setSelectionRange(caret, caret); }
  }

  // Uma pessoa sem motivo aberto conta como um motivo: ora-se por ela mesma.
  const openTargets = () => store.groups().flatMap(prayables);
  const allPrayed = () => store.groups().filter(group => !isInboxGroup(group));
  const plainButton = (action, label, extra = '') => `<button type="button" class="rp-secondary-btn" data-pr="${action}"${extra}>${label}</button>`;
  const finishButton = (action = 'finish', key = 'finish', kind = 'secondary') => `<button type="button" class="rp-${kind}-btn pr-finish" data-pr="${action}" data-pr-key="${key}">Marcar todos como orados</button>`;
  const menuButton = (kind, id, label) => `<button type="button" class="pr-icon" data-pr="menu" data-menu="${kind}" data-id="${esc(id)}" data-pr-key="menu-${kind}-${esc(id)}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(label)}" title="Mais opções">${ICONS.more}</button>`;

  function headMarkup() {
    const items = store.items(), open = openTargets().length;
    const tabs = [['list', 'Motivos', open], ['today', 'Hoje'], ['answered', 'Respondidas', items.filter(isResolved).length], ['history', 'Histórico'], ['journal', 'Caderno']];
    return `
      <div class="rp-head-row pr-head">
        <div><h1 id="prayer-title">Oração</h1><p class="pr-sub">${tab === 'today' ? esc(formatDay(dayKey(), { weekday: 'long', day: 'numeric', month: 'long' })) : `${plural(items.filter(item => item.kind === 'person').length, 'pessoa', 'pessoas')} · ${plural(open, 'motivo em oração', 'motivos em oração')}`}</p></div>
        <div class="rp-head-actions">
          ${share?.moduleButton('prayer') || ''}
          ${['today', 'list'].includes(tab) ? journalButton('rp-secondary-btn pj-toggle') : ''}
          ${menuButton('head', '', 'Mais opções de oração')}
          <button type="button" class="rp-primary-btn" data-pr="new-reason">${ICONS.plus} <span><span class="label-extra">Novo </span><span class="label-main">motivo</span></span></button>
        </div>
      </div>
      <div class="rp-filter-tabs pr-tabs" role="group" aria-label="Visualização">
        ${tabs.map(([id, label, count]) => `<button type="button" class="rp-filter-tab${tab === id ? ' is-active' : ''}" aria-pressed="${tab === id}" data-pr="tab" data-id="${id}" data-pr-key="tab-${id}">${label}${count ? ` <span>${count}</span>` : ''}</button>`).join('')}
      </div>`;
  }

  const emptyMarkup = (title, text, action = '') => `<div class="rp-empty-state"><span class="rp-empty-icon">${ICONS.prayer}</span><h2>${title}</h2><p>${text}</p>${action}</div>`;
  const firstUseMarkup = () => emptyMarkup('Comece sua lista de oração', 'Escreva o primeiro motivo ou cadastre uma pessoa por quem você quer orar.', `<div class="pr-empty-actions"><button type="button" class="rp-primary-btn" data-pr="new-reason">Escrever um motivo</button>${plainButton('new-person', 'Nova pessoa')}</div>`);

  function dueMarkup(item) {
    const days = daysUntil(item.dueDate);
    if (days === null || isResolved(item)) return '';
    const label = days === 0 ? 'Prazo hoje' : days === 1 ? 'Prazo amanhã' : days < 0 ? `Prazo era ${formatDay(item.dueDate)}` : `Até ${formatDay(item.dueDate)}`;
    // Com o prazo vencido, a etiqueta abre a pergunta sobre o que fazer.
    if (isOverdue(item) && canEdit(item) && !focusMode) return `<button type="button" class="pr-chip pr-overdue-chip" data-pr="overdue" data-id="${esc(item.id)}" data-pr-key="overdue-${esc(item.id)}" aria-haspopup="dialog">${esc(label)}</button>`;
    return `<span class="pr-chip${days === 0 || days === 1 ? ' is-soon' : ''}">${esc(label)}</span>`;
  }
  const categoryMarkup = id => { const entry = store.categories().find(item => item.id === id); return entry ? `<span class="pr-category" data-color="${entry.color}">${esc(entry.name)}</span>` : ''; };
  function lastPrayed(item) {
    const last = seen.byItem.get(item.id)?.last, days = last ? -daysUntil(last) : 0;
    return days > 0 ? `Orado ${days === 1 ? 'ontem' : `há ${days} dias`}` : '';
  }
  // Na lista, o círculo é da resposta; a oração do ciclo aparece em texto.
  const prayedText = item => seen.byItem.get(item.id)?.last === dayKey() ? 'Orado hoje' : lastPrayed(item) || (item.cycleDone ? 'Orado neste ciclo' : '');

  const checkMarkup = item => `<button type="button" class="pr-check${item.cycleDone ? ' is-done' : ''}" data-pr="pray" data-id="${esc(item.id)}" data-pr-key="pray-${esc(item.id)}" aria-pressed="${Boolean(item.cycleDone)}" aria-label="Orei por ${esc(item.title)}" title="${item.cycleDone ? 'Desmarcar oração' : 'Marcar como orado'}">${ICONS.check}</button>`;
  const answerCheckMarkup = item => canEdit(item) ? `<button type="button" class="pr-check is-answer" data-pr="answered-now" data-id="${esc(item.id)}" data-pr-key="answer-${esc(item.id)}" aria-label="Marcar como respondida: ${esc(item.title)}" title="Marcar como respondida">${ICONS.check}</button>` : '<span class="pr-check-space"></span>';
  function notesMarkup(item) {
    if (!item.notes) return '';
    // Fechada, as linhas em branco não ocupam o pouco espaço que há.
    const open = expanded.has(item.id);
    return `<div class="pr-notes${open ? ' is-open md-text' : ''}" data-id="${esc(item.id)}">${open ? markdownHtml(item.notes) : esc(plainMarkdown(item.notes).trim().replace(/\n\s*\n/g, '\n'))}</div><button type="button" class="rp-link-btn pr-more" data-pr="more" data-id="${esc(item.id)}" data-pr-key="more-${esc(item.id)}" aria-expanded="${open}" aria-label="${open ? 'Ver menos' : 'Ver mais'} das anotações de ${esc(item.title)}" hidden>${open ? 'Ver menos' : 'Ver mais'}</button>`;
  }
  const shortDay = day => formatDay(day, { day: 'numeric', month: 'short', ...(day.slice(0, 4) === dayKey().slice(0, 4) ? {} : { year: 'numeric' }) });
  /** A última novidade, em uma linha que abre a história. */
  function latestUpdateMarkup(item) {
    const updates = updatesOf(item), last = updates.at(-1);
    if (!last) return '';
    return `<button type="button" class="pr-latest" data-pr="story" data-id="${esc(item.id)}" data-pr-key="story-${esc(item.id)}" aria-haspopup="dialog" aria-label="Ver a história de ${esc(item.title)}. Última novidade, ${esc(formatDay(last.date))}: ${esc(plainMarkdown(last.text))}"><span><b>${esc(shortDay(last.date))}</b> ${esc(plainMarkdown(last.text))}</span></button>`;
  }
  const guideUpdateMarkup = item => { const last = updatesOf(item).at(-1); return last ? `<p class="pr-guide-notes pr-guide-latest"><b>${esc(shortDay(last.date))}</b> ${esc(plainMarkdown(last.text))}</p>` : ''; };
  const storyButton = item => updatesOf(item).length || item.notes ? `<button type="button" class="rp-link-btn" data-pr="story" data-id="${esc(item.id)}" data-pr-key="story-${esc(item.id)}" aria-haspopup="dialog">Ver a história</button>` : '';
  const titleMarkup = item => `${item.emoji ? `<span aria-hidden="true">${esc(item.emoji)}</span> ` : ''}${esc(item.title)}`;

  /* O mural: a mesma parede sustenta os envelopes e os cartões, cada um no papel e na cor da sua categoria. */
  const wallMarkup = (body, picker = false) => `<div class="pr-wall" data-wall="${wall}">${body}</div>${picker ? `<div class="pr-wall-picker" role="group" aria-label="Fundo do mural">${WALLS.map(item => `<button type="button" data-pr="wall" data-id="${item.id}" data-pr-key="wall-${item.id}" aria-label="${item.label}" title="${item.label}" aria-pressed="${wall === item.id}"></button>`).join('')}</div>` : ''}`;
  const lookFor = categoryId => store.categories().find(entry => entry.id === categoryId)?.look || FIXED_LOOKS.none;
  const paperOf = (look, kind) => ` class="pr-card pr-note is-${kind} is-${look.paper}" data-color="${look.color}"`;
  const reasonCard = (item, categoryId, options) => { const look = lookFor(categoryId); return `<article${paperOf(look, 'reason')}>${fastenerMarkup(look)}${reasonMarkup(item, options)}</article>`; };

  function reasonMarkup(item, { categoryId = '', swapId = '', list = false } = {}) {
    const from = !item.personId && !listedUnderOwner(item) || !isSharedId(item.id) ? badge(item) : '', when = list ? prayedText(item) : '';
    const prayed = !list && item.cycleDone;
    // Na aba Hoje, o que já foi orado encolhe para uma linha.
    const meta = prayed ? '' : `${categoryMarkup(categoryId)}${from}${dueMarkup(item)}${when ? `<span class="pr-when">${when}</span>` : ''}`;
    return `<div class="pr-reason${prayed ? ' is-prayed' : ''}">
      ${list ? answerCheckMarkup(item) : checkMarkup(item)}
      <div class="pr-reason-main">
        <button type="button" class="pr-reason-body" data-pr="edit" data-id="${esc(item.id)}" aria-label="${canEdit(item) ? 'Editar' : 'Ver'} motivo: ${esc(item.title)}"><span class="pr-reason-title">${titleMarkup(item)}${item.starred ? `<span class="pr-daily" role="img" aria-label="Todos os dias" title="Todos os dias">${ICONS.star}</span>` : ''}</span></button>
        ${prayed ? '' : notesMarkup(item)}
        ${prayed ? '' : latestUpdateMarkup(item)}
        ${meta ? `<div class="pr-meta">${meta}</div>` : ''}
      </div>
      ${menuButton(swapId ? 'reason-today' : list ? 'reason-list' : 'reason', item.id, `Opções de ${item.title}`)}
    </div>`;
  }

  function personMarkup(group, { daily = false, motives = activeMotives(group), list = false, showCategory = daily } = {}) {
    const look = lookFor(group.categoryId);
    return `<article${paperOf(look, 'person')}>${fastenerMarkup(look)}
      <header class="pr-person">
        ${daily && !motives.length ? checkMarkup(group.person) : ''}
        <button type="button" class="pr-person-name" data-pr="edit" data-id="${esc(group.id)}" aria-label="${canEdit(group.person) ? 'Editar' : 'Ver'} pessoa: ${esc(group.title)}"><strong>${esc(group.title)}</strong>${showCategory ? categoryMarkup(group.categoryId) : ''}${listedUnderOwner(group) ? '' : badge(group.person)}</button>
        ${canEdit(group.person) ? `<button type="button" class="pr-icon" data-pr="add" data-id="${esc(group.id)}" data-pr-key="add-${esc(group.id)}" aria-label="Adicionar motivo para: ${esc(group.title)}" title="Adicionar motivo">${ICONS.plus}</button>` : ''}
        ${menuButton(daily && canSwap(group) ? 'person-today' : 'person', group.id, `Opções de ${group.title}`)}
      </header>
      ${group.person.notes ? `<div class="pr-person-notes">${notesMarkup(group.person)}</div>` : ''}
      ${motives.length ? `<div class="pr-motives">${motives.map(item => reasonMarkup(item, { list })).join('')}</div>` : ''}
      ${adding === group.id ? `<form class="pr-inline-add" data-pr-form="add" data-id="${esc(group.id)}"><input name="title" maxlength="300" autocomplete="off" aria-label="Novo motivo para ${esc(group.title)}" placeholder="Pelo que vamos orar?" required><button type="submit" class="rp-primary-btn rp-btn-sm">Adicionar</button><button type="button" class="pr-icon" data-pr="cancel-add" aria-label="Cancelar">${ICONS.close}</button></form>` : ''}
    </article>`;
  }

  const inboxNotice = () => {
    const count = store.groups().filter(group => isInboxGroup(group) && activeMotives(group).length).length;
    return count ? `<div class="pr-notice"><span>${plural(count, 'motivo sem categoria ficou', 'motivos sem categoria ficaram')} fora do sorteio diário.</span><button type="button" class="rp-link-btn" data-pr="organize">Organizar</button></div>` : '';
  };
  // Uma pergunta por vez: a lista do dia continua sendo o assunto da tela.
  function overdueMarkup() {
    const waiting = isReadOnly() ? [] : store.overdue().filter(canEdit), [item] = waiting;
    if (!item) return '';
    const person = store.items().find(entry => entry.id === item.personId), option = (action, label, kind = 'secondary') => `<button type="button" class="rp-${kind}-btn rp-btn-sm" data-pr="${action}" data-id="${esc(item.id)}" data-pr-key="${action}">${label}</button>`;
    return `<section class="pr-overdue" aria-label="Prazo que passou"><div><p class="pr-when">O prazo era ${esc(shortDay(item.dueDate))}${waiting.length > 1 ? ` · mais ${waiting.length - 1} com prazo vencido` : ''}</p><h2>Deus respondeu a “${esc(item.title)}”${person ? `, de ${esc(person.title)}` : ''}?</h2></div>
      <div class="pr-overdue-actions">${option('resolve', 'Sim, respondeu', 'primary')}${option('change-due', 'Mudar a data')}${option('clear-due', 'Continuar sem prazo')}</div></section>`;
  }
  const streakText = () => seen.streak > 1 ? `${seen.streak} dias seguidos` : '';

  const isPrayed = group => { const { done, total } = progressOf([group]); return done === total; };
  // Só o sorteio tem o que trocar.
  const canSwap = group => !isMandatory(group) && store.sessionChoice().mode === 'random';
  function todayCards(groups) {
    return `<div class="pr-grid pr-day-cards">${groups.map(group => group.person ? personMarkup(group, { daily: true }) : reasonCard(group.motives[0], group.categoryId, { categoryId: group.categoryId, swapId: canSwap(group) ? group.id : '' })).join('')}</div>`;
  }
  function doneMarkup(groups) {
    if (!groups.length) return '';
    return `<section class="pr-done"><button type="button" class="pr-done-toggle" data-pr="toggle-done" data-pr-key="done" aria-expanded="${doneOpen}"><span class="pr-event">${ICONS.check}</span><strong>Já orados</strong><span class="pr-done-names">${groups.map(group => esc(group.title)).join(', ')}</span>${ICONS.down}</button>${doneOpen ? todayCards(groups) : ''}</section>`;
  }
  function memoryMarkup() {
    const item = pickMemory(store.items());
    if (!item) return '';
    const person = store.items().find(entry => entry.id === item.personId)?.title;
    return `<button type="button" class="pr-memory" data-pr="memory" data-id="${esc(item.id)}" data-pr-key="memory"><span class="pr-memory-when">${ICONS.answered}Há ${elapsedText(dayKey(item.resolvedAt), dayKey())}, Deus respondeu</span><strong>${titleMarkup(item)}${person ? ` <span>${esc(person)}</span>` : ''}</strong>${item.answer ? `<span class="pr-memory-text">${esc(plainMarkdown(item.answer))}</span>` : ''}</button>`;
  }
  // O cartão completo espera um instante antes de se recolher: dá para ver a marca e desfazer um toque errado.
  function togglePrayed(id, item) {
    const group = item?.cycleDone ? null : todayGroups().find(entry => prayables(entry).some(target => target.id === id));
    if (group && !doneOpen) settling.add(group.id);
    if (!mutate(() => store.apply([id], item?.cycleDone ? 'unpray' : 'pray'))) { settling.clear(); return; }
    if (group) setTimeout(() => { if (settling.delete(group.id) && tab === 'today' && !focusMode) refresh(); }, 900);
  }

  /* Pedidos do dia: quantos são e de onde vêm */
  const needsChoice = () => { const { pending, configured } = store.sessionChoice(); return pending || !configured && !isReadOnly(); };
  const hasPrayers = () => allPrayed().some(group => prayables(group).length);
  function choiceText() {
    const { mode, size, ids } = store.sessionChoice(), people = mode === 'people';
    if (mode === 'random') return `${plural(size, 'pedido', 'pedidos')} por dia, ${size === 1 ? 'sorteado' : 'sorteados'} entre todos`;
    const names = ids.map(id => (people ? store.items() : store.categories()).find(entry => entry.id === id)).map(entry => people ? entry.title : entry.name);
    return `Hoje: ${names.length > 2 ? `${names.length} ${people ? 'pessoas' : 'categorias'}` : names.join(' e ')}`;
  }
  // Quem já foi orado neste ciclo aparece marcado e no fim, mas pode ser escolhido de novo.
  function pickMarkup(mode, ids) {
    const options = store.sessionOptions(mode).sort((a, b) => a.prayed - b.prayed), people = mode === 'people', prayed = options.filter(entry => entry.prayed).length;
    if (!options.length) return `<p class="pr-sub">${people ? 'Você ainda não cadastrou pessoas. <button type="button" class="rp-link-btn" data-pr="new-person">Nova pessoa</button>' : 'Nenhuma categoria tem motivos ainda. <button type="button" class="rp-link-btn" data-pr="new-reason">Novo motivo</button>'}</p>`;
    const done = people ? 'já lembrada em oração' : 'já orada', note = prayed === options.length ? `<span>Você já orou por ${people ? 'todas as pessoas' : 'todas as categorias'}.</span>` : '';
    // Categorias aparecem como os seus envelopes, e pessoas como cartões de nome na cor da categoria.
    const option = ({ id, name, prayed, categoryId }) => { const look = lookFor(categoryId); return `<button type="button" class="pr-pick" aria-pressed="${ids.includes(id)}" aria-label="${esc(name)}${prayed ? `, ${done}` : ''}" data-pr="choice-pick" data-id="${esc(id)}" data-pr-key="choice-pick-${esc(id)}"${prayed ? ' data-prayed' : ''}>${people ? `<span${paperOf(look, 'name')}>${fastenerMarkup(look)}<strong>${esc(name)}</strong></span>` : envelopeMarkup(name, look)}<span class="pr-pick-mark">${ICONS.check}</span>${prayed ? `<span class="pr-when">${people ? 'Já lembrada' : 'Já orada'}</span>` : ''}</button>`; };
    return `${wallMarkup(`<div class="pr-picks${people ? ' is-people' : ''}">${options.map(option).join('')}</div>`)}
      ${prayed ? `<p class="pr-sub pr-choice-note">${note}<button type="button" class="rp-link-btn" data-pr="reset">Começar novo ciclo</button></p>` : ''}`;
  }
  function choiceMarkup() {
    draft ||= store.sessionChoice();
    const saved = store.sessionChoice(), first = !saved.configured, { mode, size, ids } = draft, sizes = [...new Set([...SIZES, size])].sort((a, b) => a - b);
    // No dia a dia a pergunta é só quem entra hoje; o jeito de escolher fica a um toque.
    const daily = !first && saved.pending && !draft.full;
    const chip = (action, id, label, pressed, extra = '') => `<button type="button" class="pr-filter" aria-pressed="${pressed}" data-pr="${action}" data-id="${esc(id)}" data-pr-key="${action}-${esc(id)}"${extra}>${label}</button>`;
    const modes = [['random', 'Aleatórios', 'O app sorteia entre todos os seus motivos.', ICONS.shuffle], ['categories', 'Categorias', 'A cada dia, você escolhe as categorias.', ICONS.tag], ['people', 'Pessoas', 'A cada dia, você escolhe as pessoas.', ICONS.person]];
    const question = mode === 'people' ? 'Por quem você quer orar hoje?' : 'Por quais categorias você quer orar hoje?';
    const daysNote = store.items().some(item => item.starred && !isResolved(item)) ? '<p class="pr-sub">Os motivos marcados como “todos os dias” entram sempre.</p>' : '';
    return `<section class="pr-choice" aria-labelledby="pr-choice-title">
      ${daily ? `<div class="pr-choice-part"><h2 id="pr-choice-title">${question}</h2>${pickMarkup(mode, ids)}</div>` : `<div><h2 id="pr-choice-title">${first ? 'Como você quer orar a cada dia?' : 'Pedidos de cada dia'}</h2><p class="pr-sub">${first ? 'Você pode mudar isso depois, aqui mesmo na aba Hoje.' : 'Mudar a escolha refaz a lista de hoje.'}</p></div>
      <div class="pr-choice-modes" role="group" aria-label="De onde vêm os pedidos">${modes.map(([id, label, text, icon]) => `<button type="button" class="pr-choice-mode" aria-pressed="${mode === id}" data-pr="choice-mode" data-id="${id}" data-pr-key="choice-mode-${id}">${icon}<span><strong>${label}</strong><small>${text}</small></span></button>`).join('')}</div>
      ${mode === 'random' ? `<div class="pr-choice-part"><h3>Quantos pedidos por dia?</h3><div class="pr-sizes">${sizes.map(value => chip('choice-size', value, value, value === size)).join('')}</div><p class="pr-sub">Uma pessoa com vários motivos conta como um pedido.</p></div>` : `<div class="pr-choice-part"><h3>${question}</h3>${pickMarkup(mode, ids)}</div>`}`}
      ${daysNote}
      <div class="pr-dialog-actions">${daily ? plainButton('choice-full', 'Orar de outro jeito', ' data-pr-key="choice-full"') : first ? '' : plainButton('choice-cancel', 'Cancelar')}<button type="button" class="rp-primary-btn" data-pr="choice-save" data-pr-key="choice-save">${first || saved.pending ? 'Ver os pedidos de hoje' : 'Salvar'}</button></div>
    </section>`;
  }
  function saveChoice() {
    const choice = draft;
    draft = null;
    if (!mutate(() => store.saveSessionChoice(choice))) { draft = choice; return; }
    screen.scrollTop = 0;
    (screen.querySelector('[data-pr-key="focus"]') || screen.querySelector('[data-pr-key="tab-today"]')).focus({ preventScroll: true });
  }

  function todayMarkup() {
    if (!store.items().length) return firstUseMarkup();
    if (draft || hasPrayers() && needsChoice()) return choiceMarkup();
    const groups = todayGroups(), changeButton = `<button type="button" class="rp-link-btn" data-pr="choose" data-pr-key="choose" aria-label="Mudar os pedidos de hoje">Mudar</button>`;
    if (!groups.length) {
      return overdueMarkup() + inboxNotice() + memoryMarkup() + (allPrayed().some(group => prayables(group).length)
        ? store.sessionChoice().mode === 'random' ? emptyMarkup('Você orou por todos', 'Todas as pessoas e motivos deste ciclo já foram lembrados.', `<div class="pr-empty-actions"><button type="button" class="rp-primary-btn" data-pr="reset">Começar novo ciclo</button>${plainButton('choose', 'Mudar os pedidos')}</div>`)
          : emptyMarkup('Nada mais para hoje', 'O que você escolheu para hoje não tem mais motivos em aberto.', '<button type="button" class="rp-primary-btn" data-pr="choose">Escolher outros</button>')
        : emptyMarkup('Nada para orar hoje', 'Adicione um motivo a uma categoria ou pessoa para ele entrar no sorteio diário.', '<button type="button" class="rp-primary-btn" data-pr="new-reason">Novo motivo</button>'));
    }
    const { done, total } = progressOf(groups), left = total - done;
    const finished = groups.filter(group => isPrayed(group) && !settling.has(group.id)), open = groups.filter(group => !finished.includes(group));
    if (!finished.length) doneOpen = false;
    return `
      <section class="pr-start" aria-label="Oração de hoje">
        ${left ? `<button type="button" class="rp-primary-btn pr-pray-now" data-pr="focus" data-pr-key="focus">Orar agora</button>` : `<p class="pr-complete" role="status"><span>${ICONS.check}</span>Oração de hoje completa</p>`}
        <p class="pr-start-note"><span>${esc([choiceText(), streakText()].filter(Boolean).join(' · '))}</span>${changeButton}</p>
      </section>
      ${overdueMarkup()}
      ${inboxNotice()}
      <div>${wallMarkup(`${open.length ? todayCards(open) : ''}${doneMarkup(finished)}`, true)}</div>
      ${memoryMarkup()}${left ? `<div class="pr-session-end">${finishButton()}</div>` : ''}`;
  }

  // Um passo por pessoa ou motivo, com a tela livre de todo o resto.
  const guideGroups = () => guide.map(id => store.groups().find(group => group.id === id)).filter(group => group && (group.person || activeMotives(group).length));
  // O fundo leva a cor da categoria e gira um pouco a cada passo.
  function paintAura() {
    const aura = screen.querySelector('.pr-aura'), color = store.categories().find(entry => entry.id === guideGroups()[step]?.categoryId)?.color;
    if (color === undefined) delete aura.dataset.color; else aura.dataset.color = color;
    aura.style.setProperty('--turn', step);
  }
  const HINT_KEY = 'teleios-prayer-guide-hint';
  const hintSeen = () => { try { return Boolean(localStorage.getItem(HINT_KEY)); } catch { return true; } };
  // Como nos stories: a parte esquerda da tela volta e o resto avança.
  const zone = (action, label, icon) => `<button type="button" class="pr-zone is-${action}" data-pr="guide-${action}" data-pr-key="guide-${action}" aria-label="${label}"><span>${icon}</span></button>`;
  function guideMarkup() {
    const groups = guideGroups();
    step = Math.min(step, groups.length);
    const group = groups[step], left = groups.flatMap(prayables).filter(item => !item.cycleDone).length;
    const bar = `<div class="pr-guide-top"><button type="button" class="pr-icon" data-pr="focus" data-pr-back aria-label="Sair da oração guiada" title="Sair">${ICONS.close}</button>
      <div class="pr-steps" role="img" aria-label="${group ? `Passo ${step + 1} de ${groups.length}` : 'Fim'}">${groups.map((entry, index) => `<i class="${index === step ? 'is-current' : index < step ? 'is-done' : ''}"></i>`).join('')}</div>
      <span class="pr-step-count">${group ? `${step + 1}/${groups.length}` : ''}</span>${journalButton('pr-icon pj-toggle')}</div>`;
    if (!group) return `<div class="pr-guide" tabindex="-1">${bar}<div class="pr-guide-scroll"><div class="pr-guide-page"><div class="pr-guide-body is-end"><span class="rp-empty-icon">${ICONS.prayer}</span><h1 id="prayer-title" tabindex="-1">${left ? 'Você chegou ao fim' : 'Oração de hoje completa'}</h1><p>${left ? 'Você passou por todos os motivos de hoje.' : streakText() || 'Que Deus responda conforme a vontade dele.'}</p>
        ${left ? finishButton('guide-finish', 'guide-main', 'primary') : '<button type="button" class="rp-primary-btn pr-finish" data-pr="focus" data-pr-key="guide-main">Concluir</button>'}
        ${left ? '<button type="button" class="rp-link-btn pr-guide-leave" data-pr="focus">Sair sem marcar</button>' : ''}</div>${groups.length ? zone('prev', 'Voltar', ICONS.prev) : ''}</div></div></div>`;
    const motives = activeMotives(group), single = !group.person, main = single ? motives[0] : group.person;
    const meta = single ? `${dueMarkup(main)}${lastPrayed(main) ? `<span class="pr-when">${lastPrayed(main)}</span>` : ''}` : '';
    const short = !main.notes && !updatesOf(main).length && (single || !motives.length) && main.title.length <= 60;
    return `<div class="pr-guide" tabindex="-1">${bar}
      <div class="pr-guide-scroll"><div class="pr-guide-page">
        <div class="pr-guide-body${short ? ' is-short' : ''}">
          ${categoryMarkup(group.categoryId)}
          <h1 id="prayer-title" tabindex="-1">${titleMarkup(main)}</h1>
          ${main.notes ? `<div class="pr-guide-notes md-text">${markdownHtml(main.notes)}</div>` : ''}${guideUpdateMarkup(main)}
          ${meta ? `<p class="pr-meta">${meta}</p>` : ''}
          ${!single && motives.length ? `<ul>${motives.map(item => `<li><span class="pr-guide-title">${titleMarkup(item)}</span>${item.notes ? `<div class="pr-guide-notes md-text">${markdownHtml(item.notes)}</div>` : ''}${guideUpdateMarkup(item)}${dueMarkup(item)}</li>`).join('')}</ul>` : ''}
        </div>
        ${hintSeen() ? '' : '<p class="pr-guide-hint">Toque à direita para avançar e à esquerda para voltar</p>'}
        ${step ? zone('prev', 'Voltar', ICONS.prev) : ''}${zone('next', step === groups.length - 1 ? 'Terminar' : 'Próximo', ICONS.next)}
      </div></div></div>`;
  }

  /* Motivos no mural: um envelope por categoria, mais "Todos os dias" e "Sem categoria" quando há algo neles */
  /** Cartões de um envelope: primeiro as pessoas, depois os motivos sem pessoa. */
  function cardsOf(id, name, words = [], filter = shareFilter) {
    const starred = id === 'starred', people = [], singles = [];
    const hit = (...texts) => { const all = fold(texts.join(' ')); return words.every(word => all.includes(word)); };
    for (const group of store.groups()) {
      if (!starred && (group.categoryId || 'none') !== id) continue;
      const personHit = group.person && hit(group.title, group.person.notes, name);
      const motives = activeMotives(group).filter(item => (!starred || item.starred) && passesShare(item, filter) && (personHit || hit(group.title, item.title, plainMarkdown(item.notes), ...updatesOf(item).map(entry => plainMarkdown(entry.text)), group.person ? '' : name)));
      if (!group.person) singles.push(...motives.map(item => ({ title: item.title, count: 1, markup: () => reasonCard(item, group.categoryId, { list: true, categoryId: starred ? group.categoryId : '' }) })));
      else if (motives.length || personHit && !starred && (filter === 'all' || !activeMotives(group).length && passesShare(group.person, filter))) people.push({ title: group.title, count: motives.length || 1, person: true, markup: () => personMarkup(group, { motives, list: true, showCategory: starred }) });
    }
    return [...people, ...singles];
  }
  function folders(filter = shareFilter) {
    const extra = (id, name) => ({ id, name, look: FIXED_LOOKS[id], cards: cardsOf(id, name, [], filter) });
    return [extra('starred', 'Todos os dias'), ...store.categories().map(entry => ({ ...entry, category: true, cards: cardsOf(entry.id, entry.name, [], filter) })), extra('none', 'Sem categoria')].filter(entry => entry.category && filter === 'all' || entry.cards.length);
  }
  const folderMenu = entry => entry.category && !isOrphan(entry.id) ? menuButton('category', entry.id, `Opções da categoria ${entry.name}`) : '';
  const colorOf = entry => ` data-color="${entry.look.color}"`;
  const gridMarkup = cards => `<div class="pr-grid">${cards.map(card => card.markup()).join('')}</div>`;
  const folderCount = ({ cards }) => {
    const people = cards.filter(card => card.person).length;
    return cards.length ? [people && plural(people, 'pessoa', 'pessoas'), plural(cards.reduce((sum, card) => sum + card.count, 0), 'motivo', 'motivos')].filter(Boolean).map(text => text.replace(' ', '\u00a0')).join(' · ') : 'Vazio';
  };

  // Só aparece quando há algo compartilhado; dentro dos envelopes, a escolha continua valendo.
  function shareFilterMarkup() {
    if (!store.items().some(item => !isResolved(item) && isShared(item))) { shareFilter = 'all'; return ''; }
    return `<div class="pr-chips pr-share-filter" role="group" aria-label="Filtrar por compartilhamento">${[['all', 'Todos'], ['shared', 'Compartilhados'], ['private', 'Não compartilhados']].map(([id, label]) => `<button type="button" class="pr-filter" aria-pressed="${shareFilter === id}" data-pr="share-filter" data-id="${id}" data-pr-key="share-filter-${id}">${label}</button>`).join('')}</div>`;
  }

  function listTabMarkup() {
    if (!store.items().length && !store.categories().length) return firstUseMarkup();
    const filterRow = shareFilterMarkup(), found = folders('all').find(entry => entry.id === folder), current = found && { ...found, cards: cardsOf(found.id, found.name) }, label = current ? `Buscar em ${current.name}` : 'Buscar pessoa ou motivo';
    return `
      ${current ? `<div class="pr-folder-head"${colorOf(current)}><button type="button" class="pr-icon" data-pr="folder" data-id="" data-pr-key="folder-back" aria-label="Voltar para o mural" title="Voltar para o mural">${ICONS.prev}</button>${envelopeMarkup(current.name, current.look, { className: 'is-open' }).replace(/<strong.*?<\/strong>/, '')}<h2>${esc(current.name)}</h2>${current.category ? badge(current, 'category') : ''}<span class="pr-when">${current.cards.length || shareFilter === 'all' ? folderCount(current) : ''}</span>${folderMenu(current)}</div>` : ''}
      <div class="pr-toolbar">
        <input type="search" class="rp-search-input" data-pr-search aria-label="${esc(label)}" placeholder="${esc(label)}" value="${esc(query)}">
        <div class="pr-toolbar-end">${!current || current.category && canAdd(current) ? plainButton('new-person', 'Nova pessoa') : ''}</div>
      </div>
      ${filterRow}
      <div class="pr-list" data-pr-list>${listMarkup()}</div>`;
  }

  function folderMarkup(entry) {
    const titles = entry.cards.map(card => card.title), names = titles.slice(0, 3).join(', ') + (titles.length > 3 ? ` e mais ${titles.length - 3}` : '');
    return `<article class="pr-folder"><button type="button" class="pr-folder-open" data-pr="folder" data-id="${esc(entry.id)}" data-pr-key="folder-${esc(entry.id)}" title="${esc(entry.name)}">${envelopeMarkup(entry.name, entry.look, { people: names })}<span class="pr-when">${folderCount(entry)}</span></button>${entry.category ? badge(entry, 'category') : ''}${folderMenu(entry)}</article>`;
  }
  const muralMarkup = all => wallMarkup(`<div class="pr-folders">${all.map(folderMarkup).join('')}${shareFilter === 'all' ? `<button type="button" class="pr-folder-new" data-pr="new-category" data-pr-key="new-category">${ICONS.plus}<span>Nova categoria</span></button>` : ''}</div>`, true);

  function listMarkup() {
    const words = fold(query).split(/\s+/).filter(Boolean), all = folders(), current = folders('all').find(entry => entry.id === folder);
    const nothingShared = () => `<div class="rp-empty-inline"><p>${shareFilter === 'shared' ? `Nenhum motivo compartilhado${current ? ' neste envelope' : ''}.` : `Todos os motivos ${current ? 'deste envelope ' : ''}estão compartilhados.`} <button type="button" class="rp-link-btn" data-pr="share-filter" data-id="all">Ver todos</button></p></div>`;
    const nothing = '<div class="rp-empty-inline"><p>Nada encontrado nesta busca.</p></div>';
    if (current) {
      const cards = cardsOf(current.id, words.length ? '' : current.name, words);
      if (cards.length) return wallMarkup(gridMarkup(cards));
      return words.length ? nothing : shareFilter !== 'all' ? nothingShared() : `<div class="rp-empty-inline"><p>Nenhum motivo neste envelope. ${canAdd(current) ? `<button type="button" class="rp-link-btn" data-pr="new-reason" data-id="${esc(current.id)}">Adicionar</button>` : ''}</p></div>`;
    }
    if (!words.length && !all.length) return nothingShared();
    if (!words.length) return muralMarkup(all);
    // A busca no mural alcança todos os envelopes e mostra onde cada resultado está.
    const found = all.filter(entry => entry.id !== 'starred').map(entry => ({ ...entry, cards: cardsOf(entry.id, entry.name, words) })).filter(entry => entry.cards.length);
    return found.length ? wallMarkup(found.map(entry => `<section class="pr-section"><div class="pr-section-head"${colorOf(entry)}><h2>${esc(entry.name)}</h2></div>${gridMarkup(entry.cards)}</section>`).join('')) : nothing;
  }

  function answeredMarkup() {
    const items = store.items(), people = new Map(items.map(item => [item.id, item.title])), months = new Map();
    const answered = items.filter(item => item.kind === 'reason' && isResolved(item)).sort((a, b) => b.resolvedAt.localeCompare(a.resolvedAt));
    if (!answered.length) return emptyMarkup('As respostas ficam guardadas aqui', 'Quando Deus responder a um motivo, marque-o como respondido e conte o que aconteceu.');
    for (const item of answered) { const key = dayKey(item.resolvedAt).slice(0, 7); months.set(key, [...(months.get(key) || []), item]); }
    const moment = item => {
      const count = seen.byItem.get(item.id)?.count || 0, day = dayKey(item.resolvedAt), asked = dayKey(item.createdAt || ''), wait = asked ? elapsedText(asked, day) : '';
      const facts = [wait ? `Pedido em ${esc(formatDay(asked))}` : '', count ? `orado ${plural(count, 'vez', 'vezes')}` : ''].filter(Boolean).join(' · ');
      return `<li class="pr-moment" data-answer="${esc(item.id)}"><time datetime="${day}" aria-label="Respondida em ${esc(formatDay(day))}"><strong>${Number(day.slice(8))}</strong>${esc(formatDay(day, { month: 'short' }).replace('.', ''))}</time>
        <article class="pr-card pr-answer"><div class="pr-answer-main"><div class="pr-answer-head"><button type="button" class="pr-reason-body" data-pr="edit" data-id="${esc(item.id)}" aria-label="${canEdit(item) ? 'Editar' : 'Ver'} motivo: ${esc(item.title)}"><span class="pr-reason-title">${titleMarkup(item)}</span>${badge(item)}${people.has(item.personId) ? `<span class="pr-when">${esc(people.get(item.personId))}</span>` : ''}</button></div>
        ${item.answer ? `<div class="pr-answer-text md-text">${markdownHtml(item.answer)}</div>` : canEdit(item) ? `<button type="button" class="rp-link-btn" data-pr="answer" data-id="${esc(item.id)}">Contar como foi</button>` : ''}
        ${storyButton(item)}
        ${facts ? `<p class="pr-when">${facts[0].toUpperCase()}${facts.slice(1)}</p>` : ''}</div>
        ${wait ? `<p class="pr-wait"><strong>${wait === 'no mesmo dia' ? 'No mesmo dia' : wait}</strong><span>${wait === 'no mesmo dia' ? 'do pedido' : 'até a resposta'}</span></p>` : ''}
        ${menuButton('answered', item.id, `Opções de ${item.title}`)}</article></li>`;
    };
    const first = dayKey(answered.at(-1).resolvedAt);
    return `<p class="pr-sub pr-timeline-sum">${plural(answered.length, 'resposta guardada', 'respostas guardadas')} desde ${esc(formatDay(first, { month: 'long', year: 'numeric' }))}</p>
      <div class="pr-timeline">${[...months].map(([key, list]) => `<section><div class="pr-section-head"><h2>${esc(formatDay(`${key}-01`, { month: 'long', year: 'numeric' }))}</h2></div><ol>${list.map(moment).join('')}</ol></section>`).join('')}</div>`;
  }

  function historyMarkup() {
    const events = (store.history()[month] || []).filter(event => event.d && event.t), byDay = new Map();
    for (const event of events) byDay.set(event.d, [...(byDay.get(event.d) || []), event]);
    const [year, number] = month.split('-').map(Number), first = new Date(year, number - 1, 1), days = new Date(year, number, 0).getDate();
    const prayed = events.filter(event => event.a === 'pray').length, answered = events.length - prayed, most = Math.max(1, ...[...byDay.values()].map(list => list.length));
    const cells = Array.from({ length: days }, (_, index) => {
      const day = `${month}-${String(index + 1).padStart(2, '0')}`, list = byDay.get(day) || [], count = list.length;
      const style = `${index ? '' : `grid-column-start:${first.getDay() + 1};`}${count ? `--heat:${Math.round(14 + count / most * 34)}%` : ''}`;
      return `<button type="button" class="pr-day${count ? ' has-events' : ''}${list.some(event => event.a === 'resolve') ? ' has-answer' : ''}${day === dayKey() ? ' is-today' : ''}" aria-pressed="${day === selectedDay}" data-pr="day" data-id="${day}" data-pr-key="day-${day}" aria-label="${esc(formatDay(day, { day: 'numeric', month: 'long' }))}, ${plural(count, 'registro', 'registros')}"${style ? ` style="${style}"` : ''}>${index + 1}</button>`;
    }).join('');
    const list = byDay.get(selectedDay) || [], byPerson = new Map();
    for (const event of list) byPerson.set(event.p || '', [...(byPerson.get(event.p || '') || []), event]);
    const title = formatDay(`${month}-01`, { month: 'long', year: 'numeric' });
    const stats = [[seen.streak, seen.streak === 1 ? 'dia seguido' : 'dias seguidos'], [byDay.size, byDay.size === 1 ? 'dia no mês' : 'dias no mês'], [prayed, prayed === 1 ? 'oração' : 'orações'], [answered, answered === 1 ? 'resposta' : 'respostas']];
    return `<div class="pr-stats">${stats.map(([value, label]) => `<div><strong>${value}</strong><span>${label}</span></div>`).join('')}</div>
      <div class="pr-history">
      <section class="pr-card pr-calendar" aria-label="Calendário de oração">
        <div class="pr-calendar-head"><button type="button" class="pr-icon" data-pr="month" data-id="-1" data-pr-key="month-prev" aria-label="Mês anterior">${ICONS.prev}</button><strong aria-live="polite">${esc(title)}</strong><button type="button" class="pr-icon" data-pr="month" data-id="1" data-pr-key="month-next" aria-label="Próximo mês">${ICONS.next}</button></div>
        <div class="pr-calendar-grid">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(name => `<small aria-hidden="true">${name}</small>`).join('')}${cells}</div>
      </section>
      <section class="pr-day-list"><h2>${selectedDay.startsWith(month) ? esc(formatDay(selectedDay, { weekday: 'long', day: 'numeric', month: 'long' })) : 'Escolha um dia'}</h2>
        ${list.length ? [...byPerson].map(([person, entries]) => `${person ? `<h3>${esc(person)}</h3>` : byPerson.size > 1 ? '<h3>Outros motivos</h3>' : ''}<ul>${entries.map(event => `<li><span class="pr-event${event.a === 'resolve' ? ' is-answered' : ''}">${event.a === 'resolve' ? ICONS.answered : ICONS.check}</span><span>${esc(event.t)}${event.a === 'resolve' ? ' <span class="pr-chip is-answered">Respondida</span>' : ''}</span></li>`).join('')}</ul>`).join('') : '<p class="pr-sub">Nenhum registro neste dia.</p>'}
      </section></div>`;
  }

  // Menus: as ações menos usadas saem da linha e ganham nome.
  function menuItems(kind, id) {
    const item = store.items().find(entry => entry.id === id), received = isSharedId(id), locked = Boolean(item) && !canEdit(item);
    const edit = locked ? ['edit', 'Ver detalhes', ICONS.list] : ['edit', 'Editar', ICONS.edit], swap = ['swap', 'Trocar por outro hoje', ICONS.swap];
    // Só o dono exclui; quem recebeu pode sair do compartilhamento.
    const past = kind !== 'head' && share?.hasHistory('prayer', shareId(id, kind), item ? parentsOf(item) : []);
    const last = [...(past ? [[kind === 'category' ? 'log-category' : 'log', 'Histórico de alterações', HISTORY_ICON]] : []), ...(share ? [[kind === 'category' ? 'share-category' : 'share', share.label(id), ICONS.share]] : []), ...(received ? [] : [[kind === 'category' ? 'delete-category' : 'delete-item', 'Excluir', ICONS.trash, true]])];
    if (kind === 'head') return [
      ...(tab === 'today' && store.items().length && !draft ? [['choose', 'Mudar os pedidos de hoje', ICONS.list], ...(store.sessionChoice().mode === 'random' ? [['shuffle', 'Sortear outros para hoje', ICONS.swap]] : []), ['reset', 'Começar novo ciclo', ICONS.reopen]] : []),
      ['new-person', 'Nova pessoa', ICONS.person], ['new-category', 'Nova categoria', ICONS.tag], ...(share ? [['share-all', 'Compartilhar tudo ou uma parte', ICONS.share]] : [])
    ];
    if (kind === 'category') return [...(canAdd({ id }) ? [['new-reason', 'Novo motivo aqui', ICONS.plus], ['edit-category', 'Nome e envelope', ICONS.edit]] : []), ...last];
    if (kind.startsWith('person')) return [...(locked ? [] : [['add', 'Adicionar motivo', ICONS.plus]]), edit, ...(kind === 'person-today' ? [swap] : []), ...last];
    if (kind === 'answered') return [...(locked ? [edit, ['story', 'Ver a história', ICONS.story]] : [['answer', item?.answer ? 'Editar a resposta' : 'Contar como foi', ICONS.edit], ['story', 'Ver a história', ICONS.story], ['reopen', 'Voltar a orar', ICONS.reopen]]), ...last];
    return [...(locked ? updatesOf(item).length ? [['story', 'Ver a história', ICONS.story]] : [] : [['update', 'Registrar novidade', ICONS.story]]), ...(kind === 'reason-list' ? [['pray', item?.cycleDone ? 'Desmarcar oração' : 'Marcar como orado', ICONS.prayed]] : []), ...(locked ? [] : [['resolve', kind === 'reason-list' ? 'Responder e contar como foi' : 'Marcar como respondida', ICONS.answered]]), ['star', item?.starred ? 'Não orar todos os dias' : 'Orar todos os dias', ICONS.star], edit, ...(kind === 'reason-today' ? [swap] : []), ...last];
  }
  function closeMenu(restore = false) {
    if (!menu) return;
    menu.anchor.setAttribute('aria-expanded', 'false');
    menu.element.remove();
    if (restore) menu.anchor.focus({ preventScroll: true });
    menu = null;
    if (stale) { stale = false; queueMicrotask(render); }
  }
  function openMenu(anchor, clientX = null, clientY = null) {
    const atCursor = typeof clientX === 'number' && typeof clientY === 'number';
    const same = menu?.anchor === anchor;
    closeMenu();
    if (same && !atCursor) return;
    const { menu: kind, id } = anchor.dataset, element = document.createElement('div');
    element.className = 'pr-menu';
    element.setAttribute('role', 'menu');
    element.innerHTML = menuItems(kind, id).map(([action, label, icon, danger]) => `<button type="button" role="menuitem"${danger ? ' class="is-danger"' : ''} data-pr="${action}" data-id="${esc(id)}">${icon}<span>${esc(label)}</span></button>`).join('');
    screen.append(element);
    const { offsetWidth: width, offsetHeight: height } = element;
    if (atCursor) {
      element.style.left = `${Math.max(8, Math.min(clientX, innerWidth - width - 8))}px`;
      element.style.top = `${clientY + 4 + height > innerHeight - 8 ? Math.max(8, clientY - height - 4) : clientY + 4}px`;
    } else {
      const box = anchor.getBoundingClientRect();
      element.style.left = `${Math.max(8, Math.min(box.right - width, innerWidth - width - 8))}px`;
      element.style.top = `${box.bottom + 4 + height > innerHeight - 8 ? Math.max(8, box.top - height - 4) : box.bottom + 4}px`;
    }
    anchor.setAttribute('aria-expanded', 'true');
    menu = { anchor, element };
    element.querySelector('button')?.focus({ preventScroll: true });
  }

  async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request('screen'); if (!focusMode) releaseWake(); } catch { /* A tela pode apagar normalmente. */ } }
  function releaseWake() { wakeLock?.release?.().catch(() => {}); wakeLock = null; }
  function setFocus(active) {
    focusMode = active;
    if (active) {
      const groups = todayGroups();
      guide = groups.map(group => group.id);
      step = Math.max(0, groups.findIndex(group => prayables(group).some(item => !item.cycleDone)));
      void keepAwake();
    } else releaseWake();
    render();
    screen.scrollTop = 0;
    (screen.querySelector(active ? '#prayer-title' : '[data-pr-key="focus"]') || screen.querySelector('[data-pr-key="tab-today"]'))?.focus({ preventScroll: true });
  }
  function prayAll(groups) {
    const ids = groups.flatMap(prayables).filter(entry => !entry.cycleDone).map(entry => entry.id);
    if (!mutate(() => store.apply(ids, 'pray'))) return false;
    showToast('Oração de hoje registrada.', { actionLabel: 'Desfazer', onAction: () => mutate(() => store.apply(ids, 'unpray')) });
    return true;
  }
  function moveGuide(delta) {
    const next = Math.min(guideGroups().length, Math.max(0, step + delta));
    if (next === step) return;
    step = next;
    try { localStorage.setItem(HINT_KEY, '1'); } catch { /* Sem espaço, a dica só aparece de novo. */ }
    render();
    screen.querySelector('.pr-guide-scroll').scrollTop = 0;
    screen.querySelector('#prayer-title')?.focus({ preventScroll: true });
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) screen.querySelector('.pr-guide-body').animate([{ opacity: 0, transform: `translateX(${delta * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2, .7, .3, 1)' });
  }

  function setTab(id, inside = '', filter = 'all') { tab = id; folder = inside; shareFilter = filter; query = ''; draft = null; adding = null; doneOpen = false; settling.clear(); if (id === 'history') { month = dayKey().slice(0, 7); selectedDay = dayKey(); } render(); screen.scrollTop = 0; }
  function openFolder(id) {
    const from = folder;
    if (!from) rootTop = screen.scrollTop;
    const envelope = id && !from && !screen.hidden && screen.querySelector(`[data-pr-key="folder-${CSS.escape(id)}"] .env`);
    const play = envelope && playOpening(envelope, screen);
    setTab('list', id, shareFilter);
    if (play) play();
    if (!id) screen.scrollTop = rootTop;
    screen.querySelector(`[data-pr-key="folder-${CSS.escape(id ? 'back' : from)}"]`)?.focus({ preventScroll: true });
  }

  function onClick(event) {
    const button = event.target.closest('[data-pr]');
    if (!button) { closeMenu(); return; }
    // Arrastar já mudou o passo, e segurar a tela não é um toque.
    if (event.detail && button.matches('.pr-zone') && (swipe?.moved || swipe?.held)) return;
    if (button.dataset.pr === 'menu') { openMenu(button); return; }
    closeMenu();
    const { pr: action, id } = button.dataset, item = store.items().find(entry => entry.id === id);
    const actions = {
      tab: () => setTab(id),
      pray: () => togglePrayed(id, item),
      'toggle-done': () => { doneOpen = !doneOpen; render(); },
      memory: () => { setTab('answered'); const moment = screen.querySelector(`[data-answer="${CSS.escape(id)}"]`); moment?.scrollIntoView({ block: 'center' }); moment?.querySelector('.pr-reason-body').focus({ preventScroll: true }); },
      star: () => mutate(() => store.apply([id], 'star')),
      resolve: () => item && openAnswerDialog(item),
      'answered-now': () => item && mutate(() => store.apply([id], 'resolve')) && answeredToast(id),
      story: () => item && openStoryDialog(id),
      update: () => item && openStoryDialog(id, { write: true }),
      overdue: () => item && openOverdueDialog(item),
      'change-due': () => item && openDateDialog(item),
      'clear-due': () => item && clearDue(item),
      more: () => { if (!expanded.delete(id)) expanded.add(id); render(); },
      answer: () => item && openAnswerDialog(item),
      'delete-item': () => item && confirmDelete(item),
      share: () => item && share.open({ kind: 'prayer', id: shareId(id), title: item.title, parents: parentsOf(item) }),
      'share-category': () => share.open({ kind: 'prayer', id: shareId(id, 'category'), title: store.categories().find(entry => entry.id === id)?.name }),
      log: () => item && share.openHistory({ kind: 'prayer', id: shareId(id), title: item.title }),
      'log-category': () => share.openHistory({ kind: 'prayer', id: shareId(id, 'category'), title: store.categories().find(entry => entry.id === id)?.name }),
      'share-all': () => share.open({ kind: 'prayer' }),
      journal: () => journal.toggle(),
      choose: () => { if (isReadOnly()) { showToast('Conecte-se à internet para alterar suas orações.'); return; } draft = { ...store.sessionChoice(), full: true }; render(); screen.scrollTop = 0; screen.querySelector(`[data-pr-key="choice-mode-${draft.mode}"]`)?.focus({ preventScroll: true }); },
      'choice-full': () => { draft.full = true; render(); screen.querySelector(`[data-pr-key="choice-mode-${draft.mode}"]`)?.focus({ preventScroll: true }); },
      'choice-mode': () => { const now = store.sessionChoice(); draft.ids = id === now.mode ? now.ids : []; draft.mode = id; render(); },
      'choice-size': () => { draft.size = Number(id); render(); },
      'choice-pick': () => { draft.ids = draft.ids.includes(id) ? draft.ids.filter(other => other !== id) : [...draft.ids, id]; render(); },
      'choice-cancel': () => { draft = null; render(); screen.querySelector('[data-pr-key="choose"]')?.focus({ preventScroll: true }); },
      'choice-save': saveChoice,
      folder: () => openFolder(id),
      'share-filter': () => { shareFilter = id; render(); screen.querySelector(`[data-pr-key="share-filter-${id}"]`)?.focus({ preventScroll: true }); },
      'guide-prev': () => moveGuide(-1),
      'guide-next': () => moveGuide(1),
      reopen: () => mutate(() => store.apply([id], 'reopen'), 'O motivo voltou para a lista.'),
      edit: () => item && openItemDialog(item),
      add: () => { adding = id; render(); screen.querySelector('.pr-inline-add input')?.focus(); },
      'cancel-add': () => { adding = null; render(); },
      swap: () => mutate(() => { if (!store.swap(id)) throw new Error('Não há outra pessoa ou motivo pendente para trocar.'); }),
      shuffle: () => mutate(() => store.reshuffle()),
      finish: () => prayAll(store.today()),
      'guide-finish': () => { if (prayAll(guideGroups())) setFocus(false); },
      reset: () => confirmDialog({ title: 'Começar um novo ciclo?', message: 'Tudo o que foi orado volta a ficar pendente. As respostas e o histórico continuam guardados.', confirmLabel: 'Começar', destructive: false, onConfirm: () => mutate(() => store.resetCycle()) }),
      focus: () => setFocus(!focusMode),
      organize: () => setTab('list', 'none'),
      day: () => { selectedDay = id; render(); },
      month: () => { const [year, number] = month.split('-').map(Number); month = dayKey(new Date(year, number - 1 + Number(id), 1)).slice(0, 7); render(); },
      'new-reason': () => openNewReason(id),
      'new-person': () => openItemDialog({ kind: 'person', categoryId: currentCategory() }),
      'new-category': () => openEnvelopeDialog({ makeDialog, closeIcon: ICONS.close, index: store.categories().length, onSave: saveCategory }),
      'edit-category': () => openEnvelopeDialog({ makeDialog, closeIcon: ICONS.close, category: store.categories().find(entry => entry.id === id), onSave: saveCategory }),
      wall: () => { wall = id; try { localStorage.setItem(WALL_KEY, id); } catch { /* sem espaço: vale só agora */ } render(); },
      'delete-category': () => confirmDialog({ title: 'Excluir esta categoria?', message: 'As pessoas e os motivos dela não serão apagados: ficam em “Sem categoria”.', confirmLabel: 'Excluir', onConfirm: () => mutate(() => store.removeCategory(id)) })
    };
    actions[action]?.();
  }

  function onSubmit(event) {
    if (!event.target.matches('[data-pr-form="add"]')) return;
    event.preventDefault();
    const personId = event.target.dataset.id, title = event.target.elements.title.value;
    if (mutate(() => store.saveItem({ title, personId }))) screen.querySelector('.pr-inline-add input')?.focus();
  }

  const currentCategory = () => tab === 'list' && folder && !['none', 'starred'].includes(folder) && canAdd({ id: folder }) ? folder : '';
  function openNewReason(categoryId = '') { openItemDialog({ kind: 'reason', categoryId: categoryId || currentCategory() }); }

  // O erro volta para a janela, que mostra a mensagem ao lado do nome.
  function saveCategory(input) {
    if (isReadOnly()) throw new Error('Sem conexão, só é possível ler.');
    store.saveCategory(input);
    render();
  }

  function makeDialog(markup) {
    const dialog = document.createElement('dialog');
    dialog.className = 'app-modal-dialog rp-modal-dialog pr-dialog';
    dialog.innerHTML = markup;
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove());
    dialog.addEventListener('click', event => { if (event.target.closest('[data-pr-cancel]')) dialog.close(); });
    dialog.showError = message => { const box = dialog.querySelector('.rp-modal-error'); box.textContent = message; box.hidden = !message; };
    dialog.showModal();
    return dialog;
  }

  const saveError = error => error.name === 'QuotaExceededError' ? 'Não há espaço neste navegador para salvar.' : error.message;

  function confirmDelete(item, after = () => {}) {
    const isPerson = item.kind === 'person', motives = store.items().filter(entry => entry.personId === item.id).length;
    confirmDialog({ title: isPerson ? 'Excluir esta pessoa?' : 'Excluir este motivo?', message: `${motives ? `${plural(motives, 'motivo dela também será excluído', 'motivos dela também serão excluídos')}. ` : ''}O histórico de oração é mantido.`, confirmLabel: 'Excluir', onConfirm: () => { after(); mutate(() => store.removeItem(item.id), 'Excluído.'); } });
  }

  /** Do pedido à resposta, na ordem em que aconteceu. */
  function storyMarkup(item, { editable = false } = {}) {
    const updates = updatesOf(item), created = item.createdAt ? dayKey(item.createdAt) : '';
    // Uma novidade pode ter data anterior ao cadastro; aí a data do pedido só confundiria.
    const since = created && (!updates.length || created <= updates[0].date) ? created : '';
    const entry = (kind, label, day, text, action = '') => `<li class="is-${kind}"><div class="pr-story-head"><span>${label ? `<strong>${label}</strong>` : ''}${day ? `<time datetime="${esc(day)}">${esc(formatDay(day))}</time>` : ''}</span>${action}</div>${text ? `<div class="pr-story-text md-text">${markdownHtml(text)}</div>` : ''}</li>`;
    return `<ol class="pr-story">${entry('request', 'Pedido', since, item.notes)}${updates.map(update => entry('update', '', update.date, update.text, editable ? `<button type="button" class="pr-icon" data-story-edit="${esc(update.id)}" aria-label="Editar a novidade de ${esc(formatDay(update.date))}" title="Editar">${ICONS.edit}</button>` : '')).join('')}${isResolved(item) ? entry('answer', 'Deus respondeu', dayKey(item.resolvedAt), item.answer) : ''}</ol>`;
  }

  function openStoryDialog(id, { write = false, onClose = () => {} } = {}) {
    const find = () => store.items().find(entry => entry.id === id), first = find(), editable = !isReadOnly() && canEdit(first);
    if (write && !editable) { showToast('Conecte-se à internet para alterar suas orações.'); return; }
    const count = seen.byItem.get(id)?.count || 0, person = store.items().find(entry => entry.id === first.personId);
    const dialog = makeDialog(`<div class="app-modal-card rp-modal-card"><div class="rp-modal-head"><h2>História do motivo</h2><button type="button" class="rp-icon-btn" data-pr-cancel aria-label="Fechar">${ICONS.close}</button></div>
      <div><p class="pr-dialog-subject">${esc(first.title)}</p><p class="pr-when">${[person && esc(person.title), count && `Orado ${plural(count, 'vez', 'vezes')}`].filter(Boolean).join(' · ')}</p></div>
      <div data-story></div>
      ${editable ? `<form class="pr-story-form" novalidate><h3 data-story-title></h3>
        <label class="rp-field"><span>O que aconteceu?</span><textarea data-markdown name="text" rows="3" maxlength="10000" placeholder="Ex.: a cirurgia foi marcada"></textarea></label>
        <label class="rp-field pr-story-date"><span>Data</span><input type="date" name="date" max="${dayKey()}"></label>
        <p class="rp-modal-error" role="alert" hidden></p>
        <div class="pr-dialog-actions"><button type="button" class="rp-secondary-btn is-danger" data-story-delete>Excluir</button><span></span><button type="button" class="rp-secondary-btn" data-story-cancel>Cancelar</button><button type="submit" class="rp-primary-btn"></button></div></form>` : ''}</div>`);
    const form = dialog.querySelector('form'), box = dialog.querySelector('[data-story]');
    let editing = null;
    const draw = () => { const item = find(); if (item) box.innerHTML = storyMarkup(item, { editable }); else dialog.close(); };
    const edit = update => {
      editing = update;
      // Respondido, a história é para reler: os campos só aparecem para editar.
      form.hidden = !update && !write && isResolved(find() || first);
      form.elements.text.value = update?.text || '';
      form.elements.date.value = update?.date || dayKey();
      form.querySelector('[data-story-title]').textContent = update ? 'Editar novidade' : 'Nova novidade';
      form.querySelector('[type="submit"]').textContent = update ? 'Salvar' : 'Registrar';
      for (const button of form.querySelectorAll('[data-story-delete], [data-story-cancel]')) button.hidden = !update;
      dialog.showError('');
    };
    const change = action => { try { action(); } catch (error) { dialog.showError(saveError(error)); return; } edit(null); draw(); render(); };
    draw();
    dialog.addEventListener('close', onClose);
    if (!editable) return;
    edit(null);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const { text, date } = form.elements, now = editing && updatesOf(find()).find(entry => entry.id === editing.id);
      // Com a janela aberta, a novidade pode ter mudado em outro aparelho: só vai o que foi alterado aqui.
      const input = now ? { text: mergeText(editing.text, text.value.trim(), now.text), date: date.value === editing.date ? now.date : date.value } : { text: text.value, date: date.value };
      if (!text.value.trim()) text.focus();
      change(() => store.saveUpdate(id, { id: editing?.id, ...(text.value.trim() ? input : { ...input, text: '' }) }));
    });
    dialog.addEventListener('click', event => {
      const target = event.target.closest('[data-story-edit]');
      if (target) { edit(updatesOf(find()).find(entry => entry.id === target.dataset.storyEdit)); form.elements.text.focus(); }
      else if (event.target.closest('[data-story-cancel]')) edit(null);
      else if (event.target.closest('[data-story-delete]')) { const { id: updateId } = editing; confirmDialog({ title: 'Excluir esta novidade?', message: 'O motivo e as outras novidades continuam guardados.', confirmLabel: 'Excluir', onConfirm: () => change(() => store.removeUpdate(id, updateId)) }); }
    });
    if (write) form.elements.text.focus();
  }

  /* Prazo vencido */
  function setDue(item, dueDate, message) {
    const before = item.dueDate;
    if (mutate(() => store.saveItem({ id: item.id, dueDate }))) showToast(message, { actionLabel: 'Desfazer', onAction: () => mutate(() => store.saveItem({ id: item.id, dueDate: before })) });
  }
  const clearDue = item => setDue(item, '', 'O motivo continua na lista, sem prazo.');
  function openOverdueDialog(item) {
    const dialog = makeDialog(`<div class="app-modal-card rp-modal-card"><div class="rp-modal-head"><h2>Deus respondeu?</h2><button type="button" class="rp-icon-btn" data-pr-cancel aria-label="Fechar">${ICONS.close}</button></div>
      <div><p class="pr-dialog-subject">${esc(item.title)}</p><p class="pr-when">O prazo era ${esc(formatDay(item.dueDate))}.</p></div>
      <div class="pr-overdue-choices"><button type="button" class="rp-primary-btn" data-choice="answer">Sim, respondeu</button><button type="button" class="rp-secondary-btn" data-choice="date">Mudar a data</button><button type="button" class="rp-secondary-btn" data-choice="clear">Continuar sem prazo</button></div></div>`);
    dialog.addEventListener('click', event => {
      const choice = event.target.closest('[data-choice]')?.dataset.choice;
      if (!choice) return;
      dialog.close();
      ({ answer: openAnswerDialog, date: openDateDialog, clear: clearDue })[choice](item);
    });
  }
  function openDateDialog(item) {
    if (isReadOnly()) { showToast('Conecte-se à internet para alterar suas orações.'); return; }
    const dialog = makeDialog(`<form class="app-modal-card rp-modal-card" novalidate><div class="rp-modal-head"><h2>Mudar a data</h2><button type="button" class="rp-icon-btn" data-pr-cancel aria-label="Fechar">${ICONS.close}</button></div>
      <p class="pr-dialog-subject">${esc(item.title)}</p>
      <label class="rp-field"><span>Novo prazo</span><input type="date" name="date" min="${dayKey()}"></label>
      <p class="rp-modal-error" role="alert" hidden></p>
      <div class="pr-dialog-actions"><span></span><button type="submit" class="rp-primary-btn">Salvar</button></div></form>`);
    const field = dialog.querySelector('input');
    field.focus();
    dialog.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      if (!(daysUntil(field.value) >= 0) || !field.value) { dialog.showError('Escolha uma data a partir de hoje.'); field.focus(); return; }
      dialog.close();
      setDue(item, field.value, `Novo prazo: ${formatDay(field.value)}.`);
    });
  }

  const answeredToast = id => showToast('Oração respondida. Ela fica guardada em Respondidas.', { actionLabel: 'Desfazer', onAction: () => mutate(() => store.apply([id], 'reopen')) });
  function openAnswerDialog(item) {
    if (isReadOnly()) { showToast('Conecte-se à internet para alterar suas orações.'); return; }
    const resolved = isResolved(item);
    const dialog = makeDialog(`<form class="app-modal-card rp-modal-card"><div class="rp-modal-head"><h2>${resolved ? 'Como foi a resposta' : 'Oração respondida'}</h2><button type="button" class="rp-icon-btn" data-pr-cancel aria-label="Fechar">${ICONS.close}</button></div>
      <p class="pr-dialog-subject">${esc(item.title)}</p>
      ${updatesOf(item).length ? `<div class="pr-story-recap" tabindex="0" role="region" aria-label="História até aqui">${storyMarkup({ ...item, resolvedAt: '' })}</div>` : ''}
      <label class="rp-field"><span>Como Deus respondeu? (opcional)</span><textarea data-markdown name="answer" rows="4" maxlength="10000" placeholder="Conte o que aconteceu, para lembrar e agradecer depois">${esc(item.answer)}</textarea></label>
      <p class="rp-modal-error" role="alert" hidden></p>
      <div class="pr-dialog-actions"><span></span><button type="submit" class="rp-primary-btn">${resolved ? 'Salvar' : 'Marcar como respondida'}</button></div></form>`);
    dialog.querySelector('textarea').focus();
    dialog.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      const answer = event.target.elements.answer.value.trim();
      try { if (resolved) store.saveItem({ id: item.id, answer }); else store.apply([item.id], 'resolve', { answer }); } catch (error) { dialog.showError(saveError(error)); return; }
      dialog.close();
      render();
      if (!resolved) answeredToast(item.id);
    });
  }

  function openItemDialog(item) {
    if (isReadOnly()) { showToast('Conecte-se à internet para alterar suas orações.'); return; }
    const isPerson = item.kind === 'person', existing = Boolean(item.id), stats = seen.byItem.get(item.id), locked = !canEdit(item), received = isSharedId(item.id);
    // Um item guardado fica com o seu dono; só um novo pode nascer na lista de outra pessoa.
    const fits = entry => existing ? ownerOf(entry.id) === ownerOf(item.id) : canEdit(entry);
    const categories = store.categories().filter(entry => entry.id === item.categoryId || fits(entry) && !isOrphan(entry.id));
    const people = store.items().filter(entry => entry.kind === 'person' && (entry.id === item.personId || fits(entry))).sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
    const title = locked ? isPerson ? 'Pessoa' : 'Motivo' : `${existing ? 'Editar' : isPerson ? 'Nova' : 'Novo'} ${isPerson ? 'pessoa' : 'motivo'}`;
    const dialog = makeDialog(`
      <form class="app-modal-card rp-modal-card" novalidate>
        <div class="rp-modal-head"><h2>${title}</h2><button type="button" class="rp-icon-btn" data-pr-cancel aria-label="Fechar">${ICONS.close}</button></div>
        <label class="rp-field"><span>${isPerson ? 'Nome' : 'Motivo'}</span><input name="title" maxlength="300" autocomplete="off" placeholder="${isPerson ? 'Nome da pessoa' : 'Pelo que vamos orar?'}" value="${esc(item.title)}"></label>
        <div class="pr-fields">
        ${isPerson ? '' : `<label class="rp-field"><span>Pessoa</span><select name="personId">${received && item.personId ? '' : '<option value="">Nenhuma</option>'}${people.map(person => `<option value="${esc(person.id)}"${person.id === item.personId ? ' selected' : ''}>${esc(person.title)}</option>`).join('')}${received ? '' : '<option value="+">Nova pessoa…</option>'}</select></label>`}
        <label class="rp-field" data-pr-category-field><span>Categoria</span><select name="categoryId">${received ? '' : '<option value="">Sem categoria</option>'}${categories.map(entry => `<option value="${esc(entry.id)}"${entry.id === item.categoryId ? ' selected' : ''}>${esc(entry.name)}</option>`).join('')}${received ? '' : '<option value="+">Criar categoria…</option>'}</select></label>
        <label class="rp-field" data-pr-new-person hidden><span>Nome da pessoa</span><input name="newPerson" maxlength="300" autocomplete="off" placeholder="Ex.: Ana"></label>
        <label class="rp-field" data-pr-new-category hidden><span>Nome da categoria</span><input name="newCategory" maxlength="100" autocomplete="off" placeholder="Ex.: Família, igreja, missões"></label>
        ${isPerson ? '' : `<label class="rp-field"><span>Prazo (opcional)</span><input type="date" name="dueDate" value="${esc(item.dueDate)}"></label>
        <label class="rp-checkbox-label pr-daily-field"><input type="checkbox" name="starred"${item.starred ? ' checked' : ''}> Orar todos os dias</label>`}
        </div>
        <div class="rp-field"><span class="pr-notes-head"><label for="pr-notes-field">Anotações</label>${existing && !locked && isPerson ? '<button type="button" class="rp-link-btn" data-pr-update>+ Novidade de hoje</button>' : ''}</span><textarea data-markdown id="pr-notes-field" name="notes" rows="${existing ? 4 : 2}" maxlength="10000" placeholder="${isPerson ? 'Detalhes e novidades' : 'Detalhes do pedido'}">${esc(item.notes)}</textarea></div>
        ${isPerson || !existing || locked && !updatesOf(item).length ? '' : '<div class="pr-story-field" data-pr-story></div>'}
        ${isResolved(item) ? `<label class="rp-field"><span>Como Deus respondeu</span><textarea data-markdown name="answer" rows="3" maxlength="10000">${esc(item.answer)}</textarea></label>` : ''}
        ${stats ? `<p class="pr-when">Orado ${plural(stats.count, 'vez', 'vezes')}, a última em ${esc(formatDay(stats.last))}.</p>` : ''}
        <p class="rp-modal-error" role="alert" hidden></p>
        ${locked ? '<p class="share-help">Você pode ver este item, mas só quem compartilhou pode mudar.</p>' : ''}
        <div class="pr-dialog-actions"${locked ? ' hidden' : ''}>${existing && !received ? '<button type="button" class="rp-secondary-btn is-danger" data-pr-delete>Excluir</button>' : ''}<span></span>${existing ? '' : '<button type="submit" class="rp-secondary-btn" data-pr-again>Salvar e criar outro</button>'}<button type="submit" class="rp-primary-btn">Salvar</button></div>
      </form>`);
    const form = dialog.querySelector('form'), fields = form.elements;
    // O motivo de uma pessoa usa sempre a categoria dela; uma pessoa nova escolhe a sua aqui.
    const sync = () => {
      const person = fields.personId?.value || '', own = !person || person === '+';
      dialog.querySelector('[data-pr-new-person]').hidden = person !== '+';
      dialog.querySelector('[data-pr-category-field]').hidden = !own;
      dialog.querySelector('[data-pr-new-category]').hidden = !own || fields.categoryId.value !== '+';
    };
    form.addEventListener('change', event => {
      sync();
      if (event.target.value === '+') ({ personId: fields.newPerson, categoryId: fields.newCategory })[event.target.name]?.focus();
    });
    sync();
    if (locked) { for (const field of form.querySelectorAll('input, textarea, select')) if (field.matches('select, [type=checkbox], [type=date]')) field.disabled = true; else field.readOnly = true; }
    if (!existing) fields.title.focus();
    // Enter salva e fecha; "criar outro" só pelo próprio botão.
    form.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches('input:not([type="checkbox"])')) { event.preventDefault(); form.requestSubmit(form.querySelector('.rp-primary-btn')); } });
    const storyField = dialog.querySelector('[data-pr-story]');
    const drawStory = () => {
      const now = store.items().find(entry => entry.id === item.id), updates = updatesOf(now), last = updates.at(-1);
      if (storyField) storyField.innerHTML = `<div><strong>Novidades</strong><p>${last ? `<b>${esc(shortDay(last.date))}</b> ${esc(plainMarkdown(last.text))}` : 'Registre o que for acontecendo, com data.'}</p></div><button type="button" class="rp-secondary-btn rp-btn-sm">${last ? `Ver a história (${updates.length})` : 'Registrar novidade'}</button>`;
    };
    drawStory();
    storyField?.addEventListener('click', event => { if (event.target.closest('button')) openStoryDialog(item.id, { write: !updatesOf(store.items().find(entry => entry.id === item.id)).length, onClose: () => { drawStory(); storyField.querySelector('button').focus(); } }); });
    dialog.querySelector('[data-pr-update]')?.addEventListener('click', () => {
      const line = `${new Date().toLocaleDateString('pt-BR')}: `, notes = fields.notes.value.trimEnd();
      fields.notes.value = `${line}${notes ? `\n${notes}` : ''}`;
      fields.notes.focus();
      fields.notes.setSelectionRange(line.length, line.length);
      fields.notes.scrollTop = 0;
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (locked) return;
      dialog.showError('');
      try {
        if (!fields.title.value.trim()) { fields.title.focus(); throw new Error(isPerson ? 'Escreva o nome da pessoa.' : 'Escreva o motivo.'); }
        let personId = fields.personId?.value || '';
        if (personId === '+' && !fields.newPerson.value.trim()) { fields.newPerson.focus(); throw new Error('Escreva o nome da pessoa.'); }
        const categoryId = personId && personId !== '+' ? '' : fields.categoryId.value === '+' ? store.saveCategory({ name: fields.newCategory.value }).id : fields.categoryId.value;
        if (personId === '+') personId = store.saveItem({ kind: 'person', title: fields.newPerson.value, categoryId }).id;
        const input = { kind: item.kind, title: fields.title.value.trim(), notes: fields.notes.value.trim(), categoryId, personId, ...(isPerson ? {} : { dueDate: fields.dueDate.value, starred: fields.starred.checked }), ...(fields.answer ? { answer: fields.answer.value.trim() } : {}) };
        const now = existing && store.items().find(entry => entry.id === item.id);
        if (existing && !now) throw new Error('Este item não está mais na sua lista.');
        // Com a janela aberta, outra pessoa pode ter mudado o item: só vai o que foi alterado aqui.
        if (existing) for (const [name, value] of Object.entries(input)) {
          const was = item[name] ?? (typeof value === 'string' ? '' : value);
          if (value === was) delete input[name];
          else if (['title', 'notes', 'answer'].includes(name)) input[name] = mergeText(was, value, String(now[name] || ''));
        }
        store.saveItem({ ...(existing ? { id: item.id } : {}), ...input });
        dialog.close();
        render();
        if (!existing) showToast(isPerson ? 'Pessoa adicionada.' : 'Motivo adicionado.');
        if (event.submitter?.matches('[data-pr-again]')) openItemDialog({ kind: item.kind, personId, categoryId });
      } catch (error) { dialog.showError(saveError(error)); }
    });
    dialog.querySelector('[data-pr-delete]')?.addEventListener('click', () => confirmDelete(item, () => dialog.close()));
  }

  function open() {
    ensureScreen();
    screen.hidden = false;
    document.body.classList.add('prayer-open');
    render();
  }

  function close() {
    if (!screen || screen.hidden) return;
    closeMenu();
    journal.leave(screen);
    focusMode = false;
    adding = null;
    draft = null;
    releaseWake();
    screen.classList.remove('is-focus');
    screen.hidden = true;
    document.body.classList.remove('prayer-open');
    syncNav();
  }

  function openItem(id) {
    const item = store.items().find(entry => entry.id === id);
    if (!item) return;
    if (isResolved(item)) setTab('answered');
    else setTab('list', store.categories().some(entry => entry.id === item.categoryId) ? item.categoryId : 'none');
    openItemDialog(item);
  }

  function searchEntries() {
    const items = store.items(), names = new Map([...items.map(item => [item.id, item.title]), ...store.categories().map(entry => [entry.id, entry.name])]);
    return items.map(item => ({ id: item.id, title: item.title, detail: [names.get(item.personId), names.get(item.categoryId), isResolved(item) ? 'Respondida' : ''].filter(Boolean).join(' · ') }));
  }

  function getSummaryStats() {
    if (!store.items().length) return { meta: 'Comece sua lista' };
    if (store.sessionChoice().pending) return { meta: 'Escolha por quem orar hoje' };
    const { done, total } = progressOf(store.today({ peek: true }));
    return { meta: !total ? 'Ciclo completo' : done === total ? 'Oração de hoje completa' : 'Motivos de hoje para orar' };
  }

  function getStreak() {
    const { streak, today } = store.insights();
    return { days: streak, today };
  }

  /** Atalhos de "orar hoje" vão direto à sessão do dia, sem passar pelo mural. */
  function openToday() { if (focusMode) setFocus(false); setTab('today'); }
  function writeJournal() { openJournalEntry(); journal.writeToday(); }
  function openGuided() { openToday(); if (todayGroups().length) setFocus(true); }

  function openHistory(day) { if (focusMode) setFocus(false); setTab('history'); month = day.slice(0, 7); selectedDay = day; render(); }

  /** Onde a pessoa está dentro da Oração, para os botões de voltar e avançar. */
  const getPlace = () => focusMode ? 'guided' : tab === 'list' && folder ? `folder:${folder}` : tab === 'journal' && journal.isReading() ? 'page' : '';
  function setPlace(place) {
    if (focusMode !== (place === 'guided')) setFocus(place === 'guided');
    const id = place.startsWith('folder:') ? place.slice(7) : '';
    if (id !== folder) openFolder(id);
    // No celular, a página aberta do caderno também é um lugar.
    if (tab === 'journal') journal.setReading(place === 'page');
  }

  return { open, openToday, openHistory, openGuided, writeJournal, close, getPlace, setPlace, openJournalEntry, searchJournal: journal.searchEntries, refreshJournal: journal.refresh, render, refresh, openItem, openNewReason, searchEntries, getSummaryStats, getStreak };
}
