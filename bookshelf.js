import {
  createEmbeddedHandwritingPad,
  normalizeHandwritingData,
  cloneHandwritingData,
  countHandwritingStrokes
} from './handwriting-notes.js';

export const BOOKSHELF_STORAGE_KEY = 'canvas-biblico-bookshelf-v1';

const STATUS_OPTIONS = [
  { id: 'reading', label: 'Lendo' },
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
  return '';
}

function buildDateSortKey(iso) {
  const raw = String(iso || '').trim();
  if (/^\d{4}-\d{2}$/.test(raw)) return `${raw}-01`;
  return raw;
}

function sanitizeBookDate(raw, allowMonth = false) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (allowMonth && /^\d{4}-\d{2}$/.test(trimmed)) return trimmed;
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
        summary: normalizeSummary(item.summary),
        typedNotes: String(item.typedNotes || ''),
        handwriting: item.handwriting ? cloneHandwritingData(normalizeHandwritingData(item.handwriting)) : undefined
      }));
  } catch {
    return [];
  }
}

function saveBooksToStorage(books) {
  localStorage.setItem(BOOKSHELF_STORAGE_KEY, JSON.stringify(books));
}

function countBookWords(text) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

function hasBookTypedNotes(book) {
  return Boolean(String(book?.typedNotes || '').trim());
}

function getBookHandwritingCount(book) {
  return countHandwritingStrokes(book?.handwriting);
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

function formatFieldTextForMd(text, handwriting, emptyPlaceholder = '_(preencher)_') {
  const trimmed = String(text || '').trim();
  const strokes = countHandwritingStrokes(handwriting);
  if (trimmed && strokes > 0) return `${trimmed} _(inclui manuscrito)_`;
  if (trimmed) return trimmed;
  if (strokes > 0) return `_(manuscrito salvo · ${strokes} ${strokes === 1 ? 'traço' : 'traços'})_`;
  return emptyPlaceholder;
}

export function buildBookSummaryMarkdown(book) {
  const summary = normalizeSummary(book?.summary);
  const lines = [];
  if (book?.title) {
    lines.push(`# ${book.title}${book.author ? ` — ${book.author}` : ''}`);
    lines.push('');
  }
  lines.push(`**Tema do livro** - ${formatFieldTextForMd(summary.theme, summary.themeHandwriting)}`);
  lines.push('');
  lines.push(`**Tese do autor** - ${formatFieldTextForMd(summary.thesis, summary.thesisHandwriting)}`);

  if (summary.chapters.length) {
    for (let i = 0; i < summary.chapters.length; i++) {
      const ch = summary.chapters[i];
      const headingTitle = ch.title.trim() || `Capítulo ${i + 1}`;
      lines.push('');
      lines.push(`## ${headingTitle}`);
      lines.push('');
      const chBody = formatFieldTextForMd(ch.argument, ch.argumentHandwriting, '');
      if (chBody) {
        lines.push(chBody);
        lines.push('');
      }
      const validSections = ch.sections.filter(sec => sec.name.trim() || sec.argument.trim() || countHandwritingStrokes(sec.argumentHandwriting) > 0);
      for (const sec of validSections) {
        const name = sec.name.trim() || 'Seção';
        const arg = formatFieldTextForMd(sec.argument, sec.argumentHandwriting);
        lines.push(`- **${name}**: ${arg}`);
      }
    }
  }
  const typedNotes = String(book?.typedNotes || '').trim();
  if (typedNotes) {
    lines.push('');
    lines.push('## Anotações anteriores');
    lines.push('');
    lines.push(typedNotes);
  }
  return lines.join('\n').trim() + '\n';
}

function countMappedItems(summary) {
  const s = normalizeSummary(summary);
  const chapterCount = s.chapters.length;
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

function renderCoverMarkup(book, escapeHtml, className = 'bs-cover') {
  const url = safeHttpsUrl(book?.coverUrl || '');
  const title = book?.title || 'Livro';
  const initials = title.trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || 'L';
  if (url) {
    return `<div class="${className}"><img src="${escapeHtml(url)}" alt="Capa de ${escapeHtml(title)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove();this.parentElement.classList.add('is-fallback')"><span class="bs-cover-fallback" aria-hidden="true">${escapeHtml(initials)}</span></div>`;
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

const SHELF_VIEW_OPTIONS = [
  { id: 'covers', label: 'Capas', title: 'Estante com capas de frente' },
  { id: 'spines', label: 'Lombadas', title: 'Estante com lombadas' },
  { id: 'cards', label: 'Lista', title: 'Visualização em cards' }
];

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
  syncNav = () => {}
} = {}) {
  let screen = null;
  let activeBookId = null;
  let activeBookTab = 'flow'; // 'flow' | 'preview'
  let fieldModes = new Map(); // fieldKey -> 'text' | 'handwriting'
  let statusFilter = 'all';
  let sortBy = 'recent'; // 'recent' | 'title' | 'rating' | 'year'
  let viewMode = readShelfPref(BOOKSHELF_VIEW_KEY, ['covers', 'spines', 'cards'], 'covers');
  let woodFinish = readShelfPref(BOOKSHELF_WOOD_KEY, ['oak', 'walnut', 'ebony'], 'walnut');
  let searchQuery = '';
  let saveTimer = null;
  let pendingTextSave = null; // { bookId, mutator }
  let openCardMenuId = null;
  let floatingMenuEl = null;
  let shelfResizeObserver = null;
  let lastShelfWidth = 0;
  let activeFieldPads = new Map(); // fieldKey -> embedded handwriting pad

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
    attachHeader(screen, 'bookshelf-header-nav');
    screen.addEventListener('click', handleScreenClick);
    screen.addEventListener('input', handleScreenInput);
    screen.addEventListener('change', handleScreenChange);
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
          fieldModes.clear();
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

  function flushPendingTextSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!pendingTextSave) return true;
    const { bookId, mutators } = pendingTextSave;
    pendingTextSave = null;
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
      <button type="button" class="bs-card-menu-item" role="menuitem" data-bs-edit-book="${escapeHtml(book.id)}">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
        <span>Editar dados</span>
      </button>
      <button type="button" class="bs-card-menu-item is-danger" role="menuitem" data-bs-delete-book="${escapeHtml(book.id)}">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>
        <span>Excluir livro</span>
      </button>
    `;
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    menu.addEventListener('click', handleScreenClick);
    screen.append(menu);
    floatingMenuEl = menu;
    const rect = menu.getBoundingClientRect();
    const clampedX = Math.max(10, Math.min(window.innerWidth - rect.width - 10, x));
    const clampedY = Math.max(10, Math.min(window.innerHeight - rect.height - 10, y));
    menu.style.left = `${clampedX}px`;
    menu.style.top = `${clampedY}px`;
  }

  function handleScreenContextMenu(event) {
    const bookTrigger = event.target.closest?.('.bs-spine-btn, .bs-front-book-btn');
    if (!bookTrigger) return;
    const bookId = bookTrigger.dataset.bsOpenBook;
    if (!bookId) return;
    event.preventDefault();
    openFloatingBookMenu(bookId, event.clientX, event.clientY);
  }

  function handleScreenChange(event) {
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
      scheduleSaveStatus(ok ? 'Salvo' : 'Erro ao salvar');
      if (ok) showToast(`Status alterado para ${STATUS_LABEL[nextStatus] || nextStatus}.`);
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

    const addBtn = event.target.closest('[data-bs-add]');
    if (addBtn) {
      closeCardMenus();
      openBookDialog();
      return;
    }

    const filterBtn = event.target.closest('[data-bs-filter]');
    if (filterBtn) {
      closeCardMenus();
      statusFilter = filterBtn.dataset.bsFilter;
      render();
      return;
    }

    const openBookBtn = event.target.closest('[data-bs-open-book]');
    if (openBookBtn) {
      closeCardMenus();
      destroyHandwritingPad();
      fieldModes.clear();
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
      fieldModes.clear();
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
            fieldModes.clear();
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
      const nextTab = tabBtn.dataset.bsTab === 'preview' ? 'preview' : 'flow';
      const jumpField = tabBtn.dataset.bsFocusField || '';
      if (jumpField) fieldModes.set(jumpField, 'handwriting');
      if (nextTab !== activeBookTab || jumpField) {
        destroyHandwritingPad();
        activeBookTab = nextTab;
        render();
        if (jumpField) {
          requestAnimationFrame(() => {
            screen?.querySelector(`[data-bs-field-box="${CSS.escape(jumpField)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        }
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
      const book = getBooks().find(b => b.id === activeBookId);
      if (book) swapFlowFieldBody(book, fieldKey, nextMode);
      return;
    }

    const copyMdBtn = event.target.closest('[data-bs-copy-md]');
    if (copyMdBtn && activeBookId) {
      flushPendingTextSave();
      const book = getBooks().find(b => b.id === activeBookId);
      if (!book) return;
      const md = buildBookSummaryMarkdown(book);
      navigator.clipboard?.writeText(md).then(
        () => showToast('Resumo em Markdown copiado.'),
        () => showToast('Não foi possível copiar automaticamente.')
      );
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

    const moveChBtn = event.target.closest('[data-bs-move-chapter]');
    if (moveChBtn && activeBookId) {
      flushPendingTextSave();
      const chId = moveChBtn.dataset.bsMoveChapter;
      const dir = moveChBtn.dataset.dir === 'up' ? -1 : 1;
      flushBookSave(activeBookId, book => {
        const s = normalizeSummary(book.summary);
        const idx = s.chapters.findIndex(c => c.id === chId);
        const target = idx + dir;
        if (idx >= 0 && target >= 0 && target < s.chapters.length) {
          [s.chapters[idx], s.chapters[target]] = [s.chapters[target], s.chapters[idx]];
        }
        return { ...book, summary: s };
      });
      render();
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
      .filter(b => !q || `${b.title || ''} ${b.author || ''} ${b.publisher || ''}`.toLowerCase().includes(q))
      .sort((a, b) => {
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
        const aDate = buildDateSortKey(a.finishedAt || a.startedAt || a.updatedAt || a.createdAt || '');
        const bDate = buildDateSortKey(b.finishedAt || b.startedAt || b.updatedAt || b.createdAt || '');
        return String(bDate).localeCompare(String(aDate));
      });
  }

  function buildShelfMetaCaption(book) {
    const stats = countMappedItems(book.summary);
    const flowLabel = stats.chapterCount > 0
      ? `${stats.chapterCount} ${stats.chapterCount === 1 ? 'capítulo' : 'capítulos'}`
      : (stats.hasCore ? 'Em resumo' : 'Resumo pendente');
    const dateLabel = book.status === 'read' && book.finishedAt
      ? `Lido em ${formatDatePtBr(book.finishedAt, { compact: true })}`
      : book.status === 'reading' && book.startedAt
        ? `Iniciado em ${formatDatePtBr(book.startedAt, { compact: true })}`
        : (book.year ? `Publicado em ${book.year}` : '');
    return { stats, flowLabel, dateLabel };
  }

  function packBooksIntoShelves(booksList, mode, availWidth) {
    const usable = Math.max(240, availWidth - 64);
    const rows = [];
    if (mode === 'spines') {
      const gap = 5;
      const decorReserve = usable >= 520 ? 74 : 0;
      let current = [];
      let used = 0;
      for (let i = 0; i < booksList.length; i++) {
        const book = booksList[i];
        const { spineWidth } = getBookVisualMetrics(book);
        const limit = rows.length === 0 ? usable - decorReserve : usable;
        const nextUsed = current.length ? used + gap + spineWidth : spineWidth;
        if (current.length && nextUsed > limit) {
          rows.push(current);
          current = [book];
          used = spineWidth;
        } else {
          current.push(book);
          used = nextUsed;
        }
      }
      if (current.length) rows.push(current);
    } else {
      const coverW = usable < 460 ? 104 : 122;
      const gap = usable < 460 ? 14 : 22;
      const perRow = Math.max(2, Math.floor((usable + gap) / (coverW + gap)));
      for (let i = 0; i < booksList.length; i += perRow) {
        rows.push(booksList.slice(i, i + perRow));
      }
    }
    return rows;
  }

  function buildSpineItemMarkup(book, paletteOverride = null) {
    const metrics = getBookVisualMetrics(book);
    const palette = paletteOverride || metrics.palette;
    const { spineWidth, spineHeight, authorShort } = metrics;
    const { flowLabel, dateLabel } = buildShelfMetaCaption(book);
    const statusLabel = STATUS_LABEL[book.status] || 'Lido';
    const coverSrc = safeHttpsUrl(book.coverUrl || '');
    const ribbonHtml = book.status === 'reading' ? '<span class="bs-spine-ribbon" aria-hidden="true"></span>' : '';
    const readDotHtml = book.status === 'read' ? '<span class="bs-spine-foil-dot" aria-hidden="true"></span>' : '';
    const jacketHtml = coverSrc
      ? `<span class="bs-spine-jacket" aria-hidden="true"><img src="${escapeHtml(coverSrc)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('.bs-spine-btn')?.classList.remove('has-cover');this.parentElement.remove();"><span class="bs-spine-jacket-scrim"></span></span>`
      : '';
    const miniCoverHtml = coverSrc && spineWidth >= 36
      ? `<span class="bs-spine-mini-cover" aria-hidden="true"><img src="${escapeHtml(coverSrc)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.remove();"></span>`
      : '';
    const popoverThumbHtml = coverSrc
      ? `<span class="bs-popover-thumb" aria-hidden="true"><img src="${escapeHtml(coverSrc)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.remove();"></span>`
      : '';
    return `
      <div class="bs-spine-wrap" style="--spine-w:${spineWidth}px;--spine-h:${spineHeight}px;--spine-bg:${palette.bg};--spine-shade:${palette.shade};--spine-accent:${palette.accent};--spine-ink:${palette.ink};">
        <button type="button" class="bs-spine-btn ${coverSrc ? 'has-cover' : ''}" data-bs-open-book="${escapeHtml(book.id)}" aria-label="${escapeHtml(book.title)} — ${escapeHtml(book.author || 'Autor não informado')} (${escapeHtml(statusLabel)})">
          ${jacketHtml}
          ${ribbonHtml}
          <span class="bs-spine-band is-top" aria-hidden="true"></span>
          <span class="bs-spine-title">${escapeHtml(book.title)}</span>
          ${miniCoverHtml}
          ${authorShort ? `<span class="bs-spine-author">${escapeHtml(authorShort)}</span>` : ''}
          ${readDotHtml}
          <span class="bs-spine-band is-bottom" aria-hidden="true"></span>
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
            <span class="bs-popover-foot">${escapeHtml([dateLabel, flowLabel].filter(Boolean).join(' · '))}</span>
          </div>
        </div>
      </div>
    `;
  }

  function buildCoverShelfItemMarkup(book, paletteOverride = null) {
    const metrics = getBookVisualMetrics(book);
    const palette = paletteOverride || metrics.palette;
    const { coverHeight } = metrics;
    const { dateLabel } = buildShelfMetaCaption(book);
    const statusLabel = STATUS_LABEL[book.status] || 'Lido';
    const coverSrc = safeHttpsUrl(book.coverUrl || '');
    const ribbonHtml = book.status === 'reading' ? '<span class="bs-spine-ribbon is-cover" aria-hidden="true"></span>' : '';
    const faceMarkup = coverSrc
      ? `<img src="${escapeHtml(coverSrc)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove();this.parentElement.classList.add('is-cloth');">`
      : '';
    return `
      <div class="bs-shelf-cover-wrap" style="--cover-h:${coverHeight}px;--spine-bg:${palette.bg};--spine-shade:${palette.shade};--spine-accent:${palette.accent};--spine-ink:${palette.ink};">
        <button type="button" class="bs-front-book-btn" data-bs-open-book="${escapeHtml(book.id)}" aria-label="${escapeHtml(book.title)} — ${escapeHtml(book.author || 'Autor não informado')} (${escapeHtml(statusLabel)})">
          <div class="bs-front-cover ${coverSrc ? '' : 'is-cloth'}">
            ${ribbonHtml}
            ${faceMarkup}
            <div class="bs-cloth-face" aria-hidden="true">
              <span class="bs-cloth-title">${escapeHtml(book.title)}</span>
              ${book.author ? `<span class="bs-cloth-author">${escapeHtml(book.author)}</span>` : ''}
            </div>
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
          ${dateLabel ? `<span class="bs-popover-foot">${escapeHtml(dateLabel)}</span>` : ''}
        </div>
      </div>
    `;
  }

  function buildBookcaseMarkup(booksList) {
    const measured = lastShelfWidth || screen?.querySelector('[data-bs-grid-host]')?.clientWidth || Math.min(window.innerWidth - 48, 1080);
    const rows = packBooksIntoShelves(booksList, viewMode, measured);
    const showEmptySecondShelf = rows.length === 1 && booksList.length <= 6;
    const woodBar = `
      <div class="bs-bookcase-head">
        <span class="bs-bookcase-caption">
          ${booksList.length} ${booksList.length === 1 ? 'volume' : 'volumes'}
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

    const shelfRowsHtml = rows.map((rowBooks, idx) => {
      const itemsHtml = viewMode === 'spines'
        ? rowBooks.map(b => buildSpineItemMarkup(b, pickDistinctPalette(b))).join('')
        : rowBooks.map(b => buildCoverShelfItemMarkup(b, pickDistinctPalette(b))).join('');
      const hasDecor = idx === 0 && (measured >= 520 || viewMode === 'covers' && rowBooks.length <= 2);
      const bookendHtml = viewMode === 'spines' ? SHELF_BOOKEND_SVG : '';
      return `
        <div class="bs-shelf-row is-${viewMode}">
          <div class="bs-shelf-stage">
            <div class="bs-shelf-books">
              ${itemsHtml}
              ${bookendHtml}
            </div>
            ${hasDecor ? SHELF_PLANT_SVG : ''}
          </div>
          <div class="bs-shelf-plank" aria-hidden="true"></div>
        </div>
      `;
    }).join('');

    const extraShelfHtml = showEmptySecondShelf ? `
      <div class="bs-shelf-row is-spare">
        <div class="bs-shelf-stage is-spare-stage">
          <button type="button" class="bs-spare-shelf-cta" data-bs-add>+ Adicionar livro nesta prateleira</button>
        </div>
        <div class="bs-shelf-plank" aria-hidden="true"></div>
      </div>
    ` : '';

    return `
      <div class="bs-bookcase" data-wood="${escapeHtml(woodFinish)}">
        ${woodBar}
        <div class="bs-bookcase-frame">
          ${shelfRowsHtml}
          ${extraShelfHtml}
        </div>
      </div>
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

    return `
      <div class="bs-grid">
        ${booksList.map(book => {
          const { stats, flowLabel, dateLabel } = buildShelfMetaCaption(book);
          const hasTyped = stats.hasTyped || hasBookTypedNotes(book);
          const strokeCount = stats.strokeCount + getBookHandwritingCount(book);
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
                  ${dateLabel ? `<span class="bs-card-date">${escapeHtml(dateLabel)}</span>` : ''}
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
                    <button type="button" class="bs-card-menu-item" role="menuitem" data-bs-edit-book="${escapeHtml(book.id)}">
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
                      <span>Editar dados</span>
                    </button>
                    <button type="button" class="bs-card-menu-item is-danger" role="menuitem" data-bs-delete-book="${escapeHtml(book.id)}">
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>
                      <span>Excluir livro</span>
                    </button>
                  </div>
                </div>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderShelfGridOnly() {
    const host = screen?.querySelector('[data-bs-grid-host]');
    if (!host) return;
    lastShelfWidth = host.clientWidth || lastShelfWidth;
    host.innerHTML = buildShelfGridMarkup(buildFilteredBooks());
  }

  function renderShelf(main) {
    const all = getBooks();
    const counts = {
      all: all.length,
      reading: all.filter(b => b.status === 'reading').length,
      read: all.filter(b => b.status === 'read').length,
      want: all.filter(b => b.status === 'want').length
    };

    main.innerHTML = `
      <div class="rp-head-row">
        <div>
          <h1 id="bookshelf-title">Estante de livros</h1>
          <p class="library-intro">Organize suas leituras, importe capa e metadados pela busca e construa resumos em texto ou manuscrito por capítulo.</p>
        </div>
        <button type="button" class="rp-primary-btn" data-bs-add>+ Adicionar livro</button>
      </div>

      <div class="bs-toolbar">
        <div class="bs-filter-tabs" role="tablist" aria-label="Filtrar livros por status">
          ${[
            ['all', 'Todos'],
            ['reading', 'Lendo'],
            ['read', 'Lidos'],
            ['want', 'Quero ler']
          ].map(([id, label]) => `
            <button type="button" role="tab" aria-selected="${statusFilter === id ? 'true' : 'false'}" class="bs-filter-tab ${statusFilter === id ? 'is-active' : ''}" data-bs-filter="${id}">
              ${label} <span>${counts[id]}</span>
            </button>
          `).join('')}
        </div>
        <div class="bs-toolbar-right">
          <div class="bs-view-switch" role="group" aria-label="Modo de exibição da estante">
            ${SHELF_VIEW_OPTIONS.map(opt => `
              <button type="button" class="bs-view-btn ${viewMode === opt.id ? 'is-active' : ''}" data-bs-view="${opt.id}" aria-pressed="${viewMode === opt.id ? 'true' : 'false'}" title="${opt.title}">
                ${opt.label}
              </button>
            `).join('')}
          </div>
          <select class="bs-sort-select" data-bs-sort aria-label="Ordenar livros">
            <option value="recent" ${sortBy === 'recent' ? 'selected' : ''}>Mais recentes</option>
            <option value="title" ${sortBy === 'title' ? 'selected' : ''}>Título (A–Z)</option>
            <option value="rating" ${sortBy === 'rating' ? 'selected' : ''}>Melhor avaliação</option>
            <option value="year" ${sortBy === 'year' ? 'selected' : ''}>Ano de publicação</option>
          </select>
          <input type="search" class="rp-search-input" data-bs-shelf-search placeholder="Buscar na estante..." value="${escapeHtml(searchQuery)}" aria-label="Buscar livro na estante">
        </div>
      </div>

      <div data-bs-grid-host></div>
    `;
    const host = main.querySelector('[data-bs-grid-host]');
    if (host) {
      lastShelfWidth = host.clientWidth || 0;
      host.innerHTML = buildShelfGridMarkup(buildFilteredBooks());
      if (shelfResizeObserver) {
        shelfResizeObserver.disconnect();
        shelfResizeObserver.observe(host);
      }
    }
  }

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
        minHeight: 210,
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
        minHeight: 210,
        inputAttr: 'data-bs-flow-thesis',
        emptyText: 'Escreva a tese do autor com a S-Pen ou mouse.'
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
        minHeight: 190,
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
        minHeight: 170,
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
    const initial = !hasText && hasStrokes ? 'handwriting' : 'text';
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
    return `<textarea rows="${desc.rows}" ${desc.inputAttr} placeholder="${escapeHtml(desc.placeholder)}">${escapeHtml(desc.text)}</textarea>`;
  }

  function saveFieldHandwriting(bookId, fieldKey, savedData) {
    return flushBookSave(bookId, current => {
      const s = normalizeSummary(current.summary);
      if (fieldKey === 'theme') s.themeHandwriting = savedData;
      else if (fieldKey === 'thesis') s.thesisHandwriting = savedData;
      else if (fieldKey.startsWith('ch:')) {
        const ch = s.chapters.find(c => c.id === fieldKey.slice(3));
        if (ch) ch.argumentHandwriting = savedData;
      } else if (fieldKey.startsWith('sec:')) {
        const rest = fieldKey.slice(4);
        const splitIdx = rest.indexOf(':');
        if (splitIdx >= 0) {
          const ch = s.chapters.find(c => c.id === rest.slice(0, splitIdx));
          const sec = ch?.sections.find(item => item.id === rest.slice(splitIdx + 1));
          if (sec) sec.argumentHandwriting = savedData;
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
    const bookId = book.id;
    const pad = createEmbeddedHandwritingPad({
      handwritingKey: `book:${bookId}:${fieldKey}`,
      title: desc.title,
      value: desc.handwriting,
      minHeight: desc.minHeight,
      emptyText: desc.emptyText,
      confirmClear: onConfirm => confirmDialog({
        title: 'Limpar traços deste campo?',
        message: 'Apenas o manuscrito deste campo será removido.',
        confirmLabel: 'Limpar',
        onConfirm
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
      bodyEl.querySelector('textarea')?.focus();
    }
  }

  function renderPreviewFieldText(text, handwriting, fieldKey) {
    const trimmed = String(text || '').trim();
    const strokes = countHandwritingStrokes(handwriting);
    const parts = [];
    if (trimmed) parts.push(escapeHtml(trimmed).replace(/\n/g, '<br>'));
    if (strokes > 0) {
      const label = trimmed ? 'inclui manuscrito' : `${strokes} ${strokes === 1 ? 'traço manuscrito' : 'traços manuscritos'}`;
      parts.push(`<button type="button" class="rp-link-btn bs-preview-hw-jump" data-bs-tab="flow" data-bs-focus-field="${escapeHtml(fieldKey)}">${label} →</button>`);
    }
    return parts.length ? parts.join(' ') : '<em>(preencher)</em>';
  }

  function buildFlowPreviewHtml(book) {
    const s = normalizeSummary(book.summary);
    const legacyTyped = String(book.typedNotes || '').trim();
    const legacyStrokes = getBookHandwritingCount(book);
    const docMeta = [
      book.author,
      book.publisher,
      book.pages ? `${book.pages} págs.` : '',
      book.finishedAt ? `Concluído em ${formatDatePtBr(book.finishedAt)}` : (book.year ? String(book.year) : '')
    ].filter(Boolean).join(' · ');
    return `
      <article class="bs-preview-doc">
        ${docMeta ? `<p class="bs-preview-meta">${escapeHtml(docMeta)}</p>` : ''}
        <p><strong>Tema do livro</strong> - ${renderPreviewFieldText(s.theme, s.themeHandwriting, 'theme')}</p>
        <p><strong>Tese do autor</strong> - ${renderPreviewFieldText(s.thesis, s.thesisHandwriting, 'thesis')}</p>
        ${s.chapters.length ? s.chapters.map((ch, idx) => {
          const validSections = ch.sections.filter(sec => sec.name.trim() || sec.argument.trim() || countHandwritingStrokes(sec.argumentHandwriting) > 0);
          const chStrokes = countHandwritingStrokes(ch.argumentHandwriting);
          return `
            <section class="bs-preview-chapter">
              <h3>${escapeHtml(ch.title.trim() || `Capítulo ${idx + 1}`)}</h3>
              ${(ch.argument.trim() || chStrokes > 0) ? `<p>${renderPreviewFieldText(ch.argument, ch.argumentHandwriting, `ch:${ch.id}`)}</p>` : ''}
              ${validSections.length ? `
                <ul>
                  ${validSections.map(sec => `<li><strong>${escapeHtml(sec.name.trim() || 'Seção')}</strong>: ${renderPreviewFieldText(sec.argument, sec.argumentHandwriting, `sec:${ch.id}:${sec.id}`)}</li>`).join('')}
                </ul>
              ` : ''}
            </section>
          `;
        }).join('') : '<p class="bs-preview-empty">Nenhum capítulo mapeado ainda.</p>'}
        ${legacyTyped ? `
          <section class="bs-preview-chapter">
            <h3>Anotações anteriores</h3>
            <p class="bs-preview-notes">${escapeHtml(legacyTyped).replace(/\n/g, '<br>')}</p>
          </section>
        ` : ''}
        ${legacyStrokes > 0 ? `
          <section class="bs-preview-chapter bs-preview-handwriting-note">
            <span>Este livro possui <strong>${legacyStrokes} ${legacyStrokes === 1 ? 'traço manuscrito anterior' : 'traços manuscritos anteriores'}</strong> preservados.</span>
          </section>
        ` : ''}
      </article>
      <div class="bs-md-box">
        <div class="bs-md-head">
          <span>Saída em Markdown</span>
          <button type="button" class="rp-secondary-btn rp-btn-sm" data-bs-copy-md>Copiar Markdown</button>
        </div>
        <pre class="bs-md-pre"><code>${escapeHtml(buildBookSummaryMarkdown(book))}</code></pre>
      </div>
    `;
  }

  function renderBookDetail(main, book) {
    const s = normalizeSummary(book.summary);
    const amazonUrl = buildAmazonUrl(book);
    const metaParts = [book.year, book.publisher, book.pages ? `${book.pages} págs.` : '', book.isbn ? `ISBN ${book.isbn}` : ''].filter(Boolean);
    const datesParts = [
      book.startedAt ? `Início: ${formatDatePtBr(book.startedAt)}` : '',
      book.finishedAt ? `Concluído: ${formatDatePtBr(book.finishedAt)}` : ''
    ].filter(Boolean);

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
        <button type="button" class="rp-link-btn" data-bs-back>← Voltar para a estante</button>
        <div class="rp-detail-nav-actions">
          <span class="bs-save-status" data-bs-save-status>Salvo automaticamente</span>
          <button type="button" class="rp-secondary-btn rp-btn-sm" data-bs-edit-book="${escapeHtml(book.id)}">Editar dados</button>
          <button type="button" class="rp-secondary-btn rp-btn-sm is-danger" data-bs-delete-book="${escapeHtml(book.id)}">Excluir</button>
        </div>
      </div>

      <section class="bs-hero">
        ${renderCoverMarkup(book, escapeHtml, 'bs-cover bs-cover-lg')}
        <div class="bs-hero-info">
          <h1 id="bookshelf-title">${escapeHtml(book.title)}</h1>
          <p class="bs-hero-author">${escapeHtml(book.author || 'Autor não informado')}</p>
          ${metaParts.length ? `<p class="bs-hero-meta">${escapeHtml(metaParts.join(' · '))}</p>` : ''}
          ${datesParts.length ? `<p class="bs-hero-dates">${escapeHtml(datesParts.join(' · '))}</p>` : ''}
          <div class="bs-hero-controls">
            <label class="bs-inline-select">
              <span>Status</span>
              <select data-bs-quick-status aria-label="Status de leitura">
                ${STATUS_OPTIONS.map(opt => `<option value="${opt.id}" ${book.status === opt.id ? 'selected' : ''}>${opt.label}</option>`).join('')}
              </select>
            </label>
            <div class="bs-rating-control" data-bs-rating-group role="group" aria-label="Avaliação do livro">
              ${[1, 2, 3, 4, 5].map(n => `
                <button type="button" class="bs-rating-star ${Number(book.rating) >= n ? 'is-filled' : ''}" data-bs-quick-rating="${n}" aria-label="${n} ${n === 1 ? 'estrela' : 'estrelas'}" aria-pressed="${Number(book.rating) === n ? 'true' : 'false'}" title="${n} ${n === 1 ? 'estrela' : 'estrelas'}">★</button>
              `).join('')}
            </div>
            ${amazonUrl ? `<a href="${escapeHtml(amazonUrl)}" target="_blank" rel="noopener noreferrer" class="rp-secondary-btn rp-btn-sm">Ver na Amazon ↗</a>` : ''}
          </div>
          ${book.notes ? `<p class="bs-hero-notes">${escapeHtml(book.notes)}</p>` : ''}
        </div>
      </section>

      <div class="bs-flow-tabs-row">
        <div class="bs-filter-tabs" role="tablist">
          <button type="button" role="tab" aria-selected="${activeBookTab === 'flow' ? 'true' : 'false'}" class="bs-filter-tab ${activeBookTab === 'flow' ? 'is-active' : ''}" data-bs-tab="flow">Fluxo de resumo</button>
          <button type="button" role="tab" aria-selected="${activeBookTab === 'preview' ? 'true' : 'false'}" class="bs-filter-tab ${activeBookTab === 'preview' ? 'is-active' : ''}" data-bs-tab="preview">Visualizar / Markdown</button>
        </div>
        <button type="button" class="rp-secondary-btn rp-btn-sm bs-copy-md-btn" data-bs-copy-md>Copiar Markdown</button>
      </div>

      ${activeBookTab === 'preview'
        ? buildFlowPreviewHtml(book)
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
                    <span class="bs-chapter-index">${String(idx + 1).padStart(2, '0')}</span>
                    <input type="text" class="bs-chapter-title-input" data-bs-ch-title="${escapeHtml(ch.id)}" value="${escapeHtml(ch.title)}" placeholder="Título do capítulo (ex.: Capítulo 1 — A fé verdadeira)" aria-label="Título do capítulo ${idx + 1}">
                    <div class="bs-chapter-card-actions">
                      <button type="button" class="rp-icon-btn" data-bs-move-chapter="${escapeHtml(ch.id)}" data-dir="up" aria-label="Mover capítulo para cima" title="Mover para cima" ${idx === 0 ? 'disabled' : ''}>↑</button>
                      <button type="button" class="rp-icon-btn" data-bs-move-chapter="${escapeHtml(ch.id)}" data-dir="down" aria-label="Mover capítulo para baixo" title="Mover para baixo" ${idx === s.chapters.length - 1 ? 'disabled' : ''}>↓</button>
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
                      <div class="bs-section-row">
                        <span class="bs-section-bullet" aria-hidden="true">•</span>
                        <div class="bs-section-inputs" data-bs-field-box="${escapeHtml(secKey)}">
                          <div class="bs-section-head-row">
                            <input type="text" data-bs-sec-name data-ch-id="${escapeHtml(ch.id)}" data-sec-id="${escapeHtml(sec.id)}" value="${escapeHtml(sec.name)}" placeholder="Nome da Seção ${sIdx + 1} do capítulo" aria-label="Nome da seção ${sIdx + 1}">
                            ${renderFieldModeToggle(secKey, secMode, Boolean(sec.argument.trim()), countHandwritingStrokes(sec.argumentHandwriting) > 0)}
                          </div>
                          <div class="bs-flow-field-body" data-bs-field-body>${renderFieldBodyMarkup(secDesc, secMode)}</div>
                        </div>
                        <button type="button" class="rp-icon-btn is-danger" data-bs-del-section data-ch-id="${escapeHtml(ch.id)}" data-sec-id="${escapeHtml(sec.id)}" aria-label="Remover seção" title="Remover seção">✕</button>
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
    for (const key of padsToMount) {
      mountInlineFieldPad(book, key);
    }
  }

  function render() {
    if (!screen) return;
    destroyHandwritingPad();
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

  function openBookDialog(existing = null) {
    const defaultStatus = existing?.status || 'reading';
    const hasExtraFields = Boolean(existing && (existing.notes || existing.startedAt || existing.finishedAt));
    const initialFinishedMode = /^\d{4}-\d{2}$/.test(String(existing?.finishedAt || '').trim()) ? 'month' : 'date';
    const dialog = document.createElement('dialog');
    dialog.className = 'app-modal-dialog bs-modal-dialog';
    dialog.innerHTML = `
      <form class="app-modal-card bs-modal-card" novalidate>
        <div class="rp-modal-head">
          <h2>${existing ? 'Editar livro' : 'Adicionar livro'}</h2>
          <button type="button" class="rp-icon-btn" data-bs-modal-cancel aria-label="Fechar">✕</button>
        </div>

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
              <span>${escapeHtml([existing?.author, existing?.publisher, existing?.pages ? `${existing.pages} págs.` : '', existing?.year].filter(Boolean).join(' · '))}</span>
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
            <input type="text" name="author" maxlength="160" value="${escapeHtml(existing?.author || '')}">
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
              <option value="0" ${!(existing?.rating) ? 'selected' : ''}>Sem nota</option>
              ${[5, 4, 3, 2, 1].map(n => `<option value="${n}" ${Number(existing?.rating) === n ? 'selected' : ''}>${n} ${n === 1 ? 'estrela' : 'estrelas'}</option>`).join('')}
            </select>
          </label>
          <div class="bs-form-grid-3 bs-span-2">
            <label class="rp-field">
              <span>Ano</span>
              <input type="number" name="year" min="1000" max="2100" value="${escapeHtml(existing?.year || '')}">
            </label>
            <label class="rp-field">
              <span>Páginas</span>
              <input type="number" name="pages" min="1" max="20000" value="${escapeHtml(existing?.pages || '')}">
            </label>
            <label class="rp-field">
              <span>Editora</span>
              <input type="text" name="publisher" maxlength="120" value="${escapeHtml(existing?.publisher || '')}">
            </label>
          </div>
        </div>

        <details class="bs-more-details" ${hasExtraFields ? 'open' : ''}>
          <summary>Mais detalhes (ISBN, capa, datas e notas)</summary>
          <div class="bs-form-grid bs-more-details-grid">
            <label class="rp-field">
              <span>ISBN</span>
              <input type="text" name="isbn" maxlength="20" value="${escapeHtml(existing?.isbn || '')}">
            </label>
            <label class="rp-field">
              <span>URL da capa (HTTPS)</span>
              <input type="url" name="coverUrl" placeholder="https://..." value="${escapeHtml(existing?.coverUrl || '')}">
            </label>
            <label class="rp-field">
              <span>Início</span>
              <input type="date" name="startedAt" value="${escapeHtml(existing?.startedAt || '')}">
            </label>
            <div class="rp-field bs-finished-field">
              <div class="bs-field-label-row">
                <label for="bs-finished-at-input">Conclusão</label>
                <div class="bs-date-mode-switch" role="group" aria-label="Precisão da data de conclusão">
                  <button type="button" class="${initialFinishedMode === 'date' ? 'is-active' : ''}" data-bs-finished-mode="date" aria-pressed="${initialFinishedMode === 'date' ? 'true' : 'false'}">Data</button>
                  <button type="button" class="${initialFinishedMode === 'month' ? 'is-active' : ''}" data-bs-finished-mode="month" aria-pressed="${initialFinishedMode === 'month' ? 'true' : 'false'}">Só mês</button>
                </div>
              </div>
              <input id="bs-finished-at-input" type="${initialFinishedMode}" name="finishedAt" value="${escapeHtml(existing?.finishedAt || '')}">
            </div>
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
    const finishedInput = dialog.querySelector('[name="finishedAt"]');
    const errorEl = dialog.querySelector('[data-bs-modal-error]');
    let finishedMode = initialFinishedMode;
    let lastExactFinishedDate = /^\d{4}-\d{2}-\d{2}$/.test(String(existing?.finishedAt || '')) ? existing.finishedAt : '';
    let amazonUrlFromLookup = existing?.amazonUrl || '';
    let lookupController = null;

    dialog.querySelectorAll('[data-bs-finished-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.bsFinishedMode === 'month' ? 'month' : 'date';
        if (nextMode === finishedMode) return;
        const currentVal = String(finishedInput.value || '').trim();
        if (finishedMode === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(currentVal)) {
          lastExactFinishedDate = currentVal;
        }
        finishedMode = nextMode;
        dialog.querySelectorAll('[data-bs-finished-mode]').forEach(other => {
          const active = other.dataset.bsFinishedMode === nextMode;
          other.classList.toggle('is-active', active);
          other.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        finishedInput.type = nextMode;
        if (nextMode === 'month') {
          finishedInput.value = /^\d{4}-\d{2}/.test(currentVal) ? currentVal.slice(0, 7) : '';
        } else {
          finishedInput.value = (lastExactFinishedDate && (!currentVal || lastExactFinishedDate.startsWith(currentVal)))
            ? lastExactFinishedDate
            : '';
        }
        finishedInput.focus();
      });
    });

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
        const res = await fetch(`/api/book-search?q=${encodeURIComponent(q)}`, { signal: lookupController.signal });
        const data = await res.json();
        if (!res.ok) {
          resultsBox.innerHTML = `<div class="bs-lookup-empty is-error">${escapeHtml(data?.error || 'Não foi possível buscar agora.')}</div>`;
          return;
        }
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
            form.elements.author.value = picked.author || '';
            form.elements.year.value = picked.year || '';
            form.elements.pages.value = picked.pages || '';
            form.elements.publisher.value = picked.publisher || '';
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
        resultsBox.innerHTML = '<div class="bs-lookup-empty is-error">Sem conexão com o catálogo no momento. Preencha manualmente abaixo.</div>';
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
      const startedAt = sanitizeBookDate(form.elements.startedAt.value, false);
      const finishedAt = sanitizeBookDate(form.elements.finishedAt.value, true);
      const notes = form.elements.notes.value.trim();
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
          startedAt,
          finishedAt,
          notes,
          updatedAt: nowIso
        } : b);
        if (!saveBooks(updated)) return;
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
          startedAt,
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
        activeBookId = created.id;
        writeLastOpenedBookId(created.id);
        fieldModes.clear();
        activeBookTab = 'flow';
        showToast(`“${title}” adicionado à estante.`);
      }
      closeModal();
      render();
    });

    dialog.showModal();
    lookupInput.focus();
  }

  function open() {
    ensureScreen();
    render();
    screen.hidden = false;
    document.body.classList.add('bookshelf-open');
    syncNav('books');
  }

  function close() {
    closeCardMenus();
    flushPendingTextSave();
    destroyHandwritingPad();
    fieldModes.clear();
    if (screen) screen.hidden = true;
    document.body.classList.remove('bookshelf-open');
    syncNav();
  }

  function openBookById(bookId) {
    flushPendingTextSave();
    const list = getBooks();
    const exists = bookId && list.some(b => b.id === bookId);
    destroyHandwritingPad();
    fieldModes.clear();
    activeBookId = exists ? bookId : null;
    if (exists) writeLastOpenedBookId(bookId);
    activeBookTab = 'flow';
    open();
  }

  function getLastOpenedBookSummary() {
    const list = getBooks();
    if (!list.length) return null;
    const lastId = readLastOpenedBookId();
    let picked = lastId ? list.find(b => b.id === lastId) : null;
    if (!picked) {
      picked = [...list].sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')))[0];
    }
    if (!picked) return null;
    return {
      id: picked.id,
      title: picked.title || 'Livro sem título',
      author: picked.author || '',
      status: picked.status || 'read',
      statusLabel: STATUS_LABEL[picked.status] || 'Lido'
    };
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

  return { open, close, render, getSummaryStats, openBookById, getLastOpenedBookSummary };
}
