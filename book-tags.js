// Tags dos livros: lista, troca de nome e exclusão em todos os livros de uma vez.
export const TAG_MAX_LENGTH = 40;

export function normalizeTags(raw) {
  const source = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];
  const seen = new Set();
  const result = [];
  for (const entry of source) {
    const cleaned = String(entry ?? '').trim().replace(/\s+/g, ' ').slice(0, TAG_MAX_LENGTH);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= 24) break;
  }
  return result;
}

const keyOf = tag => String(tag || '').toLowerCase();
/** A vírgula separa tags nos campos do livro, então não entra no nome. */
const cleanName = value => normalizeTags([String(value || '').replace(/,/g, ' ')])[0] || '';
const booksLabel = count => `${count} ${count === 1 ? 'livro' : 'livros'}`;

/** Cada tag com os livros que a usam. `locked`: livros recebidos só para leitura. */
export function listTags(books, canEdit = () => true) {
  const map = new Map();
  for (const book of books) for (const tag of normalizeTags(book.tags)) {
    const entry = map.get(keyOf(tag)) || { key: keyOf(tag), name: tag, count: 0, locked: 0 };
    entry.count++;
    if (!canEdit(book)) entry.locked++;
    map.set(entry.key, entry);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/** Troca a tag `from` por `to` (vazio = tira) onde ela aparece. A data de edição fica como está, para a estante não mudar de ordem. */
export function replaceTag(books, from, to = '', canEdit = () => true) {
  const key = keyOf(from), name = cleanName(to), changes = [];
  const next = books.map(book => {
    const before = normalizeTags(book.tags);
    if (!before.some(tag => keyOf(tag) === key) || !canEdit(book)) return book;
    const after = normalizeTags(before.map(tag => keyOf(tag) === key ? name : keyOf(tag) === keyOf(name) ? name : tag));
    if (after.join('\n') === before.join('\n')) return book;
    changes.push({ id: book.id, before, after });
    return { ...book, tags: after };
  });
  return { books: next, changes };
}

/** Desfaz a troca, menos nos livros cujas tags mudaram depois dela. */
export function restoreTags(books, changes) {
  const byId = new Map(changes.map(change => [change.id, change]));
  return books.map(book => {
    const change = byId.get(book.id);
    return change && normalizeTags(book.tags).join('\n') === change.after.join('\n') ? { ...book, tags: change.before } : book;
  });
}

const EDIT_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>';
const DELETE_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>';
export const TAG_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="7.8" cy="7.8" r="1.2"/></svg>';

/** `onApply(novosLivros)` grava e devolve falso se não conseguiu; `onRenamed(de, para)` avisa a tela. */
export function openTagManager({ getBooks, canEdit, escapeHtml, confirmDialog, showToast, onApply, onRenamed = () => {}, onClose = () => {} }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'app-modal-dialog bs-modal-dialog bs-tag-manager';
  dialog.setAttribute('aria-labelledby', 'bs-tag-manager-title');
  dialog.innerHTML = `
    <div class="app-modal-card bs-modal-card">
      <div class="rp-modal-head">
        <h2 id="bs-tag-manager-title">Tags dos livros</h2>
        <button type="button" class="rp-icon-btn" data-tag-close aria-label="Fechar">✕</button>
      </div>
      <div data-tag-list></div>
    </div>
  `;
  const host = dialog.querySelector('[data-tag-list]');
  let editing = '';
  const tags = () => listTags(getBooks(), canEdit);
  const rowOf = key => [...host.querySelectorAll('[data-tag-row]')].find(row => row.dataset.tagRow === key);

  function draw(focusKey = '') {
    const list = tags();
    host.innerHTML = list.length ? `<ul class="bs-tag-manager-list">${list.map(tag => {
      const name = escapeHtml(tag.name), row = `<li class="bs-tag-manager-row" data-tag-row="${escapeHtml(tag.key)}">`;
      if (tag.key === editing) return `${row}
        <form class="bs-tag-manager-form" novalidate>
          <input type="text" maxlength="${TAG_MAX_LENGTH}" value="${name}" aria-label="Novo nome da tag ${name}" aria-describedby="bs-tag-manager-hint" enterkeyhint="done" autocomplete="off">
          <button type="button" class="rp-secondary-btn rp-btn-sm" data-tag-cancel>Cancelar</button>
          <button type="submit" class="rp-primary-btn rp-btn-sm">Salvar</button>
          <p id="bs-tag-manager-hint" class="rp-field-hint" role="status"></p>
        </form></li>`;
      const editable = tag.count > tag.locked;
      return `${row}
        <span class="bs-tag-manager-name"># ${name}</span>
        <span class="bs-tag-manager-count">${booksLabel(tag.count)}${tag.locked ? ` · ${editable ? `${tag.locked} ` : ''}só para leitura` : ''}</span>
        ${editable ? `<button type="button" class="rp-icon-btn" data-tag-rename aria-label="Renomear a tag ${name}" title="Renomear">${EDIT_ICON}</button>
        <button type="button" class="rp-icon-btn is-danger" data-tag-delete aria-label="Excluir a tag ${name}" title="Excluir">${DELETE_ICON}</button>` : ''}</li>`;
    }).join('')}</ul>` : '<p class="bs-tag-manager-empty">Nenhum livro tem tags. Para criar uma, abra um livro e toque em “+ Tag”.</p>';
    const input = host.querySelector('input');
    if (input) { input.focus(); input.select(); }
    else if (focusKey) (rowOf(focusKey)?.querySelector('button') || dialog.querySelector('[data-tag-close]')).focus();
  }

  function apply(from, to, message) {
    const { books, changes } = replaceTag(getBooks(), from, to, canEdit);
    if (changes.length) {
      if (!onApply(books)) return false;
      showToast(message(changes.length), { actionLabel: 'Desfazer', durationMs: 8000, onAction: () => { if (onApply(restoreTags(getBooks(), changes)) && dialog.isConnected) { editing = ''; draw(keyOf(from)); } } });
    }
    return true;
  }

  function save(input) {
    const from = editing, typed = cleanName(input.value);
    if (!typed) { input.focus(); return; }
    // Ao juntar, vale a grafia da tag que já existia.
    const old = tags().find(tag => tag.key === from), merged = keyOf(typed) !== from && tags().find(tag => tag.key === keyOf(typed)), name = merged?.name || typed;
    onRenamed(from, keyOf(name));
    if (!apply(from, name, count => merged ? `“${old?.name || from}” e “${name}” viraram uma tag só.` : `Tag renomeada para “${name}” em ${booksLabel(count)}.`)) return;
    editing = '';
    draw(keyOf(name));
  }

  host.addEventListener('input', event => {
    const name = cleanName(event.target.value), other = keyOf(name) !== editing && tags().find(tag => tag.key === keyOf(name)), submit = host.querySelector('[type="submit"]');
    host.querySelector('#bs-tag-manager-hint').textContent = other ? `Já existe a tag “${other.name}”. As duas vão virar uma só.` : '';
    submit.textContent = other ? 'Juntar' : 'Salvar';
    submit.disabled = !name;
  });
  host.addEventListener('submit', event => { event.preventDefault(); save(host.querySelector('input')); });
  host.addEventListener('click', event => {
    const key = event.target.closest('[data-tag-row]')?.dataset.tagRow;
    if (event.target.closest('[data-tag-cancel]')) { editing = ''; draw(key); }
    else if (event.target.closest('[data-tag-rename]')) { editing = key; draw(); }
    else if (event.target.closest('[data-tag-delete]')) {
      const tag = tags().find(item => item.key === key);
      if (!tag) { draw(); return; }
      confirmDialog({
        title: `Excluir a tag “${tag.name}”?`,
        message: `Ela sai de ${booksLabel(tag.count - tag.locked)}. Nenhum livro é apagado.`,
        confirmLabel: 'Excluir tag',
        onConfirm: () => { if (apply(key, '', count => `Tag “${tag.name}” retirada de ${booksLabel(count)}.`)) { editing = ''; draw(key); } }
      });
    }
  });
  // Esc com um nome em edição cancela só a edição. Na janela, para vir antes do Esc geral do app.
  const onKeydown = event => {
    if (event.key !== 'Escape' || !editing || !dialog.contains(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const key = editing;
    editing = '';
    draw(key);
  };
  window.addEventListener('keydown', onKeydown, true);
  dialog.querySelector('[data-tag-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    window.removeEventListener('keydown', onKeydown, true);
    dialog.remove();
    onClose();
  });
  document.body.append(dialog);
  draw();
  dialog.showModal();
}
