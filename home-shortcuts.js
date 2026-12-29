// Atalhos da tela inicial. Um atalho é automático (segue uma condição, como a
// próxima pregação) ou manual (aponta para um item específico).
import { normalizeSearchText } from './quick-search.js';

export const HOME_SHORTCUTS_KEY = 'canvas-biblico-home-shortcuts-v1';
export const RECENTS_KEY = 'canvas-biblico-recents-v1';
export const MAX_SHORTCUTS = 8;
export const MAX_RECENTS = 5;

export const AUTO_SHORTCUTS = [
  { id: 'next-sermon', type: 'sermon', label: 'Próxima pregação', hint: 'Sermões com data marcada, do mais próximo ao mais distante' },
  { id: 'recent-passage', type: 'passage', label: 'Última passagem aberta', hint: `As ${MAX_RECENTS} últimas leituras na Bíblia` },
  { id: 'recent-sermon', type: 'sermon', label: 'Último sermão aberto', hint: `Os ${MAX_RECENTS} últimos sermões abertos` },
  { id: 'active-plans', type: 'plan', label: 'Planos em andamento', hint: 'Planos de leitura ainda não concluídos' },
  { id: 'recent-book', type: 'book', label: 'Último livro aberto', hint: `Os ${MAX_RECENTS} últimos livros abertos` },
  { id: 'reading-books', type: 'book', label: 'Livros que estou lendo', hint: 'Livros da estante marcados como “Lendo”' },
  { id: 'recent-notebook', type: 'notebook', label: 'Últimas anotações', hint: `Os ${MAX_RECENTS} capítulos anotados mais recentes` },
  { id: 'prayer-today', type: 'prayer', label: 'Oração de hoje', hint: 'O andamento da lista de oração do dia' }
];
export const PIN_LABELS = { sermon: 'Sermão', plan: 'Plano de leitura', passage: 'Passagem', book: 'Livro', notebook: 'Caderno', chapter: 'Capítulo anotado', prayer: 'Oração', action: 'Ação rápida' };
const DEFAULT_AUTOS = ['next-sermon', 'recent-passage', 'recent-sermon', 'active-plans', 'recent-book'];
const AUTO_IDS = new Set(AUTO_SHORTCUTS.map(item => item.id));

export const defaultShortcuts = () => DEFAULT_AUTOS.map(auto => ({ kind: 'auto', auto }));
export const shortcutId = item => item.kind === 'auto' ? `auto:${item.auto}` : `pin:${item.type}:${item.ref}`;

export function normalizeShortcuts(value) {
  if (!Array.isArray(value?.items)) return defaultShortcuts();
  const seen = new Set(), result = [];
  for (const raw of value.items) {
    let item = null;
    if (raw?.kind === 'auto' && AUTO_IDS.has(raw.auto)) item = { kind: 'auto', auto: raw.auto };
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
    storage.setItem(RECENTS_KEY, JSON.stringify({ ...all, [type]: [String(ref), ...list.filter(other => other !== String(ref))].slice(0, MAX_RECENTS * 2) }));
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
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 14.5 5-5 5 5"/></svg>',
  down: CHEVRON,
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>'
};

/**
 * Cada cartão recebido tem { type, kicker, items: [{ title, meta, open, action }] }.
 * Com mais de um item, o cartão abre uma lista por cima dele.
 */
export function createHomeShortcuts({ escapeHtml: esc, section, getCards, describe, searchItems, isReadOnly, showToast, onChange }) {
  const list = section.querySelector('[data-home-resume-list]');
  let cards = [], panel = null;

  const action = item => item.action ? `<button type="button" class="home-resume-action" data-shortcut-action aria-label="${esc(item.action.label)}">${esc(item.action.label)} →</button>` : '';
  const heading = (title, meta) => `<strong class="home-resume-title">${esc(title)}</strong>${meta ? `<span class="home-resume-meta">${esc(meta)}</span>` : ''}`;

  function render() {
    closePanel();
    cards = getCards().filter(card => card.items.length);
    list.dataset.count = cards.length;
    list.innerHTML = cards.map((card, index) => {
      const [lead, ...more] = card.items;
      return `<div class="home-resume-item is-${card.type}${more.length ? ' has-more' : ''}" data-shortcut-card="${index}">
        <button type="button" class="home-resume-main" data-shortcut-open="0"><span class="home-resume-kicker">${esc(card.kicker)}</span>${heading(lead.title, lead.meta)}</button>
        ${action(lead)}
        ${more.length ? `<button type="button" class="home-resume-more" data-shortcut-more aria-haspopup="dialog" aria-expanded="false" aria-label="${esc(card.kicker)}: ver mais ${more.length}"><span>+${more.length}${CHEVRON}</span></button>` : ''}
      </div>`;
    }).join('') || `<p class="home-resume-empty">${readShortcuts().length ? 'Seus atalhos aparecem aqui quando houver algo para abrir.' : 'Nenhum atalho escolhido.'}</p>`;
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
    if (target.matches('[data-shortcut-more]')) { openPanel(target); return; }
    if (target.matches('[data-shortcut-collapse]')) { closePanel(true); return; }
    const card = cards[Number(target.closest('[data-shortcut-card]')?.dataset.shortcutCard)];
    if (!card) return;
    const opener = target.closest('li, [data-shortcut-card]').querySelector('[data-shortcut-open]');
    const item = card.items[Number(opener.dataset.shortcutOpen)];
    closePanel();
    if (target.matches('[data-shortcut-action]')) item.action.run(); else item.open();
  }

  function openEditor() {
    if (isReadOnly()) { showToast('Conecte-se à internet para mudar seus atalhos.'); return; }
    let items = readShortcuts();
    const pins = searchItems();
    const dialog = document.createElement('dialog');
    dialog.className = 'app-modal-dialog rp-modal-dialog shortcut-editor';
    dialog.setAttribute('aria-labelledby', 'shortcut-editor-title');
    dialog.innerHTML = `<div class="app-modal-card rp-modal-card">
      <div class="rp-modal-head"><h2 id="shortcut-editor-title">Atalhos da tela inicial</h2><button type="button" class="rp-icon-btn" data-editor-close aria-label="Fechar">${ICONS.close}</button></div>
      <section><h3>Seus atalhos <span data-editor-count aria-live="polite"></span></h3><ol class="shortcut-list" data-editor-list></ol></section>
      <section><h3>Automáticos</h3><p>Mudam sozinhos conforme o que acontece no app.</p><ul class="shortcut-list" data-editor-autos></ul></section>
      <section><h3>Um item específico</h3><input type="search" data-editor-search autocomplete="off" aria-label="Buscar item para o atalho" placeholder="Plano, sermão, livro ou João 3"><ul class="shortcut-list" data-editor-results></ul></section>
      <div class="shortcut-editor-foot"><button type="button" class="rp-secondary-btn" data-editor-reset>Restaurar padrão</button><button type="button" class="rp-primary-btn" data-editor-close>Concluir</button></div>
    </div>`;
    const $ = name => dialog.querySelector(`[data-editor-${name}]`);
    const text = (title, hint) => `<span class="shortcut-text"><strong>${esc(title)}</strong>${hint ? `<small>${esc(hint)}</small>` : ''}</span>`;
    const dot = type => `<i class="shortcut-dot is-${type}" aria-hidden="true"></i>`;
    let results = [];

    function addRow(shortcut, title, hint, type, data) {
      const added = items.some(item => shortcutId(item) === shortcutId(shortcut)), full = items.length >= MAX_SHORTCUTS;
      const label = added ? `${title} já está nos atalhos` : `Adicionar ${title}`;
      return `<li><button type="button" class="shortcut-add" ${data} aria-label="${esc(label)}"${added || full ? ' disabled' : ''}>${dot(type)}${text(title, hint)}<span class="shortcut-sign">${added ? ICONS.check : ICONS.plus}</span></button></li>`;
    }

    function drawResults() {
      const query = $('search').value.trim(), words = normalizeSearchText(query).split(' ').filter(Boolean);
      const matches = query ? pins.list.filter(pin => { const target = normalizeSearchText(`${pin.title} ${pin.detail || ''} ${PIN_LABELS[pin.type]}`); return words.every(word => target.includes(word)); }) : pins.list.filter(pin => pin.suggested);
      results = [...(query ? pins.passage(query) : []), ...matches].slice(0, 30);
      $('results').innerHTML = results.map((pin, index) => addRow({ kind: 'pin', ...pin }, pin.title, [PIN_LABELS[pin.type], pin.detail].filter(Boolean).join(' · '), pin.type, `data-add-pin="${index}"`)).join('')
        || `<li class="shortcut-empty">${query ? 'Nada encontrado.' : 'Digite para buscar.'}</li>`;
    }

    function draw() {
      $('count').textContent = `${items.length} de ${MAX_SHORTCUTS}`;
      $('list').innerHTML = items.map((item, index) => {
        const info = describe(item);
        return `<li data-index="${index}">${dot(info.type)}${text(info.title, info.hint)}
          <button type="button" class="rp-icon-btn" data-move="-1" aria-label="Mover ${esc(info.title)} para cima"${index ? '' : ' disabled'}>${ICONS.up}</button>
          <button type="button" class="rp-icon-btn" data-move="1" aria-label="Mover ${esc(info.title)} para baixo"${index < items.length - 1 ? '' : ' disabled'}>${ICONS.down}</button>
          <button type="button" class="rp-icon-btn is-danger" data-remove aria-label="Remover ${esc(info.title)}">${ICONS.close}</button></li>`;
      }).join('') || '<li class="shortcut-empty">Escolha abaixo o que deve aparecer na tela inicial.</li>';
      const available = AUTO_SHORTCUTS.filter(auto => !items.some(item => item.auto === auto.id));
      $('autos').innerHTML = available.map(auto => addRow({ kind: 'auto', auto: auto.id }, auto.label, auto.hint, auto.type, `data-add-auto="${auto.id}"`)).join('') || '<li class="shortcut-empty">Todos já estão nos seus atalhos.</li>';
      drawResults();
    }

    function update(next) {
      if (isReadOnly()) { dialog.close(); showToast('Conecte-se à internet para mudar seus atalhos.'); return; }
      try { saveShortcuts(next); } catch { dialog.close(); showToast('Não há espaço neste navegador para salvar.'); return; }
      items = readShortcuts();
      draw();
      onChange();
    }

    dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.matches('[data-editor-close]')) dialog.close();
      else if (button.matches('[data-editor-reset]')) update(defaultShortcuts());
      else if (button.dataset.addAuto) update([...items, { kind: 'auto', auto: button.dataset.addAuto }]);
      else if (button.dataset.addPin) { const { type, ref, title } = results[Number(button.dataset.addPin)]; update([...items, { kind: 'pin', type, ref, title }]); }
      else {
        const index = Number(button.closest('[data-index]')?.dataset.index), next = [...items];
        const [moved] = next.splice(index, 1);
        if (button.matches('[data-remove]')) { update(next); (dialog.querySelectorAll('[data-remove]')[Math.min(index, next.length - 1)] || $('search')).focus(); return; }
        const step = Number(button.dataset.move);
        next.splice(index + step, 0, moved);
        update(next);
        const row = dialog.querySelector(`[data-index="${index + step}"]`);
        (row?.querySelector(`[data-move="${step}"]:not(:disabled)`) || row?.querySelector('[data-move]:not(:disabled)'))?.focus();
      }
    });
    $('search').addEventListener('input', drawResults);
    dialog.addEventListener('close', () => dialog.remove());
    draw();
    document.body.append(dialog);
    dialog.showModal();
  }

  list.addEventListener('click', onClick);
  section.querySelector('[data-home-shortcuts-edit]').addEventListener('click', openEditor);
  window.addEventListener('resize', () => closePanel());
  return { render, closePanel, isPanelOpen: () => Boolean(panel) };
}
