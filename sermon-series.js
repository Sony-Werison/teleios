// Séries e aulas da biblioteca. Aulas e sermões ficam na mesma lista: a aula
// tem kind 'lesson'; sem esse campo o registro é um sermão. A série guarda só
// o nome, e cada registro guarda a própria posição nela (seriesOrder).
export const LESSON_KIND = 'lesson';
export const LESSON_PROFILE_ID = 'aula';

export const lessonOutline = {
  schemaVersion: 2,
  meta: { title: 'Aula' },
  parts: [],
  genres: {},
  genreQuestions: {},
  glossary: {},
  stages: [{
    id: 'plano-aula',
    title: 'Plano da aula',
    navLabel: 'Plano',
    intro: 'Defina para quem é a aula e aonde ela quer chegar.',
    passageTabMode: 'none',
    preliminary: true,
    groups: [
      { id: 'aulaPreparo', title: 'Preparação', fields: [
        { id: 'aula_turma', label: 'Para quem é a aula?', hint: 'Turma, faixa etária e o que já sabem sobre o assunto.' },
        { id: 'aula_objetivo', label: 'O que a turma deve aprender ou fazer?' },
        { id: 'aula_recursos', label: 'O que preciso levar ou preparar?', hint: 'Materiais, slides, leituras e tempo de cada parte.' }
      ] },
      { id: 'aulaParticipacao', title: 'Participação', fields: [
        { id: 'aula_perguntas', label: 'Perguntas para conversar com a turma' },
        { id: 'aula_tarefa', label: 'Tarefa ou leitura para a próxima aula' }
      ] }
    ]
  }]
};

export const isLesson = record => record?.kind === LESSON_KIND;

const SERMON_WORDS = { noun: 'sermão', Noun: 'Sermão', the: 'o sermão', of: 'do sermão', this: 'este sermão', new: 'Novo sermão', untitled: 'Sermão sem título', where: 'Local de pregação', when: 'Data de pregação', wherePlaceholder: 'Onde será pregado?' };
const LESSON_WORDS = { noun: 'aula', Noun: 'Aula', the: 'a aula', of: 'da aula', this: 'esta aula', new: 'Nova aula', untitled: 'Aula sem título', where: 'Local da aula', when: 'Data da aula', wherePlaceholder: 'Onde será a aula?' };
export const kindWords = record => (isLesson(record) ? LESSON_WORDS : SERMON_WORDS);

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
export function countLabel(records) {
  const lessons = records.filter(isLesson).length, sermons = records.length - lessons;
  const parts = [];
  if (sermons || !lessons) parts.push(plural(sermons, 'sermão', 'sermões'));
  if (lessons) parts.push(plural(lessons, 'aula', 'aulas'));
  return parts.join(' · ');
}

export function normalizeSeries(value) {
  const seen = new Set();
  return (Array.isArray(value) ? value : []).filter(item => {
    if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  }).map(item => ({ ...item, name: String(item.name || '').trim().slice(0, 80) || 'Série sem nome' }));
}

const position = record => (Number.isFinite(record?.seriesOrder) ? record.seriesOrder : Infinity);
export function seriesItems(library, seriesId) {
  return library.filter(item => item.seriesId === seriesId)
    .sort((a, b) => (position(a) === position(b) ? 0 : position(a) - position(b)));
}
const renumber = items => items.forEach((item, index) => { item.seriesOrder = index + 1; });

export function removeFromSeries(record) {
  delete record.seriesId;
  delete record.seriesOrder;
}
// Quem entra vai para o fim; quem já está na série mantém a posição.
export function addToSeries(library, records, seriesId) {
  const items = seriesItems(library, seriesId);
  for (const record of records) {
    if (record.seriesId === seriesId) continue;
    record.seriesId = seriesId;
    items.push(record);
  }
  renumber(items);
}
export function moveInSeries(library, record, delta) {
  const items = seriesItems(library, record.seriesId), from = items.indexOf(record), to = from + delta;
  if (from < 0 || to < 0 || to >= items.length) return false;
  items.splice(to, 0, ...items.splice(from, 1));
  renumber(items);
  return true;
}
// Sem data vai para o fim, na ordem em que já estava.
export function sortSeriesByDate(library, seriesId, dateOf) {
  const key = item => dateOf(item) || '9999';
  renumber(seriesItems(library, seriesId).sort((a, b) => key(a).localeCompare(key(b))));
}
