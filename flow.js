// Reorganização por passagem, adaptada do motor do Canvas Bíblico original.
export const diagramPageHeight = 675;
const pageMargin = 45;

// As quebras afetam a apresentação, sem gravar deslocamentos nas palavras.
export function applySlideBreaks(scene, divisions) {
  if (!divisions.size) return scene;
  const words = scene.filter(item => item.kind === 'word')
    .sort((a,b) => Math.abs(a.y-b.y)<1 ? a.x-b.x : a.y-b.y);
  const positions = new Map();
  let shiftY = 0, shiftX = 0, rowY = -Infinity, previous = null, paginating = false;
  for (const word of words) {
    if (Math.abs(word.y-rowY) >= 1) {
      rowY = word.y;
      shiftX = 0;
    }
    let y = word.y + shiftY;
    if (previous && divisions.has(word.id)) {
      const nextPage = Math.floor(previous.y / diagramPageHeight) + 1;
      y = nextPage * diagramPageHeight + pageMargin;
      shiftY = y - word.y;
      shiftX = pageMargin - word.x;
      paginating = true;
    } else if (paginating && previous && Math.abs(word.y-previous.rowY) >= 1) {
      const page = Math.floor(y / diagramPageHeight);
      const pageOffset = y - page * diagramPageHeight;
      if (pageOffset > diagramPageHeight-40) y = (page+1)*diagramPageHeight + pageMargin;
      else if (page > Math.floor(previous.y/diagramPageHeight) && pageOffset < pageMargin) y = page*diagramPageHeight + pageMargin;
      shiftY = y - word.y;
    }
    const position = {x:word.x+shiftX, y};
    positions.set(word.id, {position, dx:shiftX, dy:shiftY});
    previous = {y, rowY:word.y};
  }
  return scene.map(item => {
    const own = positions.get(item.id);
    if (own) return {...item, ...own.position};
    const anchor = positions.get(item.anchorId);
    return anchor ? {...item, x:item.x+anchor.dx, y:item.y+anchor.dy} : item;
  });
}

export function fitRowsToSlides(items, updateOriginal=false, divisions=new Set()){
 for(const block of new Set(items.filter(i=>i.kind==='word'&&i.blockId).map(i=>i.blockId))){
  const words=items.filter(i=>i.kind==='word'&&i.blockId===block).sort((a,b)=>a.order-b.order);
  let shift=0,lastY=null,rowShift=0;
  for(const word of words){
   // A partir de uma quebra manual, a paginação usa as posições exibidas.
   if (divisions.has(word.id)) break;
   const naturalY=word.y;
   if(lastY===null||Math.abs(naturalY-lastY)>1){let y=naturalY+shift;const page=Math.floor(Math.max(0,y)/675);if(y-page*675>635){shift=(page+1)*675+35-naturalY;y=naturalY+shift;}rowShift=shift;lastY=naturalY;}
   word.y=naturalY+rowShift;if(updateOriginal)word.oy=word.y;
  }
 }
}
export function reflowAfterDrag(items, before, movedIds, options, widthOf) {
  const gap = 10;
  const moved = new Set(movedIds);
  const blockIds = new Set(items.filter(w => w.kind === 'word' && moved.has(w.id)).map(w => w.blockId));
  for (const blockId of blockIds) {
    if (!blockId) continue; // Projetos antigos mantêm o arrasto livre.
    const words = items.filter(w => w.kind === 'word' && w.blockId === blockId).sort((a,b) => a.order-b.order);
    const changed = words.filter(w => moved.has(w.id));
    if (!changed.length) continue;
    const anchor = changed[0], oldAnchor = before.get(anchor.id);
    if (!oldAnchor) continue;
    if (changed.length === words.length) {
      const dx=anchor.x-oldAnchor.x,dy=anchor.y-oldAnchor.y;
      for(const w of words){w.originX+=dx;w.originY+=dy;w.ox+=dx;w.oy+=dy;}
      continue;
    }
    const first=words.indexOf(anchor), originX=anchor.originX, originY=anchor.originY;
    const previous=words[first-1];
    const displayedAnchor=options.displayedBefore?.get(anchor.id);
    const displayedPrevious=options.displayedBefore?.get(previous?.id);
    const dropY=displayedAnchor && options.delta ? displayedAnchor.y+options.delta.y : anchor.y;
    const dropX=displayedAnchor && options.delta ? displayedAnchor.x+options.delta.x : anchor.x;
    const previousY=displayedPrevious?.y ?? previous?.y;
    const distanceBelow=dropY-previousY;
    const neighbor=words.filter(w=>{
      if(moved.has(w.id)||w.order>=anchor.order)return false;
      const visible=options.displayedBefore?.get(w.id)||w;
      return Math.abs(visible.y-dropY)<Math.min(options.lineStep/2,18)
        &&visible.x+widthOf(w)<=dropX+Math.min(options.indentStep/2,widthOf(anchor)/2);
    }).sort((a,b)=>(b.x+widthOf(b))-(a.x+widthOf(a)))[0];
    let x=neighbor?neighbor.x+widthOf(neighbor)+gap:originX+Math.max(0,Math.round((anchor.x-originX)/options.indentStep))*options.indentStep;
    let y;
    if (neighbor) y=neighbor.y;
    else if(displayedPrevious&&Math.floor(dropY/diagramPageHeight)===Math.floor(previousY/diagramPageHeight)
      &&distanceBelow>=options.lineStep/2) {
      y=previous.y+Math.round(distanceBelow/options.lineStep)*options.lineStep;
    } else y=originY+Math.round((anchor.y-originY)/options.lineStep)*options.lineStep;
    if(previous && Math.abs(y-previous.y)<0.1){let edge=x-gap;for(let i=first-1;i>=0&&Math.abs(words[i].y-y)<1;i--){const w=words[i],width=widthOf(w);if(w.x+width<=edge)break;w.x=edge-width;edge=w.x-gap;}}
    anchor.x=x;anchor.y=y;
    if(previous){anchor.breakBefore=Math.abs(y-previous.y)<1?0:Math.max(1,Math.round((y-previous.y)/options.lineStep));anchor.breakKind=anchor.breakBefore?'manual':'none';}
    x+=widthOf(anchor)+gap;
    for(let i=first+1;i<words.length;i++){
      const word=words[i],old=before.get(word.id),oldPrev=before.get(words[i-1].id);
      const previousBreak=old&&oldPrev&&old.y-oldPrev.y>18;
      const manual=word.breakKind==='manual'||word.breakBefore>0||(previousBreak&&word.breakKind!=='auto');
      if(manual){y+=previousBreak?old.y-oldPrev.y:options.lineStep*Math.max(1,word.breakBefore||1);x=previousBreak?old.x:originX;word.breakBefore=Math.max(1,word.breakBefore||1);word.breakKind='manual';}
      else if(x+widthOf(word)>originX+(word.flowWidth||1000)+0.1){y+=options.lineStep;x=originX;word.breakBefore=0;word.breakKind='auto';}
      else {word.breakBefore=0;word.breakKind='none';}
      word.x=x;word.y=y;x+=widthOf(word)+gap;
    }
  }
}
