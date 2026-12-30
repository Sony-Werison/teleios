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
  { id: 'prayer-today', type: 'prayer', label: 'Oração de hoje', hint: 'O andamento da lista do dia' }
];
export const PIN_LABELS = { sermon: 'Sermão', plan: 'Plano de leitura', passage: 'Passagem', book: 'Livro', notebook: 'Caderno', chapter: 'Capítulo anotado', prayer: 'Oração', action: 'Ação rápida' };
const PIN_GROUPS = [
  { type: 'plan', label: 'Planos de leitura' }, { type: 'sermon', label: 'Sermões e aulas' }, { type: 'book', label: 'Livros' },
  { type: 'passage', label: 'Passagens da Bíblia' }, { type: 'notebook', label: 'Cadernos' }, { type: 'chapter', label: 'Capítulos anotados' },
  { type: 'prayer', label: 'Oração' }, { type: 'action', label: 'Ações rápidas' }
];
const MAX_RESULTS = 40;
const DEFAULT_AUTOS = ['next-sermon', 'recent-passage', 'recent-sermon', 'active-plans', 'recent-book'];
const AUTOS = new Map(AUTO_SHORTCUTS.map(item => [item.id, item]));

export const defaultShortcuts = () => DEFAULT_AUTOS.map(auto => ({ kind: 'auto', auto }));
/** Quantos itens o cartão automático mostra. */
export const shortcutLimit = item => AUTOS.get(item.auto)?.grouped ? item.limit || DEFAULT_GROUP : Infinity;
const withLimit = (auto, limit) => ({ kind: 'auto', auto, ...(AUTOS.get(auto).grouped && Number.isInteger(limit) && limit >= 1 && limit <= MAX_GROUP && limit !== DEFAULT_GROUP ? { limit } : {}) });
export const shortcutId = item => item.kind === 'auto' ? `auto:${item.auto}` : `pin:${item.type}:${item.ref}`;

export function normalizeShortcuts(value) {
  if (!Array.isArray(value?.items)) return defaultShortcuts();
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
  try { return normalizeShortcuts(JSON.parse(storage.getItem(HOME_SHORTCUTS_KEY))); } catch { return defaultShortcuts(); }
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
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 14.5 5-5 5 5"/></svg>',
  down: CHEVRON,
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 7-5 5 5 5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'
};

/**
 * Cada cartão recebido tem { type, kicker, items: [{ title, meta, open, action }] }.
 * Com mais de um item, o cartão abre uma lista por cima dele.
 */
export function createHomeShortcuts({ escapeHtml: esc, section, getCards, describe, searchItems, isReadOnly, showToast, onChange }) {
  const list = section.querySelector('[data-home-resume-list]');
  let cards = [], panel = null, drawn = '';

  const action = item => item.action ? `<button type="button" class="home-resume-action" data-shortcut-action aria-label="${esc(item.action.label)}">${esc(item.action.label)} →</button>` : '';
  const heading = (title, meta) => `<strong class="home-resume-title">${esc(title)}</strong>${meta ? `<span class="home-resume-meta">${esc(meta)}</span>` : ''}`;

  function render() {
    cards = getCards().filter(card => card.items.length);
    const room = readShortcuts().length < MAX_SHORTCUTS;
    // Sem mudança visível, os cartões (e a lista aberta) ficam como estão.
    const next = JSON.stringify([room, cards]);
    if (next === drawn) return;
    drawn = next;
    closePanel();
    list.dataset.count = cards.length + (room ? 1 : 0);
    list.innerHTML = cards.map((card, index) => {
      const [lead, ...more] = card.items;
      return `<div class="home-resume-item is-${card.type}${more.length ? ' has-more' : ''}" data-shortcut-card="${index}">
        <button type="button" class="home-resume-main" data-shortcut-open="0"><span class="home-resume-kicker">${esc(card.kicker)}</span>${heading(lead.title, lead.meta)}</button>
        ${action(lead)}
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
      <ul>${card.items.map((item, index) => `<li><button type="button" class="home-resume-main" data-shortcut-open="${index}">${heading(item.title, item.listMeta || item.meta)}</button>${action(item)}</li>`).join('')}</ul>`;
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
    const opener = target.closest('li, [data-shortcut-card]').querySelector('[data-shortcut-open]');
    const item = card.items[Number(opener.dataset.shortcutOpen)];
    closePanel();
    if (target.matches('[data-shortcut-action]')) item.action.run(); else item.open();
  }

  /** Uma tarefa por vez: "list" organiza os atalhos e "add" escolhe um novo. */
  function openEditor(startView) {
    if (isReadOnly()) { showToast('Conecte-se à internet para mudar seus atalhos.'); return; }
    let items = readShortcuts(), view = startView, tab = 'auto', group = null, results = [];
    const limits = {};
    const pins = searchItems();
    const dialog = document.createElement('dialog');
    dialog.className = 'app-modal-dialog rp-modal-dialog shortcut-editor';
    dialog.setAttribute('aria-labelledby', 'shortcut-editor-title');
    const $ = name => dialog.querySelector(`[data-editor-${name}]`);
    const dot = type => `<i class="shortcut-dot is-${type}" aria-hidden="true"></i>`;
    const has = shortcut => items.some(item => shortcutId(item) === shortcutId(shortcut));
    const limitSelect = (auto, value) => AUTOS.get(auto).grouped ? `<select class="shortcut-limit" data-limit="${auto}" aria-label="${esc(AUTOS.get(auto).label)}: quantos itens mostrar">${Array.from({ length: MAX_GROUP }, (_, index) => `<option value="${index + 1}"${index + 1 === value ? ' selected' : ''}>${index ? `${index + 1} itens` : '1 item'}</option>`).join('')}</select>` : '';
    const row = (type, title, data, hint = '', tag = '', after = '') => `<li><button type="button" class="shortcut-add" ${data}>${dot(type)}<span class="shortcut-text"><strong>${esc(title)}</strong>${hint ? `<small>${esc(hint)}</small>` : ''}</span>${tag}</button>${after}</li>`;
    const head = (title, back = false) => `<div class="rp-modal-head">${back ? `<button type="button" class="rp-icon-btn" data-editor-back aria-label="Voltar">${ICONS.back}</button>` : ''}<h2 id="shortcut-editor-title">${title}</h2><button type="button" class="rp-icon-btn" data-editor-close aria-label="Fechar">${ICONS.close}</button></div>`;

    function drawList() {
      const rows = items.map((item, index) => {
        const info = describe(item), title = esc(info.title);
        return `<li data-index="${index}">${dot(info.type)}<span class="shortcut-text"><strong>${title}</strong>${info.missing ? '<small>Item excluído, não aparece no início</small>' : ''}${item.kind === 'auto' ? limitSelect(item.auto, shortcutLimit(item)) : ''}</span>
          <button type="button" data-move="-1" aria-label="Mover ${title} para cima"${index ? '' : ' disabled'}>${ICONS.up}</button>
          <button type="button" data-move="1" aria-label="Mover ${title} para baixo"${index < items.length - 1 ? '' : ' disabled'}>${ICONS.down}</button>
          <button type="button" data-remove aria-label="Remover ${title}">${ICONS.close}</button></li>`;
      }).join('');
      dialog.innerHTML = `<div class="app-modal-card rp-modal-card">${head('Seus atalhos')}
        ${rows ? `<ol class="shortcut-list">${rows}</ol>` : ''}
        ${items.length < MAX_SHORTCUTS ? `<button type="button" class="home-resume-add" data-editor-add><span aria-hidden="true">+</span>Adicionar atalho</button>` : ''}
        <div class="shortcut-editor-foot"><span data-editor-count>${items.length} de ${MAX_SHORTCUTS}</span><button type="button" data-editor-reset>Restaurar padrão</button></div></div>`;
    }

    const free = type => pins.list.filter(pin => pin.type === type && !has({ kind: 'pin', ...pin }));

    /** Automáticos, tipos de item ou, com um tipo escolhido, os itens dele. */
    function drawAdd() {
      if (group) {
        const passage = group.type === 'passage';
        dialog.innerHTML = `<div class="app-modal-card rp-modal-card">${head(group.label, true)}
          ${passage || free(group.type).length > 6 ? `<input type="search" data-editor-search autocomplete="off" aria-label="Buscar em ${esc(group.label)}" placeholder="${passage ? 'João 3 ou João 3:16' : 'Buscar'}">` : ''}
          <ul class="shortcut-list" data-editor-options></ul></div>`;
        $('search')?.addEventListener('input', drawResults);
        drawResults();
        return;
      }
      dialog.innerHTML = `<div class="app-modal-card rp-modal-card">${head('Adicionar atalho', startView === 'list')}
        <div class="shortcut-tabs">${[['auto', 'Automático'], ['pin', 'Item específico']].map(([id, label]) => `<button type="button" data-tab="${id}" aria-pressed="${tab === id}">${label}</button>`).join('')}</div>
        <ul class="shortcut-list" data-editor-options></ul></div>`;
      $('options').innerHTML = tab === 'pin'
        ? PIN_GROUPS.filter(({ type }) => type === 'passage' || free(type).length).map(({ type, label }) => row(type, label, `data-group="${type}"`, '', ICONS.next)).join('')
        : AUTO_SHORTCUTS.filter(auto => !has({ kind: 'auto', auto: auto.id })).map(auto => row(auto.type, auto.label, `data-add-auto="${auto.id}"`, auto.hint, '', limitSelect(auto.id, limits[auto.id] || DEFAULT_GROUP))).join('') || '<li class="shortcut-empty">Todos os automáticos já estão na tela inicial.</li>';
    }

    function drawResults() {
      const query = $('search')?.value.trim() || '', words = normalizeSearchText(query).split(' ').filter(Boolean);
      const typed = query && group.type === 'passage' ? pins.passage(query).filter(pin => !has({ kind: 'pin', ...pin })) : [];
      const matches = free(group.type).filter(pin => { const target = normalizeSearchText(`${pin.title} ${pin.detail || ''}`); return words.every(word => target.includes(word)) && !typed.some(other => other.ref === pin.ref); });
      results = [...typed, ...matches].slice(0, MAX_RESULTS);
      const hidden = typed.length + matches.length - results.length;
      $('options').innerHTML = results.map((pin, index) => row(pin.type, pin.title, `data-add-pin="${index}"`, pin.detail)).join('') + (hidden ? `<li class="shortcut-empty">Busque para ver ${hidden === 1 ? 'mais 1' : `os outros ${hidden}`}.</li>` : '')
        || `<li class="shortcut-empty">${query ? 'Nada encontrado.' : 'Digite a passagem.'}</li>`;
    }

    function show(next) { view = next; group = null; if (view === 'add') drawAdd(); else drawList(); }

    function update(next) {
      if (isReadOnly()) { dialog.close(); showToast('Conecte-se à internet para mudar seus atalhos.'); return; }
      try { saveShortcuts(next); } catch { dialog.close(); showToast('Não há espaço neste navegador para salvar.'); return; }
      items = readShortcuts();
      onChange();
      if (view === 'add' && startView === 'add') { dialog.close(); return; }
      const added = view === 'add';
      show('list');
      if (added) (dialog.querySelector('[data-editor-add]') || $('close')).focus();
    }

    dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.matches('[data-editor-close]')) dialog.close();
      else if (button.matches('[data-editor-reset]')) { update(defaultShortcuts()); $('reset')?.focus(); }
      else if (button.matches('[data-editor-add]')) { show('add'); dialog.querySelector('[aria-pressed="true"]').focus(); }
      else if (button.matches('[data-editor-back]') && group) { const { type } = group; group = null; drawAdd(); dialog.querySelector(`[data-group="${type}"]`)?.focus(); }
      else if (button.matches('[data-editor-back]')) { show('list'); (dialog.querySelector('[data-editor-add]') || $('close')).focus(); }
      else if (button.dataset.tab) { tab = button.dataset.tab; drawAdd(); dialog.querySelector('[aria-pressed="true"]').focus(); }
      else if (button.dataset.group) { group = PIN_GROUPS.find(item => item.type === button.dataset.group); drawAdd(); (dialog.querySelector('[data-add-pin]') || $('search') || $('back')).focus(); }
      else if (button.dataset.addAuto) update([...items, withLimit(button.dataset.addAuto, limits[button.dataset.addAuto])]);
      else if (button.dataset.addPin) { const { type, ref, title } = results[Number(button.dataset.addPin)]; update([...items, { kind: 'pin', type, ref, title }]); }
      else {
        const index = Number(button.closest('[data-index]')?.dataset.index), next = [...items];
        const [moved] = next.splice(index, 1);
        if (button.matches('[data-remove]')) { update(next); (dialog.querySelectorAll('[data-remove]')[Math.min(index, next.length - 1)] || dialog.querySelector('[data-editor-add]'))?.focus(); return; }
        const step = Number(button.dataset.move);
        next.splice(index + step, 0, moved);
        update(next);
        const target = dialog.querySelector(`[data-index="${index + step}"]`);
        (target?.querySelector(`[data-move="${step}"]:not(:disabled)`) || target?.querySelector('[data-move]:not(:disabled)'))?.focus();
      }
    });
    dialog.addEventListener('change', event => {
      const auto = event.target.dataset.limit, limit = Number(event.target.value);
      if (!auto) return;
      if (view === 'add') { limits[auto] = limit; return; }
      update(items.map(item => item.auto === auto ? withLimit(auto, limit) : item));
      dialog.querySelector(`[data-limit="${auto}"]`)?.focus();
    });
    // O cartão que abriu a janela é redesenhado a cada mudança, então o foco volta para o atual.
    dialog.addEventListener('close', () => { dialog.remove(); (startView === 'add' && list.querySelector('[data-shortcut-new]') || section.querySelector('[data-home-shortcuts-edit]')).focus({ preventScroll: true }); });
    show(view);
    document.body.append(dialog);
    dialog.showModal();
  }

  list.addEventListener('click', onClick);
  section.querySelector('[data-home-shortcuts-edit]').addEventListener('click', () => openEditor('list'));
  window.addEventListener('resize', () => closePanel());
  return { render, closePanel, isPanelOpen: () => Boolean(panel) };
}
