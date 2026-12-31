import { convertTypedTable, enableTables, sheetToMarkdown, tableAt, tableHtml } from './markdown-table.js';

const escapeText = text => text.replace(/[&<>]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[ch]));
// Marcadores colados a um espaço são texto comum: "2 * 3 * 4" não vira itálico.
export const inlinePattern = /\\([\\`*_~=])|(`[^\n`]+`)|(\*\*\*(?!\s)[^\n]+?(?<!\s)\*\*\*|___(?!\s)[^\n]+?(?<!\s)___)|(?<![*_])(\*\*(?![*\s])[^\n]+?(?<!\s)\*\*(?!\*)|__(?![_\s])[^\n]+?(?<!\s)__(?!_))|(~~(?!\s)[^\n]+?(?<!\s)~~)|(==(?!\s)[^\n]+?(?<!\s)==)|(?<![\p{L}\p{N}*_])(\*(?!\s)[^\n*]+?(?<!\s)\*|_(?!\s)[^\n_]+?(?<!\s)_)(?![\p{L}\p{N}*_])/gu;

export function inlineMarkdown(text) {
  let html='',end=0;
  for(const match of text.matchAll(inlinePattern)){
    const [token,literal,code,both,bold,strike,highlight]=match;
    html+=escapeText(text.slice(end,match.index));
    if(literal)html+=escapeText(literal);
    else if(code)html+=`<code>${escapeText(token.slice(1,-1))}</code>`;
    else {
      const count=both?3:bold||strike||highlight?2:1;
      const content=inlineMarkdown(token.slice(count,-count));
      const tag=bold?'strong':strike?'s':highlight?'mark':'em';
      html+=both?`<strong><em>${content}</em></strong>`:`<${tag}>${content}</${tag}>`;
    }
    end=match.index+token.length;
  }
  return html+escapeText(text.slice(end));
}

export const heading = /^(#{1,6})\s+(.+)$/;
export const listItem = /^([ \t]*)([-+*]|\d{1,9}\.)\s+(.+)$/;
export const quoteLine = /^>\s?/;
export const fence = /^\s*```/;
export const isRule = text => /^(?:-{3,}|\*{3,}|_{3,})$/.test(text.trim());

/** Itens seguidos, com o recuo de cada um, viram listas dentro de listas. */
function listHtml(items) {
  const open=[];
  let html='';
  const close=()=>{html+=`</li></${open.pop().tag}>`;};
  for(const {indent,marker,content} of items){
    const tag=marker.endsWith('.')?'ol':'ul',width=indent.replace(/\t/g,'    ').length;
    while(open.length>1&&width<open.at(-1).width)close();
    if(open.length&&width<=open.at(-1).width+1){
      if(open.at(-1).tag===tag)html+='</li>';
      else close();
    }
    const top=open.at(-1);
    if(!top||top.tag!==tag||width>top.width+1){
      const first=tag==='ol'?parseInt(marker,10):1;
      html+=first===1?`<${tag}>`:`<${tag} start="${first}">`;
      open.push({tag,width});
    }
    html+=`<li>${content}`;
  }
  while(open.length)close();
  return html;
}

/** Com `lines`, cada linha do texto continua sendo uma linha, inclusive as vazias e os espaços do começo. */
export function markdownOutlineHtml(raw, {lines: exact=false}={}) {
  const source=String(raw||'').replace(/\r\n?/g,'\n'),lines=(exact?source:source.trim()).split('\n');
  const html=[];
  let items=[],code=null,skip=0;
  const closeList=()=>{if(items.length)html.push(listHtml(items));items=[];};
  for(const [index,line] of lines.entries()){
    if(index<skip)continue;
    if(code?fence.test(line):fence.test(line)&&(!exact||lines.slice(index+1).some(next=>fence.test(next)))){
      closeList();
      if(code){html.push(`<pre><code>${escapeText(code.join('\n'))}</code></pre>`);code=null;}
      else code=[];
      continue;
    }
    if(code){code.push(line);continue;}
    if(isRule(line)){closeList();html.push('<hr>');continue;}
    const item=line.match(listItem);
    if(item){items.push({indent:item[1],marker:item[2],content:inlineMarkdown(item[3])});continue;}
    closeList();
    const table=tableAt(lines,index);
    if(table){html.push(tableHtml(table,inlineMarkdown));skip=table.end;continue;}
    const title=line.match(heading);
    if(title){const tag='h'+title[1].length;html.push(`<${tag}>${inlineMarkdown(title[2])}</${tag}>`);}
    else if(quoteLine.test(line)&&(!exact||line.replace(quoteLine,'').trim()))html.push(`<blockquote>${inlineMarkdown(line.replace(quoteLine,''))}</blockquote>`);
    else if(exact)html.push(`<div>${inlineMarkdown(line)||'<br>'}</div>`);
    else if(line.trim())html.push(`<p>${inlineMarkdown(line)}</p>`);
  }
  closeList();
  if(code)html.push(`<pre><code>${escapeText(code.join('\n'))}</code></pre>`);
  return html.join('');
}

/** Nos campos editáveis o realce é uma cor de fundo: o navegador sabe tirá-la, mas não sabe desfazer um <mark>. */
export const HIGHLIGHT = 'rgb(255, 231, 147)';
export const editableMarks = html => html.replace(/<mark>/g,`<span style="background-color: ${HIGHLIGHT};">`).replace(/<\/mark>/g,'</span>');

const visible = value => String(value||'').replace(/\u200b/g,'');
const BLOCKS = 'td,th,p,div,h1,h2,h3,h4,h5,h6,li,blockquote,pre';

/** Formata enquanto a pessoa digita ou cola. `lines` mantém cada linha colada como está; `tabInLists` deixa o Tab sair do campo fora das listas. */
export function enableOutlineMarkdown(editor, {lines=false, tabInLists=false}={}) {
  const marks=lines?editableMarks:html=>html;
  enableTables(editor);
  editor.addEventListener('paste',event=>{
    let text=event.clipboardData?.getData('text/plain');
    if(text===undefined)return;
    if(/<table\b/i.test(event.clipboardData.getData('text/html')))text=sheetToMarkdown(text)||text;
    event.preventDefault();
    const selection=document.getSelection();
    const anchor=selection?.anchorNode;
    const element=anchor?.nodeType===Node.ELEMENT_NODE?anchor:anchor?.parentElement;
    const cell=element?.closest('td,th');
    if(element?.closest('pre,code')){
      document.execCommand('insertText',false,text);
    }else if(cell&&editor.contains(cell)){
      // Uma célula guarda uma linha só.
      document.execCommand('insertHTML',false,marks(inlineMarkdown(text.trim().replace(/\s*\n\s*/g,' '))));
    }else{
      const rows=text.replace(/\r\n?/g,'\n').split('\n');
      const hasMarkdown=rows.some((line,index)=>tableAt(rows,index)||heading.test(line)||listItem.test(line)||isRule(line)||/^\s*(?:>|\x60{3})/.test(line)
        ||inlineMarkdown(line)!==escapeText(line));
      if(!hasMarkdown){document.execCommand('insertText',false,text);return;}
      if(!visible(editor.textContent).trim()&&!editor.querySelector('hr')){
        editor.replaceChildren();
        selection.collapse(editor,0);
      }
      const html=markdownOutlineHtml(text,{lines});
      document.execCommand('insertHTML',false,marks(!text.includes('\n')&&!/^<(?:h[1-6]|ul|ol|pre|hr|blockquote)\b/.test(html)
        ?inlineMarkdown(text):html));
    }
  });

  editor.addEventListener('keydown',event=>{
    if(event.key!=='Tab'||event.ctrlKey||event.metaKey||event.altKey||event.isComposing)return;
    const anchor=document.getSelection()?.anchorNode,item=(anchor?.nodeType===Node.ELEMENT_NODE?anchor:anchor?.parentElement)?.closest('li');
    if(tabInLists&&!(item&&editor.contains(item)))return;
    event.preventDefault();
    document.execCommand(event.shiftKey?'outdent':'indent',false,null);
    editor.dispatchEvent(new Event('input',{bubbles:true}));
  });

  /** Onde está o cursor: o bloco e o texto que vem antes na mesma linha. Nulo quando não é lugar de formatar. */
  function caretPlace(){
    const selection=document.getSelection(),node=selection?.anchorNode;
    if(!selection?.isCollapsed||!node||!editor.contains(node))return null;
    const element=node.nodeType===Node.ELEMENT_NODE?node:node.parentElement;
    const found=element.closest(BLOCKS),block=found&&found!==editor&&editor.contains(found)?found:editor;
    return {selection,node,offset:selection.anchorOffset,element,block};
  }
  function isLineStart({node,block},prefix){
    const range=document.createRange();
    if(block!==editor){
      range.setStart(block,0);
    }else{
      let startNode=node;
      while(startNode.parentNode&&startNode.parentNode!==editor)startNode=startNode.parentNode;
      let prev=startNode.previousSibling;
      while(prev){
        if(prev.nodeType===Node.ELEMENT_NODE&&/^(BR|P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|HR|PRE)$/.test(prev.tagName)){
          range.setStartAfter(prev);
          break;
        }
        prev=prev.previousSibling;
      }
      if(!prev)range.setStart(editor,0);
    }
    range.setEnd(node,prefix.length);
    return visible(range.toString())===visible(prefix);
  }
  /** O que `prefix` seguido de `data` deve virar: comando, valor e onde começa a marcação. */
  function shortcutFor(place,prefix,data){
    const {block}=place,typed=visible(prefix);
    if(!/^T[DH]$/.test(block.tagName)&&(data===' '||data==='\u00a0')&&/^(?:#{1,6}|[-+*]|\d{1,9}\.|>)$/.test(typed)&&isLineStart(place,prefix)){
      if(typed[0]==='#')return {start:0,command:'formatBlock',value:'h'+typed.length};
      if(typed==='>')return {start:0,command:'formatBlock',value:'blockquote'};
      const ordered=typed.endsWith('.'),list=block.closest('li')?.parentElement;
      if(list&&editor.contains(list)&&list.tagName===(ordered?'OL':'UL'))return null;
      return {start:0,command:ordered?'insertOrderedList':'insertUnorderedList'};
    }
    if(!data||!/[\`*_~=]/.test(data))return null;
    const text=prefix+data,match=[...text.matchAll(inlinePattern)].at(-1);
    if(!match||match[1]||match.index+match[0].length!==text.length||match.index>=prefix.length)return null;
    if(!match[0].slice(1,-1).trim())return null;
    return {start:match.index,command:'insertHTML',value:inlineMarkdown(match[0])+'&#8203;'};
  }
  /** Os links de referências partem o texto em pedaços e podem deixar o cursor entre eles; a marcação precisa ser lida inteira. */
  function joinTextAtCaret(){
    const selection=document.getSelection(),anchor=selection?.anchorNode;
    if(!selection?.isCollapsed||!anchor||!editor.contains(anchor))return;
    const isText=node=>node?.nodeType===Node.TEXT_NODE;
    const text=isText(anchor)?anchor:anchor.childNodes[selection.anchorOffset-1];
    if(!isText(text))return;
    if(text!==anchor)selection.collapse(text,text.data.length);
    if(isText(text.previousSibling)||isText(text.nextSibling))text.parentNode.normalize();
  }
  /** O navegador copia o tamanho e a fonte do lugar antigo para dentro do que insere ou junta: um negrito no título ficaria menor que o título. */
  function dropCopiedLook(names){
    const block=caretPlace()?.block;
    if(!block)return;
    for(const element of block.querySelectorAll('[style]')){
      for(const name of names)element.style.removeProperty(name);
      if(!element.getAttribute('style'))element.removeAttribute('style');
    }
  }
  let replaced='';
  function run({selection,node,offset},{start,command,value}){
    replaced=node.data.slice(start,offset);
    const range=document.createRange();range.setStart(node,start);range.setEnd(node,offset);
    selection.removeAllRanges();selection.addRange(range);
    if(command==='insertHTML'){document.execCommand(command,false,marks(value));dropCopiedLook(['font-size','font-family','font-weight','font-style']);}
    else {document.execCommand('delete');document.execCommand(command,false,value);}
  }

  editor.addEventListener('beforeinput',event=>{
    if(event.isComposing||event.defaultPrevented)return;
    const place=caretPlace();
    if(!place)return;
    const {node,offset,element,block}=place,inText=node.nodeType===Node.TEXT_NODE;
    // Apagar no começo de um título ou citação, ou Enter em um deles vazio, volta ao texto comum.
    const plain=/^(?:H[1-6]|BLOCKQUOTE)$/.test(block.tagName)||block.closest('blockquote')&&editor.contains(block.closest('blockquote'));
    const before=document.createRange();before.setStart(block,0);before.setEnd(node,offset);
    const atStart=!visible(before.toString()),empty=!visible(block.textContent);
    if(plain&&block!==editor&&atStart&&(event.inputType==='deleteContentBackward'||empty&&event.inputType==='insertParagraph')){
      event.preventDefault();
      document.execCommand('formatBlock',false,'div');
      if(block.closest('blockquote')&&editor.contains(block))document.execCommand('outdent');
      return;
    }
    if(event.inputType==='deleteContentBackward'&&atStart&&block.tagName==='LI'){event.preventDefault();document.execCommand('outdent');return;}
    if(!inText||event.inputType!=='insertParagraph')return;
    const prefix=node.data.slice(0,offset);
    if(element.closest('pre,code')||visible(block===editor?prefix:block.textContent)!==visible(prefix)||!isLineStart(place,prefix))return;
    if(convertTypedTable(editor,block,node,text=>marks(inlineMarkdown(text)))){event.preventDefault();return;}
    const action=isRule(prefix)?{start:0,command:'insertHorizontalRule'}:visible(prefix)==='```'?{start:0,command:'formatBlock',value:'pre'}:null;
    if(!action)return;
    event.preventDefault();
    run(place,action);
  });

  // Confere o que já entrou no texto: assim funciona com teclados de celular, que escrevem por composição, e Ctrl+Z devolve o que foi digitado.
  const applyTyped=()=>{
    joinTextAtCaret();
    const place=caretPlace();
    if(!place||place.node.nodeType!==Node.TEXT_NODE||place.element.closest('pre,code'))return;
    const text=place.node.data.slice(0,place.offset);
    if(!text)return;
    const action=shortcutFor(place,text.slice(0,-1),text.slice(-1));
    if(action)run(place,action);
  };
  // Sem barra de ferramentas, a marca vale só para o trecho: Enter no fim de um negrito começa uma linha comum.
  if(lines)editor.addEventListener('input',event=>{
    if(event.inputType!=='insertParagraph'||visible(caretPlace()?.block.textContent))return;
    for(const command of ['bold','italic','strikeThrough'])if(document.queryCommandState(command))document.execCommand(command);
  });
  let composed=false;
  editor.addEventListener('compositionend',()=>{composed=true;setTimeout(()=>{composed=false;if(editor.isConnected)applyTyped();});});
  editor.addEventListener('input',event=>{
    if(event.inputType!=='historyUndo')return;
    // Ao desfazer, o navegador deixa a marcação selecionada, e a próxima letra a apagaria.
    const selection=document.getSelection();
    if(replaced&&!selection.isCollapsed&&visible(selection.toString())===visible(replaced))selection.collapseToEnd();
  });
  editor.addEventListener('input',event=>{if(/^delete/.test(event.inputType||''))dropCopiedLook(['font-size','font-family','font-weight']);else if(!event.isComposing&&!composed&&event.inputType==='insertText')applyTyped();});
}
