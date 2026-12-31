// Anotações gerais de um livro da Estante: um campo livre (`typedNotes` e `handwriting`) e as seções que a pessoa cria.
import { normalizeHandwritingData, cloneHandwritingData, countHandwritingStrokes } from './handwriting-notes.js';

import { plainMarkdown } from './markdown-field.js';

const tidy = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const plain = value => tidy(value).toLocaleLowerCase('pt-BR');

export function normalizeNoteSections(raw) {
  return (Array.isArray(raw) ? raw : []).filter(item => item && typeof item === 'object' && item.id).map(item => ({
    ...item,
    id: String(item.id),
    title: String(item.title || ''),
    text: String(item.text || ''),
    handwriting: item.handwriting ? cloneHandwritingData(normalizeHandwritingData(item.handwriting)) : undefined
  }));
}

export const noteHasContent = section => Boolean(tidy(section?.text)) || countHandwritingStrokes(section?.handwriting) > 0;

/** Texto digitado e traços de todas as anotações, para os resumos da estante. */
export function noteStats(book) {
  const sections = normalizeNoteSections(book?.noteSections);
  return {
    hasTyped: Boolean(tidy(book?.typedNotes)) || sections.some(section => tidy(section.text)),
    strokeCount: [book, ...sections].reduce((total, item) => total + countHandwritingStrokes(item?.handwriting), 0)
  };
}

/** Próximo capítulo sem seção: primeiro os do resumo, na ordem deles; depois, o número seguinte. */
export function nextChapterTitle(book) {
  const used = new Set((book?.noteSections || []).map(section => plain(section.title)));
  const mapped = (book?.summary?.chapters || []).map(chapter => tidy(chapter.title)).find(title => title && !used.has(plain(title)));
  if (mapped) return mapped;
  const numbers = [...used, ...(book?.summary?.chapters || []).map(chapter => plain(chapter.title))].map(title => Number(title.match(/^cap[ií]tulo (\d+)/)?.[1]) || 0);
  return `Capítulo ${Math.max(book?.summary?.chapters?.length || 0, ...numbers) + 1}`;
}

export const todayTitle = (now = new Date()) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' }).format(now);

/** Linha de uma seção recolhida: o título e o começo do que há nela. */
export function noteHeadline(section) {
  const text = tidy(plainMarkdown(section.text)), strokes = countHandwritingStrokes(section.handwriting) > 0;
  return { title: tidy(section.title) || 'Sem título', detail: text ? text.slice(0, 160) : strokes ? 'Manuscrito' : 'Vazia' };
}

/** Aplica a ordem mostrada na tela; a seção que entrou por outro lado fica no fim. */
export function applyNoteOrder(sections, order) {
  const byId = new Map(sections.map(section => [section.id, section])), listed = new Set(order);
  return [...order.map(id => byId.get(id)).filter(Boolean), ...sections.filter(section => !listed.has(section.id))];
}
