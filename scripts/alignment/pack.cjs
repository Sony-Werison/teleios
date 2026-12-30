// Compacta as contagens do train.cpp na tabela que o app carrega.
// Uso: node scripts/alignment/pack.cjs <vocab.json> <contagens.txt> <tabela.json>
const {readFileSync,writeFileSync}=require('node:fs');
const [,,vocabFile,countsFile,outFile]=process.argv;
const {units,forms}=JSON.parse(readFileSync(vocabFile,'utf8'));
const encode=count=>Math.max(count>0?1:0,Math.round(4*Math.log2(count+1)));
const jumps=[],unitNone=new Float64Array(units.length),formNone=new Float64Array(forms.length),pairs=units.map(()=>[]);
const totals=new Float64Array(units.length),rows=[];
for(const line of readFileSync(countsFile,'utf8').split('\n')){
  const [kind,a,b,c]=line.split(' ');
  if(kind==='J')jumps.push(line.split(' ').slice(1).map(Number));
  else if(kind==='U')unitNone[a]=Number(b);
  else if(kind==='F')formNone[a]=Number(b);
  else if(kind==='C'){rows.push([Number(a),Number(b),Number(c)]);totals[a]+=Number(c)}
}
// Descarta coincidências raras: contagem quase nula ou desprezível para o lema.
const kept=rows.filter(([unit,,count])=>count>=.3&&count/totals[unit]>=.0002);
const used=[...new Set(kept.map(([,form])=>form))].sort((a,b)=>formNone[b]-formNone[a]||a-b);
const index=new Map(used.map((form,i)=>[form,i]));
for(const [unit,form,count] of kept)pairs[unit].push([index.get(form),encode(count)]);
const table={jumps:jumps.map(row=>row.map(value=>Number(value.toFixed(5)))),forms:used.map(form=>forms[form]).join(' '),formNull:used.map(form=>encode(formNone[form])),units:{}};
units.forEach((unit,i)=>{
  let last=0;
  const packed=pairs[i].sort((a,b)=>a[0]-b[0]).map(([form,count])=>{const text=`${(form-last).toString(36)} ${count.toString(36)}`;last=form;return text}).join(' ');
  table.units[unit]=[encode(unitNone[i]),packed];
});
writeFileSync(outFile,JSON.stringify(table));
console.log(outFile,units.length,'unidades,',used.length,'formas,',kept.length,'pares');
