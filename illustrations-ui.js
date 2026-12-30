// Telas do banco de ilustrações: a aba na biblioteca, a janela de edição e a escolha dentro do esboço.
import { createIllustrationStore, createUsageIndex, filterIllustrations, itemCredit, itemTitle, parseThemes, themeCounts, QUOTE, STORY } from './illustrations.js';
import { normalizeSearchText } from './quick-search.js';

const svg = (body, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const BULB = '<path d="M9 17.5h6M10 21h4"/><path d="M8.5 14.6a6.3 6.3 0 1 1 7 0c-.6.5-.9 1.2-.9 2.9H9.4c0-1.7-.3-2.4-.9-2.9Z"/>';
export const ILLUSTRATION_ICON = svg(BULB, 18);
const ICONS = { empty: svg(BULB, 28), close: svg('<path d="M18 6 6 18M6 6l12 12"/>', 14), plus: svg('<path d="M12 5v14M5 12h14"/>') };
const KINDS = { [STORY]: 'História', [QUOTE]: 'Citação' };
const PAGE = 60;
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export function createIllustrations({ escapeHtml, confirmDialog, showToast, copyText, isReadOnly = () => false, getSermons, describeSermon, openSermon, getBooks = () => [], onChange = () => {} }) {
  const store = createIllustrationStore(), usageOf = createUsageIndex();
  const esc = value => escapeHtml(String(value ?? ''));
  const view = { query: '', kind: '', theme: '', limit: PAGE };
  let host = null, refreshPicker = null;

  const chip = (action, value, label, active, count) => `<button type="button" class="il-chip" data-il="${action}" data-value="${esc(value)}" aria-pressed="${active}">${esc(label)}${count === undefined ? '' : ` <span>${count}</span>`}</button>`;
  // Os filtros da aba e da janela de escolha são os mesmos.
  function filtersMarkup(state, items) {
    const themes = themeCounts(items);
    if (state.theme && !themes.some(([theme]) => theme === state.theme)) state.theme = '';
    return `<div class="il-chips" role="group" aria-label="Filtrar">${[['', 'Todas'], [STORY, 'Histórias'], [QUOTE, 'Citações']].map(([id, label]) => chip('kind', id, label, state.kind === id)).join('')}${themes.length ? '<i class="il-chips-divider" aria-hidden="true"></i>' : ''}${themes.map(([theme, count]) => chip('theme', theme, theme, state.theme === theme, count)).join('')}</div>`;
  }
  function applyFilter(state, button) {
    const { il: action, value } = button.dataset;
    if (action === 'kind') state.kind = value;
    else if (action === 'theme') state.theme = state.theme === value ? '' : value;
    else if (action === 'more') state.limit += PAGE;
    else return false;
    if (action !== 'more') state.limit = PAGE;
    return true;
  }
  // Redesenha guardando a rolagem dos temas e o foco do teclado.
  function redrawFilters(root, markup) {
    const old = root.querySelector('.il-chips'), left = old?.scrollLeft || 0, focused = old?.contains(document.activeElement) ? [document.activeElement.dataset.il, document.activeElement.dataset.value] : null;
    root.querySelector('[data-il-filters]').innerHTML = markup;
    root.querySelector('.il-chips').scrollLeft = left;
    if (focused) [...root.querySelectorAll('.il-chip')].find(button => button.dataset.il === focused[0] && button.dataset.value === focused[1])?.focus({ preventScroll: true });
  }
  // Resumida, a história não gasta as poucas linhas com espaços em branco.
  const textMarkup = item => `<span class="il-text">${esc(item.text.replace(/\n\s*\n/g, '\n'))}</span>`;
  const creditMarkup = item => itemCredit(item) ? `<span class="il-credit">${esc(itemCredit(item))}</span>` : '';
  const headMarkup = item => `<span class="il-kind">${KINDS[item.kind]}</span>${item.title ? `<strong class="il-title">${esc(item.title)}</strong>` : ''}`;
  const themesMarkup = item => item.themes.length ? `<span class="il-themes">${item.themes.map(theme => `<i>${esc(theme)}</i>`).join('')}</span>` : '';
  const moreMarkup = left => left > 0 ? `<button type="button" class="rp-secondary-btn il-more" data-il="more">Mostrar mais ${Math.min(left, PAGE)}</button>` : '';
  const sermonLink = sermon => { const { title, meta } = describeSermon(sermon); return `<button type="button" class="il-sermon" data-il="sermon" data-id="${esc(sermon.id)}"><span>${esc(title)}</span>${meta ? `<small>${esc(meta)}</small>` : ''}</button>`; };

  function mutate(action) {
    if (isReadOnly()) { showToast('Conecte-se à internet para alterar suas ilustrações.'); return false; }
    try { action(); } catch (error) { showToast(saveError(error)); return false; }
    changed();
    return true;
  }
  const saveError = error => error?.name === 'QuotaExceededError' ? 'Não há espaço neste navegador para salvar.' : error.message;
  function changed() { render(); refreshPicker?.(); onChange(); }

  /* Aba na biblioteca */
  function cardMarkup(item, used) {
    const shown = used.slice(0, used.length > 3 ? 2 : 3), left = used.length - shown.length;
    return `<article class="il-card">
      <button type="button" class="il-card-main" data-il="open" data-id="${esc(item.id)}" aria-label="Abrir: ${esc(itemTitle(item))}">${headMarkup(item)}${textMarkup(item)}${creditMarkup(item)}${themesMarkup(item)}</button>
      <div class="il-usage">${used.length ? `<span class="il-usage-label">Usada em</span>${shown.map(sermonLink).join('')}${left ? `<button type="button" class="il-sermon is-more" data-il="open" data-id="${esc(item.id)}">Mais ${left}</button>` : ''}` : '<span class="il-usage-label">Ainda não usada</span>'}</div>
    </article>`;
  }
  function render() {
    if (!host || host.hidden) return;
    const items = store.items();
    host.classList.toggle('is-empty', !items.length);
    if (!items.length) {
      host.innerHTML = `<div class="rp-empty-state"><span class="rp-empty-icon">${ICONS.empty}</span><h2>Guarde histórias e citações</h2><p>Organize por tema, coloque no esboço com um toque e veja em quais sermões cada uma já foi usada.</p><button type="button" class="rp-primary-btn" data-il="new">Guardar a primeira</button></div>`;
      return;
    }
    if (!host.querySelector('[data-il-list]')) host.innerHTML = '<div class="il-toolbar"><input type="search" class="rp-search-input" data-il-search placeholder="Buscar por palavra, autor ou tema" aria-label="Buscar ilustrações"></div><div data-il-filters></div><div data-il-list></div>';
    const search = host.querySelector('[data-il-search]');
    if (search.value !== view.query) search.value = view.query;
    redrawFilters(host, filtersMarkup(view, items));
    const found = filterIllustrations(items, view), shown = found.slice(0, view.limit), usage = usageOf(shown, getSermons());
    host.querySelector('[data-il-list]').innerHTML = found.length
      ? `<div class="il-grid">${shown.map(item => cardMarkup(item, usage.get(item.id))).join('')}</div>${moreMarkup(found.length - shown.length)}`
      : '<div class="rp-empty-inline"><p>Nada encontrado com esses filtros.</p><button type="button" class="rp-secondary-btn" data-il="clear">Limpar filtros</button></div>';
  }
  function mount(element) {
    host = element;
    host.addEventListener('input', event => { if (event.target.matches('[data-il-search]')) { view.query = event.target.value; view.limit = PAGE; render(); } });
    host.addEventListener('click', event => {
      const button = event.target.closest('[data-il]');
      if (!button) return;
      const { il: action, id } = button.dataset;
      if (applyFilter(view, button)) render();
      else if (action === 'clear') { Object.assign(view, { query: '', kind: '', theme: '', limit: PAGE }); render(); host.querySelector('[data-il-search]').focus(); }
      else if (action === 'new') openEditor();
      else if (action === 'open') openItem(id);
      else if (action === 'sermon') openSermon(id);
    });
  }

  /* Janelas */
  function makeDialog(markup, className = '') {
    const dialog = document.createElement('dialog');
    dialog.className = `app-modal-dialog rp-modal-dialog il-dialog ${className}`;
    dialog.innerHTML = markup;
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove());
    dialog.addEventListener('click', event => { if (event.target.closest('[data-il-cancel]')) dialog.close(); });
    dialog.showModal();
    return dialog;
  }
  const dialogHead = title => `<div class="rp-modal-head"><h2>${title}</h2><button type="button" class="rp-icon-btn" data-il-cancel aria-label="Fechar">${ICONS.close}</button></div>`;

  /** `onInsert` só vem do esboço: salvar também pode colocar o texto lá. */
  function openEditor(item = {}, { onInsert = null } = {}) {
    if (isReadOnly()) { showToast('Conecte-se à internet para alterar suas ilustrações.'); return; }
    const existing = Boolean(item.id), items = store.items(), known = themeCounts(items).map(([theme]) => theme), kind = item.kind === QUOTE ? QUOTE : STORY;
    const used = existing ? usageOf([item], getSermons()).get(item.id) : [], books = getBooks(), authors = [...new Set([...items.map(entry => entry.author), ...books.map(book => book.author)].filter(Boolean))];
    const options = values => values.map(value => `<option value="${esc(value)}"></option>`).join('');
    const dialog = makeDialog(`<form class="app-modal-card rp-modal-card" novalidate>
      ${dialogHead(existing ? 'Editar' : 'Guardar no banco')}
      <div class="il-kind-switch" role="radiogroup" aria-label="Tipo">${[STORY, QUOTE].map(id => `<label><input type="radio" name="kind" value="${id}"${id === kind ? ' checked' : ''}><span>${KINDS[id]}</span></label>`).join('')}</div>
      <label class="rp-field"><span>Título (opcional)</span><input name="title" maxlength="160" autocomplete="off" value="${esc(item.title)}"></label>
      <label class="rp-field"><span data-il-text-label></span><textarea name="text" rows="6" maxlength="20000">${esc(item.text)}</textarea></label>
      <div class="il-fields">
        <label class="rp-field"><span>Autor</span><input name="author" maxlength="160" autocomplete="off" list="il-authors" placeholder="Quem disse ou escreveu" value="${esc(item.author)}"></label>
        <label class="rp-field"><span>Livro ou fonte</span><input name="source" maxlength="240" autocomplete="off" list="il-books" placeholder="Livro, página ou site" value="${esc(item.source)}"></label>
      </div>
      <datalist id="il-authors">${options(authors)}</datalist><datalist id="il-books">${options(books.map(book => book.title))}</datalist>
      <label class="rp-field"><span>Temas</span><input name="themes" autocomplete="off" placeholder="Ex.: graça, perdão, família" value="${esc((item.themes || []).join(', '))}"></label>
      ${known.length ? `<div class="il-chips il-theme-picks" role="group" aria-label="Temas já usados">${known.map(theme => chip('pick', theme, theme, false)).join('')}</div>` : ''}
      ${used.length ? `<div class="il-used"><span class="il-usage-label">Usada em ${plural(used.length, 'sermão ou aula', 'sermões e aulas')}</span>${used.map(sermonLink).join('')}</div>` : ''}
      <p class="rp-modal-error" role="alert" hidden></p>
      <div class="il-actions">${existing ? '<button type="button" class="rp-secondary-btn is-danger" data-il="delete">Excluir</button><button type="button" class="rp-secondary-btn" data-il="copy">Copiar</button>' : ''}<span></span>${onInsert ? '<button type="submit" class="rp-secondary-btn">Só salvar</button><button type="submit" class="rp-primary-btn" value="insert">Salvar e inserir</button>' : '<button type="submit" class="rp-primary-btn">Salvar</button>'}</div>
    </form>`);
    const form = dialog.querySelector('form'), fields = form.elements;
    const picked = () => parseThemes(fields.themes.value, known);
    const sync = () => {
      const quote = fields.kind.value === QUOTE, chosen = new Set(picked());
      dialog.querySelector('[data-il-text-label]').textContent = quote ? 'Citação' : 'História';
      fields.text.placeholder = quote ? 'O trecho, sem aspas' : 'Conte a história como você a contaria';
      dialog.querySelectorAll('[data-il="pick"]').forEach(button => button.setAttribute('aria-pressed', String(chosen.has(button.dataset.value))));
    };
    sync();
    if (!existing) fields.text.focus();
    form.addEventListener('input', () => { sync(); dialog.querySelector('.rp-modal-error').hidden = true; });
    // O autor vem junto quando o livro está na estante.
    fields.source.addEventListener('change', () => { const book = books.find(entry => normalizeSearchText(entry.title) === normalizeSearchText(fields.source.value)); if (book?.author && !fields.author.value.trim()) fields.author.value = book.author; });
    form.addEventListener('click', event => {
      const button = event.target.closest('[data-il]');
      if (!button) return;
      const { il: action, value, id } = button.dataset;
      if (action === 'pick') { const themes = picked(); fields.themes.value = (themes.includes(value) ? themes.filter(theme => theme !== value) : [...themes, value]).join(', '); sync(); }
      else if (action === 'copy') void copyText([fields.text.value.trim(), itemCredit({ author: fields.author.value.trim(), source: fields.source.value.trim() })].filter(Boolean).join('\n— '));
      else if (action === 'sermon') { dialog.close(); openSermon(id); }
      else if (action === 'delete') confirmDialog({ title: `Excluir ${item.kind === QUOTE ? 'esta citação' : 'esta história'} do banco?`, message: used.length ? 'O texto continua nos sermões em que foi usado.' : '', confirmLabel: 'Excluir', onConfirm: () => {
        dialog.close();
        if (mutate(() => store.remove(item.id))) showToast('Excluída do banco.', { actionLabel: 'Desfazer', onAction: () => mutate(() => store.save(item)) });
      } });
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      let saved;
      try { saved = store.save({ ...item, ...Object.fromEntries(['kind', 'title', 'text', 'author', 'source', 'themes'].map(name => [name, fields[name].value])) }); }
      catch (error) { const box = dialog.querySelector('.rp-modal-error'); box.textContent = saveError(error); box.hidden = false; if (!fields.text.value.trim()) fields.text.focus(); return; }
      dialog.close();
      changed();
      if (event.submitter?.value === 'insert') onInsert(saved);
      else showToast(existing ? 'Alterações salvas.' : 'Guardada no banco.');
    });
  }
  function openItem(id) { const item = store.items().find(entry => entry.id === id); if (item) openEditor(item); }

  /** Janela aberta pelo esboço: um toque insere e fecha. */
  function openPicker({ sermonId = '', selectedText = '', onInsert }) {
    const state = { query: '', kind: '', theme: '', limit: PAGE }, excerpt = selectedText.trim();
    const dialog = makeDialog(`<div class="app-modal-card rp-modal-card il-picker">${dialogHead('Ilustrações e citações')}
      <div class="il-toolbar"><input type="search" class="rp-search-input" data-il-search placeholder="Buscar por palavra, autor ou tema" aria-label="Buscar ilustrações"><button type="button" class="rp-secondary-btn" data-il="new">${ICONS.plus} Nova</button></div>
      ${excerpt ? `<button type="button" class="il-keep" data-il="keep"><strong>Guardar o trecho selecionado</strong><span>${esc(excerpt)}</span></button>` : ''}
      <div data-il-filters></div><div class="il-picker-list" data-il-list></div></div>`, 'il-picker-dialog');
    const insert = item => { dialog.close(); onInsert(item); };
    const usageText = used => {
      if (!used.length) return '';
      if (used.some(sermon => sermon.id === sermonId)) return '<span class="il-note is-here">Já está neste esboço</span>';
      const { title, meta } = describeSermon(used[0]);
      return `<span class="il-note">Já usada em ${esc([title, meta].filter(Boolean).join(' · '))}${used.length > 1 ? ` e mais ${used.length - 1}` : ''}</span>`;
    };
    const draw = () => {
      const items = store.items(), found = filterIllustrations(items, state), shown = found.slice(0, state.limit), usage = usageOf(shown, getSermons());
      redrawFilters(dialog, items.length ? filtersMarkup(state, items) : '<div class="il-chips" hidden></div>');
      dialog.querySelector('[data-il-search]').hidden = !items.length;
      dialog.querySelector('[data-il-list]').innerHTML = found.length
        ? shown.map(item => `<button type="button" class="il-pick" data-il="insert" data-id="${esc(item.id)}" aria-label="Inserir: ${esc(itemTitle(item))}">${headMarkup(item)}${textMarkup(item)}${creditMarkup(item)}${usageText(usage.get(item.id))}</button>`).join('') + moreMarkup(found.length - shown.length)
        : `<div class="rp-empty-inline"><p>${items.length ? 'Nada encontrado com esses filtros.' : 'O banco está vazio. O que você guardar aqui fica disponível em todos os sermões e aulas.'}</p></div>`;
    };
    draw();
    if (matchMedia('(any-hover: hover)').matches) dialog.querySelector('[data-il-search]').focus();
    refreshPicker = draw;
    dialog.addEventListener('close', () => { refreshPicker = null; });
    dialog.addEventListener('input', event => { if (event.target.matches('[data-il-search]')) { state.query = event.target.value; state.limit = PAGE; draw(); } });
    dialog.addEventListener('click', event => {
      const button = event.target.closest('[data-il]');
      if (!button) return;
      const { il: action, id } = button.dataset;
      if (applyFilter(state, button)) draw();
      else if (action === 'insert') { const item = store.items().find(entry => entry.id === id); if (item) insert(item); }
      else if (action === 'new') openEditor({ themes: state.theme ? [state.theme] : [], kind: state.kind }, { onInsert: insert });
      else if (action === 'keep') openEditor({ text: excerpt, kind: /^["“«]/.test(excerpt) ? QUOTE : STORY });
    });
  }

  return { mount, render, refresh: () => { render(); refreshPicker?.(); }, openEditor, openItem, openPicker,
    searchEntries: () => store.items().map(item => ({ id: item.id, title: itemTitle(item), detail: [KINDS[item.kind], itemCredit(item), item.themes.join(', ')].filter(Boolean).join(' · '), body: item.text })) };
}
