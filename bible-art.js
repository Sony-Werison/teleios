export const BIBLE_ART_PREF_KEY = 'canvas-biblico-bible-art-v1';
const LEGACY_BIBLE_ART_PREF_KEY = 'teleios-bible-art-v1';
const BIBLE_ART_FADE_OUT_MS = 260;
const BIBLE_ART_CROSSFADE_MS = 320;
const BIBLE_ART_SCROLL_DEBOUNCE_MS = 90;
const BIBLE_ART_PROGRAMMATIC_SCROLL_MS = 850;
const PERICOPE_PULSE_MS = 2900;
const fadeTimers = new WeakMap();
const crossfadeTimers = new WeakMap();
const readerStates = new WeakMap();
const preloadedArtUrls = new Set();

const SOURCE_SITE = 'Wikimedia Commons / FreeBibleimages.org';
const SOURCE_ARTIST = 'Jim Padgett (Sweet Publishing)';
const SOURCE_LICENSE = 'CC BY-SA 3.0';

export const BIBLE_ART_COLLECTION = [
  {
    id: 'jo-6-feeding',
    url: './assets/bible-art/jo-6-10.jpg',
    title: 'A multiplicação dos pães',
    book: 'jo',
    chapters: [6],
    verseRange: [1, 15],
    objectPosition: '50% 42%',
    artist: SOURCE_ARTIST,
    source: SOURCE_SITE,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Gospel_of_John_Chapter_6-10_(Bible_Illustrations_by_Sweet_Media).jpg',
    license: SOURCE_LICENSE
  },
  {
    id: 'jo-6-walking',
    url: './assets/bible-art/jo-6-14.jpg',
    title: 'Jesus anda sobre as águas',
    book: 'jo',
    chapters: [6],
    verseRange: [16, 24],
    objectPosition: '50% 35%',
    artist: SOURCE_ARTIST,
    source: SOURCE_SITE,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Gospel_of_John_Chapter_6-14_(Bible_Illustrations_by_Sweet_Media).jpg',
    license: SOURCE_LICENSE
  },
  {
    id: 'jo-6-bread-of-life',
    url: './assets/bible-art/jo-6-1.jpg',
    title: 'A multidão busca Jesus',
    book: 'jo',
    chapters: [6],
    verseRange: [25, 71],
    isChapterDefault: true,
    objectPosition: '50% 38%',
    artist: SOURCE_ARTIST,
    source: SOURCE_SITE,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Gospel_of_John_Chapter_6-1_(Bible_Illustrations_by_Sweet_Media).jpg',
    license: SOURCE_LICENSE
  },
  {
    id: 'jo-3-nicodemus',
    url: './assets/bible-art/jo-3-1.jpg',
    title: 'Nicodemos visita Jesus à noite',
    book: 'jo',
    chapters: [3],
    objectPosition: '50% 30%',
    artist: SOURCE_ARTIST,
    source: SOURCE_SITE,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Gospel_of_John_Chapter_3-1_(Bible_Illustrations_by_Sweet_Media).jpg',
    license: SOURCE_LICENSE
  },
  {
    id: 'jo-20-resurrection',
    url: './assets/bible-art/jo-20-2.jpg',
    title: 'O anjo no túmulo vazio',
    book: 'jo',
    chapters: [20],
    objectPosition: '50% 38%',
    artist: SOURCE_ARTIST,
    source: SOURCE_SITE,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Gospel_of_John_Chapter_20-2_(Bible_Illustrations_by_Sweet_Media).jpg',
    license: SOURCE_LICENSE
  },
  {
    id: 'gn-1-creation',
    url: './assets/bible-art/gn-1-10.jpg',
    title: 'A criação da terra e das plantas',
    book: 'gn',
    chapters: [1],
    objectPosition: '50% 45%',
    artist: SOURCE_ARTIST,
    source: SOURCE_SITE,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Book_of_Genesis_Chapter_1-10_(Bible_Illustrations_by_Sweet_Media).jpg',
    license: SOURCE_LICENSE
  },
  {
    id: 'sl-23-shepherd',
    url: './assets/bible-art/sl-23-1.jpg',
    title: 'O Bom Pastor',
    book: 'sl',
    chapters: [23],
    objectPosition: '50% 45%',
    artist: SOURCE_ARTIST,
    source: SOURCE_SITE,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Psalms_Chapter_23-1_(Bible_Illustrations_by_Sweet_Media).jpg',
    license: SOURCE_LICENSE
  },
  {
    id: 'mt-5-sermon',
    url: './assets/bible-art/mt-5-1.jpg',
    title: 'O Sermão do Monte',
    book: 'mt',
    chapters: [5],
    objectPosition: '50% 35%',
    artist: SOURCE_ARTIST,
    source: SOURCE_SITE,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Gospel_of_Matthew_Chapter_5-1_(Bible_Illustrations_by_Sweet_Media).jpg',
    license: SOURCE_LICENSE
  },
  {
    id: 'mc-4-storm',
    url: './assets/bible-art/mc-4-14.jpg',
    title: 'Jesus na tempestade',
    book: 'mc',
    chapters: [4],
    objectPosition: '50% 40%',
    artist: SOURCE_ARTIST,
    source: SOURCE_SITE,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Gospel_of_Mark_Chapter_4-14_(Bible_Illustrations_by_Sweet_Media).jpg',
    license: SOURCE_LICENSE
  },
  {
    id: 'lc-15-prodigal',
    url: './assets/bible-art/lc-15-10.jpg',
    title: 'O pai e o filho mais velho',
    book: 'lc',
    chapters: [15],
    objectPosition: '50% 35%',
    artist: SOURCE_ARTIST,
    source: SOURCE_SITE,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Gospel_of_Luke_Chapter_15-10_(Bible_Illustrations_by_Sweet_Media).jpg',
    license: SOURCE_LICENSE
  },
  {
    id: 'at-2-pentecost',
    url: './assets/bible-art/at-2-2.jpg',
    title: 'O Dia de Pentecostes',
    book: 'at',
    chapters: [2],
    objectPosition: '50% 40%',
    artist: SOURCE_ARTIST,
    source: SOURCE_SITE,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Acts_of_the_Apostles_Chapter_2-2_(Bible_Illustrations_by_Sweet_Media).jpg',
    license: SOURCE_LICENSE
  },
  {
    id: 'ap-1-revelation',
    url: './assets/bible-art/ap-1-1.jpg',
    title: 'A revelação dada a João',
    book: 'ap',
    chapters: [1],
    objectPosition: '50% 38%',
    artist: SOURCE_ARTIST,
    source: SOURCE_SITE,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Book_of_Revelation_Chapter_1-1_(Bible_Illustrations_by_Sweet_Media).jpg',
    license: SOURCE_LICENSE
  }
];

function normalizeBookId(book) {
  return String(book || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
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

  const matches = BIBLE_ART_COLLECTION.filter(
    item => item.book === bookId && Array.isArray(item.chapters) && item.chapters.includes(chapterNumber)
  );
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

function ensureAttributionSlot(reader) {
  const footer = reader.querySelector('.reader-footer');
  if (!footer) return null;
  let slot = footer.querySelector('.bible-art-credit');
  if (!slot) {
    slot = document.createElement('span');
    slot.className = 'bible-art-credit';
    slot.hidden = true;
    footer.append(slot);
  }
  return slot;
}

function syncBibleArtOnlyButton(paneRoot, available = false) {
  if (!paneRoot) return null;
  const statusBar = paneRoot.querySelector('.bible-zoom-statusbar');
  const reader = paneRoot.querySelector('.passage-reader');
  if (!statusBar || !reader) return null;
  let btn = statusBar.querySelector('[data-bible-art-only-toggle]');
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bible-art-only-toggle';
    btn.dataset.bibleArtOnlyToggle = '';
    btn.hidden = true;
    const artBtn = statusBar.querySelector('[data-bible-art-toggle]');
    const zoomControl = statusBar.querySelector('.outline-zoom');
    if (artBtn && artBtn.nextSibling) statusBar.insertBefore(btn, artBtn.nextSibling);
    else if (zoomControl) statusBar.insertBefore(btn, zoomControl);
    else statusBar.append(btn);
  }
  if (!btn.dataset.bibleArtOnlyBound) {
    btn.dataset.bibleArtOnlyBound = '1';
    btn.addEventListener('click', () => {
      const currentReader = paneRoot.querySelector('.passage-reader');
      if (!currentReader?.classList.contains('has-bible-art') || currentReader.classList.contains('is-bible-art-fading-out')) return;
      const next = !currentReader.classList.contains('is-bible-art-only');
      currentReader.classList.toggle('is-bible-art-only', next);
      paneRoot.classList.toggle('is-bible-art-only', next);
      syncBibleArtOnlyButton(paneRoot, true);
    });
  }
  const active = available && reader.classList.contains('is-bible-art-only');
  btn.hidden = !available;
  btn.setAttribute('aria-pressed', String(active));
  btn.innerHTML = `${getEyeIconSvg(active)}<span>${active ? 'Mostrar texto' : 'Ocultar texto'}</span>`;
  btn.title = active
    ? 'Mostrar texto bíblico novamente'
    : 'Ocultar texto bíblico e ver apenas a arte de fundo';
  return btn;
}

export function ensureBibleArtToggle(paneRoot, onToggle) {
  if (!paneRoot) return null;
  const statusBar = paneRoot.querySelector('.bible-zoom-statusbar');
  if (!statusBar) return null;
  let btn = statusBar.querySelector('[data-bible-art-toggle]');
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bible-art-toggle';
    btn.dataset.bibleArtToggle = '';
    btn.innerHTML = `${getToggleIconSvg()}<span>Arte de fundo</span>`;
    const zoomControl = statusBar.querySelector('.outline-zoom');
    if (zoomControl) statusBar.insertBefore(btn, zoomControl);
    else statusBar.append(btn);
  }
  btn.setAttribute('aria-pressed', String(isBibleArtEnabled()));
  if (!btn.dataset.bibleArtBound) {
    btn.dataset.bibleArtBound = '1';
    btn.addEventListener('click', () => {
      const next = setBibleArtEnabled(!isBibleArtEnabled());
      if (typeof onToggle === 'function') onToggle(next);
    });
  }
  const reader = paneRoot.querySelector('.passage-reader');
  const activeArt = Boolean(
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
  toggleBtn.setAttribute('aria-pressed', String(enabled));
  toggleBtn.title = !enabled
    ? 'Ativar ilustração de fundo nesta leitura'
    : art
      ? `Ocultar ilustração (${art.title})`
      : 'Sem ilustração cadastrada para este capítulo (teste disponível em Jo 3, Jo 6, Jo 20, Gn 1, Sl 23, Mt 5, Mc 4, Lc 15, At 2 e Ap 1)';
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
  if (!isBibleArtEnabled() || scenes.length <= 1) return;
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
    reader.querySelector(`.bible-art-scene-switcher [${focusedAttr}]`)?.focus({ preventScroll: true });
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
  link.href = art.sourceUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = `${art.artist} / FreeBibleimages (${art.license})`;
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

function finalizeClearBibleArt(paneRoot, reader) {
  clearTimer(fadeTimers, reader);
  clearTimer(crossfadeTimers, reader);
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
  renderCredit(reader.querySelector('.bible-art-credit'), null);
  syncBibleArtOnlyButton(paneRoot, false);
}

function preloadChapterArtworks(scenes) {
  if (!Array.isArray(scenes) || scenes.length <= 1) return;
  for (const item of scenes) {
    if (!item?.url || preloadedArtUrls.has(item.url)) continue;
    preloadedArtUrls.add(item.url);
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.src = item.url;
    img.decode?.().catch(() => {});
  }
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
      if (!isBibleArtEnabled() || state.scenes.length <= 1) return;
      if (Date.now() < state.ignoreScrollUntil) return;
      clearScrollTimer(state);
      state.scrollTimer = window.setTimeout(() => {
        state.scrollTimer = null;
        if (!isBibleArtEnabled() || state.scenes.length <= 1) return;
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
    if (!isBibleArtEnabled() || state.scenes.length <= 1) return;
    const verseEl = event.target?.closest?.('.verse-text[data-verse]');
    if (!verseEl || !passageText.contains(verseEl)) return;
    const clickedVerse = Number(verseEl.dataset.verse);
    if (!Number.isFinite(clickedVerse)) return;
    requestAnimationFrame(() => {
      if (!isBibleArtEnabled() || state.scenes.length <= 1) return;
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
  const credit = ensureAttributionSlot(reader);
  const activeImg = layer.querySelector('img:not(.is-exiting)');

  reader.classList.add('has-bible-art');
  paneRoot.classList.add('has-bible-art');
  renderCredit(credit, art, state);
  syncBibleArtOnlyButton(paneRoot, true);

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

  const reveal = () => {
    if (reader.dataset.bibleArtToken !== requestToken) return;
    reader.dataset.bibleArtPendingId = '';
    scheduleFadeIn(() => {
      if (reader.dataset.bibleArtToken !== requestToken) return;
      void nextImg.offsetWidth;
      nextImg.classList.add('is-active');
      reader.classList.add('is-bible-art-loaded');
      if (shouldCrossfade) pruneExitingImages(reader, layer);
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

export function clearBibleArtBackdrop(paneRoot, { immediate = false } = {}) {
  const reader = paneRoot?.querySelector?.('.passage-reader');
  if (!reader) return;
  const state = readerStates.get(reader);
  if (state) clearScrollTimer(state);
  const isShown = reader.classList.contains('has-bible-art');
  const isLoaded = reader.classList.contains('is-bible-art-loaded');
  if (immediate || !isShown || !isLoaded || prefersReducedMotion()) {
    finalizeClearBibleArt(paneRoot, reader);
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
  syncBibleArtOnlyButton(paneRoot, false);

  const timer = window.setTimeout(() => {
    finalizeClearBibleArt(paneRoot, reader);
  }, BIBLE_ART_FADE_OUT_MS);
  fadeTimers.set(reader, timer);
}

export function refreshBibleArtPericope(paneRoot) {
  if (!paneRoot) return null;
  const reader = paneRoot.querySelector('.passage-reader');
  if (!reader) return null;
  const state = readerStates.get(reader);
  if (!state || !isBibleArtEnabled() || state.scenes.length <= 1) return null;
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

  const enabled = isBibleArtEnabled();
  if (enabled && state.scenes.length > 1) preloadChapterArtworks(state.scenes);
  const passageText = reader.querySelector('.passage-text');
  const art = resolveEffectiveArtwork(state, passageText);
  updateToggleButton(paneRoot, enabled, art);

  if (!enabled || !art) {
    clearBibleArtBackdrop(paneRoot);
    return null;
  }

  return applyArtwork(paneRoot, reader, state, art);
}
