// Tela de oração: sessão do dia, pessoas e motivos, respostas e histórico.
import { createPrayerStore, progressOf, prayables, activeMotives, isInboxGroup, isMandatory, isResolved, daysUntil, dayKey } from './prayer.js';
import { isSharedId } from './cloud-codec.js';
import { mergeText } from './share-merge.js';
import { readEloFile, fetchFromElo } from './prayer-elo.js';

const svg = (body, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
// Mãos em oração: uma metade desenhada e a outra espelhada.
const PRAYER_HALF = '<path d="M12 4c-.4-1.6-2.5-1.5-2.8.2L8 11l-2 3.7M12 18c-.5 1-1.4 1.5-2.6 1.6"/><path d="M2.8 15.2 6 14.7l3.4 4.9-2.3 1.9c-2.2-1.4-3.6-3.5-4.3-6.3ZM6 5.6 4.4 4.7M5.3 8.9l-1.8-.3"/>';
export const PRAYER_ICON = `<path d="M12 4v14"/>${PRAYER_HALF}<g transform="matrix(-1 0 0 1 24 0)">${PRAYER_HALF}</g>`;
const ICONS = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 13),
  more: svg('<circle cx="5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="19" cy="12" r="1.2" fill="currentColor"/>'),
  list: svg('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'),
  person: svg('<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
  tag: svg('<path d="M4 4h8l8 8-8 8-8-8Z"/><path d="M8.5 8.5h.01"/>'),
  download: svg('<path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14"/>'),
  trash: svg('<path d="M5 7h14M9 7V4h6v3m-8 0 1 13h8l1-13"/>'),
  star: svg('<path d="m12 4 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8Z"/>'),
  prayed: svg(PRAYER_ICON),
  answered: svg('<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.3 2.4 2.4 4.6-5"/>'),
  reopen: svg('<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5"/><path d="M4 4v4.5h4.5"/>'),
  swap: svg('<path d="M4 8h14l-3-3M20 16H6l3 3"/>'),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>', 14),
  edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/>', 14),
  prayer: svg(PRAYER_ICON, 28),
  share: svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 19a6 6 0 0 1 12 0"/><path d="M18 8v6m-3-3h6"/>'),
  prev: svg('<path d="m15 18-6-6 6-6"/>'),
  next: svg('<path d="m9 18 6-6-6-6"/>')
};
const SIZES = [1, 3, 5, 7, 10, 15, 20, 30, 50];
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const formatDay = (day, options = { dateStyle: 'medium' }) => new Intl.DateTimeFormat('pt-BR', options).format(new Date(`${day}T12:00:00`));

export function createPrayerController({ escapeHtml, attachHeader, confirmDialog, promptDialog, showToast, syncNav, isReadOnly = () => false, share = null }) {
  const store = createPrayerStore();
  let screen = null, tab = 'today', query = '', category = 'all';
  let month = dayKey().slice(0, 7), selectedDay = dayKey(), adding = null, focusMode = false, wakeLock = null, renderedDay = '';
  let guide = [], step = 0, menu = null, stale = false, expanded = new Set(), seen = { byItem: new Map(), streak: 0 };
  const todayGroups = () => store.today({ peek: isReadOnly() });
  const esc = value => escapeHtml(String(value ?? ''));

  // O que veio de outra pessoa: quem só pode ver marca as próprias orações, mas não muda o motivo.
  const parentsOf = item => isSharedId(item.id) ? [item.categoryId, item.personId].filter(Boolean) : [item.categoryId && `c:${item.categoryId}`, item.personId && `i:${item.personId}`].filter(Boolean);
  const shareId = (id, kind) => isSharedId(id) ? id : `${kind === 'category' ? 'c' : 'i'}:${id}`;
  const ownerOf = id => isSharedId(id) ? id.split('~')[1] : '';
  const isOrphan = id => /^s~[^~]+~c:$/.test(id);
  const canEdit = item => !item?.id || !share || share.canEdit('prayer', item.id, parentsOf(item));
  const canAdd = category => !isOrphan(category.id) && canEdit(category);
  const badge = (item, kind = 'item') => share && !isOrphan(item.id) ? share.badge('prayer', shareId(item.id, kind), isSharedId(item.id) ? parentsOf(item) : []) : '';
  const listedUnderOwner = item => tab === 'list' && isSharedId(item.categoryId) && !isOrphan(item.categoryId);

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
    screen.addEventListener('input', event => {
      if (!event.target.matches('[data-pr-search]')) return;
      query = event.target.value;
      screen.querySelector('[data-pr-list]').innerHTML = listMarkup();
      markLongNotes();
    });
    screen.addEventListener('keydown', event => {
      if (menu) {
        const buttons = [...menu.element.querySelectorAll('button')], at = buttons.indexOf(document.activeElement);
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(true); }
        else if (event.key === 'Tab') closeMenu(true);
        else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); buttons.at((at + (event.key === 'ArrowDown' ? 1 : -1)) % buttons.length).focus(); }
        return;
      }
      if (focusMode && ['ArrowRight', 'ArrowLeft'].includes(event.key)) { moveGuide(event.key === 'ArrowRight' ? 1 : -1); return; }
      if (event.key !== 'Escape') return;
      if (adding) { adding = null; render(); } else if (focusMode) setFocus(false);
    });
    screen.addEventListener('scroll', () => closeMenu(), { passive: true });
    window.addEventListener('resize', () => { closeMenu(); if (!screen.hidden) markLongNotes(); });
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
    stale = false;
    closeMenu();
    seen = store.insights();
    main.innerHTML = focusMode ? guideMarkup() : `${headMarkup()}${{ today: todayMarkup, list: listTabMarkup, answered: answeredMarkup, history: historyMarkup }[tab]()}`;
    screen.classList.toggle('is-focus', focusMode);
    markLongNotes();
    screen.scrollTop = top;
    if (focused) main.querySelector(`[data-pr-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  // "Ver mais" só aparece onde a anotação foi mesmo cortada, o que depende da largura do cartão.
  function markLongNotes() {
    const notes = [...screen.querySelectorAll('.pr-notes')], long = notes.map(note => expanded.has(note.dataset.id) || note.scrollHeight > note.clientHeight + 1);
    notes.forEach((note, index) => { note.nextElementSibling.hidden = !long[index]; });
  }

  // Mudança vinda de outra pessoa: mantém o que está sendo digitado e não fecha um menu aberto.
  function refresh() {
    if (!screen || screen.hidden) return;
    if (menu) { stale = true; return; }
    const active = document.activeElement, selector = !screen.contains(active) ? '' : active.matches('[data-pr-search]') ? '[data-pr-search]' : active.matches('.pr-inline-add input') ? '.pr-inline-add input' : '';
    const text = screen.querySelector('.pr-inline-add input')?.value, caret = active?.selectionStart;
    render();
    const input = screen.querySelector('.pr-inline-add input'), next = selector && screen.querySelector(selector);
    if (input && text) input.value = text;
    if (next) { next.focus({ preventScroll: true }); next.setSelectionRange(caret, caret); }
  }

  const allPrayed = () => store.groups().filter(group => !isInboxGroup(group));
  const plainButton = (action, label, extra = '') => `<button type="button" class="rp-secondary-btn" data-pr="${action}"${extra}>${label}</button>`;
  const menuButton = (kind, id, label) => `<button type="button" class="pr-icon" data-pr="menu" data-menu="${kind}" data-id="${esc(id)}" data-pr-key="menu-${kind}-${esc(id)}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(label)}" title="Mais opções">${ICONS.more}</button>`;

  function headMarkup() {
    const items = store.items(), open = items.filter(item => item.kind === 'reason' && !isResolved(item)).length;
    const tabs = [['today', 'Hoje'], ['list', 'Motivos', open], ['answered', 'Respondidas', items.filter(isResolved).length], ['history', 'Histórico']];
    return `
      <div class="rp-head-row pr-head">
        <div><h1 id="prayer-title">Oração</h1><p class="pr-sub">${tab === 'today' ? esc(formatDay(dayKey(), { weekday: 'long', day: 'numeric', month: 'long' })) : `${plural(items.filter(item => item.kind === 'person').length, 'pessoa', 'pessoas')} · ${plural(open, 'motivo em oração', 'motivos em oração')}`}</p></div>
        <div class="rp-head-actions">
          ${menuButton('head', '', 'Mais opções de oração')}
          <button type="button" class="rp-primary-btn" data-pr="new-reason">${ICONS.plus} <span><span class="label-extra">Novo </span><span class="label-main">motivo</span></span></button>
        </div>
      </div>
      <div class="rp-filter-tabs pr-tabs" role="group" aria-label="Visualização">
        ${tabs.map(([id, label, count]) => `<button type="button" class="rp-filter-tab${tab === id ? ' is-active' : ''}" aria-pressed="${tab === id}" data-pr="tab" data-id="${id}" data-pr-key="tab-${id}">${label}${count ? ` <span>${count}</span>` : ''}</button>`).join('')}
      </div>`;
  }

  const emptyMarkup = (title, text, action = '') => `<div class="rp-empty-state"><span class="rp-empty-icon">${ICONS.prayer}</span><h2>${title}</h2><p>${text}</p>${action}</div>`;
  const firstUseMarkup = () => emptyMarkup('Comece sua lista de oração', 'Traga as pessoas e os motivos que você já tem no Elo ou escreva o primeiro motivo aqui.', `<div class="pr-empty-actions"><button type="button" class="rp-primary-btn" data-pr="import">Importar do Elo</button>${plainButton('new-reason', 'Escrever um motivo')}</div>`);

  function dueMarkup(item) {
    const days = daysUntil(item.dueDate);
    if (days === null || isResolved(item)) return '';
    const label = days === 0 ? 'Prazo hoje' : days === 1 ? 'Prazo amanhã' : days < 0 ? `Prazo era ${formatDay(item.dueDate)}` : `Até ${formatDay(item.dueDate)}`;
    return `<span class="pr-chip${days === 0 || days === 1 ? ' is-soon' : ''}">${esc(label)}</span>`;
  }
  const categoryMarkup = id => { const entry = store.categories().find(item => item.id === id); return entry ? `<span class="pr-category" data-color="${entry.color}">${esc(entry.name)}</span>` : ''; };
  function lastPrayed(item) {
    const last = seen.byItem.get(item.id)?.last, days = last ? -daysUntil(last) : 0;
    return days > 0 ? `Orado ${days === 1 ? 'ontem' : `há ${days} dias`}` : '';
  }
  // Na lista, o círculo é da resposta; a oração do ciclo aparece em texto.
  const prayedText = item => seen.byItem.get(item.id)?.last === dayKey() ? 'Orado hoje' : lastPrayed(item) || (item.cycleDone ? 'Orado neste ciclo' : '');

  const checkMarkup = item => `<button type="button" class="pr-check${item.cycleDone ? ' is-done' : ''}" data-pr="pray" data-id="${esc(item.id)}" data-pr-key="pray-${esc(item.id)}" aria-pressed="${Boolean(item.cycleDone)}" aria-label="Orei por ${esc(item.title)}" title="${item.cycleDone ? 'Desmarcar oração' : 'Marcar como orado'}">${ICONS.check}</button>`;
  const answerCheckMarkup = item => canEdit(item) ? `<button type="button" class="pr-check is-answer" data-pr="answered-now" data-id="${esc(item.id)}" data-pr-key="answer-${esc(item.id)}" aria-label="Marcar como respondida: ${esc(item.title)}" title="Marcar como respondida">${ICONS.check}</button>` : '<span class="pr-check-space"></span>';
  function notesMarkup(item) {
    if (!item.notes) return '';
    // Fechada, as linhas em branco não ocupam o pouco espaço que há.
    const open = expanded.has(item.id);
    return `<p class="pr-notes${open ? ' is-open' : ''}" data-id="${esc(item.id)}">${esc(open ? item.notes : item.notes.trim().replace(/\n\s*\n/g, '\n'))}</p><button type="button" class="rp-link-btn pr-more" data-pr="more" data-id="${esc(item.id)}" data-pr-key="more-${esc(item.id)}" aria-expanded="${open}" aria-label="${open ? 'Ver menos' : 'Ver mais'} das anotações de ${esc(item.title)}" hidden>${open ? 'Ver menos' : 'Ver mais'}</button>`;
  }
  const titleMarkup = item => `${item.emoji ? `<span aria-hidden="true">${esc(item.emoji)}</span> ` : ''}${esc(item.title)}`;

  function reasonMarkup(item, { categoryId = '', swapId = '', list = false } = {}) {
    const from = !item.personId && !listedUnderOwner(item) || !isSharedId(item.id) ? badge(item) : '', when = list ? prayedText(item) : '';
    const meta = `${categoryMarkup(categoryId)}${from}${dueMarkup(item)}${when ? `<span class="pr-when">${when}</span>` : ''}`;
    return `<div class="pr-reason${!list && item.cycleDone ? ' is-prayed' : ''}">
      ${list ? answerCheckMarkup(item) : checkMarkup(item)}
      <div class="pr-reason-main">
        <button type="button" class="pr-reason-body" data-pr="edit" data-id="${esc(item.id)}" aria-label="${canEdit(item) ? 'Editar' : 'Ver'} motivo: ${esc(item.title)}"><span class="pr-reason-title">${titleMarkup(item)}${item.starred ? `<span class="pr-daily" role="img" aria-label="Todos os dias" title="Todos os dias">${ICONS.star}</span>` : ''}</span></button>
        ${notesMarkup(item)}
        ${meta ? `<div class="pr-meta">${meta}</div>` : ''}
      </div>
      ${menuButton(swapId ? 'reason-today' : list ? 'reason-list' : 'reason', item.id, `Opções de ${item.title}`)}
    </div>`;
  }

  function personMarkup(group, { daily = false, motives = activeMotives(group), list = false } = {}) {
    return `<article class="pr-card">
      <header class="pr-person">
        ${daily && !motives.length ? checkMarkup(group.person) : ''}
        <button type="button" class="pr-person-name" data-pr="edit" data-id="${esc(group.id)}" aria-label="${canEdit(group.person) ? 'Editar' : 'Ver'} pessoa: ${esc(group.title)}"><strong>${esc(group.title)}</strong>${daily ? categoryMarkup(group.categoryId) : ''}${listedUnderOwner(group) ? '' : badge(group.person)}</button>
        ${canEdit(group.person) ? `<button type="button" class="pr-icon" data-pr="add" data-id="${esc(group.id)}" data-pr-key="add-${esc(group.id)}" aria-label="Adicionar motivo para: ${esc(group.title)}" title="Adicionar motivo">${ICONS.plus}</button>` : ''}
        ${menuButton(daily && !isMandatory(group) ? 'person-today' : 'person', group.id, `Opções de ${group.title}`)}
      </header>
      ${group.person.notes ? `<div class="pr-person-notes">${notesMarkup(group.person)}</div>` : ''}
      ${motives.map(item => reasonMarkup(item, { list })).join('')}
      ${adding === group.id ? `<form class="pr-inline-add" data-pr-form="add" data-id="${esc(group.id)}"><input name="title" maxlength="300" autocomplete="off" aria-label="Novo motivo para ${esc(group.title)}" placeholder="Pelo que vamos orar?" required><button type="submit" class="rp-primary-btn rp-btn-sm">Adicionar</button><button type="button" class="pr-icon" data-pr="cancel-add" aria-label="Cancelar">${ICONS.close}</button></form>` : ''}
    </article>`;
  }

  const inboxNotice = () => {
    const count = store.groups().filter(group => isInboxGroup(group) && activeMotives(group).length).length;
    return count ? `<div class="pr-notice"><span>${plural(count, 'motivo sem categoria ficou', 'motivos sem categoria ficaram')} fora do sorteio diário.</span><button type="button" class="rp-link-btn" data-pr="organize">Organizar</button></div>` : '';
  };
  const streakText = () => seen.streak > 1 ? `${seen.streak} dias seguidos` : '';

  function todayMarkup() {
    if (!store.items().length) return firstUseMarkup();
    const groups = todayGroups();
    if (!groups.length) {
      return inboxNotice() + (allPrayed().some(group => prayables(group).length)
        ? emptyMarkup('Você orou por todos', 'Todas as pessoas e motivos deste ciclo já foram lembrados.', '<button type="button" class="rp-primary-btn" data-pr="reset">Começar novo ciclo</button>')
        : emptyMarkup('Nada para orar hoje', 'Adicione um motivo a uma categoria ou pessoa para ele entrar no sorteio diário.', '<button type="button" class="rp-primary-btn" data-pr="new-reason">Novo motivo</button>'));
    }
    const { done, total } = progressOf(groups), cycle = progressOf(allPrayed()), left = total - done;
    const detail = [left ? `${left === 1 ? 'Falta' : 'Faltam'} ${left}` : 'Oração de hoje completa', streakText()].filter(Boolean).join(' · ');
    return `
      <section class="pr-today" aria-label="Oração de hoje">
        <svg class="pr-ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5" pathLength="100"/><circle class="pr-ring-value" cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="${total ? done / total * 100 : 0} 100"/></svg>
        <div class="pr-today-text"><strong>${done} de ${total} orados</strong><span role="status">${detail}</span></div>
        ${left ? `<button type="button" class="rp-primary-btn" data-pr="focus" data-pr-key="focus">${done ? 'Continuar' : 'Orar agora'}</button>` : `<span class="pr-today-done">${ICONS.check}</span>`}
      </section>
      ${inboxNotice()}
      <div class="pr-grid">${groups.map(group => group.person ? personMarkup(group, { daily: true }) : `<article class="pr-card">${reasonMarkup(group.motives[0], { categoryId: group.categoryId, swapId: isMandatory(group) ? '' : group.id })}</article>`).join('')}</div>
      <div class="pr-session-end">
        ${left ? plainButton('finish', 'Marcar todos como orados') : ''}
        <span class="pr-cycle">Neste ciclo, ${cycle.done} de ${cycle.total} já foram lembrados.</span>
      </div>`;
  }

  // Um passo por pessoa ou motivo, com a tela livre de todo o resto.
  function guideMarkup() {
    const groups = guide.map(id => store.groups().find(group => group.id === id)).filter(group => group && prayables(group).length);
    step = Math.min(step, groups.length);
    const group = groups[step], pending = groups.filter(entry => prayables(entry).some(item => !item.cycleDone));
    const bar = `<div class="pr-guide-top"><button type="button" class="pr-icon" data-pr="focus" data-pr-back aria-label="Sair da oração guiada" title="Sair">${ICONS.close}</button>
      <div class="pr-steps" role="img" aria-label="${group ? `Passo ${step + 1} de ${groups.length}` : 'Fim'}">${groups.map((entry, index) => `<i class="${index === step ? 'is-current' : ''}${prayables(entry).every(item => item.cycleDone) ? ' is-done' : ''}"></i>`).join('')}</div>
      <span class="pr-step-count">${group ? `${step + 1}/${groups.length}` : ''}</span></div>`;
    if (!group) return `<div class="pr-guide">${bar}<div class="pr-guide-body is-end"><span class="rp-empty-icon">${ICONS.prayer}</span><h1 id="prayer-title" tabindex="-1">${pending.length ? 'Você chegou ao fim' : 'Oração de hoje completa'}</h1><p>${pending.length ? `${pending.length === 1 ? 'Ficou 1 sem marcar' : `Ficaram ${pending.length} sem marcar`}.` : streakText() || 'Que Deus responda conforme a vontade dele.'}</p></div>
      <div class="pr-guide-actions">${pending.length ? plainButton('guide-pending', 'Ver os que faltam') : ''}<button type="button" class="rp-primary-btn" data-pr="focus" data-pr-key="guide-main">Concluir</button></div></div>`;
    const motives = activeMotives(group), single = !group.person, main = single ? motives[0] : group.person, targets = prayables(group), done = targets.every(item => item.cycleDone);
    return `<div class="pr-guide">${bar}
      <div class="pr-guide-body">
        ${categoryMarkup(group.categoryId)}
        <h1 id="prayer-title" tabindex="-1">${titleMarkup(main)}</h1>
        ${main.notes ? `<p class="pr-guide-notes">${esc(main.notes)}</p>` : ''}
        ${single ? `<p class="pr-meta">${dueMarkup(main)}${lastPrayed(main) ? `<span class="pr-when">${lastPrayed(main)}</span>` : ''}</p>` : motives.length ? `<ul>${motives.map(item => `<li class="${item.cycleDone ? 'is-prayed' : ''}">${checkMarkup(item)}<div><span class="pr-guide-title">${titleMarkup(item)}</span>${item.notes ? `<p class="pr-guide-notes">${esc(item.notes)}</p>` : ''}${dueMarkup(item)}</div></li>`).join('')}</ul>` : ''}
      </div>
      <div class="pr-guide-actions">
        <button type="button" class="rp-secondary-btn" data-pr="guide-prev" data-pr-key="guide-prev"${step ? '' : ' disabled'}>Voltar</button>
        <button type="button" class="rp-primary-btn" data-pr="guide-pray" data-id="${esc(group.id)}" data-pr-key="guide-main">${done ? 'Próximo' : `${ICONS.check} Orei`}</button>
        <button type="button" class="rp-secondary-btn" data-pr="guide-next" data-pr-key="guide-next"${done ? ' disabled' : ''}>Pular</button>
      </div></div>`;
  }

  const matchesFilter = item => category === 'all' || (category === 'starred' ? item.starred : (item.categoryId || 'none') === category);
  function listTabMarkup() {
    if (!store.items().length && !store.categories().length) return firstUseMarkup();
    const categories = store.categories(), open = store.items().filter(item => item.kind === 'reason' && !isResolved(item)), known = new Set(categories.map(item => item.id));
    if (!['all', 'none', 'starred'].includes(category) && !known.has(category)) category = 'all';
    const count = test => open.filter(test).length, loose = count(item => !known.has(item.categoryId)), starred = count(item => item.starred);
    const chips = [['all', 'Todos', open.length], ...(starred || category === 'starred' ? [['starred', 'Todos os dias', starred]] : []), ...categories.map(item => [item.id, item.name, count(entry => entry.categoryId === item.id), item.color]), ...(loose || category === 'none' ? [['none', 'Sem categoria', loose]] : [])];
    return `
      <div class="pr-toolbar">
        <input type="search" class="rp-search-input" data-pr-search aria-label="Buscar pessoa ou motivo" placeholder="Buscar pessoa ou motivo" value="${esc(query)}">
        <div class="pr-toolbar-end">${plainButton('new-person', 'Nova pessoa')}${plainButton('new-category', 'Nova categoria')}</div>
      </div>
      <div class="pr-chips" role="group" aria-label="Filtrar motivos">${chips.map(([id, label, total, color]) => `<button type="button" class="pr-filter" aria-pressed="${category === id}" data-pr="filter" data-id="${esc(id)}" data-pr-key="filter-${esc(id)}"${color === undefined ? '' : ` data-color="${color}"`}>${id === 'starred' ? ICONS.star : ''}${esc(label)} <span>${total}</span></button>`).join('')}</div>
      <div class="pr-list" data-pr-list>${listMarkup()}</div>`;
  }

  function listMarkup() {
    const words = fold(query).split(/\s+/).filter(Boolean), term = words.length;
    const hit = (...texts) => { const all = fold(texts.join(' ')); return words.every(word => all.includes(word)); };
    const groups = store.groups(), sections = [...store.categories(), { id: '', name: 'Sem categoria' }].map(section => {
      const people = [], singles = [];
      if (!['all', 'starred'].includes(category) && category !== (section.id || 'none')) return '';
      for (const group of groups.filter(entry => entry.categoryId === section.id)) {
        const personHit = group.person && hit(group.title, group.person.notes, section.name);
        const motives = activeMotives(group).filter(item => (category !== 'starred' || item.starred) && (personHit || hit(group.title, item.title, item.notes, group.person ? '' : section.name)));
        if (!group.person) singles.push(...motives);
        else if (motives.length || (personHit && category !== 'starred')) people.push(personMarkup(group, { motives, list: true }));
      }
      const total = people.length + singles.length;
      if (!total && (!section.id || term || category === 'starred')) return '';
      const cards = `${people.join('')}${singles.length ? `<article class="pr-card pr-loose">${people.length ? '<header class="pr-person pr-others"><strong>Outros motivos</strong></header>' : ''}<div class="pr-loose-list">${singles.map(item => reasonMarkup(item, { list: true })).join('')}</div></article>` : ''}`;
      return `<section class="pr-section"><div class="pr-section-head"${section.id ? ` data-color="${section.color}"` : ''}><h2>${esc(section.name)}</h2>${section.id ? badge(section, 'category') : ''}${section.id && !isOrphan(section.id) ? menuButton('category', section.id, `Opções da categoria ${section.name}`) : ''}</div>${total ? `<div class="pr-grid">${cards}</div>` : `<div class="rp-empty-inline"><p>Nenhum motivo nesta categoria. ${canAdd(section) ? `<button type="button" class="rp-link-btn" data-pr="new-reason" data-id="${esc(section.id)}">Adicionar</button>` : ''}</p></div>`}</section>`;
    }).join('');
    return sections || '<div class="rp-empty-inline"><p>Nada encontrado com esses filtros.</p></div>';
  }

  function answeredMarkup() {
    const items = store.items(), people = new Map(items.map(item => [item.id, item.title])), months = new Map();
    const answered = items.filter(item => item.kind === 'reason' && isResolved(item)).sort((a, b) => b.resolvedAt.localeCompare(a.resolvedAt));
    if (!answered.length) return emptyMarkup('As respostas ficam guardadas aqui', 'Quando Deus responder a um motivo, marque-o como respondido e conte o que aconteceu.');
    for (const item of answered) { const key = dayKey(item.resolvedAt).slice(0, 7); months.set(key, [...(months.get(key) || []), item]); }
    const card = item => {
      const count = seen.byItem.get(item.id)?.count || 0;
      return `<article class="pr-card pr-answer"><div><button type="button" class="pr-reason-body" data-pr="edit" data-id="${esc(item.id)}" aria-label="${canEdit(item) ? 'Editar' : 'Ver'} motivo: ${esc(item.title)}"><span class="pr-reason-title">${titleMarkup(item)}</span>${badge(item)}${people.has(item.personId) ? `<span class="pr-when">${esc(people.get(item.personId))}</span>` : ''}</button>${menuButton('answered', item.id, `Opções de ${item.title}`)}</div>
        ${item.answer ? `<p class="pr-answer-text">${esc(item.answer)}</p>` : canEdit(item) ? `<button type="button" class="rp-link-btn" data-pr="answer" data-id="${esc(item.id)}">Contar como foi</button>` : ''}
        <p class="pr-when">Respondida em ${esc(formatDay(dayKey(item.resolvedAt)))}${count ? ` · orado ${plural(count, 'vez', 'vezes')}` : ''}</p></article>`;
    };
    return `<div class="pr-list">${[...months].map(([key, list]) => `<section class="pr-section"><div class="pr-section-head"><h2>${esc(formatDay(`${key}-01`, { month: 'long', year: 'numeric' }))}</h2></div><div class="pr-grid">${list.map(card).join('')}</div></section>`).join('')}</div>`;
  }

  function historyMarkup() {
    const events = (store.history()[month] || []).filter(event => event.d && event.t), byDay = new Map();
    for (const event of events) byDay.set(event.d, [...(byDay.get(event.d) || []), event]);
    const [year, number] = month.split('-').map(Number), first = new Date(year, number - 1, 1), days = new Date(year, number, 0).getDate();
    const prayed = events.filter(event => event.a === 'pray').length, answered = events.length - prayed, most = Math.max(1, ...[...byDay.values()].map(list => list.length));
    const cells = Array.from({ length: days }, (_, index) => {
      const day = `${month}-${String(index + 1).padStart(2, '0')}`, list = byDay.get(day) || [], count = list.length;
      const style = `${index ? '' : `grid-column-start:${first.getDay() + 1};`}${count ? `--heat:${Math.round(14 + count / most * 34)}%` : ''}`;
      return `<button type="button" class="pr-day${count ? ' has-events' : ''}${list.some(event => event.a === 'resolve') ? ' has-answer' : ''}${day === dayKey() ? ' is-today' : ''}" aria-pressed="${day === selectedDay}" data-pr="day" data-id="${day}" data-pr-key="day-${day}" aria-label="${esc(formatDay(day, { day: 'numeric', month: 'long' }))}, ${plural(count, 'registro', 'registros')}"${style ? ` style="${style}"` : ''}>${index + 1}</button>`;
    }).join('');
    const list = byDay.get(selectedDay) || [], byPerson = new Map();
    for (const event of list) byPerson.set(event.p || '', [...(byPerson.get(event.p || '') || []), event]);
    const title = formatDay(`${month}-01`, { month: 'long', year: 'numeric' });
    const stats = [[seen.streak, seen.streak === 1 ? 'dia seguido' : 'dias seguidos'], [byDay.size, byDay.size === 1 ? 'dia no mês' : 'dias no mês'], [prayed, prayed === 1 ? 'oração' : 'orações'], [answered, answered === 1 ? 'resposta' : 'respostas']];
    return `<div class="pr-stats">${stats.map(([value, label]) => `<div><strong>${value}</strong><span>${label}</span></div>`).join('')}</div>
      <div class="pr-history">
      <section class="pr-card pr-calendar" aria-label="Calendário de oração">
        <div class="pr-calendar-head"><button type="button" class="pr-icon" data-pr="month" data-id="-1" data-pr-key="month-prev" aria-label="Mês anterior">${ICONS.prev}</button><strong aria-live="polite">${esc(title)}</strong><button type="button" class="pr-icon" data-pr="month" data-id="1" data-pr-key="month-next" aria-label="Próximo mês">${ICONS.next}</button></div>
        <div class="pr-calendar-grid">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(name => `<small aria-hidden="true">${name}</small>`).join('')}${cells}</div>
      </section>
      <section class="pr-day-list"><h2>${selectedDay.startsWith(month) ? esc(formatDay(selectedDay, { weekday: 'long', day: 'numeric', month: 'long' })) : 'Escolha um dia'}</h2>
        ${list.length ? [...byPerson].map(([person, entries]) => `${person ? `<h3>${esc(person)}</h3>` : byPerson.size > 1 ? '<h3>Outros motivos</h3>' : ''}<ul>${entries.map(event => `<li><span class="pr-event${event.a === 'resolve' ? ' is-answered' : ''}">${event.a === 'resolve' ? ICONS.answered : ICONS.check}</span><span>${esc(event.t)}${event.a === 'resolve' ? ' <span class="pr-chip is-answered">Respondida</span>' : ''}</span></li>`).join('')}</ul>`).join('') : '<p class="pr-sub">Nenhum registro neste dia.</p>'}
      </section></div>`;
  }

  // Menus: as ações menos usadas saem da linha e ganham nome.
  function menuItems(kind, id) {
    const item = store.items().find(entry => entry.id === id), received = isSharedId(id), locked = Boolean(item) && !canEdit(item);
    const edit = locked ? ['edit', 'Ver detalhes', ICONS.list] : ['edit', 'Editar', ICONS.edit], swap = ['swap', 'Trocar por outro hoje', ICONS.swap];
    // Só o dono exclui; quem recebeu pode sair do compartilhamento.
    const last = [...(share ? [[kind === 'category' ? 'share-category' : 'share', share.label(id), ICONS.share]] : []), ...(received ? [] : [[kind === 'category' ? 'delete-category' : 'delete-item', 'Excluir', ICONS.trash, true]])];
    if (kind === 'head') return [
      ...(tab === 'today' && store.items().length ? [['size', `Quantidade por dia: ${store.sessionSize()}`, ICONS.list], ['shuffle', 'Sortear outros para hoje', ICONS.swap], ['reset', 'Começar novo ciclo', ICONS.reopen]] : []),
      ['new-person', 'Nova pessoa', ICONS.person], ['new-category', 'Nova categoria', ICONS.tag], ['import', 'Importar do Elo', ICONS.download], ...(share ? [['share-all', 'Compartilhar tudo', ICONS.share]] : [])
    ];
    if (kind === 'category') return [...(canAdd({ id }) ? [['new-reason', 'Novo motivo aqui', ICONS.plus], ['edit-category', 'Renomear', ICONS.edit]] : []), ...last];
    if (kind.startsWith('person')) return [...(locked ? [] : [['add', 'Adicionar motivo', ICONS.plus]]), edit, ...(kind === 'person-today' ? [swap] : []), ...last];
    if (kind === 'answered') return [...(locked ? [edit] : [['answer', item?.answer ? 'Editar a resposta' : 'Contar como foi', ICONS.edit], ['reopen', 'Voltar a orar', ICONS.reopen]]), ...last];
    return [...(kind === 'reason-list' ? [['pray', item?.cycleDone ? 'Desmarcar oração' : 'Marcar como orado', ICONS.prayed]] : []), ...(locked ? [] : [['resolve', kind === 'reason-list' ? 'Responder e contar como foi' : 'Marcar como respondida', ICONS.answered]]), ['star', item?.starred ? 'Não orar todos os dias' : 'Orar todos os dias', ICONS.star], edit, ...(kind === 'reason-today' ? [swap] : []), ...last];
  }
  function closeMenu(restore = false) {
    if (!menu) return;
    menu.anchor.setAttribute('aria-expanded', 'false');
    menu.element.remove();
    if (restore) menu.anchor.focus({ preventScroll: true });
    menu = null;
    if (stale) { stale = false; queueMicrotask(render); }
  }
  function openMenu(anchor) {
    const same = menu?.anchor === anchor;
    closeMenu();
    if (same) return;
    const { menu: kind, id } = anchor.dataset, element = document.createElement('div');
    element.className = 'pr-menu';
    element.setAttribute('role', 'menu');
    element.innerHTML = menuItems(kind, id).map(([action, label, icon, danger]) => `<button type="button" role="menuitem"${danger ? ' class="is-danger"' : ''} data-pr="${action}" data-id="${esc(id)}">${icon}<span>${esc(label)}</span></button>`).join('');
    screen.append(element);
    const box = anchor.getBoundingClientRect(), { offsetWidth: width, offsetHeight: height } = element;
    element.style.left = `${Math.max(8, Math.min(box.right - width, innerWidth - width - 8))}px`;
    element.style.top = `${box.bottom + 4 + height > innerHeight - 8 ? Math.max(8, box.top - height - 4) : box.bottom + 4}px`;
    anchor.setAttribute('aria-expanded', 'true');
    menu = { anchor, element };
    element.querySelector('button')?.focus({ preventScroll: true });
  }

  async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request('screen'); if (!focusMode) releaseWake(); } catch { /* A tela pode apagar normalmente. */ } }
  function releaseWake() { wakeLock?.release?.().catch(() => {}); wakeLock = null; }
  function setFocus(active) {
    focusMode = active;
    if (active) {
      const groups = todayGroups();
      guide = groups.map(group => group.id);
      step = Math.max(0, groups.findIndex(group => prayables(group).some(item => !item.cycleDone)));
      void keepAwake();
    } else releaseWake();
    render();
    screen.scrollTop = 0;
    (screen.querySelector(active ? '#prayer-title' : '[data-pr-key="focus"]'))?.focus({ preventScroll: true });
  }
  function moveGuide(delta) {
    step = Math.min(guide.length, Math.max(0, step + delta));
    render();
    screen.scrollTop = 0;
    screen.querySelector('#prayer-title')?.focus({ preventScroll: true });
  }

  function setTab(id) { tab = id; adding = null; if (id === 'history') { month = dayKey().slice(0, 7); selectedDay = dayKey(); } render(); screen.scrollTop = 0; }

  function onClick(event) {
    const button = event.target.closest('[data-pr]');
    if (!button) { closeMenu(); return; }
    if (button.dataset.pr === 'menu') { openMenu(button); return; }
    closeMenu();
    const { pr: action, id } = button.dataset, item = store.items().find(entry => entry.id === id);
    const actions = {
      tab: () => setTab(id),
      pray: () => mutate(() => store.apply([id], item?.cycleDone ? 'unpray' : 'pray')),
      star: () => mutate(() => store.apply([id], 'star')),
      resolve: () => item && openAnswerDialog(item),
      'answered-now': () => item && mutate(() => store.apply([id], 'resolve')) && answeredToast(id),
      more: () => { if (!expanded.delete(id)) expanded.add(id); render(); },
      answer: () => item && openAnswerDialog(item),
      'delete-item': () => item && confirmDelete(item),
      share: () => item && share.open({ kind: 'prayer', id: shareId(id), title: item.title, parents: parentsOf(item) }),
      'share-category': () => share.open({ kind: 'prayer', id: shareId(id, 'category'), title: store.categories().find(entry => entry.id === id)?.name }),
      'share-all': () => share.open({ kind: 'prayer' }),
      size: openSizeDialog,
      filter: () => { category = id; render(); },
      'guide-prev': () => moveGuide(-1),
      'guide-next': () => moveGuide(1),
      'guide-pending': () => { step = Math.max(0, guide.findIndex(entry => { const group = store.groups().find(other => other.id === entry); return group && prayables(group).some(target => !target.cycleDone); })); moveGuide(0); },
      'guide-pray': () => {
        const ids = prayables(store.groups().find(group => group.id === id)).filter(entry => !entry.cycleDone).map(entry => entry.id);
        if (!ids.length || mutate(() => store.apply(ids, 'pray'))) moveGuide(1);
      },
      reopen: () => mutate(() => store.apply([id], 'reopen'), 'O motivo voltou para a lista.'),
      edit: () => item && openItemDialog(item),
      add: () => { adding = id; render(); screen.querySelector('.pr-inline-add input')?.focus(); },
      'cancel-add': () => { adding = null; render(); },
      swap: () => mutate(() => { if (!store.swap(id)) throw new Error('Não há outra pessoa ou motivo pendente para trocar.'); }),
      shuffle: () => mutate(() => store.reshuffle()),
      finish: () => { const ids = store.today().flatMap(prayables).filter(entry => !entry.cycleDone).map(entry => entry.id); if (mutate(() => store.apply(ids, 'pray'))) showToast('Oração de hoje registrada.', { actionLabel: 'Desfazer', onAction: () => mutate(() => store.apply(ids, 'unpray')) }); },
      reset: () => confirmDialog({ title: 'Começar um novo ciclo?', message: 'Tudo o que foi orado volta a ficar pendente. As respostas e o histórico continuam guardados.', confirmLabel: 'Começar', destructive: false, onConfirm: () => mutate(() => store.resetCycle()) }),
      focus: () => setFocus(!focusMode),
      organize: () => { category = 'none'; query = ''; setTab('list'); },
      day: () => { selectedDay = id; render(); },
      month: () => { const [year, number] = month.split('-').map(Number); month = dayKey(new Date(year, number - 1 + Number(id), 1)).slice(0, 7); render(); },
      import: openImportDialog,
      'new-reason': () => openNewReason(id),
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

  const currentCategory = () => tab === 'list' && !['all', 'none', 'starred'].includes(category) && canAdd({ id: category }) ? category : '';
  function openNewReason(categoryId = '') { openItemDialog({ kind: 'reason', categoryId: categoryId || currentCategory() }); }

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

  const saveError = error => error.name === 'QuotaExceededError' ? 'Não há espaço neste navegador para salvar.' : error.message;

  function confirmDelete(item, after = () => {}) {
    const isPerson = item.kind === 'person', motives = store.items().filter(entry => entry.personId === item.id).length;
    confirmDialog({ title: isPerson ? 'Excluir esta pessoa?' : 'Excluir este motivo?', message: `${motives ? `${plural(motives, 'motivo dela também será excluído', 'motivos dela também serão excluídos')}. ` : ''}O histórico de oração é mantido.`, confirmLabel: 'Excluir', onConfirm: () => { after(); mutate(() => store.removeItem(item.id), 'Excluído.'); } });
  }

  function openSizeDialog() {
    const size = store.sessionSize(), sizes = [...new Set([...SIZES, size])].sort((a, b) => a - b);
    const dialog = makeDialog(`<form class="app-modal-card rp-modal-card"><div class="rp-modal-head"><h2>Quantidade por dia</h2><button type="button" class="rp-icon-btn" data-pr-cancel aria-label="Fechar">${ICONS.close}</button></div>
      <p class="pr-sub">Quantas pessoas ou motivos entram na oração de cada dia. Mudar sorteia a lista de hoje de novo.</p>
      <div class="pr-sizes">${sizes.map(value => `<button type="button" class="pr-filter" aria-pressed="${value === size}" data-size="${value}">${value}</button>`).join('')}</div></form>`);
    dialog.addEventListener('click', event => { const choice = event.target.closest('[data-size]'); if (choice) { dialog.close(); mutate(() => store.reshuffle(Number(choice.dataset.size))); } });
  }

  const answeredToast = id => showToast('Oração respondida. Ela fica guardada em Respondidas.', { actionLabel: 'Desfazer', onAction: () => mutate(() => store.apply([id], 'reopen')) });
  function openAnswerDialog(item) {
    if (isReadOnly()) { showToast('Conecte-se à internet para alterar suas orações.'); return; }
    const resolved = isResolved(item);
    const dialog = makeDialog(`<form class="app-modal-card rp-modal-card"><div class="rp-modal-head"><h2>${resolved ? 'Como foi a resposta' : 'Oração respondida'}</h2><button type="button" class="rp-icon-btn" data-pr-cancel aria-label="Fechar">${ICONS.close}</button></div>
      <p class="pr-dialog-subject">${esc(item.title)}</p>
      <label class="rp-field"><span>Como Deus respondeu? (opcional)</span><textarea name="answer" rows="4" maxlength="10000" placeholder="Conte o que aconteceu, para lembrar e agradecer depois">${esc(item.answer)}</textarea></label>
      <p class="rp-modal-error" role="alert" hidden></p>
      <div class="pr-dialog-actions"><span></span><button type="submit" class="rp-primary-btn">${resolved ? 'Salvar' : 'Marcar como respondida'}</button></div></form>`);
    dialog.querySelector('textarea').focus();
    dialog.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      const answer = event.target.elements.answer.value.trim();
      try { if (resolved) store.saveItem({ id: item.id, answer }); else store.apply([item.id], 'resolve', { answer }); } catch (error) { dialog.showError(saveError(error)); return; }
      dialog.close();
      render();
      if (!resolved) answeredToast(item.id);
    });
  }

  function openItemDialog(item) {
    if (isReadOnly()) { showToast('Conecte-se à internet para alterar suas orações.'); return; }
    const isPerson = item.kind === 'person', existing = Boolean(item.id), stats = seen.byItem.get(item.id), locked = !canEdit(item), received = isSharedId(item.id);
    // Um item guardado fica com o seu dono; só um novo pode nascer na lista de outra pessoa.
    const fits = entry => existing ? ownerOf(entry.id) === ownerOf(item.id) : canEdit(entry);
    const categories = store.categories().filter(entry => entry.id === item.categoryId || fits(entry) && !isOrphan(entry.id));
    const people = store.items().filter(entry => entry.kind === 'person' && (entry.id === item.personId || fits(entry))).sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
    const title = locked ? isPerson ? 'Pessoa' : 'Motivo' : `${existing ? 'Editar' : isPerson ? 'Nova' : 'Novo'} ${isPerson ? 'pessoa' : 'motivo'}`;
    const dialog = makeDialog(`
      <form class="app-modal-card rp-modal-card" novalidate>
        <div class="rp-modal-head"><h2>${title}</h2><button type="button" class="rp-icon-btn" data-pr-cancel aria-label="Fechar">${ICONS.close}</button></div>
        <label class="rp-field"><span>${isPerson ? 'Nome' : 'Motivo'}</span><input name="title" maxlength="300" autocomplete="off" placeholder="${isPerson ? 'Nome da pessoa' : 'Pelo que vamos orar?'}" value="${esc(item.title)}"></label>
        <div class="pr-fields">
        ${isPerson ? '' : `<label class="rp-field"><span>Pessoa</span><select name="personId">${received && item.personId ? '' : '<option value="">Nenhuma</option>'}${people.map(person => `<option value="${esc(person.id)}"${person.id === item.personId ? ' selected' : ''}>${esc(person.title)}</option>`).join('')}${received ? '' : '<option value="+">Nova pessoa…</option>'}</select></label>`}
        <label class="rp-field" data-pr-category-field><span>Categoria</span><select name="categoryId">${received ? '' : '<option value="">Sem categoria</option>'}${categories.map(entry => `<option value="${esc(entry.id)}"${entry.id === item.categoryId ? ' selected' : ''}>${esc(entry.name)}</option>`).join('')}${received ? '' : '<option value="+">Criar categoria…</option>'}</select></label>
        <label class="rp-field" data-pr-new-person hidden><span>Nome da pessoa</span><input name="newPerson" maxlength="300" autocomplete="off" placeholder="Ex.: Ana"></label>
        <label class="rp-field" data-pr-new-category hidden><span>Nome da categoria</span><input name="newCategory" maxlength="100" autocomplete="off" placeholder="Ex.: Família, igreja, missões"></label>
        ${isPerson ? '' : `<label class="rp-field"><span>Prazo (opcional)</span><input type="date" name="dueDate" value="${esc(item.dueDate)}"></label>
        <label class="rp-checkbox-label pr-daily-field"><input type="checkbox" name="starred"${item.starred ? ' checked' : ''}> Orar todos os dias</label>`}
        </div>
        <div class="rp-field"><span class="pr-notes-head"><label for="pr-notes-field">Anotações</label>${existing && !locked ? '<button type="button" class="rp-link-btn" data-pr-update>+ Novidade de hoje</button>' : ''}</span><textarea id="pr-notes-field" name="notes" rows="${existing ? 4 : 2}" maxlength="10000" placeholder="Detalhes e novidades">${esc(item.notes)}</textarea></div>
        ${isResolved(item) ? `<label class="rp-field"><span>Como Deus respondeu</span><textarea name="answer" rows="3" maxlength="10000">${esc(item.answer)}</textarea></label>` : ''}
        ${stats ? `<p class="pr-when">Orado ${plural(stats.count, 'vez', 'vezes')}, a última em ${esc(formatDay(stats.last))}.</p>` : ''}
        <p class="rp-modal-error" role="alert" hidden></p>
        ${locked ? '<p class="share-help">Você pode ver este item, mas só quem compartilhou pode mudar.</p>' : ''}
        <div class="pr-dialog-actions"${locked ? ' hidden' : ''}>${existing && !received ? '<button type="button" class="rp-secondary-btn is-danger" data-pr-delete>Excluir</button>' : ''}<span></span>${existing ? '' : '<button type="submit" class="rp-secondary-btn" data-pr-again>Salvar e criar outro</button>'}<button type="submit" class="rp-primary-btn">Salvar</button></div>
      </form>`);
    const form = dialog.querySelector('form'), fields = form.elements;
    // O motivo de uma pessoa usa sempre a categoria dela; uma pessoa nova escolhe a sua aqui.
    const sync = () => {
      const person = fields.personId?.value || '', own = !person || person === '+';
      dialog.querySelector('[data-pr-new-person]').hidden = person !== '+';
      dialog.querySelector('[data-pr-category-field]').hidden = !own;
      dialog.querySelector('[data-pr-new-category]').hidden = !own || fields.categoryId.value !== '+';
    };
    form.addEventListener('change', event => {
      sync();
      if (event.target.value === '+') ({ personId: fields.newPerson, categoryId: fields.newCategory })[event.target.name]?.focus();
    });
    sync();
    if (locked) { for (const field of form.querySelectorAll('input, textarea, select')) if (field.matches('select, [type=checkbox], [type=date]')) field.disabled = true; else field.readOnly = true; }
    if (!existing) fields.title.focus();
    // Enter salva e fecha; "criar outro" só pelo próprio botão.
    form.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches('input:not([type="checkbox"])')) { event.preventDefault(); form.requestSubmit(form.querySelector('.rp-primary-btn')); } });
    dialog.querySelector('[data-pr-update]')?.addEventListener('click', () => {
      const line = `${new Date().toLocaleDateString('pt-BR')}: `, notes = fields.notes.value.trimEnd();
      fields.notes.value = `${line}${notes ? `\n${notes}` : ''}`;
      fields.notes.focus();
      fields.notes.setSelectionRange(line.length, line.length);
      fields.notes.scrollTop = 0;
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (locked) return;
      dialog.showError('');
      try {
        if (!fields.title.value.trim()) { fields.title.focus(); throw new Error(isPerson ? 'Escreva o nome da pessoa.' : 'Escreva o motivo.'); }
        let personId = fields.personId?.value || '';
        if (personId === '+' && !fields.newPerson.value.trim()) { fields.newPerson.focus(); throw new Error('Escreva o nome da pessoa.'); }
        const categoryId = personId && personId !== '+' ? '' : fields.categoryId.value === '+' ? store.saveCategory({ name: fields.newCategory.value }).id : fields.categoryId.value;
        if (personId === '+') personId = store.saveItem({ kind: 'person', title: fields.newPerson.value, categoryId }).id;
        const input = { kind: item.kind, title: fields.title.value.trim(), notes: fields.notes.value.trim(), categoryId, personId, ...(isPerson ? {} : { dueDate: fields.dueDate.value, starred: fields.starred.checked }), ...(fields.answer ? { answer: fields.answer.value.trim() } : {}) };
        const now = existing && store.items().find(entry => entry.id === item.id);
        if (existing && !now) throw new Error('Este item não está mais na sua lista.');
        // Com a janela aberta, outra pessoa pode ter mudado o item: só vai o que foi alterado aqui.
        if (existing) for (const [name, value] of Object.entries(input)) {
          const was = item[name] ?? (typeof value === 'string' ? '' : value);
          if (value === was) delete input[name];
          else if (['title', 'notes', 'answer'].includes(name)) input[name] = mergeText(was, value, String(now[name] || ''));
        }
        store.saveItem({ ...(existing ? { id: item.id } : {}), ...input });
        dialog.close();
        render();
        if (!existing) showToast(isPerson ? 'Pessoa adicionada.' : 'Motivo adicionado.');
        if (event.submitter?.matches('[data-pr-again]')) openItemDialog({ kind: item.kind, personId, categoryId });
      } catch (error) { dialog.showError(saveError(error)); }
    });
    dialog.querySelector('[data-pr-delete]')?.addEventListener('click', () => confirmDelete(item, () => dialog.close()));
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
            tab = 'list'; category = 'all'; query = '';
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
    closeMenu();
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

  return { open, close, render, refresh, openItem, openNewReason, searchEntries, getSummaryStats };
}
