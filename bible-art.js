export const BIBLE_ART_PREF_KEY = 'teleios-bible-art-v1';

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
    if (raw === null) return true;
    return raw !== '0' && raw !== 'false';
  } catch {
    return true;
  }
}

export function setBibleArtEnabled(enabled) {
  const value = Boolean(enabled);
  try {
    localStorage.setItem(BIBLE_ART_PREF_KEY, value ? '1' : '0');
  } catch {}
  return value;
}

export function findBibleArtwork(book, chapter, range = null) {
  const bookId = normalizeBookId(book);
  const chapterNumber = Number(chapter);
  if (!bookId || !Number.isFinite(chapterNumber) || chapterNumber < 1) return null;

  const chapterMatches = BIBLE_ART_COLLECTION.filter(
    item => item.book === bookId && Array.isArray(item.chapters) && item.chapters.includes(chapterNumber)
  );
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

function ensureBackdropLayer(reader) {
  let layer = reader.querySelector(':scope > .bible-art-backdrop');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'bible-art-backdrop';
    layer.setAttribute('aria-hidden', 'true');
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.draggable = false;
    layer.append(img);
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
  return btn;
}

function renderCredit(slot, art) {
  if (!slot) return;
  if (!art) {
    slot.hidden = true;
    slot.replaceChildren();
    return;
  }
  slot.hidden = false;
  slot.replaceChildren();
  const prefix = document.createTextNode(`Arte: ${art.title} · `);
  const link = document.createElement('a');
  link.href = art.sourceUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = `${art.artist} / FreeBibleimages (${art.license})`;
  slot.append(prefix, link);
}

export function clearBibleArtBackdrop(paneRoot) {
  const reader = paneRoot?.querySelector?.('.passage-reader');
  if (!reader) return;
  reader.classList.remove('has-bible-art', 'is-bible-art-loaded');
  paneRoot.classList.remove('has-bible-art');
  const layer = reader.querySelector(':scope > .bible-art-backdrop');
  const img = layer?.querySelector('img');
  if (img) {
    img.dataset.artId = '';
    img.removeAttribute('src');
  }
  renderCredit(reader.querySelector('.bible-art-credit'), null);
}

export function updateBibleArtBackdrop(paneRoot, book, chapter, range = null) {
  if (!paneRoot) return null;
  const reader = paneRoot.querySelector('.passage-reader');
  if (!reader) return null;

  const enabled = isBibleArtEnabled();
  const art = findBibleArtwork(book, chapter, range);
  const toggleBtn = paneRoot.querySelector('[data-bible-art-toggle]');
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-pressed', String(enabled));
    toggleBtn.title = !enabled
      ? 'Ativar ilustração de fundo nesta leitura'
      : art
        ? `Ocultar ilustração (${art.title})`
        : 'Sem ilustração cadastrada para este capítulo (teste disponível em Jo 3, Jo 6, Jo 20, Gn 1, Sl 23, Mt 5, Mc 4, Lc 15, At 2 e Ap 1)';
  }

  if (!enabled || !art) {
    clearBibleArtBackdrop(paneRoot);
    return null;
  }

  const layer = ensureBackdropLayer(reader);
  const img = layer.querySelector('img');
  const credit = ensureAttributionSlot(reader);

  reader.classList.add('has-bible-art');
  paneRoot.classList.add('has-bible-art');
  img.style.objectPosition = art.objectPosition || '50% 40%';
  renderCredit(credit, art);

  const requestToken = `${art.id}:${Date.now()}`;
  reader.dataset.bibleArtToken = requestToken;

  if (img.dataset.artId === art.id && img.complete && img.naturalWidth > 0) {
    reader.classList.add('is-bible-art-loaded');
    return art;
  }

  reader.classList.remove('is-bible-art-loaded');
  img.onload = () => {
    if (reader.dataset.bibleArtToken !== requestToken) return;
    reader.classList.add('is-bible-art-loaded');
  };
  img.onerror = () => {
    if (reader.dataset.bibleArtToken !== requestToken) return;
    clearBibleArtBackdrop(paneRoot);
  };
  img.dataset.artId = art.id;
  img.src = art.url;

  return art;
}
