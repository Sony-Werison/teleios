// Tabelas nos editores: leitura do markdown, teclado e os botões de linha e coluna.
// Toda mudança passa por insertHTML, então Ctrl+Z desfaz como em qualquer outra edição.

const PIPE = /(?<!\\)\|/;
const splitCells = line => {
  let text = line.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (/(?<!\\)\|$/.test(text)) text = text.slice(0, -1);
  return text.split(PIPE);
};
const isDelimiter = line => line.includes('|') && (/^\s*\|/.test(line) || line.includes('---')) && splitCells(line).every(cell => /^\s*:?-+:?\s*$/.test(cell));
const alignOf = cell => { const text = cell.trim(), left = text.startsWith(':'), right = text.endsWith(':'); return left && right ? 'center' : right ? 'right' : ''; };

/** A tabela que começa na linha `index`: colunas, alinhamento e linhas até `end`. Nulo quando não é uma tabela. */
export function tableAt(lines, index) {
  const head = lines[index], rule = lines[index + 1];
  if (rule === undefined || !PIPE.test(head) || !isDelimiter(rule)) return null;
  const outer = /^\s*\|/.test(head);
  if (!outer && /^\s*(?:#{1,6}\s|>|[-+*]\s|\d+\.\s)/.test(head)) return null;
  const heads = splitCells(head), align = splitCells(rule).map(alignOf);
  if (heads.length !== align.length) return null;
  let end = index + 2;
  while (end < lines.length && lines[end].trim() && (outer ? /^\s*\|/ : PIPE).test(lines[end])) end++;
  const rows = [heads, ...lines.slice(index + 2, end).map(splitCells)];
  return { end, align, rows: rows.map(row => align.map((_, column) => (row[column] || '').trim().replace(/\\\|/g, '|'))) };
}
export const isTableRule = isDelimiter;
export const tableRowText = line => splitCells(line).map(cell => cell.trim().replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, ' ')).join(' | ');

const cellHtml = (tag, align, content) => `<${tag}${align ? ` style="text-align: ${align};"` : ''}>${content || '<br>'}</${tag}>`;
export function tableHtml({ align, rows }, inline) {
  return `<table><tbody>${rows.map((row, index) => `<tr>${row.map((cell, column) => cellHtml(index ? 'td' : 'th', align[column], cell.split(/<br\s*\/?>/i).map(inline).join('<br>'))).join('')}</tr>`).join('')}</tbody></table>`;
}
/** As linhas de markdown de uma tabela da tela; `read` devolve o texto de uma célula. */
export function tableLines(table, read) {
  const rows = [...table.rows].map(row => [...row.cells]), width = Math.max(0, ...rows.map(row => row.length));
  if (!width) return [];
  const line = cells => `| ${cells.join(' | ')} |`;
  const body = rows.map(row => line(Array.from({ length: width }, (_, column) => row[column] ? read(row[column]).replace(/\|/g, '\\|') : '')));
  const rule = line(Array.from({ length: width }, (_, column) => ({ center: ':---:', right: '---:' })[rows[0][column]?.style.textAlign] || '---'));
  return [body[0], rule, ...body.slice(1)];
}
/** Em que célula de `line` cai a posição `at`, e quanto do texto dela vem antes. */
export function cellPoint(line, at) {
  let start = line.match(/^\s*\|?/)[0].length, column = 0;
  for (const match of line.matchAll(/(?<!\\)\|/g)) if (match.index >= start && match.index < at) { start = match.index + 1; column++; }
  const raw = line.slice(start).split(PIPE)[0], lead = raw.length - raw.trimStart().length, clean = text => text.replace(/\\\|/g, '|');
  return { column, text: clean(raw.trim()), at: clean(raw.trim().slice(0, Math.max(0, at - start - lead))).length };
}

/** Texto copiado de uma planilha, com colunas separadas por tabulação, como linhas de markdown. */
export function sheetToMarkdown(text) {
  const rows = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').map(line => line.split('\t'));
  const width = rows[0].length;
  if (rows.length < 2 || width < 2 || rows.some(row => row.length !== width)) return null;
  const line = cells => `| ${cells.map(cell => cell.trim().replace(/[\\`*_~=]/g, '\\$&').replace(/\|/g, '\\|')).join(' | ')} |`;
  return [line(rows[0]), `|${' --- |'.repeat(width)}`, ...rows.slice(1).map(line)].join('\n');
}

/* Na tela */
const elementOf = node => node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
const visible = node => node.textContent.replace(/[\u200b\s]/g, '');
const command = (name, value = null) => document.execCommand(name, false, value);
export function cellAtCaret(editor) {
  const cell = elementOf(document.getSelection()?.focusNode)?.closest('td,th');
  return cell && editor.contains(cell) ? cell : null;
}
function placeIn(node, atEnd = true) {
  const range = document.createRange(), empty = !node.textContent;
  range.selectNodeContents(node);
  range.collapse(empty || !atEnd);
  const selection = document.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  node.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}
/** Troca a tabela pela cópia que `change` alterou e põe o cursor na célula que ele devolver. */
function rewrite(editor, table, change, after = '') {
  const index = [...editor.querySelectorAll('table')].indexOf(table), copy = table.cloneNode(true), target = change(copy);
  [...copy.rows].forEach((row, at) => [...row.cells].forEach(cell => {
    const tag = at ? 'td' : 'th';
    if (cell.localName === tag) return;
    const next = document.createElement(tag);
    if (cell.style.textAlign) next.style.textAlign = cell.style.textAlign;
    next.append(...cell.childNodes);
    cell.replaceWith(next);
  }));
  const range = document.createRange(), selection = document.getSelection(), follower = table.nextSibling;
  range.selectNode(table);
  // O navegador engole a linha vazia que vem logo depois do que se troca; ela entra na troca para voltar junto.
  if (!after && /^(?:P|DIV)$/.test(follower?.nodeName) && !visible(follower) && !follower.querySelector('table,hr')) { range.setEndAfter(follower); after = follower.outerHTML; }
  selection.removeAllRanges();
  selection.addRange(range);
  command('insertHTML', copy.outerHTML + after);
  const next = editor.querySelectorAll('table')[index];
  if (next && target) placeIn(next.rows[Math.min(target[0], next.rows.length - 1)].cells[Math.min(target[1], next.rows[0].cells.length - 1)]);
  return next;
}
const blankCell = like => { const cell = document.createElement('td'); if (like?.style.textAlign) cell.style.textAlign = like.style.textAlign; cell.append(document.createElement('br')); return cell; };
const positionOf = cell => [cell.parentElement.rowIndex, cell.cellIndex];
function addRow(editor, cell, column = cell.cellIndex) {
  const [row] = positionOf(cell);
  rewrite(editor, cell.closest('table'), copy => { const next = document.createElement('tr'); next.append(...[...copy.rows[row].cells].map(blankCell)); copy.rows[row].after(next); return [row + 1, column]; });
}
function addColumn(editor, cell) {
  const [row, column] = positionOf(cell);
  rewrite(editor, cell.closest('table'), copy => { for (const line of copy.rows) (line.cells[column] || line.lastElementChild).after(blankCell()); return [row, column + 1]; });
}
/** O que vem logo depois (ou antes) da tabela no editor. */
function neighbour(editor, table, side) {
  for (let node = table; node && node !== editor; node = node.parentNode) {
    let next = node[side];
    while (next && next.nodeType === Node.TEXT_NODE && !next.data.trim()) next = next[side];
    if (next) return next;
  }
  return null;
}
const blankLine = editor => editor.querySelector(':scope > p') ? '<p><br></p>' : '<div><br></div>';
function leave(editor, table) {
  if (!neighbour(editor, table, 'nextSibling')) table = rewrite(editor, table, () => null, blankLine(editor));
  const next = neighbour(editor, table, 'nextSibling');
  if (next) placeIn(next.nodeType === Node.TEXT_NODE ? next.parentElement === editor ? next : next.parentElement : next, false);
}
function removeTable(editor, table) {
  const range = document.createRange(), selection = document.getSelection();
  range.selectNode(table);
  selection.removeAllRanges();
  selection.addRange(range);
  command('insertHTML', blankLine(editor));
}
function removeRow(editor, cell, then) {
  const table = cell.closest('table'), [row, column] = positionOf(cell);
  if (table.rows.length < 2) { removeTable(editor, table); return null; }
  return rewrite(editor, table, copy => { copy.rows[row].remove(); return then ? null : [Math.min(row, copy.rows.length - 1), column]; });
}
function removeColumn(editor, cell) {
  const table = cell.closest('table'), [row, column] = positionOf(cell);
  if (table.rows[0].cells.length < 2) { removeTable(editor, table); return; }
  rewrite(editor, table, copy => { for (const line of copy.rows) line.cells[column]?.remove(); return [row, Math.max(0, column - 1)]; });
}

/** Põe uma tabela vazia depois da linha do cursor. */
export function insertTable(editor) {
  if (cellAtCaret(editor)) return;
  const selection = document.getSelection(), inside = selector => { const found = elementOf(selection.focusNode)?.closest(selector); return found && found !== editor && editor.contains(found) ? found : null; };
  selection.collapseToEnd();
  const block = inside('li,p,div,h1,h2,h3,h4,h5,h6,blockquote,pre') || editor;
  if (block !== editor && (visible(block) || !/^(?:P|DIV)$/.test(block.tagName))) {
    selection.selectAllChildren(block);
    selection.collapseToEnd();
    command('insertParagraph');
  } else if (block === editor && visible(editor)) command('insertParagraph');
  for (let level = 0; level < 9 && inside('li'); level++) command('outdent');
  if (inside('h1,h2,h3,h4,h5,h6,blockquote,pre')) command('formatBlock', 'div');
  putTable(editor, { align: ['', '', ''], rows: [['', '', ''], ['', '', ''], ['', '', '']] }, text => text, [0, 0]);
}
function putTable(editor, table, inline, [row, column]) {
  const known = new Set(editor.querySelectorAll('table')), last = !lineAfter(editor);
  command('insertHTML', tableHtml(table, inline) + (last ? blankLine(editor) : ''));
  const added = [...editor.querySelectorAll('table')].find(item => !known.has(item));
  if (added) placeIn(added.rows[row].cells[column]);
}
function lineAfter(editor) {
  const node = document.getSelection().getRangeAt(0).endContainer;
  if (node === editor) return Boolean(editor.childNodes[document.getSelection().getRangeAt(0).endOffset]);
  return Boolean(neighbour(editor, node, 'nextSibling'));
}

/** Enter depois de "| a | b |" e "| --- | --- |" monta a tabela. */
export function convertTypedTable(editor, block, node, inline) {
  const parent = block === editor ? editor : block.parentNode;
  let line = node;
  while (line.parentNode !== parent) line = line.parentNode;
  const rule = (block === editor ? node : block).textContent.replace(/\u200b/g, '');
  if (!isDelimiter(rule)) return false;
  let first = line.previousSibling;
  if (first?.nodeName === 'BR') first = first.previousSibling;
  if (!first) return false;
  let head = first.textContent;
  const isBlock = item => /^(?:P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|PRE|HR|TABLE)$/.test(item.nodeName);
  if (isBlock(first)) { if (!/^(?:P|DIV)$/.test(first.nodeName)) return false; }
  else while (first.previousSibling && first.previousSibling.nodeName !== 'BR' && !isBlock(first.previousSibling)) { first = first.previousSibling; head = first.textContent + head; }
  const table = tableAt([head.replace(/\u200b/g, ''), rule], 0);
  if (!table) return false;
  const range = document.createRange(), selection = document.getSelection();
  range.setStartBefore(first);
  range.setEndAfter(line);
  selection.removeAllRanges();
  selection.addRange(range);
  putTable(editor, { ...table, rows: [...table.rows, table.align.map(() => '')] }, inline, [1, 0]);
  return true;
}

const editors = new WeakSet();
/** Teclado dentro das tabelas. Precisa ser ligado antes dos outros atalhos do editor. */
export function enableTables(editor) {
  editors.add(editor);
  watchTools();
  const take = event => { event.preventDefault(); event.stopImmediatePropagation(); };
  const atEdge = (cell, end) => {
    const selection = document.getSelection(), range = document.createRange();
    if (!selection.isCollapsed) return false;
    range.selectNodeContents(cell);
    if (end) range.setStart(selection.focusNode, selection.focusOffset); else range.setEnd(selection.focusNode, selection.focusOffset);
    return !range.toString().replace(/\u200b/g, '');
  };
  editor.addEventListener('keydown', event => {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const cell = /^(?:Tab|ArrowDown|ArrowUp)$/.test(event.key) && cellAtCaret(editor);
    if (!cell) return;
    const table = cell.closest('table'), cells = [...table.querySelectorAll('td,th')], next = cells[cells.indexOf(cell) + (event.shiftKey ? -1 : 1)], row = cell.parentElement.rowIndex;
    if (event.key === 'Tab') {
      take(event);
      if (next) placeIn(next); else if (!event.shiftKey) addRow(editor, cell, 0);
    } else if (event.key === 'ArrowDown' && !event.shiftKey && row === table.rows.length - 1 && !neighbour(editor, table, 'nextSibling')) { take(event); leave(editor, table); }
  });
  editor.addEventListener('beforeinput', event => {
    if (event.isComposing) return;
    const cell = cellAtCaret(editor);
    if (!cell) {
      // Apagar no começo da linha depois da tabela entra na última célula, em vez de misturar as duas.
      const selection = document.getSelection();
      if (event.inputType !== 'deleteContentBackward' || !selection.isCollapsed) return;
      const block = elementOf(selection.focusNode)?.closest('p,div,h1,h2,h3,h4,h5,h6,blockquote,li,pre');
      if (!block || block === editor || !editor.contains(block) || !atEdge(block, false)) return;
      const before = neighbour(editor, block, 'previousSibling'), table = before?.nodeName === 'TABLE' ? before : before?.lastElementChild?.nodeName === 'TABLE' ? before.lastElementChild : null;
      if (table) { take(event); placeIn([...table.querySelectorAll('td,th')].at(-1)); }
      return;
    }
    if (event.inputType === 'insertParagraph') {
      take(event);
      const table = cell.closest('table'), row = cell.parentElement;
      const below = table.rows[row.rowIndex + 1];
      if (below) placeIn(below.cells[Math.min(cell.cellIndex, below.cells.length - 1)]);
      else if (row.rowIndex && !visible(row)) { const next = removeRow(editor, cell, true); if (next) leave(editor, next); }
      else addRow(editor, cell, 0);
    } else if (event.inputType === 'deleteContentBackward' && atEdge(cell, false) || event.inputType === 'deleteContentForward' && atEdge(cell, true)) take(event);
  });
}

/* Botões que aparecem junto da tabela em edição */
const TOOLS = [['row', 'Adicionar linha abaixo', '+ Linha', addRow], ['column', 'Adicionar coluna à direita', '+ Coluna', addColumn],
  ['no-row', 'Excluir esta linha', '− Linha', (editor, cell) => removeRow(editor, cell)], ['no-column', 'Excluir esta coluna', '− Coluna', removeColumn], ['remove', 'Excluir a tabela', '✕', (editor, cell) => removeTable(editor, cell.closest('table'))]];
let tools = null, frame = 0;
function watchTools() {
  if (tools) return;
  tools = document.createElement('div');
  tools.className = 'table-tools';
  tools.hidden = true;
  tools.setAttribute('role', 'toolbar');
  tools.setAttribute('aria-label', 'Linhas e colunas da tabela');
  tools.innerHTML = TOOLS.map(([id, label, text]) => `<button type="button" data-table-tool="${id}" title="${label}" aria-label="${label}">${text}</button>`).join('');
  tools.addEventListener('pointerdown', event => event.preventDefault());
  tools.addEventListener('mousedown', event => event.preventDefault());
  tools.addEventListener('click', event => {
    event.stopPropagation();
    const button = event.target.closest('button'), editor = activeEditor(), cell = editor && cellAtCaret(editor);
    if (!button || !cell) return;
    TOOLS.find(([id]) => id === button.dataset.tableTool)[3](editor, cell);
    place();
  });
  const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place); };
  document.addEventListener('selectionchange', soon);
  document.addEventListener('focusout', soon);
  document.addEventListener('input', soon, true);
  document.addEventListener('scroll', soon, true);
  window.addEventListener('resize', soon);
}
function activeEditor() {
  const active = document.activeElement;
  return active && editors.has(active) && active.isContentEditable ? active : null;
}
function place() {
  const editor = activeEditor(), table = editor && cellAtCaret(editor)?.closest('table'), box = table?.getBoundingClientRect();
  if (!box || box.bottom < 0 || box.top > window.innerHeight) { tools.hidden = true; return; }
  // Uma janela modal cobre o resto da página: os botões entram nela.
  const host = editor.closest('dialog') || document.body;
  if (tools.parentElement !== host) host.append(tools);
  tools.hidden = false;
  const { offsetWidth: width, offsetHeight: height } = tools, left = Math.max(6, Math.min(box.left, window.innerWidth - width - 6));
  const bars = [...document.querySelectorAll('.pulpit-editor-toolbar,.library-header')].map(bar => bar.getBoundingClientRect()).filter(bar => bar.height && bar.left < left + width && bar.right > left);
  // De preferência embaixo, onde não cobre o que já foi escrito antes da tabela.
  let top = box.bottom + 6;
  if (top + height > window.innerHeight - 6) {
    top = box.top - height - 6;
    if (top < 6 || bars.some(bar => bar.bottom > top && bar.top < top + height)) top = window.innerHeight - height - 6;
  }
  tools.style.left = '0px'; tools.style.top = '0px';
  const origin = tools.getBoundingClientRect();
  tools.style.left = `${left - origin.left}px`; tools.style.top = `${top - origin.top}px`;
}
