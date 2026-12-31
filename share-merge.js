// Junção de edições simultâneas: compara a última versão comum com a minha e a da outra pessoa.
import { PREACHING_FIELDS, mergePreachings } from './preachings.js';

export const stable = value => Array.isArray(value) ? `[${value.map(item => stable(item ?? null)).join(',')}]`
  : value && typeof value === 'object' ? `{${Object.keys(value).filter(key => value[key] !== undefined).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
    : JSON.stringify(value) ?? 'null';
export const same = (a, b) => a === b || stable(a) === stable(b);
const isPlain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Pares de posições iguais entre duas listas de trechos (maior subsequência comum). */
export function matches(a, b) {
  let start = 0, endA = a.length, endB = b.length;
  const head = [], tail = [];
  while (start < endA && start < endB && a[start] === b[start]) head.push([start, start++]);
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) tail.unshift([--endA, --endB]);
  const rows = endA - start, cols = endB - start;
  if (!rows || !cols || rows * cols > 4e6) return [...head, ...tail];
  const table = Array.from({ length: rows + 1 }, () => new Uint32Array(cols + 1));
  for (let i = rows - 1; i >= 0; i--) for (let j = cols - 1; j >= 0; j--) table[i][j] = a[start + i] === b[start + j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const middle = [];
  for (let i = 0, j = 0; i < rows && j < cols;) {
    if (a[start + i] === b[start + j]) middle.push([start + i++, start + j++]);
    else if (table[i + 1][j] >= table[i][j + 1]) i++;
    else j++;
  }
  return [...head, ...middle, ...tail];
}

function mergeTokens(base, mine, theirs, onConflict) {
  const left = new Map(matches(base, mine)), right = new Map(matches(base, theirs));
  const out = [];
  let b = 0, m = 0, t = 0;
  for (let i = 0; i <= base.length; i++) {
    const end = i === base.length;
    if (!end && !(left.has(i) && right.has(i))) continue;
    const mineEnd = end ? mine.length : left.get(i), theirsEnd = end ? theirs.length : right.get(i);
    const was = base.slice(b, i).join(''), ours = mine.slice(m, mineEnd).join(''), other = theirs.slice(t, theirsEnd).join('');
    if (ours === other || other === was) out.push(ours);
    else if (ours === was) out.push(other);
    else out.push(onConflict(was, ours, other));
    if (!end) out.push(base[i]);
    b = i + 1; m = mineEnd + 1; t = theirsEnd + 1;
  }
  return out.join('');
}

// Primeiro por linha ou parágrafo, depois por palavra, por fim por letra. No mesmo trecho, vale a minha.
const lines = text => text.split(/(?<=\n)|(?<=<\/(?:p|div|li|h[1-6]|blockquote|pre|tr|table)>)|(?<=<hr>)/i);
const words = text => text.split(/(?<=>)|(?=<)|(\s+)/).filter(Boolean);
export function mergeText(base, mine, theirs) {
  if (mine === theirs || theirs === base) return mine;
  if (mine === base) return theirs;
  return mergeTokens(lines(base), lines(mine), lines(theirs), (was, ours, other) => {
    if (!was) return ours.startsWith(other) ? ours : other.startsWith(ours) ? other : other + ours; // os dois escreveram algo novo no mesmo lugar
    if (!ours || !other) return ours || other; // apagar não vence uma edição
    return mergeTokens(words(was), words(ours), words(other), mergeSplice);
  });
}

/** Junta duas mudanças dentro do mesmo trecho curto quando elas não se cruzam. */
function mergeSplice(was, ours, other) {
  if (ours.startsWith(other) && !was) return ours;
  if (other.startsWith(ours) && !was) return other;
  const edit = next => {
    let head = 0, tail = 0;
    const limit = Math.min(was.length, next.length);
    while (head < limit && was[head] === next[head]) head++;
    while (tail < limit - head && was[was.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
    return { from: head, to: was.length - tail, text: next.slice(head, next.length - tail) };
  };
  const mine = edit(ours), theirs = edit(other), join = (first, second) => was.slice(0, first.from) + first.text + was.slice(first.to, second.from) + second.text + was.slice(second.to);
  // Os dois acrescentaram no mesmo ponto: quem abriu uma linha nova fica depois.
  if (mine.from === theirs.from && mine.to === theirs.to && mine.from === mine.to) {
    // Um é a continuação do outro: a mesma digitação, salva em dois momentos.
    if (mine.text.startsWith(theirs.text)) return ours;
    if (theirs.text.startsWith(mine.text)) return other;
    return /^\n/.test(theirs.text) && !/^\n/.test(mine.text) ? join(mine, theirs) : join(theirs, mine);
  }
  // Números e referências não se misturam: "3:16" com "4:1" não pode virar "4:16".
  if (/\d/.test(was + ours + other)) return ours;
  if (theirs.to <= mine.from) return join(theirs, mine);
  if (mine.to <= theirs.from) return join(mine, theirs);
  return ours;
}

function mergeList(base, mine, theirs) {
  const key = item => isPlain(item) && (typeof item.id === 'string' || typeof item.id === 'number') ? `#${item.id}` : stable(item);
  const index = list => new Map(list.map(item => [key(item), item]));
  const before = index(base), ours = index(mine), other = index(theirs);
  const pick = id => {
    const a = ours.get(id), b = other.get(id), was = before.get(id);
    if (a !== undefined && b !== undefined) return merge3(was, a, b);
    const only = a ?? b;
    // Sumiu de um lado: só vale como exclusão se o outro lado não mexeu.
    return was !== undefined && same(was, only) ? undefined : only;
  };
  // A ordem segue quem reordenou; os novos do outro lado entram depois do vizinho que tinham.
  const orderChanged = !same(base.map(key), mine.map(key));
  const [first, second] = orderChanged ? [mine, theirs] : [theirs, mine];
  const order = first.map(key);
  let previous = null;
  for (const item of second) {
    const id = key(item);
    if (!order.includes(id)) order.splice(previous === null ? 0 : order.indexOf(previous) + 1, 0, id);
    previous = id;
  }
  return [...new Set(order)].map(pick).filter(item => item !== undefined);
}

// Identificadores, cores, datas e códigos valem inteiros; só texto escrito é juntado por trecho.
const isAtomic = (key, mine, theirs) => STRUCTURAL.test(key) && !/note|text|html|title/i.test(key) || !/[\s<]/.test(mine + theirs) && /[\d:#_]/.test(mine + theirs);
const localDay = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
export function merge3(base, mine, theirs, key = '') {
  if (same(mine, theirs) || same(theirs, base)) return mine;
  if (same(mine, base)) return theirs;
  if (/updatedAt$/i.test(key) && typeof mine === 'string' && typeof theirs === 'string') return mine > theirs ? mine : theirs;
  if (typeof mine === 'string' && typeof theirs === 'string') return typeof base !== 'string' ? theirs : isAtomic(key, mine, theirs) ? mine : mergeText(base, mine, theirs);
  if (Array.isArray(mine) && Array.isArray(theirs)) return mergeList(Array.isArray(base) ? base : [], mine, theirs);
  if (isPlain(mine) && isPlain(theirs)) {
    const before = isPlain(base) ? base : {}, out = {};
    for (const name of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const value = merge3(before[name], mine[name], theirs[name], name);
      if (value !== undefined) out[name] = value;
    }
    return PREACHING_FIELDS.some(name => name in out) ? mergePreachings(before, mine, theirs, out, merge3, localDay()) : out;
  }
  // Um lado apagou e o outro editou: a edição fica. Sem versão comum, vale a do servidor.
  if (mine === undefined || theirs === undefined) return mine ?? theirs;
  return base === undefined ? theirs : mine;
}

const TAGS = new Set('A ABBR B BLOCKQUOTE BR CODE DEL DIV EM FONT H1 H2 H3 H4 H5 H6 HR I INS LI MARK OL P PRE S SMALL SPAN STRIKE STRONG SUB SUP TABLE TBODY TD TH THEAD TR U UL'.split(' '));
/** HTML escrito por outra pessoa: só formatação. Texto comum volta idêntico. */
export function cleanHtml(text, parser = globalThis.DOMParser) {
  if (!/<[a-z!/?]/i.test(text)) return text;
  if (!parser) return text.replace(/</g, '‹');
  const doc = new parser().parseFromString(text, 'text/html');
  let changed = doc.head.childNodes.length > 0;
  for (const node of [...doc.body.querySelectorAll('*')]) {
    if (!TAGS.has(node.tagName)) { changed = true; node.replaceWith(doc.createTextNode(node.textContent || '')); continue; }
    for (const { name, value } of [...node.attributes]) {
      const safe = name === 'style' ? !/url\s*\(|expression|@import|position\s*:/i.test(value)
        : name === 'href' ? /^(https?:|mailto:|#)/i.test(value.trim())
          : /^(class|title|dir|lang|color|colspan|rowspan|target|rel|contenteditable|data-[\w-]+|aria-[\w-]+)$/i.test(name);
      if (!safe) { changed = true; node.removeAttribute(name); }
    }
  }
  return changed ? doc.body.innerHTML : text;
}

const STRUCTURAL = /(^|[a-z_])(id|ids|key)$|color|style|kind|type|status|template|version|book$|family|align|position|width|height|size|opacity|date$|At$/i;
// O banco recusa o caractere nulo e metades soltas de um emoji (um título cortado no meio dele).
const LONE = /\u0000|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
const storable = text => text.replace(LONE, '');
/** O valor como o banco aceita, sem mudar mais nada. */
export function sendable(value) {
  if (typeof value === 'string') return storable(value);
  if (Array.isArray(value)) return value.map(sendable);
  return isPlain(value) ? Object.fromEntries(Object.entries(value).map(([name, item]) => [storable(name), sendable(item)])) : value;
}
/** Limpa um registro recebido antes de ele chegar às telas. */
export function cleanRecord(value, key = '') {
  if (typeof value === 'string') value = storable(value);
  if (typeof value === 'string') return STRUCTURAL.test(key) && !/note|text|html|title/i.test(key) ? value.replace(/[<>"'`]/g, '') : cleanHtml(value);
  if (Array.isArray(value)) return value.map(item => cleanRecord(item, key));
  if (!isPlain(value)) return value;
  const out = {};
  for (const [name, item] of Object.entries(value)) {
    if (name === '__proto__' || name === 'constructor' || name === 'prototype') continue;
    out[/[<>"'`]/.test(name) ? name.replace(/[<>"'`]/g, '') : name] = cleanRecord(item, name);
  }
  return out;
}

/** Onde o cursor fica quando o texto muda em volta dele. */
export function shiftCaret(before, after, caret) {
  let head = 0, tail = 0;
  const limit = Math.min(before.length, after.length);
  while (head < limit && before[head] === after[head]) head++;
  while (tail < limit - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return caret <= head ? caret : caret >= before.length - tail ? caret + after.length - before.length : Math.min(caret, after.length - tail);
}
export function setFieldKeepingCaret(input, value) {
  if (input.value === value) return;
  if (document.activeElement !== input || typeof input.selectionStart !== 'number') { input.value = value; return; }
  const before = input.value, start = shiftCaret(before, value, input.selectionStart), end = shiftCaret(before, value, input.selectionEnd);
  input.value = value;
  input.setSelectionRange(start, end);
}
/** Copia um valor por cima de outro sem trocar os objetos: uma janela aberta continua apontando para o dado certo. */
export function assignDeep(target, source) {
  if (Array.isArray(target) && Array.isArray(source)) {
    const known = new Map(target.filter(item => isPlain(item) && item.id).map(item => [item.id, item]));
    const next = source.map((item, index) => { const old = isPlain(item) && (item.id ? known.get(item.id) : isPlain(target[index]) && !target[index].id ? target[index] : null); return old ? assignDeep(old, item) : item; });
    target.splice(0, target.length, ...next);
    return target;
  }
  if (!isPlain(target) || !isPlain(source)) return source;
  for (const name of Object.keys(target)) if (!(name in source)) delete target[name];
  for (const [name, value] of Object.entries(source)) target[name] = assignDeep(target[name], value);
  return target;
}
