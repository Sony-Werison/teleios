const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {buildSync}=require('esbuild');
const load=name=>{
 const {outputFiles}=buildSync({entryPoints:[path.join(__dirname,'..',name)],bundle:true,format:'cjs',platform:'node',write:false});
 const module={exports:{}};new Function('module','exports','require',outputFiles[0].text)(module,module.exports,require);return module.exports;
};
const p=load('preachings.js'),merge=load('share-merge.js');
const today='2026-06-10',old={form_dataPregacao:'2026-02-08',form_locais:'Igreja Batista Central',sermonOutlineHtml:'<p>x</p>'};

test('data e local antigos viram o primeiro registro sem alterar nada',()=>{
  const copy=structuredClone(old),list=p.preachingsOf(old);
  assert.deepEqual(old,copy);
  assert.equal(list.length,1);assert.equal(list[0].date,'2026-02-08');assert.equal(list[0].place,'Igreja Batista Central');
  assert.equal(list[0].id,p.preachingsOf(old)[0].id,'o id é estável');
  assert.equal(p.preachingsOf({form_dataPregacao:'08/02/2026',form_locais:'A'})[0].date,'2026-02-08','data no formato antigo');
});
test('registrar outra pregação guarda a antiga e a mais recente fica como principal',()=>{
  const data=p.savePreaching(old,{date:'2026-05-03',place:'Igreja Nova',notes:'Tarde'},today);
  assert.equal(data.form_dataPregacao,'2026-05-03');assert.equal(data.form_locais,'Igreja Nova');assert.equal(data.preachingNotes,'Tarde');assert.equal(data.sermonOutlineHtml,'<p>x</p>');
  assert.deepEqual(p.preachingsOf(data).map(item=>[item.date,item.place]),[['2026-05-03','Igreja Nova'],['2026-02-08','Igreja Batista Central']]);
  const next=p.savePreaching(data,{date:'2026-07-01',place:'C'},today);
  assert.equal(next.form_dataPregacao,'2026-07-01','a marcada tem prioridade');
  assert.equal(p.savePreaching(next,{date:'2026-08-01',place:'D'},today).form_dataPregacao,'2026-07-01','a próxima vem antes');
  assert.equal(p.settlePreachings(p.savePreaching(next,{date:'2026-08-01',place:'D'},today),'2026-07-15').form_dataPregacao,'2026-08-01','quando passa, a seguinte assume');
});
test('local previsto sem data, ou data que não se entende, não se perde',()=>{
  const planned=p.savePreaching({form_locais:'Igreja Futura'},{date:'2026-01-04',place:'Outra'},today);
  assert.equal(planned.form_locais,'Igreja Futura');assert.equal(p.preachingsOf(planned).length,1);
  assert.equal(p.savePreaching({form_dataPregacao:'domingo à noite',form_locais:''},{date:'2026-01-04',place:'Outra'},today).form_dataPregacao,'domingo à noite');
  assert.equal(p.savePreaching({form_locais:'Igreja Futura'},{date:'2026-07-04',place:'igreja futura'},today).form_dataPregacao,'2026-07-04');
});
test('alterar e excluir',()=>{
  const data=p.savePreaching(old,{date:'2026-05-03',place:'Igreja Nova'},today),[first,second]=p.preachingsOf(data);
  const edited=p.savePreaching(data,{...second,date:'2026-02-09',notes:'Manhã'},today);
  assert.deepEqual(p.preachingsOf(edited).map(item=>item.date),['2026-05-03','2026-02-09']);assert.equal(p.preachingsOf(edited)[1].notes,'Manhã');
  const left=p.removePreaching(data,first.id,today);
  assert.equal(left.form_dataPregacao,'2026-02-08');assert.equal(left.preachings,undefined);
  assert.deepEqual(p.preachingsOf(p.removePreaching(left,second.id,today)),[]);
});
test('o aviso reconhece o mesmo lugar escrito de outro jeito e ignora o próprio registro',()=>{
  assert.equal(p.repeatWarning(old,{place:' igreja  batista central.'},today),'Este sermão já foi pregado em Igreja Batista Central: 08/02/2026.');
  assert.equal(p.repeatWarning(old,{place:'Igreja Batista'},today),'');assert.equal(p.repeatWarning(old,{place:''},today),'');
  assert.equal(p.repeatWarning(old,{id:p.preachingsOf(old)[0].id,place:old.form_locais},today),'');
  assert.match(p.repeatWarning(p.savePreaching(old,{date:'2026-07-01',place:old.form_locais},today),{place:old.form_locais},today,true),/já foi dada .*08\/02\/2026\. Esta aula já está marcada .*01\/07\/2026/);
});
test('trocar a data depois de pregar guarda a anterior',()=>{
  const after={...old,form_dataPregacao:'2026-07-05'};
  assert.equal(p.dateChangeKind(old,after,today),'next');
  assert.equal(p.dateChangeKind(old,{...old,form_dataPregacao:'2026-02-09'},today),'ask');
  assert.equal(p.dateChangeKind(after,{...old,form_dataPregacao:'2026-07-12'},today),'','remarcar não vira histórico');
  const kept=p.archivePreaching(old,after);
  assert.deepEqual(p.preachingsOf(kept).map(item=>item.date),['2026-07-05','2026-02-08']);
  assert.equal(p.repeatWarning(kept,{id:kept.preachingId,place:kept.form_locais},today),'Este sermão já foi pregado em Igreja Batista Central: 08/02/2026.');
});
test('registros feitos em dois aparelhos se juntam',()=>{
  const base=p.savePreaching(old,{date:'2026-06-01',place:'Z'},today),mine=p.savePreaching(base,{date:'2026-03-01',place:'X'},today),theirs=p.savePreaching(base,{date:'2026-04-01',place:'Y'},today);
  assert.deepEqual(p.preachingsOf(merge.merge3(base,mine,theirs)).map(item=>item.place),['Z','Y','X','Igreja Batista Central']);
  assert.deepEqual(merge.cleanRecord(mine).preachings,mine.preachings);
});
test('resumo e locais conhecidos',()=>{
  const data=p.savePreaching(old,{date:'2026-05-03',place:'Igreja Nova'},today);
  assert.equal(p.preachingSummary(data,today),'Pregado 2 vezes em 2 lugares');assert.equal(p.preachingSummary({},today),'');
  assert.equal(p.sameSpelling([{data}],'igreja  nova'),'Igreja Nova');assert.equal(p.sameSpelling([{data}],' Outra '),'Outra');
  assert.deepEqual(p.knownPlaces([{data},{data:{form_locais:'Igreja Nova'}}]),['Igreja Nova','Igreja Batista Central']);
});
