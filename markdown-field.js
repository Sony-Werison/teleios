// Campos de texto que se formatam na hora. O que fica guardado continua sendo texto simples, com as marcas de markdown,
// então a junção de edições, a busca, o backup e as versões antigas do app seguem funcionando.
import { HIGHLIGHT, editableMarks, enableOutlineMarkdown, fence, heading, inlineMarkdown, inlinePattern, isRule, listItem, markdownOutlineHtml, quoteLine } from './outline-markdown.js';
import { cellPoint, isTableRule, tableAt, tableLines, tableRowText } from './markdown-table.js';
import { shiftCaret } from './share-merge.js';

const escapeText = text => text.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char]));
const MARKERS = { strong: '**', em: '*', s: '~~', mark: '==' };
const TAG_MARKS = { STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', S: 's', STRIKE: 's', DEL: 's', MARK: 'mark', CODE: 'code' };
const BLOCK = /^(?:P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|HR)$/;
const CARET = '\uE000';

const markerSize = ([, literal, code, both, bold, strike, highlight]) => literal || code ? 1 : both ? 3 : bold || strike || highlight ? 2 : 1;
/** O texto de uma linha sem as marcas de negrito, itálico e afins. */
function inlineText(text) {
  let out = '', end = 0;
  for (const match of text.matchAll(inlinePattern)) {
    const size = markerSize(match), [token, literal, code] = match;
    out += text.slice(end, match.index) + (literal || (code ? token.slice(1, -1) : inlineText(token.slice(size, -size))));
    end = match.index + token.length;
  }
  return out + text.slice(end);
}
/** Quantas letras aparecem na tela antes da posição `at` do texto com marcas. */
function visibleOffset(text, at) {
  let out = 0, end = 0;
  for (const match of text.matchAll(inlinePattern)) {
    const [token, literal, code] = match, size = markerSize(match), stop = match.index + token.length;
    if (at <= match.index) break;
    out += match.index - end;
    end = stop;
    if (at >= stop) { out += literal ? 1 : code ? token.length - 2 : inlineText(token.slice(size, -size)).length; continue; }
    const inner = Math.max(0, Math.min(at - match.index - size, token.length - size * 2));
    return out + (literal ? 0 : code ? inner : visibleOffset(token.slice(size, -size), inner));
  }
  return out + Math.max(0, at - end);
}

/** O texto sem nenhuma marca, para trechos, buscas e listas. */
export function plainMarkdown(raw) {
  const text = String(raw ?? '');
  if (!/[#*_~=`>\\+-]/.test(text)) return text;
  let table = 0;
  return text.split('\n').map((line, index, lines) => {
    if (isRule(line)) return '';
    table = Math.max(table, tableAt(lines, index)?.end || 0);
    if (index < table) return isTableRule(line) ? '' : inlineText(tableRowText(line));
    if (fence.test(line)) return '';
    const title = line.match(heading), item = !title && line.match(listItem);
    if (item) return item[1] + (item[2].endsWith('.') ? `${item[2]} ` : '') + inlineText(item[3]);
    return inlineText(title ? title[2] : line.replace(quoteLine, ''));
  }).join('\n');
}
export const markdownHtml = text => markdownOutlineHtml(text, { lines: true });

/* Do que está na tela para o texto com marcas */
function protect(text) {
  return inlineMarkdown(text) === escapeText(text) ? text : text.replace(/[\\`*_~=]/g, '\\$&');
}
function joinRuns(runs, order = Object.keys(MARKERS), inStrong = false) {
  if (!order.length) {
    const parts = [];
    for (const run of runs) if (parts.length && parts.at(-1).code === run.marks.has('code')) parts.at(-1).text += run.text; else parts.push({ code: run.marks.has('code'), text: run.text });
    return parts.map(({ code, text }) => !code ? protect(text) : text && !text.includes('`') ? `\`${text}\`` : text).join('');
  }
  const [mark, ...rest] = order, groups = [];
  for (const run of runs) if (groups.length && groups.at(-1).on === run.marks.has(mark)) groups.at(-1).runs.push(run); else groups.push({ on: run.marks.has(mark), runs: [run] });
  return groups.map(({ on, runs: part }) => {
    const text = joinRuns(part, rest, inStrong || on && mark === 'strong');
    if (!on) return text;
    // "**negrito *e itálico***" confundiria os asteriscos; ali o itálico usa o traço baixo.
    const marker = mark === 'em' && inStrong && groups.length > 1 ? '_' : MARKERS[mark], [, before, body, after] = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
    return body ? before + marker + body + marker + after : text;
  }).join('');
}
function serialize(root, caret = null) {
  const lines = [];
  let runs = null;
  const flush = place => {
    if (!runs) return;
    const pre = place.pre, text = pre ? runs.map(run => run.text).join('') : joinRuns(runs.filter(run => run.text)), prefix = place.used ? place.rest : place.first;
    lines.push(pre || text.trim() ? prefix + text : prefix.trim() ? '' : text);
    place.used = true;
    runs = null;
  };
  const write = (text, marks, place) => {
    text.replace(/[\r\u200b]/g, '').replace(/\u00a0/g, ' ').split('\n').forEach((part, index) => {
      if (index) { runs ||= []; flush(place); }
      if (part || index) (runs ||= []).push({ text: part, marks });
    });
  };
  const visit = (node, marks, place, depth) => {
    if (node.nodeType === Node.TEXT_NODE) {
      write(caret?.node === node ? node.data.slice(0, caret.offset) + CARET + node.data.slice(caret.offset) : node.data, marks, place);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName;
    if (tag === 'BR') { runs ||= []; flush(place); return; }
    if (tag === 'HR') { flush(place); lines.push('---'); return; }
    if (tag === 'TABLE') {
      flush(place);
      const start = lines.length;
      const rows = tableLines(node, cell => { block(cell, { first: '', rest: '' }, 0); return lines.splice(start).map(line => line.trim()).join('<br>'); });
      lines.push(...rows);
      return;
    }
    if (!BLOCK.test(tag)) {
      const mark = TAG_MARKS[tag], next = new Set(marks);
      if (mark) next.add(mark);
      if (node.style?.backgroundColor === HIGHLIGHT) next.add('mark');
      if (tag !== 'FONT' && /^(?:bold|[6-9]00)$/.test(node.style?.fontWeight)) next.add('strong');
      if (node.style?.fontStyle === 'italic') next.add('em');
      children(node, next, place, depth);
      return;
    }
    flush(place);
    if (tag === 'UL' || tag === 'OL') {
      let number = Number(node.getAttribute('start')) || 1;
      for (const child of node.childNodes) {
        if (child.nodeName === 'LI') { const indent = '  '.repeat(depth), first = tag === 'OL' ? `${number++}. ` : '- '; block(child, { first: indent + first, rest: `${indent}  ` }, depth + 1); }
        else visit(child, marks, { first: '', rest: '' }, /^[UO]L$/.test(child.nodeName) ? depth + 1 : depth);
      }
      return;
    }
    if (tag === 'PRE') { lines.push('```'); block(node, { first: '', rest: '', pre: true }, depth); lines.push('```'); return; }
    const title = tag.match(/^H([1-6])$/), prefix = title ? `${'#'.repeat(Number(title[1]))} ` : tag === 'BLOCKQUOTE' ? '> ' : '';
    block(node, prefix ? { first: prefix, rest: prefix } : place, depth);
  };
  const children = (node, marks, place, depth) => {
    [...node.childNodes].forEach((child, index) => {
      if (caret?.node === node && caret.offset === index) write(CARET, marks, place);
      visit(child, marks, place, depth);
    });
    if (caret?.node === node && caret.offset >= node.childNodes.length) write(CARET, marks, place);
  };
  const block = (node, place, depth) => { children(node, new Set(), place, depth); flush(place); };
  block(root, { first: '', rest: '' }, 0);
  return lines.join('\n');
}
export const readMarkdown = root => serialize(root);

/** Posição do cursor no texto com marcas, ou -1 quando ele está fora do campo. */
export function markdownCaret(root, side = 'focus') {
  const selection = document.getSelection(), node = selection?.[`${side}Node`];
  if (!node || !root.contains(node)) return -1;
  const at = serialize(root, { node, offset: selection[`${side}Offset`] }).indexOf(CARET);
  return Math.min(at < 0 ? Infinity : at, serialize(root).length);
}

/* Do texto com marcas para a tela */
const hasBlocks = 'table,li,hr,h1,h2,h3,h4,h5,h6,blockquote,pre';
export const markMarkdownBlank = root => root.classList.toggle('is-empty', !root.textContent.replace(/\u200b/g, '') && !root.querySelector(hasBlocks) && root.querySelectorAll('div,p,br').length <= 2);
const markBlank = markMarkdownBlank;
export function renderMarkdown(root, text) {
  root.innerHTML = text ? editableMarks(markdownHtml(text)) : '';
  markBlank(root);
}
/** O elemento e o ponto da tela que correspondem à posição `at` de `text`, que acabou de ser mostrado em `root`. */
function screenPoint(root, text, at) {
  const lines = text.split('\n'), row = text.slice(0, at).split('\n').length - 1;
  let col = at - lines.slice(0, row).reduce((sum, line) => sum + line.length + 1, 0);
  const elements = [...root.querySelectorAll('div,h1,h2,h3,h4,h5,h6,blockquote,li,hr,pre,tr')];
  let next = 0, element = null, skip = 0, code = null, table = null;
  for (let index = 0; index <= row; index++) {
    const line = lines[index];
    if (code) { if (fence.test(line)) { code = null; skip = Infinity; } else { skip = code.length; code.length += line.length + 1; } continue; }
    if (table && index === table.start + 1) continue;
    if (table && index >= table.end) table = null;
    if (!table) { table = tableAt(lines, index); if (table) table.start = index; }
    element = elements[next++]; skip = 0;
    if (element?.tagName === 'PRE') code = { length: 0 };
  }
  if (!element) return null;
  let line = lines[row];
  if (element.tagName === 'TR') { const point = cellPoint(row === table.start + 1 ? lines[table.start] : line, col); element = element.cells[Math.min(point.column, element.cells.length - 1)]; line = point.text; col = point.at; }
  const title = line.match(heading), item = line.match(listItem), inPre = element.tagName === 'PRE';
  const start = inPre ? 0 : title ? line.length - title[2].length : item ? line.length - item[3].length : element.tagName === 'BLOCKQUOTE' ? line.match(quoteLine)[0].length : 0;
  let left = inPre ? skip + (skip === Infinity ? 0 : col) : visibleOffset(line.slice(start), Math.max(0, col - start)), last = null;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, node => node.nodeType === Node.ELEMENT_NODE ? /^[UO]L$/.test(node.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP : NodeFilter.FILTER_ACCEPT);
  for (let node; (node = walker.nextNode());) { if (left <= node.data.length) return [node, left]; left -= node.data.length; last = node; }
  return last ? [last, last.data.length] : [element, 0];
}
export function placeMarkdownCaret(root, text, start, end = start) {
  const from = screenPoint(root, text, start), to = end === start ? from : screenPoint(root, text, end);
  if (from && to) document.getSelection().setBaseAndExtent(...from, ...to);
  else document.getSelection().collapse(root, 0);
}

/* Um <textarea data-markdown> continua sendo a fonte do valor; quem aparece é uma folha editável, logo depois dele. */
const native = globalThis.HTMLTextAreaElement?.prototype, nativeValue = native && Object.getOwnPropertyDescriptor(native, 'value');
const LOOK = ['font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-align', 'color', 'background-color', 'background-image', 'background-size', 'background-attachment',
  'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius', 'box-sizing', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'flex-grow', 'flex-shrink', 'flex-basis', 'align-self', 'grid-column-start', 'grid-column-end', 'scroll-margin-top', 'scroll-margin-bottom'];
function copyLook(field, surface) {
  const look = getComputedStyle(field), size = parseFloat(look.fontSize) || 14, line = parseFloat(look.lineHeight) || size * 1.5;
  for (const name of LOOK) surface.style.setProperty(name, look.getPropertyValue(name));
  surface.style.lineHeight = `${line}px`;
  const frame = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].reduce((sum, name) => sum + (parseFloat(look[name]) || 0), 0);
  surface.style.minHeight = `${Math.max(parseFloat(look.minHeight) || 0, field.rows * line + frame)}px`;
}
const surfaces = new WeakMap(), fields = new WeakMap();
/** O campo de texto por trás da folha que está com o cursor. */
export const markdownFieldOf = element => fields.get(element) || element;

export function enhanceMarkdownField(field) {
  if (surfaces.has(field)) { copyLook(field, surfaces.get(field)); return; }
  const surface = document.createElement('div'), hadFocus = document.activeElement === field, first = [field.selectionStart, field.selectionEnd];
  const stored = () => nativeValue.get.call(field), store = value => nativeValue.set.call(field, value);
  let composing = false, waiting = null, range = [stored().length, stored().length];
  surface.className = 'md-surface';
  surface.spellcheck = field.spellcheck;
  surface.setAttribute('role', 'textbox');
  surface.setAttribute('aria-multiline', 'true');
  const sync = () => {
    const locked = field.readOnly || field.disabled;
    surface.contentEditable = String(!locked);
    surface.tabIndex = 0;
    surface.hidden = field.hidden;
    surface.setAttribute('aria-readonly', String(locked));
    surface.dataset.placeholder = field.placeholder;
    const label = field.getAttribute('aria-label') || [...field.labels || []].map(item => (item.querySelector('span') || item).textContent.trim()).join(' ');
    if (label) surface.setAttribute('aria-label', label);
  };
  const focused = () => document.activeElement === surface;
  const selected = side => focused() ? markdownCaret(surface, side) : -1;
  const remember = () => { const at = [selected('anchor'), selected('focus')]; if (at.every(value => value >= 0)) range = at.sort((a, b) => a - b); return range; };
  const select = (start, end = start) => { const size = stored().length; range = [Math.min(start, size), Math.min(end, size)]; if (focused()) placeMarkdownCaret(surface, stored(), ...range); };
  function setValue(value) {
    const before = stored();
    store(value);
    const after = stored();
    if (after === before) return;
    if (composing) { waiting = after; return; }
    const [start, end] = remember();
    renderMarkdown(surface, after);
    if (focused()) select(shiftCaret(before, after, start), shiftCaret(before, after, end)); else range = [after.length, after.length];
  }
  Object.defineProperties(field, {
    value: { configurable: true, get: stored, set: setValue },
    selectionStart: { configurable: true, get: () => remember()[0], set: value => select(value, Math.max(value, range[1])) },
    selectionEnd: { configurable: true, get: () => remember()[1], set: value => select(Math.min(value, range[0]), value) },
    focus: { configurable: true, value: options => { if (focused()) return; surface.focus(options); if (surface.isContentEditable) placeMarkdownCaret(surface, stored(), ...range); } },
    blur: { configurable: true, value: () => surface.blur() },
    select: { configurable: true, value: () => select(0, stored().length) },
    setSelectionRange: { configurable: true, value: (start, end) => select(start, end) }
  });
  const read = () => {
    markBlank(surface);
    const value = readMarkdown(surface);
    if (value === stored()) return;
    store(field.maxLength >= 0 ? value.slice(0, field.maxLength) : value);
    field.dispatchEvent(new InputEvent('input', { bubbles: true }));
  };
  const room = event => {
    if (field.maxLength < 0 || !/^insert/.test(event.inputType || 'insert') || stored().length < field.maxLength || !document.getSelection()?.isCollapsed) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  surface.addEventListener('beforeinput', room);
  surface.addEventListener('paste', room);
  // Sublinhado não existe em markdown: aceitar o atalho mostraria algo que some ao reabrir.
  surface.addEventListener('beforeinput', event => { if (event.inputType === 'formatUnderline') event.preventDefault(); });
  surface.addEventListener('drop', event => event.preventDefault());
  enableOutlineMarkdown(surface, { lines: true, tabInLists: true });
  surface.addEventListener('compositionstart', () => { composing = true; });
  surface.addEventListener('compositionend', () => {
    composing = false;
    read();
    if (waiting !== null && waiting !== stored()) { const value = waiting; waiting = null; setValue(value); }
    waiting = null;
  });
  surface.addEventListener('input', event => { event.stopPropagation(); read(); });
  surface.addEventListener('focusin', event => field.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: event.relatedTarget })));
  surface.addEventListener('focusout', event => {
    field.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: event.relatedTarget }));
    field.dispatchEvent(new FocusEvent('blur', { relatedTarget: event.relatedTarget }));
  });
  field.addEventListener('click', event => { event.stopPropagation(); if (!focused()) field.focus(); });
  new MutationObserver(sync).observe(field, { attributes: true, attributeFilter: ['readonly', 'disabled', 'hidden', 'placeholder', 'aria-label'] });
  surfaces.set(field, surface);
  fields.set(surface, field);
  copyLook(field, surface);
  sync();
  renderMarkdown(surface, stored());
  field.after(surface);
  field.classList.add('md-source');
  if (hadFocus) { range = first; surface.focus({ preventScroll: true }); if (surface.isContentEditable) placeMarkdownCaret(surface, stored(), ...range); }
}

/** Liga a formatação em todo campo marcado que entrar na página, no mesmo instante em que ele aparece. */
export function watchMarkdownFields(root = document.body) {
  const selector = 'textarea[data-markdown]', upgrade = node => { if (node.matches?.(selector)) enhanceMarkdownField(node); node.querySelectorAll?.(selector).forEach(enhanceMarkdownField); };
  upgrade(root);
  new MutationObserver(records => { for (const { addedNodes } of records) for (const node of addedNodes) if (node.nodeType === Node.ELEMENT_NODE && node.isConnected) upgrade(node); }).observe(root, { childList: true, subtree: true });
  const refresh = () => requestAnimationFrame(() => document.querySelectorAll(selector).forEach(enhanceMarkdownField));
  new MutationObserver(refresh).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('resize', refresh);
}
