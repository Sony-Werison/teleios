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
