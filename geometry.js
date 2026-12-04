export function guidesFor(items, step) {
 const blocks=new Map(),guides=[];
 for(const w of items) if(w.kind==='word'&&w.blockId){if(!blocks.has(w.blockId))blocks.set(w.blockId,[]);blocks.get(w.blockId).push(w);}
 for(const words of blocks.values()){
  words.sort((a,b)=>a.y-b.y||a.x-b.x);const origin=words[0].originX,rows=[];
  for(const word of words){let row=rows[rows.length-1];if(!row||Math.abs(row.y-word.y)>1){row={x:word.x,y:word.y,height:35};rows.push(row);}row.x=Math.min(row.x,word.x);}
  for(const row of rows)row.level=Math.max(0,Math.min(32,Math.round((row.x-origin)/step)));
  const max=Math.max(...rows.map(r=>r.level));
  for(let level=0;level<max;level++)for(let i=0;i<rows.length;i++){
   if(rows[i].level<=level)continue;const first=i;while(i+1<rows.length&&rows[i+1].level>level)i++;
   const parent=first>0?rows[first-1]:null,top=parent?parent.y+parent.height+3:rows[first].y;
   const siblings=rows.slice(first,i+1).filter(r=>r.level===level+1);if(!siblings.length)continue;
   const bottom=siblings[siblings.length-1].y+17.5;if(bottom>top)guides.push({x:origin+level*step,top,bottom,ticks:siblings.map(r=>({y:r.y+17.5,endX:r.x-8}))});
  }
 }return guides;
}
export function connectionLine(connection,items,widthOf){
 const a=items.find(i=>i.id===connection.from),b=items.find(i=>i.id===connection.to);if(!a||!b)return null;
 const anchorPoint=(item,anchor)=>{const width=widthOf(item),height=35,points={n:[width/2,0],ne:[width,height*.25],e:[width,height/2],se:[width,height*.75],s:[width/2,height],sw:[0,height*.75],w:[0,height/2],nw:[0,height*.25]},point=points[anchor];return point?{x:item.x+point[0],y:item.y+point[1]}:{x:item.x+width/2,y:item.y+height/2};};
 const nearest=(from,to)=>{const dx=to.x-(from.x+widthOf(from)/2),dy=to.y-(from.y+17.5),angle=Math.atan2(dy,dx),names=['e','se','s','sw','w','nw','n','ne'];return names[((Math.round(angle/(Math.PI/4))+8)%8)];};
 const centerA={x:a.x+widthOf(a)/2,y:a.y+17.5},centerB={x:b.x+widthOf(b)/2,y:b.y+17.5};
 const start=anchorPoint(a,connection.fromAnchor||nearest(a,centerB)),end=anchorPoint(b,connection.toAnchor||nearest(b,centerA));
 return {x1:start.x,y1:start.y,x2:end.x,y2:end.y};
}

// Os deslocamentos de apresentação não alteram as posições armazenadas.
export function layoutReverses(items,widthOf){
 const result=items.map(i=>({...i}));
 for(const blockId of new Set(items.filter(i=>i.kind==='word'&&i.blockId).map(i=>i.blockId))){
  const words=items.filter(i=>i.kind==='word'&&i.blockId===blockId).sort((a,b)=>a.y-b.y||a.x-b.x),rows=[];
  for(const w of words){let row=rows[rows.length-1];if(!row||Math.abs(row.y-w.y)>1){row={y:w.y,words:[]};rows.push(row);}row.words.push(w);}
  let shiftY=0,previousBottom=-Infinity,previousNaturalBottom=-Infinity;
  for(const row of rows){
   let top=row.y,bottom=row.y+35;
   for(const w of row.words){const r=w.reverse;if(!r?.visible)continue;if(r.placement==='above')top=Math.min(top,w.y-32);if(r.placement==='below')bottom=Math.max(bottom,w.y+69);}
   const gap=Math.min(16,Math.max(0,row.y-previousNaturalBottom));shiftY=Math.max(shiftY,previousBottom+gap-top);previousBottom=bottom+shiftY;previousNaturalBottom=row.y+35;
   let shiftX=0;for(const w of row.words){const out=result.find(i=>i.id===w.id);out.x=w.x+shiftX;out.y=w.y+shiftY;const r=w.reverse;if(r?.visible&&r.placement==='replace'){const reverseWidth=widthOf({...w,text:r.text});shiftX+=Math.max(0,reverseWidth-widthOf(w));}}
  }
 }
 for(const note of result.filter(i=>i.kind==='note'&&i.anchorId)){
  const anchor=result.find(i=>i.id===note.anchorId&&i.kind==='word');
  if(anchor&&Number.isFinite(note.offsetX)&&Number.isFinite(note.offsetY)){note.x=anchor.x+note.offsetX;note.y=anchor.y+note.offsetY;}
 }
 return result;
}
