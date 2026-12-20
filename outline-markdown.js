const escapeText = text => text.replace(/[&<>]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[ch]));
const inlinePattern = /\\([\\`*_~=])|(`[^\n`]+`)|(\*\*\*[^\n]+?\*\*\*|___[^\n]+?___)|(?<![*_])(\*\*(?!\*)[^\n]+?\*\*(?!\*)|__(?!_)[^\n]+?__(?!_))|(~~[^\n]+?~~)|(==[^\n]+?==)|(?<![\p{L}*_])(\*[^\n*]+?\*|_[^\n_]+?_)(?![\p{L}*_])/gu;

function inlineMarkdown(text) {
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

const heading = /^(#{1,6})\s+(.+)$/;
const listItem = /^([-+*]|\d+\.)\s+(.+)$/;
const isRule = text => /^(?:-{3,}|\*{3,}|_{3,})$/.test(text.trim());

export function markdownOutlineHtml(raw) {
  const lines=String(raw||'').replace(/\r\n?/g,'\n').trim().split('\n');
  const html=[];
  let list='',code=null;
  const closeList=()=>{if(list)html.push(`</${list}>`);list='';};
  for(const line of lines){
    if(/^\s*```/.test(line)){
      closeList();
      if(code){html.push(`<pre><code>${escapeText(code.join('\n'))}</code></pre>`);code=null;}
      else code=[];
      continue;
    }
    if(code){code.push(line);continue;}
    const item=line.match(listItem);
    if(item){
      const tag=item[1].endsWith('.')?'ol':'ul';
      if(list!==tag){closeList();list=tag;html.push(`<${tag}>`);}
      html.push(`<li>${inlineMarkdown(item[2])}</li>`);
      continue;
    }
    closeList();
    const title=line.match(heading);
    if(title){const tag='h'+title[1].length;html.push(`<${tag}>${inlineMarkdown(title[2])}</${tag}>`);}
    else if(isRule(line))html.push('<hr>');
    else if(/^>\s?/.test(line))html.push(`<blockquote>${inlineMarkdown(line.replace(/^>\s?/,''))}</blockquote>`);
    else if(line.trim())html.push(`<p>${inlineMarkdown(line)}</p>`);
  }
  closeList();
  if(code)html.push(`<pre><code>${escapeText(code.join('\n'))}</code></pre>`);
  return html.join('');
}

export function enableOutlineMarkdown(editor) {
  editor.addEventListener('paste',event=>{
    const text=event.clipboardData?.getData('text/plain');
    if(text===undefined)return;
    event.preventDefault();
    const selection=document.getSelection();
    const anchor=selection?.anchorNode;
    const element=anchor?.nodeType===Node.ELEMENT_NODE?anchor:anchor?.parentElement;
    if(element?.closest('pre,code')){
      document.execCommand('insertText',false,text);
    }else{
      const lines=text.replace(/\r\n?/g,'\n').split('\n');
      const hasMarkdown=lines.some(line=>heading.test(line)||listItem.test(line)||isRule(line)||/^\s*(?:>|\x60{3})/.test(line)
        ||inlineMarkdown(line)!==escapeText(line));
      if(!hasMarkdown){document.execCommand('insertText',false,text);return;}
      if(!editor.textContent.replace(/\u200b/g,'').trim()&&!editor.querySelector('hr')){
        editor.replaceChildren();
        selection.collapse(editor,0);
      }
      const html=markdownOutlineHtml(text);
      document.execCommand('insertHTML',false,!text.includes('\n')&&!/^<(?:h[1-6]|ul|ol|pre|hr|blockquote)\b/.test(html)
        ?inlineMarkdown(text):html);
    }
  });

  editor.addEventListener('keydown',event=>{
    if(event.key!=='Tab'||event.ctrlKey||event.metaKey||event.altKey||event.isComposing)return;
    event.preventDefault();
    document.execCommand(event.shiftKey?'outdent':'indent',false,null);
    editor.dispatchEvent(new Event('input',{bubbles:true}));
  });

  editor.addEventListener('beforeinput',event=>{
    if(event.isComposing||!['insertText','insertParagraph'].includes(event.inputType))return;
    const selection=document.getSelection();
    const node=selection?.anchorNode;
    if(!selection?.isCollapsed||node?.nodeType!==Node.TEXT_NODE||!editor.contains(node)||node.parentElement.closest('pre,code'))return;
    const offset=selection.anchorOffset;
    const prefix=node.data.slice(0,offset);
    const parent=node.parentElement;
    const block=parent.closest('p,div,h1,h2,h3,h4,h5,h6,li,blockquote')||editor;
    const cleanText=value=>String(value||'').replace(/\u200b/g,'');
    const isLineStart=()=>{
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
      range.setEnd(node,offset);
      return cleanText(range.toString())===cleanText(prefix);
    };
    const atBlockStart=isLineStart();
    const wholeBlockIsPrefix=cleanText(block.textContent)===cleanText(prefix);
    const replace=(start,command,value)=>{
      event.preventDefault();
      const range=document.createRange();range.setStart(node,start);range.setEnd(node,offset);
      selection.removeAllRanges();selection.addRange(range);
      if(command==='insertHTML')document.execCommand(command,false,value);
      else {document.execCommand('delete');document.execCommand(command,false,value);}
    };
    if(atBlockStart&&(event.data===' '||event.data==='\u00a0')){
      if(/^#{1,6}$/.test(prefix))return replace(0,'formatBlock','h'+prefix.length);
      if(/^[-+*]$/.test(prefix)){
        if(block.tagName==='LI'&&block.parentElement?.tagName==='UL')return;
        return replace(0,'insertUnorderedList');
      }
      if(/^\d+\.$/.test(prefix)){
        if(block.tagName==='LI'&&block.parentElement?.tagName==='OL')return;
        return replace(0,'insertOrderedList');
      }
      if(prefix==='>')return replace(0,'formatBlock','blockquote');
    }
    if(wholeBlockIsPrefix&&event.inputType==='insertParagraph'){
      if(isRule(prefix))return replace(0,'insertHorizontalRule');
      if(prefix==='```')return replace(0,'formatBlock','pre');
    }
    if(!event.data||!/[\`*_~=]/.test(event.data))return;
    const text=prefix+event.data;
    const match=[...text.matchAll(inlinePattern)].at(-1);
    if(!match||match[1]||match.index+match[0].length!==text.length||match.index>=offset)return;
    if(!match[0].slice(1,-1).trim())return;
    replace(match.index,'insertHTML',inlineMarkdown(match[0])+'&#8203;');
  });
}
