// Banco de ilustrações e citações: dados, busca, texto que entra no esboço e
// em quais sermões cada item já foi usado.
import { normalizeSearchText } from './quick-search.js';

export const ILLUSTRATIONS_KEY = 'canvas-biblico-illustrations-v1';
export const QUOTE = 'quote', STORY = 'story';
const MAX_THEME = 40, MAX_THEMES = 12;
// Textos curtos ("Deus é amor") aparecem em qualquer sermão e não provam o uso.
const MIN_MATCH = 40;
const isPlain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const oneLine = (value, max) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
const escapeText = value => String(value).replace(/[&<>"]/g, letter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[letter]));

/** Separa por vírgula e reaproveita a grafia de um tema que já existe ("fe" vira "Fé"). */
export function parseThemes(value, known = []) {
  const spelling = new Map(known.map(theme => [normalizeSearchText(theme), theme])), result = new Map();
  for (const raw of Array.isArray(value) ? value : String(value || '').split(/[,;\n]/)) {
    const theme = oneLine(raw, MAX_THEME), key = normalizeSearchText(theme);
    if (key && !result.has(key)) result.set(key, spelling.get(key) || theme);
  }
  return [...result.values()].slice(0, MAX_THEMES);
}

export function itemTitle(item) {
  if (item.title) return item.title;
  const text = oneLine(item.text, 400);
  return text.length > 70 ? `${text.slice(0, 70).replace(/\s+\S*$/, '')}…` : text;
}
export const itemCredit = item => [item.author, item.source].filter(Boolean).join(', ');

export function themeCounts(items) {
  const counts = new Map();
  for (const item of items) for (const theme of item.themes) counts.set(theme, (counts.get(theme) || 0) + 1);
  return [...counts].sort(([a], [b]) => a.localeCompare(b, 'pt-BR'));
}

/** Todas as palavras precisam aparecer, em qualquer campo; sem busca, o mais recente vem primeiro. */
export function filterIllustrations(items, { query = '', kind = '', theme = '' } = {}) {
  const words = normalizeSearchText(query).split(' ').filter(Boolean);
  return items.filter(item => {
    if (kind && item.kind !== kind || theme && !item.themes.includes(theme)) return false;
    if (!words.length) return true;
    const all = normalizeSearchText([item.title, item.text, item.author, item.source, ...item.themes].join(' '));
    return words.every(word => all.includes(word));
  });
}

/** O bloco leva o id do item: assim o uso continua reconhecido mesmo que o texto seja adaptado. */
export function illustrationHtml(item) {
  const lines = value => escapeText(value).replace(/\r\n?/g, '\n').replace(/\n/g, '<br>'), text = item.text.trim();
  const quoted = /^["“«'‘]/.test(text) ? text : `“${text}”`;
  const credit = [item.author && escapeText(item.author), item.source && `<em>${escapeText(item.source)}</em>`].filter(Boolean).join(', ');
  const title = item.kind === STORY && item.title ? `<strong>${escapeText(item.title)}</strong><br>` : '';
  return `<blockquote data-illustration="${escapeText(item.id)}">${title}${lines(item.kind === QUOTE ? quoted : text)}${credit ? `<br>— ${credit}` : ''}</blockquote>`;
}

const words = text => normalizeSearchText(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const outlineWords = html => words(html.replace(/<(?:br|hr|\/?(?:p|div|h[1-6]|li|ul|ol|blockquote|pre))\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));

/** Uso por item: o bloco inserido, ou o mesmo texto colado ou digitado antes de entrar no banco. */
export function createUsageIndex() {
  const outlines = new Map();
  return (items, sermons) => {
    const usage = new Map(items.map(item => [item.id, []])), texts = items.map(item => [item.id, words(item.text)]).filter(([, text]) => text.length >= MIN_MATCH), present = new Set();
    for (const sermon of sermons) {
      const html = String(sermon.data?.sermonOutlineHtml || '');
      present.add(sermon.id);
      if (outlines.get(sermon.id)?.html !== html) outlines.set(sermon.id, { html, text: ` ${outlineWords(html)} `, ids: new Set([...html.matchAll(/data-illustration="([^"]+)"/g)].map(match => match[1])) });
      const outline = outlines.get(sermon.id), found = new Set(outline.ids);
      for (const [id, text] of texts) if (!found.has(id) && outline.text.includes(` ${text} `)) found.add(id);
      for (const id of found) usage.get(id)?.push(sermon);
    }
    for (const id of outlines.keys()) if (!present.has(id)) outlines.delete(id);
    return usage;
  };
}

export function createIllustrationStore(storage = localStorage, clock = () => new Date()) {
  const items = () => {
    let list; try { list = JSON.parse(storage.getItem(ILLUSTRATIONS_KEY)); } catch { /* Valor danificado: começa vazio. */ }
    return (Array.isArray(list) ? list : []).filter(item => isPlain(item) && typeof item.id === 'string' && item.id && item.text)
      .map(item => ({ ...item, kind: item.kind === QUOTE ? QUOTE : STORY, title: item.title || '', text: String(item.text), author: item.author || '', source: item.source || '', themes: Array.isArray(item.themes) ? item.themes.filter(theme => typeof theme === 'string' && theme) : [] }))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  };
  const write = list => storage.setItem(ILLUSTRATIONS_KEY, JSON.stringify(list));
  function save(input) {
    const all = items(), existing = all.find(item => item.id === input.id), now = clock().toISOString();
    const text = String(input.text || '').replace(/\r\n?/g, '\n').trim().slice(0, 20000);
    if (!text) throw new Error('Escreva o texto da ilustração ou citação.');
    const item = {
      ...existing, id: existing?.id || input.id || globalThis.crypto?.randomUUID?.() || `i-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
      kind: input.kind === QUOTE ? QUOTE : STORY, title: oneLine(input.title, 160), text, author: oneLine(input.author, 160), source: oneLine(input.source, 240),
      themes: parseThemes(input.themes, themeCounts(all.filter(other => other.id !== input.id)).map(([theme]) => theme)),
      createdAt: existing?.createdAt || input.createdAt || now, updatedAt: now
    };
    write([...all.filter(other => other.id !== item.id), item]);
    return item;
  }
  return { items, save, remove: id => write(items().filter(item => item.id !== id)) };
}
