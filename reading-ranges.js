// Registro do que já foi lido de um livro, por capítulos ou páginas.
// Guarda texto simples ("1–3, 7, Conclusão"), o mesmo formato de antes.

const NAMED_CHAPTERS = ['Introdução', 'Conclusão'];
const DEFAULT_CHAPTER_TILES = 12, MAX_CHAPTERS = 300, MAX_PAGES = 20000;
const UNITS = {
  chapters: { label: 'Capítulos', one: 'capítulo lido', many: 'capítulos lidos', of: 'capítulos', max: MAX_CHAPTERS },
  pages: { label: 'Páginas', one: 'página lida', many: 'páginas lidas', of: 'páginas', max: MAX_PAGES }
};

/** Separa "3, 1 a 2, 7, Conclusão" em intervalos em ordem e nomes de capítulo. */
export function parseReadRanges(raw) {
  const found = [], before = [], after = [];
  for (const entry of String(raw ?? '').split(/[,;\n]/)) {
    const text = entry.trim().replace(/\s+/g, ' ');
    if (!text) continue;
    // Só números, intervalos ("1-4", "1 a 4") e listas soltas ("1 2 3", "1 e 2"); o resto é nome de capítulo.
    if (/^\d+(?: ?(?:[-–—]| a | e | ) ?\d+)*$/.test(text)) {
      for (const [, from, to] of text.matchAll(/(\d+)(?: ?(?:[-–—]|a) ?(\d+))?/g)) {
        const a = Number(from), b = Number(to ?? from);
        found.push([Math.min(a, b), Math.max(a, b)]);
      }
    } else {
      const names = found.length ? after : before;
      if (![...before, ...after].some(name => name.toLowerCase() === text.toLowerCase())) names.push(text);
    }
  }
  return { before, ranges: joinRanges(found), after };
}

function joinRanges(list) {
  const merged = [];
  for (const [from, to] of [...list].sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
}

const removeRange = (ranges, from, to) => ranges.flatMap(([a, b]) => b < from || a > to ? [[a, b]] : [[a, from - 1], [to + 1, b]].filter(([x, y]) => x <= y));
const rangeLabel = ([from, to]) => from === to ? `${from}` : `${from}–${to}`;

function formatParsed({ before, ranges, after }) {
  const numbers = ranges.map(range => range[1] === range[0] + 1 ? range.join(', ') : rangeLabel(range));
  return [...before, ...numbers, ...after].join(', ');
}

/** Organiza a lista: "3, 1 a 2, 7, Conclusão" vira "1–3, 7, Conclusão". */
export const formatReadRanges = raw => formatParsed(parseReadRanges(raw));

/** Quantos itens a lista tem; com "read", só os que também estão nessa outra lista. */
export function countSelection(list, read = list) {
  const wanted = parseReadRanges(list), have = parseReadRanges(read), names = [...have.before, ...have.after].map(name => name.toLowerCase());
  const numbers = wanted.ranges.reduce((sum, [from, to]) => sum + have.ranges.reduce((inner, [a, b]) => inner + Math.max(0, Math.min(to, b) - Math.max(from, a) + 1), 0), 0);
  return numbers + [...wanted.before, ...wanted.after].filter(name => names.includes(name.toLowerCase())).length;
}

/** Resumo curto para os cartões da estante. */
export function describeReading(book) {
  const chapters = formatReadRanges(book?.readChapters), pages = formatReadRanges(book?.readPages);
  return [chapters && `Capítulos lidos: ${chapters}`, pages && `Páginas lidas: ${pages}`].filter(Boolean).join(' · ');
}

const toCount = (value, max) => { const number = Math.floor(Number(value)); return number >= 1 ? Math.min(number, max) : 0; };

/**
 * Painel de leitura: quadradinhos dos capítulos, régua das páginas e "De … até …".
 * onChange recebe só o que mudou: readChapters, readPages, chapterTotal ou pages.
 * texts troca os textos quando a escolha não é do que já foi lido (as partes de uma meta).
 */
export function createReadingRanges({ value = {}, escapeHtml, readOnly = false, showPageTotal = true, texts = null, initialUnit = '', onUnit = () => {}, onChange = () => {} }) {
  const element = document.createElement('div');
  element.className = 'bs-reading';
  let state = {}, draft = { from: '', to: '' }, stopPainting = null;
  const read = next => ({
    readChapters: formatReadRanges(next.readChapters),
    readPages: formatReadRanges(next.readPages),
    chapterTotal: toCount(next.chapterTotal, MAX_CHAPTERS),
    pages: toCount(next.pages, MAX_PAGES),
    mapped: toCount(next.mapped, MAX_CHAPTERS)
  });
  state = read(value);
  let unit = initialUnit || (state.readPages && !state.readChapters ? 'pages' : 'chapters');

  const key = () => unit === 'pages' ? 'readPages' : 'readChapters';
  const parsed = () => parseReadRanges(state[key()]);
  const total = () => unit === 'pages' ? state.pages : state.chapterTotal;
  const highest = ranges => ranges.length ? ranges[ranges.length - 1][1] : 0;
  const tileCount = () => Math.min(MAX_CHAPTERS, Math.max(state.chapterTotal || Math.max(state.mapped, DEFAULT_CHAPTER_TILES), highest(parsed().ranges)));
  const limit = () => unit === 'pages' && state.pages ? state.pages : UNITS[unit].max;
  const isRead = (ranges, number) => ranges.some(([from, to]) => number >= from && number <= to);

  function commit(next, { keepDraft = false } = {}) {
    if (!keepDraft) draft = { from: '', to: '' };
    const text = formatParsed(next);
    const changed = { [key()]: text };
    // Marcar além do total informado aumenta o total, em vez de mostrar "14 de 12".
    if (unit === 'chapters' && state.chapterTotal && highest(next.ranges) > state.chapterTotal) changed.chapterTotal = highest(next.ranges);
    state = { ...state, ...changed };
    render();
    onChange(changed);
  }
  function mark(from, to, reading = true) {
    const now = parsed();
    commit({ ...now, ranges: reading ? joinRanges([...now.ranges, [from, to]]) : removeRange(now.ranges, from, to) });
  }
  function toggleName(name) {
    const now = parsed(), same = other => other.toLowerCase() === name.toLowerCase();
    if ([...now.before, ...now.after].some(same)) commit({ ...now, before: now.before.filter(item => !same(item)), after: now.after.filter(item => !same(item)) });
    else if (name === 'Introdução') commit({ ...now, before: [...now.before, name] });
    else commit({ ...now, after: [...now.after, name] });
  }
  function register() {
    const from = toCount(draft.from || nextUnread(), limit()), to = toCount(draft.to, limit()) || from;
    if (!from) return;
    // Depois de marcar, nenhum campo fica em destaque (e o teclado do celular fecha).
    if (element.contains(document.activeElement)) document.activeElement.blur();
    mark(Math.min(from, to), Math.max(from, to));
  }
  function setUnit(next) {
    if (next === unit) return;
    unit = next;
    draft = { from: '', to: '' };
    render();
    onUnit(unit);
  }
  function nextUnread() {
    const { ranges } = parsed(), next = ranges.length && ranges[0][0] === 1 ? ranges[0][1] + 1 : 1;
    return next <= limit() ? next : '';
  }

  function render() {
    stopPainting?.();
    const active = element.contains(document.activeElement) ? document.activeElement : null;
    const focusKey = active && ['data-reading-from', 'data-reading-to', 'data-reading-total', 'data-reading-unit', 'data-reading-tile', 'data-reading-name'].find(name => active.hasAttribute(name));
    const focusSelector = focusKey && `[${focusKey}="${CSS.escape(active.getAttribute(focusKey))}"]`;
    const now = parsed(), { ranges } = now, names = [...now.before, ...now.after], all = total();
    const count = ranges.reduce((sum, [from, to]) => sum + to - from + 1, 0);
    const words = { ...UNITS[unit], ...texts?.[unit] }, percent = all ? Math.min(100, Math.round(count / all * 100)) : 0;
    const summary = all && !texts ? `<strong>${count}</strong> de ${all} ${words.of} · ${percent}%` : count ? `<strong>${count}</strong> ${count === 1 ? words.one : words.many}` : '';
    const off = readOnly ? 'disabled' : '';
    const marked = name => names.some(item => item.toLowerCase() === name.toLowerCase());
    const tileNames = [...names, ...NAMED_CHAPTERS.filter(name => !marked(name))];
    const isOpening = name => name === 'Introdução' || now.before.includes(name) && !NAMED_CHAPTERS.includes(name);
    const nameTile = name => { const on = marked(name); return readOnly && !on ? '' : `<button type="button" class="is-name ${on ? 'is-read' : ''}" data-reading-name="${escapeHtml(name)}" aria-pressed="${on}" ${off}>${escapeHtml(name)}</button>`; };
    const field = (name, label, current, hint) => `
      <label class="bs-reading-step"><span>${label}</span>
        <span class="bs-reading-stepper">
          <button type="button" data-reading-step="${name}" data-by="-1" tabindex="-1" aria-label="Diminuir">−</button>
          <input type="number" inputmode="numeric" min="1" max="${limit()}" data-reading-${name}="" value="${current}" placeholder="${hint}">
          <button type="button" data-reading-step="${name}" data-by="1" tabindex="-1" aria-label="Aumentar">+</button>
        </span>
      </label>`;
    element.innerHTML = `
      <div class="bs-reading-head">
        <span class="bs-field-title">${texts?.title || 'O que já li'}</span>
        <div class="bs-field-mode-switch" role="group" aria-label="${texts ? 'Escolher por' : 'Registrar por'}">
          ${Object.entries(UNITS).map(([id, item]) => `<button type="button" class="${unit === id ? 'is-active' : ''} ${state[id === 'pages' ? 'readPages' : 'readChapters'] ? 'has-content' : ''}" data-reading-unit="${id}" aria-pressed="${unit === id}">${item.label}</button>`).join('')}
        </div>
        <span class="bs-reading-summary" aria-live="polite">${summary}</span>
        ${readOnly || (unit === 'pages' && !showPageTotal) ? '' : `<label class="bs-reading-total"><span>Total de ${words.of}</span><input type="number" inputmode="numeric" min="1" max="${words.max}" data-reading-total="" value="${all || ''}" placeholder="—"></label>`}
      </div>
      ${unit === 'chapters' ? `
        <div class="bs-reading-tiles" role="group" aria-label="${texts?.title || 'Capítulos lidos'}">
          ${tileNames.filter(isOpening).map(nameTile).join('')}
          ${Array.from({ length: tileCount() }, (_, index) => index + 1).map(number => `<button type="button" class="${isRead(ranges, number) ? 'is-read' : ''}" data-reading-tile="${number}" aria-label="Capítulo ${number}" aria-pressed="${isRead(ranges, number)}" ${off}>${number}</button>`).join('')}
          ${tileNames.filter(name => !isOpening(name)).map(nameTile).join('')}
        </div>
      ` : `
        ${state.pages ? `
          <div class="bs-reading-bar ${readOnly ? 'is-locked' : ''}" data-reading-bar aria-hidden="true">
            <div class="bs-reading-track">
              ${ranges.map(([from, to]) => `<i style="left:${(from - 1) / state.pages * 100}%;width:${(Math.min(to, state.pages) - from + 1) / state.pages * 100}%"></i>`).join('')}
              <b data-reading-pick hidden></b>
            </div>
            <span>1</span><span>${state.pages}</span>
          </div>` : ''}
        ${ranges.length ? `<div class="bs-reading-chips">${ranges.map(range => `<span class="bs-reading-chip">${rangeLabel(range)}${readOnly ? '' : `<button type="button" data-reading-remove="${range.join('-')}" aria-label="Remover páginas ${rangeLabel(range)}" title="Remover">×</button>`}</span>`).join('')}</div>` : ''}
      `}
      ${readOnly ? '' : `
        <div class="bs-reading-form">
          ${field('from', unit === 'pages' ? 'Da página' : 'Do capítulo', draft.from, nextUnread())}
          ${field('to', 'até', draft.to, '…')}
          <button type="button" class="rp-secondary-btn rp-btn-sm" data-reading-add>${texts?.add || 'Marcar como lido'}</button>
        </div>
        <p class="bs-reading-hint">${unit === 'chapters' ? words.hint || 'Toque para marcar um capítulo ou arraste para marcar vários.' : state.pages ? 'Arraste na régua para escolher o intervalo e ajuste os números se precisar.' : 'Informe o total de páginas para ver a régua de leitura.'}</p>`}
    `;
    paintPick();
    if (focusSelector) element.querySelector(focusSelector)?.focus({ preventScroll: true });
  }

  function paintPick() {
    const pick = element.querySelector('[data-reading-pick]');
    if (!pick) return;
    const a = toCount(draft.from, limit()), b = toCount(draft.to, limit());
    pick.hidden = !a || !b;
    if (pick.hidden) return;
    const from = Math.min(a, b), to = Math.max(a, b);
    pick.style.left = `${(from - 1) / state.pages * 100}%`;
    pick.style.width = `${(to - from + 1) / state.pages * 100}%`;
  }
  function setDraft(name, next) {
    draft[name] = next ? String(next) : '';
    const input = element.querySelector(`[data-reading-${name}]`);
    if (input) input.value = draft[name];
    paintPick();
  }

  // Um gesto só: acompanha o ponteiro até soltar. Rolagem da página (pointercancel) desfaz.
  function track(event, move, done) {
    const id = event.pointerId, onMove = next => { if (next.pointerId === id) move(next); };
    const finish = next => { if (next && next.pointerId !== id) return; stopPainting = null; window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', finish); window.removeEventListener('pointercancel', finish); if (next) done(next.type === 'pointerup'); };
    stopPainting = () => finish();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  }
  element.addEventListener('pointerdown', event => {
    if (readOnly || event.button || stopPainting) return;
    const tile = event.target.closest('[data-reading-tile]'), bar = event.target.closest('[data-reading-bar]');
    if (tile) {
      const tiles = [...element.querySelectorAll('[data-reading-tile]')], { ranges } = parsed();
      const first = Number(tile.dataset.readingTile), reading = !isRead(ranges, first);
      let last = first;
      tile.releasePointerCapture?.(event.pointerId);
      const paint = () => tiles.forEach((item, index) => {
        const number = index + 1, inside = number >= Math.min(first, last) && number <= Math.max(first, last);
        item.classList.toggle('is-read', inside ? reading : isRead(ranges, number));
        item.classList.toggle('is-picking', inside);
      });
      paint();
      track(event, moving => {
        const over = document.elementFromPoint(moving.clientX, moving.clientY)?.closest('[data-reading-tile]');
        if (over && element.contains(over)) { last = Number(over.dataset.readingTile); paint(); }
      }, ok => { if (ok) mark(Math.min(first, last), Math.max(first, last), reading); else render(); });
    } else if (bar) {
      event.preventDefault();
      const box = bar.querySelector('.bs-reading-track').getBoundingClientRect(), before = { ...draft };
      const pageAt = x => Math.min(state.pages, Math.max(1, Math.ceil((x - box.left) / box.width * state.pages)));
      const start = pageAt(event.clientX);
      const pick = page => { setDraft('from', Math.min(start, page)); setDraft('to', Math.max(start, page)); };
      pick(start);
      track(event, moving => pick(pageAt(moving.clientX)), ok => { if (!ok) { setDraft('from', before.from); setDraft('to', before.to); } });
    }
  });
  element.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset;
    if (data.readingUnit) { setUnit(data.readingUnit); return; }
    if (readOnly) return;
    // O toque e o arraste já marcaram no pointerup; aqui só entra o teclado.
    if (data.readingTile) { if (!event.detail) { const number = Number(data.readingTile); mark(number, number, !isRead(parsed().ranges, number)); } }
    else if (data.readingName) toggleName(data.readingName);
    else if (data.readingRemove) mark(...data.readingRemove.split('-').map(Number), false);
    else if ('readingAdd' in data) register();
    else if (data.readingStep) {
      event.preventDefault();
      const name = data.readingStep, start = toCount(draft.from || nextUnread(), limit());
      const current = toCount(draft[name], limit()) || (name === 'to' ? start - (Number(data.by) > 0 ? 1 : 0) : start);
      setDraft(name, Math.min(limit(), Math.max(1, current + Number(data.by))));
    }
  });
  element.addEventListener('input', event => {
    if (event.target.matches('[data-reading-from]')) { draft.from = event.target.value; paintPick(); }
    if (event.target.matches('[data-reading-to]')) { draft.to = event.target.value; paintPick(); }
  });
  element.addEventListener('change', event => {
    if (!event.target.matches('[data-reading-total]')) return;
    const name = unit === 'pages' ? 'pages' : 'chapterTotal', typed = toCount(event.target.value, UNITS[unit].max);
    state = { ...state, [name]: typed && Math.max(typed, highest(parsed().ranges)) };
    render();
    onChange({ [name]: state[name] });
  });
  element.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !event.target.matches('input')) return;
    event.preventDefault();
    if (event.target.matches('[data-reading-total]')) event.target.blur();
    else register();
  });

  render();
  return {
    element,
    setUnit,
    /** Valores marcados até aqui, sem mexer no intervalo que está sendo digitado. */
    peek: () => ({ readChapters: state.readChapters, readPages: state.readPages }),
    /** Atualiza com o que veio de fora, sem apagar o intervalo que está sendo digitado. */
    set(next) {
      const wanted = read({ ...state, ...next });
      if (JSON.stringify(wanted) === JSON.stringify(state)) return;
      state = wanted;
      render();
    },
    /** Valores atuais; um intervalo preenchido e ainda não marcado entra junto. */
    values() {
      if (toCount(draft.to, limit())) register();
      return { readChapters: state.readChapters, readPages: state.readPages, chapterTotal: state.chapterTotal };
    }
  };
}
