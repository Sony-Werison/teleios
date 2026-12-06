import {bibleReferenceBooks} from './bible-reference.js';
import bundledSermonOutline from './sermon-outline.json';
let sermonOutlineSource=(()=>{try{const profiles=JSON.parse(localStorage.getItem('canvas-biblico-sermon-structure-profiles-v1')||'null'),active=profiles?.profiles?.find(item=>item.id===profiles.activeId)?.structure;if(active?.schemaVersion===2&&Array.isArray(active.stages))return active;const saved=JSON.parse(localStorage.getItem('canvas-biblico-sermon-structure-v1')||'null');if(saved?.schemaVersion===2&&Array.isArray(saved.stages))return saved}catch{}return bundledSermonOutline})();
const sermonStageAliases={};
const sermonV2FieldSources=Object.create(null);
function normalizeSermonOutline(source){if(source.schemaVersion!==2||!Array.isArray(source.stages))return source;const sections=[],stages={};for(const stage of source.stages){const key=sermonStageAliases[stage.id]||stage.id,indices=[];for(const group of stage.groups||[]){const index=sections.length,fields=(group.fields||[]).map(field=>{sermonV2FieldSources[field.id]=field;return{k:field.id,q:field.label||'',h:[field.hint,field.help,field.example?`Exemplo: ${field.example}`:''].filter(Boolean).join(' · '),d:[...(field.dependsOn||[]),...(field.refs||[])],c:field.type==='checkbox',options:field.options||[],type:field.type};});sections.push({t:group.title||stage.title,s:group.hint||'',f:fields,_v2:true,_group:group,_stage:stage.id});indices.push(index);}stages[key]={title:stage.title,intro:stage.intro||'',navLabel:stage.navLabel||stage.title,sections:indices};}return{...source,stages,sections,genres:source.genres||{},genreQuestions:source.genreQuestions||{},applicationQuestions:[],_v2:true};}
const sermonOutline=normalizeSermonOutline(sermonOutlineSource);
if (sermonOutline._v2) for (const bank of Object.values(sermonOutlineSource.genreQuestions || {})) {
  for (const questions of Object.values(bank)) for (const field of questions) sermonV2FieldSources[field.id] = field;
}
const sermonGenres=sermonOutline.genres,sermonGenreQuestions=sermonOutline.genreQuestions,sermonFormSections=sermonOutline.sections,sermonApplicationQuestions=sermonOutline.applicationQuestions;
import {reflowAfterDrag,fitRowsToSlides,applySlideBreaks,diagramPageHeight} from './flow.js';
import {openColorPalette} from './colors.js';
import {renderStructureLayout,validateSermonStructure} from './structure-editor.js';
import {guidesFor,connectionAnchorPoint,connectionLine,layoutReverses} from './geometry.js';
import {createDiagramPowerPoint} from './powerpoint.js';
import {diagramObjectDefaults,diagramObjectSvg,diagramShapeGroups,diagramShapes,isDiagramObject} from './diagram-objects.js';
const $ = id => document.getElementById(id);
const board = $('board'), status = $('status');
const key = 'canvas-biblico-web-v1';
const diagramNoteDefaults = {shape:'square', size:20, background:'#fff7cf', border:'#e3d9a8', color:'#202b38'};
const diagramNoteHeights = new Map();
let diagramComplementWord = null;
let diagramAnnotationTool = null;
let diagramInsertShape = null;
let cancelObjectGesture = null;
let items = [], connections = [], divisions = new Set(), selected = new Set(), selectedConnectionIndex=-1, original = false, scale = 1, boardHeight = 675, lastTap = null, connectionStyle='arrow', connectionMode=false, connectionDraft=null, connectionHoverId=null;
let historyCurrent=null, undoStack=[], redoStack=[];
const id = () => globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
let diagramFeedbackTimeout;
function report(message) {
  status.textContent = message;
  const feedback = $('diagram-feedback');
  if (feedback && board.getClientRects().length && board.closest('.dock-pane-focused') && !document.body.classList.contains('sermon-library-open')) {
    feedback.textContent = message;
    clearTimeout(diagramFeedbackTimeout);
    diagramFeedbackTimeout = setTimeout(() => { feedback.textContent = ''; }, 3500);
  }
}
function settings(){return {reflow:$('reflow').checked,guides:$('guides').checked,indentStep:Math.max(8,Math.min(300,Number($('indent-step').value)||48)),lineStep:Math.max(32,Math.min(300,Number($('line-step').value)||48)),gridVisible:$('grid-visible').checked,gridSize:Number($('grid-size').value)||20,pageOutline:$('page-outline').checked,paperColor:$('paper-color').value,connectionsVisible:$('connections-visible').checked,connectionPoints:$('connection-points').checked,documentTitle:$('document-title').value.trim()||'Estudo b\u00edblico'};}
function restoreSettings(s){if(!s||typeof s!=='object')return;const boolIds={reflow:'reflow',guides:'guides',gridVisible:'grid-visible',pageOutline:'page-outline',connectionsVisible:'connections-visible',connectionPoints:'connection-points'};for(const [name,id] of Object.entries(boolIds))if(typeof s[name]==='boolean')$(id).checked=s[name];for(const [name,id,min] of [['indentStep','indent-step',8],['lineStep','line-step',32]])if(Number.isFinite(s[name])&&s[name]>=min&&s[name]<=300)$(id).value=s[name];if([12,20,32].includes(s.gridSize))$('grid-size').value=String(s.gridSize);if(typeof s.paperColor==='string'&&/^#[0-9a-f]{6}$/i.test(s.paperColor))$('paper-color').value=s.paperColor;if(typeof s.documentTitle==='string')$('document-title').value=s.documentTitle;if(!$('viewport').hidden)$('workspace-title').textContent=$('document-title').value.trim()||'Estudo b\u00edblico';}
function snapshot(){return JSON.stringify({items,connections,divisions:[...divisions],settings:settings()});}
function updateHistoryButtons(){$('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length;}
function recordHistory(){const next=snapshot();if(historyCurrent!==null&&historyCurrent!==next){undoStack.push(historyCurrent);if(undoStack.length>100)undoStack.shift();redoStack=[];}historyCurrent=next;updateHistoryButtons();}
function persist(){recordHistory();try{localStorage.setItem(key,JSON.stringify({version:1,items,connections,divisions:[...divisions],settings:settings()}));}catch{report('Não foi possível salvar automaticamente. Salve o projeto em arquivo.');}}
function applyHistory(value){const state=JSON.parse(value);items=state.items;connections=state.connections;divisions=new Set(state.divisions||[]);restoreSettings(state.settings);selected.clear();selectedConnectionIndex=-1;exitConnectionMode();historyCurrent=value;persist();render();}
function undo(){if(!undoStack.length)return;redoStack.push(historyCurrent);applyHistory(undoStack.pop());report('Alteração desfeita.');}
function redo(){if(!redoStack.length)return;undoStack.push(historyCurrent);applyHistory(redoStack.pop());report('Alteração refeita.');}
$('undo').onclick=undo;$('redo').onclick=redo;
document.addEventListener('keydown',e=>{if(!(e.ctrlKey||e.metaKey)||e.altKey||!['z','y'].includes(e.key.toLowerCase()))return;const target=e.target;if(target instanceof HTMLElement&&(target.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)))return;e.preventDefault();if(e.key.toLowerCase()==='y'||e.shiftKey)redo();else undo();});
function widthOf(w){if(isDiagramObject(w))return w.width;if(w.kind==='note')return 240;const ctx=document.createElement('canvas').getContext('2d');ctx.font=`${w.italic?'italic ':''}${w.bold?'bold ':''}28px Arial`;return ctx.measureText(w.text).width;}
const itemHeight = item => isDiagramObject(item) ? item.height : item.kind==='note' ? 300 : 40;
function darkMode(){return document.body.classList.contains('dark-theme')}
function themedTextColor(value){if(!darkMode()||!/^#[0-9a-f]{6}$/i.test(value||''))return value||'#202b38';const rgb=[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255),linear=rgb.map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4),luma=.2126*linear[0]+.7152*linear[1]+.0722*linear[2];if(luma>=.48)return value;const mix=Math.min(.88,(.67-luma)/(1-luma));return '#'+rgb.map(c=>Math.round((c+(1-c)*mix)*255).toString(16).padStart(2,'0')).join('')}
function themedHighlight(value){if(!darkMode()||!/^#[0-9a-f]{6}$/i.test(value||''))return value;const rgb=[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255),max=Math.max(...rgb),min=Math.min(...rgb),delta=max-min,luma=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];if(delta<.08)return '#454545';let hue=max===rgb[0]?60*((rgb[1]-rgb[2])/delta%6):max===rgb[1]?60*((rgb[2]-rgb[0])/delta+2):60*((rgb[0]-rgb[1])/delta+4);if(hue<0)hue+=360;const sat=Math.max(.3,Math.min(.62,delta/(1-Math.abs(2*(max+min)/2-1))||.3)),light=.27+Math.min(.09,Math.max(0,(luma-.35)*.13)),c=(1-Math.abs(2*light-1))*sat,x=c*(1-Math.abs((hue/60)%2-1)),m=light-c/2,rgbOut=hue<60?[c,x,0]:hue<120?[x,c,0]:hue<180?[0,c,x]:hue<240?[0,x,c]:hue<300?[x,0,c]:[c,0,x];return '#'+rgbOut.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('')}
function themedPaperColor(value){if(!darkMode())return value;return value.toLowerCase()==='#ffffff'||value.toLowerCase()==='#fff'?'#202020':themedHighlight(value)}
function renderLines(scene){
 if(original)return;const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox',`0 0 1200 ${boardHeight}`);svg.setAttribute('class','decorations');
 const line=(x1,y1,x2,y2,color,arrow=false,dashed=false)=>{const l=document.createElementNS(ns,'line');for(const [key,v] of Object.entries({x1,y1,x2,y2}))l.setAttribute(key,v);l.setAttribute('stroke',color);l.setAttribute('stroke-width','2');if(arrow)l.setAttribute('marker-end','url(#arrowhead)');if(dashed)l.setAttribute('stroke-dasharray','6 5');svg.append(l);return l;};
 const defs=document.createElementNS(ns,'defs');
 svg.append(defs);
 const markers=new Map();
 const arrowMarker=color=>{
  if (!markers.has(color)) {
   const marker=document.createElementNS(ns,'marker'), tip=document.createElementNS(ns,'path');
   const id='diagram-arrowhead-'+markers.size;
   for (const [name,value] of Object.entries({id,markerWidth:8,markerHeight:8,refX:7,refY:4,orient:'auto'})) marker.setAttribute(name,value);
   tip.setAttribute('d','M0 0 L8 4 L0 8 Z');
   tip.setAttribute('fill',color);
   marker.append(tip);
   defs.append(marker);
   markers.set(color,id);
  }
  return 'url(#'+markers.get(color)+')';
 };
 if($('guides').checked)for(const g of guidesFor(scene,Math.max(8,Number($('indent-step').value)||48))){line(g.x,g.top,g.x,g.bottom,'#9aa9a5');for(const t of g.ticks)line(g.x,t.y,t.endX,t.y,'#9aa9a5');}
 if($('connections-visible').checked)for(const [index,c] of connections.entries()){const p=connectionLine(c,scene,widthOf);if(!p)continue;const style=c.style||'arrow',color=c.color||'#345e5a',width=Number(c.width)||2,mid=(p.x1+p.x2)/2,bend=Number.isFinite(c.bend)?c.bend:Math.min(p.y1,p.y2)-38;let d=`M ${p.x1} ${p.y1} L ${p.x2} ${p.y2}`;if(style==='curve')d=`M ${p.x1} ${p.y1} Q ${mid} ${bend} ${p.x2} ${p.y2}`;if(style==='elbow')d=`M ${p.x1} ${p.y1} H ${Number.isFinite(c.bendX)?c.bendX:mid} V ${p.y2} H ${p.x2}`;if(style==='brace'||style==='bracket'){const y1=Math.min(p.y1,p.y2)-12,y2=Math.max(p.y1,p.y2)+22,x=Math.min(p.x1,p.x2)-13;d=style==='brace'?`M ${x+9} ${y1} C ${x} ${y1} ${x} ${y1+12} ${x+7} ${(y1+y2)/2-7} C ${x+10} ${(y1+y2)/2-2} ${x+10} ${(y1+y2)/2+2} ${x+7} ${(y1+y2)/2+7} C ${x} ${y2-12} ${x} ${y2} ${x+9} ${y2}`:`M ${x+9} ${y1} H ${x} V ${y2} H ${x+9}`;}
  const ink=darkMode()&&!c.color?'#91b59b':color;
  const path=document.createElementNS(ns,'path');path.setAttribute('d',d);path.setAttribute('fill','none');path.setAttribute('stroke',ink);path.setAttribute('stroke-width',String(width));path.setAttribute('stroke-linecap','round');if(style==='dashed')path.setAttribute('stroke-dasharray','6 5');if(style!=='line'&&style!=='brace'&&style!=='bracket')path.setAttribute('marker-end',arrowMarker(ink));svg.append(path);
  const hit=document.createElementNS(ns,'path');hit.setAttribute('d',d);hit.setAttribute('fill','none');hit.setAttribute('stroke','transparent');hit.setAttribute('stroke-width',String(Math.max(14,width+10)));hit.classList.add('connector-hit');hit.dataset.connectionIndex=String(index);hit.addEventListener('pointerdown',event=>{if(connectionMode)return;event.preventDefault();event.stopPropagation();selectedConnectionIndex=index;selected.clear();const current=connections[index];const start=boardPoint(event.clientX,event.clientY),initial=connectionLine(current,diagramScene(),widthOf);let dragged=false;const move=ev=>{const point=boardPoint(ev.clientX,ev.clientY),dx=point.x-start.x,dy=point.y-start.y;if(Math.hypot(dx,dy)<3||!initial)return;dragged=true;const scene=diagramScene(),from=scene.find(item=>item.id===current.from),to=scene.find(item=>item.id===current.to);if(from)current.fromAnchor=closestWordAnchor(from,initial.x1+dx,initial.y1+dy);if(to)current.toAnchor=closestWordAnchor(to,initial.x2+dx,initial.y2+dy);render()};const up=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);dragged?changed('Seta movida para outros pontos de conexão.'):render()};window.addEventListener('pointermove',move);window.addEventListener('pointerup',up,{once:true});});svg.append(hit);
  if($('connection-points').checked&&style!=='brace'&&style!=='bracket')for(const [cx,cy] of [[p.x1,p.y1],[p.x2,p.y2]]){const point=document.createElementNS(ns,'circle');point.setAttribute('cx',cx);point.setAttribute('cy',cy);point.setAttribute('r','4');point.setAttribute('fill',color);svg.append(point);}}
 board.insertBefore(svg, board.querySelector('.item'));
}
const connectionAnchorNames=['n','ne','e','se','s','sw','w','nw'];
function diagramScene() {
  if (original) return items;
  const scene = applySlideBreaks(layoutReverses(items,widthOf), divisions);
  for (const item of scene) if (item.kind === 'note') item.connectorHeight = diagramNoteHeights.get(item.id);
  return scene;
}
function pointOnWord(item,anchor) { return connectionAnchorPoint(item,anchor,widthOf); }
function closestWordAnchor(item,x,y){let nearest='e',distance=Infinity;for(const anchor of connectionAnchorNames){const point=pointOnWord(item,anchor),next=Math.hypot(point.x-x,point.y-y);if(next<distance){distance=next;nearest=anchor}}return nearest}
function boardPoint(clientX,clientY){const rect=board.getBoundingClientRect();return{x:(clientX-rect.left)/scale,y:(clientY-rect.top)/scale}}

function validDiagramObject(item) {
  return isDiagramObject(item) && Object.hasOwn(diagramShapes,item.shape)
    && item.width>=24 && item.width<=1200 && item.height>=24 && item.height<=675
    && Number.isFinite(item.width) && Number.isFinite(item.height);
}

function diagramObjectPosition(x,y,{width,height}) {
  const pageTop=Math.floor(Math.max(0,y)/675)*675;
  return {x:Math.max(0,Math.min(1200-width,x)),y:Math.max(pageTop,Math.min(pageTop+675-height,y))};
}

function setDiagramObjectBounds(element,item) {
  for(const [property,value] of [['left',item.x],['top',item.y],['width',item.width],['height',item.height]]){
    element.style[property]=value+'px';
  }
}

function renderDiagramObject(item,preview=false) {
  const element=document.createElement('div');
  const isSelected=!preview&&selected.has(item.id);
  element.className=`item diagram-object${isSelected?' selected':''}${preview?' diagram-object-preview':''}`;
  element.dataset.shape=item.shape;
  setDiagramObjectBounds(element,item);
  const ink=item.stroke===null?'transparent':themedTextColor(item.stroke||diagramObjectDefaults.stroke);
  element.style.setProperty('--object-stroke',ink);
  element.style.setProperty('--object-fill',item.fill===null?'transparent':item.fill||diagramObjectDefaults.fill);
  if(item.kind==='shape')element.innerHTML=diagramObjectSvg(item.shape);
  if(item.shape==='line'&&item.flipV)element.classList.add('diagram-object-flip-line');
  const label=document.createElement('span');
  label.className='diagram-object-label';
  label.style.fontSize=(item.size||diagramObjectDefaults.size)+'px';
  label.style.color=item.fill?item.color||diagramObjectDefaults.color:themedTextColor(item.color||diagramObjectDefaults.color);
  label.style.fontWeight=item.bold?'bold':'normal';
  label.style.fontStyle=item.italic?'italic':'normal';
  if(item.underline){label.style.textDecorationLine='underline';label.style.textDecorationStyle=item.underline;}
  label.textContent=item.text;
  element.append(label);
  if(preview)return element;
  element.dataset.itemId=item.id;
  element.addEventListener('pointerdown',event=>startDrag(event,items.find(entry=>entry.id===item.id)));
  if(isSelected&&selected.size===1&&!connectionMode&&!diagramAnnotationTool){
    const handle=document.createElement('span');
    handle.className='diagram-object-resize';
    handle.title='Redimensionar';
    handle.addEventListener('pointerdown',event=>resizeDiagramObject(event,item,element));
    element.append(handle);
  }
  return element;
}

function trackObjectGesture(event,move,finish,cancel) {
  const gesture=new AbortController();
  const {signal}=gesture;
  const clear=()=>{gesture.abort();cancelObjectGesture=null;};
  const forPointer=callback=>next=>{if(next.pointerId===event.pointerId)callback(next);};
  cancelObjectGesture=()=>{clear();cancel();};
  window.addEventListener('pointermove',forPointer(move),{signal});
  window.addEventListener('pointerup',forPointer(next=>{clear();finish(next);}),{signal});
  window.addEventListener('pointercancel',forPointer(()=>cancelObjectGesture()),{signal});
}

function resizeDiagramObject(event,item,element) {
  if(event.button!==0)return;
  event.preventDefault();event.stopPropagation();
  const pageBottom=(Math.floor(item.y/675)+1)*675;
  const bounds=next=>{
    const point=boardPoint(next.clientX,next.clientY);
    return {width:Math.max(24,Math.min(1200-item.x,point.x-item.x)),height:Math.max(24,Math.min(pageBottom-item.y,point.y-item.y))};
  };
  trackObjectGesture(event,next=>setDiagramObjectBounds(element,{...item,...bounds(next)}),next=>{
    Object.assign(items.find(entry=>entry.id===item.id),bounds(next));
    changed('Objeto redimensionado.');
  },()=>setDiagramObjectBounds(element,item));
}

const diagramObjectEditor=$('diagram-object-editor');
const diagramObjectForm=$('diagram-object-form');
let editingDiagramObjectId=null;
let draftDiagramObject=null;
function openDiagramObjectEditor(item,isNew=false) {
  draftDiagramObject=isNew?item:null;
  editingDiagramObjectId=item.id;
  $('diagram-object-title').textContent=diagramShapes[item.shape]?.label||'Editar objeto';
  for(const name of ['text','size','width','height','color','fill','stroke']){
    const input=diagramObjectForm.elements.namedItem(name);
    input.value=item[name]??diagramObjectDefaults[name];
  }
  diagramObjectForm.elements.transparent.checked=item.fill===null;
  diagramObjectForm.elements.noStroke.checked=item.stroke===null;
  if(!diagramObjectEditor.open)diagramObjectEditor.showModal();
  diagramObjectForm.elements.text.focus();
}
$('diagram-object-close').onclick=()=>diagramObjectEditor.close();
diagramObjectEditor.addEventListener('close',()=>{draftDiagramObject=null;});
$('diagram-edit-object').onclick=()=>{
  const item=items.find(entry=>selected.has(entry.id)&&isDiagramObject(entry));
  if(item)openDiagramObjectEditor(item);
};
diagramObjectForm.onsubmit=event=>{
  event.preventDefault();
  const draft=draftDiagramObject;
  const item=draft||items.find(entry=>entry.id===editingDiagramObjectId);
  if(!item)return;
  const values=new FormData(diagramObjectForm);
  const {width,height,size}=Object.fromEntries(['width','height','size'].map(name=>[name,Number(values.get(name))]));
  Object.assign(item,{width,height,size,text:values.get('text').trim(),color:values.get('color'),
    fill:values.has('transparent')?null:values.get('fill'),stroke:values.has('noStroke')?null:values.get('stroke')});
  Object.assign(item,diagramObjectPosition(item.x,item.y,item));
  if(draft){items.push(item);selected=new Set([item.id]);}
  diagramObjectEditor.close();
  board.focus({preventScroll:true});
  changed('Objeto atualizado.');
};

const insertPalette=$('diagram-insert');
insertPalette.innerHTML=diagramShapeGroups.map(([name,shapes])=>`<section class="diagram-insert-group">
  <h2>${name}</h2><div>${shapes.map(([shape,label])=>`<button type="button" data-insert-shape="${shape}" aria-label="${label}" title="${label}">${diagramObjectSvg(shape,true)}</button>`).join('')}</div>
</section>`).join('');
insertPalette.addEventListener('click',event=>{
  const button=event.target.closest('[data-insert-shape]');
  if(!button||original)return;
  exitConnectionMode();
  diagramInsertShape=button.dataset.insertShape;
  insertPalette.hidePopover();
  board.focus({preventScroll:true});
  render();
});

function newDiagramObject(shape) {
  const textbox=shape==='text';
  return {...diagramObjectDefaults,id:id(),shape,kind:textbox?'textbox':'shape',text:'',
    ...(textbox?{width:250,height:90,fill:null,stroke:null}:{}),...(shape==='line'?{height:40,fill:null}:{}),ox:0,oy:0};
}

function insertDiagramObject(item,bounds) {
  Object.assign(item,bounds,diagramObjectPosition(bounds.x,bounds.y,bounds));
  exitConnectionMode();
  selected=new Set();
  selectedConnectionIndex=-1;
  if(item.kind==='textbox'){
    render();
    openDiagramObjectEditor(item,true);
    return;
  }
  selected.add(item.id);
  items.push(item);
  changed('Objeto inserido.');
}

board.addEventListener('pointerdown',event=>{
  if(!diagramInsertShape||event.button!==0||original)return;
  event.preventDefault();event.stopImmediatePropagation();
  const item=newDiagramObject(diagramInsertShape);
  const start=boardPoint(event.clientX,event.clientY);
  const preview=renderDiagramObject({...item,x:start.x,y:start.y},true);
  const pageTop=Math.floor(start.y/675)*675;
  const bounds=next=>{
    if(Math.hypot(next.clientX-event.clientX,next.clientY-event.clientY)<4){
      return {x:start.x,y:start.y,width:item.width,height:item.height};
    }
    const point=boardPoint(next.clientX,next.clientY);
    const endX=Math.max(0,Math.min(1200,point.x));
    const endY=Math.max(pageTop,Math.min(pageTop+675,point.y));
    return {x:Math.min(start.x,endX),y:Math.min(start.y,endY),width:Math.max(24,Math.abs(endX-start.x)),height:Math.max(24,Math.abs(endY-start.y)),
      flipV:item.shape==='line'&&(endX-start.x)*(endY-start.y)<0};
  };
  board.append(preview);
  trackObjectGesture(event,next=>{
    const box=bounds(next);
    setDiagramObjectBounds(preview,{...box,...diagramObjectPosition(box.x,box.y,box)});
    preview.classList.toggle('diagram-object-flip-line',!!box.flipV);
  },next=>{preview.remove();insertDiagramObject(item,bounds(next));},()=>preview.remove());
},true);

board.addEventListener('keydown',event=>{
  if(event.key!=='Enter'||original)return;
  if(diagramInsertShape){
    event.preventDefault();
    const rect=diagramViewport.getBoundingClientRect();
    const point=boardPoint(rect.left+rect.width/2,rect.top+rect.height/2);
    const item=newDiagramObject(diagramInsertShape);
    insertDiagramObject(item,{x:point.x-item.width/2,y:point.y-item.height/2,width:item.width,height:item.height});
  }else if(selected.size===1){
    $('diagram-edit-object').click();
  }
});

function renderConnectionOverlay(){
 board.classList.toggle('connection-mode',connectionMode);
 let layer=board.querySelector('svg.connection-interaction-overlay');
 const editing=selectedConnectionIndex>=0&&connections[selectedConnectionIndex]&&!original;
 if(!connectionMode&&!editing){layer?.remove();return;}
 const ns='http://www.w3.org/2000/svg';
 if(!layer){layer=document.createElementNS(ns,'svg');layer.setAttribute('class','connection-interaction-overlay');layer.setAttribute('aria-hidden','true');board.append(layer);}
 layer.setAttribute('viewBox',`0 0 1200 ${boardHeight}`);layer.replaceChildren();
 const scene=diagramScene();
 if(connectionMode){
  const defs=document.createElementNS(ns,'defs'),marker=document.createElementNS(ns,'marker');marker.setAttribute('id','connection-preview-arrowhead');marker.setAttribute('markerWidth','8');marker.setAttribute('markerHeight','8');marker.setAttribute('refX','7');marker.setAttribute('refY','4');marker.setAttribute('orient','auto');const head=document.createElementNS(ns,'path');head.setAttribute('d','M0 0 L8 4 L0 8 Z');head.setAttribute('fill','#315f4b');marker.append(head);defs.append(marker);layer.append(defs);
  if(connectionDraft){const source=scene.find(item=>item.id===connectionDraft.from);if(source){const start=pointOnWord(source,connectionDraft.fromAnchor),target=scene.find(item=>item.id===connectionDraft.hoverItemId&&item.id!==source.id),end=target?pointOnWord(target,closestWordAnchor(target,connectionDraft.pointer.x,connectionDraft.pointer.y)):connectionDraft.pointer,path=document.createElementNS(ns,'path'),style=connectionStyle,mid=(start.x+end.x)/2;let d;if(style==='curve')d=`M ${start.x} ${start.y} Q ${mid} ${Math.min(start.y,end.y)-38} ${end.x} ${end.y}`;else if(style==='elbow')d=`M ${start.x} ${start.y} H ${mid} V ${end.y} H ${end.x}`;else d=`M ${start.x} ${start.y} L ${end.x} ${end.y}`;path.setAttribute('d',d);path.setAttribute('fill','none');path.setAttribute('stroke','#315f4b');path.setAttribute('stroke-width','3');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-dasharray','6 5');if(style!=='line')path.setAttribute('marker-end','url(#connection-preview-arrowhead)');path.classList.add('connection-preview');layer.append(path);}}
  const ids=new Set();if(connectionDraft){ids.add(connectionDraft.from);if(connectionDraft.hoverItemId&&connectionDraft.hoverItemId!==connectionDraft.from)ids.add(connectionDraft.hoverItemId)}else if(connectionHoverId)ids.add(connectionHoverId);
  for(const id of ids){const word=scene.find(item=>item.id===id);if(!word)continue;for(const anchor of connectionAnchorNames){const point=pointOnWord(word,anchor),circle=document.createElementNS(ns,'circle');circle.setAttribute('cx',point.x);circle.setAttribute('cy',point.y);circle.setAttribute('r',connectionDraft?.from===id&&connectionDraft.fromAnchor===anchor?'6':'4.5');circle.setAttribute('class',`connection-port${connectionDraft?.from===id&&connectionDraft.fromAnchor===anchor?' is-origin':''}`);layer.append(circle);}}
 }
 if(editing){const index=selectedConnectionIndex,c=connections[index],p=connectionLine(c,scene,widthOf);if(p){const mid=(p.x1+p.x2)/2,bend=Number.isFinite(c.bend)?c.bend:Math.min(p.y1,p.y2)-38,handles=[{x:p.x1,y:p.y1,type:'from'},{x:(c.style||'arrow')==='elbow'?(Number.isFinite(c.bendX)?c.bendX:mid):mid,y:c.style==='curve'?bend:(p.y1+p.y2)/2,type:'bend'},{x:p.x2,y:p.y2,type:'to'}];for(const handle of handles){const circle=document.createElementNS(ns,'circle');circle.setAttribute('cx',handle.x);circle.setAttribute('cy',handle.y);circle.setAttribute('r',handle.type==='bend'?'6':'8');circle.classList.add('connector-handle',`connector-handle-${handle.type}`);circle.dataset.connectionIndex=String(index);circle.dataset.handleType=handle.type;circle.addEventListener('pointerdown',event=>{event.preventDefault();event.stopPropagation();const moving=connections[index];if(!moving)return;const move=ev=>{const point=boardPoint(ev.clientX,ev.clientY);if(handle.type==='bend'){if((moving.style||'arrow')==='elbow')moving.bendX=point.x;else{if(!['curve','elbow'].includes(moving.style))moving.style='curve';moving.bend=point.y;}}else{const side=handle.type,item=diagramScene().find(entry=>entry.id===moving[side]);if(item)moving[`${side}Anchor`]=closestWordAnchor(item,point.x,point.y);}render();};const up=ev=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);if(handle.type!=='bend'){const hit=document.elementFromPoint(ev.clientX,ev.clientY)?.closest?.('.item'),targetId=hit?.dataset.itemId,target=diagramScene().find(item=>item.id===targetId&&item.kind==='word');if(target&&target.id!==moving[handle.type]){const point=boardPoint(ev.clientX,ev.clientY);moving[handle.type]=target.id;moving[`${handle.type}Anchor`]=closestWordAnchor(target,point.x,point.y);}}selectedConnectionIndex=index;changed('Conector ajustado.');};window.addEventListener('pointermove',move);window.addEventListener('pointerup',up,{once:true});});layer.append(circle);}}}
}

function render(){
 syncDiagramControls();
 board.replaceChildren();board.classList.toggle('grid-visible',$('grid-visible').checked);board.classList.toggle('page-outline-off',!$('page-outline').checked);board.style.setProperty('--paper-color',themedPaperColor($('paper-color').value));board.style.setProperty('--grid-step',`${Number($('grid-size').value)||20}px`);
 const scene=diagramScene();boardHeight=Math.ceil(Math.max(675,...scene.map(i=>(original?i.oy:i.y)+itemHeight(i)))/675)*675;board.style.height=boardHeight+'px';applyZoom();for(let n=0;n<boardHeight/675;n++){const frame=document.createElement('div');frame.className='slide-frame';frame.style.top=`${n*675}px`;frame.setAttribute('aria-hidden','true');const label=document.createElement('span');label.textContent=`Slide ${n+1} · 16:9`;frame.append(label);board.append(frame);}if(!scene.length){const empty=document.createElement('div');empty.className='empty-state';empty.innerHTML='<span class="empty-icon" aria-hidden="true">&#8594;</span><strong>Seu diagrama come&ccedil;a na B&iacute;blia</strong><span>Abra uma passagem e use &ldquo;Adicionar ao diagrama&rdquo;.</span>';board.append(empty);}
 for(const item of scene){
  if(original && item.kind !== 'word') continue;
  if(isDiagramObject(item)){
    board.append(renderDiagramObject(item));
    continue;
  }
  const el=document.createElement('div'); el.className=`item ${item.kind==='note'?'note':''} ${selected.has(item.id)&&!original?'selected':''} ${divisions.has(item.id)&&!original?'division-start':''}`;
  const reverse=!original&&item.reverse?.visible?item.reverse:null;
  el.textContent=reverse?.placement==='replace'?reverse.text:item.text; el.style.left=(original?item.ox:item.x)+'px'; el.style.top=(original?item.oy:item.y)+'px';
  el.style.color=themedTextColor(original?'#202b38':item.color); el.style.fontWeight=!original&&item.bold?'bold':'normal';
  if (item.kind === 'note') {
    const {shape, size, background, border} = item.box || {};
    el.dataset.noteShape = shape || diagramNoteDefaults.shape;
    el.style.fontSize = (size || diagramNoteDefaults.size) + 'px';
    if (background) el.style.setProperty('--diagram-note-background', background);
    if (border) el.style.setProperty('--diagram-note-border', border);
    if (background || (item.color && item.color !== diagramNoteDefaults.color)) {
      el.style.setProperty('--diagram-note-text', item.color || diagramNoteDefaults.color);
    }
  }
  el.style.fontStyle=!original&&item.italic?'italic':'normal';if(!original&&item.underline){el.style.textDecorationLine='underline';el.style.textDecorationStyle=item.underline;el.style.textUnderlineOffset='3px';}
  if(!original && item.highlight && item.kind==='word') el.style.backgroundColor=themedHighlight(item.highlight);
  if(reverse?.placement==='replace')el.style.backgroundColor=darkMode()?themedHighlight(reverse.color):reverse.color;
  el.dataset.itemId=item.id;el.addEventListener('pointerdown',e=>startDrag(e,items.find(i=>i.id===item.id))); board.append(el);
  if(reverse&&reverse.placement!=='replace'){const label=document.createElement('div');label.className='reverse-label';label.textContent=reverse.text;label.style.left=item.x+'px';label.style.top=(item.y+(reverse.placement==='above'?-32:37))+'px';label.style.backgroundColor=reverse.color;board.append(label);}
 }
 diagramNoteHeights.clear();
 for (const el of board.querySelectorAll('.item.note')) diagramNoteHeights.set(el.dataset.itemId, el.offsetHeight);
 for (const item of scene) if (item.kind === 'note' && !original) item.connectorHeight = diagramNoteHeights.get(item.id);
 renderLines(scene);
 renderConnectionOverlay();
}
function changed(message='Alterações salvas neste navegador'){persist();render();report(message);}
const diagramViewport = $('viewport');
const diagramViewKey = 'canvas-biblico-diagram-viewport-v1';
const diagramView = {mode:'width', zoom:1, x:0, y:0};
try {
  const saved = JSON.parse(localStorage.getItem(diagramViewKey) || 'null');
  if (['width','fit','custom'].includes(saved?.mode)) diagramView.mode=saved.mode;
  for (const key of ['zoom','x','y']) if (Number.isFinite(saved?.[key]) && saved[key]>=0) diagramView[key]=saved[key];
} catch {}
let restoredScroll = null;

function applyZoom() {
  board.style.transform=`scale(${scale})`;
  const sizer=$('board-sizer');
  sizer.style.width=1200*scale+'px';
  sizer.style.height=boardHeight*scale+'px';
  const output=$('diagram-zoom-value');
  output.value=Math.round(scale*100)+'%';
}
function diagramVisible() {
  return diagramViewport.clientWidth>0 && !document.body.classList.contains('sermon-library-open');
}
function saveDiagramView() {
  try { localStorage.setItem(diagramViewKey,JSON.stringify(diagramView)); } catch {}
}
function rememberDiagramScroll() {
  diagramView.x=diagramViewport.scrollLeft/scale;
  diagramView.y=diagramViewport.scrollTop/scale;
  saveDiagramView();
}
function syncDiagramViewport() {
  if (!diagramVisible()) return;
  const css=getComputedStyle(diagramViewport);
  const width=diagramViewport.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
  const height=diagramViewport.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom);
  if (diagramView.mode==='custom') scale=Math.max(.1,diagramView.zoom);
  else if (diagramView.mode==='fit') scale=Math.max(.05,Math.min(width/1200,height/boardHeight));
  else scale=Math.max(.05,width/1200);
  applyZoom();
  diagramViewport.scrollLeft=diagramView.x*scale;
  diagramViewport.scrollTop=diagramView.y*scale;
  restoredScroll=[diagramViewport.scrollLeft,diagramViewport.scrollTop];
}
function setDiagramZoomMode(mode) {
  diagramView.mode=mode;
  syncDiagramViewport();
  saveDiagramView();
}
function zoomBy(factor) {
  diagramView.zoom=Math.max(.1,Math.min(Math.max(2,scale),scale*factor));
  setDiagramZoomMode('custom');
}
diagramViewport.addEventListener('scroll',()=>{
  if(!diagramVisible())return;
  if(restoredScroll?.[0]===diagramViewport.scrollLeft&&restoredScroll?.[1]===diagramViewport.scrollTop)return;
  restoredScroll=null;
  rememberDiagramScroll();
},{passive:true});
function startDrag(e,item){
 if(original||e.button!==0)return; e.preventDefault(); e.stopPropagation();
 if (diagramAnnotationTool) {
   chooseAnnotationTarget(item);
   return;
 }
 if(connectionMode){const scene=diagramScene(),displayItem=scene.find(entry=>entry.id===item.id);if(!displayItem||displayItem.kind!=='word')return;const point=boardPoint(e.clientX,e.clientY),anchor=closestWordAnchor(displayItem,point.x,point.y);if(!connectionDraft){selectedConnectionIndex=-1;connectionDraft={from:item.id,fromAnchor:anchor,pointer:point,hoverItemId:null};connectionHoverId=null;selected.clear();render();$('connection-instruction').textContent='Agora clique em outra palavra. Mova o ponteiro para posicionar a seta \u00b7 Esc cancela.';return;}if(connectionDraft.from===item.id){report('Escolha uma palavra diferente para concluir a conex\u00e3o.');return;}connections.push({from:connectionDraft.from,to:item.id,style:connectionStyle,fromAnchor:connectionDraft.fromAnchor,toAnchor:anchor});connectionDraft=null;connectionHoverId=null;changed('Conex\u00e3o criada. Escolha outra palavra para continuar ou pressione Esc.');$('connection-instruction').textContent='Conex\u00e3o criada. Clique na pr\u00f3xima palavra de origem ou pressione Esc para sair.';return;}
 selectedConnectionIndex=-1;board.focus({preventScroll:true});
 if(isDiagramObject(item)&&!e.shiftKey&&lastTap?.id===item.id&&Date.now()-lastTap.time<500&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<6){
   lastTap=null;
   openDiagramObjectEditor(item);
   return;
 }
 const now=Date.now();if(item.reverse&&lastTap?.id===item.id&&now-lastTap.time<500&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<6){lastTap=null;selected=new Set([item.id]);item.reverse.visible=!item.reverse.visible;changed(item.reverse.visible?'Verso aberto.':'Verso fechado.');return;}
 if(e.shiftKey){if(selected.has(item.id))selected.delete(item.id);else selected.add(item.id);}else if(!selected.has(item.id)){selected=new Set([item.id]);}
 if(selected.size===1&&item.kind==='word'){const r=item.reverse;$('reverse-text').value=r?.text||'';$('reverse-placement').value=r?.placement||'replace';$('reverse-color').value=r?.color&&r.color!=='transparent'?r.color:'#fff3bf';$('reverse-transparent').checked=r?.color==='transparent';}
 const before = new Map(items.map(i=>[i.id,{...i}]));
 const displayedBefore = new Map(diagramScene().map(i=>[i.id,i]));
 const positions = items.filter(i=>selected.has(i.id)).map(i=>({
   item:i,x:i.x,y:i.y,offsetX:i.offsetX,offsetY:i.offsetY
 }));
 const start = boardPoint(e.clientX,e.clientY);
 render();
 const moveSelection = event => {
   const point=boardPoint(event.clientX,event.clientY);
   const delta={x:point.x-start.x,y:point.y-start.y};
   for(const p of positions){
     if(p.item.kind==='note'&&p.item.anchorId&&Number.isFinite(p.offsetX)&&Number.isFinite(p.offsetY)){
       p.item.offsetX=p.offsetX+delta.x;
       p.item.offsetY=p.offsetY+delta.y;
     }else if(isDiagramObject(p.item)){
       Object.assign(p.item,diagramObjectPosition(p.x+delta.x,p.y+delta.y,p.item));
     }else{
       p.item.x=Math.max(0,Math.min(1180,p.x+delta.x));
       p.item.y=Math.max(0,p.y+delta.y);
     }
   }
   return delta;
 };
 const move=event=>{moveSelection(event);render();};
 const up=event=>{
   window.removeEventListener('pointermove',move);
   const distance=Math.hypot(event.clientX-e.clientX,event.clientY-e.clientY);
   lastTap=distance<3?{id:item.id,time:Date.now(),x:event.clientX,y:event.clientY}:null;
   if(distance>3){
     const delta=moveSelection(event);
     if($('reflow').checked&&!event.altKey){
       reflowAfterDrag(items,before,positions.map(p=>p.item.id),{
         indentStep:Math.max(8,Math.min(300,Number($('indent-step').value)||48)),
         lineStep:Math.max(32,Math.min(300,Number($('line-step').value)||48)),
         displayedBefore,delta
       },widthOf);
     }
     const blocks=new Set(positions.map(p=>p.item.blockId).filter(Boolean));
     fitRowsToSlides(items.filter(i=>blocks.has(i.blockId)),false,divisions);
   }
   persist();
   render();
 };
 window.addEventListener('pointermove',move);
 window.addEventListener('pointerup',up,{once:true});
}
function mutate(fn){if(original){report('Volte ao quadro editável para fazer alterações.');return;}if(!selected.size){report('Selecione pelo menos um elemento.');return;}items.filter(i=>selected.has(i.id)).forEach(fn);changed();}
function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function exportDiagramToPptx() {
  if (!items.length) return report('Adicione conte?do ao diagrama antes de exportar.');
  report('Gerando PowerPoint do diagrama...');
  try {
    const prepared = items.map(item => ({
      ...item,
      connectorHeight:diagramNoteHeights.get(item.id),
      ...(item.reverse ? {reverse:{...item.reverse,visible:false}} : {})
    }));
    const scene=applySlideBreaks(layoutReverses(prepared,widthOf),divisions);
    const result=await createDiagramPowerPoint(scene,items,connections,{
      widthOf,textColor:themedTextColor,highlightColor:themedHighlight,noteStyle:diagramNoteSlideStyle,
      background:themedPaperColor($('paper-color').value).replace('#',''),
      guides:$('guides').checked,
      indentStep:Math.max(8,Number($('indent-step').value)||48),
      connectionsVisible:$('connections-visible').checked,
      connectionPoints:$('connection-points').checked
    });
    download('canvas-biblico-diagrama.pptx',result,'application/vnd.openxmlformats-officedocument.presentationml.presentation');
    report('PowerPoint exportado: texto original e quadro organizado.');
  } catch(error) {
    console.error(error);
    report('N?o foi poss?vel exportar o diagrama para PowerPoint.');
  }
}
function addTextToBoard(text,successMessage='Texto adicionado.'){if(original)return report('Volte ao quadro edit\u00e1vel para adicionar texto.');text=String(text||'').trim();if(!text)return report('Texto vazio.');const ctx=document.createElement('canvas').getContext('2d');ctx.font='28px Arial';let x=45,y=items.length?Math.max(...items.map(i=>i.y))+55:45;const originY=y,blockId=id();let order=0,lineIndex=0;for(const line of text.split(/\r?\n/)){let first=true;for(const token of line.trim().split(/\s+/).filter(Boolean)){const verseNumber=token.match(/^\uE000(\d+)\uE001$/),word=verseNumber?verseNumber[1]:token,width=ctx.measureText(word).width;let auto=false;if(x+width>1045){x=45;y+=48;auto=true;}const manual=first&&lineIndex>0;items.push({id:id(),kind:'word',text:word,x,y,ox:x,oy:y,color:verseNumber?'#b77935':'#202b38',verseNumber:!!verseNumber,highlight:null,bold:false,blockId,order:order++,originX:45,originY,flowWidth:1000,originalBreakBefore:manual,breakBefore:manual?1:0,breakKind:manual?'manual':auto?'auto':'none'});first=false;x+=width+10;}x=45;y+=48;lineIndex++;}fitRowsToSlides(items.filter(i=>i.blockId===blockId),true);changed(successMessage);}
function selectedDiagramItem() {
  if (original || connectionMode || selected.size !== 1) return null;
  return items.find(item => selected.has(item.id)) || null;
}

function diagramNoteSlideStyle(item,ppt) {
  const {shape,size,background,border}=item.box||{};
  const dark=darkMode()&&!background;
  const color=item.color||diagramNoteDefaults.color;
  return {
    shape:shape==='rounded'?ppt.ShapeType.roundRect:ppt.ShapeType.rect,
    fontSize:(size||diagramNoteDefaults.size)*.75,
    color:(dark&&color===diagramNoteDefaults.color?'#eee8d8':color).slice(1),
    fill:{color:(background||(dark?'#383122':diagramNoteDefaults.background)).slice(1)},
    line:shape==='borderless'?{transparency:100}:{color:(border||(dark?'#695a38':diagramNoteDefaults.border)).slice(1),width:.6},
    margin:4
  };
}

function diagramNoteContext() {
  const item = selectedDiagramItem();
  const note = item?.kind === 'note' ? item : null;
  const anchor = note ? items.find(word => word.id === note.anchorId)
    : item?.kind === 'word' ? item : null;
  const link = note && anchor ? connections.find(connection => connection.from === anchor.id && connection.to === note.id) : null;
  return {note, anchor, link};
}

const noteLinkStyle = $('diagram-note-link');
for (const choice of document.querySelectorAll('#diagram-connect [data-connection-style]')) {
  noteLinkStyle.add(new Option(choice.getAttribute('aria-label'), choice.dataset.connectionStyle));
}
const noteEditor = $('diagram-note-editor');
$('diagram-note-shape').onchange = () => {
  $('diagram-note-border').disabled = $('diagram-note-shape').value === 'borderless';
};
function prepareDiagramNote() {
  const {note, anchor, link} = diagramNoteContext();
  $('diagram-note-title').textContent = note ? 'Editar nota' : 'Nova nota';
  $('diagram-note-hint').textContent = anchor ? 'Texto da nota · “' + anchor.text + '”' : 'Texto da nota';
  $('note-text').value = note?.text || '';
  $('diagram-note-shape').value = note?.box?.shape || diagramNoteDefaults.shape;
  $('diagram-note-size').value = note?.box?.size || diagramNoteDefaults.size;
  $('diagram-note-background').value = note?.box?.background || diagramNoteDefaults.background;
  $('diagram-note-border').value = note?.box?.border || diagramNoteDefaults.border;
  $('diagram-note-color').value = note?.color || diagramNoteDefaults.color;
  $('diagram-note-shape').onchange();
  $('diagram-note-link-field').hidden = !anchor;
  noteLinkStyle.value = link?.style || (link || (anchor && !note) ? 'arrow' : '');
  if (noteLinkStyle.selectedIndex < 0) noteLinkStyle.value = 'arrow';
}

function beginDiagramAnnotation(tool) {
  exitConnectionMode();
  diagramAnnotationTool = tool;
  $('diagram-annotate').hidePopover();
  selected.clear();
  selectedConnectionIndex = -1;
  render();
  board.focus({preventScroll:true});
}

function chooseAnnotationTarget(item) {
  const tool = diagramAnnotationTool;
  if (!tool || !item || (tool === 'reverse' && item.kind !== 'word')) return;
  diagramAnnotationTool = null;
  selected = new Set([item.id]);
  selectedConnectionIndex = -1;
  render();
  if (tool === 'note') prepareDiagramNote();
  $(tool === 'note' ? 'diagram-note-editor' : 'diagram-reverse-editor').showModal();
}

$('diagram-note-menu').onclick = () => beginDiagramAnnotation('note');
$('diagram-reverse-menu').onclick = () => beginDiagramAnnotation('reverse');
for (const button of document.querySelectorAll('[data-close-diagram-editor]')) {
  button.onclick = () => button.closest('dialog').close();
}
board.addEventListener('keydown', event => {
  if (!diagramAnnotationTool) return;
  const targets = items.filter(item => diagramAnnotationTool === 'note' || item.kind === 'word');
  if (!targets.length) return;
  const index = targets.findIndex(item => selected.has(item.id));
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    chooseAnnotationTarget(targets[Math.max(0,index)]);
    return;
  }
  if (!['ArrowLeft','ArrowUp','ArrowRight','ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  const step = ['ArrowLeft','ArrowUp'].includes(event.key) ? -1 : 1;
  const target = targets[Math.max(0,Math.min(targets.length-1,index+step))];
  selected = new Set([target.id]);
  render();
  board.querySelector(`[data-item-id="${CSS.escape(target.id)}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});
  report(target.text);
});

$('diagram-note-form').onsubmit = event => {
  event.preventDefault();
  if (original || connectionMode) return;
  const content = $('note-text').value.trim();
  if (!content) return report('Escreva uma anotação.');
  const {note, anchor, link} = diagramNoteContext();
  const x = anchor ? Math.min(930, anchor.x + widthOf(anchor) + 60) : 850;
  const y = anchor ? Math.max(0, anchor.y - 55) : 50;
  const entry = note || {id:id(), kind:'note', x, y, ox:x, oy:y};
  if (!note && anchor) Object.assign(entry, {anchorId:anchor.id, offsetX:x-anchor.x, offsetY:y-anchor.y});
  entry.text = content;
  entry.color = $('diagram-note-color').value;
  const background = $('diagram-note-background').value;
  const border = $('diagram-note-border').value;
  entry.box = {
    shape:$('diagram-note-shape').value,
    size:Number($('diagram-note-size').value),
    background:background === diagramNoteDefaults.background ? null : background,
    border:border === diagramNoteDefaults.border ? null : border
  };
  if (!note) items.push(entry);
  if (anchor) {
    const style = noteLinkStyle.value;
    if (style && link) link.style = style;
    else if (style) connections.push({from:anchor.id, to:entry.id, style});
    else if (link) connections.splice(connections.indexOf(link), 1);
  }
  selected = new Set([entry.id]);
  selectedConnectionIndex = -1;
  noteEditor.close();
  changed(note ? 'Nota atualizada.' : 'Nota adicionada.');
};

$('color').onchange = () => mutate(item => { item.color = $('color').value; });
$('highlight').onchange = () => mutate(item => {
  if (item.kind === 'word') item.highlight = $('highlight').value;
});
$('apply-highlight').onclick = () => {
  const remove = $('apply-highlight').getAttribute('aria-pressed') === 'true';
  mutate(item => { if (item.kind === 'word') item.highlight = remove ? null : $('highlight').value; });
};
for (const [control, property] of [['bold', 'bold'], ['italic', 'italic'], ['underline', 'underline']]) {
  $(control).onclick = () => {
    const apply = items.some(item => selected.has(item.id) && !item[property]);
    const value = property === 'underline' ? $('underline-style').value : true;
    mutate(item => { item[property] = apply ? value : false; });
  };
}
$('underline-style').onchange = () => {
  if (items.some(item => selected.has(item.id) && item.underline)) {
    mutate(item => { if (item.underline) item.underline = $('underline-style').value; });
  }
};
function selectedWord(){const words=items.filter(i=>selected.has(i.id)&&i.kind==='word');if(words.length!==1||selected.size!==1){report('Selecione exatamente uma palavra.');return null;}return words[0];}
$('split-toggle').onclick = () => {
  const word = selectedDiagramItem();
  if (word?.kind !== 'word') return;
  if (divisions.delete(word.id)) return changed('Divisão removida.');
  const first = items.filter(item => item.kind === 'word').sort((a,b) => a.y-b.y || a.x-b.x)[0];
  if (first?.id === word.id) return report('A primeira palavra já inicia um slide.');
  divisions.add(word.id);
  changed('Divisão criada antes da palavra selecionada.');
  const displayWord = diagramScene().find(item => item.id === word.id);
  const viewport = $('viewport');
  const boardTop = board.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
  viewport.scrollTop = boardTop + Math.floor(displayWord.y / diagramPageHeight) * diagramPageHeight * scale;
  $('diagram-annotate').hidePopover();
};
$('reverse-save').onclick=()=>{if(original)return report('Volte ao quadro editável.');const word=selectedWord(),text=$('reverse-text').value.trim();if(!word)return;if(!text)return report('Escreva o texto do verso.');word.reverse={text,placement:$('reverse-placement').value,color:$('reverse-transparent').checked?'transparent':$('reverse-color').value,visible:word.reverse?.visible||false};lastTap=null;changed('Verso salvo.');};
$('reverse-toggle').onclick=()=>{if(original)return report('Volte ao quadro editável.');const word=selectedWord();if(!word)return;if(!word.reverse)return report('Salve um verso para esta palavra primeiro.');word.reverse.visible=!word.reverse.visible;changed(word.reverse.visible?'Verso aberto.':'Verso fechado.');};
$('reverse-remove').onclick=()=>{if(original)return;const word=selectedWord();if(!word)return;delete word.reverse;diagramComplementWord=null;changed('Verso removido.');};
for (const choice of document.querySelectorAll('.connection-choice')) {
  choice.onclick = () => {
    if (original || !items.some(item => item.kind === 'word')) return;
    exitConnectionMode();
    connectionStyle = choice.dataset.connectionStyle;
    connectionMode = true;
    connectionDraft = null;
    connectionHoverId = null;
    selected.clear();
    selectedConnectionIndex = -1;
    $('connection-instruction').textContent = 'Clique na palavra de origem. Esc cancela.';
    $('diagram-connect').hidePopover();
    render();
    board.focus({preventScroll: true});
  };
}
for(const control of ['guides','indent-step','line-step','reflow','grid-visible','grid-size','page-outline','paper-color','connections-visible','connection-points'])$(control).addEventListener('input',()=>{persist();render();});
function updateSelectedConnection(property,value){const connection=connections[selectedConnectionIndex];if(!connection)return report('Selecione uma seta no diagrama para editar suas propriedades.');connection[property]=value;changed('Propriedades do conector atualizadas.');}
for(const [control,property] of [['connector-style','style'],['connector-color','color'],['connector-width','width'],['connector-from-anchor','fromAnchor'],['connector-to-anchor','toAnchor']])$(control).addEventListener('change',()=>updateSelectedConnection(property,property==='width'?Number($(control).value):$(control).value));
$('delete-connection').onclick=()=>{if(selectedConnectionIndex<0||!connections[selectedConnectionIndex])return report('Selecione uma seta no diagrama para removê-la.');connections.splice(selectedConnectionIndex,1);selectedConnectionIndex=-1;changed('Conector removido.');};
$('delete').onclick=()=>{if(original)return;if(selectedConnectionIndex>=0&&connections[selectedConnectionIndex]){connections.splice(selectedConnectionIndex,1);selectedConnectionIndex=-1;changed('Conector removido.');return;}if(!selected.size)return report('Selecione um elemento ou conector.');const scene=layoutReverses(items,widthOf);for(const note of items.filter(i=>i.kind==='note'&&i.anchorId&&selected.has(i.anchorId)&&!selected.has(i.id))){const displayed=scene.find(i=>i.id===note.id);if(displayed){note.x=displayed.x;note.y=displayed.y;}delete note.anchorId;delete note.offsetX;delete note.offsetY;}items=items.filter(i=>!selected.has(i.id));connections=connections.filter(c=>!selected.has(c.from)&&!selected.has(c.to));for(const id of selected)divisions.delete(id);selected.clear();changed('Seleção excluída.');};
document.addEventListener('keydown',e=>{if(e.key!=='Delete'||!board.getClientRects().length||original||!$('production-workspace').closest('.dock-pane-focused')||document.body.classList.contains('sermon-library-open'))return;const target=e.target;if(target instanceof HTMLElement&&(target.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)))return;if(!selected.size&&!(selectedConnectionIndex>=0&&connections[selectedConnectionIndex]))return;e.preventDefault();$('delete').click();});
$('original').onclick=()=>{original=!original;selected.clear();selectedConnectionIndex=-1;exitConnectionMode();$('original').setAttribute('aria-pressed',String(original));$('original').textContent=original?'Voltar ao quadro':'Texto original';render();};
$('fit').onclick=()=>setDiagramZoomMode('fit');
$('fit-width').onclick=()=>setDiagramZoomMode('width');
diagramViewport.addEventListener('wheel',event=>{
  if(!event.ctrlKey)return;
  event.preventDefault();
  const content=boardPoint(event.clientX,event.clientY);
  zoomBy(Math.exp(-event.deltaY*.002));
  const rect=board.getBoundingClientRect();
  diagramViewport.scrollLeft+=rect.left+content.x*scale-event.clientX;
  diagramViewport.scrollTop+=rect.top+content.y*scale-event.clientY;
  restoredScroll=null;
  rememberDiagramScroll();
},{passive:false});
board.addEventListener('pointermove',e=>{if(!connectionMode)return;const point=boardPoint(e.clientX,e.clientY),hit=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('.item'),itemId=hit?.dataset.itemId||null;if(connectionDraft){connectionDraft.pointer=point;connectionDraft.hoverItemId=itemId&&itemId!==connectionDraft.from&&items.some(i=>i.id===itemId&&i.kind==='word')?itemId:null;}else connectionHoverId=itemId&&items.some(i=>i.id===itemId&&i.kind==='word')?itemId:null;renderConnectionOverlay();});board.addEventListener('pointerdown',e=>{if(e.button!==0||e.pointerType==='touch'||e.target.closest?.('.item')||diagramAnnotationTool)return;if(connectionMode){if(connectionDraft){connectionDraft=null;connectionHoverId=null;renderConnectionOverlay();$('connection-instruction').textContent='Conex\u00e3o cancelada. Clique na palavra de origem para come\u00e7ar novamente.';}e.preventDefault();return;}e.preventDefault();selectedConnectionIndex=-1;const origin=boardPoint(e.clientX,e.clientY),additive=e.shiftKey||e.ctrlKey||e.metaKey,previous=new Set(selected),marquee=document.createElement('div');marquee.className='selection-marquee';board.append(marquee);const clampPoint=point=>({x:Math.max(0,Math.min(1200,point.x)),y:Math.max(0,Math.min(boardHeight,point.y))});let latest=origin;const move=event=>{latest=clampPoint(boardPoint(event.clientX,event.clientY));const start=clampPoint(origin),left=Math.min(start.x,latest.x),top=Math.min(start.y,latest.y);marquee.style.left=left+'px';marquee.style.top=top+'px';marquee.style.width=Math.abs(latest.x-start.x)+'px';marquee.style.height=Math.abs(latest.y-start.y)+'px';};const up=event=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);move(event);const start=clampPoint(origin),left=Math.min(start.x,latest.x),top=Math.min(start.y,latest.y),right=Math.max(start.x,latest.x),bottom=Math.max(start.y,latest.y),dragged=right-left>4||bottom-top>4;marquee.remove();if(dragged){const hits=diagramScene().filter(item=>item.x+widthOf(item)>=left&&item.x<=right&&item.y+(isDiagramObject(item)?item.height:item.kind==='note'?Math.max(60,Math.ceil(item.text.length/22)*27):35)>=top&&item.y<=bottom).map(item=>item.id);selected=additive?new Set([...previous,...hits]):new Set(hits);}else if(!additive)selected.clear();render();if(dragged)report(selected.size?`${selected.size} palavras selecionadas.`:'Nenhuma palavra selecionada.');};window.addEventListener('pointermove',move);window.addEventListener('pointerup',up,{once:true});});document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && (connectionMode || diagramAnnotationTool || diagramInsertShape || cancelObjectGesture)) {
    exitConnectionMode();
    render();
  }
});
 $('save').onclick=()=>download('canvas-biblico.json',JSON.stringify({format:'canvas-biblico',version:1,items,connections,divisions:[...divisions],settings:settings(),sermon:sermonData,passages:passageTabs,scriptureNotes:passageCache},null,2),'application/json');
$('open').onclick=()=>$('file').click();$('file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const data=JSON.parse(await file.text());if(data.format!=='canvas-biblico'||data.version!==1||!Array.isArray(data.items)||!data.items.every(i=>i&&typeof i.id==='string'&&(['word','note'].includes(i.kind)||validDiagramObject(i))&&typeof i.text==='string'&&['x','y','ox','oy'].every(k=>Number.isFinite(i[k]))))throw Error();if(data.connections!==undefined&&(!Array.isArray(data.connections)||!data.connections.every(c=>c&&typeof c.from==='string'&&typeof c.to==='string'&&c.from!==c.to&&data.items.some(i=>i.id===c.from&&i.kind==='word')&&data.items.some(i=>i.id===c.to&&['word','note'].includes(i.kind)))))throw Error();if(items.length&&!confirm('Abrir este projeto substituirá o quadro atual. Continuar?'))return;if(data.divisions!==undefined&&(!Array.isArray(data.divisions)||!data.divisions.every(id=>typeof id==='string'&&data.items.some(i=>i.id===id&&i.kind==='word'))))throw Error();items=data.items;connections=data.connections||[];divisions=new Set(data.divisions||[]);if(data.sermon&&typeof data.sermon==='object'){sermonData=data.sermon;localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));}if(Array.isArray(data.passages)){passageTabs=data.passages;persistPassageData();}if(data.scriptureNotes&&typeof data.scriptureNotes==='object'){passageCache=data.scriptureNotes;persistPassageData();}restoreSettings(data.settings);selected.clear();selectedConnectionIndex=-1;exitConnectionMode();original=false;$('original').setAttribute('aria-pressed','false');$('original').textContent='Texto original';changed('Projeto aberto.');}catch{report('Arquivo inválido ou incompatível.');}finally{e.target.value='';}};
$('ppt').onclick=exportDiagramToPptx;
function exitConnectionMode() {
  connectionMode = false;
  diagramAnnotationTool = null;
  connectionDraft = null;
  connectionHoverId = null;
  diagramInsertShape = null;
  cancelObjectGesture?.();
}

function closeDiagramTools() {
  exitConnectionMode();
  $('diagram-feedback').textContent = '';
  for (const panel of document.querySelectorAll('.diagram-popover:popover-open')) panel.hidePopover();
  for (const dialog of document.querySelectorAll('.diagram-editor-dialog[open]')) dialog.close();
  syncDiagramControls();
}

function syncDiagramControls() {
  const selection = original || connectionMode || diagramInsertShape ? [] : items.filter(item => selected.has(item.id));
  const selectedWords = selection.filter(item => item.kind === 'word');
  const word = selection.length === 1 ? selectedWords[0] : null;
  const connector = !original && !connectionMode ? connections[selectedConnectionIndex] : null;
  const hasWords = items.some(item => item.kind === 'word');

  $('diagram-select-mode').setAttribute('aria-pressed', String(!connectionMode&&!diagramInsertShape));
  $('diagram-insert-menu').disabled = original;
  $('diagram-insert-menu').setAttribute('aria-pressed', String(!!diagramInsertShape));
  board.classList.toggle('diagram-insert-mode',!!diagramInsertShape);
  $('diagram-edit-object').hidden = selection.length!==1 || !isDiagramObject(selection[0]);
  $('diagram-connect-menu').classList.toggle('is-connecting', connectionMode);
  $('connection-instruction').hidden = !connectionMode;
  $('diagram-selection-state').hidden = connectionMode;
  board.classList.toggle('annotation-mode', !!diagramAnnotationTool);
  $('diagram-selection-state').textContent = diagramInsertShape ? `${diagramShapes[diagramInsertShape].label} · Clique ou arraste no quadro · Esc cancela`
    : diagramAnnotationTool === 'note' ? 'Selecione uma palavra ou uma nota · Esc cancela'
    : diagramAnnotationTool === 'reverse' ? 'Selecione uma palavra para o texto complementar · Esc cancela'
    : original ? 'Texto original · somente leitura'
    : connector ? 'Conector selecionado'
    : selection.length ? (selection.length === 1 ? '1 elemento selecionado' : selection.length + ' elementos selecionados')
    : items.length ? 'Clique para selecionar · Shift + clique para ampliar a seleção'
    : 'Adicione um trecho pela aba Bíblia ou use Inserir';

  $('delete').disabled = !selection.length && !connector;
  $('diagram-format-controls').disabled = !selection.length;
  $('diagram-note-menu').disabled = original || !items.length;
  $('diagram-reverse-menu').disabled = original || !hasWords;
  $('diagram-reverse-controls').disabled = !word;
  $('reverse-toggle').disabled = !word?.reverse;
  $('reverse-remove').disabled = !word?.reverse;
  const hasSplit = !!word && divisions.has(word.id);
  const splitAction = hasSplit ? 'Remover divisão de slide' : 'Iniciar slide na palavra selecionada';
  $('split-toggle').disabled = !word;
  $('split-toggle').setAttribute('aria-pressed', String(hasSplit));
  $('split-toggle').setAttribute('aria-label', splitAction);
  $('split-toggle').title = splitAction;
  $('apply-highlight').disabled = !selectedWords.length;
  $('highlight').disabled = !selectedWords.length;
  const highlighted = selectedWords.filter(item => item.highlight).length;
  $('apply-highlight').setAttribute('aria-pressed', !highlighted ? 'false'
    : highlighted === selectedWords.length ? 'true' : 'mixed');
  $('diagram-export-pptx').disabled = !items.length;

  for (const [control, property] of [['bold', 'bold'], ['italic', 'italic'], ['underline', 'underline']]) {
    const count = selection.filter(item => item[property]).length;
    $(control).setAttribute('aria-pressed', !count ? 'false' : count === selection.length ? 'true' : 'mixed');
  }
  for (const choice of document.querySelectorAll('.connection-choice')) {
    choice.disabled = original || !hasWords;
    choice.setAttribute('aria-pressed', String(connectionMode && choice.dataset.connectionStyle === connectionStyle));
  }
  $('diagram-connector-settings').hidden = !connector;
  if (connector) {
    const style = $('connector-style');
    style.value = connector.style || 'arrow';
    if (style.selectedIndex === -1) style.value = '';
    $('connector-color').value = connector.color || '#345e5a';
    $('connector-width').value = connector.width || 2;
    $('connector-from-anchor').value = connector.fromAnchor || 'e';
    $('connector-to-anchor').value = connector.toAnchor || 'w';
  } else {
    $('diagram-connector-editor').hidePopover();
  }
  if (word !== diagramComplementWord) {
    const complement = word?.reverse;
    $('reverse-text').value = complement?.text || '';
    $('reverse-placement').value = complement?.placement || 'replace';
    $('reverse-transparent').checked = complement?.color === 'transparent';
    $('reverse-color').value = complement?.color && complement.color !== 'transparent' ? complement.color : '#fff3bf';
    diagramComplementWord = word;
  }
}

$('diagram-select-mode').onclick = () => {
  exitConnectionMode();
  render();
  board.focus({preventScroll: true});
};
$('diagram-clear-format').onclick = () => mutate(item => {
  item.color = item.verseNumber ? '#b77935' : diagramNoteDefaults.color;
  item.highlight = null;
  item.bold = false;
  item.italic = false;
  item.underline = null;
});

for (const trigger of document.querySelectorAll('#production-workspace [popovertarget]')) {
  const panel = $(trigger.getAttribute('popovertarget'));
  panel.addEventListener('toggle', event => {
    if (event.newState !== 'open') return;
    const anchor = trigger.getBoundingClientRect();
    const width = panel.getBoundingClientRect().width;
    const below = window.innerHeight - anchor.bottom - 16;
    const above = anchor.top - 16;
    const openAbove = below < Math.min(240, panel.scrollHeight + 2) && above > below;
    const left = Math.min(Math.max(12, anchor.left + (anchor.width - width) / 2), window.innerWidth - width - 12);
    panel.style.left = left + 'px';
    panel.style.maxHeight = Math.max(48, openAbove ? above : below) + 'px';
    panel.style.top = openAbove ? 'auto' : (anchor.bottom + 8) + 'px';
    panel.style.bottom = openAbove ? (window.innerHeight - anchor.top + 8) + 'px' : 'auto';
  });
}
window.addEventListener('resize', () => {
  for (const panel of document.querySelectorAll('.diagram-popover:popover-open')) panel.hidePopover();
});

try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved?.version===1&&Array.isArray(saved.items)){items=saved.items;connections=Array.isArray(saved.connections)?saved.connections:[];divisions=new Set(Array.isArray(saved.divisions)?saved.divisions:[]);restoreSettings(saved.settings);}}catch{}historyCurrent=snapshot();updateHistoryButtons();render();syncDiagramViewport();



// Brazilian Portuguese Bible translations: public editions plus optional licensed texts.
const sermonStorageKey='canvas-biblico-sermon-v1';
const sermonStageSections=Object.fromEntries(Object.entries(sermonOutline.stages).map(([stage,meta])=>[stage,meta.sections]));
const sermonStageMeta=Object.fromEntries(Object.entries(sermonOutline.stages).map(([stage,meta])=>[stage,{title:meta.title,intro:meta.intro,navLabel:meta.navLabel||meta.title}]));
const preparationStages=Object.keys(sermonStageMeta).filter(stage=>!['esboco','pulpito'].includes(stage));
const numberPreparationStage=stage=>{
  const index=preparationStages.indexOf(stage);
  return index<0?'':String(index+1).padStart(2,'0');
};
const pointCount=()=>sermonOutline._v2?v2RepeatCount(sermonOutlineSource.stages.flatMap(stage=>stage.groups||[]).find(group=>group.repeat?.key==='ponto')):Math.max(1,Math.min(12,Number(sermonData.pointCount)||1));const applicationCount=()=>sermonOutline._v2?v2RepeatCount(sermonOutlineSource.stages.flatMap(stage=>stage.groups||[]).find(group=>group.id==='aplicacoes')):Math.max(1,Math.min(12,Number(sermonData.applicationCount)||1));
function sermonFieldKey(key){return 'form_'+key}
function expandSermonRelations(field, occurrence) {
  return [...(field.dependsOn || []), ...(field.refs || [])].flatMap(id => {
    if (occurrence && id.includes('{n}')) return [id.replaceAll('{n}',String(occurrence))];
    if (!id.includes('*') && !id.includes('{n}')) return [id];
    const template = id.replaceAll('*','{n}');
    const group = sermonOutlineSource.stages.flatMap(stage=>stage.groups)
      .find(group=>group.fields.some(candidate=>candidate.id===template));
    const count = group?.repeat ? v2RepeatCount(group) : pointCount();
    return Array.from({length:count},(_,index)=>template.replaceAll('{n}',String(index+1)));
  });
}
function v2RepeatCount(group){if(!group?.repeat)return 1;if(group.repeat.sameAs){const parent=sermonOutlineSource.stages.flatMap(stage=>stage.groups||[]).find(item=>item.repeat?.key===group.repeat.sameAs);return v2RepeatCount(parent)}const repeat=group.repeat,key='repeat_'+group.id,min=Number(repeat.min)||1,max=Number(repeat.max)||12,fallback=Number(repeat.default)||min;return Math.max(min,Math.min(max,Number(sermonData[key])||fallback))}
function renderV2Section(section){const group=section._group;if(group.id==='registroPregacao')return '';const repeat=group.repeat,count=v2RepeatCount(group),fields=group.fields||[];const repeated=Array.from({length:count},(_,index)=>{const n=index+1,replace=value=>String(value||'').split('{n}').join(String(n)),title=group.id==='aplicacoes'?'Aplicação '+n:group.id==='oracaoPonto'?'Oração '+n:'Ponto '+n;let applicationPointMarkup='';const rows=fields.map((field,fieldIndex)=>{const deps=expandSermonRelations(field,repeat?n:null),options=field.dynamicOptions==='points'?Array.from({length:pointCount()},(_,i)=>({value:String(i+1),label:'Ponto '+(i+1)})):field.options||[],normalized={k:replace(field.id),q:replace(field.label).replace(group.id==='pontos'?/^Ponto \d+:\s*/:'').replace(/^./u,letter=>letter.toLocaleUpperCase('pt-BR')),h:[field.hint,field.help,field.example?'Exemplo: '+field.example:''].filter(Boolean).map(replace).join(' · '),d:deps,c:field.type==='checkbox',options};sermonV2FieldSources[normalized.k]=field;if(group.id==='aplicacoes'&&sermonData[sermonFieldKey(normalized.k)]===undefined){const legacyKey=sermonFieldKey(normalized.k.replace('aplicacao1','ponto1'));if(sermonData[legacyKey]!==undefined)sermonData[sermonFieldKey(normalized.k)]=sermonData[legacyKey]}const markup=renderFormField(normalized,fieldIndex);if(group.id==='aplicacoes'&&field.dynamicOptions==='points'){applicationPointMarkup=markup;return ''}return markup}).join('');return repeat?'<div class="repeat-item" data-repeat-group="'+group.id+'" data-repeat-index="'+n+'"><div class="repeat-item-heading"><h3 class="repeat-item-title">'+title+'</h3>'+applicationPointMarkup+(count>Number(repeat.min||1)?'<button type="button" class="repeat-item-remove" data-remove-repeat-item="'+group.id+'" data-index="'+n+'" aria-label="Remover '+title+'">Remover</button>':'')+'</div>'+rows+'</div>':rows}).join('');const genre=group.genreBlock?sermonOutlineSource.genreQuestions?.[group.genreBlock]?.[sermonData.form_genre]||[]:[],genreFields=genre.map((field,index)=>{sermonV2FieldSources[field.id]=field;return renderFormField({k:field.id,q:field.label,h:[field.hint,field.help,field.example?'Exemplo: '+field.example:''].filter(Boolean).join(' · '),d:expandSermonRelations(field),c:field.type==='checkbox',options:field.options||[]},index)}).join('');const controls=repeat?.key?'<div class="point-controls v2-repeat-controls"><button type="button" class="primary" data-v2-repeat="'+group.id+'" data-delta="1" '+(count>=Number(repeat.max||12)?'disabled':'')+'>+ Adicionar</button></div>':'';return '<section class="form-section"><header><h2>'+section.t+'</h2>'+(section.s?'<p>'+section.s+'</p>':'')+controls+'</header><div class="form-section-fields">'+repeated+(genreFields?'<div class="genre-questions"><h3>Perguntas do g&ecirc;nero</h3>'+genreFields+'</div>':'')+'</div></section>'}
function removeV2RepeatItem(groupId,index,target){const group=sermonOutlineSource.stages.flatMap(stage=>stage.groups||[]).find(item=>item.id===groupId),repeat=group?.repeat;if(!repeat?.key)return;const count=v2RepeatCount(group),min=Number(repeat.min)||1;if(count<=min||index<1||index>count)return;saveSermon();for(const field of group.fields||[]){for(let n=index;n<count;n++){const to=sermonFieldKey(String(field.id).replace('{n}',String(n))),from=sermonFieldKey(String(field.id).replace('{n}',String(n+1)));if(Object.prototype.hasOwnProperty.call(sermonData,from))sermonData[to]=sermonData[from];else delete sermonData[to]}delete sermonData[sermonFieldKey(String(field.id).replace('{n}',String(count)))]}if(groupId==='pontos'){for(const key of Object.keys(sermonData)){if(/^form_aplicacao\d+Ponto$/.test(key)){const selected=Number(sermonData[key]);if(selected===index)sermonData[key]='';else if(selected>index)sermonData[key]=String(selected-1)}}}sermonData['repeat_'+group.id]=count-1;localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));renderStage(target.dataset.stage||currentStage,target)}function renderV2Repeat(groupId,delta,target){const group=sermonOutlineSource.stages.flatMap(stage=>stage.groups||[]).find(item=>item.id===groupId);if(!group?.repeat?.key)return;const key='repeat_'+group.id,min=Number(group.repeat.min)||1,max=Number(group.repeat.max)||12,next=Math.max(min,Math.min(max,v2RepeatCount(group)+delta));if(next===v2RepeatCount(group))return;saveSermon();sermonData[key]=next;localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));renderStage(target.dataset.stage||currentStage,target)}
function relatedQuestion(id) {
  const match = id.match(/^(.*?)(\d+)(\D*)$/);
  const template = match && sermonV2FieldSources[match[1] + '{n}' + match[3]];
  const source = template || sermonV2FieldSources[id]
    || sermonFormSections.flatMap(section => section.f || []).find(field => field.k === id);
  const value = sermonData[sermonFieldKey(id)];
  if (!source && value === undefined) return null;
  const label = String(source?.label || source?.q || id).replaceAll('{n}', match?.[2] || '');
  const option = source?.options?.find(entry => typeof entry === 'object' && String(entry.value) === String(value));
  const answer = value === true ? 'Marcada' : value === false ? 'Não marcada' : option?.label ?? value;
  return {label, answer: String(answer ?? '').trim() || 'Sem resposta registrada.'};
}

function relatedQuestionStage(id) {
  return Object.keys(sermonStageSections).find(stage => sermonStageSections[stage].some(index => {
    const section = sermonFormSections[index];
    const group = section._group;
    if (!group) return section.f?.some(field => field.k === id);
    const genreFields = sermonOutlineSource.genreQuestions?.[group.genreBlock]?.[sermonData.form_genre] || [];
    if (genreFields.some(field => field.id === id)) return true;
    const count = v2RepeatCount(group);
    return group.fields.some(field => Array.from({length:count}, (_, i) => field.id.replaceAll('{n}', String(i+1))).includes(id));
  }));
}

function renderRelatedQuestions(dependencies) {
  const links = [...new Set(dependencies || [])].flatMap(id => {
    const question = relatedQuestion(id);
    return question ? [{id, label:question.label}] : [];
  });
  if (!links.length) return '';
  return `<aside class="field-dependencies" aria-label="Questões relacionadas">
    <span class="related-questions-label">Questões relacionadas</span>
    <span class="related-question-links">${links.map(({id,label},index) => `<a href="#related-question-preview" data-related-question="${escapeHtml(id)}" aria-controls="related-question-preview" aria-expanded="false" aria-label="Questão ${index+1}: ${escapeHtml(label)}">[${index+1}]</a>`).join('')}</span>
    <button type="button" class="quiet-button" data-related-all>Ver todas <span aria-hidden="true">◫</span></button>
  </aside>`;
}

const relatedQuestionPreview = $('related-question-preview');
const relatedPreviewEdit = relatedQuestionPreview.querySelector('[data-related-edit]');
let relatedPreviewLink = null;
relatedQuestionPreview.addEventListener('beforetoggle', event => {
  if (event.newState !== 'closed') return;
  relatedPreviewLink?.setAttribute('aria-expanded', 'false');
  if (relatedQuestionPreview.contains(document.activeElement)) relatedPreviewLink?.focus({preventScroll:true});
  relatedPreviewLink = null;
});

function openRelatedPreview(link) {
  if (relatedPreviewLink === link) return relatedQuestionPreview.hidePopover();
  const question = relatedQuestion(link.dataset.relatedQuestion);
  if (!question) return;
  const host = document.fullscreenElement || document.body;
  if (relatedQuestionPreview.parentElement !== host) host.append(relatedQuestionPreview);
  relatedPreviewLink?.setAttribute('aria-expanded', 'false');
  relatedPreviewLink = link;
  link.setAttribute('aria-expanded', 'true');
  $('related-question-title').textContent = question.label;
  relatedQuestionPreview.querySelector('p').textContent = question.answer;
  relatedPreviewEdit.dataset.relatedEdit = link.dataset.relatedQuestion;
  relatedPreviewEdit.hidden = !relatedQuestionStage(link.dataset.relatedQuestion);
  relatedQuestionPreview.showPopover();
  positionRelatedPreview();
  $('related-question-title').focus({preventScroll:true});
}

function positionRelatedPreview() {
  if (!relatedPreviewLink || !relatedQuestionPreview.matches(':popover-open')) return;
  const anchor = relatedPreviewLink.getBoundingClientRect();
  const stage = relatedPreviewLink.closest('.sermon-stage')?.getBoundingClientRect();
  if (!anchor.height || (stage && (anchor.bottom < stage.top || anchor.top > stage.bottom))) {
    relatedQuestionPreview.hidePopover();
    return;
  }
  relatedQuestionPreview.style.maxHeight = '';
  const {width, height} = relatedQuestionPreview.getBoundingClientRect();
  const below = window.innerHeight - anchor.bottom - 16;
  const above = anchor.top - 16;
  const openAbove = height > below && above > below;
  Object.assign(relatedQuestionPreview.style, {
    left:Math.min(Math.max(8, anchor.left), window.innerWidth-width-8) + 'px',
    top:openAbove ? 'auto' : anchor.bottom + 8 + 'px',
    bottom:openAbove ? window.innerHeight - anchor.top + 8 + 'px' : 'auto',
    maxHeight:Math.max(48, Math.min(480, openAbove ? above : below)) + 'px'
  });
}
$('related-question-title').tabIndex = -1;
window.addEventListener('resize', positionRelatedPreview);
document.addEventListener('scroll', event => {
  if (!relatedQuestionPreview.contains(event.target)) positionRelatedPreview();
}, true);

function openRelatedQuestionsPane(button) {
  const field = button.closest('.field-dependencies');
  const body = field.closest('.dock-pane-body');
  if (!body) return;
  const existing = body.querySelector(':scope > .related-questions-pane');
  const panelId = body.closest('.dock-pane').dataset.paneId + '-related-questions';
  existing?.remove();
  const panel = document.createElement('aside');
  panel.className = 'related-questions-pane';
  panel.id = panelId;
  panel.setAttribute('aria-labelledby', panelId + '-heading');
  panel.innerHTML = `<header class="related-questions-heading">
    <h2 id="${panelId}-heading" tabindex="-1">Questões relacionadas</h2>
    <button type="button" class="quiet-button related-questions-close" aria-label="Fechar questões relacionadas">×</button>
  </header>
  <ol class="related-questions-list">${[...field.querySelectorAll('[data-related-question]')].map(link => {
    const id = link.dataset.relatedQuestion;
    const question = relatedQuestion(id);
    if (!question) return '';
    const edit = relatedQuestionStage(id) ? `<button type="button" class="quiet-button related-question-edit" data-related-edit="${escapeHtml(id)}">Editar em tela dividida</button>` : '';
    return `<li><h3>${escapeHtml(question.label)}</h3><p class="related-question-answer" data-related-answer="${escapeHtml(id)}">${escapeHtml(question.answer)}</p>${edit}</li>`;
  }).join('')}</ol>`;
  panel.querySelector('.related-questions-close').onclick = () => {
    panel.remove();
    button.focus({preventScroll:true});
  };
  body.append(panel);
  panel.querySelector('h2').focus({preventScroll:true});
}

async function editRelatedQuestion(button) {
  const id = button.dataset.relatedEdit;
  const stage = relatedQuestionStage(id);
  if (!stage) return;
  const from = (relatedQuestionPreview.contains(button) ? relatedPreviewLink : button)?.closest('.dock-pane');
  if (relatedQuestionPreview.matches(':popover-open')) relatedQuestionPreview.hidePopover();
  if (document.fullscreenElement) await document.exitFullscreen();
  const pane = window.openWorkspacePane(stage, false, from);
  const input = pane?.root?.querySelector(`[data-sermon-field="${CSS.escape(sermonFieldKey(id))}"]`);
  if (!input) return report('Não foi possível localizar a resposta nessa etapa.');
  input.focus({preventScroll:true});
  (input.closest('.sermon-field, .sermon-check') || input).scrollIntoView({block:'center',inline:'nearest'});
}

document.addEventListener('click', event => {
  const link = event.target.closest('[data-related-question]');
  if (link) {
    event.preventDefault();
    openRelatedPreview(link);
    return;
  }
  const edit = event.target.closest('[data-related-edit]');
  if (edit) {
    editRelatedQuestion(edit);
    return;
  }
  const button = event.target.closest('[data-related-all]');
  if (button) openRelatedQuestionsPane(button);
});
document.addEventListener('input', event => {
  const key = event.target.dataset.sermonField;
  if (!key) return;
  for (const answer of document.querySelectorAll('[data-related-answer]')) {
    const id = answer.dataset.relatedAnswer;
    if (sermonFieldKey(id) === key) answer.textContent = relatedQuestion(id)?.answer || '';
  }
});

function renderFormField(field,index=0) {
  const key = sermonFieldKey(field.k);
  const value = field.value ?? sermonData[key];
  const question = String(field.q || '').replace(/^undefined(?=[\p{L}])/iu,'');
  const related = renderRelatedQuestions(field.d);
  if (field.c) {
    const checkbox = `<label class="sermon-check"><input type="checkbox" data-sermon-field="${key}" ${value?'checked':''}><span>${question}</span></label>`;
    return related ? `<div class="sermon-check-related">${checkbox}${related}</div>` : checkbox;
  }
  const guidance = key === 'form_esbocoTexto' ? '' : field.h || '';
  const limits = guidance.match(/(\d+)\s*a\s*(\d+)\s+palavras/i);
  const label = question.replace(/^\s*\d+(?:\.\d+)*\s*/,'').replace(/^./u,letter=>letter.toLocaleUpperCase('pt-BR'));
  const input = field.options?.length ? `<select data-sermon-field="${key}"><option value="">Escolha uma opção</option>${field.options.map(option=>{
    const {value:optionValue,label:optionLabel} = typeof option === 'string' ? {value:option,label:option} : option;
    return `<option value="${escapeHtml(optionValue)}" ${String(value||'')===String(optionValue)?'selected':''}>${escapeHtml(optionLabel)}</option>`;
  }).join('')}</select>` : `<textarea data-sermon-field="${key}" rows="1" placeholder="Registre sua resposta…">${escapeHtml(value||'')}</textarea>`;
  return `<div class="sermon-field form-question"><span class="field-index">${String(index+1).padStart(2,'0')}</span><div class="form-question-body">
    <strong>${label}</strong>${guidance?`<p class="form-help">${guidance}</p>`:''}
    ${related}${input}${limits?`<span class="word-count" data-word-count-for="${key}" data-min-words="${limits[1]}" data-max-words="${limits[2]}"></span>`:''}
  </div></div>`;
}
function renderFormSection(index,stage){const section=sermonFormSections[index];if(section._v2)return renderV2Section(section);let fields=(section.f||[]).filter(field=>!field.g);if(index===4){const base=fields.filter(field=>!/^d[2-9]\d*s?$/.test(field.k));const pointFields=Array.from({length:pointCount()},(_,i)=>{const n=i+1,key=`d${n+1}`,sub=`${key}s`;return [{k:key,q:`4.2 Ponto ${n}: senten&#231;a-&#226;ncora.`},{k:sub,q:`4.2 Ponto ${n}: subpontos.`,h:'Paralelismo, propor&#231;&#227;o e progress&#227;o.'}] }).flat();fields=[...base,...pointFields]}if(index===6){const groups={introducao:['e3','e3b','e3c','e3d','e3e'],corpo:['e1','e1b'],conclusao:['e2','e2b','e2c','e2d']};fields=fields.filter(field=>groups[stage]?.includes(field.k))}let body='';if(section.ap)body=Array.from({length:applicationCount()},(_,i)=>i+1).map(app=>{const storedPoint=sermonData[sermonFieldKey(`applicationPoint${app}`)],point=storedPoint===undefined?Math.min(app,pointCount()):Number(storedPoint);return `<div class="application-point"><header><h3>Aplica&ccedil;&atilde;o ${app}</h3><label class="application-link">Relacionada ao ponto<select data-sermon-field="applicationPoint${app}"><option value="0" ${!point?'selected':''}>Sem v&iacute;nculo</option>${Array.from({length:pointCount()},(_,i)=>`<option value="${i+1}" ${point===i+1?'selected':''}>Ponto ${i+1}</option>`).join('')}</select></label></header>${sermonApplicationQuestions.map(([key,q,dependencies,h],questionIndex)=>renderFormField({k:`ap${app}${key}`,q,h,d:dependencies.map(dep=>dep==='d@'?(point?`d${point+1}`:null):dep).filter(Boolean)},questionIndex)).join('')}</div>`}).join('');else body=fields.map(renderFormField).join('');let extra='';if(index===1||index===2){const genreQuestions=sermonGenreQuestions[index===1?1:2]?.[sermonData.form_genre]||[];if(genreQuestions.length)extra=`<div class="genre-questions"><h3>${index===1?'1.8 Perguntas do g&#234;nero':'2.10 Perguntas do g&#234;nero'}</h3>${genreQuestions.map((q,i)=>renderFormField({k:`genre_${index}_${i}`,q},i)).join('')}</div>`}const pointControls=index===4?renderPointControls():section.ap?`<div class="point-controls application-controls"><span>${applicationCount()} ${applicationCount()===1?'aplica&ccedil;&atilde;o':'aplica&ccedil;&otilde;es'}</span><button type="button" data-remove-application ${applicationCount()<=1?'disabled':''}>Remover &uacute;ltima</button><button type="button" class="primary" data-add-application>+ Adicionar aplica&ccedil;&atilde;o</button></div>`:'';return `<section class="form-section"><header><h2>${section.t}</h2>${section.s?`<p>${section.s}</p>`:''}${pointControls}</header><div class="form-section-fields">${body}${extra}</div></section>`}
function changePointCount(delta,target=stageRoot){saveSermon();const next=pointCount()+delta;if(next<1||next>12)return;if(delta<0){const n=next+1;for(const key of Object.keys(sermonData))if(key.startsWith(sermonFieldKey(`ap${n}`))||key===sermonFieldKey(`d${n+1}`)||key===sermonFieldKey(`d${n+1}s`))delete sermonData[key]}sermonData.pointCount=next;localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));renderStage(target.dataset.stage||currentStage,target)}
function changeApplicationCount(delta,target=stageRoot){saveSermon();const next=applicationCount()+delta;if(next<1||next>12)return;if(delta<0){const n=next+1;for(const key of Object.keys(sermonData))if(key.startsWith(sermonFieldKey(`ap${n}`))||key===sermonFieldKey(`applicationPoint${n}`))delete sermonData[key]}sermonData.applicationCount=next;localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));renderStage(currentStage,target)}

const sermonLibraryKey='canvas-biblico-sermon-library-v1';
const activeSermonKey='canvas-biblico-active-sermon-v1';
function readSermonStorage(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function legacySermons() {
  const records=[];
  const seen=new Set();
  const add=(id,data,title)=>{
    if(!data||typeof data!=='object'||Array.isArray(data)||records.some(record=>record.id===id))return;
    const entries=Object.entries(data).filter(([key,value])=>
      key!=='form_genre' && value!==false && value!=null && String(value).trim()!==''
    ).sort(([a],[b])=>a.localeCompare(b));
    if(!entries.length)return;
    const identity=JSON.stringify(entries);
    if(seen.has(identity))return;
    seen.add(identity);
    records.push({
      id,title:String(data.sermonTitle||data.h_texto||title).slice(0,100),
      updatedAt:new Date().toISOString(),data
    });
  };
  const legacyId=localStorage.getItem(activeSermonKey)||'legacy';
  add(legacyId,readSermonStorage(sermonStorageKey),'Meu primeiro serm\u00e3o');
  const legacyPassages=readSermonStorage('canvas-biblico-sermon-by-passage-v1');
  const tabs=readSermonStorage('canvas-biblico-passages-v1');
  for(const [passageId,data] of Object.entries(legacyPassages||{})){
    const tab=Array.isArray(tabs)?tabs.find(item=>item?.id===passageId):null;
    const [,book,chapter]=passageId.split(':');
    if(book&&chapter)add('passage:'+passageId,data,tab?.label||'Serm\u00e3o \u00b7 '+book.toUpperCase()+' '+chapter);
  }
  return records;
}
const storedSermonLibrary=readSermonStorage(sermonLibraryKey);
// A saved library (even empty) supersedes the old passage snapshots.
let sermonLibrary=Array.isArray(storedSermonLibrary)
  ? storedSermonLibrary.filter(item=>item&&typeof item.id==='string'&&item.data&&typeof item.data==='object')
  : legacySermons();
let activeSermonId='';
let sermonData={};
function selectSermon(record) {
  activeSermonId=record?.id||'';
  sermonData=record?{...record.data,sermonTitle:record.title||record.data.sermonTitle||''}:{};
  for(const [oldKey,newKey] of Object.entries({contexto:'contextoObs',termos:'termosObs',estrutura:'estruturaObs'})){
    if(sermonData[oldKey]&&!sermonData[newKey])sermonData[newKey]=sermonData[oldKey];
  }
  try {
    if(record){
      localStorage.setItem(activeSermonKey,activeSermonId);
      localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));
    }else{
      localStorage.removeItem(activeSermonKey);
      localStorage.removeItem(sermonStorageKey);
    }
  }catch{}
}
function makeExampleSermon(){const data={sermonTitle:'A esperan\u00e7a que n\u00e3o decepciona',h_texto:'Romanos 5:1-11',h_livro:'Paulo',h_data:'2026-12-05',form_dataPregacao:'2026-12-13',form_locais:'Igreja Esperan\u00e7a',form_genre:'ep',sermonOutlineText:'A esperan\u00e7a que n\u00e3o decepciona',sermonOutlineHtml:'<h1>A esperan\u00e7a que n\u00e3o decepciona</h1><p><strong>Texto:</strong> Romanos 5:1-11</p><h2>Introdu\u00e7\u00e3o</h2><p>Em Cristo, a tribula\u00e7\u00e3o n\u00e3o apaga a esperan\u00e7a: Deus derrama seu amor em n\u00f3s.</p><h2>1. Justificados pela f\u00e9</h2><p>Temos paz com Deus por meio de Jesus.</p><h2>2. Esperan\u00e7a formada no sofrimento</h2><p>A perseveran\u00e7a amadurece o car\u00e1ter e fortalece a esperan\u00e7a.</p><h2>3. O amor provado na cruz</h2><p>Cristo morreu por n\u00f3s quando ainda \u00e9ramos pecadores.</p><h2>Conclus\u00e3o e aplica\u00e7\u00e3o</h2><p>Descanse na gra\u00e7a e sirva com esperan\u00e7a.</p>'};const fill=(field,n)=>{const id=String(field.id||'').replaceAll('{n}',String(n));if(field.type==='checkbox')data['form_'+id]=true;else if(field.options?.length){const first=field.options[0];data['form_'+id]=typeof first==='string'?first:first.value}else data['form_'+id]=`Resposta de exemplo: ${String(field.label||field.id||'').replaceAll('{n}',String(n))}.`;};for(const stage of sermonOutlineSource.stages||[])for(const group of stage.groups||[]){const count=group.id==='pontos'?2:group.id==='aplicacoes'?2:group.repeat?.key?Math.max(1,Number(group.repeat.default)||1):1;if(group.repeat?.key)data['repeat_'+group.id]=count;for(let n=1;n<=count;n++)for(const field of group.fields||[])fill(field,n)}for(const field of sermonOutlineSource.genreQuestions?.[data.form_genre]||[])fill(field,1);for(const field of sermonFormSections.flatMap(section=>section.f||[])){const key='form_'+field.k;if(data[key]===undefined&&field.k&&!field.g)data[key]=field.c?true:`Resposta de exemplo: ${String(field.q||field.k).replace(/<[^>]+>/g,'')}.`}data.sermonTitle='A esperan\u00e7a que n\u00e3o decepciona';data.h_texto='Romanos 5:1-11';data.h_livro='Paulo';data.form_genre='ep';data.form_locais='Igreja Esperan\u00e7a';data.form_dataPregacao='2026-12-13';return data}
if(!Array.isArray(storedSermonLibrary)&&!sermonLibrary.length&&!localStorage.getItem('canvas-biblico-example-sermon-dismissed-v1')){
  const data=makeExampleSermon();
  sermonLibrary.push({id:'canvas-biblico-example-sermon',title:data.sermonTitle,updatedAt:new Date().toISOString(),data});
}
try { localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary)); } catch {}
selectSermon(sermonLibrary.find(record=>record.id===localStorage.getItem(activeSermonKey))||sermonLibrary[0]);
let stageRoot=$('sermon-stage');let currentStage=Object.keys(sermonStageMeta)[0]||'observacao',pulpitTimer=null,pulpitAutoScroll=null,pulpitSeconds=0,pulpitFontSize=28;
function saveSermon() {
  const record=sermonLibrary.find(item=>item.id===activeSermonId);
  if(!record)return;
  const title=String(sermonData.sermonTitle||record.title||'Serm\u00e3o sem t\u00edtulo').slice(0,100);
  const keys=Object.keys(sermonData);
  if(record.title===title && keys.length===Object.keys(record.data).length &&
    keys.every(key=>Object.hasOwn(record.data,key)&&Object.is(sermonData[key],record.data[key])))return;
  record.data={...sermonData};
  record.title=title;
  record.updatedAt=new Date().toISOString();
  try {
    localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary));
    localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));
  }catch{}
}
function escapeHtml(value){return String(value||'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}
function ensurePulpitRecordFields(){const context=document.querySelector('.workspace-context');if(!context)return;let fields=context.querySelector('.pulpit-record-fields');if(!fields){fields=document.createElement('div');fields.className='pulpit-record-fields';fields.setAttribute('aria-label','Identifica\u00e7\u00e3o e registro do serm\u00e3o');fields.innerHTML='<label>Nome do serm\u00e3o<input id="pulpit-sermon-title" placeholder="Nome do serm\u00e3o"></label><label>Passagem / tema<input data-pulpit-record="h_texto" placeholder="Texto b\u00edblico ou tema"></label><label>Local de prega\u00e7\u00e3o<input data-pulpit-record="form_locais" placeholder="Onde ser\u00e1 pregado?"></label><label>Data de prega\u00e7\u00e3o<input type="text" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa" aria-label="Data de prega\u00e7\u00e3o no formato dia, m\u00eas e ano" data-pulpit-record="form_dataPregacao"></label>';context.append(fields);fields.querySelector('#pulpit-sermon-title').addEventListener('input',event=>{sermonData.sermonTitle=event.target.value;saveSermon()});fields.querySelectorAll('[data-pulpit-record]').forEach(input=>input.addEventListener('input',()=>{const key=input.dataset.pulpitRecord;if(key==='form_dataPregacao'){const iso=brToIsoDate(input.value);input.setCustomValidity(input.value.trim()&&!iso?'Use o formato dd/mm/aaaa.':'');if(input.value.trim()&&!iso)return;sermonData[key]=iso}else sermonData[key]=input.value;saveSermon()}))}fields.querySelector('#pulpit-sermon-title').value=sermonData.sermonTitle||'';fields.querySelector('[data-pulpit-record="h_texto"]').value=sermonData.h_texto||sermonData.texto||'';fields.querySelector('[data-pulpit-record="form_locais"]').value=sermonData.form_locais||'';fields.querySelector('[data-pulpit-record="form_dataPregacao"]').value=isoToBrDate(sermonData.form_dataPregacao)||sermonData.form_dataPregacao||''}function renderStage(stage,targetRoot=stageRoot){const root=targetRoot;if(relatedPreviewLink && root.contains(relatedPreviewLink))relatedQuestionPreview.hidePopover();root.parentElement?.querySelector(':scope > .related-questions-pane')?.remove();ensurePulpitRecordFields();if(currentStage==='pulpito'&&stage!=='pulpito')stopPulpitViewer();currentStage=stage;setMode('reader');if(!dockPanes?.length||dockPanes.some(item=>item.root===root&&item.element.classList.contains('dock-pane-focused'))){document.querySelectorAll('.sermon-step[data-stage]').forEach(button=>{const active=button.dataset.stage===stage;button.classList.toggle('active',active);active?button.setAttribute('aria-current','step'):button.removeAttribute('aria-current')});}if(stage==='esboco'){renderPulpit(root);return;}if(stage==='pulpito'){renderPulpitViewer(root);return;}const stageNumber=numberPreparationStage(stage),meta=sermonStageMeta[stage];const sections=(sermonStageSections[stage]||[]).map(index=>renderFormSection(index,stage)).join('');const stagePassages=window._passageTabs||[],passageBookLabel=entry=>displayBookName(apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===entry.book)?.name||entry.bookLabel||entry.label.replace(/\s+\d+$/,''));const passageTabStage=['leitura-livro','passagem','ouvintes'].includes(stage),showEveryPassage=['passagem','ouvintes'].includes(stage),stageBooks=showEveryPassage?stagePassages:[...new Map(stagePassages.map(entry=>[entry.book,entry])).values()];const passageTabsMarkup=passageTabStage&&stageBooks.length>1?'<nav class="stage-passage-tabs" role="tablist" aria-label="'+(showEveryPassage?'Passagens abertas':'Livros das passagens do serm&atilde;o')+'">'+stageBooks.map(entry=>'<button type="button" role="tab" title="'+escapeHtml(showEveryPassage?readableReference(passageBookLabel(entry),entry.range?.chapter||entry.chapter,entry.range?.start,entry.range?.end,entry.range?.endChapter||entry.range?.chapter||entry.chapter):passageBookLabel(entry))+'" aria-label="'+(showEveryPassage?'Passagem ':'Livro ')+escapeHtml(showEveryPassage?readableReference(passageBookLabel(entry),entry.range?.chapter||entry.chapter,entry.range?.start,entry.range?.end,entry.range?.endChapter||entry.range?.chapter||entry.chapter):passageBookLabel(entry))+'" aria-selected="'+(showEveryPassage?entry.id===currentPassageId:entry.book===bookSelect.value)+'" class="'+((showEveryPassage?entry.id===currentPassageId:entry.book===bookSelect.value)?'active':'')+'" '+(showEveryPassage?'data-stage-passage="'+escapeHtml(entry.id)+'"':'data-stage-book="'+escapeHtml(entry.book)+'"')+'>' + escapeHtml(showEveryPassage?readableReference(passageBookLabel(entry),entry.range?.chapter||entry.chapter,entry.range?.start,entry.range?.end,entry.range?.endChapter||entry.range?.chapter||entry.chapter):passageBookLabel(entry))+'</button>').join('')+'</nav>':'';const metaFields=stage==='observacao'?`<div class="stage-meta"><label>Texto b&#237;blico ou tema<input data-sermon-field="h_texto" value="${escapeHtml(sermonData.h_texto||sermonData.texto||'')}" placeholder="Ex.: Jo 3:16-18 ou A gra&#231;a de Deus"></label><label>Autor<input data-sermon-field="h_livro" value="${escapeHtml(sermonData.h_livro||sermonData.autor||'')}"></label><label>G&#234;nero<select data-sermon-field="form_genre"><option value="">Escolha o g&#234;nero</option>${Object.entries(sermonGenres).map(([key,name])=>`<option value="${key}" ${sermonData.form_genre===key?'selected':''}>${name}</option>`).join('')}</select></label><label>Data<input type="text" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa" aria-label="Data no formato dia, m?s e ano" data-sermon-field="h_data" value="${escapeHtml(isoToBrDate(sermonData.h_data)||sermonData.h_data||'')}"></label></div>`:'';root.dataset.stage=stage;const dockRecord=dockPanes?.find(item=>item.root===root);if(dockRecord){dockRecord.stage=stage;dockRecord.tab.textContent=stage==='pulpito'?'P\u00falpito':stage==='esboco'?'Esbo\u00e7o':meta.title;const close=dockRecord.element.querySelector('.dock-pane-close');if(close)close.setAttribute('aria-label','Fechar aba '+meta.title);document.querySelectorAll('.sermon-step[data-stage]').forEach(button=>button.classList.toggle('is-open',dockPanes.some(item=>item.view==='stage'&&item.stage===button.dataset.stage)))}root.innerHTML=`${passageTabsMarkup}<header class="stage-heading"><div>${stageNumber?`<span class="eyebrow">ETAPA ${stageNumber}</span>`:''}<h1>${meta.title}</h1><p>${meta.intro}</p></div><div class="stage-heading-actions"><span class="stage-save">Salvo neste navegador</span><button id="toggle-stage-fullscreen" class="quiet-button" type="button" aria-label="Abrir etapa em tela cheia"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg>Tela cheia</button></div></header>${metaFields}<div class="stage-fields form-sections">${sections}</div>`;root.querySelectorAll('[data-stage-passage]').forEach(button=>button.onclick=()=>{const entry=(window._passageTabs||[]).find(item=>item.id===button.dataset.stagePassage);if(entry){saveSermon();translationSelect.value=entry.version;bookSelect.value=entry.book;chapterInput.value=entry.chapter;selectedRange=entry.range||null;currentPassageId=entry.id;loadPassage()}});root.querySelectorAll('[data-stage-book]').forEach(button=>button.onclick=()=>{const entry=[...(window._passageTabs||[])].reverse().find(item=>item.book===button.dataset.stageBook);if(entry){saveSermon();translationSelect.value=entry.version;bookSelect.value=entry.book;chapterInput.value=entry.chapter;selectedRange=entry.range||null;currentPassageId=entry.id;loadPassage()}});root.querySelectorAll('textarea[data-sermon-field]').forEach(input=>{const resize=()=>{input.style.height='auto';input.style.height=Math.max(42,input.scrollHeight)+'px'};resize();input.addEventListener('input',resize)});root.querySelectorAll('[data-sermon-field]').forEach(input=>input.addEventListener('input',()=>{document.querySelectorAll('[data-sermon-field="'+input.dataset.sermonField+'"]').forEach(other=>{if(other!==input){if(other.type==='checkbox')other.checked=input.checked;else other.value=input.value}});const key=input.dataset.sermonField;sermonData[key]=input.type==='checkbox'?input.checked:key==='h_data'?(brToIsoDate(input.value)||input.value):input.value;saveSermon();if(key==='form_genre')renderStage(stage,root)}));root.querySelectorAll('[data-word-count-for]').forEach(counter=>{const field=root.querySelector('[data-sermon-field="'+counter.dataset.wordCountFor+'"]');const update=()=>{const count=(field.value.trim().match(/\S+/g)||[]).length,min=Number(counter.dataset.minWords),max=Number(counter.dataset.maxWords);counter.textContent=count+' / '+max+' palavras'+(count<min?' · mínimo '+min:'');counter.classList.toggle('in-range',count>=min&&count<=max)};field.addEventListener('input',update);update()});root.querySelectorAll('[data-add-point]').forEach(button=>button.onclick=()=>changePointCount(1,root));root.querySelectorAll('[data-remove-point]').forEach(button=>button.onclick=()=>changePointCount(-1,root));root.querySelectorAll('[data-add-application]').forEach(button=>button.onclick=()=>changeApplicationCount(1,root));root.querySelectorAll('[data-remove-application]').forEach(button=>button.onclick=()=>changeApplicationCount(-1,root));root.querySelectorAll('[data-v2-repeat]').forEach(button=>button.onclick=()=>renderV2Repeat(button.dataset.v2Repeat,Number(button.dataset.delta),root));root.querySelectorAll('[data-remove-repeat-item]').forEach(button=>button.onclick=()=>removeV2RepeatItem(button.dataset.removeRepeatItem,Number(button.dataset.index),root));root.querySelector('#toggle-stage-fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await (root.closest('.dock-pane-body')||root).requestFullscreen()}catch{report('Tela cheia indispon&iacute;vel neste navegador.')}};}

function v2PulpitOutline(){const chosen=[['Introdução','introducao'],['Proposição e esboço','esboco'],['Aplicação','aplicacao'],['Corpo do sermão','corpo'],['Conclusão','conclusao'],['Orações','oracao']];return chosen.map(([title,stageId])=>{const stage=sermonOutlineSource.stages.find(item=>item.id===stageId);if(!stage)return null;const lines=[];for(const group of stage.groups||[]){const count=v2RepeatCount(group);for(let i=1;i<=count;i++){for(const field of group.fields||[]){const id=String(field.id).split('{n}').join(String(i)),value=sermonData[sermonFieldKey(id)];if(value===undefined||value===null||value===''||value===false)continue;const label=String(field.label||id).split('{n}').join(String(i));lines.push((field.type==='checkbox'?'☑ ':'')+label+(field.type==='checkbox'?'':'\n'+String(value)))}}}return lines.length?{title,text:lines.join('\n\n')}:null}).filter(Boolean)}
function initialOutlineDraft(){const outline=sermonOutline._v2?v2PulpitOutline():[];return outline.map(item=>`## ${item.title}\n${item.text}`).join('\n\n')}
function pulpitPlainText(node){return String(node?.innerText||node?.textContent||'').replace(/\r/g,'').trim()}

const pulpitViewerSettingsKey='canvas-biblico-pulpit-viewer-settings-v1';
const defaultPulpitWpm=180;
const outlineZoomKey='canvas-biblico-outline-zoom-v1';
const formatPulpitTime=seconds=>`${Math.floor(seconds/60)}:${String(Math.floor(seconds%60)).padStart(2,'0')}`;
const countPulpitWords=text=>(text.match(/\S+/g)||[]).filter(word=>/[\p{L}\p{N}]/u.test(word)).length;
function normalizePulpitWpm(value){
  const rate=Number(value);
  return rate>=20&&rate<=500?rate:defaultPulpitWpm;
}
function savedPulpitWpm(){return normalizePulpitWpm(readSermonStorage(pulpitViewerSettingsKey)?.wpm);}
function savedOutlineZoom(){
  const value=Number(readSermonStorage(outlineZoomKey));
  return value>=50&&value<=200?value:100;
}

function updateOutlineStats(reading,wpm=savedPulpitWpm()){
  const footer=reading.closest('.sermon-stage')?.querySelector('.outline-statusbar');
  if(!footer)return;
  const words=countPulpitWords(pulpitPlainText(reading));
  const duration=formatPulpitTime(Math.ceil(words/wpm*60));
  footer.querySelector('[data-outline-words]').value=`${words.toLocaleString('pt-BR')} ${words===1?'palavra':'palavras'}`;
  footer.querySelector('[data-outline-time]').value=`Tempo estimado: ${duration} · ${wpm} ppm`;
}

function applyOutlineZoom(root,zoom){
  root.style.setProperty('--outline-zoom',zoom/100);
  root.querySelector('[data-outline-zoom]').value=zoom;
  root.querySelector('[data-outline-zoom-value]').value=zoom+'%';
}

function mountOutlineChrome(root,toolbar,reading){
  const tabBar=root.closest('.dock-pane')?.querySelector('.dock-pane-bar');
  if(tabBar){
    tabBar.querySelector('.pulpit-editor-toolbar')?.remove();
    tabBar.insertBefore(toolbar,tabBar.querySelector('.dock-pane-close'));
  }
  updateOutlineStats(reading);
  applyOutlineZoom(root,savedOutlineZoom());
  root.querySelector('[data-outline-zoom]').addEventListener('input',event=>{
    const zoom=Number(event.target.value);
    try{localStorage.setItem(outlineZoomKey,String(zoom));}catch{}
    for(const panel of document.querySelectorAll('.sermon-stage:has(.outline-statusbar)')) applyOutlineZoom(panel,zoom);
  });
}

function refreshOutlineTimes(wpm=savedPulpitWpm()){
  for(const reading of document.querySelectorAll('.sermon-stage .pulpit-reading[contenteditable="true"]')) updateOutlineStats(reading,wpm);
}
window.addEventListener('storage',event=>{
  if(event.key===pulpitViewerSettingsKey)refreshOutlineTimes();
  if(event.key===outlineZoomKey){
    const zoom=savedOutlineZoom();
    for(const panel of document.querySelectorAll('.sermon-stage:has(.outline-statusbar)')) applyOutlineZoom(panel,zoom);
  }
});
function sanitizeOutlineHtml(html){const parsed=new DOMParser().parseFromString(String(html||''),'text/html'),allowed=new Set(['P','DIV','BR','HR','PRE','CODE','H1','H2','H3','STRONG','B','EM','I','U','S','STRIKE','DEL','SUP','SUB','UL','OL','LI','BLOCKQUOTE','MARK','SPAN']);const clean=node=>{for(const child of [...node.children]){if(!allowed.has(child.tagName)){child.replaceWith(document.createTextNode(child.textContent||''));continue}for(const attr of [...child.attributes]){if(attr.name==='style'&&/^(?:(?:color|background-color):\s*(#[\da-f]{3,8}|rgb\([\d\s%,.]+\)|[a-z]+)|text-align:\s*(?:left|center|right|justify))(?:\s*;\s*(?:(?:color|background-color):\s*(?:#[\da-f]{3,8}|rgb\([\d\s%,.]+\)|[a-z]+)|text-align:\s*(?:left|center|right|justify)))*\s*;?$/i.test(attr.value))continue;child.removeAttribute(attr.name)}clean(child)}};clean(parsed.body);return parsed.body.innerHTML}
function outlineHtmlFromLegacy(raw){const blocks=String(raw||'').trim().split(/\n\s*\n/).filter(Boolean);return blocks.map(block=>{const lines=block.trim().split(/\r?\n/),heading=lines[0]?.match(/^#{1,3}\s+(.+)$/),body=(heading?lines.slice(1):lines).join('\n');return (heading?`<h2>${escapeHtml(heading[1])}</h2>`:'')+body.split(/\n/).map(line=>`<p>${escapeHtml(line)||'<br>'}</p>`).join('')}).join('')}
function saveOutlineEditor(editor){sermonData.sermonOutlineHtml=sanitizeOutlineHtml(editor.innerHTML);sermonData.sermonOutlineText=pulpitPlainText(editor);updateOutlineStats(editor);saveSermon()}
function renderPulpit(targetRoot=stageRoot){const root=targetRoot;ensurePulpitRecordFields();if(!Object.prototype.hasOwnProperty.call(sermonData,'sermonOutlineText'))sermonData.sermonOutlineText=initialOutlineDraft();if(!sermonData.sermonOutlineHtml)sermonData.sermonOutlineHtml=outlineHtmlFromLegacy(sermonData.sermonOutlineText);const html=sanitizeOutlineHtml(sermonData.sermonOutlineHtml);root.innerHTML=`<div class="pulpit-editor-toolbar" role="toolbar" aria-label="Ferramentas de edi&#231;&#227;o do esbo&#231;o"><div class="toolbar-group" role="group" aria-label="Formata&#231;&#227;o em linha"><button type="button" data-command="bold" title="Negrito" aria-label="Negrito" aria-pressed="false"><b>B</b></button><button type="button" data-command="italic" title="It&#225;lico" aria-label="It&#225;lico" aria-pressed="false"><i>I</i></button><button type="button" data-command="underline" title="Sublinhar" aria-label="Sublinhar" aria-pressed="false"><u>U</u></button><button type="button" data-command="strikeThrough" title="Tachado" aria-label="Tachado" aria-pressed="false"><s>S</s></button></div><span class="pulpit-toolbar-divider" aria-hidden="true"></span><div class="toolbar-group pulpit-block-tools" role="group" aria-label="Blocos e listas"><button type="button" data-command="formatBlock" data-value="h1" title="Aplicar título" aria-label="Aplicar título"><strong>H</strong></button><button type="button" data-command="insertUnorderedList" title="Lista com marcadores" aria-label="Lista com marcadores"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/></svg></button><button type="button" data-command="insertOrderedList" title="Lista numerada" aria-label="Lista numerada"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 5h1v3M4 11c0-1 2-1 2 0 0 .7-2 1-2 2h2M4 17c0-1 2-1 2 0 0 .5-.4.8-1 .9.6.1 1 .4 1 1 0 1-2 1-2 0"/></svg></button><button type="button" data-command="indent" title="Aumentar recuo" aria-label="Aumentar recuo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5h9M11 9h9M11 15h9M11 19h9M4 8l4 4-4 4"/></svg></button><button type="button" data-command="outdent" title="Diminuir recuo" aria-label="Diminuir recuo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5h9M11 9h9M11 15h9M11 19h9M8 8l-4 4 4 4"/></svg></button><button type="button" data-command="insertHorizontalRule" title="Inserir linha divis&oacute;ria" aria-label="Inserir linha divis&oacute;ria"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M7 7h10M7 17h10"/></svg></button></div><span class="pulpit-toolbar-divider" aria-hidden="true"></span><div class="toolbar-group" role="group" aria-label="Cores do texto"><label class="outline-color-control" title="Cor do texto" aria-label="Cor do texto"><span>A</span><input type="color" id="outline-text-color" value="#26332a" aria-label="Cor do texto"></label><label class="outline-highlight-control" title="Cor do realce" aria-label="Cor do realce"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16 9-9 4 4-9 9H4zM12 8l3-3 4 4-3 3M4 21h16"/></svg><input type="color" id="outline-highlight-color" value="#ffe793" aria-label="Cor do realce"></label><button type="button" data-command="hiliteColor" title="Real&#231;ar sele&ccedil;&atilde;o" aria-label="Real&ccedil;ar sele&ccedil;&atilde;o" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16 9-9 4 4-9 9H4zM12 8l3-3 4 4-3 3M4 21h16"/></svg></button></div><span class="pulpit-toolbar-divider" aria-hidden="true"></span><div class="toolbar-group" role="group" aria-label="Alinhamento"><button type="button" data-command="justifyLeft" title="Alinhar &agrave; esquerda" aria-label="Alinhar &agrave; esquerda" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 10h11M4 14h16M4 18h11"/></svg></button><button type="button" data-command="justifyCenter" title="Centralizar" aria-label="Centralizar" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 10h10M4 14h16M7 18h10"/></svg></button><button type="button" data-command="justifyRight" title="Alinhar &agrave; direita" aria-label="Alinhar &agrave; direita" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M9 10h11M4 14h16M9 18h11"/></svg></button></div><span class="pulpit-toolbar-divider" aria-hidden="true"></span><div class="toolbar-group" role="group" aria-label="Hist&oacute;rico e limpeza"><button type="button" data-command="undo" title="Desfazer" aria-label="Desfazer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h9a7 7 0 0 1 7 7v2"/></svg></button><button type="button" data-command="redo" title="Refazer" aria-label="Refazer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9h-9a7 7 0 0 0-7 7v2"/></svg></button><button type="button" id="outline-clear-format" title="Limpar formata&#231;&#227;o" aria-label="Limpar formata&#231;&#227;o"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 15 7-7 8 8-4 4H8zM9 10l7 8m1-11 3 3M4 21h16"/></svg></button></div></div><div class="pulpit-editor-layout"><article class="pulpit-reading" id="pulpit-reading" data-reader-theme="paper" contenteditable="true" role="textbox" aria-label="Esbo&#231;o do serm&#227;o" aria-multiline="true" data-placeholder="Escreva aqui o esbo&#231;o do serm&#227;o">${html}</article></div><footer class="outline-statusbar" aria-label="Estat?sticas e zoom do esbo?o"><div class="outline-metrics"><output data-outline-words aria-live="off"></output><output data-outline-time aria-live="off"></output></div><label class="outline-zoom">Zoom <input type="range" min="50" max="200" step="5" value="100" data-outline-zoom aria-label="Zoom do esbo?o em porcentagem"><output data-outline-zoom-value>100%</output></label></footer>`;const reading=root.querySelector('#pulpit-reading'),titleInput=document.querySelector('#pulpit-sermon-title'),toolbar=root.querySelector('.pulpit-editor-toolbar'),updateToolbarState=()=>toolbar.querySelectorAll('[data-command][aria-pressed]').forEach(button=>{try{button.setAttribute('aria-pressed',String(document.queryCommandState(button.dataset.command)))}catch{button.setAttribute('aria-pressed','false')}});reading.addEventListener('input',()=>{const heading=reading.querySelector('h1');if(heading){sermonData.sermonTitle=heading.textContent.trim();titleInput.value=sermonData.sermonTitle}saveOutlineEditor(reading)});reading.addEventListener('keyup',updateToolbarState);reading.addEventListener('mouseup',updateToolbarState);toolbar.querySelectorAll('[data-command]').forEach(button=>{button.onmousedown=event=>event.preventDefault();button.onclick=()=>{reading.focus();if(button.dataset.command==='foreColor'||button.dataset.command==='hiliteColor')document.execCommand('styleWithCSS',false,true);document.execCommand(button.dataset.command,false,button.dataset.command==='hiliteColor'?toolbar.querySelector('#outline-highlight-color').value:(button.dataset.value||null));saveOutlineEditor(reading);updateToolbarState()}});toolbar.querySelector('#outline-text-color').oninput=event=>{toolbar.style.setProperty('--outline-color',event.target.value);reading.focus();document.execCommand('styleWithCSS',false,true);document.execCommand('foreColor',false,event.target.value);saveOutlineEditor(reading)};toolbar.querySelector('#outline-highlight-color').oninput=event=>toolbar.style.setProperty('--highlight-color',event.target.value);toolbar.querySelector('#outline-clear-format').onclick=()=>{reading.focus();document.execCommand('removeFormat',false,null);document.execCommand('formatBlock',false,'p');saveOutlineEditor(reading)};reading.addEventListener('paste',event=>{event.preventDefault();document.execCommand('insertText',false,event.clipboardData.getData('text/plain'))});mountOutlineChrome(root,toolbar,reading);}
let activePulpitViewerCleanup=null;
function stopPulpitViewer(){if(activePulpitViewerCleanup){activePulpitViewerCleanup();activePulpitViewerCleanup=null}}
function renderPulpitViewer(targetRoot=stageRoot){stopPulpitViewer();const root=targetRoot,storageKey=pulpitViewerSettingsKey,defaults={theme:document.body.classList.contains('dark-theme')?'dark':'light',displayMode:'slides',fontFamily:'serif',fontSize:2,lineHeight:'loose',textAlign:'justify',contentWidth:'standard',wpm:defaultPulpitWpm};let settings={...defaults};try{settings={...settings,...JSON.parse(localStorage.getItem(storageKey)||'{}')}}catch{}settings.theme=document.body.classList.contains('dark-theme')?'dark':'light';settings.wpm=normalizePulpitWpm(settings.wpm);const source=sanitizeOutlineHtml(sermonData.sermonOutlineHtml||outlineHtmlFromLegacy(sermonData.sermonOutlineText||'')),parse=html=>{const temp=document.createElement('div');temp.innerHTML=html;for(const paragraph of [...temp.querySelectorAll('p')]){const match=paragraph.textContent.trim().match(/^(\/|[\p{Extended_Pictographic}\u2190-\u21ff])\s*/u);if(match){const callout=document.createElement('div');callout.className='pulpit-callout';callout.innerHTML=`<span>${escapeHtml(match[1])}</span><div>${paragraph.innerHTML.replace(/^(?:\/|[\p{Extended_Pictographic}\u2190-\u21ff])\s*/u,'')}</div>`;paragraph.replaceWith(callout)}}return [...temp.children]},rawElements=parse(source);let currentSlide=0,overallSeconds=0,pageSeconds=0,pageTimeHistory={},timerInterval=null,clockInterval=null,autoFrame=0,isTimerRunning=false,isAutoScrolling=false;const outlineHeading=rawElements.find(el=>el.tagName?.toLowerCase()==='h1')?.textContent?.trim(),title=String(outlineHeading||sermonData.sermonTitle||sermonData.h_texto||sermonData.texto||'Serm\u00e3o').trim()||'Serm\u00e3o',slidesFromRaw=()=>{if(settings.displayMode==='scroll')return [rawElements];const slides=[];let current=[];for(const el of rawElements){if(el.tagName.toLowerCase()==='h1'&&current.length){slides.push(current);current=[]}current.push(el)}if(current.length)slides.push(current);return slides.length?slides:[[]]};let slides=slidesFromRaw();root.classList.add('pulpit-viewer-stage');root.innerHTML=`<section class="sermon-viewer theme-${settings.theme}" aria-label="Modo p\u00falpito"><header class="sermon-viewer-header"><div class="sermon-viewer-header-start"><span class="viewer-clock" id="viewer-clock"></span></div><h1 class="viewer-title" id="viewer-title">${escapeHtml(title)}</h1><div class="sermon-viewer-header-end"><button type="button" class="viewer-icon-button" data-viewer-action="autoscroll" aria-label="Iniciar rolagem autom\u00e1tica" title="Iniciar rolagem autom\u00e1tica"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7V5Z"></path></svg></button><button type="button" class="viewer-icon-button" data-viewer-action="fullscreen" aria-label="Entrar em tela cheia" title="Tela cheia"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"></path></svg></button><button type="button" class="viewer-icon-button viewer-settings-button" data-viewer-action="settings" aria-label="Abrir ajustes" title="Ajustes">&#9881;</button></div></header><main class="sermon-viewer-main" id="viewer-scroll"><article class="sermon-viewer-content font-${settings.fontFamily}" id="viewer-content"></article></main><footer class="sermon-viewer-footer"><div class="viewer-footer-actions"><button type="button" class="viewer-icon-button viewer-text-button" data-viewer-action="timer" aria-label="Iniciar cron\u00f4metro"><span class="viewer-button-label">Iniciar cron\u00f4metro</span><span id="viewer-total-time">0:00</span></button><button type="button" class="viewer-icon-button" data-viewer-action="history" aria-label="Navega\u00e7\u00e3o / hist\u00f3rico"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg></button></div><div class="viewer-footer-progress"><div id="viewer-page-label"></div><div class="viewer-progress-track"><span id="viewer-progress"></span></div><small id="viewer-remaining"></small></div><div class="viewer-footer-nav"><button type="button" class="viewer-icon-button" data-viewer-action="previous" aria-label="P\u00e1gina anterior">&#8249;</button><button type="button" class="viewer-icon-button" data-viewer-action="next" aria-label="Pr\u00f3xima p\u00e1gina">&#8250;</button></div></footer><aside class="viewer-sidebar viewer-history" id="viewer-history"><header><strong>Navega\u00e7\u00e3o</strong><button type="button" data-viewer-action="close" aria-label="Fechar">&times;</button></header><nav id="viewer-history-list"></nav></aside><aside class="viewer-sidebar viewer-settings" id="viewer-settings"><header><strong>Ajustes</strong><button type="button" data-viewer-action="close" aria-label="Fechar">&times;</button></header><div class="viewer-settings-content"><section><h2>Modo de exibi\u00e7\u00e3o</h2><div class="viewer-choice-row"><button data-viewer-setting="displayMode" data-value="slides">P\u00e1ginas</button><button data-viewer-setting="displayMode" data-value="scroll">Rolagem</button></div></section><section><h2>Cor da p\u00e1gina</h2><div class="viewer-choice-row"><button data-viewer-setting="theme" data-value="light">Claro</button><button data-viewer-setting="theme" data-value="dark">Escuro</button></div></section><section><h2>Largura do texto</h2><div class="viewer-choice-row"><button data-viewer-setting="contentWidth" data-value="narrow">Estreita</button><button data-viewer-setting="contentWidth" data-value="standard">Padrão</button><button data-viewer-setting="contentWidth" data-value="wide">Ampla</button></div></section><section><h2>Fonte</h2><div class="viewer-font-list"><button data-viewer-setting="fontFamily" data-value="sans">Aa <span>Inter</span></button><button data-viewer-setting="fontFamily" data-value="serif">Aa <span>Merriweather</span></button><button data-viewer-setting="fontFamily" data-value="display">Aa <span>Poppins</span></button><button data-viewer-setting="fontFamily" data-value="lora">Aa <span>Lora</span></button><button data-viewer-setting="fontFamily" data-value="baskerville">Aa <span>Baskerville</span></button></div></section><section><h2>Alinhamento do texto</h2><div class="viewer-choice-row"><button data-viewer-setting="textAlign" data-value="left">À esquerda</button><button data-viewer-setting="textAlign" data-value="justify">Justificado</button></div></section><section><h2>Tamanho da fonte</h2><div class="viewer-choice-row viewer-size-row"><button data-viewer-setting="fontSize" data-value="0">P</button><button data-viewer-setting="fontSize" data-value="1">M</button><button data-viewer-setting="fontSize" data-value="2">G</button><button data-viewer-setting="fontSize" data-value="3">XG</button><button data-viewer-setting="fontSize" data-value="4">2XG</button></div></section><section><h2>Velocidade de leitura (PPM)</h2><p>Tamb\u00e9m ajusta a velocidade da rolagem autom\u00e1tica.</p><div class="viewer-choice-row"><button data-viewer-action="wpm-minus">&minus;</button><output id="viewer-wpm"></output><button data-viewer-action="wpm-plus">+</button></div></section></div></aside></section>`;const viewer=root.querySelector('.sermon-viewer'),scroll=root.querySelector('#viewer-scroll'),content=root.querySelector('#viewer-content'),history=root.querySelector('#viewer-history'),settingsPanel=root.querySelector('#viewer-settings'),formatTime=formatPulpitTime,countWords=els=>els.reduce((sum,el)=>sum+countPulpitWords(el.textContent),0),updateSettings=()=>{content.className=`sermon-viewer-content font-${settings.fontFamily} leading-${settings.lineHeight}`;content.style.fontSize=`${1.25+settings.fontSize*.2}rem`;content.style.textAlign=settings.textAlign||'justify';content.style.setProperty('--viewer-content-width',({narrow:'720px',standard:'1050px',wide:'1320px'})[settings.contentWidth]||'1050px');content.querySelectorAll('h1').forEach(el=>el.style.fontSize=`${(1.25+settings.fontSize*.2)*1.8}rem`);content.querySelectorAll('h2').forEach(el=>el.style.fontSize=`${(1.25+settings.fontSize*.2)*1.5}rem`);content.querySelectorAll('h3').forEach(el=>el.style.fontSize=`${(1.25+settings.fontSize*.2)*1.25}rem`);viewer.className=`sermon-viewer theme-${settings.theme}`;root.querySelector('#viewer-wpm').textContent=settings.wpm;root.querySelectorAll('[data-viewer-setting]').forEach(button=>button.classList.toggle('active',String(settings[button.dataset.viewerSetting])===button.dataset.value));try{localStorage.setItem(storageKey,JSON.stringify(settings))}catch{}},renderHistory=()=>{const list=root.querySelector('#viewer-history-list');list.innerHTML='';const show=settings.displayMode==='slides'&&slides.length>1;root.querySelectorAll('[data-viewer-action="history"]').forEach(button=>button.hidden=!show);if(!show){history.classList.remove('open');return}slides.forEach((slide,index)=>{const heading=slide.find(el=>/^H[1-3]$/.test(el.tagName)),name=heading?.textContent||`P\u00e1gina ${index+1}`,seconds=countWords(slide)/settings.wpm*60,button=document.createElement('button');button.type='button';button.className=`viewer-history-item ${index===currentSlide?'active':''}`;button.innerHTML=`<strong>${escapeHtml(name)}</strong><small>Previsto: ${formatTime(seconds)}</small>`;button.onclick=()=>goToSlide(index);list.append(button)})},updateProgress=()=>{const totalWords=countWords(rawElements),before=countWords(slides.slice(0,currentSlide).flat()),onPage=countWords(slides[currentSlide]||[]),range=Math.max(1,scroll.scrollHeight-scroll.clientHeight),local=scroll.scrollHeight>scroll.clientHeight?Math.max(0,Math.min(1,scroll.scrollTop/range)):1,percent=settings.displayMode==='scroll'?local:(totalWords?(before+onPage*local)/totalWords:0);root.querySelector('#viewer-progress').style.width=`${percent*100}%`;root.querySelector('#viewer-page-label').textContent=settings.displayMode==='scroll'?'Leitura cont\u00ednua':`P\u00e1gina ${currentSlide+1} de ${slides.length}`;root.querySelector('#viewer-remaining').textContent=`Tempo restante: ${formatTime(Math.ceil((totalWords*(1-percent))/settings.wpm*60))}`},renderSlide=()=>{slides=slidesFromRaw();currentSlide=Math.max(0,Math.min(currentSlide,slides.length-1));const wrapper=document.createElement('div');wrapper.className='sermon-viewer-slide';(slides[currentSlide]||[]).forEach(el=>wrapper.append(el.cloneNode(true)));const spacer=document.createElement('div');spacer.style.height='42vh';wrapper.append(spacer);content.replaceChildren(wrapper);scroll.scrollTop=0;root.querySelector('#viewer-title').textContent=title;root.querySelector('[data-viewer-action="previous"]').hidden=settings.displayMode==='scroll';root.querySelector('[data-viewer-action="next"]').hidden=settings.displayMode==='scroll';root.querySelector('[data-viewer-action="previous"]').disabled=currentSlide===0;root.querySelector('[data-viewer-action="next"]').disabled=currentSlide>=slides.length-1;updateSettings();renderHistory();updateProgress()},goToSlide=index=>{if(index<0||index>=slides.length)return;if(isTimerRunning)pageTimeHistory[currentSlide]=(pageTimeHistory[currentSlide]||0)+pageSeconds;currentSlide=index;pageSeconds=0;isAutoScrolling=false;cancelAnimationFrame(autoFrame);renderSlide();history.classList.remove('open')},closePanels=()=>{history.classList.remove('open');settingsPanel.classList.remove('open')},tickClock=()=>{const now=new Date();root.querySelector('#viewer-clock').textContent=`${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`},toggleTimer=()=>{isTimerRunning=!isTimerRunning;const button=root.querySelector('[data-viewer-action="timer"]');button.setAttribute('aria-label',isTimerRunning?'Pausar cron\u00f4metro':'Iniciar cron\u00f4metro');button.querySelector('.viewer-button-label').textContent=isTimerRunning?'Pausar cron\u00f4metro':'Iniciar cron\u00f4metro';if(isTimerRunning)timerInterval=setInterval(()=>{overallSeconds++;pageSeconds++;root.querySelector('#viewer-total-time').textContent=formatTime(overallSeconds)},1000);else{clearInterval(timerInterval);pageTimeHistory[currentSlide]=(pageTimeHistory[currentSlide]||0)+pageSeconds}},setAutoLabel=label=>{const button=root.querySelector('[data-viewer-action=\"autoscroll\"]');button.setAttribute('aria-label',label);button.title=label;button.innerHTML=label.startsWith('Parar')?'<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M7 5h4v14H7zM15 5h4v14h-4z\"></path></svg>':'<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"m8 5 11 7-11 7V5Z\"></path></svg>'},toggleAuto=()=>{if(isAutoScrolling){isAutoScrolling=false;cancelAnimationFrame(autoFrame);setAutoLabel('Iniciar rolagem autom\u00e1tica');return}const max=scroll.scrollHeight-scroll.clientHeight;if(max<=scroll.scrollTop)return;const startTop=scroll.scrollTop,remainingScroll=max-startTop,words=countWords(slides[currentSlide]||[])*(1-startTop/Math.max(1,max)),duration=words/settings.wpm*60000;if(duration<=100)return;isAutoScrolling=true;setAutoLabel('Parar rolagem autom\u00e1tica');let started=0;const step=now=>{if(!isAutoScrolling)return;if(!started)started=now;const progress=Math.min(1,(now-started)/duration);scroll.scrollTop=startTop+remainingScroll*progress;updateProgress();if(progress<1)autoFrame=requestAnimationFrame(step);else{isAutoScrolling=false;setAutoLabel('Iniciar rolagem autom\u00e1tica');if(settings.displayMode==='slides'&&currentSlide<slides.length-1)setTimeout(()=>goToSlide(currentSlide+1),900)}};autoFrame=requestAnimationFrame(step)};window._syncPulpitViewerTheme=theme=>{settings.theme=theme;updateSettings()};renderSlide();tickClock();clockInterval=setInterval(tickClock,1000);scroll.addEventListener('scroll',updateProgress);root.addEventListener('click',event=>{const settingButton=event.target.closest('[data-viewer-setting]');if(settingButton){const key=settingButton.dataset.viewerSetting,value=settingButton.dataset.value;if(key==='theme'){applyTheme(value==='dark');return}settings[key]=Number.isNaN(Number(value))?value:Number(value);if(key==='displayMode'){currentSlide=0;renderSlide()}else updateSettings();return}const action=event.target.closest('[data-viewer-action]')?.dataset.viewerAction;if(action==='previous')goToSlide(currentSlide-1);else if(action==='next')goToSlide(currentSlide+1);else if(action==='history'){settingsPanel.classList.remove('open');history.classList.toggle('open')}else if(action==='settings'){history.classList.remove('open');settingsPanel.classList.toggle('open')}else if(action==='fullscreen'){const viewer=root.querySelector('.sermon-viewer');if(document.fullscreenElement)document.exitFullscreen?.();else viewer.requestFullscreen?.()}else if(action==='close')closePanels();else if(action==='timer')toggleTimer();else if(action==='autoscroll')toggleAuto();else if(action==='wpm-minus'||action==='wpm-plus'){settings.wpm=Math.max(20,Math.min(500,settings.wpm+(action==='wpm-plus'?10:-10)));updateSettings();updateProgress();refreshOutlineTimes(settings.wpm)}});const onKey=event=>{if(!root.isConnected)return;if(event.key==='Escape'){closePanels();return}if(settingsPanel.classList.contains('open')||history.classList.contains('open'))return;if(event.target.closest('input,textarea,select,[contenteditable="true"],button'))return;if(settings.displayMode==='slides'){if(event.key==='ArrowRight'||event.key===' ')goToSlide(currentSlide+1);else if(event.key==='ArrowLeft')goToSlide(currentSlide-1)}};document.addEventListener('keydown',onKey);activePulpitViewerCleanup=()=>{clearInterval(timerInterval);clearInterval(clockInterval);cancelAnimationFrame(autoFrame);scroll.removeEventListener('scroll',updateProgress);document.removeEventListener('keydown',onKey);if(window._syncPulpitViewerTheme)delete window._syncPulpitViewerTheme;root.classList.remove('pulpit-viewer-stage')}}
let dockPanes=[],dockPaneCounter=0;function initDocking(){const layout=$('workflow-layout'),dialog=$('passage-picker-dialog'),bible=$('stage-bible-pane'),diagram=$('production-workspace'),primaryStage=stageRoot,empty=document.createElement('div');layout.classList.add('dock-grid');diagram.hidden=true;empty.className='dock-empty-state';empty.innerHTML='<div><strong>Nenhuma aba aberta</strong><span>Use + para criar uma aba e escolha uma etapa na barra superior.</span></div>';const stash=document.createElement('div');stash.id='dock-stash';stash.hidden=true;stash.append(bible,diagram,primaryStage);dialog.remove();layout.replaceChildren(empty,stash);document.body.append(dialog);function update(){dockPanes=dockPanes.filter(item=>item.element.isConnected);layout.style.setProperty('--dock-count',String(Math.max(1,dockPanes.length)));layout.classList.toggle('dock-empty',dockPanes.length===0);empty.hidden=dockPanes.length!==0;empty.style.display=dockPanes.length?'none':'flex';document.querySelectorAll('.sermon-step').forEach(button=>{const key=button.dataset.stage||button.dataset.workspaceTab;const opened=dockPanes.some(item=>(item.view==='bible'&&key==='bible')||(item.view==='diagram'&&key==='diagram')||(item.view==='stage'&&item.stage===key));button.classList.toggle('is-open',opened);button.classList.toggle('active',dockPanes.some(item=>item.view==='stage'&&item.stage===key&&item.element.classList.contains('dock-pane-focused')))});}function openPane(view,stage='observacao',existingRoot=null,replaceActive=false,beside=null){const found=dockPanes.find(item=>item.element!==beside&&item.view===view&&(view!=='stage'||item.stage===stage));if(found){dockPanes.forEach(item=>item.element.classList.toggle('dock-pane-focused',item===found));if(found.root){stageRoot=found.root;currentStage=found.stage}update();return found}let before=beside?.nextSibling,replaceRecord=null;if(replaceActive){replaceRecord=dockPanes.find(item=>item.element.classList.contains('dock-pane-focused'))||null;if(replaceRecord)before=replaceRecord.element.nextSibling}const id='dock-pane-'+(++dockPaneCounter),pane=document.createElement('section');pane.className='dock-pane dock-pane-focused';pane.dataset.paneId=id;const bar=document.createElement('header');bar.className='dock-pane-bar';const tab=document.createElement('button');tab.className='dock-pane-tab';tab.type='button';tab.draggable=true;tab.textContent=view==='bible'?'Bíblia':view==='diagram'?'Diagrama':view==='empty'?'Nova aba':(stage==='pulpito'?'P\u00falpito':stage==='esboco'?'Esbo\u00e7o':sermonStageMeta[stage]?.title||'Etapa');bar.append(tab);let root=null;if(view==='stage'){root=existingRoot||document.createElement('section');root.classList.add('sermon-stage');if(!existingRoot)root.id='sermon-stage-'+dockPaneCounter;root.dataset.dockRoot='true'}const close=document.createElement('button');close.className='dock-pane-close';close.type='button';close.textContent='\u00D7';close.setAttribute('aria-label','Fechar aba '+tab.textContent);bar.append(close);const body=document.createElement('div');body.className='dock-pane-body';pane.append(bar,body);dockPanes.forEach(item=>item.element.classList.remove('dock-pane-focused'));if(view==='bible')body.append(bible);else if(view==='diagram'){diagram.hidden=false;body.append(diagram)}else if(view==='empty'){const note=document.createElement('div');note.className='dock-empty-tab';note.innerHTML='<div><strong>Aba vazia</strong><span>Escolha uma etapa na barra superior para abri-la aqui.</span></div>';body.append(note)}else body.append(root);layout.insertBefore(pane,replaceRecord?.element?.parentNode===layout?replaceRecord.element:before?.parentNode===layout?before:empty);if(replaceRecord){if(replaceRecord.stage==='pulpito')stopPulpitViewer();if(replaceRecord.view==='diagram'&&view!=='diagram'){closeDiagramTools();diagram.hidden=true;stash.append(diagram)}else if(replaceRecord.view==='bible'&&view!=='bible')stash.append(bible);else if(replaceRecord.root&&replaceRecord.root!==root)stash.append(replaceRecord.root);replaceRecord.element.remove();dockPanes=dockPanes.filter(item=>item!==replaceRecord);}const record={id,view,stage,element:pane,body,root,tab};dockPanes.push(record);if(view==='stage'){stageRoot=root;renderStage(stage,root)}if(view==='diagram')requestAnimationFrame(()=>syncDiagramViewport());close.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();removePane(record)});tab.onclick=()=>{if(record.stage!=='pulpito')stopPulpitViewer();dockPanes.forEach(item=>item.element.classList.toggle('dock-pane-focused',item===record));if(record.root){stageRoot=record.root;currentStage=record.stage}update()};tab.addEventListener('dragstart',event=>{event.dataTransfer.setData('text/plain',id);event.dataTransfer.effectAllowed='move'});pane.addEventListener('dragover',event=>{event.preventDefault();pane.classList.add('drop-target')});pane.addEventListener('dragleave',()=>pane.classList.remove('drop-target'));pane.addEventListener('drop',event=>{event.preventDefault();pane.classList.remove('drop-target');const source=dockPanes.find(item=>item.id===event.dataTransfer.getData('text/plain'));if(!source||source===record)return;const rect=pane.getBoundingClientRect();layout.insertBefore(source.element,event.clientX<rect.left+rect.width/2?pane:pane.nextSibling);dockPanes.sort((a,b)=>{const all=[...layout.querySelectorAll('.dock-pane')];return all.indexOf(a.element)-all.indexOf(b.element)})});update();return record}function removePane(record){if(record.stage==='pulpito')stopPulpitViewer();record.element.remove();if(record.view==='diagram'){closeDiagramTools();diagram.hidden=true;stash.append(diagram)}else if(record.view==='bible')stash.append(bible);else if(record.root)stash.append(record.root);dockPanes=dockPanes.filter(item=>item!==record);if(record.root===stageRoot)stageRoot=dockPanes.find(item=>item.root)?.root||null;if(dockPanes.length){const focused=dockPanes[dockPanes.length-1];focused.element.classList.add('dock-pane-focused');if(focused.root)stageRoot=focused.root}else stageRoot=null;update()}window.openWorkspacePane=(key,replaceActive=true,beside=null)=>{if(key==='bible')return openPane('bible','observacao',null,true);if(key==='diagram')return openPane('diagram','observacao',null,true);return openPane('stage',key,null,replaceActive,beside)};window.openEmptyWorkspaceTab=()=>openPane('empty','',null,false);openPane('bible','observacao',null,false);}
if(sermonOutline._v2){document.querySelectorAll('.sermon-step[data-stage]').forEach(button=>{if(!sermonStageMeta[button.dataset.stage]&&button.dataset.stage!=='pulpito')button.remove()});for(const [key,meta] of Object.entries(sermonStageMeta)){if(![...document.querySelectorAll('.sermon-step')].some(button=>button.dataset.stage===key)){const button=document.createElement('button');button.className='sermon-step';button.dataset.stage=key;button.innerHTML='<span></span> '+(meta.navLabel||meta.title);document.querySelector('.sermon-steps').append(button)}}if(!document.querySelector('.sermon-step[data-stage="esboco"]')){const button=document.createElement('button');button.className='sermon-step';button.dataset.stage='esboco';button.innerHTML='<span></span> Esbo\u00e7o';document.querySelector('.sermon-steps').append(button)}if(!document.querySelector('.sermon-step[data-stage="pulpito"]')){const button=document.createElement('button');button.className='sermon-step';button.dataset.stage='pulpito';button.innerHTML='<span></span> P\u00falpito';document.querySelector('.sermon-steps').append(button)}}for(const button of document.querySelectorAll('.sermon-step')){const number=numberPreparationStage(button.dataset.stage);const marker=button.querySelector(':scope > span');if(!number){marker?.remove();continue}const badge=marker||document.createElement('span');badge.textContent=number;badge.setAttribute('aria-hidden','true');if(!marker)button.prepend(badge)}initDocking();document.querySelectorAll('.sermon-step:not(.sermon-step-new)').forEach(button=>{if(!button.dataset.workspaceTab&&!button.dataset.stage)return;button.draggable=false;button.onclick=()=>window.openWorkspacePane(button.dataset.workspaceTab||button.dataset.stage)});$('add-workspace-tab').onclick=()=>window.openEmptyWorkspaceTab();renderStage(currentStage,stageRoot);
let sermonLibraryPage=0,sermonLibrarySort='updatedAt',sermonLibraryDirection='desc',sermonLibraryView='table',sermonLibraryMonth=new Date();
function isoToBrDate(value){const match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);return match?`${match[3]}/${match[2]}/${match[1]}`:''}
function brToIsoDate(value){const match=String(value||'').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!match)return '';const [,day,month,year]=match,check=new Date(Number(year),Number(month)-1,Number(day));return check.getFullYear()===Number(year)&&check.getMonth()===Number(month)-1&&check.getDate()===Number(day)?`${year}-${month}-${day}`:''}
function openSermonPropertiesEditor(id){const record=sermonLibrary.find(item=>item.id===id);if(!record)return;let dialog=document.querySelector('#sermon-properties-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='sermon-properties-dialog';dialog.className='sermon-properties-dialog';dialog.innerHTML='<form method="dialog"><header><div><span class="library-eyebrow">BIBLIOTECA</span><h2>Propriedades do serm\u00e3o</h2><p>Atualize os dados usados na biblioteca e nas etapas do estudo.</p></div><button class="dialog-close" value="cancel" aria-label="Fechar">&times;</button></header><div class="sermon-properties-grid"><label>Nome do serm\u00e3o<input name="title" maxlength="100" required></label><label>Passagem ou tema<input name="passage" placeholder="Ex.: Romanos 5:1-11"></label><label>Autor<input name="author" placeholder="Autor ou pregador"></label><label>G\u00eanero liter\u00e1rio<select name="genre"><option value="">Escolha uma op\u00e7\u00e3o</option></select></label><label>Local de prega\u00e7\u00e3o<input name="location" placeholder="Onde ser\u00e1 pregado?"></label><label>Data de prega\u00e7\u00e3o<input name="date" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa"></label></div><footer><button type="button" class="quiet-button" data-cancel>Cancelar</button><button type="submit" class="primary">Salvar propriedades</button></footer></form>';document.body.append(dialog);const genre=dialog.querySelector('[name=genre]');genre.insertAdjacentHTML('beforeend',Object.entries(sermonGenres).map(([key,label])=>`<option value="${escapeHtml(key)}">${escapeHtml(label)}</option>`).join(''));dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();dialog.querySelector('form').onsubmit=event=>{event.preventDefault();const form=event.currentTarget,date=form.querySelector('[name=date]').value.trim(),iso=brToIsoDate(date);if(date&&!iso){form.querySelector('[name=date]').setCustomValidity('Use o formato dd/mm/aaaa.');form.querySelector('[name=date]').reportValidity();return}form.querySelector('[name=date]').setCustomValidity('');const data={...record.data,sermonTitle:form.querySelector('[name=title]').value.trim(),h_texto:form.querySelector('[name=passage]').value.trim(),h_livro:form.querySelector('[name=author]').value.trim(),form_genre:form.querySelector('[name=genre]').value,form_locais:form.querySelector('[name=location]').value.trim(),form_dataPregacao:iso};record.title=data.sermonTitle;record.data=data;record.updatedAt=new Date().toISOString();if(activeSermonId===record.id){sermonData={...sermonData,...data};localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData))}localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary));dialog.close();renderSermonLibrary()}}const form=dialog.querySelector('form');form.querySelector('[name=title]').value=record.title||record.data.sermonTitle||'';form.querySelector('[name=passage]').value=record.data.h_texto||record.data.texto||'';form.querySelector('[name=author]').value=record.data.h_livro||record.data.autor||'';form.querySelector('[name=genre]').value=record.data.form_genre||'';form.querySelector('[name=location]').value=record.data.form_locais||'';form.querySelector('[name=date]').value=isoToBrDate(record.data.form_dataPregacao)||'';dialog.showModal()}
function renderSermonLibrary(){const list=document.querySelector('#sermon-library-list');if(!list)return;const pageSize=10,query=(list.querySelector('#sermon-library-search')?.value||'').trim().toLocaleLowerCase('pt-BR'),monthStart=new Date(sermonLibraryMonth.getFullYear(),sermonLibraryMonth.getMonth(),1),monthEnd=new Date(sermonLibraryMonth.getFullYear(),sermonLibraryMonth.getMonth()+1,1);let records=sermonLibrary.filter(item=>!query||`${item.title||''} ${item.data?.h_texto||item.data?.texto||''} ${item.data?.form_locais||''}`.toLocaleLowerCase('pt-BR').includes(query));records.sort((a,b)=>{const av=sermonLibrarySort==='title'?(a.title||''):sermonLibrarySort==='location'?(a.data?.form_locais||''):sermonLibrarySort==='preachingDate'?(a.data?.form_dataPregacao||''):a.updatedAt||'',bv=sermonLibrarySort==='title'?(b.title||''):sermonLibrarySort==='location'?(b.data?.form_locais||''):sermonLibrarySort==='preachingDate'?(b.data?.form_dataPregacao||''):b.updatedAt||'';return String(av).localeCompare(String(bv),'pt-BR')*(sermonLibraryDirection==='asc'?1:-1)});const totalPages=Math.max(1,Math.ceil(records.length/pageSize));sermonLibraryPage=Math.min(sermonLibraryPage,totalPages-1);const esc=escapeHtml;const openButton=item=>`<button class="library-row-open" type="button" data-open-sermon="${esc(item.id)}"><span>${esc(item.title||'Serm\u00e3o sem t\u00edtulo')}</span></button>`;let content='';if(!sermonLibrary.length){content='<div class="sermon-library-empty"><span aria-hidden="true">?</span><h2>Sua biblioteca est\u00e1 vazia</h2><p>Crie seu primeiro serm\u00e3o para come\u00e7ar a organizar estudos, aplica\u00e7\u00f5es e revis\u00f5es.</p></div>'}else if(sermonLibraryView==='calendar'){const firstWeekday=monthStart.getDay(),daysInMonth=new Date(sermonLibraryMonth.getFullYear(),sermonLibraryMonth.getMonth()+1,0).getDate(),monthRecords=records.filter(item=>{const date=item.data?.form_dataPregacao;return date&&new Date(`${date}T12:00:00`)>=monthStart&&new Date(`${date}T12:00:00`)<monthEnd}),cells=Array.from({length:Math.ceil((firstWeekday+daysInMonth)/7)*7},(_,index)=>{const day=index-firstWeekday+1;if(day<1||day>daysInMonth)return '<div class="library-calendar-day is-empty" aria-hidden="true"></div>';const date=`${sermonLibraryMonth.getFullYear()}-${String(sermonLibraryMonth.getMonth()+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`,entries=monthRecords.filter(item=>item.data?.form_dataPregacao===date);return `<div class="library-calendar-day"><span class="library-calendar-day-number">${day}</span>${entries.map(item=>`<button type="button" data-open-sermon="${esc(item.id)}" title="${esc(item.title)}">${esc(item.title||'Serm\u00e3o sem t\u00edtulo')}</button>`).join('')}</div>`}).join('');content=`<div class="library-calendar"><div class="library-calendar-weekdays">${['Dom','Seg','Ter','Qua','Qui','Sex','S\u00e1b'].map(day=>`<span>${day}</span>`).join('')}</div><div class="library-calendar-grid">${cells}</div>${monthRecords.length?'':'<p class="library-calendar-empty">Nenhum serm\u00e3o com data de prega\u00e7\u00e3o neste m\u00eas.</p>'}</div>`}else{const visible=records.slice(sermonLibraryPage*pageSize,(sermonLibraryPage+1)*pageSize);content=`<div class="library-table-scroll"><table class="library-table"><thead><tr><th>Nome</th><th>Passagem / tema</th><th>Local de prega\u00e7\u00e3o</th><th>Data de prega\u00e7\u00e3o</th><th>Modificado</th><th aria-label="A\u00e7\u00f5es"></th></tr></thead><tbody>${visible.map((item,index)=>{const title=esc(item.title||'Serm\u00e3o sem t\u00edtulo'),passage=esc(item.data?.h_texto||item.data?.texto||'\u2014'),location=esc(item.data?.form_locais||'\u2014'),preachingDate=item.data?.form_dataPregacao?new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium'}).format(new Date(`${item.data.form_dataPregacao}T12:00:00`)):'\u2014',updated=item.updatedAt?new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium'}).format(new Date(item.updatedAt)):'Agora';return `<tr data-sermon-row><td>${openButton(item)}</td><td class="library-passage-cell">${passage}</td><td>${location}</td><td class="library-date-cell">${preachingDate}</td><td class="library-date-cell">${updated}</td><td class="library-actions-cell">${renderSermonRowMenu(item,index)}</td></tr>`}).join('')}</tbody></table></div><nav class="library-pagination" aria-label="Pagina\u00e7\u00e3o dos serm\u00f5es"><span>${records.length?`${sermonLibraryPage*pageSize+1}-${Math.min((sermonLibraryPage+1)*pageSize,records.length)} de ${records.length}`:'0 serm\u00f5es'}</span><div><button type="button" data-library-page="prev" ${sermonLibraryPage===0?'disabled':''} aria-label="P\u00e1gina anterior">&lsaquo;</button><span>P\u00e1gina ${sermonLibraryPage+1} de ${totalPages}</span><button type="button" data-library-page="next" ${sermonLibraryPage>=totalPages-1?'disabled':''} aria-label="Pr\u00f3xima p\u00e1gina">&rsaquo;</button></div></nav>`}list.innerHTML=`<div class="library-table-toolbar"><label class="library-search"><span aria-hidden="true">&#8981;</span><input id="sermon-library-search" type="search" placeholder="Buscar serm\u00f5es\u2026" aria-label="Buscar serm\u00f5es" value="${esc(query)}"></label><label class="library-sort-label">Ordenar por<select id="sermon-library-sort"><option value="updatedAt">Modificado</option><option value="title">Nome</option><option value="preachingDate">Data de prega\u00e7\u00e3o</option><option value="location">Local</option></select></label><button type="button" class="library-sort-direction" id="library-sort-direction" aria-label="${sermonLibraryDirection==='asc'?'Ordem crescente':'Ordem decrescente'}">${sermonLibraryDirection==='asc'?'\u2191':'\u2193'}</button><div class="library-view-switch" role="group" aria-label="Visualiza\u00e7\u00e3o da biblioteca"><button type="button" data-library-view="table" class="${sermonLibraryView==='table'?'active':''}">Tabela</button><button type="button" data-library-view="calendar" class="${sermonLibraryView==='calendar'?'active':''}">Calend\u00e1rio</button></div><span class="library-table-count">${records.length} ${records.length===1?'serm\u00e3o':'serm\u00f5es'}</span>${sermonLibraryView==='calendar'?`<div class="library-month-nav"><button type="button" data-library-month="prev" aria-label="M\u00eas anterior">&lsaquo;</button><strong>${new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric'}).format(sermonLibraryMonth)}</strong><button type="button" data-library-month="next" aria-label="Pr\u00f3ximo m\u00eas">&rsaquo;</button></div>`:''}</div>${content}`;bindSermonRowMenus(list);list.querySelector('#sermon-library-sort').value=sermonLibrarySort;list.querySelector('#sermon-library-search').oninput=event=>{const value=event.target.value,caret=event.target.selectionStart;sermonLibraryPage=0;renderSermonLibrary();const search=list.querySelector('#sermon-library-search');search?.focus();search?.setSelectionRange(caret,caret)};list.querySelector('#sermon-library-sort').onchange=e=>{sermonLibrarySort=e.target.value;sermonLibraryPage=0;renderSermonLibrary()};list.querySelector('#library-sort-direction').onclick=()=>{sermonLibraryDirection=sermonLibraryDirection==='asc'?'desc':'asc';renderSermonLibrary()};list.querySelectorAll('[data-library-view]').forEach(button=>button.onclick=()=>{sermonLibraryView=button.dataset.libraryView;renderSermonLibrary()});list.querySelectorAll('[data-library-page]').forEach(button=>button.onclick=()=>{sermonLibraryPage+=button.dataset.libraryPage==='next'?1:-1;renderSermonLibrary()});list.querySelectorAll('[data-library-month]').forEach(button=>button.onclick=()=>{sermonLibraryMonth=new Date(sermonLibraryMonth.getFullYear(),sermonLibraryMonth.getMonth()+(button.dataset.libraryMonth==='next'?1:-1),1);renderSermonLibrary()});list.querySelectorAll('[data-open-sermon]').forEach(button=>button.onclick=()=>{const record=sermonLibrary.find(item=>item.id===button.dataset.openSermon);if(record)openSermon(record)});list.querySelectorAll('[data-rename-sermon]').forEach(button=>button.onclick=()=>{const record=sermonLibrary.find(item=>item.id===button.dataset.renameSermon);if(!record)return;const next=prompt('Nome do serm\u00e3o',record.title||'Serm\u00e3o sem t\u00edtulo');if(next===null)return;record.title=next.trim().slice(0,100)||'Serm\u00e3o sem t\u00edtulo';record.data={...record.data,sermonTitle:record.title};if(record.id===activeSermonId){sermonData.sermonTitle=record.title;localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData))}localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary));renderSermonLibrary()});list.querySelectorAll('[data-edit-sermon-properties]').forEach(button=>button.onclick=()=>openSermonPropertiesEditor(button.dataset.editSermonProperties));list.querySelectorAll('[data-duplicate-sermon]').forEach(button=>button.onclick=()=>{const source=sermonLibrary.find(item=>item.id===button.dataset.duplicateSermon);if(!source)return;const copy={...source,id:globalThis.crypto?.randomUUID?.()||String(Date.now()),title:(source.title||'Serm?o sem t?tulo')+' (c?pia)',updatedAt:new Date().toISOString(),data:JSON.parse(JSON.stringify(source.data||{}))};copy.data.sermonTitle=copy.title;sermonLibrary.unshift(copy);sermonLibraryPage=0;localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary));renderSermonLibrary()});list.querySelectorAll('[data-delete-sermon]').forEach(button=>button.onclick=()=>{const record=sermonLibrary.find(item=>item.id===button.dataset.deleteSermon);if(!record||!confirm('Excluir "'+record.title+'" da biblioteca?'))return;sermonLibrary=sermonLibrary.filter(item=>item!==record);localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary));if(activeSermonId===record.id)selectSermon(null);renderSermonLibrary()})}
function renderSermonRowMenu(item,index) {
  const popoverId='sermon-row-options-'+index;
  const id=escapeHtml(item.id);
  const title=escapeHtml(item.title||'Sermão sem título');
  return `<button type="button" class="library-delete" popovertarget="${popoverId}" aria-label="Opções para ${title}" title="Opções">⋯</button>
    <div id="${popoverId}" class="library-row-menu" popover role="group" aria-label="Opções para ${title}">
      <button type="button" data-rename-sermon="${id}">Renomear</button>
      <button type="button" data-edit-sermon-properties="${id}">Alterar propriedades</button>
      <button type="button" data-duplicate-sermon="${id}">Duplicar</button>
      <button type="button" class="library-menu-danger" data-delete-sermon="${id}">Excluir</button>
    </div>`;
}

function positionSermonRowMenu(menu) {
  const trigger=menu.previousElementSibling;
  const anchor=trigger.getBoundingClientRect();
  const table=trigger.closest('.library-table-scroll').getBoundingClientRect();
  if (anchor.right < Math.max(0,table.left) || anchor.left > Math.min(innerWidth,table.right)
    || anchor.bottom < Math.max(0,table.top) || anchor.top > Math.min(innerHeight,table.bottom)) {
    menu.hidePopover();
    return;
  }
  const gap=6, edge=8;
  const below=innerHeight-anchor.bottom-gap-edge;
  const above=anchor.top-gap-edge;
  const height=menu.scrollHeight+2;
  const opensAbove=height>below && above>below;
  const width=menu.offsetWidth;
  menu.style.maxHeight=Math.max(0,opensAbove?above:below)+'px';
  menu.style.left=Math.max(edge,Math.min(anchor.right-width,innerWidth-width-edge))+'px';
  menu.style.top=opensAbove?'auto':anchor.bottom+gap+'px';
  menu.style.bottom=opensAbove?innerHeight-anchor.top+gap+'px':'auto';
}

function bindSermonRowMenus(list) {
  for (const menu of list.querySelectorAll('.library-row-menu')) {
    menu.addEventListener('toggle',event=>{
      if(event.newState==='open')positionSermonRowMenu(menu);
    });
    for (const button of menu.querySelectorAll('button')) {
      button.addEventListener('click',()=>menu.hidePopover(),{capture:true});
    }
  }
}
function repositionOpenSermonMenu() {
  const menu=document.querySelector('.library-row-menu:popover-open');
  if(menu)positionSermonRowMenu(menu);
}
document.addEventListener('scroll',repositionOpenSermonMenu,true);
window.addEventListener('resize',repositionOpenSermonMenu);

function showSermonLibrary(){closeDiagramTools();saveSermon();renderSermonLibrary();document.querySelector('#sermon-library-screen').hidden=false;document.body.classList.add('sermon-library-open')}
function openSermon(record) {
  selectSermon(record);
  $('sermon-library-screen').hidden=true;
  document.body.classList.remove('sermon-library-open');
  ensurePulpitRecordFields();
  const stagePanes=dockPanes.filter(pane=>pane.root);
  const activeStage=stagePanes.find(pane=>pane.element.classList.contains('dock-pane-focused'))
    ||stagePanes.find(pane=>pane.root===stageRoot);
  for(const pane of stagePanes)if(pane!==activeStage)renderStage(pane.stage,pane.root);
  if(activeStage)renderStage(activeStage.stage,activeStage.root);
  syncDiagramViewport();
}
function createSermon() {
  const title=prompt('Nome do novo serm\u00e3o','Novo serm\u00e3o');
  if(title===null)return;
  const name=title.trim().slice(0,100)||'Serm\u00e3o sem t\u00edtulo';
  const record={id:globalThis.crypto?.randomUUID?.()||String(Date.now()),title:name,
    updatedAt:new Date().toISOString(),data:{sermonTitle:name}};
  sermonLibrary.unshift(record);
  localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary));
  openSermon(record);
}

const sermonStructureProfilesKey='canvas-biblico-sermon-structure-profiles-v1';let sermonStructureProfiles=null,selectedStructureProfileId='';function getStructureProfiles(){if(sermonStructureProfiles)return sermonStructureProfiles;try{const saved=JSON.parse(localStorage.getItem(sermonStructureProfilesKey)||'null');if(saved&&Array.isArray(saved.profiles)&&saved.profiles.length){sermonStructureProfiles=saved;return saved}}catch{}const profile={id:'principal',name:'Estrutura principal',structure:JSON.parse(JSON.stringify(sermonOutlineSource))};sermonStructureProfiles={activeId:profile.id,profiles:[profile]};return sermonStructureProfiles}function persistStructureProfiles(){try{localStorage.setItem(sermonStructureProfilesKey,JSON.stringify(sermonStructureProfiles))}catch{}}function structureProfilesMarkup(){const state=getStructureProfiles();if(!selectedStructureProfileId)selectedStructureProfileId=state.activeId||state.profiles[0]?.id;return '<div class="structure-profile-toolbar"><label>Perfil de estrutura<select id="structure-profile-select">'+state.profiles.map(profile=>'<option value="'+escapeHtml(profile.id)+'" '+(profile.id===selectedStructureProfileId?'selected':'')+'>'+escapeHtml(profile.name)+'</option>').join('')+'</select></label><div class="structure-profile-actions"><button type="button" data-profile-action="new">Novo perfil</button><button type="button" data-profile-action="duplicate">Duplicar perfil</button><button type="button" data-profile-action="rename">Renomear</button><button type="button" class="structure-danger" data-profile-action="delete" '+(state.profiles.length<=1?'disabled':'')+'>Excluir</button></div></div>'}function bindStructureProfiles(host){const state=getStructureProfiles(),select=host.querySelector('#structure-profile-select');select.onchange=()=>{const profile=state.profiles.find(item=>item.id===select.value);if(!profile)return;selectedStructureProfileId=profile.id;state.activeId=profile.id;structureDraft=JSON.parse(JSON.stringify(profile.structure));persistStructureProfiles();structureSelection={stage:0,group:0};renderStructureEditor()};host.querySelectorAll('[data-profile-action]').forEach(button=>button.onclick=()=>{const action=button.dataset.profileAction,active=state.profiles.find(item=>item.id===selectedStructureProfileId);if(action==='new'||action==='duplicate'){const defaultName=action==='new'?'Nova estrutura':(active?.name||'Estrutura')+' ? c?pia',name=prompt(action==='new'?'Nome do novo perfil':'Nome do perfil duplicado',defaultName);if(name===null)return;const profile={id:globalThis.crypto?.randomUUID?.()||String(Date.now()),name:name.trim()||defaultName,structure:JSON.parse(JSON.stringify(action==='new'?bundledSermonOutline:structureDraft))};state.profiles.push(profile);state.activeId=profile.id;selectedStructureProfileId=profile.id;structureDraft=JSON.parse(JSON.stringify(profile.structure));structureSelection={stage:0,group:0};persistStructureProfiles();renderStructureEditor()}else if(action==='rename'&&active){const name=prompt('Nome do perfil',active.name);if(name===null)return;active.name=name.trim()||active.name;persistStructureProfiles();renderStructureEditor()}else if(action==='delete'&&active&&state.profiles.length>1){if(!confirm('Excluir o perfil ?'+active.name+'??'))return;state.profiles=state.profiles.filter(item=>item!==active);state.activeId=state.profiles[0].id;selectedStructureProfileId=state.activeId;structureDraft=JSON.parse(JSON.stringify(state.profiles[0].structure));structureSelection={stage:0,group:0};persistStructureProfiles();renderStructureEditor()}})}
let structureSelection={stage:0,group:0},structureDraft=null;
function renderStructureEditor() {
  const host=document.querySelector('#structure-editor-app');
  renderStructureLayout(host,structureDraft,structureSelection,renderStructureEditor,structureProfilesMarkup());
  bindStructureProfiles(host);
}
function openStructureManager(){const dialog=document.querySelector('#structure-manager-dialog');structureDraft=JSON.parse(JSON.stringify(sermonOutlineSource));structureSelection={stage:0,group:0};renderStructureEditor();dialog.showModal()}
document.body.insertAdjacentHTML('beforeend','<section id="sermon-library-screen" class="sermon-library-screen" aria-labelledby="sermon-library-title"><div class="sermon-library-shell"><header class="library-header"><a class="library-brand" href="#"><span class="library-brand-mark" aria-hidden="true">✦</span> Canvas Bíblico</a><div class="library-header-actions"><button type="button" id="manage-sermon-structure" class="quiet-button">Gerenciar estrutura</button><button type="button" id="create-sermon" class="primary">＋ Novo sermão</button></div></header><main class="sermon-library-main"><h1 id="sermon-library-title">Biblioteca de sermões</h1><div id="sermon-library-list" class="sermon-library-list"></div><footer class="library-footer"><span>Seus sermões ficam salvos neste navegador.</span><button type="button" id="library-structure-link">Etapas, itens e dependências</button></footer></main></div></section><dialog id="structure-manager-dialog" class="structure-manager-dialog"><form method="dialog" class="structure-manager-form"><header><div><span class="library-eyebrow">CONFIGURAÇÃO DO MÉTODO</span><h2>Gerenciar etapas e itens</h2><p>Selecione uma etapa e seção para editar os campos, suas opções e as respostas relacionadas.</p></div><button type="button" class="dialog-close" aria-label="Fechar">×</button></header><div id="structure-editor-app" class="structure-editor-app"></div><div class="structure-editor-error" role="alert" hidden></div><footer><button type="button" class="quiet-button" id="cancel-structure-edit">Cancelar</button><button type="button" class="primary" id="save-structure-edit">Validar e salvar alterações</button></footer></form></dialog>');
document.querySelector('.library-brand').onclick=event=>{event.preventDefault();showSermonLibrary()};document.querySelector('#create-sermon').onclick=createSermon;document.querySelector('#manage-sermon-structure').onclick=openStructureManager;document.querySelector('#library-structure-link').onclick=openStructureManager;document.querySelector('#structure-manager-dialog form').onsubmit=event=>event.preventDefault();
for(const button of document.querySelectorAll('#structure-manager-dialog .dialog-close, #cancel-structure-edit'))button.onclick=()=>document.querySelector('#structure-manager-dialog').close();document.querySelector('#save-structure-edit').onclick=()=>{const dialog=document.querySelector('#structure-manager-dialog'),error=dialog.querySelector('.structure-editor-error');try{validateSermonStructure(structureDraft);localStorage.setItem('canvas-biblico-sermon-structure-v1',JSON.stringify(structureDraft));const profiles=getStructureProfiles(),activeProfile=profiles.profiles.find(item=>item.id===selectedStructureProfileId);if(activeProfile)activeProfile.structure=JSON.parse(JSON.stringify(structureDraft));profiles.activeId=selectedStructureProfileId;persistStructureProfiles();error.hidden=true;dialog.close();location.reload()}catch(problem){error.textContent=problem.message;error.hidden=false}};document.querySelector('.brand')?.addEventListener('click',event=>{event.preventDefault();showSermonLibrary()});document.body.classList.add('sermon-library-open');
const OPEN_BIBLE_API='https://abibliadigital.api.br/api';
const LICENSED_BIBLE_API='https://biblelexicon.com.br/api/v1';
const verseNumberColor='#b77935';
let activeVerses=[],apiBooks=[],licensedKey='',selectedRange=null;
const translationSelect=$('translation'),bookSelect=$('book'),chapterInput=$('chapter'),passageRoot=$('passage-text');
const publicVersionLabels={nvi:'NVI - Nova Vers\u00e3o Internacional',nvt:'NVT - Nova Vers\u00e3o Transformadora',ntlh:'NTLH - Nova Tradu\u00e7\u00e3o na Linguagem de Hoje',acf:'ACF - Almeida Corrigida Fiel',aa:'AA - Almeida Atualizada',as21:'AS21 - Almeida S\u00e9culo 21',blivre:'B\u00edblia Livre',alm1911:'Almeida 1911',ol:'O Livro',mens:'A Mensagem'};
const licensedVersionLabels={naa:'NAA - Nova Almeida Atualizada',ara:'ARA - Almeida Revista e Atualizada'};
function normalizeRef(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');}
function inferSermonGenre(book,verses=[]){const id=normalizeRef(book),personal=new Set(['1tm','2tm','tt','fm','2jo','3jo']),epistles=new Set(['rm','1co','2co','gl','ef','fp','cl','1ts','2ts','hb','tg','1pe','2pe','1jo','jd']),law=new Set(['gn','ex','lv','nm','dt']),wisdom=new Set(['job','sl','pv','ec','ct']),prophets=new Set(['is','jr','lm','ez','dn','os','jl','am','ob','jn','mq','na','hc','sf','ag','zc','ml']);if(personal.has(id))return 'cp';if(epistles.has(id))return 'ep';if(law.has(id))return 'lei';if(wisdom.has(id))return 'poe';if(prophets.has(id))return 'pro';if(/par[aá]bol/.test(verses.map(item=>item.text).join(' ').toLowerCase()))return 'par';return 'nar';}
function restoreBoardWorkspace(){const board=$('production-workspace');board.hidden=false;$('viewport').hidden=false;}
function showInlineBoard(){restoreBoardWorkspace();syncDiagramViewport();}
function setMode(mode){restoreBoardWorkspace();document.body.classList.remove('canvas-mode','reader-view');document.body.classList.add('workflow-view');$('workflow-layout').hidden=false;$('ppt').hidden=true;$('workspace-title').textContent=$('document-title').value.trim()||'Estudo bíblico';if(mode==='canvas')$('production-workspace').scrollIntoView({block:'nearest'});syncDiagramViewport();}
$('document-title').oninput=()=>{$('workspace-title').textContent=$('document-title').value.trim()||'Estudo bíblico';persist();};
$('workspace-title').addEventListener('click',()=>{const current=$('document-title').value.trim()||'Estudo b\u00edblico',next=prompt('Nome do estudo',current);if(next===null)return;$('document-title').value=next.trim().slice(0,80)||'Estudo b\u00edblico';$('workspace-title').textContent=$('document-title').value;persist()});$('workspace-title').title='Clique para editar o nome do estudo';
document.querySelectorAll('[data-workspace-layout]').forEach(button=>button.onclick=()=>{const layout=$('workflow-layout'),value=button.dataset.workspaceLayout;layout.classList.remove('layout-rows','layout-reader','layout-sermon');if(value!=='columns')layout.classList.add('layout-'+value);document.querySelectorAll('[data-workspace-layout]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));});
async function getJson(url,options){const response=await fetch(url,options);let data;try{data=await response.json();}catch{data={};}if(!response.ok){const error=new Error(data.error||`HTTP ${response.status}`);error.status=response.status;throw error;}return data;}
function setLicensedOptions(enabled){for(const [code,label] of Object.entries(licensedVersionLabels)){let option=[...translationSelect.options].find(item=>item.value===code);if(!option){option=document.createElement('option');option.value=code;translationSelect.append(option);}option.disabled=false;option.textContent=label;}const picker=$('picker-translation');if(picker){picker.replaceChildren(...[...translationSelect.options].map(option=>option.cloneNode(true)));picker.value=translationSelect.value;}}
function displayBookName(name){return String(name||'').replace(/^(\d+)\s*[\u00ba\u00aa\u00b0]\s*/u,'$1 ')}
async function loadBooks(){try{const data=await getJson(`${OPEN_BIBLE_API}/books`);apiBooks=Array.isArray(data)?data.map(book=>({...book,name:displayBookName(book.name)})):[];passageTabs=passageTabs.map(tab=>{const book=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===tab.book);return book?{...tab,label:`${book.name} ${tab.chapter}`} : tab});bookSelect.replaceChildren(...apiBooks.map(book=>{const opt=document.createElement('option');opt.value=book.abbrev?.pt||book.abbrev||book.id;opt.textContent=book.name;return opt;}));renderPassagePicker();renderReferenceOptions();const initial=passageTabs[0];if(initial){translationSelect.value=initial.version;bookSelect.value=initial.book;chapterInput.value=initial.chapter;currentPassageId=initial.id;}else{const john=findApiBook('Jo');if(john)bookSelect.value=john.abbrev?.pt||'jo';const version=translationSelect.value||'nvi',book=bookSelect.value||'jo',chapter=Number(chapterInput.value)||3;const id=passageId(version,book,chapter);const row=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===book);passageTabs.push({id,book,chapter,version,label:`${row?.name||book} ${chapter}`});currentPassageId=id;}renderPassageTabs();await loadPassage();}catch(error){passageRoot.innerHTML='<p class="reader-error">N\u00e3o foi poss\u00edvel carregar os livros. Verifique a conex\u00e3o.</p>';report('Falha ao carregar os livros.');}}
function strictRef(value){return String(value||'').toLocaleLowerCase('pt-BR').replace(/[\s.,'\u2019-]/g,'')}
function findApiBook(query){const strict=strictRef(query),loose=normalizeRef(query),exact=bibleReferenceBooks.find(row=>[row.id,row.name,...row.altNames].some(alias=>strictRef(alias)===strict));const books=apiBooks.map(book=>({book,canonical:bibleReferenceBooks.find(row=>normalizeRef(row.name)===normalizeRef(book.name))}));const values=entry=>[entry.book.name,entry.book.abbrev?.pt,typeof entry.book.abbrev==='string'?entry.book.abbrev:'',entry.canonical?.id,...(entry.canonical?.altNames||[])].filter(Boolean);let match=books.find(entry=>values(entry).some(value=>strictRef(value)===strict));if(!match&&exact)match=books.find(entry=>normalizeRef(entry.book.name)===normalizeRef(exact.name));if(!match)match=books.find(entry=>values(entry).some(value=>normalizeRef(value)===loose));if(!match)match=books.find(entry=>normalizeRef(entry.book.name).startsWith(loose));return match?.book||null}
function parseReference(raw){const query=String(raw||'').trim();const match=query.match(/^([1-3]\s*)?([\p{L}][\p{L}\s.'\-\u2019]*?)\s*(\d+)(?:\s*[:. ]\s*(\d+)(?:\s*-\s*(?:(\d+)\s*[:.]\s*)?(\d+))?)?$/iu);if(!match)return null;const bookName=`${match[1]||''}${match[2]}`.trim(),book=findApiBook(bookName),chapter=Number(match[3]);if(!book)return null;return {book,chapter,start:match[4]?Number(match[4]):null,endChapter:match[6]?Number(match[5]):chapter,end:match[6]?Number(match[6]):(match[5]?Number(match[5]):(match[4]?Number(match[4]):null))}}
function bookShortName(book){const row=bibleReferenceBooks.find(entry=>normalizeRef(entry.name)===normalizeRef(book?.name));return row?.id||book?.abbrev?.pt||book?.abbrev||book?.name||''}
function renderPassagePicker(){const booksRoot=$('passage-picker-books'),chaptersRoot=$('passage-picker-chapters'),search=$('passage-picker-search');if(!booksRoot)return;booksRoot.replaceChildren();chaptersRoot.replaceChildren();$('picker-breadcrumb').textContent='Todos os livros';const grid=document.createElement('div');grid.className='picker-book-grid';for(const entry of bibleReferenceBooks){const button=document.createElement('button');button.type='button';button.className='picker-book';button.dataset.category=entry.cat;button.dataset.bookName=entry.name;button.dataset.bookId=entry.id;button.dataset.aliases=(entry.altNames||[]).join(' ');button.innerHTML=`<span>${escapeHtml(entry.id)}</span><span>${escapeHtml(entry.name)}</span>`;button.onclick=()=>showPickerChapters(entry);grid.append(button)}booksRoot.append(grid);search.oninput=()=>{const parsed=parseReference(search.value),wanted=parsed&&bibleReferenceBooks.find(row=>normalizeRef(row.name)===normalizeRef(parsed.book.name)),q=normalizeRef(search.value);for(const button of grid.querySelectorAll('.picker-book'))button.hidden=wanted?button.dataset.bookId!==wanted.id:!!q&&!normalizeRef(button.dataset.bookName+button.dataset.bookId+button.dataset.aliases).includes(q)}}
function showPickerChapters(entry){const book=apiBooks.find(item=>normalizeRef(item.name)===normalizeRef(entry.name));if(!book)return report('Livro não disponível na API.');$('picker-breadcrumb').innerHTML=`<button id="picker-back" type="button">&larr; Todos os livros</button><span>${escapeHtml(entry.name)} &middot; selecione o cap&#237;tulo</span>`;$('picker-back').onclick=()=>{$('passage-picker-books').hidden=false;$('passage-picker-chapters').hidden=true;$('picker-breadcrumb').textContent='Todos os livros'};$('passage-picker-books').hidden=true;const root=$('passage-picker-chapters');root.hidden=false;root.replaceChildren();for(let chapter=1;chapter<=entry.chapters;chapter++){const button=document.createElement('button');button.type='button';button.textContent=chapter;button.onclick=()=>{$('reference-input').value=`${entry.id} ${chapter}`;$('passage-picker-dialog').close();openPassageReference($('reference-input').value)};root.append(button)}}
function showPassagePicker(){const dialog=$('passage-picker-dialog');const picker=$('picker-translation');if(picker){picker.replaceChildren(...[...translationSelect.options].map(option=>option.cloneNode(true)));picker.value=translationSelect.value;}$('passage-picker-books').hidden=false;$('passage-picker-chapters').hidden=true;$('passage-picker-search').value='';renderPassagePicker();dialog.showModal();$('passage-picker-search').focus()}
function renderReferenceOptions(){const list=$('bible-reference-options');list.replaceChildren();for(const entry of bibleReferenceBooks){const option=document.createElement('option');option.value=`${entry.id} 1`;option.label=entry.name;list.append(option)}}
function readableReference(book,chapter,start,end,endChapter=chapter){const title=`${book} ${chapter}`;if(!start)return title;if(endChapter!==chapter)return `${title}:${start}-${endChapter}:${end}`;if(start===end)return `${title}:${start}`;return `${title}:${start}-${end}`;}
const passageTabsRoot=$('passage-tabs'),passageStateKey='canvas-biblico-passages-v1';let passageTabs=[];try{passageTabs=JSON.parse(localStorage.getItem(passageStateKey)||'[]')}catch{}let currentPassageId='';let passageCache={};renderSermonLibrary();try{passageCache=JSON.parse(localStorage.getItem('canvas-biblico-scripture-notes-v1')||'{}')}catch{}
function passageId(version,book,chapter){return `${version}:${book}:${chapter}`}
function persistPassageData(){try{localStorage.setItem(passageStateKey,JSON.stringify(passageTabs));localStorage.setItem('canvas-biblico-scripture-notes-v1',JSON.stringify(passageCache))}catch{}}
function currentPassageData(){const id=passageId(translationSelect.value,bookSelect.value,Number(chapterInput.value));currentPassageId=id;return passageCache[id]||(passageCache[id]={breaks:[],marks:{},notes:{},selected:[]})}
function paragraphStarts(book,chapter,rows){const custom=new Set(currentPassageData().breaks||[]);if(book==='jo'&&chapter===1)return new Set([1,3,6,9,14,19,29,35,43,...custom]);if(book==='mt'&&chapter===1)return new Set([1,18,...custom]);return new Set([...(rows.length?[rows[0].number]:[]),...rows.filter(v=>(v.number-1)%5===0).map(v=>v.number),...custom])}
function renderPassageTabs(){window._passageTabs=passageTabs;if(!passageTabsRoot)return;passageTabsRoot.querySelectorAll('.passage-tab').forEach(tab=>tab.remove());for(const entry of passageTabs){const bookName=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===entry.book)?.name||entry.bookLabel||entry.label.replace(/\s+\d+$/,'');const label=`${bookName} ${entry.chapter}`;const button=document.createElement('button');button.type='button';button.className=`passage-tab ${entry.id===currentPassageId?'active':''}`;button.setAttribute('role','tab');button.setAttribute('aria-selected',String(entry.id===currentPassageId));button.innerHTML=`<span>${escapeHtml(label)}</span><span class="remove-passage-tab" role="button" aria-label="Fechar ${escapeHtml(label)}" title="Fechar passagem">\u00D7</span>`;button.onclick=event=>{if(event.target.closest('.remove-passage-tab')){event.preventDefault();event.stopPropagation();if(!window.confirm(`Fechar a passagem ${entry.label}?`))return;if(passageTabs.length===1){passageTabs=[];currentPassageId='';passageRoot.innerHTML='<p class="reader-placeholder">Adicione uma passagem para começar.</p>';renderPassageTabs();persistPassageData();return}passageTabs=passageTabs.filter(item=>item.id!==entry.id);if(currentPassageId===entry.id){const next=passageTabs[0];translationSelect.value=next.version;bookSelect.value=next.book;chapterInput.value=next.chapter;selectedRange=next.range||null;currentPassageId=next.id;loadPassage()}renderPassageTabs();persistPassageData();return}if(entry.id===currentPassageId)return;translationSelect.value=entry.version;bookSelect.value=entry.book;chapterInput.value=entry.chapter;selectedRange=entry.range||null;currentPassageId=entry.id;loadPassage();renderPassageTabs()};passageTabsRoot.insertBefore(button,$('add-passage-tab'))}if(stageRoot&&document.querySelector('.sermon-step.active[data-stage]'))renderStage(currentStage,stageRoot)}
function openPassageReference(raw){const parsed=parseReference(raw);if(!parsed){const match=String(raw||'').trim();const book=findApiBook(match);if(book){const row=bibleReferenceBooks.find(item=>normalizeRef(item.name)===normalizeRef(book.name));if(row){$('passage-picker-dialog').showModal();$('passage-picker-books').hidden=true;showPickerChapters(row);return;}}return report('Use uma refer\u00eancia como Jo 1:1-2.');}const {book,chapter,start,end,endChapter}=parsed;const bookId=book.abbrev?.pt||book.abbrev;const version=translationSelect.value,id=passageId(version,bookId,chapter);bookSelect.value=bookId;chapterInput.value=chapter;selectedRange=start?{book:bookId,chapter,start,end:end||start,endChapter:endChapter||chapter}:null;const row=bibleReferenceBooks.find(item=>normalizeRef(item.name)===normalizeRef(book.name));const label=`${book.name} ${chapter}`;const tab=passageTabs.find(item=>item.id===id);if(!tab)passageTabs.push({id,book:bookId,chapter,version,range:selectedRange,label});else Object.assign(tab,{book:bookId,chapter,version,range:selectedRange,label});currentPassageId=id;persistPassageData();renderPassageTabs();loadPassage()}
function verseTextLength(root){const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(node){return node.parentElement?.closest('.verse-number,.footnote-anchor,.inline-footnote-ref,.inline-footnote-popover')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT}});let length=0;while(walker.nextNode())length+=walker.currentNode.nodeValue.length;return length}
function verseTextOffset(root,container,offset){if(container.nodeType===Node.TEXT_NODE){const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(node){return node.parentElement?.closest('.verse-number,.inline-footnote-ref,.inline-footnote-popover')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT}});let total=0;while(walker.nextNode()){if(walker.currentNode===container)return Math.min(total+offset,verseTextLength(root));total+=walker.currentNode.nodeValue.length}return total}try{const range=document.createRange();range.setStartAfter(root.querySelector('.verse-number'));range.setEnd(container,offset);return Math.min(range.toString().length,verseTextLength(root))}catch{return 0}}
function selectedVerseRanges(){const state=currentPassageData(),selection=document.getSelection(),nativeSelection=!!(selection&&!selection.isCollapsed&&selection.rangeCount&&passageRoot.contains(selection.getRangeAt(0).commonAncestorContainer)),ranges=[];if(!nativeSelection)for(const value of state.selected||[]){const verse=passageRoot.querySelector(`.verse-text[data-verse="${Number(value)}"]`);if(verse)ranges.push({number:Number(value),start:0,end:verseTextLength(verse)})}if(nativeSelection){const range=selection.getRangeAt(0);for(const verse of passageRoot.querySelectorAll('.verse-text'))try{if(!range.intersectsNode(verse))continue;const textLength=verseTextLength(verse),startsInside=verse===range.startContainer||verse.contains(range.startContainer),endsInside=verse===range.endContainer||verse.contains(range.endContainer);const start=startsInside?verseTextOffset(verse,range.startContainer,range.startOffset):0,end=endsInside?verseTextOffset(verse,range.endContainer,range.endOffset):textLength;if(end>start)ranges.push({number:Number(verse.dataset.verse),start,end})}catch{}}const merged=new Map();for(const range of ranges){const old=merged.get(range.number);merged.set(range.number,old?{number:range.number,start:Math.min(old.start,range.start),end:Math.max(old.end,range.end)}:range)}return [...merged.values()].sort((a,b)=>a.number-b.number)}
function retainVerseSelection(state,ranges){state.selected=[...new Set([...(state.selected||[]),...ranges.map(range=>Number(range.number))])]}
function selectedVerseNumbers(){return selectedVerseRanges().map(range=>range.number)}
function legacyMarkSegments(value,length){if(Array.isArray(value))return value;if(value&&typeof value==='object'){if(Array.isArray(value.segments))return value.segments;if(value.color||value.underline)return [{start:0,end:length,...value}]}return []}
function verseNotes(value,length){if(Array.isArray(value))return value;if(typeof value==='string'&&value)return [{start:0,end:length,text:value}];if(value&&typeof value==='object'&&value.text)return [{start:value.start||0,end:value.end??length,text:value.text}];return []}
function renderScriptureVerses(book,chapter){const state=currentPassageData(),starts=paragraphStarts(book,chapter,activeVerses);passageRoot.replaceChildren();let paragraph=null;for(const verse of activeVerses){if(starts.has(Number(verse.number))||!paragraph){paragraph=document.createElement('p');paragraph.className='bible-paragraph';passageRoot.append(paragraph)}const key=String(verse.number),text=String(verse.text),textLength=text.length,span=document.createElement('span');span.className='verse-text';span.dataset.verse=verse.number;if((state.selected||[]).includes(Number(verse.number)))span.classList.add('is-selected');const num=document.createElement('span');num.className='verse-number';num.textContent=verse.number;num.setAttribute('aria-label',`Vers\u00edculo ${verse.number}`);num.title=`Selecionar vers\u00edculo ${verse.number}`;num.tabIndex=0;num.onclick=event=>{event.stopPropagation();const selected=new Set(state.selected||[]);selected.has(Number(verse.number))?selected.delete(Number(verse.number)):selected.add(Number(verse.number));state.selected=[...selected];persistPassageData();renderScriptureVerses(book,chapter)};num.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();num.click()}};span.append(num);const marks=legacyMarkSegments(state.marks[key],textLength),notes=verseNotes(state.notes[key],textLength).filter(note=>note.text);const points=new Set([0,textLength]);for(const item of [...marks,...notes]){points.add(Math.max(0,Math.min(textLength,Number(item.start)||0)));points.add(Math.max(0,Math.min(textLength,Number(item.end??textLength)||0)))}const ordered=[...points].sort((a,b)=>a-b);for(let index=0;index<ordered.length-1;index++){const start=ordered[index],end=ordered[index+1];if(end<=start)continue;const mark=marks.filter(item=>Number(item.start)<=start&&Number(item.end??textLength)>=end).at(-1);const value=text.slice(start,end);if(mark&&(mark.color||mark.backgroundColor||mark.fontColor||mark.borderColor||mark.underline||mark.underlineColor||mark.bold||mark.italic)){const marked=document.createElement('span');marked.className='verse-mark';marked.textContent=value;const background=mark.backgroundColor||mark.color;if(background)marked.style.backgroundColor=themedHighlight(background);if(mark.fontColor)marked.style.color=mark.fontColor;if(mark.bold)marked.style.fontWeight='700';if(mark.italic)marked.style.fontStyle='italic';if(mark.borderColor){const width=Math.max(1,Number(mark.borderWidth)||2),style=mark.borderStyle||'solid';if(mark.borderPosition==='left')marked.style.borderLeft=width+'px '+style+' '+mark.borderColor;else if(mark.borderPosition==='all')marked.style.border=width+'px '+style+' '+mark.borderColor;else marked.style.borderBottom=width+'px '+style+' '+mark.borderColor}if(mark.bgStyle==='rounded')marked.style.borderRadius='3px';if(mark.underline||mark.underlineColor){marked.style.textDecorationLine='underline';marked.style.textDecorationStyle=mark.underlineStyle||'solid';if(mark.underlineColor)marked.style.textDecorationColor=mark.underlineColor}span.append(marked)}else span.append(document.createTextNode(value));for(const [noteIndex,note] of notes.entries())if(Number(note.end)===end){const anchor=document.createElement('span');anchor.className='footnote-anchor';const ref=document.createElement('button');ref.type='button';ref.className='inline-footnote-ref';ref.dataset.noteNumber=String(noteIndex+1);ref.setAttribute('aria-label',`Abrir nota ${noteIndex+1} do vers\u00edculo ${verse.number}`);ref.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3.5h10v7H7l-3.5 2v-9Z"/></svg>';const pop=document.createElement('span');pop.className='inline-footnote-popover';pop.textContent=note.text;ref.onclick=event=>{event.stopPropagation();anchor.classList.toggle('open')};anchor.append(ref,pop);span.append(anchor)}}paragraph.append(span,document.createTextNode(' '))}}
let passageLoadSerial=0;async function loadPassage(replaceActive=false){const sermonAtRequest=sermonData,request=++passageLoadSerial,version=translationSelect.value,book=bookSelect.value,chapter=Math.max(1,Number(chapterInput.value)||1);chapterInput.value=chapter;const chapterBook=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===book),previousButton=$('chapter-prev'),nextButton=$('chapter-next');if(previousButton)previousButton.disabled=chapter<=1;if(nextButton)nextButton.disabled=!!chapterBook?.chapters&&chapter>=chapterBook.chapters;const id=passageId(version,book,chapter),activeTab=passageTabs.find(tab=>tab.id===currentPassageId),existingTab=passageTabs.find(tab=>tab.id===id);if(replaceActive&&activeTab&&activeTab.id!==id){if(existingTab&&existingTab!==activeTab)passageTabs=passageTabs.filter(tab=>tab!==existingTab);activeTab.id=id;activeTab.version=version;activeTab.book=book;activeTab.chapter=chapter;currentPassageId=id;}else currentPassageId=id;const currentTab=passageTabs.find(tab=>tab.id===id),shortBook=bookShortName(apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===book)||{name:book}),tabLabel=selectedRange?.book===book?readableReference(shortBook,selectedRange.chapter,selectedRange.start,selectedRange.end,selectedRange.endChapter||selectedRange.chapter):`${shortBook} ${chapter}`;if(!currentTab)passageTabs.push({id,book,chapter,version,range:selectedRange,label:tabLabel});else Object.assign(currentTab,{book,chapter,version,range:selectedRange,label:tabLabel});renderPassageTabs();persistPassageData();if(['naa','ara'].includes(version)&&!licensedKey){passageRoot.innerHTML='<p class="reader-error">Essa tradução exige uma chave pessoal da API BibleLexicon.</p>';report('NAA e ARA precisam de chave pessoal da API.');return;}passageRoot.innerHTML='';passageRoot.setAttribute('aria-busy','true');try{let data;if(['naa','ara'].includes(version)){const code=version==='ara'?'ra':'naa';data=await getJson(`${LICENSED_BIBLE_API}/bibles/${code}/${encodeURIComponent(book)}/${chapter}`,{headers:{'X-API-Key':licensedKey}});}else data=await getJson(`${OPEN_BIBLE_API}/verses/${version}/${encodeURIComponent(book)}/${chapter}`);if(request!==passageLoadSerial)return;passageRoot.removeAttribute('aria-busy');activeVerses=(data.verses||[]).map(item=>({number:Number(item.number??item.verse),text:item.text||''})).filter(item=>item.text);if(!activeVerses.length)throw Error('Conteúdo vazio');if(activeSermonId&&sermonAtRequest===sermonData&&!sermonData.form_genre){
  const reference=parseReference(sermonData.h_texto||sermonData.texto);
  if((reference?.book.abbrev?.pt||reference?.book.abbrev)===book&&reference.chapter===chapter){
    sermonData.form_genre=inferSermonGenre(book,activeVerses);
    saveSermon();
    for(const pane of dockPanes)if(pane.root?.querySelector('[data-sermon-field="form_genre"]'))renderStage(pane.stage,pane.root);
  }
}const bookName=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===book)?.name||book;$('reference-input').value=readableReference(bookShortName({name:bookName}),chapter,selectedRange?.start,selectedRange?.end,selectedRange?.endChapter||chapter);const selectedName=translationSelect.selectedOptions[0]?.textContent||version;$('passage-title').textContent=`${bookName} ${chapter}`;$('translation-badge').textContent=selectedName.replace(/ \(chave API necessaria\)$/,'');renderScriptureVerses(book,chapter);const sourceLink=$('api-credit-link');if(sourceLink){sourceLink.href=['naa','ara'].includes(version)?'https://biblelexicon.com.br/docs':'https://abibliadigital.api.br/';sourceLink.textContent=['naa','ara'].includes(version)?'BibleLexicon API':'ABibliaDigital API';}if(selectedRange&&selectedRange.book===book&&chapter>=selectedRange.chapter&&chapter<=(selectedRange.endChapter||selectedRange.chapter)){const state=currentPassageData(),from=chapter===selectedRange.chapter?selectedRange.start:1,to=chapter===(selectedRange.endChapter||selectedRange.chapter)?selectedRange.end:Infinity;state.selected=activeVerses.filter(v=>v.number>=from&&v.number<=to).map(v=>v.number);renderScriptureVerses(book,chapter);}report(`${activeVerses.length} versículos · ${$('translation-badge').textContent}`);}catch(error){if(request!==passageLoadSerial)return;passageRoot.removeAttribute('aria-busy');activeVerses=[];const message=error.status===401?'Chave da API inválida.':error.status===403?'Seu plano não inclui esta tradução.':error.status===429?'Limite da API atingido. Tente mais tarde.':'Não encontramos essa passagem. Confira livro e capítulo.';passageRoot.innerHTML=`<p class="reader-error">${message}</p>`;report(message);}}
function addVersesToBoard(verses,reference){if(!verses.length)return;const version=$('translation-badge')?.textContent||'';const paragraph=verses.map(verse=>`\uE000${verse.number}\uE001 ${verse.text}`).join(' ');if(window.openWorkspacePane)window.openWorkspacePane('diagram');if(original){original=false;$('original').setAttribute('aria-pressed','false');$('original').textContent='Texto original';}setMode('canvas');addTextToBoard(`${reference} - ${version}\n${paragraph}`,`${reference} adicionada ao diagrama.`);}
translationSelect.onchange=()=>{if(['naa','ara'].includes(translationSelect.value)&&!licensedKey){$('licensed-settings').hidden=false;$('licensed-settings').open=true;translationSelect.value=passageTabs.find(tab=>tab.id===currentPassageId)?.version||'nvi';$('licensed-settings').scrollIntoView({block:'nearest'});report('Esta versão requer uma chave pessoal. Ative o acesso abaixo para continuar.');return;}loadPassage(true)};$('load-passage').onclick=()=>loadPassage(true);$('chapter-prev').onclick=()=>{chapterInput.value=Math.max(1,(Number(chapterInput.value)||1)-1);if(!selectedRange||Number(chapterInput.value)<selectedRange.chapter)selectedRange=null;loadPassage(true);};$('chapter-next').onclick=()=>{chapterInput.value=(Number(chapterInput.value)||1)+1;if(!selectedRange||Number(chapterInput.value)>(selectedRange.endChapter||selectedRange.chapter))selectedRange=null;loadPassage(true);};chapterInput.onkeydown=event=>{if(event.key==='Enter')loadPassage(true);};
$('load-reference').onclick=()=>openPassageReference($('reference-input').value);$('reference-input').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();$('load-reference').click()}};$('passage-title').onclick=showPassagePicker;$('translation-badge').onclick=()=>{showPassagePicker();$('picker-translation').focus()};$('add-passage-tab').onclick=showPassagePicker;$('change-passage').onclick=showPassagePicker;$('close-passage-picker').onclick=()=>$('passage-picker-dialog').close();$('picker-search-submit').onclick=()=>{const query=$('passage-picker-search').value.trim();if(!query)return;const parsed=parseReference(query);if(parsed){$('reference-input').value=query;$('passage-picker-dialog').close();openPassageReference(query);return}const book=findApiBook(query),row=bibleReferenceBooks.find(item=>normalizeRef(item.name)===normalizeRef(book?.name));if(book&&row)showPickerChapters(row);else report('Livro ou refer\u00eancia n\u00e3o encontrados.');};$('picker-translation').onchange=()=>{translationSelect.value=$('picker-translation').value;translationSelect.dispatchEvent(new Event('change'))};$('passage-picker-search').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();$('picker-search-submit').click()}};
for(const button of document.querySelectorAll('.scripture-quick-tools button'))button.addEventListener('pointerdown',event=>event.preventDefault());
const bibleHighlightPresets=[{"id":"contraste-1","name":"Contraste","backgroundColor":null,"bgStyle":"solid","fontColor":null,"bold":false,"italic":false,"underline":true,"underlineColor":"#e58a5a","underlineStyle":"wavy","borderColor":null,"borderStyle":null,"description":"Distin\u00e7\u00e3o de ideias em oposi\u00e7\u00e3o (Luz \u00d7 Trevas \u00b7 Vida \u00d7 Morte \u00b7 Cristo \u00d7 Belial \u00b7 Esp\u00edrito \u00d7 Carne)","category":"Observa\u00e7\u00e3o - O que o texto diz?"},{"id":"mpm3qvcwqj9li","name":"Palavra-chave","backgroundColor":null,"bgStyle":"solid","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":"#5bb580","borderStyle":"solid","borderWidth":3,"description":"Revela o tema e o argumento central do autor","category":"Observa\u00e7\u00e3o - O que o texto diz?"},{"id":"mpm3su3vvcqml","name":"Aditivo","backgroundColor":null,"bgStyle":"solid","fontColor":"#5a9be5","bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"borderWidth":2,"borderPosition":"all","description":"Acumula ideias, expande o argumento (E \u00b7 Tamb\u00e9m \u00b7 Al\u00e9m disso \u00b7 Ainda \u00b7 Ademais \u00b7 Igualmente)","category":"Conectores l\u00f3gicos"},{"id":"mpm3ugiwm5gd2","name":"Adversativo","backgroundColor":null,"bgStyle":"solid","fontColor":"#e58a5a","bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"description":"Quebra ou restringe o que foi dito (Mas \u00b7 Por\u00e9m \u00b7 Contudo \u00b7 Todavia \u00b7 No entanto \u00b7 Embora)","category":"Conectores l\u00f3gicos"},{"id":"mpm3v75bbzwu5","name":"Causa/Raz\u00e3o","backgroundColor":null,"bgStyle":"solid","fontColor":"#a87bcc","bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"description":"Explica por que a declara\u00e7\u00e3o anterior \u00e9 verdadeira (Porque \u00b7 Pois \u00b7 Visto que \u00b7 J\u00e1 que \u00b7 Uma vez que \u00b7 Por isso)","category":"Conectores l\u00f3gicos"},{"id":"mpm3w4cwd18ut","name":"Compara\u00e7\u00e3o","backgroundColor":null,"bgStyle":"solid","fontColor":"#d97398","bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"description":"Ilumina algo pelo paralelo com outra coisa (Como \u00b7 Assim como \u00b7 Da mesma forma \u00b7 Semelhante a \u00b7 Tal qual)","category":"Conectores l\u00f3gicos"},{"id":"mpm3x02l1fb1l","name":"Condicional","backgroundColor":null,"bgStyle":"solid","fontColor":"#d4b85e","bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"description":"Estabelece a condi\u00e7\u00e3o para que algo seja verdadeiro (Se \u00b7 Caso \u00b7 A menos que \u00b7 Desde que \u00b7 Se\u2026 ent\u00e3o)","category":"Conectores l\u00f3gicos"},{"id":"mpm3xpfywanyf","name":"Finalidade","backgroundColor":null,"bgStyle":"solid","fontColor":"#5bb580","bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"description":"Revela a inten\u00e7\u00e3o ou meta da a\u00e7\u00e3o anterior (Para que \u00b7 A fim de que \u00b7 Com o prop\u00f3sito de \u00b7 Para \u00b7 Visando)","category":"Conectores l\u00f3gicos"},{"id":"mpm44j075cw9s","name":"Lista","backgroundColor":null,"bgStyle":"solid","fontColor":null,"bold":false,"italic":false,"underline":true,"underlineColor":"#a87bcc","underlineStyle":"dotted","borderColor":null,"borderStyle":null,"description":"Sequ\u00eancia que comp\u00f5e o argumento","category":"Observa\u00e7\u00e3o - O que o texto diz?"},{"id":"mpm456ib8fb3h","name":"Figura de linguagem","backgroundColor":null,"bgStyle":"solid","fontColor":null,"bold":false,"italic":false,"underline":true,"underlineColor":"#5bb580","underlineStyle":"dashed","borderColor":null,"borderStyle":null,"description":"Linguagem n\u00e3o-literal: met\u00e1fora, s\u00edmile, hip\u00e9rbole etc","category":"Observa\u00e7\u00e3o - O que o texto diz?"},{"id":"mpm46ciltpcu2","name":"Prop\u00f3sito autoral","backgroundColor":"#00bcd466","bgStyle":"realistic","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"description":"Vers\u00edculo-tese: a raz\u00e3o de a passagem ou livro existir","category":"Interpreta\u00e7\u00e3o - O que o texto significa?"},{"id":"mpm47k3gllwnd","name":"Doutrina","backgroundColor":"#ffc10766","bgStyle":"realistic","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"description":"Declara\u00e7\u00e3o que ensina algo sobre a natureza ou o agir de Deus","category":"Interpreta\u00e7\u00e3o - O que o texto significa?"},{"id":"mpm48pjzkoinu","name":"Refer\u00eancia cruzada/Cumprimento","backgroundColor":"#9c27b066","bgStyle":"realistic","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"description":"Passagem que ilumina ou cumpre outra","category":"Interpreta\u00e7\u00e3o - O que o texto significa?"},{"id":"mpm49htzhhaiy","name":"Dif\u00edcil/Pesquisar","backgroundColor":"#79554866","bgStyle":"realistic","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"description":"Texto obscuro ou com tens\u00e3o teol\u00f3gica","category":"Interpreta\u00e7\u00e3o - O que o texto significa?"},{"id":"mpm4aigx5t25c","name":"Mandamento","backgroundColor":"#e91e6333","bgStyle":"rounded","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":"#e91e63","borderStyle":"solid","borderWidth":3,"borderPosition":"left","description":"O que Deus ordena que se fa\u00e7a, creia ou evite","category":"Aplica\u00e7\u00e3o - Como o texto transforma?"},{"id":"mpm4b8sb8toig","name":"Promessa","backgroundColor":"#ff980033","bgStyle":"rounded","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":"#ff9800","borderStyle":"solid","borderWidth":3,"borderPosition":"left","description":"O que Deus assegura, condicional ou incondicionalmente","category":"Aplica\u00e7\u00e3o - Como o texto transforma?"},{"id":"mpm4c0wj0dr9x","name":"Advert\u00eancia/Julgamento","backgroundColor":"#ff525233","bgStyle":"rounded","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":"#ff5252","borderStyle":"solid","borderWidth":3,"borderPosition":"left","description":"Perigo espiritual ou consequ\u00eancia de desobedi\u00eancia","category":"Aplica\u00e7\u00e3o - Como o texto transforma?"},{"id":"mpm4csgpetusm","name":"Adora\u00e7\u00e3o","backgroundColor":"#b388ff33","bgStyle":"rounded","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":"#b388ff","borderStyle":"solid","borderWidth":3,"borderPosition":"left","description":"Argumento que aponta para a gl\u00f3ria de Deus","category":"Aplica\u00e7\u00e3o - Como o texto transforma?"},{"id":"mpmiib9lioo77","name":"Foco na Condi\u00e7\u00e3o Deca\u00edda","backgroundColor":"#e5393566","bgStyle":"realistic","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"description":"O problema humano que compartilhamos com o destinat\u00e1rio (n\u00e3o precisa ser necessariamente um pecado, mas algo que requer a gra\u00e7a da passagem)","category":"Interpreta\u00e7\u00e3o - O que o texto significa?"},{"id":"mpmilq29da3rr","name":"Gra\u00e7a/Resposta redentora","backgroundColor":"#4caf5066","bgStyle":"realistic","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"description":"A interven\u00e7\u00e3o de Deus sobre a condi\u00e7\u00e3o deca\u00edda","category":"Interpreta\u00e7\u00e3o - O que o texto significa?"},{"id":"mpmimz2kyfogi","name":"Alian\u00e7a/Fidelidade","backgroundColor":"#2196f366","bgStyle":"realistic","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"description":"Revela o compromisso de Deus que est\u00e1 ancorado no car\u00e1ter imut\u00e1vel de Deus e no fio redentor que une o AT ao NT","category":"Interpreta\u00e7\u00e3o - O que o texto significa?"},{"id":"mpmkvt6sfvt7k","name":"Paralelismo","backgroundColor":null,"bgStyle":"solid","fontColor":null,"bold":false,"italic":false,"underline":true,"underlineColor":"#5a9be5","underlineStyle":"wavy","borderColor":null,"borderStyle":null,"description":"Rela\u00e7\u00e3o de ideias em semelhan\u00e7a","category":"Observa\u00e7\u00e3o - O que o texto diz?"},{"id":"mpsb0jrro0jwt","name":"Atributo e a\u00e7\u00f5es de Deus","backgroundColor":"#00bcd466","bgStyle":"realistic","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"borderWidth":2,"borderPosition":"all","description":"","category":"Lectio divina"},{"id":"mpsb1hcses4iu","name":"Ang\u00fastia e fragilidade humana","backgroundColor":"#e5393566","bgStyle":"realistic","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"borderWidth":2,"borderPosition":"all","description":"","category":"Lectio divina"},{"id":"mpsb1j63o6r6s","name":"Promessa e declara\u00e7\u00e3o de confian\u00e7a","backgroundColor":"#4caf5066","bgStyle":"realistic","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"borderWidth":2,"borderPosition":"all","description":"","category":"Lectio divina"},{"id":"mpsb1kskac78y","name":"Pedido e intercess\u00e3o","backgroundColor":"#b388ff66","bgStyle":"realistic","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"borderWidth":2,"borderPosition":"all","description":"","category":"Lectio divina"},{"id":"mvcrpixbiif8v","name":"Negativo","backgroundColor":"#ff525233","bgStyle":"rounded","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":"#ff5252","borderStyle":"solid","borderWidth":3,"borderPosition":"left","description":"","category":"Apresenta\u00e7\u00e3o"},{"id":"mvcrpnp7zk0bo","name":"Positivo","backgroundColor":"#4caf5033","bgStyle":"rounded","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":"#4caf50","borderStyle":"solid","borderWidth":3,"borderPosition":"left","description":"","category":"Apresenta\u00e7\u00e3o"},{"id":"mvcrsshba23zu","name":"Positivo (lista)","backgroundColor":null,"bgStyle":"solid","fontColor":null,"bold":false,"italic":false,"underline":true,"underlineColor":"#4caf50","underlineStyle":"wavy","borderColor":null,"borderStyle":null,"borderWidth":2,"borderPosition":"all","description":"","category":"Apresenta\u00e7\u00e3o"},{"id":"mvcrtk0ehfmgz","name":"Negativo (lista)","backgroundColor":null,"bgStyle":"solid","fontColor":null,"bold":false,"italic":false,"underline":true,"underlineColor":"#ff5252","underlineStyle":"wavy","borderColor":null,"borderStyle":null,"borderWidth":2,"borderPosition":"all","description":"","category":"Apresenta\u00e7\u00e3o"},{"id":"mvcrxacjpgfw1","name":"Alternativo","backgroundColor":"#2196f333","bgStyle":"rounded","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":"#2196f3","borderStyle":"solid","borderWidth":3,"borderPosition":"left","description":"","category":"Apresenta\u00e7\u00e3o"},{"id":"mvcry96b8vgr4","name":"Alternativo (lista)","backgroundColor":null,"bgStyle":"rounded","fontColor":null,"bold":false,"italic":false,"underline":true,"underlineColor":"#2196f3","underlineStyle":"wavy","borderColor":null,"borderStyle":"solid","borderWidth":3,"borderPosition":"left","description":"","category":"Apresenta\u00e7\u00e3o"},{"id":"mwqwijanrpmag","name":"Alternativo (lista) (c\u00f3pia)","backgroundColor":null,"bgStyle":"rounded","fontColor":null,"bold":false,"italic":false,"underline":true,"underlineColor":"#7950f2","underlineStyle":"wavy","borderColor":null,"borderStyle":"solid","borderWidth":3,"borderPosition":"left","description":"","category":"Apresenta\u00e7\u00e3o"},{"id":"mwqwontgo50ui","name":"Realce personalizado","backgroundColor":null,"bgStyle":"solid","fontColor":null,"bold":true,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":null,"borderStyle":null,"borderWidth":2,"borderPosition":"all","description":"","category":"Outros"},{"id":"mwqx2tylcl2tv","name":"Alternativo (c\u00f3pia)","backgroundColor":"#ce93d833","bgStyle":"rounded","fontColor":null,"bold":false,"italic":false,"underline":false,"underlineColor":null,"underlineStyle":null,"borderColor":"#7a0bd0","borderStyle":"solid","borderWidth":3,"borderPosition":"left","description":"","category":"Apresenta\u00e7\u00e3o"},{"id":"mwsbj68ooiuo1","name":"Alternativo (lista) (c\u00f3pia) (c\u00f3pia)","backgroundColor":null,"bgStyle":"rounded","fontColor":null,"bold":false,"italic":false,"underline":true,"underlineColor":"#f59f00","underlineStyle":"wavy","borderColor":null,"borderStyle":"solid","borderWidth":3,"borderPosition":"left","description":"","category":"Apresenta\u00e7\u00e3o"}];
let activeQuickMark=null;for(const button of document.querySelectorAll('.quick-mark')){button.style.setProperty('--mark-color',button.dataset.markColor);button.onclick=()=>{if(activeQuickMark===button){const picker=$('custom-mark-color');picker.value=button.dataset.markColor;openColorPalette(picker,button);return}activeQuickMark=button;document.querySelectorAll('.quick-mark').forEach(mark=>mark.classList.toggle('active',mark===button));applyPassageMark(button.dataset.markColor)}}function applyPassageMark(color){const ranges=selectedVerseRanges();if(!ranges.length)return report('Selecione um trecho do texto primeiro.');const state=currentPassageData();retainVerseSelection(state,ranges);for(const range of ranges){const key=String(range.number),length=activeVerses.find(item=>item.number===range.number)?.text.length||range.end,segments=legacyMarkSegments(state.marks[key],length);segments.push({start:range.start,end:range.end,color});state.marks[key]=segments;}persistPassageData();renderScriptureVerses(bookSelect.value,Number(chapterInput.value));};
function applyPassagePreset(preset){const ranges=selectedVerseRanges();if(!ranges.length)return report('Selecione um trecho do texto primeiro.');const state=currentPassageData();retainVerseSelection(state,ranges);for(const range of ranges){const key=String(range.number),length=activeVerses.find(item=>item.number===range.number)?.text.length||range.end,segments=legacyMarkSegments(state.marks[key],length);segments.push({start:range.start,end:range.end,presetId:preset.id,presetName:preset.name,backgroundColor:preset.backgroundColor,fontColor:preset.fontColor,bold:preset.bold,italic:preset.italic,underline:preset.underline||!!preset.underlineColor,underlineColor:preset.underlineColor,underlineStyle:preset.underlineStyle,borderColor:preset.borderColor,borderStyle:preset.borderStyle,borderWidth:preset.borderWidth,borderPosition:preset.borderPosition,bgStyle:preset.bgStyle});state.marks[key]=segments;}persistPassageData();renderScriptureVerses(bookSelect.value,Number(chapterInput.value));}
function mountHighlightPresetMenu(){const group=document.querySelector('.toolbar-mark-group');if(!group||group.querySelector('.highlight-preset-control'))return;const host=document.createElement('div');host.className='highlight-preset-control';const toggle=document.createElement('button');toggle.type='button';toggle.className='highlight-preset-toggle';toggle.textContent='Presets';toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-label','Abrir presets de marca\u00e7\u00e3o');const menu=document.createElement('div');menu.className='highlight-preset-menu';menu.hidden=true;const categories=new Map();for(const preset of bibleHighlightPresets){if(!categories.has(preset.category))categories.set(preset.category,[]);categories.get(preset.category).push(preset)}for(const [category,presets] of categories){const heading=document.createElement('h3');heading.textContent=category;menu.append(heading);for(const preset of presets){const item=document.createElement('button');item.type='button';item.className='highlight-preset-option';item.title=preset.description||preset.name;const swatch=document.createElement('span');swatch.className='highlight-preset-swatch';swatch.style.backgroundColor=preset.backgroundColor||'transparent';swatch.style.borderColor=preset.borderColor||preset.underlineColor||preset.fontColor||'var(--border-strong)';if(preset.underlineColor)swatch.style.boxShadow='inset 0 -2px '+preset.underlineColor;const label=document.createElement('span');label.textContent=preset.name;item.append(swatch,label);item.onclick=()=>{applyPassagePreset(preset);menu.hidden=true;toggle.setAttribute('aria-expanded','false')};menu.append(item)}}toggle.onclick=()=>{menu.hidden=!menu.hidden;toggle.setAttribute('aria-expanded',String(!menu.hidden))};host.append(toggle,menu);group.append(host);document.addEventListener('click',event=>{if(!host.contains(event.target)){menu.hidden=true;toggle.setAttribute('aria-expanded','false')}})}
mountHighlightPresetMenu();
function persistScriptureEdits(){persistPassageData();renderScriptureVerses(bookSelect.value,Number(chapterInput.value));}
$('custom-mark-color').oninput=event=>{const button=activeQuickMark||document.querySelector('.quick-mark.active');if(!button)return;const color=event.target.value;button.dataset.markColor=color;button.style.setProperty('--mark-color',themedHighlight(color));button.setAttribute('aria-label','Real\u00e7ar trecho na cor selecionada');applyPassageMark(color)};$('erase-scripture-selection').onclick=()=>{const ranges=selectedVerseRanges();if(!ranges.length)return report('Selecione um trecho para apagar suas edi\u00e7\u00f5es.');if(!confirm('Excluir as marca\u00e7\u00f5es e notas do trecho selecionado?'))return;const state=currentPassageData();retainVerseSelection(state,ranges);for(const range of ranges){const key=String(range.number),length=activeVerses.find(item=>item.number===range.number)?.text.length||range.end;const segments=legacyMarkSegments(state.marks[key],length).flatMap(mark=>{if(Number(mark.end)<=range.start||Number(mark.start)>=range.end)return [mark];const parts=[];if(Number(mark.start)<range.start)parts.push({...mark,end:range.start});if(Number(mark.end)>range.end)parts.push({...mark,start:range.end});return parts});if(segments.length)state.marks[key]=segments;else delete state.marks[key];const notes=verseNotes(state.notes[key],length).filter(note=>Number(note.end)<=range.start||Number(note.start)>=range.end);if(notes.length)state.notes[key]=notes;else delete state.notes[key]}persistScriptureEdits()};$('clear-scripture-edits').onclick=()=>{if(!confirm('Apagar todas as marca\u00e7\u00f5es, notas e divis\u00f5es desta passagem?'))return;const state=currentPassageData();const ranges=selectedVerseRanges();retainVerseSelection(state,ranges);state.marks={};state.notes={};state.breaks=[];state.selected=[];persistScriptureEdits()};
$('underline-verse').onclick=()=>{const ranges=selectedVerseRanges();if(!ranges.length)return report('Selecione um trecho do texto primeiro.');const state=currentPassageData();retainVerseSelection(state,ranges);for(const range of ranges){const key=String(range.number),length=activeVerses.find(item=>item.number===range.number)?.text.length||range.end,segments=legacyMarkSegments(state.marks[key],length);segments.push({start:range.start,end:range.end,underline:true});state.marks[key]=segments;}persistPassageData();renderScriptureVerses(bookSelect.value,Number(chapterInput.value));};
let footnoteTargets=[];$('add-footnote').onclick=()=>{footnoteTargets=selectedVerseRanges();if(!footnoteTargets.length)return report('Selecione um trecho para vincular a nota.');$('footnote-editor').hidden=false;$('footnote-input').value='';$('footnote-input').focus()};$('cancel-footnote').onclick=()=>{$('footnote-editor').hidden=true;$('footnote-input').value=''};$('footnote-input').onkeydown=event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();$('save-footnote').click()}};$('save-footnote').onclick=()=>{const note=$('footnote-input').value.trim();if(!note)return report('Escreva o conte\u00fado da nota.');const state=currentPassageData();retainVerseSelection(state,footnoteTargets);for(const target of footnoteTargets){const key=String(target.number),length=activeVerses.find(item=>item.number===target.number)?.text.length||target.end,items=verseNotes(state.notes[key],length);items.push({start:target.start,end:target.end,text:note});state.notes[key]=items;}persistPassageData();$('footnote-editor').hidden=true;$('footnote-input').value='';renderScriptureVerses(bookSelect.value,Number(chapterInput.value))};passageRoot.addEventListener('copy',event=>{const selection=document.getSelection();if(!selection||selection.isCollapsed||!event.clipboardData)return;const range=selection.getRangeAt(0);if(!passageRoot.contains(range.commonAncestorContainer))return;const holder=document.createElement('div');holder.append(range.cloneContents());holder.querySelectorAll('.verse-number,.inline-footnote-ref,.inline-footnote-popover').forEach(node=>node.remove());event.clipboardData.setData('text/plain',holder.innerText.replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim());event.preventDefault()});
$('send-passage').onclick=()=>{if(!activeVerses.length)return;const selected=selectedVerseNumbers();const verses=selected.length?activeVerses.filter(verse=>selected.includes(verse.number)):activeVerses;const bookName=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===bookSelect.value)?.name||bookSelect.value;addVersesToBoard(verses,readableReference(bookName,Number(chapterInput.value),verses[0]?.number,verses.at(-1)?.number));};
$('activate-licensed').onclick=()=>{licensedKey=$('licensed-key').value.trim();if(!licensedKey){report('Cole sua chave pessoal antes de ativar.');return;}setLicensedOptions(true);report('Versoes NAA e ARA ativadas nesta sessao. Escolha uma traducao e abra a passagem.');if(['naa','ara'].includes(translationSelect.value))loadPassage();};
(async()=>{try{const result=await getJson(`${OPEN_BIBLE_API}/versions`);const available=new Set((Array.isArray(result)?result:[]).map(item=>item.version));translationSelect.replaceChildren(...Object.entries(publicVersionLabels).filter(([code])=>available.has(code)).map(([code,label])=>{const option=document.createElement('option');option.value=code;option.textContent=label;return option;}));setLicensedOptions(false);if([...translationSelect.options].some(option=>option.value==='nvi'))translationSelect.value='nvi';await loadBooks();}catch(error){translationSelect.innerHTML='<option value="">API indisponivel</option>';passageRoot.innerHTML='<p class="reader-error">Nao foi possivel carregar as versoes. Tente atualizar a pagina.</p>';report('Falha ao carregar as traducoes.');}})();

 $('diagram-zoom-in').onclick=()=>zoomBy(1.15);$('diagram-zoom-out').onclick=()=>zoomBy(1/1.15);$('diagram-export-pptx').onclick=exportDiagramToPptx;new ResizeObserver(syncDiagramViewport).observe(diagramViewport);
const themeToggle=$('theme-toggle');
function applyTheme(dark){document.body.classList.toggle('dark-theme',dark);window._syncPulpitViewerTheme?.(dark?'dark':'light');themeToggle.setAttribute('aria-pressed',String(dark));themeToggle.setAttribute('aria-label',dark?'Ativar modo claro':'Ativar modo escuro');themeToggle.title=dark?'Ativar modo claro':'Ativar modo escuro';document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#191919':'#f8f8f6');document.querySelectorAll('.quick-mark').forEach(mark=>mark.style.setProperty('--mark-color',themedHighlight(mark.dataset.markColor)));render();try{localStorage.setItem('canvas-biblico-theme',dark?'dark':'light');}catch{}}
let darkTheme=false;try{darkTheme=localStorage.getItem('canvas-biblico-theme')==='dark';}catch{}
applyTheme(darkTheme);
themeToggle.onclick=()=>applyTheme(!document.body.classList.contains('dark-theme'));














