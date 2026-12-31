// A barra do esboço nos campos que guardam markdown: só entram os botões que o texto consegue guardar.
import { HIGHLIGHT } from './outline-markdown.js';
import { insertTable } from './markdown-table.js';
import { richToolbarMarkup } from './rich-toolbar.js';
import { attachToolbarOverflow } from './toolbar-overflow.js';

const elementOf = node => node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;

/** `reading` devolve o campo em edição (o textarea por trás da folha), que sabe voltar ao último lugar do cursor. */
export function createMarkdownToolbar(label, reading) {
  const holder = document.createElement('div');
  holder.innerHTML = richToolbarMarkup(label, { plain: true });
  const toolbar = holder.firstElementChild;
  const surface = () => document.activeElement?.closest?.('.md-surface');
  const around = selector => {
    const root = surface(), found = root && elementOf(document.getSelection()?.focusNode)?.closest(selector);
    return found && found !== root && root.contains(found) ? found : null;
  };
  /** Se algum trecho da seleção está em `selector`, mesmo quando ela pega várias linhas. */
  const touches = selector => {
    const root = surface(), selection = document.getSelection();
    return Boolean(around(selector)) || Boolean(root && selection.rangeCount && !selection.isCollapsed && [...root.querySelectorAll(selector)].some(node => selection.containsNode(node, true)));
  };
  const highlighted = () => around(`[style*="${HIGHLIGHT}"]`);
  const exec = (command, value = null) => document.execCommand(command, false, value);
  const paint = color => { exec('styleWithCSS', true); exec('hiliteColor', color); exec('styleWithCSS', false); };
  // Ao trocar o formato da linha, o navegador recria o texto e leva o cursor para o começo dela.
  function keepingCaret(change) {
    const selection = document.getSelection(), root = surface();
    const points = [[selection.anchorNode, selection.anchorOffset], [selection.focusNode, selection.focusOffset]];
    const known = root && points.every(([node]) => node?.nodeType === Node.TEXT_NODE && root.contains(node));
    const offsets = known && points.map(([node, offset]) => { const range = document.createRange(); range.setStart(root, 0); range.setEnd(node, offset); return { at: range.toString().length, first: !offset }; });
    change();
    if (!known) return;
    const places = offsets.map(({ at, first }) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node, left = at; (node = walker.nextNode()); left -= node.length) if (first ? left < node.length : left <= node.length) return [node, left];
      return null;
    });
    if (places.every(Boolean)) selection.setBaseAndExtent(...places[0], ...places[1]);
  }
  function unhighlight() {
    const place = highlighted();
    if (place) keepingCaret(() => { document.getSelection().selectAllChildren(place); paint('transparent'); });
  }
  // Em markdown uma linha é título, citação ou item de lista, nunca dois ao mesmo tempo.
  const leaveList = () => { for (let level = 0; level < 9 && touches('li'); level++) exec('outdent'); };
  const leaveBlock = () => { if (touches('h1,h2,h3,h4,h5,h6,blockquote,pre')) exec('formatBlock', 'div'); };
  const actions = {
    insertTable: () => insertTable(surface()),
    formatBlock: value => { const same = around(value); leaveList(); exec('formatBlock', same ? 'div' : value); },
    insertUnorderedList: () => { leaveBlock(); exec('insertUnorderedList'); },
    insertOrderedList: () => { leaveBlock(); exec('insertOrderedList'); },
    clear: () => { if (document.getSelection().isCollapsed) unhighlight(); else paint('transparent'); exec('removeFormat'); leaveList(); leaveBlock(); }
  };
  const toggleHighlight = () => highlighted() ? unhighlight() : paint(HIGHLIGHT);
  function sync() {
    const inside = Boolean(surface()?.parentElement?.contains(toolbar));
    toolbar.querySelectorAll('[aria-pressed]').forEach(button => {
      const { command, value } = button.dataset;
      let on = false;
      if (inside) on = command === 'highlight' ? Boolean(highlighted()) : command === 'formatBlock' ? Boolean(around(value)) : document.queryCommandState(command);
      button.setAttribute('aria-pressed', String(on));
    });
    // Uma célula guarda só uma linha de texto: título, lista e afins ficam fora da tabela.
    const cell = inside && Boolean(around('td,th'));
    toolbar.querySelectorAll('[data-command="formatBlock"], [data-command^="insert"]').forEach(button => { button.disabled = cell; });
    // Recuo só existe dentro das listas.
    toolbar.querySelectorAll('[data-command="indent"], [data-command="outdent"]').forEach(button => { button.disabled = !inside || !around('li'); });
  }
  toolbar.querySelectorAll('[data-command]').forEach(button => {
    button.onmousedown = event => event.preventDefault();
    button.onclick = () => {
      const { command, value } = button.dataset;
      reading()?.focus();
      if (command === 'highlight') toggleHighlight(); else if (command === 'insertTable') actions.insertTable(); else if (/^(?:undo|redo|insertHorizontalRule|bold|italic|strikeThrough)$/.test(command)) exec(command); else keepingCaret(() => actions[command] ? actions[command](value) : exec(command));
      sync();
    };
  });
  sync();
  const overflow = attachToolbarOverflow(toolbar, { preferDirection: 'below' });
  return { element: toolbar, sync, refreshOverflow: () => overflow?.refresh() };
}
