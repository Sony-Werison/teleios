// Atalhos da tela inicial. Um atalho é automático (segue uma condição, como a
// próxima pregação) ou manual (aponta para um item específico).
import { normalizeSearchText } from './quick-search.js';

export const HOME_SHORTCUTS_KEY = 'canvas-biblico-home-shortcuts-v1';
export const RECENTS_KEY = 'canvas-biblico-recents-v1';
export const MAX_SHORTCUTS = 8;
export const MAX_GROUP = 10;
const DEFAULT_GROUP = 5;

// Em "grouped" a pessoa escolhe quantos itens o cartão junta. As pregações marcadas aparecem todas.
export const AUTO_SHORTCUTS = [
  { id: 'next-sermon', type: 'sermon', label: 'Próxima pregação', hint: 'Todas as que têm data marcada' },
  { id: 'recent-passage', type: 'passage', label: 'Última passagem aberta', hint: 'Suas leituras na Bíblia', grouped: true },
  { id: 'recent-sermon', type: 'sermon', label: 'Último sermão aberto', hint: 'Os que você abriu há pouco', grouped: true },
  { id: 'active-plans', type: 'plan', label: 'Planos em andamento', hint: 'Ainda não concluídos', grouped: true },
  { id: 'recent-book', type: 'book', label: 'Último livro aberto', hint: 'Os que você abriu há pouco', grouped: true },
  { id: 'reading-books', type: 'book', label: 'Livros que estou lendo', hint: 'Marcados como “Lendo”', grouped: true },
  { id: 'recent-notebook', type: 'notebook', label: 'Últimas anotações', hint: 'Capítulos anotados', grouped: true },
  { id: 'prayer-today', type: 'prayer', label: 'Oração de hoje', hint: 'Seus dias seguidos orando' }
];
export const PIN_LABELS = { sermon: 'Sermão', plan: 'Plano de leitura', passage: 'Passagem', book: 'Livro', notebook: 'Caderno', chapter: 'Capítulo anotado', prayer: 'Oração', action: 'Ação rápida' };
const PIN_GROUPS = [
  { type: 'plan', label: 'Planos de leitura' }, { type: 'sermon', label: 'Sermões e aulas' }, { type: 'book', label: 'Livros' },
  { type: 'passage', label: 'Passagens da Bíblia' }, { type: 'notebook', label: 'Cadernos' }, { type: 'chapter', label: 'Capítulos anotados' },
  { type: 'prayer', label: 'Motivos de oração' }, { type: 'action', label: 'Ações rápidas' }
];
const MAX_RESULTS = 40;
const AUTOS = new Map(AUTO_SHORTCUTS.map(item => [item.id, item]));

/** Quantos itens o cartão automático mostra. */
export const shortcutLimit = item => AUTOS.get(item.auto)?.grouped ? item.limit || DEFAULT_GROUP : Infinity;
const withLimit = (auto, limit) => ({ kind: 'auto', auto, ...(AUTOS.get(auto).grouped && Number.isInteger(limit) && limit >= 1 && limit <= MAX_GROUP && limit !== DEFAULT_GROUP ? { limit } : {}) });
export const shortcutId = item => item.kind === 'auto' ? `auto:${item.auto}` : `pin:${item.type}:${item.ref}`;

export function normalizeShortcuts(value) {
  if (!Array.isArray(value?.items)) return [];
  const seen = new Set(), result = [];
  for (const raw of value.items) {
    let item = null;
    if (raw?.kind === 'auto' && AUTOS.has(raw.auto)) item = withLimit(raw.auto, raw.limit);
    else if (raw?.kind === 'pin' && Object.hasOwn(PIN_LABELS, raw.type) && raw.ref) item = { kind: 'pin', type: raw.type, ref: String(raw.ref), title: String(raw.title || '') };
    if (!item || seen.has(shortcutId(item))) continue;
    seen.add(shortcutId(item));
    result.push(item);
  }
  return result.slice(0, MAX_SHORTCUTS);
}

export function readShortcuts(storage = localStorage) {
  try { return normalizeShortcuts(JSON.parse(storage.getItem(HOME_SHORTCUTS_KEY))); } catch { return []; }
}
export function saveShortcuts(items, storage = localStorage) {
  storage.setItem(HOME_SHORTCUTS_KEY, JSON.stringify({ version: 1, items: normalizeShortcuts({ items }) }));
}

/** Últimos itens abertos, do mais recente ao mais antigo. */
export function readRecents(type, storage = localStorage) {
  try {
    const list = JSON.parse(storage.getItem(RECENTS_KEY))?.[type];
    return Array.isArray(list) ? list.filter(ref => typeof ref === 'string' && ref) : [];
  } catch { return []; }
}
export function rememberRecent(type, ref, storage = localStorage) {
  if (!ref || globalThis.document?.body?.classList.contains('offline-readonly')) return;
  const list = readRecents(type, storage);
  if (list[0] === String(ref)) return;
  try {
    const all = JSON.parse(storage.getItem(RECENTS_KEY) || '{}');
    // A folga cobre itens excluídos depois de abertos.
    storage.setItem(RECENTS_KEY, JSON.stringify({ ...all, [type]: [String(ref), ...list.filter(other => other !== String(ref))].slice(0, MAX_GROUP * 2) }));
  } catch { /* Sem espaço: os atalhos usam a data de edição. */ }
}
/** Ordena pelos abertos por último; o resto mantém a ordem recebida. */
export function sortByRecent(items, refs, refOf = item => item.id) {
  const rank = new Map(refs.map((ref, index) => [ref, index]));
  const position = item => rank.get(String(refOf(item))) ?? Infinity;
  return [...items].sort((a, b) => { const left = position(a), right = position(b); return left === right ? 0 : left - right; });
}

const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 9.5 5 5 5-5"/></svg>';
const ICONS = {
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 7 5 5-5 5"/></svg>',
  flame: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.6 2.5c.5 3.6-1.3 5.2-3 7.1-1.6 1.8-3.1 3.6-3.1 6.2a6.5 6.5 0 0 0 13 0c0-3-1.5-5.3-2.9-6.9-.2 1.6-.8 2.7-1.9 3.4.5-3.9-.4-7.6-2.1-9.8Z"/></svg>',
  grip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 7-5 5 5 5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'
};

/**
 * Cada cartão recebido tem { type, kicker, items: [{ title, meta, open, flame }] }.
 * Com mais de um item, o cartão abre uma lista por cima dele.
 */
export function createHomeShortcuts({ escapeHtml: esc, section, getCards, typeIcon, describe, searchItems, isReadOnly, showToast, onChange }) {
  const list = section.querySelector('[data-home-resume-list]');
  const edit = section.querySelector('[data-home-shortcuts-edit]');
  let cards = [], panel = null, drawn = '';

  const placeOf = item => item.place ? ` data-place="${esc(JSON.stringify(item.place))}"` : '';
  // A chama marca uma sequência de dias: acesa se hoje já conta.
  const heading = (title, meta, flame) => `<strong class="home-resume-title">${esc(title)}${flame ? `<i class="home-resume-flame${flame === 'on' ? ' is-on' : ''}">${ICONS.flame}</i>` : ''}</strong>${meta ? `<span class="home-resume-meta">${esc(meta)}</span>` : ''}`;

  function render() {
    cards = getCards().filter(card => card.items.length);
    const total = readShortcuts().length, room = total < MAX_SHORTCUTS;
    // Sem mudança visível, os cartões (e a lista aberta) ficam como estão.
    const next = JSON.stringify([total, cards]);
    if (next === drawn) return;
    drawn = next;
    closePanel();
    // Sem atalhos, o espaço vazio é a única ação.
    edit.hidden = !total;
    list.dataset.count = cards.length + (room ? 1 : 0);
    list.innerHTML = cards.map((card, index) => {
      const [lead, ...more] = card.items;
      return `<div class="home-resume-item is-${card.type}${more.length ? ' has-more' : ''}" data-shortcut-card="${index}">
        <button type="button" class="home-resume-main" data-shortcut-open="0"${placeOf(lead)}><span class="home-resume-kicker">${esc(card.kicker)}</span>${heading(lead.title, lead.meta, lead.flame)}</button>
        ${more.length ? `<button type="button" class="home-resume-more" data-shortcut-more aria-haspopup="dialog" aria-expanded="false" aria-label="${esc(card.kicker)}: ver mais ${more.length}"><span>+${more.length}${CHEVRON}</span></button>` : ''}
      </div>`;
    }).join('') + (room ? '<button type="button" class="home-resume-add" data-shortcut-new><span aria-hidden="true">+</span>Adicionar atalho</button>' : '')
      || '<p class="home-resume-empty">Seus atalhos aparecem aqui quando houver algo para abrir.</p>';
  }

  function closePanel(restore = false) {
    if (!panel) return;
    const { element, trigger } = panel;
    panel = null;
    element.remove();
    trigger.setAttribute('aria-expanded', 'false');
    if (restore) trigger.focus();
  }

  function openPanel(trigger) {
    closePanel();
    const box = trigger.closest('[data-shortcut-card]'), card = cards[Number(box.dataset.shortcutCard)];
    const element = document.createElement('div');
    element.className = `home-resume-panel is-${card.type}`;
    element.popover = 'auto';
    element.dataset.shortcutCard = box.dataset.shortcutCard;
    element.setAttribute('role', 'dialog');
    element.setAttribute('aria-label', card.label || card.kicker);
    element.innerHTML = `<div class="home-resume-panel-head"><span class="home-resume-kicker">${esc(card.label || card.kicker)}</span><button type="button" class="home-resume-more is-open" data-shortcut-collapse aria-label="Recolher"><span>${CHEVRON}</span></button></div>
      <ul>${card.items.map((item, index) => `<li><button type="button" class="home-resume-main" data-shortcut-open="${index}"${placeOf(item)}>${heading(item.title, item.listMeta || item.meta)}</button></li>`).join('')}</ul>`;
    document.body.append(element);
    element.addEventListener('click', onClick);
    element.addEventListener('toggle', event => { if (event.newState === 'closed' && panel?.element === element) closePanel(element.contains(document.activeElement)); });
    panel = { element, trigger };
    trigger.setAttribute('aria-expanded', 'true');
    element.showPopover();
    // A lista cresce a partir do próprio cartão e sobe quando não cabe abaixo dele.
    const rect = box.getBoundingClientRect(), gap = 10, width = Math.min(Math.max(rect.width, 280), innerWidth - gap * 2);
    element.style.width = `${width}px`;
    element.style.left = `${Math.min(Math.max(gap, rect.left), innerWidth - gap - width)}px`;
    element.style.top = `${Math.max(gap, Math.min(rect.top, innerHeight - gap - element.offsetHeight))}px`;
    element.querySelector('[data-shortcut-open]').focus({ preventScroll: true });
  }

  function onClick(event) {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.matches('[data-shortcut-new]')) { openEditor('add'); return; }
    if (target.matches('[data-shortcut-more]')) { openPanel(target); return; }
    if (target.matches('[data-shortcut-collapse]')) { closePanel(true); return; }
    const card = cards[Number(target.closest('[data-shortcut-card]')?.dataset.shortcutCard)];
    if (!card) return;
    const item = card.items[Number(target.dataset.shortcutOpen)];
    closePanel();
    item.open();
  }

  /** Uma tarefa por vez: "list" organiza os atalhos e "add" escolhe um novo. */
  function openEditor(startView) {
    if (isReadOnly()) { showToast('Conecte-se à internet para mudar seus atalhos.'); return; }
    let items = readShortcuts(), view = startView, group = null, results = [];
    const pins = searchItems();
    const dialog = document.createElement('dialog');
    dialog.className = 'app-modal-dialog rp-modal-dialog shortcut-editor';
    dialog.setAttribute('aria-labelledby', 'shortcut-editor-title');
    const $ = name => dialog.querySelector(`[data-editor-${name}]`);
    const icon = type => `<i class="shortcut-icon is-${type}" aria-hidden="true">${typeIcon(type)}</i>`;
    const has = shortcut => items.some(item => shortcutId(item) === shortcutId(shortcut));
    const limitSelect = (auto, value) => AUTOS.get(auto).grouped ? `<select class="shortcut-limit" data-limit="${auto}" aria-label="${esc(AUTOS.get(auto).label)}: quantos itens mostrar">${Array.from({ length: MAX_GROUP }, (_, index) => `<option value="${index + 1}"${index + 1 === value ? ' selected' : ''}>${index ? `${index + 1} itens` : '1 item'}</option>`).join('')}</select>` : '';
    const text = (title, hint) => `<span class="shortcut-text"><strong>${esc(title)}</strong>${hint ? `<small>${esc(hint)}</small>` : ''}</span>`;
    const option = (type, title, data, hint) => `<li><button type="button" class="shortcut-option" ${data}>${icon(type)}${text(title, hint)}</button></li>`;
    const frame = ({ title, note = '', back = false, body, foot = '' }) => {
      dialog.innerHTML = `<div class="app-modal-card rp-modal-card"><div class="rp-modal-head">${back ? `<button type="button" class="rp-icon-btn" data-editor-back aria-label="Voltar">${ICONS.back}</button>` : ''}<div><h2 id="shortcut-editor-title">${title}</h2>${note}</div><button type="button" class="rp-icon-btn" data-editor-close aria-label="Fechar">${ICONS.close}</button></div>
        <div class="shortcut-body">${body}</div>${foot}</div>`;
    };

    function drawList() {
      const rows = items.map((item, index) => {
        const info = describe(item), title = esc(info.title), hint = info.missing ? 'Item excluído, não aparece no início' : item.kind === 'auto' ? 'Automático' : PIN_LABELS[item.type];
        return `<li data-index="${index}"><button type="button" class="shortcut-grip" data-grip aria-label="Mudar a posição de ${title}: arraste ou use as setas">${ICONS.grip}</button>${icon(info.type)}${text(info.title, hint)}
          ${item.kind === 'auto' ? limitSelect(item.auto, shortcutLimit(item)) : ''}<button type="button" data-remove aria-label="Remover ${title}">${ICONS.close}</button></li>`;
      }).join('');
      frame({
        title: 'Seus atalhos',
        note: `<p data-editor-count>${items.length} de ${MAX_SHORTCUTS}</p>`,
        body: rows ? `<ol class="shortcut-list">${rows}</ol>` : '<p class="shortcut-empty">Nenhum atalho na tela inicial.</p>',
        foot: `<div class="shortcut-editor-foot">${items.length < MAX_SHORTCUTS ? '<button type="button" class="shortcut-secondary" data-editor-add>Adicionar atalho</button>' : ''}<button type="button" class="rp-primary-btn" data-editor-done>Concluir</button></div>`
      });
    }

    const free = type => pins.list.filter(pin => pin.type === type && !has({ kind: 'pin', ...pin }));

    /** Automáticos e tipos de item na mesma tela; com um tipo escolhido, os itens dele. */
    function drawAdd() {
      if (group) {
        const passage = group.type === 'passage';
        frame({
          title: group.label, back: true,
          body: `${passage || free(group.type).length > 6 ? `<input type="search" data-editor-search autocomplete="off" aria-label="Buscar em ${esc(group.label)}" placeholder="${passage ? 'João 3 ou João 3:16' : 'Buscar'}">` : ''}<ul class="shortcut-options" data-editor-options></ul>`
        });
        $('search')?.addEventListener('input', drawResults);
        drawResults();
        return;
      }
      const autos = AUTO_SHORTCUTS.filter(auto => !has({ kind: 'auto', auto: auto.id }));
      const groups = PIN_GROUPS.filter(({ type }) => type === 'passage' || free(type).length);
      frame({
        title: 'Adicionar atalho', back: items.length > 0,
        body: `${autos.length ? `<h3>Automáticos</h3><ul class="shortcut-options is-grid">${autos.map(auto => option(auto.type, auto.label, `data-add-auto="${auto.id}"`, auto.hint)).join('')}</ul>` : ''}
          <h3>Item específico</h3><ul class="shortcut-options is-grid">${groups.map(({ type, label }) => option(type, label, `data-group="${type}"`)).join('')}</ul>`
      });
    }

    function drawResults() {
      const query = $('search')?.value.trim() || '', words = normalizeSearchText(query).split(' ').filter(Boolean);
      const typed = query && group.type === 'passage' ? pins.passage(query).filter(pin => !has({ kind: 'pin', ...pin })) : [];
      const matches = free(group.type).filter(pin => { const target = normalizeSearchText(`${pin.title} ${pin.detail || ''}`); return words.every(word => target.includes(word)) && !typed.some(other => other.ref === pin.ref); });
      results = [...typed, ...matches].slice(0, MAX_RESULTS);
      const hidden = typed.length + matches.length - results.length;
      $('options').innerHTML = results.map((pin, index) => option(pin.type, pin.title, `data-add-pin="${index}"`, pin.detail)).join('') + (hidden ? `<li class="shortcut-empty">Busque para ver ${hidden === 1 ? 'mais 1' : `os outros ${hidden}`}.</li>` : '')
        || `<li class="shortcut-empty">${query ? 'Nada encontrado.' : 'Digite a passagem.'}</li>`;
    }

    function show(next) { view = next; group = null; if (view === 'add') drawAdd(); else drawList(); }

    function update(next) {
      if (isReadOnly()) { dialog.close(); showToast('Conecte-se à internet para mudar seus atalhos.'); return; }
      try { saveShortcuts(next); } catch { dialog.close(); showToast('Não há espaço neste navegador para salvar.'); return; }
      items = readShortcuts();
      onChange();
      show('list');
    }
    /** Depois de adicionar, a lista mostra o novo atalho, com a quantidade dele. */
    function add(shortcut) {
      update([...items, shortcut]);
      const added = dialog.querySelector(`[data-index="${items.length - 1}"]`);
      added?.classList.add('is-new');
      added?.scrollIntoView({ block: 'nearest' });
      $('done')?.focus();
    }
    function move(from, to) {
      if (to < 0 || to >= items.length) return;
      const next = [...items];
      next.splice(to, 0, ...next.splice(from, 1));
      if (from !== to) update(next);
      dialog.querySelector(`[data-index="${to}"] [data-grip]`)?.focus();
    }

    dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.matches('[data-editor-close], [data-editor-done]')) dialog.close();
      else if (button.matches('[data-editor-add]')) { show('add'); dialog.querySelector('.shortcut-option').focus(); }
      else if (button.matches('[data-editor-back]') && group) { const { type } = group; group = null; drawAdd(); dialog.querySelector(`[data-group="${type}"]`)?.focus(); }
      else if (button.matches('[data-editor-back]')) { show('list'); ($('add') || $('done')).focus(); }
      else if (button.dataset.group) { group = PIN_GROUPS.find(item => item.type === button.dataset.group); drawAdd(); (dialog.querySelector('[data-add-pin]') || $('search') || $('back')).focus(); }
      else if (button.dataset.addAuto) add(withLimit(button.dataset.addAuto));
      else if (button.dataset.addPin) { const { type, ref, title } = results[Number(button.dataset.addPin)]; add({ kind: 'pin', type, ref, title }); }
      else if (button.matches('[data-remove]')) {
        const index = Number(button.closest('[data-index]').dataset.index);
        update(items.filter((_, position) => position !== index));
        (dialog.querySelectorAll('[data-remove]')[Math.min(index, items.length - 1)] || $('add'))?.focus();
      }
    });
    dialog.addEventListener('change', event => {
      const auto = event.target.dataset.limit;
      if (!auto) return;
      update(items.map(item => item.auto === auto ? withLimit(auto, Number(event.target.value)) : item));
      dialog.querySelector(`[data-limit="${auto}"]`)?.focus();
    });
    dialog.addEventListener('keydown', event => {
      const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
      if (!step || !event.target.matches('[data-grip]')) return;
      event.preventDefault();
      const from = Number(event.target.closest('[data-index]').dataset.index);
      move(from, from + step);
    });
    // Arrastar: a linha segue o dedo e as outras abrem espaço; a ordem só muda ao soltar.
    dialog.addEventListener('pointerdown', event => {
      const grip = event.target.closest('[data-grip]');
      if (!grip || event.button) return;
      event.preventDefault();
      const line = grip.closest('li'), lines = [...line.parentElement.children], from = lines.indexOf(line);
      const middles = lines.map(other => { const box = other.getBoundingClientRect(); return box.top + box.height / 2; }), height = line.offsetHeight;
      let to = from;
      line.classList.add('is-dragging');
      const drag = moving => {
        const shift = Math.max(middles[0] - middles[from], Math.min(middles.at(-1) - middles[from], moving.clientY - event.clientY)), middle = middles[from] + shift;
        to = middles.filter((other, index) => index !== from && (index < from ? other < middle - height / 2 : other < middle + height / 2)).length;
        lines.forEach((other, index) => { other.style.transform = other === line ? `translateY(${shift}px)` : index > from && index <= to ? `translateY(${-height}px)` : index < from && index >= to ? `translateY(${height}px)` : ''; });
      };
      const end = ended => {
        grip.removeEventListener('pointermove', drag);
        for (const type of ['pointerup', 'pointercancel']) grip.removeEventListener(type, end);
        line.classList.remove('is-dragging');
        for (const other of lines) other.style.transform = '';
        if (line.isConnected) move(from, ended.type === 'pointerup' ? to : from);
      };
      grip.setPointerCapture(event.pointerId);
      grip.addEventListener('pointermove', drag);
      for (const type of ['pointerup', 'pointercancel']) grip.addEventListener(type, end);
    });
    // O cartão que abriu a janela é redesenhado a cada mudança, então o foco volta para o atual.
    dialog.addEventListener('close', () => { dialog.remove(); (edit.hidden && list.querySelector('[data-shortcut-new]') || edit).focus({ preventScroll: true }); });
    show(view);
    document.body.append(dialog);
    dialog.showModal();
  }

  list.addEventListener('click', onClick);
  edit.addEventListener('click', () => openEditor('list'));
  window.addEventListener('resize', () => closePanel());
  return { render, closePanel, isPanelOpen: () => Boolean(panel) };
}
