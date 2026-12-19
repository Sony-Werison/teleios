import {curveControl} from './geometry.js';
import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';
import {fadeAnimation,inReadingOrder} from './fade-animation.ts';
import {layoutReverses,connectionLine,guidesFor,wordDecorationRuns,underlinePaths} from './geometry.js';
import {diagramObjectDefaults,diagramShapes,isDiagramObject} from './diagram-objects.js';
import {mindMapSvg,mindMapSvgParts} from './mind-map.js';

// Reservar margem para o texto, os versos e as anotações de cada faixa.
export const PAGE_HEIGHT = 675;
export function splitIntoPages(items,divisions=[]){
 const pages=new Map();
 for(const item of items.filter(i=>i.kind==='word')){const index=Math.max(0,Math.floor(item.y/PAGE_HEIGHT));if(!pages.has(index))pages.set(index,[]);pages.get(index).push(item);}
 const output=[],breaks=new Set(divisions);
 for(const [index,words] of [...pages.entries()].sort((a,b)=>a[0]-b[0])){
  words.sort((a,b)=>Math.abs(a.y-b.y)<1?a.x-b.x:a.y-b.y);let group=[];
  const flush=()=>{if(group.length){output.push({offset:output.length&&breaks.has(group[0].id)?Math.max(index*PAGE_HEIGHT,group[0].y-45):index*PAGE_HEIGHT,items:group});group=[];}};
  for(const word of words){if(breaks.has(word.id))flush();group.push(word);}flush();
 }
 for(const item of items.filter(i=>i.kind!=='word')){
  const target=output.find(p=>item.anchorId&&p.items.some(w=>w.id===item.anchorId))||output.find(p=>Math.floor(item.y/PAGE_HEIGHT)===Math.floor(p.items[0].y/PAGE_HEIGHT));
  if(target)target.items.push(item);else output.push({offset:Math.max(0,Math.floor(item.y/PAGE_HEIGHT))*PAGE_HEIGHT,items:[item]});
 }
 return output.sort((a,b)=>a.offset-b.offset);
}

export function buildReverseLayouts(items,elements,widthOf,indentStep,ownerIds){
 const owners=ownerIds??inReadingOrder(items.filter(i=>i.kind==='word'&&i.reverse),word=>({...word,height:wordHeight})).map(word=>word.id);
 const opened=new Set(),layouts=[];
 for(const ownerId of new Set(owners)){
  opened.add(ownerId);
  const scene=layoutReverses(items.map(i=>i.reverse?{...i,reverse:{...i.reverse,visible:opened.has(i.id)}}:i),widthOf);
  const byId=new Map(scene.map(i=>[i.id,i]));
  const updated=elements.map(e=>{
   const meta=e.customData?.canvasBiblico||{},word=byId.get(e.id)||byId.get(meta.highlightFor)||byId.get(meta.reverseFor);
   if(meta.markFirstId){
    const first=byId.get(meta.markFirstId),last=byId.get(meta.markLastId);
    return {...e,x:first.x,y:first.y+meta.markOffset,width:Math.max(1,last.x+measureMarkedWord(last,widthOf)-first.x)};
   }
   if(word){const offset=meta.role==='reverse-label'?(word.reverse.placement==='above'?-32:word.reverse.placement==='below'?37:0):0;return {...e,x:word.x,y:word.y+offset};}
   if(meta.role==='connector'){const line=connectionLine({from:meta.fromId,to:meta.toId},scene,widthOf);if(line)return {...e,x:Math.min(line.x1,line.x2),y:Math.min(line.y1,line.y2),width:Math.abs(line.x2-line.x1)||1,height:Math.abs(line.y2-line.y1)||1};}
   return e;
  });
  layouts.push({ownerId,elements:updated,guides:indentStep?guidesFor(scene,indentStep):[]});
 }
 return layouts;
}

// Mesmo formato de transição por objetos usado pelo exportador original.
export async function addMorphTransition(bytes, slideAnimations=[]){
 const zip=await JSZip.loadAsync(bytes);
 const morph='<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159"><p:transition spd="slow" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" p14:dur="1500"><p159:morph option="byObject"/></p:transition></mc:Choice><mc:Fallback><p:transition spd="slow"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>';
 for(const {slideNumber,elements,layoutsFor,projection,guides,hasOriginal=true} of slideAnimations){
  const path=`ppt/slides/slide${slideNumber}.xml`,file=zip.file(path);if(!file)throw new Error('Slide organizado não encontrado.');
  const xml=await file.async('string');if(!xml.includes('</p:sld>'))throw new Error('Slide organizado inválido.');
  const withTransition=hasOriginal?xml.replace('</p:sld>',morph+'</p:sld>'):xml;
  zip.file(path,fadeAnimation(withTransition,elements,layoutsFor,projection||{scale:13.333/1200,ox:0,oy:0},guides));
 }
 return zip.generateAsync({type:'arraybuffer',compression:'DEFLATE'});
}

const pixel = 7.5/PAGE_HEIGHT;
const pageMargin = 36;
const contentHeight = PAGE_HEIGHT - 2*pageMargin;
const wordHeight = 40;
const contextTransparency = 55;
const byOriginalPosition = (a,b) => a.oy-b.oy || a.ox-b.ox;

function originalPassageWords(source,measure) {
  const flow=[];
  let x=45,y=0,previous;
  for(const word of source.filter(item=>item.kind==='word').sort(byOriginalPosition)){
    const width=measure(word);
    const newBlock=previous&&word.blockId!==previous.blockId;
    const legacyBreak=previous&&word.originalBreakBefore===undefined&&word.breakKind==='manual'
      && word.oy>previous.oy && word.ox===word.originX && previous.ox+measure(previous)+10+width<=1045;
    if(previous&&(newBlock||word.originalBreakBefore||legacyBreak||x+width>1155)){
      x=45;
      y+=48;
    }
    flow.push({...word,ox:x,oy:y});
    x+=width+10;
    previous=word;
  }
  return flow;
}

function groupOriginalRows(words) {
  const rows = [];
  for (const word of words) {
    const previous = rows.at(-1);
    if (previous && previous[0].oy===word.oy) previous.push(word);
    else rows.push([word]);
  }
  return rows;
}

function passageWindow(originalWords,focusIds) {
  const start=originalWords.findIndex(word=>focusIds.has(word.id));
  const end=originalWords.findLastIndex(word=>focusIds.has(word.id));
  if(start<0)return {focus:[],before:[],after:[]};
  return {
    focus:originalWords.slice(start,end+1),
    before:groupOriginalRows(originalWords.slice(0,start)).reverse(),
    after:groupOriginalRows(originalWords.slice(end+1))
  };
}

// Fill with the closest whole rows, without skipping over intervening text.
function fitContext({before,after},fits) {
  let top=0,bottom=0;
  while(top<before.length||bottom<after.length){
    const moreBefore=top<before.length&&fits(top+1,bottom);
    if(moreBefore)top++;
    const moreAfter=bottom<after.length&&fits(top,bottom+1);
    if(moreAfter)bottom++;
    if(!moreBefore&&!moreAfter)break;
  }
  return {before:before.slice(0,top).reverse(),after:after.slice(0,bottom)};
}

function drawConnectors(slide,ppt,pageItems,connections,options,project,elements,guides) {
  const viewportHeight=PAGE_HEIGHT;
  const addLine=(a,b,{arrow,dashed,width=1,color='345E5A',name}={})=>{
    const start=project(a),end=project(b);
    slide.addShape(ppt.ShapeType.line,{
      x:Math.min(start.x,end.x), y:Math.min(start.y,end.y),
      w:Math.max(.001,Math.abs(end.x-start.x)), h:Math.max(.001,Math.abs(end.y-start.y)),
      flipH:end.x<start.x, flipV:end.y<start.y, objectName:name,
      line:{color,width,...(arrow?{endArrowType:'triangle'}:{}),...(dashed?{dash:'dash'}:{})}
    });
  };
  for(const [index,guide] of guides.entries()){
    const top=Math.max(0,guide.top),bottom=Math.min(viewportHeight,guide.bottom);
    if(bottom<=top)continue;
    const ink={color:'9AA9A5',width:.7};
    const name=`!!cb-indent-${index}`;
    addLine({x:guide.x,y:top},{x:guide.x,y:bottom},{...ink,name});
    for(const [i,tick] of guide.ticks.entries())if(tick.y>=top&&tick.y<=bottom){
      addLine({x:guide.x,y:tick.y},{x:tick.endX,y:tick.y},{...ink,name:`${name}-${i}`});
    }
  }
  if(!options.connectionsVisible)return;
  for(const [index,connection] of connections.entries()){
    const line=connectionLine(connection,pageItems,options.widthOf);
    if(!line)continue;
    const {x1,y1,x2,y2}=line;
    const style=connection.style||'arrow', start={x:x1,y:y1},end={x:x2,y:y2};
    const mid=(x1+x2)/2;
    let nodes=[start,end];
    if(style==='elbow'){
      const x=Number.isFinite(connection.bendX)?connection.bendX:mid;
      nodes=[start,{x,y:y1},{x,y:y2},end];
    }else if(style==='curve'){
      const control=curveControl(connection,{x1,y1,x2,y2});
      nodes=Array.from({length:11},(_,i)=>{
        const t=i/10,u=1-t;
        return {x:u*u*x1+2*u*t*control.x+t*t*x2,y:u*u*y1+2*u*t*control.y+t*t*y2};
      });
    }else if(style==='brace'||style==='bracket'){
      const x=Math.min(x1,x2)-13,top=Math.min(y1,y2)-12,bottom=Math.max(y1,y2)+22,center=(top+bottom)/2;
      nodes=(style==='bracket'?[[x+9,top],[x,top],[x,bottom],[x+9,bottom]]:
        [[x+9,top],[x,top+12],[x+7,center-7],[x+10,center],[x+7,center+7],[x,bottom-12],[x+9,bottom]])
        .map(([x,y])=>({x,y}));
    }
    const id='connection-'+index;
    const arrow=!['line','brace','bracket'].includes(style);
    const color=(connection.color||'345E5A').replace('#','');
    for(let n=1;n<nodes.length;n++)addLine(nodes[n-1],nodes[n],{
      name:`!!cb-${id}-segment-${n}`,arrow:arrow&&n===nodes.length-1,dashed:style==='dashed',color,width:(connection.width||2)*.6
    });
    if(options.connectionPoints&&!['brace','bracket'].includes(style))for(const [n,point] of [start,end].entries()){
      const {x,y}=project(point);
      slide.addShape(ppt.ShapeType.ellipse,{x:x-.035,y:y-.035,w:.07,h:.07,
        objectName:`!!cb-${id}-segment-point-${n}`,line:{transparency:100},fill:{color}});
    }
    elements.push({id,type:'arrow',x:Math.min(x1,x2),y:Math.min(y1,y2),
      width:Math.abs(x2-x1)||1,height:Math.abs(y2-y1)||1,opacity:100,
      customData:{canvasBiblico:{role:'connector',fromId:connection.from,toId:connection.to}}});
  }
}

function addDiagramObject(slide,ppt,item,position,zoom,options) {
  const {size,color,fill,stroke}=diagramObjectDefaults;
  const box={...position,w:item.width*pixel*zoom,h:item.height*pixel*zoom};
  const name='!!cb-'+item.id;
  if(item.kind==='mindmap'){
    const svg=mindMapSvg(item.map),encoded=typeof btoa==='function'?btoa(unescape(encodeURIComponent(svg))):Buffer.from(svg,'utf8').toString('base64');
    slide.addImage({data:`data:image/svg+xml;base64,${encoded}`,...box,objectName:name});
    return;
  }
  const style={fill:item.fill===null?{color:'FFFFFF',transparency:100}:{color:(item.fill||fill).slice(1)},
    line:item.stroke===null?{transparency:100}:{color:options.textColor(item.stroke||stroke).slice(1),width:1.3}};
  if(item.kind==='shape'){
    const type=Object.hasOwn(diagramShapes,item.shape)?diagramShapes[item.shape].powerpoint:'rect';
    slide.addShape(ppt.ShapeType[type]||ppt.ShapeType.rect,{...box,...style,objectName:name,flipV:!!item.flipV});
  }
  if(item.kind==='textbox'||item.text){
    slide.addText(item.text,{...box,...(item.kind==='textbox'?style:{}),
      objectName:item.kind==='textbox'?name:name+'-segment-1',fontFace:'Arial',fontSize:(item.size||size)*.75*zoom,
      color:(item.fill?item.color||color:options.textColor(item.color||color)).slice(1),
      bold:!!item.bold,italic:!!item.italic,underline:!!item.underline,margin:5,
      align:item.kind==='textbox'?'left':'center',valign:item.kind==='textbox'?'top':'mid',fit:'shrink'});
  }
}

function measureMarkedWord(word,widthOf){
  const reverse=word.reverse;
  return widthOf(reverse?.visible&&reverse.placement==='replace'?{...word,text:reverse.text}:word)+2;
}

function drawWordMarks(slide,ppt,scene,project,zoom,options,elements,mode='all'){
  const widthOf=word=>measureMarkedWord(word,options.widthOf);
  const highlightStyleOf=word=>word.highlight||word.highlightBorder?JSON.stringify({backgroundColor:word.highlight,bgStyle:word.highlightStyle,...word.highlightBorder,...(word.highlightBorder&&!word.highlightBorder.borderColor?{fontColor:options.textColor(word.color)}:{})}):null;
  if(mode!=='underlines')for(const {first,last,key,right} of wordDecorationRuns(scene,widthOf,highlightStyleOf)){
    const id='highlight-'+first.id,width=last.x+Math.ceil(options.widthOf(last)*.9375)+2-first.x,height=35;
    let style={};try{style=JSON.parse(key)}catch{}
    const exportStyle={...style,backgroundColor:style.backgroundColor?options.highlightColor(style.backgroundColor):null};
    const background=String(exportStyle.backgroundColor||'').match(/^#([\da-f]{6})([\da-f]{2})?$/i),fillColor=background?.[1]||'FFFFFF',fillTransparency=background?.[2]?100-Math.round(parseInt(background[2],16)/255*100):exportStyle.backgroundColor?0:100;
    const shape=exportStyle.bgStyle==='rounded'?ppt.ShapeType.roundRect:ppt.ShapeType.rect,position=project(first);
    slide.addShape(shape,{...position,w:width*pixel*zoom,h:height*pixel*zoom,objectName:'!!cb-'+id,line:{transparency:100},fill:{color:fillColor,transparency:fillTransparency}});
    if(style.borderEnabled??!!style.borderColor){
      const borderSource=String(style.borderColor||style.fontColor||options.textColor(first.color)||'#202b38'),border=borderSource.match(/^#([\da-f]{6})([\da-f]{2})?$/i),borderColor=border?.[1]||'202B38';
      const transparency=border?.[2]?100-Math.round(parseInt(border[2],16)/255*100):style.borderColor?0:100-(style.borderOpacity??100),strokeWidth=Math.max(.5,(style.borderWidth||2)*.8*zoom),inset=(style.borderWidth||2)/2;
      const left=first.x+inset,right=first.x+width-inset,top=first.y+inset,bottom=first.y+height-inset,edges={all:[[left,top,right,top],[right,top,right,bottom],[right,bottom,left,bottom],[left,bottom,left,top]],left:[[left,top,left,bottom]],right:[[right,top,right,bottom]],top:[[left,top,right,top]],bottom:[[left,bottom,right,bottom]]};
      const segments=edges[style.borderPosition||'all']||edges.all,dashType=style.borderStyle==='dotted'?'sysDot':style.borderStyle==='dashed'?'dash':undefined;let segmentIndex=0;
      const addBorder=(x1,y1,x2,y2)=>{const start=project({x:x1,y:y1}),end=project({x:x2,y:y2});slide.addShape(ppt.ShapeType.line,{x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.max(.001,Math.abs(end.x-start.x)),h:Math.max(.001,Math.abs(end.y-start.y)),flipH:end.x<start.x,flipV:end.y<start.y,objectName:`!!cb-${id}-segment-${++segmentIndex}`,line:{color:borderColor,transparency,width:style.borderStyle==='double'?strokeWidth/3:strokeWidth,...(dashType?{dashType}:{})}})};
      for(const [x1,y1,x2,y2] of segments){addBorder(x1,y1,x2,y2);if(style.borderStyle==='double'){const offset=(style.borderWidth||2)/2;if(y1===y2)addBorder(x1,y1+(y1===top?offset:-offset),x2,y2+(y2===top?offset:-offset));else addBorder(x1+(x1===left?offset:-offset),y1,x2+(x2===left?offset:-offset),y2)}}
    }
    elements.push({id,type:'rectangle',x:first.x,y:first.y,width,height,opacity:100,
      customData:{canvasBiblico:{role:'highlight',highlightFor:first.id,kind:'highlight',bgStyle:style.bgStyle,backgroundColor:exportStyle.backgroundColor,borderColor:style.borderColor,borderEnabled:style.borderEnabled??!!style.borderColor,borderOpacity:style.borderOpacity,borderWidth:style.borderWidth,borderStyle:style.borderStyle,borderPosition:style.borderPosition,markFirstId:first.id,markLastId:last.id,markOffset:0,animationOrder:first.highlightAnimationOrder,animationWithPrevious:first.highlightAnimationWithPrevious,animationAtStart:first.highlightAnimationOrderAtStart}}});
  }
  const styleOf=word=>word.underline?word.underline+'|'+(word.underlineColor||options.textColor(word.color)):null;
  if(mode!=='highlights')for(const {first,last,key,right} of wordDecorationRuns(scene,widthOf,styleOf)){
    const [style,ink]=key.split('|'),id='underline-'+first.id,y=first.y+33;
    const dashType={dotted:'sysDot',dashed:'dash'}[style];
    let segment=0;
    // On a 90px/in slide, 21pt renders as 26.25px versus the canvas font's 28px.
    const lastRight=last.x+Math.ceil(options.widthOf(last)*.9375)+2;
    for(const points of underlinePaths(first.x,lastRight,y,style))for(let i=1;i<points.length;i++){
      const [[x1,y1],[x2,y2]]=points.slice(i-1,i+1),start=project({x:x1,y:Math.min(y1,y2)});
      slide.addShape(ppt.ShapeType.line,{...start,w:(x2-x1)*pixel*zoom,h:Math.abs(y2-y1)*pixel*zoom,
        flipV:y2<y1,objectName:`!!cb-${id}-segment-${++segment}`,
        line:{color:ink.slice(1),width:style==='double'?.65:1,...(dashType?{dashType}:{})}});
    }
    elements.push({id,type:'line',x:first.x,y,width:right-first.x,height:1,opacity:100,groupIds:[`underline-${first.id}`],
      customData:{canvasBiblico:{role:'underline',kind:'underline',highlightFor:first.id,animationOrder:first.underlineAnimationOrder,animationWithPrevious:first.underlineAnimationWithPrevious,animationAtStart:first.underlineAnimationOrderAtStart,markFirstId:first.id,markLastId:last.id,markOffset:33}}});
  }
}

export async function createDiagramPowerPoint(scene,source,connections,options) {
  const ppt=new PptxGenJS();
  ppt.layout='LAYOUT_WIDE';
  ppt.author='Canvas Bíblico';
  ppt.subject='Diagrama do estudo bíblico';
  const paperMaster='DiagramPaper';
  const textured=!!options.background.data;
  if(textured)ppt.defineSlideMaster({title:paperMaster,background:options.background});
  const addDiagramSlide=()=>{
    const slide=ppt.addSlide(textured?{masterName:paperMaster}:undefined);
    if(!textured)slide.background=options.background;
    return slide;
  };
  const animations=[];
  const textStyle=(word,{original=false,faded=false,zoom=1}={})=>({
    objectName:'!!cb-'+word.id,fontFace:'Arial',fontSize:21*zoom,
    color:options.textColor(original&&word.verseNumber?'#b77935':(!original&&word.color)||'#202b38').replace('#',''),
    transparency:faded?contextTransparency:0,
    bold:!original&&!!word.bold,italic:!original&&!!word.italic,
    ...(original||word.kind==='word'||!word.underline?{}:{underline:{style:({solid:'sng',dotted:'dotted',dashed:'dash',wavy:'wavy',double:'dbl'})[word.underline]||'sng'}}),
    margin:0,breakLine:false,wrap:false,vertAlign:'mid',fit:'shrink'
  });
  const measureOriginal=word=>options.widthOf({...word,bold:false,italic:false});
  const originalWords=originalPassageWords(source,measureOriginal);
  const wordWidth=(word,original=false)=>Math.max(24,(original?measureOriginal(word):options.widthOf(word))+8);
  const itemHeight=item=>isDiagramObject(item)?item.height:item.kind==='note'?(item.height||item.connectorHeight||Math.max(60,Math.ceil(item.text.length/22)*27)):wordHeight;
  const addOriginalWord=(slide,word,x,y,zoom,faded)=>slide.addText(word.text,{
    ...textStyle(word,{original:true,faded,zoom}),x:x*pixel,y:y*pixel,w:wordWidth(word,true)*zoom*pixel,h:wordHeight*zoom*pixel
  });

  for(const page of splitIntoPages(scene)){
    const pageItems=page.items.map(item=>({...item,y:item.y-page.offset}));
    const scope=new Set(pageItems.filter(item=>item.kind==='word').map(item=>item.id));
    const passage=passageWindow(originalWords,scope);
    if(passage.focus.length){
      const plain=addDiagramSlide();
      const firstY=rows=>rows?passage.before[rows-1][0].oy:passage.focus[0].oy;
      const lastY=rows=>rows?passage.after[rows-1][0].oy:passage.focus.at(-1).oy;
      const span=(top,bottom)=>lastY(bottom)-firstY(top)+wordHeight;
      const zoom=Math.min(1,contentHeight/span(Math.min(1,passage.before.length),Math.min(1,passage.after.length)));
      const context=fitContext(passage,(top,bottom)=>span(top,bottom)*zoom<=contentHeight+.001);
      const startY=firstY(context.before.length);
      for(const word of [...context.before.flat(),...passage.focus,...context.after.flat()]){
        addOriginalWord(plain,word,word.ox*zoom+600*(1-zoom),pageMargin+(word.oy-startY)*zoom,zoom,!scope.has(word.id));
      }
    }

    const arranged=addDiagramSlide();
    const opened=pageItems.some(item=>item.reverse)
      ? layoutReverses(pageItems.map(item=>item.reverse?{...item,reverse:{...item.reverse,visible:true}}:item),options.widthOf)
      : pageItems;
    const minY=Math.min(...pageItems.map(item=>item.y-(item.reverse?.placement==='above'?32:0)));
    const maxY=Math.max(...opened.map(item=>item.y+itemHeight(item)+(item.reverse?.placement==='below'?27:0)));
    const focusHeight=maxY-minY;
    const fullBleedMap=pageItems.length===1&&pageItems[0].kind==='mindmap';
    const zoom=fullBleedMap?1:Math.min(1,contentHeight/focusHeight);
    const xOffset=fullBleedMap?0:600*(1-zoom);
    const yOffset=fullBleedMap?0:pageMargin-minY*zoom;
    const project=({x,y})=>({x:(xOffset+x*zoom)*pixel,y:(yOffset+y*zoom)*pixel});
    const elements=[];
    const styleWidth=word=>measureMarkedWord(word,options.widthOf);
    const underlineRuns=wordDecorationRuns(pageItems,styleWidth,word=>word.underline?JSON.stringify({underline:word.underline,color:word.underlineColor||word.color}):null);
    const formatRuns=wordDecorationRuns(pageItems,styleWidth,word=>{
      const base=word.verseNumber?'#b77935':'#202b38',color=word.color&&word.color.toLowerCase()!==base?word.color:null;
      return word.bold||word.italic||color?JSON.stringify({bold:!!word.bold,italic:!!word.italic,color}):null;
    });
    const runFor=(runs,id)=>runs.find(run=>run.first.id===id||pageItems.some(word=>word.id===id&&word.x>=run.first.x&&word.x<=run.right&&Math.abs(word.y-run.first.y)<1));
    const anchors=connections.map(connection=>({...connection,
      bend:Number.isFinite(connection.bend)?connection.bend-page.offset:undefined
    }));
    const guides=options.guides?guidesFor(pageItems,options.indentStep):[];
    drawConnectors(arranged,ppt,pageItems,anchors,options,project,elements,guides);
    drawWordMarks(arranged,ppt,pageItems,project,zoom,options,elements,'highlights');
    for(const item of pageItems){
      const {x,y}=project(item);
      if(item.kind==='mindmap'){
        const parts=mindMapSvgParts(item.map,{backgroundColor:options.paperColor}),position={x,y,w:item.width*pixel*zoom,h:item.height*pixel*zoom},toData=svg=>`data:image/svg+xml;base64,${typeof btoa==='function'?btoa(unescape(encodeURIComponent(svg))):Buffer.from(svg,'utf8').toString('base64')}`;
        arranged.addImage({data:toData(parts.center),...position,objectName:`!!cb-${item.id}-map-center`});
        const mode=item.map?.animationMode||'click',baseOrder=Number.isFinite(item.animationOrder)?item.animationOrder:0;
        const steps=parts.groups?.length?parts.groups:parts.topics.map((svg,topicIndex)=>({level:1,topicIndex,svg}));
        steps.forEach((step,stepIndex)=>{
          const topic=item.map?.topics?.[step.topicIndex];
          const topicTitle=String(topic?.title||`Tópico ${step.topicIndex+1}`).replace(/\r?\n/g,' ').trim();
          const child=Number.isInteger(step.childIndex)?topic?.children?.[step.childIndex]:null;
          const childTitle=child!=null?String(typeof child==='string'?child:child?.title||'Subtópico').replace(/\r?\n/g,' ').trim():'';
          const leafTitle=step.level===3&&typeof child==='object'&&Number.isInteger(step.leafIndex)?String(child?.children?.[step.leafIndex]||'Detalhe').replace(/\r?\n/g,' ').trim():'';
          const suffix=step.level===2?(childTitle?` · ${childTitle}`:' (Subtópico)'):step.level===3?` · ${childTitle?`${childTitle} · `:''}${leafTitle}`:'';
          const id=step.level===3?`${item.id}-map-topic-${step.topicIndex}-l3-c${step.childIndex}-d${step.leafIndex}`:step.level===2&&Number.isInteger(step.childIndex)?`${item.id}-map-topic-${step.topicIndex}-l2-c${step.childIndex}`:`${item.id}-map-topic-${step.topicIndex}-l${step.level}`;
          const order=baseOrder+stepIndex/1000;
          arranged.addImage({data:toData(step.svg),...position,objectName:`!!cb-${id}`});
          elements.push({id,type:'image',text:`${topicTitle}${suffix}`,x:item.x,y:item.y,width:item.width,height:item.height,opacity:100,
            customData:{canvasBiblico:{role:mode==='none'?'mind-map-static':'mind-map',label:`Mapa mental · ${topicTitle}${suffix}`,animationOrder:order,animationWithPrevious:false,animationAtStart:mode==='auto'}}});
        });
        continue;
      }
      if(isDiagramObject(item)){
        addDiagramObject(arranged,ppt,item,{x,y},zoom,options);
        elements.push({id:item.id,type:item.kind,text:item.text,x:item.x,y:item.y,width:item.width,height:item.height,opacity:100,
          customData:{canvasBiblico:{role:item.kind==='mindmap'?'mind-map':'diagram-object',label:item.kind==='mindmap'?'Mapa mental':diagramShapes[item.shape]?.label||'Forma',animationOrder:item.animationOrder,animationWithPrevious:item.animationWithPrevious,animationAtStart:item.animationOrderAtStart}}});
        continue;
      }
      const note=item.kind==='note';
      const width=note?(item.width||240):wordWidth(item);
      const height=itemHeight(item);
      const noteStyle=note?options.noteStyle(item,ppt):null;
      const meta=(role,extra)=>({canvasBiblico:{role,...extra}});
      const formatRun=!note&&runFor(formatRuns,item.id),formatFirst=formatRun?.first,formatGroup=formatFirst?`format-${formatFirst.id}`:null;
      const addPassageText=(word,objectName)=>arranged.addText(word.text,{
        ...textStyle(word,{zoom}),x,y,w:width*pixel*zoom,h:height*pixel*zoom,objectName,
        fontSize:21*zoom,wrap:false,fit:'shrink'
      });
      if(formatRun){
        const plain={...item,bold:false,italic:false,color:item.verseNumber?'#b77935':'#202b38'};
        addPassageText(plain,`!!cb-${item.id}`);
        addPassageText(item,`!!cb-format-${item.id}`);
        elements.push({id:item.id,type:'text',text:item.text,x:item.x,y:item.y,width,height,opacity:100,
          customData:meta('passage',{reversePlacement:item.reverse?.placement})});
        elements.push({id:`format-${item.id}`,type:'text',text:item.text,x:item.x,y:item.y,width,height,opacity:100,groupIds:[formatGroup],
          customData:meta('text-format',{kind:'styled-text',highlightFor:item.id,animationOrder:formatFirst.formatAnimationOrder,animationWithPrevious:formatFirst.formatAnimationWithPrevious,animationAtStart:formatFirst.formatAnimationOrderAtStart})});
      }else{
        arranged.addText(item.text,{
          ...textStyle(item,{zoom}),...noteStyle,x,y,w:width*pixel*zoom,h:height*pixel*zoom,objectName:`!!cb-${item.id}`,
          fontSize:(noteStyle?.fontSize||21)*zoom,wrap:note,fit:'shrink'
        });
        elements.push({id:item.id,type:'text',text:item.text,x:item.x,y:item.y,width,height,opacity:100,
          customData:meta(note?'note':'passage',{reversePlacement:item.reverse?.placement,animationOrder:item.animationOrder,animationWithPrevious:item.animationWithPrevious,animationAtStart:item.animationOrderAtStart})});
      }
      if(item.reverse){
        const reverse=item.reverse,id='reverse-'+item.id;
        const labelY=item.y+({above:-32,below:37,replace:0}[reverse.placement]||0);
        const labelWidth=wordWidth({...item,text:reverse.text})+4;
        const labelHeight=reverse.placement==='replace'?40:30;
        const position=project({x:item.x,y:labelY});
        arranged.addText(reverse.text,{
          ...position,objectName:'!!cb-'+id,w:labelWidth*pixel*zoom,h:labelHeight*pixel*zoom,
          fontFace:'Arial',fontSize:(reverse.placement==='replace'?21:15)*zoom,
          color:'23313B',margin:0,fit:'shrink',
          ...(reverse.color==='transparent'?{}:{fill:{color:options.highlightColor(reverse.color||'#fff3bf').replace('#','')}})
        });
        elements.push({id,type:'text',text:reverse.text,x:item.x,y:labelY,width:labelWidth,height:labelHeight,opacity:100,
          customData:meta('reverse-label',{reverseFor:item.id,animationOrder:item.reverseAnimationOrder,animationWithPrevious:item.reverseAnimationWithPrevious,animationAtStart:item.reverseAnimationOrderAtStart})});
      }
    }
    drawWordMarks(arranged,ppt,pageItems,project,zoom,options,elements,'underlines');
    animations.push({slideNumber:ppt.slides.length,elements,guides,hasOriginal:!!passage.focus.length,
      layoutsFor:owners=>buildReverseLayouts(pageItems,elements,options.widthOf,options.guides?options.indentStep:undefined,owners),
      projection:{scale:pixel*zoom,ox:xOffset*pixel,oy:yOffset*pixel}});
  }
  return addMorphTransition(await ppt.write({outputType:'arraybuffer'}),animations);
}
