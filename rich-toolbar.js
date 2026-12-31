// Barra de formatação do esboço dos sermões, usada também nas notas dos cadernos.
import { insertTable } from './markdown-table.js';
import { shiftCaret } from './share-merge.js';
import { attachToolbarOverflow } from './toolbar-overflow.js';

const HIGHLIGHT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16 9-9 4 4-9 9H4zM12 8l3-3 4 4-3 3M4 21h16"/></svg>';

/** `ids`: só o esboço, que existe uma vez na página, usa os identificadores antigos. `plain`: só o que o markdown consegue guardar. */
export function richToolbarMarkup(label, { ids = false, plain = false } = {}) {
  const id = name => ids ? ` id="${name}"` : '';
  const rich = markup => plain ? '' : markup, pressed = plain ? ' aria-pressed="false"' : '';
  return `<div class="pulpit-editor-toolbar${plain ? ' is-plain' : ''}" role="toolbar" aria-label="${label}">
    <div class="toolbar-group" role="group" aria-label="Formatação em linha"><button type="button" data-command="bold" title="Negrito" aria-label="Negrito" aria-pressed="false"><b>B</b></button>
      <button type="button" data-command="italic" title="Itálico" aria-label="Itálico" aria-pressed="false"><i>I</i></button>
      ${rich('<button type="button" data-command="underline" title="Sublinhar" aria-label="Sublinhar" aria-pressed="false"><u>U</u></button>')}
      <button type="button" data-command="strikeThrough" title="Tachado" aria-label="Tachado" aria-pressed="false"><s>S</s></button>${plain ? `
      <button type="button" data-command="highlight" title="Realçar" aria-label="Realçar" aria-pressed="false">${HIGHLIGHT_ICON}</button>` : ''}</div>
    <span class="pulpit-toolbar-divider" aria-hidden="true"></span>
    <div class="toolbar-group pulpit-block-tools" role="group" aria-label="Blocos e listas"><button type="button" data-command="formatBlock" data-value="h1" title="Aplicar título" aria-label="Aplicar título"${pressed}><strong>H</strong></button>
      <button type="button" data-command="formatBlock" data-value="blockquote" title="Formatar como citação" aria-label="Formatar como citação"${pressed}><span aria-hidden="true">❝</span></button>
      <button type="button" data-command="insertUnorderedList" title="Lista com marcadores" aria-label="Lista com marcadores"${pressed}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/></svg></button>
      <button type="button" data-command="insertOrderedList" title="Lista numerada" aria-label="Lista numerada"${pressed}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 5h1v3M4 11c0-1 2-1 2 0 0 .7-2 1-2 2h2M4 17c0-1 2-1 2 0 0 .5-.4.8-1 .9.6.1 1 .4 1 1 0 1-2 1-2 0"/></svg></button>
      <button type="button" data-command="indent" title="Aumentar recuo" aria-label="Aumentar recuo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5h9M11 9h9M11 15h9M11 19h9M4 8l4 4-4 4"/></svg></button>
      <button type="button" data-command="outdent" title="Diminuir recuo" aria-label="Diminuir recuo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5h9M11 9h9M11 15h9M11 19h9M8 8l-4 4 4 4"/></svg></button>
      <button type="button" data-command="insertHorizontalRule" title="Inserir linha divisória" aria-label="Inserir linha divisória"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M7 7h10M7 17h10"/></svg></button>
      <button type="button" data-command="insertTable" title="Inserir tabela" aria-label="Inserir tabela"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM4 10h16M4 14.5h16M12 5v14"/></svg></button></div>
    <span class="pulpit-toolbar-divider" aria-hidden="true"></span>
    ${rich(`<div class="toolbar-group" role="group" aria-label="Cores do texto"><label class="outline-color-control" title="Cor do texto" aria-label="Cor do texto"><span>A</span><input type="color" data-rich="color"${id('outline-text-color')} value="#26332a" aria-label="Cor do texto"></label><label class="outline-highlight-control" title="Cor do realce" aria-label="Cor do realce">${HIGHLIGHT_ICON}<input type="color" data-rich="highlight"${id('outline-highlight-color')} value="#ffe793" aria-label="Cor do realce"></label></div>
    <span class="pulpit-toolbar-divider" aria-hidden="true"></span>
    <div class="toolbar-group" role="group" aria-label="Alinhamento"><button type="button" data-command="justifyLeft" title="Alinhar à esquerda" aria-label="Alinhar à esquerda" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 10h11M4 14h16M4 18h11"/></svg></button>
      <button type="button" data-command="justifyCenter" title="Centralizar" aria-label="Centralizar" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 10h10M4 14h16M7 18h10"/></svg></button>
      <button type="button" data-command="justifyRight" title="Alinhar à direita" aria-label="Alinhar à direita" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M9 10h11M4 14h16M9 18h11"/></svg></button>
      <button type="button" data-command="justifyFull" title="Justificar" aria-label="Justificar" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 10h16M4 14h16M4 18h16"/></svg></button></div>
    <span class="pulpit-toolbar-divider" aria-hidden="true"></span>`)}
    <div class="toolbar-group" role="group" aria-label="Histórico e limpeza"><button type="button" data-command="undo" title="Desfazer" aria-label="Desfazer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h9a7 7 0 0 1 7 7v2"/></svg></button>
      <button type="button" data-command="redo" title="Refazer" aria-label="Refazer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9h-9a7 7 0 0 0-7 7v2"/></svg></button>
      ${rich(`<button type="button" data-outline-versions title="Versões anteriores" aria-label="Versões anteriores"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.4"/><path d="M3.5 3.8v4.6h4.6M12 7.5V12l3 2"/></svg></button>`)}
      <button type="button" ${plain ? 'data-command="clear"' : `data-rich="clear"${id('outline-clear-format')}`} title="Limpar formatação" aria-label="Limpar formatação"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 15 7-7 8 8-4 4H8zM9 10l7 8m1-11 3 3M4 21h16"/></svg></button></div></div>`;
}

/** `reading` devolve o texto em edição; `changed` avisa que ele mudou; `versions` abre as versões anteriores. */
export function bindRichToolbar(toolbar, { reading, changed, versions }) {
  const run = (command, value = null, css = false) => {
    reading().focus();
    if (css) document.execCommand('styleWithCSS', false, true);
    if (command === 'insertTable') { insertTable(reading()); return; }
    // Tocar de novo em Justificar volta ao alinhamento comum.
    if (command === 'justifyFull' && document.queryCommandState(command)) command = 'justifyLeft';
    document.execCommand(command, false, value);
  };
  const sync = () => toolbar.querySelectorAll('[data-command][aria-pressed]').forEach(button => {
    let on = false;
    try { on = document.queryCommandState(button.dataset.command); } catch { /* comando sem estado neste navegador */ }
    button.setAttribute('aria-pressed', String(on));
  });
  toolbar.querySelectorAll('[data-command]').forEach(button => {
    button.onmousedown = event => event.preventDefault();
    button.onclick = () => { run(button.dataset.command, button.dataset.value || null); changed(); sync(); };
  });
  const color = (name, property, command) => {
    toolbar.querySelector(`[data-rich="${name}"]`).oninput = event => { toolbar.style.setProperty(property, event.target.value); run(command, event.target.value, true); changed(); };
  };
  color('color', '--outline-color', 'foreColor');
  color('highlight', '--highlight-color', 'hiliteColor');
  toolbar.querySelector('[data-rich="clear"]').onclick = () => { run('removeFormat'); run('formatBlock', 'p'); changed(); };
  toolbar.querySelector('[data-outline-versions]').onclick = versions;
  const overflow = attachToolbarOverflow(toolbar, { preferDirection: 'below' });
  return { sync, refreshOverflow: () => overflow?.refresh() };
}

export function printButton(label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'outline-print-button';
  button.title = 'Imprimir ou salvar como PDF';
  button.setAttribute('aria-label', label);
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7zM17 12h.01"></path></svg>';
  button.onclick = () => window.print();
  return button;
}

/** Troca o conteúdo sem tirar o cursor do lugar. */
export function replaceKeepingCaret(editor, html) {
  const selection = document.getSelection(), inside = document.activeElement === editor && selection?.rangeCount && editor.contains(selection.anchorNode);
  const offsetOf = (node, offset) => { const range = document.createRange(); range.selectNodeContents(editor); range.setEnd(node, offset); return range.toString().length; };
  const before = editor.textContent, points = inside ? [offsetOf(selection.anchorNode, selection.anchorOffset), offsetOf(selection.focusNode, selection.focusOffset)] : null;
  editor.innerHTML = html;
  if (!points) return;
  const place = offset => {
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode(), left = offset, last = null;
    while (node) { if (left <= node.length) return [node, left]; left -= node.length; last = node; node = walker.nextNode(); }
    return last ? [last, last.length] : [editor, 0];
  };
  const after = editor.textContent, [anchor, focus] = points.map(offset => place(shiftCaret(before, after, offset)));
  selection.setBaseAndExtent(...anchor, ...focus);
}
