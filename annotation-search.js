// Anotações digitadas de cadernos e livros, em pedaços que a busca rápida consegue mostrar e abrir.
// Traços à mão são desenhos, sem texto para procurar.
import { plainMarkdown } from './markdown-field.js';
const clean = value => typeof value === 'string' ? value.replace(/[\p{Cf}\uFEFF]/gu, '').replace(/\s+/g, ' ').trim() : '';
const cleanNote = value => clean(typeof value === 'string' ? plainMarkdown(value) : value);
const notesOfVerse = value => (Array.isArray(value) ? value : typeof value === 'string' ? [{ text: value }] : value ? [value] : []).filter(note => clean(note?.text));

/** Um capítulo de caderno: a nota do capítulo e as dos versículos. `key` identifica a nota no painel de anotações. */
export function notebookAnnotations(content) {
  const result = [], linked = new Map(), chapterNote = cleanNote(content?.chapterNote);
  if (chapterNote) result.push({ key: 'chapter', label: 'Capítulo', text: chapterNote });
  for (const [verse, value] of Object.entries(content?.notes || {}).sort((a, b) => Number(a[0]) - Number(b[0]))) {
    notesOfVerse(value).forEach((note, index) => {
      // Uma nota ligada a vários versículos aparece uma vez só.
      const same = note.linkedId && linked.get(note.linkedId);
      if (same) { if (!same.verses.includes(verse)) same.verses.push(verse); return; }
      const entry = { key: note.linkedId || `${verse}:${index}`, verses: [verse], text: cleanNote(note.text) };
      if (note.linkedId) linked.set(note.linkedId, entry);
      result.push(entry);
    });
  }
  return result.map(({ verses, ...entry }) => verses ? { ...entry, label: `v. ${verses.join(', ')}` } : entry);
}

/** Uma nota avulsa de caderno. O título já é o nome do resultado. */
export function pageAnnotations(note) { const text = clean(note?.text); return text ? [{ key: 'note', label: 'Nota', text }] : []; }

/** Um livro da Estante. `key` é o campo do resumo ou das anotações; `named` diz que o rótulo foi escrito pela pessoa e também vale na busca. */
export function bookAnnotations(book) {
  const result = [], summary = book?.summary || {};
  const add = (key, label, value, named = false) => { const text = cleanNote(value); if (text || named) result.push({ key, label, text, ...(named ? { named } : {}) }); };
  add('theme', 'Tema do livro', summary.theme);
  add('thesis', 'Tese do autor', summary.thesis);
  (Array.isArray(summary.chapters) ? summary.chapters : []).forEach((chapter, index) => {
    const title = clean(chapter?.title), label = title || `Capítulo ${index + 1}`;
    add(`ch:${chapter?.id}`, label, chapter?.argument, Boolean(title) && !/^capítulo \d+$/i.test(title));
    for (const section of Array.isArray(chapter?.sections) ? chapter.sections : []) {
      const name = clean(section?.name);
      add(`sec:${chapter.id}:${section?.id}`, name || `${label}, seção`, section?.argument, Boolean(name));
    }
  });
  add('notes', 'Observações', book?.notes);
  add('general', 'Anotações gerais', book?.typedNotes);
  for (const section of Array.isArray(book?.noteSections) ? book.noteSections : []) add(`note:${section?.id}`, clean(section?.title) || 'Seção sem título', section?.text, Boolean(clean(section?.title)));
  return result;
}
