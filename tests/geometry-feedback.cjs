const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const geometry=()=>import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('geometry.js','utf8')).toString('base64'));
test('vertical curved arrows bend sideways and horizontal arrows bend upwards',async()=>{
 const {curveControl}=await geometry();
 assert.deepEqual(curveControl({},{x1:100,y1:20,x2:100,y2:300}),{x:40,y:160});
 assert.deepEqual(curveControl({},{x1:100,y1:20,x2:300,y2:20}),{x:200,y:-18});
});
test('dragged control point is preserved in both directions',async()=>{
 const {curveControl}=await geometry();assert.deepEqual(curveControl({bendX:210,bend:140},{x1:0,y1:0,x2:0,y2:300}),{x:210,y:140});
});
const flow=()=>import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('flow.js','utf8')).toString('base64'));
test('dragging the last word on a row left never pushes earlier words to negative x',async()=>{
 const {reflowAfterDrag}=await flow();
 const words=[
  {id:'w1',kind:'word',blockId:'b1',order:0,x:45,y:141,originX:45,originY:45,flowWidth:1000},
  {id:'w2',kind:'word',blockId:'b1',order:1,x:115,y:141,originX:45,originY:45,flowWidth:1000},
  {id:'w3',kind:'word',blockId:'b1',order:2,x:185,y:141,originX:45,originY:45,flowWidth:1000},
  {id:'w4',kind:'word',blockId:'b1',order:3,x:255,y:141,originX:45,originY:45,flowWidth:1000}
 ];
 const before=new Map(words.map(w=>[w.id,{...w}]));
 words[3].x=45;
 reflowAfterDrag(words,before,['w4'],{indentStep:48,lineStep:48},()=>60);
 assert.equal(words[0].x,45);
 assert.equal(words[1].x,115);
 assert.equal(words[2].x,185);
 assert.equal(words[3].x,255);
 assert.ok(words.every(w=>w.x>=45));
});
test('repairDiagramWordBounds shifts corrupted negative-x rows back to originX cleanly',async()=>{
 const {repairDiagramWordBounds}=await flow();
 const words=[
  {id:'w1',kind:'word',blockId:'b1',order:0,x:-165,y:141,originX:45,originY:45},
  {id:'w2',kind:'word',blockId:'b1',order:1,x:-95,y:141,originX:45,originY:45},
  {id:'w3',kind:'word',blockId:'b1',order:2,x:-25,y:141,originX:45,originY:45},
  {id:'w4',kind:'word',blockId:'b1',order:3,x:45,y:141,originX:45,originY:45},
  {id:'w5',kind:'word',blockId:'b1',order:4,x:93,y:189,originX:45,originY:45}
 ];
 assert.equal(repairDiagramWordBounds(words,()=>60),true);
 assert.equal(words[0].x,45);
 assert.equal(words[1].x,115);
 assert.equal(words[2].x,185);
 assert.equal(words[3].x,255);
 assert.equal(words[4].x,93);
 assert.equal(repairDiagramWordBounds(words,()=>60),false);
});

