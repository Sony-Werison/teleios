// Meta de leitura de um livro: o livro todo ou algumas partes, até uma data.
// O andamento vem do que já está marcado em "O que já li".
import { countSelection, createReadingRanges, formatReadRanges, parseReadRanges } from './reading-ranges.js';

const UNITS = {
  pages: { label: 'Páginas', one: 'página', many: 'páginas', article: 'uma', read: 'readPages', total: 'pages', max: 20000 },
  chapters: { label: 'Capítulos', one: 'capítulo', many: 'capítulos', article: 'um', read: 'readChapters', total: 'chapterTotal', max: 300 }
};
const DAY = 86400000;
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const toDay = iso => Date.parse(`${iso}T00:00:00Z`) / DAY;
const localIso = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const todayIso = () => localIso(new Date());
const amount = (unit, count) => `${count} ${count === 1 ? UNITS[unit].one : UNITS[unit].many}`;
const daysText = count => `${count} ${count === 1 ? 'dia' : 'dias'}`;

/** Soma dias ou meses; 31 de janeiro mais um mês cai no fim de fevereiro. */
export function addToDate(iso, { days = 0, months = 0 }) {
  const [year, month, day] = iso.split('-').map(Number);
  const last = new Date(year, month + months, 0).getDate();
  return localIso(new Date(year, month - 1 + months, Math.min(day, last) + days));
}

export function formatDeadline(iso, today = todayIso()) {
  const [year, month, day] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', ...(iso.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) }).format(new Date(year, month - 1, day)).replace(/\./g, '');
}

export function normalizeGoal(raw) {
  if (!raw || typeof raw !== 'object' || !isDate(raw.deadline)) return null;
  const pageTotal = raw.unit === 'pages' ? 0 : Math.min(UNITS.pages.max, Math.max(0, Math.floor(Number(raw.pageTotal)) || 0));
  const goal = { scope: raw.scope === 'parts' ? 'parts' : 'book', unit: raw.unit === 'pages' ? 'pages' : 'chapters', ranges: String(raw.ranges || ''), deadline: raw.deadline, ...(pageTotal ? { pageTotal } : {}) };
  return goal.scope === 'parts' && !countSelection(goal.ranges) ? null : goal;
}

/** "cerca de 8 páginas por dia" ou "um capítulo a cada 3 dias", contando o dia de hoje. */
function paceText(unit, remaining, days) {
  if (days <= 1) return '';
  if (remaining >= days) return `${remaining % days ? 'cerca de ' : ''}${amount(unit, Math.ceil(remaining / days))} por dia`;
  const every = Math.floor(days / remaining);
  return every === 1 ? `cerca de ${amount(unit, 1)} por dia` : remaining === 1 ? '' : `${UNITS[unit].article} ${UNITS[unit].one} a cada ${daysText(every)}`;
}

function scopeText({ scope, unit, ranges }) {
  if (scope === 'book') return 'Livro todo';
  const { before, ranges: numbers, after } = parseReadRanges(ranges);
  if (!numbers.length) return [...before, ...after].join(', ');
  const several = numbers.length > 1 || numbers[0][0] !== numbers[0][1];
  const label = `${several ? UNITS[unit].label : unit === 'pages' ? 'Página' : 'Capítulo'} ${numbers.map(([from, to]) => from === to ? from : `${from}–${to}`).join(', ')}`;
  return [...before, label, ...after].join(', ');
}

/** Andamento da meta de um livro; nulo quando não há meta. */
export function readingGoalStatus(book, today = todayIso()) {
  const goal = normalizeGoal(book?.readingGoal);
  if (!goal) return null;
  const { unit } = goal, words = UNITS[unit], read = book[words.read] || '';
  const total = goal.scope === 'parts' ? countSelection(goal.ranges) : Math.max(0, Math.floor(Number(book[words.total])) || 0);
  const done = countSelection(goal.scope === 'parts' ? goal.ranges : total ? `1-${total}` : '', read);
  const complete = book.status === 'read' || total > 0 && done >= total;
  const remaining = Math.max(0, total - done), daysLeft = toDay(goal.deadline) - toDay(today);
  // Sem saber em que página cada capítulo começa, as páginas que faltam são uma proporção dos capítulos.
  const pagesLeft = goal.pageTotal && total ? Math.ceil(goal.pageTotal * remaining / total) : 0;
  const time = daysLeft > 1 ? `faltam ${daysText(daysLeft)}` : daysLeft === 1 ? 'termina amanhã' : daysLeft === 0 ? 'termina hoje' : `o prazo terminou há ${daysText(-daysLeft)}`;
  return {
    goal, total, done, remaining, daysLeft,
    state: complete ? 'done' : daysLeft < 0 ? 'late' : 'open',
    percent: complete ? 100 : total ? Math.min(99, Math.round(done / total * 100)) : 0,
    scope: scopeText(goal),
    deadline: formatDeadline(goal.deadline, today),
    time,
    progress: total ? `${done} de ${amount(unit, total)}` : '',
    pace: !complete && remaining && daysLeft > 0 ? paceText(...(pagesLeft ? ['pages', pagesLeft] : [unit, remaining]), daysLeft + 1) : '',
    pagesTotal: goal.pageTotal ? amount('pages', goal.pageTotal) : '',
    pagesLeft: !complete && pagesLeft ? `${done ? 'cerca de ' : ''}${amount('pages', pagesLeft)}` : '',
    needsTotal: !complete && !total ? words.many : ''
  };
}

/** Próximo capítulo da meta, na ordem do livro; vazio nas metas por página, sem total ou já concluídas. */
export function nextGoalChapter(book) {
  const status = readingGoalStatus(book);
  if (!status || status.state === 'done' || status.goal.unit !== 'chapters' || !status.total) return '';
  const read = book.readChapters || '', isRead = item => countSelection(String(item), read) > 0;
  const { before, ranges, after } = parseReadRanges(status.goal.scope === 'parts' ? status.goal.ranges : `1-${status.total}`);
  for (const name of before) if (!isRead(name)) return name;
  for (const [from, to] of ranges) for (let number = from; number <= to; number++) if (!isRead(number)) return String(number);
  return after.find(name => !isRead(name)) || '';
}

/** Lista de lidos com mais um capítulo; "Introdução" vai para o começo. */
export const addReadChapter = (read, chapter) => formatReadRanges((chapter === 'Introdução' ? [chapter, read] : [read, chapter]).filter(Boolean).join(', '));

/** Uma linha para os cartões e balões da estante. Livro já lido não mostra meta. */
export function describeGoal(book, today) {
  const status = readingGoalStatus(book, today);
  if (!status || book.status === 'read') return '';
  if (status.state === 'done') return `Meta concluída: ${status.scope}`;
  return `Meta: ${status.scope} até ${status.deadline}${status.total ? ` · ${status.percent}%` : ''}${status.state === 'late' ? ' · atrasada' : ''}`;
}

/** Selo sobre a capa: prazo e barra de andamento. */
export function goalBadgeMarkup(book, escapeHtml) {
  const status = readingGoalStatus(book);
  if (!status || status.state === 'done') return '';
  return `<span class="bs-goal-badge is-${status.state}" aria-hidden="true"><span>${status.state === 'late' ? 'Atrasada' : `até ${escapeHtml(status.deadline.replace(/ de /g, ' '))}`}</span><i style="--goal:${status.percent}%"></i></span>`;
}

const capitalize = text => text && text[0].toUpperCase() + text.slice(1);

/** Bloco da meta na ficha do livro. Vazio quando não há o que mostrar. */
export function goalPanelMarkup(book, { escapeHtml, canEdit }) {
  const status = readingGoalStatus(book);
  if (!status) {
    return canEdit && book.status !== 'read' ? `<span class="bs-field-title">Meta de leitura</span><button type="button" class="rp-secondary-btn rp-btn-sm" data-bs-goal="${escapeHtml(book.id)}" title="Um prazo para ler o livro todo ou algumas partes">Definir meta</button>` : '';
  }
  const details = status.state === 'done'
    ? [status.progress]
    : [status.progress && `${status.progress} · ${status.percent}%`, status.pagesLeft && `Para ler: ${status.pagesLeft}`, capitalize(status.time), capitalize(status.pace), status.needsTotal && `Informe o total de ${status.needsTotal} para ver o andamento`];
  return `
    <div class="bs-goal-head">
      <span class="bs-field-title">Meta de leitura</span>
      <span class="bs-goal-target">${escapeHtml(status.scope)} <span>até ${escapeHtml(status.deadline)}</span></span>
      ${status.state === 'open' ? '' : `<span class="bs-goal-state is-${status.state}">${status.state === 'done' ? 'Concluída' : 'Atrasada'}</span>`}
      ${canEdit ? `<button type="button" class="rp-secondary-btn rp-btn-sm" data-bs-goal="${escapeHtml(book.id)}" aria-label="Editar meta">Editar</button>` : ''}
    </div>
    <div class="bs-goal-bar is-${status.state}" role="progressbar" aria-label="Andamento da meta" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${status.percent}"><i style="width:${status.percent}%"></i></div>
    <p class="bs-goal-details">${details.filter(Boolean).map(text => `<span>${escapeHtml(text)}</span>`).join('')}</p>
  `;
}

const PRESETS = [['1 semana', { days: 7 }], ['2 semanas', { days: 14 }], ['1 mês', { months: 1 }], ['3 meses', { months: 3 }]];
const PICKER_TEXTS = {
  title: 'Partes da meta', add: 'Incluir na meta',
  chapters: { one: 'capítulo na meta', many: 'capítulos na meta', hint: 'Toque para incluir um capítulo ou arraste para incluir vários.' },
  pages: { one: 'página na meta', many: 'páginas na meta', hint: 'Arraste na régua para escolher o intervalo e ajuste os números se precisar.' }
};

/** onSave recebe { readingGoal, chapterTotal?, pages? }, com readingGoal nulo para remover, e devolve se salvou. */
export function openGoalDialog({ book, escapeHtml, onSave }) {
  const saved = normalizeGoal(book.readingGoal), today = todayIso();
  const totals = { chapterTotal: Number(book.chapterTotal) || 0, pages: Number(book.pages) || 0 }, before = { ...totals };
  let scope = saved?.scope || 'book';
  let unit = saved?.unit || (!book.readPages && book.readChapters || !totals.pages && totals.chapterTotal ? 'chapters' : 'pages');
  const dialog = document.createElement('dialog');
  dialog.className = 'app-modal-dialog bs-modal-dialog bs-goal-dialog';
  dialog.setAttribute('aria-labelledby', 'bs-goal-dialog-title');
  const choice = (name, value, label, active) => `<button type="button" data-goal-${name}="${value}" class="${active ? 'is-active' : ''}" aria-pressed="${active}">${label}</button>`;
  dialog.innerHTML = `
    <form class="app-modal-card bs-modal-card" novalidate>
      <div class="rp-modal-head">
        <h2 id="bs-goal-dialog-title">Meta de leitura</h2>
        <button type="button" class="rp-icon-btn" data-goal-cancel aria-label="Fechar">✕</button>
      </div>
      <p class="bs-goal-book">${escapeHtml(book.title)}</p>
      <div class="bs-goal-choice" role="group" aria-label="O que ler">
        ${choice('scope', 'book', 'Livro todo', scope === 'book')}${choice('scope', 'parts', 'Partes do livro', scope === 'parts')}
      </div>
      <div class="bs-goal-whole" data-goal-whole>
        <div class="bs-goal-choice is-small" role="group" aria-label="Acompanhar por">
          ${Object.entries(UNITS).map(([id, item]) => choice('unit', id, item.label, unit === id)).join('')}
        </div>
        <label class="bs-goal-total"><span data-goal-total-label></span><input type="number" inputmode="numeric" min="1" data-goal-total placeholder="—"></label>
      </div>
      <div data-goal-parts></div>
      <label class="bs-goal-total" data-goal-pages-row><span>Total de páginas a ler <small>(opcional)</small></span><input type="number" inputmode="numeric" min="1" max="${UNITS.pages.max}" data-goal-pages value="${saved?.pageTotal || ''}" placeholder="—"></label>
      <div class="rp-field">
        <label for="bs-goal-deadline">Prazo</label>
        <input id="bs-goal-deadline" type="date" min="${saved && saved.deadline < today ? saved.deadline : today}" max="9999-12-31" value="${saved?.deadline || ''}">
        <div class="bs-goal-presets">${PRESETS.map(([label], index) => `<button type="button" data-goal-preset="${index}">${label}</button>`).join('')}</div>
      </div>
      <p class="bs-goal-preview" data-goal-preview aria-live="polite"></p>
      <p class="bs-goal-error" data-goal-error role="alert" hidden></p>
      <div class="app-modal-actions">
        ${saved ? '<button type="button" class="rp-secondary-btn is-danger bs-goal-remove" data-goal-remove aria-label="Remover meta">Remover</button>' : ''}
        <button type="button" class="rp-secondary-btn" data-goal-cancel>Cancelar</button>
        <button type="submit" class="rp-primary-btn">Salvar meta</button>
      </div>
    </form>
  `;
  document.body.append(dialog);
  const find = name => dialog.querySelector(`[data-goal-${name}]`);
  const date = dialog.querySelector('#bs-goal-deadline'), totalInput = find('total'), pagesInput = find('pages'), error = find('error');
  const picked = saved?.scope === 'parts' ? { [UNITS[saved.unit].read]: saved.ranges } : {};
  const picker = createReadingRanges({
    value: { ...picked, ...totals, mapped: book.summary?.chapters?.length },
    escapeHtml, texts: PICKER_TEXTS, initialUnit: unit,
    onUnit: next => { unit = next; update(); },
    onChange: changed => { for (const name of ['chapterTotal', 'pages']) if (name in changed) totals[name] = changed[name]; update(); }
  });
  find('parts').append(picker.element);

  const draftGoal = values => ({ scope, unit, ranges: scope === 'parts' ? values[UNITS[unit].read] : '', deadline: date.value, ...(unit === 'chapters' && Number(pagesInput.value) >= 1 ? { pageTotal: Math.min(UNITS.pages.max, Math.floor(Number(pagesInput.value))) } : {}) });
  function press(name, value) {
    dialog.querySelectorAll(`[data-goal-${name}]`).forEach(button => {
      const active = button.getAttribute(`data-goal-${name}`) === value;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }
  function update() {
    error.hidden = true;
    press('scope', scope);
    press('unit', unit);
    find('whole').hidden = scope !== 'book';
    find('parts').hidden = scope !== 'parts';
    find('pages-row').hidden = unit !== 'chapters';
    find('total-label').textContent = `Total de ${UNITS[unit].many}`;
    totalInput.max = UNITS[unit].max;
    if (document.activeElement !== totalInput) totalInput.value = totals[UNITS[unit].total] || '';
    dialog.querySelectorAll('[data-goal-preset]').forEach(button => button.classList.toggle('is-active', date.value === addToDate(today, PRESETS[button.dataset.goalPreset][1])));
    // A prévia usa o que já foi lido, para o ritmo valer a partir de hoje.
    const status = readingGoalStatus({ ...book, ...totals, status: 'reading', readingGoal: draftGoal(picker.peek()) }, today);
    find('preview').textContent = !status ? '' : status.state === 'done' ? 'Você já leu tudo o que está nesta meta.'
      : status.needsTotal ? `Informe o total de ${status.needsTotal} para ver o ritmo de leitura.`
        : status.daysLeft < 0 ? 'Este prazo já passou. Escolha uma nova data para continuar.'
          : `${status.remaining === 1 ? 'Falta' : 'Faltam'} ${amount(unit, status.remaining)}${status.pagesLeft ? ` (${status.pagesLeft})` : ''} em ${daysText(status.daysLeft + 1)}${status.pace ? `: ${status.pace}` : ''}.`;
  }
  function fail(message, focus) {
    error.textContent = message;
    error.hidden = false;
    focus?.focus();
  }
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.addEventListener('cancel', () => dialog.remove());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) return close();
    const data = event.target.closest('button')?.dataset;
    if (!data) return;
    if ('goalCancel' in data) close();
    else if (data.goalScope) { scope = data.goalScope; if (scope === 'parts') picker.setUnit(unit); update(); }
    else if (data.goalUnit) { unit = data.goalUnit; update(); }
    else if (data.goalPreset) { date.value = addToDate(today, PRESETS[data.goalPreset][1]); update(); }
    else if ('goalRemove' in data) { if (onSave({ readingGoal: null })) close(); }
  });
  date.addEventListener('input', update);
  pagesInput.addEventListener('input', update);
  totalInput.addEventListener('input', () => {
    const typed = Math.floor(Number(totalInput.value));
    totals[UNITS[unit].total] = typed >= 1 ? Math.min(typed, UNITS[unit].max) : 0;
    picker.set(totals);
    update();
  });
  dialog.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    const goal = draftGoal(scope === 'parts' ? picker.values() : {});
    if (scope === 'parts' && !countSelection(goal.ranges)) return fail(`Escolha ${unit === 'pages' ? 'as páginas' : 'os capítulos'} da meta.`);
    if (!isDate(goal.deadline)) return fail('Escolha o prazo da meta.', date);
    if (goal.deadline < today && goal.deadline !== saved?.deadline) return fail('O prazo precisa ser hoje ou uma data futura.', date);
    const changed = Object.fromEntries(Object.entries(totals).filter(([name, value]) => value !== before[name]));
    if (onSave({ readingGoal: goal, ...changed })) close();
  });
  update();
  dialog.showModal();
}
