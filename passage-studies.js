// "O que já tenho sobre este texto": sermões, aulas, anotações e livros que
// tratam da passagem aberta no leitor ou que a citam. A busca não toca na tela.
import { bibleReferenceBooks } from './bible-reference.js';
import { isLesson, kindWords } from './sermon-series.js';
import { addTextSize } from './text-size.js';
import { plainMarkdown } from './markdown-field.js';

const plain = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const aliasKey = value => String(value || '').toLocaleLowerCase('pt-BR').replace(/[\s.ªº°]/g, '');
const MORE_NAMES = { Gn: ['Gen'], Sl: ['Salmo'], Pv: ['Prov'], Mt: ['Mat'], Rm: ['Rom'], Hb: ['Heb'], '1Pe': ['1Pd'], '2Pe': ['2Pd'], Ap: ['Apoc'] };
// Abreviações que também são palavras: "os 12 discípulos", "na 3ª feira".
const COMMON_WORDS = new Set(['os', 'na', 'ne', 'is', 'at', 'ag', 'am', 'ed', 'et', 'mat', 'gen', 'rom']);

const aliases = new Map();
const names = bibleReferenceBooks.flatMap(book => [book.id, book.name, ...book.altNames, ...(MORE_NAMES[book.id] || [])].map(name => [name, book]));
for (const [name, book] of names) if (!aliases.has(aliasKey(name))) aliases.set(aliasKey(name), book);
// Sem acento só quando não há dúvida: "Jo" é João, não Jó.
for (const [name, book] of names) if (!aliases.has(aliasKey(plain(name)))) aliases.set(aliasKey(plain(name)), book);
const aliasPattern = [...new Set(names.flatMap(([name]) => [name, plain(name)]))]
  .sort((a, b) => b.length - a.length)
  .map(name => name.replace(/^([1-3])\s*/, '$1[ªº°]?\\s*').replace(/ /g, '\\s+')).join('|');
const REFERENCE = new RegExp(`(^|[^\\p{L}\\p{N}])(${aliasPattern})\\.?\\s*(cap(?:[íi]tulo|\\.)?\\s*)?(\\d{1,3})(?:[-–—](\\d{1,3})(?!\\d|\\s*[:.]\\s*\\d)|\\s*[:.]\\s*(\\d{1,3})[a-d]?(?:\\s*[-–—]\\s*(?:(\\d{1,3})\\s*[:.]\\s*)?(\\d{1,3})[a-d]?)?)?(?![\\p{L}\\p{N}])`, 'giu');
// Continuação da lista: "Jo 3:16, 18" e "Jo 3:16; 4:2".
const NEXT_VERSE = /\s*(?:,|\be\b)\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?(?!\d|\s*[:.]\s*\d|\s*(?!e\s)\p{L})/uy;
const NEXT_CHAPTER = /\s*;\s*(\d{1,3})\s*[:.]\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?(?![\p{L}\p{N}])/uy;

/** Referência com capítulo inteiro (start nulo) ou versículos, sempre dentro do livro. */
function reference(book, chapter, start = null, end = null, endChapter = chapter) {
  if (!book || !(chapter >= 1) || chapter > book.chapters || start === 0) return null;
  const last = Math.min(book.chapters, Math.max(chapter, endChapter || chapter));
  if (start === null) return { book: book.num, chapter, endChapter: last, start: null, end: null };
  return { book: book.num, chapter, endChapter: last, start, end: last > chapter ? end || start : Math.max(start, end || start) };
}

export function findReferences(text) {
  const source = String(text || ''), found = [];
  REFERENCE.lastIndex = 0;
  for (let match; (match = REFERENCE.exec(source));) {
    const [, before, name, word] = match, [chapter, chapterEnd, verse, endChapter, end] = match.slice(4).map(value => (value ? Number(value) : null));
    const index = match.index + before.length;
    let stop = match.index + match[0].length;
    REFERENCE.lastIndex = stop;
    const book = aliases.get(aliasKey(name)) || aliases.get(aliasKey(plain(name)));
    const abbreviation = name.replace(/^[1-3][ªº°]?\s*/, '').length <= 3;
    if (verse === null && !word && abbreviation) {
      if (!/^[1-3]?\s*\p{Lu}/u.test(name)) continue;
      if (COMMON_WORDS.has(aliasKey(name)) && /^\s*\p{L}/u.test(source.slice(stop))) continue;
    }
    const add = (...parts) => { const ref = reference(book, ...parts); if (ref) found.push({ ...ref, index, length: stop - index }); return ref; };
    // Livro de um capítulo só: "Jd 3" é o versículo 3.
    if (book?.chapters === 1 && verse === null && chapter > 1) { add(1, chapter, chapterEnd); continue; }
    if (verse === null) { add(chapter, null, null, chapterEnd || chapter); continue; }
    if (!add(chapter, verse, end, endChapter || chapter)) continue;
    let current = endChapter || chapter;
    for (;;) {
      NEXT_VERSE.lastIndex = NEXT_CHAPTER.lastIndex = stop;
      const more = NEXT_VERSE.exec(source), next = more ? null : NEXT_CHAPTER.exec(source);
      if (!more && !next) break;
      stop += (more || next)[0].length;
      if (next) current = Number(next[1]);
      const [from, to] = (more ? more.slice(1) : next.slice(2)).map(value => (value ? Number(value) : null));
      add(current, from, to, current);
    }
    REFERENCE.lastIndex = stop;
  }
  return found;
}

const position = (chapter, verse) => chapter * 1000 + verse;
const span = ref => [position(ref.chapter, ref.start ?? 0), position(ref.endChapter || ref.chapter, ref.start === null ? 999 : ref.end)];
const overlaps = (a, b) => a.book === b.book && span(a)[0] <= span(b)[1] && span(b)[0] <= span(a)[1];
const wholeChapter = target => ({ book: target.book, chapter: target.chapter, endChapter: target.chapter, start: null, end: null });

export function referenceLabel(ref) {
  const name = bibleReferenceBooks[ref.book - 1].name, last = ref.endChapter || ref.chapter;
  if (ref.start === null) return `${name} ${ref.chapter}${last > ref.chapter ? `–${last}` : ''}`;
  const end = last > ref.chapter ? `–${last}:${ref.end}` : ref.end > ref.start ? `–${ref.end}` : '';
  return `${name} ${ref.chapter}:${ref.start}${end}`;
}

const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
export const htmlToText = html => String(html || '')
  .replace(/<br[^>]*>|<\/(?:p|div|li|h[1-6]|blockquote|tr|td)>/gi, '\n').replace(/<[^>]*>/g, '')
  .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (_, name) => ENTITIES[name]).replace(/[\u200b\ufeff]/g, '');

const tidy = text => String(text || '').replace(/[\u200b\ufeff\ue000]/g, '').replace(/\s+/g, ' ').trim();
/** Trecho do texto em volta da citação, sem cortar palavras. */
export function excerptAround(text, index, length) {
  const source = String(text || '');
  let from = Math.max(0, index - 70), to = Math.min(source.length, index + length + 110);
  while (from > 0 && from < index && /\S/.test(source[from - 1])) from++;
  while (to < source.length && to > index + length && /\S/.test(source[to])) to--;
  return `${from > 0 ? '…' : ''}${tidy(source.slice(from, to))}${to < source.length ? '…' : ''}`;
}

// Os mesmos textos são relidos a cada capítulo aberto; as citações deles não mudam.
const known = new Map();
function referencesIn(text) {
  if (!/\d/.test(text)) return [];
  let refs = known.get(text);
  if (!refs) {
    if (known.size > 4000) known.clear();
    known.set(text, refs = findReferences(text));
  }
  return refs;
}
function citation(texts, target) {
  const chapter = wholeChapter(target);
  let found = null;
  for (const text of texts) for (const ref of referencesIn(text)) {
    if (!overlaps(ref, chapter)) continue;
    const exact = overlaps(ref, target);
    if (!found || (exact && !found.exact)) found = { ref, exact, excerpt: excerptAround(text, ref.index, ref.length) };
    if (exact) return found;
  }
  return found;
}

const NOT_STUDY = /^form_(?:dataPregacao|locais|genre)/;
const textCache = new Map();
function outlineText(html) {
  if (!textCache.has(html)) { if (textCache.size > 500) textCache.clear(); textCache.set(html, htmlToText(html)); }
  return textCache.get(html);
}
function studyOfRecord(record, target, bookNumber) {
  const data = record.data || {}, chapter = wholeChapter(target);
  const own = [...referencesIn(tidy(data.h_texto || data.texto)), ...referencesIn(tidy(record.title))];
  for (const tab of data.passages?.tabs || []) {
    const range = tab?.range, book = bibleReferenceBooks[bookNumber(tab?.book) - 1];
    const ref = range?.start ? reference(book, Number(range.chapter) || Number(tab.chapter), Number(range.start), Number(range.end) || null, Number(range.endChapter) || undefined) : reference(book, Number(tab?.chapter));
    if (ref) own.push(ref);
  }
  const base = { record, date: String(data.form_dataPregacao || ''), place: tidy(data.form_locais) };
  const about = own.filter(ref => overlaps(ref, chapter));
  if (about.length) {
    const ref = about.find(item => item.start !== null && overlaps(item, target)) || about.find(item => overlaps(item, target)) || about[0];
    return { ...base, about: true, exact: overlaps(ref, target), label: referenceLabel(ref), excerpt: '' };
  }
  const fields = Object.entries(data).filter(([key, value]) => key.startsWith('form_') && typeof value === 'string' && !NOT_STUDY.test(key)).map(([, value]) => value);
  const cited = citation([data.sermonOutlineHtml ? outlineText(data.sermonOutlineHtml) : String(data.sermonOutlineText || ''), ...fields], target);
  return cited && { ...base, about: false, exact: cited.exact, label: referenceLabel(cited.ref), excerpt: cited.excerpt };
}

const noteList = value => (Array.isArray(value) ? value : value ? [value] : []).map(note => tidy(plainMarkdown(typeof note === 'string' ? note : note?.text))).filter(Boolean);
export function verseLabel(verses) {
  const sorted = [...new Set(verses)].sort((a, b) => a - b), parts = [];
  for (const verse of sorted) { const last = parts.at(-1); if (last && verse === last[1] + 1) last[1] = verse; else parts.push([verse, verse]); }
  return parts.map(([from, to]) => (to > from ? `${from}–${to}` : from)).join(', ');
}
function studyNotes(chapters, target, hasHandwriting, open) {
  const rows = new Map();
  const add = (key, row) => {
    const same = rows.get(key);
    if (!same) { rows.set(key, row); return; }
    same.verses.push(...row.verses);
    same.exact ||= row.exact;
    same.places.push(...row.places);
  };
  for (const entry of chapters) {
    const here = entry.book === target.book && entry.chapter === target.chapter;
    const place = { source: entry.source, id: entry.id, bookId: entry.bookId, version: entry.version, chapter: entry.chapter };
    for (const { profileId, name, content } of entry.notebooks) {
      const notebook = tidy(name) || 'Caderno principal', key = (...parts) => [notebook.toLocaleLowerCase('pt-BR'), entry.book, entry.chapter, ...parts].join('|');
      const row = extra => ({ notebook, book: entry.book, chapter: entry.chapter, verses: [], places: [{ ...place, profileId }], exact: target.start === null, cites: false, ...extra });
      const chapterNote = tidy(plainMarkdown(content?.chapterNote));
      const verseNotes = Object.entries(content?.notes || {}).flatMap(([verse, value]) => noteList(value).map(text => ({ verse: Number(verse), text })));
      if (here) {
        if (chapterNote) add(key('capitulo', chapterNote), row({ kind: 'chapter', text: chapterNote }));
        for (const { verse, text } of verseNotes) add(key('versiculo', text), row({ kind: 'verse', text, verses: [verse], exact: overlaps({ ...target, endChapter: target.chapter, start: verse, end: verse }, target) }));
        if (hasHandwriting(content?.handwriting)) add(key('mao'), row({ kind: 'handwriting', text: '' }));
        continue;
      }
      for (const { verse, text } of [...(chapterNote ? [{ verse: 0, text: chapterNote }] : []), ...verseNotes]) {
        const cited = citation([text], target);
        if (cited) add(key('cita', text), row({ kind: verse ? 'verse' : 'chapter', text: cited.excerpt, verses: verse ? [verse] : [], exact: cited.exact, cites: true }));
      }
    }
  }
  const order = row => (row.kind === 'chapter' ? 0 : row.kind === 'handwriting' ? 999 : Math.min(...row.verses));
  // O caderno aberto já mostra as anotações dele no próprio texto.
  const inView = row => !row.cites && row.places.some(place => place.source === open?.source && place.id === open.id && place.profileId === open.profileId);
  return [...rows.values()].filter(row => !inView(row)).sort((a, b) => a.cites - b.cites || b.exact - a.exact || a.book - b.book || a.chapter - b.chapter || order(a) - order(b));
}

function studyBooks(books, target) {
  return books.map(book => {
    const summary = book.summary || {};
    const texts = [book.notes, book.typedNotes, ...(book.noteSections || []).flatMap(section => [section?.title, section?.text]), summary.theme, summary.thesis, ...(summary.chapters || []).flatMap(chapter => [chapter?.title, chapter?.argument, ...(chapter?.sections || []).flatMap(section => [section?.name, section?.argument])])]
      .filter(text => typeof text === 'string' && text).map(plainMarkdown);
    const cited = citation(texts, target);
    return cited && { book, exact: cited.exact, label: referenceLabel(cited.ref), excerpt: cited.excerpt };
  }).filter(Boolean).sort((a, b) => b.exact - a.exact);
}

/**
 * target: { book: 1–66, chapter, start, end }, com start nulo para o capítulo inteiro.
 * Tudo do capítulo entra; o que toca nos versículos abertos vem primeiro.
 * openNotebook ({ source, id, profileId }) é o caderno à vista: as anotações dele neste capítulo ficam de fora.
 */
export function collectPassageStudies({ target, sermons = [], chapters = [], books = [], bookNumber = () => 0, hasHandwriting = () => false, openNotebook = null }) {
  const goal = { endChapter: target.chapter, ...target, start: target.start ?? null, end: target.end ?? null };
  const records = sermons.map(record => studyOfRecord(record, goal, bookNumber)).filter(Boolean)
    .sort((a, b) => b.about - a.about || b.exact - a.exact || b.date.localeCompare(a.date) || String(b.record.updatedAt || '').localeCompare(String(a.record.updatedAt || '')));
  const found = {
    sermons: records.filter(item => !isLesson(item.record)), lessons: records.filter(item => isLesson(item.record)),
    notes: studyNotes(chapters, goal, hasHandwriting, openNotebook), books: studyBooks(books, goal)
  };
  return { ...found, total: found.sermons.length + found.lessons.length + found.notes.length + found.books.length };
}

const COUNTS = [['sermons', 'sermão', 'sermões'], ['lessons', 'aula', 'aulas'], ['notes', 'anotação', 'anotações'], ['books', 'livro', 'livros']];
export function studiesSummary(found) {
  const parts = COUNTS.filter(([key]) => found[key].length).map(([key, one, many]) => `${found[key].length} ${found[key].length === 1 ? one : many}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}` : parts[0] || '';
}

const FIRST_ROWS = 5;
const OTHER_PANELS = '[data-note-close],[data-preset-close],[data-scripture-note-close],[data-study-notebook-close],[data-bible-search-close],[data-hw-close]';

/**
 * Liga o aviso e o painel a um leitor bíblico.
 * getTarget devolve a passagem aberta ou null; collect faz a busca; actions abre cada item.
 */
export function bindPassageStudies(root, { passageRoot, getTarget, collect, actions, escapeHtml, formatDate }) {
  const chip = root.querySelector('[data-passage-studies]');
  if (!chip) return;
  let timer = 0, sidebar = null, rows = [], shownFor = '';
  const expanded = new Set();

  const item = (title, meta, excerpt, run) => {
    const index = rows.push(run) - 1, tag = run ? 'button' : 'div';
    return `<li><${tag} class="passage-study-item"${run ? ` type="button" data-study-index="${index}"` : ''}><strong>${escapeHtml(title)}</strong>${meta ? `<small>${escapeHtml(meta)}</small>` : ''}${excerpt ? `<span>${escapeHtml(excerpt)}</span>` : ''}</${tag}></li>`;
  };
  const join = (...parts) => parts.filter(Boolean).join(' · ');
  const recordItem = entry => item(entry.record.title || kindWords(entry.record).untitled, join(entry.about ? entry.label : `Cita ${entry.label}`, formatDate(entry.date), entry.place), entry.excerpt, () => actions.openRecord(entry.record));
  const noteItem = note => {
    const chapter = `${bibleReferenceBooks[note.book - 1].name} ${note.chapter}`, verses = verseLabel(note.verses);
    const title = note.cites ? (verses ? `${chapter}:${verses}` : chapter) : verses ? `${note.verses.length > 1 ? 'Versículos' : 'Versículo'} ${verses}` : note.kind === 'handwriting' ? 'Anotação à mão' : 'Capítulo';
    const place = actions.notePlace(note);
    return item(title, note.cites ? join('Cita este texto', note.notebook) : note.notebook, note.text, place && (() => actions.openNote(note, place)));
  };
  const bookItem = entry => item(entry.book.title || 'Livro sem título', join(`Cita ${entry.label}`, entry.book.author), entry.excerpt, () => actions.openBook(entry.book));

  function section(key, title, list, markup) {
    if (!list.length) return '';
    const all = expanded.has(key) || list.length <= FIRST_ROWS + 1, shown = all ? list : list.slice(0, FIRST_ROWS);
    return `<section aria-label="${title}"><h3>${title} <span>${list.length}</span></h3><ul>${shown.map(markup).join('')}</ul>${all ? '' : `<button type="button" class="quiet-button passage-study-more" data-study-more="${key}">Mostrar mais ${list.length - FIRST_ROWS}</button>`}</section>`;
  }
  function renderPanel(target, found) {
    const key = `${target.book}:${target.chapter}:${target.start ?? ''}`;
    if (key !== shownFor) { shownFor = key; expanded.clear(); }
    rows = [];
    const label = referenceLabel({ endChapter: target.chapter, ...target, start: target.start ?? null });
    sidebar.querySelector('[data-studies-reference]').textContent = label;
    const content = sidebar.querySelector('.passage-studies-content'), top = content.scrollTop;
    const markup = found.total
      ? section('sermons', 'Sermões', found.sermons, recordItem) + section('lessons', 'Aulas', found.lessons, recordItem) + section('notes', 'Anotações', found.notes, noteItem) + section('books', 'Livros', found.books, bookItem)
      : `<p class="passage-studies-empty">Nada sobre ${escapeHtml(label)} fora do caderno aberto. Sermões, aulas, livros e anotações de outros cadernos que tratam deste texto ou o citam aparecem aqui.</p>`;
    // Redesenhar sem mudança tiraria o foco do teclado.
    if (content._markup === markup) return;
    content._markup = markup; content.innerHTML = markup; content.scrollTop = top;
  }

  function refresh() {
    clearTimeout(timer);
    const target = root.isConnected ? getTarget() : null;
    if (!target) { chip.hidden = true; close(false); return; }
    const found = collect(target), summary = studiesSummary(found);
    chip.hidden = !found.total;
    chip.querySelector('span').textContent = found.total || '';
    chip.title = `Você já tem ${summary} sobre este texto`;
    chip.setAttribute('aria-label', `O que já tenho sobre este texto: ${summary}`);
    if (isOpen()) renderPanel(target, found);
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(refresh, 120); };
  const isOpen = () => Boolean(sidebar?.isConnected && !sidebar.hidden);

  function close(focus = true) {
    if (!isOpen()) return;
    sidebar.hidden = true;
    chip.setAttribute('aria-expanded', 'false');
    if (focus && !chip.hidden) chip.focus({ preventScroll: true });
  }
  function ensureSidebar(body) {
    if (sidebar?.parentElement === body) return;
    sidebar?.remove();
    sidebar = document.createElement('aside');
    sidebar.className = 'passage-studies-sidebar';
    sidebar.hidden = true;
    sidebar.setAttribute('aria-label', 'O que já tenho sobre este texto');
    sidebar.innerHTML = '<header><div><strong>O que já tenho sobre este texto</strong><span data-studies-reference></span></div><button type="button" data-studies-close aria-label="Fechar painel">×</button></header><div class="passage-studies-content"></div>';
    body.append(sidebar);
    addTextSize(sidebar, '[data-studies-close]');
    sidebar.addEventListener('click', event => {
      if (event.target.closest('[data-studies-close]')) { close(); return; }
      const more = event.target.closest('[data-study-more]');
      if (more) {
        const list = more.previousElementSibling, count = list.children.length;
        const heading = more.parentElement.getAttribute('aria-label');
        expanded.add(more.dataset.studyMore); refresh();
        sidebar.querySelector(`section[aria-label="${heading}"] li:nth-child(${count + 1}) button`)?.focus();
        return;
      }
      const run = rows[event.target.closest('[data-study-index]')?.dataset.studyIndex];
      if (!run) return;
      // Só fica aberto se a pessoa continua na mesma passagem e o painel não cobre o texto.
      const stays = run() === true;
      if (!stays || matchMedia('(max-width:768px), (max-width:960px) and (max-height:500px)').matches) close(false);
    });
    // Outro painel lateral aberto toma o lugar deste.
    new MutationObserver(changes => {
      if (isOpen() && changes.some(({ target }) => target !== sidebar && target.parentElement === body && target.tagName === 'ASIDE' && !target.hidden)) close(false);
    }).observe(body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }
  chip.addEventListener('click', event => {
    event.preventDefault(); event.stopPropagation();
    if (isOpen()) { close(); return; }
    const body = root.closest('.dock-pane-body');
    if (!body) return;
    for (const other of body.children) if (other.tagName === 'ASIDE' && !other.hidden) other.querySelector(OTHER_PANELS)?.click();
    ensureSidebar(body);
    sidebar.hidden = false;
    chip.setAttribute('aria-expanded', 'true');
    refresh();
    sidebar.querySelector('[data-studies-close]').focus({ preventScroll: true });
  });
  new MutationObserver(schedule).observe(passageRoot, { childList: true });
  schedule();
}
