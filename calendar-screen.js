// Tela do calendário: o mês, a lista e a escolha do que aparece.
import { CALENDAR_GROUPS, CALENDAR_TYPES, TYPE_BY_ID, enabledTypes, monthDays, readCalendarSettings, saveCalendarSettings, shiftDay, shiftMonth } from './calendar-events.js';
import { dayKey } from './prayer.js';

const svg = body => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const CALENDAR_ICON = '<rect x="4" y="5.5" width="16" height="15" rx="2.5"/><path d="M4 10.5h16M8.5 3.5v4M15.5 3.5v4"/><path d="M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 17.5h.01M12 17.5h.01"/>';
const ICONS = {
  prev: svg('<path d="m15 18-6-6 6-6"/>'), next: svg('<path d="m9 18 6-6-6-6"/>'), close: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  filter: svg('<path d="M4 7h16M7 12h10M10 17h4"/>'), check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  choose: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>')
};
const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const CELL_EVENTS = 3, NEXT_EVENTS = 5;
const STATES = { late: 'Atrasado', done: 'Concluído' };
const format = (day, options) => new Intl.DateTimeFormat('pt-BR', options).format(new Date(`${day}T12:00:00`));
const longDay = day => format(day, { weekday: 'long', day: 'numeric', month: 'long', ...(day.slice(0, 4) === dayKey().slice(0, 4) ? {} : { year: 'numeric' }) });
const shortDay = day => format(day, { weekday: 'short', day: 'numeric', month: 'short', ...(day.slice(0, 4) === dayKey().slice(0, 4) ? {} : { year: 'numeric' }) }).replace(/\./g, '').replace(/ de /g, ' ');
const monthName = day => format(`${day.slice(0, 7)}-01`, { month: 'long', year: 'numeric' });
const plural = count => `${count} ${count === 1 ? 'item' : 'itens'}`;

/** `getEvents(tipos)` devolve os eventos desses tipos e `openEvent(evento)` abre o item na tela dele. */
export function createCalendarController({ escapeHtml, attachHeader, showToast, syncNav, getEvents, openEvent, isReadOnly = () => false }) {
  let screen = null, panel = null, selected = dayKey(), renderedDay = '', events = [];
  // O filtro vale enquanto o app está aberto; o que aparece no calendário é a escolha guardada na conta.
  const filter = new Set();
  const esc = value => escapeHtml(String(value ?? ''));
  const month = () => selected.slice(0, 7);

  function ensureScreen() {
    if (screen) return;
    screen = document.createElement('section');
    screen.id = 'calendar-screen';
    screen.className = 'sermon-library-screen bookshelf-screen calendar-screen';
    screen.hidden = true;
    screen.setAttribute('aria-labelledby', 'calendar-title');
    screen.innerHTML = `
      <div class="sermon-library-shell">
        <header class="library-header">
          <a href="#" class="library-brand"><img src="./assets/teleios-icon.png" alt="" class="library-brand-icon"><span class="library-brand-label">Téleios</span></a>
          <div class="library-header-actions"></div>
        </header>
        <main class="sermon-library-main bookshelf-main calendar-main" data-cal-main></main>
      </div>`;
    // Fica fora do conteúdo redesenhado: escolher um filtro não fecha a lista.
    panel = document.createElement('div');
    panel.id = 'cal-filters';
    panel.className = 'cal-filters';
    panel.popover = 'auto';
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', 'Filtrar por tipo');
    panel.addEventListener('toggle', event => {
      if (event.newState === 'open') { placePanel(); panel.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true }); }
      // O botão é redesenhado a cada filtro, então o foco volta para o atual.
      else if ((document.activeElement === document.body || panel.contains(document.activeElement)) && !screen.hidden) screen.querySelector('.cal-filter-button')?.focus({ preventScroll: true });
    });
    screen.append(panel);
    window.addEventListener('resize', () => { if (isFilterOpen()) panel.hidePopover(); });
    document.body.append(screen);
    attachHeader(screen, 'calendar-header-nav');
    screen.addEventListener('click', onClick);
    screen.addEventListener('keydown', onKeydown);
    // O app pode ter ficado aberto de um dia para o outro.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || screen.hidden || renderedDay === dayKey()) return;
      if (selected === renderedDay) selected = dayKey();
      render();
    });
  }

  const isFilterOpen = () => panel.matches(':popover-open');
  function placePanel() {
    const box = screen.querySelector('.cal-filter-button').getBoundingClientRect(), gap = 8;
    panel.style.top = `${box.bottom + 6}px`;
    panel.style.left = `${Math.max(gap, Math.min(box.right, innerWidth - gap) - panel.offsetWidth)}px`;
    panel.style.maxHeight = `${innerHeight - box.bottom - 6 - gap}px`;
  }

  const typeMark = type => `<i class="cal-mark" data-group="${TYPE_BY_ID.get(type).group}" aria-hidden="true"></i>`;
  const stateText = event => STATES[event.state] ? `<span class="cal-state is-${event.state}">${STATES[event.state]}</span>` : '';
  const eventRow = (event, withDate = false) => `<li><button type="button" class="cal-row" data-group="${TYPE_BY_ID.get(event.type).group}" data-cal="open" data-id="${esc(event.id)}" data-cal-key="row-${esc(event.id)}">
    <span class="cal-row-kind">${esc(TYPE_BY_ID.get(event.type).one)}${withDate ? ` · ${esc(shortDay(event.date))}` : ''}${stateText(event)}</span>
    <strong>${esc(event.title)}</strong>${event.detail ? `<span class="cal-row-detail">${esc(event.detail)}</span>` : ''}</button></li>`;

  function cellMarkup(day, list) {
    const today = dayKey(), outside = !day.startsWith(month()), shown = list.length > CELL_EVENTS ? CELL_EVENTS - 1 : CELL_EVENTS;
    const groups = [...new Set(list.map(event => TYPE_BY_ID.get(event.type).group))];
    // O número cobre a célula inteira; os itens ficam por cima e abrem direto. No celular, eles viram pontos.
    return `<div class="cal-day${outside ? ' is-outside' : ''}${day === today ? ' is-today' : ''}${day === selected ? ' is-selected' : ''}">
      <button type="button" class="cal-day-number" data-cal="day" data-id="${day}" data-cal-key="day-${day}" tabindex="${day === selected ? 0 : -1}" aria-pressed="${day === selected}"${day === today ? ' aria-current="date"' : ''} aria-label="${esc(longDay(day))}, ${list.length ? plural(list.length) : 'sem itens'}"><span>${Number(day.slice(8))}</span></button>
      ${list.slice(0, shown).map(event => `<button type="button" class="cal-chip${event.state ? ` is-${event.state}` : ''}" data-group="${TYPE_BY_ID.get(event.type).group}" data-cal="open" data-id="${esc(event.id)}" tabindex="-1" title="${esc([TYPE_BY_ID.get(event.type).one, event.title, event.detail].filter(Boolean).join(' · '))}">${esc(event.title)}</button>`).join('')}
      ${list.length > shown ? `<span class="cal-more">mais ${list.length - shown}</span>` : ''}
      <span class="cal-dots" aria-hidden="true">${groups.map(group => `<i class="cal-mark" data-group="${group}"></i>`).join('')}</span>
    </div>`;
  }

  const looseMarkup = list => list.length ? `<section class="cal-loose"><h2>Em ${esc(monthName(selected))}, sem dia certo</h2><ul>${list.map(event => eventRow(event)).join('')}</ul></section>` : '';

  function monthMarkup(byDate) {
    const list = byDate.get(selected) || [], from = selected > dayKey() ? selected : dayKey();
    const next = events.filter(event => event.date.length > 7 && (event.date > from || event.date === from && from !== selected)).slice(0, NEXT_EVENTS);
    return `<div class="cal-layout">
      <div>
        <div class="cal-grid" role="group" aria-label="${esc(monthName(selected))}">
          ${WEEKDAYS.map(name => `<small aria-hidden="true">${name.slice(0, 3)}</small>`).join('')}
          ${monthDays(month()).map(day => cellMarkup(day, byDate.get(day) || [])).join('')}
        </div>
      </div>
      <aside class="cal-side">
        <section aria-live="polite"><h2>${selected === dayKey() ? 'Hoje, ' : ''}${esc(longDay(selected))}</h2>
          ${list.length ? `<ul>${list.map(event => eventRow(event)).join('')}</ul>` : '<p class="cal-none">Nada neste dia.</p>'}</section>
        ${looseMarkup(byDate.get(month()) || [])}
        ${next.length ? `<section><h2>A seguir</h2><ul>${next.map(event => eventRow(event, true)).join('')}</ul></section>` : ''}
      </aside>
    </div>`;
  }

  function listMarkup(byDate) {
    const days = [...byDate.keys()].filter(day => day.length > 7 && day.startsWith(month())), loose = byDate.get(month()) || [], today = dayKey();
    if (!days.length && !loose.length) {
      const next = events.find(event => event.date > `${month()}-31`), last = events.filter(event => event.date < month()).at(-1), jump = next || last;
      return `<div class="cal-empty"><h2>Nada em ${esc(monthName(selected))}</h2>${jump ? `<button type="button" class="rp-secondary-btn" data-cal="go" data-id="${jump.date.length > 7 ? jump.date : `${jump.date}-01`}">Ir para ${esc(monthName(jump.date))}</button>` : ''}</div>`;
    }
    return `<div class="cal-list">${days.map(day => `<section${day === today ? ' class="is-today"' : ''}><h2><strong>${Number(day.slice(8))}</strong><span>${day === today ? 'Hoje' : esc(format(day, { weekday: 'long' }).replace('-feira', ''))}</span></h2><ul>${byDate.get(day).map(event => eventRow(event)).join('')}</ul></section>`).join('')}${looseMarkup(loose)}</div>`;
  }

  function render() {
    if (!screen) return;
    if (!screen.hidden) syncNav('calendar');
    const settings = readCalendarSettings(), types = enabledTypes(settings);
    for (const type of [...filter]) if (!types.includes(type)) filter.delete(type);
    renderedDay = dayKey();
    const all = getEvents(types), counts = new Map(), byDate = new Map();
    for (const event of all) if (event.date.startsWith(month())) counts.set(event.type, (counts.get(event.type) || 0) + 1);
    events = filter.size ? all.filter(event => filter.has(event.type)) : all;
    for (const event of events) byDate.set(event.date, [...(byDate.get(event.date) || []), event]);

    const main = screen.querySelector('[data-cal-main]'), top = screen.scrollTop;
    const focused = screen.contains(document.activeElement) ? document.activeElement.dataset.calKey : '';
    const view = (id, label) => `<button type="button" class="${settings.view === id ? 'is-active' : ''}" data-cal="view" data-id="${id}" data-cal-key="view-${id}" aria-pressed="${settings.view === id}">${label}</button>`;
    const option = (id, label, count, active, mark = '') => `<button type="button" class="cal-option" data-cal="filter" data-id="${id}" data-cal-key="filter-${id}" aria-pressed="${active}">${mark}<span>${label}</span>${count ? `<small>${count}</small>` : ''}${ICONS.check}</button>`;
    const filterLabel = !filter.size ? 'Filtrar' : filter.size === 1 ? TYPE_BY_ID.get([...filter][0]).label : `${filter.size} filtros`;
    main.innerHTML = `
      <div class="rp-head-row cal-head"><div><h1 id="calendar-title">Calendário</h1></div>
        <div class="rp-head-actions"><button type="button" class="rp-secondary-btn cal-filter-button${filter.size ? ' is-active' : ''}" popovertarget="cal-filters" data-cal-key="filters"${filter.size ? ` aria-label="Filtros: ${esc([...filter].map(type => TYPE_BY_ID.get(type).label).join(', '))}"` : ''}>${ICONS.filter}<span>${esc(filterLabel)}</span></button></div></div>
      <div class="cal-toolbar">
        <div class="cal-month"><button type="button" class="rp-icon-btn" data-cal="month" data-id="-1" data-cal-key="month-prev" aria-label="Mês anterior">${ICONS.prev}</button><strong aria-live="polite">${esc(monthName(selected))}</strong><button type="button" class="rp-icon-btn" data-cal="month" data-id="1" data-cal-key="month-next" aria-label="Próximo mês">${ICONS.next}</button></div>
        <button type="button" class="rp-secondary-btn rp-btn-sm" data-cal="go" data-id="${dayKey()}" data-cal-key="today">Hoje</button>
        <div class="bs-field-mode-switch cal-view" role="group" aria-label="Visualização">${view('month', 'Mês')}${view('list', 'Lista')}</div>
      </div>
      ${types.length ? `${settings.view === 'list' ? listMarkup(byDate) : monthMarkup(byDate)}`
        : '<div class="cal-empty"><h2>Seu calendário está vazio</h2><p>Nenhum tipo de data está ligado.</p><button type="button" class="rp-primary-btn" data-cal="choose">Escolher o que aparece</button></div>'}`;
    screen.scrollTop = top;
    panel.innerHTML = `${option('', 'Tudo', 0, !filter.size)}${types.map(type => option(type, TYPE_BY_ID.get(type).label, counts.get(type), filter.has(type), typeMark(type))).join('')}
      <button type="button" class="cal-option is-choose" data-cal="choose" data-cal-key="choose" aria-haspopup="dialog">${ICONS.choose}<span>O que aparece…</span></button>`;
    if (isFilterOpen()) placePanel();
    if (focused) screen.querySelector(`[data-cal-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  function select(day, focus = false) {
    selected = day;
    render();
    if (focus) screen.querySelector(`[data-cal-key="day-${day}"]`)?.focus({ preventScroll: true });
  }

  function save(patch) {
    if (isReadOnly()) { showToast('Conecte-se à internet para mudar o calendário.'); return false; }
    try { saveCalendarSettings(patch); } catch { showToast('Não há espaço neste navegador para salvar.'); return false; }
    render();
    return true;
  }

  function onClick(event) {
    const button = event.target.closest('[data-cal]');
    if (!button) return;
    const { cal: action, id } = button.dataset;
    if (action === 'day') select(id, true);
    else if (action === 'go') { select(id); screen.querySelector('.cal-list .is-today')?.scrollIntoView({ block: 'center' }); }
    else if (action === 'month') select(shiftMonth(selected, Number(id)));
    else if (action === 'view') save({ view: id });
    else if (action === 'filter') { if (!id) filter.clear(); else if (!filter.delete(id)) filter.add(id); render(); }
    else if (action === 'choose') { if (isFilterOpen()) panel.hidePopover(); openChooser(); }
    else if (action === 'open') { const found = events.find(item => item.id === id); if (found) openEvent(found); }
  }

  function onKeydown(event) {
    if (!event.target.matches?.('.cal-day-number') || event.altKey || event.ctrlKey || event.metaKey) return;
    const days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key], months = { PageUp: -1, PageDown: 1 }[event.key];
    if (!days && !months) return;
    event.preventDefault();
    select(days ? shiftDay(selected, days) : shiftMonth(selected, months), true);
  }

  /** A escolha do que entra no calendário; cada chave já vale na hora. */
  function openChooser() {
    const dialog = document.createElement('dialog');
    dialog.className = 'app-modal-dialog rp-modal-dialog cal-chooser';
    dialog.setAttribute('aria-labelledby', 'cal-chooser-title');
    const on = new Set(enabledTypes());
    dialog.innerHTML = `<div class="app-modal-card rp-modal-card"><div class="rp-modal-head"><h2 id="cal-chooser-title">O que aparece no calendário</h2><button type="button" class="rp-icon-btn" data-close aria-label="Fechar">${ICONS.close}</button></div>
      <div class="cal-chooser-body">${CALENDAR_GROUPS.map(group => `<fieldset data-group="${group.id}"><legend>${typeMark(CALENDAR_TYPES.find(type => type.group === group.id).id)}${esc(group.label)}</legend>
        ${CALENDAR_TYPES.filter(type => type.group === group.id).map(type => `<label><span><strong>${esc(type.label)}</strong><small>${esc(type.hint)}</small></span><span class="teleios-switch"><input type="checkbox" value="${type.id}"${on.has(type.id) ? ' checked' : ''}><span class="teleios-switch-track" aria-hidden="true"></span></span></label>`).join('')}</fieldset>`).join('')}</div>
      <button type="button" class="rp-primary-btn" data-close>Concluir</button></div>`;
    dialog.addEventListener('change', event => { const input = event.target; if (!save({ types: { [input.value]: input.checked } })) input.checked = !input.checked; });
    dialog.addEventListener('click', event => { if (event.target === dialog || event.target.closest('[data-close]')) dialog.close(); });
    dialog.addEventListener('close', () => { dialog.remove(); screen.querySelector('.cal-filter-button')?.focus({ preventScroll: true }); });
    document.body.append(dialog);
    dialog.showModal();
  }

  function open() {
    ensureScreen();
    screen.hidden = false;
    document.body.classList.add('calendar-open');
    render();
  }
  function close() {
    if (!screen || screen.hidden) return;
    if (isFilterOpen()) panel.hidePopover();
    screen.hidden = true;
    document.body.classList.remove('calendar-open');
    syncNav();
  }
  const refresh = () => { if (screen && !screen.hidden) render(); };

  /** Para o ícone da tela inicial: o que há hoje ou a próxima data marcada. */
  function getSummary() {
    const today = dayKey(), planned = getEvents(enabledTypes().filter(type => TYPE_BY_ID.get(type).planned)).filter(event => event.date >= today && event.state !== 'done');
    const now = planned.filter(event => event.date === today).length;
    return { meta: now ? `${now} hoje` : planned.length ? `Próxima: ${format(planned[0].date, { day: 'numeric', month: 'short' }).replace(/\./g, '').replace(/ de /g, ' ')}` : '' };
  }

  return { open, close, render, refresh, getSummary, goTo: day => select(day) };
}
