export const mindMapThemes={
 teleios:{name:'Téleios',accent:'#2f5b48',bg:'#f7f8f5',colors:['#2f5b48','#3d7a64','#b77935','#4a6d7c','#6c5b7b','#2c6e49','#9c6644','#3b6e8c']},
 pergaminho:{name:'Pergaminho',accent:'#8c5e34',bg:'#faf5eb',colors:['#8c5e34','#6b4f3a','#a47148','#4a635d','#7f4f24','#5c677d','#9b5c42','#405d4f']},
 vibrante:{name:'Vibrante',accent:'#2563eb',bg:'#ffffff',colors:['#2563eb','#06b6d4','#0d9488','#16a34a','#f97316','#e11d48','#7c3aed','#4f46e5']},
 oceano:{name:'Oceano',accent:'#0284c7',bg:'#f4f9fc',colors:['#0369a1','#0284c7','#0891b2','#0d9488','#14b8a6','#2563eb','#4f46e5','#06b6d4']},
 corporativo:{name:'Corporativo',accent:'#1e40af',bg:'#ffffff',colors:['#1e3a8a','#1d4ed8','#334155','#0f766e','#b45309','#991b1b','#4338ca','#475569']},
 sunset:{name:'Pôr do sol',accent:'#ea580c',bg:'#fffaf3',colors:['#dc2626','#ea580c','#d97706','#ca8a04','#e11d48','#be123c','#9333ea','#c2410c']},
 natureza:{name:'Natureza',accent:'#15803d',bg:'#f5fbf6',colors:['#15803d','#16a34a','#0d9488','#65a30d','#059669','#ca8a04','#047857','#4d7c0f']},
 pastel:{name:'Pastel',accent:'#6366f1',bg:'#fbfbff',colors:['#60a5fa','#34d399','#fbbf24','#f87171','#a78bfa','#f472b6','#38bdf8','#fb923c']},
 monocromatico:{name:'Monocromático',accent:'#334155',bg:'#f8fafc',colors:['#0f172a','#1e293b','#334155','#475569','#64748b','#1e293b','#334155','#0f172a']},
 darkneon:{name:'Dark Neon',accent:'#38bdf8',bg:'#0f172a',colors:['#38bdf8','#22d3ee','#34d399','#a3e635','#fbbf24','#fb7185','#c084fc','#818cf8']}
};

export const mindMapTemplates=[
 {
  id:'estudo',
  label:'Estudo bíblico',
  data:{
   centerTitle:'Título',
   centerSubtitle:'Subtítulo',
   layoutMode:'center',
   nodeStyle:'pill',
   branchStyle:'curve',
   showNumbers:true,
   fontScale:'auto',
   theme:'teleios',
   useThemeBg:false,
   topics:[
    {title:'Contexto',text:'Cenário histórico e literário',children:['Autor e destinatários','Momento histórico']},
    {title:'Mensagem',text:'A ideia principal do trecho',children:['Tema principal','Palavras-chave']},
    {title:'Estrutura',text:'Como o texto desenvolve a ideia',children:['Movimento do texto','Conexões']},
    {title:'Aplicação',text:'Implicações para a vida e a igreja',children:['Princípio','Resposta']}
   ]
  }
 },
 {
  id:'sermao',
  label:'Sermão (3 pontos)',
  data:{
   centerTitle:'Tema do sermão',
   centerSubtitle:'ESBOÇO EXPOSITIVO',
   layoutMode:'top',
   nodeStyle:'pill',
   branchStyle:'curve',
   showNumbers:true,
   fontScale:'auto',
   theme:'pergaminho',
   useThemeBg:true,
   topics:[
    {title:'Introdução',text:'Despertar atenção e apontar o texto',children:['Cenário atual','Tensão central']},
    {title:'Ponto 1',text:'Primeira verdade do texto',children:['Explicação','Aplicação']},
    {title:'Ponto 2',text:'Segunda verdade do texto',children:['Explicação','Aplicação']},
    {title:'Ponto 3',text:'Terceira verdade do texto',children:['Explicação','Aplicação']},
    {title:'Conclusão',text:'Chamado claro à resposta',children:['Resumo','Oração final']}
   ]
  }
 },
 {
  id:'panorama',
  label:'Panorama do livro',
  data:{
   centerTitle:'Livro bíblico',
   centerSubtitle:'PANORAMA',
   layoutMode:'left',
   nodeStyle:'card',
   branchStyle:'curve',
   showNumbers:true,
   fontScale:'auto',
   theme:'oceano',
   useThemeBg:false,
   topics:[
    {title:'Autoria e data',text:'Quem escreveu e quando',children:['Autor','Período']},
    {title:'Propósito',text:'Por que o livro foi escrito',children:['Necessidade','Objetivo']},
    {title:'Divisões',text:'Grandes blocos literários',children:['Abertura','Desenvolvimento','Desfecho']},
    {title:'Temas-chave',text:'Doutrinas e ênfases centrais',children:['Promessa','Cumprimento']},
    {title:'Cristo no livro',text:'Como aponta para o evangelho',children:['Sombra ou tipo','Conexão no NT']}
   ]
  }
 },
 {
  id:'contraste',
  label:'Contraste',
  data:{
   centerTitle:'Texto central',
   centerSubtitle:'DUAS PERSPECTIVAS',
   layoutMode:'center',
   nodeStyle:'pill',
   branchStyle:'curve',
   showNumbers:true,
   fontScale:'auto',
   theme:'sunset',
   useThemeBg:false,
   topics:[
    {title:'Sem Deus',text:'Caminho descrito como alerta',children:['Atitudes','Consequência']},
    {title:'Promessa',text:'O que Deus oferece em graça',children:['Caráter de Deus','Esperança']},
    {title:'Em Cristo',text:'Nova vida pela fé',children:['Identidade','Fruto']},
    {title:'Resposta',text:'Passo prático para esta semana',children:['Arrependimento','Obediência']}
   ]
  }
 },
 {
  id:'comparacao',
  label:'AT × NT',
  data:{
   centerTitle:'Promessa e\nCumprimento',
   centerSubtitle:'ANTIGO E NOVO TESTAMENTO',
   layoutMode:'center',
   nodeStyle:'card',
   branchStyle:'straight',
   showNumbers:false,
   fontScale:'auto',
   theme:'corporativo',
   useThemeBg:true,
   topics:[
    {title:'Sombra no AT',text:'Tipos e figuras proféticas',children:['Aliança antiga','Sacrifícios']},
    {title:'Expectativa',text:'Anúncio dos profetas',children:['Rei vindouro','Nova aliança']},
    {title:'Realidade em Cristo',text:'Plenitude revelada no NT',children:['Cruz e ressurreição','Reino inaugurado']},
    {title:'Aplicação hoje',text:'Vida sob a nova aliança',children:['Fé e adoração','Missão da igreja']}
   ]
  }
 },
 {
  id:'linha_tempo',
  label:'Linha do tempo',
  data:{
   centerTitle:'História da Redenção',
   centerSubtitle:'LINHA DO TEMPO BÍBLICA',
   layoutMode:'top',
   nodeStyle:'card',
   branchStyle:'elbow',
   showNumbers:true,
   fontScale:'auto',
   theme:'pergaminho',
   useThemeBg:true,
   topics:[
    {title:'Criação',text:'Deus cria todas as coisas',children:['Ordem e bondade','Imagem de Deus']},
    {title:'Queda',text:'O pecado rompe a comunhão',children:['Desobediência','Promessa em Gn 3']},
    {title:'Alianças',text:'Israel como povo escolhido',children:['Abraão e Moisés','Davi e profetas']},
    {title:'Redenção',text:'Cristo cumpre as Escrituras',children:['Encarnação','Cruz e túmulo vazio']},
    {title:'Consumação',text:'Novos céus e nova terra',children:['Volta de Cristo','Comunhão eterna']}
   ]
  }
 }
];

const HEX_RE=/^#[0-9a-f]{6}$/i;
const VIEW_W=1000;
const VIEW_H=562.5;
const MARGIN_X=12;
const MARGIN_Y=12;

export const defaultMindMapLevelScales={center:1,level1:1,level2:1,level3:1};
const LEVEL_SCALE_MIN=0.6;
const LEVEL_SCALE_MAX=1.6;
const clampLevelScale=v=>{
 const n=Number(v);
 if(!Number.isFinite(n))return 1;
 return Math.round(Math.max(LEVEL_SCALE_MIN,Math.min(LEVEL_SCALE_MAX,n))*100)/100;
};
const normalizeLevelScales=raw=>({
 center:clampLevelScale(raw?.center),
 level1:clampLevelScale(raw?.level1),
 level2:clampLevelScale(raw?.level2),
 level3:clampLevelScale(raw?.level3)
});

export function createMindMap(){
 return {
  centerTitle:'Título',
  centerSubtitle:'Subtítulo',
  layoutMode:'center',
  nodeStyle:'pill',
  branchStyle:'curve',
  showNumbers:true,
  fontScale:'auto',
  theme:'teleios',
  useThemeBg:false,
  levelScales:{...defaultMindMapLevelScales},
  topics:[{title:'Tópico 1',text:'',children:[]}]
 };
}

const cleanMultiline=(value,limit)=>String(value??'').replace(/\r\n?/g,'\n').trim().slice(0,limit);

export function normalizeMindMap(map={}){
 const base={
  centerTitle:'Título',
  centerSubtitle:'Subtítulo',
  layoutMode:'center',
  nodeStyle:'pill',
  branchStyle:'curve',
  showNumbers:true,
  fontScale:'auto',
  theme:'vibrante',
  bgColor:'#ffffff',
  useThemeBg:false,
  animationEffect:'zoom',
  animationSpeed:450,
  animationMode:'click',
  topics:[{title:'Tópico 1',text:'',children:[]}]
 };
 const topics=Array.isArray(map.topics)?map.topics:base.topics;
 const theme=mindMapThemes[map.theme]?map.theme:'vibrante';
 const layoutMode=['center','radial360','left','top'].includes(map.layoutMode)?map.layoutMode:'center';
 const nodeStyle=['pill','card','minimal'].includes(map.nodeStyle)?map.nodeStyle:'pill';
 const branchStyle=['curve','straight','elbow'].includes(map.branchStyle)?map.branchStyle:'curve';
 const fontScale=['auto','compact','large'].includes(map.fontScale)?map.fontScale:'auto';
 const showNumbers=map.showNumbers!==false;
 const normalizedTopics=topics.slice(0,12).map((item,index)=>({
  title:cleanMultiline(item?.title||`Tópico ${index+1}`,120)||`Tópico ${index+1}`,
  text:cleanMultiline(item?.text||'',300),
  color:HEX_RE.test(item?.color||'')?item.color:undefined,
  children:(Array.isArray(item?.children)?item.children:[]).map(child=>{
   if(typeof child==='string')return cleanMultiline(child,120);
   const title=cleanMultiline(child?.title||'',120);
   const details=(Array.isArray(child?.children)?child.children:[]).map(leaf=>cleanMultiline(leaf,120)).filter(Boolean);
   return details.length?{title,children:details}:title;
  }).filter(child=>typeof child==='string'?child.length>0:child.title.length>0)
 }));
 return {
  ...base,
  ...map,
  theme,
  layoutMode,
  nodeStyle,
  branchStyle,
  fontScale,
  showNumbers,
  useThemeBg:!!map.useThemeBg,
  topics:normalizedTopics,
  centerTitle:cleanMultiline(map.centerTitle||base.centerTitle,120)||base.centerTitle,
  centerSubtitle:cleanMultiline(map.centerSubtitle??base.centerSubtitle,120),
  bgColor:HEX_RE.test(map.bgColor||'')?map.bgColor:base.bgColor,
  animationEffect:['zoom','fade','slide'].includes(map.animationEffect)?map.animationEffect:'zoom',
  animationSpeed:[250,450,750].includes(Number(map.animationSpeed))?Number(map.animationSpeed):450,
  animationMode:['click','auto','none'].includes(map.animationMode)?map.animationMode:'click',
  levelScales:normalizeLevelScales(map.levelScales)
 };
}

const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const isDarkColor=hex=>{
 if(!HEX_RE.test(hex||''))return false;
 const h=hex.slice(1);
 const r=parseInt(h.slice(0,2),16),g=parseInt(h.slice(2,4),16),b=parseInt(h.slice(4,6),16);
 return r*0.299+g*0.587+b*0.114<148;
};
const inkOn=hex=>isDarkColor(hex)?'#ffffff':'#000000';
const mixHex=(hex,target,ratio)=>{
 if(!HEX_RE.test(hex||''))return target;
 const a=[0,2,4].map(i=>parseInt(hex.slice(1+i,3+i),16));
 const b=[0,2,4].map(i=>parseInt(target.slice(1+i,3+i),16));
 return '#'+a.map((v,i)=>Math.round(v*(1-ratio)+b[i]*ratio).toString(16).padStart(2,'0')).join('');
};

const FONT="Poppins,Inter,Arial,sans-serif";

function scaleToTypo(s){
 return {
  scale:s,
  node:clamp(13.5*s,9,19.5),
  title:clamp(16.2*s,10.5,24.5),
  desc:clamp(12.2*s,8.6,18.5),
  child:clamp(12*s,8.2,18),
  leaf:clamp(10.6*s,7.6,15.5),
  center:clamp(1.06*s,0.88,1.48)
 };
}

function applyFontScalePref(typo,pref){
 if(pref==='compact')return scaleToTypo(Math.max(0.58,typo.scale*0.86));
 if(pref==='large')return scaleToTypo(Math.min(1.5,typo.scale*1.12));
 return typo;
}

function applyLevelScales(typo){
 return {
  scale:typo.scale,
  node:typo.node,
  title:typo.title,
  desc:typo.desc,
  child:typo.child,
  leaf:typo.leaf,
  center:typo.center
 };
}

export function mindMapTypography(count,layout='center',children=false){
 const n=Math.max(1,count);
 const base=n<=2?1.32:n<=3?1.2:n<=4?1.1:n<=6?0.94:n<=8?0.84:n<=10?0.74:0.66;
 const adjusted=base*(layout==='left'&&children?0.96:layout==='top'?0.96:1);
 return scaleToTypo(adjusted);
}

function fitScale(fits,maxScale=1.38,minScale=0.58,step=0.04,fontPref='auto'){
 const cap=fontPref==='large'?maxScale+0.12:fontPref==='compact'?Math.max(minScale,maxScale*0.88):maxScale;
 for(let s=cap;s>=minScale-1e-6;s-=step){
  const rounded=Math.round(s*100)/100;
  if(fits(rounded))return applyFontScalePref(scaleToTypo(rounded),fontPref==='compact'?'compact':'auto');
 }
 return scaleToTypo(minScale);
}

function explicitLineCount(text){
 return Math.max(1,String(text||'').replace(/\r\n?/g,'\n').split('\n').length);
}

let _measureCtx=null;
function getMeasureCtx(){
 if(_measureCtx!==null)return _measureCtx;
 try{
  _measureCtx=(typeof document!=='undefined'&&document.createElement('canvas')?.getContext('2d'))||false;
 }catch{_measureCtx=false;}
 return _measureCtx;
}
function estimateTextW(text,fontSize,factor=0.62,weight=400,letterSpacing=0){
 const s=String(text||'');
 if(!s)return 0;
 const ctx=getMeasureCtx();
 if(ctx){
  ctx.font=`${weight} ${fontSize}px ${FONT}`;
  const w=ctx.measureText(s).width;
  return letterSpacing?w+Math.max(0,s.length-1)*letterSpacing:w;
 }
 return s.length*fontSize*factor+(letterSpacing?Math.max(0,s.length-1)*letterSpacing:0);
}
function baselineOffsetRatio(fontSize,weight=400,lineHeight=1.16){
 const ctx=getMeasureCtx();
 if(ctx&&fontSize>0){
  ctx.font=`${weight} ${fontSize}px ${FONT}`;
  const m=ctx.measureText('Hg');
  if(Number.isFinite(m.fontBoundingBoxAscent)&&Number.isFinite(m.fontBoundingBoxDescent)){
   const asc=m.fontBoundingBoxAscent/fontSize;
   const desc=m.fontBoundingBoxDescent/fontSize;
   return (lineHeight-(asc+desc))/2+asc;
  }
 }
 // Fallback matching Poppins metrics (ascent ~1.05, descent ~0.35).
 return lineHeight/2+0.35;
}

function wrapNoEllipsis(text,maxW,fontSize=12,factor=0.62,weight=400,letterSpacing=0,isCharLimit=false){
 const paragraphs=String(text??'').replace(/\r\n?/g,'\n').split('\n');
 const out=[];
 if(isCharLimit){
  const limit=Math.max(1,Math.floor(maxW||1));
  for(const para of paragraphs){
   const words=para.trim().split(/\s+/).filter(Boolean);
   if(!words.length){out.push('');continue;}
   let line='';
   for(const word of words){
    const candidate=line?`${line} ${word}`:word;
    if(candidate.length<=limit){line=candidate;continue;}
    if(line){out.push(line);line='';}
    if(word.length>limit){
     for(let i=0;i<word.length;i+=limit){
      const chunk=word.slice(i,i+limit);
      if(i+limit<word.length)out.push(chunk);
      else line=chunk;
     }
    }else line=word;
   }
   if(line)out.push(line);
  }
  return out.length?out:[''];
 }
 // Subtract a tiny safety margin so a line sitting within 0.5px of the box edge
 // wraps identically in SVG and in the textarea despite subpixel rounding.
 const limitW=Number.isFinite(maxW)&&maxW>0?Math.max(12,maxW-0.5):Infinity;
 for(const para of paragraphs){
  const words=para.trim().split(/\s+/).filter(Boolean);
  if(!words.length){out.push('');continue;}
  let line='';
  for(const word of words){
   const candidate=line?`${line} ${word}`:word;
   if(estimateTextW(candidate,fontSize,factor,weight,letterSpacing)<=limitW){
    line=candidate;
    continue;
   }
   if(line){
    out.push(line);
    line='';
   }
   if(estimateTextW(word,fontSize,factor,weight,letterSpacing)>limitW){
    let chunk='';
    for(const ch of word){
     const next=chunk+ch;
     if(chunk&&estimateTextW(next,fontSize,factor,weight,letterSpacing)>limitW){
      out.push(chunk);
      chunk=ch;
     }else{
      chunk=next;
     }
    }
    line=chunk;
   }else{
    line=word;
   }
  }
  if(line)out.push(line);
 }
 return out.length?out:[''];
}

function wrapLinesForWidth(text,maxW,fontSize,factor=0.62,weight=400,letterSpacing=0){
 const clean=String(text??'').replace(/\r\n?/g,'\n').trim();
 if(!clean)return [];
 if(!Number.isFinite(maxW)||maxW<=0)return clean.split('\n');
 return wrapNoEllipsis(clean,Math.max(24,maxW),Math.max(4,fontSize),factor,weight,letterSpacing);
}

function fitTextToBox(text,maxW,maxH,baseSize,{factor=0.62,lineHeight=1.18,minSize=5.5,maxLines=null,weight=400,letterSpacing=0}={}){
 const clean=String(text??'').replace(/\r\n?/g,'\n').trim();
 if(!clean)return {lines:[''],size:baseSize,lineHeight,height:baseSize*lineHeight};
 const explicit=clean.split('\n').length;
 const allowedLines=maxLines==null?null:Math.max(maxLines,explicit);
 const safeW=Math.max(24,maxW);
 const safeH=maxH==null?Infinity:Math.max(minSize*lineHeight,maxH);
 for(let size=baseSize;size>=minSize-1e-6;size-=0.5){
  const sz=Math.max(minSize,Math.round(size*2)/2);
  const lines=wrapNoEllipsis(clean,safeW,sz,factor,weight,letterSpacing);
  const maxLineW=Math.max(...lines.map(l=>estimateTextW(l,sz,factor,weight,letterSpacing)),0);
  const totalH=lines.length*sz*lineHeight;
  const lineOk=allowedLines==null||lines.length<=allowedLines;
  if(lineOk&&maxLineW<=safeW+0.5&&totalH<=safeH+1){
   return {lines,size:sz,lineHeight,height:totalH};
  }
 }
 const sz=minSize;
 const lines=wrapNoEllipsis(clean,safeW,sz,factor,weight,letterSpacing);
 return {lines,size:sz,lineHeight,height:lines.length*sz*lineHeight};
}

function renderMultilineText(lines,x,firstY,size,lineHeight,color,anchor='start',weight=400,extraAttrs=''){
 return lines.map((line,index)=>`<text x="${x.toFixed(1)}" y="${(firstY+index*size*lineHeight).toFixed(1)}" text-anchor="${anchor}" font-family="${FONT}" font-size="${size.toFixed(2)}" font-weight="${weight}" fill="${color}"${extraAttrs}>${esc(line)}</text>`).join('');
}

function renderFittedLines(text,x,topY,width,maxH,size,color,anchor='start',maxLines=null,weight=400,lineHeight=1.22,factor=0.59){
 if(!String(text||'').trim())return {svg:'',size,lines:[],height:0};
 const fit=fitTextToBox(text,width,maxH,size,{factor,lineHeight,minSize:6,maxLines,weight});
 const firstY=topY+fit.size*baselineOffsetRatio(fit.size,weight,fit.lineHeight);
 return {svg:renderMultilineText(fit.lines,x,firstY,fit.size,fit.lineHeight,color,anchor,weight),...fit};
}

// Connector builder supporting curve, straight, and orthogonal elbow styles.
function branchPath(x1,y1,x2,y2,style='curve',orientation='horizontal'){
 if(style==='straight'){
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
 }
 if(style==='elbow'){
  if(orientation==='vertical'){
   const midY=(y1+y2)/2;
   return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x1.toFixed(1)} ${midY.toFixed(1)} L ${x2.toFixed(1)} ${midY.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  const midX=(x1+x2)/2;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${midX.toFixed(1)} ${y1.toFixed(1)} L ${midX.toFixed(1)} ${y2.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
 }
 // Default smooth Bezier curve
 if(orientation==='vertical'){
  const midY=(y1+y2)/2;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
 }
 const midX=(x1+x2)/2;
 return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${midX.toFixed(1)} ${y1.toFixed(1)}, ${midX.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

// Topic header renderer supporting pill, card, and minimal node styles.
function topicHeaderVisual(x,y,w,h,color,paper,dark,nodeStyle,side='right'){
 const rx=nodeStyle==='pill'?Math.min(h/2,21):nodeStyle==='card'?10:0;
 const shadowOpacity=dark?0.26:0.09;
 if(nodeStyle==='card'){
  const bg=mixHex(paper,color,dark?0.22:0.12);
  const border=mixHex(paper,color,dark?0.58:0.42);
  const barX=side==='left'?x+w-5:x;
  const ink=dark?'#ffffff':'#000000';
  return {
   svg:`<rect x="${(x+1.5).toFixed(1)}" y="${(y+2.5).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx.toFixed(1)}" fill="#000000" fill-opacity="${shadowOpacity}"/><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx.toFixed(1)}" fill="${bg}" stroke="${border}" stroke-width="1.5"/><rect x="${barX.toFixed(1)}" y="${(y+4).toFixed(1)}" width="5" height="${Math.max(8,h-8).toFixed(1)}" rx="2.5" fill="${color}"/>`,
   ink,
   bg,
   rx,
   border:color
  };
 }
 if(nodeStyle==='minimal'){
  const ink=dark?'#ffffff':'#000000';
  return {
   svg:`<rect x="${x.toFixed(1)}" y="${(y+h-3.5).toFixed(1)}" width="${w.toFixed(1)}" height="3.5" rx="1.75" fill="${color}"/>`,
   ink,
   bg:paper,
   rx:4,
   border:color
  };
 }
 // Default 'pill'
 return {
  svg:`<rect x="${(x+1.5).toFixed(1)}" y="${(y+2.5).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx.toFixed(1)}" fill="#000000" fill-opacity="${shadowOpacity}"/><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx.toFixed(1)}" fill="${color}"/>`,
  ink:inkOn(color),
  bg:color,
  rx,
  border:color
 };
}

function measureHub(map,{minW=176,maxW=232,minH=92,maxH=172,prefTitle=22,prefSub=13,scale=1,maxWLimit=360,maxHLimit=260}={}){
 const titleStr=String(map.centerTitle||'').trim()||'Título';
 const subRaw=String(map.centerSubtitle||'').trim().toUpperCase();
 const hasSub=!!subRaw;
 const sc=clampLevelScale(scale);
 const sMinW=clamp(minW*sc,96,maxWLimit);
 const sMaxW=clamp(maxW*sc,sMinW,maxWLimit);
 const sMinH=minH;
 const sMaxH=maxH;
 const sPrefTitle=prefTitle;
 const sPrefSub=prefSub;
 const padX=28;
 const padY=26;
 const innerMaxW=Math.max(68,sMaxW-padX);
 const tLines=wrapLinesForWidth(titleStr,innerMaxW,sPrefTitle,0.67,700,0);
 const tFit=fitTextToBox(titleStr,innerMaxW,null,sPrefTitle,{factor:0.67,lineHeight:1.16,minSize:Math.max(6.5,sPrefTitle*0.55),maxLines:null,weight:700});
 // Prefer wrapping at target font size unless total height exceeds generous hub cap
 const targetTH=tLines.length*sPrefTitle*1.16;
 const subSize=clamp(tFit.size*0.54,6.5,sPrefSub);
 const sLines=hasSub?wrapLinesForWidth(subRaw,innerMaxW,subSize,0.76,700,0.7):[];
 const useWrapped=targetTH+(hasSub?12+sLines.length*subSize*1.25:0)+padY<=Math.max(sMaxH,maxHLimit);
 const titleChoice=useWrapped&&tLines.length&&Math.max(...tLines.map(l=>estimateTextW(l,sPrefTitle,0.67,700)))<=innerMaxW+2
  ?{lines:tLines,size:sPrefTitle,lineHeight:1.16,height:targetTH}
  :tFit;
 const chosenSubSize=clamp(titleChoice.size*0.54,6.5,sPrefSub);
 const subChoice=hasSub?fitTextToBox(subRaw,innerMaxW,null,chosenSubSize,{factor:0.76,lineHeight:1.25,minSize:6,maxLines:null,weight:700,letterSpacing:0.7}):{lines:[],size:chosenSubSize,lineHeight:1.25,height:0};
 let needH=padY+titleChoice.height+(hasSub?12+subChoice.height:0);
 let finalTitle=titleChoice;
 let finalSub=subChoice;
 // Only shrink if height exceeds the viewport-safe limit
 if(needH>Math.max(sMaxH,maxHLimit)){
  for(let ts=titleChoice.size-0.5;ts>=7;ts-=0.5){
   const tf=fitTextToBox(titleStr,innerMaxW,null,ts,{factor:0.67,lineHeight:1.16,minSize:6.5,maxLines:null,weight:700});
   const ss=clamp(tf.size*0.54,6.5,sPrefSub);
   const sf=hasSub?fitTextToBox(subRaw,innerMaxW,null,ss,{factor:0.76,lineHeight:1.25,minSize:6,maxLines:null,weight:700,letterSpacing:0.7}):{lines:[],size:ss,lineHeight:1.25,height:0};
   const nh=padY+tf.height+(hasSub?12+sf.height:0);
   finalTitle=tf;finalSub=sf;needH=nh;
   if(nh<=Math.max(sMaxH,maxHLimit))break;
  }
 }
 const widestT=Math.max(...finalTitle.lines.map(l=>estimateTextW(l,finalTitle.size,0.67,700)),0);
 const widestS=finalSub.lines.length?Math.max(...finalSub.lines.map(l=>estimateTextW(l,finalSub.size,0.76,700,0.7)),0):0;
 const w=clamp(Math.max(widestT,widestS)+padX+14,sMinW,sMaxW);
 const h=clamp(needH,sMinH,Math.max(sMaxH,needH));
 return {
  w,
  h,
  innerW:w-padX,
  titleSize:finalTitle.size,
  titleLines:finalTitle.lines,
  titleLineH:finalTitle.size*1.16,
  subSize:finalSub.size,
  subLines:finalSub.lines,
  subLineH:finalSub.size*1.25,
  hasSub
 };
}

function renderCenterHub(cx,cy,hub,theme,paper,dark,ink,regions=null,bannerMode=false){
 const {w,h,innerW,titleSize,titleLines,titleLineH,subSize,subLines,subLineH,hasSub}=hub;
 const totalTitleH=titleLines.length*titleLineH;
 const totalSubH=subLines.length*subLineH;
 const divGap=hasSub&&subLines.length?12:0;
 const blockH=totalTitleH+divGap+totalSubH;
 const topTextY=cy-blockH/2;
 const firstTitleY=topTextY+titleSize*baselineOffsetRatio(titleSize,700,1.16);
 const divY=topTextY+totalTitleH+4;
 const subTopY=divY+8;
 const firstSubY=subTopY+subSize*baselineOffsetRatio(subSize,700,1.25);
 const rx=clamp(bannerMode?18:h*0.2,15,24);
 const ringFill=dark?mixHex(paper,'#ffffff',0.07):'#ffffff';
 const ringStroke=dark?mixHex(paper,'#ffffff',0.24):theme.accent;
 const accentText=dark?mixHex(theme.accent,'#ffffff',0.38):theme.accent;
 const shadowOpacity=dark?0.32:0.1;

 let body='';
 body+=`<rect x="${(cx-w/2-6).toFixed(1)}" y="${(cy-h/2-6).toFixed(1)}" width="${(w+12).toFixed(1)}" height="${(h+12).toFixed(1)}" rx="${(rx+6).toFixed(1)}" fill="none" stroke="${theme.accent}" stroke-opacity=".18" stroke-width="2" stroke-dasharray="5 5"/>`;
 body+=`<rect x="${(cx-w/2+2).toFixed(1)}" y="${(cy-h/2+4).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx.toFixed(1)}" fill="#000000" fill-opacity="${shadowOpacity}"/>`;
 body+=`<rect x="${(cx-w/2).toFixed(1)}" y="${(cy-h/2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx.toFixed(1)}" fill="${ringFill}" stroke="${ringStroke}" stroke-width="2.6"/>`;
 if(bannerMode){
  body+=`<rect x="${(cx-w/2+10).toFixed(1)}" y="${(cy-h/2+10).toFixed(1)}" width="5" height="${(h-20).toFixed(1)}" rx="2.5" fill="${theme.accent}"/>`;
 }else{
  body+=`<rect x="${(cx-Math.min(44,w*0.22)).toFixed(1)}" y="${(cy-h/2).toFixed(1)}" width="${Math.min(88,w*0.44).toFixed(1)}" height="5" rx="2.5" fill="${theme.accent}"/>`;
 }
 titleLines.forEach((line,i)=>{
  body+=`<text x="${cx.toFixed(1)}" y="${(firstTitleY+i*titleLineH).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="${titleSize.toFixed(2)}" font-weight="700" fill="${ink}">${esc(line)}</text>`;
 });
 if(hasSub&&subLines.length){
  body+=`<path d="M ${(cx-24).toFixed(1)} ${divY.toFixed(1)} h48" stroke="${theme.accent}" stroke-width="2.4" stroke-linecap="round"/>`;
  subLines.forEach((line,i)=>{
   body+=`<text x="${cx.toFixed(1)}" y="${(firstSubY+i*subLineH).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="${subSize.toFixed(2)}" font-weight="700" letter-spacing="0.7" fill="${accentText}">${esc(line)}</text>`;
  });
 }
 if(regions){
  const tPadX=6;
  const tBoxW=innerW+tPadX*2;
  const tBoxH=Math.max(titleSize*1.55,totalTitleH+6);
  const tPadV=(tBoxH-totalTitleH)/2;
  regions.push({field:'centerTitle',x:cx-tBoxW/2,y:topTextY-tPadV,w:tBoxW,h:tBoxH,size:titleSize,lineHeight:1.16,weight:700,letterSpacing:0,padLeft:tPadX,padRight:tPadX,padTop:tPadV,padBottom:tPadV,align:'center',color:ink,bg:ringFill,multiline:true,maxLength:120,placeholder:'Título',rx:8});
  const sPadX=6;
  const sBoxW=innerW+sPadX*2;
  const sBoxH=Math.max(subLineH+6,totalSubH+6);
  const sPadV=hasSub&&subLines.length?(sBoxH-totalSubH)/2:3;
  const sBoxY=hasSub&&subLines.length?subTopY-sPadV:divY+2;
  regions.push({field:'centerSubtitle',x:cx-sBoxW/2,y:sBoxY,w:sBoxW,h:sBoxH,size:subSize,lineHeight:1.25,weight:700,letterSpacing:0.7,padLeft:sPadX,padRight:sPadX,padTop:sPadV,padBottom:sPadV,align:'center',color:accentText,bg:ringFill,multiline:true,maxLength:120,placeholder:'Subtítulo',rx:5});
 }
 return `<g class="mind-center">${body}</g>`;
}

function childMetrics(typo){
 const chipH=clamp(typo.child*1.78,14,48);
 const leafStep=typo.leaf*1.36;
 return {chipH,leafStep};
}

function childTitleBoxHeight(title,baseChipH,typo,innerW=Infinity,padY=8){
 const lines=wrapLinesForWidth(title,innerW,typo.child,0.63,600);
 return lines.length>1?Math.max(baseChipH,lines.length*typo.child*1.16+padY):baseChipH;
}

function leafHeight(leaf,typo,innerW=Infinity){
 const lines=wrapLinesForWidth(leaf,innerW,typo.leaf,0.59,400);
 const count=Math.max(1,lines.length);
 return Math.max(typo.leaf*1.36,count*typo.leaf*1.22+2);
}

function childBlockHeight(child,typo,gap=5,includeLeaves=true,childInnerW=Infinity,leafInnerW=Infinity){
 const {chipH}=childMetrics(typo);
 const title=typeof child==='string'?child:child.title;
 const ownChipH=childTitleBoxHeight(title,chipH,typo,childInnerW);
 if(typeof child==='string'||!includeLeaves)return ownChipH+gap;
 const leaves=child.children||[];
 const leavesH=leaves.reduce((acc,lf)=>acc+leafHeight(lf,typo,leafInnerW),0);
 return ownChipH+(leavesH?leavesH+3:0)+gap;
}

function pillHeightForTitle(title,basePillH,typo,innerW=Infinity,padY=10){
 const lines=wrapLinesForWidth(title,innerW,typo.title,0.67,700);
 return lines.length>1?Math.max(basePillH,lines.length*typo.title*1.15+padY):basePillH;
}

function allocateSlots(items,weights,top,bottom,minGap=8){
 const totalH=Math.max(100,bottom-top);
 const count=items.length;
 if(!count)return [];
 if(count===1)return [{y:top+totalH/2,h:Math.min(totalH,Math.max(weights[0]*1.3,totalH*0.72))}];
 const sum=weights.reduce((acc,w)=>acc+w,0);
 const usable=Math.max(40,totalH-minGap*(count-1));
 const scale=sum>0?usable/sum:1;
 const slots=[];
 let cursor=top;
 for(let i=0;i<count;i++){
  const h=Math.max(24,weights[i]*scale);
  slots.push({y:cursor+h/2,h});
  cursor+=h+minGap;
 }
 return slots;
}

export function mindMapSvg(source,{animate=false,effect=null,backgroundColor='#ffffff',activeTopic=null,_regions=null}={}){
 const map=normalizeMindMap(source);
 const theme=mindMapThemes[map.theme];
 const items=map.topics;
 const count=items.length||1;
 const hasAnyChildren=items.some(item=>item.children.length>0);
 const cx=VIEW_W/2;
 const cy=VIEW_H/2;
 const paper=map.useThemeBg?theme.bg:(HEX_RE.test(backgroundColor)?backgroundColor:'#ffffff');
 const dark=isDarkColor(paper);
 const ink=dark?'#ffffff':'#000000';
 const muted=dark?'#f1f5f9':'#000000';
 const chipFill=dark?mixHex(paper,'#ffffff',0.08):'#ffffff';
 const activeIdx=Number.isInteger(activeTopic)?activeTopic:-1;
 const {nodeStyle,branchStyle,showNumbers,fontScale,levelScales:ls}=map;
 let bgLayer='';
 if(map.useThemeBg){
  const border=dark?mixHex(paper,'#ffffff',0.12):mixHex(theme.accent,'#e2e8f0',0.75);
  bgLayer=`<rect class="mind-bg" x="0" y="0" width="${VIEW_W}" height="${VIEW_H}" rx="12" fill="${paper}" stroke="${border}" stroke-width="1.5"/>`;
 }
 let nodes='';
 let centerMarkup='';

 const activeHalo=(idx,x,y,w,h,rx,color)=>idx===activeIdx?`<rect x="${(x-4).toFixed(1)}" y="${(y-4).toFixed(1)}" width="${(w+8).toFixed(1)}" height="${(h+8).toFixed(1)}" rx="${(rx+4).toFixed(1)}" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="4 3" opacity=".85"/>`:'';

 if(map.layoutMode==='left'){
  const hubMaxW=hasAnyChildren?224:268;
  const hubOpts={minW:182,maxW:hubMaxW,minH:96,maxH:196,prefTitle:count<=3?25:22,prefSub:13,maxWLimit:hasAnyChildren?320:420,maxHLimit:290};
  const defaultHub=measureHub(map,{...hubOpts,scale:1});
  const hub=measureHub(map,{...hubOpts,scale:ls.center});
  const centerX=MARGIN_X+hub.w/2+6;
  const dotGap=showNumbers?42:26;
  const defaultAvailAfterHub=VIEW_W-MARGIN_X-(MARGIN_X+defaultHub.w+6+dotGap+(showNumbers?34:8));
  const defaultPillW=hasAnyChildren?clamp(showNumbers?268:292,170,Math.max(190,defaultAvailAfterHub-160)):Math.max(180,defaultAvailAfterHub);
  const availAfterHub=VIEW_W-MARGIN_X-(centerX+hub.w/2+dotGap+(showNumbers?34:8));
  const pillW=hasAnyChildren
   ?clamp(Math.round((showNumbers?268:292)*ls.level1),110,Math.max(120,availAfterHub-96))
   :clamp(Math.round(availAfterHub*ls.level1),110,Math.max(120,availAfterHub));
  const availH=VIEW_H-MARGIN_Y*2-4;
  const gap=count>7?6:count>5?9:14;

  const baseTypo=fitScale(s=>{
   const t=scaleToTypo(s);
   const basePillH=clamp(t.title*1.85,22,44);
   const totalNeed=items.reduce((sum,item)=>{
    const ownPillH=pillHeightForTitle(item.title,basePillH,t,defaultPillW-28);
    const dLines=item.text?wrapLinesForWidth(item.text,defaultPillW-14,t.desc,0.59).length:0;
    const topicH=ownPillH+(dLines?dLines*t.desc*1.22+8:0)+4;
    const childH=item.children.reduce((acc,c)=>acc+childBlockHeight(c,t,4,true),0);
    return sum+Math.max(topicH,childH,ownPillH+4);
   },0)+gap*(count-1);
   return totalNeed<=availH;
  },1.34,0.58,0.04,fontScale);
  const typo=applyLevelScales(baseTypo);

  const dotR=showNumbers?clamp(typo.node*0.95,8,24):0;
  const topicX=centerX+hub.w/2+dotGap;
  const pillX=showNumbers?topicX+dotR+8:topicX;
  const basePillH=clamp(typo.title*1.85,20,64);
  const childGap=26;
  const childX=pillX+pillW+childGap;
  const childMaxW=Math.max(96,VIEW_W-MARGIN_X-childX);
  const {chipH}=childMetrics(typo);

  const weights=items.map(item=>{
   const ownPillH=pillHeightForTitle(item.title,basePillH,typo,pillW-28);
   const dLines=item.text?wrapLinesForWidth(item.text,pillW-14,typo.desc,0.59).length:0;
   const topicH=ownPillH+(dLines?dLines*typo.desc*1.22+8:0)+4;
   const childrenH=item.children.reduce((acc,c)=>acc+childBlockHeight(c,typo,4,true,Math.max(64,childMaxW-22),Math.max(48,childMaxW-24)),0);
   return Math.max(topicH,childrenH,ownPillH+6);
  });
  const slots=allocateSlots(items,weights,MARGIN_Y+2,VIEW_H-MARGIN_Y-2,gap);

  items.forEach((item,index)=>{
   const color=item.color||theme.colors[index%theme.colors.length];
   const slot=slots[index];
   const y=slot.y;
   const titleInnerW=Math.max(24,pillW-28);
   const titleFit=fitTextToBox(item.title,titleInnerW,null,typo.title,{factor:0.67,lineHeight:1.15,minSize:6,maxLines:null,weight:700});
   const pillH=Math.max(pillHeightForTitle(item.title,basePillH,typo,titleInnerW),titleFit.height+10);
   const hasDesc=!!String(item.text||'').trim();
   const singleDescH=Math.ceil(typo.desc*1.22+6);
   const dFit=hasDesc?fitTextToBox(item.text,Math.max(24,pillW-14),null,typo.desc,{factor:0.59,lineHeight:1.22,minSize:5.5,maxLines:null,weight:400}):null;
   const dLineCount=dFit?dFit.lines.length:0;
   const descBoxH=dFit?Math.max(singleDescH,dFit.height+6):singleDescH;
   const py=y-pillH/2-(hasDesc?Math.min(3,dLineCount)*typo.desc*0.44:0);
   const vis=topicHeaderVisual(pillX,py,pillW,pillH,color,paper,dark,nodeStyle,'right');
   const tPadLeft=nodeStyle==='card'?16:14;
   const tPadRight=nodeStyle==='card'?12:14;
   const tPadV=(pillH-titleFit.height)/2;
   const tFirstY=py+tPadV+titleFit.size*baselineOffsetRatio(titleFit.size,700,titleFit.lineHeight);
   let g='';
   const childGroups=[];
   const activeCls=index===activeIdx?' is-active':'';
   const lineEndX=showNumbers?topicX-dotR:pillX;
   g+=`<path d="${branchPath(centerX+hub.w/2-1,cy,lineEndX,py+pillH/2,branchStyle,'horizontal')}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
   if(showNumbers){
    const badgeInk=inkOn(color);
    g+=`<circle cx="${topicX.toFixed(1)}" cy="${(py+pillH/2).toFixed(1)}" r="${dotR.toFixed(1)}" fill="${color}" stroke="${paper}" stroke-width="2"/>`;
    g+=`<text x="${topicX.toFixed(1)}" y="${(py+pillH/2+typo.node*0.35).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="${(typo.node*0.9).toFixed(1)}" font-weight="700" fill="${badgeInk}">${String(index+1).padStart(2,'0')}</text>`;
   }
   g+=activeHalo(index,pillX,py,pillW,pillH,vis.rx,color);
   g+=vis.svg;
   g+=renderMultilineText(titleFit.lines,pillX+tPadLeft,tFirstY,titleFit.size,titleFit.lineHeight,vis.ink,'start',700);
   if(_regions){
    _regions.push({field:'topicTitle',topicIndex:index,x:pillX,y:py,w:pillW,h:pillH,size:titleFit.size,lineHeight:titleFit.lineHeight,weight:700,letterSpacing:0,padLeft:tPadLeft,padRight:tPadRight,padTop:tPadV,padBottom:tPadV,align:'left',color:vis.ink,bg:vis.bg,border:vis.border,multiline:true,maxLength:120,placeholder:`Tópico ${index+1}`,rx:vis.rx});
    _regions.push({field:'topicText',topicIndex:index,x:pillX+4,y:py+pillH+2,w:pillW-4,h:descBoxH,size:dFit?dFit.size:typo.desc,lineHeight:dFit?dFit.lineHeight:1.22,weight:400,letterSpacing:0,padLeft:6,padRight:4,padTop:3,padBottom:3,topAligned:true,align:'left',color:muted,bg:paper,multiline:true,maxLength:300,placeholder:'Descrição…',rx:5});
   }
   if(dFit){
    g+=renderMultilineText(dFit.lines,pillX+10,py+pillH+5+dFit.size*baselineOffsetRatio(dFit.size,400,dFit.lineHeight),dFit.size,dFit.lineHeight,muted,'start',400);
   }
   if(item.children.length){
    const baseLeafW=Math.max(48,childMaxW-24-typo.leaf*1.4);
    const leafW=clamp(Math.round(baseLeafW*ls.level3),48,Math.max(60,VIEW_W-MARGIN_X-childX-24));
    const chipWidths=item.children.map(child=>{
     const title=typeof child==='string'?child:child.title;
     const longestLine=Math.max(...String(title).split('\n').map(l=>estimateTextW(l,typo.child,0.63,600)),0);
     const baseChipW=clamp(Math.max(108,longestLine+24),Math.min(childMaxW-4,108),Math.max(110,childMaxW-4));
     return clamp(Math.round(baseChipW*ls.level2),64,Math.max(72,childMaxW-4));
    });
    const cHeights=item.children.map((c,ci)=>childBlockHeight(c,typo,4,true,Math.max(42,chipWidths[ci]-22),leafW));
    const totalCH=cHeights.reduce((a,b)=>a+b,0)-4;
    const availScale=totalCH>slot.h+6?(slot.h+6)/totalCH:1;
    let cyCursor=y-(totalCH*availScale)/2;
    const pillEdgeY=py+pillH/2;
    item.children.forEach((child,ci)=>{
     const ch=cHeights[ci]*availScale;
     const title=typeof child==='string'?child:child.title;
     const chipW=chipWidths[ci];
     const chipInnerW=Math.max(48,chipW-22);
     const cFit=fitTextToBox(title,chipInnerW,availScale<0.95?Math.max(chipH*0.85,ch-2)-2:null,typo.child,{factor:0.63,lineHeight:1.15,minSize:5.5,maxLines:null,weight:600});
     const targetChipH=Math.max(childTitleBoxHeight(title,chipH,typo,chipInnerW),cFit.height+8);
     const effChipH=clamp(availScale<0.95?Math.min(targetChipH,Math.max(chipH*0.85,ch-2)):targetChipH,14,targetChipH);
     const chipY=cyCursor+effChipH/2;
     const cPadV=(effChipH-cFit.height)/2;
     const cFirstY=chipY-effChipH/2+cPadV+cFit.size*baselineOffsetRatio(cFit.size,600,cFit.lineHeight);
     let cSvg='';
     cSvg+=`<path d="${branchPath(pillX+pillW,pillEdgeY,childX,chipY,branchStyle,'horizontal')}" fill="none" stroke="${color}" stroke-width="1.6" stroke-opacity=".85" stroke-linejoin="round"/>`;
     cSvg+=`<rect x="${childX.toFixed(1)}" y="${(chipY-effChipH/2).toFixed(1)}" width="${chipW.toFixed(1)}" height="${effChipH.toFixed(1)}" rx="${Math.min(effChipH/2,nodeStyle==='card'?8:14).toFixed(1)}" fill="${chipFill}" stroke="${color}" stroke-width="1.25"/>`;
     cSvg+=renderMultilineText(cFit.lines,childX+11,cFirstY,cFit.size,cFit.lineHeight,ink,'start',600);
     childGroups.push(`<g class="mind-subtopic${activeCls}" data-mind-topic="${index}" data-mind-level="2" data-mind-child="${ci}" data-side="right">${cSvg}</g>`);
     if(_regions)_regions.push({field:'childTitle',topicIndex:index,childIndex:ci,x:childX,y:chipY-effChipH/2,w:chipW,h:effChipH,size:cFit.size,lineHeight:cFit.lineHeight,weight:600,letterSpacing:0,padLeft:11,padRight:11,padTop:cPadV,padBottom:cPadV,align:'left',color:ink,bg:chipFill,border:color,multiline:true,maxLength:120,placeholder:'Subtópico',rx:Math.min(effChipH/2,14)});
     if(typeof child==='object'&&child.children?.length){
      let leafY=chipY+effChipH/2+3;
      child.children.forEach((leaf,li)=>{
       const lBoxH=leafHeight(leaf,typo,leafW)*availScale;
       const lFit=fitTextToBox(leaf,leafW,availScale<0.95?Math.max(11,lBoxH):null,typo.leaf,{factor:0.59,lineHeight:1.2,minSize:5.5,maxLines:null,weight:400});
       const firstLY=leafY+lFit.size*baselineOffsetRatio(lFit.size,400,lFit.lineHeight);
       const bulletW=estimateTextW('• ',lFit.size,0.59,400);
       const lBullet=`<text x="${(childX+12).toFixed(1)}" y="${firstLY.toFixed(1)}" font-family="${FONT}" font-size="${lFit.size.toFixed(2)}" fill="${muted}">•</text>`;
       const lLines=lBullet+lFit.lines.map((ln,k)=>`<text x="${(childX+12+bulletW).toFixed(1)}" y="${(firstLY+k*lFit.size*lFit.lineHeight).toFixed(1)}" font-family="${FONT}" font-size="${lFit.size.toFixed(2)}" fill="${muted}">${esc(ln)}</text>`).join('');
       childGroups.push(`<g class="mind-leaf${activeCls}" data-mind-topic="${index}" data-mind-level="3" data-mind-child="${ci}" data-mind-leaf="${li}" data-side="right">${lLines}</g>`);
       if(_regions)_regions.push({field:'leafText',topicIndex:index,childIndex:ci,leafIndex:li,x:childX+10,y:leafY,w:Math.max(48,leafW+2+bulletW+4),h:Math.max(1,lBoxH-0.5),size:lFit.size,lineHeight:lFit.lineHeight,weight:400,letterSpacing:0,padLeft:2+bulletW,padRight:4,padTop:0,padBottom:0,topAligned:true,align:'left',color:muted,bg:paper,multiline:true,maxLength:120,placeholder:'Detalhe',rx:3});
       leafY+=lBoxH;
      });
     }
     cyCursor+=ch;
    });
   }
   nodes+=`<g class="mind-topic${activeCls}" data-mind-topic="${index}" data-mind-level="1" data-side="right">${g}</g>`;
   if(childGroups.length)nodes+=childGroups.join('');
  });
  centerMarkup=renderCenterHub(centerX,cy,hub,theme,paper,dark,ink,_regions,false);
 } else if(map.layoutMode==='top'){
  const rows=count<=5?1:2;
  const topRowCount=rows===1?count:Math.ceil(count/2);
  const botRowCount=count-topRowCount;
  const hub=measureHub(map,{minW:280,maxW:560,minH:rows===1?82:70,maxH:rows===1?132:106,prefTitle:rows===1?26:22,prefSub:rows===1?13.5:12,scale:ls.center,maxWLimit:760,maxHLimit:rows===1?190:155});
  const hubY=MARGIN_Y+hub.h/2+4;
  const rowGapTop=rows===1?30:22;
  const firstRowTop=hubY+hub.h/2+rowGapTop;
  const availCardsH=VIEW_H-MARGIN_Y-firstRowTop;
  const rowConfigs=rows===1
   ?[{start:0,len:count,topY:firstRowTop,maxCardH:availCardsH}]
   :[
     {start:0,len:topRowCount,topY:firstRowTop,maxCardH:Math.floor((availCardsH-18)/2)},
     {start:topRowCount,len:botRowCount,topY:firstRowTop+Math.floor((availCardsH-18)/2)+18,maxCardH:Math.floor((availCardsH-18)/2)}
    ];
  const minColGap=rows===1&&count<=3?20:rows===1&&count===4?14:10;
  const maxColW=Math.min(300,(VIEW_W-MARGIN_X*2-minColGap*(Math.max(topRowCount,botRowCount)-1))/Math.max(1,Math.max(topRowCount,botRowCount)));

  const baseTypo=fitScale(s=>{
   const t=scaleToTypo(s);
   const baseHeadH=clamp(t.title*1.92,24,44);
   const {chipH}=childMetrics(t);
   return rowConfigs.every(row=>{
    const colItems=items.slice(row.start,row.start+row.len);
    const maxNeed=Math.max(0,...colItems.map(item=>{
     const ownHeadH=pillHeightForTitle(item.title,baseHeadH,t,maxColW-24);
     const descW=maxColW-16;
     const dLines=item.text?wrapLinesForWidth(item.text,descW,t.desc,0.59).length:0;
     let h=ownHeadH+12+(dLines?dLines*t.desc*1.22+8:0)+12;
     item.children.forEach(c=>{
      const cTitle=typeof c==='string'?c:c.title;
      h+=childTitleBoxHeight(cTitle,chipH,t,maxColW-30)+4;
      if(rows===1&&typeof c==='object'&&c.children?.length){
       h+=c.children.reduce((acc,lf)=>acc+leafHeight(lf,t,Math.max(40,maxColW-38-t.leaf*1.4)),0)+2;
      }
     });
     return h;
    }));
    return maxNeed<=row.maxCardH;
   });
  },1.3,0.58,0.04,fontScale);
  const typo=applyLevelScales(baseTypo);

  const {chipH}=childMetrics(typo);
  const baseHeadH=clamp(typo.title*1.92,22,68);
  const badgeR=showNumbers?clamp(typo.node*0.85,8,20):0;

  rowConfigs.forEach((row,rowIdx)=>{
   const gap=row.len>=5?10:row.len===4?14:20;
   const totalGap=gap*(row.len-1);
   const baseColW=Math.min(300,(VIEW_W-MARGIN_X*2-totalGap)/Math.max(1,row.len));
   const maxColAllowed=Math.max(90,(VIEW_W-MARGIN_X*2-Math.max(6,gap)*(row.len-1))/Math.max(1,row.len));
   const colW=clamp(Math.round(baseColW*ls.level1),90,maxColAllowed);
   const rowW=colW*row.len+totalGap;
   const startX=cx-rowW/2;
   for(let k=0;k<row.len;k++){
    const index=row.start+k;
    const item=items[index];
    const color=item.color||theme.colors[index%theme.colors.length];
    const colX=startX+k*(colW+gap);
    const colCX=colX+colW/2;
    const headInnerW=Math.max(24,colW-24);
    const titleFit=fitTextToBox(item.title,headInnerW,null,typo.title,{factor:0.67,lineHeight:1.14,minSize:6,maxLines:null,weight:700});
    const headH=Math.max(pillHeightForTitle(item.title,baseHeadH,typo,headInnerW),titleFit.height+10);
    const headY=row.topY+badgeR*0.55;
    const vis=topicHeaderVisual(colX,headY,colW,headH,color,paper,dark,nodeStyle,'right');
    const tPadV=(headH-titleFit.height)/2;
    const tFirstY=headY+tPadV+titleFit.size*baselineOffsetRatio(titleFit.size,700,titleFit.lineHeight);
    const descW=colW-16;
    const hasDesc=!!String(item.text||'').trim();
    const dRes=hasDesc?fitTextToBox(item.text,descW,null,typo.desc,{factor:0.59,lineHeight:1.22,minSize:6,maxLines:null,weight:400}):{lines:[],size:typo.desc,lineHeight:1.22,height:0};
    let g='';
    const childGroups=[];
    const side=colCX>=cx?'right':'left';
    const activeCls=index===activeIdx?' is-active':'';
    const hubBottomY=hubY+hub.h/2;
    if(rowIdx===0){
     g+=`<path d="${branchPath(cx,hubBottomY,colCX,headY-badgeR*0.2,branchStyle,'vertical')}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    }else{
     g+=`<path d="${branchPath(cx,hubBottomY,colCX,headY-badgeR*0.2,branchStyle,'vertical')}" fill="none" stroke="${color}" stroke-width="1.8" stroke-opacity=".42" stroke-dasharray="4 4" stroke-linejoin="round"/>`;
    }
    let contentNeed=headH+10+(dRes.height?dRes.height+8:0)+10;
    item.children.forEach(c=>{
     const cTitle=typeof c==='string'?c:c.title;
     contentNeed+=childTitleBoxHeight(cTitle,chipH,typo,colW-30)+4;
     if(rows===1&&typeof c==='object'&&c.children?.length){
      contentNeed+=c.children.reduce((acc,lf)=>acc+leafHeight(lf,typo,Math.max(40,colW-38-typo.leaf*1.4)),0)+2;
     }
    });
    const cardBottom=Math.min(row.topY+row.maxCardH,headY+contentNeed);
    if(nodeStyle!=='minimal'){
     g+=`<rect x="${colX.toFixed(1)}" y="${(headY+headH*0.42).toFixed(1)}" width="${colW.toFixed(1)}" height="${Math.max(40,cardBottom-(headY+headH*0.42)).toFixed(1)}" rx="12" fill="${chipFill}" stroke="${color}" stroke-opacity=".35" stroke-width="1.25"/>`;
    }
    g+=activeHalo(index,colX,headY,colW,Math.max(40,cardBottom-headY),12,color);
    g+=vis.svg;
    if(showNumbers){
     const badgeInk=inkOn(color);
     g+=`<circle cx="${colCX.toFixed(1)}" cy="${headY.toFixed(1)}" r="${badgeR.toFixed(1)}" fill="${color}" stroke="${paper}" stroke-width="2"/>`;
     g+=`<text x="${colCX.toFixed(1)}" y="${(headY+typo.node*0.32).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="${(typo.node*0.86).toFixed(1)}" font-weight="700" fill="${badgeInk}">${String(index+1).padStart(2,'0')}</text>`;
    }
    g+=renderMultilineText(titleFit.lines,colCX,tFirstY,titleFit.size,titleFit.lineHeight,vis.ink,'middle',700);
    let cursorY=headY+headH+6;
    if(_regions){
     _regions.push({field:'topicTitle',topicIndex:index,x:colX,y:headY,w:colW,h:headH,size:titleFit.size,lineHeight:titleFit.lineHeight,weight:700,letterSpacing:0,padLeft:12,padRight:12,padTop:tPadV,padBottom:tPadV,align:'center',color:vis.ink,bg:vis.bg,border:vis.border,multiline:true,maxLength:120,placeholder:`Tópico ${index+1}`,rx:vis.rx});
     _regions.push({field:'topicText',topicIndex:index,x:colX+5,y:headY+headH+3,w:colW-10,h:Math.max(24,dRes.height+6),size:dRes.size,lineHeight:dRes.lineHeight,weight:400,letterSpacing:0,padLeft:3,padRight:3,padTop:3,padBottom:3,topAligned:true,align:'center',color:muted,bg:chipFill,multiline:true,maxLength:300,placeholder:'Descrição…',rx:5});
    }
    if(hasDesc){
     g+=renderMultilineText(dRes.lines,colCX,cursorY+dRes.size*baselineOffsetRatio(dRes.size,400,dRes.lineHeight),dRes.size,dRes.lineHeight,muted,'middle',400);
     cursorY+=dRes.height+6;
    }else{
     cursorY=headY+headH+10;
    }
    const maxChildY=row.topY+row.maxCardH-8;
    item.children.forEach((child,ci)=>{
     const title=typeof child==='string'?child:child.title;
     const childW=clamp(Math.round((colW-30)*ls.level2),56,Math.max(60,colW-18));
     const ownChipH=childTitleBoxHeight(title,chipH,typo,childW);
     if(cursorY+Math.min(ownChipH,16)>maxChildY)return;
     const cFit=fitTextToBox(title,childW,null,typo.child,{factor:0.63,lineHeight:1.15,minSize:5.5,maxLines:null,weight:600});
     const cBoxH=Math.max(ownChipH,cFit.height+6);
     const cPadV=(cBoxH-cFit.height)/2;
     const cFirstY=cursorY+cPadV+cFit.size*baselineOffsetRatio(cFit.size,600,cFit.lineHeight);
     let cSvg='';
     cSvg+=`<circle cx="${(colX+13).toFixed(1)}" cy="${(cursorY+cBoxH/2).toFixed(1)}" r="${clamp(typo.child*0.24,2.5,4.2).toFixed(1)}" fill="${color}"/>`;
     cSvg+=renderMultilineText(cFit.lines,colX+22,cFirstY,cFit.size,cFit.lineHeight,ink,'start',600);
     childGroups.push(`<g class="mind-subtopic${activeCls}" data-mind-topic="${index}" data-mind-level="2" data-mind-child="${ci}" data-side="${side}">${cSvg}</g>`);
     if(_regions)_regions.push({field:'childTitle',topicIndex:index,childIndex:ci,x:colX+18,y:cursorY,w:childW+8,h:cBoxH,size:cFit.size,lineHeight:cFit.lineHeight,weight:600,letterSpacing:0,padLeft:4,padRight:4,padTop:cPadV,padBottom:cPadV,align:'left',color:ink,bg:chipFill,border:color,multiline:true,maxLength:120,placeholder:'Subtópico',rx:5});
     cursorY+=cBoxH+3;
     if(rows===1&&typeof child==='object'&&child.children?.length){
      child.children.forEach((leaf,li)=>{
       const leafW=clamp(Math.round(Math.max(40,colW-38-typo.leaf*1.4)*ls.level3),40,Math.max(48,colW-28));
       const lBoxH=leafHeight(leaf,typo,leafW);
       if(cursorY+typo.leaf*0.9>maxChildY)return;
       const lFit=fitTextToBox(leaf,leafW,null,typo.leaf,{factor:0.59,lineHeight:1.2,minSize:5.5,maxLines:null,weight:400});
       const firstLY=cursorY+lFit.size*baselineOffsetRatio(lFit.size,400,lFit.lineHeight);
       const dashW=estimateTextW('– ',lFit.size,0.59,400);
       const lDash=`<text x="${(colX+26).toFixed(1)}" y="${firstLY.toFixed(1)}" font-family="${FONT}" font-size="${lFit.size.toFixed(2)}" fill="${muted}">–</text>`;
       const lLines=lDash+lFit.lines.map((ln,j)=>`<text x="${(colX+26+dashW).toFixed(1)}" y="${(firstLY+j*lFit.size*lFit.lineHeight).toFixed(1)}" font-family="${FONT}" font-size="${lFit.size.toFixed(2)}" fill="${muted}">${esc(ln)}</text>`).join('');
       childGroups.push(`<g class="mind-leaf${activeCls}" data-mind-topic="${index}" data-mind-level="3" data-mind-child="${ci}" data-mind-leaf="${li}" data-side="${side}">${lLines}</g>`);
       if(_regions)_regions.push({field:'leafText',topicIndex:index,childIndex:ci,leafIndex:li,x:colX+22,y:cursorY,w:leafW+4+dashW+4,h:Math.max(1,Math.max(lBoxH-0.5,lFit.height+1)),size:lFit.size,lineHeight:lFit.lineHeight,weight:400,letterSpacing:0,padLeft:4+dashW,padRight:4,padTop:0,padBottom:0,topAligned:true,align:'left',color:muted,bg:chipFill,multiline:true,maxLength:120,placeholder:'Detalhe',rx:3});
       cursorY+=Math.max(lBoxH,lFit.height+2);
      });
      cursorY+=2;
     }
    });
    nodes+=`<g class="mind-topic${activeCls}" data-mind-topic="${index}" data-mind-level="1" data-side="${side}">${g}</g>`;
    if(childGroups.length)nodes+=childGroups.join('');
   }
  });
  centerMarkup=renderCenterHub(cx,hubY,hub,theme,paper,dark,ink,_regions,true);
 } else if(map.layoutMode==='radial360'){
  const hub=measureHub(map,{minW:178,maxW:228,minH:92,maxH:152,prefTitle:count<=4?23:20,prefSub:12.5,scale:ls.center,maxWLimit:310,maxHLimit:225});
  const baseTypo=fitScale(s=>{
   if(count<=3)return s<=1.28;
   if(count<=4)return s<=1.12;
   if(count<=6)return s<=0.94;
   if(count<=8)return s<=0.82;
   return s<=0.72;
  },1.28,0.68,0.04,fontScale);
  const typo=applyLevelScales(baseTypo,ls);
  const startAngle=count===4?-Math.PI/4:-Math.PI/2;
  const rx=hasAnyChildren?(count<=4?196:count<=6?198:192):(count<=4?224:218);
  const ry=hasAnyChildren?(count<=4?148:count<=6?172:188):(count<=4?160:182);
  const dotR=showNumbers?clamp(typo.node*0.92,8,22):0;
  const basePillH=clamp(typo.title*1.82,20,60);
  const baseChipH=clamp(typo.child*1.68,14,44);

  items.forEach((item,index)=>{
   const angle=startAngle+(index/count)*Math.PI*2;
   const cosA=Math.cos(angle);
   const sinA=Math.sin(angle);
   const isTopBottom=Math.abs(cosA)<0.42;
   const side=cosA>=0?'right':'left';
   const x=cx+cosA*rx;
   const y=cy+sinA*ry;
   const color=item.color||theme.colors[index%theme.colors.length];
   const hasChildren=item.children.length>0;
   const longestT=Math.max(...String(item.title).split('\n').map(l=>estimateTextW(l,typo.title,0.67,700)),0);
   const basePillMaxW=isTopBottom?220:178;
   const basePillW=clamp(longestT+30,118,basePillMaxW);
   const pillW=clamp(Math.round(basePillW*ls.level1),76,isTopBottom?380:280);
   const titleInnerW=Math.max(24,pillW-24);
   const titleFit=fitTextToBox(item.title,titleInnerW,null,typo.title,{factor:0.67,lineHeight:1.14,minSize:6,maxLines:null,weight:700});
   const pillH=Math.max(pillHeightForTitle(item.title,basePillH,typo,titleInnerW),titleFit.height+10);

   let px,py,anchor;
   if(isTopBottom){
    anchor='middle';
    px=clamp(x-pillW/2,MARGIN_X,VIEW_W-MARGIN_X-pillW);
    py=sinA<0?clamp(y-dotR-pillH-10,MARGIN_Y+4,VIEW_H-MARGIN_Y-pillH):clamp(y+dotR+8,MARGIN_Y,VIEW_H-MARGIN_Y-pillH-46);
   }else{
    anchor=side==='right'?'start':'end';
    px=side==='right'?x+dotR+(showNumbers?8:0):x-dotR-(showNumbers?8:0)-pillW;
    px=clamp(px,MARGIN_X,VIEW_W-MARGIN_X-pillW);
    py=clamp(y-pillH/2,MARGIN_Y+8,VIEW_H-MARGIN_Y-pillH-34);
   }
   const vis=topicHeaderVisual(px,py,pillW,pillH,color,paper,dark,nodeStyle,side);
   const descX=anchor==='middle'?px+pillW/2:side==='right'?px+6:px+pillW-6;
   const descW=isTopBottom?Math.max(220,pillW):pillW+16;
   const hasDesc=!!String(item.text||'').trim();
   const dRes=hasDesc?fitTextToBox(item.text,descW,null,typo.desc,{factor:0.59,lineHeight:1.2,minSize:6,maxLines:null,weight:400}):{lines:[],size:typo.desc,lineHeight:1.2,height:0};
   const startX=cx+cosA*(hub.w/2-2);
   const startY=cy+sinA*(hub.h/2-2);
   let g='';
   const childGroups=[];
   const tPadV=(pillH-titleFit.height)/2;
   const tFirstY=py+tPadV+titleFit.size*baselineOffsetRatio(titleFit.size,700,titleFit.lineHeight);
   g+=`<path d="${branchPath(startX,startY,x,y,branchStyle,isTopBottom?'vertical':'horizontal')}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
   if(showNumbers){
    const badgeInk=inkOn(color);
    g+=`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${dotR.toFixed(1)}" fill="${color}" stroke="${paper}" stroke-width="2"/>`;
    g+=`<text x="${x.toFixed(1)}" y="${(y+typo.node*0.33).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="${(typo.node*0.88).toFixed(1)}" font-weight="700" fill="${badgeInk}">${String(index+1).padStart(2,'0')}</text>`;
   }
   g+=activeHalo(index,px,py,pillW,pillH,vis.rx,color);
   g+=vis.svg;
   g+=renderMultilineText(titleFit.lines,px+pillW/2,tFirstY,titleFit.size,titleFit.lineHeight,vis.ink,'middle',700);
   if(_regions){
    _regions.push({field:'topicTitle',topicIndex:index,x:px,y:py,w:pillW,h:pillH,size:titleFit.size,lineHeight:titleFit.lineHeight,weight:700,letterSpacing:0,padLeft:12,padRight:12,padTop:tPadV,padBottom:tPadV,align:'center',color:vis.ink,bg:vis.bg,border:vis.border,multiline:true,maxLength:120,placeholder:`Tópico ${index+1}`,rx:vis.rx});
    const dbx=anchor==='middle'?descX-descW/2-4:side==='right'?px:px+pillW-descW-12;
    _regions.push({field:'topicText',topicIndex:index,x:dbx,y:py+pillH,w:anchor==='middle'?descW+8:descW+12,h:Math.max(20,dRes.height+6),size:dRes.size,lineHeight:dRes.lineHeight,weight:400,letterSpacing:0,padLeft:anchor==='middle'?4:6,padRight:anchor==='middle'?4:6,padTop:3,padBottom:3,topAligned:true,align:anchor==='middle'?'center':anchor==='end'?'right':'left',color:muted,bg:paper,multiline:true,maxLength:300,placeholder:'Descrição…',rx:5});
   }
   if(hasDesc){
    g+=renderMultilineText(dRes.lines,descX,py+pillH+3+dRes.size*baselineOffsetRatio(dRes.size,400,dRes.lineHeight),dRes.size,dRes.lineHeight,muted,anchor,400);
   }
   const activeCls=index===activeIdx?' is-active':'';
   if(hasChildren){
    const visibleChildren=item.children;
    if(isTopBottom){
     const chipGap=6;
     const maxRowW=VIEW_W-MARGIN_X*2;
     const perChipMax=Math.min(Math.max(100,Math.floor((maxRowW-chipGap*(visibleChildren.length-1))/visibleChildren.length)),220);
     const widths=visibleChildren.map(c=>{
      const t=typeof c==='string'?c:c.title;
      const longest=Math.max(...String(t).split('\n').map(l=>estimateTextW(l,typo.child,0.63,600)),0);
      const baseW=clamp(longest+20,76,Math.min(perChipMax,148));
      return clamp(Math.round(baseW*ls.level2),56,perChipMax);
     });
     const totalW=widths.reduce((a,b)=>a+b,0)+chipGap*(visibleChildren.length-1);
     const rowY=sinA<0?Math.max(MARGIN_Y,py-baseChipH-8):Math.min(VIEW_H-MARGIN_Y-baseChipH,py+pillH+(dRes.height?dRes.height+8:6));
     let xCur=clamp(px+pillW/2-totalW/2,MARGIN_X,VIEW_W-MARGIN_X-totalW);
     visibleChildren.forEach((child,ci)=>{
      const title=typeof child==='string'?child:child.title;
      const w=widths[ci];
      const chipInnerW=Math.max(24,w-16);
      const cFit=fitTextToBox(title,chipInnerW,null,typo.child,{factor:0.63,lineHeight:1.15,minSize:5.5,maxLines:null,weight:600});
      const ch=Math.max(childTitleBoxHeight(title,baseChipH,typo,chipInnerW),cFit.height+8);
      const yChip=sinA<0?Math.max(MARGIN_Y,py-ch-8):Math.min(VIEW_H-MARGIN_Y-ch,rowY);
      const cPadV=(ch-cFit.height)/2;
      const cFirstY=yChip+cPadV+cFit.size*baselineOffsetRatio(cFit.size,600,cFit.lineHeight);
      let cSvg='';
      cSvg+=`<path d="${branchPath(px+pillW/2,sinA<0?py:py+pillH,xCur+w/2,sinA<0?yChip+ch:yChip,branchStyle,'vertical')}" fill="none" stroke="${color}" stroke-width="1.25" stroke-opacity=".75" stroke-linejoin="round"/>`;
      cSvg+=`<rect x="${xCur.toFixed(1)}" y="${yChip.toFixed(1)}" width="${w.toFixed(1)}" height="${ch.toFixed(1)}" rx="${Math.min(ch/2,nodeStyle==='card'?8:14).toFixed(1)}" fill="${chipFill}" stroke="${color}" stroke-width="1.15"/>`;
      cSvg+=renderMultilineText(cFit.lines,xCur+w/2,cFirstY,cFit.size,cFit.lineHeight,ink,'middle',600);
      childGroups.push(`<g class="mind-subtopic${activeCls}" data-mind-topic="${index}" data-mind-level="2" data-mind-child="${ci}" data-side="${side}">${cSvg}</g>`);
      if(_regions)_regions.push({field:'childTitle',topicIndex:index,childIndex:ci,x:xCur,y:yChip,w,h:ch,size:cFit.size,lineHeight:cFit.lineHeight,weight:600,letterSpacing:0,padLeft:8,padRight:8,padTop:cPadV,padBottom:cPadV,align:'center',color:ink,bg:chipFill,border:color,multiline:true,maxLength:120,placeholder:'Subtópico',rx:Math.min(ch/2,14)});
      xCur+=w+chipGap;
     });
    }else{
     const availOuter=side==='right'?VIEW_W-MARGIN_X-(px+pillW+12):px-12-MARGIN_X;
     const chipW=clamp(Math.round(Math.min(Math.max(76,availOuter),144)*ls.level2),56,Math.max(64,availOuter));
     const chipInnerW=Math.max(24,chipW-16);
     const fits=visibleChildren.map(c=>fitTextToBox(typeof c==='string'?c:c.title,chipInnerW,null,typo.child,{factor:0.63,lineHeight:1.15,minSize:5.5,maxLines:null,weight:600}));
     const heights=visibleChildren.map((c,ci)=>Math.max(childTitleBoxHeight(typeof c==='string'?c:c.title,baseChipH,typo,chipInnerW),fits[ci].height+8));
     const totalH=heights.reduce((a,b)=>a+b,0)+4*(visibleChildren.length-1);
     let cyChip=clamp(py+pillH/2-totalH/2,MARGIN_Y+2,VIEW_H-MARGIN_Y-totalH-2);
     const chipX=side==='right'?Math.min(VIEW_W-MARGIN_X-chipW,px+pillW+12):Math.max(MARGIN_X,px-12-chipW);
     const edgeStartX=side==='right'?px+pillW:px;
     const edgeEndX=side==='right'?chipX:chipX+chipW;
     visibleChildren.forEach((child,ci)=>{
      const title=typeof child==='string'?child:child.title;
      const ch=heights[ci];
      const cFit=fits[ci];
      const cPadV=(ch-cFit.height)/2;
      const cFirstY=cyChip+cPadV+cFit.size*baselineOffsetRatio(cFit.size,600,cFit.lineHeight);
      let cSvg='';
      cSvg+=`<path d="${branchPath(edgeStartX,py+pillH/2,edgeEndX,cyChip+ch/2,branchStyle,'horizontal')}" fill="none" stroke="${color}" stroke-width="1.25" stroke-opacity=".8" stroke-linejoin="round"/>`;
      cSvg+=`<rect x="${chipX.toFixed(1)}" y="${cyChip.toFixed(1)}" width="${chipW.toFixed(1)}" height="${ch.toFixed(1)}" rx="${Math.min(ch/2,nodeStyle==='card'?8:14).toFixed(1)}" fill="${chipFill}" stroke="${color}" stroke-width="1.15"/>`;
      cSvg+=renderMultilineText(cFit.lines,chipX+chipW/2,cFirstY,cFit.size,cFit.lineHeight,ink,'middle',600);
      childGroups.push(`<g class="mind-subtopic${activeCls}" data-mind-topic="${index}" data-mind-level="2" data-mind-child="${ci}" data-side="${side}">${cSvg}</g>`);
      if(_regions)_regions.push({field:'childTitle',topicIndex:index,childIndex:ci,x:chipX,y:cyChip,w:chipW,h:ch,size:cFit.size,lineHeight:cFit.lineHeight,weight:600,letterSpacing:0,padLeft:8,padRight:8,padTop:cPadV,padBottom:cPadV,align:'center',color:ink,bg:chipFill,border:color,multiline:true,maxLength:120,placeholder:'Subtópico',rx:Math.min(ch/2,14)});
      cyChip+=ch+4;
     });
    }
   }
   nodes+=`<g class="mind-topic${activeCls}" data-mind-topic="${index}" data-mind-level="1" data-side="${side}">${g}</g>`;
   if(childGroups.length)nodes+=childGroups.join('');
  });
  centerMarkup=renderCenterHub(cx,cy,hub,theme,paper,dark,ink,_regions,false);
 } else {
  // 'center' balanced left & right layout
  const leftCount=Math.ceil(count/2);
  const leftItems=items.map((item,index)=>({item,index})).slice(0,leftCount);
  const rightItems=items.map((item,index)=>({item,index})).slice(leftCount);
  const leftHasChildren=leftItems.some(e=>e.item.children.length>0);
  const rightHasChildren=rightItems.some(e=>e.item.children.length>0);
  const hubMaxW=hasAnyChildren?210:264;
  const hubOpts={minW:178,maxW:hubMaxW,minH:98,maxH:184,prefTitle:count<=4?25:22,prefSub:13.5,maxWLimit:hasAnyChildren?320:420,maxHLimit:270};
  const defaultHub=measureHub(map,{...hubOpts,scale:1});
  const hub=measureHub(map,{...hubOpts,scale:ls.center});
  const availH=VIEW_H-MARGIN_Y*2-4;
  const sideGap=entriesLen=>entriesLen>4?7:entriesLen>3?10:16;

  const sideGeom=(sideHasChildren,dotR,useScales=true)=>{
   const branch=showNumbers?15:20;
   const hubW=useScales?hub.w:defaultHub.w;
   const nodeX=hubW/2+branch+dotR;
   const pillGap=showNumbers?5:0;
   const remain=VIEW_W/2-MARGIN_X-nodeX-dotR-pillGap;
   const subGap=12;
   const basePillW=sideHasChildren?Math.floor((remain-subGap)*0.48):Math.floor(remain);
   const baseSubW=sideHasChildren?Math.max(70,remain-basePillW-subGap):0;
   if(!useScales)return {nodeX,pillGap,pillW:basePillW,subGap,subW:baseSubW,remain};
   const pillW=sideHasChildren
    ?clamp(Math.round(basePillW*ls.level1),76,Math.max(88,remain-subGap-64))
    :clamp(Math.round(basePillW*ls.level1),84,Math.max(96,remain));
   const subW=sideHasChildren
    ?clamp(Math.round(baseSubW*ls.level2),64,Math.max(72,remain-pillW-subGap))
    :0;
   return {nodeX,pillGap,pillW,subGap,subW,remain};
  };

  const baseTypo=fitScale(s=>{
   const t=scaleToTypo(s);
   const dotR=showNumbers?clamp(t.node*0.92,9.5,17):0;
   const basePillH=clamp(t.title*1.85,22,44);
   const checkSide=(entries,hasCh)=>{
    if(!entries.length)return true;
    const {pillW,subW}=sideGeom(hasCh,dotR,false);
    const gap=sideGap(entries.length);
    const need=entries.reduce((sum,{item})=>{
     const ownPillH=pillHeightForTitle(item.title,basePillH,t,pillW-24);
     const dLines=item.text?wrapLinesForWidth(item.text,pillW-8,t.desc,0.59).length:0;
     const topicH=ownPillH+(dLines?dLines*t.desc*1.22+8:0)+4;
     const childH=item.children.reduce((acc,c)=>acc+childBlockHeight(c,t,4,true,Math.max(48,subW-18),Math.max(40,subW-10)),0);
     return sum+Math.max(topicH,childH,ownPillH+6);
    },0)+gap*(entries.length-1);
    return need<=availH;
   };
   return checkSide(leftItems,leftHasChildren)&&checkSide(rightItems,rightHasChildren);
  },1.36,0.58,0.04,fontScale);
  const typo=applyLevelScales(baseTypo);

  const dotR=showNumbers?clamp(typo.node*0.92,8,23):0;
  const basePillH=clamp(typo.title*1.85,20,64);
  const {chipH}=childMetrics(typo);

  const renderSide=(entries,side)=>{
   if(!entries.length)return;
   const sideHasChildren=entries.some(e=>e.item.children.length>0);
   const geom=sideGeom(sideHasChildren,dotR);
   const nodeX=side==='right'?cx+geom.nodeX:cx-geom.nodeX;
   const {pillW,subW,subGap,pillGap}=geom;
   const pillX=side==='right'?nodeX+dotR+pillGap:nodeX-dotR-pillGap-pillW;
   const gap=sideGap(entries.length);
   const weights=entries.map(({item})=>{
    const ownPillH=pillHeightForTitle(item.title,basePillH,typo,pillW-24);
    const dLines=item.text?wrapLinesForWidth(item.text,pillW-8,typo.desc,0.59).length:0;
    const topicH=ownPillH+(dLines?dLines*typo.desc*1.22+8:0)+4;
    const childH=item.children.reduce((acc,c)=>acc+childBlockHeight(c,typo,4,true,Math.max(48,subW-18),Math.max(40,subW-10)),0);
    return Math.max(topicH,childH,ownPillH+6);
   });
   const slots=allocateSlots(entries,weights,MARGIN_Y+2,VIEW_H-MARGIN_Y-2,gap);

   entries.forEach(({item,index},rowIdx)=>{
    const color=item.color||theme.colors[index%theme.colors.length];
    const slot=slots[rowIdx];
    const y=slot.y;
    const titleInnerW=Math.max(24,pillW-24);
    const titleFit=fitTextToBox(item.title,titleInnerW,null,typo.title,{factor:0.67,lineHeight:1.15,minSize:6,maxLines:null,weight:700});
    const pillH=Math.max(pillHeightForTitle(item.title,basePillH,typo,titleInnerW),titleFit.height+10);
    const hasDesc=!!String(item.text||'').trim();
    const singleDescH=Math.ceil(typo.desc*1.22+6);
    const dFit=hasDesc?fitTextToBox(item.text,Math.max(24,pillW-12),null,typo.desc,{factor:0.59,lineHeight:1.22,minSize:5.5,maxLines:null,weight:400}):null;
    const dLineCount=dFit?dFit.lines.length:0;
    const descBoxH=dFit?Math.max(singleDescH,dFit.height+6):singleDescH;
    const py=y-pillH/2-(hasDesc?Math.min(3,dLineCount)*typo.desc*0.44:0);
    const pillMidY=py+pillH/2;
    const vis=topicHeaderVisual(pillX,py,pillW,pillH,color,paper,dark,nodeStyle,side);
    const tPadV=(pillH-titleFit.height)/2;
    const tFirstY=py+tPadV+titleFit.size*baselineOffsetRatio(titleFit.size,700,titleFit.lineHeight);
    const startX=side==='right'?cx+hub.w/2-2:cx-hub.w/2+2;
    const startY=cy+clamp((pillMidY-cy)*0.22,-hub.h*0.36,hub.h*0.36);
    const dir=side==='right'?1:-1;
    const lineEndX=showNumbers?nodeX-dir*dotR:(side==='right'?pillX:pillX+pillW);
    let g='';
    const childGroups=[];
    const activeCls=index===activeIdx?' is-active':'';
    g+=`<path d="${branchPath(startX,startY,lineEndX,pillMidY,branchStyle,'horizontal')}" fill="none" stroke="${color}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>`;
    if(showNumbers){
     const badgeInk=inkOn(color);
     g+=`<circle cx="${nodeX.toFixed(1)}" cy="${pillMidY.toFixed(1)}" r="${dotR.toFixed(1)}" fill="${color}" stroke="${paper}" stroke-width="2"/>`;
     g+=`<text x="${nodeX.toFixed(1)}" y="${(pillMidY+typo.node*0.33).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="${(typo.node*0.88).toFixed(1)}" font-weight="700" fill="${badgeInk}">${String(index+1).padStart(2,'0')}</text>`;
    }
    g+=activeHalo(index,pillX,py,pillW,pillH,vis.rx,color);
    g+=vis.svg;
    g+=renderMultilineText(titleFit.lines,pillX+pillW/2,tFirstY,titleFit.size,titleFit.lineHeight,vis.ink,'middle',700);
    if(_regions){
     _regions.push({field:'topicTitle',topicIndex:index,x:pillX,y:py,w:pillW,h:pillH,size:titleFit.size,lineHeight:titleFit.lineHeight,weight:700,letterSpacing:0,padLeft:12,padRight:12,padTop:tPadV,padBottom:tPadV,align:'center',color:vis.ink,bg:vis.bg,border:vis.border,multiline:true,maxLength:120,placeholder:`Tópico ${index+1}`,rx:vis.rx});
     _regions.push({field:'topicText',topicIndex:index,x:pillX,y:py+pillH+2,w:pillW,h:descBoxH,size:dFit?dFit.size:typo.desc,lineHeight:dFit?dFit.lineHeight:1.22,weight:400,letterSpacing:0,padLeft:6,padRight:6,padTop:3,padBottom:3,topAligned:true,align:side==='right'?'left':'right',color:muted,bg:paper,multiline:true,maxLength:300,placeholder:'Descrição…',rx:5});
    }
    if(dFit){
     const descX=side==='right'?pillX+6:pillX+pillW-6;
     g+=renderMultilineText(dFit.lines,descX,py+pillH+5+dFit.size*baselineOffsetRatio(dFit.size,400,dFit.lineHeight),dFit.size,dFit.lineHeight,muted,side==='right'?'start':'end',400);
    }
    if(item.children.length){
     const chipInnerW=Math.max(42,subW-18);
     const edgeStartX=side==='right'?pillX+pillW:pillX;
     const subX=side==='right'?Math.min(VIEW_W-MARGIN_X-subW,pillX+pillW+subGap):Math.max(MARGIN_X,pillX-subGap-subW);
     const edgeEndX=side==='right'?subX:subX+subW;
     const leafRegionW=clamp(Math.round(Math.max(40,subW-8)*ls.level3),36,Math.max(48,subW-8));
     const leafInnerW=Math.max(32,leafRegionW-4);
     const leafBoxX=clamp(subX+(subW-leafRegionW)/2,MARGIN_X,VIEW_W-MARGIN_X-leafRegionW);
     const cHeights=item.children.map(c=>childBlockHeight(c,typo,4,true,chipInnerW,leafInnerW));
     const totalCH=cHeights.reduce((a,b)=>a+b,0)-4;
     const availScale=totalCH>slot.h+6?(slot.h+6)/totalCH:1;
     let cursor=y-(totalCH*availScale)/2;
     item.children.forEach((child,ci)=>{
      const ch=cHeights[ci]*availScale;
      const title=typeof child==='string'?child:child.title;
      const cFit=fitTextToBox(title,chipInnerW,availScale<0.95?Math.max(chipH*0.85,ch-2)-2:null,typo.child,{factor:0.63,lineHeight:1.15,minSize:5.5,maxLines:null,weight:600});
      const targetChipH=Math.max(childTitleBoxHeight(title,chipH,typo,chipInnerW),cFit.height+8);
      const effChipH=clamp(availScale<0.95?Math.min(targetChipH,Math.max(chipH*0.85,ch-2)):targetChipH,14,targetChipH);
      const chipY=cursor+effChipH/2;
      const cPadV=(effChipH-cFit.height)/2;
      const cFirstY=chipY-effChipH/2+cPadV+cFit.size*baselineOffsetRatio(cFit.size,600,cFit.lineHeight);
      let cSvg='';
      cSvg+=`<path d="${branchPath(edgeStartX,pillMidY,edgeEndX,chipY,branchStyle,'horizontal')}" fill="none" stroke="${color}" stroke-width="1.45" stroke-opacity=".85" stroke-linejoin="round"/>`;
      cSvg+=`<rect x="${subX.toFixed(1)}" y="${(chipY-effChipH/2).toFixed(1)}" width="${subW.toFixed(1)}" height="${effChipH.toFixed(1)}" rx="${Math.min(effChipH/2,nodeStyle==='card'?8:14).toFixed(1)}" fill="${chipFill}" stroke="${color}" stroke-width="1.2"/>`;
      cSvg+=renderMultilineText(cFit.lines,subX+subW/2,cFirstY,cFit.size,cFit.lineHeight,ink,'middle',600);
      childGroups.push(`<g class="mind-subtopic${activeCls}" data-mind-topic="${index}" data-mind-level="2" data-mind-child="${ci}" data-side="${side}">${cSvg}</g>`);
      if(_regions)_regions.push({field:'childTitle',topicIndex:index,childIndex:ci,x:subX,y:chipY-effChipH/2,w:subW,h:effChipH,size:cFit.size,lineHeight:cFit.lineHeight,weight:600,letterSpacing:0,padLeft:9,padRight:9,padTop:cPadV,padBottom:cPadV,align:'center',color:ink,bg:chipFill,border:color,multiline:true,maxLength:120,placeholder:'Subtópico',rx:Math.min(effChipH/2,14)});
      if(typeof child==='object'&&child.children?.length){
       let leafY=chipY+effChipH/2+3;
       child.children.forEach((leaf,li)=>{
        const lBoxH=leafHeight(leaf,typo,leafInnerW)*availScale;
        const lFit=fitTextToBox(leaf,leafInnerW,availScale<0.95?Math.max(11,lBoxH):null,typo.leaf,{factor:0.59,lineHeight:1.2,minSize:5.5,maxLines:null,weight:400});
        const firstLY=leafY+lFit.size*baselineOffsetRatio(lFit.size,400,lFit.lineHeight);
        const lSvg=renderMultilineText(lFit.lines,leafBoxX+leafRegionW/2,firstLY,lFit.size,lFit.lineHeight,muted,'middle',400);
        childGroups.push(`<g class="mind-leaf${activeCls}" data-mind-topic="${index}" data-mind-level="3" data-mind-child="${ci}" data-mind-leaf="${li}" data-side="${side}">${lSvg}</g>`);
        if(_regions)_regions.push({field:'leafText',topicIndex:index,childIndex:ci,leafIndex:li,x:leafBoxX,y:leafY,w:leafRegionW,h:Math.max(1,lBoxH-0.5),size:lFit.size,lineHeight:lFit.lineHeight,weight:400,letterSpacing:0,padLeft:2,padRight:2,padTop:0,padBottom:0,topAligned:true,align:'center',color:muted,bg:paper,multiline:true,maxLength:120,placeholder:'Detalhe',rx:3});
        leafY+=lBoxH;
       });
      }
      cursor+=ch;
     });
    }
    nodes+=`<g class="mind-topic${activeCls}" data-mind-topic="${index}" data-mind-level="1" data-side="${side}">${g}</g>`;
    if(childGroups.length)nodes+=childGroups.join('');
   });
  };
  renderSide(leftItems,'left');
  renderSide(rightItems,'right');
  centerMarkup=renderCenterHub(cx,cy,hub,theme,paper,dark,ink,_regions,false);
 }

 const effectClass=animate?` anim-preview-${effect||map.animationEffect}`:'';
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" preserveAspectRatio="xMidYMid meet" class="mind-map-svg${effectClass}" style="background:transparent">${bgLayer}${nodes}${centerMarkup}</svg>`;
}

export function mindMapEditableRegions(source,options={}){
 const regions=[];
 mindMapSvg(source,{...options,_regions:regions});
 return regions;
}

export function mindMapSvgParts(source,options){
 const full=mindMapSvg(source,options);
 const open=full.indexOf('>')+1;
 const close=full.lastIndexOf('</svg>');
 const body=full.slice(open,close);
 const bg=body.match(/<rect class="mind-bg"[^>]*\/>/)?.[0]||'';
 const topics=[...body.matchAll(/<g class="mind-topic[^"]*"[^>]*>[\s\S]*?<\/g>/g)].map(match=>match[0]);
 const subtopics=[...body.matchAll(/<g class="mind-subtopic[^"]*"[^>]*>[\s\S]*?<\/g>/g)].map(match=>match[0]);
 const leaves=[...body.matchAll(/<g class="mind-leaf[^"]*"[^>]*>[\s\S]*?<\/g>/g)].map(match=>match[0]);
 const center=body.match(/<g class="mind-center"[^>]*>[\s\S]*?<\/g>/)?.[0]||'';
 const svg=content=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" preserveAspectRatio="xMidYMid meet">${content}</svg>`;
 const groups=[...body.matchAll(/<g class="mind-(topic|subtopic|leaf)[^"]*"([^>]*)>[\s\S]*?<\/g>/g)].map(match=>{
  const attrs=match[2]||'';
  const childMatch=attrs.match(/data-mind-child="(\d+)"/);
  const leafMatch=attrs.match(/data-mind-leaf="(\d+)"/);
  return {
   kind:match[1],
   level:match[1]==='topic'?1:match[1]==='subtopic'?2:3,
   topicIndex:Number(attrs.match(/data-mind-topic="(\d+)"/)?.[1]||0),
   ...(childMatch?{childIndex:Number(childMatch[1])}:{}),
   ...(leafMatch?{leafIndex:Number(leafMatch[1])}:{}),
   svg:svg(match[0])
  };
 });
 return {center:svg(bg+center),topics:topics.map(svg),subtopics:subtopics.map(svg),leaves:leaves.map(svg),groups};
}
