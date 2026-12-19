// Adapted from the user's supplied "Mapa da estrutura do sermão.html".
// Shadow DOM preserves the reference's columns, node geometry and interactions.
const template="<style>\n:host{--bg:#eef1f5;--pn:#fff;--tx:#1b2433;--mu:#5d6b82;--ln:#d5dbe5;--c0:#0f6b6b;--c1:#3b4ba8;--c2:#8a2f5a;--ac:#d99a0b;color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}\n@media(prefers-color-scheme:dark){:host(:not([data-theme=light])){--bg:#10151f;--pn:#1a2232;--tx:#e6ebf3;--mu:#93a1b8;--ln:#2d384d;--c0:#4fc0b8;--c1:#8f9cf0;--c2:#e58bb5;color-scheme:dark}}\n:host([data-theme=dark]){--bg:#10151f;--pn:#1a2232;--tx:#e6ebf3;--mu:#93a1b8;--ln:#2d384d;--c0:#4fc0b8;--c1:#8f9cf0;--c2:#e58bb5;color-scheme:dark}\n.map-shell{height:100%;margin:0}\n.map-shell{background:var(--bg);color:var(--tx);font:14px/1.4 var(--font-sans,Inter),system-ui,sans-serif;display:flex;flex-direction:column}\n.bar{display:flex;gap:10px;align-items:center;padding:10px 16px;background:var(--pn);border-bottom:1px solid var(--ln);flex-wrap:wrap}\nh1{font:600 21px Georgia,serif;margin:0}\n#st{color:var(--mu);flex:1;font-size:13px}\nbutton,select,input,textarea{font:inherit;color:inherit;background:var(--pn);border:1px solid var(--ln);border-radius:6px;padding:4px 10px}\nbutton,.btn{cursor:pointer}.btn{border:1px solid var(--ln);border-radius:6px;padding:4px 10px}\n.pri{background:var(--c1);color:#fff;border-color:var(--c1)}\nmain{flex:1;display:flex;min-height:0}\n#wrap{flex:1;overflow:auto}\n#cv-sizer{position:relative;min-width:100%}\n#cv{position:relative;display:inline-block;min-width:100%;transform-origin:top left}\n#cols{display:flex;gap:110px;padding:0 40px 60px;align-items:flex-start}\n.p0{--pc:var(--c0)}.p1{--pc:var(--c1)}.p2{--pc:var(--c2)}\n.col{width:270px;flex:none}\n.ch{position:sticky;top:0;z-index:3;background:var(--bg);padding:12px 0 8px;border-bottom:3px solid var(--pc)}\n.ch b{font:600 18px Georgia,serif;display:block}.ch small{color:var(--mu)}\n.g{margin-top:16px}\n.gh{display:flex;align-items:center;gap:6px;font-weight:600;font-size:12.5px;color:var(--mu);margin-bottom:6px}\n.gh span{flex:1}.gh select,.gh button{font-size:12px;padding:2px 6px}\n.n{position:relative;background:var(--pn);border:1px solid var(--ln);border-left:4px solid var(--pc);border-radius:6px;padding:7px 14px 7px 9px;margin-bottom:8px;cursor:pointer;font-size:12.5px;z-index:2}\n.t{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}\n.n.s{outline:2px solid var(--ac)}.n.over{outline:2px dashed var(--ac)}\n.dim .n:not(.s):not(.r){opacity:.5}\n.h{position:absolute;right:-8px;top:50%;margin-top:-7px;width:14px;height:14px;border-radius:50%;background:var(--pc);border:2px solid var(--pn);cursor:crosshair;touch-action:none}\n#ed{position:absolute;left:0;top:0;pointer-events:none;z-index:1}\npath.e{fill:none;stroke-width:1.6;opacity:.4}path.e.hi{opacity:1;stroke-width:2.8}\n.dim path.e:not(.hi){opacity:.08}\npath.hit{fill:none;stroke:transparent;stroke-width:12;pointer-events:stroke;cursor:pointer}\npath.tmp{fill:none;stroke:var(--ac);stroke-width:2.5;stroke-dasharray:6 4}\naside{width:300px;flex:none;border-left:1px solid var(--ln);background:var(--pn);padding:14px;overflow:auto}\naside h3{font:600 17px Georgia,serif;margin:0 0 8px}aside h4{margin:14px 0 4px;font-size:13px;color:var(--mu)}\naside label{display:block;font-size:12px;color:var(--mu);margin-top:8px}\naside textarea,aside input,aside select{width:100%;box-sizing:border-box}\n.rl{display:flex;gap:6px;align-items:flex-start;margin:3px 0;font-size:12.5px}\n.rl span{flex:1;cursor:pointer;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}\n.dg{margin-top:14px;color:#b3261e;border-color:currentColor}\n.mu{color:var(--mu);font-size:13px}\n#toast{position:fixed;left:50%;bottom:calc(20px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:var(--tx);color:var(--bg);padding:8px 14px;border-radius:8px;opacity:0;transition:opacity .2s;pointer-events:none;z-index:9}\n:focus-visible{outline:2px solid var(--ac);outline-offset:1px}\n@media(max-width:760px){main{flex-direction:column}aside{width:auto;max-height:38%;border-left:0;border-top:1px solid var(--ln)}.bar{padding:6px 8px;gap:6px}#st{font-size:11px}}\n\n:host{display:block;height:100%;min-height:0}*{box-sizing:border-box}.map-shell{min-height:0}.ch{display:flex;align-items:center;gap:8px}.ch>div{flex:1;min-width:0}.stage-edit-title{flex:1;min-width:0;text-align:left;background:transparent;border:0;padding:0;color:inherit;cursor:pointer}.stage-edit-title:hover b{color:var(--pc)}button:disabled{opacity:.4;cursor:default}.n:focus-visible{outline:2px solid var(--ac)}\n</style><div class=\"map-shell\">\n<div class=\"bar\"><h1>Mapa da estrutura do sermão</h1><span id=\"st\"></span>\n<label class=\"btn\">Importar JSON<input id=\"imp\" type=\"file\" accept=\".json,application/json\" hidden></label>\n<button id=\"exp\">Exportar JSON</button></div>\n<main><div id=\"wrap\"><div id=\"cv-sizer\"><div id=\"cv\"><svg id=\"ed\"></svg><div id=\"cols\"></div></div></div></div><aside id=\"ins\"></aside></main>\n<div id=\"toast\" role=\"status\" aria-live=\"polite\"></div>\n</div>";
export function mountStructureMap(host,{structure,profile,onChange=()=>{},onImport=()=>{},onExport,dark=false,readOnly=false,hideTransfer=false}){
const root=host.attachShadow({mode:'open'}),events=new AbortController();
const addEventListener=(type,listener)=>window.addEventListener(type,event=>{if(host.isConnected&&host.getClientRects().length)listener(event)},{signal:events.signal});
host.dataset.theme=dark?'dark':'light';root.innerHTML=template;
root.querySelector('style').textContent+=`
 .bar{padding:6px 12px;gap:8px}.bar h1{display:none}
 .ch{margin-inline:-55px;padding-inline:55px}
 #wrap{cursor:grab}#wrap.is-panning{cursor:grabbing;user-select:none}

 :host{display:flex;flex-direction:column;width:100%;height:100%;max-width:none;min-width:0}
 .map-shell{display:flex;flex:1 1 auto;width:100%;height:100%;min-width:0;min-height:0;flex-direction:column}
 main{display:flex;flex:1 1 auto;width:100%;min-width:0;min-height:0}
 #wrap{display:block;flex:1 1 auto;width:100%;min-width:0;min-height:0;overflow:auto;overflow-x:auto;overscroll-behavior:contain;touch-action:pan-x pan-y}
 main{min-width:0}
 #wrap{min-width:0}
 #wrap{scrollbar-width:thin;scrollbar-color:var(--mu) transparent}
 #wrap::-webkit-scrollbar{width:10px;height:10px}
 #wrap::-webkit-scrollbar-thumb{border:2px solid var(--bg);border-radius:8px;background:var(--mu)}
 #cv{width:max-content;min-width:100%}
 #cols{width:max-content;min-width:100%;justify-content:flex-start;padding-right:64px}
 #cols{gap:64px;padding:0 112px 30px 20px}
 .ch{margin-inline:0;padding-inline:0}
 aside[hidden],[hidden]{display:none!important}
 #ins{position:relative;min-width:0;overflow-x:auto;width:min(300px,40%)}#ins h3{padding-right:32px}
 #close-inspector{position:absolute;top:8px;right:8px;width:28px;height:28px;padding:0}
 .gh .group-edit{flex:1;text-align:left;white-space:normal;border:0;padding:2px 0;background:transparent;font-weight:600;color:var(--mu)}
 .add-group{margin-top:12px;width:100%;text-align:left}
.ins-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:16px}
.ins-actions button{min-width:0;min-height:34px;padding:6px 9px;border:1px solid var(--ln);border-radius:7px;background:var(--pn);color:var(--tx);font-size:12px;font-weight:600;line-height:1.25;white-space:normal;transition:background .12s,border-color .12s,color .12s}
.ins-actions button:hover:not(:disabled){border-color:var(--c1);background:color-mix(in srgb,var(--c1) 10%,var(--pn))}
.ins-actions button.dg{border-color:color-mix(in srgb,#b3261e 35%,var(--ln));background:transparent;color:#b3261e}
.ins-actions button.dg:hover:not(:disabled){border-color:#b3261e;background:color-mix(in srgb,#b3261e 9%,var(--pn))}
.ins-actions button:disabled{opacity:.45}
 .ins-check{display:flex;gap:8px;align-items:center}.ins-check input{width:auto}
 #cols.is-dragging-card{user-select:none}
 .n{transition:opacity .15s ease,transform .15s ease,box-shadow .15s ease}
 .n.is-drag-source{opacity:.22;border-style:dashed;background:transparent;transform:scale(.98);box-shadow:none}
 .n.is-drag-source .h{opacity:0;pointer-events:none}
 .drag-ghost{position:fixed;z-index:50;pointer-events:none;margin:0;background:var(--pn);border:1px solid var(--ac);border-left:4px solid var(--pc);border-radius:6px;padding:7px 14px 7px 9px;font-size:12.5px;color:var(--tx);opacity:.94;transform:scale(1.03) rotate(1.2deg);box-shadow:0 16px 36px rgba(0,0,0,.28),0 0 0 1px color-mix(in srgb,var(--ac) 35%,transparent);transition:transform .12s ease,box-shadow .12s ease;will-change:left,top}
 .g{position:relative;border-radius:8px;transition:background .12s ease,opacity .15s ease}
 .g.is-drop-target{background:color-mix(in srgb,var(--pc) 8%,transparent)}
 .g.is-drag-source{opacity:.24;outline:1px dashed var(--ln)}
 .col{border-radius:10px;transition:background .12s ease}
 .col.is-drop-target{background:color-mix(in srgb,var(--pc) 5%,transparent)}
 .section-drag-ghost{position:fixed;z-index:50;pointer-events:none;margin:0;background:var(--pn);border:1px solid var(--ac);border-left:4px solid var(--pc);border-radius:8px;padding:8px 12px;font-size:12.5px;font-weight:600;color:var(--tx);display:flex;align-items:center;justify-content:space-between;gap:10px;opacity:.95;transform:scale(1.02) rotate(.8deg);box-shadow:0 16px 36px rgba(0,0,0,.28),0 0 0 1px color-mix(in srgb,var(--ac) 35%,transparent);will-change:left,top}
 .section-drag-ghost small{font-weight:400;color:var(--mu);font-size:11.5px}
 .drop-indicator{position:relative;height:3px;margin:4px 0 6px;border-radius:999px;background:var(--ac);box-shadow:0 0 8px color-mix(in srgb,var(--ac) 65%,transparent);pointer-events:none}
 .drop-indicator::before,.drop-indicator::after{content:"";position:absolute;top:50%;width:7px;height:7px;border-radius:50%;background:var(--ac);transform:translateY(-50%)}
 .drop-indicator::before{left:-3px}.drop-indicator::after{right:-3px}
`;
if(readOnly)root.querySelector('style').textContent+=`#add-stage,.gh>button,.add-group,.n .h,#ins,#imp,#exp,.bar .btn{display:none!important}.stage-edit-title{cursor:default;pointer-events:none}.bar{justify-content:flex-start}.n{cursor:default;user-select:text}.n.s{outline:none}
`;
else if(hideTransfer)root.querySelector('style').textContent+=`#imp,#exp,.bar .btn{display:none!important}.bar{justify-content:flex-start}
`;
let D,P,S,nodes,map,sel=null,highlightId=null,gsel={},drag=null,lastE=[],armed=false,panDrag=null,cardDrag=null,sectionDrag=null,suppressClick=false;
let mapScale=1,fitToWidth=window.innerWidth<=768;
const $=s=>root.querySelector(s),NS='http://www.w3.org/2000/svg';
$('.bar').insertAdjacentHTML('beforeend','<button type="button" id="fit-toggle" hidden>100%</button><button type="button" id="add-stage" class="pri">+ Etapa</button>');
const applyMapScale=()=>{
 const cv=$('#cv'),sizer=$('#cv-sizer'),wrap=$('#wrap'),toggle=$('#fit-toggle');
 if(!cv||!sizer||!wrap)return;
 const natW=cv.offsetWidth,natH=cv.offsetHeight;
 const wrapW=wrap.clientWidth;
 const canFit=wrapW>0&&natW>wrapW+4;
 if(fitToWidth&&canFit){
  mapScale=Math.max(0.22,Math.min(1,wrapW/natW));
 }else{
  mapScale=1;
 }
 cv.style.transform=mapScale<0.999?`scale(${mapScale})`:'';
 sizer.style.width=mapScale<0.999?`${Math.ceil(natW*mapScale)}px`:'';
 sizer.style.height=mapScale<0.999?`${Math.ceil(natH*mapScale)}px`:'';
 if(toggle){
  toggle.hidden=!canFit;
  toggle.textContent=fitToWidth?'100%':'Ajustar';
  toggle.title=fitToWidth?'Exibir em tamanho real (100%)':'Ajustar à largura da tela';
 }
};
$('#fit-toggle').onclick=()=>{fitToWidth=!fitToWidth;applyMapScale();draw()};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function toast(m){const t=$('#toast');t.textContent=m;t.style.opacity=1;clearTimeout(t.t);t.t=setTimeout(()=>t.style.opacity=0,2200)}
function load(d){D=d;P=D.profiles.find(p=>p.id===D.activeId)||D.profiles[0];S=P.structure;gsel={};
 for(const stage of S.stages)for(const group of stage.groups){
  const bank=group.genreQuestions||S.genreQuestions?.[group.genreBlock]||{};const fields=[...(group.fields||[]),...Object.values(bank).flat()];
  for(const field of fields){field.relatedQuestions=[...new Set([...(field.relatedQuestions||[]),...(field.dependsOn||[]),...(field.refs||[])])];delete field.dependsOn;delete field.refs}
 }
 for(const stage of S.stages)for(const group of stage.groups||[])if(group.genreBlock){const q=group.genreQuestions||S.genreQuestions?.[group.genreBlock]||{};gsel[group.id]=q.nar?'nar':Object.keys(q)[0]||(S.genres?.nar?'nar':Object.keys(S.genres||{})[0])}
 sel=null;render()}
function build(){nodes=[];map=Object.create(null);
 const add=(f,arr,si,g,k)=>{const n={f,arr,si,g,k,o:nodes.length,id:f.id};nodes.push(n);map[f.id]=n};
 S.stages.forEach((st,si)=>st.groups.forEach(g=>{
  if(g.genreBlock){const q=g.genreQuestions||S.genreQuestions?.[g.genreBlock]||{};for(const k in q)q[k].forEach(f=>add(f,q[k],si,g,k));(g.fields||[]).forEach(f=>add(f,g.fields,si,g))}
  else(g.fields||(g.fields=[])).forEach(f=>add(f,g.fields,si,g))}))}
const vis=n=>!n.k||n.k===gsel[n.g.id];
const res=r=>map[r]||map[r.replace('*','{n}')];
const isDark=()=>host.dataset.theme==='dark';
const stageColor=(si,total=S?.stages?.length||1)=>{
 const hue=total<=1?0:Math.round((si/total)*305);
 if(isDark())return `hsl(${hue} 78% 66%)`;
 const lightness=hue>=40&&hue<=85?36:42;
 return `hsl(${hue} 72% ${lightness}%)`;
};
function edges(){const E=[];nodes.forEach(n=>(n.f.relatedQuestions||[]).forEach(r=>{const t=res(r);
 if(t&&t!==n&&vis(n)&&vis(t))E.push({t,n,r,k:n.id+'>'+r})}));return E}
function render(updateInspector=true){build();
 $('#cols').innerHTML=S.stages.map((st,si)=>{const partIndex=(S.parts||[]).findIndex(x=>x.id===st.part);
  return `<section class="col" style="--pc:${stageColor(si)}"><div class="ch"><button type="button" class="stage-edit-title" data-edit-stage="${si}" title="Editar etapa"><b>${esc(st.title)}</b><small>${esc(((S.parts||[])[partIndex]||{}).title||'')}</small></button></div>`+
  st.groups.map((g,gi)=>`<div class="g" data-si="${si}" data-gi="${gi}"><div class="gh"><button type="button" class="group-edit" data-edit-group="${si}.${gi}" title="Editar seção">${esc(g.title)}${g.repeat?' (repete)':''}</button>`+
  (g.genreBlock?`<select data-b="${esc(g.id)}" aria-label="Gênero">${Object.entries(S.genres||{}).map(([k,v])=>`<option value="${esc(k)}"${k===gsel[g.id]?' selected':''}>${esc(v)}</option>`).join('')}</select>`:'')+
  `<button data-add="${si}.${gi}">+ item</button></div>`+
  nodes.filter(n=>n.g===g&&vis(n)).map(n=>`<div class="n" role="button" tabindex="0" data-id="${esc(n.id)}"><div class="t">${n.f.type==='checkbox'?'☐ ':''}${esc(n.f.label)}</div><i class="h" title="Arraste até outro item para ligar"></i></div>`).join('')+'</div>').join('')+`<button type="button" class="add-group" data-add-group="${si}">+ Seção</button></section>`}).join('');
 if(updateInspector)sync();else{draw();onChange(S)}}
function draw(){const E=lastE=edges(),activeId=highlightId||sel?.id,sn=activeId&&map[activeId],inc=new Set(),els={};
 root.querySelectorAll('.n').forEach(e=>els[e.dataset.id]=e);
 E.forEach(e=>{e.hi=(sn&&(e.n===sn||e.t===sn))||(sel&&sel.e===e.k);if(e.hi){inc.add(e.n);inc.add(e.t)}});
 $('#cv').classList.toggle('dim',!!(sn||sel?.e));
 for(const id in els){const n=map[id];els[id].classList.toggle('s',n===sn);els[id].classList.toggle('r',inc.has(n)&&n!==sn)}
 applyMapScale();
 const cv=$('#cv'),cr=cv.getBoundingClientRect(),svg=$('#ed'),s=mapScale||1;
 svg.setAttribute('width',cv.offsetWidth);svg.setAttribute('height',cv.offsetHeight);
 const pos=n=>{const r=els[n.id].getBoundingClientRect();return{l:(r.left-cr.left)/s,r:(r.right-cr.left)/s,y:(r.top-cr.top+r.height/2)/s}};
 svg.innerHTML=E.map(e=>{const a=pos(e.t),b=pos(e.n);let d;
  if(a.r+20<b.l){const k=Math.max(40,(b.l-a.r)/2);d=`M${a.r} ${a.y}C${a.r+k} ${a.y} ${b.l-k} ${b.y} ${b.l} ${b.y}`}
  else{const k=40+Math.min(80,Math.abs(a.y-b.y)/8);d=`M${a.r} ${a.y}C${a.r+k} ${a.y} ${b.r+k} ${b.y} ${b.r} ${b.y}`}
  return `<path class="e${e.hi?' hi':''}" d="${d}" stroke="${stageColor(e.n.si)}"/><path class="hit" d="${d}" data-k="${esc(e.k)}"><title>${esc(e.n.f.label)} depende de ${esc(e.t.f.label)}</title></path>`}).join('');
 $('#st').textContent=nodes.length+' itens · '+E.length+' ligações visíveis'}
const list=(a,s)=>a.length?a.map(e=>`<div class="rl"><span data-go="${esc(e[s].id)}">${esc(e[s].f.label)}</span><button data-rm="${esc(e.k)}" aria-label="Remover ligação">×</button></div>`).join(''):'<div class="mu">nenhuma</div>';
function insp(){const a=$('#ins'),n=sel&&sel.id&&map[sel.id],E=lastE;armed=false;
 const stage=sel?.stage!==undefined?S.stages[sel.stage]:null,group=stage&&sel.group!==undefined?stage.groups[sel.group]:null;
 a.hidden=!n&&!stage&&!(sel?.e&&E.some(edge=>edge.k===sel.e));
 const passageModeOptions=mode=>[['none','Indiferente'],['books','Livro'],['passages','Passagem']].map(([value,label])=>`<option value="${value}" ${(mode||'none')===value?'selected':''}>${label}</option>`).join('');
 if(group){const stageMode=stage.passageTabMode&&stage.passageTabMode!=='none';const repeatDisabled=Boolean(group.repeat?.sameAs&&!group.repeat?.key);const defaultUnit=group.id==='aplicacoes'?'Aplicação':group.id==='oracaoPonto'?'Oração':group.id==='pontos'?'Ponto':'';const unitValue=group.repeat?.itemLabel??defaultUnit;a.innerHTML=`<h3>Seção</h3><label>Nome<input data-meta="title" value="${esc(group.title||'')}"></label><label>Descrição<textarea data-meta="hint">${esc(group.hint||'')}</textarea></label>${stageMode?`<p class="mu">A etapa já define a referência por ${stage.passageTabMode==='books'?'livro':'passagem'}. Para configurar esta seção separadamente, desative essa opção na etapa.</p>`:`<label>Esta seção se refere a<select data-meta="passageTabMode">${passageModeOptions(group.passageTabMode)}</select></label>`}<label class="ins-check"><input type="checkbox" id="repeat-add-button" ${group.repeat?.key&&group.repeat.showAddButton!==false?'checked':''} ${repeatDisabled?'disabled':''}>Exibir botão Adicionar nesta seção</label><label id="repeat-item-label-wrap" ${group.repeat?.key?'':'hidden'}>Nome da unidade que se repete<input id="repeat-item-label" value="${esc(unitValue)}" placeholder="Ex.: Ponto, Aplicação"></label>${repeatDisabled?'<p class="mu">Esta seção segue a repetição de outra seção.</p>':''}<div class="ins-actions"><button type="button" data-meta-action="up" ${sel.group===0?'disabled':''}>Mover acima</button><button type="button" data-meta-action="down" ${sel.group===stage.groups.length-1?'disabled':''}>Mover abaixo</button><button type="button" data-meta-action="delete" class="dg">Excluir seção</button></div>`}
 else if(stage){a.innerHTML=`<h3>Etapa</h3><label>Nome<input data-meta="title" value="${esc(stage.title)}"></label><label>Nome curto<input data-meta="navLabel" value="${esc(stage.navLabel||'')}"></label><label>Orientação<textarea data-meta="intro">${esc(stage.intro||'')}</textarea></label><label>Esta etapa se refere a<select data-meta="passageTabMode">${passageModeOptions(stage.passageTabMode)}</select></label><div class="ins-actions"><button type="button" data-meta-action="add-group">+ Seção</button><button type="button" data-meta-action="up" ${sel.stage===0?'disabled':''}>Mover à esquerda</button><button type="button" data-meta-action="down" ${sel.stage===S.stages.length-1?'disabled':''}>Mover à direita</button><button type="button" data-meta-action="delete" class="dg" ${S.stages.length===1?'disabled':''}>Excluir etapa</button></div>`}
 else if(n){const f=n.f;a.innerHTML=`<h3>Item</h3><label>Texto</label><textarea id="il" rows="5">${esc(f.label)}</textarea><label>Descrição</label><textarea id="ih" rows="3" placeholder="Orientação opcional">${esc(f.hint||'')}</textarea><label>Id</label><input id="ii" value="${esc(f.id)}">`+
  (f.type==='text'||f.type==='checkbox'?`<label>Tipo</label><select id="it"><option${f.type==='text'?' selected':''}>text</option><option${f.type==='checkbox'?' selected':''}>checkbox</option></select>`:'')+
  `<h4>Depende de</h4>${list(E.filter(e=>e.n===n),'t')}<h4>Alimenta</h4>${list(E.filter(e=>e.t===n),'n')}<button id="idl" class="dg">Excluir item</button>`}
 else if(sel&&sel.e){const e=E.find(x=>x.k===sel.e);a.innerHTML=e?`<h3>Ligação</h3><p><b>${esc(e.n.f.label)}</b></p><p class="mu">depende de</p><p><b>${esc(e.t.f.label)}</b></p><button data-rm="${esc(e.k)}" class="dg">Remover ligação</button>`:''}
 else a.replaceChildren();
 if(group){const genreLabel=document.createElement('label');genreLabel.className='ins-check';genreLabel.innerHTML='<input type="checkbox" data-genre-related '+(group.genreBlock?'checked':'')+'>Perguntas relacionadas ao g&ecirc;nero liter&aacute;rio';a.querySelector('[data-meta="hint"]')?.closest('label')?.after(genreLabel)}
 if(!a.hidden)a.insertAdjacentHTML('afterbegin','<button type="button" id="close-inspector" aria-label="Fechar painel de edição" title="Fechar painel de edição">×</button>');
}
function sync(){draw();insp();onChange(S)}
function pick(o){if(!o&&root.activeElement?.matches('.n'))root.activeElement.blur();sel=o;highlightId=null;sync()}
function rmEdge(k){const e=lastE.find(x=>x.k===k);if(!e)return;const q=e.n.f.relatedQuestions,i=q.indexOf(e.r);if(i>=0)q.splice(i,1);sel=null;sync()}
function link(a,b,tog){if(a===b)return;
 if(a.k&&b.k&&a.k!==b.k)return toast('Itens de gêneros diferentes não se ligam');
 const[t,n]=a.o>b.o?[b,a]:[a,b],q=n.f.relatedQuestions||(n.f.relatedQuestions=[]),i=q.findIndex(r=>res(r)===t);
 if(i>=0){if(tog){q.splice(i,1);sel={id:a.id};sync()}else{toast('Essa ligação já existe');pick({e:n.id+'>'+q[i]})}return}
 let raw=t.id;if(raw.includes('{n}')&&t.g!==n.g)raw=raw.replace('{n}','*');
 q.push(raw);pick({e:n.id+'>'+raw});toast('Ligação criada')}
const manuallyNamedNodeIds=new Set();
function addNode(si,gi){const g=S.stages[si].groups[gi];let arr;
 if(g.genreBlock){if(!g.genreQuestions)g.genreQuestions=JSON.parse(JSON.stringify(S.genreQuestions?.[g.genreBlock]||{}));const q=g.genreQuestions,k=gsel[g.id]||Object.keys(q)[0]||(S.genres?.nar?'nar':Object.keys(S.genres||{})[0]||'nar');arr=q[k]||(q[k]=[])}else arr=g.fields||(g.fields=[]);
 let i=1,id;do id='novo-item-'+i++;while(map[id]);
 arr.push(g.genreBlock?{id,label:'Novo item',relatedQuestions:[]}:{id,type:'text',label:'Novo item',relatedQuestions:[]});
 render();sel={id};sync();const el=root.querySelector(`.n[data-id="${id}"]`);el&&el.scrollIntoView({block:'center'});
 const l=$('#il');l&&(l.focus(),l.select())}
function delNode(n){nodes.forEach(m=>{if(m.f.relatedQuestions)m.f.relatedQuestions=m.f.relatedQuestions.filter(r=>res(r)!==n)});
 n.arr.splice(n.arr.indexOf(n.f),1);sel=null;render()}
function newId(prefix){const used=new Set([...S.stages.map(stage=>stage.id),...S.stages.flatMap(stage=>stage.groups.map(group=>group.id)),...nodes.map(node=>node.id)]);let i=1;while(used.has(prefix+i))i++;return prefix+i}
function addGroup(si){S.stages[si].groups.push({id:newId('nova-secao-'),title:'Nova seção',fields:[]});sel={stage:si,group:S.stages[si].groups.length-1};render();const input=$('#ins [data-meta="title"]');if(input){input.focus();input.select()}}
$('#add-stage').onclick=()=>{S.stages.push({id:newId('nova-etapa-'),title:'Nova etapa',navLabel:'Nova etapa',intro:'',groups:[]});sel={stage:S.stages.length-1};render();const input=$('#ins [data-meta="title"]');if(input){input.focus();input.select()}};
function removeGroups(groups){const removed=new Set(nodes.filter(node=>groups.includes(node.g)).map(node=>node.id));for(const node of nodes)node.f.relatedQuestions=(node.f.relatedQuestions||[]).filter(reference=>!removed.has(res(reference)?.id));for(const stage of S.stages)for(const group of stage.groups)if(group.repeat?.sameAs&&groups.some(item=>item.repeat?.key===group.repeat.sameAs))delete group.repeat.sameAs}
$('#cols').addEventListener('click',e=>{
 if(suppressClick){suppressClick=false;return}
 const stageButton=e.target.closest('[data-edit-stage]');if(stageButton)return pick({stage:Number(stageButton.dataset.editStage)});
 const groupButton=e.target.closest('[data-edit-group]');if(groupButton){const[si,gi]=groupButton.dataset.editGroup.split('.').map(Number);return pick({stage:si,group:gi})}
 const addSection=e.target.closest('[data-add-group]');if(addSection)return addGroup(Number(addSection.dataset.addGroup));
 const ad=e.target.closest('[data-add]');if(ad){const[a,b]=ad.dataset.add.split('.');return addNode(+a,+b)}
 if(e.target.closest('select')||e.target.closest('.h'))return;
 const el=e.target.closest('.n');if(!el)return pick(null);
 const n=map[el.dataset.id];
 if(e.shiftKey&&sel&&sel.id&&map[sel.id])link(map[sel.id],n,true);else pick({id:n.id})});
$('#cols').addEventListener('change',e=>{const b=e.target.dataset.b;if(b){gsel[b]=e.target.value;sel=null;render()}});
$('#ed').addEventListener('click',e=>{const k=e.target.dataset&&e.target.dataset.k;if(k)pick({e:k})});
$('#ins').addEventListener('input',e=>{
 if(e.target.id==='repeat-item-label'&&sel?.group!==undefined){const g=S.stages[sel.stage].groups[sel.group];if(g.repeat){g.repeat.itemLabel=e.target.value;onChange(S)}return}
 if(e.target.dataset.meta&&sel?.stage!==undefined){const stage=S.stages[sel.stage],target=sel.group!==undefined?stage.groups[sel.group]:stage;const prop=e.target.dataset.meta,previousTitle=target.title;target[prop]=e.target.value;
  if(sel.group===undefined&&prop==='title'&&(!stage.navLabel||stage.navLabel===previousTitle)){stage.navLabel=e.target.value;const navInput=$('#ins [data-meta="navLabel"]');if(navInput)navInput.value=e.target.value}
  const position=$('#wrap').scrollTop;
  if(prop==='passageTabMode'&&sel.group===undefined&&e.target.value!=='none')for(const section of stage.groups)section.passageTabMode='none';
  render(false);$('#wrap').scrollTop=position;return}
 const n=sel&&map[sel.id];if(!n)return;
 if(e.target.id==='ih'){n.f.hint=e.target.value;onChange(S);return}
 if(e.target.id!=='il')return;
 n.f.label=e.target.value;
 if(!manuallyNamedNodeIds.has(n.id)){
  const base=(n.f.label||'Novo item').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'novo-item';
  let candidate=base,suffix=2;
  while(map[candidate]&&map[candidate].id!==n.id)candidate=`${base}-${suffix++}`;
  if(candidate!==n.id){
   const old=n.id;
   nodes.forEach(m=>{if(m.f.relatedQuestions)m.f.relatedQuestions=m.f.relatedQuestions.map(r=>r===old?candidate:r===old.replace('{n}','*')?candidate.replace('{n}','*'):r)});
   n.f.id=candidate;n.id=candidate;sel={id:candidate};
   n.arr[n.arr.indexOf(n.f)].id=candidate;
   delete map[old];map[candidate]=n;
   const idInput=$('#ii');if(idInput)idInput.value=candidate;
   root.querySelectorAll('.n').forEach(node=>{if(node.dataset.id===old)node.dataset.id=candidate});
  }
 }
 const t=root.querySelector(`.n[data-id="${CSS.escape(n.id)}"] .t`);
 if(t)t.textContent=(n.f.type==='checkbox'?'☐ ':'')+n.f.label;draw()});
$('#ins').addEventListener('focusin',e=>{if(e.target.matches?.('[data-meta="title"]')&&(e.target.value==='Nova etapa'||e.target.value==='Nova seção'))setTimeout(()=>{if(root.activeElement===e.target)e.target.select()},0)});
$('#ins').addEventListener('change',e=>{
 if(e.target.matches('[data-genre-related]')&&sel?.group!==undefined){const group=S.stages[sel.stage].groups[sel.group];if(e.target.checked){group.genreBlock||=Object.keys(S.genreQuestions||{})[0]||'passagem';group.genreQuestions||={};gsel[group.id]||=(S.genres?.nar?'nar':Object.keys(S.genres||{})[0])}else group.genreBlock='';render();return}
 if(e.target.id==='repeat-add-button'&&sel?.group!==undefined){
  const group=S.stages[sel.stage].groups[sel.group];
  if(e.target.checked){
    if(!group.repeat)group.repeat={key:group.id||'item',min:1,max:12,default:1,as:'n',showAddButton:true};
    else{group.repeat.key||=group.id||'item';group.repeat.min??=1;group.repeat.max??=12;group.repeat.default??=1;group.repeat.as||='n';group.repeat.showAddButton=true;}
  }else if(group.repeat){
    group.repeat.showAddButton=false;
  }
  const wrap=$('#repeat-item-label-wrap');
  if(wrap){
   wrap.hidden=!group.repeat?.key;
   if(e.target.checked&&!group.repeat?.itemLabel)$('#repeat-item-label')?.focus();
  }
  onChange(S);
  return;
 }
 const n=sel&&map[sel.id];if(!n)return;
 if(e.target.id==='it'){n.f.type=e.target.value;render()}
 if(e.target.id==='ii'){const nw=e.target.value.trim(),old=n.id;
  if(!nw||/[\s"'\\]/.test(nw)||(nw!==old&&map[nw])){toast('Id inválido ou já usado');e.target.value=old;return}
  manuallyNamedNodeIds.add(nw);
  nodes.forEach(m=>{if(m.f.relatedQuestions)m.f.relatedQuestions=m.f.relatedQuestions.map(r=>r===old?nw:r===old.replace('{n}','*')?nw.replace('{n}','*'):r)});
  n.f.id=nw;sel={id:nw};render()}});
$('#ins').addEventListener('click',e=>{const t=e.target,n=sel&&map[sel.id];
 if(t.id==='close-inspector')return pick(null);
 if(t.dataset.metaAction&&sel?.stage!==undefined){const si=sel.stage,gi=sel.group,stage=S.stages[si],group=gi!==undefined?stage.groups[gi]:null,action=t.dataset.metaAction;
  if(action==='add-group')return addGroup(si);
  if(action==='delete'){
   if(!armed){armed=true;t.textContent='Clique de novo para confirmar';return}
   if(group){removeGroups([group]);stage.groups.splice(gi,1)}else{if(S.stages.length===1)return;removeGroups(stage.groups);S.stages.splice(si,1);for(const part of S.parts||[])part.stages=(part.stages||[]).filter(id=>id!==stage.id)}sel=null;
  }else{const collection=group?stage.groups:S.stages,index=group?gi:si,next=index+(action==='up'?-1:1);if(next<0||next>=collection.length)return;[collection[index],collection[next]]=[collection[next],collection[index]];sel=group?{stage:si,group:next}:{stage:next}}
  render();return;
 }
 if(t.dataset.rm)return rmEdge(t.dataset.rm);
 if(t.dataset.go)return pick({id:t.dataset.go});
 if(t.id==='idl'&&n){if(!armed){armed=true;t.textContent='Clique de novo para confirmar'}else delNode(n)}});
const wrap=$('#wrap');
wrap.addEventListener('pointerdown',event=>{if(event.pointerType!=='mouse'||event.button!==1||event.target.closest('button,input,textarea,select'))return;event.preventDefault();panDrag={pointerId:event.pointerId,x:event.clientX,y:event.clientY,left:wrap.scrollLeft,top:wrap.scrollTop};wrap.classList.add('is-panning');try{wrap.setPointerCapture(event.pointerId)}catch{}});
wrap.addEventListener('pointermove',event=>{if(!panDrag||event.pointerId!==panDrag.pointerId)return;event.preventDefault();wrap.scrollLeft=panDrag.left-(event.clientX-panDrag.x);wrap.scrollTop=panDrag.top-(event.clientY-panDrag.y)});
const endPan=event=>{if(!panDrag||(event.pointerId!==undefined&&event.pointerId!==panDrag.pointerId))return;panDrag=null;wrap.classList.remove('is-panning')};
wrap.addEventListener('pointerup',endPan);wrap.addEventListener('pointercancel',endPan);wrap.addEventListener('lostpointercapture',endPan);wrap.addEventListener('contextmenu',event=>{if(event.button===2)event.preventDefault()});
$('#cols').addEventListener('contextmenu',event=>{const node=event.target.closest('.n');if(!node||event.target.closest('button,input,textarea,select'))return;event.preventDefault();sel=null;highlightId=node.dataset.id;draw();insp()});
function cleanupCardDrag(){
 if(!cardDrag)return;
 $('#cols').classList.remove('is-dragging-card');
 cardDrag.el?.classList.remove('is-drag-source');
 cardDrag.targetGroupEl?.classList.remove('is-drop-target');
 cardDrag.ghost?.remove();
 cardDrag.indicator?.remove();
 cardDrag=null;
}
function cleanupSectionDrag(){
 if(!sectionDrag)return;
 $('#cols').classList.remove('is-dragging-card');
 sectionDrag.el?.classList.remove('is-drag-source');
 sectionDrag.targetColEl?.classList.remove('is-drop-target');
 sectionDrag.ghost?.remove();
 sectionDrag.indicator?.remove();
 sectionDrag=null;
}
$('#cols').addEventListener('pointerdown',e=>{
 if(readOnly||e.button!==0)return;
 const h=e.target.closest('.h');
 if(h){
  e.preventDefault();
  const r=h.getBoundingClientRect(),cr=$('#cv').getBoundingClientRect(),l=document.createElementNS(NS,'path');
  l.setAttribute('class','tmp');$('#ed').append(l);
  drag={n:map[h.closest('.n').dataset.id],l,x:(r.left+r.width/2-cr.left)/(mapScale||1),y:(r.top+r.height/2-cr.top)/(mapScale||1),o:null};
  return;
 }
 const gh=e.target.closest('.gh');
 if(gh&&!e.target.closest('select,[data-add]')){
  const groupEl=gh.closest('.g');
  if(!groupEl)return;
  const si=Number(groupEl.dataset.si),gi=Number(groupEl.dataset.gi);
  const group=S.stages[si]?.groups[gi];
  if(!group)return;
  const rect=groupEl.getBoundingClientRect();
  const partIndex=(S.parts||[]).findIndex(x=>x.id===S.stages[si].part),p=partIndex<0?si%3:partIndex%3;
  sectionDrag={group,sourceSi:si,sourceGi:gi,p,el:groupEl,startX:e.clientX,startY:e.clientY,offsetX:e.clientX-rect.left,offsetY:e.clientY-rect.top,width:rect.width,active:false,ghost:null,indicator:null,targetColEl:null,targetSi:-1,insertIndex:0};
  return;
 }
 if(e.target.closest('button,input,textarea,select'))return;
 const card=e.target.closest('.n');
 if(!card)return;
 const node=map[card.dataset.id];
 if(!node)return;
 const rect=card.getBoundingClientRect();
 cardDrag={node,el:card,startX:e.clientX,startY:e.clientY,offsetX:e.clientX-rect.left,offsetY:e.clientY-rect.top,width:rect.width,active:false,ghost:null,indicator:null,targetGroupEl:null,targetSi:-1,targetGi:-1,insertIndex:0};
});
addEventListener('pointermove',e=>{
 if(sectionDrag){
  if(!sectionDrag.active){
   if(Math.hypot(e.clientX-sectionDrag.startX,e.clientY-sectionDrag.startY)<6)return;
   sectionDrag.active=true;
   suppressClick=true;
   $('#cols').classList.add('is-dragging-card');
   sectionDrag.el.classList.add('is-drag-source');
   const count=sectionDrag.el.querySelectorAll('.n').length;
   const ghost=document.createElement('div');
   ghost.className='section-drag-ghost';
   ghost.style.setProperty('--pc',stageColor(sectionDrag.sourceSi));
   ghost.style.width=`${sectionDrag.width}px`;
   ghost.innerHTML=`<span>${esc(sectionDrag.group.title||sectionDrag.group.id)}</span><small>${count} ${count===1?'item':'itens'}</small>`;
   $('.map-shell').append(ghost);
   sectionDrag.ghost=ghost;
   const indicator=document.createElement('div');
   indicator.className='drop-indicator';
   sectionDrag.indicator=indicator;
  }
  sectionDrag.ghost.style.left=`${e.clientX-sectionDrag.offsetX}px`;
  sectionDrag.ghost.style.top=`${e.clientY-sectionDrag.offsetY}px`;
  const w=$('#wrap'),wr=w.getBoundingClientRect();
  w.scrollTop+=e.clientY<wr.top+40?-14:e.clientY>wr.bottom-40?14:0;
  w.scrollLeft+=e.clientX<wr.left+40?-14:e.clientX>wr.right-40?14:0;
  const hit=root.elementFromPoint(e.clientX,e.clientY);
  const colEl=hit?.closest('.col');
  if(sectionDrag.targetColEl&&sectionDrag.targetColEl!==colEl)sectionDrag.targetColEl.classList.remove('is-drop-target');
  sectionDrag.targetColEl=colEl||null;
  if(colEl){
   colEl.classList.add('is-drop-target');
   const cols=[...$('#cols').querySelectorAll('.col')];
   const si=cols.indexOf(colEl);
   const groups=[...colEl.querySelectorAll('.g')].filter(el=>el!==sectionDrag.el);
   let insertIndex=groups.length;
   for(let i=0;i<groups.length;i++){
    const r=groups[i].getBoundingClientRect();
    if(e.clientY<r.top+r.height/2){insertIndex=i;break}
   }
   if(insertIndex<groups.length)colEl.insertBefore(sectionDrag.indicator,groups[insertIndex]);
   else{const addBtn=colEl.querySelector('.add-group');if(addBtn)colEl.insertBefore(sectionDrag.indicator,addBtn);else colEl.append(sectionDrag.indicator)}
   sectionDrag.targetSi=si;sectionDrag.insertIndex=insertIndex;
  }else{
   sectionDrag.indicator.remove();
   sectionDrag.targetSi=-1;
  }
  return;
 }
 if(cardDrag){
  if(!cardDrag.active){
   if(Math.hypot(e.clientX-cardDrag.startX,e.clientY-cardDrag.startY)<6)return;
   cardDrag.active=true;
   suppressClick=true;
   $('#cols').classList.add('is-dragging-card');
   cardDrag.el.classList.add('is-drag-source');
   const ghost=document.createElement('div');
   ghost.className='drag-ghost';
   ghost.style.setProperty('--pc',stageColor(cardDrag.node.si));
   ghost.style.width=`${cardDrag.width}px`;
   ghost.innerHTML=`<div class="t">${cardDrag.node.f.type==='checkbox'?'☐ ':''}${esc(cardDrag.node.f.label)}</div>`;
   $('.map-shell').append(ghost);
   cardDrag.ghost=ghost;
   const indicator=document.createElement('div');
   indicator.className='drop-indicator';
   cardDrag.indicator=indicator;
  }
  cardDrag.ghost.style.left=`${e.clientX-cardDrag.offsetX}px`;
  cardDrag.ghost.style.top=`${e.clientY-cardDrag.offsetY}px`;
  const w=$('#wrap'),wr=w.getBoundingClientRect();
  w.scrollTop+=e.clientY<wr.top+40?-14:e.clientY>wr.bottom-40?14:0;
  w.scrollLeft+=e.clientX<wr.left+40?-14:e.clientX>wr.right-40?14:0;
  const hit=root.elementFromPoint(e.clientX,e.clientY);
  let groupEl=hit?.closest('.g');
  if(!groupEl){
   const col=hit?.closest('.col');
   if(col){
    const groups=[...col.querySelectorAll('.g')];
    if(groups.length){
     groupEl=groups.reduce((best,g)=>{
      const r=g.getBoundingClientRect();
      const dist=e.clientY<r.top?r.top-e.clientY:e.clientY>r.bottom?e.clientY-r.bottom:0;
      return dist<best.dist?{el:g,dist}:best;
     },{el:null,dist:Infinity}).el;
    }
   }
  }
  if(cardDrag.targetGroupEl&&cardDrag.targetGroupEl!==groupEl)cardDrag.targetGroupEl.classList.remove('is-drop-target');
  cardDrag.targetGroupEl=groupEl||null;
  if(groupEl){
   groupEl.classList.add('is-drop-target');
   const si=Number(groupEl.dataset.si),gi=Number(groupEl.dataset.gi);
   const cards=[...groupEl.querySelectorAll('.n')].filter(el=>el!==cardDrag.el);
   let insertIndex=cards.length;
   for(let i=0;i<cards.length;i++){
    const r=cards[i].getBoundingClientRect();
    if(e.clientY<r.top+r.height/2){insertIndex=i;break}
   }
   if(insertIndex<cards.length)groupEl.insertBefore(cardDrag.indicator,cards[insertIndex]);
   else groupEl.append(cardDrag.indicator);
   cardDrag.targetSi=si;cardDrag.targetGi=gi;cardDrag.insertIndex=insertIndex;
  }else{
   cardDrag.indicator.remove();
   cardDrag.targetSi=-1;cardDrag.targetGi=-1;
  }
  return;
 }
 if(!drag)return;const w=$('#wrap'),wr=w.getBoundingClientRect(),cr=$('#cv').getBoundingClientRect();
 w.scrollTop+=e.clientY<wr.top+40?-14:e.clientY>wr.bottom-40?14:0;w.scrollLeft+=e.clientX<wr.left+40?-14:e.clientX>wr.right-40?14:0;
 drag.l.setAttribute('d',`M${drag.x} ${drag.y}L${(e.clientX-cr.left)/(mapScale||1)} ${(e.clientY-cr.top)/(mapScale||1)}`);
 const el=root.elementFromPoint(e.clientX,e.clientY),o=el&&el.closest('.n');
 if(drag.o&&drag.o!==o)drag.o.classList.remove('over');if(o&&o!==drag.o)o.classList.add('over');drag.o=o});
const finishCardDrag=()=>{
 if(!cardDrag)return;
 const d=cardDrag;
 cleanupCardDrag();
 if(d.active&&d.targetSi>=0&&d.targetGi>=0){
  const targetGroup=S.stages[d.targetSi].groups[d.targetGi];
  let targetArr;
  if(targetGroup.genreBlock){
   targetGroup.genreQuestions||=JSON.parse(JSON.stringify(S.genreQuestions?.[targetGroup.genreBlock]||{}));
   const gk=gsel[targetGroup.id]||Object.keys(targetGroup.genreQuestions)[0]||(S.genres?.nar?'nar':Object.keys(S.genres||{})[0]||'nar');
   targetArr=targetGroup.genreQuestions[gk]||(targetGroup.genreQuestions[gk]=[]);
  }else{
   targetArr=targetGroup.fields||(targetGroup.fields=[]);
  }
  const oldIndex=d.node.arr.indexOf(d.node.f);
   if(!(d.node.arr===targetArr&&oldIndex===d.insertIndex)){
    if(oldIndex>=0)d.node.arr.splice(oldIndex,1);
    const idx=Math.max(0,Math.min(targetArr.length,d.insertIndex));
    targetArr.splice(idx,0,d.node.f);
    render();
   }
 }
 setTimeout(()=>{suppressClick=false},0);
};
const finishSectionDrag=()=>{
 if(!sectionDrag)return;
 const d=sectionDrag;
 cleanupSectionDrag();
 if(d.active&&d.targetSi>=0){
  const sourceStage=S.stages[d.sourceSi],targetStage=S.stages[d.targetSi];
   if(!(sourceStage===targetStage&&d.sourceGi===d.insertIndex)){
    const[moved]=sourceStage.groups.splice(d.sourceGi,1);
    if(targetStage.passageTabMode&&targetStage.passageTabMode!=='none')moved.passageTabMode='none';
    const idx=Math.max(0,Math.min(targetStage.groups.length,d.insertIndex));
    targetStage.groups.splice(idx,0,moved);
    if(sel?.stage===d.sourceSi&&sel?.group===d.sourceGi)sel={stage:d.targetSi,group:idx};
    else if(sel?.stage===d.sourceSi||sel?.stage===d.targetSi)sel=null;
    render();
   }
 }
 setTimeout(()=>{suppressClick=false},0);
};
addEventListener('pointerup',e=>{
 if(sectionDrag){finishSectionDrag();return}
 if(cardDrag){finishCardDrag();return}
 if(!drag)return;const d=drag;drag=null;d.l.remove();d.o&&d.o.classList.remove('over');
 if(d.o)link(d.n,map[d.o.dataset.id])});
addEventListener('pointercancel',()=>{if(sectionDrag){cleanupSectionDrag();suppressClick=false}if(cardDrag){cleanupCardDrag();suppressClick=false}});
addEventListener('keydown',e=>{if(/INPUT|TEXTAREA|SELECT/.test((e.composedPath()[0]||e.target).tagName))return;
 if(e.key==='Escape'&&sectionDrag?.active){e.preventDefault();cleanupSectionDrag();suppressClick=false;return}
 if(e.key==='Escape'&&cardDrag?.active){e.preventDefault();cleanupCardDrag();suppressClick=false;return}
 if(e.key==='Escape'){if(sel)e.preventDefault();pick(null)}if((e.key==='Delete'||e.key==='Backspace')&&sel&&sel.e)rmEdge(sel.e)});
$('#exp').onclick=()=>onExport?.();
$('#imp').onchange=e=>{const file=e.target.files?.[0];if(file)onImport(file);e.target.value=''};
load({format:'teleios-structure-profiles',version:1,activeId:profile.id,profiles:[{id:profile.id,name:profile.name,structure}]});
const observer=new ResizeObserver(()=>{if(host.isConnected)draw()});observer.observe($('#cols'));observer.observe($('#wrap'));
document.fonts?.ready.then(()=>{if(!events.signal.aborted&&host.isConnected)draw()});

root.addEventListener('keydown',event=>{const node=event.target.closest('.n');if(!node||!['Enter',' '].includes(event.key))return;event.preventDefault();const n=map[node.dataset.id];if(event.shiftKey&&sel?.id)link(map[sel.id],n,true);else pick({id:n.id})});

return {destroy(){events.abort();observer.disconnect();root.innerHTML=''},setTheme(dark){host.dataset.theme=dark?'dark':'light';root.querySelectorAll('.col').forEach((col,si)=>col.style.setProperty('--pc',stageColor(si)));draw()}};

}
