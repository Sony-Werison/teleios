export const BIBLE_ART_PREF_KEY = 'canvas-biblico-bible-art-v1';
const LEGACY_BIBLE_ART_PREF_KEY = 'teleios-bible-art-v1';
const MANY_BIBLES_TITLE = 'A arte de fundo volta quando houver uma só Bíblia aberta';
const BIBLE_ART_FADE_OUT_MS = 260;
const BIBLE_ART_CROSSFADE_MS = 320;
const BIBLE_ART_SCROLL_DEBOUNCE_MS = 90;
const BIBLE_ART_PROGRAMMATIC_SCROLL_MS = 850;
const PERICOPE_PULSE_MS = 2900;
const fadeTimers = new WeakMap();
const crossfadeTimers = new WeakMap();
const readerStates = new WeakMap();
const preloadedArtUrls = new Set();
const nextChapterTimers = new WeakMap();
const BIBLE_ART_CATALOG_CACHE_KEY = 'teleios-bible-art-catalog-v1';
const BIBLE_ART_CATALOG_TTL_MS = 24 * 60 * 60 * 1000;

const DEFAULT_BIBLE_ART_BASE_URL = 'https://jddepijzyaiufsaaazxn.supabase.co/storage/v1/object/public/bible-art';
const SOURCE_SITE = 'The Anselm Project';
const SOURCE_URL = 'https://www.anselm-project.com/';

export function getBibleArtBaseUrl() {
  try {
    const override = typeof window !== 'undefined' ? window.__TELEIOS_BIBLE_ART_BASE_URL__ : '';
    if (override) return String(override).replace(/\/+$/, '');
  } catch {}
  return DEFAULT_BIBLE_ART_BASE_URL;
}

export const BIBLE_ART_COLLECTION = [];

let catalogData = null;
let catalogPromise = null;
let catalogFailed = false;
let catalogCachedAt = 0;

function readCachedCatalog() {
  try {
    const raw = localStorage.getItem(BIBLE_ART_CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.data?.chapters || typeof parsed.data !== 'object') return null;
    return { data: parsed.data, savedAt: Number(parsed.savedAt) || 0, baseUrl: String(parsed.baseUrl || '') };
  } catch {
    return null;
  }
}

function writeCachedCatalog(data, baseUrl) {
  try {
    localStorage.setItem(BIBLE_ART_CATALOG_CACHE_KEY, JSON.stringify({ data, savedAt: Date.now(), baseUrl }));
  } catch {}
}

// Hidrata o catálogo sincronamente do localStorage para zero espera ao abrir o capítulo
(function hydrateCatalogOnBoot() {
  const cached = readCachedCatalog();
  if (cached && (!cached.baseUrl || cached.baseUrl === getBibleArtBaseUrl())) {
    catalogData = cached.data;
    catalogCachedAt = cached.savedAt;
  }
})();

function normalizeBookId(book) {
  const raw = String(book || '').trim().toLowerCase();
  if (!raw) return '';
  // Preserva distinção entre Jó (Job) e Jo (João), que colidiriam sem acento
  if (raw === 'jó' || raw === 'job') return 'jó';
  if (raw === 'fp') return 'fl';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function hydrateCatalogEntry(bookId, chapterNumber, entry, index) {
  if (!Array.isArray(entry) || !entry[0]) return null;
  const filename = String(entry[0]);
  const startVerse = Number(entry[1]);
  const endVerse = Number(entry[2]);
  const label = String(entry[3] || '');
  const baseUrl = getBibleArtBaseUrl();
  const hasRange = Number.isFinite(startVerse) && Number.isFinite(endVerse);
  return {
    id: `${bookId}-${chapterNumber}-${filename}-${index}`,
    url: `${baseUrl}/images/${encodeURIComponent(filename)}`,
    title: label || filename.replace(/\.webp$/i, ''),
    book: bookId,
    chapters: [chapterNumber],
    verseRange: hasRange ? [startVerse, endVerse] : undefined,
    objectPosition: '50% 40%',
    artist: SOURCE_SITE,
    source: catalogData?.source || SOURCE_SITE,
    sourceUrl: catalogData?.sourceUrl || SOURCE_URL,
    license: ''
  };
}

export function loadBibleArtCatalog({ forceRefresh = false } = {}) {
  if (catalogData && !forceRefresh) return Promise.resolve(catalogData);
  if (catalogPromise) return catalogPromise;
  if (catalogFailed && !forceRefresh) return Promise.resolve(null);
  const baseUrl = getBibleArtBaseUrl();
  const url = `${baseUrl}/catalog.json`;
  catalogPromise = fetch(url, { mode: 'cors' })
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(data => {
      if (!data || typeof data !== 'object' || !data.chapters) {
        throw new Error('Catálogo de arte inválido');
      }
      catalogData = data;
      catalogCachedAt = Date.now();
      catalogFailed = false;
      writeCachedCatalog(data, baseUrl);
      return catalogData;
    })
    .catch(() => {
      if (!catalogData) catalogFailed = true;
      return catalogData;
    })
    .finally(() => {
      catalogPromise = null;
    });
  return catalogPromise;
}

let cachedUniqueCatalogEntries = null;
let cachedUniqueCatalogRef = null;

function getUniqueCatalogEntries() {
  if (!catalogData?.chapters || typeof catalogData.chapters !== 'object') return [];
  if (cachedUniqueCatalogRef === catalogData && Array.isArray(cachedUniqueCatalogEntries)) {
    return cachedUniqueCatalogEntries;
  }
  const seen = new Set();
  const entries = [];
  for (const [bookId, chapters] of Object.entries(catalogData.chapters)) {
    if (!chapters || typeof chapters !== 'object') continue;
    for (const [chapterKey, list] of Object.entries(chapters)) {
      if (!Array.isArray(list)) continue;
      const chapterNum = Number(chapterKey);
      for (let i = 0; i < list.length; i += 1) {
        const raw = list[i];
        if (!Array.isArray(raw) || !raw[0]) continue;
        const filename = String(raw[0]);
        if (seen.has(filename)) continue;
        seen.add(filename);
        const hydrated = hydrateCatalogEntry(bookId, chapterNum, raw, i);
        if (hydrated) entries.push(hydrated);
      }
    }
  }
  cachedUniqueCatalogRef = catalogData;
  cachedUniqueCatalogEntries = entries;
  return entries;
}

function pickFromCatalogEntries(entries, excludeUrl = '') {
  if (!entries.length) return null;
  if (entries.length === 1) return entries[0];
  const pool = excludeUrl ? entries.filter(item => item.url !== excludeUrl) : entries;
  const target = pool.length ? pool : entries;
  return target[Math.floor(Math.random() * target.length)] || null;
}

export function getCachedRandomBibleArtwork({ excludeUrl = '' } = {}) {
  return pickFromCatalogEntries(getUniqueCatalogEntries(), excludeUrl);
}

export async function pickRandomBibleArtwork({ excludeUrl = '' } = {}) {
  if (!catalogData) {
    await loadBibleArtCatalog();
  } else if (Date.now() - catalogCachedAt > BIBLE_ART_CATALOG_TTL_MS) {
    loadBibleArtCatalog({ forceRefresh: true });
  }
  return pickFromCatalogEntries(getUniqueCatalogEntries(), excludeUrl);
}

export function isBibleArtEnabled() {
  try {
    const raw = localStorage.getItem(BIBLE_ART_PREF_KEY);
    if (raw !== null) return raw !== '0' && raw !== 'false';
    const legacy = localStorage.getItem(LEGACY_BIBLE_ART_PREF_KEY);
    if (legacy !== null) return legacy !== '0' && legacy !== 'false';
    return true;
  } catch {
    return true;
  }
}

export function setBibleArtEnabled(enabled) {
  const value = Boolean(enabled);
  try {
    localStorage.setItem(BIBLE_ART_PREF_KEY, value ? '1' : '0');
    localStorage.removeItem(LEGACY_BIBLE_ART_PREF_KEY);
  } catch {}
  return value;
}

export function findChapterBibleArtworks(book, chapter) {
  const bookId = normalizeBookId(book);
  const chapterNumber = Number(chapter);
  if (!bookId || !Number.isFinite(chapterNumber) || chapterNumber < 1) return [];
  if (!catalogData?.chapters) return [];

  const list = catalogData.chapters[bookId]?.[String(chapterNumber)];
  if (!Array.isArray(list) || !list.length) return [];

  const matches = list
    .map((entry, index) => hydrateCatalogEntry(bookId, chapterNumber, entry, index))
    .filter(Boolean);
  if (matches.length <= 1) return matches;

  return [...matches].sort((a, b) => {
    const aStart = Array.isArray(a.verseRange) ? Number(a.verseRange[0]) : Number.MAX_SAFE_INTEGER;
    const bStart = Array.isArray(b.verseRange) ? Number(b.verseRange[0]) : Number.MAX_SAFE_INTEGER;
    return aStart - bStart;
  });
}

export function findBibleArtwork(book, chapter, range = null) {
  const chapterNumber = Number(chapter);
  const chapterMatches = findChapterBibleArtworks(book, chapter);
  if (!chapterMatches.length) return null;

  if (range && Number(range.chapter) === chapterNumber && Number.isFinite(Number(range.start))) {
    const startVerse = Number(range.start);
    const endVerse = Number.isFinite(Number(range.end)) ? Number(range.end) : startVerse;
    const ranged = chapterMatches.find(
      item =>
        Array.isArray(item.verseRange) &&
        startVerse <= item.verseRange[1] &&
        endVerse >= item.verseRange[0]
    );
    if (ranged) return ranged;
  }

  return chapterMatches.find(item => item.isChapterDefault) || chapterMatches[0];
}

function getToggleIconSvg() {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-5-5L5 20"/></svg>';
}

function getEyeIconSvg(hidden = false) {
  if (hidden) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
  }
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.7 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.3"/><path d="M6.6 6.6A17.7 17.7 0 0 0 2 12s3.6 7 10 7a10.4 10.4 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="m3 3 18 18"/></svg>';
}

function prefersReducedMotion() {
  try {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

export function isPortraitViewport() {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(orientation: portrait)').matches) return true;
    if (window.innerWidth > 0 && window.innerHeight > 0 && window.innerHeight > window.innerWidth) return true;
    return false;
  } catch {
    return false;
  }
}

// Com mais de uma Bíblia aberta a arte descansa, sem mexer na preferência salva; volta quando resta uma.
function hasManyBibles() {
  return Boolean(document.body?.classList.contains('has-many-bibles'));
}

function shouldSuppressBibleArt() {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(
      hasManyBibles() ||
      document.body?.classList.contains('is-phone-viewport') ||
      window.matchMedia?.('(max-width: 760px)').matches ||
      isPortraitViewport()
    );
  } catch {
    return false;
  }
}

function clearTimer(map, reader) {
  const id = map.get(reader);
  if (id) {
    window.clearTimeout(id);
    map.delete(reader);
  }
}

function createArtImage() {
  const img = document.createElement('img');
  img.alt = '';
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.draggable = false;
  return img;
}

function ensureBackdropLayer(reader) {
  let layer = reader.querySelector(':scope > .bible-art-backdrop');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'bible-art-backdrop';
    layer.setAttribute('aria-hidden', 'true');
    layer.append(createArtImage());
    reader.prepend(layer);
  }
  return layer;
}

function ensureBibleArtCenterGroup(paneRoot) {
  if (!paneRoot) return null;
  const statusBar = paneRoot.querySelector('.bible-zoom-statusbar');
  if (!statusBar) return null;
  let group = statusBar.querySelector('[data-bible-art-center-group]');
  if (!group) {
    group = document.createElement('div');
    group.className = 'bible-art-center-group';
    group.dataset.bibleArtCenterGroup = '';
    const zoomControl = statusBar.querySelector('.outline-zoom');
    if (zoomControl) statusBar.insertBefore(group, zoomControl);
    else statusBar.append(group);
  }
  return group;
}

function ensureBibleArtControlsRight(paneRoot) {
  if (!paneRoot) return null;
  const statusBar = paneRoot.querySelector('.bible-zoom-statusbar');
  if (!statusBar) return null;
  const centerGroup = ensureBibleArtCenterGroup(paneRoot) || statusBar;
  let wrap = statusBar.querySelector('[data-bible-art-controls-right]');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'bible-art-controls-right';
    wrap.dataset.bibleArtControlsRight = '';
    centerGroup.append(wrap);
  } else if (wrap.parentNode !== centerGroup) {
    centerGroup.append(wrap);
  }
  return wrap;
}

function ensureAttributionSlot(paneRoot) {
  const host = ensureBibleArtControlsRight(paneRoot) || paneRoot?.querySelector?.('.bible-zoom-statusbar');
  if (!host) return null;
  let slot = host.querySelector('.bible-art-credit');
  if (!slot) {
    // Migra eventual slot legado que ainda esteja no .reader-footer
    const legacy = paneRoot?.querySelector?.('.reader-footer .bible-art-credit');
    if (legacy) {
      slot = legacy;
      host.append(slot);
    } else {
      slot = document.createElement('span');
      slot.className = 'bible-art-credit';
      slot.hidden = true;
      host.append(slot);
    }
  }
  return slot;
}

function setControlsRightDisabled(paneRoot, disabled) {
  const wrap = paneRoot?.querySelector?.('[data-bible-art-controls-right]');
  if (!wrap) return;
  wrap.classList.toggle('is-disabled', Boolean(disabled));
  if (disabled) wrap.setAttribute('aria-disabled', 'true');
  else wrap.removeAttribute('aria-disabled');
  wrap.querySelectorAll('.bible-art-scene-btn').forEach(btn => {
    btn.disabled = Boolean(disabled);
  });
  wrap.querySelectorAll('.bible-art-credit a').forEach(link => {
    if (disabled) link.setAttribute('tabindex', '-1');
    else link.removeAttribute('tabindex');
  });
}

function syncBibleArtOnlyButton(paneRoot, available = false, { disabled = false } = {}) {
  if (!paneRoot) return null;
  const statusBar = paneRoot.querySelector('.bible-zoom-statusbar');
  const reader = paneRoot.querySelector('.passage-reader');
  if (!statusBar || !reader) return null;
  const rightSlot = ensureBibleArtControlsRight(paneRoot) || statusBar;
  let btn = statusBar.querySelector('[data-bible-art-only-toggle]');
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bible-art-only-toggle';
    btn.dataset.bibleArtOnlyToggle = '';
    btn.hidden = true;
    rightSlot.prepend(btn);
  } else if (btn.parentNode !== rightSlot) {
    rightSlot.prepend(btn);
  }
  if (!btn.dataset.bibleArtOnlyBound) {
    btn.dataset.bibleArtOnlyBound = '1';
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      const currentReader = paneRoot.querySelector('.passage-reader');
      if (!currentReader?.classList.contains('has-bible-art') || currentReader.classList.contains('is-bible-art-fading-out')) return;
      const next = !currentReader.classList.contains('is-bible-art-only');
      currentReader.classList.toggle('is-bible-art-only', next);
      paneRoot.classList.toggle('is-bible-art-only', next);
      syncBibleArtOnlyButton(paneRoot, true);
    });
  }
  const active = available && !disabled && reader.classList.contains('is-bible-art-only');
  btn.hidden = !available;
  btn.disabled = Boolean(available && disabled);
  btn.setAttribute('aria-pressed', String(active));
  btn.innerHTML = `${getEyeIconSvg(active)}<span>${active ? 'Mostrar texto' : 'Ocultar texto'}</span>`;
  btn.title = disabled
    ? 'Ative "Arte de fundo" para ocultar o texto'
    : active
      ? 'Mostrar texto bíblico novamente'
      : 'Ocultar texto bíblico e ver apenas a arte de fundo';
  return btn;
}

export function ensureBibleArtToggle(paneRoot, onToggle) {
  if (!paneRoot) return null;
  const statusBar = paneRoot.querySelector('.bible-zoom-statusbar');
  if (!statusBar) return null;
  const centerGroup = ensureBibleArtCenterGroup(paneRoot) || statusBar;
  let btn = statusBar.querySelector('[data-bible-art-toggle]');
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bible-art-toggle';
    btn.dataset.bibleArtToggle = '';
    btn.innerHTML = `${getToggleIconSvg()}<span>Arte de fundo</span>`;
    centerGroup.prepend(btn);
  } else if (btn.parentNode !== centerGroup) {
    centerGroup.prepend(btn);
  }
  ensureBibleArtControlsRight(paneRoot);
  const suppressed = shouldSuppressBibleArt();
  const portrait = isPortraitViewport();
  btn.disabled = suppressed;
  if (suppressed) btn.setAttribute('aria-disabled', 'true');
  else btn.removeAttribute('aria-disabled');
  btn.setAttribute('aria-pressed', String(!suppressed && isBibleArtEnabled()));
  if (portrait) {
    btn.title = 'Arte de fundo disponível apenas no modo paisagem';
  } else if (hasManyBibles()) {
    btn.title = MANY_BIBLES_TITLE;
  }
  if (!btn.dataset.bibleArtBound) {
    btn.dataset.bibleArtBound = '1';
    btn.addEventListener('click', () => {
      if (shouldSuppressBibleArt()) return;
      const next = setBibleArtEnabled(!isBibleArtEnabled());
      if (typeof onToggle === 'function') onToggle(next);
    });
  }
  const reader = paneRoot.querySelector('.passage-reader');
  const activeArt = Boolean(
    !suppressed &&
    reader?.classList.contains('has-bible-art') &&
    !reader.classList.contains('is-bible-art-fading-out')
  );
  syncBibleArtOnlyButton(paneRoot, activeArt);
  return btn;
}

function getOrCreateReaderState(paneRoot, reader) {
  let state = readerStates.get(reader);
  if (!state) {
    state = {
      paneRoot,
      reader,
      book: '',
      chapter: 0,
      range: null,
      scenes: [],
      activeArtId: '',
      manualPinId: '',
      manualPinScrollId: '',
      selectedVerse: null,
      scrollTimer: null,
      ignoreScrollUntil: 0,
      pulseTimer: null,
      listenersBound: false
    };
    readerStates.set(reader, state);
  }
  state.paneRoot = paneRoot;
  return state;
}

function clearScrollTimer(state) {
  if (state?.scrollTimer) {
    window.clearTimeout(state.scrollTimer);
    state.scrollTimer = null;
  }
}

function resolveSceneForVerse(scenes, verseNumber) {
  if (!Array.isArray(scenes) || !scenes.length || !Number.isFinite(verseNumber)) return null;
  return (
    scenes.find(
      item =>
        Array.isArray(item.verseRange) &&
        verseNumber >= Number(item.verseRange[0]) &&
        verseNumber <= Number(item.verseRange[1])
    ) || null
  );
}

function findVerseAtDynamicFocus(passageText) {
  if (!passageText) return null;
  const verses = passageText.querySelectorAll('.verse-text[data-verse]');
  if (!verses.length) return null;

  const containerRect = passageText.getBoundingClientRect();
  if (containerRect.height <= 0) return null;

  const scrollTop = passageText.scrollTop;
  const maxScroll = Math.max(0, passageText.scrollHeight - passageText.clientHeight);
  if (maxScroll <= 1) return null;

  let focusY;
  if (scrollTop <= 4) {
    focusY = containerRect.top + Math.min(containerRect.height * 0.15, 72);
  } else if (scrollTop >= maxScroll - 8) {
    focusY = containerRect.bottom - Math.min(containerRect.height * 0.08, 36);
  } else {
    const progress = Math.max(0, Math.min(1, scrollTop / maxScroll));
    focusY = containerRect.top + containerRect.height * (0.15 + progress * 0.77);
  }

  let bestVerse = null;
  let bestDistance = Infinity;

  for (const el of verses) {
    const rects = el.getClientRects();
    const list = rects.length ? rects : [el.getBoundingClientRect()];
    for (const rect of list) {
      if (rect.height <= 0 || rect.width <= 0) continue;
      if (rect.bottom < containerRect.top - 4 || rect.top > containerRect.bottom + 4) continue;
      if (rect.top <= focusY && rect.bottom >= focusY) {
        const verseNum = Number(el.dataset.verse);
        return Number.isFinite(verseNum) ? verseNum : null;
      }
      const dist = rect.top > focusY ? rect.top - focusY : focusY - rect.bottom;
      if (dist < bestDistance) {
        bestDistance = dist;
        bestVerse = Number(el.dataset.verse);
      }
    }
  }

  return Number.isFinite(bestVerse) ? bestVerse : null;
}

function getScrolledScene(state, passageText) {
  if (!state.scenes.length) return null;
  const verseNum = findVerseAtDynamicFocus(passageText);
  if (verseNum === null) return null;
  return resolveSceneForVerse(state.scenes, verseNum);
}

function resolveDefaultScene(state) {
  if (!state.scenes.length) return null;
  if (state.range && Number(state.range.chapter) === state.chapter && Number.isFinite(Number(state.range.start))) {
    const startVerse = Number(state.range.start);
    const endVerse = Number.isFinite(Number(state.range.end)) ? Number(state.range.end) : startVerse;
    const ranged = state.scenes.find(
      item =>
        Array.isArray(item.verseRange) &&
        startVerse <= Number(item.verseRange[1]) &&
        endVerse >= Number(item.verseRange[0])
    );
    if (ranged) return ranged;
  }
  return state.scenes.find(item => item.isChapterDefault) || state.scenes[0];
}

function resolveEffectiveArtwork(state, passageText, { fromScroll = false } = {}) {
  const scenes = state.scenes;
  if (!scenes.length) return null;
  if (scenes.length === 1) return scenes[0];

  const scrolledScene = getScrolledScene(state, passageText);

  if (fromScroll) {
    if (state.manualPinId && scrolledScene && scrolledScene.id !== state.manualPinScrollId) {
      state.manualPinId = '';
      state.manualPinScrollId = '';
    }
    if (state.selectedVerse !== null && scrolledScene) {
      const selectedScene = resolveSceneForVerse(scenes, state.selectedVerse);
      if (selectedScene && scrolledScene.id !== selectedScene.id) {
        state.selectedVerse = null;
      }
    }
  }

  if (state.manualPinId) {
    const pinned = scenes.find(item => item.id === state.manualPinId);
    if (pinned) return pinned;
  }

  if (state.selectedVerse !== null) {
    const selectedScene = resolveSceneForVerse(scenes, state.selectedVerse);
    if (selectedScene) return selectedScene;
  }

  if (scrolledScene) return scrolledScene;
  return resolveDefaultScene(state);
}

function updateToggleButton(paneRoot, enabled, art) {
  const toggleBtn = paneRoot.querySelector('[data-bible-art-toggle]');
  if (!toggleBtn) return;
  const suppressed = shouldSuppressBibleArt();
  const portrait = isPortraitViewport();
  toggleBtn.disabled = suppressed;
  if (suppressed) toggleBtn.setAttribute('aria-disabled', 'true');
  else toggleBtn.removeAttribute('aria-disabled');
  toggleBtn.setAttribute('aria-pressed', String(!suppressed && enabled));
  if (portrait) {
    toggleBtn.title = 'Arte de fundo disponível apenas no modo paisagem';
    return;
  }
  if (suppressed) {
    toggleBtn.title = hasManyBibles() ? MANY_BIBLES_TITLE : 'Arte de fundo indisponível nesta tela';
    return;
  }
  toggleBtn.title = !enabled
    ? 'Ativar ilustração de fundo nesta leitura'
    : art
      ? `Ocultar ilustração (${art.title})`
      : 'Sem ilustração disponível para este capítulo no momento';
}

function scrollToPericopeStart(state, art) {
  const passageText = state.reader.querySelector('.passage-text');
  if (!passageText || !art) return;
  const startVerse = Array.isArray(art.verseRange) ? Number(art.verseRange[0]) : NaN;
  const targetVerseEl = Number.isFinite(startVerse)
    ? passageText.querySelector(`.verse-text[data-verse="${startVerse}"]`)
    : passageText.querySelector('.verse-text[data-verse]');
  if (!targetVerseEl) return;

  const containerRect = passageText.getBoundingClientRect();
  const targetRect = targetVerseEl.getBoundingClientRect();
  const maxScroll = Math.max(0, passageText.scrollHeight - passageText.clientHeight);
  const topOffset = Math.min(containerRect.height * 0.18, 64);
  const desiredTop = passageText.scrollTop + (targetRect.top - containerRect.top) - topOffset;
  const clampedTop = Math.max(0, Math.min(maxScroll, desiredTop));

  state.ignoreScrollUntil = Date.now() + BIBLE_ART_PROGRAMMATIC_SCROLL_MS;
  passageText.scrollTo({
    top: clampedTop,
    behavior: prefersReducedMotion() ? 'auto' : 'smooth'
  });

  const verseNumEl = targetVerseEl.querySelector('.verse-number');
  if (!verseNumEl) return;
  if (state.pulseTimer) {
    window.clearTimeout(state.pulseTimer);
    state.pulseTimer = null;
  }
  passageText.querySelectorAll('.verse-number.is-pericope-pulse').forEach(el => {
    el.classList.remove('is-pericope-pulse');
  });
  void verseNumEl.offsetWidth;
  verseNumEl.classList.add('is-pericope-pulse');
  const clearPulse = () => {
    verseNumEl.classList.remove('is-pericope-pulse');
    verseNumEl.removeEventListener('animationend', clearPulse);
    if (state.pulseTimer) {
      window.clearTimeout(state.pulseTimer);
      state.pulseTimer = null;
    }
  };
  verseNumEl.addEventListener('animationend', clearPulse, { once: true });
  state.pulseTimer = window.setTimeout(clearPulse, PERICOPE_PULSE_MS);
}

function cycleChapterScene(state, delta, focusedAttr) {
  const { scenes, paneRoot, reader } = state;
  if (shouldSuppressBibleArt() || !isBibleArtEnabled() || scenes.length <= 1) return;
  const currentIndex = Math.max(0, scenes.findIndex(item => item.id === state.activeArtId));
  const nextIndex = (currentIndex + delta + scenes.length) % scenes.length;
  const nextArt = scenes[nextIndex];
  state.manualPinId = nextArt.id;
  state.manualPinScrollId = nextArt.id;
  state.selectedVerse = null;
  clearScrollTimer(state);
  applyArtwork(paneRoot, reader, state, nextArt);
  scrollToPericopeStart(state, nextArt);
  if (focusedAttr) {
    paneRoot.querySelector(`.bible-art-scene-switcher [${focusedAttr}]`)?.focus({ preventScroll: true });
  }
}

function renderCredit(slot, art, state = null) {
  if (!slot) return;
  if (!art) {
    slot.hidden = true;
    slot.replaceChildren();
    return;
  }
  const scenes = state?.scenes || [];
  const showSwitcher = Boolean(state && scenes.length > 1);
  const currentIndex = showSwitcher ? Math.max(0, scenes.findIndex(item => item.id === art.id)) : 0;

  let switcher = slot.querySelector(':scope > .bible-art-scene-switcher');
  if (showSwitcher) {
    if (!switcher) {
      switcher = document.createElement('span');
      switcher.className = 'bible-art-scene-switcher';
      switcher.setAttribute('role', 'group');
      switcher.setAttribute('aria-label', 'Cenas deste capítulo');
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'bible-art-scene-btn';
      prevBtn.dataset.bibleArtPrev = '';
      prevBtn.setAttribute('aria-label', 'Cena anterior');
      prevBtn.title = 'Cena anterior';
      prevBtn.textContent = '‹';
      prevBtn.addEventListener('click', event => {
        event.stopPropagation();
        cycleChapterScene(state, -1, 'data-bible-art-prev');
      });
      const counter = document.createElement('span');
      counter.className = 'bible-art-scene-counter';
      counter.setAttribute('aria-live', 'polite');
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'bible-art-scene-btn';
      nextBtn.dataset.bibleArtNext = '';
      nextBtn.setAttribute('aria-label', 'Próxima cena');
      nextBtn.title = 'Próxima cena';
      nextBtn.textContent = '›';
      nextBtn.addEventListener('click', event => {
        event.stopPropagation();
        cycleChapterScene(state, 1, 'data-bible-art-next');
      });
      switcher.append(prevBtn, counter, nextBtn);
    }
    const counterEl = switcher.querySelector('.bible-art-scene-counter');
    if (counterEl) counterEl.textContent = `${currentIndex + 1}/${scenes.length}`;
  } else {
    switcher = null;
  }

  let textSpan = slot.querySelector(':scope > .bible-art-credit-text');
  if (!textSpan) {
    textSpan = document.createElement('span');
    textSpan.className = 'bible-art-credit-text';
  }
  textSpan.replaceChildren();
  const prefix = document.createTextNode(`Arte: ${art.title} · `);
  const link = document.createElement('a');
  link.href = art.sourceUrl || SOURCE_URL;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = art.source || SOURCE_SITE;
  textSpan.append(prefix, link);

  if (switcher) {
    if (switcher.parentNode !== slot || slot.firstElementChild !== switcher) {
      slot.replaceChildren(switcher, textSpan);
    } else if (textSpan.parentNode !== slot) {
      slot.append(textSpan);
    }
  } else if (textSpan.parentNode !== slot || slot.children.length !== 1) {
    slot.replaceChildren(textSpan);
  }
  slot.hidden = false;
}

function finalizeClearBibleArt(paneRoot, reader, { keepDimmedControls = false } = {}) {
  clearTimer(fadeTimers, reader);
  clearTimer(crossfadeTimers, reader);
  clearTimer(nextChapterTimers, reader);
  const state = readerStates.get(reader);
  if (state) {
    clearScrollTimer(state);
    state.activeArtId = '';
  }
  reader.dataset.bibleArtToken = '';
  reader.dataset.bibleArtPendingId = '';
  reader.classList.remove('has-bible-art', 'is-bible-art-loaded', 'is-bible-art-fading-out', 'is-bible-art-only');
  paneRoot.classList.remove('has-bible-art', 'is-bible-art-only');
  const layer = reader.querySelector(':scope > .bible-art-backdrop');
  if (layer) {
    layer.querySelectorAll('img.is-exiting').forEach(node => node.remove());
    const img = layer.querySelector('img');
    if (img) {
      img.onload = null;
      img.onerror = null;
      img.classList.remove('is-active', 'is-exiting');
      img.dataset.artId = '';
      img.removeAttribute('src');
    }
  }
  const fallbackArt = keepDimmedControls && state?.scenes?.length
    ? (resolveEffectiveArtwork(state, reader.querySelector('.passage-text')) || state.scenes[0])
    : null;
  if (fallbackArt) {
    renderCredit(ensureAttributionSlot(paneRoot), fallbackArt, state);
    syncBibleArtOnlyButton(paneRoot, true, { disabled: true });
    setControlsRightDisabled(paneRoot, true);
  } else {
    renderCredit(paneRoot.querySelector('.bible-art-credit'), null);
    syncBibleArtOnlyButton(paneRoot, false);
    setControlsRightDisabled(paneRoot, false);
  }
}

function preloadArtUrl(url) {
  if (!url || preloadedArtUrls.has(url)) return;
  preloadedArtUrls.add(url);
  const img = new Image();
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  try { img.fetchPriority = 'low'; } catch {}
  img.src = url;
  img.decode?.().catch(() => {});
}

function preloadChapterArtworks(scenes, skipId = '') {
  if (!Array.isArray(scenes) || scenes.length <= 1) return;
  for (const item of scenes) {
    if (!item?.url || item.id === skipId) continue;
    preloadArtUrl(item.url);
  }
}

function scheduleNeighborPreload(reader, state) {
  clearTimer(nextChapterTimers, reader);
  const bookId = state.book;
  const nextChapter = Number(state.chapter) + 1;
  const activeArtId = state.activeArtId;
  const scenesSnapshot = state.scenes;
  const timer = window.setTimeout(() => {
    nextChapterTimers.delete(reader);
    if (shouldSuppressBibleArt() || !isBibleArtEnabled() || state.book !== bookId || state.chapter !== nextChapter - 1) return;
    if (scenesSnapshot.length > 1) preloadChapterArtworks(scenesSnapshot, activeArtId);
    const nextScenes = findChapterBibleArtworks(bookId, nextChapter);
    if (nextScenes[0]?.url) preloadArtUrl(nextScenes[0].url);
  }, 1200);
  nextChapterTimers.set(reader, timer);
}

function scheduleFadeIn(callback) {
  if (prefersReducedMotion()) {
    callback();
    return;
  }
  requestAnimationFrame(callback);
}

function pruneExitingImages(reader, layer) {
  clearTimer(crossfadeTimers, reader);
  if (prefersReducedMotion()) {
    layer.querySelectorAll('img.is-exiting').forEach(node => node.remove());
    return;
  }
  const timer = window.setTimeout(() => {
    layer.querySelectorAll('img.is-exiting').forEach(node => node.remove());
    crossfadeTimers.delete(reader);
  }, BIBLE_ART_CROSSFADE_MS);
  crossfadeTimers.set(reader, timer);
}

function ensurePericopeListeners(paneRoot, reader, state) {
  if (state.listenersBound) return;
  const passageText = reader.querySelector('.passage-text');
  if (!passageText) return;
  state.listenersBound = true;

  passageText.addEventListener(
    'scroll',
    () => {
      if (shouldSuppressBibleArt() || !isBibleArtEnabled() || state.scenes.length <= 1) return;
      if (Date.now() < state.ignoreScrollUntil) return;
      clearScrollTimer(state);
      state.scrollTimer = window.setTimeout(() => {
        state.scrollTimer = null;
        if (shouldSuppressBibleArt() || !isBibleArtEnabled() || state.scenes.length <= 1) return;
        if (Date.now() < state.ignoreScrollUntil) return;
        const nextArt = resolveEffectiveArtwork(state, passageText, { fromScroll: true });
        if (nextArt && nextArt.id !== state.activeArtId) {
          applyArtwork(state.paneRoot, reader, state, nextArt);
        }
      }, BIBLE_ART_SCROLL_DEBOUNCE_MS);
    },
    { passive: true }
  );

  passageText.addEventListener('click', event => {
    if (shouldSuppressBibleArt() || !isBibleArtEnabled() || state.scenes.length <= 1) return;
    const verseEl = event.target?.closest?.('.verse-text[data-verse]');
    if (!verseEl || !passageText.contains(verseEl)) return;
    const clickedVerse = Number(verseEl.dataset.verse);
    if (!Number.isFinite(clickedVerse)) return;
    requestAnimationFrame(() => {
      if (shouldSuppressBibleArt() || !isBibleArtEnabled() || state.scenes.length <= 1) return;
      const liveVerseEl = passageText.querySelector(`.verse-text[data-verse="${clickedVerse}"]`);
      if (liveVerseEl?.classList.contains('is-selected')) {
        state.selectedVerse = clickedVerse;
        state.manualPinId = '';
        state.manualPinScrollId = '';
      } else {
        const firstSelected = passageText.querySelector('.verse-text.is-selected[data-verse]');
        if (firstSelected) {
          state.selectedVerse = Number(firstSelected.dataset.verse);
          state.manualPinId = '';
          state.manualPinScrollId = '';
        } else if (state.selectedVerse === clickedVerse) {
          state.selectedVerse = null;
        } else {
          return;
        }
      }
      clearScrollTimer(state);
      const nextArt = resolveEffectiveArtwork(state, passageText);
      if (nextArt && nextArt.id !== state.activeArtId) {
        applyArtwork(state.paneRoot, reader, state, nextArt);
      }
    });
  }, true);
}

function applyArtwork(paneRoot, reader, state, art) {
  updateToggleButton(paneRoot, true, art);
  state.activeArtId = art.id;

  const wasFadingOut = reader.classList.contains('is-bible-art-fading-out');
  const wasShown = reader.classList.contains('has-bible-art');
  clearTimer(fadeTimers, reader);
  reader.classList.remove('is-bible-art-fading-out');

  const layer = ensureBackdropLayer(reader);
  const credit = ensureAttributionSlot(paneRoot);
  const activeImg = layer.querySelector('img:not(.is-exiting)');

  reader.classList.add('has-bible-art');
  paneRoot.classList.add('has-bible-art');
  renderCredit(credit, art, state);
  syncBibleArtOnlyButton(paneRoot, true, { disabled: false });
  setControlsRightDisabled(paneRoot, false);

  if (activeImg && activeImg.dataset.artId === art.id && activeImg.complete && activeImg.naturalWidth > 0) {
    activeImg.style.objectPosition = art.objectPosition || '50% 40%';
    reader.dataset.bibleArtPendingId = '';
    if (reader.classList.contains('is-bible-art-loaded') && activeImg.classList.contains('is-active') && !wasFadingOut) {
      return art;
    }
    const resumeToken = `${art.id}:${Date.now()}`;
    reader.dataset.bibleArtToken = resumeToken;
    scheduleFadeIn(() => {
      if (reader.dataset.bibleArtToken !== resumeToken) return;
      activeImg.classList.add('is-active');
      reader.classList.add('is-bible-art-loaded');
    });
    return art;
  }

  if (activeImg && reader.dataset.bibleArtPendingId === art.id && !wasFadingOut) {
    return art;
  }

  const requestToken = `${art.id}:${Date.now()}`;
  reader.dataset.bibleArtToken = requestToken;
  reader.dataset.bibleArtPendingId = art.id;

  const shouldCrossfade = Boolean(
    wasShown &&
    !wasFadingOut &&
    activeImg &&
    activeImg.classList.contains('is-active') &&
    activeImg.complete &&
    activeImg.naturalWidth > 0
  );

  let nextImg = activeImg;
  if (shouldCrossfade) {
    layer.querySelectorAll('img.is-exiting').forEach(node => node.remove());
    activeImg.onload = null;
    activeImg.onerror = null;
    activeImg.classList.add('is-exiting');
    nextImg = createArtImage();
    layer.append(nextImg);
  } else {
    if (!nextImg) {
      nextImg = createArtImage();
      layer.append(nextImg);
    }
    nextImg.classList.remove('is-active');
    reader.classList.remove('is-bible-art-loaded');
  }

  nextImg.style.objectPosition = art.objectPosition || '50% 40%';
  nextImg.dataset.artId = art.id;
  try { nextImg.fetchPriority = 'high'; } catch {}

  const reveal = () => {
    if (reader.dataset.bibleArtToken !== requestToken) return;
    reader.dataset.bibleArtPendingId = '';
    scheduleFadeIn(() => {
      if (reader.dataset.bibleArtToken !== requestToken) return;
      void nextImg.offsetWidth;
      nextImg.classList.add('is-active');
      reader.classList.add('is-bible-art-loaded');
      if (shouldCrossfade) pruneExitingImages(reader, layer);
      scheduleNeighborPreload(reader, state);
    });
  };

  nextImg.onload = reveal;
  nextImg.onerror = () => {
    if (reader.dataset.bibleArtToken !== requestToken) return;
    reader.dataset.bibleArtPendingId = '';
    if (shouldCrossfade) {
      nextImg.remove();
    } else {
      clearBibleArtBackdrop(paneRoot, { immediate: true });
    }
  };
  nextImg.src = art.url;
  if (nextImg.complete && nextImg.naturalWidth > 0) {
    reveal();
  }

  return art;
}

export function clearBibleArtBackdrop(paneRoot, { immediate = false, keepDimmedControls = false } = {}) {
  const reader = paneRoot?.querySelector?.('.passage-reader');
  if (!reader) return;
  const state = readerStates.get(reader);
  if (state) clearScrollTimer(state);
  clearTimer(nextChapterTimers, reader);
  const canDimControls = Boolean(keepDimmedControls && state?.scenes?.length);
  const isShown = reader.classList.contains('has-bible-art');
  const isLoaded = reader.classList.contains('is-bible-art-loaded');
  if (immediate || !isShown || !isLoaded || prefersReducedMotion()) {
    finalizeClearBibleArt(paneRoot, reader, { keepDimmedControls: canDimControls });
    return;
  }
  if (reader.classList.contains('is-bible-art-fading-out')) return;

  clearTimer(fadeTimers, reader);
  if (state) state.activeArtId = '';
  reader.dataset.bibleArtToken = `clear:${Date.now()}`;
  reader.dataset.bibleArtPendingId = '';
  reader.classList.remove('is-bible-art-loaded', 'is-bible-art-only');
  paneRoot.classList.remove('is-bible-art-only');
  reader.classList.add('is-bible-art-fading-out');
  const layer = reader.querySelector(':scope > .bible-art-backdrop');
  layer?.querySelectorAll('img').forEach(node => {
    node.onload = null;
    node.onerror = null;
    node.classList.remove('is-active');
  });
  if (canDimControls) {
    syncBibleArtOnlyButton(paneRoot, true, { disabled: true });
    setControlsRightDisabled(paneRoot, true);
  } else {
    syncBibleArtOnlyButton(paneRoot, false);
    setControlsRightDisabled(paneRoot, false);
  }

  const timer = window.setTimeout(() => {
    finalizeClearBibleArt(paneRoot, reader, { keepDimmedControls: canDimControls });
  }, BIBLE_ART_FADE_OUT_MS);
  fadeTimers.set(reader, timer);
}

export function refreshBibleArtPericope(paneRoot) {
  if (!paneRoot) return null;
  const reader = paneRoot.querySelector('.passage-reader');
  if (!reader) return null;
  const state = readerStates.get(reader);
  if (!state || shouldSuppressBibleArt() || !isBibleArtEnabled() || state.scenes.length <= 1) return null;
  const passageText = reader.querySelector('.passage-text');
  const selectedEl = passageText?.querySelector('.verse-text.is-selected[data-verse]');
  if (selectedEl && state.selectedVerse === null && !state.manualPinId) {
    state.selectedVerse = Number(selectedEl.dataset.verse);
  }
  const nextArt = resolveEffectiveArtwork(state, passageText);
  if (nextArt && nextArt.id !== state.activeArtId) {
    return applyArtwork(paneRoot, reader, state, nextArt);
  }
  return nextArt;
}

export function updateBibleArtBackdrop(paneRoot, book, chapter, range = null) {
  if (!paneRoot) return null;
  const reader = paneRoot.querySelector('.passage-reader');
  if (!reader) return null;

  const state = getOrCreateReaderState(paneRoot, reader);
  const bookId = normalizeBookId(book);
  const chapterNumber = Number(chapter);
  const chapterChanged = state.book !== bookId || state.chapter !== chapterNumber;
  if (chapterChanged) {
    clearScrollTimer(state);
    state.book = bookId;
    state.chapter = chapterNumber;
    state.manualPinId = '';
    state.manualPinScrollId = '';
    state.selectedVerse = null;
  }
  state.range = range || null;
  state.scenes = findChapterBibleArtworks(book, chapter);
  ensurePericopeListeners(paneRoot, reader, state);

  if (shouldSuppressBibleArt()) {
    updateToggleButton(paneRoot, false, null);
    clearBibleArtBackdrop(paneRoot, { immediate: true });
    return null;
  }

  const enabled = isBibleArtEnabled();
  if (!enabled) {
    updateToggleButton(paneRoot, false, null);
    clearBibleArtBackdrop(paneRoot, { keepDimmedControls: state.scenes.length > 0 });
    return null;
  }

  if (!catalogData && !catalogFailed) {
    updateToggleButton(paneRoot, true, null);
    const expectedBook = bookId;
    const expectedChapter = chapterNumber;
    loadBibleArtCatalog().then(loaded => {
      if (!loaded || shouldSuppressBibleArt() || !isBibleArtEnabled()) return;
      if (state.book !== expectedBook || state.chapter !== expectedChapter) return;
      if (!paneRoot.isConnected || !reader.isConnected) return;
      state.scenes = findChapterBibleArtworks(expectedBook, expectedChapter);
      const nextArt = resolveEffectiveArtwork(state, reader.querySelector('.passage-text'));
      updateToggleButton(paneRoot, true, nextArt);
      if (nextArt) applyArtwork(paneRoot, reader, state, nextArt);
      else clearBibleArtBackdrop(paneRoot);
    });
    return null;
  }

  if (catalogData && Date.now() - catalogCachedAt > BIBLE_ART_CATALOG_TTL_MS) {
    loadBibleArtCatalog({ forceRefresh: true });
  }

  const passageText = reader.querySelector('.passage-text');
  const art = resolveEffectiveArtwork(state, passageText);
  updateToggleButton(paneRoot, enabled, art);

  if (!art) {
    clearBibleArtBackdrop(paneRoot);
    return null;
  }

  return applyArtwork(paneRoot, reader, state, art);
}

// Pré-carrega o catálogo em segundo plano assim que o app abre (apenas fora do mobile)
if (typeof window !== 'undefined' && !shouldSuppressBibleArt() && isBibleArtEnabled()) {
  if (!catalogData) {
    loadBibleArtCatalog();
  } else if (Date.now() - catalogCachedAt > BIBLE_ART_CATALOG_TTL_MS) {
    window.setTimeout(() => loadBibleArtCatalog({ forceRefresh: true }), 2500);
  }
}
