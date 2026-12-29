export const READING_PLANS_STORAGE_KEY = 'canvas-biblico-reading-plans-v1';

const PLAN_PRESETS = [
  { id: 'full-bible', label: 'Bíblia inteira', range: 'Gn 1-Ap 22', defaultName: 'Bíblia inteira' },
  { id: 'ot', label: 'Antigo Testamento', range: 'Gn 1-Ml 4', defaultName: 'Antigo Testamento' },
  { id: 'nt', label: 'Novo Testamento', range: 'Mt 1-Ap 22', defaultName: 'Novo Testamento' },
  { id: 'gospels', label: 'Evangelhos', range: 'Mt 1-Jo 21', defaultName: 'Evangelhos' },
  { id: 'wisdom', label: 'Salmos e Provérbios', range: 'Sl 1-150, Pv 1-31', defaultName: 'Salmos e Provérbios' },
  { id: 'paul', label: 'Cartas de Paulo', range: 'Rm 1-Fm 1', defaultName: 'Cartas de Paulo' }
];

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
  // Support "Gn 1", "1Sm 12", "1 Co 3", "Salmos 119", "Gn 1:1", "Jo"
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
      // Same-book shorthand: "Sl 1-50" or "Rm 1-8"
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
        paceLabel = `Prazo vencido há ${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'dia' : 'dias'}`;
      } else if (diff === 0) {
        chaptersPerDay = remaining;
        paceLabel = remaining === 1 ? 'Último dia · 1 cap. hoje' : `Último dia · ${remaining} caps. hoje`;
      } else {
        const inclusiveDays = diff + 1;
        chaptersPerDay = Math.ceil(remaining / inclusiveDays);
        paceLabel = `${chaptersPerDay} ${chaptersPerDay === 1 ? 'cap./dia' : 'caps./dia'} (${diff} ${diff === 1 ? 'dia restante' : 'dias restantes'})`;
      }
    }
  } else if (done) {
    paceLabel = 'Plano concluído';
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
}

export function createReadingPlansController({
  books = [],
  escapeHtml = defaultEscapeHtml,
  attachHeader = () => {},
  openChapterInReader = () => {},
  confirmDialog = ({ onConfirm }) => onConfirm?.(),
  showToast = () => {},
  syncNav = () => {}
} = {}) {
  let screen = null;
  let activePlanId = null;
  let collapsedGroups = new Set();
  let hideCompletedBooks = false;
  let bookFilterQuery = '';

  const getPlans = () => loadPlansFromStorage();
  const savePlans = plans => savePlansToStorage(plans);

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
    screen.addEventListener('input', handleScreenInput);
    screen.addEventListener('change', handleScreenChange);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && screen && !screen.hidden && !document.querySelector('dialog[open]') && !screen.querySelector('.brand-nav-menu:not([hidden])')) {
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
      hideCompletedBooks = hideToggle.checked;
      renderDetailChaptersOnly();
    }
  }

  function handleScreenClick(event) {
    const closeLink = event.target.closest('[data-rp-close]');
    if (closeLink) {
      event.preventDefault();
      close();
      return;
    }

    const newBtn = event.target.closest('[data-rp-new]');
    if (newBtn) {
      openPlanDialog();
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
      bookFilterQuery = '';
      collapsedGroups = new Set();
      render();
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
          render();
          showToast('Progresso zerado.');
        }
      });
      return;
    }

    const readNextBtn = event.target.closest('[data-rp-mark-next]');
    if (readNextBtn) {
      const id = readNextBtn.dataset.rpMarkNext;
      const plans = getPlans();
      const plan = plans.find(p => p.id === id);
      if (!plan) return;
      const metrics = computePlanMetrics(plan, books);
      if (!metrics.nextChapter) return;
      toggleChapter(plan.id, metrics.nextChapter.key, true);
      showToast(`Marcado: ${metrics.nextChapter.bookName} ${metrics.nextChapter.chapter}`);
      return;
    }

    const openChapterBtn = event.target.closest('[data-rp-read-chapter]');
    if (openChapterBtn) {
      event.stopPropagation();
      const bookId = openChapterBtn.dataset.bookId;
      const ch = Number(openChapterBtn.dataset.chapter);
      if (bookId && ch > 0) {
        close();
        openChapterInReader(bookId, ch);
      }
      return;
    }

    const toggleChBtn = event.target.closest('[data-rp-toggle-ch]');
    if (toggleChBtn && activePlanId) {
      toggleChapter(activePlanId, toggleChBtn.dataset.rpToggleCh);
      return;
    }

    const toggleGroupBtn = event.target.closest('[data-rp-toggle-group]');
    if (toggleGroupBtn) {
      const groupId = toggleGroupBtn.dataset.rpToggleGroup;
      if (collapsedGroups.has(groupId)) collapsedGroups.delete(groupId);
      else collapsedGroups.add(groupId);
      renderDetailChaptersOnly();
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

  function toggleChapter(planId, key, forceRead = null) {
    const plans = getPlans();
    const idx = plans.findIndex(p => p.id === planId);
    if (idx < 0) return;
    const plan = plans[idx];
    const set = new Set(Array.isArray(plan.completed) ? plan.completed : []);
    const nextRead = forceRead === null ? !set.has(key) : forceRead;
    if (nextRead) set.add(key);
    else set.delete(key);
    plans[idx] = { ...plan, completed: [...set], updatedAt: new Date().toISOString() };
    savePlans(plans);
    render();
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
    for (const ch of group.chapters) {
      if (markRead) set.add(ch.key);
      else set.delete(ch.key);
    }
    plans[idx] = { ...plan, completed: [...set], updatedAt: new Date().toISOString() };
    savePlans(plans);
    render();
    showToast(markRead ? `${group.bookName} marcado como lido.` : `${group.bookName} desmarcado.`);
  }

  function buildChaptersMarkup(plan, metrics) {
    const normFilter = normalizeKey(bookFilterQuery);
    const groups = metrics.parsed.ok ? metrics.parsed.groups : [];
    const filtered = groups.filter(group => {
      const doneInGroup = group.chapters.filter(ch => metrics.completedSet.has(ch.key)).length;
      if (hideCompletedBooks && doneInGroup === group.chapters.length) return false;
      if (normFilter && !normalizeKey(group.bookName).includes(normFilter) && !normalizeKey(group.bookId).includes(normFilter)) return false;
      return true;
    });

    if (!filtered.length) {
      return `<div class="rp-empty-inline">Nenhum livro encontrado para este filtro.</div>`;
    }

    return filtered.map(group => {
      const doneCount = group.chapters.filter(ch => metrics.completedSet.has(ch.key)).length;
      const totalCount = group.chapters.length;
      const allDone = doneCount === totalCount;
      const collapsed = collapsedGroups.has(group.bookId);
      const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

      return `
        <section class="rp-book-group ${allDone ? 'is-complete' : ''}">
          <div class="rp-book-group-head">
            <button type="button" class="rp-book-group-toggle" data-rp-toggle-group="${escapeHtml(group.bookId)}" aria-expanded="${collapsed ? 'false' : 'true'}">
              <span class="rp-chevron ${collapsed ? 'is-collapsed' : ''}" aria-hidden="true">▾</span>
              <strong>${escapeHtml(group.bookName)}</strong>
              <span class="rp-book-count">${doneCount}/${totalCount}</span>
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
              ${group.chapters.map(ch => {
                const isRead = metrics.completedSet.has(ch.key);
                return `
                  <div class="rp-chapter-cell ${isRead ? 'is-read' : ''}">
                    <button type="button" class="rp-chapter-btn" data-rp-toggle-ch="${escapeHtml(ch.key)}" aria-pressed="${isRead ? 'true' : 'false'}" title="${isRead ? 'Desmarcar capítulo' : 'Marcar como lido'}">
                      <span class="rp-chapter-num">${ch.chapter}</span>
                      ${isRead ? '<span class="rp-chapter-check" aria-hidden="true">✓</span>' : ''}
                    </button>
                    <button type="button" class="rp-chapter-open" data-rp-read-chapter data-book-id="${escapeHtml(ch.bookId)}" data-chapter="${ch.chapter}" aria-label="Abrir ${escapeHtml(ch.bookName)} ${ch.chapter} no leitor" title="Abrir no leitor">↗</button>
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

  function renderList(main) {
    const plans = getPlans().sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
    const totalActive = plans.length;
    const totalChaptersRead = plans.reduce((sum, p) => sum + computePlanMetrics(p, books).read, 0);

    main.innerHTML = `
      <div class="rp-head-row">
        <div>
          <h1 id="reading-plans-title">Planos de leitura</h1>
          <p class="library-intro">Defina intervalos de passagens, acompanhe capítulos lidos e calcule o ritmo necessário para concluir no prazo.</p>
        </div>
        <button type="button" class="rp-primary-btn" data-rp-new>+ Novo plano</button>
      </div>

      ${plans.length ? `
        <div class="rp-overview-line">
          <span>${totalActive} ${totalActive === 1 ? 'plano cadastrado' : 'planos cadastrados'}</span>
          <span>·</span>
          <span>${totalChaptersRead} ${totalChaptersRead === 1 ? 'capítulo lido no total' : 'capítulos lidos no total'}</span>
        </div>
        <div class="rp-plan-grid">
          ${plans.map(plan => {
            const m = computePlanMetrics(plan, books);
            const deadlineText = m.deadline ? formatDatePtBr(m.deadline) : 'Sem prazo definido';
            return `
              <article class="rp-plan-card ${m.done ? 'is-complete' : ''} ${m.overdue ? 'is-overdue' : ''}">
                <div class="rp-plan-card-top">
                  <button type="button" class="rp-plan-card-title" data-rp-open-plan="${escapeHtml(plan.id)}">
                    <h2>${escapeHtml(plan.name)}</h2>
                    <span class="rp-plan-range">${escapeHtml(plan.range)}</span>
                  </button>
                  <span class="rp-plan-pct">${m.percent}%</span>
                </div>

                <div class="rp-progress-track" role="progressbar" aria-valuenow="${m.percent}" aria-valuemin="0" aria-valuemax="100">
                  <span class="rp-progress-fill" style="width:${m.percent}%"></span>
                </div>

                <div class="rp-plan-stats">
                  <span><strong>${m.read}</strong>/${m.total} capítulos</span>
                  <span class="${m.overdue ? 'is-warning' : ''}">${escapeHtml(m.paceLabel || deadlineText)}</span>
                </div>

                <div class="rp-plan-meta-sub">
                  ${m.deadline ? `<span>Prazo: ${escapeHtml(deadlineText)}</span>` : '<span>Ritmo livre</span>'}
                  ${m.nextChapter ? `<span>Próximo: ${escapeHtml(m.nextChapter.bookName)} ${m.nextChapter.chapter}</span>` : ''}
                </div>

                <div class="rp-plan-card-actions">
                  <button type="button" class="rp-secondary-btn" data-rp-open-plan="${escapeHtml(plan.id)}">Abrir plano</button>
                  ${m.nextChapter ? `<button type="button" class="rp-primary-btn rp-btn-sm" data-rp-mark-next="${escapeHtml(plan.id)}">Marcar ${escapeHtml(m.nextChapter.bookId)} ${m.nextChapter.chapter}</button>` : ''}
                  <button type="button" class="rp-icon-btn" data-rp-edit-plan="${escapeHtml(plan.id)}" aria-label="Editar plano" title="Editar plano">✎</button>
                  <button type="button" class="rp-icon-btn is-danger" data-rp-delete-plan="${escapeHtml(plan.id)}" aria-label="Excluir plano" title="Excluir plano">✕</button>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="rp-empty-state">
          <h2>Nenhum plano de leitura ainda</h2>
          <p>Crie um plano com um intervalo livre (como <strong>Gn 1-Êx 40</strong> ou <strong>Sl 1-50, Pv 1-31</strong>) ou use um dos roteiros prontos.</p>
          <button type="button" class="rp-primary-btn" data-rp-new>Criar primeiro plano</button>
        </div>
      `}
    `;
  }

  function renderDetail(main, plan) {
    const m = computePlanMetrics(plan, books);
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
          ? `−${Math.abs(m.daysLeft)} d`
          : `${m.daysLeft} ${m.daysLeft === 1 ? 'dia' : 'dias'}`;

    main.innerHTML = `
      <div class="rp-detail-nav">
        <button type="button" class="rp-link-btn" data-rp-back>← Todos os planos</button>
        <div class="rp-detail-nav-actions">
          <button type="button" class="rp-secondary-btn rp-btn-sm" data-rp-edit-plan="${escapeHtml(plan.id)}">Editar plano</button>
          <button type="button" class="rp-secondary-btn rp-btn-sm" data-rp-reset-plan="${escapeHtml(plan.id)}">Zerar</button>
          <button type="button" class="rp-secondary-btn rp-btn-sm is-danger" data-rp-delete-plan="${escapeHtml(plan.id)}">Excluir</button>
        </div>
      </div>

      <div class="rp-detail-head">
        <div>
          <h1 id="reading-plans-title">${escapeHtml(plan.name)}</h1>
          <p class="rp-detail-range">${escapeHtml(plan.range)} · ${m.parsed.ok ? m.parsed.groups.length : 0} ${(m.parsed.ok && m.parsed.groups.length === 1) ? 'livro' : 'livros'}</p>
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
        ` : `<div class="rp-done-banner">Todos os capítulos deste plano foram concluídos.</div>`}
      </div>

      <div class="rp-metrics-strip">
        <div class="rp-metric">
          <span>Capítulos lidos</span>
          <strong>${m.read} / ${m.total}</strong>
        </div>
        <div class="rp-metric">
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
        <div class="rp-metric">
          <span>Ritmo necessário</span>
          <strong>${escapeHtml(paceValue)}</strong>
        </div>
      </div>

      <div class="rp-progress-track rp-progress-lg" role="progressbar" aria-valuenow="${m.percent}" aria-valuemin="0" aria-valuemax="100">
        <span class="rp-progress-fill" style="width:${m.percent}%"></span>
      </div>

      <div class="rp-detail-toolbar">
        <input type="search" class="rp-search-input" data-rp-book-filter placeholder="Filtrar livro..." value="${escapeHtml(bookFilterQuery)}" aria-label="Filtrar livro no plano">
        <label class="rp-checkbox-label">
          <input type="checkbox" data-rp-hide-done ${hideCompletedBooks ? 'checked' : ''}>
          <span>Ocultar livros concluídos</span>
        </label>
      </div>

      <div class="rp-groups" data-rp-groups>${buildChaptersMarkup(plan, m)}</div>
    `;
  }

  function render() {
    if (!screen) return;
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
    const dialog = document.createElement('dialog');
    dialog.className = 'app-modal-dialog rp-modal-dialog';
    dialog.innerHTML = `
      <form class="app-modal-card rp-modal-card" novalidate>
        <div class="rp-modal-head">
          <h2>${existing ? 'Editar plano de leitura' : 'Novo plano de leitura'}</h2>
          <button type="button" class="rp-icon-btn" data-rp-modal-cancel aria-label="Fechar">✕</button>
        </div>

        <div class="rp-presets">
          ${PLAN_PRESETS.map(p => `<button type="button" class="rp-preset-btn" data-rp-preset="${escapeHtml(p.id)}">${escapeHtml(p.label)}</button>`).join('')}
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

        <label class="rp-field">
          <span>Prazo (opcional)</span>
          <input type="date" name="deadline" value="${escapeHtml(existing?.deadline || '')}">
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
    const previewEl = dialog.querySelector('[data-rp-preview]');
    const errorEl = dialog.querySelector('[data-rp-error]');

    const updatePreview = () => {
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
      if (deadline) {
        const diff = diffDaysLocal(localTodayIso(), deadline);
        if (diff !== null && diff >= 0) {
          const perDay = Math.ceil(parsed.chapters.length / (diff + 1));
          extra = ` · cerca de ${perDay} ${perDay === 1 ? 'cap./dia' : 'caps./dia'}`;
        }
      }
      previewEl.textContent = `${parsed.chapters.length} ${parsed.chapters.length === 1 ? 'capítulo' : 'capítulos'} em ${parsed.groups.length} ${parsed.groups.length === 1 ? 'livro' : 'livros'}${extra}`;
      previewEl.className = 'rp-range-preview is-ok';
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
          completed: [],
          createdAt: nowIso,
          updatedAt: nowIso
        };
        plans.unshift(newPlan);
        savePlans(plans);
        activePlanId = newPlan.id;
        showToast(`Plano “${name}” criado.`);
      }
      closeModal();
      render();
    });

    updatePreview();
    dialog.showModal();
    nameInput.focus();
  }

  function open() {
    ensureScreen();
    render();
    screen.hidden = false;
    document.body.classList.add('reading-plans-open');
    syncNav('plans');
  }

  function close() {
    if (screen) screen.hidden = true;
    document.body.classList.remove('reading-plans-open');
    syncNav();
  }

  function openPlanById(planId) {
    const plans = getPlans();
    const exists = planId && plans.some(p => p.id === planId);
    activePlanId = exists ? planId : null;
    if (exists) writeLastOpenedPlanId(planId);
    bookFilterQuery = '';
    collapsedGroups = new Set();
    open();
  }

  function getLastOpenedPlanSummary() {
    const plans = getPlans();
    if (!plans.length) return null;
    const lastId = readLastOpenedPlanId();
    const picked = (lastId && plans.find(p => p.id === lastId))
      || plans.find(p => !computePlanMetrics(p, books).done)
      || plans[0];
    if (!picked) return null;
    const metrics = computePlanMetrics(picked, books);
    const next = metrics.nextChapter
      ? {
          bookId: metrics.nextChapter.bookId,
          bookName: metrics.nextChapter.bookName,
          chapter: metrics.nextChapter.chapter,
          key: metrics.nextChapter.key
        }
      : null;
    return {
      id: picked.id,
      title: picked.name || picked.title || 'Plano de leitura',
      completed: metrics.read,
      total: metrics.total,
      pct: metrics.percent,
      done: metrics.done,
      nextChapter: next
    };
  }

  function getSummaryStats() {
    const plans = getPlans();
    if (!plans.length) return { count: 0, meta: 'Crie seu primeiro plano' };
    const inProgress = plans.filter(p => !computePlanMetrics(p, books).done).length;
    return {
      count: plans.length,
      meta: plans.length === 1
        ? (inProgress ? '1 plano ativo' : '1 plano concluído')
        : `${plans.length} planos (${inProgress} ${inProgress === 1 ? 'ativo' : 'ativos'})`
    };
  }

  return { open, close, render, getSummaryStats, openPlanById, getLastOpenedPlanSummary };
}
