// Notas avulsas e capas dos cadernos. Tudo mora em uma lista só, com um item por nota e um por capa.
import { isSharedId } from './cloud-codec.js';
import { PAGES, localId, notebookKey } from './share-model.js';
import { normalizeHandwritingData, cloneHandwritingData, countHandwritingStrokes } from './handwriting-notes.js';

export { PAGES, notebookKey };

export const COVER_STYLES = [
  { id: 'couro', label: 'Couro' },
  { id: 'tecido', label: 'Tecido' },
  { id: 'espiral', label: 'Espiral' },
  { id: 'escolar', label: 'Escolar' },
  { id: 'kraft', label: 'Kraft' }
];
export const COVER_COLORS = [
  { id: 'verde', label: 'Verde', bg: '#2f5a45', shade: '#1b3529', ink: '#f4ecdb', accent: '#d9bd84' },
  { id: 'vinho', label: 'Vinho', bg: '#7b2f33', shade: '#4a1b1e', ink: '#f9efe6', accent: '#e4c190' },
  { id: 'marinho', label: 'Azul-marinho', bg: '#29436a', shade: '#172640', ink: '#f1f1ec', accent: '#d8bd88' },
  { id: 'petroleo', label: 'Petróleo', bg: '#1f6266', shade: '#123a3d', ink: '#eef5f3', accent: '#dcc392' },
  { id: 'terracota', label: 'Terracota', bg: '#b0573a', shade: '#733521', ink: '#fdf3e8', accent: '#f3d3a4' },
  { id: 'mostarda', label: 'Mostarda', bg: '#c8963a', shade: '#8a6220', ink: '#2c2010', accent: '#4f3510' },
  { id: 'ameixa', label: 'Ameixa', bg: '#5d3f69', shade: '#372440', ink: '#f6eef7', accent: '#dfbf97' },
  { id: 'rosa', label: 'Rosa antigo', bg: '#c58c8c', shade: '#8d5a5c', ink: '#321c1d', accent: '#5a2c2f' },
  { id: 'grafite', label: 'Grafite', bg: '#3d3f42', shade: '#212325', ink: '#f2f1ec', accent: '#cdb88f' },
  { id: 'areia', label: 'Areia', bg: '#dccdb0', shade: '#ab9670', ink: '#33291a', accent: '#7b5c2f' }
];
export const COVER_SYMBOLS = [
  { id: '', label: 'Sem símbolo', path: '' },
  { id: 'cruz', label: 'Cruz', path: '<path d="M12 3v18M6.5 8.5h11"/>' },
  { id: 'livro', label: 'Livro', path: '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5Zm0 0v13"/>' },
  { id: 'chama', label: 'Chama', path: '<path d="M12 3c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.5 1.5-4 2.5-5.5.5 1.5 1.2 2.2 2 2.5C11.5 8.5 11 6 12 3Z"/>' },
  { id: 'folha', label: 'Folha', path: '<path d="M5 19C4 10 9 4.5 20 4c.5 10-4.5 15.5-13 14.5M5 20.5C7 15 10 11.5 14.5 9"/>' },
  { id: 'coracao', label: 'Coração', path: '<path d="M12 20S3.5 15 3.5 9.2A4.6 4.6 0 0 1 12 6.7a4.6 4.6 0 0 1 8.5 2.5C20.5 15 12 20 12 20Z"/>' },
  { id: 'estrela', label: 'Estrela', path: '<path d="M12 3c.6 5.5 3.5 8.4 9 9-5.5.6-8.4 3.5-9 9-.6-5.5-3.5-8.400-9-9 5.5-.6 8.400-3.5 9-9Z"/>' },
  { id: 'ancora', label: 'Âncora', path: '<circle cx="12" cy="5.5" r="2.2"/><path d="M12 7.7V20.5M8.5 11h7M4.5 13.5c.5 4 3.5 7 7.5 7s7-3 7.5-7"/>' },
  { id: 'monte', label: 'Monte', path: '<path d="m2.5 19 6.5-11 4 6.5 2.5-4L21.5 19Z"/><circle cx="17" cy="6" r="1.8"/>' },
  { id: 'coroa', label: 'Coroa', path: '<path d="m4 17.5-1-10 5.5 4L12 5l3.5 6.5 5.5-4-1 10Zm0 3h16"/>' }
];
/** Cores das folhas. A cor escolhida é a que aparece, no tema claro e no escuro; sem cor, a folha segue o tema. */
export const PAPER_COLORS = [
  { id: '#ffffff', label: 'Branco' }, { id: '#fbf1dc', label: 'Creme' }, { id: '#fff2b3', label: 'Amarelo' }, { id: '#fde0cf', label: 'Pêssego' },
  { id: '#fbdde4', label: 'Rosa' }, { id: '#e6dff5', label: 'Lavanda' }, { id: '#d9e8f7', label: 'Azul' }, { id: '#dbeedb', label: 'Verde' },
  { id: '#d9c19a', label: 'Kraft' }, { id: '#2b3a4a', label: 'Azul-noite' }, { id: '#23392f', label: 'Verde-lousa' }, { id: '#1b1b1d', label: 'Preto' }
];
export const cleanPaper = value => /^#[\da-f]{6}$/i.test(value || '') ? value.toLowerCase() : '';
const luminance = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(part => part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4).reduce((sum, part, at) => sum + part * [0.2126, 0.7152, 0.0722][at], 0);
/** Tinta, linhas e links que dão para ler sobre a cor da folha. Sem cor, `null`: valem as do tema. */
export function paperLook(value) {
  const paper = cleanPaper(value);
  if (!paper) return null;
  const dark = luminance(paper) < 0.2, ink = dark ? '#f1ede2' : '#25231e';
  return { tone: dark ? 'dark' : 'light', vars: {
    '--paper': paper, '--paper-ink': ink, '--paper-soft': `color-mix(in srgb, ${ink} 74%, ${paper})`, '--paper-line': `color-mix(in srgb, ${ink} 14%, transparent)`,
    '--paper-link': dark ? '#a8d4b4' : '#1c5138', '--margin-line': dark ? 'rgb(235 140 122 / 0.36)' : 'rgb(190 72 62 / 0.36)'
  } };
}
const STYLE_IDS = COVER_STYLES.map(item => item.id), COLOR_IDS = COVER_COLORS.map(item => item.id), SYMBOL_IDS = COVER_SYMBOLS.map(item => item.id);
// A imagem pode vir de outra pessoa: só entra se for mesmo uma imagem embutida.
const SAFE_IMAGE = /^data:image\/(?:webp|jpeg|png);base64,[a-z0-9+/=]+$/i;

function hash(text) {
  let value = 2166136261;
  for (const char of String(text)) { value ^= char.codePointAt(0); value = Math.imul(value, 16777619); }
  value ^= value >>> 13; value = Math.imul(value, 0x5bd1e995); value ^= value >>> 15;
  return value >>> 0;
}
/** Número estável de cada caderno: define a capa inicial e o jeito como ele repousa na mesa. */
export const notebookSeed = name => hash(notebookKey(name));
export function defaultCover(name) {
  const seed = notebookSeed(name);
  return { style: STYLE_IDS[seed % STYLE_IDS.length], color: COLOR_IDS[(seed >>> 8) % COLOR_IDS.length], symbol: '', image: '', paperColor: '' };
}
export function normalizeCover(raw, name) {
  const base = defaultCover(name);
  return {
    style: STYLE_IDS.includes(raw?.style) ? raw.style : base.style,
    color: COLOR_IDS.includes(raw?.color) ? raw.color : base.color,
    symbol: SYMBOL_IDS.includes(raw?.symbol) ? raw.symbol : '',
    image: typeof raw?.image === 'string' && SAFE_IMAGE.test(raw.image) ? raw.image : '',
    paperColor: cleanPaper(raw?.paperColor)
  };
}

export function loadPages(storage = localStorage) {
  try { const value = JSON.parse(storage.getItem(PAGES)); return Array.isArray(value) ? value.filter(item => item && typeof item === 'object' && typeof item.id === 'string' && typeof item.notebook === 'string') : []; } catch { return []; }
}
export const savePages = (pages, storage = localStorage) => storage.setItem(PAGES, JSON.stringify(pages));

const isCover = item => item.kind === 'cover';
const inNotebook = name => { const key = notebookKey(name); return item => notebookKey(item.notebook) === key; };
export const coverOf = (pages, name) => normalizeCover(pages.find(item => isCover(item) && inNotebook(name)(item)), name);
/** A cor da folha de uma nota: a dela ou, sem uma própria, a do caderno. */
export const paperOf = (note, cover) => cleanPaper(note?.paperColor) || cleanPaper(cover?.paperColor);
export const strokesOf = note => countHandwritingStrokes(note?.handwriting);
export const cleanHandwriting = raw => raw ? cloneHandwritingData(normalizeHandwritingData(raw)) : undefined;
export const hasNoteContent = note => Boolean(String(note?.title || '').trim() || String(note?.text || '').trim() || strokesOf(note));
export const notesOf = (pages, name) => pages.filter(item => !isCover(item) && (name === undefined || inNotebook(name)(item))).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
export function noteTitle(note) {
  const title = String(note?.title || '').trim();
  if (title) return title;
  const line = String(note?.text || '').split('\n').map(item => item.trim()).find(Boolean) || '';
  return line ? line.length > 70 ? `${line.slice(0, 69).trimEnd()}…` : line : strokesOf(note) ? 'Nota manuscrita' : 'Nota sem título';
}

/** `received`: caderno de outra pessoa ({owner, parent}); a nota ou a capa nasce dentro do caderno dela. */
const pageId = (part, received) => received ? localId(received.owner, `${received.parent}|${part}`) : part;
export function newNote(notebook, received = null, now = new Date().toISOString()) {
  const id = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return { id: received ? pageId(`nota:${id}`, received) : id, kind: 'note', notebook, title: '', text: '', createdAt: now, updatedAt: now };
}
export function setCover(notebook, cover, received = null, storage = localStorage) {
  const pages = loadPages(storage), id = received ? pageId('capa', received) : `capa:${notebookKey(notebook)}`, at = pages.findIndex(item => item.id === id);
  const next = { ...(pages[at] || {}), ...normalizeCover(cover, notebook), id, kind: 'cover', notebook, updatedAt: new Date().toISOString() };
  if (at < 0) pages.push(next); else pages[at] = next;
  savePages(pages, storage);
}
export function putNote(note, storage = localStorage) {
  const pages = loadPages(storage), at = pages.findIndex(item => item.id === note.id);
  if (at < 0) pages.push(note); else pages[at] = note;
  savePages(pages, storage);
}
export function removeNote(id, storage = localStorage) { savePages(loadPages(storage).filter(item => item.id !== id), storage); }

/** Acompanha renomear, duplicar e excluir um caderno e devolve o novo identificador de cada nota copiada. O que é de outra pessoa não muda; só pode ser copiado. */
export function changeNotebook(action, name, nextName = '', storage = localStorage) {
  const pages = loadPages(storage), belongs = inNotebook(name), own = item => belongs(item) && !isSharedId(item.id), now = new Date().toISOString();
  const place = item => isCover(item) ? { ...item, id: `capa:${notebookKey(nextName)}`, notebook: nextName, updatedAt: now } : { ...item, notebook: nextName };
  // A capa que ninguém escolheu depende do nome; renomear não pode trocá-la.
  const cover = pages.some(item => isCover(item) && belongs(item)) ? [] : [{ ...defaultCover(name), id: '', kind: 'cover', notebook: name }];
  const copies = new Map(), copyId = id => copies.set(id, newNote(nextName).id).get(id);
  let next = pages;
  if (action === 'delete') next = pages.filter(item => !own(item));
  if (action === 'rename') next = [...pages.map(item => own(item) ? place(item) : item), ...cover.map(place)];
  if (action === 'duplicate') next = [...pages, ...[...pages.filter(belongs), ...cover].map(item => isCover(item) ? place(item) : { ...place(item), id: copyId(item.id) })];
  if (next !== pages && (next.length !== pages.length || action === 'rename')) savePages([...new Map(next.map(item => [item.id, item])).values()], storage);
  return copies;
}
