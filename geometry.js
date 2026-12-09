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
export function connectionAnchorPoint(item,anchor,widthOf) {
 const width=widthOf(item),height=item.connectorHeight||35;
 const points={n:[width/2,0],ne:[width,height*.25],e:[width,height/2],se:[width,height*.75],
  s:[width/2,height],sw:[0,height*.75],w:[0,height/2],nw:[0,height*.25]};
 const [x,y]=points[anchor]||[width/2,height/2];
 return {x:item.x+x,y:item.y+y};
}

export function connectionLine(connection,items,widthOf){
 const a=items.find(i=>i.id===connection.from),b=items.find(i=>i.id===connection.to);if(!a||!b)return null;
 const nearest=(from,to)=>{const angle=Math.atan2(to.y-from.y,to.x-from.x),names=['e','se','s','sw','w','nw','n','ne'];return names[((Math.round(angle/(Math.PI/4))+8)%8)];};
 const centerA=connectionAnchorPoint(a,null,widthOf),centerB=connectionAnchorPoint(b,null,widthOf);
 const start=connectionAnchorPoint(a,connection.fromAnchor||nearest(centerA,centerB),widthOf);
 const end=connectionAnchorPoint(b,connection.toAnchor||nearest(centerB,centerA),widthOf);
 return {x1:start.x,y1:start.y,x2:end.x,y2:end.y};
}

// Treat visually consecutive words in the same passage and row as one mark.
export function wordDecorationRuns(items,widthOf,keyOf) {
  const words=items.filter(item=>item.kind==='word');
  const rows=[];
  for(const word of words.sort((a,b)=>a.y-b.y||a.x-b.x)){
    const row=rows.at(-1);
    if(row&&word.y-row[0].y<1.5)row.push(word);
    else rows.push([word]);
  }
  const runs=[];
  for(const row of rows){
    let run=null;
    for(const word of row.sort((a,b)=>a.x-b.x)){
      const key=keyOf(word);
      if(!key){run=null;continue;}
      const right=word.x+widthOf(word);
      if(run&&run.first.blockId===word.blockId&&run.key===key&&word.x>=run.right-2&&word.x<=run.right+18){
        run.last=word;
        run.right=Math.max(run.right,right);
      }else{
        run={key,first:word,last:word,right};
        runs.push(run);
      }
    }
  }
  return runs;
}

export function underlinePaths(left,right,y,style) {
  if(style==='wavy'){
    const points=[[left,y]];
    for(let x=left+4,i=0;x<right;x+=4,i++)points.push([x,y+(i%2===0?-1.3:1.3)]);
    points.push([right,y]);
    return [points];
  }
  const line=vertical=>[[left,vertical],[right,vertical]];
  return style==='double'?[line(y-2),line(y+1)]:[line(y)];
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

export function curveControl(connection,p){
 const vertical=Math.abs(p.y2-p.y1)>Math.abs(p.x2-p.x1);
 return {x:Number.isFinite(connection.bendX)?connection.bendX:vertical?Math.min(p.x1,p.x2)-60:(p.x1+p.x2)/2,
 y:Number.isFinite(connection.bend)?connection.bend:vertical?(p.y1+p.y2)/2:Math.min(p.y1,p.y2)-38};
}
