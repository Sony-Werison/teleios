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

function formatDatePtBr(iso) {
  const match = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(dt);
}

function makeId(prefix = 'book') {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeSummary(summary) {
  const src = summary && typeof summary === 'object' ? summary : {};
  const chapters = Array.isArray(src.chapters)
    ? src.chapters.map((ch, idx) => ({
        id: String(ch?.id || makeId('ch')),
        title: String(ch?.title || `Capítulo ${idx + 1}`),
        argument: String(ch?.argument || ''),
        sections: Array.isArray(ch?.sections)
          ? ch.sections.map(sec => ({
              id: String(sec?.id || makeId('sec')),
              name: String(sec?.name || ''),
              argument: String(sec?.argument || '')
            }))
          : []
      }))
    : [];
  return {
    theme: String(src.theme || ''),
    thesis: String(src.thesis || ''),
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

export function buildBookSummaryMarkdown(book) {
  const summary = normalizeSummary(book?.summary);
  const lines = [];
  if (book?.title) {
    lines.push(`# ${book.title}${book.author ? ` — ${book.author}` : ''}`);
    lines.push('');
  }
  lines.push(`**Tema do livro** - ${summary.theme.trim() || '_(preencher)_'}`);
  lines.push('');
  lines.push(`**Tese do autor** - ${summary.thesis.trim() || '_(preencher)_'}`);

  if (summary.chapters.length) {
    for (let i = 0; i < summary.chapters.length; i++) {
      const ch = summary.chapters[i];
      const headingTitle = ch.title.trim() || `Capítulo ${i + 1}`;
      lines.push('');
      lines.push(`## ${headingTitle}`);
      lines.push('');
      if (ch.argument.trim()) {
        lines.push(ch.argument.trim());
        lines.push('');
      }
      const validSections = ch.sections.filter(sec => sec.name.trim() || sec.argument.trim());
      for (const sec of validSections) {
        const name = sec.name.trim() || 'Seção';
        const arg = sec.argument.trim() || '_(preencher)_';
        lines.push(`- **${name}**: ${arg}`);
      }
    }
  }
  const typedNotes = String(book?.typedNotes || '').trim();
  if (typedNotes) {
    lines.push('');
    lines.push('## Anotações');
    lines.push('');
    lines.push(typedNotes);
  }
  return lines.join('\n').trim() + '\n';
}

function countMappedItems(summary) {
  const s = normalizeSummary(summary);
  const chapterCount = s.chapters.length;
  const sectionCount = s.chapters.reduce((sum, ch) => sum + ch.sections.length, 0);
  const hasCore = Boolean(s.theme.trim() || s.thesis.trim());
  return { chapterCount, sectionCount, hasCore };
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

export function createBookshelfController({
  escapeHtml = defaultEscapeHtml,
  attachHeader = () => {},
  confirmDialog = ({ onConfirm }) => onConfirm?.(),
  showToast = () => {},
  syncNav = () => {}
} = {}) {
  let screen = null;
  let activeBookId = null;
  let activeBookTab = 'flow'; // 'flow' | 'notes' | 'preview'
  let notesViewMode = typeof window !== 'undefined' && window.innerWidth >= 920 ? 'split' : 'typed'; // 'split' | 'typed' | 'handwriting'
  let statusFilter = 'all';
  let searchQuery = '';
  let saveTimer = null;
  let activeHandwritingPad = null;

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

  function destroyHandwritingPad() {
    if (!activeHandwritingPad) return;
    const pad = activeHandwritingPad;
    activeHandwritingPad = null;
    try { pad.flush(); } catch {}
    try { pad.destroy(); } catch {}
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
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && screen && !screen.hidden && !document.querySelector('dialog[open]') && !screen.querySelector('.brand-nav-menu:not([hidden])')) {
        if (activeBookId) {
          destroyHandwritingPad();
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
      debouncedSummaryUpdate(book => {
        book.summary.theme = themeInput.value;
        return book;
      });
      return;
    }

    const thesisInput = event.target.closest('[data-bs-flow-thesis]');
    if (thesisInput) {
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

    const typedNotesInput = event.target.closest('[data-bs-typed-notes]');
    if (typedNotesInput) {
      const countEl = screen?.querySelector('[data-bs-typed-count]');
      if (countEl) {
        const words = countBookWords(typedNotesInput.value);
        countEl.textContent = words === 0 ? 'Vazio' : `${words} ${words === 1 ? 'palavra' : 'palavras'}`;
      }
      debouncedSummaryUpdate(book => {
        book.typedNotes = typedNotesInput.value;
        return book;
      });
      return;
    }

    const secArgInput = event.target.closest('[data-bs-sec-arg]');
    if (secArgInput) {
      const { chId, secId } = secArgInput.dataset;
      debouncedSummaryUpdate(book => {
        const ch = book.summary.chapters.find(c => c.id === chId);
        const sec = ch?.sections.find(s => s.id === secId);
        if (sec) sec.argument = secArgInput.value;
        return book;
      });
      return;
    }
  }

  function debouncedSummaryUpdate(mutator) {
    if (!activeBookId) return;
    const bookId = activeBookId;
    scheduleSaveStatus('Salvando...');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      flushBookSave(bookId, book => {
        const copy = { ...book, summary: normalizeSummary(book.summary) };
        return mutator(copy);
      });
      scheduleSaveStatus('Salvo automaticamente');
    }, 280);
  }

  function handleScreenChange(event) {
    const statusSelect = event.target.closest('[data-bs-quick-status]');
    if (statusSelect && activeBookId) {
      const nextStatus = statusSelect.value;
      flushBookSave(activeBookId, book => ({ ...book, status: nextStatus }));
      scheduleSaveStatus('Status atualizado');
      showToast(`Status alterado para ${STATUS_LABEL[nextStatus] || nextStatus}.`);
    }
  }

  function handleScreenClick(event) {
    const closeLink = event.target.closest('[data-bs-close]');
    if (closeLink) {
      event.preventDefault();
      close();
      return;
    }

    const addBtn = event.target.closest('[data-bs-add]');
    if (addBtn) {
      openBookDialog();
      return;
    }

    const filterBtn = event.target.closest('[data-bs-filter]');
    if (filterBtn) {
      statusFilter = filterBtn.dataset.bsFilter;
      render();
      return;
    }

    const openBookBtn = event.target.closest('[data-bs-open-book]');
    if (openBookBtn) {
      destroyHandwritingPad();
      activeBookId = openBookBtn.dataset.bsOpenBook;
      activeBookTab = 'flow';
      render();
      return;
    }

    const backBtn = event.target.closest('[data-bs-back]');
    if (backBtn) {
      clearTimeout(saveTimer);
      destroyHandwritingPad();
      activeBookId = null;
      activeBookTab = 'flow';
      render();
      return;
    }

    const editBtn = event.target.closest('[data-bs-edit-book]');
    if (editBtn) {
      const book = getBooks().find(b => b.id === editBtn.dataset.bsEditBook);
      if (book) openBookDialog(book);
      return;
    }

    const deleteBtn = event.target.closest('[data-bs-delete-book]');
    if (deleteBtn) {
      const book = getBooks().find(b => b.id === deleteBtn.dataset.bsDeleteBook);
      if (!book) return;
      confirmDialog({
        title: `Excluir “${book.title}”?`,
        message: 'Os dados do livro, o fluxo de resumo e as anotações serão removidos da estante.',
        confirmLabel: 'Excluir livro',
        onConfirm: () => {
          if (activeBookId === book.id) destroyHandwritingPad();
          saveBooks(getBooks().filter(b => b.id !== book.id));
          if (activeBookId === book.id) activeBookId = null;
          render();
          showToast(`“${book.title}” removido da estante.`);
        }
      });
      return;
    }

    const tabBtn = event.target.closest('[data-bs-tab]');
    if (tabBtn && activeBookId) {
      const nextTab = tabBtn.dataset.bsTab;
      if (nextTab !== activeBookTab) {
        destroyHandwritingPad();
        activeBookTab = nextTab;
        if (tabBtn.dataset.bsNotesMode) {
          notesViewMode = tabBtn.dataset.bsNotesMode;
        }
        render();
      }
      return;
    }

    const notesModeBtn = event.target.closest('[data-bs-notes-mode]');
    if (notesModeBtn && activeBookId) {
      const nextMode = notesModeBtn.dataset.bsNotesMode;
      if (nextMode && nextMode !== notesViewMode) {
        destroyHandwritingPad();
        notesViewMode = nextMode;
        render();
      }
      return;
    }

    const copyNotesBtn = event.target.closest('[data-bs-copy-notes]');
    if (copyNotesBtn && activeBookId) {
      const book = getBooks().find(b => b.id === activeBookId);
      const text = String(book?.typedNotes || '').trim();
      if (!text) {
        showToast('Nenhuma anotação digitada para copiar.');
        return;
      }
      navigator.clipboard?.writeText(text).then(
        () => showToast('Anotações copiadas.'),
        () => showToast('Não foi possível copiar automaticamente.')
      );
      return;
    }

    const copyMdBtn = event.target.closest('[data-bs-copy-md]');
    if (copyMdBtn && activeBookId) {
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
      newInputs[newInputs.length - 1]?.focus();
      return;
    }

    const moveChBtn = event.target.closest('[data-bs-move-chapter]');
    if (moveChBtn && activeBookId) {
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
      inputs?.[inputs.length - 1]?.focus();
      return;
    }

    const delSecBtn = event.target.closest('[data-bs-del-section]');
    if (delSecBtn && activeBookId) {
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
        const aDate = a.finishedAt || a.startedAt || a.updatedAt || a.createdAt || '';
        const bDate = b.finishedAt || b.startedAt || b.updatedAt || b.createdAt || '';
        return String(bDate).localeCompare(String(aDate));
      });
  }

  function buildShelfGridMarkup(booksList) {
    if (!booksList.length) {
      return `
        <div class="rp-empty-state">
          <h2>${getBooks().length ? 'Nenhum livro encontrado' : 'Sua estante está vazia'}</h2>
          <p>${getBooks().length ? 'Tente outro filtro ou termo de busca.' : 'Adicione livros buscando pelo título e autor para importar capa, ano e dados automaticamente, depois registre seu resumo em fluxo.'}</p>
          ${getBooks().length ? '' : '<button type="button" class="rp-primary-btn" data-bs-add>+ Adicionar primeiro livro</button>'}
        </div>
      `;
    }

    return `
      <div class="bs-grid">
        ${booksList.map(book => {
          const stats = countMappedItems(book.summary);
          const dateLabel = book.status === 'read' && book.finishedAt
            ? `Lido em ${formatDatePtBr(book.finishedAt)}`
            : book.status === 'reading' && book.startedAt
              ? `Iniciado em ${formatDatePtBr(book.startedAt)}`
              : (book.year ? `Publicado em ${book.year}` : '');
          const flowLabel = stats.chapterCount > 0
            ? `${stats.chapterCount} ${stats.chapterCount === 1 ? 'capítulo' : 'capítulos'} no fluxo`
            : (stats.hasCore ? 'Tema e tese iniciados' : 'Resumo pendente');
          const hasTyped = hasBookTypedNotes(book);
          const strokeCount = getBookHandwritingCount(book);
          const notesHint = hasTyped && strokeCount > 0
            ? 'Texto e manuscrito'
            : hasTyped
              ? 'Texto'
              : strokeCount > 0
                ? 'Manuscrito'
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
                  <div class="bs-card-foot">
                    <span>${escapeHtml(dateLabel || footMeta)}</span>
                    ${dateLabel ? `<span class="bs-card-flow">${escapeHtml(footMeta)}</span>` : ''}
                  </div>
                </div>
              </button>
              <div class="bs-card-actions">
                <button type="button" class="rp-icon-btn" data-bs-edit-book="${escapeHtml(book.id)}" aria-label="Editar dados" title="Editar dados">✎</button>
                <button type="button" class="rp-icon-btn is-danger" data-bs-delete-book="${escapeHtml(book.id)}" aria-label="Excluir livro" title="Excluir livro">✕</button>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderShelfGridOnly() {
    const host = screen?.querySelector('[data-bs-grid-host]');
    if (host) host.innerHTML = buildShelfGridMarkup(buildFilteredBooks());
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
          <p class="library-intro">Registre os livros que você leu, importe capa e metadados pela busca e construa resumos estruturados por capítulo.</p>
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
        <input type="search" class="rp-search-input" data-bs-shelf-search placeholder="Buscar na estante..." value="${escapeHtml(searchQuery)}" aria-label="Buscar livro na estante">
      </div>

      <div data-bs-grid-host>${buildShelfGridMarkup(buildFilteredBooks())}</div>
    `;
  }

  function buildFlowPreviewHtml(book) {
    const s = normalizeSummary(book.summary);
    const typedNotes = String(book.typedNotes || '').trim();
    const strokeCount = getBookHandwritingCount(book);
    return `
      <article class="bs-preview-doc">
        <p><strong>Tema do livro</strong> - ${s.theme.trim() ? escapeHtml(s.theme.trim()).replace(/\n/g, '<br>') : '<em>(preencher)</em>'}</p>
        <p><strong>Tese do autor</strong> - ${s.thesis.trim() ? escapeHtml(s.thesis.trim()).replace(/\n/g, '<br>') : '<em>(preencher)</em>'}</p>
        ${s.chapters.length ? s.chapters.map((ch, idx) => {
          const validSections = ch.sections.filter(sec => sec.name.trim() || sec.argument.trim());
          return `
            <section class="bs-preview-chapter">
              <h3>${escapeHtml(ch.title.trim() || `Capítulo ${idx + 1}`)}</h3>
              ${ch.argument.trim() ? `<p>${escapeHtml(ch.argument.trim()).replace(/\n/g, '<br>')}</p>` : ''}
              ${validSections.length ? `
                <ul>
                  ${validSections.map(sec => `<li><strong>${escapeHtml(sec.name.trim() || 'Seção')}</strong>: ${escapeHtml(sec.argument.trim() || '(preencher)')}</li>`).join('')}
                </ul>
              ` : ''}
            </section>
          `;
        }).join('') : '<p class="bs-preview-empty">Nenhum capítulo mapeado ainda.</p>'}
        ${typedNotes ? `
          <section class="bs-preview-chapter">
            <h3>Anotações digitadas</h3>
            <p class="bs-preview-notes">${escapeHtml(typedNotes).replace(/\n/g, '<br>')}</p>
          </section>
        ` : ''}
        ${strokeCount > 0 ? `
          <section class="bs-preview-chapter bs-preview-handwriting-note">
            <span>Este livro possui <strong>${strokeCount} ${strokeCount === 1 ? 'traço manuscrito' : 'traços manuscritos'}</strong> salvos.</span>
            <button type="button" class="rp-link-btn" data-bs-tab="notes" data-bs-notes-mode="handwriting">Abrir manuscrito →</button>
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

  function buildBookNotesHtml(book) {
    const words = countBookWords(book.typedNotes);
    const strokeCount = getBookHandwritingCount(book);
    const showTyped = notesViewMode === 'typed' || notesViewMode === 'split';
    const showHandwriting = notesViewMode === 'handwriting' || notesViewMode === 'split';
    return `
      <section class="bs-notes-workspace is-${escapeHtml(notesViewMode)}" aria-label="Anotações do livro">
        <div class="bs-notes-toolbar">
          <div class="bs-notes-mode-switch" role="tablist" aria-label="Formato das anotações">
            <button type="button" role="tab" aria-selected="${notesViewMode === 'split' ? 'true' : 'false'}" class="${notesViewMode === 'split' ? 'is-active' : ''}" data-bs-notes-mode="split">Lado a lado</button>
            <button type="button" role="tab" aria-selected="${notesViewMode === 'typed' ? 'true' : 'false'}" class="${notesViewMode === 'typed' ? 'is-active' : ''}" data-bs-notes-mode="typed">Texto digitado</button>
            <button type="button" role="tab" aria-selected="${notesViewMode === 'handwriting' ? 'true' : 'false'}" class="${notesViewMode === 'handwriting' ? 'is-active' : ''}" data-bs-notes-mode="handwriting">Manuscrito</button>
          </div>
          <span class="bs-notes-summary">${words ? `${words} ${words === 1 ? 'palavra' : 'palavras'}` : 'Sem texto'}${strokeCount ? ` · ${strokeCount} ${strokeCount === 1 ? 'traço' : 'traços'}` : ''}</span>
        </div>

        <div class="bs-notes-grid">
          ${showTyped ? `
            <article class="bs-typed-notes-panel">
              <header class="bs-notes-panel-head">
                <div>
                  <strong>Texto digitado</strong>
                  <span data-bs-typed-count>${words === 0 ? 'Vazio' : `${words} ${words === 1 ? 'palavra' : 'palavras'}`}</span>
                </div>
                <button type="button" class="rp-secondary-btn rp-btn-sm" data-bs-copy-notes>Copiar texto</button>
              </header>
              <textarea
                class="bs-typed-notes-textarea"
                data-bs-typed-notes
                placeholder="Registre citações, reflexões, aplicações, perguntas e conexões bíblicas sobre este livro..."
                aria-label="Anotações digitadas do livro"
              >${escapeHtml(book.typedNotes || '')}</textarea>
            </article>
          ` : ''}
          ${showHandwriting ? `
            <article class="bs-handwriting-panel" data-bs-handwriting-host aria-label="Anotações manuscritas do livro"></article>
          ` : ''}
        </div>
      </section>
    `;
  }

  function mountBookHandwritingPad(book) {
    const host = screen?.querySelector('[data-bs-handwriting-host]');
    if (!host || !book) return;
    destroyHandwritingPad();
    const bookId = book.id;
    activeHandwritingPad = createEmbeddedHandwritingPad({
      handwritingKey: `book:${bookId}`,
      title: book.title || 'Livro',
      value: book.handwriting,
      minHeight: notesViewMode === 'handwriting' ? 560 : 500,
      emptyText: 'Escreva com a S-Pen ou mouse. Segure parado no fim de um traço para linha reta.',
      confirmClear: onConfirm => confirmDialog({
        title: 'Limpar anotações manuscritas?',
        message: 'Todos os traços desta página serão removidos.',
        confirmLabel: 'Limpar',
        onConfirm
      }),
      onSave: savedData => {
        scheduleSaveStatus('Salvando...');
        const ok = flushBookSave(bookId, current => ({
          ...current,
          handwriting: savedData
        }));
        scheduleSaveStatus(ok ? 'Salvo automaticamente' : 'Erro ao salvar');
        const summaryEl = screen?.querySelector('.bs-notes-summary');
        if (summaryEl) {
          const freshBook = getBooks().find(b => b.id === bookId);
          const w = countBookWords(freshBook?.typedNotes);
          const sc = getBookHandwritingCount(freshBook);
          summaryEl.textContent = `${w ? `${w} ${w === 1 ? 'palavra' : 'palavras'}` : 'Sem texto'}${sc ? ` · ${sc} ${sc === 1 ? 'traço' : 'traços'}` : ''}`;
        }
      }
    });
    host.append(activeHandwritingPad.element);
  }

  function renderBookDetail(main, book) {
    const s = normalizeSummary(book.summary);
    const amazonUrl = buildAmazonUrl(book);
    const metaParts = [book.year, book.publisher, book.pages ? `${book.pages} págs.` : '', book.isbn ? `ISBN ${book.isbn}` : ''].filter(Boolean);
    const datesParts = [
      book.startedAt ? `Início: ${formatDatePtBr(book.startedAt)}` : '',
      book.finishedAt ? `Concluído: ${formatDatePtBr(book.finishedAt)}` : ''
    ].filter(Boolean);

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
            ${book.rating ? `<span class="bs-stars bs-stars-lg">${renderRatingStars(book.rating)}</span>` : ''}
            ${amazonUrl ? `<a href="${escapeHtml(amazonUrl)}" target="_blank" rel="noopener noreferrer" class="rp-secondary-btn rp-btn-sm">Ver na Amazon ↗</a>` : ''}
          </div>
          ${book.notes ? `<p class="bs-hero-notes">${escapeHtml(book.notes)}</p>` : ''}
        </div>
      </section>

      <div class="bs-flow-tabs-row">
        <div class="bs-filter-tabs" role="tablist">
          <button type="button" role="tab" aria-selected="${activeBookTab === 'flow' ? 'true' : 'false'}" class="bs-filter-tab ${activeBookTab === 'flow' ? 'is-active' : ''}" data-bs-tab="flow">Fluxo de resumo</button>
          <button type="button" role="tab" aria-selected="${activeBookTab === 'notes' ? 'true' : 'false'}" class="bs-filter-tab ${activeBookTab === 'notes' ? 'is-active' : ''}" data-bs-tab="notes">Anotações${(hasBookTypedNotes(book) || getBookHandwritingCount(book) > 0) ? ` <span>${getBookHandwritingCount(book) > 0 && hasBookTypedNotes(book) ? '2' : '1'}</span>` : ''}</button>
          <button type="button" role="tab" aria-selected="${activeBookTab === 'preview' ? 'true' : 'false'}" class="bs-filter-tab ${activeBookTab === 'preview' ? 'is-active' : ''}" data-bs-tab="preview">Visualizar / Markdown</button>
        </div>
        <button type="button" class="rp-secondary-btn rp-btn-sm" data-bs-copy-md>Copiar Markdown</button>
      </div>

      ${activeBookTab === 'preview'
        ? buildFlowPreviewHtml(book)
        : activeBookTab === 'notes'
          ? buildBookNotesHtml(book)
          : `
        <section class="bs-flow-stage">
          <label class="bs-flow-field">
            <span class="bs-flow-label">Tema do livro</span>
            <span class="bs-flow-hint">Qual o assunto principal do livro? (Resuma em um parágrafo claro e direto).</span>
            <textarea rows="3" data-bs-flow-theme placeholder="Resuma o assunto principal do livro...">${escapeHtml(s.theme)}</textarea>
          </label>

          <label class="bs-flow-field">
            <span class="bs-flow-label">Tese do autor</span>
            <span class="bs-flow-hint">O que o autor quer ensinar com a mensagem do livro? Qual é a ideia central que ele defende?</span>
            <textarea rows="3" data-bs-flow-thesis placeholder="Descreva a ideia central defendida pelo autor...">${escapeHtml(s.thesis)}</textarea>
          </label>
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
              ${s.chapters.map((ch, idx) => `
                <article class="bs-chapter-card" data-ch-card="${escapeHtml(ch.id)}">
                  <div class="bs-chapter-card-head">
                    <span class="bs-chapter-index">${String(idx + 1).padStart(2, '0')}</span>
                    <input type="text" class="bs-chapter-title-input" data-bs-ch-title="${escapeHtml(ch.id)}" value="${escapeHtml(ch.title)}" placeholder="Título do capítulo (ex.: Capítulo 1 — A fé verdadeira)" aria-label="Título do capítulo ${idx + 1}">
                    <div class="bs-chapter-card-actions">
                      <button type="button" class="rp-icon-btn" data-bs-move-chapter="${escapeHtml(ch.id)}" data-dir="up" aria-label="Mover para cima" ${idx === 0 ? 'disabled' : ''}>↑</button>
                      <button type="button" class="rp-icon-btn" data-bs-move-chapter="${escapeHtml(ch.id)}" data-dir="down" aria-label="Mover para baixo" ${idx === s.chapters.length - 1 ? 'disabled' : ''}>↓</button>
                      <button type="button" class="rp-icon-btn is-danger" data-bs-del-chapter="${escapeHtml(ch.id)}" aria-label="Remover capítulo">✕</button>
                    </div>
                  </div>

                  <label class="bs-flow-field">
                    <span class="bs-flow-hint">Breve resumo do argumento central deste capítulo que prova a tese principal</span>
                    <textarea rows="2" data-bs-ch-arg="${escapeHtml(ch.id)}" placeholder="Qual é o argumento central deste capítulo?">${escapeHtml(ch.argument)}</textarea>
                  </label>

                  <div class="bs-sections-list">
                    ${ch.sections.map((sec, sIdx) => `
                      <div class="bs-section-row">
                        <span class="bs-section-bullet" aria-hidden="true">•</span>
                        <div class="bs-section-inputs">
                          <input type="text" data-bs-sec-name data-ch-id="${escapeHtml(ch.id)}" data-sec-id="${escapeHtml(sec.id)}" value="${escapeHtml(sec.name)}" placeholder="Nome da Seção ${sIdx + 1} do capítulo" aria-label="Nome da seção ${sIdx + 1}">
                          <textarea rows="2" data-bs-sec-arg data-ch-id="${escapeHtml(ch.id)}" data-sec-id="${escapeHtml(sec.id)}" placeholder="Explicação de qual é o argumento desta seção e como ele contribui para o capítulo.">${escapeHtml(sec.argument)}</textarea>
                        </div>
                        <button type="button" class="rp-icon-btn is-danger" data-bs-del-section data-ch-id="${escapeHtml(ch.id)}" data-sec-id="${escapeHtml(sec.id)}" aria-label="Remover seção">✕</button>
                      </div>
                    `).join('')}
                  </div>

                  <button type="button" class="rp-link-btn bs-add-section-btn" data-bs-add-section="${escapeHtml(ch.id)}">+ Adicionar seção</button>
                </article>
              `).join('')}
            </div>
          ` : `
            <div class="rp-empty-inline">
              Nenhum capítulo adicionado ainda. Clique em <strong>+ Adicionar capítulo</strong> para começar a mapear o livro.
            </div>
          `}
        </section>
      `}
    `;
    if (activeBookTab === 'notes' && (notesViewMode === 'handwriting' || notesViewMode === 'split')) {
      mountBookHandwritingPad(book);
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
            <input type="search" data-bs-lookup-query placeholder="Buscar título e autor (importa capa, ano, páginas e ISBN)..." value="${escapeHtml(existing ? `${existing.title} ${existing.author || ''}`.trim() : '')}">
            <button type="button" class="rp-secondary-btn rp-btn-sm" data-bs-lookup-btn>Buscar</button>
          </div>
          <p class="bs-lookup-note">Metadados consultados na Open Library (a Amazon não libera API gratuita sem credencial). Um link direto da Amazon também é salvo para cada livro.</p>
          <div class="bs-lookup-results" data-bs-lookup-results hidden></div>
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
          <label class="rp-field">
            <span>ISBN</span>
            <input type="text" name="isbn" maxlength="20" value="${escapeHtml(existing?.isbn || '')}">
          </label>
          <label class="rp-field bs-span-2">
            <span>URL da capa (HTTPS, opcional)</span>
            <input type="url" name="coverUrl" placeholder="https://..." value="${escapeHtml(existing?.coverUrl || '')}">
          </label>
          <label class="rp-field">
            <span>Status</span>
            <select name="status">
              ${STATUS_OPTIONS.map(opt => `<option value="${opt.id}" ${(existing?.status || 'read') === opt.id ? 'selected' : ''}>${opt.label}</option>`).join('')}
            </select>
          </label>
          <label class="rp-field">
            <span>Avaliação</span>
            <select name="rating">
              <option value="0" ${!(existing?.rating) ? 'selected' : ''}>Sem nota</option>
              ${[5, 4, 3, 2, 1].map(n => `<option value="${n}" ${Number(existing?.rating) === n ? 'selected' : ''}>${n} ${n === 1 ? 'estrela' : 'estrelas'}</option>`).join('')}
            </select>
          </label>
          <label class="rp-field">
            <span>Data de início</span>
            <input type="date" name="startedAt" value="${escapeHtml(existing?.startedAt || '')}">
          </label>
          <label class="rp-field">
            <span>Data de conclusão</span>
            <input type="date" name="finishedAt" value="${escapeHtml(existing?.finishedAt || '')}">
          </label>
          <label class="rp-field bs-span-2">
            <span>Observações rápidas (opcional)</span>
            <textarea name="notes" rows="2" maxlength="600" placeholder="Impressões iniciais, edição lida, recomendação...">${escapeHtml(existing?.notes || '')}</textarea>
          </label>
        </div>

        <div class="rp-modal-error" data-bs-modal-error hidden></div>

        <div class="app-modal-actions">
          <button type="button" class="rp-secondary-btn" data-bs-modal-cancel>Cancelar</button>
          <button type="submit" class="rp-primary-btn">${existing ? 'Salvar alterações' : 'Adicionar à estante'}</button>
        </div>
      </form>
    `;
    document.body.append(dialog);

    const form = dialog.querySelector('form');
    const lookupInput = dialog.querySelector('[data-bs-lookup-query]');
    const lookupBtn = dialog.querySelector('[data-bs-lookup-btn]');
    const resultsBox = dialog.querySelector('[data-bs-lookup-results]');
    const errorEl = dialog.querySelector('[data-bs-modal-error]');
    let amazonUrlFromLookup = existing?.amazonUrl || '';
    let lookupController = null;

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
      resultsBox.innerHTML = '<div class="bs-lookup-empty">Buscando metadados...</div>';
      try {
        const res = await fetch(`/api/book-search?q=${encodeURIComponent(q)}`, { signal: lookupController.signal });
        const data = await res.json();
        if (!res.ok) {
          resultsBox.innerHTML = `<div class="bs-lookup-empty is-error">${escapeHtml(data?.error || 'Não foi possível buscar agora.')}</div>`;
          return;
        }
        const items = Array.isArray(data?.results) ? data.results : [];
        if (!items.length) {
          resultsBox.innerHTML = '<div class="bs-lookup-empty">Nenhum resultado encontrado. Você pode preencher manualmente abaixo.</div>';
          return;
        }
        resultsBox.innerHTML = items.map((item, idx) => `
          <button type="button" class="bs-lookup-item" data-bs-pick-result="${idx}">
            ${item.coverUrl
              ? `<img src="${escapeHtml(item.coverUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`
              : '<span class="bs-lookup-no-cover" aria-hidden="true">Livro</span>'}
            <span class="bs-lookup-copy">
              <strong>${escapeHtml(item.title)}</strong>
              <span>${escapeHtml([item.author, item.year, item.publisher].filter(Boolean).join(' · ') || item.source)}</span>
            </span>
          </button>
        `).join('');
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
      const status = STATUS_LABEL[form.elements.status.value] ? form.elements.status.value : 'read';
      const rating = Math.min(5, Math.max(0, Number(form.elements.rating.value) || 0));
      const startedAt = form.elements.startedAt.value.trim();
      const finishedAt = form.elements.finishedAt.value.trim();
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
        saveBooks(updated);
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
        saveBooks(booksList);
        activeBookId = created.id;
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
    clearTimeout(saveTimer);
    destroyHandwritingPad();
    if (screen) screen.hidden = true;
    document.body.classList.remove('bookshelf-open');
    syncNav();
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

  return { open, close, render, getSummaryStats };
}
