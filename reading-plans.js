import { HISTORY_ICON } from './share-history.js';
import { rememberRecent } from './home-shortcuts.js';
import { playChapterChime, wakeChimeOn } from './chapter-chime.js';

export const READING_PLANS_STORAGE_KEY = 'canvas-biblico-reading-plans-v1';

const PLAN_PRESETS = [
  { id: 'full-bible', label: 'Bíblia inteira', range: 'Gn 1-Ap 22', defaultName: 'Bíblia inteira' },
  { id: 'ot', label: 'Antigo Testamento', range: 'Gn 1-Ml 4', defaultName: 'Antigo Testamento' },
  { id: 'nt', label: 'Novo Testamento', range: 'Mt 1-Ap 22', defaultName: 'Novo Testamento' },
  { id: 'gospels', label: 'Evangelhos', range: 'Mt 1-Jo 21', defaultName: 'Evangelhos' },
  { id: 'wisdom', label: 'Salmos e Provérbios', range: 'Sl 1-150, Pv 1-31', defaultName: 'Salmos e Provérbios' },
  { id: 'paul', label: 'Cartas de Paulo', range: 'Rm 1-Fm 1', defaultName: 'Cartas de Paulo' }
];

const ICONS = {
  share: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 19a6 6 0 0 1 12 0"/><path d="M18 8v6m-3-3h6"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  edit: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>',
  reset: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  openReader: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
  emptyBook: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
  notebook: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M8 7h6"/><path d="M8 11h8"/></svg>',
  more: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5.5" r="1.75"/><circle cx="12" cy="12" r="1.75"/><circle cx="12" cy="18.5" r="1.75"/></svg>'
};

function normalizeKey(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function defaultEscapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function localTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysToTodayIso(days) {
  const now = new Date();
  now.setDate(now.getDate() + days);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function endOfYearIso() {
  return `${new Date().getFullYear()}-12-31`;
}

function parseIsoLocal(iso) {
  const match = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

function formatDatePtBr(iso) {
  const dt = parseIsoLocal(iso);
  if (!dt) return '';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(dt);
}

function diffDaysLocal(fromIso, toIso) {
  const a = parseIsoLocal(fromIso);
  const b = parseIsoLocal(toIso);
  if (!a || !b) return null;
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

function buildBookLookup(books) {
  const map = new Map();
  for (const book of books) {
    const names = [book.id, book.name, ...(Array.isArray(book.altNames) ? book.altNames : [])];
    for (const raw of names) {
      const k = normalizeKey(raw);
      if (k) map.set(k, book);
      const compact = k.replace(/\s+/g, '');
      if (compact) map.set(compact, book);
    }
  }
  return map;
}

function findBook(token, lookup, books) {
  const norm = normalizeKey(token);
  if (!norm) return null;
  if (lookup.has(norm)) return lookup.get(norm);
  const compact = norm.replace(/\s+/g, '');
  if (lookup.has(compact)) return lookup.get(compact);
  if (norm.length >= 2) {
    const prefix = books.find(b => {
      const nameNorm = normalizeKey(b.name);
      return nameNorm.startsWith(norm) || normalizeKey(b.id).startsWith(norm);
    });
    if (prefix) return prefix;
  }
  return null;
}

function parseBookAndChapter(raw, lookup, books) {
  const cleaned = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  const match = cleaned.match(/^((?:[1-3]\s*)?[A-Za-zÀ-ÿ]+(?:\s+[A-Za-zÀ-ÿ]+)*)\s*(\d+)?(?:\s*[:.,]\s*\d+)?$/);
  if (!match) return null;
  const book = findBook(match[1], lookup, books);
  if (!book) return null;
  const chapter = match[2] ? Number(match[2]) : null;
  return { book, chapter };
}

export function chapterKey(bookId, chapter) {
  return `${bookId}:${chapter}`;
}

export function parseReadingPlanRange(rangeText, books) {
  const raw = String(rangeText || '').trim();
  if (!raw) {
    return { ok: false, error: 'Informe um intervalo de passagens (ex.: Gn 1-Êx 40 ou Sl 1-50, Pv 1-31).', chapters: [], groups: [] };
  }
  const lookup = buildBookLookup(books);
  const bookOrder = new Map(books.map((b, i) => [b.id, i]));
  const parts = raw.split(/[;\n,]+/).map(s => s.trim()).filter(Boolean);
  if (!parts.length) {
    return { ok: false, error: 'Informe ao menos uma passagem.', chapters: [], groups: [] };
  }

  const seen = new Set();
  const chapters = [];

  const pushChapter = (book, ch) => {
    const num = Math.max(1, Math.min(book.chapters, ch));
    const key = chapterKey(book.id, num);
    if (seen.has(key)) return;
    seen.add(key);
    chapters.push({ key, bookId: book.id, bookName: book.name, chapter: num });
  };

  for (const part of parts) {
    const segments = part.split(/\s*[–—-]\s*/).map(s => s.trim()).filter(Boolean);
    if (segments.length === 1) {
      const parsed = parseBookAndChapter(segments[0], lookup, books);
      if (!parsed) {
        return { ok: false, error: `Não reconheci a referência “${part}”.`, chapters: [], groups: [] };
      }
      if (parsed.chapter === null) {
        for (let c = 1; c <= parsed.book.chapters; c++) pushChapter(parsed.book, c);
      } else {
        if (parsed.chapter < 1 || parsed.chapter > parsed.book.chapters) {
          return { ok: false, error: `${parsed.book.name} tem apenas ${parsed.book.chapters} capítulos.`, chapters: [], groups: [] };
        }
        pushChapter(parsed.book, parsed.chapter);
      }
      continue;
    }

    if (segments.length === 2) {
      const start = parseBookAndChapter(segments[0], lookup, books);
      if (!start) {
        return { ok: false, error: `Não reconheci o início de “${part}”.`, chapters: [], groups: [] };
      }
      if (/^\d+(?:\s*[:.,]\s*\d+)?$/.test(segments[1])) {
        const startCh = start.chapter || 1;
        const endCh = Number(segments[1].match(/^\d+/)[0]);
        if (startCh < 1 || endCh < 1 || startCh > start.book.chapters || endCh > start.book.chapters) {
          return { ok: false, error: `${start.book.name} tem apenas ${start.book.chapters} capítulos.`, chapters: [], groups: [] };
        }
        const lo = Math.min(startCh, endCh);
        const hi = Math.max(startCh, endCh);
        for (let c = lo; c <= hi; c++) pushChapter(start.book, c);
        continue;
      }

      const end = parseBookAndChapter(segments[1], lookup, books);
      if (!end) {
        return { ok: false, error: `Não reconheci o final de “${part}”.`, chapters: [], groups: [] };
      }
      const startIdx = bookOrder.get(start.book.id);
      const endIdx = bookOrder.get(end.book.id);
      if (startIdx === undefined || endIdx === undefined) {
        return { ok: false, error: `Intervalo inválido em “${part}”.`, chapters: [], groups: [] };
      }
      const reversed = startIdx > endIdx || (startIdx === endIdx && (start.chapter || 1) > (end.chapter || end.book.chapters));
      const fromBookIdx = reversed ? endIdx : startIdx;
      const toBookIdx = reversed ? startIdx : endIdx;
      const fromCh = reversed ? (end.chapter || 1) : (start.chapter || 1);
      const toCh = reversed ? (start.chapter || start.book.chapters) : (end.chapter || end.book.chapters);

      for (let bi = fromBookIdx; bi <= toBookIdx; bi++) {
        const book = books[bi];
        const chLo = bi === fromBookIdx ? Math.max(1, fromCh) : 1;
        const chHi = bi === toBookIdx ? Math.min(book.chapters, toCh) : book.chapters;
        for (let c = chLo; c <= chHi; c++) pushChapter(book, c);
      }
      continue;
    }

    return { ok: false, error: `Formato inválido em “${part}”. Use algo como “Gn 1-Êx 40” ou “Sl 1-50, Pv 1-31”.`, chapters: [], groups: [] };
  }

  if (!chapters.length) {
    return { ok: false, error: 'Nenhum capítulo encontrado nesse intervalo.', chapters: [], groups: [] };
  }

  const groups = [];
  for (const ch of chapters) {
    const last = groups[groups.length - 1];
    if (last && last.bookId === ch.bookId) {
      last.chapters.push(ch);
    } else {
      groups.push({ bookId: ch.bookId, bookName: ch.bookName, chapters: [ch] });
    }
  }

  return { ok: true, error: '', chapters, groups };
}

export function computePlanMetrics(plan, books) {
  const parsed = parseReadingPlanRange(plan?.range || '', books);
  const completedSet = new Set(Array.isArray(plan?.completed) ? plan.completed : []);
  const chapters = parsed.ok ? parsed.chapters : [];
  const total = chapters.length;
  let read = 0;
  let nextChapter = null;
  for (const ch of chapters) {
    if (completedSet.has(ch.key)) read += 1;
    else if (!nextChapter) nextChapter = ch;
  }
  const remaining = Math.max(0, total - read);
  const percent = total > 0 ? Math.round((read / total) * 100) : 0;
  const done = total > 0 && remaining === 0;

  const today = localTodayIso();
  const deadline = plan?.deadline && parseIsoLocal(plan.deadline) ? plan.deadline : '';
  let daysLeft = null;
  let overdue = false;
  let chaptersPerDay = null;
  let paceLabel = '';

  if (deadline && !done) {
    const diff = diffDaysLocal(today, deadline);
    if (diff !== null) {
      daysLeft = diff;
      if (diff < 0) {
        overdue = true;
        paceLabel = `Vencido há ${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'dia' : 'dias'}`;
      } else if (diff === 0) {
        chaptersPerDay = remaining;
        paceLabel = remaining === 1 ? 'Último dia · 1 cap. hoje' : `Último dia · ${remaining} caps. hoje`;
      } else {
        const inclusiveDays = diff + 1;
        chaptersPerDay = Math.ceil(remaining / inclusiveDays);
        paceLabel = `${chaptersPerDay} ${chaptersPerDay === 1 ? 'cap./dia' : 'caps./dia'} (${diff} ${diff === 1 ? 'dia' : 'dias'})`;
      }
    }
  } else if (done) {
    paceLabel = 'Concluído';
  }

  return {
    parsed,
    completedSet,
    total,
    read,
    remaining,
    percent,
    done,
    nextChapter,
    deadline,
    daysLeft,
    overdue,
    chaptersPerDay,
    paceLabel
  };
}

function loadPlansFromStorage() {
  try {
    const raw = JSON.parse(localStorage.getItem(READING_PLANS_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(item => item && typeof item === 'object' && item.id) : [];
  } catch {
    return [];
  }
}

function savePlansToStorage(plans) {
  localStorage.setItem(READING_PLANS_STORAGE_KEY, JSON.stringify(plans));
}

export function syncReadingPlanNotebookLinks({ action, oldName, newName } = {}) {
  const target = String(oldName || '').trim();
  if (!target) return 0;
  const plans = loadPlansFromStorage();
  if (!plans.length) return 0;
  const targetNorm = normalizeKey(target);
  let changed = 0;
  const nextPlans = plans.map(plan => {
    const linked = String(plan.notebook || '').trim();
    if (!linked || normalizeKey(linked) !== targetNorm) return plan;
    if (action === 'rename') {
      const replacement = String(newName || '').trim();
      if (!replacement || replacement === linked) return plan;
      changed += 1;
      return { ...plan, notebook: replacement, updatedAt: new Date().toISOString() };
    }
    if (action === 'delete') {
      changed += 1;
      return { ...plan, notebook: '', updatedAt: new Date().toISOString() };
    }
    return plan;
  });
  if (changed > 0) savePlansToStorage(nextPlans);
  return changed;
}

function makeId(prefix = 'plan') {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const LAST_OPENED_PLAN_KEY = 'canvas-biblico-last-reading-plan-v1';

function readLastOpenedPlanId() {
  try { return localStorage.getItem(LAST_OPENED_PLAN_KEY) || ''; } catch { return ''; }
}

function writeLastOpenedPlanId(id) {
  try {
    if (id) localStorage.setItem(LAST_OPENED_PLAN_KEY, String(id));
    else localStorage.removeItem(LAST_OPENED_PLAN_KEY);
  } catch {}
  rememberRecent('plan', id);
}

export function createReadingPlansController({
  books = [],
  escapeHtml = defaultEscapeHtml,
  attachHeader = () => {},
  openChapterInReader = () => {},
  getNotebooks = () => [],
  isBibleNotebook = () => true,
  openNotebook = () => {},
  confirmDialog = ({ onConfirm }) => onConfirm?.(),
  showToast = () => {},
  syncNav = () => {},
  share = null,
  // Metas de livros da Estante: lidas e gravadas no próprio livro, nunca copiadas para a lista de planos.
  bookGoals = { list: () => [], markChapter: () => false, start: () => false, edit: () => {}, openBook: () => {} }
} = {}) {
  let screen = null;
  let activePlanId = null;
  let listFilter = 'active'; // 'active' | 'done' | 'all'
  let collapsedGroups = new Set();
  let hideCompleted = false;
  let bookFilterQuery = '';
  let openCardMenuId = null;
  // O que o toque em um capítulo faz: 'mark' ou 'read'. Volta a 'mark' ao abrir um plano, para ninguém sair da tela sem querer.
  let tapMode = 'mark';
  // Com "Ocultar concluídos", o que acabou de ser marcado espera uma pausa nos toques para sumir:
  // a grade não anda sob o dedo e dá tempo de desfazer.
  const HIDE_DELAY_MS = 2500;
  let lingering = new Set();
  let lingerTimer = 0;

  function clearLingering() {
    clearTimeout(lingerTimer);
    lingering = new Set();
  }

  function scheduleHide() {
    clearTimeout(lingerTimer);
    if (lingering.size) lingerTimer = setTimeout(hideLingering, HIDE_DELAY_MS);
  }

  function linger(keys) {
    if (!hideCompleted) return;
    keys.forEach(key => lingering.add(key));
    scheduleHide();
  }

  function hideLingering() {
    clearLingering();
    if (!screen || screen.hidden || !activePlanId) return;
    const scroll = screen.scrollTop;
    const focused = document.activeElement?.dataset?.rpToggleCh;
    const order = [...screen.querySelectorAll('[data-rp-toggle-ch]')];
    const following = focused ? order.slice(order.findIndex(btn => btn.dataset.rpToggleCh === focused)).map(btn => btn.dataset.rpToggleCh) : [];
    renderDetailChaptersOnly();
    screen.scrollTop = scroll;
    for (const key of following) {
      const btn = screen.querySelector(`[data-rp-toggle-ch="${CSS.escape(key)}"]`);
      if (btn) { btn.focus({ preventScroll: true }); break; }
    }
  }

  function resetDetailView() {
    bookFilterQuery = '';
    collapsedGroups = new Set();
    tapMode = 'mark';
    clearLingering();
  }

  function closeCardMenus(restoreFocus = false) {
    const prevId = openCardMenuId;
    openCardMenuId = null;
    if (!screen) return;
    screen.querySelectorAll('[data-rp-card-menu]').forEach(btn => btn.setAttribute('aria-expanded', 'false'));
    screen.querySelectorAll('[data-rp-card-menu-panel]').forEach(panel => { panel.hidden = true; });
    screen.querySelectorAll('.rp-plan-card.has-menu-open').forEach(card => card.classList.remove('has-menu-open'));
    if (restoreFocus && prevId) {
      screen.querySelector(`[data-rp-card-menu="${CSS.escape(prevId)}"]`)?.focus();
    }
  }

  const canEdit = plan => !share || share.canEdit('plan', plan.id);
  const isReceived = plan => Boolean(share?.isReceived(plan.id));
  const badge = plan => share?.badge('plan', plan.id) || '';
  const shareAttributes = plan => share?.attributes('plan', plan.id, plan.name) || '';
  const getPlans = () => loadPlansFromStorage();
  const savePlans = plans => savePlansToStorage(plans);
  const listAvailableNotebooks = () => {
    try {
      const raw = getNotebooks();
      if (!Array.isArray(raw)) return [];
      const seen = new Set();
      return raw
        .map(name => String(name || '').trim())
        .filter(name => {
          if (!name) return false;
          const k = normalizeKey(name);
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        })
        .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    } catch {
      return [];
    }
  };
  const findNotebookStatus = (notebookName, available = listAvailableNotebooks()) => {
    const clean = String(notebookName || '').trim();
    if (!clean) return { linked: false, name: '', exists: false };
    const norm = normalizeKey(clean);
    const matched = available.find(item => normalizeKey(item) === norm);
    return { linked: true, name: matched || clean, exists: Boolean(matched) };
  };

  function ensureScreen() {
    if (screen) return screen;
    screen = document.createElement('section');
    screen.id = 'reading-plans-screen';
    screen.className = 'sermon-library-screen reading-plans-screen';
    screen.hidden = true;
    screen.setAttribute('aria-labelledby', 'reading-plans-title');
    screen.innerHTML = `
      <div class="sermon-library-shell">
        <header class="library-header">
          <a href="#" class="library-brand" data-rp-close>
            <img src="./assets/teleios-icon.png" alt="" class="library-brand-icon">
            <span class="library-brand-label">Téleios</span>
          </a>
          <div class="library-header-actions"></div>
        </header>
        <main class="sermon-library-main reading-plans-main" data-rp-main></main>
      </div>
    `;
    document.body.append(screen);
    attachHeader(screen, 'reading-plans-header-nav');
    screen.addEventListener('click', handleScreenClick);
    screen.addEventListener('contextmenu', event => {
      if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      const card = event.target.closest?.('.rp-plan-card');
      const menuBtn = card?.querySelector('[data-rp-card-menu]');
      const targetId = menuBtn?.dataset.rpCardMenu;
      if (!targetId) return;
      const panel = card.querySelector(`[data-rp-card-menu-panel="${CSS.escape(targetId)}"]`);
      if (!panel) return;
      event.preventDefault();
      closeCardMenus(false);
      openCardMenuId = targetId;
      menuBtn.setAttribute('aria-expanded', 'true');
      panel.hidden = false;
      panel.style.position = 'fixed';
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
      panel.style.zIndex = '2000';
      panel.style.left = `${event.clientX}px`;
      panel.style.top = `${event.clientY}px`;
      const rect = panel.getBoundingClientRect();
      const left = Math.max(8, Math.min(event.clientX, innerWidth - rect.width - 8));
      const top = event.clientY + 4 + rect.height > innerHeight - 8 ? Math.max(8, event.clientY - rect.height - 4) : event.clientY + 4;
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
      card.classList.add('has-menu-open');
      panel.querySelector('[role="menuitem"]:not(:disabled)')?.focus({ preventScroll: true });
    });
    wakeChimeOn(screen, '[data-rp-mark-next], [data-rp-goal-action="mark"], [data-rp-toggle-ch], [data-rp-bulk-book]');
    // Um toque em andamento adia a ocultação; redesenhar no meio dele perderia o clique.
    screen.addEventListener('pointerdown', scheduleHide);
    screen.addEventListener('input', handleScreenInput);
    screen.addEventListener('change', handleScreenChange);
    document.addEventListener('click', event => {
      if (!openCardMenuId || !screen || screen.hidden) return;
      if (event.target.closest('[data-rp-card-menu]') || event.target.closest('[data-rp-card-menu-panel]')) return;
      closeCardMenus(false);
    });
    document.addEventListener('keydown', event => {
      if (!screen || screen.hidden) return;
      if (openCardMenuId && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        const panel = screen.querySelector(`[data-rp-card-menu-panel="${CSS.escape(openCardMenuId)}"]`);
        if (panel && !panel.hidden) {
          const items = [...panel.querySelectorAll('[role="menuitem"]:not(:disabled)')];
          if (items.length) {
            event.preventDefault();
            const cur = items.indexOf(document.activeElement);
            const next = event.key === 'ArrowDown'
              ? (cur + 1) % items.length
              : (cur <= 0 ? items.length - 1 : cur - 1);
            items[next].focus();
          }
          return;
        }
      }
      if (event.key === 'Escape' && !document.querySelector('dialog[open]') && !screen.querySelector('.brand-nav-menu:not([hidden])')) {
        if (openCardMenuId) {
          closeCardMenus(true);
          return;
        }
        if (activePlanId) {
          activePlanId = null;
          render();
        } else {
          close();
        }
      }
    });
    return screen;
  }

  function handleScreenInput(event) {
    const filterInput = event.target.closest('[data-rp-book-filter]');
    if (filterInput) {
      bookFilterQuery = filterInput.value || '';
      renderDetailChaptersOnly();
    }
  }

  function handleScreenChange(event) {
    const hideToggle = event.target.closest('[data-rp-hide-done]');
    if (hideToggle) {
      hideCompleted = hideToggle.checked;
      clearLingering();
      renderDetailChaptersOnly();
    }
  }

  function renderPreservingScroll(focusSelector = '') {
    const prevScroll = screen ? screen.scrollTop : 0;
    render();
    if (screen) screen.scrollTop = prevScroll;
    if (focusSelector) {
      requestAnimationFrame(() => screen?.querySelector(focusSelector)?.focus({ preventScroll: true }));
    }
  }

  function handleScreenClick(event) {
    const menuBtn = event.target.closest('[data-rp-card-menu]');
    if (menuBtn) {
      event.stopPropagation();
      const targetId = menuBtn.dataset.rpCardMenu;
      const wasOpen = openCardMenuId === targetId;
      closeCardMenus(false);
      if (!wasOpen) {
        const card = menuBtn.closest('.rp-plan-card');
        const panel = card?.querySelector(`[data-rp-card-menu-panel="${CSS.escape(targetId)}"]`);
        if (panel) {
          panel.style.position = '';
          panel.style.left = '';
          panel.style.top = '';
          panel.style.right = '';
          panel.style.bottom = '';
          panel.style.zIndex = '';
          openCardMenuId = targetId;
          menuBtn.setAttribute('aria-expanded', 'true');
          panel.hidden = false;
          card.classList.add('has-menu-open');
        }
      }
      return;
    }

    const menuItem = event.target.closest('.rp-card-menu-item');
    if (menuItem && openCardMenuId) {
      closeCardMenus(false);
    }

    const closeLink = event.target.closest('[data-rp-close]');
    if (closeLink) {
      event.preventDefault();
      close();
      return;
    }

    const goalBtn = event.target.closest('[data-rp-goal-action]');
    if (goalBtn) {
      const { rpGoalAction: action, bookId, chapter } = goalBtn.dataset;
      if (action === 'edit') bookGoals.edit(bookId, () => renderPreservingScroll());
      else if (action === 'mark') {
        if (!bookGoals.markChapter(bookId, chapter)) { showToast('Não foi possível salvar.'); return; }
        playChapterChime();
        renderPreservingScroll(`[data-rp-goal-action="mark"][data-book-id="${CSS.escape(bookId)}"]`);
        const finished = bookGoals.list().find(book => book.id === bookId && book.goal.state === 'done');
        showToast(finished ? `Meta concluída: ${finished.title}` : `Marcado: ${chapterName(chapter)}`);
      } else {
        if (action === 'start') bookGoals.start(bookId);
        close();
        bookGoals.openBook(bookId);
      }
      return;
    }

    const newBtn = event.target.closest('[data-rp-new]');
    if (newBtn) {
      openPlanDialog();
      return;
    }

    const listFilterBtn = event.target.closest('[data-rp-list-filter]');
    if (listFilterBtn) {
      const nextFilter = listFilterBtn.dataset.rpListFilter;
      if (['all', 'active', 'done'].includes(nextFilter) && nextFilter !== listFilter) {
        listFilter = nextFilter;
        render();
      }
      return;
    }

    const clearFilterBtn = event.target.closest('[data-rp-clear-book-filter]');
    if (clearFilterBtn) {
      bookFilterQuery = '';
      hideCompleted = false;
      clearLingering();
      const input = screen?.querySelector('[data-rp-book-filter]');
      const cb = screen?.querySelector('[data-rp-hide-done]');
      if (input) input.value = '';
      if (cb) cb.checked = false;
      renderDetailChaptersOnly();
      input?.focus();
      return;
    }

    const tapModeBtn = event.target.closest('[data-rp-tap-mode]');
    if (tapModeBtn) {
      tapMode = tapModeBtn.dataset.rpTapMode === 'read' ? 'read' : 'mark';
      screen.querySelectorAll('[data-rp-tap-mode]').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.rpTapMode === tapMode)));
      renderDetailChaptersOnly();
      return;
    }

    const toggleAllGroupsBtn = event.target.closest('[data-rp-toggle-all-groups]');
    if (toggleAllGroupsBtn && activePlanId) {
      const plan = getPlans().find(p => p.id === activePlanId);
      if (!plan) return;
      const parsed = parseReadingPlanRange(plan.range || '', books);
      if (!parsed.ok) return;
      const allIds = parsed.groups.map(g => g.bookId);
      const allCollapsed = allIds.length > 0 && allIds.every(id => collapsedGroups.has(id));
      if (allCollapsed) collapsedGroups = new Set();
      else collapsedGroups = new Set(allIds);
      renderDetailChaptersOnly();
      updateToggleAllButtonLabel(parsed.groups);
      return;
    }

    const backBtn = event.target.closest('[data-rp-back]');
    if (backBtn) {
      activePlanId = null;
      bookFilterQuery = '';
      render();
      return;
    }

    const openPlanBtn = event.target.closest('[data-rp-open-plan]');
    if (openPlanBtn) {
      activePlanId = openPlanBtn.dataset.rpOpenPlan;
      writeLastOpenedPlanId(activePlanId);
      resetDetailView();
      render();
      if (screen) screen.scrollTop = 0;
      return;
    }

    const editPlanBtn = event.target.closest('[data-rp-edit-plan]');
    if (editPlanBtn) {
      const plan = getPlans().find(p => p.id === editPlanBtn.dataset.rpEditPlan);
      if (plan) openPlanDialog(plan);
      return;
    }

    const deletePlanBtn = event.target.closest('[data-rp-delete-plan]');
    if (deletePlanBtn) {
      const plan = getPlans().find(p => p.id === deletePlanBtn.dataset.rpDeletePlan);
      if (!plan) return;
      confirmDialog({
        title: `Excluir o plano “${plan.name}”?`,
        message: 'O progresso registrado neste plano será removido.',
        confirmLabel: 'Excluir plano',
        onConfirm: () => {
          const next = getPlans().filter(p => p.id !== plan.id);
          savePlans(next);
          if (readLastOpenedPlanId() === plan.id) writeLastOpenedPlanId('');
          if (activePlanId === plan.id) activePlanId = null;
          render();
          showToast(`Plano “${plan.name}” excluído.`);
        }
      });
      return;
    }

    const resetPlanBtn = event.target.closest('[data-rp-reset-plan]');
    if (resetPlanBtn) {
      const plan = getPlans().find(p => p.id === resetPlanBtn.dataset.rpResetPlan);
      if (!plan) return;
      confirmDialog({
        title: `Zerar progresso de “${plan.name}”?`,
        message: 'Todos os capítulos marcados voltarão a ficar pendentes.',
        confirmLabel: 'Zerar progresso',
        onConfirm: () => {
          const next = getPlans().map(p => p.id === plan.id ? { ...p, completed: [], updatedAt: new Date().toISOString() } : p);
          savePlans(next);
          renderPreservingScroll();
          showToast('Progresso zerado.');
        }
      });
      return;
    }

    const readNextBtn = event.target.closest('[data-rp-mark-next]');
    if (readNextBtn) {
      const id = readNextBtn.dataset.rpMarkNext;
      const plan = getPlans().find(p => p.id === id);
      if (!plan) return;
      const metrics = computePlanMetrics(plan, books);
      if (!metrics.nextChapter) return;
      toggleChapter(plan.id, metrics.nextChapter.key, true);
      showToast(`Marcado: ${metrics.nextChapter.bookName} ${metrics.nextChapter.chapter}`);
      return;
    }

    const openNotebookBtn = event.target.closest('[data-rp-open-notebook]');
    if (openNotebookBtn) {
      event.stopPropagation();
      const notebookName = openNotebookBtn.dataset.rpOpenNotebook;
      if (notebookName) {
        close();
        openNotebook(notebookName);
      }
      return;
    }

    const openChapterBtn = event.target.closest('[data-rp-read-chapter]');
    if (openChapterBtn) {
      event.stopPropagation();
      const bookId = openChapterBtn.dataset.bookId;
      const ch = Number(openChapterBtn.dataset.chapter);
      if (bookId && ch > 0) {
        const plan = activePlanId ? getPlans().find(p => p.id === activePlanId) : null;
        const linkedNb = String(openChapterBtn.dataset.notebook || plan?.notebook || '').trim();
        close();
        openChapterInReader(bookId, ch, linkedNb);
      }
      return;
    }

    const toggleChBtn = event.target.closest('[data-rp-toggle-ch]');
    if (toggleChBtn && activePlanId) {
      const chKey = toggleChBtn.dataset.rpToggleCh;
      // Vale o que a pessoa está vendo: outra janela pode ter mudado o plano sem esta tela redesenhar ainda.
      toggleChapter(activePlanId, chKey, toggleChBtn.getAttribute('aria-pressed') !== 'true', `[data-rp-toggle-ch="${CSS.escape(chKey)}"]`);
      return;
    }

    const toggleGroupBtn = event.target.closest('[data-rp-toggle-group]');
    if (toggleGroupBtn) {
      const groupId = toggleGroupBtn.dataset.rpToggleGroup;
      if (collapsedGroups.has(groupId)) collapsedGroups.delete(groupId);
      else collapsedGroups.add(groupId);
      const plan = getPlans().find(p => p.id === activePlanId);
      if (plan) {
        const parsed = parseReadingPlanRange(plan.range || '', books);
        renderDetailChaptersOnly();
        if (parsed.ok) updateToggleAllButtonLabel(parsed.groups);
      }
      return;
    }

    const bulkBookBtn = event.target.closest('[data-rp-bulk-book]');
    if (bulkBookBtn && activePlanId) {
      const bookId = bulkBookBtn.dataset.rpBulkBook;
      const markRead = bulkBookBtn.dataset.mark === '1';
      toggleWholeBook(activePlanId, bookId, markRead);
      return;
    }
  }

  function updateToggleAllButtonLabel(groups) {
    const btn = screen?.querySelector('[data-rp-toggle-all-groups]');
    if (!btn || !Array.isArray(groups)) return;
    const allCollapsed = groups.length > 0 && groups.every(g => collapsedGroups.has(g.bookId));
    btn.textContent = allCollapsed ? 'Expandir todos' : 'Recolher todos';
  }

  function toggleChapter(planId, key, nextRead, focusSelector = '') {
    const plans = getPlans();
    const idx = plans.findIndex(p => p.id === planId);
    if (idx < 0) return;
    const plan = plans[idx];
    const set = new Set(Array.isArray(plan.completed) ? plan.completed : []);
    if (nextRead) set.add(key);
    else set.delete(key);
    plans[idx] = { ...plan, completed: [...set], updatedAt: new Date().toISOString() };
    savePlans(plans);
    if (nextRead) linger([key]);
    // Em plano só de leitura a gravação é recusada; aí não há o que comemorar.
    if (nextRead && getPlans().find(p => p.id === planId)?.completed?.includes(key)) playChapterChime();
    renderPreservingScroll(focusSelector);
  }

  function toggleWholeBook(planId, bookId, markRead) {
    const plans = getPlans();
    const idx = plans.findIndex(p => p.id === planId);
    if (idx < 0) return;
    const plan = plans[idx];
    const parsed = parseReadingPlanRange(plan.range || '', books);
    if (!parsed.ok) return;
    const group = parsed.groups.find(g => g.bookId === bookId);
    if (!group) return;
    const set = new Set(Array.isArray(plan.completed) ? plan.completed : []);
    if (markRead) linger(group.chapters.filter(ch => !set.has(ch.key)).map(ch => ch.key));
    for (const ch of group.chapters) {
      if (markRead) set.add(ch.key);
      else set.delete(ch.key);
    }
    plans[idx] = { ...plan, completed: [...set], updatedAt: new Date().toISOString() };
    savePlans(plans);
    if (markRead && group.chapters.every(ch => getPlans().find(p => p.id === planId)?.completed?.includes(ch.key))) playChapterChime();
    renderPreservingScroll();
    showToast(markRead ? `${group.bookName} marcado como lido.` : `${group.bookName} desmarcado.`);
  }

  function buildChaptersMarkup(plan, metrics) {
    const normFilter = normalizeKey(bookFilterQuery);
    const groups = metrics.parsed.ok ? metrics.parsed.groups : [];
    const nextKey = metrics.nextChapter?.key || '';
    const opensReader = tapMode === 'read' || !canEdit(plan);
    const isShown = ch => !hideCompleted || !metrics.completedSet.has(ch.key) || lingering.has(ch.key);
    const filtered = groups.filter(group => {
      if (!group.chapters.some(isShown)) return false;
      if (normFilter && !normalizeKey(group.bookName).includes(normFilter) && !normalizeKey(group.bookId).includes(normFilter)) return false;
      return true;
    });

    if (!filtered.length) {
      return `
        <div class="rp-empty-inline">
          <p>${hideCompleted && !normFilter ? 'Todos os capítulos deste plano já foram lidos.' : hideCompleted ? 'Nenhum capítulo por ler neste filtro.' : 'Nenhum livro encontrado para este filtro.'}</p>
          <button type="button" class="rp-secondary-btn rp-btn-sm" data-rp-clear-book-filter>${hideCompleted && !normFilter ? 'Mostrar concluídos' : 'Limpar filtros'}</button>
        </div>
      `;
    }

    return filtered.map(group => {
      const doneCount = group.chapters.filter(ch => metrics.completedSet.has(ch.key)).length;
      const totalCount = group.chapters.length;
      const allDone = doneCount === totalCount;
      const collapsed = collapsedGroups.has(group.bookId);
      const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

      return `
        <section class="rp-book-group ${allDone ? 'is-complete' : ''} ${collapsed ? 'is-collapsed' : ''}">
          <div class="rp-book-group-head">
            <button type="button" class="rp-book-group-toggle" data-rp-toggle-group="${escapeHtml(group.bookId)}" aria-expanded="${collapsed ? 'false' : 'true'}">
              <span class="rp-chevron ${collapsed ? 'is-collapsed' : ''}" aria-hidden="true">${ICONS.chevron}</span>
              <strong>${escapeHtml(group.bookName)}</strong>
              <span class="rp-book-count">${doneCount}/${totalCount}</span>
              ${allDone ? '<span class="rp-book-done-label">Concluído</span>' : ''}
            </button>
            <div class="rp-book-group-actions">
              <span class="rp-book-mini-bar" aria-hidden="true"><span style="width:${pct}%"></span></span>
              <button type="button" class="rp-link-btn" data-rp-bulk-book="${escapeHtml(group.bookId)}" data-mark="${allDone ? '0' : '1'}">
                ${allDone ? 'Desmarcar' : 'Marcar livro'}
              </button>
            </div>
          </div>
          ${collapsed ? '' : `
            <div class="rp-chapter-grid">
              ${group.chapters.filter(isShown).map(ch => {
                const isRead = metrics.completedSet.has(ch.key);
                const isNext = !isRead && ch.key === nextKey;
                const name = `${escapeHtml(ch.bookName)} ${ch.chapter}`;
                const state = isRead ? ' (lido)' : isNext ? ' (próximo capítulo)' : '';
                const action = opensReader
                  ? `data-rp-read-chapter data-book-id="${escapeHtml(ch.bookId)}" data-chapter="${ch.chapter}" aria-label="Abrir ${name} na Bíblia${state}" title="Abrir na Bíblia"`
                  : `data-rp-toggle-ch="${escapeHtml(ch.key)}" aria-pressed="${isRead}" aria-label="${name}${state}" title="${isRead ? 'Desmarcar capítulo' : isNext ? 'Próximo capítulo · clicar para marcar' : 'Marcar como lido'}"`;
                return `
                  <div class="rp-chapter-cell ${isRead ? 'is-read' : ''} ${isNext ? 'is-next' : ''} ${opensReader ? 'opens-reader' : ''}">
                    <button type="button" class="rp-chapter-btn" ${action}>
                      <span class="rp-chapter-num">${ch.chapter}</span>
                      ${isRead ? `<span class="rp-chapter-check" aria-hidden="true">${ICONS.check}</span>` : ''}
                      ${isNext ? '<span class="rp-chapter-next-dot" aria-hidden="true"></span>' : ''}
                      ${opensReader ? `<span class="rp-chapter-open" aria-hidden="true">${ICONS.openReader}</span>` : ''}
                    </button>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </section>
      `;
    }).join('');
  }

  function renderDetailChaptersOnly() {
    if (!screen || !activePlanId) return;
    const container = screen.querySelector('[data-rp-groups]');
    if (!container) return;
    const plan = getPlans().find(p => p.id === activePlanId);
    if (!plan) return;
    const metrics = computePlanMetrics(plan, books);
    container.innerHTML = buildChaptersMarkup(plan, metrics);
  }

  const chapterName = chapter => /^\d+$/.test(chapter) ? `capítulo ${chapter}` : chapter;

  /** Cartão da meta de um livro; tocar no título abre a ficha na Estante. */
  function buildGoalCard(book) {
    const { goal } = book, late = goal.state === 'late', done = goal.state === 'done', id = escapeHtml(book.id);
    const statusText = done ? 'Concluída' : late ? 'Atrasada' : 'Em andamento';
    const pace = done ? 'Concluída' : goal.needsTotal ? `Informe o total de ${goal.needsTotal}` : !late && goal.pace || goal.time;
    const action = (name, label, kind = 'secondary', extra = '') => `<button type="button" class="rp-${kind}-btn rp-btn-sm" data-rp-goal-action="${name}" data-book-id="${id}" ${extra}>${escapeHtml(label)}</button>`;
    const next = book.nextChapter && (/^\d+$/.test(book.nextChapter) ? `Marcar cap. ${book.nextChapter}` : `Marcar ${book.nextChapter}`);
    const main = done || !book.canEdit ? ''
      : goal.needsTotal ? action('edit', 'Informar total', 'primary')
        : book.notStarted ? action('start', 'Começar a ler', 'primary')
          : next ? action('mark', next, 'primary', `data-chapter="${escapeHtml(book.nextChapter)}"`)
            : action('open', 'Registrar páginas', 'primary');
    return `
      <article class="rp-plan-card is-book-goal ${done ? 'is-complete' : ''} ${late ? 'is-overdue' : ''}" data-rp-goal="${id}">
        <div class="rp-plan-card-top">
          ${book.cover}
          <button type="button" class="rp-plan-card-title" data-rp-goal-action="open" data-book-id="${id}">
            <span class="rp-plan-status-text ${done ? 'is-done' : late ? 'is-overdue' : 'is-active'}">Livro · ${statusText}</span>
            <h2>${escapeHtml(book.title)}</h2>
            <span class="rp-plan-range">${escapeHtml(goal.scope)}</span>
          </button>
          <span class="rp-plan-pct">${goal.percent}%</span>
        </div>
        <div class="rp-progress-track" role="progressbar" aria-valuenow="${goal.percent}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso de ${escapeHtml(book.title)}">
          <span class="rp-progress-fill" style="width:${goal.percent}%"></span>
        </div>
        <div class="rp-plan-stats">
          ${goal.progress && (!done || !goal.remaining) ? `<span>${escapeHtml([goal.progress, goal.pagesTotal].filter(Boolean).join(' · '))}</span>` : ''}
          <span class="${late ? 'is-warning' : ''}">${escapeHtml(pace[0].toUpperCase() + pace.slice(1))}</span>
        </div>
        <div class="rp-plan-meta-sub">
          ${book.badge}
          <span>Prazo: ${escapeHtml(goal.deadline)}</span>
          ${book.author ? `<span>${escapeHtml(book.author)}</span>` : ''}
        </div>
        <div class="rp-plan-card-actions">
          <div class="rp-plan-actions-main">
            ${main.includes('"open"') ? '' : action('open', 'Abrir livro')}
            ${main}
          </div>
          ${book.canEdit ? `<div class="rp-plan-actions-icons">
            <button type="button" class="rp-icon-btn rp-card-menu-btn" data-rp-goal-action="edit" data-book-id="${id}" aria-label="Editar meta de ${escapeHtml(book.title)}" title="Editar meta">${ICONS.edit}</button>
          </div>` : ''}
        </div>
      </article>
    `;
  }

  function renderList(main) {
    const rawPlans = getPlans();
    const availableNotebooks = listAvailableNotebooks();
    const goals = bookGoals.list();
    const entries = [
      ...rawPlans.map(plan => ({ plan, metrics: computePlanMetrics(plan, books), changedAt: String(plan.updatedAt || plan.createdAt || '') })),
      ...goals.map(book => ({ book, metrics: { done: book.goal.state === 'done', read: 0 }, changedAt: book.changedAt }))
    ].sort((a, b) => b.changedAt.localeCompare(a.changedAt));
    const totalCount = entries.length;
    const doneCount = entries.filter(e => e.metrics.done).length;
    const activeCount = totalCount - doneCount;
    const totalChaptersRead = entries.reduce((sum, e) => sum + e.metrics.read, 0);

    const visibleEntries = entries.filter(e => {
      if (listFilter === 'active') return !e.metrics.done;
      if (listFilter === 'done') return e.metrics.done;
      return true;
    });

    main.innerHTML = `
      <div class="rp-head-row">
        <div>
          <h1 id="reading-plans-title">Planos de leitura</h1>
          <p class="library-intro">Defina intervalos de passagens, acompanhe capítulos lidos e calcule o ritmo necessário para concluir no prazo.</p>
        </div>
        <div class="rp-head-actions">${share?.moduleButton('plan') || ''}<button type="button" class="rp-primary-btn" data-rp-new><span>+ <span class="label-extra">Novo </span><span class="label-main">plano</span></span></button></div>
      </div>

      ${totalCount ? `
        <div class="rp-list-toolbar">
          <div class="rp-filter-tabs" role="tablist" aria-label="Filtrar planos">
            ${[
              ['active', 'Ativos', activeCount],
              ['done', 'Concluídos', doneCount],
              ['all', 'Todos', totalCount]
            ].map(([id, label, count]) => `
              <button type="button" role="tab" aria-selected="${listFilter === id ? 'true' : 'false'}" class="rp-filter-tab ${listFilter === id ? 'is-active' : ''}" data-rp-list-filter="${id}">
                ${label} <span>${count}</span>
              </button>
            `).join('')}
          </div>
          <div class="rp-overview-line">
            ${rawPlans.length ? `<span><strong>${totalChaptersRead}</strong> ${totalChaptersRead === 1 ? 'capítulo da Bíblia lido' : 'capítulos da Bíblia lidos'}</span>` : ''}
          </div>
        </div>

        ${visibleEntries.length ? `
          <div class="rp-plan-grid">
            ${visibleEntries.map(({ plan, book, metrics: m }) => {
              if (book) return buildGoalCard(book);
              const deadlineText = m.deadline ? formatDatePtBr(m.deadline) : 'Sem prazo';
              const statusText = m.done ? 'Concluído' : m.overdue ? 'Atrasado' : 'Em andamento';
              const statusClass = m.done ? 'is-done' : m.overdue ? 'is-overdue' : 'is-active';
              const nb = findNotebookStatus(plan.notebook, availableNotebooks);
              return `
                <article class="rp-plan-card ${m.done ? 'is-complete' : ''} ${m.overdue ? 'is-overdue' : ''}">
                  <div class="rp-plan-card-top">
                    <button type="button" class="rp-plan-card-title" data-rp-open-plan="${escapeHtml(plan.id)}">
                      <span class="rp-plan-status-text ${statusClass}">${statusText}</span>
                      <h2>${escapeHtml(plan.name)}</h2>
                      <span class="rp-plan-range">${escapeHtml(plan.range)}</span>
                      ${nb.linked ? `<span class="rp-plan-notebook ${nb.exists ? '' : 'is-missing'}" title="${escapeHtml(nb.exists ? `Vinculado ao caderno ${nb.name}` : `Caderno ${nb.name} não encontrado`)}">${ICONS.notebook}<span class="rp-plan-notebook-name">${escapeHtml(nb.name)}${nb.exists ? '' : ' (removido)'}</span></span>` : ''}
                    </button>
                    <span class="rp-plan-pct">${m.percent}%</span>
                  </div>

                  <div class="rp-progress-track" role="progressbar" aria-valuenow="${m.percent}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso de ${escapeHtml(plan.name)}">
                    <span class="rp-progress-fill" style="width:${m.percent}%"></span>
                  </div>

                  <div class="rp-plan-stats">
                    <span><strong>${m.read}</strong>/${m.total} capítulos${!m.done ? ` · faltam ${m.remaining}` : ''}</span>
                    <span class="${m.overdue ? 'is-warning' : ''}">${escapeHtml(m.paceLabel || deadlineText)}</span>
                  </div>

                  <div class="rp-plan-meta-sub">
                    ${badge(plan)}
                    ${m.deadline ? `<span>Prazo: ${escapeHtml(deadlineText)}</span>` : '<span>Ritmo livre</span>'}
                    ${m.nextChapter ? `<span>Próximo: <strong>${escapeHtml(m.nextChapter.bookName)} ${m.nextChapter.chapter}</strong></span>` : ''}
                  </div>

                  <div class="rp-plan-card-actions">
                    <div class="rp-plan-actions-main">
                      <button type="button" class="rp-secondary-btn rp-btn-sm" data-rp-open-plan="${escapeHtml(plan.id)}">Abrir plano</button>
                      ${m.nextChapter && canEdit(plan) ? `<button type="button" class="rp-primary-btn rp-btn-sm" data-rp-mark-next="${escapeHtml(plan.id)}">Marcar ${escapeHtml(m.nextChapter.bookId)} ${m.nextChapter.chapter}</button>` : ''}
                    </div>
                    <div class="rp-plan-actions-icons">
                      <button
                        type="button"
                        class="rp-icon-btn rp-card-menu-btn"
                        data-rp-card-menu="${escapeHtml(plan.id)}"
                        aria-haspopup="menu"
                        aria-expanded="false"
                        aria-label="Mais opções para ${escapeHtml(plan.name)}"
                        title="Mais opções"
                      >${ICONS.more}</button>
                      <div class="rp-card-menu" role="menu" hidden data-rp-card-menu-panel="${escapeHtml(plan.id)}">
                        ${canEdit(plan) ? `<button type="button" class="rp-card-menu-item" role="menuitem" data-rp-edit-plan="${escapeHtml(plan.id)}">
                          ${ICONS.edit}
                          <span>Editar plano</span>
                        </button>` : ''}
                        <button type="button" class="rp-card-menu-item" role="menuitem" ${shareAttributes(plan)}>
                          ${ICONS.share}
                          <span>${share?.label(plan.id) || 'Compartilhar'}</span>
                        </button>
                        ${share?.hasHistory('plan', plan.id) ? `<button type="button" class="rp-card-menu-item" role="menuitem" ${share.historyAttributes('plan', plan.id, plan.name)}>${HISTORY_ICON}<span>Histórico de alterações</span></button>` : ''}
                        ${nb.linked && nb.exists ? `
                          <button type="button" class="rp-card-menu-item" role="menuitem" data-rp-open-notebook="${escapeHtml(nb.name)}">
                            ${ICONS.notebook}
                            <span>Abrir caderno</span>
                          </button>
                        ` : ''}
                        ${m.read > 0 && canEdit(plan) ? `
                          <button type="button" class="rp-card-menu-item" role="menuitem" data-rp-reset-plan="${escapeHtml(plan.id)}">
                            ${ICONS.reset}
                            <span>Zerar progresso</span>
                          </button>
                        ` : ''}
                        ${isReceived(plan) ? '' : `<button type="button" class="rp-card-menu-item is-danger" role="menuitem" data-rp-delete-plan="${escapeHtml(plan.id)}">
                          ${ICONS.trash}
                          <span>Excluir plano</span>
                        </button>`}
                      </div>
                    </div>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        ` : `
          <div class="rp-empty-inline">
            <p>${listFilter === 'done' ? 'Nenhum plano concluído ainda.' : 'Nenhum plano ativo no momento.'}</p>
            <button type="button" class="rp-secondary-btn rp-btn-sm" data-rp-list-filter="all">Ver todos os planos</button>
          </div>
        `}
      ` : `
        <div class="rp-empty-state">
          <div class="rp-empty-icon" aria-hidden="true">${ICONS.emptyBook}</div>
          <h2>Nenhum plano de leitura ainda</h2>
          <p>Crie um plano com um intervalo livre (como <strong>Gn 1-Êx 40</strong> ou <strong>Sl 1-50, Pv 1-31</strong>) ou escolha um dos modelos prontos. As metas de leitura dos livros da Estante também aparecem aqui.</p>
          <button type="button" class="rp-primary-btn" data-rp-new>Criar primeiro plano</button>
        </div>
      `}
    `;
  }

  function renderDetail(main, plan) {
    const m = computePlanMetrics(plan, books);
    const groups = m.parsed.ok ? m.parsed.groups : [];
    const deadlineText = m.deadline ? formatDatePtBr(m.deadline) : 'Sem prazo';
    const paceValue = m.done
      ? 'Concluído'
      : m.overdue
        ? 'Atrasado'
        : m.chaptersPerDay !== null
          ? `${m.chaptersPerDay} / dia`
          : 'Livre';
    const daysValue = !m.deadline
      ? '—'
      : m.done
        ? '0 dias'
        : m.overdue
          ? `−${Math.abs(m.daysLeft)} ${Math.abs(m.daysLeft) === 1 ? 'dia' : 'dias'}`
          : `${m.daysLeft} ${m.daysLeft === 1 ? 'dia' : 'dias'}`;
    const allCollapsed = groups.length > 0 && groups.every(g => collapsedGroups.has(g.bookId));
    const nb = findNotebookStatus(plan.notebook);

    main.innerHTML = `
      <div class="rp-detail-nav">
        <button type="button" class="rp-back-btn" data-rp-back><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg><span><span class="label-extra">Voltar para os </span><span class="label-main">planos</span></span></button>
        <div class="rp-detail-nav-actions">
          <button type="button" class="rp-secondary-btn rp-btn-sm" ${shareAttributes(plan)} aria-label="${share?.label(plan.id) || 'Compartilhar'}">${ICONS.share}<span class="label-extra">${isReceived(plan) ? 'Compartilhado' : 'Compartilhar'}</span></button>
          ${canEdit(plan) ? `<button type="button" class="rp-secondary-btn rp-btn-sm" data-rp-edit-plan="${escapeHtml(plan.id)}">${ICONS.edit}<span>Editar</span></button>
          <button type="button" class="rp-secondary-btn rp-btn-sm" data-rp-reset-plan="${escapeHtml(plan.id)}">${ICONS.reset}<span>Zerar</span></button>` : ''}
          ${isReceived(plan) ? '' : `<button type="button" class="rp-secondary-btn rp-btn-sm is-danger" data-rp-delete-plan="${escapeHtml(plan.id)}">${ICONS.trash}<span>Excluir</span></button>`}
        </div>
      </div>

      <div class="rp-detail-head">
        <div>
          <h1 id="reading-plans-title">${escapeHtml(plan.name)}</h1>
          <div class="rp-detail-meta-row">
            ${badge(plan)}<p class="rp-detail-range">${escapeHtml(plan.range)} · ${groups.length} ${groups.length === 1 ? 'livro' : 'livros'}</p>
            ${nb.linked ? (
              nb.exists
                ? `<button type="button" class="rp-detail-notebook-btn" data-rp-open-notebook="${escapeHtml(nb.name)}" title="Abrir caderno ${escapeHtml(nb.name)}">${ICONS.notebook}<span>Caderno: <strong>${escapeHtml(nb.name)}</strong></span></button>`
                : `<span class="rp-detail-notebook-btn is-missing" title="Edite o plano para escolher outro caderno ou desvincular">${ICONS.notebook}<span>Caderno: ${escapeHtml(nb.name)} (não encontrado)</span></span>`
            ) : ''}
          </div>
        </div>
        ${m.nextChapter ? `
          <div class="rp-next-box">
            <div class="rp-next-copy">
              <span>Próximo capítulo</span>
              <strong>${escapeHtml(m.nextChapter.bookName)} ${m.nextChapter.chapter}</strong>
            </div>
            <div class="rp-next-btns">
              <button type="button" class="rp-secondary-btn rp-btn-sm" data-rp-read-chapter data-book-id="${escapeHtml(m.nextChapter.bookId)}" data-chapter="${m.nextChapter.chapter}">Ler</button>
              <button type="button" class="rp-primary-btn rp-btn-sm" data-rp-mark-next="${escapeHtml(plan.id)}">Marcar lido</button>
            </div>
          </div>
        ` : `<div class="rp-done-banner">${ICONS.check}<span>Todos os capítulos deste plano foram concluídos.</span></div>`}
      </div>

      <div class="rp-metrics-strip">
        <div class="rp-metric">
          <span>Capítulos lidos</span>
          <strong>${m.read} / ${m.total}</strong>
          <small>${m.done ? 'Meta atingida' : `Faltam ${m.remaining}`}</small>
        </div>
        <div class="rp-metric ${m.done ? 'is-complete' : ''}">
          <span>Progresso</span>
          <strong>${m.percent}%</strong>
        </div>
        <div class="rp-metric ${m.overdue ? 'is-warning' : ''}">
          <span>Prazo</span>
          <strong>${escapeHtml(deadlineText)}</strong>
        </div>
        <div class="rp-metric ${m.overdue ? 'is-warning' : ''}">
          <span>Tempo restante</span>
          <strong>${escapeHtml(daysValue)}</strong>
        </div>
        <div class="rp-metric ${m.overdue ? 'is-warning' : ''}">
          <span>Ritmo necessário</span>
          <strong>${escapeHtml(paceValue)}</strong>
        </div>
      </div>

      <div class="rp-progress-track rp-progress-lg" role="progressbar" aria-valuenow="${m.percent}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso total do plano">
        <span class="rp-progress-fill" style="width:${m.percent}%"></span>
      </div>

      <div class="rp-detail-toolbar">
        ${canEdit(plan) ? `
          <div class="rp-tap-mode" role="group" aria-label="Ao tocar no capítulo">
            <button type="button" data-rp-tap-mode="mark" aria-pressed="${tapMode === 'mark'}" title="Tocar em um capítulo marca como lido">${ICONS.check}<span>Marcar lido</span></button>
            <button type="button" data-rp-tap-mode="read" aria-pressed="${tapMode === 'read'}" title="Tocar em um capítulo abre a passagem">${ICONS.openReader}<span>Abrir na Bíblia</span></button>
          </div>
        ` : ''}
        <input type="search" class="rp-search-input" data-rp-book-filter placeholder="Filtrar livro..." value="${escapeHtml(bookFilterQuery)}" aria-label="Filtrar livro no plano">
        <div class="rp-detail-toolbar-right">
          <label class="rp-checkbox-label">
            <input type="checkbox" data-rp-hide-done ${hideCompleted ? 'checked' : ''}>
            <span>Ocultar concluídos</span>
          </label>
          ${groups.length > 1 ? `
            <button type="button" class="rp-secondary-btn rp-btn-sm" data-rp-toggle-all-groups>
              ${allCollapsed ? 'Expandir todos' : 'Recolher todos'}
            </button>
          ` : ''}
        </div>
      </div>

      <div class="rp-groups" data-rp-groups>${buildChaptersMarkup(plan, m)}</div>
    `;
  }

  function render() {
    openCardMenuId = null;
    if (!screen) return;
    if (!screen.hidden) syncNav('plans');
    const main = screen.querySelector('[data-rp-main]');
    if (!main) return;
    if (activePlanId) {
      const plan = getPlans().find(p => p.id === activePlanId);
      if (plan) {
        renderDetail(main, plan);
        return;
      }
      activePlanId = null;
    }
    renderList(main);
  }

  function openPlanDialog(existing = null) {
    const availableNotebooks = listAvailableNotebooks();
    const existingNb = findNotebookStatus(existing?.notebook, availableNotebooks);
    const notebookOptionsMarkup = [
      ...(existingNb.linked && !existingNb.exists
        ? [`<option value="${escapeHtml(existingNb.name)}" selected>${escapeHtml(existingNb.name)} (não encontrado)</option>`]
        : []),
      ...availableNotebooks.filter(nbName => isBibleNotebook(nbName) || normalizeKey(existingNb.name) === normalizeKey(nbName)).map(nbName => {
        const selected = existingNb.exists && normalizeKey(existingNb.name) === normalizeKey(nbName);
        return `<option value="${escapeHtml(nbName)}"${selected ? ' selected' : ''}>${escapeHtml(nbName)}</option>`;
      })
    ].join('');

    const dialog = document.createElement('dialog');
    dialog.className = 'app-modal-dialog rp-modal-dialog';
    dialog.innerHTML = `
      <form class="app-modal-card rp-modal-card" novalidate>
        <div class="rp-modal-head">
          <h2>${existing ? 'Editar plano de leitura' : 'Novo plano de leitura'}</h2>
          <button type="button" class="rp-icon-btn" data-rp-modal-cancel aria-label="Fechar">${ICONS.close}</button>
        </div>

        <div class="rp-presets-block">
          <span class="rp-presets-label">Modelos rápidos</span>
          <div class="rp-presets">
            ${PLAN_PRESETS.map(p => `<button type="button" class="rp-preset-btn" data-rp-preset="${escapeHtml(p.id)}">${escapeHtml(p.label)}</button>`).join('')}
          </div>
        </div>

        <label class="rp-field">
          <span>Nome do plano</span>
          <input type="text" name="name" maxlength="90" placeholder="Ex.: Evangelhos em 30 dias" value="${escapeHtml(existing?.name || '')}" required>
        </label>

        <label class="rp-field">
          <span>Intervalo de passagens</span>
          <input type="text" name="range" maxlength="200" placeholder="Ex.: Gn 1-Êx 40 ou Sl 1-50, Pv 1-31" value="${escapeHtml(existing?.range || '')}" required>
          <small class="rp-field-hint">Use livros inteiros (Jo), intervalos (Rm 1-8, Gn 1-Êx 40) ou vários separados por vírgula.</small>
        </label>

        <div class="rp-range-preview" data-rp-preview></div>

        <div class="rp-field">
          <label for="rp-deadline-input">Prazo (opcional)</label>
          <input id="rp-deadline-input" type="date" name="deadline" value="${escapeHtml(existing?.deadline || '')}">
          <div class="rp-deadline-shortcuts">
            <button type="button" class="rp-preset-btn is-sm" data-rp-deadline-quick="7">+7 dias</button>
            <button type="button" class="rp-preset-btn is-sm" data-rp-deadline-quick="30">+30 dias</button>
            <button type="button" class="rp-preset-btn is-sm" data-rp-deadline-quick="90">+90 dias</button>
            <button type="button" class="rp-preset-btn is-sm" data-rp-deadline-quick="year-end">Fim do ano</button>
            <button type="button" class="rp-preset-btn is-sm" data-rp-deadline-quick="clear">Sem prazo</button>
          </div>
        </div>

        <label class="rp-field" for="rp-notebook-select">
          <span>Caderno vinculado (opcional)</span>
          <select id="rp-notebook-select" name="notebook">
            <option value="">Nenhum caderno (plano independente)</option>
            ${notebookOptionsMarkup}
          </select>
          <small class="rp-field-hint">${availableNotebooks.length
            ? 'Quando vinculado, os capítulos abertos por este plano serão carregados nesse caderno.'
            : 'Você ainda não tem cadernos criados. Pode manter o plano independente e vincular depois.'}</small>
        </label>

        <div class="rp-modal-error" data-rp-error hidden></div>

        <div class="app-modal-actions">
          <button type="button" class="rp-secondary-btn" data-rp-modal-cancel>Cancelar</button>
          <button type="submit" class="rp-primary-btn">${existing ? 'Salvar alterações' : 'Criar plano'}</button>
        </div>
      </form>
    `;
    document.body.append(dialog);

    const form = dialog.querySelector('form');
    const nameInput = form.elements.name;
    const rangeInput = form.elements.range;
    const deadlineInput = form.elements.deadline;
    const notebookSelect = form.elements.notebook;
    const previewEl = dialog.querySelector('[data-rp-preview]');
    const errorEl = dialog.querySelector('[data-rp-error]');

    const syncPresetActiveState = () => {
      const normRange = normalizeKey(rangeInput.value);
      dialog.querySelectorAll('[data-rp-preset]').forEach(btn => {
        const preset = PLAN_PRESETS.find(p => p.id === btn.dataset.rpPreset);
        const active = Boolean(preset && normRange && normalizeKey(preset.range) === normRange);
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    };

    const updatePreview = () => {
      syncPresetActiveState();
      const val = rangeInput.value.trim();
      if (!val) {
        previewEl.textContent = '';
        previewEl.className = 'rp-range-preview';
        return;
      }
      const parsed = parseReadingPlanRange(val, books);
      if (!parsed.ok) {
        previewEl.textContent = parsed.error;
        previewEl.className = 'rp-range-preview is-error';
        return;
      }
      const deadline = deadlineInput.value;
      let extra = '';
      let isWarning = false;
      if (deadline) {
        const diff = diffDaysLocal(localTodayIso(), deadline);
        if (diff !== null) {
          if (diff < 0) {
            isWarning = true;
            extra = ' · prazo já vencido';
          } else {
            const perDay = Math.ceil(parsed.chapters.length / (diff + 1));
            extra = ` · cerca de ${perDay} ${perDay === 1 ? 'cap./dia' : 'caps./dia'}`;
          }
        }
      }
      previewEl.textContent = `${parsed.chapters.length} ${parsed.chapters.length === 1 ? 'capítulo' : 'capítulos'} em ${parsed.groups.length} ${parsed.groups.length === 1 ? 'livro' : 'livros'}${extra}`;
      previewEl.className = `rp-range-preview ${isWarning ? 'is-warning' : 'is-ok'}`;
    };

    rangeInput.addEventListener('input', updatePreview);
    deadlineInput.addEventListener('change', updatePreview);
    dialog.querySelectorAll('[data-rp-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const preset = PLAN_PRESETS.find(p => p.id === btn.dataset.rpPreset);
        if (!preset) return;
        rangeInput.value = preset.range;
        if (!nameInput.value.trim()) nameInput.value = preset.defaultName;
        updatePreview();
      });
    });
    dialog.querySelectorAll('[data-rp-deadline-quick]').forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.rpDeadlineQuick;
        if (action === 'clear') deadlineInput.value = '';
        else if (action === 'year-end') deadlineInput.value = endOfYearIso();
        else deadlineInput.value = addDaysToTodayIso(Number(action) || 30);
        updatePreview();
      });
    });

    const closeModal = () => {
      dialog.close();
      dialog.remove();
    };
    dialog.querySelectorAll('[data-rp-modal-cancel]').forEach(btn => btn.addEventListener('click', closeModal));
    dialog.addEventListener('cancel', () => dialog.remove());
    dialog.addEventListener('click', event => { if (event.target === dialog) closeModal(); });

    form.addEventListener('submit', event => {
      event.preventDefault();
      errorEl.hidden = true;
      const name = nameInput.value.trim();
      const range = rangeInput.value.trim();
      const deadline = deadlineInput.value.trim();
      const notebook = String(notebookSelect?.value || '').trim();
      if (!name) {
        errorEl.textContent = 'Informe um nome para o plano.';
        errorEl.hidden = false;
        nameInput.focus();
        return;
      }
      const parsed = parseReadingPlanRange(range, books);
      if (!parsed.ok) {
        errorEl.textContent = parsed.error;
        errorEl.hidden = false;
        rangeInput.focus();
        return;
      }

      const plans = getPlans();
      const nowIso = new Date().toISOString();
      if (existing) {
        const validKeys = new Set(parsed.chapters.map(c => c.key));
        const keptCompleted = (existing.completed || []).filter(k => validKeys.has(k));
        const updated = plans.map(p => p.id === existing.id ? {
          ...p,
          name,
          range,
          deadline,
          notebook,
          completed: keptCompleted,
          updatedAt: nowIso
        } : p);
        savePlans(updated);
        showToast('Plano atualizado.');
      } else {
        const newPlan = {
          id: makeId('plan'),
          name,
          range,
          deadline,
          notebook,
          completed: [],
          createdAt: nowIso,
          updatedAt: nowIso
        };
        plans.unshift(newPlan);
        savePlans(plans);
        activePlanId = newPlan.id;
        writeLastOpenedPlanId(newPlan.id);
        showToast(`Plano “${name}” criado.`);
      }
      closeModal();
      render();
    });

    updatePreview();
    if (existing) dialog.setAttribute('tabindex', '-1');
    dialog.showModal();
    if (existing) dialog.focus({ preventScroll: true });
    else nameInput.focus();
  }

  function open() {
    ensureScreen();
    render();
    screen.hidden = false;
    document.body.classList.add('reading-plans-open');
    syncNav('plans');
  }

  function close() {
    tapMode = 'mark';
    clearLingering();
    if (screen) screen.hidden = true;
    document.body.classList.remove('reading-plans-open');
    syncNav();
  }

  function openPlanById(planId) {
    const plans = getPlans();
    const exists = planId && plans.some(p => p.id === planId);
    activePlanId = exists ? planId : null;
    if (exists) writeLastOpenedPlanId(planId);
    resetDetailView();
    open();
  }

  function summarize(plan) {
    const metrics = computePlanMetrics(plan, books);
    const nb = findNotebookStatus(plan.notebook);
    return {
      id: plan.id,
      title: plan.name || plan.title || 'Plano de leitura',
      range: plan.range || '',
      deadline: metrics.deadline,
      notebook: nb.linked ? nb.name : '',
      notebookMissing: nb.linked && !nb.exists,
      completed: metrics.read,
      total: metrics.total,
      pct: metrics.percent,
      done: metrics.done,
      nextChapter: metrics.nextChapter || null
    };
  }

  /** Todos os planos, começando pelo último aberto. */
  function getPlanSummaries() {
    const lastId = readLastOpenedPlanId(), plans = getPlans();
    return [...plans.filter(plan => plan.id === lastId), ...plans.filter(plan => plan.id !== lastId)].map(summarize);
  }

  /** Planos com os próximos capítulos a ler, para os widgets do Android. */
  function getReadingQueue(limit) {
    return getPlans().map(plan => {
      const metrics = computePlanMetrics(plan, books);
      return {
        id: plan.id, title: plan.name || plan.title || 'Plano de leitura', read: metrics.read, total: metrics.total, done: metrics.done,
        pace: metrics.done ? '' : metrics.paceLabel, canEdit: canEdit(plan),
        next: metrics.parsed.ok ? metrics.parsed.chapters.filter(ch => !metrics.completedSet.has(ch.key)).slice(0, limit) : []
      };
    });
  }

  /** Marca um capítulo como lido fora da tela dos planos. */
  function markChapterRead(planId, key) {
    const plans = getPlans(), plan = plans.find(item => item.id === planId);
    if (!plan || !canEdit(plan) || plan.completed?.includes(key)) return;
    savePlans(plans.map(item => item === plan ? { ...plan, completed: [...(plan.completed || []), key], updatedAt: new Date().toISOString() } : item));
    refresh();
  }

  function getSummaryStats() {
    const plans = [...getPlans().map(plan => computePlanMetrics(plan, books).done), ...bookGoals.list().map(book => book.goal.state === 'done')];
    if (!plans.length) return { count: 0, meta: 'Crie seu primeiro plano' };
    const inProgress = plans.filter(done => !done).length;
    return {
      count: plans.length,
      meta: plans.length === 1
        ? (inProgress ? '1 plano ativo' : '1 plano concluído')
        : `${plans.length} planos (${inProgress} ${inProgress === 1 ? 'ativo' : 'ativos'})`
    };
  }

  // Mudança vinda de outra pessoa: redesenha no lugar, sem fechar um menu aberto.
  function refresh() {
    if (!screen || screen.hidden || openCardMenuId) return;
    const active = document.activeElement;
    if (screen.contains(active) && active.matches('input, textarea')) { if (activePlanId) renderDetailChaptersOnly(); return; }
    const key = active?.dataset?.rpToggleCh;
    renderPreservingScroll(key ? `[data-rp-toggle-ch="${CSS.escape(key)}"]` : '');
  }

  return { open, close, render, refresh, getSummaryStats, openPlanById, getActivePlanId: () => activePlanId || '', getPlanSummaries, getReadingQueue, markChapterRead };
}
