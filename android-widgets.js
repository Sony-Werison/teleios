// O que os widgets do Android mostram e o que foi marcado neles com o app fechado.
import { TYPE_BY_ID } from './calendar-events.js';
import { createPrayerStore, dayKey, prayables } from './prayer.js';

const READING_AHEAD = 20, DAYS_AHEAD = 7, PEOPLE = 12;

function addDays(date, count) {
  const next = new Date(date);
  next.setDate(next.getDate() + count);
  return next;
}
const names = values => values.map(value => String(value || '').trim()).filter(Boolean);

/** Planos e metas de livros na mesma lista; `next` traz os capítulos seguintes, para o widget avançar sozinho. */
export function widgetReadings(plans, goals, order = []) {
  const all = [
    ...plans.filter(plan => plan.total && !plan.done).map(plan => ({
      id: plan.id, kind: 'plan', title: plan.title, read: plan.read, total: plan.total, pace: plan.pace, canMark: plan.canEdit,
      next: plan.next.map(chapter => ({ key: chapter.key, label: `${chapter.bookName} ${chapter.chapter}` }))
    })),
    ...goals.filter(book => book.goal.state !== 'done').map(({ id, title, goal, canEdit, notStarted, next }) => ({
      id, kind: 'book', title, read: goal.done, total: goal.total, pace: goal.state === 'late' ? goal.time : goal.pace || goal.time, canMark: canEdit && !notStarted,
      next: next.map(chapter => ({ key: chapter, label: /^\d+$/.test(chapter) ? `Capítulo ${chapter}` : chapter }))
    }))
  ];
  const rank = item => { const at = order.indexOf(item.id); return at < 0 ? Infinity : at; };
  return all.sort((a, b) => rank(a) === rank(b) ? 0 : rank(a) - rank(b)).slice(0, 8);
}

/** A lista de oração de hoje e a dos próximos dias, para o widget virar o dia sem o app. */
export function widgetPrayer(storage = localStorage, now = new Date()) {
  const store = createPrayerStore(storage, () => new Date(now)), { streak, today } = store.insights();
  const days = {};
  for (let offset = 0; offset < DAYS_AHEAD; offset++) {
    const date = addDays(now, offset), groups = createPrayerStore(storage, () => new Date(date)).today({ peek: true });
    days[dayKey(date)] = groups.slice(0, PEOPLE).map(group => {
      const items = prayables(group);
      return {
        ids: items.map(item => item.id), title: group.title, done: items.every(item => item.cycleDone),
        detail: group.person ? names(items.filter(item => item !== group.person).map(item => item.title)).join(' · ') : names([group.category])[0] || ''
      };
    });
  }
  return { days, empty: !store.items().length, choose: store.sessionChoice().pending, streak, last: streak ? dayKey(today ? now : addDays(now, -1)) : '' };
}

/** Grava o que foi marcado nos widgets, na ordem e no dia em que aconteceu. Repetir não muda nada. */
export function applyWidgetMarks(marks, { markPlan, markBook, storage = localStorage }) {
  const valid = (Array.isArray(marks) ? marks : []).filter(mark => mark?.uid && Number.isFinite(mark.at)).sort((a, b) => a.at - b.at);
  for (const mark of valid) {
    if (mark.type === 'read') {
      if (mark.kind === 'book') markBook(mark.id, mark.key); else markPlan(mark.id, mark.key);
    } else if (mark.type === 'pray' && Array.isArray(mark.ids)) {
      const store = createPrayerStore(storage, () => new Date(mark.at));
      // Fixa a lista daquele dia antes de marcar, como a tela do app faz ao abrir.
      if (dayKey(mark.at) === dayKey()) store.today();
      const at = new Date(mark.at).toISOString(), items = new Map(store.items().map(item => [item.id, item]));
      // Quem já orou de novo depois disso fica com a data mais recente.
      store.apply(mark.ids.filter(id => !(items.get(id)?.prayedAt > at)), mark.on === false ? 'unpray' : 'pray');
    }
  }
  return valid.map(mark => mark.uid);
}

export { READING_AHEAD, DAYS_AHEAD, addDays };

const FUTURE_EVENTS = 80;
/**
 * O calendário dos widgets: tudo desde a semana em que o mês começa, para os pontos de cada dia, e os prazos vencidos de antes.
 * `planned` é o que entra na lista das próximas datas; `deadline`, o que vence.
 */
export function widgetCalendar(events, types, now = new Date()) {
  const from = dayKey(addDays(new Date(now.getFullYear(), now.getMonth(), 1), -6)), today = dayKey(now);
  const wanted = events.filter(event => event.date.length === 10 && (event.date >= from || event.state === 'late'));
  // Do que passou só aparecem os pontos: basta um de cada cor por dia.
  const dots = new Set(), isNew = ({ type, date }) => { const dot = `${date} ${TYPE_BY_ID.get(type).group}`; return !dots.has(dot) && Boolean(dots.add(dot)); };
  const past = wanted.filter(event => event.date < today && (event.state === 'late' || isNew(event))), future = wanted.filter(event => event.date >= today).slice(0, FUTURE_EVENTS);
  return {
    on: types.length > 0,
    events: [...past, ...future].map(({ id, type, date, title, detail, state }) => {
      const { group, one, planned } = TYPE_BY_ID.get(type);
      return { id, group, kind: one, date, title: title.slice(0, 90), detail: detail.slice(0, 90), done: state === 'done', planned: planned === true, deadline: ['plan', 'goal', 'due'].includes(type) };
    })
  };
}
