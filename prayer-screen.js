// Tela de oração: sessão do dia, pessoas e motivos, respostas e histórico.
import { createPrayerStore, progressOf, prayables, activeMotives, isInboxGroup, isMandatory, isResolved, daysUntil, dayKey } from './prayer.js';
import { readEloFile, fetchFromElo } from './prayer-elo.js';

const svg = (body, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 13),
  star: svg('<path d="m12 4 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8Z"/>'),
  answered: svg('<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.3 2.4 2.4 4.6-5"/>'),
  reopen: svg('<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5"/><path d="M4 4v4.5h4.5"/>'),
  swap: svg('<path d="M4 8h14l-3-3M20 16H6l3 3"/>'),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>', 14),
  focus: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/>', 14),
  heart: svg('<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.1a4.3 4.3 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20Z"/>', 28),
  prev: svg('<path d="m15 18-6-6 6-6"/>'),
  next: svg('<path d="m9 18 6-6-6-6"/>')
};
const SIZES = [1, 3, 5, 7, 10, 15, 20, 30, 50];
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const formatDay = (day, options = { dateStyle: 'medium' }) => new Intl.DateTimeFormat('pt-BR', options).format(new Date(`${day}T12:00:00`));

export function createPrayerController({ escapeHtml, attachHeader, confirmDialog, promptDialog, showToast, syncNav, isReadOnly = () => false }) {
  const store = createPrayerStore();
  let screen = null, tab = 'today', query = '', category = 'all', starredOnly = false;
  let month = dayKey().slice(0, 7), selectedDay = dayKey(), adding = null, focusMode = false, wakeLock = null, renderedDay = '';
  const esc = value => escapeHtml(String(value ?? ''));

  function ensureScreen() {
    if (screen) return;
    screen = document.createElement('section');
    screen.id = 'prayer-screen';
    screen.className = 'sermon-library-screen prayer-screen';
    screen.hidden = true;
    screen.setAttribute('aria-labelledby', 'prayer-title');
    screen.innerHTML = `
      <div class="sermon-library-shell">
        <header class="library-header">
          <a href="#" class="library-brand"><img src="./assets/teleios-icon.png" alt="" class="library-brand-icon"><span class="library-brand-label">Téleios</span></a>
          <div class="library-header-actions"></div>
        </header>
        <main class="sermon-library-main bookshelf-main prayer-main" data-pr-main></main>
      </div>`;
    document.body.append(screen);
    attachHeader(screen, 'prayer-header-nav');
    screen.addEventListener('click', onClick);
    screen.addEventListener('submit', onSubmit);
    screen.addEventListener('change', event => {
      if (event.target.matches('[data-pr-size]')) mutate(() => store.reshuffle(Number(event.target.value)));
      if (event.target.matches('[data-pr-category]')) { category = event.target.value; render(); }
    });
    screen.addEventListener('input', event => {
      if (!event.target.matches('[data-pr-search]')) return;
      query = event.target.value;
      screen.querySelector('[data-pr-list]').innerHTML = listMarkup();
    });
    screen.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      if (adding) { adding = null; render(); } else if (focusMode) setFocus(false);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || screen.hidden) return;
      if (focusMode) void keepAwake();
      // O app pode ter ficado aberto de um dia para o outro.
      if (renderedDay !== dayKey() && !adding) render();
    });
  }

  function mutate(action, message) {
    if (isReadOnly()) { showToast('Conecte-se à internet para alterar suas orações.'); return false; }
    try { action(); } catch (error) {
      showToast(error?.name === 'QuotaExceededError' ? 'Não há espaço neste navegador para salvar.' : error.message);
      return false;
    }
    if (message) showToast(message);
    render();
    return true;
  }

  // Redesenha mantendo a rolagem e o foco do teclado no mesmo controle.
  function render() {
    if (!screen) return;
    const main = screen.querySelector('[data-pr-main]'), top = screen.scrollTop, focused = main.contains(document.activeElement) ? document.activeElement.dataset.prKey : '';
    renderedDay = dayKey();
    main.innerHTML = `${headMarkup()}${{ today: todayMarkup, list: listTabMarkup, answered: answeredMarkup, history: historyMarkup }[tab]()}`;
    screen.classList.toggle('is-focus', focusMode);
    screen.scrollTop = top;
    if (focused) main.querySelector(`[data-pr-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  function headMarkup() {
    const items = store.items(), open = items.filter(item => item.kind === 'reason' && !isResolved(item)).length;
    const tabs = [['today', 'Hoje'], ['list', 'Motivos', open], ['answered', 'Respondidas', items.filter(isResolved).length], ['history', 'Histórico']];
    return `
      <div class="rp-head-row pr-head">
        <div><h1 id="prayer-title">Oração</h1><p class="pr-sub">${tab === 'today' ? esc(formatDay(dayKey(), { weekday: 'long', day: 'numeric', month: 'long' })) : `${plural(items.filter(item => item.kind === 'person').length, 'pessoa', 'pessoas')} · ${plural(open, 'motivo em oração', 'motivos em oração')}`}</p></div>
        <div class="rp-head-actions">
          ${focusMode ? `<button type="button" class="rp-secondary-btn" data-pr="focus" data-pr-back>${ICONS.close} Sair do foco</button>` : `
          <button type="button" class="rp-secondary-btn" data-pr="import"><span>Importar<span class="label-extra"> do Elo</span></span></button>
          <button type="button" class="rp-primary-btn" data-pr="new-reason">${ICONS.plus} <span><span class="label-extra">Novo </span><span class="label-main">motivo</span></span></button>`}
        </div>
      </div>
      <div class="rp-filter-tabs pr-tabs" role="group" aria-label="Visualização">
        ${tabs.map(([id, label, count]) => `<button type="button" class="rp-filter-tab${tab === id ? ' is-active' : ''}" aria-pressed="${tab === id}" data-pr="tab" data-id="${id}" data-pr-key="tab-${id}">${label}${count ? ` <span>${count}</span>` : ''}</button>`).join('')}
      </div>`;
  }

  const emptyMarkup = (title, text, action = '') => `<div class="rp-empty-state"><span class="rp-empty-icon">${ICONS.heart}</span><h2>${title}</h2><p>${text}</p>${action}</div>`;
  const firstUseMarkup = () => emptyMarkup('Comece sua lista de oração', 'Traga as pessoas e os motivos que você já tem no Elo ou escreva o primeiro motivo aqui.', '<div class="pr-empty-actions"><button type="button" class="rp-primary-btn" data-pr="import">Importar do Elo</button><button type="button" class="rp-secondary-btn" data-pr="new-reason">Escrever um motivo</button></div>');

  function dueMarkup(item) {
    const days = daysUntil(item.dueDate);
    if (days === null || isResolved(item)) return '';
    const label = days === 0 ? 'Prazo hoje' : days === 1 ? 'Prazo amanhã' : days < 0 ? `Prazo era ${formatDay(item.dueDate)}` : `Até ${formatDay(item.dueDate)}`;
    return `<span class="pr-chip${days === 0 || days === 1 ? ' is-soon' : ''}">${esc(label)}</span>`;
  }

  const checkMarkup = item => `<button type="button" class="pr-check${item.cycleDone ? ' is-done' : ''}" data-pr="pray" data-id="${esc(item.id)}" data-pr-key="pray-${esc(item.id)}" aria-pressed="${Boolean(item.cycleDone)}" aria-label="Orei por ${esc(item.title)}" title="${item.cycleDone ? 'Desmarcar oração' : 'Marcar como orado'}">${ICONS.check}</button>`;
  const iconButton = (action, item, icon, label, extra = '') => `<button type="button" class="pr-icon${extra}" data-pr="${action}" data-id="${esc(item.id)}" data-pr-key="${action}-${esc(item.id)}" aria-label="${esc(label)}: ${esc(item.title)}" title="${esc(label)}"${action === 'star' ? ` aria-pressed="${Boolean(item.starred)}"` : ''}>${icon}</button>`;

  function reasonMarkup(item, context = '') {
    const resolved = isResolved(item);
    return `<div class="pr-reason${item.cycleDone && !resolved ? ' is-prayed' : ''}">
      ${resolved ? '' : checkMarkup(item)}
      <button type="button" class="pr-reason-body" data-pr="edit" data-id="${esc(item.id)}" aria-label="Editar motivo: ${esc(item.title)}">
        <span class="pr-reason-title">${item.emoji ? `<span aria-hidden="true">${esc(item.emoji)}</span> ` : ''}${esc(item.title)}</span>
        ${item.notes ? `<span class="pr-notes">${esc(item.notes)}</span>` : ''}
        ${context || item.dueDate || resolved ? `<span class="pr-meta">${context ? `<span class="pr-chip">${esc(context)}</span>` : ''}${dueMarkup(item)}${resolved ? `<span class="pr-chip is-answered">Respondida em ${esc(formatDay(dayKey(item.resolvedAt)))}</span>` : ''}</span>` : ''}
      </button>
      ${resolved ? iconButton('reopen', item, ICONS.reopen, 'Voltar a orar') : iconButton('star', item, ICONS.star, item.starred ? 'Tirar da oração diária' : 'Orar todos os dias', item.starred ? ' is-starred' : '') + iconButton('resolve', item, ICONS.answered, 'Marcar como respondida')}
    </div>`;
  }

  function groupMarkup(group, { daily = false, motives = activeMotives(group), showCategory = true } = {}) {
    const swap = daily && !isMandatory(group) ? iconButton('swap', group, ICONS.swap, 'Trocar por outra pessoa ou motivo') : '';
    if (!group.person) return `<article class="pr-card is-single">${reasonMarkup(group.motives[0], showCategory ? group.category : '')}${swap}</article>`;
    return `<article class="pr-card">
      <header class="pr-person">
        ${daily && !motives.length ? checkMarkup(group.person) : ''}
        <button type="button" class="pr-person-name" data-pr="edit" data-id="${esc(group.id)}" aria-label="Editar pessoa: ${esc(group.title)}"><strong>${esc(group.title)}</strong>${showCategory && group.category ? `<span class="pr-chip">${esc(group.category)}</span>` : ''}</button>
        ${iconButton('add', group.person, ICONS.plus, 'Adicionar motivo para')}${swap}
      </header>
      ${group.person.notes ? `<p class="pr-notes pr-person-notes">${esc(group.person.notes)}</p>` : ''}
      ${motives.map(item => reasonMarkup(item)).join('')}
      ${adding === group.id ? `<form class="pr-inline-add" data-pr-form="add" data-id="${esc(group.id)}"><input name="title" maxlength="300" autocomplete="off" aria-label="Novo motivo para ${esc(group.title)}" placeholder="Pelo que vamos orar?" required><button type="submit" class="rp-primary-btn rp-btn-sm">Adicionar</button><button type="button" class="pr-icon" data-pr="cancel-add" aria-label="Cancelar">${ICONS.close}</button></form>` : ''}
    </article>`;
  }

  const inboxNotice = () => {
    const count = store.groups().filter(group => isInboxGroup(group) && activeMotives(group).length).length;
    return count ? `<div class="pr-notice"><span>${plural(count, 'motivo sem categoria ficou', 'motivos sem categoria ficaram')} fora do sorteio diário.</span><button type="button" class="rp-link-btn" data-pr="organize">Organizar</button></div>` : '';
  };

  function todayMarkup() {
    if (!store.items().length) return firstUseMarkup();
    const groups = isReadOnly() ? store.today({ peek: true }) : store.today();
    if (!groups.length) {
      const anyone = store.groups().some(group => !isInboxGroup(group) && prayables(group).length);
      return inboxNotice() + (anyone
        ? emptyMarkup('Você orou por todos', 'Todas as pessoas e motivos deste ciclo já foram lembrados.', '<button type="button" class="rp-primary-btn" data-pr="reset">Começar novo ciclo</button>')
        : emptyMarkup('Nada para orar hoje', 'Adicione um motivo a uma categoria ou pessoa para ele entrar no sorteio diário.', '<button type="button" class="rp-primary-btn" data-pr="new-reason">Novo motivo</button>'));
    }
    const { done, total } = progressOf(groups), cycle = progressOf(store.groups().filter(group => !isInboxGroup(group)));
    const size = store.sessionSize(), sizes = [...new Set([...SIZES, size])].sort((a, b) => a - b);
    return `
      <div class="pr-session-bar">
        <div class="pr-progress"><strong>${done} de ${total}</strong><span>orados<span class="label-extra"> hoje</span></span><progress value="${done}" max="${total}" aria-label="Orações de hoje"></progress></div>
        <div class="pr-session-options">
          <label>Por dia <select data-pr-size data-pr-key="size">${sizes.map(value => `<option value="${value}"${value === size ? ' selected' : ''}>${value}</option>`).join('')}</select></label>
          <button type="button" class="rp-secondary-btn rp-btn-sm" data-pr="shuffle" data-pr-key="shuffle">Embaralhar</button>
          <button type="button" class="rp-secondary-btn rp-btn-sm" data-pr="focus" data-pr-key="focus">${ICONS.focus} Foco</button>
        </div>
      </div>
      ${inboxNotice()}
      <div class="pr-grid">${groups.map(group => groupMarkup(group, { daily: true })).join('')}</div>
      <div class="pr-session-end">
        ${done < total ? `<button type="button" class="rp-primary-btn" data-pr="finish">Marcar todos como orados</button>` : '<p class="pr-done" role="status">Você completou a oração de hoje.</p>'}
        <span class="pr-cycle">Ciclo: ${cycle.done} de ${cycle.total} · <button type="button" class="rp-link-btn" data-pr="reset">Começar novo ciclo</button></span>
      </div>`;
  }

  function listTabMarkup() {
    if (!store.items().length && !store.categories().length) return firstUseMarkup();
    const categories = store.categories();
    if (!['all', 'none'].includes(category) && !categories.some(item => item.id === category)) category = 'all';
    return `
      <div class="rp-list-toolbar pr-toolbar">
        <input type="search" class="rp-search-input" data-pr-search aria-label="Buscar pessoa ou motivo" placeholder="Buscar pessoa ou motivo" value="${esc(query)}">
        <select class="pr-select" data-pr-category data-pr-key="category" aria-label="Categoria"><option value="all">Todas as categorias</option>${categories.map(item => `<option value="${esc(item.id)}"${category === item.id ? ' selected' : ''}>${esc(item.name)}</option>`).join('')}<option value="none"${category === 'none' ? ' selected' : ''}>Sem categoria</option></select>
        <button type="button" class="rp-filter-tab${starredOnly ? ' is-active' : ''}" aria-pressed="${starredOnly}" data-pr="starred" data-pr-key="starred">Todos os dias</button>
        <span class="pr-toolbar-end"><button type="button" class="rp-secondary-btn rp-btn-sm" data-pr="new-person"><span><span class="label-extra">Nova </span><span class="label-plus" aria-hidden="true">+ </span><span class="label-main">pessoa</span></span></button><button type="button" class="rp-secondary-btn rp-btn-sm" data-pr="new-category"><span><span class="label-extra">Nova </span><span class="label-plus" aria-hidden="true">+ </span><span class="label-main">categoria</span></span></button></span>
      </div>
      <div data-pr-list class="pr-list">${listMarkup()}</div>`;
  }

  function listMarkup() {
    const words = fold(query).split(/\s+/).filter(Boolean), groups = store.groups();
    const matches = (...texts) => { const all = fold(texts.join(' ')); return words.every(word => all.includes(word)); };
    const sections = [...store.categories(), { id: '', name: 'Sem categoria' }].filter(section => category === 'all' || (category === 'none' ? !section.id : section.id === category)).map(section => {
      const cards = groups.filter(group => group.categoryId === section.id).map(group => {
        const whole = matches(group.title, group.person?.notes, section.name);
        const motives = activeMotives(group).filter(item => (!starredOnly || item.starred) && (whole || matches(group.title, item.title, item.notes)));
        const visible = motives.length || (group.person && whole && !starredOnly);
        return visible ? groupMarkup(group, { motives, showCategory: false }) : '';
      }).join('');
      if (!cards && (words.length || starredOnly || !section.id)) return '';
      return `<section class="pr-section"><div class="pr-section-head"><h2>${esc(section.name)}</h2>${section.id ? `<button type="button" class="pr-icon" data-pr="edit-category" data-id="${esc(section.id)}" aria-label="Renomear categoria: ${esc(section.name)}" title="Renomear">${ICONS.edit}</button><button type="button" class="rp-link-btn" data-pr="delete-category" data-id="${esc(section.id)}" data-pr-delete-category aria-label="Excluir categoria: ${esc(section.name)}">Excluir</button>` : ''}</div>${cards ? `<div class="pr-grid">${cards}</div>` : '<div class="rp-empty-inline"><p>Nenhum motivo nesta categoria.</p></div>'}</section>`;
    }).join('');
    return sections || '<div class="rp-empty-inline"><p>Nada encontrado com esses filtros.</p></div>';
  }

  function answeredMarkup() {
    const items = store.items(), people = new Map(items.map(item => [item.id, item.title]));
    const answered = items.filter(item => item.kind === 'reason' && isResolved(item)).sort((a, b) => b.resolvedAt.localeCompare(a.resolvedAt));
    if (!answered.length) return emptyMarkup('As respostas ficam guardadas aqui', 'Quando Deus responder a um motivo, marque-o como respondido para lembrar depois.');
    return `<div class="pr-grid">${answered.map(item => `<article class="pr-card is-single">${reasonMarkup(item, people.get(item.personId) || '')}</article>`).join('')}</div>`;
  }

  function historyMarkup() {
    const events = (store.history()[month] || []).filter(event => event.d && event.t), byDay = new Map();
    for (const event of events) byDay.set(event.d, [...(byDay.get(event.d) || []), event]);
    const [year, number] = month.split('-').map(Number), first = new Date(year, number - 1, 1), days = new Date(year, number, 0).getDate();
    const prayed = events.filter(event => event.a === 'pray').length, answered = events.length - prayed;
    const cells = Array.from({ length: days }, (_, index) => {
      const day = `${month}-${String(index + 1).padStart(2, '0')}`, count = byDay.get(day)?.length || 0;
      return `<button type="button" class="pr-day${count ? ' has-events' : ''}${day === dayKey() ? ' is-today' : ''}" aria-pressed="${day === selectedDay}" data-pr="day" data-id="${day}" data-pr-key="day-${day}" aria-label="${esc(formatDay(day, { day: 'numeric', month: 'long' }))}, ${plural(count, 'registro', 'registros')}"${index ? '' : ` style="grid-column-start:${first.getDay() + 1}"`}>${index + 1}</button>`;
    }).join('');
    const list = byDay.get(selectedDay) || [];
    const title = formatDay(`${month}-01`, { month: 'long', year: 'numeric' });
    return `<div class="pr-history">
      <section class="pr-card pr-calendar" aria-label="Calendário de oração">
        <div class="pr-calendar-head"><button type="button" class="pr-icon" data-pr="month" data-id="-1" data-pr-key="month-prev" aria-label="Mês anterior">${ICONS.prev}</button><strong aria-live="polite">${esc(title)}</strong><button type="button" class="pr-icon" data-pr="month" data-id="1" data-pr-key="month-next" aria-label="Próximo mês">${ICONS.next}</button></div>
        <div class="pr-calendar-grid">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(name => `<small aria-hidden="true">${name}</small>`).join('')}${cells}</div>
        <p class="pr-sub">${plural(byDay.size, 'dia', 'dias')} com oração · ${plural(prayed, 'oração', 'orações')} · ${plural(answered, 'resposta', 'respostas')}</p>
      </section>
      <section class="pr-day-list"><h2>${selectedDay.startsWith(month) ? esc(formatDay(selectedDay, { weekday: 'long', day: 'numeric', month: 'long' })) : 'Escolha um dia'}</h2>
        ${list.length ? `<ul>${list.map(event => `<li><span class="pr-chip${event.a === 'resolve' ? ' is-answered' : ''}">${event.a === 'resolve' ? 'Respondida' : 'Orado'}</span><span>${esc(event.t)}${event.p ? ` <small>${esc(event.p)}</small>` : ''}</span></li>`).join('')}</ul>` : '<p class="pr-sub">Nenhum registro neste dia.</p>'}
      </section></div>`;
  }

  async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request('screen'); if (!focusMode) releaseWake(); } catch { /* A tela pode apagar normalmente. */ } }
  function releaseWake() { wakeLock?.release?.().catch(() => {}); wakeLock = null; }
  function setFocus(active) {
    focusMode = active;
    if (active) void keepAwake(); else releaseWake();
    render();
    screen.querySelector(active ? '[data-pr-back]' : '[data-pr-key="focus"]')?.focus();
  }

  function setTab(id) { tab = id; adding = null; if (id === 'history') { month = dayKey().slice(0, 7); selectedDay = dayKey(); } render(); screen.scrollTop = 0; }

  function onClick(event) {
    const button = event.target.closest('[data-pr]');
    if (!button) return;
    const { pr: action, id } = button.dataset, item = store.items().find(entry => entry.id === id);
    const actions = {
      tab: () => setTab(id),
      pray: () => mutate(() => store.apply([id], item?.cycleDone ? 'unpray' : 'pray')),
      star: () => mutate(() => store.apply([id], 'star')),
      resolve: () => { if (mutate(() => store.apply([id], 'resolve'))) showToast('Oração respondida. Ela fica guardada em Respondidas.', { actionLabel: 'Desfazer', onAction: () => mutate(() => store.apply([id], 'reopen')) }); },
      reopen: () => mutate(() => store.apply([id], 'reopen'), 'O motivo voltou para a lista.'),
      edit: () => item && openItemDialog(item),
      add: () => { adding = id; render(); screen.querySelector('.pr-inline-add input')?.focus(); },
      'cancel-add': () => { adding = null; render(); },
      swap: () => mutate(() => { if (!store.swap(id)) throw new Error('Não há outra pessoa ou motivo pendente para trocar.'); }),
      shuffle: () => mutate(() => store.reshuffle()),
      finish: () => { const ids = store.today().flatMap(prayables).filter(entry => !entry.cycleDone).map(entry => entry.id); if (mutate(() => store.apply(ids, 'pray'))) showToast('Oração de hoje registrada.', { actionLabel: 'Desfazer', onAction: () => mutate(() => store.apply(ids, 'unpray')) }); },
      reset: () => confirmDialog({ title: 'Começar um novo ciclo?', message: 'Tudo o que foi orado volta a ficar pendente. As respostas e o histórico continuam guardados.', confirmLabel: 'Começar', destructive: false, onConfirm: () => mutate(() => store.resetCycle()) }),
      focus: () => setFocus(!focusMode),
      organize: () => { category = 'none'; query = ''; starredOnly = false; setTab('list'); },
      starred: () => { starredOnly = !starredOnly; render(); },
      day: () => { selectedDay = id; render(); },
      month: () => { const [year, number] = month.split('-').map(Number); month = dayKey(new Date(year, number - 1 + Number(id), 1)).slice(0, 7); render(); },
      import: openImportDialog,
      'new-reason': openNewReason,
      'new-person': () => openItemDialog({ kind: 'person', categoryId: currentCategory() }),
      'new-category': () => promptDialog({ title: 'Nova categoria', label: 'Nome', placeholder: 'Ex.: Família, igreja, missões', maxLength: 100, confirmLabel: 'Criar', onConfirm: name => mutate(() => store.saveCategory({ name })) }),
      'edit-category': () => promptDialog({ title: 'Renomear categoria', label: 'Nome', initialValue: store.categories().find(entry => entry.id === id)?.name || '', maxLength: 100, onConfirm: name => mutate(() => store.saveCategory({ id, name })) }),
      'delete-category': () => confirmDialog({ title: 'Excluir esta categoria?', message: 'As pessoas e os motivos dela não serão apagados: ficam em “Sem categoria”.', confirmLabel: 'Excluir', onConfirm: () => mutate(() => store.removeCategory(id)) })
    };
    actions[action]?.();
  }

  function onSubmit(event) {
    if (!event.target.matches('[data-pr-form="add"]')) return;
    event.preventDefault();
    const personId = event.target.dataset.id, title = event.target.elements.title.value;
    if (mutate(() => store.saveItem({ title, personId }))) screen.querySelector('.pr-inline-add input')?.focus();
  }

  const currentCategory = () => tab === 'list' && !['all', 'none'].includes(category) ? category : '';
  function openNewReason() { openItemDialog({ kind: 'reason', categoryId: currentCategory() }); }

  function makeDialog(markup) {
    const dialog = document.createElement('dialog');
    dialog.className = 'app-modal-dialog rp-modal-dialog pr-dialog';
    dialog.innerHTML = markup;
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove());
    dialog.addEventListener('click', event => { if (event.target.closest('[data-pr-cancel]')) dialog.close(); });
    dialog.showError = message => { const box = dialog.querySelector('.rp-modal-error'); box.textContent = message; box.hidden = !message; };
    dialog.showModal();
    return dialog;
  }

  function openItemDialog(item) {
    if (isReadOnly()) { showToast('Conecte-se à internet para alterar suas orações.'); return; }
    const isPerson = item.kind === 'person', existing = Boolean(item.id), categories = store.categories();
    const people = store.items().filter(entry => entry.kind === 'person').sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
    const title = `${existing ? 'Editar' : isPerson ? 'Nova' : 'Novo'} ${isPerson ? 'pessoa' : 'motivo'}`;
    const dialog = makeDialog(`
      <form class="app-modal-card rp-modal-card" novalidate>
        <div class="rp-modal-head"><h2>${title}</h2><button type="button" class="rp-icon-btn" data-pr-cancel aria-label="Fechar">${ICONS.close}</button></div>
        <label class="rp-field"><span>${isPerson ? 'Nome' : 'Motivo'}</span><input name="title" maxlength="300" autocomplete="off" placeholder="${isPerson ? 'Nome da pessoa' : 'Pelo que vamos orar?'}" value="${esc(item.title)}"></label>
        ${isPerson ? '' : `<label class="rp-field"><span>Pessoa</span><select name="personId"><option value="">Nenhuma</option>${people.map(person => `<option value="${esc(person.id)}"${person.id === item.personId ? ' selected' : ''}>${esc(person.title)}</option>`).join('')}</select></label>`}
        <label class="rp-field" data-pr-category-field><span>Categoria</span><select name="categoryId"><option value="">Sem categoria</option>${categories.map(entry => `<option value="${esc(entry.id)}"${entry.id === item.categoryId ? ' selected' : ''}>${esc(entry.name)}</option>`).join('')}<option value="+">Criar categoria…</option></select></label>
        <label class="rp-field" data-pr-new-category hidden><span>Nome da nova categoria</span><input name="newCategory" maxlength="100" autocomplete="off" placeholder="Ex.: Família, igreja, missões"></label>
        ${isPerson ? '' : `<label class="rp-field"><span>Prazo (opcional)</span><input type="date" name="dueDate" value="${esc(item.dueDate)}"></label>
        <label class="rp-checkbox-label"><input type="checkbox" name="starred"${item.starred ? ' checked' : ''}> Orar todos os dias</label>`}
        <label class="rp-field"><span>Anotações</span><textarea name="notes" rows="3" maxlength="10000" placeholder="Detalhes, atualizações e respostas">${esc(item.notes)}</textarea></label>
        <p class="rp-modal-error" role="alert" hidden></p>
        <div class="pr-dialog-actions">${existing ? '<button type="button" class="rp-secondary-btn is-danger" data-pr-delete>Excluir</button>' : ''}<span></span><button type="button" class="rp-secondary-btn" data-pr-cancel>Cancelar</button><button type="submit" class="rp-primary-btn">Salvar</button></div>
      </form>`);
    const form = dialog.querySelector('form'), fields = form.elements;
    // O motivo de uma pessoa usa sempre a categoria dela.
    const sync = () => {
      dialog.querySelector('[data-pr-category-field]').hidden = Boolean(fields.personId?.value);
      dialog.querySelector('[data-pr-new-category]').hidden = Boolean(fields.personId?.value) || fields.categoryId.value !== '+';
    };
    form.addEventListener('change', sync);
    sync();
    if (!existing) fields.title.focus();
    form.addEventListener('submit', event => {
      event.preventDefault();
      try {
        if (!fields.title.value.trim()) { fields.title.focus(); throw new Error(isPerson ? 'Escreva o nome da pessoa.' : 'Escreva o motivo.'); }
        const personId = fields.personId?.value || '';
        const categoryId = personId ? '' : fields.categoryId.value === '+' ? store.saveCategory({ name: fields.newCategory.value }).id : fields.categoryId.value;
        store.saveItem({ ...(existing ? { id: item.id } : {}), kind: item.kind, title: fields.title.value, notes: fields.notes.value.trim(), categoryId, personId, ...(isPerson ? {} : { dueDate: fields.dueDate.value, starred: fields.starred.checked }) });
        dialog.close();
        render();
        if (!existing) showToast(isPerson ? 'Pessoa adicionada.' : 'Motivo adicionado.');
      } catch (error) { dialog.showError(error.name === 'QuotaExceededError' ? 'Não há espaço neste navegador para salvar.' : error.message); }
    });
    dialog.querySelector('[data-pr-delete]')?.addEventListener('click', () => {
      const motives = store.items().filter(entry => entry.personId === item.id).length;
      confirmDialog({ title: isPerson ? 'Excluir esta pessoa?' : 'Excluir este motivo?', message: `${motives ? `${plural(motives, 'motivo dela também será excluído', 'motivos dela também serão excluídos')}. ` : ''}O histórico de oração é mantido.`, confirmLabel: 'Excluir', onConfirm: () => { dialog.close(); mutate(() => store.removeItem(item.id), 'Excluído.'); } });
    });
  }

  function openImportDialog() {
    if (isReadOnly()) { showToast('Conecte-se à internet para importar.'); return; }
    const dialog = makeDialog(`
      <form class="app-modal-card rp-modal-card" novalidate>
        <div class="rp-modal-head"><h2>Importar do Elo</h2><button type="button" class="rp-icon-btn" data-pr-cancel aria-label="Fechar">${ICONS.close}</button></div>
        <p class="pr-sub">Copia suas categorias, pessoas, motivos e o histórico de oração. Nada muda no Elo, e importar de novo não duplica.</p>
        <label class="rp-field"><span>E-mail do Elo</span><input type="email" name="email" autocomplete="off" required></label>
        <label class="rp-field"><span>Senha do Elo</span><input type="password" name="password" autocomplete="off" required><small class="rp-field-hint">Usada só agora para ler as orações. O Téleios não guarda a senha.</small></label>
        <p class="rp-modal-error" role="alert" hidden></p>
        <button type="submit" class="rp-primary-btn">Buscar minhas orações</button>
        <div class="pr-or"><span>ou</span></div>
        <label class="rp-secondary-btn pr-file">Escolher arquivo exportado do Elo<input type="file" accept=".json,application/json"></label>
        <small class="rp-field-hint">No Elo, abra Configurações, Exportar dados, JSON. Só as orações são lidas do arquivo.</small>
      </form>`);
    const form = dialog.querySelector('form'), submit = form.querySelector('[type="submit"]'), file = form.querySelector('[type="file"]');
    const load = async read => {
      dialog.showError('');
      submit.disabled = file.disabled = true;
      submit.textContent = 'Buscando…';
      try {
        const data = await read();
        // A janela pode ter sido fechada durante a busca.
        if (dialog.open) review(data);
      } catch (error) { dialog.showError(error.message); } finally {
        submit.disabled = file.disabled = false;
        submit.textContent = 'Buscar minhas orações';
        file.value = '';
      }
    };
    form.addEventListener('submit', event => {
      event.preventDefault();
      const email = form.elements.email.value.trim(), password = form.elements.password.value;
      if (!email || !password) return dialog.showError('Preencha o e-mail e a senha do Elo.');
      void load(() => fetchFromElo(email, password));
    });
    file.addEventListener('change', () => { const chosen = file.files[0]; if (chosen) void load(async () => readEloFile(await chosen.text())); });

    function review(data) {
      const reasons = data.items.filter(item => item.kind === 'reason'), events = Object.values(data.history).flat().length;
      if (!data.items.length && !data.categories.length) throw new Error('Não há orações nessa conta do Elo.');
      form.elements.password.value = '';
      confirmDialog({
        title: 'Trazer estas orações?', destructive: false, confirmLabel: 'Importar',
        message: `${plural(data.categories.length, 'categoria', 'categorias')}, ${plural(data.items.length - reasons.length, 'pessoa', 'pessoas')}, ${plural(reasons.length, 'motivo', 'motivos')} (${plural(reasons.filter(isResolved).length, 'respondido', 'respondidos')}) e ${plural(events, 'registro', 'registros')} de histórico.`,
        onConfirm: () => {
          try {
            const { added, updated } = store.merge(data);
            dialog.close();
            tab = 'list'; category = 'all'; query = ''; starredOnly = false;
            render();
            showToast(added || updated ? `Importação concluída: ${plural(added, 'item novo', 'itens novos')}${updated ? ` e ${plural(updated, 'atualizado', 'atualizados')}` : ''}.` : 'Tudo já estava no Téleios.');
          } catch (error) { dialog.showError(error.message); }
        }
      });
    }
  }

  function open() {
    ensureScreen();
    screen.hidden = false;
    document.body.classList.add('prayer-open');
    render();
    syncNav('prayer');
  }

  function close() {
    if (!screen || screen.hidden) return;
    focusMode = false;
    adding = null;
    releaseWake();
    screen.classList.remove('is-focus');
    screen.hidden = true;
    document.body.classList.remove('prayer-open');
    syncNav();
  }

  function openItem(id) {
    const item = store.items().find(entry => entry.id === id);
    if (!item) return;
    setTab(isResolved(item) ? 'answered' : 'list');
    openItemDialog(item);
  }

  function searchEntries() {
    const items = store.items(), names = new Map([...items.map(item => [item.id, item.title]), ...store.categories().map(entry => [entry.id, entry.name])]);
    return items.map(item => ({ id: item.id, title: item.title, detail: [names.get(item.personId), names.get(item.categoryId), isResolved(item) ? 'Respondida' : ''].filter(Boolean).join(' · ') }));
  }

  function getSummaryStats() {
    if (!store.items().length) return { meta: 'Comece sua lista' };
    const { done, total } = progressOf(store.today({ peek: true }));
    return { meta: total ? `${done} de ${total} orados hoje` : 'Ciclo completo' };
  }

  return { open, close, render, openItem, openNewReason, searchEntries, getSummaryStats };
}
