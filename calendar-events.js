// Calendário unificado: reúne em uma lista só tudo o que tem data no app.
// Cada tela continua dona dos seus dados; aqui eles são apenas lidos.
import { preachingsOf } from './preachings.js';
import { isLesson, kindWords } from './sermon-series.js';
import { dayKey, isResolved, updatesOf } from './prayer.js';
import { entryLabel } from './prayer-journal.js';
import { readingGoalStatus } from './reading-goals.js';

export const CALENDAR_KEY = 'canvas-biblico-calendar-v1';
export const CALENDAR_GROUPS = [
  { id: 'sermons', label: 'Sermões e aulas' }, { id: 'plans', label: 'Planos de leitura' }, { id: 'books', label: 'Estante' },
  { id: 'prayer', label: 'Oração' }, { id: 'notebooks', label: 'Cadernos' }
];
/**
 * Os tipos de data. `planned` é o que se marca para o futuro; o resto é registro do que já aconteceu.
 * `off` começa desligado, porque aparece em quase todos os dias e encobriria o resto.
 */
export const CALENDAR_TYPES = [
  { id: 'sermon', group: 'sermons', label: 'Pregações', one: 'Pregação', hint: 'Marcadas e já feitas', planned: true },
  { id: 'lesson', group: 'sermons', label: 'Aulas', one: 'Aula', hint: 'Marcadas e já dadas', planned: true },
  { id: 'study', group: 'sermons', label: 'Tempo de estudo', one: 'Estudo', hint: 'Dias em que o modo foco contou tempo', off: true },
  { id: 'plan', group: 'plans', label: 'Prazos dos planos', one: 'Prazo do plano', hint: 'O último dia de cada plano', planned: true },
  { id: 'goal', group: 'books', label: 'Metas de leitura', one: 'Meta de leitura', hint: 'O prazo para ler cada livro', planned: true },
  { id: 'finished', group: 'books', label: 'Livros terminados', one: 'Livro terminado', hint: 'A data de encerramento da leitura' },
  { id: 'due', group: 'prayer', label: 'Prazos de oração', one: 'Prazo de oração', hint: 'Motivos em aberto com data', planned: true },
  { id: 'answered', group: 'prayer', label: 'Orações respondidas', one: 'Oração respondida', hint: 'O dia da resposta' },
  { id: 'journal', group: 'prayer', label: 'Diário de oração', one: 'Diário de oração', hint: 'O que você escreveu no caderno de oração' },
  { id: 'update', group: 'prayer', label: 'Novidades dos motivos', one: 'Novidade', hint: 'O que aconteceu com cada motivo', off: true },
  { id: 'prayed', group: 'prayer', label: 'Dias de oração', one: 'Oração', hint: 'Quantos motivos você orou no dia', off: true },
  { id: 'note', group: 'notebooks', label: 'Notas dos cadernos', one: 'Nota', hint: 'O dia em que cada nota foi criada', off: true }
];
export const TYPE_BY_ID = new Map(CALENDAR_TYPES.map(type => [type.id, type]));
const ORDER = new Map(CALENDAR_TYPES.map((type, index) => [type.id, index]));

const isPlain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const readJson = (storage, key) => { try { return JSON.parse(storage.getItem(key)); } catch { return null; } };

/** `types` guarda só o que a pessoa mudou; um tipo novo no app entra com o padrão dele. */
export function readCalendarSettings(storage = localStorage) {
  const saved = readJson(storage, CALENDAR_KEY), types = isPlain(saved?.types) ? saved.types : {};
  return { view: saved?.view === 'list' ? 'list' : 'month', types: Object.fromEntries(Object.entries(types).filter(([, on]) => typeof on === 'boolean')) };
}
export function saveCalendarSettings(patch, storage = localStorage) {
  const now = readCalendarSettings(storage);
  storage.setItem(CALENDAR_KEY, JSON.stringify({ version: 1, view: patch.view || now.view, types: { ...now.types, ...patch.types } }));
}
/** Os tipos que a pessoa quer ver, na ordem da lista. */
export const enabledTypes = (settings = readCalendarSettings()) => CALENDAR_TYPES.filter(type => settings.types[type.id] ?? !type.off).map(type => type.id);

export function durationText(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60)), hours = Math.floor(minutes / 60), rest = minutes % 60;
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(' ');
}

/**
 * Cada evento tem { id, type, date, title, detail, state, ref }. `state` é 'late' (prazo vencido), 'done' ou vazio.
 * `date` é um dia (AAAA-MM-DD) ou, no livro terminado sem dia certo, só o mês (AAAA-MM).
 * As fontes chegam prontas: quem chama decide de onde ler.
 */
export function collectCalendarEvents({ sermons = [], plans = [], books = [], prayerItems = [], prayerHistory = {}, journal = [], studyLog = {}, notes = [], today = dayKey() }, types = CALENDAR_TYPES.map(type => type.id)) {
  const wanted = new Set(types), events = [];
  const add = (type, key, date, title, { detail = '', state = '', ref = key } = {}) => {
    if (wanted.has(type) && /^\d{4}-\d{2}(-\d{2})?$/.test(date || '')) events.push({ id: `${type}:${key}`, type, date, title: String(title || '').trim(), detail: String(detail || '').trim(), state, ref });
  };

  const sermonById = new Map(sermons.map(record => [record.id, record])), titleOf = record => record.title || kindWords(record).untitled;
  if (wanted.has('sermon') || wanted.has('lesson')) for (const record of sermons) for (const item of preachingsOf(record.data)) {
    add(isLesson(record) ? 'lesson' : 'sermon', `${record.id}:${item.id}`, item.date, titleOf(record), { detail: item.place, ref: record.id });
  }
  if (wanted.has('study')) for (const [id, entry] of Object.entries(isPlain(studyLog) ? studyLog : {})) {
    const record = sermonById.get(id), byDay = new Map();
    if (!record) continue;
    for (const log of Array.isArray(entry?.sessionLogs) ? entry.sessionLogs : []) {
      const day = dayKey(log?.date || log?.startedAt || ''), seconds = Number(log?.focusSeconds) || 0;
      if (day && seconds >= 30) byDay.set(day, (byDay.get(day) || 0) + seconds);
    }
    for (const [day, seconds] of byDay) add('study', `${id}:${day}`, day, titleOf(record), { detail: durationText(seconds), ref: id });
  }
  for (const plan of plans) add('plan', plan.id, plan.deadline, plan.title, { detail: plan.total ? `${plan.completed} de ${plan.total} capítulos` : '', state: plan.done ? 'done' : plan.deadline < today ? 'late' : '' });
  for (const book of books) {
    const title = book.title || 'Livro sem título', goal = wanted.has('goal') && readingGoalStatus(book, today);
    if (goal) add('goal', book.id, goal.goal.deadline, title, { detail: [goal.scope, goal.progress].filter(Boolean).join(' · '), state: goal.state === 'open' ? '' : goal.state });
    if (book.status === 'read') add('finished', book.id, book.finishedAt, title, { detail: book.author });
  }

  const names = new Map(prayerItems.map(item => [item.id, item.title]));
  for (const item of prayerItems) {
    if (item.kind !== 'reason') continue;
    const detail = names.get(item.personId);
    if (isResolved(item)) add('answered', item.id, dayKey(item.resolvedAt), item.title, { detail });
    else add('due', item.id, item.dueDate, item.title, { detail, state: item.dueDate < today ? 'late' : '' });
    if (wanted.has('update')) for (const entry of updatesOf(item)) add('update', `${item.id}:${entry.id}`, entry.date, item.title, { detail: entry.text.replace(/\s+/g, ' ').slice(0, 140), ref: item.id });
  }
  if (wanted.has('prayed')) {
    const byDay = new Map();
    for (const event of Object.values(isPlain(prayerHistory) ? prayerHistory : {}).flat()) if (event?.a === 'pray' && event.d) byDay.set(event.d, (byDay.get(event.d) || new Set()).add(event.i));
    for (const [day, ids] of byDay) add('prayed', day, day, ids.size === 1 ? '1 motivo orado' : `${ids.size} motivos orados`);
  }
  for (const entry of journal) add('journal', entry.id, entry.date, entryLabel(entry));
  for (const note of notes) add('note', note.id, dayKey(note.createdAt || ''), note.title, { detail: note.notebook, ref: { notebook: note.notebook, id: note.id } });

  return events.sort((a, b) => a.date.localeCompare(b.date) || ORDER.get(a.type) - ORDER.get(b.type) || a.title.localeCompare(b.title, 'pt-BR') || a.id.localeCompare(b.id));
}

/** As semanas inteiras que mostram um mês, de domingo a sábado. */
export function monthDays(month) {
  const [year, number] = month.split('-').map(Number), lead = new Date(year, number - 1, 1).getDay(), length = new Date(year, number, 0).getDate();
  return Array.from({ length: Math.ceil((lead + length) / 7) * 7 }, (_, index) => dayKey(new Date(year, number - 1, 1 - lead + index)));
}
export const shiftDay = (day, step) => { const [year, month, date] = day.split('-').map(Number); return dayKey(new Date(year, month - 1, date + step)); };
/** Muda o mês mantendo o dia; 31 de janeiro vira o último dia de fevereiro. */
export function shiftMonth(day, step) {
  const [year, month, date] = day.split('-').map(Number), last = new Date(year, month + step, 0).getDate();
  return dayKey(new Date(year, month - 1 + step, Math.min(date, last)));
}
