// Telas de compartilhamento: convidar, aceitar, mudar permissão e sair.
import { KINDS, KIND_LABELS, LIST_KEYS, parseLocalId } from './share-model.js';

const icon = (body, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const SHARE_ICON = icon('<circle cx="9" cy="8" r="3.2"/><path d="M3 19a6 6 0 0 1 12 0"/><path d="M18 8v6m-3-3h6"/>');
const PEOPLE_ICON = icon('<circle cx="9" cy="8" r="3.2"/><path d="M3 19a6 6 0 0 1 12 0"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 13.6A6 6 0 0 1 21 19"/>', 13);
const CLOSE_ICON = icon('<path d="M18 6 6 18M6 6l12 12"/>', 14);
const ALL_TEXT = { sermon: 'todos os sermões e aulas', notebook: 'todos os cadernos', plan: 'todos os planos de leitura', book: 'toda a estante', prayer: 'toda a lista de oração' };
const ONE_TEXT = { sermon: 'Sermão', notebook: 'Caderno', plan: 'Plano de leitura', book: 'Livro', prayer: 'Oração' };
const ROLE_TEXT = { view: 'Pode ver', edit: 'Pode editar' };
const RECEIVED_TEXT = { view: 'você pode ver', edit: 'você pode editar' };

export function createShareUI({ sharing, escapeHtml, showToast, confirmDialog, shareText, openItem = () => {}, prepare = () => {}, isReadOnly = () => false }) {
  const esc = value => escapeHtml(String(value ?? ''));
  let dialog = null, view = null, notice = '', busy = false, seenInvites = new Set();

  const nameOf = share => share.owner_name || share.owner_email;
  const labelOf = share => share.item_id ? share.title || ONE_TEXT[share.kind] : `${ALL_TEXT[share.kind][0].toUpperCase()}${ALL_TEXT[share.kind].slice(1)}`;
  const roleSelect = (value, attributes) => `<select ${attributes}>${Object.entries(ROLE_TEXT).map(([id, label]) => `<option value="${id}"${id === value ? ' selected' : ''}>${label}</option>`).join('')}</select>`;

  /** Selo dos cartões e listas: de quem veio, ou que já está compartilhado. */
  function badge(kind, id, parents = []) {
    const received = sharing.info(kind, id, parents);
    if (received) return `<span class="share-badge" title="Compartilhado por ${esc(received.ownerName)}; ${RECEIVED_TEXT[received.role]}">${PEOPLE_ICON}<span>De ${esc(sharing.ownerFirstName(received.owner))}${received.canEdit ? '' : ' · só leitura'}</span></span>`;
    const people = new Set(sharing.sharesFor(kind, id, parents).filter(share => share.item_id).map(share => share.invitee_email)).size;
    return people ? `<span class="share-badge" title="Compartilhado com ${people} ${people === 1 ? 'pessoa' : 'pessoas'}">${PEOPLE_ICON}<span>${people}</span></span>` : '';
  }
  const attributes = (kind, id = '', title = '') => `data-share-kind="${esc(kind)}" data-share-id="${esc(id)}" data-share-title="${esc(title)}"`;
  /** Botão do cabeçalho de cada módulo; o número diz quantas pessoas têm acesso a tudo. */
  const wholeCount = kind => new Set(sharing.outgoing().filter(share => share.kind === kind && !share.item_id).map(share => share.invitee_email)).size;
  const moduleLabel = kind => { const count = wholeCount(kind); return `Compartilhar ${ALL_TEXT[kind]}${count ? ` (${count} ${count === 1 ? 'pessoa tem' : 'pessoas têm'} acesso)` : ''}`; };
  const moduleButton = kind => `<button type="button" class="rp-secondary-btn share-module" ${attributes(kind)} data-share-module data-count="${wholeCount(kind) || ''}" aria-label="${moduleLabel(kind)}" title="${moduleLabel(kind)}">${SHARE_ICON}</button>`;
  const isReceived = id => Boolean(parseLocalId(id));
  /** Recebido de alguém, ou compartilhado por mim: o item, um de seus pais ou o módulo inteiro. */
  const isShared = (kind, id, parents = []) => isReceived(id) || sharing.sharesFor(kind, id, parents).length > 0;
  const label = id => isReceived(id) ? 'Sobre o compartilhamento' : 'Compartilhar';

  function ensureDialog() {
    if (dialog) return;
    dialog = document.createElement('dialog');
    dialog.className = 'app-modal-dialog share-dialog';
    dialog.setAttribute('aria-labelledby', 'share-title');
    document.body.append(dialog);
    dialog.addEventListener('close', () => { view = null; notice = ''; });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) { dialog.close(); return; }
      const button = event.target.closest('[data-share-action]');
      if (button) onAction(button);
    });
    dialog.addEventListener('change', event => {
      const select = event.target.closest('[data-share-role]');
      if (select) void run(() => sharing.setRole(select.dataset.shareRole, select.value), 'Permissão atualizada.');
    });
    dialog.addEventListener('submit', event => {
      event.preventDefault();
      if (event.target.matches('[data-share-invite]')) void invite(event.target);
    });
  }

  async function run(action, message = '') {
    if (busy) return false;
    if (isReadOnly()) { showNotice('Conecte-se à internet para mudar o compartilhamento.', true); return false; }
    busy = true; dialog?.setAttribute('aria-busy', 'true');
    let failure = '';
    try { await action(); } catch (error) { failure = error.message || 'Não foi possível concluir. Tente de novo.'; }
    busy = false; dialog?.removeAttribute('aria-busy');
    render();
    showNotice(failure || message, Boolean(failure));
    return !failure;
  }
  function showNotice(text, error = false) {
    notice = text;
    const element = dialog?.querySelector('[data-share-status]');
    if (element) { element.textContent = text; element.dataset.error = String(error); }
    else if (text) showToast(text);
  }

  async function invite(form) {
    const email = form.elements.email.value.trim(), role = form.elements.role.value, { kind, id, title } = view;
    const kinds = view.type === 'all' ? [...form.querySelectorAll('[name=kind]:checked')].map(input => input.value) : [kind];
    if (!kinds.length) { showNotice('Escolha o que compartilhar.', true); return; }
    const done = await run(async () => {
      for (const each of kinds) {
        prepare(each, view.type === 'all' ? '' : id);
        await sharing.invite({ kind: each, itemId: view.type === 'all' ? '' : id, title: view.type === 'all' ? '' : title, email, role });
      }
    }, `Convite criado para ${email}. Envie o link para avisar a pessoa.`);
    if (!done) return;
    const field = dialog.querySelector('[data-share-invite] [name=email]');
    if (field) field.value = '';
  }

  const personRow = share => `<li class="share-row">
    <div class="share-who"><strong>${esc(share.invitee_name || share.invitee_email)}</strong><span>${share.invitee_name ? `${esc(share.invitee_email)}` : ''}${share.status === 'pending' ? `${share.invitee_name ? ' · ' : ''}Convite ainda não aceito` : ''}</span></div>
    ${roleSelect(share.role, `data-share-role="${esc(share.id)}" aria-label="Permissão de ${esc(share.invitee_email)}"`)}
    <button type="button" class="rp-icon-btn" data-share-action="revoke" data-id="${esc(share.id)}" aria-label="Remover acesso de ${esc(share.invitee_email)}" title="Remover acesso">${CLOSE_ICON}</button></li>`;
  const inviteForm = extra => `<form class="share-invite" data-share-invite>${extra}
      <label class="share-email"><span>E-mail da pessoa</span><input type="email" name="email" required maxlength="320" autocomplete="email" placeholder="nome@exemplo.com"></label>
      <label><span>Permissão</span>${roleSelect('view', 'name="role"')}</label>
      <button type="submit" class="rp-primary-btn">Convidar</button></form>`;
  const head = (title, detail) => `<header class="rp-modal-head"><div><h2 id="share-title">${title}</h2>${detail ? `<p>${detail}</p>` : ''}</div><button type="button" class="rp-icon-btn" data-share-action="close" aria-label="Fechar">${CLOSE_ICON}</button></header>`;
  const status = () => `<p class="share-status" data-share-status role="status">${esc(notice)}</p>`;
  const offline = () => sharing.available() === false ? '<p class="share-status" data-error="true">O compartilhamento ainda não foi ativado no servidor.</p>' : '';

  function itemMarkup() {
    const { kind, id, title, parents } = view, shares = sharing.outgoing().filter(share => share.kind === kind && share.item_id === id), inherited = sharing.sharesFor(kind, id, parents).filter(share => share.item_id !== id);
    return `${head('Compartilhar', `${ONE_TEXT[kind]}: ${esc(title)}`)}${offline()}
      ${inviteForm('')}
      <p class="share-help">“Pode ver” só permite ler. “Pode editar” permite alterar, e as mudanças aparecem para todos na hora. Excluir continua só com você.${kind === 'prayer' ? ' Cada pessoa marca as próprias orações.' : ''}</p>
      ${status()}
      ${shares.length ? `<ul class="share-list">${shares.map(personRow).join('')}</ul><button type="button" class="rp-secondary-btn" data-share-action="link">Enviar link do convite</button>` : ''}
      ${inherited.length ? `<h3>Também têm acesso</h3><ul class="share-list">${inherited.map(share => `<li class="share-row"><div class="share-who"><strong>${esc(share.invitee_name || share.invitee_email)}</strong><span>Você compartilhou ${share.item_id ? `“${esc(share.title)}”` : ALL_TEXT[kind]} · ${ROLE_TEXT[share.role].toLowerCase()}</span></div></li>`).join('')}</ul>` : ''}`;
  }
  function receivedMarkup() {
    const { kind, id, title, parents } = view, info = sharing.info(kind, id, parents), shares = sharing.received(kind, id, parents);
    if (!info) return '';
    return `${head(esc(title), `Compartilhado por ${esc(info.ownerName)}; ${RECEIVED_TEXT[info.role]}.`)}
      <p class="share-help">${info.canEdit ? 'O que você mudar aparece para todos na hora.' : 'Para fazer alterações, peça permissão de edição a quem compartilhou.'}${LIST_KEYS[kind] ? ' Uma cópia fica só sua e deixa de acompanhar o original.' : ''}</p>
      ${status()}
      <div class="share-actions">${LIST_KEYS[kind] ? '<button type="button" class="rp-secondary-btn" data-share-action="copy">Fazer uma cópia minha</button>' : ''}
      ${shares.map(share => `<button type="button" class="rp-secondary-btn is-danger" data-share-action="leave" data-id="${esc(share.id)}">Sair de “${esc(labelOf(share))}”</button>`).join('')}</div>`;
  }
  function allMarkup() {
    const only = view.kind;
    return `${head('Compartilhar tudo', 'Inclui o que você criar depois.')}${offline()}
      ${inviteForm(`<fieldset class="share-kinds"><legend>O que compartilhar</legend>${KINDS.map(kind => `<label><input type="checkbox" name="kind" value="${kind}"${!only || only === kind ? ' checked' : ''}> ${KIND_LABELS[kind]}</label>`).join('')}</fieldset>`)}
      <p class="share-help">“Pode ver” só permite ler. “Pode editar” permite alterar, e as mudanças aparecem para todos na hora.</p>
      ${status()}
      ${sharing.outgoing().filter(share => !share.item_id && (!only || share.kind === only)).length ? `<ul class="share-list">${sharing.outgoing().filter(share => !share.item_id && (!only || share.kind === only)).map(share => personRow({ ...share, invitee_name: share.invitee_name || share.invitee_email, invitee_email: `${KIND_LABELS[share.kind]}` })).join('')}</ul><button type="button" class="rp-secondary-btn" data-share-action="link">Enviar link do convite</button>` : ''}`;
  }
  function centerMarkup() {
    const pending = sharing.pending(), received = sharing.incoming(), mine = new Map();
    for (const share of sharing.outgoing()) { const key = `${share.kind}|${share.item_id}`; mine.set(key, [...(mine.get(key) || []), share]); }
    return `${head('Compartilhamentos', '')}${offline()}${status()}
      ${pending.length ? `<h3>Convites para você</h3><ul class="share-list">${pending.map(share => `<li class="share-row"><div class="share-who"><strong>${esc(labelOf(share))}</strong><span>${KIND_LABELS[share.kind]} · de ${esc(nameOf(share))} (${esc(share.owner_email)}) · ${RECEIVED_TEXT[share.role]}</span></div><button type="button" class="rp-secondary-btn rp-btn-sm" data-share-action="decline" data-id="${esc(share.id)}">Recusar</button><button type="button" class="rp-primary-btn rp-btn-sm" data-share-action="accept" data-id="${esc(share.id)}">Aceitar</button></li>`).join('')}</ul>` : ''}
      <h3>Compartilhados com você</h3>
      ${received.length ? `<ul class="share-list">${received.map(share => `<li class="share-row"><button type="button" class="share-who share-open" data-share-action="open" data-id="${esc(share.id)}"><strong>${esc(labelOf(share))}</strong><span>${KIND_LABELS[share.kind]} · de ${esc(nameOf(share))} · ${RECEIVED_TEXT[share.role]}</span></button><button type="button" class="rp-secondary-btn rp-btn-sm" data-share-action="leave" data-id="${esc(share.id)}">Sair</button></li>`).join('')}</ul>` : '<p class="share-help">Nada por enquanto. Os convites aparecem aqui e na tela inicial.</p>'}
      <h3>Compartilhados por você</h3>
      ${mine.size ? `<ul class="share-list">${[...mine.values()].map(list => `<li class="share-row"><div class="share-who"><strong>${esc(labelOf(list[0]))}</strong><span>${KIND_LABELS[list[0].kind]} · ${list.map(share => esc(share.invitee_name || share.invitee_email)).join(', ')}</span></div><button type="button" class="rp-secondary-btn rp-btn-sm" data-share-action="manage" data-id="${esc(list[0].id)}">Gerenciar</button></li>`).join('')}</ul>` : '<p class="share-help">Para compartilhar um item, abra o menu ⋯ dele e escolha Compartilhar.</p>'}
      <button type="button" class="rp-secondary-btn" data-share-action="all">Compartilhar tudo de um módulo</button>`;
  }
  function render() {
    if (!dialog?.open || !view) return;
    const active = document.activeElement, field = dialog.contains(active) ? active.name : '', form = dialog.querySelector('[data-share-invite]');
    const typed = form && { email: form.elements.email.value, role: form.elements.role.value, kinds: [...form.querySelectorAll('[name=kind]:checked')].map(input => input.value) };
    const markup = { item: itemMarkup, received: receivedMarkup, all: allMarkup, center: centerMarkup }[view.type]();
    if (!markup) { dialog.close(); return; }
    dialog.innerHTML = `<div class="app-modal-card share-card">${markup}</div>`;
    const next = dialog.querySelector('[data-share-invite]');
    if (typed && next) {
      next.elements.email.value = typed.email; next.elements.role.value = typed.role;
      for (const input of next.querySelectorAll('[name=kind]')) input.checked = typed.kinds.includes(input.value);
      if (field) next.elements[field]?.focus?.();
    }
  }
  function show(next) {
    if (!sharing.signedIn()) { showToast('Entre na sua conta e conecte-se à internet para compartilhar.'); return; }
    ensureDialog();
    view = next; notice = '';
    if (!dialog.open) dialog.showModal();
    dialog.innerHTML = '';
    render();
    dialog.querySelector('[data-share-invite] [name=email]')?.focus();
  }
  function open({ kind, id = '', title = '', parents = [] }) {
    if (!id) show({ type: 'all', kind });
    else show({ type: isReceived(id) ? 'received' : 'item', kind, id, title: title || 'Sem título', parents });
  }
  const openCenter = () => show({ type: 'center' });

  function onAction(button) {
    const { shareAction: action, id } = button.dataset, share = [...sharing.outgoing(), ...sharing.incoming(), ...sharing.pending()].find(item => item.id === id);
    const actions = {
      close: () => dialog.close(),
      all: () => show({ type: 'all', kind: '' }),
      manage: () => share && (share.item_id ? show({ type: 'item', kind: share.kind, id: share.item_id, title: share.title, parents: [] }) : show({ type: 'all', kind: share.kind })),
      accept: () => void run(() => sharing.accept(id), 'Convite aceito. O conteúdo já está nas suas telas.'),
      decline: () => void run(() => sharing.remove(id), 'Convite recusado.'),
      open: () => { if (share) { dialog.close(); openItem(share); } },
      leave: () => share && confirmDialog({ title: `Sair de “${labelOf(share)}”?`, message: `O conteúdo de ${nameOf(share)} sai das suas telas. Para voltar, você precisa de outro convite.`, confirmLabel: 'Sair', onConfirm: () => void run(() => sharing.remove(id), 'Você saiu do compartilhamento.') }),
      revoke: () => share && confirmDialog({ title: 'Remover este acesso?', message: `${share.invitee_name || share.invitee_email} deixa de ver “${labelOf(share)}”.`, confirmLabel: 'Remover', onConfirm: () => void run(() => sharing.remove(id), 'Acesso removido.') }),
      link: () => void shareText(`Compartilhei ${view.type === 'item' ? `“${view.title}”` : 'meus estudos'} com você no Téleios. Entre com o e-mail que recebeu o convite para aceitar: ${location.origin}${location.pathname}?convites=1`, 'Convite copiado. Cole em uma mensagem para a pessoa.'),
      copy: () => { const { kind, id: itemId } = view; if (copyItem(kind, itemId)) { dialog.close(); showToast('Cópia criada. Ela é só sua.'); } }
    };
    actions[action]?.();
  }

  function copyItem(kind, id) {
    const key = LIST_KEYS[kind], items = JSON.parse(localStorage.getItem(key) || '[]'), source = items.find(item => item.id === id);
    if (!source || isReadOnly()) return false;
    const copy = JSON.parse(JSON.stringify(source)), now = new Date().toISOString();
    copy.id = crypto.randomUUID();
    if (copy.title !== undefined) copy.title = `${copy.title} (cópia)`; else copy.name = `${copy.name || ''} (cópia)`;
    if (kind === 'sermon') {
      copy.data = { ...copy.data, sermonTitle: copy.title };
      // A cópia é outro sermão: o histórico de pregações é do original.
      for (const name of ['preachings', 'preachingId', 'preachingNotes']) delete copy.data[name];
    }
    copy.updatedAt = now;
    localStorage.setItem(key, JSON.stringify([copy, ...items]));
    window.dispatchEvent(new CustomEvent('teleios:cloud-update', { detail: { key, source: 'sharing' } }));
    return true;
  }

  /** Aviso de convites na tela inicial e no menu da conta. */
  function syncNotices() {
    const pending = sharing.pending(), home = document.querySelector('#home-screen .home-main');
    for (const button of document.querySelectorAll('[data-share-module]')) {
      const { shareKind } = button.dataset;
      button.dataset.count = wholeCount(shareKind) || '';
      button.title = moduleLabel(shareKind);
      button.setAttribute('aria-label', button.title);
    }
    for (const button of document.querySelectorAll('[data-share-center]')) button.dataset.count = pending.length || '';
    let banner = document.getElementById('share-invites');
    if (!pending.length || !home) banner?.remove();
    else {
      if (!banner) { banner = document.createElement('div'); banner.id = 'share-invites'; banner.className = 'share-banner'; banner.setAttribute('role', 'status'); }
      if (banner.parentElement !== home) home.prepend(banner);
      const [first] = pending;
      banner.innerHTML = `<span>${PEOPLE_ICON}<span>${pending.length === 1 ? `<strong>${esc(nameOf(first))}</strong> quer compartilhar ${first.item_id ? `“${esc(first.title)}”` : ALL_TEXT[first.kind]} com você.` : `Você tem <strong>${pending.length} convites</strong> de compartilhamento.`}</span></span><button type="button" class="rp-primary-btn rp-btn-sm" data-share-center>Ver ${pending.length === 1 ? 'convite' : 'convites'}</button>`;
    }
    const fresh = pending.filter(share => !seenInvites.has(share.id));
    if (fresh.length && !document.body.classList.contains('home-screen-open') && !dialog?.open) showToast(`${nameOf(fresh[0])} compartilhou algo com você.`, { actionLabel: 'Ver', onAction: openCenter, durationMs: 8000 });
    seenInvites = new Set(pending.map(share => share.id));
  }

  document.addEventListener('click', event => {
    const trigger = event.target.closest?.('[data-share-kind]');
    if (trigger) { trigger.closest('[popover]')?.hidePopover?.(); open({ kind: trigger.dataset.shareKind, id: trigger.dataset.shareId, title: trigger.dataset.shareTitle, parents: (trigger.dataset.shareParents || '').split(' ').filter(Boolean) }); return; }
    if (event.target.closest?.('[data-share-center]')) openCenter();
  });

  return { badge, isShared, moduleButton, attributes, label, isReceived, open, openCenter, syncNotices, refresh: () => { syncNotices(); render(); }, canEdit: sharing.canEdit };
}
