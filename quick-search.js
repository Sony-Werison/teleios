// Busca rápida (Ctrl+K) e guia de atalhos. O módulo só cuida da interface:
// quem o cria informa os itens e as ações disponíveis.
const MAX_PER_GROUP = 6;
const MORE_ICON = '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';

export function normalizeSearchText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const searchTokens = query => normalizeSearchText(query).split(' ').filter(Boolean);

const prepared = new WeakMap(); // item -> textos já normalizados; a lista é a mesma enquanto se digita
function searchTexts(item) {
  let texts = prepared.get(item);
  if (!texts) {
    texts = {
      title: normalizeSearchText(item.title),
      detail: normalizeSearchText(`${item.detail || ''} ${item.keywords || ''}`),
      body: normalizeSearchText(item.body),
      notes: (item.notes || []).map(note => normalizeSearchText(note.named ? `${note.label} ${note.text}` : note.text))
    };
    prepared.set(item, texts);
  }
  return texts;
}

/** A anotação que melhor explica o resultado, quando o título e o detalhe não bastam. */
export function matchingNote(item, tokens) {
  const { title, detail, notes } = searchTexts(item);
  const missing = tokens.filter(token => !title.includes(token) && !detail.includes(token));
  let best = -1, most = 0;
  if (missing.length) notes.forEach((text, index) => {
    const count = missing.filter(token => text.includes(token)).length;
    if (count > most) { best = index; most = count; }
  });
  return best < 0 ? null : { note: item.notes[best], complete: most === missing.length };
}

// Todas as palavras precisam aparecer; título vale mais que detalhe, e detalhe mais que conteúdo e anotações.
export function scoreSearchItem(item, tokens) {
  if (!tokens.length) return 1;
  const { title, detail, body, notes } = searchTexts(item);
  let score = 0;
  for (const token of tokens) {
    if (title.startsWith(token)) score += 12;
    else if (title.includes(` ${token}`)) score += 9;
    else if (title.includes(token)) score += 6;
    else if (detail.includes(token)) score += 3;
    else if (body.includes(token) || notes.some(text => text.includes(token))) score += 1;
    else return 0;
  }
  // Palavras juntas na mesma anotação valem mais que espalhadas pelo livro.
  return tokens.length > 1 && matchingNote(item, tokens)?.complete ? score + 1 : score;
}

export function rankSearchItems(items, query, limit = MAX_PER_GROUP) {
  const tokens = searchTokens(query);
  const groups = new Map();
  items.forEach((item, order) => {
    if (!tokens.length && !item.suggested) return;
    const score = scoreSearchItem(item, tokens);
    if (!score) return;
    if (!groups.has(item.group)) groups.set(item.group, []);
    groups.get(item.group).push({ item, score, order });
  });
  return [...groups].map(([name, entries]) => ({
    name,
    total: entries.length,
    best: Math.max(...entries.map(entry => entry.score)),
    items: entries.sort((a, b) => b.score - a.score || a.order - b.order).slice(0, typeof limit === 'function' ? limit(name) : limit).map(entry => entry.item)
  })).sort((a, b) => (tokens.length ? b.best - a.best : 0));
}

/** Divide o texto em trechos `{text, hit}`; `hit` marca as palavras buscadas, sem diferenciar acentos. */
export function markMatches(text, tokens) {
  const chars = [...String(text || '')];
  let folded = '';
  const origin = [];
  chars.forEach((char, index) => {
    for (const unit of char.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()) { folded += unit; for (let i = 0; i < unit.length; i++) origin.push(index); }
  });
  const hits = new Array(chars.length).fill(false);
  for (const token of tokens) {
    if (!token) continue;
    for (let at = folded.indexOf(token); at >= 0; at = folded.indexOf(token, at + token.length)) hits.fill(true, origin[at], origin[at + token.length - 1] + 1);
  }
  const parts = [];
  chars.forEach((char, index) => {
    if (parts.length && parts.at(-1).hit === hits[index]) parts.at(-1).text += char;
    else parts.push({ text: char, hit: hits[index] });
  });
  return parts;
}

/** Recorte em volta da primeira palavra encontrada, começando e terminando em palavras inteiras. */
export function excerptAround(text, tokens, { before = 28, length = 150 } = {}) {
  const parts = markMatches(text, tokens), first = parts.findIndex(part => part.hit);
  const at = first < 0 ? 0 : parts.slice(0, first).reduce((sum, part) => sum + part.text.length, 0);
  let start = Math.max(0, at - before), end = Math.min(text.length, start + length);
  if (start) { const space = text.indexOf(' ', start); start = space >= 0 && space < at ? space + 1 : at; }
  if (end < text.length) { const space = text.lastIndexOf(' ', end); if (space > at + (parts[first]?.text.length || 0)) end = space; }
  return `${start ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

const isEditable = target => target instanceof HTMLElement
  && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

const SHORTCUTS = [
  ['Em todo o app', [
    [['Ctrl', 'K'], 'Abrir a busca rápida'],
    [['?'], 'Ver este guia'],
    [['Alt', '←'], 'Página anterior (na Bíblia, capítulo anterior)'],
    [['Alt', '→'], 'Próxima página (na Bíblia, próximo capítulo)'],
    [['Esc'], 'Fechar janela, painel ou seleção']
  ]],
  ['Ao escrever', [
    [['#', 'espaço'], 'Título (## e ### para os menores)'],
    [['-', 'espaço'], 'Lista; 1. para lista numerada e Tab para recuar'],
    [['>', 'espaço'], 'Citação'],
    [['**texto**'], 'Negrito'],
    [['*texto*'], 'Itálico'],
    [['~~texto~~'], 'Tachado'],
    [['==texto=='], 'Realce'],
    [['---', 'Enter'], 'Linha divisória'],
    [['| a | b |', 'Enter', '| --- | --- |', 'Enter'], 'Tabela; Tab passa para a próxima célula'],
    [['Ctrl', 'Z'], 'Desfazer a formatação e manter o que foi digitado']
  ]],
  ['Leitor bíblico', [
    [['Alt', '←'], 'Capítulo anterior'],
    [['Alt', '→'], 'Próximo capítulo'],
    [['Alt', 'B'], 'Escolher outra passagem'],
    [['Alt', 'N'], 'Criar nota no trecho selecionado'],
    [['Ctrl', 'arrastar'], 'Selecionar vários trechos'],
    [['Botão direito'], 'Copiar, comparar e ver referências do versículo']
  ]],
  ['Diagrama', [
    [['Ctrl', 'Z'], 'Desfazer'],
    [['Ctrl', 'Shift', 'Z'], 'Refazer'],
    [['Shift', 'clique'], 'Selecionar vários elementos'],
    [['Shift', 'arrastar'], 'Mover só na horizontal ou vertical'],
    [['Alt', 'arrastar'], 'Mover livremente'],
    [['Delete'], 'Excluir a seleção']
  ]]
];

// Ctrl+T, Ctrl+W e Ctrl+Tab também valem no aplicativo instalado; no navegador, são do próprio navegador.
const TAB_SHORTCUTS = ['Abas', [
  [['Alt', 'T'], 'Nova aba'],
  [['Alt', 'W'], 'Fechar a aba'],
  [['Alt', 'Shift', 'T'], 'Reabrir a aba fechada'],
  [['Alt', '1 a 9'], 'Ir para uma aba'],
  [['Ctrl', 'clique'], 'Abrir em nova aba'],
  [['Botão direito'], 'Abrir ao lado ou em outra janela']
]];

export function createQuickSearch({ getItems, getDynamicItems = () => [], escapeHtml, openInTab = null }) {
  let dialog = null;
  let shortcutsDialog = null;
  let items = [];
  let visible = [];
  let active = 0;
  const expanded = new Set(); // grupos que a pessoa abriu por inteiro
  const marked = (text, tokens) => markMatches(text, tokens).map(part => part.hit ? `<mark>${escapeHtml(part.text)}</mark>` : escapeHtml(part.text)).join('');

  function ensureDialog() {
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.id = 'quick-search-dialog';
    dialog.className = 'quick-search-dialog';
    dialog.setAttribute('aria-label', 'Busca rápida');
    dialog.innerHTML = `
      <div class="quick-search-field">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
        <input type="text" role="combobox" aria-expanded="true" aria-controls="quick-search-list" aria-autocomplete="list" aria-label="Buscar no Téleios" placeholder="Busque títulos, anotações ou digite Jo 3:16" autocomplete="off" spellcheck="false" enterkeyhint="go">
        <button type="button" class="quick-search-close" aria-label="Fechar busca rápida">Esc</button>
      </div>
      <div id="quick-search-list" class="quick-search-list" role="listbox" aria-label="Resultados"></div>
      <p class="quick-search-status" role="status" aria-live="polite"></p>
      <footer class="quick-search-hints" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> navegar</span><span><kbd>Enter</kbd> abrir</span>${openInTab ? '<span><kbd>Ctrl</kbd><kbd>Enter</kbd> em nova aba</span>' : ''}<span><kbd>?</kbd> atalhos</span></footer>`;
    document.body.append(dialog);
    const input = dialog.querySelector('input');
    input.addEventListener('input', () => { active = 0; expanded.clear(); render(); });
    input.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!visible.length) return;
        active = (active + (event.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length;
        syncActive();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        run(visible[active], event.ctrlKey || event.metaKey);
      }
    });
    dialog.querySelector('.quick-search-close').onclick = () => dialog.close();
    dialog.addEventListener('click', event => {
      if (event.target === dialog) { dialog.close(); return; }
      const option = event.target.closest('[data-quick-index]');
      if (option) run(visible[Number(option.dataset.quickIndex)], event.ctrlKey || event.metaKey);
    });
    dialog.addEventListener('pointermove', event => {
      const option = event.target.closest('[data-quick-index]');
      if (!option || Number(option.dataset.quickIndex) === active) return;
      active = Number(option.dataset.quickIndex);
      syncActive(false);
    });
    return dialog;
  }

  function run(item, apart = false) {
    if (!item) return;
    if (item.expands) {
      expanded.add(item.expands);
      render();
      dialog.querySelector('input').focus();
      return;
    }
    const note = matchingNote(item, searchTokens(dialog.querySelector('input').value))?.note;
    dialog.close();
    if (apart && openInTab && item.place) openInTab(item.place);
    else item.run(note);
  }

  function syncActive(scroll = true) {
    const input = dialog.querySelector('input');
    dialog.querySelectorAll('[data-quick-index]').forEach(option => {
      const selected = Number(option.dataset.quickIndex) === active;
      option.setAttribute('aria-selected', String(selected));
      if (!selected) return;
      input.setAttribute('aria-activedescendant', option.id);
      if (scroll) option.scrollIntoView({ block: 'nearest' });
    });
  }

  function render() {
    const query = dialog.querySelector('input').value.trim();
    const tokens = searchTokens(query);
    const dynamic = query ? getDynamicItems(query) : [];
    const first = dynamic.filter(item => item.position !== 'last');
    const last = dynamic.filter(item => item.position === 'last');
    const groups = [
      ...(first.length ? [{ name: first[0].group, items: first }] : []),
      ...rankSearchItems(items, query, name => expanded.has(name) ? Infinity : MAX_PER_GROUP).map(group => query && group.total > group.items.length
        ? { ...group, items: [...group.items, { title: `Mostrar mais ${group.total - group.items.length}`, expands: group.name, icon: MORE_ICON }] }
        : group),
      ...(last.length ? [{ name: last[0].group, items: last }] : [])
    ];
    visible = groups.flatMap(group => group.items);
    active = Math.min(active, Math.max(0, visible.length - 1));
    let index = 0;
    dialog.querySelector('.quick-search-list').innerHTML = groups.map((group, groupIndex) => `
      <div role="group" aria-labelledby="quick-search-group-${groupIndex}">
        <p class="quick-search-group" id="quick-search-group-${groupIndex}">${escapeHtml(group.name)}</p>
        ${group.items.map(item => {
          const position = index++, note = matchingNote(item, tokens)?.note;
          return `<div role="option" class="quick-search-option" id="quick-search-option-${position}" data-quick-index="${position}" aria-selected="false">
            <span class="quick-search-icon" aria-hidden="true">${item.icon || ''}</span>
            <span class="quick-search-text"><strong>${escapeHtml(item.title)}</strong>${item.detail ? `<small>${escapeHtml(item.detail)}</small>` : ''}${note ? `<span class="quick-search-excerpt"><b>${note.named ? marked(note.label, tokens) : escapeHtml(note.label)}</b> ${marked(excerptAround(note.text, tokens), tokens)}</span>` : ''}</span>
          </div>`;
        }).join('')}
      </div>`).join('');
    dialog.querySelector('.quick-search-status').textContent = visible.length ? '' : 'Nada encontrado. Tente outra palavra ou uma referência, como Rm 8.';
    if (visible.length) syncActive();
    else dialog.querySelector('input').removeAttribute('aria-activedescendant');
  }

  function open() {
    const root = ensureDialog();
    if (root.open) return;
    items = getItems();
    active = 0;
    expanded.clear();
    root.querySelector('input').value = '';
    root.showModal();
    render();
    root.querySelector('input').focus();
  }

  function openShortcuts() {
    if (!shortcutsDialog) {
      shortcutsDialog = document.createElement('dialog');
      shortcutsDialog.id = 'shortcuts-dialog';
      shortcutsDialog.className = 'shortcuts-dialog';
      shortcutsDialog.setAttribute('aria-labelledby', 'shortcuts-title');
      shortcutsDialog.innerHTML = `<header><h2 id="shortcuts-title">Atalhos do teclado</h2><button type="button" class="icon-button" aria-label="Fechar guia de atalhos">×</button></header>
        <div class="shortcuts-body">${(openInTab ? [SHORTCUTS[0], TAB_SHORTCUTS, ...SHORTCUTS.slice(1)] : SHORTCUTS).map(([title, rows]) => `<section><h3>${title}</h3><dl>${rows.map(([keys, text]) => `<div><dt>${keys.map(key => `<kbd>${key}</kbd>`).join('')}</dt><dd>${text}</dd></div>`).join('')}</dl></section>`).join('')}</div>`;
      document.body.append(shortcutsDialog);
      shortcutsDialog.querySelector('button').onclick = () => shortcutsDialog.close();
      shortcutsDialog.addEventListener('click', event => { if (event.target === shortcutsDialog) shortcutsDialog.close(); });
    }
    if (!shortcutsDialog.open) shortcutsDialog.showModal();
  }

  document.addEventListener('keydown', event => {
    if (document.body.matches('.auth-pending, .auth-required')) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (dialog?.open) dialog.close();
      else if (!document.querySelector('dialog[open]')) open();
      return;
    }
    if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey) return;
    if (dialog?.open && !dialog.querySelector('input').value) {
      event.preventDefault();
      dialog.close();
      openShortcuts();
    } else if (!isEditable(event.target) && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      openShortcuts();
    }
  });

  return { open, openShortcuts };
}
