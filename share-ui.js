// Telas de compartilhamento: convidar, aceitar, mudar permissão e sair.
import { KINDS, KIND_LABELS, LIST_KEYS, parseLocalId } from './share-model.js';
import { createHistoryUI, HISTORY_ICON } from './share-history.js';
import { shareCatalog, flatten, nodeState, toggleNode } from './share-catalog.js';

const icon = (body, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const SHARE_ICON = icon('<circle cx="9" cy="8" r="3.2"/><path d="M3 19a6 6 0 0 1 12 0"/><path d="M18 8v6m-3-3h6"/>');
const PEOPLE_ICON = icon('<circle cx="9" cy="8" r="3.2"/><path d="M3 19a6 6 0 0 1 12 0"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 13.6A6 6 0 0 1 21 19"/>', 13);
const CLOSE_ICON = icon('<path d="M18 6 6 18M6 6l12 12"/>', 14);
const ALL_TEXT = { sermon: 'todos os sermões e aulas', notebook: 'todos os cadernos', plan: 'todos os planos de leitura', book: 'toda a estante', prayer: 'toda a lista de oração' };
const ONE_TEXT = { sermon: 'Sermão', notebook: 'Caderno', plan: 'Plano de leitura', book: 'Livro', prayer: 'Oração' };
const PART_TEXT = { sermon: 'Escolher sermões e aulas', notebook: 'Escolher cadernos', plan: 'Escolher planos', book: 'Escolher livros', prayer: 'Escolher categorias, pessoas ou motivos' };
const EMPTY_TEXT = { sermon: 'Você ainda não tem sermões nem aulas.', notebook: 'Você ainda não tem cadernos.', plan: 'Você ainda não tem planos de leitura.', book: 'Sua estante ainda está vazia.', prayer: 'Você ainda não tem motivos de oração.' };
const SEARCH_FROM = 8, BULK = 12, MAX_SHARES = 500;
const CHEVRON = icon('<path d="m9 6 6 6-6 6"/>', 14);
const plain = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ROLE_TEXT = { view: 'Pode ver', edit: 'Pode editar' };
const RECEIVED_TEXT = { view: 'você pode ver', edit: 'você pode editar' };

export function createShareUI({ sharing, escapeHtml, showToast, confirmDialog, shareText, openItem = () => {}, prepare = () => {}, isReadOnly = () => false, ...historyOptions }) {
  const esc = value => escapeHtml(String(value ?? ''));
  const history = createHistoryUI({ sharing, escapeHtml, ...historyOptions });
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
  /** Botão do cabeçalho de cada módulo; o número diz quantas pessoas têm acesso a algo dele. */
  const peopleCount = kind => new Set(sharing.outgoing().filter(share => share.kind === kind).map(share => share.invitee_email)).size;
  const moduleLabel = kind => { const count = peopleCount(kind); return `Compartilhar ${KIND_LABELS[kind].toLowerCase()}${count ? ` (${count} ${count === 1 ? 'pessoa tem' : 'pessoas têm'} acesso)` : ''}`; };
  const moduleButton = kind => `<button type="button" class="rp-secondary-btn share-module" ${attributes(kind)} data-share-module data-count="${peopleCount(kind) || ''}" aria-label="${moduleLabel(kind)}" title="${moduleLabel(kind)}">${SHARE_ICON}<span class="share-module-label">Compartilhar</span></button>`;
  const isReceived = id => Boolean(parseLocalId(id));
  /** Só o que está compartilhado tem histórico de alterações. */
  const hasHistory = (kind, id, parents = []) => isReceived(id) || sharing.sharesFor(kind, id, parents).length > 0;
  const historyAttributes = (kind, id, title = '') => `data-share-history="${esc(kind)}" data-share-id="${esc(id)}" data-share-title="${esc(title)}"`;
  const historyButton = (kind, id, title, parents) => hasHistory(kind, id, parents) ? `<button type="button" class="rp-secondary-btn share-history" ${historyAttributes(kind, id, title)}>${HISTORY_ICON}Histórico de alterações</button>` : '';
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
      const { target } = event, select = target.closest('[data-share-role]');
      if (select) { const ids = select.dataset.shareRole.split(' '); void run(() => ids.length > 1 ? sharing.setRoles(ids, select.value) : sharing.setRole(ids[0], select.value), 'Permissão atualizada.'); }
      else if (target.name === 'scope') { currentPick().mode = target.value; render(); }
      else if (target.matches('[data-share-node]')) { toggleNode(nodeAt(target.dataset.shareNode), currentPick().ids, target.checked); syncPicker(); if (notice) showNotice(''); }
    });
    dialog.addEventListener('input', event => {
      if (event.target.matches('[data-share-search]')) { view.search = event.target.value; syncPicker(); }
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

  // Escolha do que compartilhar: por módulo, tudo ou os itens marcados.
  const currentPick = () => view.picks[view.kind] ||= { mode: '', ids: new Set() };
  const nodeAt = path => path.split('.').reduce((node, index) => node.children[Number(index)], { children: view.nodes });
  const pickedItems = kind => {
    const pick = view.picks[kind];
    if (!pick?.mode) return [];
    if (pick.mode === 'all') return [{ kind, itemId: '', title: '' }];
    return flatten(shareCatalog(kind)).filter(({ id }) => pick.ids.has(id)).map(({ id, title }) => ({ kind, itemId: id, title }));
  };
  const sharesOf = (kind, email) => sharing.outgoing().filter(share => share.kind === kind && share.invitee_email === email);
  const startPicks = (kind, email) => {
    const shares = email ? sharesOf(kind, email) : [];
    return { [kind]: { mode: email ? shares.some(share => !share.item_id) ? 'all' : 'some' : 'all', ids: new Set(shares.map(share => share.item_id).filter(Boolean)) } };
  };

  async function invite(form) {
    const role = form.elements.role.value, single = view.type === 'item', editing = view.editing, email = (editing || form.elements.email.value).trim().toLowerCase();
    const items = single ? [{ kind: view.kind, itemId: view.id, title: view.title }] : (view.fixed ? [view.kind] : KINDS).flatMap(pickedItems);
    if (!items.length) { showNotice(editing ? 'Marque ao menos um item. Para tirar todo o acesso, use Remover.' : 'Escolha o que compartilhar.', true); return; }
    const existing = items.flatMap(item => sharesOf(item.kind, email).filter(share => share.item_id === item.itemId)), added = items.length - existing.length;
    if (!single && !editing) {
      const whole = items.find(item => item.itemId && sharesOf(item.kind, email).some(share => !share.item_id));
      if (whole) { showNotice(`${email} já tem acesso a ${ALL_TEXT[whole.kind]}. Para deixar só uma parte, use Alterar.`, true); return; }
    }
    const room = MAX_SHARES - sharing.outgoing().length;
    if (added > room) { showNotice(room > 0 ? `Escolha até ${room} itens ou compartilhe tudo.` : 'Você chegou ao limite de 500 compartilhamentos.', true); return; }
    // Quem passa a ter acesso a tudo mantém os convites de cada parte até aceitar o novo.
    const keep = new Set(items.map(item => item.itemId)), drop = editing && !keep.has('') ? sharesOf(view.kind, email).filter(share => !keep.has(share.item_id)).map(share => share.id) : [];
    const done = await run(async () => {
      for (const kind of new Set(items.map(item => item.kind))) { const each = items.filter(item => item.kind === kind); prepare(kind, each.length === 1 ? each[0].itemId : ''); }
      await sharing.inviteAll({ email, role, items, drop });
    }, editing ? added ? `Alterado. ${email} precisa aceitar o que é novo.` : 'Alterado.' : `Convite criado para ${email}. Envie o link para avisar a pessoa.`);
    if (!done) return;
    if (editing) { view.editing = ''; view.picks = startPicks(view.kind); render(); showNotice(notice); return; }
    const field = dialog.querySelector('[data-share-invite] [name=email]');
    if (field) field.value = '';
  }

  const listNames = shares => { const names = shares.map(labelOf).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })); return names.length > 3 ? `${names.slice(0, 3).join(', ')} e mais ${names.length - 3}` : names.join(', '); };
  const groupBy = (shares, keyOf) => { const groups = new Map(); for (const share of shares) { const key = keyOf(share); groups.set(key, [...(groups.get(key) || []), share]); } return [...groups.values()]; };
  const summaryOf = shares => { const whole = shares.find(share => !share.item_id); return whole ? labelOf(whole) : listNames(shares); };
  /** Uma pessoa e tudo o que ela recebeu de um módulo. */
  const accessRow = shares => {
    const [first] = shares, ids = shares.map(share => share.id).join(' '), waiting = shares.filter(share => share.status === 'pending').length;
    return `<li class="share-row"><div class="share-who"><strong>${esc(first.invitee_name || first.invitee_email)}</strong><span>${esc(summaryOf(shares))}${waiting ? ` · ${waiting === shares.length ? 'Convite ainda não aceito' : `${waiting} ainda não ${waiting === 1 ? 'aceito' : 'aceitos'}`}` : ''}</span></div>
      ${roleSelect(shares.some(share => share.role === 'edit') ? 'edit' : 'view', `data-share-role="${esc(ids)}" aria-label="Permissão de ${esc(first.invitee_email)}"`)}
      <button type="button" class="rp-secondary-btn rp-btn-sm" data-share-action="change" data-email="${esc(first.invitee_email)}" data-kind="${esc(first.kind)}" aria-label="Alterar o que ${esc(first.invitee_email)} recebe">Alterar</button>
      <button type="button" class="rp-icon-btn" data-share-action="revoke" data-id="${esc(ids)}" aria-label="Remover acesso de ${esc(first.invitee_email)}" title="Remover acesso">${CLOSE_ICON}</button></li>`;
  };
  const personRow = share => `<li class="share-row">
    <div class="share-who"><strong>${esc(share.invitee_name || share.invitee_email)}</strong><span>${share.invitee_name ? `${esc(share.invitee_email)}` : ''}${share.status === 'pending' ? `${share.invitee_name ? ' · ' : ''}Convite ainda não aceito` : ''}</span></div>
    ${roleSelect(share.role, `data-share-role="${esc(share.id)}" aria-label="Permissão de ${esc(share.invitee_email)}"`)}
    <button type="button" class="rp-icon-btn" data-share-action="revoke" data-id="${esc(share.id)}" aria-label="Remover acesso de ${esc(share.invitee_email)}" title="Remover acesso">${CLOSE_ICON}</button></li>`;
  const inviteForm = (extra, { editing = '', role = 'view', submit = 'Convidar' } = {}) => `<form class="share-invite" data-share-invite>${extra}
      ${editing ? '' : '<label class="share-email"><span>E-mail da pessoa</span><input type="email" name="email" required maxlength="320" autocomplete="email" placeholder="nome@exemplo.com"></label>'}
      <label><span>Permissão</span>${roleSelect(role, 'name="role"')}</label>
      <button type="submit" class="rp-primary-btn">${submit}</button></form>`;
  const head = (title, detail) => `<header class="rp-modal-head"><div><h2 id="share-title">${title}</h2>${detail ? `<p>${detail}</p>` : ''}</div><button type="button" class="rp-icon-btn" data-share-action="close" aria-label="Fechar">${CLOSE_ICON}</button></header>`;
  const status = () => `<p class="share-status" data-share-status role="status">${esc(notice)}</p><p class="share-status share-progress" data-share-progress role="status">${esc(progressText())}</p>`;
  const offline = () => sharing.available() === false ? '<p class="share-status" data-error="true">O compartilhamento ainda não foi ativado no servidor.</p>' : '';

  function itemMarkup() {
    const { kind, id, title, parents } = view, shares = sharing.outgoing().filter(share => share.kind === kind && share.item_id === id), inherited = sharing.sharesFor(kind, id, parents).filter(share => share.item_id !== id);
    return `${head('Compartilhar', `${ONE_TEXT[kind]}: ${esc(title)}`)}${offline()}
      ${inviteForm('')}
      <p class="share-help">“Pode ver” só permite ler. “Pode editar” permite alterar, e as mudanças aparecem para todos na hora. Excluir continua só com você.${kind === 'prayer' ? ' Cada pessoa marca as próprias orações.' : ''}</p>
      ${status()}
      ${shares.length ? `<ul class="share-list">${shares.map(personRow).join('')}</ul><button type="button" class="rp-secondary-btn" data-share-action="link">Enviar link do convite</button>` : ''}
      ${inherited.length ? `<h3>Também têm acesso</h3><ul class="share-list">${inherited.map(share => `<li class="share-row"><div class="share-who"><strong>${esc(share.invitee_name || share.invitee_email)}</strong><span>Você compartilhou ${share.item_id ? `“${esc(share.title)}”` : ALL_TEXT[kind]} · ${ROLE_TEXT[share.role].toLowerCase()}</span></div></li>`).join('')}</ul>` : ''}
      ${historyButton(kind, id, title, parents)}`;
  }
  function receivedMarkup() {
    const { kind, id, title, parents } = view, info = sharing.info(kind, id, parents), shares = sharing.received(kind, id, parents);
    if (!info) return '';
    return `${head(esc(title), `Compartilhado por ${esc(info.ownerName)}; ${RECEIVED_TEXT[info.role]}.`)}
      <p class="share-help">${info.canEdit ? 'O que você mudar aparece para todos na hora.' : 'Para fazer alterações, peça permissão de edição a quem compartilhou.'}${LIST_KEYS[kind] ? ' Uma cópia fica só sua e deixa de acompanhar o original.' : ''}</p>
      ${status()}
      <div class="share-actions">${historyButton(kind, id, title, parents)}${LIST_KEYS[kind] ? '<button type="button" class="rp-secondary-btn" data-share-action="copy">Fazer uma cópia minha</button>' : ''}
      ${shares.map(share => `<button type="button" class="rp-secondary-btn is-danger" data-share-action="leave" data-id="${esc(share.id)}">Sair de “${esc(labelOf(share))}”</button>`).join('')}</div>`;
  }
  function nodeMarkup(node, path) {
    const inner = node.children?.length;
    return `<li class="share-node" data-share-title="${esc(plain(`${node.title} ${node.detail || ''}`))}"><div class="share-node-row">
      <label><input type="checkbox" data-share-node="${path}"><span><strong>${esc(node.title)}</strong>${node.detail ? `<small>${esc(node.detail)}</small>` : ''}</span></label>
      ${inner ? `<button type="button" class="rp-icon-btn share-node-toggle" data-share-action="expand" data-path="${path}" aria-expanded="false" aria-label="Mostrar o que há em ${esc(node.title)}">${CHEVRON}</button>` : ''}</div>
      ${inner ? `<ul hidden>${node.children.map((child, index) => nodeMarkup(child, `${path}.${index}`)).join('')}</ul>` : ''}</li>`;
  }
  function pickerMarkup() {
    const { kind } = view, { mode } = currentPick(), total = flatten(view.nodes = shareCatalog(kind)).length;
    const option = (value, title, detail) => `<label class="share-scope"><input type="radio" name="scope" value="${value}"${mode === value ? ' checked' : ''}><span><strong>${title}</strong><small>${detail}</small></span></label>`;
    const tabs = view.fixed ? '' : `<div class="share-kind-tabs" role="group" aria-label="Módulo">${KINDS.map(each => `<button type="button" data-share-action="kind" data-kind="${each}" aria-pressed="${each === kind}">${KIND_LABELS[each]}${pickedItems(each).length ? '<span class="share-dot" title="Tem itens escolhidos"></span>' : ''}</button>`).join('')}</div>`;
    return `${tabs}<fieldset class="share-scopes"><legend>O que compartilhar</legend>
      ${option('all', 'Tudo', `${ALL_TEXT[kind][0].toUpperCase()}${ALL_TEXT[kind].slice(1)}, com o que você criar depois`)}
      ${option('some', 'Só uma parte', PART_TEXT[kind])}</fieldset>
      ${mode !== 'some' ? '' : !total ? `<p class="share-help share-wide">${EMPTY_TEXT[kind]}</p>` : `<div class="share-picker">
        <div class="share-picker-head">${total >= SEARCH_FROM ? `<input type="search" data-share-search placeholder="Buscar…" aria-label="Buscar o que compartilhar" value="${esc(view.search || '')}">` : ''}<span data-share-picked role="status"></span></div>
        <ul class="share-tree">${view.nodes.map((node, index) => nodeMarkup(node, String(index))).join('')}</ul></div>`}`;
  }
  /** Atualiza marcas, contagem e filtro sem redesenhar a lista. */
  function syncPicker() {
    const tree = dialog?.querySelector('.share-tree');
    if (!tree) return;
    const { ids } = currentPick(), term = plain(view.search).trim(), open = view.open ||= new Set();
    const paint = (nodes, list, prefix, covered, matchedAbove) => {
      let any = false;
      nodes.forEach((node, index) => {
        const path = `${prefix}${index}`, element = list.children[index], input = element.querySelector('input'), inner = element.querySelector(':scope > ul'), state = nodeState(node, ids, covered);
        input.checked = state.checked; input.indeterminate = state.partial; input.disabled = covered;
        const matched = matchedAbove || !term || element.dataset.shareTitle.includes(term);
        const inside = inner ? paint(node.children, inner, `${path}.`, covered || Boolean(node.id && ids.has(node.id)), matched) : false;
        element.hidden = !matched && !inside;
        any ||= !element.hidden;
        if (inner) { inner.hidden = !(open.has(path) || (term && inside && !matched)); element.querySelector('.share-node-toggle').setAttribute('aria-expanded', String(!inner.hidden)); }
      });
      return any;
    };
    const any = paint(view.nodes, tree, '', false, false), chosen = pickedItems(view.kind).length;
    dialog.querySelector('[data-share-picked]').textContent = !any ? 'Nada encontrado' : chosen ? `${chosen} ${chosen === 1 ? 'selecionado' : 'selecionados'}` : 'Nada selecionado';
  }
  function moduleMarkup() {
    const { kind, fixed, editing } = view, groups = groupBy(sharing.outgoing().filter(share => share.kind === kind), share => share.invitee_email), current = editing ? groups.find(([share]) => share.invitee_email === editing) : null;
    if (editing && !current) return '';
    return `${head(editing ? 'Alterar compartilhamento' : 'Compartilhar', editing ? `${KIND_LABELS[kind]} · ${esc(current[0].invitee_name || editing)}` : fixed ? KIND_LABELS[kind] : 'Escolha em cada módulo o que quer compartilhar.')}${offline()}
      ${inviteForm(pickerMarkup(), { editing, submit: editing ? 'Salvar' : 'Convidar', role: current?.some(share => share.role === 'edit') ? 'edit' : 'view' })}
      ${status()}
      ${editing ? '<button type="button" class="rp-secondary-btn" data-share-action="cancel-edit">Cancelar</button>' : ''}
      ${!editing && groups.length ? `<h3>Quem tem acesso a algo daqui</h3><ul class="share-list">${groups.map(accessRow).join('')}</ul><button type="button" class="rp-secondary-btn" data-share-action="link">Enviar link do convite</button>` : ''}
      <p class="share-help">“Pode ver” só permite ler. “Pode editar” permite alterar, e as mudanças aparecem para todos na hora.${kind === 'prayer' ? ' Cada pessoa marca as próprias orações.' : ''}</p>`;
  }
  function centerMarkup() {
    const pending = groupBy(sharing.pending(), share => `${share.owner_id}|${share.kind}`), received = groupBy(sharing.incoming(), share => `${share.owner_id}|${share.kind}`), mine = groupBy(sharing.outgoing(), share => share.kind);
    const idsOf = shares => esc(shares.map(share => share.id).join(' ')), roleOf = shares => RECEIVED_TEXT[shares.some(share => share.role === 'edit') ? 'edit' : 'view'];
    const { failed } = sharing.progress();
    return `${head('Compartilhamentos', '')}${offline()}${status()}
      ${failed.length ? `<p class="share-status" data-error="true">Não foi possível enviar: ${failed.slice(0, 5).map(item => `“${esc(item.title || KIND_LABELS[item.kind])}” (${esc(item.reason)})`).join(', ')}${failed.length > 5 ? ` e mais ${failed.length - 5}` : ''}.</p>` : ''}
      ${pending.length ? `<h3>Convites para você</h3><ul class="share-list">${pending.map(shares => `<li class="share-row"><div class="share-who"><strong>${esc(summaryOf(shares))}</strong><span>${KIND_LABELS[shares[0].kind]} · de ${esc(nameOf(shares[0]))} (${esc(shares[0].owner_email)}) · ${roleOf(shares)}</span></div><button type="button" class="rp-secondary-btn rp-btn-sm" data-share-action="decline" data-id="${idsOf(shares)}">Recusar</button><button type="button" class="rp-primary-btn rp-btn-sm" data-share-action="accept" data-id="${idsOf(shares)}">Aceitar</button></li>`).join('')}</ul>` : ''}
      <h3>Compartilhados com você</h3>
      ${received.length ? `<ul class="share-list">${received.map(shares => `<li class="share-row"><button type="button" class="share-who share-open" data-share-action="open" data-id="${idsOf(shares)}"><strong>${esc(summaryOf(shares))}</strong><span>${KIND_LABELS[shares[0].kind]} · de ${esc(nameOf(shares[0]))} · ${roleOf(shares)}</span></button><button type="button" class="rp-secondary-btn rp-btn-sm" data-share-action="leave" data-id="${idsOf(shares)}">Sair</button></li>`).join('')}</ul>` : '<p class="share-help">Nada por enquanto. Os convites aparecem aqui e na tela inicial.</p>'}
      <h3>Compartilhados por você</h3>
      ${mine.length ? `<ul class="share-list">${mine.map(shares => { const people = groupBy(shares, share => share.invitee_email); return `<li class="share-row"><div class="share-who"><strong>${KIND_LABELS[shares[0].kind]}</strong><span>${people.map(list => `${esc(list[0].invitee_name || list[0].invitee_email)}: ${esc(summaryOf(list))}`).join('<br>')}</span></div><button type="button" class="rp-secondary-btn rp-btn-sm" data-share-action="manage" data-kind="${esc(shares[0].kind)}">Gerenciar</button></li>`; }).join('')}</ul>` : '<p class="share-help">Você ainda não compartilhou nada.</p>'}
      <div class="share-actions"><button type="button" class="rp-primary-btn" data-share-action="all">Compartilhar conteúdo</button><button type="button" class="rp-secondary-btn share-history" data-share-history="">${HISTORY_ICON}Alterações recentes</button></div>`;
  }
  function render() {
    if (!dialog?.open || !view) return;
    const active = document.activeElement, field = dialog.contains(active) ? active.name : '', form = dialog.querySelector('[data-share-invite]');
    const typed = form && !view.fresh && { email: form.elements.email?.value || '', role: form.elements.role.value, scroll: dialog.querySelector('.share-tree')?.scrollTop || 0, top: dialog.querySelector('.share-card').scrollTop };
    const radio = field === 'scope' ? active.value : '', nodeField = active?.dataset?.shareNode, searching = active?.matches?.('[data-share-search]') && [active.selectionStart, active.selectionEnd];
    view.fresh = false;
    const markup = { item: itemMarkup, received: receivedMarkup, module: moduleMarkup, center: centerMarkup }[view.type]();
    if (!markup) { dialog.close(); return; }
    dialog.innerHTML = `<div class="app-modal-card share-card">${markup}</div>`;
    const next = dialog.querySelector('[data-share-invite]');
    if (typed && next) {
      if (next.elements.email) next.elements.email.value = typed.email;
      next.elements.role.value = typed.role;
      if (radio) next.querySelector(`[name=scope][value="${radio}"]`)?.focus({ preventScroll: true });
      else if (field) next.elements[field]?.focus?.({ preventScroll: true });
    }
    syncPicker();
    const tree = dialog.querySelector('.share-tree');
    if (nodeField) dialog.querySelector(`[data-share-node="${nodeField}"]`)?.focus({ preventScroll: true });
    if (searching) { const input = dialog.querySelector('[data-share-search]'); input?.focus({ preventScroll: true }); input?.setSelectionRange(...searching); }
    if (typed) { if (tree) tree.scrollTop = typed.scroll; dialog.querySelector('.share-card').scrollTop = typed.top; }
  }
  const moduleView = (kind, { email = '', fixed = true } = {}) => ({ type: 'module', kind, fixed, editing: email, picks: fixed ? startPicks(kind, email) : {}, fresh: true });
  function show(next) {
    if (!sharing.signedIn()) { showToast('Entre na sua conta e conecte-se à internet para compartilhar.'); return; }
    ensureDialog();
    view = next; notice = '';
    if (!dialog.open) dialog.showModal();
    dialog.innerHTML = '';
    render();
    // No módulo, a escolha vem primeiro; no celular, o teclado a esconderia.
    if (next.type === 'item') dialog.querySelector('[data-share-invite] [name=email]')?.focus();
  }
  function open({ kind, id = '', title = '', parents = [] }) {
    if (!id) show(moduleView(kind));
    else show({ type: isReceived(id) ? 'received' : 'item', kind, id, title: title || 'Sem título', parents });
  }
  const openCenter = () => show({ type: 'center' });

  function onAction(button) {
    const { shareAction: action, id = '' } = button.dataset, ids = id.split(' ').filter(Boolean), shares = [...sharing.outgoing(), ...sharing.incoming(), ...sharing.pending()].filter(item => ids.includes(item.id)), [share] = shares;
    const actions = {
      close: () => dialog.close(),
      all: () => show(moduleView('prayer', { fixed: false })),
      kind: () => { view.kind = button.dataset.kind; view.search = ''; view.open = new Set(); render(); },
      expand: () => { const { path } = button.dataset; view.open ||= new Set(); if (!view.open.delete(path)) view.open.add(path); syncPicker(); },
      change: () => show(moduleView(button.dataset.kind, { email: button.dataset.email })),
      'cancel-edit': () => show(moduleView(view.kind)),
      manage: () => show(moduleView(button.dataset.kind)),
      accept: () => void run(() => sharing.acceptAll(ids), 'Convite aceito. O conteúdo já está nas suas telas; o que ainda estiver sendo enviado chega sozinho.'),
      decline: () => void run(() => sharing.removeAll(ids), 'Convite recusado.'),
      open: () => { if (share) { dialog.close(); openItem(shares.length > 1 ? { ...share, item_id: '' } : share); } },
      leave: () => share && confirmDialog({ title: `Sair de “${summaryOf(shares)}”?`, message: `O conteúdo de ${nameOf(share)} sai das suas telas. Para voltar, você precisa de outro convite.`, confirmLabel: 'Sair', onConfirm: () => void run(() => sharing.removeAll(ids), 'Você saiu do compartilhamento.') }),
      revoke: () => share && confirmDialog({ title: 'Remover este acesso?', message: `${share.invitee_name || share.invitee_email} deixa de ver “${summaryOf(shares)}”.`, confirmLabel: 'Remover', onConfirm: () => void run(() => sharing.removeAll(ids), 'Acesso removido.') }),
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

  // Andamento do envio: quem compartilhou sabe quando pode fechar o app.
  let wasBulk = false;
  function progressText() {
    const { active, total, sent } = sharing.progress();
    return active && total >= BULK ? `Enviando o que você compartilhou: ${sent} de ${total}. Mantenha o app aberto até terminar; se ele fechar, o envio continua quando você voltar.` : '';
  }
  function syncProgress() {
    const { active, total, sent, failed } = sharing.progress(), text = progressText(), line = dialog?.querySelector('[data-share-progress]');
    if (line) line.textContent = text;
    let pill = document.getElementById('share-sending');
    if (text) {
      wasBulk = true;
      if (!pill) { pill = document.createElement('div'); pill.id = 'share-sending'; pill.className = 'share-sending'; pill.innerHTML = '<span></span><progress></progress>'; document.body.append(pill); }
      pill.firstChild.textContent = `Enviando compartilhamento: ${sent} de ${total}. Mantenha o app aberto.`;
      pill.lastChild.max = total; pill.lastChild.value = sent;
      return;
    }
    pill?.remove();
    if (active || !wasBulk) return;
    wasBulk = false;
    if (failed.length) showNotice(`${failed.length} ${failed.length === 1 ? 'item não pôde' : 'itens não puderam'} ser enviado${failed.length === 1 ? '' : 's'}. Veja em Conta > Compartilhamentos.`, true);
    else if (dialog?.open && ['module', 'item'].includes(view?.type)) showNotice('Tudo foi enviado. Quem aceitou o convite já pode ver.');
    else showToast('Tudo o que você compartilhou foi enviado.');
  }

  /** Aviso de convites na tela inicial e no menu da conta. */
  function syncNotices() {
    const pending = groupBy(sharing.pending(), share => `${share.owner_id}|${share.kind}`), home = document.querySelector('#home-screen .home-main');
    for (const button of document.querySelectorAll('[data-share-module]')) {
      const { shareKind } = button.dataset;
      button.dataset.count = peopleCount(shareKind) || '';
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
      banner.innerHTML = `<span>${PEOPLE_ICON}<span>${pending.length === 1 ? `<strong>${esc(nameOf(first[0]))}</strong> quer compartilhar ${first.length > 1 && first.every(share => share.item_id) ? `${first.length} itens de ${KIND_LABELS[first[0].kind]}` : first[0].item_id ? `“${esc(first[0].title)}”` : ALL_TEXT[first[0].kind]} com você.` : `Você tem <strong>${pending.length} convites</strong> de compartilhamento.`}</span></span><button type="button" class="rp-primary-btn rp-btn-sm" data-share-center>Ver ${pending.length === 1 ? 'convite' : 'convites'}</button>`;
    }
    const fresh = sharing.pending().filter(share => !seenInvites.has(share.id));
    if (fresh.length && !document.body.classList.contains('home-screen-open') && !dialog?.open) showToast(`${nameOf(fresh[0])} compartilhou algo com você.`, { actionLabel: 'Ver', onAction: openCenter, durationMs: 8000 });
    seenInvites = new Set(sharing.pending().map(share => share.id));
  }

  function openHistory(subject) {
    if (!sharing.signedIn()) { showToast('Entre na sua conta e conecte-se à internet para ver o histórico.'); return; }
    history.open(subject);
  }
  document.addEventListener('click', event => {
    const past = event.target.closest?.('[data-share-history]');
    if (past) { past.closest('[popover]')?.hidePopover?.(); openHistory({ kind: past.dataset.shareHistory, id: past.dataset.shareId, title: past.dataset.shareTitle }); return; }
    const trigger = event.target.closest?.('[data-share-kind]');
    if (trigger) { trigger.closest('[popover]')?.hidePopover?.(); open({ kind: trigger.dataset.shareKind, id: trigger.dataset.shareId, title: trigger.dataset.shareTitle, parents: (trigger.dataset.shareParents || '').split(' ').filter(Boolean) }); return; }
    if (event.target.closest?.('[data-share-center]')) openCenter();
  });

  return { badge, isShared, moduleButton, attributes, label, isReceived, hasHistory, historyAttributes, openHistory, open, openCenter, syncNotices, syncProgress, refresh: () => { syncNotices(); render(); }, canEdit: sharing.canEdit };
}
