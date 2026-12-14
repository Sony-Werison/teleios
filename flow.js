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
export function repairDiagramWordBounds(items, widthOf) {
  if (!Array.isArray(items) || !items.length) return false;
  const gap = 10;
  let repaired = false;
  const blocks = new Map();
  for (const item of items) {
    if (item?.kind !== 'word') continue;
    const blockKey = item.blockId || '__unblocked__';
    if (!blocks.has(blockKey)) blocks.set(blockKey, []);
    blocks.get(blockKey).push(item);
  }
  for (const words of blocks.values()) {
    words.sort((a, b) => (Number.isFinite(a.order) && Number.isFinite(b.order) ? a.order - b.order : a.y - b.y || a.x - b.x));
    for (const w of words) {
      if (Number.isFinite(w.originX) && w.originX < 0) {
        w.originX = 0;
        repaired = true;
      }
      if (Number.isFinite(w.ox) && w.ox < 0) {
        w.ox = 0;
        repaired = true;
      }
    }
    const rows = [];
    for (const w of words) {
      const row = rows[rows.length - 1];
      if (row && Math.abs(row[0].y - w.y) < 1) row.push(w);
      else rows.push([w]);
    }
    for (const row of rows) {
      const minX = Math.min(...row.map(w => (Number.isFinite(w.x) ? w.x : 0)));
      if (minX >= 0) continue;
      const startX = Math.max(0, Number.isFinite(row[0].originX) ? row[0].originX : 45);
      const shift = startX - minX;
      let cursor = startX;
      for (const w of row) {
        const currentX = Number.isFinite(w.x) ? w.x : 0;
        w.x = Math.max(cursor, currentX + shift);
        cursor = w.x + widthOf(w) + gap;
      }
      repaired = true;
    }
  }
  return repaired;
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
      for(const w of words){
        w.originX=Math.max(0,w.originX+dx);
        w.originY=Math.max(0,w.originY+dy);
        w.ox=Math.max(0,w.ox+dx);
        w.oy=Math.max(0,w.oy+dy);
      }
      continue;
    }
    const first=words.indexOf(anchor);
    const originX=Math.max(0,Number.isFinite(anchor.originX)?anchor.originX:45);
    const originY=Math.max(0,Number.isFinite(anchor.originY)?anchor.originY:45);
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
    let x=neighbor?Math.max(0,neighbor.x+widthOf(neighbor)+gap):originX+Math.max(0,Math.round((anchor.x-originX)/options.indentStep))*options.indentStep;
    let y;
    if (neighbor) y=neighbor.y;
    else if(displayedPrevious&&Math.floor(dropY/diagramPageHeight)===Math.floor(previousY/diagramPageHeight)
      &&distanceBelow>=options.lineStep/2) {
      y=previous.y+Math.round(distanceBelow/options.lineStep)*options.lineStep;
    } else y=originY+Math.round((anchor.y-originY)/options.lineStep)*options.lineStep;
    if(previous && Math.abs(y-previous.y)<0.1){
      let rowStart=first-1;
      while(rowStart>0&&Math.abs(words[rowStart-1].y-y)<1)rowStart--;
      const rowLeft=Math.max(0,words[rowStart].x>=0?words[rowStart].x:originX);
      let minAnchorX=rowLeft;
      for(let i=rowStart;i<first;i++)minAnchorX+=widthOf(words[i])+gap;
      if(x<minAnchorX)x=minAnchorX;
      let edge=x-gap;
      let pushedPastStart=false;
      for(let i=first-1;i>=rowStart;i--){
        const w=words[i],width=widthOf(w);
        if(w.x+width<=edge&&w.x>=rowLeft)break;
        w.x=edge-width;
        if(w.x<rowLeft)pushedPastStart=true;
        edge=w.x-gap;
      }
      if(pushedPastStart){
        let cursor=rowLeft;
        for(let i=rowStart;i<first;i++){
          words[i].x=cursor;
          cursor+=widthOf(words[i])+gap;
        }
      }
    }
    anchor.x=x;anchor.y=y;
    if(previous){anchor.breakBefore=Math.abs(y-previous.y)<1?0:Math.max(1,Math.round((y-previous.y)/options.lineStep));anchor.breakKind=anchor.breakBefore?'manual':'none';}
    x+=widthOf(anchor)+gap;
    for(let i=first+1;i<words.length;i++){
      const word=words[i],old=before.get(word.id),oldPrev=before.get(words[i-1].id);
      const previousBreak=old&&oldPrev&&old.y-oldPrev.y>18;
      const manual=word.breakKind==='manual'||word.breakBefore>0||(previousBreak&&word.breakKind!=='auto');
      if(manual){y+=previousBreak?old.y-oldPrev.y:options.lineStep*Math.max(1,word.breakBefore||1);x=previousBreak&&old.x>=0?old.x:originX;word.breakBefore=Math.max(1,word.breakBefore||1);word.breakKind='manual';}
      else if(x+widthOf(word)>originX+(word.flowWidth||1000)+0.1){y+=options.lineStep;x=originX;word.breakBefore=0;word.breakKind='auto';}
      else {word.breakBefore=0;word.breakKind='none';}
      word.x=x;word.y=y;x+=widthOf(word)+gap;
    }
  }
}
