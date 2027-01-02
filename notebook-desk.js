// Biblioteca de cadernos: a mesa com as capas, a lista, a tabela, o caderno aberto e as notas avulsas.
import { createEmbeddedHandwritingPad } from './handwriting-notes.js';
import { merge3, mergeText, same, setFieldKeepingCaret } from './share-merge.js';
import { HISTORY_ICON } from './share-history.js';
import { textSizeBar } from './text-size.js';
import { editableMarks, enableOutlineMarkdown, markdownOutlineHtml } from './outline-markdown.js';
import { outlineText } from './outline-versions.js';
import { NOTE_WORDS, openOutlineVersions, versionLabel } from './outline-versions-ui.js';
import { bindRichToolbar, printButton, replaceKeepingCaret, richToolbarMarkup } from './rich-toolbar.js';
import { startSort } from './drag-sort.js';
import { FOLDER_COLORS, FOLDER_STYLES, NOTE_SORTS, changeFolder, createFolder, deleteFolder, folderLook, loadOrganizer, moveFolder, orderNotes, setNotebook } from './notebook-folders.js';
import { layoutPages, openingOf } from './notebook-pagination.js';
import {
  COVER_COLORS, COVER_STYLES, COVER_SYMBOLS, PAGES, PAPER_COLORS, changeNotebook, cleanHandwriting, cleanPaper, coverOf, defaultCover, hasNoteContent,
  loadPages, newNote, normalizeCover, notebookKey, notebookSeed, noteTitle, notesOf, paperLook, paperOf, putNote, removeNote, setCover, strokesOf
} from './notebook-pages.js';

const VIEW_KEY = 'canvas-biblico-notebook-view-v1', WOOD_KEY = 'canvas-biblico-notebook-desk-wood-v1';
const WIDTH_KEY = 'teleios-note-width-v1'; // só deste aparelho: depende do tamanho da tela
const WIDTHS = [{ id: 'standard' }, { id: 'full' }];
const VIEWS = [
  { id: 'desk', label: 'Mesa', title: 'Cadernos sobre a mesa' },
  { id: 'cards', label: 'Lista', title: 'Um cartão por caderno' },
  { id: 'table', label: 'Tabela', title: 'Todos os capítulos e notas em linhas' }
];
const LEAFS_HEIGHT = 64; // barra de páginas e respiro embaixo do caderno
const WOODS = [{ id: 'oak', label: 'Carvalho' }, { id: 'walnut', label: 'Nogueira' }, { id: 'ebony', label: 'Ébano' }];
const SORTS = [['recent', 'Mais recentes'], ['title', 'Nome (A–Z)'], ['size', 'Mais anotações']];
const TABLE_SORTS = [['chapter', 'Livro e capítulo'], ['updated', 'Modificado em'], ['notebook', 'Caderno'], ['version', 'Tradução'], ['notes', 'Notas'], ['marks', 'Formatação e realces']];
const SEARCH_FROM = 8; // dentro de um caderno, a busca só aparece quando há itens para procurar

const icon = (body, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = {
  back: icon('<path d="M19 12H5m6-6-6 6 6 6"/>', 15),
  open: icon('<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>', 14),
  note: icon('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/>', 14),
  chapter: icon('<path d="M12 5v14M5 12h14"/>', 14),
  cover: icon('<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2.2-.5-1.3.3-2.8 2-2.800H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10Z"/><path d="M7.5 11h.01M11 7.500h.01M15.5 8.500h.01"/>', 14),
  copy: icon('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>', 14),
  share: icon('<circle cx="9" cy="8" r="3.2"/><path d="M3 19a6 6 0 0 1 12 0"/><path d="M18 8v6m-3-3h6"/>', 14),
  trash: icon('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/>', 14),
  folder: icon('<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>', 14),
  folderPlus: icon('<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M12 10.5v5m-2.5-2.5h5"/>', 14),
  bible: icon('<path d="M5 4a1.5 1.5 0 0 1 1.5-1.5H19V19H6.500A1.5 1.5 0 0 0 5 20.500Z"/><path d="M5 20.500A1.5 1.5 0 0 0 6.500 22H19M12 6v7M9.500 8.500h5"/>', 14),
  prev: icon('<path d="m15 18-6-6 6-6"/>', 17),
  next: icon('<path d="m9 18 6-6-6-6"/>', 17),
  grip: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
  top: icon('<path d="M5 4h14M12 20V9m-5 5 5-5 5 5"/>', 14),
  up: icon('<path d="M12 19V5m-6 6 6-6 6 6"/>', 14),
  down: icon('<path d="M12 5v14m-6-6 6 6 6-6"/>', 14),
  bottom: icon('<path d="M5 20h14M12 4v11m-5-5 5 5 5-5"/>', 14),
  pen: '<svg class="nb-pen-badge" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Inclui escrita à mão"><title>Inclui escrita à mão</title><path d="m12 19 7-7 3 3-7 7-3-3Z"/><path d="m18 13-1.5-7.500L2 2l3.5 14.500L13 18l5-5Z"/></svg>',
  width: icon('<path d="M3 5v14M21 5v14M7 12h10M10 9l-3 3 3 3M14 9l3 3-3 3"/>', 15),
  importMd: icon('<path d="M12 3v12m-4-4 4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>', 14),
  check: icon('<path d="m5 12 4.5 4.5L19 7"/>', 12),
  checkSq: icon('<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><path d="m8 12.2 2.8 2.8L16.2 9.5"/>', 14),
  dots: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5.5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="18.5" r="1.8"/></svg>'
};
/* O que fica em volta dos cadernos, visto de cima. */
const FOLDER_ELASTIC = `<svg class="nb-folder-elastic" viewBox="0 0 100 150" aria-hidden="true">${['M72 23 99.6 51.5', 'M72 149.7 99.6 121.2'].map(d => `<path class="is-shadow" d="${d}" transform="translate(-.7 1.3)"/><path class="is-band" d="${d}"/><path class="is-weave" d="${d}"/>`).join('')}</svg>`;
const FOLDER_CLIP = '<svg class="nb-folder-clip" viewBox="0 0 24 60" aria-hidden="true"><path class="is-shadow" d="M7 18v30a5 5 0 0 0 10 0V11a7 7 0 0 0-14 0v34" transform="translate(1.4 1.6)"/><path d="M7 18v30a5 5 0 0 0 10 0V11a7 7 0 0 0-14 0v34"/></svg>';
const symbolIcon = path => `<svg class="nb-folder-symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const MUG = `<svg class="nb-mug" viewBox="0 0 120 120" aria-hidden="true"><path d="M92 47c20-7 27 25 3 26" fill="none" stroke="#e9e2d5" stroke-width="9" stroke-linecap="round"/><circle cx="54" cy="60" r="44" fill="#f3ede1"/><circle cx="54" cy="60" r="44" fill="none" stroke="#cfc4b0" stroke-width="1.5"/><circle cx="54" cy="60" r="36" fill="#d9cfbd"/><circle cx="54" cy="61" r="34" fill="#4a2c1b"/><path d="M27 48a31 31 0 0 1 34-17" fill="none" stroke="#8a5a39" stroke-width="3" stroke-linecap="round" opacity=".75"/><circle cx="66" cy="74" r="3" fill="#7a4e30" opacity=".7"/><circle cx="59" cy="79" r="1.8" fill="#7a4e30" opacity=".7"/></svg>`;
const PEN = `<svg class="nb-fountain-pen" viewBox="0 0 26 210" aria-hidden="true"><rect x="5" y="4" width="16" height="98" rx="7" fill="#24372f"/><rect x="5" y="4" width="5" height="98" rx="2.5" fill="#4d6b5f" opacity=".7"/><rect x="4.5" y="94" width="17" height="7" fill="#d5b36c"/><rect x="6" y="101" width="14" height="62" rx="3" fill="#1d2d27"/><rect x="6" y="101" width="4" height="62" fill="#4d6b5f" opacity=".6"/><rect x="21" y="12" width="3" height="46" rx="1.5" fill="#d5b36c"/><path d="M8 163h10l-2 13h-6Z" fill="#111b17"/><path d="M9.5 176h7L13 204Z" fill="#dcbf7e"/><path d="M13 184v18" stroke="#6f5525" stroke-width=".9"/></svg>`;
const GLASSES = `<svg class="nb-glasses" viewBox="0 0 170 92" aria-hidden="true"><g fill="none" stroke="#2c211a" stroke-width="5" stroke-linecap="round"><path d="M22 40C10 20 14 8 34 6M148 40c12-20 8-32-12-34" stroke-width="4"/><rect x="12" y="38" width="62" height="46" rx="21" fill="#ffffff22"/><rect x="96" y="38" width="62" height="46" rx="21" fill="#ffffff22"/><path d="M74 56c5-7 17-7 22 0"/></g><path d="M26 52c4-6 10-8 16-8M110 52c4-6 10-8 16-8" stroke="#fff" stroke-width="2.5" opacity=".45" fill="none" stroke-linecap="round"/></svg>`;

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const fold = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const readPref = (key, list, fallback) => { try { const value = localStorage.getItem(key); return list.some(item => item.id === value) ? value : fallback; } catch { return fallback; } };
const writePref = (key, value) => { try { localStorage.setItem(key, value); } catch { /* fica só nesta visita */ } };

const MD_EXTENSIONS = /\.(?:md|markdown|mdown|mkd|txt)$/i;
const MD_TYPES = new Set(['text/markdown', 'text/x-markdown', 'text/plain']);
const MAX_MD_BYTES = 2 * 1024 * 1024;
const isMarkdownFile = file => Boolean(file && (MD_EXTENSIONS.test(file.name || '') || MD_TYPES.has(file.type)));
const stripInlineMarkdown = text => String(text || '')
  .replace(/\\([\\`*_~=])/g, '$1')
  .replace(/`([^`]+)`/g, '$1')
  .replace(/\*\*\*([^\n]+?)\*\*\*|___([^\n]+?)___/g, '$1$2')
  .replace(/\*\*([^\n]+?)\*\*|__([^\n]+?)__/g, '$1$2')
  .replace(/~~([^\n]+?)~~|==([^\n]+?)==/g, '$1$2')
  .replace(/\*([^\n*]+?)\*|_([^\n_]+?)_/g, '$1$2')
  .trim();
const fileTitle = name => String(name || '').replace(/\.[^.]+$/, '').trim();
function parseFrontmatter(source) {
  const match = source.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!match) return { title: '', body: source };
  const rows = match[1].split('\n').filter(line => line.trim() && !/^[ \t]*#/.test(line));
  if (!rows.length || !rows.every(line => /^[A-Za-z0-9_-]+[ \t]*:|^[ \t]+/.test(line))) return { title: '', body: source };
  const titleMatch = match[1].match(/^title[ \t]*:[ \t]*(.+)$/m);
  let title = '';
  if (titleMatch) {
    title = titleMatch[1].trim();
    if (/^"[\s\S]*"$/.test(title)) title = title.slice(1, -1).replace(/\\(["\\])/g, '$1').trim();
    else if (/^'[\s\S]*'$/.test(title)) title = title.slice(1, -1).replace(/''/g, "'").trim();
  }
  return { title, body: source.slice(match[0].length) };
}
function formatTaskLists(body) {
  let inFence = false;
  return body.split('\n').map(line => {
    if (/^\s*```/.test(line)) { inFence = !inFence; return line; }
    if (inFence) return line;
    return line.replace(/^([ \t]*(?:[-+*]|\d{1,9}\.)[ \t]+)\[([ xX])\][ \t]+/, (_, prefix, mark) => `${prefix}${mark.toLowerCase() === 'x' ? '☑' : '☐'} `);
  }).join('\n');
}

/** Reduz a foto da capa: ela vai junto com a conta, então precisa ser leve. */
async function coverPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: 360, height: 480 }), context = canvas.getContext('2d');
    const scale = Math.max(360 / image.naturalWidth, 480 / image.naturalHeight), width = image.naturalWidth * scale, height = image.naturalHeight * scale;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 360, 480);
    context.drawImage(image, (360 - width) / 2, (480 - height) / 2, width, height);
    for (const quality of [0.8, 0.6, 0.4]) {
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.length < 90000 || quality === 0.4) return data;
    }
  } finally { URL.revokeObjectURL(url); }
}

/**
 * `getEntries` devolve os capítulos anotados; `mutate(ação, nome, novoNome)` renomeia, duplica, cria ou exclui;
 * `receivedInfo(nome)` identifica um caderno de outra pessoa. `references` reconhece e abre referências bíblicas no texto;
 * `versions` guarda as versões anteriores das notas; `sanitize` limpa o texto formatado.
 */
export function createNotebookDesk({ escapeHtml: esc, attachHeader, getEntries, getCatalog, openEntry, newChapter, matchesChapter, chapterOrder, versionsText, mutate, receivedInfo, confirmDialog, showToast, share, syncNav, notifyReadOnly = () => {}, references, versions, sanitize, initMobileToolbar, organized = () => {} }) {
  let screen = null, view = readPref(VIEW_KEY, VIEWS, 'desk'), wood = readPref(WOOD_KEY, WOODS, 'walnut'), noteWidth = readPref(WIDTH_KEY, WIDTHS, 'standard');
  let swipe = null, query = '', sort = 'recent', table = { sort: 'chapter', dir: 'asc', page: 0, notebook: '' };
  let active = '', innerQuery = '', folder = '', menu = null, menuFor = null;
  let leaf = { opening: 0, anchor: null, columns: 2, pages: [] }; // onde o caderno está aberto
  let editor = null, lastMode = 'text', drawing = false, composing = false, toolbar = null, toolbarState = null;
  let importInput = null, importTarget = '';
  let selectMode = false, selectedNotes = new Set(), lastSelectedNoteId = '';

  /* ---------- dados ---------- */
  function notebooks() {
    const pages = loadPages(), found = new Map(), organizer = loadOrganizer();
    const at = name => {
      const clean = String(name || '').trim(), key = notebookKey(clean);
      if (!key) return null;
      if (!found.has(key)) found.set(key, { key, name: clean, entries: [], notes: [], updatedAt: '' });
      return found.get(key);
    };
    for (const name of getCatalog()) at(name);
    for (const entry of getEntries()) at(entry.name)?.entries.push(entry);
    for (const note of notesOf(pages)) at(note.notebook)?.notes.push(note);
    for (const page of pages) if (page.kind === 'cover') at(page.notebook);
    for (const book of found.values()) {
      book.cover = coverOf(pages, book.name);
      book.received = receivedInfo(book.name);
      book.canEdit = !book.received || share.canEdit('notebook', book.received.id);
      book.noteOrder = organizer.noteOrder(book.name);
      book.notes = orderNotes(book.notes, book.noteOrder, noteTitle);
      book.folder = organizer.folderOf(book.name);
      book.bible = organizer.inBible(book.name);
      book.size = book.entries.length + book.notes.length;
      book.updatedAt = [...book.entries, ...book.notes].map(item => String(item.updatedAt || '')).sort().at(-1) || '';
    }
    return [...found.values()];
  }
  const find = name => { const key = notebookKey(name); return notebooks().find(book => book.key === key); };
  const noteMatches = (note, text) => fold(`${note.title} ${note.text}`).includes(fold(text));
  /** A busca e a tabela olham também dentro das subpastas da pasta aberta. */
  function inPlace(book, organizer = loadOrganizer()) { return !folder || organizer.tree(folder).includes(book.folder); }
  function visibleFolders() {
    const organizer = loadOrganizer(), text = query.trim();
    return text ? organizer.folders.filter(item => item.id !== folder && (!folder || organizer.tree(folder).includes(item.id)) && fold(item.name).includes(fold(text))).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')) : organizer.children(folder);
  }
  function visibleNotebooks() {
    const text = query.trim();
    const list = notebooks().filter(book => text ? inPlace(book) && (fold(book.name).includes(fold(text)) || book.entries.some(entry => matchesChapter(entry, text)) || book.notes.some(note => noteMatches(note, text))) : book.folder === folder);
    const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR');
    return list.sort(sort === 'title' ? byName : sort === 'size' ? (a, b) => b.size - a.size || byName(a, b) : (a, b) => b.updatedAt.localeCompare(a.updatedAt) || byName(a, b));
  }
  const dateText = value => { const time = Date.parse(value || ''); return Number.isFinite(time) ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(time) : ''; };
  const sizeText = book => [book.notes.length && plural(book.notes.length, 'nota', 'notas'), book.entries.length && plural(book.entries.length, 'capítulo', 'capítulos')].filter(Boolean).join(' · ') || 'Em branco';
  const badge = book => share.badge('notebook', book.received?.id || book.key);

  /* ---------- capa ---------- */
  // Largura livre para o nome em cada estilo, em % da capa: a palavra mais longa precisa caber sem quebrar.
  const NAME_ROOM = { couro: 63, tecido: 57, espiral: 68, escolar: 54, kraft: 62 };
  function coverMarkup(name, cover, className = '') {
    const longest = Math.max(...name.split(/\s+/).map(word => word.length)), fit = Math.max(6.5, Math.min(11.5, (cover.image ? 72 : NAME_ROOM[cover.style]) / (longest * 0.6)));
    const color = COVER_COLORS.find(item => item.id === cover.color), symbol = COVER_SYMBOLS.find(item => item.id === cover.symbol);
    const photo = cover.image ? `<span class="nb-cover-photo" style="background-image:url(&quot;${esc(cover.image)}&quot;)"></span>` : '';
    return `<span class="nb-cover is-${cover.style}${cover.image ? ' has-photo' : ''} ${className}" style="--nb-bg:${color.bg};--nb-shade:${color.shade};--nb-ink:${color.ink};--nb-accent:${color.accent};--nb-fit:${fit.toFixed(1)}cqw" aria-hidden="true">
      <span class="nb-cover-face">${photo}<span class="nb-cover-label"><span class="nb-cover-name">${esc(name)}</span>${symbol?.path ? `<svg class="nb-cover-symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${symbol.path}</svg>` : ''}</span></span>
      <span class="nb-cover-binding"></span>
    </span>`;
  }

  /* ---------- telas ---------- */
  function ensureScreen() {
    if (screen) return;
    screen = document.createElement('section');
    screen.id = 'study-notebook-library-dialog';
    screen.className = 'sermon-library-screen notebook-library-screen bookshelf-screen';
    screen.hidden = true;
    screen.setAttribute('aria-labelledby', 'study-notebook-library-title');
    screen.innerHTML = '<div class="sermon-library-shell"><header class="library-header"><a href="#" class="library-brand" data-notebook-library-close><img src="./assets/teleios-icon.png" alt="" class="library-brand-icon"><span class="library-brand-label">Téleios</span></a><div class="library-header-actions"></div></header><main class="sermon-library-main bookshelf-main" data-nb-main></main></div>';
    document.body.append(screen);
    attachHeader(screen, 'notebook-library-header-nav');
    screen.addEventListener('click', onClick);
    screen.addEventListener('input', onInput);
    screen.addEventListener('change', onChange);
    screen.addEventListener('pointerdown', dragToFolder);
    screen.addEventListener('pointerdown', dragNote);
    let suppressSwipeClickUntil = 0;
    let activeTurnAnim = null;
    let activeTurnCommit = null;
    const clampVal = (value, low, high) => Math.max(low, Math.min(high, value));
    const sampleVelocity = samples => {
      if (!samples || samples.length < 2) return 0;
      const last = samples[samples.length - 1];
      let first = samples[0];
      for (let i = samples.length - 2; i >= 0; i--) {
        if (last.t - samples[i].t >= 45) { first = samples[i]; break; }
        first = samples[i];
      }
      const dt = last.t - first.t;
      return dt > 4 ? (last.x - first.x) / dt : 0;
    };
    const clearLiveTurn = (spread, { flush = false } = {}) => {
      const pendingCommit = flush ? activeTurnCommit : null;
      activeTurnCommit = null;
      if (activeTurnAnim) {
        const prev = activeTurnAnim;
        activeTurnAnim = null;
        try { prev.cancel(); } catch { /* already done */ }
      }
      spread?.querySelectorAll('.nb-turning').forEach(node => node.remove());
      if (pendingCommit) pendingCommit();
    };
    const syncTurnFaces = leafEl => {
      if (!leafEl) return;
      const front = leafEl.querySelector('.nb-turning-front');
      const reverse = leafEl.querySelector('.nb-turning-reverse');
      if (!front && !reverse) return;
      const raw = getComputedStyle(leafEl).transform;
      let pastMid = false;
      if (raw && raw !== 'none') {
        try {
          const m = new DOMMatrixReadOnly(raw);
          pastMid = m.m11 < 0;
        } catch {
          pastMid = false;
        }
      }
      if (front) front.style.visibility = pastMid ? 'hidden' : 'visible';
      if (reverse) reverse.style.visibility = pastMid ? 'visible' : 'hidden';
    };
    const trackTurnFaces = (leafEl, anim) => {
      if (!leafEl || !anim) return;
      let alive = true;
      const stop = () => { alive = false; };
      anim.finished.then(stop, stop);
      const step = () => {
        if (!alive || !leafEl.isConnected) return;
        syncTurnFaces(leafEl);
        requestAnimationFrame(step);
      };
      syncTurnFaces(leafEl);
      requestAnimationFrame(step);
    };
    const setTurnFacesByAngle = (leafEl, angleDeg) => {
      const front = leafEl?.querySelector('.nb-turning-front');
      const reverse = leafEl?.querySelector('.nb-turning-reverse');
      const pastMid = Math.abs(angleDeg) > 90;
      if (front) front.style.visibility = pastMid ? 'hidden' : 'visible';
      if (reverse) reverse.style.visibility = pastMid ? 'visible' : 'hidden';
    };
    const buildLiveTurn = (spread, direction) => {
      if (!spread || !spreadSnapshot || calm()) return null;
      const target = leaf.opening + direction;
      if (target < 0 || target >= leaf.openings) return null;
      const { pages, columns, renderPage } = spreadSnapshot;
      const curSlice = pages.slice(leaf.opening * columns, leaf.opening * columns + columns);
      const nextSlice = pages.slice(target * columns, target * columns + columns);
      const curPages = [0, 1].map(i => `<div class="nb-page is-${i ? 'right' : 'left'}">${curSlice[i] ? renderPage(curSlice[i], i, curSlice) : ''}</div>`);
      const nextPages = [0, 1].map(i => `<div class="nb-page is-${i ? 'right' : 'left'}">${nextSlice[i] ? renderPage(nextSlice[i], i, nextSlice) : ''}</div>`);
      spread.querySelectorAll('.nb-turning').forEach(node => node.remove());
      const forward = direction > 0;
      const overlay = document.createElement('div');
      overlay.className = columns === 1 ? 'nb-turning is-single' : 'nb-turning';
      overlay.inert = true;
      overlay.setAttribute('aria-hidden', 'true');
      if (columns === 1) {
        overlay.innerHTML = `<div class="nb-turning-under is-full">${nextPages[0]}</div><div class="nb-turning-leaf is-full ${forward ? 'is-pivot-left' : 'is-pivot-right'}"><div class="nb-turning-front">${curPages[0]}</div><div class="nb-turning-reverse"></div></div>`;
      } else {
        overlay.innerHTML = `<div class="nb-turning-rest ${forward ? 'is-left' : 'is-right'}">${curPages[forward ? 0 : 1]}</div><div class="nb-turning-under ${forward ? 'is-right' : 'is-left'}">${nextPages[forward ? 1 : 0]}</div><div class="nb-turning-leaf ${forward ? 'is-right' : 'is-left'}"><div class="nb-turning-front">${curPages[forward ? 1 : 0]}</div><div class="nb-turning-reverse">${nextPages[forward ? 0 : 1]}</div></div>`;
      }
      spread.append(overlay);
      const leafEl = overlay.querySelector('.nb-turning-leaf');
      setTurnFacesByAngle(leafEl, 0);
      return { overlay, leafEl, direction, target, columns, progress: 0 };
    };
    const paintLiveTurn = (live, progress) => {
      if (!live?.leafEl) return;
      const p = clampVal(progress, 0, 1);
      live.progress = p;
      const forward = live.direction > 0;
      const maxAngle = live.columns === 1 ? 115 : 180;
      const angle = (forward ? -1 : 1) * p * maxAngle;
      live.leafEl.style.transform = `rotateY(${angle.toFixed(2)}deg)`;
      setTurnFacesByAngle(live.leafEl, angle);
      const shadow = Math.sin(p * Math.PI);
      live.overlay.style.setProperty('--turn-shadow', shadow.toFixed(3));
      if (live.columns === 1) {
        live.leafEl.style.opacity = String(clampVal(1 - Math.max(0, p - 0.65) / 0.35, 0, 1));
      }
    };
    const finishLiveTurn = (live, commit, velocityPxMs) => {
      if (!live?.leafEl) {
        if (commit && live) turnLeaf(live.direction, live.target, { velocity: velocityPxMs });
        return;
      }
      const { overlay, leafEl, direction, target, columns, progress } = live;
      const forward = direction > 0;
      const maxAngle = columns === 1 ? 115 : 180;
      const fromAngle = (forward ? -1 : 1) * progress * maxAngle;
      const toAngle = commit ? (forward ? -1 : 1) * maxAngle : 0;
      const rem = commit ? Math.max(0.08, 1 - progress) : Math.max(0.08, progress);
      const speed = Math.abs(velocityPxMs);
      const speedScale = clampVal(1 - speed * 0.4, 0.34, 1);
      const duration = Math.round(clampVal(rem * 460 * speedScale, 120, 440));
      const easing = speed > 0.5 ? 'cubic-bezier(0.2, 0.75, 0.3, 1)' : 'cubic-bezier(0.38, 0.08, 0.25, 1)';
      const fromOpacity = columns === 1 ? clampVal(1 - Math.max(0, progress - 0.65) / 0.35, 0, 1) : 1;
      const toOpacity = columns === 1 ? (commit ? 0 : 1) : 1;
      const anim = leafEl.animate(
        [
          { transform: `rotateY(${fromAngle.toFixed(2)}deg)`, opacity: fromOpacity },
          { transform: `rotateY(${toAngle.toFixed(2)}deg)`, opacity: toOpacity }
        ],
        { duration, easing, fill: 'forwards' }
      );
      trackTurnFaces(leafEl, anim);
      overlay.style.transition = `--turn-shadow ${duration}ms ease`;
      overlay.style.setProperty('--turn-shadow', '0');
      const runCommit = commit ? () => {
        turnLeaf(direction, target, { skipAnimation: true });
      } : null;
      activeTurnAnim = anim;
      activeTurnCommit = runCommit;
      anim.finished.then(() => {
        if (activeTurnAnim !== anim) return;
        activeTurnAnim = null;
        activeTurnCommit = null;
        leafEl.style.transform = `rotateY(${toAngle.toFixed(2)}deg)`;
        if (runCommit) {
          runCommit();
        } else {
          overlay.remove();
        }
      }).catch(() => {
        if (activeTurnAnim === anim) {
          activeTurnAnim = null;
          activeTurnCommit = null;
        }
        overlay.remove();
      });
    };
    screen.addEventListener('touchstart', event => {
      if (!active || editor || menu || leaf.openings < 2 || event.touches.length !== 1) { swipe = null; return; }
      if (event.target.closest('.nb-grip, .nb-write-corner, .nb-side-leaf, select, input, textarea, [contenteditable]')) { swipe = null; return; }
      const stage = event.target.closest('[data-nb-spread-stage]');
      if (!stage) { swipe = null; return; }
      const touch = event.touches[0];
      const spread = stage.querySelector('[data-nb-spread]');
      clearLiveTurn(spread, { flush: true });
      const now = performance.now();
      swipe = {
        x: touch.clientX,
        y: touch.clientY,
        dx: 0,
        dy: 0,
        t: now,
        axis: '',
        spread,
        live: null,
        samples: [{ x: touch.clientX, t: now }]
      };
    }, { passive: true });
    screen.addEventListener('touchmove', event => {
      if (!swipe || event.touches.length !== 1) return;
      if (document.documentElement.classList.contains('is-drag-sorting')) {
        clearLiveTurn(swipe.spread);
        swipe = null;
        return;
      }
      const touch = event.touches[0];
      const now = performance.now();
      const dx = touch.clientX - swipe.x;
      const dy = touch.clientY - swipe.y;
      swipe.dx = dx;
      swipe.dy = dy;
      swipe.samples.push({ x: touch.clientX, t: now });
      if (swipe.samples.length > 8) swipe.samples.shift();
      if (!swipe.axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        swipe.axis = Math.abs(dx) > Math.abs(dy) * 1.1 ? 'x' : 'y';
      }
      if (swipe.axis === 'x') {
        if (event.cancelable) event.preventDefault();
        if (swipe.spread && !calm() && Math.abs(dx) >= 4) {
          const direction = dx < 0 ? 1 : -1;
          const target = leaf.opening + direction;
          if (target < 0 || target >= leaf.openings) {
            if (swipe.live) { clearLiveTurn(swipe.spread); swipe.live = null; }
            return;
          }
          if (!swipe.live || swipe.live.direction !== direction) {
            swipe.live = buildLiveTurn(swipe.spread, direction);
          }
          if (swipe.live) {
            const width = Math.max(220, swipe.spread.clientWidth || 320);
            const span = swipe.live.columns === 1 ? width * 0.72 : width * 0.48;
            paintLiveTurn(swipe.live, Math.abs(dx) / span);
          }
        }
      }
    }, { passive: false });
    screen.addEventListener('touchcancel', () => {
      if (swipe?.live) finishLiveTurn(swipe.live, false, 0);
      else clearLiveTurn(swipe?.spread);
      swipe = null;
    }, { passive: true });
    screen.addEventListener('touchend', event => {
      const from = swipe, to = event.changedTouches[0];
      swipe = null;
      if (!from || !to) return;
      const dx = to.clientX - from.x;
      const dy = to.clientY - from.y;
      const now = performance.now();
      from.samples.push({ x: to.clientX, t: now });
      const vx = sampleVelocity(from.samples);
      const speed = Math.abs(vx);
      const isHorizontal = from.axis === 'x' || (from.axis !== 'y' && Math.abs(dx) > Math.abs(dy) * 1.15 && Math.abs(dx) >= 24);
      const direction = dx < 0 ? 1 : -1;
      const target = leaf.opening + direction;
      const canMove = target >= 0 && target < leaf.openings;
      const vxDir = vx === 0 ? 0 : (vx < 0 ? 1 : -1);
      const progress = from.live?.progress || 0;
      const isFlickBack = speed >= 0.38 && vxDir === -direction;
      const passed = isHorizontal && canMove && (
        progress >= 0.72 ||
        (progress >= 0.4 && !isFlickBack) ||
        (Math.abs(dx) >= 56 && !isFlickBack) ||
        (speed >= 0.28 && vxDir === direction && Math.abs(dx) >= 18)
      );
      if (from.live) {
        if (passed) {
          suppressSwipeClickUntil = now + 350;
          finishLiveTurn(from.live, true, vx);
        } else {
          finishLiveTurn(from.live, false, vx);
        }
      } else if (passed) {
        suppressSwipeClickUntil = now + 350;
        turnLeaf(direction, target, { velocity: speed });
      }
    }, { passive: true });
    screen.addEventListener('click', event => {
      if (performance.now() < suppressSwipeClickUntil && event.target.closest('[data-nb-spread-stage]')) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    let resizing = 0;
    window.addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => { if (!screen.hidden && active && !editor) renderSpread(find(active)); }, 120); });
    // Uma fonte que chega depois muda a altura das linhas e do cabeçalho.
    document.fonts?.addEventListener('loadingdone', () => { if (!screen.hidden && active && !editor && !menu && !document.documentElement.classList.contains('is-drag-sorting')) renderSpread(find(active)); });
    screen.addEventListener('focusout', event => { if (!event.target.matches('[data-nb-note-title], [data-nb-note-text]')) return; saveNote(); if (editor && event.target === textField()) references.link(event.target); });
    screen.addEventListener('compositionstart', () => { composing = true; });
    screen.addEventListener('compositionend', () => { composing = false; });
    screen.addEventListener('contextmenu', event => {
      const noteRow = event.target.closest('[data-nb-row], [data-nb-note]');
      if (noteRow && !editor) {
        const noteId = noteRow.dataset.nbRow || noteRow.dataset.nbNote;
        const nbName = noteRow.dataset.nbIn || active;
        if (noteId && nbName && find(nbName)) {
          event.preventDefault();
          return openNoteMenu(noteId, noteRow, event.clientX, event.clientY, nbName);
        }
      }
      const item = event.target.closest('[data-nb-open], [data-nb-item]'), place = event.target.closest('.nb-folder[data-nb-folder], [data-nb-folder-item]');
      if (!item && !place) return;
      event.preventDefault();
      if (place) return openFolderMenu(place.dataset.nbFolder || place.dataset.nbFolderItem, place, event.clientX, event.clientY);
      openMenu(item.dataset.nbOpen || item.dataset.nbItem, item, event.clientX, event.clientY);
    });
    screen.addEventListener('pointerdown', event => { drawing = Boolean(event.target.closest('[data-nb-pad]')); });
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { drawing = false; });
    document.addEventListener('click', event => { if (menu && !event.target.closest('.nb-menu, [data-nb-menu], [data-nb-folder-menu], .nb-grip, [data-nb-note-menu]')) closeMenu(); if (!event.target.closest('.nb-paper')) closePaper(); });
    document.addEventListener('keydown', onKeydown);
    window.addEventListener('pagehide', saveNote);
    window.addEventListener('teleios:flush-edits', saveNote);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNote(); });
    screen.addEventListener('dragover', event => {
      if (!active || editor || !event.dataTransfer?.types?.includes('Files') || !find(active)?.canEdit) return;
      const spread = event.target.closest('[data-nb-spread]');
      if (!spread) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      spread.classList.add('is-file-drop');
    });
    screen.addEventListener('dragleave', event => {
      const spread = event.target.closest?.('[data-nb-spread]');
      if (spread && !spread.contains(event.relatedTarget)) spread.classList.remove('is-file-drop');
    });
    screen.addEventListener('drop', event => {
      const spread = event.target.closest?.('[data-nb-spread]');
      if (!spread) return;
      spread.classList.remove('is-file-drop');
      if (!active || editor || !event.dataTransfer?.files?.length) return;
      event.preventDefault();
      void importMarkdownFiles(event.dataTransfer.files, active);
    });
    importInput = document.createElement('input');
    importInput.type = 'file';
    importInput.accept = '.md,.markdown,.mdown,.mkd,.txt,text/markdown,text/plain';
    importInput.multiple = true;
    importInput.className = 'sr-only';
    importInput.setAttribute('aria-hidden', 'true');
    importInput.tabIndex = -1;
    importInput.addEventListener('change', () => {
      const files = [...(importInput.files || [])], target = importTarget;
      importInput.value = ''; importTarget = '';
      if (files.length && target) void importMarkdownFiles(files, target);
    });
    screen.append(importInput);
  }
  const main = () => screen.querySelector('[data-nb-main]');

  function render() {
    closeMenu();
    const book = active && find(active);
    if (active && !book) { active = ''; closeEditor(); }
    if (folder && !loadOrganizer().folder(folder)) folder = '';
    if (editor) renderNote(book);
    else if (book) renderNotebook(book);
    else renderLibrary();
    syncNav('notebooks');
  }

  function renderLibrary() {
    main().innerHTML = `
      <div class="rp-head-row">
        <div>
          <h1 id="study-notebook-library-title"><span class="label-extra">Biblioteca de </span>cadernos</h1>
          <p class="library-intro">Cada caderno reúne notas livres e os capítulos da Bíblia que você anotou nele.</p>
        </div>
        <div class="rp-head-actions">${share.moduleButton('notebook')}<button type="button" class="rp-primary-btn" data-notebook-manage="create"><span>+ <span class="label-extra">Novo </span><span class="label-main">caderno</span></span></button></div>
      </div>
      <div class="bs-toolbar">
        <div class="bs-toolbar-row is-controls nb-toolbar">
          <div class="bs-view-switch" role="group" aria-label="Modo de exibição dos cadernos">
            ${VIEWS.map(item => `<button type="button" class="bs-view-btn ${view === item.id ? 'is-active' : ''}" data-nb-view="${item.id}" aria-pressed="${view === item.id}" title="${item.title}">${item.label}</button>`).join('')}
          </div>
          <input type="search" class="rp-search-input bs-toolbar-search" data-notebook-search placeholder="Buscar caderno, capítulo ou nota…" aria-label="Buscar caderno, capítulo ou nota" value="${esc(query)}">
          <div class="bs-toolbar-selects" data-nb-selects></div>
        </div>
      </div>
      <div data-nb-body></div>`;
    renderBody();
  }
  const options = (list, value) => list.map(([id, label]) => `<option value="${esc(id)}"${id === value ? ' selected' : ''}>${esc(label)}</option>`).join('');
  function renderBody() {
    const body = screen.querySelector('[data-nb-body]'), selects = screen.querySelector('[data-nb-selects]');
    if (!body) return;
    if (view === 'table') { renderTable(body, selects); return; }
    selects.innerHTML = `<label class="bs-toolbar-select-wrap"><span>Ordenar</span><select class="bs-sort-select" data-nb-sort aria-label="Ordenar cadernos">${options(SORTS, sort)}</select></label>`;
    const list = visibleNotebooks(), folders = visibleFolders(), books = notebooks();
    if (view === 'cards') body.innerHTML = placeMarkup(list) + (list.length + folders.length ? `<div class="bs-grid" data-nb-stage>${folders.map(item => folderCardMarkup(item, books)).join('')}${list.map(cardMarkup).join('')}</div>` : emptyMarkup());
    else body.innerHTML = deskMarkup(list, folders, books);
  }
  /** Onde a pessoa está: o caminho das pastas, que também recebe cadernos arrastados. */
  function placeMarkup(list, extra = '') {
    const organizer = loadOrganizer(), path = organizer.path(folder), here = path.at(-1);
    const count = plural(list.length, 'caderno', 'cadernos');
    const where = here ? `<nav class="nb-crumbs" aria-label="Pasta aberta">${[{ id: '', name: 'Cadernos' }, ...path.slice(0, -1)].map(item => `<button type="button" data-nb-folder="${esc(item.id)}" data-nb-drop="${esc(item.id)}">${esc(item.name)}</button><span aria-hidden="true">›</span>`).join('')}<strong>${esc(here.name)}</strong><button type="button" class="nb-crumb-more" data-nb-folder-menu="${esc(here.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="Opções da pasta ${esc(here.name)}" title="Opções da pasta">${ICONS.dots}</button></nav>` : `<span class="bs-bookcase-caption">${count}</span>`;
    return `<div class="bs-bookcase-head nb-place">${where}<span class="nb-place-tools">${view === 'table' ? '' : `<button type="button" class="nb-new-folder" data-nb-folder-act="new">${ICONS.folderPlus}<span>${here ? 'Nova subpasta' : 'Nova pasta'}</span></button>`}${extra}</span></div>`;
  }
  const emptyMarkup = () => folder && !query.trim() ? `<div class="rp-empty-state study-notebook-library-empty"><h2>Esta pasta está vazia</h2><p>Crie um caderno aqui ou use o menu ⋯ de um caderno para mover para esta pasta.</p><button type="button" class="rp-primary-btn" data-notebook-manage="create">+ Criar caderno aqui</button></div>` : `<div class="rp-empty-state study-notebook-library-empty"><h2>${query.trim() ? 'Nada encontrado' : 'Nenhum caderno ainda'}</h2><p>${query.trim() ? 'Tente outro nome, capítulo ou trecho de nota.' : 'Crie um caderno para suas notas ou anote um capítulo da Bíblia. Ele aparece aqui.'}</p>${query.trim() ? '' : '<button type="button" class="rp-primary-btn" data-notebook-manage="create">+ Criar primeiro caderno</button>'}</div>`;

  function deskMarkup(list, folders, books) {
    return `<div class="nb-desk" data-wood="${wood}">
      ${placeMarkup(list, `<div class="bs-wood-picker" role="group" aria-label="Madeira da mesa">${WOODS.map(item => `<button type="button" class="bs-wood-swatch is-${item.id} ${wood === item.id ? 'is-active' : ''}" data-nb-wood="${item.id}" aria-label="Madeira: ${item.label}" aria-pressed="${wood === item.id}" title="${item.label}"></button>`).join('')}</div>`)}
      <div class="nb-desk-top">
        <div class="nb-desk-items" data-nb-stage>
          ${folders.map(item => folderMarkup(item, books)).join('')}${list.map(itemMarkup).join('')}
          ${query.trim() ? list.length + folders.length ? '' : `<p class="nb-desk-empty">Nenhum caderno com “${esc(query.trim())}”.</p>` : `<button type="button" class="nb-new-slot" data-notebook-manage="create"><span class="bs-add-slot-plus" aria-hidden="true">+</span><span>Novo caderno</span></button>`}
        </div>
        <div class="nb-desk-decor" aria-hidden="true">${MUG}${GLASSES}${PEN}</div>
      </div>
      <div class="nb-desk-edge" aria-hidden="true"></div>
    </div>`;
  }
  function itemMarkup(book) {
    const seed = notebookSeed(book.name), tilt = ((seed >>> 4) % 9 - 4) * 0.7, drop = (seed >>> 9) % 11;
    return `<div class="nb-item" data-nb-item="${esc(book.name)}" style="--nb-tilt:${tilt.toFixed(1)}deg;--nb-drop:${drop}px">
      <button type="button" class="nb-item-open" data-nb-open="${esc(book.name)}" aria-label="Abrir o caderno ${esc(book.name)}. ${esc(sizeText(book))}"><span class="nb-item-pages" aria-hidden="true"></span>${coverMarkup(book.name, book.cover)}</button>
      <button type="button" class="bs-shelf-cover-more nb-item-more" data-nb-menu="${esc(book.name)}" aria-haspopup="menu" aria-expanded="false" aria-label="Mais ações para ${esc(book.name)}" title="Mais ações">${ICONS.dots}</button>
      <span class="nb-item-caption">${esc(sizeText(book))}</span>${badge(book)}
    </div>`;
  }
  const insideText = (item, books) => { const organizer = loadOrganizer(), count = books.filter(book => book.folder === item.id).length, subs = organizer.children(item.id).length; return [count && plural(count, 'caderno', 'cadernos'), subs && plural(subs, 'subpasta', 'subpastas')].filter(Boolean).join(' · ') || 'Vazia'; };
  // Pasta de papelaria. O modelo muda o fecho e o material; a etiqueta traz o nome e o símbolo.
  function folderArt(item, books) {
    const tree = loadOrganizer().tree(item.id), inside = books.filter(book => tree.includes(book.folder)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 3);
    return folderPicture(item.name, folderLook(item), inside);
  }
  function folderPicture(name, look, inside) {
    const longest = Math.max(...name.split(/\s+/).map(word => word.length)), color = FOLDER_COLORS.find(entry => entry.id === look.color), symbol = COVER_SYMBOLS.find(entry => entry.id === look.symbol);
    const vars = { fd: color.bg, 'fd-dark': color.dark, 'fd-band': color.band, 'fd-in': color.inner, 'fd-strip': color.strip, 'fd-ink': color.ink, 'nb-fit': `${Math.max(6, Math.min(10, 68 / (longest * 0.62))).toFixed(1)}cqw` };
    return `<span class="nb-folder-art is-${look.style}" style="${Object.entries(vars).map(([key, value]) => `--${key}:${value}`).join(';')}" aria-hidden="true"><span class="nb-folder-back"></span>${inside.map((book, index) => `<span class="nb-folder-sheet is-${index + 1}">${coverMarkup(book.name, book.cover)}</span>`).join('')}${inside.length ? '<span class="nb-folder-paper"></span>' : ''}<span class="nb-folder-front"><span class="nb-folder-label">${symbol?.path ? symbolIcon(symbol.path) : ''}<span class="nb-folder-name">${esc(name)}</span></span></span>${look.style === 'elastico' ? FOLDER_ELASTIC : look.style === 'aba' ? FOLDER_CLIP : '<span class="nb-folder-clasp"></span>'}</span>`;
  }
  function folderMarkup(item, books) {
    return `<div class="nb-item nb-folder-item" data-nb-folder-item="${esc(item.id)}" data-nb-drop="${esc(item.id)}" style="--nb-tilt:0deg;--nb-drop:0px">
      <button type="button" class="nb-item-open nb-folder" data-nb-folder="${esc(item.id)}" aria-label="Abrir a pasta ${esc(item.name)}. ${esc(insideText(item, books))}">${folderArt(item, books)}</button>
      <button type="button" class="bs-shelf-cover-more nb-item-more" data-nb-folder-menu="${esc(item.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="Opções da pasta ${esc(item.name)}" title="Opções da pasta">${ICONS.dots}</button>
      <span class="nb-item-caption">${esc(insideText(item, books))}</span>
    </div>`;
  }
  function folderCardMarkup(item, books) {
    return `<article class="bs-card nb-card nb-folder-card" data-nb-folder-item="${esc(item.id)}" data-nb-drop="${esc(item.id)}">
      <button type="button" class="bs-card-main nb-folder" data-nb-folder="${esc(item.id)}">${folderArt(item, books)}<div class="bs-card-body"><h2 class="bs-card-title">${esc(item.name)}</h2><p class="bs-card-author">Pasta · ${esc(insideText(item, books))}</p></div></button>
      <div class="bs-card-actions"><button type="button" class="rp-icon-btn bs-card-menu-btn" data-nb-folder-menu="${esc(item.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="Opções da pasta ${esc(item.name)}" title="Opções da pasta">${ICONS.dots}</button></div>
    </article>`;
  }
  function cardMarkup(book) {
    const last = dateText(book.updatedAt);
    return `<article class="bs-card nb-card" data-nb-item="${esc(book.name)}">
      <button type="button" class="bs-card-main" data-nb-open="${esc(book.name)}">
        ${coverMarkup(book.name, book.cover, 'is-mini')}
        <div class="bs-card-body">
          <h2 class="bs-card-title">${esc(book.name)}</h2>
          <p class="bs-card-author">${esc(sizeText(book))}</p>
          ${badge(book)}
          ${last ? `<span class="bs-card-date">Modificado em ${esc(last)}</span>` : ''}
        </div>
      </button>
      <div class="bs-card-foot-bar">
        <span class="bs-card-flow">${esc(latestText(book))}</span>
        <div class="bs-card-actions"><button type="button" class="rp-icon-btn bs-card-menu-btn" data-nb-menu="${esc(book.name)}" aria-haspopup="menu" aria-expanded="false" aria-label="Mais ações para ${esc(book.name)}" title="Mais ações">${ICONS.dots}</button></div>
      </div>
    </article>`;
  }
  function latestText(book) {
    const last = [...book.notes.map(note => [note.updatedAt, noteTitle(note)]), ...book.entries.map(entry => [entry.updatedAt, `${entry.book} ${entry.chapter}`])].sort((a, b) => String(b[0] || '').localeCompare(String(a[0] || '')))[0];
    return last ? `Último: ${last[1]}` : 'Pronto para a primeira nota';
  }

  /* ---------- tabela ---------- */
  function tableRows() {
    const organizer = loadOrganizer(), books = notebooks().filter(book => inPlace(book, organizer)), names = books.map(book => book.name).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (table.notebook && !names.includes(table.notebook)) table.notebook = '';
    const text = query.trim(), wanted = books.filter(book => !table.notebook || book.name === table.notebook);
    const rows = wanted.flatMap(book => {
      const whole = text && fold(book.name).includes(fold(text));
      return [
        ...book.entries.filter(entry => !text || whole || matchesChapter(entry, text)).map(entry => ({ entry, name: book.name, title: `${entry.book} ${entry.chapter}`, version: versionsText(entry), versionTitle: (entry.versions || []).join(', '), notes: entry.noteCount + Number(entry.chapterNote), marks: entry.markCount + entry.breakCount, pen: entry.handwritingCount > 0, updatedAt: entry.updatedAt })),
        ...book.notes.filter(note => !text || whole || noteMatches(note, text)).map(note => ({ note, name: book.name, title: noteTitle(note), version: 'Nota livre', versionTitle: '', notes: 1, marks: 0, pen: strokesOf(note) > 0, updatedAt: note.updatedAt }))
      ];
    });
    const canonical = (a, b) => Boolean(a.note) - Boolean(b.note) || (a.entry ? chapterOrder(a.entry, b.entry) : a.title.localeCompare(b.title, 'pt-BR'));
    const direction = table.dir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      if (table.sort === 'updated') { const x = Date.parse(a.updatedAt || ''), y = Date.parse(b.updatedAt || ''); return !Number.isFinite(x) || !Number.isFinite(y) ? Number.isFinite(y) - Number.isFinite(x) || canonical(a, b) : (x - y) * direction || canonical(a, b); }
      const value = table.sort === 'notebook' ? a.name.localeCompare(b.name, 'pt-BR') : table.sort === 'version' ? a.version.localeCompare(b.version, 'pt-BR') : table.sort === 'notes' ? a.notes - b.notes : table.sort === 'marks' ? a.marks - b.marks : 0;
      return (value || canonical(a, b)) * direction;
    });
    return { rows, names, books };
  }
  function renderTable(body, selects) {
    const { rows, names, books } = tableRows(), size = matchMedia('(max-width: 640px)').matches ? 20 : 10, pages = Math.max(1, Math.ceil(rows.length / size));
    table.page = Math.max(0, Math.min(table.page, pages - 1));
    selects.innerHTML = `
      <label class="bs-toolbar-select-wrap"><span>Caderno</span><select class="bs-sort-select" data-notebook-library-select aria-label="Mostrar o caderno">${options([['', 'Todos'], ...names.map(name => [name, name])], table.notebook)}</select></label>
      <label class="bs-toolbar-select-wrap"><span>Ordenar</span><select class="bs-sort-select" data-notebook-sort aria-label="Ordenar capítulos e notas">${options(TABLE_SORTS, table.sort)}</select></label>
      <button type="button" class="library-sort-direction" data-notebook-sort-direction aria-label="${table.dir === 'asc' ? 'Ordem crescente' : 'Ordem decrescente'}">${table.dir === 'asc' ? '↑' : '↓'}</button>`;
    const place = folder ? placeMarkup(books) : '';
    if (!rows.length) { body.innerHTML = place + (query.trim() || !books.length ? emptyMarkup() : '<div class="rp-empty-state study-notebook-library-empty"><h2>Nada escrito ainda</h2><p>As notas e os capítulos anotados aparecem aqui em linhas.</p></div>'); return; }
    const covers = new Map(books.map(book => [book.name, coverMarkup(book.name, book.cover, 'is-tiny')]));
    const from = table.page * size;
    body.innerHTML = `${place}<div class="study-notebook-library-list"><div class="library-table-scroll"><table class="library-table notebook-library-table nb-table"><caption class="sr-only">Capítulos anotados e notas livres dos cadernos</caption>
      <thead><tr><th scope="col">Capítulo ou nota</th><th scope="col">Caderno</th><th scope="col">Tradução</th><th scope="col">Notas</th><th scope="col">Realces</th><th scope="col">Modificado em</th></tr></thead>
      <tbody>${rows.slice(from, from + size).map(row => `<tr><td><button type="button" class="library-row-open" ${row.entry ? entryAttributes(row.entry) : `data-nb-note="${esc(row.note.id)}" data-nb-in="${esc(row.name)}"`} aria-label="Abrir ${esc(row.title)}, ${esc(row.name)}">${covers.get(row.name)}<span>${esc(row.title)}</span>${row.pen ? ICONS.pen : ''}</button></td><td>${esc(row.name)}</td><td title="${esc(row.versionTitle)}">${esc(row.version)}</td><td>${row.notes}</td><td>${row.marks || '—'}</td><td class="library-date-cell">${esc(dateText(row.updatedAt) || '—')}</td></tr>`).join('')}</tbody></table></div>
      <nav class="library-pagination" aria-label="Páginas da tabela"><span>${from + 1}-${Math.min(from + size, rows.length)} de ${rows.length}</span><div><button type="button" data-notebook-page="prev" ${table.page === 0 ? 'disabled' : ''} aria-label="Página anterior">‹</button><span>Página ${table.page + 1} de ${pages}</span><button type="button" data-notebook-page="next" ${table.page >= pages - 1 ? 'disabled' : ''} aria-label="Próxima página">›</button></div></nav></div>`;
  }
  const entryAttributes = entry => `data-notebook-library-entry="${esc(entry.id)}" data-entry="${esc(entry.id)}" data-profile="${esc(entry.profileId)}" data-source="${esc(entry.source)}"`;

  /* ---------- caderno aberto ---------- */
  function renderNotebook(book) {
    const last = dateText(book.updatedAt);
    main().innerHTML = `
      <div class="rp-detail-nav">
        <button type="button" class="rp-back-btn" data-nb-back>${ICONS.back}<span><span class="label-extra">${folder ? `Voltar para ${esc(loadOrganizer().folder(folder)?.name || 'os cadernos')}` : `Voltar para ${view === 'desk' ? 'a mesa' : 'os cadernos'}`}</span><span class="label-main nb-only-phone">Cadernos</span></span></button>
        <div class="rp-detail-nav-actions">
          <button type="button" class="rp-secondary-btn rp-btn-sm" data-share-kind-proxy data-nb-act="share" aria-label="${esc(share.label(book.received?.id || ''))}">${ICONS.share}<span class="label-extra">${esc(share.label(book.received?.id || ''))}</span></button>
          ${book.canEdit ? `<button type="button" class="rp-secondary-btn rp-btn-sm" data-nb-act="edit">Personalizar</button>` : ''}
          <button type="button" class="rp-secondary-btn rp-btn-sm nb-more-btn" data-nb-menu="${esc(book.name)}" aria-haspopup="menu" aria-expanded="false" aria-label="Mais ações" title="Mais ações">${ICONS.dots}</button>
        </div>
      </div>
      <section class="nb-hero">
        ${coverMarkup(book.name, book.cover, 'is-hero')}
        <div class="nb-hero-info">
          <h1 id="study-notebook-library-title">${esc(book.name)}</h1>
          <p class="bs-hero-meta">${esc([sizeText(book), !book.bible && 'fora do seletor da Bíblia', last && `modificado em ${last}`].filter(Boolean).join(' · '))}</p>
          ${badge(book)}
          ${book.canEdit ? `<div class="nb-hero-actions"><button type="button" class="rp-primary-btn" data-nb-act="new-note">+ Nova nota</button>${book.bible ? '<button type="button" class="rp-secondary-btn" data-notebook-manage="new-chapter">+ Anotar capítulo</button>' : ''}<button type="button" class="rp-secondary-btn" data-nb-act="import-md">${ICONS.importMd}<span>Importar .md</span></button></div>` : ''}
        </div>
        ${book.size >= SEARCH_FROM || innerQuery ? `<input type="search" class="rp-search-input nb-inner-search" data-nb-inner-search placeholder="Buscar neste caderno…" aria-label="Buscar neste caderno" value="${esc(innerQuery)}">` : ''}
      </section>
      <div class="nb-bulk-bar" data-nb-bulk-bar role="toolbar" aria-label="Ações para notas selecionadas" hidden></div>
      <div class="nb-spread-stage" data-nb-spread-stage>
        <button type="button" class="nb-side-leaf is-prev" data-nb-leaf="-1" aria-label="Página anterior" title="Página anterior (seta para a esquerda)" hidden>${ICONS.prev}</button>
        <section class="nb-spread" data-nb-spread ${paperAttributes(book.cover.paperColor)}></section>
        <button type="button" class="nb-side-leaf is-next" data-nb-leaf="1" aria-label="Próxima página" title="Próxima página (seta para a direita)" hidden>${ICONS.next}</button>
        <button type="button" class="nb-write-corner" data-nb-act="new-note" hidden>+ Escrever uma nota</button>
      </div>
      <nav class="nb-leafs" data-nb-leafs aria-label="Páginas do caderno" hidden></nav>`;
    renderSpread(book);
  }
  let spreadSnapshot = null;
  function renderSpread(book, turn = 0, turnOpts = null) {
    const spread = screen.querySelector('[data-nb-spread]');
    if (!spread || !book) return;
    if (!book.canEdit) clearNoteSelection();
    const validIds = new Set(book.notes.map(note => note.id));
    for (const id of [...selectedNotes]) if (!validIds.has(id)) selectedNotes.delete(id);
    if (!book.notes.length) { selectMode = false; lastSelectedNoteId = ''; }
    const text = innerQuery.trim(), notes = book.notes.filter(note => !text || noteMatches(note, text)), entries = book.entries.filter(entry => !text || matchesChapter(entry, text)).sort(chapterOrder);
    const canReorder = book.notes.length > 1 && !text && !selectMode;
    const renderNoteRow = note => {
      const checked = selectedNotes.has(note.id);
      const more = selectMode ? '' : `<button type="button" class="nb-grip${canReorder ? '' : ' is-static'}" ${canReorder ? `data-nb-grip="${esc(note.id)}"` : ''} data-nb-note-menu="${esc(note.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="Opções de ${esc(noteTitle(note))}" title="${canReorder ? 'Clique para opções ou arraste para reordenar' : 'Opções da nota'}">${ICONS.dots}</button>`;
      return `<div class="nb-row${checked ? ' is-selected' : ''}" data-nb-row="${esc(note.id)}">${noteLine(note, checked)}${more}</div>`;
    };
    const selectBtn = book.canEdit && notes.length ? `<button type="button" class="nb-select-toggle${selectMode ? ' is-active' : ''}" data-nb-note-act="select-toggle" aria-pressed="${selectMode}">${selectMode ? 'Concluir' : 'Selecionar'}</button>` : '';
    const sortSelect = book.notes.length > 1 && !selectMode ? `<label class="nb-note-sort"><span class="sr-only">Ordenar notas</span><select data-nb-note-sort title="Ordenar notas">${options(NOTE_SORTS, book.noteOrder.sort)}</select></label>` : '';
    const tools = selectBtn || sortSelect ? `<div class="nb-page-tools">${selectBtn}${sortSelect}</div>` : '';
    const showWrite = book.canEdit && !text && !selectMode;
    const stage = screen.querySelector('[data-nb-spread-stage]');
    const writeBtn = stage?.querySelector('.nb-write-corner');
    if (stage) stage.classList.toggle('has-write-btn', showWrite);
    if (writeBtn) writeBtn.hidden = !showWrite;
    const sections = [
      { id: 'notes', title: 'Notas', list: notes, line: renderNoteRow, tools, empty: text ? 'Nenhuma nota com esse trecho.' : book.canEdit ? 'Escreva livremente, digitando ou à mão. Cada nota pode ter um título.' : 'Este caderno ainda não tem notas.' },
      // Um caderno só de notas usa as duas páginas para elas.
      ...(book.bible || book.entries.length ? [{ id: 'entries', title: 'Capítulos da Bíblia', list: entries, line: chapterLine, name: entry => `${entry.book} ${entry.chapter}`, empty: text ? 'Nenhum capítulo encontrado.' : 'Os capítulos que você anotar neste caderno aparecem aqui.' }] : [])
    ];
    renderBulkBar(book, notes);
    const partMarkup = (part, { hideHead = false } = {}) => {
      const section = sections.find(item => item.id === part.id);
      const head = `<h2 class="${part.first ? '' : 'is-next'}${hideHead ? ' is-repeat-spacer' : ''}"${hideHead ? ' aria-hidden="true"' : ''}>${section.title} <span>${section.list.length || ''}</span></h2>`;
      return `${part.first && section.tools ? `<div class="nb-page-head">${head}${section.tools}</div>` : head}${section.list.length ? `<div class="nb-lines">${part.lines.map(index => section.line(section.list[index])).join('')}</div>` : `<p class="nb-page-empty">${section.empty}</p>`}`;
    };
    const renderPage = (page, index, spreadPages) => {
      const prevSectionId = index === 1 ? spreadPages[0]?.at(-1)?.id : null;
      return page.map((part, pIdx) => partMarkup(part, { hideHead: !part.first && index === 1 && pIdx === 0 && prevSectionId === part.id })).join('');
    };
    const before = turn && [...spread.querySelectorAll('.nb-page')].map(node => node.outerHTML), oldLeaf = leaf;
    const columns = matchMedia('(max-width: 760px), (max-width: 960px) and (max-height: 500px)').matches ? 1 : 2, { room, height, measured } = measure(spread, sections, columns, partMarkup);
    const pages = layoutPages(measured, room, columns), openings = Math.ceil(pages.length / columns);
    const opening = Math.max(0, Math.min(openings - 1, turn ? leaf.opening : openingOf(pages, columns, leaf.anchor)));
    const shown = pages.slice(opening * columns, opening * columns + columns);
    leaf = { opening, openings, columns, pages, anchor: null };
    spreadSnapshot = { pages, columns, markup: partMarkup, renderPage };
    const lead = shown.flat().find(part => part.lines.length);
    if (opening && lead) leaf.anchor = { id: lead.id, line: lead.lines[0] };
    spread.style.height = openings > 1 ? `${height}px` : '';
    spread.style.minHeight = openings > 1 ? '0' : `min(420px, ${height}px)`;
    spread.classList.toggle('is-paged', openings > 1);
    spread.innerHTML = shown.map((page, index) => `<div class="nb-page is-${index ? 'right' : 'left'}">${renderPage(page, index, shown)}</div>`).join('');
    const prevBtn = stage?.querySelector('.nb-side-leaf.is-prev'), nextBtn = stage?.querySelector('.nb-side-leaf.is-next');
    const focused = stage?.contains(document.activeElement) && document.activeElement.dataset.nbLeaf;
    if (prevBtn) { prevBtn.hidden = openings < 2; prevBtn.disabled = opening === 0; }
    if (nextBtn) { nextBtn.hidden = openings < 2; nextBtn.disabled = opening >= openings - 1; }
    const nav = screen.querySelector('[data-nb-leafs]');
    nav.hidden = openings < 2;
    const label = index => {
      const parts = pages.slice(index * columns, index * columns + columns).flat().filter(part => part.id === 'entries' && part.lines.length);
      if (!parts.length) return `${index + 1} de ${openings} · Notas`;
      const first = entries[parts[0].lines[0]], last = entries[parts.at(-1).lines.at(-1)], from = `${first.book} ${first.chapter}`;
      return `${index + 1} de ${openings} · ${first === last ? from : `${from} a ${first.book === last.book ? '' : `${last.book} `}${last.chapter}`}`;
    };
    nav.innerHTML = openings < 2 ? '' : `<select data-nb-leaf-select aria-label="Ir para a página">${Array.from({ length: openings }, (_, index) => `<option value="${index}" ${index === opening ? 'selected' : ''}>${esc(label(index))}</option>`).join('')}</select>`;
    if (focused && stage) (stage.querySelector(`[data-nb-leaf="${focused}"]:not(:disabled)`) || stage.querySelector('[data-nb-leaf]:not(:disabled)'))?.focus({ preventScroll: true });
    if (turn && !turnOpts?.skipAnimation && oldLeaf.columns === columns) animateLeaf(spread, before, turn, columns, turnOpts?.velocity || 0);
  }
  /** Mede as linhas de verdade, com a fonte e a largura da página. */
  function measure(spread, sections, columns, partMarkup) {
    const probe = document.createElement('div');
    probe.className = 'nb-page is-left nb-probe';
    probe.style.width = `${spread.clientWidth / columns}px`;
    probe.setAttribute('aria-hidden', 'true');
    spread.append(probe);
    const measured = sections.map(section => {
      probe.innerHTML = partMarkup({ id: section.id, lines: section.list.map((_, index) => index), first: true });
      const style = getComputedStyle(probe), start = probe.getBoundingClientRect().top + parseFloat(style.paddingTop), lines = probe.querySelector('.nb-lines'), button = probe.querySelector('.nb-write'), empty = probe.querySelector('.nb-page-empty');
      return { id: section.id, padding: parseFloat(style.paddingTop) + parseFloat(style.paddingBottom), head: Math.ceil((lines || empty).getBoundingClientRect().top - start) + 2, extra: button ? Math.ceil(button.getBoundingClientRect().height) : 0, lead: empty ? Math.ceil(empty.getBoundingClientRect().height) + 28 : 0, heights: lines ? [...lines.children].map(node => node.getBoundingClientRect().height) : [] };
    });
    probe.remove();
    const top = spread.getBoundingClientRect().top - screen.getBoundingClientRect().top + screen.scrollTop, free = screen.clientHeight - top - LEAFS_HEIGHT;
    // Em tela muito baixa, o caderno fica com altura de leitura e a página rola um pouco até ele.
    const height = Math.floor(Math.max(free, Math.min(300, screen.clientHeight - 80)));
    return { height, room: height - Math.max(...measured.map(item => item.padding)), measured };
  }
  function turnLeaf(step, target = leaf.opening + step, options = null) {
    if (!active || editor || target < 0 || target >= leaf.openings || target === leaf.opening) return;
    const direction = Math.sign(target - leaf.opening);
    leaf.opening = target;
    renderSpread(find(active), direction, options);
  }
  /** A folha vira em torno da lombada (ou da borda lateral em uma coluna), sem deslocar o caderno. */
  function animateLeaf(spread, before, direction, columns, velocity = 0) {
    spread.querySelectorAll('.nb-turning').forEach(node => node.remove());
    if (calm()) return;
    const forward = direction > 0;
    const speedScale = Math.max(0.36, Math.min(1, 1 - Math.abs(velocity) * 0.4));
    const duration = Math.round(Math.max(150, Math.min(460, 460 * speedScale)));
    const easing = Math.abs(velocity) > 0.5 ? 'cubic-bezier(0.2, 0.75, 0.3, 1)' : 'cubic-bezier(0.45, 0.05, 0.3, 1)';
    const stage = document.createElement('div');
    stage.inert = true;
    stage.setAttribute('aria-hidden', 'true');
    if (columns === 1) {
      const nowFirst = spread.firstElementChild?.outerHTML || '';
      stage.className = 'nb-turning is-single';
      stage.innerHTML = `<div class="nb-turning-under is-full">${nowFirst}</div><div class="nb-turning-leaf is-full ${forward ? 'is-pivot-left' : 'is-pivot-right'}"><div class="nb-turning-front">${before[0] || ''}</div><div class="nb-turning-reverse"></div></div>`;
      spread.append(stage);
      const leafEl = stage.querySelector('.nb-turning-leaf');
      const anim = leafEl.animate(
        [{ transform: 'rotateY(0)', opacity: 1 }, { transform: `rotateY(${forward ? -115 : 115}deg)`, opacity: 0 }],
        { duration: Math.round(duration * 0.8), easing, fill: 'forwards' }
      );
      trackTurnFaces(leafEl, anim);
      anim.finished.catch(() => {}).finally(() => stage.remove());
      return;
    }
    const now = [...spread.querySelectorAll('.nb-page')].map(node => node.outerHTML);
    stage.className = 'nb-turning';
    // Embaixo da folha que vira ainda se vê a página antiga do lado para onde ela cai.
    stage.innerHTML = `<div class="nb-turning-rest ${forward ? 'is-left' : 'is-right'}">${before[forward ? 0 : 1]}</div><div class="nb-turning-under ${forward ? 'is-right' : 'is-left'}">${now[forward ? 1 : 0]}</div><div class="nb-turning-leaf ${forward ? 'is-right' : 'is-left'}"><div class="nb-turning-front">${before[forward ? 1 : 0]}</div><div class="nb-turning-reverse">${now[forward ? 0 : 1]}</div></div>`;
    spread.append(stage);
    const leafEl = stage.querySelector('.nb-turning-leaf');
    const anim = leafEl.animate(
      [{ transform: 'rotateY(0)' }, { transform: `rotateY(${forward ? -180 : 180}deg)` }],
      { duration, easing, fill: 'forwards' }
    );
    trackTurnFaces(leafEl, anim);
    anim.finished.catch(() => {}).finally(() => stage.remove());
  }
  function noteLine(note, checked = false) {
    const title = noteTitle(note), body = String(note.text || '').replace(/\s+/g, ' ').trim(), excerpt = String(note.title || '').trim() ? body : body.slice(title.replace(/…$/, '').length).trim();
    const check = selectMode ? `<span class="nb-note-check${checked ? ' is-checked' : ''}" aria-hidden="true">${checked ? ICONS.check : ''}</span>` : '';
    const state = selectMode ? ` aria-pressed="${checked}"` : '';
    return `<button type="button" class="nb-line${selectMode ? ' is-selecting' : ''}" data-nb-note="${esc(note.id)}"${state}>${check}<span class="nb-line-title">${cleanPaper(note.paperColor) ? `<i class="nb-line-paper" style="background:${cleanPaper(note.paperColor)}" title="Folha com cor própria"></i>` : ''}${esc(title)}${strokesOf(note) ? ICONS.pen : ''}</span><span class="nb-line-date">${esc(dateText(note.updatedAt))}</span>${excerpt ? `<span class="nb-line-text">${esc(excerpt.slice(0, 160))}</span>` : ''}</button>`;
  }
  function chapterLine(entry) {
    const count = entry.noteCount + Number(entry.chapterNote), marks = entry.markCount + entry.breakCount;
    return `<button type="button" class="nb-line" ${entryAttributes(entry)}><span class="nb-line-title">${esc(entry.book)} ${entry.chapter}${entry.handwritingCount > 0 ? ICONS.pen : ''}</span><span class="nb-line-date">${esc(dateText(entry.updatedAt))}</span><span class="nb-line-text">${esc([versionsText(entry), count && plural(count, 'nota', 'notas'), marks && plural(marks, 'realce', 'realces')].filter(Boolean).join(' · '))}</span></button>`;
  }

  /* ---------- nota ---------- */
  function openNote(id, mode = '') {
    closeEditor();
    const book = find(active);
    if (!book) return render();
    let note = id && loadPages().find(item => item.id === id && item.kind !== 'cover');
    if (id && !note) return render();
    if (!note) {
      if (!book.canEdit) return notifyReadOnly();
      note = newNote(book.name, book.received);
    }
    const written = Boolean(id), ink = strokesOf(note) > 0 && !String(note.text || '').trim();
    editor = { id: note.id, base: note, written, readOnly: !book.canEdit, mode: mode || (written ? ink ? 'handwriting' : 'text' : lastMode), known: pick(note), ink: cleanHandwriting(note.handwriting), paper: cleanPaper(note.paperColor), pad: null, timer: 0 };
    render();
    screen.scrollTop = 0;
    if (!written) screen.querySelector('[data-nb-note-title]')?.focus();
  }
  function renderNote(book) {
    const note = editor.base, readOnly = editor.readOnly;
    const notes = book.notes, at = notes.findIndex(item => item.id === editor.id);
    const step = (offset, label) => { const other = at >= 0 && notes[at + offset]; return other ? `<button type="button" class="nb-turn" data-nb-note="${esc(other.id)}"><span>${label}</span><strong>${esc(noteTitle(other))}</strong></button>` : '<span></span>'; };
    main().innerHTML = `
      <div class="rp-detail-nav">
        <button type="button" class="rp-back-btn" data-nb-back>${ICONS.back}<span class="nb-back-name">${esc(book.name)}</span></button>
        <div class="rp-detail-nav-actions">
          <span class="bs-save-status" data-nb-save-status role="status">${readOnly ? 'Só leitura' : ''}</span>
          ${readOnly ? '' : '<button type="button" class="rp-secondary-btn rp-btn-sm" data-nb-act="new-note">+ Nova nota</button>'}
          ${readOnly || book.received ? '' : '<button type="button" class="rp-secondary-btn rp-btn-sm is-danger" data-nb-act="delete-note">Excluir</button>'}
        </div>
      </div>
      <article class="nb-sheet" ${paperAttributes(paperOf(note, book.cover))}>
        <div class="nb-sheet-head">
          <input type="text" class="nb-note-title" data-nb-note-title id="study-notebook-library-title" maxlength="160" placeholder="Título (opcional)" aria-label="Título da nota" value="${esc(editor.known.title)}" ${readOnly ? 'readonly' : ''}>
          <div class="nb-sheet-tools"><span class="nb-sheet-date">${esc(dateText(note.createdAt))}</span>
            <div class="nb-sheet-controls"><button type="button" class="nb-paper-button nb-width-button" data-nb-width>${ICONS.width}</button>${readOnly ? '' : paperPicker(book)}
              <div class="bs-field-mode-switch" role="group" aria-label="Formato da nota">
                <button type="button" data-nb-mode="text">Digitar</button><button type="button" data-nb-mode="handwriting">Manuscrito</button>
              </div></div></div>
        </div>
        <div class="nb-note-body" data-nb-note-body></div>
      </article>
      <nav class="nb-turns" aria-label="Outras notas deste caderno">${step(-1, '← Mais recente')}${step(1, 'Mais antiga →')}</nav>${textSizeBar()}`;
    syncWidth();
    renderNoteBody(editor.known.html);
  }
  /** Largura padrão ou a da tela, para todas as notas. */
  function syncWidth() {
    const full = noteWidth === 'full', button = screen.querySelector('[data-nb-width]'), label = full ? 'Voltar à largura padrão' : 'Ocupar a largura da tela';
    screen.classList.toggle('has-wide-notes', full);
    button.setAttribute('aria-label', label);
    button.title = label;
  }
  function syncModes() {
    for (const button of screen.querySelectorAll('[data-nb-mode]')) {
      const on = button.dataset.nbMode === editor.mode, content = button.dataset.nbMode === 'text' ? outlineText(editor.html) : editor.ink?.strokes?.length;
      button.classList.toggle('is-active', on);
      button.setAttribute('aria-pressed', String(on));
      button.classList.toggle('has-content', Boolean(content));
    }
  }
  function renderNoteBody(html) {
    const host = screen.querySelector('[data-nb-note-body]');
    dropPad();
    closeReference();
    editor.html = html;
    if (editor.mode === 'handwriting') {
      host.innerHTML = '<div class="nb-pad" data-nb-pad></div>';
      mountPad();
    } else mountText(host);
    syncModes();
  }

  /* ---------- texto da nota ---------- */
  const textField = () => screen?.querySelector('[data-nb-note-text]');
  // Um parágrafo vazio é só o lugar do cursor: não conta como texto.
  const solid = html => /<(?:hr|li|table)\b/i.test(html) || outlineText(html) ? html : '';
  const bodyHtml = () => { const field = textField(); return field ? solid(sanitize(field.innerHTML)) : editor.html; };
  const wordsIn = text => String(text || '').split(/\s+/).filter(Boolean);
  /** O texto formatado da nota. As antigas, e as mudadas por uma versão anterior do app, só têm o texto simples. */
  function htmlOf(note) {
    const html = solid(sanitize(note.html || '')), text = String(note.text || '');
    if (html) { const known = new Set(wordsIn(outlineText(html))); if (wordsIn(text).every(word => known.has(word))) return html; }
    return text.trim() ? sanitize(text.split('\n').map(line => `<p>${esc(line) || '<br>'}</p>`).join('')) : '';
  }
  function setBody(field, html) { replaceKeepingCaret(field, html || '<p><br></p>'); references.link(field); markEmpty(field); }
  const markEmpty = field => field.classList.toggle('is-empty', !field.textContent.trim() && !field.querySelector('hr, li, h1, h2, h3, h4, h5, h6, blockquote, pre'));
  function mountText(host) {
    const field = document.createElement('div');
    field.className = 'nb-note-text';
    field.dataset.nbNoteText = '';
    field.dataset.placeholder = 'Comece a escrever…';
    field.setAttribute('role', 'textbox');
    field.setAttribute('aria-multiline', 'true');
    field.setAttribute('aria-label', 'Texto da nota');
    if (editor.readOnly) field.setAttribute('aria-readonly', 'true');
    else {
      field.contentEditable = 'true';
      enableOutlineMarkdown(field);
      for (const type of ['keyup', 'mouseup']) field.addEventListener(type, () => toolbarState.sync());
    }
    host.replaceChildren(...(editor.readOnly ? [] : [noteToolbar()]), field);
    setBody(field, editor.html);
  }
  /** A mesma barra do esboço dos sermões. Uma só serve a todas as notas. */
  function noteToolbar() {
    if (toolbar) return toolbar;
    const holder = document.createElement('div');
    holder.innerHTML = richToolbarMarkup('Ferramentas de edição da nota');
    toolbar = holder.firstElementChild;
    toolbarState = bindRichToolbar(toolbar, { reading: textField, changed: textChanged, versions: showVersions });
    toolbar.append(printButton('Imprimir ou salvar a nota como PDF'));
    initMobileToolbar(toolbar);
    return toolbar;
  }
  function textChanged(event) {
    const field = textField();
    if (!editor || !field) return;
    if (event && !event.isComposing) references.linkAtCaret(field);
    editor.html = bodyHtml();
    markEmpty(field);
    syncModes();
    scheduleSave();
  }
  function openReference(link) {
    const raw = link.dataset.bibleReference || link.textContent, field = textField();
    if (editor.readOnly) void references.read(raw, field);
    else void references.insert(raw, field, link, () => { textChanged(); saveNote(); });
  }
  function closeReference() { screen?.querySelector(':scope > .pulpit-bible-reference-sidebar')?.remove(); }
  const versionId = id => `nota:${id}`;
  function showVersions() {
    saveNote();
    const id = editor.id;
    const swap = html => {
      if (editor?.id !== id || editor.readOnly || !textField()) return false;
      editor.keepVersion = true;
      setBody(textField(), html);
      editor.html = bodyHtml();
      saveNote(); syncModes();
    };
    void openOutlineVersions({
      load: () => versions.list(versionId(id)), current: editor.known.html, sanitize, words: NOTE_WORDS, canRestore: () => editor?.id === id && !editor.readOnly,
      restore: version => {
        const previous = bodyHtml();
        if (swap(version.html) === false) return false;
        showToast(`Nota de ${versionLabel(version.at)} recuperada.`, { durationMs: 8000, actionLabel: 'Desfazer', onAction: () => swap(previous) });
      }
    });
  }

  /* ---------- cor da folha ---------- */
  function paperAttributes(color) {
    const look = paperLook(color);
    return look ? `data-paper="${look.tone}" style="${Object.entries(look.vars).map(([name, value]) => `${name}:${value}`).join(';')}"` : '';
  }
  const AUTO_PAPER = 'Automática, segue o tema';
  /** `base`: o que vale sem uma cor escolhida ({label, color}). */
  function paperChoices(value, base) {
    const custom = value && !PAPER_COLORS.some(item => item.id === value);
    const swatch = (item, color) => `<label class="nb-choice" title="${item.label}"><input type="radio" name="paperColor" value="${item.id}" aria-label="${item.label}" ${value === item.id ? 'checked' : ''}><span class="nb-paper-swatch${color ? '' : ' is-auto'}" ${color ? `style="background:${color}"` : ''}></span></label>`;
    return `<div class="nb-choices">${swatch({ id: '', label: base.label }, base.color)}${PAPER_COLORS.map(item => swatch(item, item.id)).join('')}<label class="nb-choice nb-paper-custom${custom ? ' is-on' : ''}" title="Outra cor"><input type="color" name="paperCustom" value="${custom ? value : '#f4e3c1'}" aria-label="Outra cor"><span class="nb-paper-swatch" ${custom ? `style="background:${value}"` : ''}>+</span></label></div>`;
  }
  /** A cor escolhida em `target`, ou `null` se o campo não é de cor da folha. */
  function pickedPaper(target) {
    if (!['paperColor', 'paperCustom'].includes(target.name)) return null;
    const box = target.closest('.nb-choices'), custom = box.querySelector('.nb-paper-custom'), own = target.name === 'paperCustom';
    if (own) box.querySelectorAll('[name="paperColor"]').forEach(input => { input.checked = false; });
    custom.classList.toggle('is-on', own);
    custom.querySelector('span').style.background = own ? target.value : '';
    return cleanPaper(target.value);
  }
  const paperBase = book => ({ label: book.cover.paperColor ? 'Cor do caderno' : AUTO_PAPER, color: book.cover.paperColor });
  function paperPicker(book) {
    return `<div class="nb-paper"><button type="button" class="nb-paper-button" data-nb-paper-toggle aria-expanded="false" aria-controls="nb-paper-panel" aria-label="Cor da folha" title="Cor da folha"><i class="nb-paper-dot" aria-hidden="true"></i><span>Folha</span></button>
      <div class="nb-paper-panel" id="nb-paper-panel" role="group" aria-label="Cor da folha" hidden><strong>Cor desta folha</strong><div data-nb-paper-choices>${paperChoices(cleanPaper(editor.paper), paperBase(book))}</div><button type="button" class="rp-link-btn" data-nb-paper-all>Usar como cor do caderno</button></div></div>`;
  }
  function togglePaper(open) {
    const panel = screen?.querySelector('.nb-paper-panel');
    if (!panel || panel.hidden === !open) return;
    panel.hidden = !open;
    screen.querySelector('[data-nb-paper-toggle]').setAttribute('aria-expanded', String(open));
    if (open) { syncPaperPanel(); panel.querySelector('input:checked, .is-on input')?.focus({ preventScroll: true }); }
  }
  const closePaper = () => togglePaper(false);
  function syncPaperPanel() {
    const book = find(active), all = screen.querySelector('[data-nb-paper-all]');
    if (all) all.hidden = !editor.paper || editor.paper === book.cover.paperColor;
  }
  /** Pinta a folha aberta com a cor da nota ou do caderno. */
  function applyPaper() {
    const sheet = screen.querySelector('.nb-sheet'), book = find(active);
    if (!sheet || !book) return;
    const look = paperLook(paperOf({ paperColor: editor.paper }, book.cover));
    sheet.removeAttribute('style');
    if (look) { sheet.dataset.paper = look.tone; for (const [name, value] of Object.entries(look.vars)) sheet.style.setProperty(name, value); }
    else delete sheet.dataset.paper;
    editor.pad?.repaint();
    syncPaperPanel();
  }
  function setPaper(color) { editor.paper = color; applyPaper(); scheduleSave(); }
  /** A cor desta folha vira a do caderno; as notas com cor própria continuam com a delas. */
  function paperForAll() {
    const book = find(active), color = editor.paper;
    if (!book || !color) return;
    try { setCover(book.name, { ...book.cover, paperColor: color }, book.received); }
    catch { showToast('Não há espaço neste aparelho para guardar a cor.'); return; }
    editor.paper = '';
    saveNote();
    screen.querySelector('[data-nb-paper-choices]').innerHTML = paperChoices('', paperBase(find(active)));
    applyPaper(); closePaper();
    showToast('Cor aplicada ao caderno. Folhas com cor própria não mudam.');
  }

  function mountPad() {
    const host = screen.querySelector('[data-nb-pad]'), session = editor;
    if (!host) return;
    const pad = createEmbeddedHandwritingPad({
      handwritingKey: `note:${session.id}`, title: 'Nota manuscrita', value: session.ink, pageWidth: 680, minHeight: Math.max(360, Math.round(innerHeight * 0.58)),
      emptyText: 'Escreva com a caneta, o dedo ou o mouse.', onSheet: true,
      confirmClear: onConfirm => confirmDialog({ title: 'Limpar o manuscrito desta nota?', message: 'O texto digitado continua na nota.', confirmLabel: 'Limpar', onConfirm }),
      onSave: data => { if (editor !== session) return; session.ink = cleanHandwriting(data); saveNote(); syncModes(); }
    });
    session.pad = pad;
    host.append(pad.element);
    host.inert = session.readOnly;
    pad.resize();
    if (host.closest('[data-paper]')) pad.repaint();
  }
  function dropPad() { if (!editor?.pad) return; const pad = editor.pad; pad.flush(); editor.pad = null; pad.destroy(); }
  const status = text => { const node = screen?.querySelector('[data-nb-save-status]'); if (node) node.textContent = text; };
  function scheduleSave() { status('Salvando…'); clearTimeout(editor.timer); editor.timer = setTimeout(saveNote, 450); }

  /** Junta o que está na tela com o que está salvo: outra pessoa ou outro aparelho pode ter mudado a mesma nota. */
  function saveNote() {
    if (!editor || editor.readOnly) return;
    clearTimeout(editor.timer);
    if (composing) { editor.timer = setTimeout(saveNote, 450); return; }
    const stored = loadPages().find(item => item.id === editor.id), known = editor.known;
    const titleField = screen.querySelector('[data-nb-note-title]'), field = textField();
    const mine = { title: titleField?.value ?? known.title, html: bodyHtml(), paperColor: editor.paper, handwriting: editor.ink };
    const changed = mine.title !== known.title || mine.html !== known.html || mine.paperColor !== known.paperColor || !same(mine.handwriting, known.handwriting);
    if (!changed) { if (!stored || same(pick(stored), known)) { status(editor.written ? 'Salvo automaticamente' : ''); return; } }
    const other = stored ? pick(stored) : known;
    const next = { title: mergeText(known.title, mine.title, other.title), html: solid(sanitize(mergeText(known.html, mine.html, other.html))), paperColor: cleanPaper(merge3(known.paperColor, mine.paperColor, other.paperColor, 'paperColor')), handwriting: cleanHandwriting(merge3(known.handwriting, mine.handwriting, other.handwriting)) };
    const inkMoved = !same(next.handwriting, mine.handwriting), paperMoved = next.paperColor !== mine.paperColor;
    editor.known = next; editor.ink = next.handwriting; editor.html = next.html; editor.paper = next.paperColor;
    if (titleField) setFieldKeepingCaret(titleField, next.title);
    if (field && mine.html !== next.html) setBody(field, next.html);
    if (paperMoved) applyPaper();
    if (inkMoved && editor.pad) { const pad = editor.pad; editor.pad = null; pad.destroy(); screen.querySelector('[data-nb-pad]').innerHTML = ''; mountPad(); }
    const text = outlineText(next.html);
    if (changed && (stored || hasNoteContent({ ...next, text }))) {
      if (stored) versions.capture(versionId(editor.id), { html: other.html, at: stored.updatedAt }, next.html, { force: Boolean(editor.keepVersion) });
      editor.keepVersion = false;
      const saved = { ...editor.base, ...stored, ...next, text, id: editor.id, updatedAt: new Date().toISOString() };
      for (const name of ['html', 'paperColor', 'handwriting']) if (!saved[name]) delete saved[name];
      try { putNote(saved); editor.base = saved; const first = !editor.written; editor.written = true; if (first) syncNav('notebooks'); status('Salvo automaticamente'); }
      catch { status('Não foi possível salvar'); showToast('Não há espaço neste aparelho para salvar a nota.'); }
    } else status(editor.written ? 'Salvo automaticamente' : '');
  }
  const pick = note => ({ title: note.title || '', html: htmlOf(note), paperColor: cleanPaper(note.paperColor), handwriting: cleanHandwriting(note.handwriting) });
  function closeEditor() {
    if (!editor) return;
    composing = false;
    dropPad();
    saveNote();
    closeReference();
    clearTimeout(editor.timer);
    // Uma nota que ficou sem nada não ocupa lugar no caderno.
    const stored = loadPages().find(item => item.id === editor.id);
    if (stored && !editor.readOnly && !find(active)?.received && !hasNoteContent(stored)) { removeNote(stored.id); versions.forget([versionId(stored.id)]); }
    editor = null;
  }

  /* ---------- importar markdown ---------- */
  function parseMarkdownNote(raw, fileName) {
    const clean = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const front = parseFrontmatter(clean);
    let body = front.body, title = front.title;
    const lead = body.match(/^[ \t]*\n*#[ \t]+([^\n]+?)(?:[ \t]+#+)?[ \t]*(?:\n|$)/);
    if (lead) {
      const headingTitle = stripInlineMarkdown(lead[1]);
      if (!title) { title = headingTitle; body = body.slice(lead[0].length); }
      else if (fold(headingTitle) === fold(title)) body = body.slice(lead[0].length);
    }
    body = formatTaskLists(body).trim();
    if (!title && body) title = fileTitle(fileName);
    title = title.replace(/\s+/g, ' ').trim().slice(0, 160);
    const html = body ? solid(sanitize(editableMarks(markdownOutlineHtml(body)))) : '';
    return { title, html, text: outlineText(html) };
  }
  function pickMarkdownFiles(name) {
    const book = find(name);
    if (!book) return;
    if (!book.canEdit) return notifyReadOnly();
    importTarget = book.name;
    importInput.value = '';
    importInput.click();
  }
  async function importMarkdownFiles(fileList, name) {
    const book = find(name);
    if (!book) return;
    if (!book.canEdit) return notifyReadOnly();
    const files = [...fileList];
    const imported = [];
    let skippedFormat = 0, skippedSize = 0, skippedEmpty = 0, skippedRead = 0, quotaFull = false;
    const baseTime = Date.now();
    for (const file of files) {
      if (!isMarkdownFile(file)) { skippedFormat++; continue; }
      if (file.size > MAX_MD_BYTES) { skippedSize++; continue; }
      let raw;
      try { raw = await file.text(); } catch { skippedRead++; continue; }
      const parsed = parseMarkdownNote(raw, file.name);
      if (!hasNoteContent(parsed) && !/<(?:hr|li|table)\b/i.test(parsed.html)) { skippedEmpty++; continue; }
      const stamp = new Date(baseTime + imported.length).toISOString();
      const note = { ...newNote(book.name, book.received, stamp), title: parsed.title, text: parsed.text, updatedAt: stamp };
      if (parsed.html) note.html = parsed.html;
      try { putNote(note); imported.push({ id: note.id, fileName: file.name }); }
      catch { quotaFull = true; break; }
    }
    const notes = [
      skippedFormat && `${plural(skippedFormat, 'arquivo não suportado', 'arquivos não suportados')}`,
      skippedSize && `${plural(skippedSize, 'arquivo grande demais', 'arquivos grandes demais')} (máx. 2 MB)`,
      skippedEmpty && `${plural(skippedEmpty, 'arquivo vazio', 'arquivos vazios')}`,
      skippedRead && `${plural(skippedRead, 'arquivo ilegível', 'arquivos ilegíveis')}`,
      quotaFull && 'espaço neste aparelho esgotado'
    ].filter(Boolean);
    const tail = notes.length ? ` (${notes.join('; ')})` : '';
    if (!imported.length) {
      showToast(quotaFull ? 'Não há espaço neste aparelho para importar a nota.' : `Nenhuma nota importada${tail}.`);
      return;
    }
    organized();
    syncNav('notebooks');
    active = book.name;
    innerQuery = '';
    leaf.anchor = null;
    if (imported.length === 1) {
      openNote(imported[0].id);
      showToast(`Nota importada de “${imported[0].fileName}”${tail}.`);
    } else {
      closeEditor();
      render();
      showToast(`${plural(imported.length, 'nota importada', 'notas importadas')}${tail}.`);
    }
  }

  /* ---------- menu ---------- */
  function closeMenu(restore = false) {
    if (!menu) return;
    menu.remove(); menu = null;
    screen.querySelectorAll('.is-menu-open').forEach(node => node.classList.remove('is-menu-open'));
    screen.querySelectorAll('[data-nb-menu], [data-nb-folder-menu], .nb-grip').forEach(node => node.setAttribute('aria-expanded', 'false'));
    if (restore) menuFor?.focus();
  }
  function openFolderMenu(id, anchor, x, y) {
    const item = loadOrganizer().folder(id), again = menu && menuFor === anchor && x === undefined;
    closeMenu();
    if (!item || again) return;
    const entry = (action, glyph, label, danger = false) => `<button type="button" class="bs-card-menu-item${danger ? ' is-danger' : ''}" role="menuitem" data-nb-folder-act="${action}" data-nb-folder-id="${esc(id)}">${glyph}<span>${label}</span></button>`;
    showMenu(`<div class="bs-floating-menu-head">${esc(item.name)}</div>${id === folder ? '' : entry('open', ICONS.open, 'Abrir pasta')}${entry('create', ICONS.note, 'Novo caderno aqui')}${entry('new', ICONS.folderPlus, 'Nova subpasta')}${entry('rename', ICONS.cover, 'Personalizar pasta')}${entry('move', ICONS.folder, 'Mover para…')}${entry('delete', ICONS.trash, 'Excluir pasta', true)}`, anchor, x, y);
  }
  function openMenu(name, anchor, x, y) {
    const book = find(name), again = menu && menuFor === anchor && x === undefined;
    closeMenu();
    if (!book || again) return;
    const item = (action, glyph, label, danger = false) => `<button type="button" class="bs-card-menu-item${danger ? ' is-danger' : ''}" role="menuitem" data-nb-act="${action}" data-nb-name="${esc(book.name)}">${glyph}<span>${label}</span></button>`;
    showMenu(`<div class="bs-floating-menu-head">${esc(book.name)}</div>
      ${active ? '' : item('open', ICONS.open, 'Abrir caderno')}
      ${book.canEdit && !active ? item('new-note', ICONS.note, 'Nova nota') : ''}
      ${book.canEdit ? item('import-md', ICONS.importMd, 'Importar Markdown…') : ''}
      ${book.canEdit && !active && book.bible ? item('new-chapter', ICONS.chapter, 'Anotar capítulo') : ''}
      ${book.canEdit ? item('edit', ICONS.cover, book.received ? 'Personalizar capa' : 'Nome e capa') : ''}
      ${item('move', ICONS.folder, 'Mover para pasta…')}
      ${item('bible', ICONS.bible, book.bible ? 'Tirar do seletor da Bíblia' : 'Mostrar no seletor da Bíblia')}
      ${item('duplicate', ICONS.copy, 'Duplicar')}
      ${share.hasHistory('notebook', book.received?.id || book.key) ? item('history', HISTORY_ICON, 'Histórico de alterações') : ''}
      ${item('share', ICONS.share, esc(share.label(book.received?.id || '')))}
      ${book.received ? '' : item('delete', ICONS.trash, 'Excluir caderno', true)}`, anchor, x, y);
  }
  function showMenu(html, anchor, x, y) {
    menu = document.createElement('div');
    menu.className = 'bs-card-menu bs-floating-menu nb-menu';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = html;
    screen.append(menu);
    menuFor = anchor;
    anchor.closest('[data-nb-item], [data-nb-folder-item]')?.classList.add('is-menu-open');
    if (anchor.matches('[data-nb-menu], [data-nb-folder-menu], .nb-grip')) anchor.setAttribute('aria-expanded', 'true');
    const box = menu.getBoundingClientRect(), from = anchor.getBoundingClientRect();
    menu.style.left = `${Math.max(10, Math.min(innerWidth - box.width - 10, x ?? from.right - box.width))}px`;
    menu.style.top = `${Math.max(10, Math.min(innerHeight - box.height - 10, y ?? from.bottom + 6))}px`;
    if (x === undefined) menu.querySelector('button')?.focus({ preventScroll: true });
  }

  /* ---------- ações ---------- */
  function act(action, name = active) {
    closeMenu();
    const book = name && find(name);
    if (action === 'create') return coverDialog('create');
    if (!book) return;
    if (action === 'open') openNotebook(book.name);
    if (action === 'new-note') { if (!active) { active = book.name; innerQuery = ''; } openNote(''); }
    if (action === 'import-md') return pickMarkdownFiles(book.name);
    if (action === 'new-chapter') { closeEditor(); newChapter(book.name); }
    if (action === 'edit') coverDialog('edit', book);
    if (action === 'move') moveDialog({ title: `Mover “${book.name}”`, current: book.folder, onMove: id => moveNotebook(book.name, id) });
    if (action === 'bible' && organize(() => setNotebook(book.name, { bible: !book.bible }))) showToast(book.bible ? `“${book.name}” saiu do seletor da Bíblia.` : `“${book.name}” aparece no seletor da Bíblia.`);
    if (action === 'duplicate') coverDialog('duplicate', book);
    if (action === 'share') share.open({ kind: 'notebook', id: book.received?.id || book.key, title: book.name });
    if (action === 'history') share.openHistory({ kind: 'notebook', id: book.received?.id || book.key, title: book.name });
    if (action === 'delete') confirmDialog({
      title: `Excluir o caderno “${book.name}”?`, message: 'As notas dele e todas as anotações, realces e escrita à mão que ele tem nos capítulos da Bíblia serão removidos.', confirmLabel: 'Excluir caderno',
      onConfirm: () => { const result = mutate('delete', book.name); if (!result.ok) return showToast(result.message); const gone = book.notes.filter(note => !loadPages().some(item => item.id === note.id)); if (gone.length) versions.forget(gone.map(note => versionId(note.id))); if (notebookKey(active) === book.key) { closeEditor(); active = ''; } render(); showToast('Caderno excluído.'); }
    });
    if (action === 'delete-note' && editor) {
      const id = editor.id, written = editor.written;
      const drop = () => { if (editor?.id !== id) return; clearTimeout(editor.timer); const pad = editor.pad; editor.pad = null; editor.readOnly = true; pad?.destroy(); editor = null; closeReference(); if (written) { removeNote(id); versions.forget([versionId(id)]); } render(); if (written) showToast('Nota excluída.'); };
      if (!written && !outlineText(bodyHtml())) drop();
      else confirmDialog({ title: 'Excluir esta nota?', message: 'O texto e o manuscrito dela serão removidos.', confirmLabel: 'Excluir nota', onConfirm: drop });
    }
  }

  function openNotebook(name) {
    const source = !active && screen && !screen.hidden && [...screen.querySelectorAll('[data-nb-item]')].find(node => node.dataset.nbItem === name)?.querySelector('.nb-cover'), box = source?.getBoundingClientRect(), html = source?.outerHTML;
    closeEditor();
    clearNoteSelection();
    innerQuery = active ? '' : query.trim();
    const book = find(name);
    if (book && fold(book.name).includes(fold(innerQuery))) innerQuery = '';
    active = book?.name || '';
    leaf = { opening: 0, anchor: null, columns: 2, pages: [] };
    render();
    screen.scrollTop = 0;
    if (box) animateOpening(box, html);
  }
  /** A capa sai da mesa, vira e revela as páginas. */
  function animateOpening(from, html) {
    const spread = screen.querySelector('[data-nb-spread]');
    if (calm() || !spread) return;
    const whole = spread.getBoundingClientRect(), page = spread.querySelector('.is-right')?.getBoundingClientRect() || whole, single = page.left - whole.left < 40;
    const to = single ? whole : page, height = Math.min(to.height, innerHeight - to.top, to.width * 1.32);
    const stage = document.createElement('div');
    stage.className = 'nb-opening';
    stage.setAttribute('aria-hidden', 'true');
    stage.style.cssText = `left:${to.left}px;top:${to.top}px;width:${to.width}px;height:${height}px`;
    const look = paperLook(find(active)?.cover.paperColor);
    if (look) for (const [name, value] of Object.entries(look.vars)) stage.style.setProperty(name, value);
    stage.innerHTML = `<span class="nb-opening-paper"></span><span class="nb-opening-cover">${html}<span class="nb-opening-back"></span></span>`;
    screen.append(stage);
    const start = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / height})`;
    const timing = { duration: 620, easing: 'cubic-bezier(0.3, 0.05, 0.2, 1)', fill: 'both' };
    const move = stage.animate([{ transform: start }, { transform: 'none', offset: 0.62 }, { transform: 'none' }], timing);
    stage.querySelector('.nb-opening-cover').animate([{ transform: 'rotateY(0)' }, { transform: 'rotateY(0)', offset: 0.22 }, { transform: 'rotateY(-178deg)' }], timing);
    spread.animate([{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], { duration: 720, fill: 'backwards' });
    screen.querySelector('.nb-hero').animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 180, fill: 'backwards' });
    const done = () => stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140 }).finished.finally(() => stage.remove());
    move.finished.then(done, () => stage.remove());
  }
  /** De volta à mesa: o caderno pousa no lugar dele. */
  function backToLibrary() {
    const name = active;
    closeEditor();
    active = ''; innerQuery = '';
    render();
    const node = [...screen.querySelectorAll('[data-nb-item]')].find(item => item.dataset.nbItem === name);
    if (!node) return;
    const box = node.getBoundingClientRect();
    if (box.bottom > innerHeight || box.top < 60) node.scrollIntoView({ block: 'center' });
    node.querySelector('[data-nb-open]').focus({ preventScroll: true });
    if (!calm()) node.animate([{ transform: 'translateY(-26px) scale(1.16)', opacity: 0.4 }, { transform: 'translateY(2px) scale(0.99)', opacity: 1, offset: 0.75 }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }
  function back() {
    if (editor) { closeEditor(); render(); }
    else if (active) backToLibrary();
    else openFolder(loadOrganizer().folder(folder)?.parentId || '');
  }

  /* ---------- ordem das notas ---------- */
  function sortNotes(sort) {
    const book = find(active);
    if (!book) return;
    leaf.anchor = null;
    // Quem passa para a ordem própria começa do que está vendo.
    const placed = book.noteOrder.order.length ? book.noteOrder.order : book.notes.map(note => note.id);
    organize(() => setNotebook(book.name, { notesSort: sort, notesOrder: sort === 'manual' ? placed : book.noteOrder.order }));
    screen.querySelector('[data-nb-note-sort]')?.focus({ preventScroll: true });
  }
  /** Coloca a nota na posição pedida; a partir daí, vale a ordem própria. O caderno abre onde ela ficou. */
  function placeNote(id, to) {
    const book = find(active), ids = book?.notes.map(note => note.id) || [], from = ids.indexOf(id), at = Math.max(0, Math.min(ids.length - 1, to));
    if (from < 0 || from === at) return render();
    ids.splice(at, 0, ids.splice(from, 1)[0]);
    leaf.anchor = { id: 'notes', line: at };
    // Sem aviso na tela: ele cobriria as setas de página, e a lista de ordenação já passa a mostrar “Minha ordem”.
    if (!organize(() => setNotebook(book.name, { notesSort: 'manual', notesOrder: ids }))) return;
    [...screen.querySelectorAll('[data-nb-grip]')].find(node => node.dataset.nbGrip === id)?.focus({ preventScroll: true });
  }
  function moveNote(id, step) {
    const ids = find(active)?.notes.map(note => note.id) || [], at = ids.indexOf(id);
    closeMenu();
    if (at >= 0) placeNote(id, step === 'start' ? 0 : step === 'end' ? ids.length - 1 : at + Number(step));
  }
  function clearNoteSelection() {
    selectMode = false;
    selectedNotes.clear();
    lastSelectedNoteId = '';
  }
  function renderBulkBar(book, visibleNotes) {
    const bar = screen?.querySelector('[data-nb-bulk-bar]');
    if (!bar) return;
    if (!selectMode || !book?.canEdit) { bar.hidden = true; bar.innerHTML = ''; return; }
    bar.hidden = false;
    const count = selectedNotes.size;
    const allSelected = visibleNotes.length > 0 && visibleNotes.every(note => selectedNotes.has(note.id));
    bar.innerHTML = `
      <span class="nb-bulk-count">${count ? plural(count, 'selecionada', 'selecionadas') : 'Selecione notas'}</span>
      <div class="nb-bulk-actions">
        <button type="button" class="rp-secondary-btn rp-btn-sm" data-nb-note-act="select-all">${allSelected ? 'Desmarcar todas' : 'Selecionar todas'}</button>
        ${count === 1 ? `<button type="button" class="rp-secondary-btn rp-btn-sm" data-nb-note-act="bulk-edit">${ICONS.note}<span>Editar</span></button><button type="button" class="rp-secondary-btn rp-btn-sm" data-nb-note-act="bulk-rename">${ICONS.cover}<span>Renomear</span></button>` : ''}
        <button type="button" class="rp-secondary-btn rp-btn-sm" data-nb-note-act="bulk-duplicate"${count ? '' : ' disabled'}>${ICONS.copy}<span>Duplicar</span></button>
        ${book.received ? '' : `<button type="button" class="rp-secondary-btn rp-btn-sm is-danger" data-nb-note-act="bulk-delete"${count ? '' : ' disabled'}>${ICONS.trash}<span>Excluir</span></button>`}
        <button type="button" class="rp-secondary-btn rp-btn-sm" data-nb-note-act="select-cancel">Cancelar</button>
      </div>`;
  }
  function toggleNoteSelection(id, { shift = false } = {}) {
    const book = find(active);
    if (!book?.canEdit) return;
    const text = innerQuery.trim();
    const visible = book.notes.filter(note => !text || noteMatches(note, text));
    selectMode = true;
    if (shift && lastSelectedNoteId) {
      const a = visible.findIndex(note => note.id === lastSelectedNoteId);
      const b = visible.findIndex(note => note.id === id);
      if (a >= 0 && b >= 0) {
        const [from, to] = a < b ? [a, b] : [b, a];
        for (let i = from; i <= to; i++) selectedNotes.add(visible[i].id);
        lastSelectedNoteId = id;
        renderSpread(book);
        return;
      }
    }
    if (selectedNotes.has(id)) selectedNotes.delete(id);
    else selectedNotes.add(id);
    lastSelectedNoteId = id;
    renderSpread(book);
  }
  function renameNoteDialog(note, book) {
    smallDialog(
      `${dialogHead('Renomear nota')}<label class="rp-field"><span>Título da nota</span><input type="text" name="title" maxlength="160" placeholder="${esc(noteTitle(note))}" value="${esc(note.title || '')}" autocomplete="off"></label>${dialogFoot('Salvar')}`,
      fields => {
        const nextTitle = fields.title.value.replace(/\s+/g, ' ').trim().slice(0, 160);
        const current = loadPages().find(item => item.id === note.id && item.kind !== 'cover');
        if (!current) { render(); return; }
        const saved = { ...current, title: nextTitle, updatedAt: new Date().toISOString() };
        try { putNote(saved); } catch { showToast('Não há espaço neste aparelho para salvar a mudança.'); return false; }
        organized();
        syncNav('notebooks');
        render();
        showToast('Nota renomeada.');
      }
    );
    const input = small.querySelector('input[name="title"]');
    input?.focus(); input?.select();
  }
  function duplicateNotes(ids, book) {
    if (!book?.canEdit || !ids.length) return;
    const pages = loadPages();
    const baseTime = Date.now();
    let count = 0;
    for (const id of ids) {
      const source = pages.find(item => item.id === id && item.kind !== 'cover');
      if (!source) continue;
      const stamp = new Date(baseTime + count).toISOString();
      const rawTitle = String(source.title || '').trim();
      const copyTitle = rawTitle ? `${rawTitle.slice(0, 152)} (cópia)` : '';
      const copy = {
        ...newNote(book.name, book.received, stamp),
        title: copyTitle,
        text: String(source.text || ''),
        updatedAt: stamp,
      };
      if (source.html) copy.html = source.html;
      const paper = cleanPaper(source.paperColor);
      if (paper) copy.paperColor = paper;
      const ink = cleanHandwriting(source.handwriting);
      if (ink) copy.handwriting = ink;
      try { putNote(copy); count++; }
      catch { showToast('Não há espaço neste aparelho para duplicar mais notas.'); break; }
    }
    if (!count) return;
    clearNoteSelection();
    organized();
    syncNav('notebooks');
    render();
    showToast(count === 1 ? 'Nota duplicada.' : `${plural(count, 'nota duplicada', 'notas duplicadas')}.`);
  }
  function deleteNotes(ids, book) {
    if (!book?.canEdit || book.received || !ids.length) return;
    const notes = book.notes.filter(note => ids.includes(note.id));
    if (!notes.length) return;
    const single = notes.length === 1;
    confirmDialog({
      title: single ? `Excluir “${noteTitle(notes[0])}”?` : `Excluir ${plural(notes.length, 'nota', 'notas')}?`,
      message: single ? 'O texto e o manuscrito desta nota serão removidos.' : 'O texto e o manuscrito das notas selecionadas serão removidos.',
      confirmLabel: single ? 'Excluir nota' : `Excluir ${notes.length} notas`,
      onConfirm: () => {
        for (const note of notes) removeNote(note.id);
        versions.forget(notes.map(note => versionId(note.id)));
        clearNoteSelection();
        organized();
        syncNav('notebooks');
        render();
        showToast(single ? 'Nota excluída.' : `${plural(notes.length, 'nota excluída', 'notas excluídas')}.`);
      }
    });
  }
  function noteAct(action, id = '', nbName = active) {
    closeMenu();
    const book = find(nbName);
    if (!book) return;
    const text = innerQuery.trim();
    const visibleNotes = book.notes.filter(note => !text || noteMatches(note, text));
    if (action === 'select-toggle') {
      if (!book.canEdit) return notifyReadOnly();
      if (selectMode) clearNoteSelection();
      else { selectMode = true; selectedNotes.clear(); lastSelectedNoteId = ''; }
      renderSpread(book);
      return;
    }
    if (action === 'select-cancel') { clearNoteSelection(); renderSpread(book); return; }
    if (action === 'select-all') {
      const allSelected = visibleNotes.length > 0 && visibleNotes.every(note => selectedNotes.has(note.id));
      if (allSelected) selectedNotes.clear();
      else for (const note of visibleNotes) selectedNotes.add(note.id);
      renderSpread(book);
      return;
    }
    if (action === 'bulk-edit' && selectedNotes.size === 1) return openNote([...selectedNotes][0]);
    if (action === 'bulk-rename' && selectedNotes.size === 1) {
      const note = book.notes.find(item => item.id === [...selectedNotes][0]);
      if (note) renameNoteDialog(note, book);
      return;
    }
    if (action === 'bulk-duplicate') return duplicateNotes([...selectedNotes], book);
    if (action === 'bulk-delete') return deleteNotes([...selectedNotes], book);
    const note = book.notes.find(item => item.id === id);
    if (!note) return;
    if (action === 'edit') {
      if (active !== book.name) { active = book.name; innerQuery = ''; }
      clearNoteSelection();
      openNote(note.id);
      return;
    }
    if (!book.canEdit) return notifyReadOnly();
    if (action === 'rename') return renameNoteDialog(note, book);
    if (action === 'duplicate') return duplicateNotes([note.id], book);
    if (action === 'delete') return deleteNotes([note.id], book);
    if (action === 'select') {
      if (active !== book.name) { active = book.name; innerQuery = ''; render(); }
      toggleNoteSelection(note.id);
    }
  }
  function openNoteMenu(id, anchor, x, y, nbName = active) {
    const book = find(nbName), notes = book?.notes || [], at = notes.findIndex(note => note.id === id), again = menu && menuFor === anchor && x === undefined;
    closeMenu();
    if (at < 0 || again) return;
    const note = notes[at];
    const inSpread = active === book.name && !innerQuery.trim() && notes.length > 1 && view !== 'table';
    const actItem = (action, glyph, label, danger = false) => `<button type="button" class="bs-card-menu-item${danger ? ' is-danger' : ''}" role="menuitem" data-nb-note-act="${action}" data-nb-id="${esc(id)}" data-nb-name="${esc(book.name)}">${glyph}<span>${label}</span></button>`;
    const moveItem = (step, glyph, label) => `<button type="button" class="bs-card-menu-item" role="menuitem" data-nb-note-move="${step}" data-nb-id="${esc(id)}">${glyph}<span>${label}</span></button>`;
    showMenu(`<div class="bs-floating-menu-head">${esc(noteTitle(note))}</div>
      ${actItem('edit', ICONS.note, book.canEdit ? 'Editar' : 'Abrir')}
      ${book.canEdit ? actItem('rename', ICONS.cover, 'Renomear') : ''}
      ${book.canEdit ? actItem('duplicate', ICONS.copy, 'Duplicar') : ''}
      ${book.canEdit && active === book.name ? actItem('select', ICONS.checkSq, selectedNotes.has(id) ? 'Desmarcar' : 'Selecionar') : ''}
      ${inSpread ? `${at ? moveItem('start', ICONS.top, 'Para o começo') + moveItem(-1, ICONS.up, 'Subir') : ''}${at < notes.length - 1 ? moveItem(1, ICONS.down, 'Descer') + moveItem('end', ICONS.bottom, 'Para o fim') : ''}` : ''}
      ${book.canEdit && !book.received ? actItem('delete', ICONS.trash, 'Excluir', true) : ''}`, anchor, x, y);
  }
  let dropped = 0; // o clique que fecha um arraste não abre o menu
  /** Pela alça, a nota troca de lugar na página, vai para a página ao lado ou, sobre as setas, para outra folha. */
  function dragNote(event) {
    const grip = event.target.closest('.nb-grip'), item = grip?.closest('.nb-row'), list = item?.parentElement;
    if (!list || event.button || !event.isPrimary) return;
    closeMenu();
    const id = grip.dataset.nbGrip, index = node => find(active).notes.findIndex(note => note.id === node.dataset.nbRow), first = index(list.firstElementChild);
    startSort({
      event, item, stage: list, lists: [list], scroller: screen, ghostHost: screen.querySelector('[data-nb-spread]'),
      dropInto: (x, y) => { const target = document.elementFromPoint(x, y)?.closest('[data-nb-leaf]:not(:disabled), .nb-row'); return target && screen.contains(target) && !list.contains(target) ? target : null; },
      onSort() {},
      onEnd: (moved, top, into) => {
        if (top !== null) dropped = performance.now();
        if (into?.matches('.nb-row')) return placeNote(id, index(into));
        if (into) return placeNote(id, besideLeaf(Number(into.dataset.nbLeaf)));
        if (moved) placeNote(id, first + [...list.children].indexOf(item));
      }
    });
  }
  /** Primeira posição da folha seguinte ou última da anterior; sem notas lá, a ponta da lista. */
  function besideLeaf(step) {
    const at = (leaf.opening + step) * leaf.columns, lines = leaf.pages.slice(at, at + leaf.columns).flat().filter(part => part.id === 'notes').flatMap(part => part.lines);
    return lines.length ? step > 0 ? lines[0] : lines.at(-1) : step > 0 ? Infinity : 0;
  }

  /* ---------- pastas ---------- */
  function openFolder(id) {
    const from = folder;
    folder = loadOrganizer().folder(id) ? id : ''; query = ''; table.notebook = ''; table.page = 0;
    render();
    screen.scrollTop = 0;
    // Ao subir, o foco fica na pasta de onde a pessoa saiu; ao entrar, no caminho.
    const node = [...screen.querySelectorAll('.nb-folder[data-nb-folder]')].find(item => item.dataset.nbFolder === from) || screen.querySelector('.nb-crumbs button');
    node?.focus({ preventScroll: true });
    if (!calm()) screen.querySelector('[data-nb-stage]')?.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
  }
  /** Muda a organização, avisa os leitores abertos e redesenha. */
  function organize(change) {
    try { change(); } catch { showToast('Não há espaço neste aparelho para guardar a mudança.'); return false; }
    organized();
    render();
    syncNav('notebooks');
    return true;
  }
  const placeName = id => id ? `“${loadOrganizer().folder(id)?.name}”` : 'o início';
  function moveNotebook(name, id) {
    const from = loadOrganizer().folderOf(name);
    if (from === id || !organize(() => setNotebook(name, { folder: id }))) return;
    showToast(`Foi para ${placeName(id)}.`, { actionLabel: 'Desfazer', onAction: () => organize(() => setNotebook(name, { folder: from })) });
  }
  function moveFolderTo(id, parent) {
    const from = loadOrganizer().folder(id)?.parentId || '';
    let moved = false;
    if (from === parent || !organize(() => { moved = moveFolder(id, parent); }) || !moved) return;
    showToast(`Foi para ${placeName(parent)}.`, { actionLabel: 'Desfazer', onAction: () => organize(() => moveFolder(id, from)) });
  }
  function folderAct(action, id) {
    closeMenu();
    const organizer = loadOrganizer(), item = organizer.folder(id);
    if (action === 'new') return folderDialog({ title: id || folder ? 'Nova subpasta' : 'Nova pasta', confirm: 'Criar', look: { ...folderLook(), color: freshColor() }, onSave: (name, look) => organize(() => changeFolder(createFolder(name, id || folder), look)) });
    if (!item) return;
    if (action === 'open') openFolder(id);
    if (action === 'create') { if (folder !== id) openFolder(id); coverDialog('create'); }
    if (action === 'rename') folderDialog({ title: 'Personalizar pasta', name: item.name, confirm: 'Salvar', look: folderLook(item), inside: notebooks().filter(book => organizer.tree(id).includes(book.folder)).slice(0, 3), onSave: (name, look) => organize(() => changeFolder(id, { name, ...look })) });
    if (action === 'move') moveDialog({ title: `Mover “${item.name}”`, current: item.parentId || '', without: organizer.tree(id), onMove: parent => moveFolderTo(id, parent) });
    if (action === 'delete') {
      const parent = item.parentId || '', full = organizer.children(id).length || notebooks().some(book => book.folder === id);
      const drop = () => { if (organize(() => { if (folder === id) folder = parent; deleteFolder(id); })) showToast('Pasta excluída.'); };
      if (!full) drop();
      else confirmDialog({ title: `Excluir a pasta “${item.name}”?`, message: `Nenhum caderno é excluído. O que está nela vai para ${placeName(parent)}.`, confirmLabel: 'Excluir pasta', onConfirm: drop });
    }
  }
  let small = null;
  function smallDialog(html, onSubmit, wide = false) {
    if (!small) {
      small = document.createElement('dialog');
      small.className = 'app-modal-dialog bs-modal-dialog nb-small-dialog';
      small.setAttribute('aria-labelledby', 'nb-small-title');
      document.body.append(small);
      small.addEventListener('click', event => { if (event.target === small || event.target.closest('[data-nb-cancel]')) small.close(); });
    }
    small.classList.toggle('is-wide', wide);
    small.innerHTML = `<form class="bs-modal-card" method="dialog" novalidate>${html}</form>`;
    small.querySelector('form').onsubmit = event => { event.preventDefault(); if (onSubmit(event.target.elements) !== false) small.close(); };
    small.showModal();
  }
  const dialogHead = title => `<div class="rp-modal-head"><h2 id="nb-small-title">${esc(title)}</h2><button type="button" class="rp-icon-btn" data-nb-cancel aria-label="Fechar">✕</button></div>`;
  const dialogFoot = confirm => `<footer><button type="button" class="rp-secondary-btn" data-nb-cancel>Cancelar</button><button type="submit" class="rp-primary-btn">${confirm}</button></footer>`;
  /** A cor menos usada entre as pastas, para uma pasta nova se destacar das outras. */
  function freshColor() {
    const used = loadOrganizer().folders.map(item => folderLook(item).color), count = id => used.filter(color => color === id).length;
    return FOLDER_COLORS.reduce((best, color) => count(color.id) < count(best.id) ? color : best).id;
  }
  function folderDialog({ title, name = '', confirm, look, inside = [], onSave }) {
    const choice = (group, item, inner, extra = '') => `<label class="nb-choice ${extra}" title="${item.label}"><input type="radio" name="${group}" value="${item.id}" aria-label="${item.label}" ${look[group] === item.id ? 'checked' : ''}>${inner}</label>`;
    smallDialog(`${dialogHead(title)}<div class="nb-dialog-grid"><div class="nb-dialog-preview" data-nb-folder-preview></div><div class="nb-dialog-fields">
      <label class="rp-field"><span>Nome da pasta</span><input type="text" name="folder" maxlength="60" placeholder="Ex.: Estudos, Antigo Testamento…" value="${esc(name)}" autocomplete="off"></label>
      <fieldset><legend>Modelo</legend><div class="nb-choices">${FOLDER_STYLES.map(item => choice('style', item, `<span>${item.label}</span>`, 'is-text')).join('')}</div></fieldset>
      <fieldset><legend>Cor</legend><div class="nb-choices">${FOLDER_COLORS.map(item => choice('color', item, `<span class="nb-swatch" style="--nb-bg:${item.bg};--nb-shade:${item.dark}"></span>`)).join('')}</div></fieldset>
      <fieldset><legend>Símbolo</legend><div class="nb-choices">${COVER_SYMBOLS.map(item => choice('symbol', item, `<span class="nb-symbol">${item.path ? symbolIcon(item.path) : '—'}</span>`)).join('')}</div></fieldset>
    </div></div>${dialogFoot(confirm)}`, fields => {
      const value = fields.folder.value.trim().replace(/\s+/g, ' ');
      if (!value) { fields.folder.focus(); return false; }
      onSave(value, look);
    }, true);
    const form = small.querySelector('form'), field = form.elements.folder;
    const draw = () => { small.querySelector('[data-nb-folder-preview]').innerHTML = folderPicture(field.value.trim() || 'Nome da pasta', look, inside); };
    form.oninput = event => { if (event.target !== field) look = { ...look, [event.target.name]: event.target.value }; draw(); };
    draw();
    field.focus(); field.select();
  }
  function moveDialog({ title, current, without = [], onMove }) {
    const organizer = loadOrganizer();
    const rows = (parent, depth) => organizer.children(parent).filter(item => !without.includes(item.id)).map(item => row(item.id, item.name, depth) + rows(item.id, depth + 1)).join('');
    const row = (id, name, depth) => `<label class="nb-move-row" style="--nb-depth:${depth}"><input type="radio" name="folder" value="${esc(id)}" ${id === current ? 'checked' : ''}>${id ? ICONS.folder : ''}<span>${esc(name)}</span></label>`;
    smallDialog(`${dialogHead(title)}<div class="nb-move-list" role="radiogroup" aria-label="Pasta de destino">${row('', 'Início, fora das pastas', 0)}${rows('', 0)}<label class="nb-move-row" style="--nb-depth:0"><input type="radio" name="folder" value="nova">${ICONS.folderPlus}<span>Nova pasta</span></label></div><label class="rp-field" data-nb-move-new hidden><span>Nome da nova pasta</span><input type="text" name="fresh" maxlength="60" autocomplete="off"></label>${dialogFoot('Mover')}`, fields => {
      let target = fields.folder.value;
      if (target === 'nova') {
        const name = fields.fresh.value.trim().replace(/\s+/g, ' ');
        if (!name) { fields.fresh.focus(); return false; }
        try { target = createFolder(name, folder && !without.includes(folder) ? folder : ''); } catch { showToast('Não há espaço neste aparelho para guardar a mudança.'); return; }
      }
      onMove(target);
    });
    small.querySelector('form').onchange = event => { if (event.target.name !== 'folder') return; const fresh = event.target.value === 'nova', box = small.querySelector('[data-nb-move-new]'); box.hidden = !fresh; if (fresh) box.querySelector('input').focus(); };
  }
  /** Com o mouse, um caderno ou uma pasta pode ser arrastado para outra pasta. No toque, o menu ⋯ faz o mesmo. */
  function dragToFolder(event) {
    const item = event.target.closest('[data-nb-item], [data-nb-folder-item]'), stage = item?.closest('[data-nb-stage]');
    if (!stage || event.button || event.pointerType !== 'mouse' || event.target.closest('.nb-item-more, .bs-card-actions') || !screen.querySelector('[data-nb-drop]')) return;
    const own = item.dataset.nbFolderItem, blocked = own ? loadOrganizer().tree(own) : [];
    startSort({
      event, item, stage, lists: [stage], scroller: screen, ghostHost: screen, reorder: false,
      dropInto: (x, y) => { const target = document.elementFromPoint(x, y)?.closest('[data-nb-drop]'); return target && screen.contains(target) && target !== item && !blocked.includes(target.dataset.nbDrop) ? target : null; },
      onSort() {},
      onEnd: (moved, top, into) => { if (!into) return; if (own) moveFolderTo(own, into.dataset.nbDrop); else moveNotebook(item.dataset.nbItem, into.dataset.nbDrop); }
    });
  }

  /** O caderno novo cai na mesa enquanto os vizinhos abrem espaço, como na Estante. */
  function showNew(name) {
    const nodes = () => new Map([...screen.querySelectorAll('[data-nb-item], .nb-new-slot')].map(node => [node.dataset.nbItem || '+', node]));
    const before = new Map([...nodes()].map(([id, node]) => [id, node.getBoundingClientRect()])), top = screen.scrollTop;
    active = ''; query = '';
    if (view === 'table') { view = 'desk'; }
    render();
    screen.scrollTop = top;
    const items = nodes(), node = items.get(name);
    if (!node) return;
    const box = node.getBoundingClientRect();
    if (box.top < 70 || box.bottom > innerHeight - 20) node.scrollIntoView({ block: 'center' });
    const moved = screen.scrollTop - top;
    if (calm()) return;
    for (const [id, other] of items) {
      const was = before.get(id), now = other.getBoundingClientRect();
      if (other === node || !was) continue;
      const x = was.left - now.left, y = was.top - moved - now.top;
      if (Math.abs(x) + Math.abs(y) > 1) other.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
    node.animate([
      { opacity: 0, transform: 'translateY(-70px) rotate(-9deg) scale(1.3)', easing: 'cubic-bezier(0.4, 0, 0.7, 1)' },
      { opacity: 1, transform: 'translateY(0) rotate(1.5deg) scale(0.98)', offset: 0.62, easing: 'ease-out' },
      { opacity: 1, transform: 'none' }
    ], { duration: 700, delay: 180, fill: 'backwards' });
  }

  /* ---------- nome e capa ---------- */
  let dialog = null;
  function coverDialog(mode, book = null) {
    closeMenu();
    const creating = mode === 'create', names = notebooks().map(item => notebookKey(item.name));
    let name = creating ? '' : mode === 'duplicate' ? copyName(book.name, names) : book.name, cover = book ? { ...book.cover } : { ...defaultCover(`${Date.now()}`) };
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'app-modal-dialog bs-modal-dialog nb-dialog';
      dialog.setAttribute('aria-labelledby', 'nb-dialog-title');
      document.body.append(dialog);
      dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    }
    const title = creating ? 'Novo caderno' : mode === 'duplicate' ? 'Duplicar caderno' : 'Personalizar caderno', nameLocked = mode === 'edit' && book.received;
    const choice = (group, item, inner, extra = '') => `<label class="nb-choice ${extra}" title="${item.label}"><input type="radio" name="${group}" value="${item.id}" aria-label="${item.label}" ${cover[group] === item.id ? 'checked' : ''}>${inner}</label>`;
    dialog.innerHTML = `<form class="bs-modal-card" method="dialog" novalidate>
      <div class="rp-modal-head"><h2 id="nb-dialog-title">${title}</h2><button type="button" class="rp-icon-btn" data-nb-cancel aria-label="Fechar">✕</button></div>
      <div class="nb-dialog-grid">
        <div class="nb-dialog-preview" data-nb-preview></div>
        <div class="nb-dialog-fields">
          <label class="rp-field"><span>Nome</span><input type="text" name="name" maxlength="60" placeholder="Ex.: Exegese, Devocionais…" value="${esc(name)}" autocomplete="off" ${nameLocked ? 'readonly' : ''}></label>
          <p class="rp-modal-error" data-nb-error role="alert" hidden></p>
          <fieldset><legend>Estilo</legend><div class="nb-choices">${COVER_STYLES.map(item => choice('style', item, `<span>${item.label}</span>`, 'is-text')).join('')}</div></fieldset>
          <fieldset><legend>Cor</legend><div class="nb-choices">${COVER_COLORS.map(item => choice('color', item, `<span class="nb-swatch" style="--nb-bg:${item.bg};--nb-shade:${item.shade}"></span>`)).join('')}</div></fieldset>
          <fieldset><legend>Símbolo</legend><div class="nb-choices">${COVER_SYMBOLS.map(item => choice('symbol', item, `<span class="nb-symbol">${item.path ? `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${item.path}</svg>` : '—'}</span>`)).join('')}</div></fieldset>
          <fieldset><legend>Folhas</legend>${paperChoices(cover.paperColor || '', { label: AUTO_PAPER, color: '' })}</fieldset>
          <div class="nb-photo-row"><label class="rp-secondary-btn rp-btn-sm nb-photo-btn"><span data-nb-photo-label></span><input type="file" accept="image/*" class="sr-only" data-nb-photo></label><button type="button" class="rp-link-btn" data-nb-photo-remove>Tirar a foto</button></div>
          <label class="nb-bible-toggle"><input type="checkbox" name="bible" ${!book || book.bible ? 'checked' : ''}><span><strong>Usar em capítulos da Bíblia</strong><small>Desligado, o caderno guarda só notas e não aparece no seletor de cadernos da Bíblia.</small></span></label>
        </div>
      </div>
      <footer><button type="button" class="rp-secondary-btn" data-nb-cancel>Cancelar</button><button type="submit" class="rp-primary-btn">${creating ? 'Criar caderno' : mode === 'duplicate' ? 'Duplicar' : 'Salvar'}</button></footer>
    </form>`;
    const form = dialog.querySelector('form'), field = form.elements.name;
    const draw = () => {
      dialog.querySelector('[data-nb-preview]').innerHTML = coverMarkup(field.value.trim() || 'Nome do caderno', cover, 'is-preview');
      dialog.querySelector('[data-nb-photo-label]').textContent = cover.image ? 'Trocar a foto' : 'Usar uma foto na capa';
      dialog.querySelector('[data-nb-photo-remove]').hidden = !cover.image;
    };
    const fail = message => { const error = dialog.querySelector('[data-nb-error]'); error.textContent = message; error.hidden = !message; };
    form.oninput = event => { if (event.target === field) { fail(''); draw(); } };
    form.onchange = async event => {
      if (['style', 'color', 'symbol'].includes(event.target.name)) { cover = normalizeCover({ ...cover, [event.target.name]: event.target.value }, name); draw(); }
      const paper = pickedPaper(event.target);
      if (paper !== null) cover = normalizeCover({ ...cover, paperColor: paper }, name);
      if (event.target.matches('[data-nb-photo]') && event.target.files[0]) {
        try { cover = normalizeCover({ ...cover, image: await coverPhoto(event.target.files[0]) }, name); fail(''); } catch { fail('Não foi possível abrir esta imagem. Tente outra.'); }
        event.target.value = ''; draw();
      }
    };
    form.onclick = event => {
      if (event.target.closest('[data-nb-cancel]')) dialog.close();
      if (event.target.closest('[data-nb-photo-remove]')) { cover = { ...cover, image: '' }; draw(); }
    };
    form.onsubmit = event => {
      event.preventDefault();
      name = field.value.trim().replace(/\s+/g, ' ');
      if (!name) { fail('Dê um nome ao caderno.'); field.focus(); return; }
      if (mode !== 'edit' || name !== book.name) {
        saveNote();
        const result = mutate(mode === 'edit' ? 'rename' : mode, book?.name || '', name);
        if (!result.ok) { fail(result.message); field.focus(); return; }
      }
      try { setCover(name, cover, mode === 'edit' ? book.received : null); }
      catch { fail('Não há espaço neste aparelho para guardar a capa. Tente sem a foto.'); return; }
      setNotebook(name, { bible: form.elements.bible.checked, ...(creating ? { folder } : {}) });
      organized();
      dialog.close();
      if (mode === 'edit') { if (active) active = name; if (editor) editor.base = loadPages().find(item => item.id === editor.id) || editor.base; render(); }
      else { closeEditor(); showNew(name); }
    };
    draw();
    dialog.showModal();
    if (!nameLocked && (creating || mode === 'duplicate')) { field.focus(); field.select(); }
  }
  function copyName(name, names) {
    for (let count = 1; ; count++) { const tail = count === 1 ? ' (cópia)' : ` (cópia ${count})`, next = name.slice(0, 60 - tail.length) + tail; if (!names.includes(notebookKey(next))) return next; }
  }

  /* ---------- eventos ---------- */
  function onClick(event) {
    const on = selector => event.target.closest(selector);
    let node;
    if (editor && (node = on('.nb-note-text .pulpit-bible-reference'))) { event.preventDefault(); return openReference(node); }
    if (on('[data-nb-width]')) { noteWidth = noteWidth === 'full' ? 'standard' : 'full'; writePref(WIDTH_KEY, noteWidth); syncWidth(); editor.pad?.resize(); return; }
    if (on('[data-nb-paper-toggle]')) return togglePaper(screen.querySelector('.nb-paper-panel').hidden);
    if (on('[data-nb-paper-all]')) return paperForAll();
    if (node = on('[data-nb-folder-act]')) return folderAct(node.dataset.nbFolderAct, node.dataset.nbFolderId || '');
    if (node = on('[data-nb-folder-menu]')) return openFolderMenu(node.dataset.nbFolderMenu, node);
    if (node = on('[data-nb-folder]')) return openFolder(node.dataset.nbFolder);
    if (node = on('[data-nb-note-act]')) return noteAct(node.dataset.nbNoteAct, node.dataset.nbId || '', node.dataset.nbName || active);
    if (node = on('[data-nb-note-move]')) return moveNote(node.dataset.nbId, node.dataset.nbNoteMove);
    if (node = on('[data-nb-note-menu]')) { if (performance.now() - dropped > 400) openNoteMenu(node.dataset.nbNoteMenu, node); return; }
    if (node = on('[data-nb-grip]')) { if (performance.now() - dropped > 400) openNoteMenu(node.dataset.nbGrip, node); return; }
    if (node = on('[data-nb-leaf]')) return turnLeaf(Number(node.dataset.nbLeaf));
    if (node = on('[data-nb-act]')) return act(node.dataset.nbAct, node.dataset.nbName || active);
    if (node = on('[data-notebook-manage]')) return act(node.dataset.notebookManage, active);
    if (node = on('[data-nb-menu]')) return openMenu(node.dataset.nbMenu, node);
    if (node = on('[data-nb-open]')) return openNotebook(node.dataset.nbOpen);
    if (on('[data-nb-back]')) return back();
    if (node = on('[data-nb-note]')) {
      if (!editor && active && !node.dataset.nbIn && find(active)?.canEdit && (selectMode || event.ctrlKey || event.metaKey || event.shiftKey)) {
        return toggleNoteSelection(node.dataset.nbNote, { shift: event.shiftKey });
      }
      clearNoteSelection();
      if (node.dataset.nbIn) { active = node.dataset.nbIn; innerQuery = ''; }
      return openNote(node.dataset.nbNote);
    }
    if (node = on('[data-notebook-library-entry]')) {
      const { entry: id, profile, source } = node.dataset, entry = getEntries().find(item => item.id === id && item.profileId === profile && item.source === source);
      if (entry) openEntry(entry);
      return;
    }
    if (node = on('[data-nb-view]')) { view = node.dataset.nbView; writePref(VIEW_KEY, view); renderLibrary(); screen.querySelector(`[data-nb-view="${view}"]`).focus(); return; }
    if (node = on('[data-nb-wood]')) { wood = node.dataset.nbWood; writePref(WOOD_KEY, wood); renderBody(); screen.querySelector(`[data-nb-wood="${wood}"]`).focus(); return; }
    if (node = on('[data-nb-mode]')) {
      if (node.dataset.nbMode === editor.mode) return;
      const html = bodyHtml();
      dropPad(); saveNote();
      editor.mode = node.dataset.nbMode;
      if (!editor.readOnly) lastMode = editor.mode;
      renderNoteBody(editor.known.html || html);
      return;
    }
    if (node = on('[data-notebook-page]')) { table.page += node.dataset.notebookPage === 'next' ? 1 : -1; return renderBody(); }
    if (on('[data-notebook-sort-direction]')) { table.dir = table.dir === 'asc' ? 'desc' : 'asc'; table.page = 0; renderBody(); screen.querySelector('[data-notebook-sort-direction]').focus(); }
  }
  function onInput(event) {
    const field = event.target;
    if (field.matches('[data-notebook-search]')) { query = field.value; table.page = 0; renderBody(); }
    else if (field.matches('[data-nb-inner-search]')) { innerQuery = field.value; leaf.anchor = null; renderSpread(find(active)); }
    else if (field.matches('[data-nb-note-title], [data-nb-note-text]')) { if (field === textField()) textChanged(event); else scheduleSave(); }
  }
  function onChange(event) {
    const field = event.target, paper = editor ? pickedPaper(field) : null;
    if (paper !== null) return setPaper(paper);
    if (field.matches('[data-nb-leaf-select]')) { turnLeaf(0, Number(field.value)); screen.querySelector('[data-nb-leaf-select]')?.focus({ preventScroll: true }); return; }
    if (field.matches('[data-nb-note-sort]')) return sortNotes(field.value);
    if (field.matches('[data-nb-sort]')) sort = field.value;
    else if (field.matches('[data-notebook-library-select]')) table.notebook = field.value;
    else if (field.matches('[data-notebook-sort]')) { table.sort = field.value; table.dir = field.value === 'updated' ? 'desc' : 'asc'; }
    else return;
    table.page = 0;
    const selector = ['data-nb-sort', 'data-notebook-library-select', 'data-notebook-sort'].find(name => field.hasAttribute(name));
    renderBody();
    screen.querySelector(`[${selector}]`)?.focus();
  }
  function onKeydown(event) {
    if (!screen || screen.hidden || document.querySelector('dialog[open]')) return;
    if ((event.key === 'Tab' || event.key === 'Enter') && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && !event.isComposing && !event.defaultPrevented && editor && !editor.readOnly && event.target.matches?.('[data-nb-note-title]')) {
      event.preventDefault();
      if (editor.mode !== 'text') {
        const html = bodyHtml();
        dropPad();
        saveNote();
        editor.mode = 'text';
        lastMode = 'text';
        renderNoteBody(editor.known.html || html);
      }
      const field = textField();
      if (field) {
        field.focus();
        const sel = window.getSelection?.();
        if (sel && !field.contains(sel.anchorNode)) {
          const range = document.createRange();
          const first = field.firstChild;
          if (!first || (first.nodeType === 1 && (first.tagName === 'BR' || first.tagName === 'HR'))) {
            range.setStart(field, 0);
          } else {
            range.selectNodeContents(first);
          }
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        toolbarState?.sync();
      }
      return;
    }
    if (menu && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      const items = [...menu.querySelectorAll('[role="menuitem"]')], at = items.indexOf(document.activeElement);
      event.preventDefault();
      items[at < 0 ? 0 : (at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
      return;
    }
    if (!menu && ['ArrowDown', 'ArrowUp'].includes(event.key) && event.target.matches?.('.nb-grip')) { event.preventDefault(); return moveNote(event.target.dataset.nbGrip, event.key === 'ArrowDown' ? 1 : -1); }
    if (event.key === 'Escape' && !event.defaultPrevented && (document.querySelector('.app-color-palette:popover-open') || screen.querySelector('.mobile-cat-drawer:not([hidden])'))) return;
    if (event.key === 'Escape' && !event.defaultPrevented && screen.querySelector('.nb-paper-panel:not([hidden])')) { event.preventDefault(); closePaper(); screen.querySelector('[data-nb-paper-toggle]').focus(); return; }
    if (active && !editor && !menu && ['ArrowLeft', 'ArrowRight'].includes(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey && !event.defaultPrevented && !event.target.closest?.('input, select, textarea, [contenteditable]')) { event.preventDefault(); return turnLeaf(event.key === 'ArrowRight' ? 1 : -1); }
    if (event.key !== 'Escape' || event.defaultPrevented || screen.querySelector('.brand-nav-menu:not([hidden])')) return;
    if (menu) { event.preventDefault(); closeMenu(true); return; }
    if (selectMode && active && !editor) { event.preventDefault(); clearNoteSelection(); renderSpread(find(active)); return; }
    if (event.target.matches?.('input[type="search"]') && event.target.value) return;
    if (editor?.pad && screen.querySelector('.hw-popover:not([hidden])')) return;
    if (active || folder) { event.preventDefault(); back(); }
  }

  /* ---------- por fora ---------- */
  function show() { ensureScreen(); screen.hidden = false; document.body.classList.add('notebook-library-open'); render(); syncNav('notebooks'); }
  /** Sem nome, abre a mesa; com nome, o caderno; com a nota, a nota. */
  function open(name = '', noteId = '') {
    ensureScreen();
    closeEditor();
    const book = name && find(name);
    if (book?.key !== notebookKey(active)) leaf = { opening: 0, anchor: null, columns: 2, pages: [] };
    active = book?.name || ''; innerQuery = ''; folder = book?.folder || '';
    show();
    screen.scrollTop = 0;
    if (book && noteId) openNote(noteId);
  }
  function close() {
    if (screen) { closeEditor(); closeMenu(); if (dialog?.open) dialog.close(); if (small?.open) small.close(); screen.hidden = true; }
    document.body.classList.remove('notebook-library-open');
  }
  /** Chegou mudança de fora: redesenha sem tirar do lugar quem está escrevendo. */
  function refresh() {
    if (!screen || screen.hidden || menu || dialog?.open || small?.open || document.documentElement.classList.contains('is-drag-sorting')) return;
    if (drawing || composing) { setTimeout(refresh, 500); return; }
    if (editor) {
      const book = find(active), stored = loadPages().some(item => item.id === editor.id);
      const title = screen.querySelector('[data-nb-note-title]')?.value ?? '';
      const pending = title !== editor.known.title || bodyHtml() !== editor.known.html || editor.paper !== editor.known.paperColor || !same(editor.ink, editor.known.handwriting);
      if (!book || editor.written && !stored && !pending) { const pad = editor.pad; editor.readOnly = true; editor.pad = null; pad?.destroy(); clearTimeout(editor.timer); editor = null; closeReference(); render(); showToast('Esta nota foi excluída.'); return; }
      if (editor.readOnly !== !book.canEdit || editor.readOnly) { const id = editor.id, mode = editor.mode, top = screen.scrollTop; openNote(id, mode); screen.scrollTop = top; return; }
      editor.pad?.flush();
      saveNote();
      applyPaper();
      return;
    }
    const top = screen.scrollTop, field = screen.contains(document.activeElement) && document.activeElement.matches('input[type="search"]') ? document.activeElement : null, caret = field?.selectionStart, inner = field?.matches('[data-nb-inner-search]');
    render();
    screen.scrollTop = top;
    if (field) { const next = screen.querySelector(inner ? '[data-nb-inner-search]' : '[data-notebook-search]'); next?.focus({ preventScroll: true }); next?.setSelectionRange(caret, caret); }
  }
  // No histórico, uma pasta é "\npasta:<id>" e um caderno é o nome, com a nota aberta na segunda linha.
  const getLocation = () => active ? editor?.written ? `${active}\n${editor.id}` : active : folder ? `\n${folder}` : '';
  function restore(location) {
    const [name = '', item = ''] = String(location || '').split('\n');
    if (name) return open(name, item);
    closeEditor();
    folder = item;
    if (active) { ensureScreen(); backToLibrary(); } else { show(); screen.scrollTop = 0; }
  }
  /** Da nota para o caderno, do caderno para a pasta dele e da subpasta para a pasta: subir não é abrir outra página. */
  function isAbove(next, current) {
    if (!next) return true;
    if (!next.startsWith('\n')) return current.startsWith(`${next}\n`);
    const organizer = loadOrganizer(), [name, item = ''] = current.split('\n');
    return organizer.path(name ? organizer.folderOf(name) : item).some(entry => entry.id === next.slice(1));
  }
  /** As referências só são reconhecidas depois que a Bíblia instalada termina de carregar. */
  function relink() { const field = textField(); if (editor && field && document.activeElement !== field) references.link(field); }
  return { open, close, refresh, relink, getLocation, restore, isAbove, isOpen: () => Boolean(screen && !screen.hidden) };
}

export { PAGES, changeNotebook, loadPages, notesOf, noteTitle };
