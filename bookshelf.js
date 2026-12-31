import {
  createEmbeddedHandwritingPad,
  normalizeHandwritingData,
  cloneHandwritingData,
  countHandwritingStrokes
} from './handwriting-notes.js';
import { merge3, mergeText, same, setFieldKeepingCaret } from './share-merge.js';
import { markdownFieldOf } from './markdown-field.js';
import { createMarkdownToolbar } from './markdown-toolbar.js';
import { HISTORY_ICON } from './share-history.js';
import { rememberRecent } from './home-shortcuts.js';
import { searchBookMetadata } from './book-catalog.mjs';
import { countSelection, createReadingRanges, describeReading } from './reading-ranges.js';
import { playChapterChime, wakeChimeOn } from './chapter-chime.js';
import { addReadChapter, describeGoal, goalBadgeMarkup, goalPanelMarkup, nextGoalChapter, openGoalDialog, readingGoalStatus } from './reading-goals.js';
import { startSort } from './drag-sort.js';
import { TAG_ICON, listTags, normalizeTags, openTagManager } from './book-tags.js';
import { textSizeBar } from './text-size.js';
import { applyNoteOrder, nextChapterTitle, normalizeNoteSections, noteHasContent, noteHeadline, noteStats, todayTitle } from './book-notes.js';
import {
  drawSpineArt,
  getSpineCrop,
  loadSpineArtImage,
  openSpineDialog,
  spineContraste,
  spineRgbCss,
  spineSolidInk
} from './spine-art.js';

export const BOOKSHELF_STORAGE_KEY = 'canvas-biblico-bookshelf-v1';

const STATUS_OPTIONS = [
  { id: 'reading', label: 'Lendo' },
  { id: 'partial', label: 'Parcialmente lido' },
  { id: 'read', label: 'Lido' },
  { id: 'want', label: 'Quero ler' }
];

const STATUS_LABEL = Object.fromEntries(STATUS_OPTIONS.map(s => [s.id, s.label]));

function defaultEscapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpsUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function buildAmazonUrl(book) {
  const explicit = safeHttpsUrl(book?.amazonUrl || '');
  if (explicit && /^https:\/\/www\.amazon\.com\.br\//i.test(explicit)) return explicit;
  const q = String(book?.isbn || [book?.title, book?.author].filter(Boolean).join(' ')).trim();
  if (!q) return '';
  return `https://www.amazon.com.br/s?k=${encodeURIComponent(q)}&i=stripbooks`;
}

function formatDatePtBr(iso, { compact = false } = {}) {
  const raw = String(iso || '').trim();
  const fullMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (fullMatch) {
    const dt = new Date(Number(fullMatch[1]), Number(fullMatch[2]) - 1, Number(fullMatch[3]));
    if (Number.isNaN(dt.getTime())) return '';
    return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(dt);
  }
  const monthMatch = raw.match(/^(\d{4})-(\d{2})$/);
  if (monthMatch) {
    const dt = new Date(Number(monthMatch[1]), Number(monthMatch[2]) - 1, 1);
    if (Number.isNaN(dt.getTime())) return '';
    return new Intl.DateTimeFormat('pt-BR', {
      month: compact ? 'short' : 'long',
      year: 'numeric'
    }).format(dt);
  }
  if (/^\d{4}$/.test(raw)) return raw;
  return '';
}

function buildDateSortKey(iso) {
  const raw = String(iso || '').trim();
  if (/^\d{4}$/.test(raw)) return `${raw}-01-01`;
  if (/^\d{4}-\d{2}$/.test(raw)) return `${raw}-01`;
  return raw;
}

function sanitizeBookDate(raw, allowPartial = false) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (allowPartial && /^\d{4}-\d{2}$/.test(trimmed)) return trimmed;
  if (allowPartial && /^\d{4}$/.test(trimmed)) return trimmed;
  return '';
}

function makeId(prefix = 'book') {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeHandwritingField(raw) {
  return raw ? cloneHandwritingData(normalizeHandwritingData(raw)) : undefined;
}

function normalizeSummary(summary) {
  const src = summary && typeof summary === 'object' ? summary : {};
  const chapters = Array.isArray(src.chapters)
    ? src.chapters.map((ch, idx) => ({
        id: String(ch?.id || makeId('ch')),
        title: String(ch?.title || `Capítulo ${idx + 1}`),
        argument: String(ch?.argument || ''),
        argumentHandwriting: normalizeHandwritingField(ch?.argumentHandwriting),
        sections: Array.isArray(ch?.sections)
          ? ch.sections.map(sec => ({
              id: String(sec?.id || makeId('sec')),
              name: String(sec?.name || ''),
              argument: String(sec?.argument || ''),
              argumentHandwriting: normalizeHandwritingField(sec?.argumentHandwriting)
            }))
          : []
      }))
    : [];
  return {
    theme: String(src.theme || ''),
    themeHandwriting: normalizeHandwritingField(src.themeHandwriting),
    thesis: String(src.thesis || ''),
    thesisHandwriting: normalizeHandwritingField(src.thesisHandwriting),
    chapters
  };
}

/** Aplica a ordem mostrada na tela; o que entrou por outro lado fica no capítulo onde está. */
export function applyOutlineOrder(summary, order) {
  const chapters = new Map(summary.chapters.map(ch => [ch.id, ch])), sections = new Map(summary.chapters.flatMap(ch => ch.sections.map(sec => [sec.id, sec])));
  const placed = new Set(order.flatMap(item => item.sections)), listed = new Set(order.map(item => item.id));
  const arranged = order.filter(item => chapters.has(item.id)).map(item => {
    const ch = chapters.get(item.id);
    return { ...ch, sections: [...item.sections.map(id => sections.get(id)).filter(Boolean), ...ch.sections.filter(sec => !placed.has(sec.id))] };
  });
  return { ...summary, chapters: [...arranged, ...summary.chapters.filter(ch => !listed.has(ch.id))] };
}

const READING_STATUSES = ['reading', 'partial'];
const readingValues = book => ({ readChapters: book?.readChapters, readPages: book?.readPages, chapterTotal: book?.chapterTotal, pages: book?.pages, mapped: book?.summary?.chapters?.length });

/** Encerramento da leitura: dia completo, só o mês ou só o ano. */
const finishedModeOf = value => {
  const raw = String(value || '').trim();
  if (/^\d{4}$/.test(raw)) return 'year';
  if (/^\d{4}-\d{2}$/.test(raw)) return 'month';
  return 'date';
};
function applyFinishedInputMode(input, mode) {
  if (mode === 'year') {
    input.type = 'number';
    input.inputMode = 'numeric';
    input.min = '1';
    input.max = '9999';
    input.step = '1';
    input.placeholder = 'AAAA';
    return;
  }
  input.removeAttribute('min');
  input.removeAttribute('step');
  input.removeAttribute('inputmode');
  input.removeAttribute('placeholder');
  input.type = mode;
  input.max = mode === 'month' ? '9999-12' : '9999-12-31';
}
function finishedFieldMarkup(value, { id, label, attributes = '' }) {
  const mode = finishedModeOf(value);
  const inputAttrs = mode === 'year'
    ? 'type="number" inputmode="numeric" min="1" max="9999" step="1" placeholder="AAAA"'
    : `type="${mode}" max="${mode === 'month' ? '9999-12' : '9999-12-31'}"`;
  return `
    <div class="bs-field-label-row">
      <label for="${id}">${label}</label>
      <div class="bs-date-mode-switch" role="group" aria-label="Precisão da data de encerramento">
        ${[['date', 'Dia'], ['month', 'Mês'], ['year', 'Ano']].map(([item, text]) => `<button type="button" class="${mode === item ? 'is-active' : ''}" data-bs-finished-mode="${item}" aria-pressed="${mode === item}">${text}</button>`).join('')}
      </div>
    </div>
    <input id="${id}" ${inputAttrs} ${attributes} value="${sanitizeBookDate(value, true)}">
  `;
}
function bindFinishedField(root, onChange = () => {}) {
  const input = root.querySelector('input');
  let mode = input.type === 'number' ? 'year' : input.type === 'month' ? 'month' : 'date';
  let exact = mode === 'date' ? input.value : '';
  let exactMonth = mode === 'date' || mode === 'month' ? input.value.slice(0, 7) : '';
  const show = (next, value) => {
    mode = next;
    input.value = '';
    applyFinishedInputMode(input, next);
    input.value = value;
    root.querySelectorAll('[data-bs-finished-mode]').forEach(button => {
      const active = button.dataset.bsFinishedMode === next;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  };
  root.addEventListener('click', event => {
    const next = event.target.closest('[data-bs-finished-mode]')?.dataset.bsFinishedMode;
    if (!next || next === mode || input.disabled) return;
    const value = String(input.value || '').trim();
    if (mode === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) { exact = value; exactMonth = value.slice(0, 7); }
    else if (mode === 'month' && /^\d{4}-\d{2}$/.test(value)) exactMonth = value;
    let nextValue = '';
    if (next === 'year') nextValue = /^\d{4}/.test(value) ? value.slice(0, 4) : '';
    else if (next === 'month') nextValue = /^\d{4}-\d{2}/.test(value) ? value.slice(0, 7) : (exactMonth && (!value || exactMonth.startsWith(value)) ? exactMonth : '');
    else nextValue = exact && (!value || exact.startsWith(value)) ? exact : '';
    // Voltar para uma precisão maior recupera o que estava lá; sem ele, a data menos precisa continua salva até outra ser escolhida.
    show(next, nextValue);
    if (input.value) onChange(sanitizeBookDate(input.value, true));
  });
  input.addEventListener('change', () => {
    if (input.validity.badInput) return;
    const raw = String(input.value || '').trim();
    if (!raw) { onChange(''); return; }
    const cleaned = sanitizeBookDate(raw, true);
    if (!cleaned) return;
    if (mode === 'date') { exact = cleaned; exactMonth = cleaned.slice(0, 7); }
    else if (mode === 'month') exactMonth = cleaned;
    onChange(cleaned);
  });
  return {
    set(value) {
      const nextMode = finishedModeOf(value);
      const keepingPartial = (mode === 'date' && !input.value && (nextMode === 'month' || nextMode === 'year'))
        || (mode === 'month' && !input.value && nextMode === 'year');
      if (document.activeElement !== input && value !== input.value && !keepingPartial) show(nextMode, value);
    }
  };
}

const GRIP_ICON = '<svg viewBox="0 0 16 20" width="14" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="4" r="1.6"/><circle cx="11" cy="4" r="1.6"/><circle cx="5" cy="10" r="1.6"/><circle cx="11" cy="10" r="1.6"/><circle cx="5" cy="16" r="1.6"/><circle cx="11" cy="16" r="1.6"/></svg>';

const collectAllTags = books => listTags(books || []).map(tag => tag.name);

function getBookFinishedYear(book) {
  const raw = String(book?.finishedAt || '').trim();
  const match = raw.match(/^(\d{4})/);
  return match ? match[1] : '';
}

function loadBooksFromStorage() {
  try {
    const raw = JSON.parse(localStorage.getItem(BOOKSHELF_STORAGE_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(item => item && typeof item === 'object' && item.id)
      .map(item => ({
        ...item,
        coverUrl: safeHttpsUrl(item.coverUrl || ''),
        status: STATUS_LABEL[item.status] ? item.status : 'read',
        tags: normalizeTags(item.tags),
        summary: normalizeSummary(item.summary),
        typedNotes: String(item.typedNotes || ''),
        noteSections: normalizeNoteSections(item.noteSections),
        handwriting: item.handwriting ? cloneHandwritingData(normalizeHandwritingData(item.handwriting)) : undefined
      }));
  } catch {
    return [];
  }
}

function saveBooksToStorage(books) {
  // Livro sem seções fica como estava, para não parecer editado.
  localStorage.setItem(BOOKSHELF_STORAGE_KEY, JSON.stringify(books.map(book => book.noteSections?.length ? book : { ...book, noteSections: undefined })));
}

function countSummaryHandwritingStrokes(summary) {
  const s = normalizeSummary(summary);
  let total = countHandwritingStrokes(s.themeHandwriting) + countHandwritingStrokes(s.thesisHandwriting);
  for (const ch of s.chapters) {
    total += countHandwritingStrokes(ch.argumentHandwriting);
    for (const sec of ch.sections) {
      total += countHandwritingStrokes(sec.argumentHandwriting);
    }
  }
  return total;
}

function countMappedItems(summary) {
  const s = normalizeSummary(summary);
  // "Capítulo 1" recém-criado e ainda em branco não conta como resumo.
  const chapterCount = s.chapters.filter(ch => !/^(?:capítulo \d+)?$/i.test(ch.title.trim()) || ch.argument.trim() || countHandwritingStrokes(ch.argumentHandwriting) > 0
    || ch.sections.some(sec => sec.name.trim() || sec.argument.trim() || countHandwritingStrokes(sec.argumentHandwriting) > 0)).length;
  const sectionCount = s.chapters.reduce((sum, ch) => sum + ch.sections.length, 0);
  const strokeCount = countSummaryHandwritingStrokes(s);
  const hasCore = Boolean(s.theme.trim() || s.thesis.trim() || countHandwritingStrokes(s.themeHandwriting) > 0 || countHandwritingStrokes(s.thesisHandwriting) > 0);
  const hasTyped = Boolean(
    s.theme.trim() ||
    s.thesis.trim() ||
    s.chapters.some(ch => ch.argument.trim() || ch.sections.some(sec => sec.argument.trim()))
  );
  return { chapterCount, sectionCount, hasCore, strokeCount, hasTyped };
}

// Capas já baixadas nesta sessão: guardar a imagem deixa a próxima abertura pintar a capa no primeiro quadro.
const MAX_WARM_COVERS = 150;
const warmCovers = new Map(); // url -> { img, ready }

function warmCover(url) {
  if (!url || warmCovers.has(url) || warmCovers.size >= MAX_WARM_COVERS) return;
  const img = new Image();
  const entry = { img, ready: false };
  img.referrerPolicy = 'no-referrer';
  img.decoding = 'async';
  img.onload = () => { entry.ready = true; };
  img.onerror = () => { warmCovers.delete(url); };
  warmCovers.set(url, entry);
  img.src = url;
}

/** Imagem da capa. Até ela chegar, quem a contém fica com is-loading; se falhar, recebe a capa de reserva. */
function coverImageMarkup(url, alt, escapeHtml, fallbackClass) {
  const timing = warmCovers.get(url)?.ready ? 'loading="eager" decoding="sync"' : `loading="${warmCovers.has(url) ? 'eager' : 'lazy'}"`;
  return `<img data-bs-cover-img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" ${timing} referrerpolicy="no-referrer" onload="this.parentElement.classList.remove('is-loading')" onerror="const box=this.parentElement;box.classList.remove('is-loading');box.classList.add('${fallbackClass}');this.remove()">`;
}

/** Chamado logo depois de desenhar: a capa que já está na memória aparece sem passar pelo estado de espera. */
function settleCovers(container) {
  container?.querySelectorAll('[data-bs-cover-img]').forEach(img => {
    if (img.complete && img.naturalWidth > 0) img.parentElement.classList.remove('is-loading');
  });
}

function renderCoverMarkup(book, escapeHtml, className = 'bs-cover') {
  const url = safeHttpsUrl(book?.coverUrl || '');
  const title = book?.title || 'Livro';
  const initials = title.trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || 'L';
  if (url) {
    return `<div class="${className} is-loading">${coverImageMarkup(url, `Capa de ${title}`, escapeHtml, 'is-fallback')}<span class="bs-cover-fallback" aria-hidden="true">${escapeHtml(initials)}</span></div>`;
  }
  return `<div class="${className} is-fallback"><span class="bs-cover-fallback" aria-hidden="true">${escapeHtml(initials)}</span></div>`;
}

function renderRatingStars(rating) {
  const r = Number(rating) || 0;
  if (r <= 0) return '';
  return '★'.repeat(Math.min(5, Math.max(0, r))) + '☆'.repeat(Math.max(0, 5 - r));
}

const LAST_OPENED_BOOK_KEY = 'canvas-biblico-last-book-v1';
const BOOKSHELF_VIEW_KEY = 'canvas-biblico-bookshelf-view-v2';
const BOOKSHELF_WOOD_KEY = 'canvas-biblico-bookshelf-wood-v1';
// Digitar ou escrever à mão nas anotações: vale só neste aparelho (caneta no tablet, teclado no computador).
const NOTES_MODE_KEY = 'teleios-book-notes-mode';
const BOOKSHELF_GROUP_KEY = 'canvas-biblico-bookshelf-group-v1';

const SHELF_VIEW_OPTIONS = [
  { id: 'covers', label: 'Capas', title: 'Estante com capas de frente' },
  { id: 'spines', label: 'Lombadas', title: 'Estante com lombadas' },
  { id: 'cards', label: 'Lista', title: 'Visualização em cards' }
];

const GROUP_BY_OPTIONS = [
  { id: 'none', label: 'Sem agrupar' },
  { id: 'status', label: 'Status' },
  { id: 'rating', label: 'Avaliação' },
  { id: 'finishedYear', label: 'Ano de conclusão' },
  { id: 'tags', label: 'Tags' },
  { id: 'author', label: 'Autor' },
  { id: 'publisher', label: 'Editora' },
  { id: 'publishYear', label: 'Ano de publicação' }
];

const GROUP_BY_IDS = GROUP_BY_OPTIONS.map(o => o.id);
const GROUP_BY_LABEL = Object.fromEntries(GROUP_BY_OPTIONS.map(o => [o.id, o.label]));

const WOOD_OPTIONS = [
  { id: 'oak', label: 'Carvalho' },
  { id: 'walnut', label: 'Nogueira' },
  { id: 'ebony', label: 'Ébano' }
];

const SPINE_PALETTES = [
  { bg: '#2c4a3a', accent: '#d2b47c', ink: '#f4ecdb', shade: '#1b3125' },
  { bg: '#71322e', accent: '#e0c08a', ink: '#f8efe3', shade: '#481d1a' },
  { bg: '#2b4160', accent: '#d6ba84', ink: '#f2f0e8', shade: '#1a283d' },
  { bg: '#8a6234', accent: '#ebd09e', ink: '#f9f1e2', shade: '#583d1d' },
  { bg: '#4e5f4d', accent: '#dcc698', ink: '#f3efe3', shade: '#313d30' },
  { bg: '#623f53', accent: '#deb892', ink: '#f6edf0', shade: '#3d2533' },
  { bg: '#2b595b', accent: '#d8bf8c', ink: '#edf4f2', shade: '#193637' },
  { bg: '#8c4c34', accent: '#e5c490', ink: '#f9f0e2', shade: '#582d1d' },
  { bg: '#463b61', accent: '#d8bc8e', ink: '#f2eff7', shade: '#2a223b' },
  { bg: '#6c5c3f', accent: '#e5cea2', ink: '#f7f1e4', shade: '#443925' },
  { bg: '#413c38', accent: '#d3b582', ink: '#f4eee3', shade: '#262220' },
  { bg: '#91604a', accent: '#e8cba0', ink: '#f9f0e6', shade: '#5d3b2c' }
];

function hashString(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const COVER_COLOR_CACHE_KEY = 'canvas-biblico-bookshelf-cover-colors-v2';
const coverImageInflight = new Map();
const coverImageLoaded = new Map();
let coverColorCacheMem = null;

function readCoverColorCache() {
  if (coverColorCacheMem) return coverColorCacheMem;
  try {
    const parsed = JSON.parse(localStorage.getItem(COVER_COLOR_CACHE_KEY) || '{}');
    coverColorCacheMem = parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    coverColorCacheMem = {};
  }
  return coverColorCacheMem;
}

function writeCoverColorCache(url, paletteEntry) {
  if (!url || !paletteEntry?.fundo) return;
  const cache = readCoverColorCache();
  cache[url] = paletteEntry;
  const keys = Object.keys(cache);
  if (keys.length > 220) {
    for (const k of keys.slice(0, keys.length - 220)) delete cache[k];
  }
  try { localStorage.setItem(COVER_COLOR_CACHE_KEY, JSON.stringify(cache)); } catch {}
}

function parseHexRgbArr(hex) {
  const m = String(hex || '').trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return [60, 60, 60];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function spinePaleta(img) {
  const c = document.createElement('canvas');
  c.width = 60;
  c.height = 90;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) return [];
  x.drawImage(img, 0, 0, 60, 90);
  const d = x.getImageData(0, 0, 60, 90).data;
  const grupos = new Map();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const k = `${d[i] >> 5},${d[i + 1] >> 5},${d[i + 2] >> 5}`;
    const g = grupos.get(k) || [0, 0, 0, 0];
    g[0] += d[i];
    g[1] += d[i + 1];
    g[2] += d[i + 2];
    g[3]++;
    grupos.set(k, g);
  }
  return [...grupos.values()]
    .sort((a, b) => b[3] - a[3])
    .map(([r, g, b, n]) => ({ rgb: [r / n, g / n, b / n], n }));
}

function extractSpineColors(img) {
  const cores = spinePaleta(img);
  const fundo = cores[0]?.rgb || [60, 60, 60];
  const vivacidade = c => Math.max(...c.rgb) - Math.min(...c.rgb);
  const destaque = cores
    .filter(c => c.n > 50 && vivacidade(c) > 60 && spineContraste(c.rgb, fundo) >= 4.5)
    .sort((a, b) => vivacidade(b) * Math.sqrt(b.n) - vivacidade(a) * Math.sqrt(a.n))[0];
  return {
    fundo: fundo.map(Math.round),
    destaque: destaque ? destaque.rgb.map(Math.round) : null
  };
}

function desenharLombada(canvas, img, fallbackPalette = null, cachedColors = null, crop = null) {
  const W = Math.max(1, Number(canvas.dataset.w) || canvas.clientWidth || 44);
  const H = Math.max(1, Number(canvas.dataset.h) || canvas.clientHeight || 200);
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const bw = Math.round(W * dpr);
  const bh = Math.round(H * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (crop && img?.naturalWidth > 0 && img.naturalHeight > 0) return drawSpineArt(ctx, img, crop, W, H);

  let colors = cachedColors;
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    try {
      colors = extractSpineColors(img);
    } catch {
      colors = cachedColors;
    }
  }
  const fundo = Array.isArray(colors?.fundo)
    ? colors.fundo
    : parseHexRgbArr(fallbackPalette?.bg || '#3c3c3c');
  const ink = spineSolidInk(fundo, Array.isArray(colors?.destaque) ? colors.destaque : null);

  ctx.fillStyle = spineRgbCss(fundo);
  ctx.fillRect(0, 0, W, H);

  // Two classic thin bands (filetes) at the foot, leaving full height for title and author.
  ctx.fillStyle = spineRgbCss(ink.title);
  ctx.fillRect(0, H * 0.91, W, H * 0.008);
  ctx.fillRect(0, H * 0.93, W, H * 0.008);

  return {
    bg: spineRgbCss(fundo),
    titleColor: spineRgbCss(ink.title),
    authorColor: spineRgbCss(ink.author),
    artPct: 10
  };
}

/** Faz título e autor caberem na lombada: diminui um pouco a letra, depois quebra o título em linhas. Só no fim corta com reticências. */
function fitSpineLabel(label) {
  const title = label?.querySelector('.bs-spine-title');
  // Fora da tela não há medida; quem mostra a estante chama fitSpineLabels.
  if (!title || label.clientHeight <= 24) return;
  const author = label.querySelector('.bs-spine-author');
  const parts = [title, author].filter(Boolean);
  const style = getComputedStyle(label);
  const roomY = label.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const roomX = label.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  // Uma fração de pixel já traz as reticências, e as medidas vêm arredondadas: mede sem limite e deixa 1 px de folga.
  const fits = el => {
    el.style.maxHeight = 'none';
    const height = el.offsetHeight;
    el.style.maxHeight = '';
    return height + 1 <= roomY;
  };
  const shrink = (el, smallest, ok) => {
    el.style.fontSize = '';
    for (let size = parseFloat(getComputedStyle(el).fontSize); ; size -= 0.5) {
      el.style.fontSize = `${Math.max(smallest, size)}px`;
      if (ok()) return true;
      if (!(size > smallest)) return false;
    }
  };
  label.classList.remove('is-wrapped');
  for (const el of parts) el.style.fontSize = '';
  if (author) shrink(author, 8.5, () => fits(author));
  if (shrink(title, 12, () => fits(title))) return;
  label.classList.add('is-wrapped');
  const inside = () => title.scrollHeight <= title.clientHeight
    && parts.reduce((sum, el) => sum + el.offsetWidth, (parts.length - 1) * parseFloat(style.columnGap)) <= roomX;
  if (shrink(title, 10, inside)) return;
  label.classList.remove('is-wrapped');
  shrink(title, 9.5, () => fits(title));
}

function fitSpineLabels(container = document) {
  container.querySelectorAll('.bs-spine-label').forEach(fitSpineLabel);
}

// A fonte da lombada pode chegar depois do desenho e ocupar mais espaço que a provisória.
globalThis.document?.fonts?.addEventListener?.('loadingdone', () => fitSpineLabels());

function applySpineVisualResult(containerEl, result) {
  if (!containerEl || !result) return;
  containerEl.style.setProperty('--spine-bg', result.bg);
  containerEl.style.setProperty('--spine-title-color', result.titleColor);
  containerEl.style.setProperty('--spine-author-color', result.authorColor);
  containerEl.style.setProperty('--spine-halo', result.halo || 'none');
  containerEl.style.setProperty('--spine-art-h', `${result.artPct}%`);
  fitSpineLabel(containerEl.querySelector('.bs-spine-label'));
}

function isAllowListedCoverProxyUrl(raw) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'covers.openlibrary.org' ||
      host === 'books.google.com' ||
      host === 'books.googleusercontent.com' ||
      /^is\d+-ssl\.mzstatic\.com$/.test(host)
    );
  } catch {
    return false;
  }
}

// O GitHub Pages, usado pelos apps de Windows e Android, não tem servidor: ali a busca usa o da Vercel.
const BOOK_SEARCH_SERVER = 'https://teleios-bible.vercel.app';

// Só o servidor consegue ler o número de páginas na loja da Apple. Sem nenhum servidor, o navegador consulta os catálogos.
async function lookupBooks(query, signal) {
  const servers = location.hostname.endsWith('.github.io') ? [BOOK_SEARCH_SERVER] : ['', BOOK_SEARCH_SERVER];
  for (const server of servers) {
    try {
      const res = await fetch(`${server}/api/book-search?q=${encodeURIComponent(query)}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) });
      if (res.ok) return await res.json();
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  const data = await searchBookMetadata(query, { enrich: false });
  signal.throwIfAborted();
  return data;
}

const compactName = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
/** “D.A. Carson” e “D. A. Carson & Douglas J. Moo” são a mesma prateleira. */
const sameName = (a, b) => {
  const [x, y] = [compactName(a), compactName(b)];
  return Boolean(x && y) && (x.includes(y) || y.includes(x));
};

const ADD_SLOT_SIZE = { spines: 46, tight: 30, tightCover: 92, tightMin: 26 };

/** Prateleira cheia: o espaço de adicionar entra no canto que sobrou; se faltar lugar, os vizinhos se apertam alguns pixels. */
function fitAddSlots(container) {
  for (const slot of container?.querySelectorAll('.bs-add-slot.is-tight') || []) {
    const row = slot.parentElement, stage = row.parentElement;
    // Fora da tela não há medida; quem mostra a estante chama de novo.
    if (!stage.clientWidth) continue;
    const books = [...row.children].filter(node => node !== slot);
    const faces = books.map(book => book.querySelector('.bs-front-cover, .bs-spine-btn'));
    for (const face of faces) face.style.width = '';
    row.style.gap = slot.style.width = slot.style.height = slot.style.marginRight = '';
    const style = getComputedStyle(stage), padding = parseFloat(style.paddingRight);
    const gap = parseFloat(getComputedStyle(row).columnGap), smallestGap = Math.min(gap, row.closest('.is-spines') ? 3 : 5);
    let room = stage.clientWidth - parseFloat(style.paddingLeft) - padding - books.reduce((sum, book) => sum + book.offsetWidth, 0) - books.length * gap;
    if (room >= ADD_SLOT_SIZE.tight) {
      // Entre as capas, ele cresce com a sobra até virar uma capa menor que as outras.
      if (!row.closest('.is-covers')) continue;
      const width = Math.min(ADD_SLOT_SIZE.tightCover, room);
      slot.style.width = `${width}px`;
      slot.style.height = `${Math.min(Math.max(slot.offsetHeight, width * 1.43), ...faces.map(face => face.offsetHeight))}px`;
      continue;
    }
    const intoPadding = Math.min(ADD_SLOT_SIZE.tight - room, Math.max(0, padding - 4));
    room += intoPadding;
    slot.style.marginRight = `${-intoPadding}px`;
    if (room < ADD_SLOT_SIZE.tightMin) {
      const less = Math.min(gap - smallestGap, (ADD_SLOT_SIZE.tightMin - room) / books.length);
      room += less * books.length;
      row.style.gap = `${gap - less}px`;
    }
    if (room < ADD_SLOT_SIZE.tightMin) {
      const less = (ADD_SLOT_SIZE.tightMin - room) / books.length;
      for (const face of faces) face.style.width = `${face.offsetWidth - less}px`;
      room = ADD_SLOT_SIZE.tightMin;
    }
    slot.style.width = `${Math.min(ADD_SLOT_SIZE.tight, room)}px`;
  }
}

function loadCorsImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('load-failed'));
    img.src = src;
  });
}

function resolveCorsCoverImage(url) {
  if (!url) return Promise.resolve(null);
  if (coverImageLoaded.has(url)) return Promise.resolve(coverImageLoaded.get(url));
  if (coverImageInflight.has(url)) return coverImageInflight.get(url);

  const task = (async () => {
    const candidates = [url];
    if (isAllowListedCoverProxyUrl(url)) {
      candidates.push(`/api/book-cover?url=${encodeURIComponent(url)}`);
    }
    for (const src of candidates) {
      try {
        const img = await loadCorsImage(src);
        // Verify pixel read access isn't tainted before accepting
        const probe = extractSpineColors(img);
        writeCoverColorCache(url, probe);
        coverImageLoaded.set(url, img);
        return img;
      } catch {
        // Try next candidate (e.g. same-origin proxy when CDN omits CORS headers)
      }
    }
    return null;
  })().finally(() => {
    coverImageInflight.delete(url);
  });

  coverImageInflight.set(url, task);
  return task;
}

function hydrateSpineCoverColors(container) {
  if (!container) return;
  const cache = readCoverColorCache();
  container.querySelectorAll('.bs-spine-btn').forEach(btn => {
    const canvas = btn.querySelector('.bs-spine-canvas');
    const wrap = btn.closest('.bs-spine-wrap') || btn;
    if (!canvas) return;
    const url = btn.getAttribute('data-bs-cover-url') || '';
    const fallbackBg = btn.getAttribute('data-bs-bg') || '#3c3c3c';
    const fallbackPalette = { bg: fallbackBg };
    const cachedColors = url ? cache[url] || null : null;
    const crop = url && btn.dataset.bsSpineCrop ? JSON.parse(btn.dataset.bsSpineCrop) : null;

    if (url && coverImageLoaded.has(url)) {
      const result = desenharLombada(canvas, coverImageLoaded.get(url), fallbackPalette, cachedColors, crop);
      applySpineVisualResult(wrap, result);
      return;
    }

    const initialResult = desenharLombada(canvas, null, fallbackPalette, cachedColors);
    applySpineVisualResult(wrap, initialResult);

    if (url) {
      (crop ? loadSpineArtImage(url, resolveCorsCoverImage) : resolveCorsCoverImage(url)).then(img => {
        if (!img || !canvas.isConnected) return;
        const result = desenharLombada(canvas, img, fallbackPalette, readCoverColorCache()[url] || null, crop);
        applySpineVisualResult(wrap, result);
      });
    }
  });
}

function getBookVisualMetrics(book) {
  const seed = hashString(`${book?.id || ''}:${book?.title || ''}`);
  const palette = SPINE_PALETTES[((seed >>> 3) + (seed % 7)) % SPINE_PALETTES.length];
  const pages = Number(book?.pages) || 0;
  const spineWidth = pages > 0
    ? Math.max(34, Math.min(64, Math.round(28 + pages * 0.062)))
    : 38 + (seed % 15);
  const spineHeight = 186 + ((seed >>> 5) % 42); // 186..227px
  const coverHeight = 166 + ((seed >>> 7) % 18); // 166..183px
  const authorParts = String(book?.author || '').trim().split(/\s+/).filter(Boolean);
  const authorShort = authorParts.length > 1 ? authorParts[authorParts.length - 1] : (authorParts[0] || '');
  return { palette, spineWidth, spineHeight, coverHeight, authorShort, seed };
}

function readShelfPref(key, allowed, fallback) {
  try {
    const val = localStorage.getItem(key) || '';
    return allowed.includes(val) ? val : fallback;
  } catch {
    return fallback;
  }
}

function writeShelfPref(key, value) {
  try { localStorage.setItem(key, String(value)); } catch {}
}

function readLastOpenedBookId() {
  try { return localStorage.getItem(LAST_OPENED_BOOK_KEY) || ''; } catch { return ''; }
}

function writeLastOpenedBookId(id) {
  try {
    if (id) localStorage.setItem(LAST_OPENED_BOOK_KEY, String(id));
    else localStorage.removeItem(LAST_OPENED_BOOK_KEY);
  } catch {}
  rememberRecent('book', id);
}

const SHELF_PLANT_SVG = `
  <div class="bs-shelf-decor" aria-hidden="true">
    <svg viewBox="0 0 64 92" width="54" height="78" fill="none">
      <path d="M32 52C32 38 23 28 11 26C14 40 21 50 32 52Z" fill="#4b6b50"/>
      <path d="M32 52C32 36 42 26 54 24C51 39 43 49 32 52Z" fill="#5e8263"/>
      <path d="M32 51C28 34 27 18 33 8C38 19 37 35 32 51Z" fill="#3f5d44"/>
      <path d="M32 52C22 44 12 43 4 47C11 54 21 55 32 52Z" fill="#6d9270"/>
      <path d="M32 52C42 43 52 43 60 47C53 54 43 55 32 52Z" fill="#4e7052"/>
      <path d="M18 52H46L42 84C41.7 86.2 39.8 88 37.6 88H26.4C24.2 88 22.3 86.2 22 84L18 52Z" fill="#b46a4d"/>
      <path d="M16 50C16 48.9 16.9 48 18 48H46C47.1 48 48 48.9 48 50V54C48 55.1 47.1 56 46 56H18C16.9 56 16 55.1 16 54V50Z" fill="#c77a5c"/>
      <path d="M22 56H42L40.5 68C34 65 26 65 23.5 62L22 56Z" fill="#9a563c" opacity="0.35"/>
      <rect x="20" y="88" width="24" height="3" rx="1.5" fill="rgba(0,0,0,0.22)"/>
    </svg>
  </div>
`;

const SHELF_BOOKEND_SVG = `
  <div class="bs-shelf-bookend" aria-hidden="true"></div>
`;

export function createBookshelfController({
  escapeHtml = defaultEscapeHtml,
  attachHeader = () => {},
  confirmDialog = ({ onConfirm }) => onConfirm?.(),
  showToast = () => {},
  syncNav = () => {},
  initMobileToolbar = () => {},
  share = null
} = {}) {
  let screen = null;
  let activeBookId = null;
  let activeBookTab = 'flow'; // 'flow' | 'notes'
  let openNotes = null; // seções de anotações abertas; null = ainda não escolhidas neste livro
  let fieldModes = new Map(); // fieldKey -> 'text' | 'handwriting'
  const fieldHeights = new Map(); // fieldKey -> altura pedida em "Mais espaço" enquanto o livro está aberto
  let statusFilter = 'all';
  let sortBy = 'recent'; // 'recent' | 'status' | 'title' | 'rating' | 'year'
  let groupBy = readShelfPref(BOOKSHELF_GROUP_KEY, GROUP_BY_IDS, 'none');
  let collapsedGroups = new Set(); // `${groupBy}:${groupKey}`
  let isHeroTagEditorOpen = false;
  let heroOpen = false; // a ficha abre recolhida em cada livro
  let viewMode = readShelfPref(BOOKSHELF_VIEW_KEY, ['covers', 'spines', 'cards'], 'covers');
  let woodFinish = readShelfPref(BOOKSHELF_WOOD_KEY, ['oak', 'walnut', 'ebony'], 'walnut');
  let searchQuery = '';
  let saveTimer = null;
  let pendingTextSave = null; // { bookId, mutator }
  let openCardMenuId = null;
  let floatingMenuEl = null;
  let shelfResizeObserver = null;
  let lastShelfWidth = 0;
  const knownText = new WeakMap(); // campo -> último texto igual ao que está salvo
  const knownStrokes = new Map(); // fieldKey -> manuscrito que o quadro aberto conhece
  let drawing = false;
  let sorting = false; // capítulo ou seção sendo arrastado
  let finishedField = null; // data de encerramento da ficha aberta
  let readingPanel = null; // painel "O que já li" da ficha aberta
  let activeFieldPads = new Map(); // fieldKey -> embedded handwriting pad

  const canEdit = book => !share || share.canEdit('book', book.id);
  const isReceived = book => Boolean(share?.isReceived(book.id));
  const badge = book => share?.badge('book', book.id) || '';
  const shareButton = (book, attributes) => share ? `<button type="button" ${attributes} ${share.attributes('book', book.id, book.title)}><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 19a6 6 0 0 1 12 0"/><path d="M18 8v6m-3-3h6"/></svg><span>${attributes.includes('rp-btn-sm') && isReceived(book) ? 'Compartilhado' : share.label(book.id)}</span></button>` : '';
  const historyButton = book => share?.hasHistory('book', book.id) ? `<button type="button" class="bs-card-menu-item" role="menuitem" ${share.historyAttributes('book', book.id, book.title)}>${HISTORY_ICON}<span>Histórico de alterações</span></button>` : '';
  const spineButton = book => canEdit(book) && safeHttpsUrl(book.coverUrl || '') ? `<button type="button" class="bs-card-menu-item" role="menuitem" data-bs-edit-spine="${escapeHtml(book.id)}">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/></svg>
        <span>Personalizar lombada</span>
      </button>` : '';
  const goalButton = book => canEdit(book) && (book.status !== 'read' || readingGoalStatus(book)) ? `<button type="button" class="bs-card-menu-item" role="menuitem" data-bs-goal="${escapeHtml(book.id)}">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h13l-3 4.5L18 13H5"/></svg>
        <span>${readingGoalStatus(book) ? 'Editar meta' : 'Definir meta'}</span>
      </button>` : '';
  const getBooks = () => loadBooksFromStorage();
  const saveBooks = list => {
    try {
      saveBooksToStorage(list);
      return true;
    } catch (err) {
      const isQuota = err?.name === 'QuotaExceededError' || /quota/i.test(String(err?.message || ''));
      showToast(
        isQuota
          ? 'Armazenamento local cheio. Exporte ou reduza traços manuscritos para continuar salvando.'
          : 'Não foi possível salvar as alterações localmente.'
      );
      return false;
    }
  };

  function resetFieldViews() {
    fieldModes.clear();
    fieldHeights.clear();
    openNotes = null;
    heroOpen = false;
  }

  function destroyFieldPad(fieldKey) {
    const pad = activeFieldPads.get(fieldKey);
    if (!pad) return;
    activeFieldPads.delete(fieldKey);
    try { pad.flush(); } catch {}
    try { pad.destroy(); } catch {}
  }

  function destroyHandwritingPad() {
    if (!activeFieldPads.size) return;
    const pads = [...activeFieldPads.values()];
    activeFieldPads.clear();
    for (const pad of pads) {
      try { pad.flush(); } catch {}
      try { pad.destroy(); } catch {}
    }
  }

  function flushBookSave(bookId, updater) {
    const books = getBooks();
    const idx = books.findIndex(b => b.id === bookId);
    if (idx < 0) return false;
    const next = updater(books[idx]);
    books[idx] = { ...next, updatedAt: new Date().toISOString() };
    return saveBooks(books);
  }

  function scheduleSaveStatus(label = 'Salvo automaticamente') {
    const indicator = screen?.querySelector('[data-bs-save-status]');
    if (indicator) indicator.textContent = label;
  }

  function ensureScreen() {
    if (screen) return screen;
    screen = document.createElement('section');
    screen.id = 'bookshelf-screen';
    screen.className = 'sermon-library-screen bookshelf-screen';
    screen.hidden = true;
    screen.setAttribute('aria-labelledby', 'bookshelf-title');
    screen.innerHTML = `
      <div class="sermon-library-shell">
        <header class="library-header">
          <a href="#" class="library-brand" data-bs-close>
            <img src="./assets/teleios-icon.png" alt="" class="library-brand-icon">
            <span class="library-brand-label">Téleios</span>
          </a>
          <div class="library-header-actions"></div>
        </header>
        <main class="sermon-library-main bookshelf-main" data-bs-main></main>
      </div>
    `;
    document.body.append(screen);
    screen.addEventListener('pointerdown', event => { drawing = Boolean(event.target.closest('[data-bs-inline-hw]')); });
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { drawing = false; });
    screen.addEventListener('pointerdown', handleSortStart);
    attachHeader(screen, 'bookshelf-header-nav');
    screen.addEventListener('click', handleScreenClick);
    screen.addEventListener('input', handleScreenInput);
    screen.addEventListener('change', handleScreenChange);
    screen.addEventListener('keydown', handleScreenKeydown);
    screen.addEventListener('contextmenu', handleScreenContextMenu);
    if (typeof ResizeObserver !== 'undefined') {
      shelfResizeObserver = new ResizeObserver(entries => {
        if (!screen || screen.hidden || activeBookId || viewMode === 'cards') return;
        const w = Math.floor(entries[0]?.contentRect?.width || 0);
        if (w > 100 && Math.abs(w - lastShelfWidth) >= 28) {
          lastShelfWidth = w;
          renderShelfGridOnly();
        }
      });
    }
    document.addEventListener('click', event => {
      if (openCardMenuId && !event.target.closest?.('.bs-card-actions') && !event.target.closest?.('.bs-floating-menu')) {
        closeCardMenus();
      }
    });
    document.addEventListener('keydown', event => {
      if (!screen || screen.hidden) return;
      if (openCardMenuId && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        const panel = floatingMenuEl && !floatingMenuEl.hidden
          ? floatingMenuEl
          : screen.querySelector(`[data-bs-card-menu-panel="${CSS.escape(openCardMenuId)}"]`);
        if (panel && !panel.hidden) {
          const items = [...panel.querySelectorAll('[role="menuitem"]')];
          if (items.length) {
            event.preventDefault();
            const cur = items.indexOf(document.activeElement);
            const delta = event.key === 'ArrowDown' ? 1 : -1;
            const next = cur < 0 ? 0 : (cur + delta + items.length) % items.length;
            items[next].focus();
            return;
          }
        }
      }
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
        if (openCardMenuId) {
          event.preventDefault();
          closeCardMenus(true);
          return;
        }
        if (screen.querySelector('.brand-nav-menu:not([hidden])')) return;
        if (activeBookId) {
          flushPendingTextSave();
          destroyHandwritingPad();
          resetFieldViews();
          activeBookId = null;
          activeBookTab = 'flow';
          render();
        } else {
          close();
        }
      }
    });
    return screen;
  }

  function handleScreenInput(event) {
    const shelfSearch = event.target.closest('[data-bs-shelf-search]');
    if (shelfSearch) {
      searchQuery = shelfSearch.value || '';
      renderShelfGridOnly();
      return;
    }

    if (!activeBookId) return;

    const noteInput = event.target.closest('[data-bs-note-general], [data-bs-note-title], [data-bs-note-text]');
    if (noteInput) {
      const { bsNoteTitle, bsNoteText } = noteInput.dataset, value = noteInput.value;
      if (bsNoteTitle === undefined) updateFieldModeDots(bsNoteText ? `note:${bsNoteText}` : 'general', Boolean(value.trim()), null);
      debouncedSummaryUpdate(book => {
        const section = book.noteSections.find(item => item.id === (bsNoteTitle || bsNoteText));
        if (bsNoteTitle) { if (section) section.title = value; }
        else if (bsNoteText) { if (section) section.text = value; }
        else book.typedNotes = value;
        return book;
      });
      return;
    }

    const themeInput = event.target.closest('[data-bs-flow-theme]');
    if (themeInput) {
      updateFieldModeDots('theme', Boolean(themeInput.value.trim()), null);
      debouncedSummaryUpdate(book => {
        book.summary.theme = themeInput.value;
        return book;
      });
      return;
    }

    const thesisInput = event.target.closest('[data-bs-flow-thesis]');
    if (thesisInput) {
      updateFieldModeDots('thesis', Boolean(thesisInput.value.trim()), null);
      debouncedSummaryUpdate(book => {
        book.summary.thesis = thesisInput.value;
        return book;
      });
      return;
    }

    const chTitleInput = event.target.closest('[data-bs-ch-title]');
    if (chTitleInput) {
      const chId = chTitleInput.dataset.bsChTitle;
      debouncedSummaryUpdate(book => {
        const ch = book.summary.chapters.find(c => c.id === chId);
        if (ch) ch.title = chTitleInput.value;
        return book;
      });
      return;
    }

    const chArgInput = event.target.closest('[data-bs-ch-arg]');
    if (chArgInput) {
      const chId = chArgInput.dataset.bsChArg;
      updateFieldModeDots(`ch:${chId}`, Boolean(chArgInput.value.trim()), null);
      debouncedSummaryUpdate(book => {
        const ch = book.summary.chapters.find(c => c.id === chId);
        if (ch) ch.argument = chArgInput.value;
        return book;
      });
      return;
    }

    const secNameInput = event.target.closest('[data-bs-sec-name]');
    if (secNameInput) {
      const { chId, secId } = secNameInput.dataset;
      debouncedSummaryUpdate(book => {
        const ch = book.summary.chapters.find(c => c.id === chId);
        const sec = ch?.sections.find(s => s.id === secId);
        if (sec) sec.name = secNameInput.value;
        return book;
      });
      return;
    }

    const secArgInput = event.target.closest('[data-bs-sec-arg]');
    if (secArgInput) {
      const { chId, secId } = secArgInput.dataset;
      updateFieldModeDots(`sec:${chId}:${secId}`, Boolean(secArgInput.value.trim()), null);
      debouncedSummaryUpdate(book => {
        const ch = book.summary.chapters.find(c => c.id === chId);
        const sec = ch?.sections.find(s => s.id === secId);
        if (sec) sec.argument = secArgInput.value;
        return book;
      });
      return;
    }
  }

  const summaryInputs = () => screen ? [...screen.querySelectorAll('[data-bs-flow-theme], [data-bs-flow-thesis], [data-bs-ch-title], [data-bs-ch-arg], [data-bs-sec-name], [data-bs-sec-arg], [data-bs-note-general], [data-bs-note-title], [data-bs-note-text]')] : [];

  function flushPendingTextSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!pendingTextSave) return true;
    const { bookId, mutators } = pendingTextSave;
    pendingTextSave = null;
    for (const input of summaryInputs()) knownText.set(input, input.value);
    const ok = flushBookSave(bookId, book => {
      let copy = { ...book, summary: normalizeSummary(book.summary) };
      for (const fn of mutators) copy = fn(copy);
      return copy;
    });
    scheduleSaveStatus(ok ? 'Salvo' : 'Erro ao salvar');
    return ok;
  }

  function debouncedSummaryUpdate(mutator) {
    if (!activeBookId) return;
    const bookId = activeBookId;
    if (pendingTextSave && pendingTextSave.bookId !== bookId) {
      flushPendingTextSave();
    }
    if (!pendingTextSave) {
      pendingTextSave = { bookId, mutators: [] };
    }
    pendingTextSave.mutators.push(mutator);
    scheduleSaveStatus('Salvando...');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      flushPendingTextSave();
    }, 280);
  }

  function closeCardMenus(restoreFocus = false) {
    if (!screen) {
      openCardMenuId = null;
      return;
    }
    const prevId = openCardMenuId;
    openCardMenuId = null;
    if (floatingMenuEl) {
      floatingMenuEl.remove();
      floatingMenuEl = null;
    }
    screen.querySelectorAll('.bs-card.is-menu-open').forEach(el => el.classList.remove('is-menu-open'));
    screen.querySelectorAll('.bs-bookcase.has-context-menu').forEach(el => el.classList.remove('has-context-menu'));
    screen.querySelectorAll('[data-bs-card-menu]').forEach(btn => btn.setAttribute('aria-expanded', 'false'));
    screen.querySelectorAll('[data-bs-card-menu-panel]').forEach(panel => { panel.hidden = true; });
    if (restoreFocus && prevId) {
      screen.querySelector(`[data-bs-card-menu="${CSS.escape(prevId)}"], [data-bs-open-book="${CSS.escape(prevId)}"]`)?.focus();
    }
  }

  function openFloatingBookMenu(bookId, x, y) {
    const book = getBooks().find(b => b.id === bookId);
    if (!book || !screen) return;
    closeCardMenus();
    openCardMenuId = bookId;
    screen.querySelector('.bs-bookcase')?.classList.add('has-context-menu');
    const menu = document.createElement('div');
    menu.className = 'bs-card-menu bs-floating-menu';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = `
      <div class="bs-floating-menu-head">${escapeHtml(book.title)}</div>
      <button type="button" class="bs-card-menu-item" role="menuitem" data-bs-open-book="${escapeHtml(book.id)}">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
        <span>Abrir resumo</span>
      </button>
      ${canEdit(book) ? `<button type="button" class="bs-card-menu-item" role="menuitem" data-bs-edit-book="${escapeHtml(book.id)}">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
        <span>Editar dados</span>
      </button>` : ''}
      ${goalButton(book)}
      ${spineButton(book)}
      ${shareButton(book, 'class="bs-card-menu-item" role="menuitem"')}${historyButton(book)}
      ${isReceived(book) ? '' : `<button type="button" class="bs-card-menu-item is-danger" role="menuitem" data-bs-delete-book="${escapeHtml(book.id)}">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>
        <span>Excluir livro</span>
      </button>`}
    `;
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    screen.append(menu);
    floatingMenuEl = menu;
    const rect = menu.getBoundingClientRect();
    const clampedX = Math.max(10, Math.min(window.innerWidth - rect.width - 10, x));
    const clampedY = Math.max(10, Math.min(window.innerHeight - rect.height - 10, y));
    menu.style.left = `${clampedX}px`;
    menu.style.top = `${clampedY}px`;
  }

  function handleScreenContextMenu(event) {
    if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const bookTrigger = event.target.closest?.('.bs-spine-btn, .bs-front-book-btn, .bs-card');
    if (!bookTrigger) return;
    const bookId = bookTrigger.dataset.bsOpenBook
      || bookTrigger.querySelector?.('[data-bs-card-menu]')?.dataset.bsCardMenu
      || bookTrigger.querySelector?.('[data-bs-open-book]')?.dataset.bsOpenBook;
    if (!bookId) return;
    event.preventDefault();
    openFloatingBookMenu(bookId, event.clientX, event.clientY);
  }

  function commitHeroTagInput() {
    if (!activeBookId || !screen) return false;
    const input = screen.querySelector('[data-bs-hero-tag-input]');
    if (!input) return false;
    const raw = input.value.trim();
    if (!raw) return false;
    const incoming = normalizeTags(raw);
    if (!incoming.length) return false;
    flushPendingTextSave();
    const ok = flushBookSave(activeBookId, current => ({
      ...current,
      tags: normalizeTags([...(current.tags || []), ...incoming])
    }));
    if (ok) {
      input.value = '';
      isHeroTagEditorOpen = true;
      render();
      requestAnimationFrame(() => {
        screen?.querySelector('[data-bs-hero-tag-input]')?.focus();
      });
    }
    return ok;
  }

  function handleScreenKeydown(event) {
    const grip = event.target.closest?.('[data-bs-grip]'), step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (grip && step && !sorting) {
      event.preventDefault();
      moveWithKeyboard(grip, step);
      return;
    }
    const heroTagInput = event.target.closest?.('[data-bs-hero-tag-input]');
    if (heroTagInput) {
      if (event.key === 'Enter' || event.key === ',') {
        event.preventDefault();
        commitHeroTagInput();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        isHeroTagEditorOpen = false;
        render();
      }
    }
  }

  const showsReading = (book, status = book.status) => READING_STATUSES.includes(status) && (canEdit(book) || Boolean(describeReading(book)));

  function showReadingPanel(status) {
    const host = screen?.querySelector('[data-bs-reading-host]'), book = getBooks().find(item => item.id === activeBookId);
    if (host && book) host.hidden = !showsReading(book, status);
  }

  function mountReadingPanel(book) {
    const host = screen.querySelector('[data-bs-reading-host]');
    if (!host) return;
    const bookId = book.id;
    readingPanel = createReadingRanges({
      value: readingValues(book),
      escapeHtml,
      readOnly: !canEdit(book),
      onChange: changed => {
        flushPendingTextSave();
        const before = getBooks().find(item => item.id === bookId) || {};
        const ok = flushBookSave(bookId, current => ({ ...current, ...changed }));
        // O mesmo "plim" dos planos: só quando entra capítulo ou página, não ao desmarcar.
        const added = name => countSelection(changed[name] || '') > countSelection(changed[name] || '', before[name] || '');
        if (ok && (added('readChapters') || added('readPages'))) playChapterChime();
        scheduleSaveStatus(ok ? 'Salvo' : 'Erro ao salvar');
        const current = getBooks().find(item => item.id === bookId);
        if ('pages' in changed) updateHeroMeta(current);
        renderGoalPanel(current);
      }
    });
    wakeChimeOn(readingPanel.element, '[data-reading-tile], [data-reading-name], [data-reading-add]');
    host.append(readingPanel.element);
  }

  function renderGoalPanel(book) {
    const host = screen?.querySelector('[data-bs-goal-host]');
    if (!host || !book) return;
    const focused = host.contains(document.activeElement);
    host.innerHTML = goalPanelMarkup(book, { escapeHtml, canEdit: canEdit(book) });
    // Sem meta, só o botão, ao lado das tags; com meta, o andamento ocupa uma linha própria.
    const hasGoal = Boolean(readingGoalStatus(book));
    host.className = hasGoal ? 'bs-hero-goal' : 'bs-hero-field is-goal';
    if (hasGoal) screen.querySelector('.bs-hero-fields').after(host);
    else screen.querySelector('.bs-hero-fields').append(host);
    host.hidden = !host.innerHTML;
    if (focused) host.querySelector('button')?.focus({ preventScroll: true });
  }

  function editGoal(book, onSaved = () => {}) {
    openGoalDialog({
      book,
      escapeHtml,
      onSave: ({ readingGoal, ...totals }) => {
        flushPendingTextSave();
        if (!flushBookSave(book.id, current => ({ ...current, ...totals, readingGoal: readingGoal || undefined }))) return false;
        const saved = getBooks().find(item => item.id === book.id);
        if (activeBookId === book.id) {
          renderGoalPanel(saved);
          readingPanel?.set(readingValues(saved));
          updateHeroMeta(saved);
          scheduleSaveStatus('Salvo');
        } else renderShelfGridOnly();
        showToast(readingGoal ? 'Meta de leitura salva.' : 'Meta de leitura removida.');
        onSaved();
        return true;
      }
    });
  }

  function mountFinishedField(book) {
    const host = screen.querySelector('[data-bs-hero-finished]'), bookId = book.id;
    finishedField = host && bindFinishedField(host, finishedAt => {
      if (!canEdit(book)) return;
      flushPendingTextSave();
      const ok = flushBookSave(bookId, current => ({ ...current, finishedAt }));
      scheduleSaveStatus(ok ? 'Salvo' : 'Erro ao salvar');
    });
  }

  function heroSummary(book) {
    const tags = normalizeTags(book.tags).length, rating = Number(book.rating) || 0;
    return [rating && `${rating} ★`, READING_STATUSES.includes(book.status) && describeReading(book), describeGoal(book), tags && `${tags} ${tags === 1 ? 'tag' : 'tags'}`].filter(Boolean).join(' · ');
  }
  const heroMetaText = book => [
    book.year, book.publisher, book.pages ? `${book.pages} págs.` : '', book.isbn ? `ISBN ${book.isbn}` : ''
  ].filter(Boolean).join(' · ');
  function updateHeroMeta(book) {
    const meta = screen?.querySelector('[data-bs-hero-meta]');
    if (book && meta) meta.textContent = heroMetaText(book);
  }

  // Mudar a ordem: arrastando pela alça, ou com as setas do teclado nela.
  const outlineOrder = () => [...screen.querySelectorAll('[data-bs-main] [data-ch-card]')].map(card => ({ id: card.dataset.chCard, sections: [...card.querySelectorAll('[data-sec-row]')].map(row => row.dataset.secRow) }));
  function saveOutlineOrder(order) {
    const book = getBooks().find(item => item.id === activeBookId);
    if (!book) return;
    // Seção em outro capítulo: o modo e a altura do campo vão junto.
    const owner = new Map(book.summary.chapters.flatMap(ch => ch.sections.map(sec => [sec.id, ch.id])));
    destroyHandwritingPad();
    for (const { id, sections } of order) for (const secId of sections) {
      if (owner.get(secId) === id) continue;
      for (const views of [fieldModes, fieldHeights]) {
        const old = `sec:${owner.get(secId)}:${secId}`;
        if (views.has(old)) { views.set(`sec:${id}:${secId}`, views.get(old)); views.delete(old); }
      }
    }
    const ok = flushBookSave(activeBookId, current => ({ ...current, summary: applyOutlineOrder(normalizeSummary(current.summary), order) }));
    render();
    scheduleSaveStatus(ok ? 'Ordem salva' : 'Erro ao salvar');
  }
  const noteOrder = () => [...screen.querySelectorAll('[data-bs-main] [data-note-card]')].map(card => card.dataset.noteCard);
  function saveNoteOrder(order) {
    destroyHandwritingPad();
    const ok = flushBookSave(activeBookId, current => ({ ...current, noteSections: applyNoteOrder(current.noteSections, order) }));
    renderNotes();
    scheduleSaveStatus(ok ? 'Ordem salva' : 'Erro ao salvar');
  }
  const gripSelector = grip => grip.dataset.bsGrip === 'note' ? `[data-note-card="${CSS.escape(grip.closest('[data-note-card]').dataset.noteCard)}"] [data-bs-grip]` : grip.dataset.bsGrip === 'chapter' ? `[data-ch-card="${CSS.escape(grip.closest('[data-ch-card]').dataset.chCard)}"] > .bs-chapter-card-head [data-bs-grip]` : `[data-sec-row="${CSS.escape(grip.closest('[data-sec-row]').dataset.secRow)}"] [data-bs-grip]`;

  function handleSortStart(event) {
    const grip = event.target.closest('[data-bs-grip]');
    if (!grip || event.button || sorting) return;
    event.preventDefault();
    grip.focus({ preventScroll: true });
    flushPendingTextSave();
    sorting = true;
    const stage = screen.querySelector('.bs-chapters-list'), isNote = grip.dataset.bsGrip === 'note', isChapter = isNote || grip.dataset.bsGrip === 'chapter', selector = gripSelector(grip), itemSelector = isNote ? '[data-note-card]' : isChapter ? '[data-ch-card]' : '[data-sec-row]';
    startSort({
      event,
      item: grip.closest(itemSelector),
      stage,
      stageClass: isChapter ? '' : 'is-sorting-sections',
      lists: isChapter ? [stage] : [...stage.querySelectorAll('.bs-sections-list')],
      zone: list => isChapter ? list : list.closest('[data-ch-card]'),
      scroller: screen,
      ghostHost: screen,
      onEnd: (moved, top) => {
        sorting = false;
        if (moved && isNote) saveNoteOrder(noteOrder());
        else if (moved) saveOutlineOrder(outlineOrder());
        const next = screen.querySelector(selector), item = next?.closest(itemSelector);
        if (!item || top === null) return;
        screen.scrollTop += item.getBoundingClientRect().top - top;
        next.focus({ preventScroll: true });
        if (moved) item.classList.add('is-just-moved');
      }
    });
  }

  function moveWithKeyboard(grip, step) {
    const selector = gripSelector(grip), order = grip.dataset.bsGrip === 'note' ? noteOrder() : outlineOrder();
    if (grip.dataset.bsGrip === 'note') {
      const from = order.indexOf(grip.closest('[data-note-card]').dataset.noteCard), to = from + step;
      if (!order[to]) return;
      order.splice(to, 0, ...order.splice(from, 1));
    } else if (grip.dataset.bsGrip === 'chapter') {
      const from = order.findIndex(item => item.id === grip.closest('[data-ch-card]').dataset.chCard), to = from + step;
      if (!order[to]) return;
      order.splice(to, 0, ...order.splice(from, 1));
    } else {
      const secId = grip.closest('[data-sec-row]').dataset.secRow, from = order.findIndex(item => item.sections.includes(secId));
      const at = order[from].sections.indexOf(secId), inside = order[from].sections[at + step] !== undefined, to = inside ? from : from + step;
      if (!order[to]) return;
      order[from].sections.splice(at, 1);
      order[to].sections.splice(inside ? at + step : step > 0 ? 0 : order[to].sections.length, 0, secId);
    }
    flushPendingTextSave();
    if (grip.dataset.bsGrip === 'note') saveNoteOrder(order);
    else saveOutlineOrder(order);
    const next = screen.querySelector(selector);
    next?.focus({ preventScroll: true });
    next?.scrollIntoView({ block: 'nearest' });
  }

  function handleScreenChange(event) {
    const groupSelect = event.target.closest('[data-bs-group]');
    if (groupSelect) {
      closeCardMenus();
      const next = groupSelect.value || 'none';
      if (GROUP_BY_IDS.includes(next)) {
        groupBy = next;
        writeShelfPref(BOOKSHELF_GROUP_KEY, groupBy);
        renderShelfGridOnly();
      }
      return;
    }

    const sortSelect = event.target.closest('[data-bs-sort]');
    if (sortSelect) {
      closeCardMenus();
      sortBy = sortSelect.value || 'recent';
      renderShelfGridOnly();
      return;
    }

    const statusSelect = event.target.closest('[data-bs-quick-status]');
    if (statusSelect && activeBookId) {
      flushPendingTextSave();
      const nextStatus = statusSelect.value;
      const ok = flushBookSave(activeBookId, book => ({ ...book, status: nextStatus }));
      if (ok && nextStatus === 'read') playChapterChime();
      scheduleSaveStatus(ok ? 'Salvo' : 'Erro ao salvar');
      if (ok) showToast(`Status alterado para ${STATUS_LABEL[nextStatus] || nextStatus}.`);
      showReadingPanel(nextStatus);
      renderGoalPanel(getBooks().find(item => item.id === activeBookId));
      return;
    }
  }

  function handleScreenClick(event) {
    const closeLink = event.target.closest('[data-bs-close]');
    if (closeLink) {
      event.preventDefault();
      close();
      return;
    }

    const viewBtn = event.target.closest('[data-bs-view]');
    if (viewBtn) {
      closeCardMenus();
      const next = viewBtn.dataset.bsView;
      if (['spines', 'covers', 'cards'].includes(next) && next !== viewMode) {
        viewMode = next;
        writeShelfPref(BOOKSHELF_VIEW_KEY, viewMode);
        render();
      }
      return;
    }

    const woodBtn = event.target.closest('[data-bs-wood]');
    if (woodBtn) {
      const next = woodBtn.dataset.bsWood;
      if (['oak', 'walnut', 'ebony'].includes(next) && next !== woodFinish) {
        woodFinish = next;
        writeShelfPref(BOOKSHELF_WOOD_KEY, woodFinish);
        const bookcase = screen.querySelector('.bs-bookcase');
        if (bookcase) bookcase.dataset.wood = woodFinish;
        screen.querySelectorAll('[data-bs-wood]').forEach(btn => {
          const active = btn.dataset.bsWood === woodFinish;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      }
      return;
    }

    const shelfMoreBtn = event.target.closest('[data-bs-shelf-menu]');
    if (shelfMoreBtn) {
      event.stopPropagation();
      const bookId = shelfMoreBtn.dataset.bsShelfMenu;
      if (openCardMenuId === bookId && floatingMenuEl) {
        closeCardMenus();
        return;
      }
      const rect = shelfMoreBtn.getBoundingClientRect();
      openFloatingBookMenu(bookId, rect.right - 170, rect.bottom + 6);
      return;
    }

    const menuBtn = event.target.closest('[data-bs-card-menu]');
    if (menuBtn) {
      event.stopPropagation();
      const targetId = menuBtn.dataset.bsCardMenu;
      const wasOpen = openCardMenuId === targetId;
      closeCardMenus();
      if (!wasOpen) {
        openCardMenuId = targetId;
        const card = menuBtn.closest('.bs-card');
        const panel = card?.querySelector(`[data-bs-card-menu-panel="${CSS.escape(targetId)}"]`);
        if (card && panel) {
          card.classList.add('is-menu-open');
          menuBtn.setAttribute('aria-expanded', 'true');
          panel.hidden = false;
        }
      }
      return;
    }

    if (event.target.closest('[data-bs-manage-tags]')) {
      manageTags();
      return;
    }

    const addBtn = event.target.closest('[data-bs-add]');
    if (addBtn) {
      closeCardMenus();
      openBookDialog(null, addBtn.classList.contains('bs-add-slot') ? shelfDefaults(addBtn.dataset.bsAddGroup) : null);
      return;
    }

    const filterBtn = event.target.closest('[data-bs-filter]');
    if (filterBtn) {
      closeCardMenus();
      statusFilter = filterBtn.dataset.bsFilter;
      render();
      return;
    }

    const groupToggleBtn = event.target.closest('[data-bs-group-toggle]');
    if (groupToggleBtn) {
      const groupId = groupToggleBtn.dataset.bsGroupToggle;
      if (groupId) {
        if (collapsedGroups.has(groupId)) collapsedGroups.delete(groupId);
        else collapsedGroups.add(groupId);
        const section = groupToggleBtn.closest('.bs-shelf-group, .bs-list-group');
        const body = section?.querySelector('[data-bs-group-body]');
        const isCollapsed = collapsedGroups.has(groupId);
        groupToggleBtn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
        section?.classList.toggle('is-collapsed', isCollapsed);
        if (body) body.hidden = isCollapsed;
        if (!isCollapsed && body) { fitAddSlots(body); hydrateSpineCoverColors(body); }
      }
      return;
    }

    const heroToggle = event.target.closest('[data-bs-hero-toggle]');
    if (heroToggle && activeBookId) {
      const book = getBooks().find(item => item.id === activeBookId);
      heroOpen = !heroOpen;
      heroToggle.setAttribute('aria-expanded', String(heroOpen));
      if (book) heroToggle.querySelector('span').textContent = heroSummary(book);
      heroToggle.closest('.bs-hero').classList.toggle('is-collapsed', !heroOpen);
      return;
    }

    const heroTagToggleBtn = event.target.closest('[data-bs-hero-tag-toggle]');
    if (heroTagToggleBtn && activeBookId) {
      isHeroTagEditorOpen = !isHeroTagEditorOpen;
      render();
      if (isHeroTagEditorOpen) {
        requestAnimationFrame(() => screen?.querySelector('[data-bs-hero-tag-input]')?.focus());
      }
      return;
    }

    const heroTagCommitBtn = event.target.closest('[data-bs-hero-tag-submit]');
    if (heroTagCommitBtn && activeBookId) {
      commitHeroTagInput();
      return;
    }

    const heroTagRemoveBtn = event.target.closest('[data-bs-hero-tag-remove]');
    if (heroTagRemoveBtn && activeBookId) {
      const tagToRemove = String(heroTagRemoveBtn.dataset.bsHeroTagRemove || '').toLowerCase();
      flushPendingTextSave();
      const ok = flushBookSave(activeBookId, current => ({
        ...current,
        tags: normalizeTags(current.tags).filter(t => t.toLowerCase() !== tagToRemove)
      }));
      if (ok) render();
      return;
    }

    const jumpTagBtn = event.target.closest('[data-bs-jump-tag]');
    if (jumpTagBtn) {
      const targetTag = String(jumpTagBtn.dataset.bsJumpTag || '').trim();
      closeCardMenus();
      flushPendingTextSave();
      destroyHandwritingPad();
      resetFieldViews();
      isHeroTagEditorOpen = false;
      activeBookId = null;
      activeBookTab = 'flow';
      groupBy = 'tags';
      statusFilter = 'all';
      writeShelfPref(BOOKSHELF_GROUP_KEY, groupBy);
      const groupId = `${groupBy}:tag:${targetTag.toLowerCase()}`;
      collapsedGroups.delete(groupId);
      render();
      requestAnimationFrame(() => {
        screen?.querySelector(`[data-bs-group-section="${CSS.escape(`tag:${targetTag.toLowerCase()}`)}"]`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      return;
    }

    const openBookBtn = event.target.closest('[data-bs-open-book]');
    if (openBookBtn) {
      closeCardMenus();
      destroyHandwritingPad();
      resetFieldViews();
      isHeroTagEditorOpen = false;
      activeBookId = openBookBtn.dataset.bsOpenBook;
      writeLastOpenedBookId(activeBookId);
      activeBookTab = 'flow';
      render();
      return;
    }

    const backBtn = event.target.closest('[data-bs-back]');
    if (backBtn) {
      closeCardMenus();
      flushPendingTextSave();
      destroyHandwritingPad();
      resetFieldViews();
      isHeroTagEditorOpen = false;
      activeBookId = null;
      activeBookTab = 'flow';
      render();
      return;
    }

    const editBtn = event.target.closest('[data-bs-edit-book]');
    if (editBtn) {
      closeCardMenus();
      flushPendingTextSave();
      const book = getBooks().find(b => b.id === editBtn.dataset.bsEditBook);
      if (book) openBookDialog(book);
      return;
    }

    const goalBtn = event.target.closest('[data-bs-goal]');
    if (goalBtn) {
      closeCardMenus();
      const book = getBooks().find(b => b.id === goalBtn.dataset.bsGoal);
      if (book) editGoal(book);
      return;
    }

    const spineBtn = event.target.closest('[data-bs-edit-spine]');
    if (spineBtn) {
      closeCardMenus();
      const book = getBooks().find(b => b.id === spineBtn.dataset.bsEditSpine);
      if (book) editSpine(book);
      return;
    }

    const deleteBtn = event.target.closest('[data-bs-delete-book]');
    if (deleteBtn) {
      closeCardMenus();
      const book = getBooks().find(b => b.id === deleteBtn.dataset.bsDeleteBook);
      if (!book) return;
      confirmDialog({
        title: `Excluir “${book.title}”?`,
        message: 'Os dados do livro, o fluxo de resumo e as anotações serão removidos da estante.',
        confirmLabel: 'Excluir livro',
        onConfirm: () => {
          if (activeBookId === book.id) {
            clearTimeout(saveTimer);
            pendingTextSave = null;
            destroyHandwritingPad();
            resetFieldViews();
          }
          saveBooks(getBooks().filter(b => b.id !== book.id));
          if (activeBookId === book.id) activeBookId = null;
          render();
          showToast(`“${book.title}” removido da estante.`);
        }
      });
      return;
    }

    const ratingBtn = event.target.closest('[data-bs-quick-rating]');
    if (ratingBtn && activeBookId) {
      flushPendingTextSave();
      const clicked = Math.min(5, Math.max(1, Number(ratingBtn.dataset.bsQuickRating) || 0));
      const book = getBooks().find(b => b.id === activeBookId);
      if (!book) return;
      const nextRating = Number(book.rating) === clicked ? 0 : clicked;
      const ok = flushBookSave(activeBookId, current => ({ ...current, rating: nextRating }));
      if (ok) {
        const starGroup = screen?.querySelector('[data-bs-rating-group]');
        if (starGroup) {
          starGroup.querySelectorAll('[data-bs-quick-rating]').forEach(btn => {
            const val = Number(btn.dataset.bsQuickRating);
            const active = val <= nextRating;
            btn.classList.toggle('is-filled', active);
            btn.setAttribute('aria-pressed', val === nextRating ? 'true' : 'false');
          });
        }
        showToast(nextRating ? `Avaliação: ${nextRating} ${nextRating === 1 ? 'estrela' : 'estrelas'}.` : 'Avaliação removida.');
      }
      return;
    }

    const tabBtn = event.target.closest('[data-bs-tab]');
    if (tabBtn && activeBookId) {
      flushPendingTextSave();
      const nextTab = tabBtn.dataset.bsTab === 'notes' ? 'notes' : 'flow';
      if (nextTab !== activeBookTab) {
        destroyHandwritingPad();
        activeBookTab = nextTab;
        render();
      }
      return;
    }

    const fieldModeBtn = event.target.closest('[data-bs-field-mode]');
    if (fieldModeBtn && activeBookId) {
      flushPendingTextSave();
      const fieldKey = fieldModeBtn.dataset.fieldKey || '';
      const nextMode = fieldModeBtn.dataset.bsFieldMode === 'handwriting' ? 'handwriting' : 'text';
      if (!fieldKey) return;
      const currentMode = fieldModes.get(fieldKey) || 'text';
      if (currentMode === nextMode) return;
      destroyFieldPad(fieldKey);
      fieldModes.set(fieldKey, nextMode);
      if (isNoteField(fieldKey)) try { localStorage.setItem(NOTES_MODE_KEY, nextMode); } catch {}
      const book = getBooks().find(b => b.id === activeBookId);
      if (book) swapFlowFieldBody(book, fieldKey, nextMode);
      return;
    }

    const noteToggle = event.target.closest('[data-bs-note-toggle]');
    if (noteToggle && activeBookId) {
      const id = noteToggle.dataset.bsNoteToggle, wasOpen = openNotes.has(id);
      if (wasOpen) openNotes.delete(id); else openNotes.add(id);
      flushPendingTextSave();
      renderNotes();
      screen.querySelector(`[data-note-card="${CSS.escape(id)}"] [data-bs-note-toggle]`)?.focus({ preventScroll: true });
      return;
    }

    const addNoteBtn = event.target.closest('[data-bs-add-note]');
    if (addNoteBtn && activeBookId) {
      flushPendingTextSave();
      const kind = addNoteBtn.dataset.bsAddNote, book = getBooks().find(item => item.id === activeBookId);
      if (!book) return;
      const title = kind === 'chapter' ? nextChapterTitle(book) : kind === 'today' ? todayTitle() : '';
      // Um dia tem uma seção só: tocar em Hoje de novo volta para ela.
      let id = kind === 'today' ? book.noteSections.find(section => section.title.trim() === title)?.id : '';
      const isNew = !id;
      if (isNew) {
        id = makeId('note');
        if (!flushBookSave(activeBookId, current => ({ ...current, noteSections: [...current.noteSections, { id, title, text: '', createdAt: new Date().toISOString() }] }))) return;
      }
      openNotes.add(id);
      renderNotes();
      const card = screen.querySelector(`[data-note-card="${CSS.escape(id)}"]`), field = card?.querySelector(title ? 'textarea' : '[data-bs-note-title]');
      card?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      field?.focus({ preventScroll: true });
      if (isNew) card?.classList.add('is-just-moved');
      return;
    }

    const delNoteBtn = event.target.closest('[data-bs-del-note]');
    if (delNoteBtn && activeBookId) {
      flushPendingTextSave();
      destroyHandwritingPad();
      const id = delNoteBtn.dataset.bsDelNote, bookId = activeBookId;
      const remove = () => {
        flushPendingTextSave();
        destroyHandwritingPad();
        flushBookSave(bookId, current => ({ ...current, noteSections: current.noteSections.filter(section => section.id !== id) }));
        openNotes?.delete(id);
        renderNotes();
      };
      const section = getBooks().find(item => item.id === bookId)?.noteSections.find(item => item.id === id);
      renderNotes();
      if (!noteHasContent(section)) { remove(); return; }
      confirmDialog({
        title: `Excluir a seção “${noteHeadline(section).title}”?`,
        message: 'O que foi digitado e escrito à mão nesta seção será excluído.',
        confirmLabel: 'Excluir seção',
        onConfirm: remove
      });
      return;
    }

    const addChBtn = event.target.closest('[data-bs-add-chapter]');
    if (addChBtn && activeBookId) {
      flushPendingTextSave();
      flushBookSave(activeBookId, book => {
        const s = normalizeSummary(book.summary);
        const nextNum = s.chapters.length + 1;
        s.chapters.push({
          id: makeId('ch'),
          title: `Capítulo ${nextNum}`,
          argument: '',
          sections: [{ id: makeId('sec'), name: '', argument: '' }]
        });
        return { ...book, summary: s };
      });
      render();
      const newInputs = screen.querySelectorAll('[data-bs-ch-title]');
      const target = newInputs[newInputs.length - 1];
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target?.focus();
      target?.select?.();
      return;
    }

    const delChBtn = event.target.closest('[data-bs-del-chapter]');
    if (delChBtn && activeBookId) {
      const chId = delChBtn.dataset.bsDelChapter;
      confirmDialog({
        title: 'Remover este capítulo do resumo?',
        message: 'O argumento central e as seções deste capítulo serão excluídos.',
        confirmLabel: 'Remover',
        onConfirm: () => {
          flushPendingTextSave();
          flushBookSave(activeBookId, book => {
            const s = normalizeSummary(book.summary);
            s.chapters = s.chapters.filter(c => c.id !== chId);
            return { ...book, summary: s };
          });
          render();
        }
      });
      return;
    }

    const addSecBtn = event.target.closest('[data-bs-add-section]');
    if (addSecBtn && activeBookId) {
      flushPendingTextSave();
      const chId = addSecBtn.dataset.bsAddSection;
      flushBookSave(activeBookId, book => {
        const s = normalizeSummary(book.summary);
        const ch = s.chapters.find(c => c.id === chId);
        if (ch) ch.sections.push({ id: makeId('sec'), name: '', argument: '' });
        return { ...book, summary: s };
      });
      render();
      const chCard = screen.querySelector(`[data-ch-card="${CSS.escape(chId)}"]`);
      const inputs = chCard?.querySelectorAll('[data-bs-sec-name]');
      const target = inputs?.[inputs.length - 1];
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target?.focus();
      return;
    }

    const delSecBtn = event.target.closest('[data-bs-del-section]');
    if (delSecBtn && activeBookId) {
      flushPendingTextSave();
      const { chId, secId } = delSecBtn.dataset;
      flushBookSave(activeBookId, book => {
        const s = normalizeSummary(book.summary);
        const ch = s.chapters.find(c => c.id === chId);
        if (ch) ch.sections = ch.sections.filter(sec => sec.id !== secId);
        return { ...book, summary: s };
      });
      render();
      return;
    }
  }

  function buildFilteredBooks() {
    const q = searchQuery.trim().toLowerCase();
    return getBooks()
      .filter(b => statusFilter === 'all' || b.status === statusFilter)
      .filter(b => {
        if (!q) return true;
        const tagsStr = Array.isArray(b.tags) ? b.tags.join(' ') : '';
        return `${b.title || ''} ${b.author || ''} ${b.publisher || ''} ${tagsStr}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (sortBy === 'status') {
          const goalOf = book => {
            const goal = readingGoalStatus(book);
            return goal && goal.state !== 'done' && book.status !== 'read' ? goal : null;
          };
          const rankOf = book => {
            if (goalOf(book)) return 0;
            if (book.status === 'reading') return 1;
            if (book.status === 'partial') return 2;
            if (book.status === 'read') return 3;
            return 4;
          };
          const rankDiff = rankOf(a) - rankOf(b);
          if (rankDiff !== 0) return rankDiff;
          if (rankOf(a) === 0) {
            const deadlineDiff = String(goalOf(a).goal.deadline || '').localeCompare(String(goalOf(b).goal.deadline || ''));
            if (deadlineDiff !== 0) return deadlineDiff;
          }
        }
        if (sortBy === 'title') {
          return String(a.title || '').localeCompare(String(b.title || ''), 'pt-BR');
        }
        if (sortBy === 'rating') {
          const diff = (Number(b.rating) || 0) - (Number(a.rating) || 0);
          if (diff !== 0) return diff;
        }
        if (sortBy === 'year') {
          const diff = (Number(b.year) || 0) - (Number(a.year) || 0);
          if (diff !== 0) return diff;
        }
        const aDate = buildDateSortKey(a.finishedAt || a.updatedAt || a.createdAt || '');
        const bDate = buildDateSortKey(b.finishedAt || b.updatedAt || b.createdAt || '');
        return String(bDate).localeCompare(String(aDate));
      });
  }

  function groupBooks(booksList, criterion) {
    if (!criterion || criterion === 'none') return [];
    const buckets = new Map();
    const pushTo = (key, meta, book) => {
      let entry = buckets.get(key);
      if (!entry) {
        entry = { key, ...meta, books: [] };
        buckets.set(key, entry);
      }
      entry.books.push(book);
    };

    for (const book of booksList) {
      if (criterion === 'status') {
        const st = STATUS_LABEL[book.status] ? book.status : 'read';
        const orderMap = { reading: 0, partial: 1, read: 2, want: 3 };
        pushTo(`status:${st}`, { label: STATUS_LABEL[st], order: orderMap[st] ?? 9 }, book);
      } else if (criterion === 'rating') {
        const r = Math.min(5, Math.max(0, Number(book.rating) || 0));
        if (r > 0) {
          pushTo(`rating:${r}`, {
            label: `${r} ${r === 1 ? 'estrela' : 'estrelas'}`,
            stars: renderRatingStars(r),
            order: 6 - r
          }, book);
        } else {
          pushTo('rating:0', { label: 'Sem avaliação', isFallback: true, order: 99 }, book);
        }
      } else if (criterion === 'finishedYear') {
        const yr = getBookFinishedYear(book);
        if (yr) {
          pushTo(`fin:${yr}`, { label: yr, order: -Number(yr) }, book);
        } else {
          pushTo('fin:none', { label: 'Sem data de conclusão', isFallback: true, order: 999999 }, book);
        }
      } else if (criterion === 'tags') {
        const tags = normalizeTags(book.tags);
        if (tags.length) {
          for (const tag of tags) {
            pushTo(`tag:${tag.toLowerCase()}`, { label: tag, isTag: true, isFallback: false }, book);
          }
        } else {
          pushTo('tag:__none__', { label: 'Sem tag', isFallback: true }, book);
        }
      } else if (criterion === 'author') {
        const author = String(book.author || '').trim();
        if (author) {
          pushTo(`author:${author.toLowerCase()}`, { label: author, isFallback: false }, book);
        } else {
          pushTo('author:__none__', { label: 'Autor não informado', isFallback: true }, book);
        }
      } else if (criterion === 'publisher') {
        const pub = String(book.publisher || '').trim();
        if (pub) {
          pushTo(`pub:${pub.toLowerCase()}`, { label: pub, isFallback: false }, book);
        } else {
          pushTo('pub:__none__', { label: 'Sem editora', isFallback: true }, book);
        }
      } else if (criterion === 'publishYear') {
        const yr = Number(book.year);
        if (Number.isInteger(yr) && yr >= 1000 && yr <= 2100) {
          pushTo(`pubyr:${yr}`, { label: String(yr), order: -yr }, book);
        } else {
          pushTo('pubyr:none', { label: 'Sem ano informado', isFallback: true, order: 999999 }, book);
        }
      }
    }

    const groups = [...buckets.values()];
    groups.sort((a, b) => {
      if (Boolean(a.isFallback) !== Boolean(b.isFallback)) return a.isFallback ? 1 : -1;
      if (a.order !== undefined && b.order !== undefined && a.order !== b.order) return a.order - b.order;
      return String(a.label || '').localeCompare(String(b.label || ''), 'pt-BR');
    });
    return groups;
  }

  function renderTagsSummaryMarkup(tags, max = 3) {
    const list = normalizeTags(tags);
    if (!list.length) return '';
    const shown = list.slice(0, max);
    const extra = list.length - shown.length;
    return `
      <div class="bs-tag-list-compact">
        ${shown.map(tag => `<span class="bs-tag-chip-compact">${escapeHtml(tag)}</span>`).join('')}
        ${extra > 0 ? `<span class="bs-tag-chip-compact is-more">+${extra}</span>` : ''}
      </div>
    `;
  }

  function buildShelfMetaCaption(book) {
    const stats = countMappedItems(book.summary), notes = noteStats(book);
    const reading = READING_STATUSES.includes(book.status) ? describeReading(book) : '';
    const flowLabel = stats.chapterCount > 0
      ? `${stats.chapterCount} ${stats.chapterCount === 1 ? 'capítulo' : 'capítulos'} no resumo`
      : (stats.hasCore ? 'Em resumo' : notes.hasTyped || notes.strokeCount ? 'Com anotações' : 'Resumo pendente');
    const dateLabel = book.status === 'read' && book.finishedAt
      ? `Lido em ${formatDatePtBr(book.finishedAt, { compact: true })}`
      : reading;
    return { stats, notes, flowLabel, dateLabel, goalLabel: describeGoal(book) };
  }

  /** O que um livro precisa ter para ficar na prateleira de onde foi adicionado. */
  function shelfDefaults(groupKey = '') {
    const book = {};
    if (statusFilter !== 'all') book.status = statusFilter;
    const group = groupKey ? groupBooks(buildFilteredBooks(), groupBy).find(item => item.key === groupKey) : null;
    if (!group) return { book, groupKey: '', label: '' };
    const sample = group.books[0];
    if (groupBy === 'status') book.status = group.key.slice('status:'.length);
    if (!group.isFallback) {
      if (groupBy === 'rating') book.rating = Number(sample.rating);
      if (groupBy === 'tags') book.tags = [group.label];
      if (groupBy === 'author') book.author = group.label;
      if (groupBy === 'publisher') book.publisher = group.label;
      if (groupBy === 'publishYear') book.year = Number(sample.year);
      if (groupBy === 'finishedYear') {
        // A data guarda ao menos o mês: o atual, no ano corrente, ou dezembro nos anteriores.
        const now = new Date();
        book.finishedAt = `${group.label}-${Number(group.label) === now.getFullYear() ? String(now.getMonth() + 1).padStart(2, '0') : '12'}`;
        book.status ||= 'read';
      }
    }
    return { book, groupKey: group.key, label: group.label };
  }

  /** Separa os livros em prateleiras. O espaço de adicionar fecha a última e, se ela estiver cheia, fica apertado no canto. */
  function packBooksIntoShelves(booksList, mode, availWidth, allowDecor) {
    const usable = Math.max(240, availWidth - (availWidth < 460 ? 36 : 64));
    const rows = [];
    if (mode === 'spines') {
      const gap = 5;
      const decorReserve = usable >= 520 ? 74 : 0;
      let current = [];
      let used = 0;
      for (const book of booksList) {
        const w = getBookVisualMetrics(book).spineWidth;
        const limit = rows.length === 0 ? usable - decorReserve : usable;
        const nextUsed = current.length ? used + gap + w : w;
        if (current.length && nextUsed > limit) {
          rows.push({ books: current });
          current = [book];
          used = w;
        } else {
          current.push(book);
          used = nextUsed;
        }
      }
      const withSlot = used + gap + ADD_SLOT_SIZE.spines;
      rows.push({ books: current, slot: withSlot <= usable ? 'full' : 'tight', noDecor: withSlot > usable - decorReserve });
    } else {
      const coverW = usable < 460 ? 86 : 122;
      const gap = usable < 460 ? 8 : 22;
      const perRow = Math.max(2, Math.floor((usable + gap) / (coverW + gap)));
      for (let i = 0; i < booksList.length; i += perRow) rows.push({ books: booksList.slice(i, i + perRow) });
      const last = rows[rows.length - 1];
      last.slot = last.books.length < perRow ? 'full' : 'tight';
      // A planta só entra onde sobra lugar para ela.
      const first = rows[0], inFirst = first.books.length + (first.slot === 'full' ? 1 : 0);
      first.noDecor = first.slot === 'tight' || inFirst * (coverW + gap) + 62 > usable;
    }
    return rows.map((row, idx) => ({ ...row, hasDecor: allowDecor && idx === 0 && !row.noDecor && (availWidth >= 520 || mode === 'covers') }));
  }

  function buildAddBookSlotMarkup(mode, size, group = null) {
    const label = group ? `Adicionar livro à prateleira ${group.label}` : 'Adicionar livro à estante';
    return `
      <button type="button" class="bs-add-slot ${size === 'tight' ? 'is-tight' : mode === 'spines' ? 'is-spine' : 'is-cover'}" data-bs-add ${group ? `data-bs-add-group="${escapeHtml(group.key)}"` : ''} aria-label="${escapeHtml(label)}" title="${escapeHtml(group ? label : 'Adicionar livro')}">
        <span class="bs-add-slot-plus" aria-hidden="true">+</span>
        ${size === 'tight' ? '' : '<span class="bs-add-slot-label" aria-hidden="true">Adicionar livro</span>'}
      </button>
    `;
  }

  function buildSpineItemMarkup(book, paletteOverride = null) {
    const metrics = getBookVisualMetrics(book);
    const palette = paletteOverride || metrics.palette;
    const { spineWidth, spineHeight } = metrics;
    const { flowLabel, dateLabel, goalLabel } = buildShelfMetaCaption(book);
    const statusLabel = STATUS_LABEL[book.status] || 'Lido';
    const coverSrc = safeHttpsUrl(book.coverUrl || '');
    const authorName = String(book.author || '').trim();
    const popoverThumbHtml = coverSrc
      ? `<span class="bs-popover-thumb" aria-hidden="true"><img src="${escapeHtml(coverSrc)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.remove();"></span>`
      : '';
    const cachedColors = coverSrc ? (readCoverColorCache()[coverSrc] || null) : null;
    const spineCrop = getSpineCrop(book, coverSrc);
    const fundo = Array.isArray(cachedColors?.fundo) ? cachedColors.fundo : parseHexRgbArr(palette.bg);
    const ink = spineSolidInk(fundo, Array.isArray(cachedColors?.destaque) ? cachedColors.destaque : null);
    const initialBg = spineRgbCss(fundo);
    const initialTitleColor = spineRgbCss(ink.title);
    const initialAuthorColor = spineRgbCss(ink.author);
    return `
      <div class="bs-spine-wrap" style="--spine-w:${spineWidth}px;--spine-h:${spineHeight}px;--spine-bg:${initialBg};--spine-title-color:${initialTitleColor};--spine-author-color:${initialAuthorColor};--spine-art-h:10%;--spine-shade:${palette.shade};--spine-accent:${palette.accent};--spine-ink:${initialTitleColor};">
        <button type="button" class="bs-spine-btn ${coverSrc ? 'has-cover' : ''}" data-bs-bg="${escapeHtml(palette.bg)}" ${coverSrc ? `data-bs-cover-url="${escapeHtml(coverSrc)}"` : ''} ${spineCrop ? `data-bs-spine-crop="${escapeHtml(JSON.stringify(spineCrop))}"` : ''} data-bs-open-book="${escapeHtml(book.id)}" aria-label="${escapeHtml(book.title)} — ${escapeHtml(authorName || 'Autor não informado')} (${escapeHtml([statusLabel, goalLabel].filter(Boolean).join('. '))})">
          <canvas class="bs-spine-canvas" data-w="${spineWidth}" data-h="${spineHeight}" aria-hidden="true"></canvas>
          <span class="bs-spine-label" aria-hidden="true">
            <span class="bs-spine-title">${escapeHtml(book.title)}</span>
            ${authorName ? `<span class="bs-spine-author">${escapeHtml(authorName)}</span>` : ''}
          </span>
        </button>
        <div class="bs-book-popover ${coverSrc ? 'has-thumb' : ''}" role="tooltip">
          ${popoverThumbHtml}
          <div class="bs-popover-body">
            <strong>${escapeHtml(book.title)}</strong>
            <span>${escapeHtml(book.author || 'Autor não informado')}${book.year ? ` · ${book.year}` : ''}</span>
            <div class="bs-popover-meta">
              <span class="bs-status-text is-${escapeHtml(book.status)}">${escapeHtml(statusLabel)}</span>
              ${book.rating ? `<span class="bs-stars">${renderRatingStars(book.rating)}</span>` : ''}
            </div>
            ${goalLabel ? `<span class="bs-popover-foot bs-goal-line">${escapeHtml(goalLabel)}</span>` : ''}
            <span class="bs-popover-foot">${escapeHtml([dateLabel, flowLabel].filter(Boolean).join(' · '))}</span>
            ${renderTagsSummaryMarkup(book.tags, 3)}
          </div>
        </div>
      </div>
    `;
  }

  function buildCoverShelfItemMarkup(book, paletteOverride = null) {
    const metrics = getBookVisualMetrics(book);
    const palette = paletteOverride || metrics.palette;
    const { coverHeight } = metrics;
    const { dateLabel, goalLabel } = buildShelfMetaCaption(book);
    const statusLabel = STATUS_LABEL[book.status] || 'Lido';
    const coverSrc = safeHttpsUrl(book.coverUrl || '');
    const ribbonHtml = book.status === 'reading' ? '<span class="bs-spine-ribbon is-cover" aria-hidden="true"></span>' : '';
    const faceMarkup = coverSrc
      ? coverImageMarkup(coverSrc, '', escapeHtml, 'is-cloth')
      : '';
    return `
      <div class="bs-shelf-cover-wrap" style="--cover-h:${coverHeight}px;--spine-bg:${palette.bg};--spine-shade:${palette.shade};--spine-accent:${palette.accent};--spine-ink:${palette.ink};">
        <button type="button" class="bs-front-book-btn" data-bs-open-book="${escapeHtml(book.id)}" aria-label="${escapeHtml(book.title)} — ${escapeHtml(book.author || 'Autor não informado')} (${escapeHtml([statusLabel, goalLabel].filter(Boolean).join('. '))})">
          <div class="bs-front-cover ${coverSrc ? 'is-loading' : 'is-cloth'}">
            ${ribbonHtml}
            ${faceMarkup}
            <div class="bs-cloth-face" aria-hidden="true">
              <span class="bs-cloth-title">${escapeHtml(book.title)}</span>
              ${book.author ? `<span class="bs-cloth-author">${escapeHtml(book.author)}</span>` : ''}
            </div>
            ${goalBadgeMarkup(book, escapeHtml)}
          </div>
        </button>
        <button type="button" class="bs-shelf-cover-more" data-bs-shelf-menu="${escapeHtml(book.id)}" aria-label="Mais ações para ${escapeHtml(book.title)}" title="Mais ações">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
            <circle cx="12" cy="5.5" r="2"/>
            <circle cx="12" cy="12" r="2"/>
            <circle cx="12" cy="18.5" r="2"/>
          </svg>
        </button>
        <div class="bs-book-popover" role="tooltip">
          <strong>${escapeHtml(book.title)}</strong>
          <span>${escapeHtml(book.author || 'Autor não informado')}${book.year ? ` · ${book.year}` : ''}</span>
          <div class="bs-popover-meta">
            <span class="bs-status-text is-${escapeHtml(book.status)}">${escapeHtml(statusLabel)}</span>
            ${book.rating ? `<span class="bs-stars">${renderRatingStars(book.rating)}</span>` : ''}
          </div>
          ${goalLabel ? `<span class="bs-popover-foot bs-goal-line">${escapeHtml(goalLabel)}</span>` : ''}
          ${dateLabel ? `<span class="bs-popover-foot">${escapeHtml(dateLabel)}</span>` : ''}
          ${renderTagsSummaryMarkup(book.tags, 3)}
        </div>
      </div>
    `;
  }

  function buildGroupHeaderContent(group) {
    const countLabel = `${group.books.length} ${group.books.length === 1 ? 'volume' : 'volumes'}`;
    const prefix = group.stars
      ? `<span class="bs-group-stars" aria-hidden="true">${group.stars}</span>`
      : group.isTag
        ? `<span class="bs-group-tag-mark" aria-hidden="true">#</span>`
        : '';
    return `
      <span class="bs-group-chevron" aria-hidden="true">▾</span>
      ${prefix}
      <span class="bs-group-title">${escapeHtml(group.label)}</span>
      <span class="bs-group-count">${countLabel}</span>
    `;
  }

  function buildBookcaseMarkup(booksList) {
    const measured = lastShelfWidth || screen?.querySelector('[data-bs-grid-host]')?.clientWidth || Math.min(window.innerWidth - 48, 1080);
    const isGrouped = groupBy !== 'none';
    const groups = isGrouped ? groupBooks(booksList, groupBy) : [];
    const volumeLabel = `${booksList.length} ${booksList.length === 1 ? 'volume' : 'volumes'}`;
    const groupSummary = isGrouped
      ? ` · ${groups.length} ${groups.length === 1 ? 'prateleira' : 'prateleiras'} (${GROUP_BY_LABEL[groupBy] || groupBy})`
      : '';
    const woodBar = `
      <div class="bs-bookcase-head">
        <span class="bs-bookcase-caption">
          ${volumeLabel}${escapeHtml(groupSummary)}
          ${viewMode === 'spines' ? '<span class="bs-desktop-hint"> · Botão direito para mais ações</span>' : ''}
        </span>
        <div class="bs-wood-picker" role="group" aria-label="Acabamento da madeira">
          ${WOOD_OPTIONS.map(w => `
            <button
              type="button"
              class="bs-wood-swatch is-${w.id} ${woodFinish === w.id ? 'is-active' : ''}"
              data-bs-wood="${w.id}"
              aria-label="Madeira: ${w.label}"
              aria-pressed="${woodFinish === w.id ? 'true' : 'false'}"
              title="${w.label}"
            ></button>
          `).join('')}
        </div>
      </div>
    `;

    let lastPaletteIdx = -1;
    const pickDistinctPalette = book => {
      const seed = hashString(`${book?.id || ''}:${book?.title || ''}`);
      let idx = seed % SPINE_PALETTES.length;
      if (idx === lastPaletteIdx) idx = (idx + 3) % SPINE_PALETTES.length;
      lastPaletteIdx = idx;
      return SPINE_PALETTES[idx];
    };

    const renderShelfRows = (booksOnShelf, allowDecor, group = null) => packBooksIntoShelves(booksOnShelf, viewMode, measured, allowDecor).map(row => {
      const itemsHtml = row.books.map(book => viewMode === 'spines'
        ? buildSpineItemMarkup(book, pickDistinctPalette(book))
        : buildCoverShelfItemMarkup(book, pickDistinctPalette(book))).join('');
      return `
        <div class="bs-shelf-row is-${viewMode} ${row.slot === 'tight' ? 'has-tight-slot' : ''}">
          <div class="bs-shelf-stage">
            <div class="bs-shelf-books">
              ${itemsHtml}
              ${row.slot ? buildAddBookSlotMarkup(viewMode, row.slot, group) : viewMode === 'spines' ? SHELF_BOOKEND_SVG : ''}
            </div>
            ${row.hasDecor ? SHELF_PLANT_SVG : ''}
          </div>
          <div class="bs-shelf-plank" aria-hidden="true"></div>
        </div>
      `;
    }).join('');

    if (isGrouped) {
      const groupedHtml = groups.map((group, gIdx) => {
        const groupId = `${groupBy}:${group.key}`;
        const isCollapsed = collapsedGroups.has(groupId);
        const hintHtml = groupBy === 'tags' && group.key === 'tag:__none__' && groups.length === 1
          ? `<span class="bs-group-hint">Abra um livro ou clique em Editar dados para adicionar tags</span>`
          : '';
        return `
          <section class="bs-shelf-group ${isCollapsed ? 'is-collapsed' : ''}" data-bs-group-section="${escapeHtml(group.key)}">
            <button type="button" class="bs-shelf-group-head" data-bs-group-toggle="${escapeHtml(groupId)}" aria-expanded="${isCollapsed ? 'false' : 'true'}">
              ${buildGroupHeaderContent(group)}
              ${hintHtml}
            </button>
            <div class="bs-shelf-group-body" data-bs-group-body ${isCollapsed ? 'hidden' : ''}>
              ${renderShelfRows(group.books, gIdx === 0 && !isCollapsed && group.books.length <= 12, group)}
            </div>
          </section>
        `;
      }).join('');

      return `
        <div class="bs-bookcase is-grouped" data-wood="${escapeHtml(woodFinish)}">
          ${woodBar}
          <div class="bs-bookcase-frame">
            ${groupedHtml}
          </div>
        </div>
      `;
    }

    return `
      <div class="bs-bookcase" data-wood="${escapeHtml(woodFinish)}">
        ${woodBar}
        <div class="bs-bookcase-frame">
          ${renderShelfRows(booksList, true)}
        </div>
      </div>
    `;
  }

  function buildCardMarkup(book) {
    const { stats, notes, flowLabel, dateLabel, goalLabel } = buildShelfMetaCaption(book);
    const hasTyped = stats.hasTyped || notes.hasTyped;
    const strokeCount = stats.strokeCount + notes.strokeCount;
    const notesHint = hasTyped && strokeCount > 0
      ? 'texto e manuscrito'
      : strokeCount > 0
        ? 'manuscrito'
        : '';
    const footMeta = [flowLabel, notesHint].filter(Boolean).join(' · ');
    return `
      <article class="bs-card">
        <button type="button" class="bs-card-main" data-bs-open-book="${escapeHtml(book.id)}">
          ${renderCoverMarkup(book, escapeHtml, 'bs-cover')}
          <div class="bs-card-body">
            <div class="bs-card-meta-top">
              <span class="bs-status-text is-${escapeHtml(book.status)}">${escapeHtml(STATUS_LABEL[book.status] || 'Lido')}</span>
              ${book.rating ? `<span class="bs-stars" aria-label="Avaliação ${book.rating} de 5">${renderRatingStars(book.rating)}</span>` : ''}
            </div>
            <h2 class="bs-card-title">${escapeHtml(book.title)}</h2>
            <p class="bs-card-author">${escapeHtml(book.author || 'Autor não informado')}${book.year ? ` · ${book.year}` : ''}</p>
            ${badge(book)}
            ${goalLabel ? `<span class="bs-card-date bs-goal-line">${escapeHtml(goalLabel)}</span>` : ''}
            ${dateLabel ? `<span class="bs-card-date">${escapeHtml(dateLabel)}</span>` : ''}
            ${renderTagsSummaryMarkup(book.tags, 3)}
          </div>
        </button>
        <div class="bs-card-foot-bar">
          <span class="bs-card-flow">${escapeHtml(footMeta)}</span>
          <div class="bs-card-actions">
            <button
              type="button"
              class="rp-icon-btn bs-card-menu-btn"
              data-bs-card-menu="${escapeHtml(book.id)}"
              aria-haspopup="menu"
              aria-expanded="false"
              aria-label="Mais ações para ${escapeHtml(book.title)}"
              title="Mais ações"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                <circle cx="12" cy="5.5" r="1.75"/>
                <circle cx="12" cy="12" r="1.75"/>
                <circle cx="12" cy="18.5" r="1.75"/>
              </svg>
            </button>
            <div class="bs-card-menu" role="menu" hidden data-bs-card-menu-panel="${escapeHtml(book.id)}">
              ${canEdit(book) ? `<button type="button" class="bs-card-menu-item" role="menuitem" data-bs-edit-book="${escapeHtml(book.id)}">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
                <span>Editar dados</span>
              </button>` : ''}
              ${goalButton(book)}
              ${spineButton(book)}
              ${shareButton(book, 'class="bs-card-menu-item" role="menuitem"')}${historyButton(book)}
              ${isReceived(book) ? '' : `<button type="button" class="bs-card-menu-item is-danger" role="menuitem" data-bs-delete-book="${escapeHtml(book.id)}">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>
                <span>Excluir livro</span>
              </button>`}
            </div>
          </div>
        </div>
      </article>
    `;
  }

  function buildShelfGridMarkup(booksList) {
    if (!booksList.length) {
      return `
        <div class="rp-empty-state">
          <h2>${getBooks().length ? 'Nenhum livro encontrado' : 'Sua estante está vazia'}</h2>
          <p>${getBooks().length ? 'Tente outro filtro ou termo de busca.' : 'Adicione livros buscando pelo título, autor ou ISBN para importar capa e dados automaticamente, depois construa seu resumo em fluxo.'}</p>
          ${getBooks().length ? '' : '<button type="button" class="rp-primary-btn" data-bs-add>+ Adicionar primeiro livro</button>'}
        </div>
      `;
    }

    if (viewMode === 'spines' || viewMode === 'covers') {
      return buildBookcaseMarkup(booksList);
    }

    if (groupBy !== 'none') {
      const groups = groupBooks(booksList, groupBy);
      return `
        <div class="bs-list-groups">
          ${groups.map(group => {
            const groupId = `${groupBy}:${group.key}`;
            const isCollapsed = collapsedGroups.has(groupId);
            return `
              <section class="bs-list-group ${isCollapsed ? 'is-collapsed' : ''}" data-bs-group-section="${escapeHtml(group.key)}">
                <button type="button" class="bs-list-group-head" data-bs-group-toggle="${escapeHtml(groupId)}" aria-expanded="${isCollapsed ? 'false' : 'true'}">
                  ${buildGroupHeaderContent(group)}
                </button>
                <div class="bs-grid" data-bs-group-body ${isCollapsed ? 'hidden' : ''}>
                  ${group.books.map(buildCardMarkup).join('')}
                </div>
              </section>
            `;
          }).join('')}
        </div>
      `;
    }

    return `
      <div class="bs-grid">
        ${booksList.map(buildCardMarkup).join('')}
      </div>
    `;
  }

  function drawShelf(host) {
    preloadCovers();
    host.innerHTML = buildShelfGridMarkup(buildFilteredBooks());
    settleCovers(host);
    fitAddSlots(host);
    hydrateSpineCoverColors(host);
  }

  /** Baixa as capas antes de a estante abrir, das mexidas mais recentemente para as mais antigas. */
  function preloadCovers() {
    const changed = book => String(book.updatedAt || book.createdAt || '');
    const urls = [...getBooks()].sort((a, b) => changed(b).localeCompare(changed(a))).map(book => safeHttpsUrl(book.coverUrl || '')).filter(Boolean);
    urls.forEach(warmCover);
    // A lombada usa as cores da capa: só falta buscar as que este aparelho ainda não conhece.
    if (viewMode === 'spines') urls.slice(0, MAX_WARM_COVERS).filter(url => !readCoverColorCache()[url]).forEach(resolveCorsCoverImage);
  }

  function renderShelfGridOnly() {
    const host = screen?.querySelector('[data-bs-grid-host]');
    if (!host) return;
    lastShelfWidth = host.clientWidth || lastShelfWidth;
    drawShelf(host);
  }

  function renderShelf(main) {
    const all = getBooks();
    const counts = {
      all: all.length,
      reading: all.filter(b => b.status === 'reading').length,
      partial: all.filter(b => b.status === 'partial').length,
      read: all.filter(b => b.status === 'read').length,
      want: all.filter(b => b.status === 'want').length
    };

    main.innerHTML = `
      <div class="rp-head-row">
        <div>
          <h1 id="bookshelf-title">Estante de livros</h1>
          <p class="library-intro">Organize suas leituras, importe capa e metadados pela busca e construa resumos em texto ou manuscrito por capítulo.</p>
        </div>
        <div class="rp-head-actions">${share?.moduleButton('book') || ''}<button type="button" class="rp-primary-btn" data-bs-add><span>+ <span class="label-extra">Adicionar </span><span class="label-main">livro</span></span></button></div>
      </div>

      <div class="bs-toolbar">
        <div class="bs-toolbar-row is-primary">
          <div class="bs-filter-tabs" role="tablist" aria-label="Filtrar livros por status">
            ${[
              ['all', 'Todos'],
              ['reading', 'Lendo'],
              ['partial', 'Parciais'],
              ['read', 'Lidos'],
              ['want', 'Quero ler']
            ].map(([id, label]) => `
              <button type="button" role="tab" aria-selected="${statusFilter === id ? 'true' : 'false'}" class="bs-filter-tab ${statusFilter === id ? 'is-active' : ''}" data-bs-filter="${id}">
                ${label} <span>${counts[id]}</span>
              </button>
            `).join('')}
          </div>
          <input type="search" class="rp-search-input bs-toolbar-search" data-bs-shelf-search placeholder="Buscar na estante..." value="${escapeHtml(searchQuery)}" aria-label="Buscar livro na estante">
        </div>
        <div class="bs-toolbar-row is-controls">
          <div class="bs-view-switch" role="group" aria-label="Modo de exibição da estante">
            ${SHELF_VIEW_OPTIONS.map(opt => `
              <button type="button" class="bs-view-btn ${viewMode === opt.id ? 'is-active' : ''}" data-bs-view="${opt.id}" aria-pressed="${viewMode === opt.id ? 'true' : 'false'}" title="${opt.title}">
                ${opt.label}
              </button>
            `).join('')}
          </div>
          <div class="bs-toolbar-selects">
            <label class="bs-toolbar-select-wrap">
              <span>Agrupar</span>
              <select class="bs-sort-select bs-group-select" data-bs-group aria-label="Agrupar livros por prateleiras">
                ${GROUP_BY_OPTIONS.map(opt => `
                  <option value="${opt.id}" ${groupBy === opt.id ? 'selected' : ''}>${opt.id === 'none' ? 'Nenhum' : opt.label}</option>
                `).join('')}
              </select>
            </label>
            <label class="bs-toolbar-select-wrap">
              <span>Ordenar</span>
              <select class="bs-sort-select" data-bs-sort aria-label="Ordenar livros">
                <option value="recent" ${sortBy === 'recent' ? 'selected' : ''}>Mais recentes</option>
                <option value="status" ${sortBy === 'status' ? 'selected' : ''}>Status</option>
                <option value="title" ${sortBy === 'title' ? 'selected' : ''}>Título (A–Z)</option>
                <option value="rating" ${sortBy === 'rating' ? 'selected' : ''}>Melhor avaliação</option>
                <option value="year" ${sortBy === 'year' ? 'selected' : ''}>Ano de publicação</option>
              </select>
            </label>
            ${all.some(book => book.tags.length) ? `<button type="button" class="rp-secondary-btn bs-manage-tags" data-bs-manage-tags aria-label="Gerenciar tags" title="Gerenciar tags">${TAG_ICON}<span>Tags</span></button>` : ''}
          </div>
        </div>
      </div>

      <div data-bs-grid-host></div>
    `;
    const host = main.querySelector('[data-bs-grid-host]');
    if (host) {
      lastShelfWidth = host.clientWidth || 0;
      drawShelf(host);
      if (shelfResizeObserver) {
        shelfResizeObserver.disconnect();
        shelfResizeObserver.observe(host);
      }
    }
  }

  const isNoteField = fieldKey => fieldKey === 'general' || fieldKey.startsWith('note:');

  function getFieldDescriptor(book, fieldKey) {
    const s = normalizeSummary(book.summary);
    if (fieldKey === 'theme') {
      return {
        fieldKey,
        title: 'Tema do livro',
        text: s.theme,
        handwriting: s.themeHandwriting,
        placeholder: 'Resuma o assunto principal do livro...',
        rows: 3,
        inputAttr: 'data-bs-flow-theme',
        emptyText: 'Escreva o tema do livro com a S-Pen ou mouse.'
      };
    }
    if (fieldKey === 'thesis') {
      return {
        fieldKey,
        title: 'Tese do autor',
        text: s.thesis,
        handwriting: s.thesisHandwriting,
        placeholder: 'Descreva a ideia central defendida pelo autor...',
        rows: 3,
        inputAttr: 'data-bs-flow-thesis',
        emptyText: 'Escreva a tese do autor com a S-Pen ou mouse.'
      };
    }
    if (isNoteField(fieldKey)) {
      const section = fieldKey === 'general' ? null : book.noteSections.find(item => item.id === fieldKey.slice(5));
      if (fieldKey !== 'general' && !section) return null;
      return {
        fieldKey,
        title: section ? noteHeadline(section).title : 'Anotações gerais',
        text: section ? section.text : book.typedNotes,
        handwriting: (section || book).handwriting,
        placeholder: !canEdit(book) ? 'Sem texto digitado.' : section ? 'Escreva suas anotações desta seção...' : 'Ideias, citações, perguntas: escreva o que quiser sobre o livro...',
        rows: 6,
        minHeight: 320,
        emptyMode: canEdit(book) ? readShelfPref(NOTES_MODE_KEY, ['text', 'handwriting'], 'text') : 'text',
        inputAttr: section ? `data-bs-note-text="${escapeHtml(section.id)}"` : 'data-bs-note-general=""',
        emptyText: 'Escreva com a S-Pen ou mouse.'
      };
    }
    if (fieldKey.startsWith('ch:')) {
      const chId = fieldKey.slice(3);
      const ch = s.chapters.find(c => c.id === chId);
      if (!ch) return null;
      return {
        fieldKey,
        title: ch.title || 'Argumento do capítulo',
        text: ch.argument,
        handwriting: ch.argumentHandwriting,
        placeholder: 'Qual é o argumento central deste capítulo?',
        rows: 2,
        inputAttr: `data-bs-ch-arg="${escapeHtml(ch.id)}"`,
        emptyText: 'Escreva o argumento deste capítulo com a S-Pen ou mouse.'
      };
    }
    if (fieldKey.startsWith('sec:')) {
      const rest = fieldKey.slice(4);
      const splitIdx = rest.indexOf(':');
      if (splitIdx < 0) return null;
      const chId = rest.slice(0, splitIdx);
      const secId = rest.slice(splitIdx + 1);
      const ch = s.chapters.find(c => c.id === chId);
      const sec = ch?.sections.find(item => item.id === secId);
      if (!sec) return null;
      return {
        fieldKey,
        title: sec.name || 'Argumento da seção',
        text: sec.argument,
        handwriting: sec.argumentHandwriting,
        placeholder: 'Explicação de qual é o argumento desta seção e como ele contribui para o capítulo.',
        rows: 2,
        inputAttr: `data-bs-sec-arg data-ch-id="${escapeHtml(chId)}" data-sec-id="${escapeHtml(secId)}"`,
        emptyText: 'Escreva o argumento desta seção com a S-Pen ou mouse.'
      };
    }
    return null;
  }

  function resolveFieldMode(fieldKey, desc) {
    if (fieldModes.has(fieldKey)) return fieldModes.get(fieldKey);
    const hasText = Boolean(String(desc?.text || '').trim());
    const hasStrokes = countHandwritingStrokes(desc?.handwriting) > 0;
    const initial = hasText ? 'text' : hasStrokes ? 'handwriting' : desc?.emptyMode || 'text';
    fieldModes.set(fieldKey, initial);
    return initial;
  }

  function updateFieldModeDots(fieldKey, hasText, hasStrokes) {
    const box = screen?.querySelector(`[data-bs-field-box="${CSS.escape(fieldKey)}"]`);
    if (!box) return;
    if (hasText !== null) {
      box.querySelector('[data-bs-field-mode="text"]')?.classList.toggle('has-content', hasText);
    }
    if (hasStrokes !== null) {
      box.querySelector('[data-bs-field-mode="handwriting"]')?.classList.toggle('has-content', hasStrokes);
    }
  }

  function renderFieldModeToggle(fieldKey, mode, hasText, hasStrokes) {
    return `
      <div class="bs-field-mode-switch" role="group" aria-label="Formato do campo">
        <button type="button" class="${mode === 'text' ? 'is-active' : ''}${hasText ? ' has-content' : ''}" data-bs-field-mode="text" data-field-key="${escapeHtml(fieldKey)}" aria-pressed="${mode === 'text' ? 'true' : 'false'}">Digitar</button>
        <button type="button" class="${mode === 'handwriting' ? 'is-active' : ''}${hasStrokes ? ' has-content' : ''}" data-bs-field-mode="handwriting" data-field-key="${escapeHtml(fieldKey)}" aria-pressed="${mode === 'handwriting' ? 'true' : 'false'}">Manuscrito</button>
      </div>
    `;
  }

  function renderFieldBodyMarkup(desc, mode) {
    if (mode === 'handwriting') {
      return `<div class="bs-inline-hw-host" data-bs-inline-hw="${escapeHtml(desc.fieldKey)}" aria-label="${escapeHtml(desc.title)} (manuscrito)"></div>`;
    }
    return `<textarea data-markdown rows="${desc.rows}" ${desc.inputAttr} aria-label="${escapeHtml(desc.title)}" placeholder="${escapeHtml(desc.placeholder)}">${escapeHtml(desc.text)}</textarea>`;
  }

  // Traços que outra pessoa fez enquanto o quadro estava aberto entram junto com os daqui.
  function saveFieldHandwriting(bookId, fieldKey, data) {
    // Mesmo formato do que está salvo: uma diferença de arredondamento pareceria edição de outra pessoa e traria de volta o que foi apagado.
    const savedData = normalizeHandwritingField(data);
    const known = knownStrokes.get(fieldKey);
    knownStrokes.set(fieldKey, savedData);
    return flushBookSave(bookId, current => {
      const s = normalizeSummary(current.summary);
      const joined = stored => merge3(known, savedData, stored) || savedData;
      if (fieldKey === 'general') return { ...current, handwriting: joined(current.handwriting) };
      if (isNoteField(fieldKey)) return { ...current, noteSections: current.noteSections.map(section => section.id === fieldKey.slice(5) ? { ...section, handwriting: joined(section.handwriting) } : section) };
      if (fieldKey === 'theme') s.themeHandwriting = joined(s.themeHandwriting);
      else if (fieldKey === 'thesis') s.thesisHandwriting = joined(s.thesisHandwriting);
      else if (fieldKey.startsWith('ch:')) {
        const ch = s.chapters.find(c => c.id === fieldKey.slice(3));
        if (ch) ch.argumentHandwriting = joined(ch.argumentHandwriting);
      } else if (fieldKey.startsWith('sec:')) {
        const rest = fieldKey.slice(4);
        const splitIdx = rest.indexOf(':');
        if (splitIdx >= 0) {
          const ch = s.chapters.find(c => c.id === rest.slice(0, splitIdx));
          const sec = ch?.sections.find(item => item.id === rest.slice(splitIdx + 1));
          if (sec) sec.argumentHandwriting = joined(sec.argumentHandwriting);
        }
      }
      return { ...current, summary: s };
    });
  }

  function mountInlineFieldPad(book, fieldKey) {
    const host = screen?.querySelector(`[data-bs-inline-hw="${CSS.escape(fieldKey)}"]`);
    if (!host || !book) return;
    const desc = getFieldDescriptor(book, fieldKey);
    if (!desc) return;
    destroyFieldPad(fieldKey);
    knownStrokes.set(fieldKey, desc.handwriting);
    const bookId = book.id;
    const pad = createEmbeddedHandwritingPad({
      handwritingKey: `book:${bookId}:${fieldKey}`,
      title: desc.title,
      value: desc.handwriting,
      minHeight: desc.minHeight || 128,
      addedHeight: fieldHeights.get(fieldKey),
      onAddedHeight: value => fieldHeights.set(fieldKey, value),
      emptyText: desc.emptyText,
      confirmClear: onConfirm => confirmDialog({
        title: 'Limpar traços deste campo?',
        message: 'Apenas o manuscrito deste campo será removido.',
        confirmLabel: 'Limpar',
        onConfirm: () => {
          onConfirm();
          // O quadro pode ter sido trocado por uma atualização enquanto a pergunta estava aberta.
          if (activeFieldPads.has(fieldKey) && activeFieldPads.get(fieldKey) !== pad) {
            const current = getBooks().find(item => item.id === bookId);
            const place = screen?.querySelector(`[data-bs-inline-hw="${CSS.escape(fieldKey)}"]`);
            destroyFieldPad(fieldKey);
            if (place) place.innerHTML = '';
            mountInlineFieldPad(current, fieldKey);
          }
        }
      }),
      onSave: savedData => {
        scheduleSaveStatus('Salvando...');
        const ok = saveFieldHandwriting(bookId, fieldKey, savedData);
        updateFieldModeDots(fieldKey, null, countHandwritingStrokes(savedData) > 0);
        scheduleSaveStatus(ok ? 'Salvo automaticamente' : 'Erro ao salvar');
      }
    });
    activeFieldPads.set(fieldKey, pad);
    host.append(pad.element);
    pad.resize();
  }

  function swapFlowFieldBody(book, fieldKey, nextMode) {
    const box = screen?.querySelector(`[data-bs-field-box="${CSS.escape(fieldKey)}"]`);
    const desc = getFieldDescriptor(book, fieldKey);
    if (!box || !desc) return;
    const bodyEl = box.querySelector('[data-bs-field-body]');
    if (!bodyEl) return;
    box.querySelectorAll('[data-bs-field-mode]').forEach(btn => {
      const isActive = btn.dataset.bsFieldMode === nextMode;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
    bodyEl.innerHTML = renderFieldBodyMarkup(desc, nextMode);
    if (nextMode === 'handwriting') {
      mountInlineFieldPad(book, fieldKey);
    } else {
      mountNoteToolbars(book);
      bodyEl.querySelector('textarea')?.focus();
    }
  }

  // A barra de cada anotação é criada uma vez e volta ao lugar quando a tela é redesenhada.
  const noteToolbars = new Map();
  function mountNoteToolbars(book) {
    if (!canEdit(book)) return;
    for (const field of screen.querySelectorAll('[data-bs-notes] textarea[data-markdown]')) {
      const key = field.closest('[data-bs-field-box]').dataset.bsFieldBox, id = `${book.id}:${key}`;
      if (!noteToolbars.has(id)) {
        const toolbar = createMarkdownToolbar('Ferramentas de edição da anotação', () => toolbar.element.parentElement?.querySelector('textarea[data-markdown]'));
        initMobileToolbar(toolbar.element);
        noteToolbars.set(id, toolbar);
      }
      field.before(noteToolbars.get(id).element);
    }
  }
  document.addEventListener('selectionchange', () => {
    if (screen?.hidden === false) for (const { element, sync } of noteToolbars.values()) if (element.isConnected) sync();
  });

  function buildNotesMarkup(book) {
    const sections = book.noteSections, editable = canEdit(book);
    openNotes ||= new Set(sections.slice(-1).map(section => section.id));
    const fieldMarkup = key => {
      const desc = getFieldDescriptor(book, key), mode = resolveFieldMode(key, desc);
      return { toggle: renderFieldModeToggle(key, mode, Boolean(desc.text.trim()), countHandwritingStrokes(desc.handwriting) > 0), body: `<div class="bs-flow-field-body" data-bs-field-body>${renderFieldBodyMarkup(desc, mode)}</div>` };
    };
    const general = fieldMarkup('general'), chevron = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    return `
      <div class="bs-notes" data-bs-notes>
        <section class="bs-flow-stage">
          <div class="bs-flow-field" data-bs-field-box="general">
            <div class="bs-flow-field-head is-compact">
              <span class="bs-flow-label">Anotações gerais</span>
              ${general.toggle}
            </div>
            ${general.body}
          </div>
        </section>
        <section class="bs-chapters-section">
          <div class="bs-chapters-head">
            <div>
              <h2>Seções</h2>
              ${editable ? '<p>Separe as anotações por capítulo, por dia ou como preferir.</p>' : sections.length ? '' : '<p>Nenhuma seção de anotações.</p>'}
            </div>
            ${editable ? `<div class="bs-note-add" role="group" aria-label="Nova seção">
              <button type="button" class="rp-secondary-btn rp-btn-sm" data-bs-add-note="chapter" title="Nova seção: ${escapeHtml(nextChapterTitle(book))}"><span>+ ${escapeHtml(nextChapterTitle(book))}</span></button>
              <button type="button" class="rp-secondary-btn rp-btn-sm" data-bs-add-note="today" title="Seção de ${escapeHtml(todayTitle())}">+ Hoje</button>
              <button type="button" class="rp-primary-btn rp-btn-sm" data-bs-add-note="blank">+ Nova seção</button>
            </div>` : ''}
          </div>
          ${sections.length ? `<div class="bs-chapters-list">${sections.map((section, idx) => {
            const key = `note:${section.id}`, id = escapeHtml(section.id), isOpen = openNotes.has(section.id), { title, detail } = noteHeadline(section);
            const field = isOpen ? fieldMarkup(key) : null;
            return `
            <article class="bs-chapter-card bs-note-card ${isOpen ? 'is-open' : ''}" data-note-card="${id}" ${isOpen ? `data-bs-field-box="${escapeHtml(key)}"` : ''}>
              <div class="bs-chapter-card-head">
                <button type="button" class="bs-grip" data-bs-grip="note" aria-label="Mover seção ${idx + 1} de ${sections.length}. Arraste ou use as setas para cima e para baixo" title="Arraste para mover">${GRIP_ICON}</button>
                ${isOpen
                  ? `<input type="text" class="bs-chapter-title-input" data-bs-note-title="${id}" value="${escapeHtml(section.title)}" placeholder="Título da seção" aria-label="Título da seção ${idx + 1}">`
                  : `<button type="button" class="bs-note-summary" data-bs-note-toggle="${id}" aria-expanded="false"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(detail)}</span>${chevron}</button>`}
                ${isOpen ? `${field.toggle}<div class="bs-chapter-card-actions">
                  <button type="button" class="rp-icon-btn is-danger" data-bs-del-note="${id}" aria-label="Excluir seção" title="Excluir seção">✕</button>
                  <button type="button" class="rp-icon-btn bs-note-collapse" data-bs-note-toggle="${id}" aria-expanded="true" aria-label="Recolher seção" title="Recolher">${chevron}</button>
                </div>` : ''}
              </div>
              ${isOpen ? `<div class="bs-flow-field">${field.body}</div>` : ''}
            </article>`;
          }).join('')}</div>` : ''}
        </section>
        ${textSizeBar({ justify: true })}
      </div>
    `;
  }

  function mountNotes(book) {
    for (const host of screen.querySelectorAll('[data-bs-notes] [data-bs-inline-hw]')) mountInlineFieldPad(book, host.dataset.bsInlineHw);
    mountNoteToolbars(book);
  }

  // Abrir, criar ou mover uma seção redesenha só as anotações: a ficha acima não pisca nem perde o lugar.
  function renderNotes() {
    const host = screen?.querySelector('[data-bs-notes]');
    destroyHandwritingPad();
    const book = getBooks().find(item => item.id === activeBookId);
    if (!host || !book) return;
    const top = screen.scrollTop;
    host.outerHTML = buildNotesMarkup(book);
    mountNotes(book);
    if (!canEdit(book)) lockDetail(screen.querySelector('[data-bs-notes]'));
    screen.scrollTop = top;
  }

  function renderBookDetail(main, book) {
    const s = normalizeSummary(book.summary);
    const amazonUrl = buildAmazonUrl(book);
    const themeDesc = getFieldDescriptor(book, 'theme');
    const thesisDesc = getFieldDescriptor(book, 'thesis');
    const themeMode = resolveFieldMode('theme', themeDesc);
    const thesisMode = resolveFieldMode('thesis', thesisDesc);
    const padsToMount = [];
    if (activeBookTab === 'flow') {
      if (themeMode === 'handwriting') padsToMount.push('theme');
      if (thesisMode === 'handwriting') padsToMount.push('thesis');
    }

    main.innerHTML = `
      <div class="rp-detail-nav">
        <button type="button" class="rp-back-btn" data-bs-back><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg><span><span class="label-extra">Voltar para a </span><span class="label-main">estante</span></span></button>
        <div class="rp-detail-nav-actions">
          <span class="bs-save-status" data-bs-save-status>${canEdit(book) ? 'Salvo automaticamente' : ''}</span>
          ${shareButton(book, 'class="rp-secondary-btn rp-btn-sm"')}
          ${canEdit(book) ? `<button type="button" class="rp-secondary-btn rp-btn-sm" data-bs-edit-book="${escapeHtml(book.id)}"><span>Editar<span class="label-extra"> dados</span></span></button>` : ''}
          ${isReceived(book) ? '' : `<button type="button" class="rp-secondary-btn rp-btn-sm is-danger" data-bs-delete-book="${escapeHtml(book.id)}">Excluir</button>`}
        </div>
      </div>

      <section class="bs-hero ${heroOpen ? '' : 'is-collapsed'}">
        ${renderCoverMarkup(book, escapeHtml, 'bs-cover bs-cover-lg')}
        <div class="bs-hero-info">
          <h1 id="bookshelf-title">${escapeHtml(book.title)}</h1>
          <div class="bs-hero-byline">
            <p class="bs-hero-author">${escapeHtml(book.author || 'Autor não informado')}</p>
            <span class="bs-inline-select bs-hero-status">
              <select data-bs-quick-status aria-label="Status de leitura" title="Status de leitura">
                ${STATUS_OPTIONS.map(opt => `<option value="${opt.id}" ${book.status === opt.id ? 'selected' : ''}>${opt.label}</option>`).join('')}
              </select>
            </span>
          </div>
          <p class="bs-hero-meta"><span data-bs-hero-meta>${escapeHtml(heroMetaText(book))}</span>${amazonUrl ? `<a href="${escapeHtml(amazonUrl)}" target="_blank" rel="noopener noreferrer">Ver na Amazon ↗</a>` : ''}</p>
          ${badge(book)}
          ${book.notes ? `<p class="bs-hero-notes">${escapeHtml(book.notes)}</p>` : ''}
        </div>
        <button type="button" class="bs-hero-toggle" data-bs-hero-toggle aria-expanded="${heroOpen}"><strong>Dados e leitura</strong><span>${escapeHtml(heroSummary(book))}</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
        <div class="bs-hero-fields">
          <div class="bs-hero-field">
            <span class="bs-field-title">Avaliação</span>
            <div class="bs-rating-control" data-bs-rating-group role="group" aria-label="Avaliação do livro">
              ${[1, 2, 3, 4, 5].map(n => `
                <button type="button" class="bs-rating-star ${Number(book.rating) >= n ? 'is-filled' : ''}" data-bs-quick-rating="${n}" aria-label="${n} ${n === 1 ? 'estrela' : 'estrelas'}" aria-pressed="${Number(book.rating) === n ? 'true' : 'false'}" title="${n} ${n === 1 ? 'estrela' : 'estrelas'}">★</button>
              `).join('')}
            </div>
          </div>
          ${canEdit(book) || book.finishedAt ? `<div class="bs-hero-field bs-hero-finished" data-bs-hero-finished>
            ${finishedFieldMarkup(book.finishedAt, { id: 'bs-hero-finished-input', label: 'Encerramento' })}
          </div>` : ''}
          <div class="bs-hero-field is-tags">
            <span class="bs-field-title">Tags</span>
          ${(() => {
            const bookTags = normalizeTags(book.tags);
            const allLibraryTags = collectAllTags(getBooks());
            const datalistId = `bs-hero-tags-list-${book.id}`;
            return `
              <div class="bs-hero-tags" aria-label="Tags do livro">
                ${bookTags.length ? `<div class="bs-hero-tag-row" data-bs-hero-tag-row>${bookTags.map(tag => `
                  <span class="bs-tag-pill">
                    <button type="button" class="bs-tag-pill-label" data-bs-jump-tag="${escapeHtml(tag)}" title="Ver prateleira da tag ${escapeHtml(tag)}"># ${escapeHtml(tag)}</button>
                    <button type="button" class="bs-tag-pill-remove" data-bs-hero-tag-remove="${escapeHtml(tag)}" aria-label="Remover tag ${escapeHtml(tag)}" title="Remover">×</button>
                  </span>
                `).join('')}</div>` : ''}
                ${isHeroTagEditorOpen ? `
                  <span class="bs-hero-tag-editor">
                    <input type="text" class="bs-hero-tag-input" data-bs-hero-tag-input list="${escapeHtml(datalistId)}" maxlength="40" placeholder="Nova tag" aria-label="Nova tag" enterkeyhint="done">
                    <datalist id="${escapeHtml(datalistId)}">
                      ${allLibraryTags.filter(t => !bookTags.some(bt => bt.toLowerCase() === t.toLowerCase())).map(t => `<option value="${escapeHtml(t)}">`).join('')}
                    </datalist>
                    <button type="button" class="bs-hero-tag-confirm" data-bs-hero-tag-submit aria-label="Adicionar tag" title="Adicionar (Enter)"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg></button>
                    <button type="button" class="bs-hero-tag-cancel" data-bs-hero-tag-toggle aria-label="Fechar editor de tags" title="Fechar (Esc)"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
                  </span>
                ` : `
                  <button type="button" class="bs-hero-tag-add-btn" aria-label="Adicionar tag" data-bs-hero-tag-toggle>+ Tag</button>
                `}
              </div>
            `;
          })()}
          </div>
        </div>
        <div class="bs-hero-goal" data-bs-goal-host hidden></div>
        <div class="bs-hero-reading" data-bs-reading-host ${showsReading(book) ? '' : 'hidden'}></div>
      </section>

      <div class="bs-flow-tabs-row">
        <div class="bs-filter-tabs" role="tablist">
          <button type="button" role="tab" aria-selected="${activeBookTab === 'flow' ? 'true' : 'false'}" class="bs-filter-tab ${activeBookTab === 'flow' ? 'is-active' : ''}" data-bs-tab="flow">Fluxo de resumo</button>
          <button type="button" role="tab" aria-selected="${activeBookTab === 'notes' ? 'true' : 'false'}" class="bs-filter-tab ${activeBookTab === 'notes' ? 'is-active' : ''}" data-bs-tab="notes">Anotações</button>
        </div>
      </div>

      ${activeBookTab === 'notes'
        ? buildNotesMarkup(book)
        : `
        <section class="bs-flow-stage">
          <div class="bs-flow-field" data-bs-field-box="theme">
            <div class="bs-flow-field-head">
              <div>
                <span class="bs-flow-label">Tema do livro</span>
                <span class="bs-flow-hint">Qual o assunto principal do livro? (Resuma em um parágrafo claro e direto).</span>
              </div>
              ${renderFieldModeToggle('theme', themeMode, Boolean(s.theme.trim()), countHandwritingStrokes(s.themeHandwriting) > 0)}
            </div>
            <div class="bs-flow-field-body" data-bs-field-body>${renderFieldBodyMarkup(themeDesc, themeMode)}</div>
          </div>

          <div class="bs-flow-field" data-bs-field-box="thesis">
            <div class="bs-flow-field-head">
              <div>
                <span class="bs-flow-label">Tese do autor</span>
                <span class="bs-flow-hint">O que o autor quer ensinar com a mensagem do livro? Qual é a ideia central que ele defende?</span>
              </div>
              ${renderFieldModeToggle('thesis', thesisMode, Boolean(s.thesis.trim()), countHandwritingStrokes(s.thesisHandwriting) > 0)}
            </div>
            <div class="bs-flow-field-body" data-bs-field-body>${renderFieldBodyMarkup(thesisDesc, thesisMode)}</div>
          </div>
        </section>

        <section class="bs-chapters-section">
          <div class="bs-chapters-head">
            <div>
              <h2>Argumentos por capítulo</h2>
              <p>Mapeie os argumentos de cada capítulo que provam a tese do autor e detalhe as seções internas.</p>
            </div>
            <button type="button" class="rp-primary-btn rp-btn-sm" data-bs-add-chapter>+ Adicionar capítulo</button>
          </div>

          ${s.chapters.length ? `
            <div class="bs-chapters-list">
              ${s.chapters.map((ch, idx) => {
                const chKey = `ch:${ch.id}`;
                const chDesc = getFieldDescriptor(book, chKey);
                const chMode = resolveFieldMode(chKey, chDesc);
                if (activeBookTab === 'flow' && chMode === 'handwriting') padsToMount.push(chKey);
                return `
                <article class="bs-chapter-card" data-ch-card="${escapeHtml(ch.id)}">
                  <div class="bs-chapter-card-head">
                    <button type="button" class="bs-grip" data-bs-grip="chapter" aria-label="Mover capítulo ${idx + 1} de ${s.chapters.length}. Arraste ou use as setas para cima e para baixo" title="Arraste para mover">${GRIP_ICON}</button>
                    <span class="bs-chapter-index">${String(idx + 1).padStart(2, '0')}</span>
                    <input type="text" class="bs-chapter-title-input" data-bs-ch-title="${escapeHtml(ch.id)}" value="${escapeHtml(ch.title)}" placeholder="Título do capítulo (ex.: Capítulo 1 — A fé verdadeira)" aria-label="Título do capítulo ${idx + 1}">
                    <span class="bs-chapter-count">${ch.sections.length} ${ch.sections.length === 1 ? 'seção' : 'seções'}</span>
                    <div class="bs-chapter-card-actions">
                      <button type="button" class="rp-icon-btn is-danger" data-bs-del-chapter="${escapeHtml(ch.id)}" aria-label="Remover capítulo" title="Remover capítulo">✕</button>
                    </div>
                  </div>

                  <div class="bs-flow-field" data-bs-field-box="${escapeHtml(chKey)}">
                    <div class="bs-flow-field-head is-compact">
                      <span class="bs-flow-hint">Argumento central deste capítulo que prova a tese principal</span>
                      ${renderFieldModeToggle(chKey, chMode, Boolean(ch.argument.trim()), countHandwritingStrokes(ch.argumentHandwriting) > 0)}
                    </div>
                    <div class="bs-flow-field-body" data-bs-field-body>${renderFieldBodyMarkup(chDesc, chMode)}</div>
                  </div>

                  <div class="bs-sections-list">
                    ${ch.sections.map((sec, sIdx) => {
                      const secKey = `sec:${ch.id}:${sec.id}`;
                      const secDesc = getFieldDescriptor(book, secKey);
                      const secMode = resolveFieldMode(secKey, secDesc);
                      if (activeBookTab === 'flow' && secMode === 'handwriting') padsToMount.push(secKey);
                      return `
                      <div class="bs-section-row" data-sec-row="${escapeHtml(sec.id)}">
                        <button type="button" class="bs-grip" data-bs-grip="section" aria-label="Mover seção ${sIdx + 1} do capítulo ${idx + 1}. Arraste ou use as setas para cima e para baixo" title="Arraste para mover, inclusive para outro capítulo">${GRIP_ICON}</button>
                        <div class="bs-section-inputs" data-bs-field-box="${escapeHtml(secKey)}">
                          <div class="bs-section-head-row">
                            <input type="text" data-bs-sec-name data-ch-id="${escapeHtml(ch.id)}" data-sec-id="${escapeHtml(sec.id)}" value="${escapeHtml(sec.name)}" placeholder="Nome da Seção ${sIdx + 1} do capítulo" aria-label="Nome da seção ${sIdx + 1}">
                            ${renderFieldModeToggle(secKey, secMode, Boolean(sec.argument.trim()), countHandwritingStrokes(sec.argumentHandwriting) > 0)}
                            <button type="button" class="rp-icon-btn is-danger" data-bs-del-section data-ch-id="${escapeHtml(ch.id)}" data-sec-id="${escapeHtml(sec.id)}" aria-label="Remover seção" title="Remover seção">✕</button>
                          </div>
                          <div class="bs-flow-field-body" data-bs-field-body>${renderFieldBodyMarkup(secDesc, secMode)}</div>
                        </div>
                      </div>
                    `;
                    }).join('')}
                  </div>

                  <button type="button" class="rp-link-btn bs-add-section-btn" data-bs-add-section="${escapeHtml(ch.id)}">+ Adicionar seção</button>
                </article>
              `;
              }).join('')}
            </div>
          ` : `
            <div class="rp-empty-inline">
              Nenhum capítulo adicionado ainda. Clique em <strong>+ Adicionar capítulo</strong> para começar a mapear o livro.
            </div>
          `}
        </section>
      `}
    `;
    mountFinishedField(book);
    renderGoalPanel(book);
    mountReadingPanel(book);
    settleCovers(main);
    for (const key of padsToMount) {
      mountInlineFieldPad(book, key);
    }
    mountNotes(book);
    if (!canEdit(book)) lockDetail(main);
    mountTagRow(main, book.id);
  }

  // As tags ficam em uma linha que rola para o lado; a última aparece enquanto se adiciona outra.
  let tagScroll = { bookId: null, left: 0 };
  function mountTagRow(main, bookId) {
    const row = main.querySelector('[data-bs-hero-tag-row]');
    if (!row) return;
    const update = () => {
      const rest = row.scrollWidth - row.clientWidth - row.scrollLeft;
      row.classList.toggle('has-more-left', row.scrollLeft > 2);
      row.classList.toggle('has-more-right', rest > 2);
    };
    row.scrollLeft = isHeroTagEditorOpen ? row.scrollWidth : tagScroll.bookId === bookId ? tagScroll.left : 0;
    tagScroll = { bookId, left: row.scrollLeft };
    row.addEventListener('scroll', () => { tagScroll = { bookId, left: row.scrollLeft }; update(); }, { passive: true });
    row.addEventListener('wheel', event => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || row.scrollWidth <= row.clientWidth) return;
      event.preventDefault();
      row.scrollLeft += event.deltaY;
    }, { passive: false });
    new ResizeObserver(update).observe(row);
    update();
  }

  // Livro recebido só para leitura: os textos podem ser lidos e copiados, mas não alterados.
  function lockDetail(main) {
    for (const field of main.querySelectorAll('textarea, input')) field.readOnly = true;
    for (const control of main.querySelectorAll('select, [data-bs-quick-rating], [data-bs-hero-finished] :is(input, button)')) control.disabled = true;
    for (const control of main.querySelectorAll('[data-bs-add-chapter], [data-bs-add-section], [data-bs-del-note], [data-bs-del-chapter], [data-bs-del-section], [data-bs-grip], [data-bs-hero-tag-toggle], [data-bs-hero-tag-remove]')) control.remove();
    for (const pad of main.querySelectorAll('[data-bs-inline-hw]')) pad.inert = true;
  }

  function render() {
    if (!screen) return;
    if (!screen.hidden) syncNav('books');
    destroyHandwritingPad();
    readingPanel = finishedField = null;
    const main = screen.querySelector('[data-bs-main]');
    if (!main) return;
    if (activeBookId) {
      const book = getBooks().find(b => b.id === activeBookId);
      if (book) {
        renderBookDetail(main, book);
        return;
      }
      activeBookId = null;
    }
    renderShelf(main);
  }

  function editSpine(book) {
    const { spineWidth, spineHeight, palette } = getBookVisualMetrics(book);
    openSpineDialog({
      book,
      coverUrl: safeHttpsUrl(book.coverUrl || ''),
      width: spineWidth,
      height: spineHeight,
      escapeHtml,
      loadImage: url => loadSpineArtImage(url, resolveCorsCoverImage),
      paint: (preview, img, crop) => applySpineVisualResult(preview, desenharLombada(preview.querySelector('canvas'), img, palette, null, crop)),
      onSave: spineCrop => {
        if (!flushBookSave(book.id, current => ({ ...current, spineCrop: spineCrop || undefined }))) return false;
        renderShelfGridOnly();
        showToast(spineCrop ? 'Lombada personalizada.' : 'Lombada padrão restaurada.');
        return true;
      }
    });
  }

  function manageTags() {
    const redraw = () => {
      const top = screen.scrollTop;
      render();
      screen.scrollTop = top;
    };
    openTagManager({
      getBooks, canEdit, escapeHtml, confirmDialog, showToast,
      onApply: books => {
        if (!saveBooks(books)) return false;
        redraw();
        return true;
      },
      onRenamed: (from, to) => {
        if (collapsedGroups.has(`tags:tag:${from}`)) collapsedGroups.add(`tags:tag:${to}`);
      },
      onClose: () => {
        redraw();
        screen.querySelector('[data-bs-manage-tags]')?.focus({ preventScroll: true });
      }
    });
  }

  function openBookDialog(existing = null, shelf = null) {
    // Livro novo começa com o que a prateleira de origem define.
    const initial = existing || shelf?.book || {};
    const defaultStatus = initial.status || 'reading';
    const hasExtraFields = Boolean(initial.notes || initial.finishedAt);
    const dialog = document.createElement('dialog');
    dialog.className = 'app-modal-dialog bs-modal-dialog';
    dialog.innerHTML = `
      <form class="app-modal-card bs-modal-card" novalidate>
        <div class="rp-modal-head">
          <h2>${existing ? 'Editar livro' : 'Adicionar livro'}</h2>
          <button type="button" class="rp-icon-btn" data-bs-modal-cancel aria-label="Fechar">✕</button>
        </div>
        ${shelf?.label ? `<p class="bs-shelf-origin">Na prateleira <strong>${escapeHtml(shelf.label)}</strong></p>` : ''}

        <div class="bs-lookup-box">
          <div class="bs-lookup-row">
            <input type="search" data-bs-lookup-query placeholder="Buscar por título, autor ou ISBN..." value="${escapeHtml(existing ? `${existing.title} ${existing.author || ''}`.trim() : '')}">
            <button type="button" class="rp-secondary-btn rp-btn-sm" data-bs-lookup-btn>Buscar</button>
          </div>
          <div class="bs-lookup-results" data-bs-lookup-results hidden></div>
          <div class="bs-picked-preview" data-bs-picked-preview ${existing?.coverUrl ? '' : 'hidden'}>
            ${existing?.coverUrl ? `<div class="bs-lookup-thumb"><img src="${escapeHtml(existing.coverUrl)}" alt="" referrerpolicy="no-referrer"></div>` : ''}
            <div class="bs-lookup-copy">
              <strong>${escapeHtml(existing?.title || '')}</strong>
              <span>${escapeHtml([initial.author, initial.publisher, initial.pages ? `${initial.pages} págs.` : '', initial.year].filter(Boolean).join(' · '))}</span>
            </div>
            <button type="button" class="rp-icon-btn bs-picked-clear" data-bs-clear-preview aria-label="Remover capa selecionada" title="Remover capa">✕</button>
          </div>
        </div>

        <div class="bs-form-grid">
          <label class="rp-field bs-span-2">
            <span>Título</span>
            <input type="text" name="title" maxlength="180" required value="${escapeHtml(existing?.title || '')}">
          </label>
          <label class="rp-field bs-span-2">
            <span>Autor(es)</span>
            <input type="text" name="author" maxlength="160" value="${escapeHtml(initial.author || '')}">
          </label>
          <label class="rp-field">
            <span>Status</span>
            <select name="status">
              ${STATUS_OPTIONS.map(opt => `<option value="${opt.id}" ${defaultStatus === opt.id ? 'selected' : ''}>${opt.label}</option>`).join('')}
            </select>
          </label>
          <label class="rp-field">
            <span>Avaliação</span>
            <select name="rating">
              <option value="0" ${!(initial.rating) ? 'selected' : ''}>Sem nota</option>
              ${[5, 4, 3, 2, 1].map(n => `<option value="${n}" ${Number(initial.rating) === n ? 'selected' : ''}>${n} ${n === 1 ? 'estrela' : 'estrelas'}</option>`).join('')}
            </select>
          </label>
          <div class="bs-form-grid-3 bs-span-2">
            <label class="rp-field">
              <span>Ano</span>
              <input type="number" name="year" min="1000" max="2100" value="${escapeHtml(initial.year || '')}">
            </label>
            <label class="rp-field">
              <span>Páginas</span>
              <input type="number" name="pages" min="1" max="20000" value="${escapeHtml(initial.pages || '')}">
            </label>
            <label class="rp-field">
              <span>Editora</span>
              <input type="text" name="publisher" maxlength="120" value="${escapeHtml(initial.publisher || '')}">
            </label>
          </div>
          <div class="rp-field bs-span-2 bs-modal-tags-field">
            <label for="bs-modal-tag-input">Tags (opcional)</label>
            <div class="bs-tags-editor" data-bs-modal-tags-editor>
              <div class="bs-tags-chips" data-bs-modal-tag-chips></div>
              <div class="bs-tags-input-row">
                <input id="bs-modal-tag-input" type="text" data-bs-modal-tag-input maxlength="80" placeholder="Ex.: Teologia, Apologética, Vida cristã (Enter ou vírgula)">
                <button type="button" class="rp-secondary-btn rp-btn-sm" data-bs-modal-tag-add>Adicionar</button>
              </div>
              <div class="bs-tags-suggestions" data-bs-modal-tag-suggestions hidden></div>
            </div>
          </div>
        </div>

        <details class="bs-more-details" ${hasExtraFields ? 'open' : ''}>
          <summary>Mais detalhes (ISBN, encerramento, capa e notas)</summary>
          <div class="bs-form-grid bs-more-details-grid">
            <label class="rp-field">
              <span>ISBN</span>
              <input type="text" name="isbn" maxlength="20" value="${escapeHtml(existing?.isbn || '')}">
            </label>
            <div class="rp-field bs-finished-field" data-bs-modal-finished>
              ${finishedFieldMarkup(initial.finishedAt, { id: 'bs-finished-at-input', label: 'Encerramento da leitura', attributes: 'name="finishedAt"' })}
            </div>
            <label class="rp-field bs-span-2">
              <span>URL da capa (HTTPS)</span>
              <input type="url" name="coverUrl" placeholder="https://..." value="${escapeHtml(existing?.coverUrl || '')}">
            </label>
            <label class="rp-field bs-span-2">
              <span>Observações rápidas</span>
              <textarea name="notes" rows="2" maxlength="600" placeholder="Impressões iniciais, edição lida...">${escapeHtml(existing?.notes || '')}</textarea>
            </label>
          </div>
        </details>

        <div class="rp-modal-error" data-bs-modal-error hidden></div>

        <div class="app-modal-actions">
          <button type="button" class="rp-secondary-btn" data-bs-modal-cancel>Cancelar</button>
          <button type="submit" class="rp-primary-btn">${existing ? 'Salvar alterações' : 'Adicionar à estante'}</button>
        </div>
      </form>
    `;
    document.body.append(dialog);

    const form = dialog.querySelector('form');
    const detailsEl = dialog.querySelector('.bs-more-details');
    const lookupInput = dialog.querySelector('[data-bs-lookup-query]');
    const lookupBtn = dialog.querySelector('[data-bs-lookup-btn]');
    const resultsBox = dialog.querySelector('[data-bs-lookup-results]');
    const pickedPreview = dialog.querySelector('[data-bs-picked-preview]');
    const errorEl = dialog.querySelector('[data-bs-modal-error]');
    const tagInput = dialog.querySelector('[data-bs-modal-tag-input]');
    const tagAddBtn = dialog.querySelector('[data-bs-modal-tag-add]');
    const tagChipsBox = dialog.querySelector('[data-bs-modal-tag-chips]');
    const tagSuggestionsBox = dialog.querySelector('[data-bs-modal-tag-suggestions]');
    const existingLibraryTags = collectAllTags(getBooks());
    let modalTags = normalizeTags(initial.tags);
    let amazonUrlFromLookup = existing?.amazonUrl || '';
    let lookupController = null;

    const renderModalTags = () => {
      if (tagChipsBox) {
        tagChipsBox.innerHTML = modalTags.map(tag => `
          <span class="bs-tag-pill">
            <span class="bs-tag-pill-text"># ${escapeHtml(tag)}</span>
            <button type="button" class="bs-tag-pill-remove" data-bs-modal-tag-remove="${escapeHtml(tag)}" aria-label="Remover tag ${escapeHtml(tag)}" title="Remover">×</button>
          </span>
        `).join('');
        tagChipsBox.hidden = !modalTags.length;
      }
      if (tagSuggestionsBox) {
        const available = existingLibraryTags.filter(
          t => !modalTags.some(mt => mt.toLowerCase() === t.toLowerCase())
        );
        if (available.length) {
          tagSuggestionsBox.hidden = false;
          tagSuggestionsBox.innerHTML = `
            <span class="bs-tags-suggest-label">Existentes:</span>
            ${available.slice(0, 12).map(t => `
              <button type="button" class="bs-tag-suggest-btn" data-bs-modal-tag-pick="${escapeHtml(t)}">+ ${escapeHtml(t)}</button>
            `).join('')}
          `;
        } else {
          tagSuggestionsBox.hidden = true;
          tagSuggestionsBox.innerHTML = '';
        }
      }
    };

    const addModalTagRaw = raw => {
      const incoming = normalizeTags(raw);
      if (!incoming.length) return;
      modalTags = normalizeTags([...modalTags, ...incoming]);
      renderModalTags();
    };

    tagAddBtn?.addEventListener('click', () => {
      if (!tagInput) return;
      addModalTagRaw(tagInput.value);
      tagInput.value = '';
      tagInput.focus();
    });
    tagInput?.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ',') {
        event.preventDefault();
        addModalTagRaw(tagInput.value);
        tagInput.value = '';
      }
    });
    tagChipsBox?.addEventListener('click', event => {
      const btn = event.target.closest('[data-bs-modal-tag-remove]');
      if (!btn) return;
      const target = String(btn.dataset.bsModalTagRemove || '').toLowerCase();
      modalTags = modalTags.filter(t => t.toLowerCase() !== target);
      renderModalTags();
    });
    tagSuggestionsBox?.addEventListener('click', event => {
      const btn = event.target.closest('[data-bs-modal-tag-pick]');
      if (!btn) return;
      addModalTagRaw(btn.dataset.bsModalTagPick);
    });
    renderModalTags();

    bindFinishedField(dialog.querySelector('[data-bs-modal-finished]'));

    const updatePickedPreview = item => {
      if (!pickedPreview) return;
      const meta = [item.author, item.publisher, item.pages ? `${item.pages} págs.` : '', item.year].filter(Boolean).join(' · ');
      const cover = safeHttpsUrl(item.coverUrl || '');
      pickedPreview.innerHTML = `
        ${cover ? `<div class="bs-lookup-thumb"><img src="${escapeHtml(cover)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()"></div>` : ''}
        <div class="bs-lookup-copy">
          <strong>${escapeHtml(item.title || '')}</strong>
          <span>${escapeHtml(meta || 'Metadados importados')}</span>
        </div>
        <button type="button" class="rp-icon-btn bs-picked-clear" data-bs-clear-preview aria-label="Remover capa selecionada" title="Remover capa">✕</button>
      `;
      pickedPreview.hidden = false;
    };

    pickedPreview.addEventListener('click', event => {
      if (event.target.closest('[data-bs-clear-preview]')) {
        form.elements.coverUrl.value = '';
        pickedPreview.hidden = true;
      }
    });

    const runLookup = async () => {
      const q = lookupInput.value.trim();
      if (q.length < 2) {
        resultsBox.hidden = false;
        resultsBox.innerHTML = '<div class="bs-lookup-empty">Digite pelo menos 2 caracteres para buscar.</div>';
        return;
      }
      lookupController?.abort();
      lookupController = new AbortController();
      lookupBtn.disabled = true;
      resultsBox.hidden = false;
      resultsBox.innerHTML = '<div class="bs-lookup-empty">Buscando livro e metadados...</div>';
      try {
        const data = await lookupBooks(q, lookupController.signal);
        const items = Array.isArray(data?.results) ? data.results : [];
        if (!items.length) {
          resultsBox.innerHTML = '<div class="bs-lookup-empty">Nenhum resultado relevante encontrado. Preencha manualmente abaixo.</div>';
          return;
        }
        resultsBox.innerHTML = items.map((item, idx) => {
          const meta = [item.author, item.publisher, item.pages ? `${item.pages} págs.` : '', item.year].filter(Boolean).join(' · ') || item.source;
          return `
            <button type="button" class="bs-lookup-item" data-bs-pick-result="${idx}">
              <span class="bs-lookup-thumb">
                ${item.coverUrl
                  ? `<img src="${escapeHtml(item.coverUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`
                  : '<span class="bs-lookup-no-cover" aria-hidden="true">Livro</span>'}
              </span>
              <span class="bs-lookup-copy">
                <strong>${escapeHtml(item.title)}</strong>
                <span>${escapeHtml(meta)}</span>
              </span>
            </button>
          `;
        }).join('');
        resultsBox.querySelectorAll('[data-bs-pick-result]').forEach(btn => {
          btn.addEventListener('click', () => {
            const picked = items[Number(btn.dataset.bsPickResult)];
            if (!picked) return;
            form.elements.title.value = picked.title || '';
            // Vale o que o catálogo trouxe; o que ele não sabe não apaga o que já havia, e a grafia da prateleira fica.
            const kept = (field, value) => shelf && sameName(initial[field], value) ? initial[field] : value || initial[field] || '';
            form.elements.author.value = kept('author', picked.author);
            form.elements.year.value = picked.year || initial.year || '';
            form.elements.pages.value = picked.pages || initial.pages || '';
            form.elements.publisher.value = kept('publisher', picked.publisher);
            form.elements.isbn.value = picked.isbn || '';
            form.elements.coverUrl.value = picked.coverUrl || '';
            amazonUrlFromLookup = picked.amazonUrl || '';
            resultsBox.hidden = true;
            updatePickedPreview(picked);
            showToast('Metadados importados para o formulário.');
          });
        });
      } catch (err) {
        if (err?.name === 'AbortError') return;
        resultsBox.innerHTML = `<div class="bs-lookup-empty is-error">${navigator.onLine === false ? 'Você está sem internet.' : 'Os catálogos de livros não responderam agora. Tente de novo em instantes.'} Se preferir, preencha manualmente abaixo.</div>`;
      } finally {
        lookupBtn.disabled = false;
      }
    };

    lookupBtn.addEventListener('click', runLookup);
    lookupInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        runLookup();
      }
    });

    const closeModal = () => {
      lookupController?.abort();
      dialog.close();
      dialog.remove();
    };
    dialog.querySelectorAll('[data-bs-modal-cancel]').forEach(btn => btn.addEventListener('click', closeModal));
    dialog.addEventListener('cancel', () => { lookupController?.abort(); dialog.remove(); });
    dialog.addEventListener('click', event => { if (event.target === dialog) closeModal(); });

    form.addEventListener('submit', event => {
      event.preventDefault();
      errorEl.hidden = true;
      const title = form.elements.title.value.trim();
      if (!title) {
        errorEl.textContent = 'Informe o título do livro.';
        errorEl.hidden = false;
        form.elements.title.focus();
        return;
      }
      const rawCover = form.elements.coverUrl.value.trim();
      const coverUrl = rawCover ? safeHttpsUrl(rawCover) : '';
      if (rawCover && !coverUrl) {
        errorEl.textContent = 'A URL da capa precisa começar com https://';
        errorEl.hidden = false;
        if (detailsEl) detailsEl.open = true;
        form.elements.coverUrl.focus();
        return;
      }
      const author = form.elements.author.value.trim();
      const yearNum = Number(form.elements.year.value);
      const year = Number.isInteger(yearNum) && yearNum >= 1000 && yearNum <= 2100 ? yearNum : null;
      const pagesNum = Number(form.elements.pages.value);
      const pages = Number.isInteger(pagesNum) && pagesNum >= 1 && pagesNum <= 20000 ? pagesNum : null;
      const publisher = form.elements.publisher.value.trim();
      const isbn = form.elements.isbn.value.trim().replace(/[^0-9Xx-]/g, '').slice(0, 20);
      const status = STATUS_LABEL[form.elements.status.value] ? form.elements.status.value : 'reading';
      const rating = Math.min(5, Math.max(0, Number(form.elements.rating.value) || 0));
      const finishedAt = sanitizeBookDate(form.elements.finishedAt.value, true);
      const notes = form.elements.notes.value.trim();
      if (tagInput?.value.trim()) {
        modalTags = normalizeTags([...modalTags, ...normalizeTags(tagInput.value)]);
        tagInput.value = '';
      }
      const tags = normalizeTags(modalTags);
      const amazonUrl = amazonUrlFromLookup || buildAmazonUrl({ title, author, isbn });

      const booksList = getBooks();
      const nowIso = new Date().toISOString();
      if (existing) {
        const updated = booksList.map(b => b.id === existing.id ? {
          ...b,
          title,
          author,
          year,
          pages,
          publisher,
          isbn,
          coverUrl,
          amazonUrl,
          status,
          rating,
          tags,
          finishedAt,
          notes,
          updatedAt: nowIso
        } : b);
        if (!saveBooks(updated)) return;
        if (status === 'read' && existing.status !== 'read') playChapterChime();
        showToast('Dados do livro atualizados.');
      } else {
        const created = {
          id: makeId('book'),
          title,
          author,
          year,
          pages,
          publisher,
          isbn,
          coverUrl,
          amazonUrl,
          status,
          rating,
          tags,
          finishedAt,
          notes,
          typedNotes: '',
          handwriting: undefined,
          summary: { theme: '', thesis: '', chapters: [] },
          createdAt: nowIso,
          updatedAt: nowIso
        };
        booksList.unshift(created);
        if (!saveBooks(booksList)) return;
        closeModal();
        showNewBook(created, shelf?.groupKey);
        showToast(`“${title}” adicionado à estante.`);
        return;
      }
      closeModal();
      render();
    });

    dialog.showModal();
    lookupInput.focus();
  }

  // O mesmo livro aparece em mais de uma prateleira quando tem várias tags.
  const shelfItems = () => new Map([...screen.querySelectorAll('[data-bs-grid-host] :is(.bs-spine-wrap, .bs-shelf-cover-wrap, .bs-card, .bs-add-slot)')]
    .map(node => [`${node.closest('[data-bs-group-section]')?.dataset.bsGroupSection || ''}|${node.querySelector('[data-bs-open-book]')?.dataset.bsOpenBook || '+'}`, node]));

  /** Continua na estante: os vizinhos abrem espaço e o livro novo pousa no lugar dele. */
  function showNewBook(book, groupKey = '') {
    const before = new Map([...shelfItems()].map(([id, node]) => [id, node.getBoundingClientRect()]));
    // O livro novo precisa aparecer, mesmo com um filtro, uma busca ou um grupo recolhido no caminho.
    activeBookId = null;
    if (statusFilter !== book.status) statusFilter = 'all';
    searchQuery = '';
    if (groupBy !== 'none') for (const group of groupBooks([book], groupBy)) collapsedGroups.delete(`${groupBy}:${group.key}`);
    const top = screen.scrollTop;
    render();
    screen.scrollTop = top;
    const items = shelfItems(), node = items.get(`${groupKey}|${book.id}`) || [...items].find(([id]) => id.endsWith(`|${book.id}`))?.[1];
    if (!node) return;
    const box = node.getBoundingClientRect();
    if (box.top < 70 || box.bottom > innerHeight - 20) node.scrollIntoView({ block: 'center' });
    const moved = screen.scrollTop - top;
    node.classList.add('is-just-added');
    node.addEventListener('animationend', event => { if (event.animationName === 'bs-just-added') node.classList.remove('is-just-added'); });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const [id, other] of items) {
      const was = before.get(id), now = other.getBoundingClientRect();
      if (other === node || !was) continue;
      const x = was.left - now.left, y = was.top - moved - now.top;
      if (Math.abs(x) + Math.abs(y) > 1) other.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
    node.animate([
      { opacity: 0, transform: 'translateY(-90px) rotate(-5deg) scale(1.06)', easing: 'cubic-bezier(0.4, 0, 0.7, 1)' },
      { opacity: 1, transform: 'translateY(0) rotate(0) scale(1)', offset: 0.62, easing: 'ease-out' },
      { transform: 'translateY(-9px) rotate(1deg)', offset: 0.78, easing: 'ease-in' },
      { opacity: 1, transform: 'none' }
    ], { duration: 780, delay: 260, fill: 'backwards' });
  }

  function open() {
    ensureScreen();
    render();
    screen.hidden = false;
    document.body.classList.add('bookshelf-open');
    fitAddSlots(screen);
    fitSpineLabels(screen);
    syncNav('books');
  }

  function close() {
    closeCardMenus();
    flushPendingTextSave();
    destroyHandwritingPad();
    resetFieldViews();
    if (screen) screen.hidden = true;
    document.body.classList.remove('bookshelf-open');
    syncNav();
  }

  /** `field`: anotação a mostrar ao abrir (campo do resumo, 'notes', 'general' ou 'note:<seção>'). `details`: com a ficha aberta, para quem veio de uma meta. */
  function openBookById(bookId, field = '', { details = false } = {}) {
    flushPendingTextSave();
    const list = getBooks();
    const exists = bookId && list.some(b => b.id === bookId);
    destroyHandwritingPad();
    resetFieldViews();
    activeBookId = exists ? bookId : null;
    heroOpen = details;
    if (exists) writeLastOpenedBookId(bookId);
    activeBookTab = isNoteField(field) ? 'notes' : 'flow';
    if (field) fieldModes.set(field, 'text');
    if (field.startsWith('note:')) openNotes = new Set([field.slice(5)]);
    open();
    if (field && exists) requestAnimationFrame(() => {
      const target = screen.querySelector(field === 'notes' ? '.bs-hero-notes' : `[data-bs-field-box="${CSS.escape(field)}"]`);
      if (!target) return;
      // Título do capítulo e nome da seção ficam acima do campo.
      (target.closest('.bs-section-row') || target.closest('[data-ch-card], [data-note-card]')?.querySelector('.bs-chapter-card-head') || target).scrollIntoView({ block: target.offsetHeight > innerHeight / 2 || /^(?:ch|note):/.test(field) ? 'start' : 'center' });
      target.classList.add('is-search-hit');
      setTimeout(() => target.classList.remove('is-search-hit'), 2800);
    });
  }

  /** Todos os livros: o último aberto e depois os editados mais recentemente. */
  function getBookSummaries() {
    const lastId = readLastOpenedBookId(), changed = book => String(book.updatedAt || book.createdAt || '');
    return [...getBooks()]
      .sort((a, b) => (b.id === lastId) - (a.id === lastId) || changed(b).localeCompare(changed(a)))
      .map(book => ({
        id: book.id,
        title: book.title || 'Livro sem título',
        author: book.author || '',
        status: book.status || 'read',
        statusLabel: STATUS_LABEL[book.status] || 'Lido'
      }));
  }

  /** Livros com meta de leitura, para a tela Planos. O plano é a própria meta: nada é gravado à parte. */
  function getGoalPlans() {
    return getBooks().flatMap(book => {
      const goal = readingGoalStatus(book);
      return goal ? [{
        id: book.id,
        title: book.title || 'Livro sem título',
        author: book.author || '',
        changedAt: String(book.updatedAt || book.createdAt || ''),
        cover: renderCoverMarkup(book, escapeHtml, 'bs-cover rp-goal-cover'),
        badge: badge(book),
        canEdit: canEdit(book),
        notStarted: book.status === 'want',
        nextChapter: nextGoalChapter(book),
        goal
      }] : [];
    });
  }
  const markChapterRead = (bookId, chapter) => flushBookSave(bookId, book => ({ ...book, readChapters: addReadChapter(book.readChapters, chapter) }));
  /** Os próximos capítulos da meta, na ordem do livro. */
  function getGoalChapters(bookId, limit) {
    let book = getBooks().find(item => item.id === bookId);
    const chapters = [];
    for (let next; book && chapters.length < limit && (next = nextGoalChapter(book)); book = { ...book, readChapters: addReadChapter(book.readChapters, next) }) chapters.push(next);
    return chapters;
  }
  const startReading = bookId => flushBookSave(bookId, book => ({ ...book, status: 'reading' }));
  function openGoalEditor(bookId, onSaved) {
    const book = getBooks().find(item => item.id === bookId);
    if (book) editGoal(book, onSaved);
  }

  function getSummaryStats() {
    const list = getBooks();
    if (!list.length) return { count: 0, meta: 'Adicione seus livros' };
    const readCount = list.filter(b => b.status === 'read').length;
    return {
      count: list.length,
      meta: list.length === 1
        ? `1 livro${readCount ? ' lido' : ''}`
        : `${list.length} livros (${readCount} ${readCount === 1 ? 'lido' : 'lidos'})`
    };
  }

  // Mudança vinda de outra pessoa: quem está escrevendo continua no mesmo lugar.
  function refresh() {
    if (!screen || screen.hidden || openCardMenuId || document.querySelector('.bs-modal-dialog[open]')) return;
    if (drawing || sorting) { setTimeout(refresh, 500); return; }
    const book = activeBookId && getBooks().find(item => item.id === activeBookId);
    if (book && refreshFields(book)) return;
    const top = screen.scrollTop, active = markdownFieldOf(document.activeElement), search = screen.contains(active) && active.matches('input[type="search"]') && [active.value, active.selectionStart];
    if (screen.contains(active) && active.matches('[data-bs-hero-tag-input]')) return;
    const place = screen.contains(active) && active.matches('input, textarea') && fieldValue(active, book) !== undefined ? selectorOf(active) : '', caret = active?.selectionStart;
    render();
    screen.scrollTop = top;
    const next = search ? screen.querySelector('input[type="search"]') : place ? screen.querySelector(place) : null;
    next?.focus({ preventScroll: true });
    if (typeof next?.selectionStart === 'number') next.setSelectionRange(search ? search[1] : caret, search ? search[1] : caret);
  }
  const FIELD_NAMES = ['bsNoteGeneral', 'bsNoteTitle', 'bsNoteText', 'bsFlowTheme', 'bsFlowThesis', 'bsChTitle', 'bsChArg', 'bsSecName', 'bsSecArg', 'chId', 'secId'];
  const selectorOf = input => FIELD_NAMES.filter(name => name in input.dataset).map(name => `[data-${name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}="${CSS.escape(input.dataset[name])}"]`).join('');
  function fieldValue(input, book) {
    if (!book) return undefined;
    const s = normalizeSummary(book.summary), data = input.dataset, chapter = s.chapters.find(item => item.id === (data.bsChTitle || data.bsChArg || data.chId));
    if ('bsNoteGeneral' in data) return book.typedNotes;
    if ('bsNoteTitle' in data || 'bsNoteText' in data) { const note = book.noteSections.find(item => item.id === (data.bsNoteTitle || data.bsNoteText)); return 'bsNoteTitle' in data ? note?.title : note?.text; }
    if ('bsFlowTheme' in data) return s.theme;
    if ('bsFlowThesis' in data) return s.thesis;
    if ('bsChTitle' in data) return chapter?.title;
    if ('bsChArg' in data) return chapter?.argument;
    const section = chapter?.sections.find(item => item.id === data.secId);
    return 'bsSecName' in data ? section?.name : 'bsSecArg' in data ? section?.argument : undefined;
  }
  /** Atualiza a ficha aberta sem redesenhar. Devolve falso quando capítulos entraram, saíram ou mudaram de ordem. */
  function refreshFields(book) {
    const inputs = summaryInputs(), active = document.activeElement;
    if (!screen.contains(active) && !activeFieldPads.size) return false;
    if (activeBookTab === 'notes') {
      // Seções que entraram, saíram ou mudaram de lugar; das recolhidas, também o título e o trecho.
      const wantedNotes = book.noteSections.map(section => [section.id, ...(openNotes?.has(section.id) ? [] : Object.values(noteHeadline(section)))].join('|')).join('\n');
      const shownNotes = [...screen.querySelectorAll('[data-note-card]')].map(card => [card.dataset.noteCard, ...[...card.querySelectorAll('.bs-note-summary > :is(strong, span)')].map(node => node.textContent)].join('|')).join('\n');
      if (wantedNotes !== shownNotes) { flushPendingTextSave(); return false; }
    }
    const summary = normalizeSummary(book.summary);
    const wanted = activeBookTab === 'notes' ? '' : summary.chapters.flatMap(ch => [ch.id, ...ch.sections.map(sec => `${ch.id}:${sec.id}`)]).join('|');
    const shown = [...screen.querySelectorAll('[data-bs-ch-title], [data-bs-sec-name]')].map(input => input.dataset.bsChTitle || `${input.dataset.chId}:${input.dataset.secId}`).join('|');
    if (wanted !== shown) { flushPendingTextSave(); return false; }
    for (const input of inputs) {
      const stored = fieldValue(input, book) ?? '', known = knownText.get(input) ?? input.defaultValue, typed = input.value;
      const next = mergeText(known, typed, stored);
      knownText.set(input, stored);
      if (next !== typed) setFieldKeepingCaret(input, next);
      // O que já estava digitado e ainda não foi salvo segue junto.
      if (next !== stored) input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    for (const key of [...activeFieldPads.keys()]) {
      if (same(getFieldDescriptor(book, key)?.handwriting, knownStrokes.get(key))) continue;
      activeFieldPads.get(key).flush();
      activeFieldPads.get(key).destroy();
      activeFieldPads.delete(key);
      const host = screen.querySelector(`[data-bs-inline-hw="${CSS.escape(key)}"]`);
      if (host) host.innerHTML = '';
      mountInlineFieldPad(getBooks().find(item => item.id === book.id), key);
    }
    const title = screen.querySelector('#bookshelf-title');
    if (title) title.textContent = book.title;
    const status = screen.querySelector('[data-bs-quick-status]');
    if (status) status.value = book.status;
    showReadingPanel(book.status);
    renderGoalPanel(book);
    readingPanel?.set(readingValues(book));
    finishedField?.set(sanitizeBookDate(book.finishedAt, true));
    updateHeroMeta(book);
    for (const star of screen.querySelectorAll('[data-bs-quick-rating]')) star.classList.toggle('is-filled', Number(book.rating) >= Number(star.dataset.bsQuickRating));
    return true;
  }

  return { open, close, render, refresh, preloadCovers, getSummaryStats, openBookById, getActiveBookId: () => activeBookId || '', getBookSummaries, getGoalPlans, getGoalChapters, markChapterRead, startReading, openGoalEditor };
}
