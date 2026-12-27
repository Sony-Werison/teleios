import {curveControl} from './geometry.js';
import {bibleReferenceBooks} from './bible-reference.js';
import {BIBLE_REPOSITORY_EDITIONS,BIBLE_REPOSITORY_LICENSE_URL,BIBLE_REPOSITORY_URL,downloadBibleEdition} from './bible-repository.js';
import {searchInstalledBibles,appendHighlightedVerse,hasSearchInput} from './bible-search.js';
import {defaultHighlightPresets} from './highlight-presets.js';
import {defaultDiagramNotePresets,normalizeDiagramNotePreset,renderDiagramNotePresetEditor} from './diagram-note-presets.js';
import {renderPresetEditor,openPresetEditor,paintPreset} from './highlight-preset-editor.js';
import {createCloudStorage} from './cloud-storage.js';
import bundledSermonOutline from './sermon-outline.json';
import bundledSermonStructureProfiles from './sermon-outline-profiles.json';
import expositorySermonOutline from './sermon-outline-expositiva.js';
let sermonOutlineSource=(()=>{try{const profiles=JSON.parse(localStorage.getItem('canvas-biblico-sermon-structure-profiles-v1')||'null'),active=profiles?.profiles?.find(item=>item.id===profiles.activeId)?.structure;if(profiles?.activeId==='none')return {...JSON.parse(JSON.stringify(bundledSermonOutline)),parts:[],stages:[]};if(active?.schemaVersion===2&&Array.isArray(active.stages))return active;const saved=JSON.parse(localStorage.getItem('canvas-biblico-sermon-structure-v1')||'null');if(saved?.schemaVersion===2&&Array.isArray(saved.stages))return saved}catch{}return bundledSermonOutline})();
const sermonStageAliases={};
const sermonV2FieldSources=Object.create(null);
function normalizeSermonOutline(source){if(source.schemaVersion!==2||!Array.isArray(source.stages))return source;const sections=[],stages={};for(const stage of source.stages){if(!stage.passageTabMode)stage.passageTabMode=/livro/i.test(stage.title)?'books':/passagem|ouvintes/i.test(stage.title)?'passages':'none';if(stage.passageTabMode!=='none')for(const group of stage.groups||[])group.passageTabMode='none';const key=sermonStageAliases[stage.id]||stage.id,indices=[];for(const group of stage.groups||[]){const index=sections.length,fields=(group.fields||[]).map(field=>{sermonV2FieldSources[field.id]=field;return{k:field.id,q:field.label||'',h:[field.hint,field.help,field.example?`Exemplo: ${field.example}`:''].filter(Boolean).join(' · '),d:[...(field.relatedQuestions||[]),...(field.dependsOn||[]),...(field.refs||[])],c:field.type==='checkbox',options:field.options||[],type:field.type};});sections.push({t:group.title||stage.title,s:group.hint||'',f:fields,_v2:true,_group:group,_stage:stage.id});indices.push(index);}stages[key]={title:stage.title,intro:stage.intro||'',navLabel:stage.navLabel||stage.title,sections:indices};}return{...source,stages,sections,genres:source.genres||{},genreQuestions:source.genreQuestions||{},applicationQuestions:[],_v2:true};}
let sermonOutline=normalizeSermonOutline(sermonOutlineSource);
if (sermonOutline._v2) for (const bank of Object.values(sermonOutlineSource.genreQuestions || {})) {
  for (const questions of Object.values(bank)) for (const field of questions) sermonV2FieldSources[field.id] = field;
}
let sermonGenres=Object.keys(sermonOutline.genres||{}).length?sermonOutline.genres:bundledSermonOutline.genres,sermonGenreQuestions=sermonOutline.genreQuestions,sermonFormSections=sermonOutline.sections,sermonApplicationQuestions=sermonOutline.applicationQuestions;
import {reflowAfterDrag,fitRowsToSlides,applySlideBreaks,diagramPageHeight,repairDiagramWordBounds} from './flow.js';
import {openColorPalette} from './colors.js';
import {renderStructureLayout,validateSermonStructure} from './structure-editor.js';
import {mountStructureMap} from './structure-map.js';
import {guidesFor,connectionAnchorPoint,connectionLine,layoutReverses,wordDecorationRuns,underlinePaths} from './geometry.js';
import {createDiagramPowerPoint} from './powerpoint.js';
import {verseToGlobalIndex,globalIndexToRef,getVerseXrefs,preloadXref} from './bible-xref.js';
import {enableOutlineMarkdown,markdownOutlineHtml} from './outline-markdown.js';
import {diagramObjectDefaults,diagramObjectSvg,diagramShapeGroups,diagramShapes,isDiagramObject} from './diagram-objects.js';
import {createMindMap,normalizeMindMap,mindMapThemes,mindMapTemplates,mindMapSvg,mindMapEditableRegions} from './mind-map.js';
import {ensureBibleArtToggle,updateBibleArtBackdrop,clearBibleArtBackdrop,refreshBibleArtPericope} from './bible-art.js';
import {getOriginalChapter,getOriginalVerseWords,getStrongsOccurrences,searchOriginalLexicon,getOriginalLexiconEntry} from './bible-original.js';
import {initFocusPomodoro,formatStudyDuration} from './focus-pomodoro.js';
const $ = id => document.getElementById(id);
const board = $('board'), status = $('status');
const diagramStorageKey = 'canvas-biblico-web-v1';
const standaloneDiagramStorageKey = 'canvas-biblico-reader-diagram-v1';
let key = diagramStorageKey;
let activeDiagramSermonId = '';
const highlightPresetStorageKey='canvas-biblico-highlight-presets-v1';
const highlightPresetProfilesKey='canvas-biblico-highlight-profiles-v1';
const normalizeHighlightPreset=preset=>({...preset,keywords:Array.isArray(preset.keywords)?preset.keywords:[],autoMode:['keywords','recurring'].includes(preset.autoMode)?preset.autoMode:'manual',minOccurrences:Math.max(2,Number(preset.minOccurrences)||2)});
let sharedHighlightPresets=(()=>{try{const saved=JSON.parse(localStorage.getItem(highlightPresetStorageKey)||'null');if(Array.isArray(saved)&&saved.length)return saved.map(normalizeHighlightPreset)}catch{}return defaultHighlightPresets.map(normalizeHighlightPreset)})();
let highlightPresetProfiles=(()=>{try{const saved=JSON.parse(localStorage.getItem(highlightPresetProfilesKey)||'null');if(Array.isArray(saved)&&saved.length)return saved.map(profile=>({...profile,presets:(profile.presets||[]).map(normalizeHighlightPreset),categories:Array.isArray(profile.categories)?profile.categories:[]}))}catch{}return [{id:'profile-default',name:'Padrão',presets:sharedHighlightPresets.map(preset=>({...preset,keywords:[...preset.keywords]})),categories:[...new Set(sharedHighlightPresets.map(preset=>preset.category||'Outros'))]}]})();
let activeHighlightPresetProfileId=(()=>{try{return localStorage.getItem('canvas-biblico-highlight-active-profile-v1')||highlightPresetProfiles[0]?.id}catch{return highlightPresetProfiles[0]?.id}})();
if(!highlightPresetProfiles.some(profile=>profile.id===activeHighlightPresetProfileId))activeHighlightPresetProfileId=highlightPresetProfiles[0]?.id;
let activeHighlightPresetProfile=highlightPresetProfiles.find(profile=>profile.id===activeHighlightPresetProfileId);
if(activeHighlightPresetProfile){sharedHighlightPresets=activeHighlightPresetProfile.presets.map(normalizeHighlightPreset);if(!sharedHighlightPresets.length&&highlightPresetProfiles.length===1)sharedHighlightPresets=defaultHighlightPresets.map(normalizeHighlightPreset);}
let highlightPresetCategories=activeHighlightPresetProfile?.categories?.length?[...activeHighlightPresetProfile.categories]:[...new Set(sharedHighlightPresets.map(preset=>preset.category||'Outros'))];
let collapsedPresetCategories=new Set();
function saveSharedHighlightPresets(){try{activeHighlightPresetProfile=highlightPresetProfiles.find(profile=>profile.id===activeHighlightPresetProfileId);if(activeHighlightPresetProfile){activeHighlightPresetProfile.presets=sharedHighlightPresets.map(preset=>({...preset,keywords:[...(preset.keywords||[])]}));activeHighlightPresetProfile.categories=[...highlightPresetCategories]}localStorage.setItem(highlightPresetStorageKey,JSON.stringify(sharedHighlightPresets));localStorage.setItem(highlightPresetProfilesKey,JSON.stringify(highlightPresetProfiles));localStorage.setItem('canvas-biblico-highlight-active-profile-v1',activeHighlightPresetProfileId||'')}catch{report('Não foi possível salvar os presets neste navegador.')}}
function switchHighlightPresetProfile(profileId){const profile=highlightPresetProfiles.find(item=>item.id===profileId);if(!profile)return;activeHighlightPresetProfileId=profile.id;activeHighlightPresetProfile=profile;sharedHighlightPresets=profile.presets.map(normalizeHighlightPreset);highlightPresetCategories=[...new Set([...(profile.categories||[]),...sharedHighlightPresets.map(preset=>preset.category||'Outros')])];collapsedPresetCategories.clear();saveSharedHighlightPresets();renderHighlightPresetSidebar()}
function openHighlightProfileNameDialog(action,profileId){let dialog=document.querySelector('#highlight-profile-name-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='highlight-profile-name-dialog';dialog.className='category-name-dialog highlight-profile-name-dialog';dialog.innerHTML='<form><header><div><h2 data-profile-dialog-title></h2><p data-profile-dialog-description></p></div><button type="button" data-profile-dialog-close aria-label="Fechar">×</button></header><label>Nome do perfil<input name="name" type="text" maxlength="60" required></label><p data-profile-dialog-error role="status"></p><footer><button type="button" data-profile-dialog-cancel>Cancelar</button><button type="submit" class="primary" data-profile-dialog-submit></button></footer></form>';document.body.append(dialog);const form=dialog.querySelector('form'),close=()=>dialog.close();dialog.querySelector('[data-profile-dialog-close]').onclick=close;dialog.querySelector('[data-profile-dialog-cancel]').onclick=close;form.onsubmit=event=>{event.preventDefault();const clean=form.elements.name.value.trim(),error=form.querySelector('[data-profile-dialog-error]'),target=highlightPresetProfiles.find(profile=>profile.id===dialog.dataset.profileId);error.textContent='';if(!clean){form.elements.name.focus();return}if(highlightPresetProfiles.some(profile=>normalizeRef(profile.name)===normalizeRef(clean)&&profile.id!==target?.id)){error.textContent='Já existe um perfil com esse nome.';form.elements.name.focus();return}if(!target)return close();if(dialog.dataset.action==='rename'){target.name=clean;saveSharedHighlightPresets();renderHighlightPresetSidebar()}else{const copy={id:id(),name:clean,presets:(target.presets||[]).map(preset=>({...preset,id:id(),keywords:[...(preset.keywords||[])]})),categories:[...(target.categories||[])]};highlightPresetProfiles.push(copy);switchHighlightPresetProfile(copy.id)}close()}}const profile=highlightPresetProfiles.find(item=>item.id===profileId);if(!profile)return;dialog.dataset.action=action;dialog.dataset.profileId=profile.id;dialog.querySelector('[data-profile-dialog-title]').textContent=action==='rename'?'Renomear perfil':'Duplicar perfil';dialog.querySelector('[data-profile-dialog-description]').textContent=action==='rename'?'Escolha um novo nome para este perfil de realces.':'Crie uma cópia deste perfil e de seus realces.';const form=dialog.querySelector('form');form.elements.name.value=action==='rename'?profile.name:`${profile.name} (cópia)`;form.querySelector('[data-profile-dialog-submit]').textContent=action==='rename'?'Salvar nome':'Duplicar perfil';form.querySelector('[data-profile-dialog-error]').textContent='';dialog.showModal();form.elements.name.focus();form.elements.name.select()}
function deleteHighlightPresetProfile(profileId){const profile=highlightPresetProfiles.find(item=>item.id===profileId);if(!profile)return;if(highlightPresetProfiles.length<2)return report('O último perfil não pode ser excluído.');if(!confirm(`Excluir o perfil “${profile.name}” e todos os realces dele?`))return;highlightPresetProfiles=highlightPresetProfiles.filter(item=>item.id!==profile.id);if(activeHighlightPresetProfileId===profile.id)switchHighlightPresetProfile(highlightPresetProfiles[0].id);else{saveSharedHighlightPresets();renderHighlightPresetSidebar()}}
function renameHighlightPresetCategory(previous,clean){highlightPresetCategories=highlightPresetCategories.map(item=>item===previous?clean:item);sharedHighlightPresets=sharedHighlightPresets.map(preset=>preset.category===previous?{...preset,category:clean}:preset);}
function transferHighlightPresetCategory(category,action,destinationProfileId,newProfileName,targetName){const source=highlightPresetProfiles.find(profile=>profile.id===activeHighlightPresetProfileId);if(!source)return false;let destination=highlightPresetProfiles.find(profile=>profile.id===destinationProfileId);if(destinationProfileId==='__new__'){const name=(newProfileName||'').trim();if(!name)return false;if(highlightPresetProfiles.some(profile=>normalizeRef(profile.name)===normalizeRef(name)))return false;destination={id:id(),name,presets:[],categories:[]};highlightPresetProfiles.push(destination)}if(!destination||destination===source)return false;const presets=sharedHighlightPresets.filter(preset=>(preset.category||'Outros')===category),copy=presets.map(preset=>({...preset,id:action==='move'?preset.id:id(),category:targetName,keywords:[...(preset.keywords||[])]}));destination.presets=destination.presets||[];destination.categories=[...new Set([...(destination.categories||[]),targetName])];const copiedIds=new Set(copy.map(preset=>preset.id));destination.presets=destination.presets.filter(preset=>!copiedIds.has(preset.id));destination.presets.push(...copy);if(action==='move'){sharedHighlightPresets=sharedHighlightPresets.filter(preset=>(preset.category||'Outros')!==category);highlightPresetCategories=highlightPresetCategories.filter(item=>item!==category)}saveSharedHighlightPresets();renderHighlightPresetSidebar();report(action==='move'?`Categoria movida para “${destination.name}”.`:`Categoria duplicada em “${destination.name}”.`);return true;}
function createHighlightPresetCategory(){const name=prompt('Nome da nova categoria:');if(name===null||!name.trim())return;const clean=name.trim();if(highlightPresetCategories.some(item=>normalizeRef(item)===normalizeRef(clean)))return report('Essa categoria já existe.');highlightPresetCategories.push(clean);saveSharedHighlightPresets();renderHighlightPresetSidebar()}
function editHighlightPresetCategory(category){let dialog=document.querySelector('#category-name-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='category-name-dialog';dialog.className='category-name-dialog';dialog.innerHTML='<form><header><div><h2>Editar categoria</h2><p class="category-dialog-intro">Renomeie ou organize todos os realces desta categoria.</p></div><button type="button" data-category-close aria-label="Fechar">×</button></header><label>Nome da categoria<input name="name" type="text" maxlength="60" required></label><section class="category-transfer"><h3>Usar em outro perfil</h3><p>Duplique a categoria para manter uma cópia aqui ou mova todos os seus realces.</p><label>Perfil de destino<select name="destinationProfile"></select></label><label data-new-profile-field hidden>Nome do novo perfil<input name="newProfileName" type="text" maxlength="60" placeholder="Ex.: Estudo indutivo"></label><p data-category-error role="status"></p><div class="category-transfer-actions"><button type="button" data-category-duplicate>Duplicar categoria</button><button type="button" class="primary" data-category-move>Mover categoria</button></div></section><footer><button type="button" data-category-cancel>Cancelar</button><button type="submit" class="primary">Salvar nome</button></footer></form>';document.body.append(dialog);const form=dialog.querySelector('form'),close=()=>dialog.close();dialog.querySelector('[data-category-close]').onclick=close;dialog.querySelector('[data-category-cancel]').onclick=close;form.elements.destinationProfile.onchange=()=>{const creating=form.elements.destinationProfile.value==='__new__';form.querySelector('[data-new-profile-field]').hidden=!creating;if(creating)form.elements.newProfileName.focus()};const transfer=(action)=>{const targetName=form.elements.name.value.trim(),destination=form.elements.destinationProfile.value,newName=form.elements.newProfileName.value.trim(),error=form.querySelector('[data-category-error]'),previous=dialog.dataset.category;error.textContent='';if(!targetName){form.elements.name.focus();return}if(destination==='__new__'&&!newName){form.elements.newProfileName.focus();return}if(destination==='__new__'&&highlightPresetProfiles.some(profile=>normalizeRef(profile.name)===normalizeRef(newName))){error.textContent='Já existe um perfil com esse nome.';form.elements.newProfileName.focus();return}if(action==='move'&&targetName!==previous&&highlightPresetCategories.some(item=>normalizeRef(item)===normalizeRef(targetName)&&item!==previous)){error.textContent='Já existe uma categoria com esse nome neste perfil.';form.elements.name.focus();return}if(transferHighlightPresetCategory(previous,action,destination,newName,targetName)){close();return}error.textContent='Escolha outro perfil de destino.'};form.querySelector('[data-category-duplicate]').onclick=()=>transfer('duplicate');form.querySelector('[data-category-move]').onclick=()=>transfer('move');form.onsubmit=event=>{event.preventDefault();const clean=form.elements.name.value.trim(),previous=dialog.dataset.category,error=form.querySelector('[data-category-error]');error.textContent='';if(!clean){form.elements.name.focus();return}if(highlightPresetCategories.some(item=>normalizeRef(item)===normalizeRef(clean)&&item!==previous)){error.textContent='Já existe uma categoria com esse nome neste perfil.';form.elements.name.focus();return}renameHighlightPresetCategory(previous,clean);saveSharedHighlightPresets();renderHighlightPresetSidebar();close()}}dialog.dataset.category=category;const form=dialog.querySelector('form'),field=form.elements,others=highlightPresetProfiles.filter(profile=>profile.id!==activeHighlightPresetProfileId);field.name.value=category;field.destinationProfile.replaceChildren(...others.map(profile=>new Option(profile.name,profile.id)),new Option('Criar novo perfil…','__new__'));field.destinationProfile.value=others[0]?.id||'__new__';form.querySelector('[data-new-profile-field]').hidden=others.length>0;field.newProfileName.value='';form.querySelector('[data-category-error]').textContent='';dialog.showModal();field.name.focus();field.name.select()}function deleteHighlightPresetCategory(category){if(!confirm('Excluir a categoria “'+category+'”? Os realces dela serão movidos para “Outros”.'))return;highlightPresetCategories=highlightPresetCategories.filter(item=>item!==category);if(!highlightPresetCategories.includes('Outros'))highlightPresetCategories.push('Outros');sharedHighlightPresets=sharedHighlightPresets.map(preset=>preset.category===category?{...preset,category:'Outros'}:preset);saveSharedHighlightPresets();renderHighlightPresetSidebar()}
const diagramNoteDefaults = {shape:'square', size:20, background:'#fff7cf', border:'#e3d9a8', color:'#202b38'};
const diagramNotePresetStorageKey='teleios-diagram-note-presets-v1';
let diagramNotePresets=(()=>{try{const saved=JSON.parse(localStorage.getItem(diagramNotePresetStorageKey)||'null');if(Array.isArray(saved))return saved.map(normalizeDiagramNotePreset)}catch{}return defaultDiagramNotePresets.map(normalizeDiagramNotePreset)})();
let pendingDiagramNotePreset=null;
const diagramNoteHeights = new Map();
let diagramComplementWord = null;
let diagramAnnotationTool = null;
let diagramInsertShape = null;
let cancelObjectGesture = null;
let items = [], connections = [], divisions = new Set(), manualSlideCount=1, selected = new Set(), selectedConnectionIndex=-1, original = false, scale = 1, boardHeight = 675, diagramCanvasWidth=1200, lastTap = null, connectionStyle='arrow', connectionMode=false, connectionDraft=null, connectionHoverId=null;
let historyCurrent=null, undoStack=[], redoStack=[];
const id = () => globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
const normalizeSlideCount=value=>Number.isInteger(value)&&value>=1&&value<=1000?value:1;
let diagramFeedbackTimeout;
function report(message) {
  status.textContent = message;
  const feedback = $('diagram-feedback');
  if (feedback && board.getClientRects().length && board.closest('.dock-pane-focused') && !document.body.classList.contains('sermon-library-open')) {
    feedback.textContent = message;
    clearTimeout(diagramFeedbackTimeout);
    diagramFeedbackTimeout = setTimeout(() => { feedback.textContent = ''; }, 3500);
  }
}
function settings(){return {reflow:$('reflow').checked,guides:$('guides').checked,indentStep:Math.max(8,Math.min(300,Number($('indent-step').value)||48)),lineStep:Math.max(32,Math.min(300,Number($('line-step').value)||48)),gridVisible:$('grid-visible').checked,gridSize:Number($('grid-size').value)||20,pageOutline:$('page-outline').checked,paperColor:$('paper-color').value,paperTexture:$('paper-texture').checked,diagramTheme:diagramThemeMode(),connectionsVisible:$('connections-visible').checked,connectionPoints:$('connection-points').checked,documentTitle:$('document-title').value.trim()||'Estudo b\u00edblico'};}
function restoreSettings(s){$('paper-texture').checked=s?.paperTexture!==false;if($('diagram-theme-mode'))$('diagram-theme-mode').value=['auto','light','dark'].includes(s?.diagramTheme)?s.diagramTheme:'auto';syncDiagramThemeToggle();if(!s||typeof s!=='object')return;const boolIds={reflow:'reflow',guides:'guides',gridVisible:'grid-visible',pageOutline:'page-outline',connectionsVisible:'connections-visible',connectionPoints:'connection-points'};for(const [name,id] of Object.entries(boolIds))if(typeof s[name]==='boolean')$(id).checked=s[name];for(const [name,id,min] of [['indentStep','indent-step',8],['lineStep','line-step',32]])if(Number.isFinite(s[name])&&s[name]>=min&&s[name]<=300)$(id).value=s[name];if([12,20,32].includes(s.gridSize))$('grid-size').value=String(s.gridSize);if(typeof s.paperColor==='string'&&/^#[0-9a-f]{6}$/i.test(s.paperColor))$('paper-color').value=s.paperColor;if(typeof s.documentTitle==='string')$('document-title').value=s.documentTitle;if(!$('viewport').hidden)$('workspace-title').textContent=$('document-title').value.trim()||'Estudo b\u00edblico';}
function snapshot(){return JSON.stringify({items,connections,divisions:[...divisions],slideCount:manualSlideCount,settings:settings()});}
function updateHistoryButtons(){$('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length;}
function recordHistory(){const next=snapshot();if(historyCurrent!==null&&historyCurrent!==next){undoStack.push(historyCurrent);if(undoStack.length>100)undoStack.shift();redoStack=[];}historyCurrent=next;updateHistoryButtons();}
const cloneDiagramState = state => JSON.parse(JSON.stringify(state));
const readStoredDiagram = storageKey => {try{return JSON.parse(localStorage.getItem(storageKey)||'null')}catch{return null}};
const hasDiagramContent = state => Boolean(state&&state.version===1&&((Array.isArray(state.items)&&state.items.length>0)||(Array.isArray(state.connections)&&state.connections.length>0)||(Array.isArray(state.divisions)&&state.divisions.length>0)));
const blankDiagramState = () => ({version:1,items:[],connections:[],divisions:[],slideCount:1,settings:settings()});
const currentDiagramState = () => ({version:1,items:cloneDiagramState(items),connections:cloneDiagramState(connections),divisions:[...divisions],slideCount:manualSlideCount,settings:settings()});
function migrateLegacyDiagramToSermon(){if(sermonLibrary.some(item=>hasDiagramContent(item.data?.diagram)))return false;const legacy=readStoredDiagram(diagramStorageKey);if(!hasDiagramContent(legacy))return false;const preferredId=(()=>{try{return localStorage.getItem(activeSermonKey)}catch{return ''}})()||activeSermonId;const owner=sermonLibrary.find(item=>item.id===preferredId)||(sermonLibrary.length===1?sermonLibrary[0]:[...sermonLibrary].sort((a,b)=>Date.parse(b.updatedAt||0)-Date.parse(a.updatedAt||0))[0]);if(!owner)return false;owner.data={...owner.data,diagram:cloneDiagramState(legacy)};if(owner.id===activeSermonId)sermonData.diagram=cloneDiagramState(legacy);try{localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary))}catch{}return true}
function saveActiveDiagramToSermon(){if(isAppOfflineReadOnly())return;if(key!==diagramStorageKey)return;if(!activeDiagramSermonId){migrateLegacyDiagramToSermon();return}const owner=sermonLibrary.find(item=>item.id===activeDiagramSermonId);if(!owner)return;const current=currentDiagramState();if(!hasDiagramContent(current)&&hasDiagramContent(owner.data?.diagram)&&undoStack.length===0)return;if(hasDiagramContent(current)||hasDiagramContent(owner.data?.diagram)){if(JSON.stringify(owner.data?.diagram||null)!==JSON.stringify(current)){owner.data={...owner.data,diagram:cloneDiagramState(current)};if(owner.id===activeSermonId)sermonData.diagram=cloneDiagramState(current);try{localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary))}catch{}}}}
function persist(){if(isAppOfflineReadOnly())return;recordHistory();const data=currentDiagramState();try{localStorage.setItem(key,JSON.stringify(data));}catch{report('Não foi possível salvar automaticamente. Salve o projeto em arquivo.');}if(key===diagramStorageKey&&activeSermonId){sermonData.diagram=cloneDiagramState(data);saveSermon();}}
function applyHistory(value){const state=JSON.parse(value);items=state.items;connections=state.connections;divisions=new Set(state.divisions||[]);manualSlideCount=normalizeSlideCount(state.slideCount);restoreSettings(state.settings);selected.clear();selectedConnectionIndex=-1;exitConnectionMode();historyCurrent=value;persist();render();}
function switchDiagramWorkspace(storageKey,blank=false,overrideData=null){key=storageKey;const saved=blank?null:(overrideData||readStoredDiagram(key));let repaired=false;if(saved?.version===1&&Array.isArray(saved.items)){const copy=cloneDiagramState(saved);items=copy.items;connections=Array.isArray(copy.connections)?copy.connections:[];divisions=new Set(Array.isArray(copy.divisions)?copy.divisions:[]);manualSlideCount=normalizeSlideCount(copy.slideCount);repaired=repairDiagramWordBounds(items,widthOf);restoreSettings(copy.settings)}else{items=[];connections=[];divisions=new Set();manualSlideCount=1}selected.clear();selectedConnectionIndex=-1;original=false;historyCurrent=snapshot();undoStack=[];redoStack=[];updateHistoryButtons();if(key!==diagramStorageKey||hasDiagramContent(saved)){try{localStorage.setItem(key,JSON.stringify(currentDiagramState()))}catch{}}if(repaired&&key===diagramStorageKey&&activeSermonId){const repairedState=currentDiagramState();sermonData.diagram=repairedState;const owner=sermonLibrary.find(item=>item.id===activeSermonId);if(owner)owner.data={...owner.data,diagram:cloneDiagramState(repairedState)};saveSermon();}diagramAutoFitWidthPending=true;render();if(typeof diagramVisible==='function'&&diagramVisible())syncDiagramViewport();}
function undo(){if(!undoStack.length)return;redoStack.push(historyCurrent);applyHistory(undoStack.pop());report('Alteração desfeita.');}
function redo(){if(!redoStack.length)return;undoStack.push(historyCurrent);applyHistory(redoStack.pop());report('Alteração refeita.');}
$('undo').onclick=undo;$('redo').onclick=redo;
document.addEventListener('keydown',e=>{if(!(e.ctrlKey||e.metaKey)||e.altKey||!['z','y'].includes(e.key.toLowerCase()))return;const target=e.target;if(target instanceof HTMLElement&&(target.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)))return;e.preventDefault();if(e.key.toLowerCase()==='y'||e.shiftKey)redo();else undo();});
function widthOf(w){if(isDiagramObject(w))return w.width;if(w.kind==='note')return w.width||240;const ctx=document.createElement('canvas').getContext('2d');ctx.font=`${w.italic?'italic ':''}${w.bold?'bold ':''}28px Arial`;return ctx.measureText(w.text).width;}
const itemHeight = item => isDiagramObject(item) ? item.height : item.kind==='note' ? (item.height||300) : 40;
function diagramThemeMode(){const val=$('diagram-theme-mode')?.value;return val==='light'||val==='dark'?val:'auto'}
function darkMode(){const mode=diagramThemeMode();if(mode==='light')return false;if(mode==='dark')return true;return document.body.classList.contains('dark-theme')}
function syncDiagramThemeToggle(){
  const btn=$('diagram-theme-toggle');if(!btn)return;
  const mode=diagramThemeMode(),isDark=darkMode();
  const label=$('diagram-theme-toggle-label');
  if(label)label.textContent=mode==='light'?'Claro':mode==='dark'?'Escuro':'Auto';
  const desc=mode==='light'?'Tela em modo claro (clique para escuro)':mode==='dark'?'Tela em modo escuro (clique para seguir app)':'Tela seguindo tema do app (clique para claro)';
  btn.title=desc;btn.setAttribute('aria-label',desc);
  btn.dataset.diagramTheme=mode;
  const svg=btn.querySelector('svg');
  if(svg){
    svg.innerHTML=isDark
      ?'<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>'
      :'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/>';
  }
}
function themedTextColor(value){if(!darkMode()||!/^#[0-9a-f]{6}$/i.test(value||''))return value||'#202b38';const rgb=[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255),linear=rgb.map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4),luma=.2126*linear[0]+.7152*linear[1]+.0722*linear[2];if(luma>=.48)return value;const mix=Math.min(.88,(.67-luma)/(1-luma));return '#'+rgb.map(c=>Math.round((c+(1-c)*mix)*255).toString(16).padStart(2,'0')).join('')}
function themedHighlight(value){if(!darkMode()||!/^#[0-9a-f]{6}$/i.test(value||''))return value;const rgb=[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255),max=Math.max(...rgb),min=Math.min(...rgb),delta=max-min,luma=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];if(delta<.08)return '#454545';let hue=max===rgb[0]?60*((rgb[1]-rgb[2])/delta%6):max===rgb[1]?60*((rgb[2]-rgb[0])/delta+2):60*((rgb[0]-rgb[1])/delta+4);if(hue<0)hue+=360;const sat=Math.max(.3,Math.min(.62,delta/(1-Math.abs(2*(max+min)/2-1))||.3)),light=.27+Math.min(.09,Math.max(0,(luma-.35)*.13)),c=(1-Math.abs(2*light-1))*sat,x=c*(1-Math.abs((hue/60)%2-1)),m=light-c/2,rgbOut=hue<60?[c,x,0]:hue<120?[x,c,0]:hue<180?[0,c,x]:hue<240?[0,x,c]:hue<300?[x,0,c]:[c,0,x];return '#'+rgbOut.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('')}
function themedPaperColor(value){if(!darkMode())return value;return value.toLowerCase()==='#ffffff'||value.toLowerCase()==='#fff'?'#202020':themedHighlight(value)}

async function diagramSlideBackground() {
  if (!$('paper-texture').checked) return {color:themedPaperColor($('paper-color').value).slice(1)};

  const shade=getComputedStyle(board).getPropertyValue('--paper-texture-shade').trim();
  const image=new Image();
  image.src=new URL('./diagram-paper.jpg',import.meta.url).href;
  try { await image.decode(); } catch { throw new Error('Não foi possível carregar a textura de papel.'); }
  const canvas=document.createElement('canvas');
  canvas.width=1200;
  canvas.height=675;
  const context=canvas.getContext('2d');
  context.drawImage(image,0,0,canvas.width,canvas.height);
  context.fillStyle=shade;
  context.fillRect(0,0,canvas.width,canvas.height);
  return {path:'diagram-paper.jpg',data:canvas.toDataURL('image/jpeg',.93)};
}
function renderLines(scene){
 if(original)return;const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox',`0 0 1200 ${boardHeight}`);svg.setAttribute('class','decorations');
 const line=(x1,y1,x2,y2,color,arrow=false,dashed=false)=>{const l=document.createElementNS(ns,'line');for(const [key,v] of Object.entries({x1,y1,x2,y2}))l.setAttribute(key,v);l.setAttribute('stroke',color);l.setAttribute('stroke-width','2');if(arrow)l.setAttribute('marker-end','url(#arrowhead)');if(dashed)l.setAttribute('stroke-dasharray','6 5');svg.append(l);return l;};
 const defs=document.createElementNS(ns,'defs');
 svg.append(defs);
 const markers=new Map();
 const arrowMarker=color=>{
  if (!markers.has(color)) {
   const marker=document.createElementNS(ns,'marker'), tip=document.createElementNS(ns,'path');
   const id='diagram-arrowhead-'+markers.size;
   for (const [name,value] of Object.entries({id,markerWidth:8,markerHeight:8,refX:7,refY:4,orient:'auto'})) marker.setAttribute(name,value);
   tip.setAttribute('d','M0 0 L8 4 L0 8 Z');
   tip.setAttribute('fill',color);
   marker.append(tip);
   defs.append(marker);
   markers.set(color,id);
  }
  return 'url(#'+markers.get(color)+')';
 };
 if($('guides').checked)for(const g of guidesFor(scene,Math.max(8,Number($('indent-step').value)||48))){line(g.x,g.top,g.x,g.bottom,'#9aa9a5');for(const t of g.ticks)line(g.x,t.y,t.endX,t.y,'#9aa9a5');}
 if($('connections-visible').checked)for(const [index,c] of connections.entries()){const p=connectionLine(c,scene,widthOf);if(!p)continue;const style=c.style||'arrow',color=c.color||'#345e5a',width=Number(c.width)||2,mid=(p.x1+p.x2)/2,bend=Number.isFinite(c.bend)?c.bend:Math.min(p.y1,p.y2)-38;let d=`M ${p.x1} ${p.y1} L ${p.x2} ${p.y2}`;if(style==='curve'){const control=curveControl(c,p);d=`M ${p.x1} ${p.y1} Q ${control.x} ${control.y} ${p.x2} ${p.y2}`};if(style==='elbow')d=`M ${p.x1} ${p.y1} H ${Number.isFinite(c.bendX)?c.bendX:mid} V ${p.y2} H ${p.x2}`;if(style==='brace'||style==='bracket'){const y1=Math.min(p.y1,p.y2)-12,y2=Math.max(p.y1,p.y2)+22,x=Math.min(p.x1,p.x2)-13;d=style==='brace'?`M ${x+9} ${y1} C ${x} ${y1} ${x} ${y1+12} ${x+7} ${(y1+y2)/2-7} C ${x+10} ${(y1+y2)/2-2} ${x+10} ${(y1+y2)/2+2} ${x+7} ${(y1+y2)/2+7} C ${x} ${y2-12} ${x} ${y2} ${x+9} ${y2}`:`M ${x+9} ${y1} H ${x} V ${y2} H ${x+9}`;}
  const ink=darkMode()&&!c.color?'#91b59b':color;
  const path=document.createElementNS(ns,'path');path.setAttribute('d',d);path.setAttribute('fill','none');path.setAttribute('stroke',ink);path.setAttribute('stroke-width',String(width));path.setAttribute('stroke-linecap','round');if(style==='dashed')path.setAttribute('stroke-dasharray','6 5');if(style!=='line'&&style!=='brace'&&style!=='bracket')path.setAttribute('marker-end',arrowMarker(ink));svg.append(path);
  const hit=document.createElementNS(ns,'path');hit.setAttribute('d',d);hit.setAttribute('fill','none');hit.setAttribute('stroke','transparent');hit.setAttribute('stroke-width',String(Math.max(14,width+10)));hit.classList.add('connector-hit');hit.dataset.connectionIndex=String(index);hit.addEventListener('pointerdown',event=>{if(connectionMode||event.button!==0)return;event.preventDefault();event.stopPropagation();selectedConnectionIndex=index;selected.clear();const current=connections[index];const start=boardPoint(event.clientX,event.clientY),initial=connectionLine(current,diagramScene(),widthOf);let dragged=false;const move=ev=>{const point=boardPoint(ev.clientX,ev.clientY),dx=point.x-start.x,dy=point.y-start.y;if(Math.hypot(dx,dy)<3||!initial)return;dragged=true;const scene=diagramScene(),from=scene.find(item=>item.id===current.from),to=scene.find(item=>item.id===current.to);if(from)current.fromAnchor=closestWordAnchor(from,initial.x1+dx,initial.y1+dy);if(to)current.toAnchor=closestWordAnchor(to,initial.x2+dx,initial.y2+dy);render()};const up=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);dragged?changed('Seta movida para outros pontos de conexão.'):render()};window.addEventListener('pointermove',move);window.addEventListener('pointerup',up,{once:true});});svg.append(hit);
  if($('connection-points').checked&&style!=='brace'&&style!=='bracket')for(const [cx,cy] of [[p.x1,p.y1],[p.x2,p.y2]]){const point=document.createElementNS(ns,'circle');point.setAttribute('cx',cx);point.setAttribute('cy',cy);point.setAttribute('r','4');point.setAttribute('fill',color);svg.append(point);}}
 board.insertBefore(svg, board.querySelector('.item'));
}
const connectionAnchorNames=['n','ne','e','se','s','sw','w','nw'];
function diagramScene() {
  if (original) return items;
  const scene = applySlideBreaks(layoutReverses(items,widthOf), divisions);
  for (const item of scene) if (item.kind === 'note') item.connectorHeight = diagramNoteHeights.get(item.id);
  return scene;
}
function pointOnWord(item,anchor) { return connectionAnchorPoint(item,anchor,widthOf); }
function closestWordAnchor(item,x,y){let nearest='e',distance=Infinity;for(const anchor of connectionAnchorNames){const point=pointOnWord(item,anchor),next=Math.hypot(point.x-x,point.y-y);if(next<distance){distance=next;nearest=anchor}}return nearest}
function boardPoint(clientX,clientY){const rect=board.getBoundingClientRect();return{x:(clientX-rect.left)/scale,y:(clientY-rect.top)/scale}}

function validDiagramObject(item) {
  if(item?.kind==='mindmap')return item.shape==='mindmap'&&item.width>=24&&item.width<=1200&&item.height>=24&&item.height<=675&&Number.isFinite(item.width)&&Number.isFinite(item.height)&&Array.isArray(item.map?.topics);
  return isDiagramObject(item) && Object.hasOwn(diagramShapes,item.shape)
    && item.width>=24 && item.width<=1200 && item.height>=24 && item.height<=675
    && Number.isFinite(item.width) && Number.isFinite(item.height);
}

function diagramObjectPosition(x,y,{width,height}) {
  const pageTop=Math.floor(Math.max(0,y)/675)*675;
  return {x:Math.max(0,Math.min(1200-width,x)),y:Math.max(pageTop,Math.min(pageTop+675-height,y))};
}

function setDiagramObjectBounds(element,item) {
  for(const [property,value] of [['left',item.x],['top',item.y],['width',item.width],['height',item.height]]){
    element.style[property]=value+'px';
  }
}

function renderDiagramObject(item,preview=false) {
  const element=document.createElement('div');
  const isSelected=!preview&&selected.has(item.id);
  element.className=`item diagram-object${isSelected?' selected':''}${preview?' diagram-object-preview':''}`;

  element.dataset.shape=item.shape;
  setDiagramObjectBounds(element,item);
  if(item.kind==='mindmap'){
    element.classList.add('diagram-mind-map-object');
    element.innerHTML=mindMapSvg(item.map,{backgroundColor:themedPaperColor($('paper-color').value)});
    if(preview)return element;
    element.dataset.itemId=item.id;
    element.addEventListener('pointerdown',event=>{
      if(event.target.closest('.diagram-mindmap-inline-editor,.diagram-mindmap-node-resize,[data-mind-edit]'))return;
      startDrag(event,items.find(entry=>entry.id===item.id));
    });
    element.addEventListener('dblclick',event=>{
      if(original||connectionMode||diagramAnnotationTool)return;
      if(event.target.closest('.diagram-mindmap-inline-editor,.diagram-mindmap-node-resize'))return;
      event.preventDefault();event.stopPropagation();
    });
    element.addEventListener('pointermove',event=>{
      if(activeMindMapScaleDrag)return;
      if(original||connectionMode||diagramAnnotationTool||element.querySelector('.diagram-mindmap-inline-editor')||activeMindMapDrag){hideMindMapHover(element);return}
      if(event.target.closest('.diagram-mindmap-node-resize'))return;
      if(event.buttons!==0){hideMindMapHover(element);return}
      const current=items.find(entry=>entry.id===item.id);if(!current){hideMindMapHover(element);return}
      const region=mindMapHitRegion(element,current,event.clientX,event.clientY,true);
      if(region)showMindMapHover(element,current,region);else hideMindMapHover(element);
    });
    element.addEventListener('pointerleave',()=>{if(!activeMindMapScaleDrag)hideMindMapHover(element)});
    if(isSelected&&selected.size===1&&!connectionMode&&!diagramAnnotationTool){const handle=document.createElement('span');handle.className='diagram-object-resize';handle.title='Redimensionar mapa mental';handle.addEventListener('pointerdown',event=>resizeDiagramObject(event,item,element));element.append(handle)}
    return element;
  }
  const ink=item.stroke===null?'transparent':themedTextColor(item.stroke||diagramObjectDefaults.stroke);
  element.style.setProperty('--object-stroke',ink);
  element.style.setProperty('--object-fill',item.fill===null?'transparent':item.fill||diagramObjectDefaults.fill);
  if(item.kind==='shape')element.innerHTML=diagramObjectSvg(item.shape);
  if(item.shape==='line'&&item.flipV)element.classList.add('diagram-object-flip-line');
  const label=document.createElement('span');
  label.className='diagram-object-label';
  label.style.fontSize=(item.size||diagramObjectDefaults.size)+'px';
  label.style.color=item.fill?item.color||diagramObjectDefaults.color:themedTextColor(item.color||diagramObjectDefaults.color);
  label.style.fontWeight=item.bold?'bold':'normal';
  label.style.fontStyle=item.italic?'italic':'normal';
  if(item.underline){label.style.textDecorationLine='underline';label.style.textDecorationStyle=item.underline;}
  if(item.underlineColor)label.style.textDecorationColor=item.underlineColor;
  paintPreset(label,item.labelHighlight||{});
  label.textContent=item.text;
  element.append(label);
  if(preview)return element;
  element.dataset.itemId=item.id;
  element.addEventListener('pointerdown',event=>{if(label.isContentEditable)return;startDrag(event,items.find(entry=>entry.id===item.id))});
  if(item.kind==='textbox')element.addEventListener('dblclick',event=>{event.preventDefault();event.stopPropagation();beginInlineDiagramTextEdit(element,label,item)});
  if(isSelected&&selected.size===1&&!connectionMode&&!diagramAnnotationTool){
    const handle=document.createElement('span');
    handle.className='diagram-object-resize';
    handle.title='Redimensionar';
    handle.addEventListener('pointerdown',event=>resizeDiagramObject(event,item,element));
    element.append(handle);
  }
  return element;
}

const MIND_MAP_VIEW_W=1000,MIND_MAP_VIEW_H=562.5;
const mindMapFieldPriority={leafText:6,childTitle:5,topicTitle:4,centerSubtitle:3,centerTitle:2,topicText:1};
const mindMapFieldLabels={centerTitle:'Editar título',centerSubtitle:'Editar subtítulo',topicTitle:'Editar título do tópico',topicText:'Editar descrição do tópico',childTitle:'Editar subtópico',leafText:'Editar detalhe'};
let activeInlineMindMapCleanup=null;
let activeInlineMindMapState=null;
let activeMindMapDrag=null;
let activeMindMapScaleDrag=null;
let activeMindMapScaleDragCleanup=null;
let lastMindMapTap=null;

function mindMapContentRect(item){
  const w=item.width,h=item.height,aspect=MIND_MAP_VIEW_W/MIND_MAP_VIEW_H;
  if(w/h>aspect){const rw=h*aspect;return {left:(w-rw)/2,top:0,width:rw,height:h,scale:rw/MIND_MAP_VIEW_W};}
  const rh=w/aspect;
  return {left:0,top:(h-rh)/2,width:w,height:rh,scale:w/MIND_MAP_VIEW_W};
}
function mindMapClientToViewBox(svg,clientX,clientY){
  const rect=svg.getBoundingClientRect();
  if(!rect.width||!rect.height)return null;
  const aspect=MIND_MAP_VIEW_W/MIND_MAP_VIEW_H;
  let rw=rect.width,rh=rect.height,ox=0,oy=0;
  if(rect.width/rect.height>aspect){rw=rect.height*aspect;ox=(rect.width-rw)/2;}
  else{rh=rect.width/aspect;oy=(rect.height-rh)/2;}
  return {x:(clientX-rect.left-ox)/rw*MIND_MAP_VIEW_W,y:(clientY-rect.top-oy)/rh*MIND_MAP_VIEW_H};
}
function mindMapRegionKey(region){
  return `${region.field}:${region.topicIndex??''}:${region.childIndex??''}:${region.leafIndex??''}`;
}
function mindMapRegionsFor(item){
  return mindMapEditableRegions(item.map,{backgroundColor:themedPaperColor($('paper-color').value)});
}
function mindMapDistanceToRegion(pt,r){
  const dx=Math.max(r.x-pt.x,0,pt.x-(r.x+r.w));
  const dy=Math.max(r.y-pt.y,0,pt.y-(r.y+r.h));
  return Math.hypot(dx,dy);
}
function mindMapRegionCenterDist(pt,r){
  const cx=r.x+r.w/2,cy=r.y+r.h/2;
  return Math.hypot((cx-pt.x)*0.5,(cy-pt.y)*1.5);
}
function mindMapHitRegion(element,item,clientX,clientY,strict=false){
  const svg=element.querySelector('.mind-map-svg');if(!svg)return null;
  const pt=mindMapClientToViewBox(svg,clientX,clientY);if(!pt)return null;
  const regions=mindMapRegionsFor(item);
  if(!regions.length)return null;
  const exact=regions.filter(r=>pt.x>=r.x&&pt.x<=r.x+r.w&&pt.y>=r.y&&pt.y<=r.y+r.h);
  if(exact.length){
    exact.sort((a,b)=>(mindMapFieldPriority[b.field]||0)-(mindMapFieldPriority[a.field]||0)||(mindMapRegionCenterDist(pt,a)-mindMapRegionCenterDist(pt,b))||(a.w*a.h-b.w*b.h));
    return exact[0];
  }
  const pad=strict?3:6;
  const matches=regions.filter(r=>pt.x>=r.x-pad&&pt.x<=r.x+r.w+pad&&pt.y>=r.y-pad&&pt.y<=r.y+r.h+pad);
  if(matches.length){
    matches.sort((a,b)=>(mindMapDistanceToRegion(pt,a)-mindMapDistanceToRegion(pt,b))||(mindMapRegionCenterDist(pt,a)-mindMapRegionCenterDist(pt,b))||(mindMapFieldPriority[b.field]||0)-(mindMapFieldPriority[a.field]||0)||(a.w*a.h-b.w*b.h));
    return matches[0];
  }
  if(strict)return null;
  let nearest=null,bestDist=48;
  for(const r of regions){
    if(r.field==='topicText')continue;
    const dist=mindMapDistanceToRegion(pt,r);
    if(dist<bestDist){bestDist=dist;nearest=r;}
  }
  return nearest;
}
function positionMindMapRegionBox(node,item,region,extraPad=0){
  const c=mindMapContentRect(item);
  const minW=extraPad>0?24:1;
  const minH=extraPad>0?18:1;
  node.style.left=(c.left+region.x*c.scale-extraPad)+'px';
  node.style.top=(c.top+region.y*c.scale-extraPad)+'px';
  node.style.width=Math.max(minW,region.w*c.scale+extraPad*2)+'px';
  node.style.height=Math.max(minH,region.h*c.scale+extraPad*2)+'px';
  return c;
}
function mindMapLevelKeyFromField(field){
  if(field==='centerTitle'||field==='centerSubtitle')return 'center';
  if(field==='topicTitle'||field==='topicText')return 'level1';
  if(field==='childTitle')return 'level2';
  if(field==='leafText')return 'level3';
  return 'level1';
}
function startMindMapLevelResize(event,element,item,region){
  if(original||connectionMode||diagramAnnotationTool||event.button!==0)return;
  const current=items.find(entry=>entry.id===item.id);
  if(!current||current.kind!=='mindmap')return;
  if(activeMindMapScaleDragCleanup)activeMindMapScaleDragCleanup(true);
  event.preventDefault();
  event.stopPropagation();
  const levelKey=mindMapLevelKeyFromField(region.field);
  mindMapResizeLevel=levelKey;
  if(!selected.has(current.id)){
    selected.clear();
    selected.add(current.id);
    syncMindMapSelectionFooter();
  }
  const origMap=JSON.parse(JSON.stringify(current.map));
  const normOrig=normalizeMindMap(origMap);
  const startScale=normOrig.levelScales[levelKey]??1;
  const contentRect=mindMapContentRect(current);
  const isLeftEdge=region.field!=='centerTitle'&&region.field!=='centerSubtitle'&&normOrig.layoutMode==='center'&&(region.x+region.w/2)<MIND_MAP_VIEW_W/2;
  const baseW=Math.max(80,Math.min(240,region.w*contentRect.scale));
  const startX=event.clientX;
  const regionKey=mindMapRegionKey(region);
  const pointerId=event.pointerId;
  const captureTarget=event.currentTarget;
  try{captureTarget?.setPointerCapture?.(pointerId);}catch{}
  const badge=document.createElement('div');
  badge.className='diagram-mindmap-drag-badge';
  const levelLabel=mindMapLevelLabels[levelKey]||'Nível';
  const updateBadge=(clientX,clientY,sc)=>{
    badge.textContent=`${levelLabel} · Largura ${Math.round(sc*100)}%`;
    badge.style.left=(clientX+14)+'px';
    badge.style.top=(clientY-26)+'px';
  };
  updateBadge(event.clientX,event.clientY,startScale);
  document.body.append(badge);
  document.body.classList.add('is-resizing-mind-node');
  const hoverEl=element.querySelector('.diagram-mindmap-inline-hover');
  if(hoverEl)hoverEl.classList.add('is-resizing');
  let lastScale=startScale;
  let finished=false;
  const replaceSvg=mapData=>{
    const svg=element.querySelector('.mind-map-svg');
    if(!svg)return;
    const tmp=document.createElement('div');
    tmp.innerHTML=mindMapSvg(mapData,{backgroundColor:themedPaperColor($('paper-color').value)});
    const nextSvg=tmp.firstElementChild;
    if(nextSvg)svg.replaceWith(nextSvg);
  };
  const refreshPreview=nextScale=>{
    const nextMap=normalizeMindMap(origMap);
    nextMap.levelScales={...nextMap.levelScales,[levelKey]:nextScale};
    current.map=nextMap;
    replaceSvg(current.map);
    const nextRegions=mindMapRegionsFor(current);
    const updatedRegion=nextRegions.find(r=>mindMapRegionKey(r)===regionKey)||region;
    showMindMapHover(element,current,updatedRegion);
  };
  const finish=(commit)=>{
    if(finished)return;
    finished=true;
    window.removeEventListener('pointermove',onMove,true);
    window.removeEventListener('pointerup',onUp,true);
    window.removeEventListener('pointercancel',onCancel,true);
    window.removeEventListener('mouseup',onMouseUp,true);
    window.removeEventListener('blur',onBlur);
    window.removeEventListener('contextmenu',onCancel,true);
    document.removeEventListener('visibilitychange',onVisibility);
    window.removeEventListener('keydown',onKey);
    captureTarget?.removeEventListener?.('lostpointercapture',onLostCapture);
    try{if(captureTarget?.hasPointerCapture?.(pointerId))captureTarget.releasePointerCapture(pointerId);}catch{}
    badge.remove();
    document.body.classList.remove('is-resizing-mind-node');
    const activeHover=element.querySelector('.diagram-mindmap-inline-hover');
    if(activeHover)activeHover.classList.remove('is-resizing');
    if(activeMindMapScaleDragCleanup===finish)activeMindMapScaleDragCleanup=null;
    activeMindMapScaleDrag=null;
    if(!commit){
      current.map=origMap;
      replaceSvg(current.map);
      syncMindMapSelectionFooter();
      return;
    }
    if(lastScale!==startScale){
      changed(`Largura de ${levelLabel.toLowerCase()}: ${Math.round(lastScale*100)}%.`);
    }
    syncMindMapSelectionFooter();
  };
  const onMove=e=>{
    if(finished)return;
    if(!element.isConnected||(e.pointerType==='mouse'&&e.buttons===0)){
      finish(true);
      return;
    }
    if(e.pointerId!==pointerId)return;
    e.preventDefault();
    const delta=(isLeftEdge?-(e.clientX-startX):(e.clientX-startX))/Math.max(0.25,scale);
    const nextScale=clampMindMapLevelScale(startScale+delta/baseW);
    updateBadge(e.clientX,e.clientY,nextScale);
    if(nextScale!==lastScale){
      lastScale=nextScale;
      refreshPreview(nextScale);
    }
  };
  const onUp=e=>{
    if(e.pointerId!==undefined&&e.pointerId!==pointerId&&e.buttons!==0)return;
    finish(true);
  };
  const onMouseUp=()=>{finish(true);};
  const onCancel=e=>{
    if(e.type==='pointercancel'&&e.pointerId!==undefined&&e.pointerId!==pointerId)return;
    finish(false);
  };
  const onBlur=()=>{finish(true);};
  const onVisibility=()=>{if(document.hidden)finish(true);};
  const onLostCapture=()=>{finish(true);};
  const onKey=e=>{
    if(e.key==='Escape'){
      e.preventDefault();
      finish(false);
    }
  };
  activeMindMapScaleDrag={pointerId,levelKey};
  activeMindMapScaleDragCleanup=finish;
  window.addEventListener('pointermove',onMove,{passive:false,capture:true});
  window.addEventListener('pointerup',onUp,true);
  window.addEventListener('pointercancel',onCancel,true);
  window.addEventListener('mouseup',onMouseUp,true);
  window.addEventListener('blur',onBlur);
  window.addEventListener('contextmenu',onCancel,true);
  document.addEventListener('visibilitychange',onVisibility);
  window.addEventListener('keydown',onKey);
  captureTarget?.addEventListener?.('lostpointercapture',onLostCapture);
}
function showMindMapHover(element,item,region){
  let hover=element.querySelector('.diagram-mindmap-inline-hover');
  if(!hover){
    hover=document.createElement('div');
    hover.className='diagram-mindmap-inline-hover';
    const resizeBtn=document.createElement('button');
    resizeBtn.type='button';
    resizeBtn.className='diagram-mindmap-node-resize';
    resizeBtn.dataset.mindResizeHandle='true';
    resizeBtn.setAttribute('aria-label','Ajustar largura dos elementos deste nível');
    resizeBtn.title='Arraste lateralmente para ajustar a largura deste nível';
    resizeBtn.addEventListener('pointerdown',event=>{
      if(hover._mindMapItem&&hover._mindMapRegion){
        startMindMapLevelResize(event,element,hover._mindMapItem,hover._mindMapRegion);
      }
    });
    hover.append(resizeBtn);
    element.append(hover);
  }
  hover._mindMapItem=item;
  hover._mindMapRegion=region;
  const levelKey=mindMapLevelKeyFromField(region.field);
  const isLeftEdge=region.field!=='centerTitle'&&region.field!=='centerSubtitle'&&normalizeMindMap(item.map).layoutMode==='center'&&(region.x+region.w/2)<MIND_MAP_VIEW_W/2;
  hover.classList.toggle('is-left-edge',isLeftEdge);
  const resizeBtn=hover.querySelector('.diagram-mindmap-node-resize');
  if(resizeBtn){
    const label=mindMapLevelLabels[levelKey]||'este nível';
    resizeBtn.setAttribute('aria-label',`Ajustar largura de ${label.toLowerCase()}`);
    resizeBtn.title=`Arraste lateralmente para ajustar a largura de ${label.toLowerCase()}`;
  }
  const c=positionMindMapRegionBox(hover,item,region,1.5);
  hover.style.borderRadius=Math.max(4,(region.rx||6)*c.scale)+'px';
  hover.hidden=false;
  element.classList.add('is-hovering-mind-field');
  const draggable=region.field==='topicTitle'||region.field==='childTitle'||region.field==='leafText';
  element.title=draggable?'Clique para editar · Arraste para reordenar · Use a alça lateral para ajustar a largura do nível':'Clique para editar · Use a alça lateral para ajustar a largura do nível';
}
function hideMindMapHover(element){
  const hover=element.querySelector('.diagram-mindmap-inline-hover');
  if(hover)hover.hidden=true;
  element.classList.remove('is-hovering-mind-field');
  if(element.title?.startsWith('Clique'))element.removeAttribute('title');
}
function mindMapNodeFromRegion(region){
  if(!region)return null;
  if(region.field==='centerTitle'||region.field==='centerSubtitle')return {level:0};
  if(region.field==='topicTitle')return {level:1,topicIndex:region.topicIndex};
  if(region.field==='topicText')return {level:1,topicIndex:region.topicIndex,isText:true};
  if(region.field==='childTitle')return {level:2,topicIndex:region.topicIndex,childIndex:region.childIndex};
  if(region.field==='leafText')return {level:3,topicIndex:region.topicIndex,childIndex:region.childIndex,leafIndex:region.leafIndex};
  return null;
}
function mindMapNodeLabel(map,node){
  if(!node)return '';
  if(node.level===0)return String(map.centerTitle||'Título').replace(/\r?\n/g,' ');
  const topic=map.topics?.[node.topicIndex];if(!topic)return '';
  if(node.level===1)return String(topic.title||`Tópico ${node.topicIndex+1}`).replace(/\r?\n/g,' ');
  const child=topic.children?.[node.childIndex];if(child==null)return '';
  if(node.level===2)return String(typeof child==='string'?child:child.title||'Subtópico').replace(/\r?\n/g,' ');
  if(node.level===3&&typeof child==='object')return String(child.children?.[node.leafIndex]||'Detalhe').replace(/\r?\n/g,' ');
  return '';
}
function mindMapShortLabel(text,max=22){
  const clean=String(text||'').replace(/\s+/g,' ').trim();
  return clean.length>max?clean.slice(0,max-1)+'…':clean;
}
function mindMapFindRegionForNode(map,node){
  const regions=mindMapEditableRegions(map,{backgroundColor:themedPaperColor($('paper-color').value)});
  if(!node)return null;
  if(node.level===1)return regions.find(r=>r.field==='topicTitle'&&r.topicIndex===node.topicIndex)||null;
  if(node.level===2)return regions.find(r=>r.field==='childTitle'&&r.topicIndex===node.topicIndex&&r.childIndex===node.childIndex)||null;
  if(node.level===3)return regions.find(r=>r.field==='leafText'&&r.topicIndex===node.topicIndex&&r.childIndex===node.childIndex&&r.leafIndex===node.leafIndex)||null;
  return regions.find(r=>r.field==='centerTitle')||null;
}
function mindMapChildToObj(child){
  if(typeof child==='string')return {title:child,children:[]};
  return {title:String(child?.title||''),children:Array.isArray(child?.children)?child.children.map(String):[]};
}
function mindMapObjToChild(obj){
  const title=String(obj?.title||'').trim()||'Subtópico';
  const details=(Array.isArray(obj?.children)?obj.children:[]).map(s=>String(s||'').trim()).filter(Boolean);
  return details.length?{title,children:details}:title;
}
function mindMapAddSiblingNode(map,node){
  if(!node)return {ok:false,message:'Selecione um campo para adicionar um irmão.'};
  if(node.level===0){
    if(map.topics.length>=12)return {ok:false,message:'Limite de 12 tópicos principais atingido.'};
    const ti=map.topics.length;
    map.topics.push({title:`Tópico ${ti+1}`,text:'',children:[]});
    return {ok:true,node:{level:1,topicIndex:ti},message:'Novo tópico adicionado.'};
  }
  if(node.level===1){
    if(map.topics.length>=12)return {ok:false,message:'Limite de 12 tópicos principais atingido.'};
    const ti=Math.min(map.topics.length,node.topicIndex+1);
    map.topics.splice(ti,0,{title:'Novo tópico',text:'',children:[]});
    return {ok:true,node:{level:1,topicIndex:ti},message:'Novo tópico irmão adicionado.'};
  }
  if(node.level===2){
    const topic=map.topics[node.topicIndex];if(!topic)return {ok:false,message:'Tópico não encontrado.'};
    if(!Array.isArray(topic.children))topic.children=[];
    const ci=Math.min(topic.children.length,node.childIndex+1);
    topic.children.splice(ci,0,'Novo subtópico');
    return {ok:true,node:{level:2,topicIndex:node.topicIndex,childIndex:ci},message:'Novo subtópico irmão adicionado.'};
  }
  if(node.level===3){
    const topic=map.topics[node.topicIndex];if(!topic)return {ok:false,message:'Tópico não encontrado.'};
    const obj=mindMapChildToObj(topic.children?.[node.childIndex]);
    const li=Math.min(obj.children.length,node.leafIndex+1);
    obj.children.splice(li,0,'Novo detalhe');
    topic.children[node.childIndex]=mindMapObjToChild(obj);
    return {ok:true,node:{level:3,topicIndex:node.topicIndex,childIndex:node.childIndex,leafIndex:li},message:'Novo detalhe adicionado.'};
  }
  return {ok:false,message:'Não foi possível criar um irmão aqui.'};
}
function mindMapAddChildNode(map,node){
  if(!node)return {ok:false,message:'Selecione um campo para adicionar um filho.'};
  if(node.level===0){
    if(map.topics.length>=12)return {ok:false,message:'Limite de 12 tópicos principais atingido.'};
    const ti=map.topics.length;
    map.topics.push({title:`Tópico ${ti+1}`,text:'',children:[]});
    return {ok:true,node:{level:1,topicIndex:ti},message:'Novo tópico adicionado.'};
  }
  if(node.level===1){
    const topic=map.topics[node.topicIndex];if(!topic)return {ok:false,message:'Tópico não encontrado.'};
    if(!Array.isArray(topic.children))topic.children=[];
    const ci=topic.children.length;
    topic.children.push('Novo subtópico');
    return {ok:true,node:{level:2,topicIndex:node.topicIndex,childIndex:ci},message:'Novo subtópico adicionado.'};
  }
  if(node.level===2){
    const topic=map.topics[node.topicIndex];if(!topic||topic.children?.[node.childIndex]==null)return {ok:false,message:'Subtópico não encontrado.'};
    const obj=mindMapChildToObj(topic.children[node.childIndex]);
    const li=obj.children.length;
    obj.children.push('Novo detalhe');
    topic.children[node.childIndex]=mindMapObjToChild(obj);
    return {ok:true,node:{level:3,topicIndex:node.topicIndex,childIndex:node.childIndex,leafIndex:li},message:'Novo detalhe adicionado.'};
  }
  return {ok:false,message:'Limite de 4 níveis atingido. Use Ctrl+Enter para criar um irmão.'};
}
function mindMapDeleteNode(map,node){
  if(!node||node.level===0)return {ok:false,message:'O título não pode ser excluído.'};
  if(node.level===1){
    if(map.topics.length<=1)return {ok:false,message:'Mantenha ao menos 1 tópico no mapa.'};
    const prevNode=node.topicIndex>0?{level:1,topicIndex:node.topicIndex-1}:null;
    map.topics.splice(node.topicIndex,1);
    return {ok:true,node:prevNode,message:'Tópico excluído.'};
  }
  if(node.level===2){
    const topic=map.topics[node.topicIndex];if(!topic||!Array.isArray(topic.children))return {ok:false,message:'Subtópico não encontrado.'};
    if(node.childIndex<0||node.childIndex>=topic.children.length)return {ok:false,message:'Subtópico não encontrado.'};
    const prevNode=node.childIndex>0?{level:2,topicIndex:node.topicIndex,childIndex:node.childIndex-1}:null;
    topic.children.splice(node.childIndex,1);
    return {ok:true,node:prevNode,message:'Subtópico excluído.'};
  }
  if(node.level===3){
    const topic=map.topics[node.topicIndex];if(!topic||!Array.isArray(topic.children)||topic.children[node.childIndex]==null)return {ok:false,message:'Detalhe não encontrado.'};
    const obj=mindMapChildToObj(topic.children[node.childIndex]);
    if(node.leafIndex<0||node.leafIndex>=obj.children.length)return {ok:false,message:'Detalhe não encontrado.'};
    const prevNode=node.leafIndex>0?{level:3,topicIndex:node.topicIndex,childIndex:node.childIndex,leafIndex:node.leafIndex-1}:null;
    obj.children.splice(node.leafIndex,1);
    topic.children[node.childIndex]=mindMapObjToChild(obj);
    return {ok:true,node:prevNode,message:'Detalhe excluído.'};
  }
  return {ok:false,message:'Não foi possível excluir este item.'};
}
function mindMapNodesEqual(a,b){
  if(!a||!b||a.level!==b.level)return false;
  if(a.level===0)return true;
  if(a.level===1)return a.topicIndex===b.topicIndex;
  if(a.level===2)return a.topicIndex===b.topicIndex&&a.childIndex===b.childIndex;
  return a.topicIndex===b.topicIndex&&a.childIndex===b.childIndex&&a.leafIndex===b.leafIndex;
}
function mindMapIsDescendant(ancestor,candidate){
  if(!ancestor||!candidate)return false;
  if(ancestor.level===1&&candidate.level>1&&candidate.topicIndex===ancestor.topicIndex)return true;
  if(ancestor.level===2&&candidate.level>2&&candidate.topicIndex===ancestor.topicIndex&&candidate.childIndex===ancestor.childIndex)return true;
  return false;
}
function mindMapPlanMove(map,source,target,mode='inside'){
  if(!source||!target||source.level===0)return {valid:false,label:''};
  if(mindMapNodesEqual(source,target)||mindMapIsDescendant(source,target))return {valid:false,label:''};
  const sTopic=map.topics[source.topicIndex];if(!sTopic)return {valid:false,label:''};
  const tTopic=target.level>=1?map.topics[target.topicIndex]:null;
  if(target.level>=1&&!tTopic)return {valid:false,label:''};
  const targetTitle=mindMapShortLabel(mindMapNodeLabel(map,target));
  // Drop on center -> promote to main topic
  if(target.level===0){
    if(source.level===1)return {valid:false,label:''};
    if(map.topics.length>=12)return {valid:false,warning:true,label:'Limite de 12 tópicos atingido'};
    return {valid:true,action:'promote-to-topic',label:'Promover a tópico principal'};
  }
  // Source is a main topic (level 1)
  if(source.level===1){
    if(target.level===1&&(mode==='before'||mode==='after')){
      const insertAt=mode==='before'?target.topicIndex:target.topicIndex+1;
      const adj=insertAt>source.topicIndex?insertAt-1:insertAt;
      if(adj===source.topicIndex)return {valid:false,label:''};
      return {valid:true,action:'reorder-topic',label:mode==='before'?`Mover antes de “${targetTitle}”`:`Mover depois de “${targetTitle}”`};
    }
    if(map.topics.length<=1)return {valid:false,warning:true,label:'Mantenha ao menos 1 tópico principal'};
    if(target.level===1&&mode==='inside'){
      return {valid:true,action:'demote-topic-to-subtopic',label:`Tornar subtópico de “${targetTitle}”`};
    }
    if(target.level===2){
      if(source.topicIndex===target.topicIndex)return {valid:false,label:''};
      return {valid:true,action:'demote-topic-to-subtopic',label:`Mover para “${mindMapShortLabel(tTopic.title)}” como subtópico`};
    }
    return {valid:false,label:''};
  }
  // Source is a subtopic (level 2)
  if(source.level===2){
    if(target.level===1&&(mode==='before'||mode==='after')){
      if(map.topics.length>=12)return {valid:false,warning:true,label:'Limite de 12 tópicos atingido'};
      return {valid:true,action:'promote-subtopic-to-topic',label:mode==='before'?`Promover a tópico antes de “${targetTitle}”`:`Promover a tópico depois de “${targetTitle}”`};
    }
    if(target.level===1&&mode==='inside'){
      if(source.topicIndex===target.topicIndex)return {valid:false,label:''};
      return {valid:true,action:'reparent-subtopic',label:`Mover para dentro de “${targetTitle}”`};
    }
    if(target.level===2&&mode==='inside'){
      return {valid:true,action:'demote-subtopic-to-leaf',label:`Tornar detalhe de “${targetTitle}”`};
    }
    if(target.level===2&&(mode==='before'||mode==='after')){
      const sameParent=source.topicIndex===target.topicIndex;
      if(sameParent){
        const insertAt=mode==='before'?target.childIndex:target.childIndex+1;
        const adj=insertAt>source.childIndex?insertAt-1:insertAt;
        if(adj===source.childIndex)return {valid:false,label:''};
      }
      return {valid:true,action:'reorder-subtopic',label:sameParent?(mode==='before'?`Mover antes de “${targetTitle}”`:`Mover depois de “${targetTitle}”`):`Mover para “${mindMapShortLabel(tTopic.title)}”`};
    }
    if(target.level===3){
      const tObj=mindMapChildToObj(tTopic.children?.[target.childIndex]);
      const sameSub=source.topicIndex===target.topicIndex&&source.childIndex===target.childIndex;
      if(sameSub)return {valid:false,label:''};
      return {valid:true,action:'demote-subtopic-to-leaf',label:`Tornar detalhe de “${mindMapShortLabel(tObj.title)}”`};
    }
  }
  // Source is a leaf/detail (level 3)
  if(source.level===3){
    if(target.level===1&&(mode==='before'||mode==='after')){
      if(map.topics.length>=12)return {valid:false,warning:true,label:'Limite de 12 tópicos atingido'};
      return {valid:true,action:'promote-leaf-to-topic',label:mode==='before'?`Promover a tópico antes de “${targetTitle}”`:`Promover a tópico depois de “${targetTitle}”`};
    }
    if(target.level===1&&mode==='inside'){
      return {valid:true,action:'promote-leaf-to-subtopic',label:`Promover a subtópico de “${targetTitle}”`};
    }
    if(target.level===2&&(mode==='before'||mode==='after')){
      return {valid:true,action:'promote-leaf-to-subtopic',label:mode==='before'?`Promover antes de “${targetTitle}”`:`Promover depois de “${targetTitle}”`};
    }
    if(target.level===2&&mode==='inside'){
      if(source.topicIndex===target.topicIndex&&source.childIndex===target.childIndex)return {valid:false,label:''};
      return {valid:true,action:'reparent-leaf',label:`Mover detalhe para “${targetTitle}”`};
    }
    if(target.level===3){
      const sameSub=source.topicIndex===target.topicIndex&&source.childIndex===target.childIndex;
      if(sameSub){
        const insertAt=mode==='before'?target.leafIndex:target.leafIndex+1;
        const adj=insertAt>source.leafIndex?insertAt-1:insertAt;
        if(adj===source.leafIndex)return {valid:false,label:''};
      }
      return {valid:true,action:'reorder-leaf',label:mode==='before'?`Mover antes de “${targetTitle}”`:`Mover depois de “${targetTitle}”`};
    }
  }
  return {valid:false,label:''};
}
function mindMapMoveNode(map,source,target,mode='inside'){
  const plan=mindMapPlanMove(map,source,target,mode);
  if(!plan.valid)return {ok:false,message:plan.label||'Não foi possível mover aqui.'};
  if(plan.action==='reorder-topic'){
    const [moved]=map.topics.splice(source.topicIndex,1);
    let insertAt=mode==='before'?target.topicIndex:target.topicIndex+1;
    if(source.topicIndex<insertAt)insertAt--;
    map.topics.splice(insertAt,0,moved);
    return {ok:true,node:{level:1,topicIndex:insertAt},message:'Tópico reordenado.'};
  }
  if(plan.action==='demote-topic-to-subtopic'){
    const [moved]=map.topics.splice(source.topicIndex,1);
    const ti=target.topicIndex>source.topicIndex?target.topicIndex-1:target.topicIndex;
    const tTopic=map.topics[ti];if(!Array.isArray(tTopic.children))tTopic.children=[];
    const details=(moved.children||[]).map(c=>mindMapChildToObj(c).title).filter(Boolean);
    const entry=mindMapObjToChild({title:moved.title,children:details});
    const ci=target.level===2?(mode==='before'?target.childIndex:target.childIndex+1):tTopic.children.length;
    tTopic.children.splice(Math.min(ci,tTopic.children.length),0,entry);
    return {ok:true,node:{level:2,topicIndex:ti,childIndex:Math.min(ci,tTopic.children.length-1)},message:'Tópico movido para subtópico.'};
  }
  if(plan.action==='promote-to-topic'||plan.action==='promote-subtopic-to-topic'){
    const sTopic=map.topics[source.topicIndex];
    const [raw]=sTopic.children.splice(source.childIndex,1);
    const obj=mindMapChildToObj(raw);
    const newTopic={title:obj.title||'Novo tópico',text:'',children:[...obj.children]};
    let insertAt=target.level===0?map.topics.length:(mode==='before'?target.topicIndex:target.topicIndex+1);
    map.topics.splice(Math.min(insertAt,map.topics.length),0,newTopic);
    return {ok:true,node:{level:1,topicIndex:Math.min(insertAt,map.topics.length-1)},message:'Subtópico promovido a tópico principal.'};
  }
  if(plan.action==='reorder-subtopic'||plan.action==='reparent-subtopic'){
    const sTopic=map.topics[source.topicIndex];
    const tTopic=map.topics[target.topicIndex];if(!Array.isArray(tTopic.children))tTopic.children=[];
    const [moved]=sTopic.children.splice(source.childIndex,1);
    let insertAt=plan.action==='reparent-subtopic'?tTopic.children.length:(mode==='before'?target.childIndex:target.childIndex+1);
    if(source.topicIndex===target.topicIndex&&source.childIndex<insertAt)insertAt--;
    insertAt=Math.max(0,Math.min(insertAt,tTopic.children.length));
    tTopic.children.splice(insertAt,0,moved);
    return {ok:true,node:{level:2,topicIndex:target.topicIndex,childIndex:insertAt},message:source.topicIndex===target.topicIndex?'Subtópico reordenado.':'Subtópico movido para outro tópico.'};
  }
  if(plan.action==='demote-subtopic-to-leaf'){
    const sTopic=map.topics[source.topicIndex];
    const [raw]=sTopic.children.splice(source.childIndex,1);
    const sObj=mindMapChildToObj(raw);
    const leafText=sObj.children.length?`${sObj.title} (${sObj.children.join(', ')})`.slice(0,120):sObj.title;
    const tChildIdx=source.topicIndex===target.topicIndex&&source.childIndex<target.childIndex?target.childIndex-1:target.childIndex;
    const tTopic=map.topics[target.topicIndex];
    const tObj=mindMapChildToObj(tTopic.children[tChildIdx]);
    const li=target.level===3?(mode==='before'?target.leafIndex:target.leafIndex+1):tObj.children.length;
    tObj.children.splice(Math.min(li,tObj.children.length),0,leafText);
    tTopic.children[tChildIdx]=mindMapObjToChild(tObj);
    return {ok:true,node:{level:3,topicIndex:target.topicIndex,childIndex:tChildIdx,leafIndex:Math.min(li,tObj.children.length-1)},message:'Subtópico movido para detalhe.'};
  }
  if(plan.action==='promote-leaf-to-topic'){
    const sTopic=map.topics[source.topicIndex];
    const sObj=mindMapChildToObj(sTopic.children[source.childIndex]);
    const [leaf]=sObj.children.splice(source.leafIndex,1);
    sTopic.children[source.childIndex]=mindMapObjToChild(sObj);
    const insertAt=target.level===0?map.topics.length:(mode==='before'?target.topicIndex:target.topicIndex+1);
    map.topics.splice(Math.min(insertAt,map.topics.length),0,{title:leaf||'Novo tópico',text:'',children:[]});
    return {ok:true,node:{level:1,topicIndex:Math.min(insertAt,map.topics.length-1)},message:'Detalhe promovido a tópico principal.'};
  }
  if(plan.action==='promote-leaf-to-subtopic'){
    const sTopic=map.topics[source.topicIndex];
    const sObj=mindMapChildToObj(sTopic.children[source.childIndex]);
    const [leaf]=sObj.children.splice(source.leafIndex,1);
    sTopic.children[source.childIndex]=mindMapObjToChild(sObj);
    const tTopic=map.topics[target.topicIndex];if(!Array.isArray(tTopic.children))tTopic.children=[];
    const insertAt=target.level===1?tTopic.children.length:(mode==='before'?target.childIndex:target.childIndex+1);
    tTopic.children.splice(Math.min(insertAt,tTopic.children.length),0,leaf||'Novo subtópico');
    return {ok:true,node:{level:2,topicIndex:target.topicIndex,childIndex:Math.min(insertAt,tTopic.children.length-1)},message:'Detalhe promovido a subtópico.'};
  }
  if(plan.action==='reparent-leaf'||plan.action==='reorder-leaf'){
    const sTopic=map.topics[source.topicIndex];
    const sObj=mindMapChildToObj(sTopic.children[source.childIndex]);
    const [leaf]=sObj.children.splice(source.leafIndex,1);
    sTopic.children[source.childIndex]=mindMapObjToChild(sObj);
    const tTopic=map.topics[target.topicIndex];
    const tObj=mindMapChildToObj(tTopic.children[target.childIndex]);
    let insertAt=plan.action==='reparent-leaf'?tObj.children.length:(mode==='before'?target.leafIndex:target.leafIndex+1);
    if(source.topicIndex===target.topicIndex&&source.childIndex===target.childIndex&&source.leafIndex<insertAt)insertAt--;
    insertAt=Math.max(0,Math.min(insertAt,tObj.children.length));
    tObj.children.splice(insertAt,0,leaf);
    tTopic.children[target.childIndex]=mindMapObjToChild(tObj);
    return {ok:true,node:{level:3,topicIndex:target.topicIndex,childIndex:target.childIndex,leafIndex:insertAt},message:plan.action==='reorder-leaf'?'Detalhe reordenado.':'Detalhe movido para outro subtópico.'};
  }
  return {ok:false,message:'Movimento não suportado.'};
}
function mindMapDropHitTest(element,item,clientX,clientY,sourceNode){
  const svg=element.querySelector('.mind-map-svg');if(!svg)return null;
  const pt=mindMapClientToViewBox(svg,clientX,clientY);if(!pt)return null;
  const regions=mindMapRegionsFor(item);
  const candidates=regions.filter(r=>r.field==='centerTitle'||r.field==='topicTitle'||r.field==='childTitle'||r.field==='leafText');
  const exact=candidates.filter(r=>pt.x>=r.x&&pt.x<=r.x+r.w&&pt.y>=r.y&&pt.y<=r.y+r.h);
  let targetRegion=null;
  if(exact.length){
    exact.sort((a,b)=>(mindMapFieldPriority[b.field]||0)-(mindMapFieldPriority[a.field]||0)||(mindMapRegionCenterDist(pt,a)-mindMapRegionCenterDist(pt,b))||(a.w*a.h-b.w*b.h));
    targetRegion=exact[0];
  }else{
    const pad=6;
    const hits=candidates.filter(r=>pt.x>=r.x-pad&&pt.x<=r.x+r.w+pad&&pt.y>=r.y-pad&&pt.y<=r.y+r.h+pad);
    if(hits.length){
      hits.sort((a,b)=>(mindMapDistanceToRegion(pt,a)-mindMapDistanceToRegion(pt,b))||(mindMapRegionCenterDist(pt,a)-mindMapRegionCenterDist(pt,b))||(mindMapFieldPriority[b.field]||0)-(mindMapFieldPriority[a.field]||0)||(a.w*a.h-b.w*b.h));
      targetRegion=hits[0];
    }else{
      let best=34;
      for(const r of candidates){
        const d=mindMapDistanceToRegion(pt,r);
        if(d<best){best=d;targetRegion=r;}
      }
    }
  }
  if(!targetRegion)return null;
  const targetNode=mindMapNodeFromRegion(targetRegion);
  if(!targetNode||mindMapNodesEqual(sourceNode,targetNode)||mindMapIsDescendant(sourceNode,targetNode))return null;
  let mode='inside';
  const ry=(pt.y-targetRegion.y)/Math.max(1,targetRegion.h);
  if(targetNode.level===0)mode='inside';
  else if(targetNode.level===1)mode=ry<0.28?'before':ry>0.72?'after':'inside';
  else if(targetNode.level===2)mode=ry<0.32?'before':ry>0.68?'after':'inside';
  else if(targetNode.level===3)mode=ry<0.5?'before':'after';
  const plan=mindMapPlanMove(item.map,sourceNode,targetNode,mode);
  if(!plan.valid&&!plan.warning)return null;
  return {region:targetRegion,node:targetNode,mode,plan};
}
function getMindMapRegionValue(map,region){
  if(region.field==='centerTitle')return map.centerTitle||'';
  if(region.field==='centerSubtitle')return map.centerSubtitle||'';
  const topic=map.topics?.[region.topicIndex];if(!topic)return '';
  if(region.field==='topicTitle')return topic.title||'';
  if(region.field==='topicText')return topic.text||'';
  const child=topic.children?.[region.childIndex];if(child==null)return '';
  if(region.field==='childTitle')return typeof child==='string'?child:child.title||'';
  if(region.field==='leafText')return typeof child==='object'?(child.children?.[region.leafIndex]||''):'';
  return '';
}
function setMindMapRegionValue(map,region,rawValue){
  const multiLine=String(rawValue??'').replace(/\r\n?/g,'\n').split('\n').map(line=>line.replace(/[ \t]+/g,' ').trim()).join('\n').replace(/\n{3,}/g,'\n\n').trim();
  if(region.field==='centerTitle'){map.centerTitle=multiLine||'Título';return true;}
  if(region.field==='centerSubtitle'){map.centerSubtitle=multiLine;return true;}
  const topic=map.topics?.[region.topicIndex];if(!topic)return false;
  if(region.field==='topicTitle'){topic.title=multiLine||`Tópico ${region.topicIndex+1}`;return true;}
  if(region.field==='topicText'){topic.text=multiLine;return true;}
  if(!Array.isArray(topic.children)||topic.children[region.childIndex]==null)return false;
  const child=topic.children[region.childIndex];
  if(region.field==='childTitle'){
    const next=multiLine||(typeof child==='string'?child:child.title)||'Subtópico';
    if(typeof child==='string')topic.children[region.childIndex]=next;
    else child.title=next;
    return true;
  }
  if(region.field==='leafText'&&typeof child==='object'&&Array.isArray(child.children)&&region.leafIndex<child.children.length){
    child.children[region.leafIndex]=multiLine||child.children[region.leafIndex]||'';
    return true;
  }
  return false;
}
function beginInlineMindMapEdit(element,item,region){
  if(original||connectionMode||diagramAnnotationTool)return;
  const regionKey=mindMapRegionKey(region);
  if(activeInlineMindMapState&&activeInlineMindMapState.itemId===item.id&&activeInlineMindMapState.regionKey===regionKey&&activeInlineMindMapState.editor?.isConnected){
    activeInlineMindMapState.editor.focus();
    return;
  }
  if(activeInlineMindMapCleanup)activeInlineMindMapCleanup(true);
  const current=items.find(entry=>entry.id===item.id);if(!current)return;
  current.map=normalizeMindMap(current.map);
  hideMindMapHover(element);
  const beforeValue=getMindMapRegionValue(current.map,region);
  const editor=document.createElement('textarea');
  editor.className='diagram-mindmap-inline-editor is-multiline';
  editor.value=beforeValue;
  editor.rows=1;
  editor.maxLength=region.maxLength||120;
  editor.placeholder=region.placeholder||'';
  editor.title='Enter salvar · Shift+Enter nova linha · Ctrl+Enter irmão · Ctrl+Shift+Enter filho · Ctrl+Delete excluir';
  editor.setAttribute('aria-label',mindMapFieldLabels[region.field]||'Editar campo do mapa mental');
  editor.spellcheck=true;
  const c=positionMindMapRegionBox(editor,current,region,0);
  const baseHeightPx=Math.max(1,region.h*c.scale);
  const fontSizePx=region.size*c.scale;
  const lineHeightPx=fontSizePx*(region.lineHeight||1.16);
  const letterSpacingPx=(region.letterSpacing||0)*c.scale;
  const padLeftPx=(region.padLeft??region.padX??0)*c.scale;
  const padRightPx=(region.padRight??region.padX??0)*c.scale;
  const basePadTopPx=(region.padTop??0)*c.scale;
  const basePadBottomPx=(region.padBottom??region.padTop??0)*c.scale;
  const ringColor=region.border||region.bg||'var(--focus)';
  editor.style.fontSize=`${fontSizePx}px`;
  editor.style.lineHeight=`${lineHeightPx}px`;
  editor.style.fontWeight=String(region.weight||400);
  editor.style.textAlign=region.align||'left';
  editor.style.letterSpacing=letterSpacingPx?`${letterSpacingPx}px`:'0px';
  editor.style.paddingLeft=`${padLeftPx}px`;
  editor.style.paddingRight=`${padRightPx}px`;
  editor.style.color=region.color||'#17212b';
  editor.style.backgroundColor=region.bg||'#ffffff';
  editor.style.borderRadius=Math.max(4,(region.rx||6)*c.scale)+'px';
  editor.style.boxShadow=`0 0 0 1.5px ${ringColor}, 0 4px 16px #0000002e`;
  if(region.field==='centerSubtitle'){editor.style.textTransform='uppercase';}
  const topAligned=Boolean(region.topAligned||region.field==='topicText');
  const syncHeight=()=>{
    editor.style.paddingTop='0px';
    editor.style.paddingBottom='0px';
    editor.style.height='0px';
    const contentH=Math.max(lineHeightPx,editor.scrollHeight);
    if(topAligned){
      editor.style.paddingTop=`${basePadTopPx}px`;
      editor.style.paddingBottom=`${basePadBottomPx}px`;
      editor.style.height=`${Math.max(baseHeightPx,contentH+basePadTopPx+basePadBottomPx)}px`;
      return;
    }
    if(contentH+0.5<=baseHeightPx){
      const padV=Math.max(0,(baseHeightPx-contentH)/2);
      editor.style.paddingTop=`${padV}px`;
      editor.style.paddingBottom=`${padV}px`;
      editor.style.height=`${baseHeightPx}px`;
    }else{
      const padV=Math.max(basePadTopPx,2);
      editor.style.paddingTop=`${padV}px`;
      editor.style.paddingBottom=`${padV}px`;
      editor.style.height=`${contentH+padV*2}px`;
    }
  };
  const stop=event=>event.stopPropagation();
  editor.addEventListener('pointerdown',stop);
  editor.addEventListener('mousedown',stop);
  editor.addEventListener('click',stop);
  editor.addEventListener('dblclick',stop);
  const curNode=mindMapNodeFromRegion(region);
  const footerHost=document.querySelector('[data-mindmap-inline-footer]');
  let colorChanged=false;
  let colorInputActive=false;
  const topicIndex=curNode?.topicIndex!=null?curNode.topicIndex:null;
  const canDelete=Boolean(curNode&&curNode.level>=1&&(curNode.level>1||current.map.topics.length>1));
  const refreshInlineColorUI=(nextColor)=>{
    if(!footerHost||topicIndex==null)return;
    const topic=current.map.topics?.[topicIndex];
    const hasCustom=!!topic?.color;
    footerHost.querySelectorAll('[data-mind-color]').forEach(dot=>{
      const selectedDot=dot.dataset.mindColor.toLowerCase()===nextColor.toLowerCase();
      dot.classList.toggle('is-selected',selectedDot);
      dot.setAttribute('aria-pressed',String(selectedDot));
    });
    const picker=footerHost.querySelector('[data-mind-color-input]');
    if(picker)picker.value=nextColor;
    const resetBtn=footerHost.querySelector('[data-mind-color-reset]');
    if(resetBtn)resetBtn.hidden=!hasCustom;
  };
  const applyTopicColor=(hex)=>{
    if(topicIndex==null||!current.map.topics?.[topicIndex])return;
    if(hex)current.map.topics[topicIndex].color=hex;
    else delete current.map.topics[topicIndex].color;
    current.map=normalizeMindMap(current.map);
    const paper=themedPaperColor($('paper-color').value);
    const oldSvg=element.querySelector('.mind-map-svg');
    if(oldSvg){
      const tmp=document.createElement('div');
      tmp.innerHTML=mindMapSvg(current.map,{backgroundColor:paper});
      const newSvg=tmp.firstElementChild;
      if(newSvg)oldSvg.replaceWith(newSvg);
    }
    const updatedRegions=mindMapEditableRegions(current.map,{backgroundColor:paper});
    const updatedRegion=updatedRegions.find(r=>mindMapRegionKey(r)===regionKey);
    if(updatedRegion){
      const nextRing=updatedRegion.border||updatedRegion.bg||'var(--focus)';
      editor.style.color=updatedRegion.color||'#17212b';
      editor.style.backgroundColor=updatedRegion.bg||'#ffffff';
      editor.style.boxShadow=`0 0 0 1.5px ${nextRing}, 0 4px 16px #0000002e`;
    }
    const palette=mindMapThemes[current.map.theme]?.colors||mindMapThemes.vibrante.colors;
    const effective=current.map.topics[topicIndex].color||palette[topicIndex%palette.length];
    refreshInlineColorUI(effective);
    colorChanged=true;
    persist();
  };
  const onFooterPointerDown=event=>{
    if(event.target.closest('[data-mind-color-input]')){colorInputActive=true;return;}
    event.preventDefault();
    event.stopPropagation();
  };
  const onFooterClick=event=>{
    event.stopPropagation();
    const quick=event.target.closest('[data-mind-quick]');
    if(quick){finish(quick.dataset.mindQuick!=='delete',0,quick.dataset.mindQuick);return;}
    const swatch=event.target.closest('[data-mind-color]');
    if(swatch){applyTopicColor(swatch.dataset.mindColor);editor.focus({preventScroll:true});return;}
    if(event.target.closest('[data-mind-color-reset]')){applyTopicColor(null);editor.focus({preventScroll:true});return;}
  };
  const onFooterInput=event=>{
    if(event.target.matches('[data-mind-color-input]')){
      applyTopicColor(event.target.value);
    }
  };
  const onFooterChange=event=>{
    if(event.target.matches('[data-mind-color-input]')){
      colorInputActive=false;
      applyTopicColor(event.target.value);
      editor.focus({preventScroll:true});
    }
  };
  const onColorBlur=()=>{
    colorInputActive=false;
    setTimeout(()=>{if(!finished&&editor.isConnected&&document.activeElement!==editor)editor.focus({preventScroll:true});},20);
  };
  const mountFooter=()=>{
    if(!footerHost)return;
    const palette=mindMapThemes[current.map.theme]?.colors||mindMapThemes.vibrante.colors;
    const effective=topicIndex!=null?(current.map.topics?.[topicIndex]?.color||palette[topicIndex%palette.length]):null;
    const hasCustom=topicIndex!=null&&!!current.map.topics?.[topicIndex]?.color;
    const colorControls=topicIndex!=null?`
      <span class="mm-footer-sep" aria-hidden="true"></span>
      <div class="mm-footer-colors" role="group" aria-label="Cor do tópico">
        <span class="mm-footer-label">Cor</span>
        ${palette.slice(0,6).map(sw=>`<button type="button" class="mm-color-dot${effective?.toLowerCase()===sw.toLowerCase()?' is-selected':''}" data-mind-color="${sw}" style="--dot:${sw}" title="Mudar cor para ${sw}" aria-label="Cor ${sw}" aria-pressed="${effective?.toLowerCase()===sw.toLowerCase()}"></button>`).join('')}
        <input type="color" class="mm-color-input" data-mind-color-input value="${effective||'#2563eb'}" title="Escolher outra cor" aria-label="Cor personalizada do tópico">
        <button type="button" class="mm-footer-reset" data-mind-color-reset title="Voltar à cor padrão da paleta" ${hasCustom?'':'hidden'}>Padrão</button>
      </div>`:'';
    footerHost.innerHTML=`
      <div class="mm-footer-actions">
        <button type="button" class="mm-footer-btn" data-mind-quick="sibling" title="Adicionar tópico irmão (Ctrl+Enter)">+ Irmão</button>
        ${curNode?.level<3?`<button type="button" class="mm-footer-btn" data-mind-quick="child" title="Adicionar tópico filho (Ctrl+Shift+Enter ou Insert)">+ Filho</button>`:''}
        ${curNode?.level>=1?`<button type="button" class="mm-footer-btn is-danger" data-mind-quick="delete" title="${canDelete?'Excluir este item (Ctrl+Delete)':'Mantenha ao menos 1 tópico'}" ${canDelete?'':'disabled'}>Excluir</button>`:''}
        ${colorControls}
      </div>
      <div class="mm-footer-shortcuts" aria-label="Atalhos de edição">
        <span><kbd>Enter</kbd> salvar</span>
        <span><kbd>Shift+Enter</kbd> linha</span>
        <span><kbd>Ctrl+Enter</kbd> irmão</span>
        ${curNode?.level<3?`<span><kbd>Ctrl+Shift+Enter</kbd> filho</span>`:''}
        ${canDelete?`<span><kbd>Ctrl+Del</kbd> excluir</span>`:''}
        <span><kbd>Tab</kbd> próximo</span>
        <span><kbd>Esc</kbd> sair</span>
      </div>`;
    footerHost.dataset.mode='editing';
    footerHost.hidden=false;
    footerHost.addEventListener('pointerdown',onFooterPointerDown);
    footerHost.addEventListener('click',onFooterClick);
    footerHost.addEventListener('input',onFooterInput);
    footerHost.addEventListener('change',onFooterChange);
    const picker=footerHost.querySelector('[data-mind-color-input]');
    picker?.addEventListener('focus',()=>{colorInputActive=true;});
    picker?.addEventListener('blur',onColorBlur);
  };
  const unmountFooter=(keepActive=false)=>{
    if(!footerHost)return;
    footerHost.removeEventListener('pointerdown',onFooterPointerDown);
    footerHost.removeEventListener('click',onFooterClick);
    footerHost.removeEventListener('input',onFooterInput);
    footerHost.removeEventListener('change',onFooterChange);
    if(!keepActive){
      footerHost.dataset.mode='';
      syncMindMapSelectionFooter();
    }
  };
  let finished=false;
  const openedAt=Date.now();
  const finish=(commit,step=0,createMode=null)=>{
    if(finished)return;
    finished=true;
    if(activeInlineMindMapCleanup===cleanup)activeInlineMindMapCleanup=null;
    if(activeInlineMindMapState?.editor===editor)activeInlineMindMapState=null;
    document.removeEventListener('pointerdown',onOutsidePointerDown,true);
    editor.removeEventListener('keydown',onKeydown);
    editor.removeEventListener('blur',onBlur);
    editor.removeEventListener('input',syncHeight);
    const prevKeyOrder=step?mindMapRegionsFor(current).map(mindMapRegionKey):[];
    let changedValue=colorChanged;
    const nextMap=normalizeMindMap(current.map);
    if(commit){
      if(setMindMapRegionValue(nextMap,region,editor.value)){
        const nextVal=getMindMapRegionValue(nextMap,region);
        if(nextVal!==beforeValue)changedValue=true;
      }
    }
    let actionRes=null;
    if(createMode==='sibling'||createMode==='child'){
      actionRes=createMode==='sibling'?mindMapAddSiblingNode(nextMap,curNode):mindMapAddChildNode(nextMap,curNode);
      if(actionRes.ok)changedValue=true;
      else if(actionRes.message)report(actionRes.message);
    }else if(createMode==='delete'){
      actionRes=mindMapDeleteNode(nextMap,curNode);
      if(actionRes.ok)changedValue=true;
      else if(actionRes.message)report(actionRes.message);
    }
    if(changedValue){
      current.map=normalizeMindMap(nextMap);
      current.text=current.map.centerTitle;
    }
    const continueNode=Boolean(actionRes?.ok&&actionRes?.node&&(createMode==='sibling'||createMode==='child'||createMode==='delete'));
    const willContinue=Boolean(continueNode||step);
    unmountFooter(willContinue);
    editor.remove();
    if(changedValue)changed(actionRes?.ok?actionRes.message:'Mapa mental atualizado.');
    else if(!step&&!actionRes?.ok)render();
    if(continueNode){
      const nextHost=board.querySelector(`.diagram-mind-map-object[data-item-id="${current.id}"]`);
      const nextRegion=mindMapFindRegionForNode(current.map,actionRes.node);
      if(nextHost&&nextRegion)beginInlineMindMapEdit(nextHost,current,nextRegion);
      else unmountFooter(false);
      return;
    }
    if(step){
      const nextRegions=mindMapRegionsFor(current);
      if(!nextRegions.length){unmountFooter(false);return;}
      const prevIdx=prevKeyOrder.indexOf(regionKey);
      const baseIdx=prevIdx>=0?prevIdx:nextRegions.findIndex(r=>mindMapRegionKey(r)===regionKey);
      const nextIdx=((baseIdx>=0?baseIdx:0)+step+nextRegions.length)%nextRegions.length;
      const nextHost=board.querySelector(`.diagram-mind-map-object[data-item-id="${current.id}"]`);
      if(nextHost)beginInlineMindMapEdit(nextHost,current,nextRegions[nextIdx]);
      else unmountFooter(false);
    }
  };
  const cleanup=commit=>finish(commit,0,null);
  activeInlineMindMapCleanup=cleanup;
  activeInlineMindMapState={itemId:current.id,regionKey,editor};
  const onOutsidePointerDown=event=>{
    if(finished||colorInputActive)return;
    const target=event.target;
    if(target===editor||editor.contains(target)||footerHost?.contains(target))return;
    finish(true,0,null);
  };
  const onKeydown=event=>{
    event.stopPropagation();
    const mod=event.ctrlKey||event.metaKey;
    if(event.key==='Escape'){event.preventDefault();finish(false,0,null);}
    else if((event.key==='Delete'||event.key==='Backspace')&&(mod||event.altKey)){event.preventDefault();finish(false,0,'delete');}
    else if((event.key==='Delete'||event.key==='Backspace')&&!event.shiftKey&&editor.value.trim()===''&&curNode?.level>=1){event.preventDefault();finish(false,0,'delete');}
    else if(event.key==='Tab'){event.preventDefault();finish(true,event.shiftKey?-1:1,null);}
    else if(event.key==='Insert'&&!event.shiftKey&&!mod){event.preventDefault();finish(true,0,'child');}
    else if(event.key==='Enter'&&mod&&event.shiftKey){event.preventDefault();finish(true,0,'child');}
    else if(event.key==='Enter'&&mod){event.preventDefault();finish(true,0,'sibling');}
    else if(event.key==='Enter'&&event.shiftKey){
      event.preventDefault();
      const start=editor.selectionStart??editor.value.length;
      const end=editor.selectionEnd??start;
      editor.value=editor.value.slice(0,start)+'\n'+editor.value.slice(end);
      editor.selectionStart=editor.selectionEnd=start+1;
      syncHeight();
    }else if(event.key==='Enter'){event.preventDefault();finish(true,0,null);}
  };
  const onBlur=event=>{
    if(colorInputActive||footerHost?.contains(event.relatedTarget))return;
    if(!editor.isConnected){finish(true,0,null);return;}
    if(Date.now()-openedAt<100&&!event.relatedTarget&&document.activeElement===document.body){
      requestAnimationFrame(()=>{if(!finished&&editor.isConnected)editor.focus();});
      return;
    }
    finish(true,0,null);
  };
  document.addEventListener('pointerdown',onOutsidePointerDown,true);
  editor.addEventListener('input',syncHeight);
  editor.addEventListener('keydown',onKeydown);
  editor.addEventListener('blur',onBlur);
  element.append(editor);
  mountFooter();
  syncHeight();
  editor.focus();
  if(typeof editor.select==='function')editor.select();
  requestAnimationFrame(()=>{
    if(!finished&&editor.isConnected&&document.activeElement!==editor&&!colorInputActive){
      editor.focus();
      if(typeof editor.select==='function')editor.select();
    }
    if(!finished&&editor.isConnected)syncHeight();
  });
}
let mindMapResizeLevel='level1';
const mindMapLevelLabels={center:'Centro',level1:'Tópicos',level2:'Subtópicos',level3:'Detalhes'};
function clampMindMapLevelScale(value){
  const n=Number(value);
  if(!Number.isFinite(n))return 1;
  return Math.round(Math.max(0.6,Math.min(1.6,n))*100)/100;
}
function syncMindMapSelectionFooter(){
  const footerHost=document.querySelector('[data-mindmap-inline-footer]');
  if(!footerHost||footerHost.dataset.mode==='editing')return;
  const sel=!original&&!connectionMode&&!diagramInsertShape?items.filter(item=>selected.has(item.id)):[];
  const mm=sel.length===1&&sel[0].kind==='mindmap'?sel[0]:null;
  if(!mm){footerHost.hidden=true;footerHost.innerHTML='';return;}
  const ls=normalizeMindMap(mm.map).levelScales;
  const anyScaled=Object.values(ls).some(v=>Math.abs((v??1)-1)>0.001);
  footerHost.innerHTML=`
    <div class="mm-footer-actions">
      <button type="button" class="mm-footer-btn" data-mind-sel="add-topic" title="Adicionar um novo tópico principal">+ Tópico</button>
      <button type="button" class="mm-footer-btn${anyScaled?' is-accent':''}" data-mind-sel="scale-reset-all" title="Restaurar as dimensões de todos os níveis para o padrão (100%)"${anyScaled?'':' disabled'}>Resetar dimensões</button>
    </div>
    <div class="mm-footer-shortcuts" aria-label="Atalhos do mapa mental">
      <span>Clique em um campo para editar</span>
      <span>Arraste para reorganizar</span>
      <span><kbd>Ctrl+Enter</kbd> irmão</span>
      <span><kbd>Ctrl+Shift+Enter</kbd> filho</span>
      <span><kbd>Ctrl+Del</kbd> excluir</span>
    </div>`;
  footerHost.hidden=false;
}
document.querySelector('[data-mindmap-inline-footer]')?.addEventListener('click',event=>{
  const btn=event.target.closest('[data-mind-sel]');if(!btn)return;
  const mm=items.find(entry=>selected.has(entry.id)&&entry.kind==='mindmap');if(!mm)return;
  const action=btn.dataset.mindSel;
  if(action==='scale-reset-all'){
    const nextMap=normalizeMindMap(mm.map);
    const alreadyDefault=Object.values(nextMap.levelScales).every(v=>Math.abs((v??1)-1)<=0.001);
    if(alreadyDefault)return;
    nextMap.levelScales={center:1,level1:1,level2:1,level3:1};
    mm.map=normalizeMindMap(nextMap);
    changed('Dimensões restauradas para o padrão.');
    syncMindMapSelectionFooter();
    return;
  }
  if(action==='add-topic'){
    const nextMap=normalizeMindMap(mm.map);
    const res=mindMapAddSiblingNode(nextMap,{level:0});
    if(!res.ok){report(res.message);return;}
    mm.map=normalizeMindMap(nextMap);mm.text=mm.map.centerTitle;
    changed(res.message);
    const host=board.querySelector(`.diagram-mind-map-object[data-item-id="${mm.id}"]`);
    const reg=mindMapFindRegionForNode(mm.map,res.node);
    if(host&&reg)beginInlineMindMapEdit(host,mm,reg);
  }
});

const mindMapEditor=$('diagram-mindmap-editor'),mindMapForm=$('diagram-mindmap-form');
let mindMapDraft=null,mindMapEditingId=null,mindMapPreviewTimers=[],mindMapPreviewPlaying=false,mindMapActiveTopic=null,mindMapCollapsed=new Set();
const mindMapFieldNames=['centerTitle','centerSubtitle','layoutMode','nodeStyle','branchStyle','fontScale','showNumbers','theme','animationMode','animationEffect','animationSpeed','useThemeBg'];

function mindMapPaperColor(){
  if(mindMapDraft?.useThemeBg)return mindMapThemes[mindMapDraft.theme]?.bg||'#ffffff';
  return themedPaperColor($('paper-color').value);
}
function stopMindMapPreview(resetStatus=false){
  mindMapPreviewTimers.forEach(clearTimeout);mindMapPreviewTimers=[];mindMapPreviewPlaying=false;
  const btn=mindMapForm.querySelector('[data-mindmap-preview]');if(btn)btn.textContent='▶ Pré-visualizar';
  const canvas=mindMapForm.querySelector('[data-mindmap-canvas]'),svg=canvas?.querySelector('svg');
  if(svg){svg.classList.remove('animating','anim-preview-zoom','anim-preview-fade','anim-preview-slide');svg.querySelectorAll('.is-hidden').forEach(node=>node.classList.remove('is-hidden'))}
  if(resetStatus){const s=mindMapForm.querySelector('[data-mindmap-preview-status]');if(s)s.textContent=''}
}
function renderMindMapThemeStrip(){
  const host=mindMapForm.querySelector('[data-mindmap-theme-strip]');if(!host||!mindMapDraft)return;
  host.innerHTML=Object.entries(mindMapThemes).map(([key,val])=>{
    const dots=val.colors.slice(0,4).map(c=>`<span style="background:${c}"></span>`).join('');
    return `<button type="button" class="diagram-mindmap-theme-chip${mindMapDraft.theme===key?' is-selected':''}" data-mindmap-theme-pick="${key}" title="${escapeHtml(val.name)}" aria-label="Paleta ${escapeHtml(val.name)}" aria-pressed="${mindMapDraft.theme===key}">${dots}<em>${escapeHtml(val.name)}</em></button>`;
  }).join('');
}
function syncMindMapLevelScaleInputs(){
  if(!mindMapDraft)return;
  const ls=mindMapDraft.levelScales||{center:1,level1:1,level2:1,level3:1};
  mindMapForm.querySelectorAll('[data-mindmap-level-scale]').forEach(input=>{
    const key=input.dataset.mindmapLevelScale;
    const pct=Math.round((ls[key]??1)*100);
    input.value=String(pct);
    const out=mindMapForm.querySelector(`[data-mindmap-level-scale-out="${key}"]`);
    if(out)out.textContent=`${pct}%`;
  });
}
function syncMindMapFormFields(){
  mindMapFieldNames.forEach(name=>{
    const field=mindMapForm.elements.namedItem(name);if(!field)return;
    if(field.type==='checkbox')field.checked=!!mindMapDraft[name];
    else field.value=name==='animationSpeed'?String(mindMapDraft[name]):(mindMapDraft[name]??'');
  });
  syncMindMapLevelScaleInputs();
  renderMindMapThemeStrip();
}
function mindMapForDialogPreview(){
  if(!mindMapDraft)return null;
  if(mindMapEditingId)return mindMapDraft;
  return {
    ...mindMapDraft,
    topics:JSON.parse(JSON.stringify(mindMapTemplates[0].data.topics))
  };
}
function mindMapChildToParts(child){
  if(typeof child==='string')return {title:child,details:''};
  return {title:child?.title||'',details:(child?.children||[]).join(' / ')};
}
function openMindMapEditor(item=null){
  stopMindMapPreview(true);
  mindMapEditingId=item?.id||null;
  mindMapDraft=normalizeMindMap(item?.map||createMindMap());
  mindMapActiveTopic=null;
  $('diagram-mindmap-title').textContent=item?'Editar mapa mental':'Criar mapa mental';
  mindMapForm.querySelector('[data-mindmap-status]').textContent=item?'As alterações serão salvas neste diagrama.':'O mapa será criado em branco em um novo slide. Edite os tópicos diretamente no quadro.';
  const previewLabel=mindMapForm.querySelector('[data-mindmap-preview-label]');
  if(previewLabel)previewLabel.textContent=item?'· mapa atual':'· exemplo ilustrativo (o mapa será criado em branco)';
  const theme=mindMapForm.elements.theme;theme.innerHTML=Object.entries(mindMapThemes).map(([key,value])=>`<option value="${key}">${escapeHtml(value.name)}</option>`).join('');
  syncMindMapFormFields();
  renderMindMapDraftPreview();
  const submit=mindMapForm.querySelector('[type="submit"]');submit.textContent=item?'Salvar mapa':'Adicionar mapa ao diagrama';
  if(!mindMapEditor.open)mindMapEditor.showModal();
}
function renderMindMapTopicEditor(){}
function renderMindMapDraftPreview(){
  const preview=mindMapForDialogPreview();if(!preview)return;
  const canvas=mindMapForm.querySelector('[data-mindmap-canvas]'),paper=mindMapPaperColor();
  canvas.style.setProperty('--mindmap-paper',paper);
  canvas.innerHTML=mindMapSvg(preview,{backgroundColor:paper,activeTopic:mindMapActiveTopic});
}
function playMindMapDraftPreview(){
  if(mindMapPreviewPlaying){stopMindMapPreview(true);return}
  stopMindMapPreview(false);
  mindMapActiveTopic=null;
  renderMindMapDraftPreview();
  const preview=mindMapForDialogPreview();if(!preview)return;
  const canvas=mindMapForm.querySelector('[data-mindmap-canvas]'),svg=canvas.querySelector('svg'),speed=Number(preview.animationSpeed)||450;
  if(!svg)return;
  const btn=mindMapForm.querySelector('[data-mindmap-preview]'),statusEl=mindMapForm.querySelector('[data-mindmap-preview-status]');
  mindMapPreviewPlaying=true;btn.textContent='■ Parar';
  const center=svg.querySelector('.mind-center');
  const layers=[...svg.querySelectorAll('.mind-topic,.mind-subtopic,.mind-leaf')];
  svg.classList.add('animating',`anim-preview-${preview.animationEffect}`);
  svg.style.setProperty('--mind-speed',`${speed}ms`);
  [center,...layers].forEach(node=>node?.classList.add('is-hidden'));
  void svg.getBoundingClientRect();
  statusEl.textContent='Exibindo: núcleo central…';
  mindMapPreviewTimers.push(setTimeout(()=>center?.classList.remove('is-hidden'),60));
  const stepDelay=Math.max(200,speed*0.7);
  const subtopicDelay=Math.max(180,speed*0.62);
  const leafDelay=Math.max(150,speed*0.56);
  let elapsed=260;
  layers.forEach(node=>{
    const level=Number(node.dataset.mindLevel)||1;
    const at=elapsed;
    elapsed+=level===3?leafDelay:level===2?subtopicDelay:stepDelay;
    mindMapPreviewTimers.push(setTimeout(()=>{
      node.classList.remove('is-hidden');
      const topicIdx=Number(node.dataset.mindTopic);
      const title=String(preview.topics[topicIdx]?.title||`Tópico ${topicIdx+1}`).replace(/\r?\n/g,' ');
      const child=node.dataset.mindChild!=null?preview.topics[topicIdx]?.children?.[Number(node.dataset.mindChild)]:null;
      const childTitle=child!=null?String(typeof child==='string'?child:child?.title||'').replace(/\r?\n/g,' '):'';
      if(level===3){
        const leafText=typeof child==='object'?String(child?.children?.[Number(node.dataset.mindLeaf)]||'').replace(/\r?\n/g,' '):'';
        statusEl.textContent=`Detalhe: ${leafText||childTitle||title}`;
      }else if(level===2){
        statusEl.textContent=`Subtópico: ${childTitle||title}`;
      }else statusEl.textContent=`Tópico ${topicIdx+1}: ${title}`;
    },at));
  });
  mindMapPreviewTimers.push(setTimeout(()=>{
    mindMapPreviewPlaying=false;btn.textContent='▶ Pré-visualizar';
    statusEl.textContent='Prévia concluída.';
  },elapsed+speed+120));
}
async function exportMindMap(format){
  const preview=mindMapForDialogPreview();if(!preview)return;
  const paper=mindMapPaperColor(),svg=mindMapSvg(preview,{backgroundColor:paper});
  const baseName=(preview.centerTitle||'mapa-mental').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'mapa-mental';
  const statusEl=mindMapForm.querySelector('[data-mindmap-preview-status]');
  if(format==='svg'){
    const blob=new Blob([svg],{type:'image/svg+xml;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=`${baseName}.svg`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    statusEl.textContent='SVG baixado com sucesso.';return;
  }
  try{
    const img=new Image(),svgUrl='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=svgUrl});
    const canvas=document.createElement('canvas');canvas.width=2000;canvas.height=1125;
    const ctx=canvas.getContext('2d');ctx.fillStyle=paper;ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const pngUrl=canvas.toDataURL('image/png'),a=document.createElement('a');
    a.href=pngUrl;a.download=`${baseName}.png`;document.body.append(a);a.click();a.remove();
    statusEl.textContent='PNG (2000×1125) baixado com sucesso.';
  }catch{
    statusEl.textContent='Não foi possível gerar o PNG neste navegador.';
  }
}
function closeMindMapEditor(){stopMindMapPreview(true);mindMapEditor.close()}
mindMapForm.querySelector('[data-mindmap-close]').onclick=closeMindMapEditor;
mindMapForm.querySelector('[data-mindmap-cancel]').onclick=closeMindMapEditor;
mindMapForm.querySelector('[data-mindmap-preview]').onclick=playMindMapDraftPreview;
mindMapForm.querySelectorAll('[data-mindmap-export]').forEach(btn=>btn.onclick=()=>void exportMindMap(btn.dataset.mindmapExport));
mindMapForm.querySelector('[data-mindmap-theme-strip]')?.addEventListener('click',event=>{
  const chip=event.target.closest('[data-mindmap-theme-pick]');if(!chip||!mindMapDraft)return;
  mindMapDraft.theme=chip.dataset.mindmapThemePick;
  mindMapDraft.topics.forEach(topic=>{delete topic.color});
  syncMindMapFormFields();renderMindMapDraftPreview();
});
mindMapForm.querySelector('[data-mindmap-canvas]').addEventListener('click',event=>{
  const node=event.target.closest('[data-mind-topic]');if(!node||mindMapPreviewPlaying)return;
  const idx=Number(node.dataset.mindTopic);
  mindMapActiveTopic=mindMapActiveTopic===idx?null:idx;
  renderMindMapDraftPreview();
});
mindMapFieldNames.forEach(name=>{
  const field=mindMapForm.elements.namedItem(name);if(!field)return;
  field.addEventListener('input',event=>{
    mindMapDraft[name]=event.target.type==='checkbox'?event.target.checked:name==='animationSpeed'?Number(event.target.value):event.target.value;
    if(name==='theme'){mindMapDraft.topics.forEach(topic=>{delete topic.color});renderMindMapThemeStrip();renderMindMapTopicEditor()}
    renderMindMapDraftPreview();
  });
});
mindMapForm.querySelectorAll('[data-mindmap-level-scale]').forEach(input=>{
  input.addEventListener('input',event=>{
    if(!mindMapDraft)return;
    const key=input.dataset.mindmapLevelScale;
    const pct=Number(event.target.value);
    mindMapDraft.levelScales={...(mindMapDraft.levelScales||{center:1,level1:1,level2:1,level3:1}),[key]:clampMindMapLevelScale(pct/100)};
    const out=mindMapForm.querySelector(`[data-mindmap-level-scale-out="${key}"]`);
    if(out)out.textContent=`${Math.round(mindMapDraft.levelScales[key]*100)}%`;
    renderMindMapDraftPreview();
  });
});
mindMapForm.querySelector('[data-mindmap-reset-scales]')?.addEventListener('click',()=>{
  if(!mindMapDraft)return;
  mindMapDraft.levelScales={center:1,level1:1,level2:1,level3:1};
  syncMindMapLevelScaleInputs();
  renderMindMapDraftPreview();
});
mindMapForm.addEventListener('submit',event=>{
  event.preventDefault();mindMapDraft=normalizeMindMap(mindMapDraft);
  if(!mindMapDraft.topics.length){mindMapForm.querySelector('[data-mindmap-status]').textContent='Adicione pelo menos um tópico.';return}
  if(mindMapEditingId){const item=items.find(entry=>entry.id===mindMapEditingId);if(!item)return closeMindMapEditor();item.map=JSON.parse(JSON.stringify(mindMapDraft));item.text=mindMapDraft.centerTitle;selected=new Set([item.id]);closeMindMapEditor();changed('Mapa mental atualizado.');return}
  const bottom=Math.max(0,...diagramScene().map(item=>item.y+itemHeight(item))),y=Math.ceil(bottom/675)*675;
  const item={id:id(),kind:'mindmap',shape:'mindmap',text:mindMapDraft.centerTitle,x:0,y,ox:0,oy:y,width:1200,height:675,fill:null,stroke:null,map:JSON.parse(JSON.stringify(mindMapDraft))};
  items.push(item);manualSlideCount=Math.max(manualSlideCount,y/675+1);selected=new Set([item.id]);selectedConnectionIndex=-1;activeSlideIndex=y/675;
  closeMindMapEditor();changed('Mapa mental inserido em um novo slide.');showSlide(activeSlideIndex);
});
mindMapEditor.addEventListener('close',()=>{stopMindMapPreview(true);mindMapDraft=null;mindMapEditingId=null;mindMapActiveTopic=null});
$('diagram-mindmap-open').onclick=()=>{if(original)return report('O texto original está em modo somente leitura.');openMindMapEditor()};
$('diagram-mindmap-edit').onclick=()=>{const item=items.find(entry=>selected.has(entry.id)&&entry.kind==='mindmap');if(item)openMindMapEditor(item)};

function trackObjectGesture(event,move,finish,cancel) {
  if(cancelObjectGesture)cancelObjectGesture();
  const gesture=new AbortController();
  const {signal}=gesture;
  const captureTarget=event.currentTarget;
  try{captureTarget?.setPointerCapture?.(event.pointerId);}catch{}
  let done=false;
  const clear=()=>{
    if(done)return false;
    done=true;
    gesture.abort();
    try{if(captureTarget?.hasPointerCapture?.(event.pointerId))captureTarget.releasePointerCapture(event.pointerId);}catch{}
    cancelObjectGesture=null;
    return true;
  };
  const onMove=next=>{
    if(done)return;
    if(next.pointerType==='mouse'&&next.buttons===0){if(clear())finish(next);return;}
    if(next.pointerId===event.pointerId)move(next);
  };
  const onUp=next=>{
    if(next.pointerId!==undefined&&next.pointerId!==event.pointerId&&next.buttons!==0)return;
    if(clear())finish(next);
  };
  const onCancel=next=>{
    if(next?.type==='pointercancel'&&next.pointerId!==undefined&&next.pointerId!==event.pointerId)return;
    if(clear())cancel();
  };
  cancelObjectGesture=()=>{if(clear())cancel();};
  window.addEventListener('pointermove',onMove,{signal,capture:true});
  window.addEventListener('pointerup',onUp,{signal,capture:true});
  window.addEventListener('pointercancel',onCancel,{signal,capture:true});
  window.addEventListener('mouseup',next=>{if(clear())finish(next);},{signal,capture:true});
  window.addEventListener('blur',()=>{if(clear())cancel();},{signal});
  captureTarget?.addEventListener?.('lostpointercapture',()=>{if(clear())cancel();},{signal});
}

function preserveObjectAspect(width,height,ratio,maxWidth,maxHeight) {
  const safeRatio=Number.isFinite(ratio)&&ratio>0?ratio:1;
  const minScale=Math.max(24/safeRatio,24);
  const maxScale=Math.max(minScale,Math.min(maxWidth/safeRatio,maxHeight));
  const scale=Math.max(minScale,Math.min(maxScale,Math.max(width/safeRatio,height)));
  return {width:safeRatio*scale,height:scale};
}

function resizeDiagramObject(event,item,element) {
  if(event.button!==0)return;
  event.preventDefault();event.stopPropagation();
  const pageBottom=(Math.floor(item.y/675)+1)*675;
  const bounds=next=>{
    const point=boardPoint(next.clientX,next.clientY);
    const maxWidth=1200-item.x,maxHeight=pageBottom-item.y;
    let width=Math.max(24,Math.min(maxWidth,point.x-item.x)),height=Math.max(24,Math.min(maxHeight,point.y-item.y));
    if(next.shiftKey)({width,height}=preserveObjectAspect(width,height,item.width/item.height,maxWidth,maxHeight));
    return {width,height};
  };
  trackObjectGesture(event,next=>setDiagramObjectBounds(element,{...item,...bounds(next)}),next=>{
    Object.assign(items.find(entry=>entry.id===item.id),bounds(next));
    changed('Objeto redimensionado.');
  },()=>setDiagramObjectBounds(element,item));
}

const diagramObjectEditor=$('diagram-object-editor');
const diagramObjectForm=$('diagram-object-form');
let editingDiagramObjectId=null;
let draftDiagramObject=null;
function openDiagramObjectEditor(item,isNew=false) {
  draftDiagramObject=isNew?item:null;
  editingDiagramObjectId=item.id;
  $('diagram-object-title').textContent=diagramShapes[item.shape]?.label||'Editar objeto';
  for(const name of ['text','size','width','height','color','fill','stroke']){
    const input=diagramObjectForm.elements.namedItem(name);
    input.value=item[name]??diagramObjectDefaults[name];
  }
  diagramObjectForm.elements.transparent.checked=item.fill===null;
  diagramObjectForm.elements.noStroke.checked=item.stroke===null;
  if(!diagramObjectEditor.open)diagramObjectEditor.showModal();
  diagramObjectForm.elements.text.focus();
}
$('diagram-object-close').onclick=()=>diagramObjectEditor.close();
diagramObjectEditor.addEventListener('close',()=>{draftDiagramObject=null;});
$('diagram-edit-object').onclick=()=>{
  const item=items.find(entry=>selected.has(entry.id)&&isDiagramObject(entry));
  if(item)openDiagramObjectEditor(item);
};
diagramObjectForm.onsubmit=event=>{
  event.preventDefault();
  const draft=draftDiagramObject;
  const item=draft||items.find(entry=>entry.id===editingDiagramObjectId);
  if(!item)return;
  const values=new FormData(diagramObjectForm);
  const {width,height,size}=Object.fromEntries(['width','height','size'].map(name=>[name,Number(values.get(name))]));
  Object.assign(item,{width,height,size,text:values.get('text').trim(),color:values.get('color'),
    fill:values.has('transparent')?null:values.get('fill'),stroke:values.has('noStroke')?null:values.get('stroke')});
  Object.assign(item,diagramObjectPosition(item.x,item.y,item));
  if(draft){items.push(item);selected=new Set([item.id]);}
  diagramObjectEditor.close();
  board.focus({preventScroll:true});
  changed('Objeto atualizado.');
};

const insertPalette=$('diagram-insert');
insertPalette.innerHTML=diagramShapeGroups.map(([name,shapes])=>`<section class="diagram-insert-group">\n  <h2>${name}</h2><div>${shapes.map(([shape,label])=>`<button type="button" data-insert-shape="${shape}" aria-label="${label}" title="${label}">${diagramObjectSvg(shape,true)}</button>`).join('')}</div>
</section>`).join('');
insertPalette.addEventListener('click',event=>{
  const button=event.target.closest('[data-insert-shape]');
  if(!button||original)return;
  exitConnectionMode();
  diagramInsertShape=button.dataset.insertShape;
  insertPalette.hidePopover();
  board.focus({preventScroll:true});
  render();
});

function newDiagramObject(shape) {
  const textbox=shape==='text';
  return {...diagramObjectDefaults,id:id(),shape,kind:textbox?'textbox':'shape',text:'',
    ...(textbox?{width:250,height:90,fill:null,stroke:null}:{}),...(shape==='line'?{height:40,fill:null}:{}),ox:0,oy:0};
}

function insertDiagramObject(item,bounds) {
  Object.assign(item,bounds,diagramObjectPosition(bounds.x,bounds.y,bounds));
  exitConnectionMode();
  selected=new Set();
  selectedConnectionIndex=-1;
  if(item.kind==='textbox'){
    selected.add(item.id);
    items.push(item);
    changed('Caixa de texto inserida. Digite diretamente no diagrama.');
    const element=board.querySelector(`[data-item-id="${item.id}"]`);
    const label=element?.querySelector('.diagram-object-label');
    if(element&&label)beginInlineDiagramTextEdit(element,label,item);
    return;
  }
  selected.add(item.id);
  items.push(item);
  changed('Objeto inserido.');
}

function beginInlineDiagramTextEdit(element,label,item){
  if(original||connectionMode||diagramAnnotationTool)return;
  const current=items.find(entry=>entry.id===item.id);if(!current)return;
  const before=current.text;
  label.contentEditable='true';label.classList.add('diagram-text-inline-editing');label.dataset.placeholder='Digite aqui…';label.setAttribute('role','textbox');label.setAttribute('aria-label','Texto da caixa');label.setAttribute('aria-multiline','true');label.textContent=before;
  label.addEventListener('pointerdown',event=>event.stopPropagation());
  label.focus();
  const selection=getSelection(),range=document.createRange();range.selectNodeContents(label);range.collapse(false);selection.removeAllRanges();selection.addRange(range);
  let finished=false;
  const finish=commit=>{if(finished)return;finished=true;label.removeEventListener('keydown',onKeydown);label.removeEventListener('blur',onBlur);label.contentEditable='false';label.classList.remove('diagram-text-inline-editing');delete label.dataset.placeholder;label.removeAttribute('role');label.removeAttribute('aria-label');label.removeAttribute('aria-multiline');const next=label.innerText.replace(/\r/g,'').replace(/\n+$/,'');if(commit){current.text=next;if(next!==before)changed('Texto da caixa atualizado.');else render()}else{current.text=before;render()}};
  const onKeydown=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();finish(false)}else if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();finish(true)}};
  const onBlur=()=>finish(true);
  label.addEventListener('keydown',onKeydown);label.addEventListener('blur',onBlur);
}

board.addEventListener('pointerdown',event=>{
  if(event.target.closest?.('.diagram-empty-passage,.slide-frame-menu-trigger,.diagram-slide-menu')||!diagramInsertShape||event.button!==0||original)return;
  event.preventDefault();event.stopImmediatePropagation();
  const item=newDiagramObject(diagramInsertShape);
  const start=boardPoint(event.clientX,event.clientY);
  const preview=renderDiagramObject({...item,x:start.x,y:start.y},true);
  const pageTop=Math.floor(start.y/675)*675;
  const bounds=next=>{
    if(Math.hypot(next.clientX-event.clientX,next.clientY-event.clientY)<4){
      return {x:start.x,y:start.y,width:item.width,height:item.height};
    }
    const point=boardPoint(next.clientX,next.clientY);
    const endX=Math.max(0,Math.min(1200,point.x));
    const endY=Math.max(pageTop,Math.min(pageTop+675,point.y));
    let width=Math.max(24,Math.abs(endX-start.x)),height=Math.max(24,Math.abs(endY-start.y));
    let x=Math.min(start.x,endX),y=Math.min(start.y,endY);
    if(next.shiftKey){
      const horizontalRoom=endX<start.x?start.x:1200-start.x;
      const verticalRoom=endY<start.y?start.y-pageTop:pageTop+675-start.y;
      if(item.kind==='shape'&&item.shape!=='line'){
        width=height=Math.max(24,Math.min(Math.max(width,height),horizontalRoom,verticalRoom));
      }else ({width,height}=preserveObjectAspect(width,height,item.width/item.height,horizontalRoom,verticalRoom));
      x=endX<start.x?start.x-width:start.x;
      y=endY<start.y?start.y-height:start.y;
    }
    return {x,y,width,height,
      flipV:item.shape==='line'&&(endX-start.x)*(endY-start.y)<0};
  };
  board.append(preview);
  trackObjectGesture(event,next=>{
    const box=bounds(next);
    setDiagramObjectBounds(preview,{...box,...diagramObjectPosition(box.x,box.y,box)});
    preview.classList.toggle('diagram-object-flip-line',!!box.flipV);
  },next=>{preview.remove();insertDiagramObject(item,bounds(next));},()=>preview.remove());
},true);

board.addEventListener('keydown',event=>{
  if(event.key!=='Enter'||original)return;
  if(diagramInsertShape){
    event.preventDefault();
    const rect=diagramViewport.getBoundingClientRect();
    const point=boardPoint(rect.left+rect.width/2,rect.top+rect.height/2);
    const item=newDiagramObject(diagramInsertShape);
    insertDiagramObject(item,{x:point.x-item.width/2,y:point.y-item.height/2,width:item.width,height:item.height});
  }else if(selected.size===1){
    $('diagram-edit-object').click();
  }
});

function renderConnectionOverlay(){
 board.classList.toggle('connection-mode',connectionMode);
 let layer=board.querySelector('svg.connection-interaction-overlay');
 const editing=selectedConnectionIndex>=0&&connections[selectedConnectionIndex]&&!original;
 if(!connectionMode&&!editing){layer?.remove();return;}
 const ns='http://www.w3.org/2000/svg';
 if(!layer){layer=document.createElementNS(ns,'svg');layer.setAttribute('class','connection-interaction-overlay');layer.setAttribute('aria-hidden','true');board.append(layer);}
 layer.setAttribute('viewBox',`0 0 1200 ${boardHeight}`);layer.replaceChildren();
 const scene=diagramScene();
 if(connectionMode){
  const defs=document.createElementNS(ns,'defs'),marker=document.createElementNS(ns,'marker');marker.setAttribute('id','connection-preview-arrowhead');marker.setAttribute('markerWidth','8');marker.setAttribute('markerHeight','8');marker.setAttribute('refX','7');marker.setAttribute('refY','4');marker.setAttribute('orient','auto');const head=document.createElementNS(ns,'path');head.setAttribute('d','M0 0 L8 4 L0 8 Z');head.setAttribute('fill','#315f4b');marker.append(head);defs.append(marker);layer.append(defs);
  if(connectionDraft){const source=scene.find(item=>item.id===connectionDraft.from);if(source){const start=pointOnWord(source,connectionDraft.fromAnchor),target=scene.find(item=>item.id===connectionDraft.hoverItemId&&item.id!==source.id),end=target?pointOnWord(target,closestWordAnchor(target,connectionDraft.pointer.x,connectionDraft.pointer.y)):connectionDraft.pointer,path=document.createElementNS(ns,'path'),style=connectionStyle,mid=(start.x+end.x)/2;let d;if(style==='curve'){const control=curveControl({},{x1:start.x,y1:start.y,x2:end.x,y2:end.y});d=`M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`}else if(style==='elbow')d=`M ${start.x} ${start.y} H ${mid} V ${end.y} H ${end.x}`;else d=`M ${start.x} ${start.y} L ${end.x} ${end.y}`;path.setAttribute('d',d);path.setAttribute('fill','none');path.setAttribute('stroke','#315f4b');path.setAttribute('stroke-width','3');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-dasharray','6 5');if(style!=='line')path.setAttribute('marker-end','url(#connection-preview-arrowhead)');path.classList.add('connection-preview');layer.append(path);}}
  const ids=new Set();if(connectionDraft){ids.add(connectionDraft.from);if(connectionDraft.hoverItemId&&connectionDraft.hoverItemId!==connectionDraft.from)ids.add(connectionDraft.hoverItemId)}else if(connectionHoverId)ids.add(connectionHoverId);
  for(const id of ids){const word=scene.find(item=>item.id===id);if(!word)continue;for(const anchor of connectionAnchorNames){const point=pointOnWord(word,anchor),circle=document.createElementNS(ns,'circle');circle.setAttribute('cx',point.x);circle.setAttribute('cy',point.y);circle.setAttribute('r',connectionDraft?.from===id&&connectionDraft.fromAnchor===anchor?'6':'4.5');circle.setAttribute('class',`connection-port${connectionDraft?.from===id&&connectionDraft.fromAnchor===anchor?' is-origin':''}`);layer.append(circle);}}
 }
 if(editing){const index=selectedConnectionIndex,c=connections[index],p=connectionLine(c,scene,widthOf);if(p){const mid=(p.x1+p.x2)/2,bend=Number.isFinite(c.bend)?c.bend:Math.min(p.y1,p.y2)-38,handles=[{x:p.x1,y:p.y1,type:'from'},{x:(c.style||'arrow')==='curve'?curveControl(c,p).x:(c.style||'arrow')==='elbow'?(Number.isFinite(c.bendX)?c.bendX:mid):mid,y:c.style==='curve'?curveControl(c,p).y:(p.y1+p.y2)/2,type:'bend'},{x:p.x2,y:p.y2,type:'to'}];for(const handle of handles){const circle=document.createElementNS(ns,'circle');circle.setAttribute('cx',handle.x);circle.setAttribute('cy',handle.y);circle.setAttribute('r',handle.type==='bend'?'6':'8');circle.classList.add('connector-handle',`connector-handle-${handle.type}`);circle.dataset.connectionIndex=String(index);circle.dataset.handleType=handle.type;circle.addEventListener('pointerdown',event=>{event.preventDefault();event.stopPropagation();const moving=connections[index];if(!moving)return;const move=ev=>{const point=boardPoint(ev.clientX,ev.clientY);if(handle.type==='bend'){if((moving.style||'arrow')==='elbow')moving.bendX=point.x;else{if(!['curve','elbow'].includes(moving.style))moving.style='curve';moving.bend=point.y;moving.bendX=point.x;}}else{const side=handle.type,item=diagramScene().find(entry=>entry.id===moving[side]);if(item)moving[`${side}Anchor`]=closestWordAnchor(item,point.x,point.y);}render();};const up=ev=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);if(handle.type!=='bend'){const hit=document.elementFromPoint(ev.clientX,ev.clientY)?.closest?.('.item'),targetId=hit?.dataset.itemId,target=diagramScene().find(item=>item.id===targetId&&item.kind==='word');if(target&&target.id!==moving[handle.type]){const point=boardPoint(ev.clientX,ev.clientY);moving[handle.type]=target.id;moving[`${handle.type}Anchor`]=closestWordAnchor(target,point.x,point.y);}}selectedConnectionIndex=index;changed('Conector ajustado.');};window.addEventListener('pointermove',move);window.addEventListener('pointerup',up,{once:true});});layer.append(circle);}}}
}

function renderWordDecorations(scene,wordNodes) {
  const words=scene.filter(item=>item.kind==='word');
  const width=word=>wordNodes.get(word.id).offsetWidth||widthOf(word)+2;
  const highlight=word=>{
    if(word.reverse?.visible&&word.reverse.placement==='replace')return null;
    if(!word.highlight&&!word.highlightBorder)return null;
    return JSON.stringify({backgroundColor:word.highlight,bgStyle:word.highlightStyle,...word.highlightBorder,
      ...(word.highlightBorder&&!word.highlightBorder.borderColor?{fontColor:themedTextColor(word.color)}:{})});
  };
  const underline=word=>word.underline?word.underline+'|'+(word.underlineColor||themedTextColor(word.color)):null;
  const highlights=wordDecorationRuns(words,width,highlight);
  const underlines=wordDecorationRuns(words,width,underline);
  if(!highlights.length&&!underlines.length)return;
  const ns='http://www.w3.org/2000/svg';
  const add=(parent,tag,attributes)=>{
    const node=document.createElementNS(ns,tag);
    for(const [key,value] of Object.entries(attributes))node.setAttribute(key,value);
    parent.append(node);
    return node;
  };
  const layer=document.createElementNS(ns,'svg');
  layer.setAttribute('class','diagram-word-marks');
  layer.setAttribute('viewBox',`0 0 1200 ${boardHeight}`);
  layer.setAttribute('aria-hidden','true');
  const backgrounds=document.createElement('div');
  backgrounds.className='diagram-word-marks';
  backgrounds.setAttribute('aria-hidden','true');
  for(const {key,first,right} of highlights){
    const style=JSON.parse(key),mark=document.createElement('div');
    Object.assign(mark.style,{position:'absolute',left:first.x+'px',top:first.y+'px',width:(right-first.x)+'px',
      height:(wordNodes.get(first.id).offsetHeight||37)+'px'});
    mark.dataset.animationId=`highlight-${first.id}`;
    paintPreset(mark,style,themedHighlight(style.backgroundColor));
    backgrounds.append(mark);
  }
  board.insertBefore(backgrounds,board.querySelector('.item'));
  for(const {key,first,right} of underlines){
    const [style,color]=key.split('|');
    for(const points of underlinePaths(first.x,right,first.y+33,style)){
      const line=add(layer,'polyline',{class:'diagram-word-underline','data-animation-id':`underline-${first.id}`,points:points.map(point=>point.join(',')).join(' '),
        stroke:color,fill:'none','stroke-width':style==='double'?1:1.5});
      if(style==='dotted'||style==='dashed')line.setAttribute('stroke-dasharray',style==='dotted'?'1.5 3':'6 4');
    }
  }
  board.insertBefore(layer,board.querySelector('.item'));
}

function diagramAnimationEntries(){
  const scene=diagramScene(),sceneById=new Map(scene.map(item=>[item.id,item])),entries=[];
  const highlightKey=word=>word.highlight||word.highlightBorder?JSON.stringify({backgroundColor:word.highlight,bgStyle:word.highlightStyle,...word.highlightBorder}):null;
  for(const run of wordDecorationRuns(scene,widthOf,highlightKey)){
    const item=items.find(value=>value.id===run.first.id);if(!item)continue;
    const runWords=scene.filter(word=>word.x>=run.first.x&&word.x<=run.right&&Math.abs(word.y-run.first.y)<1&&highlightKey(word)===run.key),words=runWords.map(word=>word.text);
    entries.push({id:`highlight-${item.id}`,item,memberIds:runWords.map(word=>word.id),kind:'highlight',label:`Realce: ${words.join(' ').slice(0,72)}`,orderField:'highlightAnimationOrder',modeField:'highlightAnimationWithPrevious'});
  }
  const underlineKey=word=>word.underline?JSON.stringify({underline:word.underline,color:word.underlineColor||word.color}):null;
  for(const run of wordDecorationRuns(scene,widthOf,underlineKey)){
    const item=items.find(value=>value.id===run.first.id);if(!item)continue;
    const runWords=scene.filter(word=>word.x>=run.first.x&&word.x<=run.right&&Math.abs(word.y-run.first.y)<1&&underlineKey(word)===run.key),words=runWords.map(word=>word.text);
    entries.push({id:`underline-${item.id}`,item,memberIds:runWords.map(word=>word.id),kind:'underline',label:`Sublinhado: ${words.join(' ').slice(0,72)}`,orderField:'underlineAnimationOrder',modeField:'underlineAnimationWithPrevious'});
  }
  const formatKey=word=>{
    const baseColor=word.verseNumber?'#b77935':'#202b38',color=word.color&&word.color.toLowerCase()!==baseColor?word.color:null;
    return word.bold||word.italic||color?JSON.stringify({bold:!!word.bold,italic:!!word.italic,color}):null;
  };
  for(const run of wordDecorationRuns(scene,widthOf,formatKey)){
    const item=items.find(value=>value.id===run.first.id);if(!item)continue;
    const runWords=scene.filter(word=>word.x>=run.first.x&&word.x<=run.right&&Math.abs(word.y-run.first.y)<1&&formatKey(word)===run.key),words=runWords.map(word=>word.text),style=JSON.parse(run.key),labels=[style.bold?'negrito':'',style.italic?'itálico':'',style.color?'cor':''].filter(Boolean);
    entries.push({id:`format-${item.id}`,item,memberIds:runWords.map(word=>word.id),kind:'format',label:`${labels.join(' / ')}: ${words.join(' ').slice(0,72)}`,orderField:'formatAnimationOrder',modeField:'formatAnimationWithPrevious'});
  }
  for(const item of items){
    if(item.kind==='note'||isDiagramObject(item))entries.push({id:item.id,item,kind:item.kind==='note'?'note':item.kind==='mindmap'?'mindmap':'object',label:item.kind==='note'?`Nota: ${item.text}`:item.kind==='mindmap'?`Mapa mental: ${item.map?.centerTitle||'Título'}`:`${diagramShapes[item.shape]?.label||'Forma'}: ${item.text||'sem texto'}`,orderField:'animationOrder',modeField:'animationWithPrevious'});
    if(item.kind==='word'&&item.reverse)entries.push({id:`reverse-${item.id}`,item,kind:'reverse',label:`Texto complementar: ${item.reverse.text}`,orderField:'reverseAnimationOrder',modeField:'reverseAnimationWithPrevious'});
  }
  entries.sort((a,b)=>a.item.y-b.item.y||a.item.x-b.item.x);
  const hasPlan=entries.some(entry=>Number.isFinite(entry.item[entry.orderField])||Number.isFinite(entry.item.animationOrder));
  const sorted=entries.map((entry,index)=>({...entry,index,order:Number.isFinite(entry.item[entry.orderField])?entry.item[entry.orderField]:Number.isFinite(entry.item.animationOrder)?entry.item.animationOrder:hasPlan?Number.MAX_SAFE_INTEGER+index:index,withPrevious:!!entry.item[entry.modeField],atStart:!!entry.item[entry.orderField+'AtStart'],slide:Math.floor((sceneById.get(entry.item.id)?.y??entry.item.y)/diagramPageHeight)+1})).sort((a,b)=>a.slide-b.slide||a.order-b.order||a.index-b.index);
  const positions=new Map();
  return sorted.map(entry=>{const slideIndex=positions.get(entry.slide)||0;positions.set(entry.slide,slideIndex+1);return {...entry,slideIndex,withPrevious:entry.withPrevious&&slideIndex>0}});
}
function persistDiagramAnimationOrder(entries){const slideOrders=new Map();entries.forEach(entry=>{const index=slideOrders.get(entry.slide)||0;entry.item[entry.orderField]=index;entry.item[entry.modeField]=index>0&&entry.withPrevious;entry.item[entry.orderField+'AtStart']=!!entry.atStart;slideOrders.set(entry.slide,index+1)});changed('Ordem das anima\u00e7\u00f5es atualizada.');}
function renderDiagramAnimationPane(){
  const pane=$('diagram-animation-pane'),list=pane?.querySelector('.diagram-animation-list');if(!pane||!list)return;
  const entries=diagramAnimationEntries();list.replaceChildren();
  if(!entries.length){const empty=document.createElement('li');empty.className='diagram-animation-empty';empty.textContent='Aplique realce, adicione notas ou insira formas para criar anima\u00e7\u00f5es.';list.append(empty);return}
  const shownSlides=new Set();
  const slidePositions=new Map();
  entries.forEach((entry,index)=>{
    if(!shownSlides.has(entry.slide)){shownSlides.add(entry.slide);const header=document.createElement('li');header.className='diagram-animation-slide';header.textContent='Slide '+entry.slide;list.append(header)}
    const slideIndex=entry.slideIndex;slidePositions.set(entry.slide,slideIndex+1);
    const row=document.createElement('li');row.className='diagram-animation-item';row.dataset.animationId=entry.id;
    const handle=document.createElement('button');handle.type='button';handle.className='diagram-animation-handle';handle.setAttribute('aria-label',`Arraste para reordenar ${entry.label}. Use Alt + setas para mover.`);handle.title='Arraste para reordenar';handle.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5" cy="3" r="1"/><circle cx="11" cy="3" r="1"/><circle cx="5" cy="8" r="1"/><circle cx="11" cy="8" r="1"/><circle cx="5" cy="13" r="1"/><circle cx="11" cy="13" r="1"/></svg>';
    const number=document.createElement('span');number.className='diagram-animation-number';number.textContent=String(slideIndex+1);
    const title=document.createElement('span');title.className='diagram-animation-title';title.textContent=entry.label;title.title=entry.label;
    const start=document.createElement('select');start.className='diagram-animation-start';start.setAttribute('aria-label',`In\u00edcio de ${entry.label}`);start.innerHTML='<option value="click">Ao clicar</option><option value="slideStart">Com o slide</option><option value="withPrevious">Com anterior</option>';start.value=entry.atStart?'slideStart':entry.withPrevious&&slideIndex>0?'withPrevious':'click';start.onchange=()=>{entry.atStart=start.value==='slideStart';entry.withPrevious=start.value==='withPrevious'&&slideIndex>0;persistDiagramAnimationOrder(entries)};
    handle.onkeydown=event=>{const direction=event.altKey&&event.key==='ArrowUp'?-1:event.altKey&&event.key==='ArrowDown'?1:0;if(!direction)return;event.preventDefault();const next=index+direction;if(next<0||next>=entries.length||entries[next].slide!==entry.slide)return;const reordered=[...entries];[reordered[index],reordered[next]]=[reordered[next],reordered[index]];persistDiagramAnimationOrder(reordered)};
    row.append(handle,number,title,start);list.append(row);
  });
}
let diagramAnimationPreviewToken=0;
async function previewDiagramAnimations(){
  const button=$('diagram-animation-preview');
  if(button.dataset.running==='true'){diagramAnimationPreviewToken++;return}
  const entries=diagramAnimationEntries();if(!entries.length)return;
  const token=++diagramAnimationPreviewToken,viewport=$('viewport'),start={left:viewport.scrollLeft,top:viewport.scrollTop},previewScale=scale;
  const itemById=new Map([...board.querySelectorAll('.item[data-item-id]')].map(item=>[item.dataset.itemId,item]));
  const targets=new Map(entries.map(entry=>[entry.id,entry.kind==='highlight'||entry.kind==='underline'?[...board.querySelectorAll(`[data-animation-id="${CSS.escape(entry.id)}"]`)]:entry.kind==='format'?(entry.memberIds||[entry.item.id]).map(id=>itemById.get(id)).filter(Boolean):entry.kind==='reverse'&&entry.item.reverse?.placement!=='replace'?[board.querySelector(`[data-animation-id="${CSS.escape(entry.id)}"]`)].filter(Boolean):[itemById.get(entry.item.id)].filter(Boolean)]));
  button.dataset.running='true';button.textContent='Parar prévia';button.setAttribute('aria-pressed','true');board.classList.add('animation-preview-running');
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const reverseText=new Map();
  for(const entry of entries){for(const target of targets.get(entry.id)||[]){if(entry.kind==='mindmap'){const svg=target.querySelector('.mind-map-svg');svg?.classList.add('animating',`anim-preview-${entry.item.map?.animationEffect||'zoom'}`);svg?.style.setProperty('--mind-speed',`${entry.item.map?.animationSpeed||450}ms`);svg?.querySelectorAll('.mind-center,.mind-topic,.mind-subtopic,.mind-leaf').forEach(node=>node.classList.add('is-hidden'))}else if(entry.kind==='note'||entry.kind==='object'||entry.kind==='reverse'&&entry.item.reverse?.placement!=='replace')target.classList.add('animation-preview-pending');else if(entry.kind==='highlight'||entry.kind==='underline')target.classList.add('animation-preview-pending-decoration')}if(entry.kind==='reverse'&&entry.item.reverse?.placement==='replace'){const target=itemById.get(entry.item.id);if(target){reverseText.set(target,target.textContent);target.textContent=entry.item.text}}}
  const slideCount=Math.max(manualSlideCount,Math.ceil(boardHeight/diagramPageHeight),...entries.map(entry=>entry.slide));
  const slideEntries=Array.from({length:slideCount},(_,index)=>entries.filter(entry=>entry.slide===index+1));
  try{
    for(let slideIndex=0;slideIndex<slideCount&&token===diagramAnimationPreviewToken;slideIndex++){
      viewport.scrollTo({left:start.left,top:Math.min(slideIndex*diagramPageHeight*previewScale,Math.max(0,boardHeight*previewScale-viewport.clientHeight/2)),behavior:'smooth'});
      await delay(320);
      const stages=[];let previousStage=-1;
      for(const entry of slideEntries[slideIndex]){if(entry.atStart){stages[0]??=[];stages[0].push(entry);previousStage=0}else if(entry.withPrevious&&previousStage>=0){stages[previousStage].push(entry)}else{stages.push([entry]);previousStage=stages.length-1}}
      for(const stage of stages){if(token!==diagramAnimationPreviewToken)break;for(const entry of stage){if(entry.kind==='reverse'&&entry.item.reverse?.placement==='replace'){const target=itemById.get(entry.item.id);if(target)target.textContent=entry.item.reverse.text}for(const target of targets.get(entry.id)||[]){target.classList.remove('animation-preview-pending','animation-preview-pending-decoration','diagram-animation-preview-item');void target.offsetWidth;if(entry.kind==='mindmap'){const svg=target.querySelector('.mind-map-svg'),center=svg?.querySelector('.mind-center'),layers=[...(svg?.querySelectorAll('.mind-topic,.mind-subtopic,.mind-leaf')||[])],speed=entry.item.map?.animationSpeed||450;center?.classList.remove('is-hidden');await delay(Math.min(speed,500));for(const layer of layers){if(token!==diagramAnimationPreviewToken)break;layer.classList.remove('is-hidden');await delay(layer.dataset.mindLevel==='3'?Math.max(140,speed*.56):layer.dataset.mindLevel==='2'?Math.max(160,speed*.62):Math.max(180,speed*.7))}}else target.classList.add('diagram-animation-preview-item')}}await delay(650)}
      if(slideIndex<slideCount-1)await delay(280);
    }
  }finally{
    board.querySelectorAll('.diagram-animation-preview-item,.animation-preview-pending,.animation-preview-pending-decoration').forEach(target=>target.classList.remove('diagram-animation-preview-item','animation-preview-pending','animation-preview-pending-decoration'));board.querySelectorAll('.mind-map-svg.animating').forEach(svg=>{svg.classList.remove('animating','anim-preview-zoom','anim-preview-fade','anim-preview-slide');svg.querySelectorAll('.is-hidden').forEach(node=>node.classList.remove('is-hidden'))});for(const [target,text] of reverseText)target.textContent=text;
    board.classList.remove('animation-preview-running');viewport.scrollTo({left:start.left,top:start.top,behavior:'smooth'});
    button.dataset.running='false';button.textContent='Pré-visualizar';button.setAttribute('aria-pressed','false')
  }
}
document.querySelector('#diagram-animation-preview')?.addEventListener('click',previewDiagramAnimations);
let animationDrag=null;
function animationDropIndex(clientY){
  const rows=[...$('diagram-animation-list').querySelectorAll('.diagram-animation-item:not(.is-dragging)')];
  const target=rows.findIndex(row=>clientY<row.getBoundingClientRect().top+row.getBoundingClientRect().height/2);
  return target<0?rows.length:target;
}
function updateAnimationDropPreview(clientY){
  if(!animationDrag)return;const list=$('diagram-animation-list'),rows=[...list.querySelectorAll('.diagram-animation-item:not(.is-dragging)')];
  rows.forEach(row=>row.classList.remove('drop-before','drop-after'));
  const index=animationDropIndex(clientY);animationDrag.dropIndex=index;
  if(rows[index])rows[index].classList.add('drop-before');else rows.at(-1)?.classList.add('drop-after');
  animationDrag.ghost.querySelector('.diagram-animation-number').textContent=String(Math.min(animationDrag.entries.length,index+1));
}
function finishAnimationDrag(commit){
  if(!animationDrag)return;const drag=animationDrag;animationDrag=null;window.removeEventListener('pointermove',moveAnimationDrag);window.removeEventListener('pointerup',endAnimationDrag);window.removeEventListener('pointercancel',cancelAnimationDrag);
  drag.source.classList.remove('is-dragging');drag.source.removeAttribute('aria-grabbed');$('diagram-animation-list').querySelectorAll('.drop-before,.drop-after').forEach(row=>row.classList.remove('drop-before','drop-after'));drag.ghost.remove();
  if(commit&&drag.dropIndex!==drag.originalIndex){const reordered=drag.entries.filter(entry=>entry.id!==drag.id);reordered.splice(Math.max(0,Math.min(reordered.length,drag.dropIndex)),0,drag.entries[drag.originalIndex]);persistDiagramAnimationOrder(reordered)}
}
function moveAnimationDrag(event){
  if(!animationDrag)return;event.preventDefault();const drag=animationDrag;drag.ghost.style.left=`${event.clientX-drag.offsetX}px`;drag.ghost.style.top=`${event.clientY-drag.offsetY}px`;
  const list=$('diagram-animation-list'),rect=list.getBoundingClientRect(),edge=34;if(event.clientY<rect.top+edge)list.scrollTop-=Math.max(2,(rect.top+edge-event.clientY)/3);else if(event.clientY>rect.bottom-edge)list.scrollTop+=Math.max(2,(event.clientY-(rect.bottom-edge))/3);
  updateAnimationDropPreview(event.clientY);
}
function endAnimationDrag(){finishAnimationDrag(true)}
function cancelAnimationDrag(){finishAnimationDrag(false)}
$('diagram-animation-list').addEventListener('pointerdown',event=>{
  const handle=event.target.closest('.diagram-animation-handle'),source=handle?.closest('.diagram-animation-item');if(!source||event.button!==0)return;event.preventDefault();
  const entries=diagramAnimationEntries(),rect=source.getBoundingClientRect(),ghost=source.cloneNode(true);ghost.classList.remove('drop-before','drop-after');ghost.classList.add('diagram-animation-ghost');ghost.setAttribute('aria-hidden','true');ghost.style.width=`${rect.width}px`;ghost.style.height=`${rect.height}px`;ghost.style.left=`${rect.left}px`;ghost.style.top=`${rect.top}px`;document.body.append(ghost);
  animationDrag={id:source.dataset.animationId,source,entries,originalIndex:entries.findIndex(entry=>entry.id===source.dataset.animationId),dropIndex:entries.findIndex(entry=>entry.id===source.dataset.animationId),ghost,offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top};source.classList.add('is-dragging');source.setAttribute('aria-grabbed','true');window.addEventListener('pointermove',moveAnimationDrag);window.addEventListener('pointerup',endAnimationDrag);window.addEventListener('pointercancel',cancelAnimationDrag);
});
function render(){
 if(activeInlineMindMapCleanup&&activeInlineMindMapState)activeInlineMindMapCleanup(false);
 diagramCanvasWidth=Math.max(1200,...items.map(item=>(Number(item?.x)||0)+(item?widthOf(item):0)));board.style.width=diagramCanvasWidth+'px';
 syncDiagramControls();
 const slideDark=darkMode();
 board.replaceChildren();board.classList.toggle('diagram-theme-light',!slideDark);board.classList.toggle('diagram-theme-dark',slideDark);board.classList.toggle('paper-textured',$('paper-texture').checked);$('paper-color').disabled=$('paper-texture').checked;board.classList.toggle('grid-visible',$('grid-visible').checked);board.classList.toggle('page-outline-off',!$('page-outline').checked);board.style.setProperty('--paper-color',themedPaperColor($('paper-color').value));board.style.setProperty('--grid-step',`${Number($('grid-size').value)||20}px`);
 syncDiagramThemeToggle();
const scene=diagramScene();boardHeight=Math.ceil(Math.max(675,manualSlideCount*675,...scene.map(i=>(original?i.oy:i.y)+itemHeight(i)))/675)*675;board.style.height=boardHeight+'px';applyZoom();for(let n=0;n<boardHeight/675;n++){const frame=document.createElement('div');frame.className='slide-frame';frame.style.top=`${n*675}px`;const label=document.createElement('button');label.type='button';label.className='slide-frame-menu-trigger';label.dataset.slideMenuIndex=String(n);label.setAttribute('aria-label',`Opções do slide ${n+1}`);label.title='Adicionar, duplicar ou excluir slide';label.textContent=`Slide ${n+1} · 16:9　⋯`;label.addEventListener('pointerdown',event=>event.stopPropagation());label.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();openSlideMenu(label)});frame.append(label);board.append(frame);}if(!scene.length){const empty=document.createElement('div');empty.className='empty-state';empty.innerHTML='<button type="button" class="diagram-empty-passage">Abrir seletor de passagem</button>';empty.style.pointerEvents='auto';board.append(empty);}
 const wordNodes=new Map();
 for(const item of scene){
  if(original && item.kind !== 'word') continue;
  if(isDiagramObject(item)){
    board.append(renderDiagramObject(item));
    continue;
  }
  const el=document.createElement('div'); el.className=`item ${item.kind==='note'?'note':''} ${selected.has(item.id)&&!original?'selected':''} ${divisions.has(item.id)&&!original?'division-start':''}`;
  const reverse=!original&&item.reverse?.visible?item.reverse:null;
  el.textContent=reverse?.placement==='replace'?reverse.text:item.text; el.style.left=(original?item.ox:item.x)+'px'; el.style.top=(original?item.oy:item.y)+'px';
  el.style.color=themedTextColor(original?'#202b38':item.color); el.style.fontWeight=!original&&item.bold?'bold':'normal';
  if (item.kind === 'note') {
    const {shape, size, background, border} = item.box || {};el.style.width=(item.width||240)+'px';if(item.height)el.style.minHeight=item.height+'px';if(item.highlight)el.style.setProperty('--diagram-note-background',item.highlight);
    el.dataset.noteShape = shape || diagramNoteDefaults.shape;
    el.style.fontSize = (size || diagramNoteDefaults.size) + 'px';
    if (background||item.highlight) el.style.setProperty('--diagram-note-background', item.highlight||background);
    if (border) el.style.setProperty('--diagram-note-border', border);
    if (background || (item.color && item.color !== diagramNoteDefaults.color)) {
      el.style.setProperty('--diagram-note-text', item.color || diagramNoteDefaults.color);
    }
  }
  if(!original&&item.labelHighlight)paintPreset(el,item.labelHighlight);
  if(!original&&item.underlineColor)el.style.textDecorationColor=item.underlineColor;
  el.style.fontStyle=!original&&item.italic?'italic':'normal';if(!original&&item.underline&&item.kind!=='word'){el.style.textDecorationLine='underline';el.style.textDecorationStyle=item.underline;el.style.textUnderlineOffset='3px';}
  if(item.kind==='word')wordNodes.set(item.id,el);
  if(reverse?.placement==='replace')el.style.backgroundColor=darkMode()?themedHighlight(reverse.color):reverse.color;
  el.dataset.itemId=item.id;el.addEventListener('pointerdown',e=>{if(el.isContentEditable)return;startDrag(e,items.find(i=>i.id===item.id))});if(item.kind==='note'&&!original){el.addEventListener('dblclick',event=>{event.preventDefault();event.stopPropagation();beginInlineNoteEdit(el,item)});el.setAttribute('aria-label','Nota. Clique duas vezes para editar o texto; clique com o bot\u00e3o direito para editar propriedades.');}board.append(el);if(item.kind==='note'&&!original&&selected.has(item.id)&&selected.size===1){const handle=document.createElement('button');handle.type='button';handle.className='note-resize-handle';handle.setAttribute('aria-label','Redimensionar nota');handle.onpointerdown=event=>{event.preventDefault();event.stopPropagation();const target=items.find(value=>value.id===item.id);const x=event.clientX,y=event.clientY,width=el.offsetWidth,height=el.offsetHeight;let done=false;const finishNote=()=>{if(done)return;done=true;window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',finishNote,true);window.removeEventListener('pointercancel',finishNote,true);window.removeEventListener('mouseup',finishNote,true);window.removeEventListener('blur',finishNote);changed('Nota redimensionada.')};const move=next=>{if(done)return;if(next.pointerType==='mouse'&&next.buttons===0){finishNote();return;}target.width=Math.max(100,width+(next.clientX-x)/scale);target.height=Math.max(50,height+(next.clientY-y)/scale);el.style.width=target.width+'px';el.style.minHeight=target.height+'px'};window.addEventListener('pointermove',move,true);window.addEventListener('pointerup',finishNote,true);window.addEventListener('pointercancel',finishNote,true);window.addEventListener('mouseup',finishNote,true);window.addEventListener('blur',finishNote)};el.append(handle)}
  if(reverse&&reverse.placement!=='replace'){const label=document.createElement('div');label.className='reverse-label';label.dataset.animationId=`reverse-${item.id}`;label.textContent=reverse.text;label.style.left=item.x+'px';label.style.top=(item.y+(reverse.placement==='above'?-32:37))+'px';label.style.backgroundColor=reverse.color;board.append(label);}
 }
 if(!original)renderWordDecorations(scene,wordNodes);
 diagramNoteHeights.clear();
 for (const el of board.querySelectorAll('.item.note')) diagramNoteHeights.set(el.dataset.itemId, el.offsetHeight);
 for (const item of scene) if (item.kind === 'note' && !original) item.connectorHeight = diagramNoteHeights.get(item.id);
 renderLines(scene);
 renderConnectionOverlay();
 renderDiagramAnimationPane();
}
function changed(message='Alterações salvas neste navegador'){persist();render();report(message);}
let activeSlideIndex=0;
function showSlide(index){diagramView.mode='custom';diagramView.zoom=scale;diagramView.x=diagramViewport.scrollLeft/scale;diagramView.y=index*diagramPageHeight;syncDiagramViewport();diagramViewport.scrollTo({left:diagramView.x*scale,top:diagramView.y*scale,behavior:'smooth'});saveDiagramView();board.focus({preventScroll:true})}
function shiftSlidesAfter(index,delta){const start=(index+1)*diagramPageHeight;for(const item of items){if(item.y>=start-1)item.y+=delta;if(Number.isFinite(item.oy)&&item.oy>=start-1)item.oy+=delta}}
function addDiagramSlide(afterIndex=activeSlideIndex){const count=Math.max(manualSlideCount,Math.ceil(boardHeight/diagramPageHeight));if(original||count>=1000)return;const index=Math.max(0,Math.min(count-1,afterIndex));shiftSlidesAfter(index,diagramPageHeight);manualSlideCount=count+1;selected.clear();selectedConnectionIndex=-1;activeSlideIndex=index+1;changed(`Slide ${activeSlideIndex+1} adicionado.`);showSlide(activeSlideIndex)}
function duplicateDiagramSlide(index=activeSlideIndex){const count=Math.max(manualSlideCount,Math.ceil(boardHeight/diagramPageHeight));if(original||count>=1000)return;index=Math.max(0,Math.min(count-1,index));const top=index*diagramPageHeight,bottom=top+diagramPageHeight,source=items.filter(item=>item.y>=top&&item.y<bottom),idMap=new Map(source.map(item=>[item.id,id()])),mapIds=new Map(source.filter(item=>item.mindMapId).map(item=>[item.mindMapId,id()]));shiftSlidesAfter(index,diagramPageHeight);const copies=source.map(item=>{const copy=JSON.parse(JSON.stringify(item));copy.id=idMap.get(item.id);copy.y+=diagramPageHeight;if(Number.isFinite(copy.oy))copy.oy+=diagramPageHeight;if(copy.anchorId)copy.anchorId=idMap.get(copy.anchorId)||copy.anchorId;if(copy.mindMapId){copy.mindMapId=mapIds.get(copy.mindMapId);if(copy.mindMapParentId&&idMap.has(copy.mindMapParentId))copy.mindMapParentId=idMap.get(copy.mindMapParentId);else if(copy.mindMapParentId){copy.mindMapParentId=null;copy.mindMapRoot=true}}return copy});const copiedIds=new Set(idMap.values());for(const connection of connections.filter(value=>idMap.has(value.from)&&idMap.has(value.to)))connections.push({...connection,from:idMap.get(connection.from),to:idMap.get(connection.to)});items.push(...copies);selected=copiedIds;selectedConnectionIndex=-1;activeSlideIndex=index+1;manualSlideCount=count+1;changed(`Slide ${activeSlideIndex+1} duplicado.`);showSlide(activeSlideIndex)}
function deleteDiagramSlide(index=activeSlideIndex){
  const count=Math.max(manualSlideCount,Math.ceil(boardHeight/diagramPageHeight));
  if(original||count<=1)return report('O diagrama precisa manter pelo menos um slide.');
  index=Math.max(0,Math.min(count-1,index));
  const top=index*diagramPageHeight,bottom=top+diagramPageHeight,scene=diagramScene(),sceneById=new Map(scene.map(item=>[item.id,item])),removed=new Set(items.filter(item=>{const displayed=sceneById.get(item.id);return displayed&&displayed.y>=top&&displayed.y<bottom}).map(item=>item.id));
  items=items.filter(item=>!removed.has(item.id));
  connections=connections.filter(connection=>!removed.has(connection.from)&&!removed.has(connection.to));
  divisions=new Set([...divisions].filter(id=>!removed.has(id)));
  for(const item of items){const displayed=sceneById.get(item.id);if(displayed?.y>=bottom)item.y=displayed.y-diagramPageHeight;else if(item.y>=bottom)item.y-=diagramPageHeight;if(Number.isFinite(item.oy)&&item.oy>=bottom)item.oy-=diagramPageHeight}
  manualSlideCount=Math.max(1,count-1);selected.clear();selectedConnectionIndex=-1;activeSlideIndex=Math.max(0,Math.min(index,manualSlideCount-1));
  changed(`Slide ${index+1} exclu\u00eddo.`);showSlide(activeSlideIndex);
}
function openSlideMenu(trigger){
  activeSlideIndex=Number(trigger.dataset.slideMenuIndex)||0;
  let menu=trigger.parentElement.querySelector('.diagram-slide-menu');
  if(!menu){menu=document.createElement('div');menu.className='diagram-slide-menu';menu.setAttribute('role','menu');menu.innerHTML='<button type="button" role="menuitem" data-slide-action="add">Adicionar slide depois</button><button type="button" role="menuitem" data-slide-action="duplicate">Duplicar slide</button><button type="button" role="menuitem" data-slide-action="delete" class="diagram-slide-delete">Excluir slide</button>';trigger.parentElement.append(menu)}
  menu.hidden=false;menu.setAttribute('aria-label',`Ações do slide ${activeSlideIndex+1}`);
  const actions=menu.querySelectorAll('[data-slide-action]');actions.forEach(action=>action.disabled=original);
  menu.querySelector('[data-slide-action="delete"]').disabled=original||Math.max(manualSlideCount,Math.ceil(boardHeight/diagramPageHeight))<=1;
  if(original){menu.title='Volte ao quadro para editar os slides.';trigger.focus()}else{menu.removeAttribute('title');menu.querySelector('[data-slide-action="add"]').focus()}
}board.addEventListener('click',event=>{const trigger=event.target.closest('.slide-frame-menu-trigger');if(trigger){event.preventDefault();event.stopPropagation();openSlideMenu(trigger);return}const action=event.target.closest('[data-slide-action]');if(action){event.preventDefault();event.stopPropagation();const menu=action.closest('.diagram-slide-menu');menu.hidden=true;if(action.dataset.slideAction==='add')addDiagramSlide(activeSlideIndex);else if(action.dataset.slideAction==='duplicate')duplicateDiagramSlide(activeSlideIndex);else if(action.dataset.slideAction==='delete')deleteDiagramSlide(activeSlideIndex);return}if(!event.target.closest('.diagram-slide-menu'))board.querySelectorAll('.diagram-slide-menu:not([hidden])').forEach(menu=>menu.hidden=true)});
board.addEventListener('keydown',event=>{if(event.key==='Escape')board.querySelectorAll('.diagram-slide-menu:not([hidden])').forEach(menu=>menu.hidden=true)});const diagramViewport = $('viewport');
let suppressDiagramContextMenuUntil=0;
$('production-workspace').parentElement.append($('diagram-animation-pane'));
const diagramViewKey = 'canvas-biblico-diagram-viewport-v1';
const diagramView = {mode:'width', zoom:1, x:0, y:0};
let diagramAutoFitWidthPending = true;
try {
  const saved = JSON.parse(localStorage.getItem(diagramViewKey) || 'null');
  if (Number.isFinite(saved?.zoom) && saved.zoom>=0) diagramView.zoom=saved.zoom;
} catch {}
let restoredScroll = null;

function applyZoom() {
  board.style.transform=`scale(${scale})`;
  const sizer=$('board-sizer');
  sizer.style.width=diagramCanvasWidth*scale+'px';
  sizer.style.height=boardHeight*scale+'px';
  const output=$('diagram-zoom-value');
  output.value=Math.round(scale*100)+'%';
}
function diagramVisible() {
  return diagramViewport.clientWidth>0 && !document.body.classList.contains('sermon-library-open');
}
function saveDiagramView() {
  try { localStorage.setItem(diagramViewKey,JSON.stringify(diagramView)); } catch {}
}
function rememberDiagramScroll() {
  diagramView.x=diagramViewport.scrollLeft/scale;
  diagramView.y=diagramViewport.scrollTop/scale;
  saveDiagramView();
}
function syncDiagramViewport() {
  if (!diagramVisible()) return;
  if (diagramAutoFitWidthPending) {
    diagramView.mode='width';
    diagramView.x=0;
    diagramView.y=0;
    diagramAutoFitWidthPending=false;
  }
  const css=getComputedStyle(diagramViewport);
  const width=diagramViewport.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
  const height=diagramViewport.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom);
  if (diagramView.mode==='custom') scale=Math.max(.1,diagramView.zoom);
  else if (diagramView.mode==='height') scale=Math.max(.05,height/diagramPageHeight);
  else if (diagramView.mode==='fit') scale=Math.max(.05,Math.min(width/diagramCanvasWidth,height/boardHeight));
  else scale=Math.max(.05,width/diagramCanvasWidth);
  applyZoom();
  diagramViewport.scrollLeft=diagramView.x*scale;
  diagramViewport.scrollTop=diagramView.y*scale;
  restoredScroll=[diagramViewport.scrollLeft,diagramViewport.scrollTop];
}
function setDiagramZoomMode(mode) {
  diagramView.mode=mode;
  syncDiagramViewport();
  saveDiagramView();
}
function zoomBy(factor) {
  diagramView.zoom=Math.max(.1,Math.min(Math.max(2,scale),scale*factor));
  setDiagramZoomMode('custom');
}
diagramViewport.addEventListener('scroll',()=>{
  if(!diagramVisible())return;
  if(restoredScroll?.[0]===diagramViewport.scrollLeft&&restoredScroll?.[1]===diagramViewport.scrollTop)return;
  restoredScroll=null;
  rememberDiagramScroll();
},{passive:true});
let diagramPan=null;
diagramViewport.addEventListener('pointerdown',event=>{
  if(event.button!==1&&event.button!==2)return;
  event.preventDefault();
  diagramPan={pointerId:event.pointerId,x:event.clientX,y:event.clientY,scrollLeft:diagramViewport.scrollLeft,scrollTop:diagramViewport.scrollTop};
  diagramViewport.classList.add('is-panning');
  try{diagramViewport.setPointerCapture(event.pointerId)}catch{}
});
window.addEventListener('pointermove',event=>{
  if(!diagramPan||event.pointerId!==diagramPan.pointerId)return;
  event.preventDefault();
  diagramViewport.scrollLeft=diagramPan.scrollLeft-(event.clientX-diagramPan.x);
  diagramViewport.scrollTop=diagramPan.scrollTop-(event.clientY-diagramPan.y);
},{passive:false});
const endDiagramPan=event=>{
  if(!diagramPan||event.pointerId!==diagramPan.pointerId)return;
  try{if(diagramViewport.hasPointerCapture(event.pointerId))diagramViewport.releasePointerCapture(event.pointerId)}catch{}
  diagramPan=null;diagramViewport.classList.remove('is-panning');rememberDiagramScroll();
};
window.addEventListener('pointerup',endDiagramPan);
window.addEventListener('pointercancel',endDiagramPan);
diagramViewport.addEventListener('contextmenu',event=>event.preventDefault());
function startDrag(e,item){
 const duplicateDrag=e.button===2;
 if(original||(!duplicateDrag&&e.button!==0))return;
 e.preventDefault();e.stopPropagation();
 if(duplicateDrag&&(connectionMode||diagramAnnotationTool))return;
 if (diagramAnnotationTool) {
   chooseAnnotationTarget(item);
   return;
 }
 if(connectionMode){const scene=diagramScene(),displayItem=scene.find(entry=>entry.id===item.id);if(!displayItem||displayItem.kind!=='word')return;const point=boardPoint(e.clientX,e.clientY),anchor=closestWordAnchor(displayItem,point.x,point.y);if(!connectionDraft){selectedConnectionIndex=-1;connectionDraft={from:item.id,fromAnchor:anchor,pointer:point,hoverItemId:null};connectionHoverId=null;selected.clear();render();$('connection-instruction').textContent='Agora clique em outra palavra. Mova o ponteiro para posicionar a seta \u00b7 Esc cancela.';return;}if(connectionDraft.from===item.id){report('Escolha uma palavra diferente para concluir a conex\u00e3o.');return;}connections.push({from:connectionDraft.from,to:item.id,style:connectionStyle,fromAnchor:connectionDraft.fromAnchor,toAnchor:anchor});connectionDraft=null;connectionHoverId=null;changed('Conex\u00e3o criada. Escolha outra palavra para continuar ou pressione Esc.');$('connection-instruction').textContent='Conex\u00e3o criada. Clique na pr\u00f3xima palavra de origem ou pressione Esc para sair.';return;}
 selectedConnectionIndex=-1;
 if(!duplicateDrag&&isDiagramObject(item)&&item.kind!=='mindmap'&&!e.shiftKey&&lastTap?.id===item.id&&Date.now()-lastTap.time<500&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<6){
   board.focus({preventScroll:true});
   lastTap=null;
   openDiagramObjectEditor(item);
   return;
 }
 const now=Date.now();if(!duplicateDrag&&item.reverse&&lastTap?.id===item.id&&now-lastTap.time<500&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<6){board.focus({preventScroll:true});lastTap=null;selected=new Set([item.id]);item.reverse.visible=!item.reverse.visible;changed(item.reverse.visible?'Verso aberto.':'Verso fechado.');return;}
 const selectionBefore=new Set(selected);
 let duplicate=null,duplicateConnections=[];
 if(duplicateDrag){
   duplicate=JSON.parse(JSON.stringify(item));duplicate.id=id();
   if(duplicate.mindMapId)for(const key of Object.keys(duplicate))if(key.startsWith('mindMap'))delete duplicate[key];
   if(duplicate.kind==='note'){const displayed=diagramScene().find(entry=>entry.id===item.id);if(item.anchorId&&displayed){duplicate.x=displayed.x;duplicate.y=displayed.y;}delete duplicate.anchorId;delete duplicate.offsetX;delete duplicate.offsetY;}
   duplicateConnections=connections.filter(connection=>connection.from===item.id||connection.to===item.id).map(connection=>({...connection,from:connection.from===item.id?duplicate.id:connection.from,to:connection.to===item.id?duplicate.id:connection.to}));
   items.push(duplicate);connections.push(...duplicateConnections);selected=new Set([duplicate.id]);lastTap=null;lastMindMapTap=null;
 }else if(e.shiftKey){if(selected.has(item.id))selected.delete(item.id);else selected.add(item.id);}else if(!selected.has(item.id)){selected=new Set([item.id]);}
 const selectionChanged=selectionBefore.size!==selected.size||[...selected].some(value=>!selectionBefore.has(value));
 const isMindMapTap=!duplicateDrag&&item.kind==='mindmap'&&!e.shiftKey;
 const mindMapStartHost=isMindMapTap?board.querySelector(`.diagram-mind-map-object[data-item-id="${item.id}"]`):null;
 const mindMapStartRegion=mindMapStartHost?mindMapHitRegion(mindMapStartHost,item,e.clientX,e.clientY,true):null;
 const mindMapDragSource=mindMapStartRegion&&['topicTitle','childTitle','leafText'].includes(mindMapStartRegion.field)?mindMapNodeFromRegion(mindMapStartRegion):null;
 board.focus({preventScroll:true});
 if(selected.size===1&&item.kind==='word'){const r=item.reverse;$('reverse-text').value=r?.text||'';$('reverse-placement').value=r?.placement||'replace';$('reverse-color').value=r?.color&&r.color!=='transparent'?r.color:'#fff3bf';$('reverse-transparent').checked=r?.color==='transparent';}
 const before = new Map(items.map(i=>[i.id,{...i}]));
 const displayedBefore = new Map(diagramScene().map(i=>[i.id,i]));
 const positions = items.filter(i=>selected.has(i.id)).map(i=>({
   item:i,x:i.x,y:i.y,offsetX:i.offsetX,offsetY:i.offsetY
 }));
 const start = boardPoint(e.clientX,e.clientY);
 let didMove=false;
 let nodeDragActive=false;
 let nodeDropInfo=null;
 let nodeGhost=null,nodeBadge=null,nodeOverlay=null,nodeLine=null;
 const cleanupNodeDrag=()=>{
   window.removeEventListener('keydown',onNodeDragKey);
   nodeGhost?.remove();nodeGhost=null;
   nodeBadge?.remove();nodeBadge=null;
   nodeOverlay?.remove();nodeOverlay=null;
   nodeLine?.remove();nodeLine=null;
   activeMindMapDrag=null;
   document.body.classList.remove('is-dragging-mind-node');
 };
 const onNodeDragKey=event=>{
   if(event.key==='Escape'&&nodeDragActive){
     event.preventDefault();event.stopPropagation();
     nodeDropInfo=null;nodeDragActive=false;
     window.removeEventListener('pointermove',move);
     window.removeEventListener('pointerup',onUp);
     window.removeEventListener('pointercancel',cancel);
     cleanupNodeDrag();
     render();
   }
 };
 if(!isMindMapTap||selectionChanged)render();
 let lockedAxis=null;
 const moveSelection = event => {
   const point=boardPoint(event.clientX,event.clientY);
   const delta={x:point.x-start.x,y:point.y-start.y};
   if(event.shiftKey){if(!lockedAxis&&Math.hypot(delta.x,delta.y)>=3)lockedAxis=Math.abs(delta.x)>=Math.abs(delta.y)?'horizontal':'vertical';if(lockedAxis==='horizontal')delta.y=0;else if(lockedAxis==='vertical')delta.x=0;}else lockedAxis=null;
   for(const p of positions){
     if(p.item.kind==='note'&&p.item.anchorId&&Number.isFinite(p.offsetX)&&Number.isFinite(p.offsetY)){
       p.item.offsetX=p.offsetX+delta.x;
       p.item.offsetY=p.offsetY+delta.y;
     }else if(isDiagramObject(p.item)){
       Object.assign(p.item,diagramObjectPosition(p.x+delta.x,p.y+delta.y,p.item));
     }else{
       p.item.x=Math.max(0,Math.min(1180,p.x+delta.x));
       p.item.y=Math.max(0,p.y+delta.y);
     }
   }
   return delta;
 };
 const move=event=>{
   const dist=Math.hypot(event.clientX-e.clientX,event.clientY-e.clientY);
   if(isMindMapTap&&dist<6)return;
   if(isMindMapTap&&mindMapDragSource){
     if(!nodeDragActive){
       nodeDragActive=true;
       activeMindMapDrag={itemId:item.id,source:mindMapDragSource};
       document.body.classList.add('is-dragging-mind-node');
       window.addEventListener('keydown',onNodeDragKey,true);
       nodeGhost=document.createElement('div');
       nodeGhost.className='diagram-mindmap-drag-ghost';
       nodeGhost.textContent=mindMapShortLabel(mindMapNodeLabel(item.map,mindMapDragSource),28)||'Tópico';
       nodeBadge=document.createElement('div');
       nodeBadge.className='diagram-mindmap-drag-badge';
       document.body.append(nodeGhost,nodeBadge);
     }
     didMove=true;
     nodeGhost.style.left=`${event.clientX+14}px`;
     nodeGhost.style.top=`${event.clientY+12}px`;
     const host=board.querySelector(`.diagram-mind-map-object[data-item-id="${item.id}"]`);
     nodeDropInfo=host?mindMapDropHitTest(host,item,event.clientX,event.clientY,mindMapDragSource):null;
     if(host&&nodeDropInfo){
       if(!nodeOverlay||!nodeOverlay.isConnected){nodeOverlay=document.createElement('div');nodeOverlay.className='diagram-mindmap-drop-target';host.append(nodeOverlay);}
       if(!nodeLine||!nodeLine.isConnected){nodeLine=document.createElement('div');nodeLine.className='diagram-mindmap-drop-line';host.append(nodeLine);}
       const c=positionMindMapRegionBox(nodeOverlay,item,nodeDropInfo.region,2);
       nodeOverlay.style.borderRadius=Math.max(4,(nodeDropInfo.region.rx||6)*c.scale)+'px';
       nodeOverlay.classList.toggle('is-warning',!nodeDropInfo.plan.valid);
       nodeOverlay.classList.toggle('is-inside',nodeDropInfo.mode==='inside');
       nodeOverlay.hidden=false;
       if(nodeDropInfo.mode==='before'||nodeDropInfo.mode==='after'){
         nodeLine.hidden=false;
         nodeLine.style.left=`${c.left+nodeDropInfo.region.x*c.scale}px`;
         nodeLine.style.width=`${Math.max(24,nodeDropInfo.region.w*c.scale)}px`;
         const lineY=nodeDropInfo.mode==='before'?c.top+nodeDropInfo.region.y*c.scale-2:c.top+(nodeDropInfo.region.y+nodeDropInfo.region.h)*c.scale+1;
         nodeLine.style.top=`${lineY}px`;
         nodeLine.classList.toggle('is-warning',!nodeDropInfo.plan.valid);
       }else nodeLine.hidden=true;
       nodeBadge.textContent=nodeDropInfo.plan.label;
       nodeBadge.classList.toggle('is-warning',!nodeDropInfo.plan.valid);
       nodeBadge.hidden=false;
       nodeBadge.style.left=`${event.clientX+14}px`;
       nodeBadge.style.top=`${event.clientY+42}px`;
     }else{
       if(nodeOverlay)nodeOverlay.hidden=true;
       if(nodeLine)nodeLine.hidden=true;
       nodeBadge.textContent='Solte em um tópico, subtópico ou centro · Esc cancela';
       nodeBadge.classList.remove('is-warning');
       nodeBadge.hidden=false;
       nodeBadge.style.left=`${event.clientX+14}px`;
       nodeBadge.style.top=`${event.clientY+42}px`;
     }
     return;
   }
   didMove=true;
   if(duplicateDrag&&dist>3)suppressDiagramContextMenuUntil=Date.now()+750;
   moveSelection(event);render();
 };
 const up=event=>{
   window.removeEventListener('pointermove',move);
   const distance=Math.hypot(event.clientX-e.clientX,event.clientY-e.clientY);
   lastTap=!duplicateDrag&&distance<3?{id:item.id,time:Date.now(),x:event.clientX,y:event.clientY}:null;
   if(nodeDragActive){
     const drop=nodeDropInfo;
     cleanupNodeDrag();
     if(drop?.plan?.valid){
       const nextMap=normalizeMindMap(item.map);
       const res=mindMapMoveNode(nextMap,mindMapDragSource,drop.node,drop.mode);
       if(res.ok){
         item.map=normalizeMindMap(nextMap);
         item.text=item.map.centerTitle;
         changed(res.message);
         return;
       }
       report(res.message||'Não foi possível mover o item.');
     }else if(drop?.plan?.warning){
       report(drop.plan.label);
     }
     render();
     return;
   }
   if(isMindMapTap&&!didMove&&distance<6){
     const host=board.querySelector(`.diagram-mind-map-object[data-item-id="${item.id}"]`);
     const region=host?mindMapHitRegion(host,item,event.clientX,event.clientY,false):null;
     if(host&&region){
       selected=new Set([item.id]);
       beginInlineMindMapEdit(host,item,region);
       return;
     }
     if(selectionChanged){persist();render();}
     else syncDiagramControls();
     return;
   }
   if(isMindMapTap)lastMindMapTap=null;
   if(distance>3){
     const delta=moveSelection(event);
     if(!duplicateDrag&&$('reflow').checked&&!event.altKey){
       reflowAfterDrag(items,before,positions.map(p=>p.item.id),{
         indentStep:Math.max(8,Math.min(300,Number($('indent-step').value)||48)),
         lineStep:Math.max(32,Math.min(300,Number($('line-step').value)||48)),
         displayedBefore,delta
       },widthOf);
     }
     if(!duplicateDrag){const blocks=new Set(positions.map(p=>p.item.blockId).filter(Boolean));fitRowsToSlides(items.filter(i=>blocks.has(i.blockId)),false,divisions);}
   }else if(duplicateDrag){
     items=items.filter(entry=>entry.id!==duplicate.id);connections=connections.filter(connection=>!duplicateConnections.includes(connection));selected=selectionBefore;
   }
   persist();
   render();
   if(duplicateDrag&&distance>3){suppressDiagramContextMenuUntil=Date.now()+750;report('Elemento duplicado.');}
 };
 const cancel=()=>{
   window.removeEventListener('pointermove',move);
   window.removeEventListener('pointerup',onUp);
   window.removeEventListener('keydown',onNodeDragKey,true);
   if(nodeDragActive){cleanupNodeDrag();render();}
 };
 const onUp=event=>{
   window.removeEventListener('pointermove',move);
   window.removeEventListener('pointercancel',cancel);
   up(event);
 };
 window.addEventListener('pointermove',move);
 window.addEventListener('pointerup',onUp,{once:true});
 window.addEventListener('pointercancel',cancel,{once:true});
}
function mutate(fn){if(original){report('Volte ao quadro editável para fazer alterações.');return;}if(!selected.size){report('Selecione pelo menos um elemento.');return;}items.filter(i=>selected.has(i.id)).forEach(fn);changed();}
function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function exportDiagramToPptx() {
  if (!items.length) return report('Adicione conte?do ao diagrama antes de exportar.');
  report('Gerando PowerPoint do diagrama...');
  try {
    const prepared = items.map(item => ({
      ...item,
      connectorHeight:diagramNoteHeights.get(item.id),
      ...(item.reverse ? {reverse:{...item.reverse,visible:false}} : {})
    }));
    const scene=applySlideBreaks(layoutReverses(prepared,widthOf),divisions);
    const result=await createDiagramPowerPoint(scene,items,connections,{
      widthOf,textColor:themedTextColor,highlightColor:themedHighlight,noteStyle:diagramNoteSlideStyle,
      background:await diagramSlideBackground(),
      paperColor:themedPaperColor($('paper-color').value),
      guides:$('guides').checked,
      indentStep:Math.max(8,Number($('indent-step').value)||48),
      connectionsVisible:$('connections-visible').checked,
      connectionPoints:$('connection-points').checked
    });
    download('canvas-biblico-diagrama.pptx',result,'application/vnd.openxmlformats-officedocument.presentationml.presentation');
    report('PowerPoint exportado: texto original e quadro organizado.');
  } catch(error) {
    console.error(error);
    report(error.message === 'Não foi possível carregar a textura de papel.'
      ? error.message : 'Não foi possível exportar o diagrama para PowerPoint.');
  }
}
function addTextToBoard(text,successMessage='Texto adicionado.'){if(original)return report('Volte ao quadro edit\u00e1vel para adicionar texto.');text=String(text||'').trim();if(!text)return report('Texto vazio.');const ctx=document.createElement('canvas').getContext('2d');ctx.font='28px Arial';let x=45,y=items.length?Math.max(...items.map(i=>i.y))+55:45;const originY=y,blockId=id();let order=0,lineIndex=0;for(const line of text.split(/\r?\n/)){let first=true;for(const token of line.trim().split(/\s+/).filter(Boolean)){const verseNumber=token.match(/^\uE000((?:\d+:)?\d+)\uE001$/),word=verseNumber?verseNumber[1]:token,width=ctx.measureText(word).width;let auto=false;if(x+width>1045){x=45;y+=48;auto=true;}const manual=first&&lineIndex>0;items.push({id:id(),kind:'word',text:word,x,y,ox:x,oy:y,color:verseNumber?'#b77935':'#202b38',verseNumber:!!verseNumber,highlight:null,bold:false,blockId,order:order++,originX:45,originY,flowWidth:1000,originalBreakBefore:manual,breakBefore:manual?1:0,breakKind:manual?'manual':auto?'auto':'none'});first=false;x+=width+10;}x=45;y+=48;lineIndex++;}fitRowsToSlides(items.filter(i=>i.blockId===blockId),true);changed(successMessage);}
function selectedDiagramItem() {
  if (original || connectionMode || selected.size !== 1) return null;
  return items.find(item => selected.has(item.id)) || null;
}

function diagramNoteSlideStyle(item,ppt) {
  const {shape,size,background,border}=item.box||{};
  const dark=darkMode()&&!background;
  const color=item.color||diagramNoteDefaults.color;
  return {
    shape:shape==='rounded'?ppt.ShapeType.roundRect:ppt.ShapeType.rect,
    fontSize:(size||diagramNoteDefaults.size)*.75,
    color:(dark&&color===diagramNoteDefaults.color?'#eee8d8':color).slice(1),
    fill:{color:(item.highlight||background||(dark?'#383122':diagramNoteDefaults.background)).slice(1)},
    line:shape==='borderless'?{transparency:100}:{color:(border||(dark?'#695a38':diagramNoteDefaults.border)).slice(1),width:.6},
    margin:4
  };
}

function diagramNoteContext() {
  const item = selectedDiagramItem();
  const note = item?.kind === 'note' ? item : null;
  const anchor = note ? items.find(word => word.id === note.anchorId)
    : item?.kind === 'word' ? item : null;
  const link = note && anchor ? connections.find(connection => connection.from === anchor.id && connection.to === note.id) : null;
  return {note, anchor, link};
}

const noteLinkStyle = $('diagram-note-link');
for (const choice of document.querySelectorAll('#diagram-connect [data-connection-style]')) {
  noteLinkStyle.add(new Option(choice.getAttribute('aria-label'), choice.dataset.connectionStyle));
}
function beginInlineNoteEdit(element,note){if(original||connectionMode||diagramAnnotationTool)return;const current=items.find(item=>item.id===note.id);if(!current)return;const before=current.text;element.contentEditable='true';element.classList.add('note-inline-editing');element.setAttribute('role','textbox');element.setAttribute('aria-multiline','true');element.textContent=before;element.focus();const selection=getSelection(),range=document.createRange();range.selectNodeContents(element);selection.removeAllRanges();selection.addRange(range);let finished=false;const finish=commit=>{if(finished)return;finished=true;element.removeEventListener('keydown',onKeydown);element.removeEventListener('blur',onBlur);element.contentEditable='false';element.classList.remove('note-inline-editing');element.removeAttribute('role');element.removeAttribute('aria-multiline');const next=element.textContent.trim();if(commit&&next){current.text=next;if(next!==before)changed('Texto da nota atualizado.');else render()}else{current.text=before;render()}};const onKeydown=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();finish(false)}else if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();finish(true)}};const onBlur=()=>finish(true);element.addEventListener('keydown',onKeydown);element.addEventListener('blur',onBlur)}
function ensureDiagramNoteContextMenu(){let menu=document.querySelector('.diagram-note-context-menu');if(menu)return menu;menu=document.createElement('div');menu.className='diagram-note-context-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','A\u00e7\u00f5es da anota\u00e7\u00e3o');menu.hidden=true;menu.innerHTML='<button type=\"button\" role=\"menuitem\" data-note-properties>Editar propriedades\u2026</button>';document.body.append(menu);menu.querySelector('[data-note-properties]').onclick=()=>{const note=items.find(item=>item.id===menu.dataset.itemId&&item.kind==='note');menu.hidden=true;if(!note)return;diagramAnnotationTool=null;selected=new Set([note.id]);selectedConnectionIndex=-1;render();prepareDiagramNote();noteEditor.showModal()};document.addEventListener('pointerdown',event=>{if(!menu.hidden&&!menu.contains(event.target))menu.hidden=true});document.addEventListener('keydown',event=>{if(event.key==='Escape')menu.hidden=true});return menu}
board.addEventListener('contextmenu',event=>{if(Date.now()<suppressDiagramContextMenuUntil){event.preventDefault();event.stopPropagation();return}const noteElement=event.target.closest?.('.item.note');if(!noteElement||original)return;event.preventDefault();event.stopPropagation();const note=items.find(item=>item.id===noteElement.dataset.itemId);if(!note)return;const menu=ensureDiagramNoteContextMenu();menu.dataset.itemId=note.id;menu.hidden=false;menu.style.left=Math.max(8,Math.min(event.clientX,innerWidth-menu.offsetWidth-8))+'px';menu.style.top=Math.max(8,Math.min(event.clientY,innerHeight-menu.offsetHeight-8))+'px';menu.querySelector('button')?.focus()});

const noteEditor = $('diagram-note-editor');
$('diagram-note-shape').onchange = () => {
  $('diagram-note-border').disabled = $('diagram-note-shape').value === 'borderless';
};
function prepareDiagramNote() {
  const {note, anchor, link} = diagramNoteContext();
  const preset=pendingDiagramNotePreset;
  $('diagram-note-title').textContent = note ? 'Editar nota' : 'Nova nota';
  $('diagram-note-hint').textContent = anchor ? 'Texto da nota · “' + anchor.text + '”' : 'Texto da nota';
  $('note-text').value = note?.text || preset?.template || '';
  $('diagram-note-shape').value = preset?.shape || note?.box?.shape || diagramNoteDefaults.shape;
  $('diagram-note-size').value = preset?.size || note?.box?.size || diagramNoteDefaults.size;
  $('diagram-note-background').value = preset?.background || note?.box?.background || diagramNoteDefaults.background;
  $('diagram-note-border').value = preset?.border || note?.box?.border || diagramNoteDefaults.border;
  $('diagram-note-color').value = preset?.color || note?.color || diagramNoteDefaults.color;
  $('diagram-note-shape').onchange();
  $('diagram-note-link-field').hidden = !anchor;
  noteLinkStyle.value = link?.style || (link || (anchor && !note) ? 'arrow' : '');
  if (noteLinkStyle.selectedIndex < 0) noteLinkStyle.value = 'arrow';
  pendingDiagramNotePreset=null;
}

function beginDiagramAnnotation(tool) {
  const target=items.find(item=>selected.has(item.id)&&(tool!=='reverse'||item.kind==='word'));
  exitConnectionMode();
  diagramAnnotationTool = tool;
  if(target){chooseAnnotationTarget(target);return}
  $('diagram-annotate').hidePopover();
  selected.clear();
  selectedConnectionIndex = -1;
  render();
  board.focus({preventScroll:true});
}

function chooseAnnotationTarget(item) {
  const tool = diagramAnnotationTool;
  if (!tool || !item || (tool === 'reverse' && item.kind !== 'word')) return;
  diagramAnnotationTool = null;
  selected = new Set([item.id]);
  selectedConnectionIndex = -1;
  render();
  if (tool === 'note') prepareDiagramNote();
  $(tool === 'note' ? 'diagram-note-editor' : 'diagram-reverse-editor').showModal();
}

$('diagram-note-menu').onclick = () => beginDiagramAnnotation('note');
$('diagram-reverse-menu').onclick = () => beginDiagramAnnotation('reverse');
for (const button of document.querySelectorAll('[data-close-diagram-editor]')) {
  button.onclick = () => button.closest('dialog').close();
}
board.addEventListener('keydown', event => {
  if (!diagramAnnotationTool) return;
  const targets = items.filter(item => diagramAnnotationTool === 'note' || item.kind === 'word');
  if (!targets.length) return;
  const index = targets.findIndex(item => selected.has(item.id));
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    chooseAnnotationTarget(targets[Math.max(0,index)]);
    return;
  }
  if (!['ArrowLeft','ArrowUp','ArrowRight','ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  const step = ['ArrowLeft','ArrowUp'].includes(event.key) ? -1 : 1;
  const target = targets[Math.max(0,Math.min(targets.length-1,index+step))];
  selected = new Set([target.id]);
  render();
  board.querySelector(`[data-item-id="${CSS.escape(target.id)}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});
  report(target.text);
});

$('diagram-note-form').onsubmit = event => {
  event.preventDefault();
  if (original || connectionMode) return;
  const content = $('note-text').value.trim();
  if (!content) return report('Escreva uma anotação.');
  const {note, anchor, link} = diagramNoteContext();
  const x = anchor ? Math.min(930, anchor.x + widthOf(anchor) + 60) : 850;
  const y = anchor ? Math.max(0, anchor.y - 55) : 50;
  const entry = note || {id:id(), kind:'note', x, y, ox:x, oy:y};
  if (!note && anchor) Object.assign(entry, {anchorId:anchor.id, offsetX:x-anchor.x, offsetY:y-anchor.y});
  entry.text = content;
  entry.color = $('diagram-note-color').value;
  const background = $('diagram-note-background').value;
  const border = $('diagram-note-border').value;
  entry.box = {
    shape:$('diagram-note-shape').value,
    size:Number($('diagram-note-size').value),
    background:background === diagramNoteDefaults.background ? null : background,
    border:border === diagramNoteDefaults.border ? null : border
  };
  if (!note) items.push(entry);
  if (anchor) {
    const style = noteLinkStyle.value;
    if (style && link) link.style = style;
    else if (style) connections.push({from:anchor.id, to:entry.id, style});
    else if (link) connections.splice(connections.indexOf(link), 1);
  }
  selected = new Set([entry.id]);
  selectedConnectionIndex = -1;
  noteEditor.close();
  changed(note ? 'Nota atualizada.' : 'Nota adicionada.');
};

$('color').onchange = () => mutate(item => { item.color = $('color').value; });
$('highlight').onchange = () => mutate(item => {
  if (item.kind === 'word'||item.kind==='note') item.highlight = $('highlight').value;
});
$('apply-highlight').onclick = () => {const ids=new Set(selected);openColorPalette($('highlight'),$('apply-highlight'));$('highlight').onchange=()=>{selected=ids;mutate(item=>{item.highlight=$('highlight').value})}};
$('diagram-edit-highlight-properties').onclick=()=>{const item=selectedDiagramItem();if(!item)return;openDiagramHighlightProperties(item);$('diagram-format').hidePopover()};
for (const [control, property] of [['bold', 'bold'], ['italic', 'italic'], ['underline', 'underline']]) {
  $(control).onclick = () => {
    const apply = items.some(item => selected.has(item.id) && !item[property]);
    const value = property === 'underline' ? $('underline-style').value : true;
    mutate(item => { item[property] = apply ? value : false; });
  };
}
$('underline-style').onchange = () => {
  if (items.some(item => selected.has(item.id) && item.underline)) {
    mutate(item => { if (item.underline) item.underline = $('underline-style').value; });
  }
};
function selectedWord(){const words=items.filter(i=>selected.has(i.id)&&i.kind==='word');if(words.length!==1||selected.size!==1){report('Selecione exatamente uma palavra.');return null;}return words[0];}
$('split-toggle').onclick = () => {
  const word = selectedDiagramItem();
  if (word?.kind !== 'word') return;
  if (divisions.delete(word.id)) return changed('Divisão removida.');
  const first = items.filter(item => item.kind === 'word').sort((a,b) => a.y-b.y || a.x-b.x)[0];
  if (first?.id === word.id) return report('A primeira palavra já inicia um slide.');
  divisions.add(word.id);
  changed('Divisão criada antes da palavra selecionada.');
  const displayWord = diagramScene().find(item => item.id === word.id);
  const viewport = $('viewport');
  const boardTop = board.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
  viewport.scrollTop = boardTop + Math.floor(displayWord.y / diagramPageHeight) * diagramPageHeight * scale;
  $('diagram-annotate').hidePopover();
};
$('reverse-save').onclick=()=>{if(original)return report('Volte ao quadro editável.');const word=selectedWord(),text=$('reverse-text').value.trim();if(!word)return;if(!text)return report('Escreva o texto do verso.');word.reverse={text,placement:$('reverse-placement').value,color:$('reverse-transparent').checked?'transparent':$('reverse-color').value,visible:word.reverse?.visible||false};lastTap=null;changed('Verso salvo.');};
$('reverse-toggle').onclick=()=>{if(original)return report('Volte ao quadro editável.');const word=selectedWord();if(!word)return;if(!word.reverse)return report('Salve um verso para esta palavra primeiro.');word.reverse.visible=!word.reverse.visible;changed(word.reverse.visible?'Verso aberto.':'Verso fechado.');};
$('reverse-remove').onclick=()=>{if(original)return;const word=selectedWord();if(!word)return;delete word.reverse;diagramComplementWord=null;changed('Verso removido.');};
for (const choice of document.querySelectorAll('.connection-choice')) {
  choice.onclick = () => {
    if (original || !items.some(item => item.kind === 'word')) return;
    exitConnectionMode();
    connectionStyle = choice.dataset.connectionStyle;
    connectionMode = true;
    connectionDraft = null;
    connectionHoverId = null;
    selected.clear();
    selectedConnectionIndex = -1;
    $('connection-instruction').textContent = 'Clique na palavra de origem. Esc cancela.';
    $('diagram-connect').hidePopover();
    render();
    board.focus({preventScroll: true});
  };
}
for(const control of ['guides','indent-step','line-step','reflow','grid-visible','grid-size','page-outline','paper-color','paper-texture','diagram-theme-mode','connections-visible','connection-points'])$(control)?.addEventListener('input',()=>{persist();render();});
$('diagram-theme-toggle')?.addEventListener('click',()=>{
  const select=$('diagram-theme-mode');if(!select)return;
  const order=['auto','light','dark'];
  const next=order[(order.indexOf(diagramThemeMode())+1)%order.length];
  select.value=next;
  const label=next==='light'?'modo claro':next==='dark'?'modo escuro':'tema do app';
  changed(`Tela do diagrama: ${label}.`);
});
function updateSelectedConnection(property,value){const connection=connections[selectedConnectionIndex];if(!connection)return report('Selecione uma seta no diagrama para editar suas propriedades.');connection[property]=value;changed('Propriedades do conector atualizadas.');}
for(const [control,property] of [['connector-style','style'],['connector-color','color'],['connector-width','width'],['connector-from-anchor','fromAnchor'],['connector-to-anchor','toAnchor']])$(control).addEventListener('change',()=>updateSelectedConnection(property,property==='width'?Number($(control).value):$(control).value));
$('delete-connection').onclick=()=>{if(selectedConnectionIndex<0||!connections[selectedConnectionIndex])return report('Selecione uma seta no diagrama para removê-la.');connections.splice(selectedConnectionIndex,1);selectedConnectionIndex=-1;changed('Conector removido.');};
$('delete').onclick=()=>{if(original)return;if(selectedConnectionIndex>=0&&connections[selectedConnectionIndex]){connections.splice(selectedConnectionIndex,1);selectedConnectionIndex=-1;changed('Conector removido.');return;}if(!selected.size)return report('Selecione um elemento ou conector.');const scene=layoutReverses(items,widthOf);for(const note of items.filter(i=>i.kind==='note'&&i.anchorId&&selected.has(i.anchorId)&&!selected.has(i.id))){const displayed=scene.find(i=>i.id===note.id);if(displayed){note.x=displayed.x;note.y=displayed.y;}delete note.anchorId;delete note.offsetX;delete note.offsetY;}items=items.filter(i=>!selected.has(i.id));connections=connections.filter(c=>!selected.has(c.from)&&!selected.has(c.to));for(const id of selected)divisions.delete(id);selected.clear();changed('Seleção excluída.');};
$('delete-all-diagram').onclick=()=>{if(original||(!items.length&&!connections.length))return;if(!confirm('Deseja limpar todo o diagrama? Esta ação removerá palavras, caixas, formas, notas e conexões.'))return;items=[];connections=[];divisions.clear();selected.clear();selectedConnectionIndex=-1;changed('Diagrama limpo.');};
document.addEventListener('keydown',e=>{if(e.key!=='Delete'||!board.getClientRects().length||original||!$('production-workspace').closest('.dock-pane-focused')||document.body.classList.contains('sermon-library-open'))return;const target=e.target;if(target instanceof HTMLElement&&(target.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)))return;if(!selected.size&&!(selectedConnectionIndex>=0&&connections[selectedConnectionIndex]))return;e.preventDefault();$('delete').click();});
$('original').onclick=()=>{original=!original;selected.clear();selectedConnectionIndex=-1;exitConnectionMode();$('original').setAttribute('aria-pressed',String(original));$('original').textContent=original?'Voltar ao quadro':'Visualizar texto sem ajustes';render();};

$('fit-width').onclick=()=>setDiagramZoomMode('width');
$('fit-height').onclick=()=>setDiagramZoomMode('height');
$('underline-color').oninput=event=>mutate(item=>{item.underlineColor=event.target.value;if(!item.underline)item.underline=$('underline-style').value});
diagramViewport.addEventListener('wheel',event=>{
  if(!event.ctrlKey)return;
  event.preventDefault();
  const content=boardPoint(event.clientX,event.clientY);
  zoomBy(Math.exp(-event.deltaY*.002));
  const rect=board.getBoundingClientRect();
  diagramViewport.scrollLeft+=rect.left+content.x*scale-event.clientX;
  diagramViewport.scrollTop+=rect.top+content.y*scale-event.clientY;
  restoredScroll=null;
  rememberDiagramScroll();
},{passive:false});
board.addEventListener('pointermove',e=>{if(!connectionMode)return;const point=boardPoint(e.clientX,e.clientY),hit=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('.item'),itemId=hit?.dataset.itemId||null;if(connectionDraft){connectionDraft.pointer=point;connectionDraft.hoverItemId=itemId&&itemId!==connectionDraft.from&&items.some(i=>i.id===itemId&&i.kind==='word')?itemId:null;}else connectionHoverId=itemId&&items.some(i=>i.id===itemId&&i.kind==='word')?itemId:null;renderConnectionOverlay();});board.addEventListener('pointerdown',e=>{if(e.button!==0||e.pointerType==='touch'||e.target.closest?.('.item,.diagram-empty-passage,.slide-frame-menu-trigger,.diagram-slide-menu')||diagramAnnotationTool)return;if(connectionMode){if(connectionDraft){connectionDraft=null;connectionHoverId=null;renderConnectionOverlay();$('connection-instruction').textContent='Conex\u00e3o cancelada. Clique na palavra de origem para come\u00e7ar novamente.';}e.preventDefault();return;}e.preventDefault();selectedConnectionIndex=-1;const origin=boardPoint(e.clientX,e.clientY),additive=e.shiftKey||e.ctrlKey||e.metaKey,previous=new Set(selected),marquee=document.createElement('div');marquee.className='selection-marquee';board.append(marquee);const clampPoint=point=>({x:Math.max(0,Math.min(1200,point.x)),y:Math.max(0,Math.min(boardHeight,point.y))});let latest=origin;const move=event=>{latest=clampPoint(boardPoint(event.clientX,event.clientY));const start=clampPoint(origin),left=Math.min(start.x,latest.x),top=Math.min(start.y,latest.y);marquee.style.left=left+'px';marquee.style.top=top+'px';marquee.style.width=Math.abs(latest.x-start.x)+'px';marquee.style.height=Math.abs(latest.y-start.y)+'px';};const up=event=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);move(event);const start=clampPoint(origin),left=Math.min(start.x,latest.x),top=Math.min(start.y,latest.y),right=Math.max(start.x,latest.x),bottom=Math.max(start.y,latest.y),dragged=right-left>4||bottom-top>4;marquee.remove();if(dragged){const hits=diagramScene().filter(item=>item.x+widthOf(item)>=left&&item.x<=right&&item.y+(isDiagramObject(item)?item.height:item.kind==='note'?Math.max(60,Math.ceil(item.text.length/22)*27):35)>=top&&item.y<=bottom).map(item=>item.id);selected=additive?new Set([...previous,...hits]):new Set(hits);}else if(!additive)selected.clear();render();if(dragged)report(selected.size?`${selected.size} palavras selecionadas.`:'Nenhuma palavra selecionada.');};window.addEventListener('pointermove',move);window.addEventListener('pointerup',up,{once:true});});document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && (connectionMode || diagramAnnotationTool || diagramInsertShape || cancelObjectGesture)) {
    exitConnectionMode();
    render();
  }
});
  if($('save'))$('save').onclick=()=>download('canvas-biblico.json',JSON.stringify({format:'canvas-biblico',version:1,items,connections,divisions:[...divisions],slideCount:manualSlideCount,settings:settings(),sermon:sermonData,passages:passageTabs,scriptureNotes:passageCache},null,2),'application/json');
 if($('open'))$('open').onclick=()=>$('file').click();$('file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const data=JSON.parse(await file.text());if(data.format!=='canvas-biblico'||data.version!==1||(data.slideCount!==undefined&&(!Number.isInteger(data.slideCount)||data.slideCount<1||data.slideCount>1000))||!Array.isArray(data.items)||!data.items.every(i=>i&&typeof i.id==='string'&&(['word','note'].includes(i.kind)||validDiagramObject(i))&&typeof i.text==='string'&&['x','y','ox','oy'].every(k=>Number.isFinite(i[k]))))throw Error();if(data.connections!==undefined&&(!Array.isArray(data.connections)||!data.connections.every(c=>c&&typeof c.from==='string'&&typeof c.to==='string'&&c.from!==c.to&&data.items.some(i=>i.id===c.from&&i.kind==='word')&&data.items.some(i=>i.id===c.to&&['word','note'].includes(i.kind)))))throw Error();if(items.length&&!confirm('Abrir este projeto substituirá o quadro atual. Continuar?'))return;if(data.divisions!==undefined&&(!Array.isArray(data.divisions)||!data.divisions.every(id=>typeof id==='string'&&data.items.some(i=>i.id===id&&i.kind==='word'))))throw Error();items=data.items;repairDiagramWordBounds(items,widthOf);connections=data.connections||[];divisions=new Set(data.divisions||[]);manualSlideCount=normalizeSlideCount(data.slideCount);if(data.sermon&&typeof data.sermon==='object'){sermonData=data.sermon;localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));}if(Array.isArray(data.passages)){passageTabs=data.passages;persistPassageData();}if(data.scriptureNotes&&typeof data.scriptureNotes==='object'){passageCache=data.scriptureNotes;persistPassageData();}restoreSettings(data.settings);selected.clear();selectedConnectionIndex=-1;exitConnectionMode();original=false;$('original').setAttribute('aria-pressed','false');$('original').textContent='Texto original';changed('Projeto aberto.');}catch{report('Arquivo inválido ou incompatível.');}finally{e.target.value='';}};
$('ppt').onclick=exportDiagramToPptx;
function exitConnectionMode() {
  connectionMode = false;
  diagramAnnotationTool = null;
  connectionDraft = null;
  connectionHoverId = null;
  diagramInsertShape = null;
  cancelObjectGesture?.();
}

function closeDiagramTools() {
  exitConnectionMode();
  $('diagram-feedback').textContent = '';
  for (const panel of document.querySelectorAll('.diagram-popover:popover-open')) panel.hidePopover();
  for (const dialog of document.querySelectorAll('.diagram-editor-dialog[open]')) dialog.close();
  syncDiagramControls();
}

function syncDiagramControls() {
  const selection = original || connectionMode || diagramInsertShape ? [] : items.filter(item => selected.has(item.id));
  const selectedWords = selection.filter(item => item.kind === 'word');
  const word = selection.length === 1 ? selectedWords[0] : null;
  const connector = !original && !connectionMode ? connections[selectedConnectionIndex] : null;
  const hasWords = items.some(item => item.kind === 'word');

  $('diagram-select-mode').setAttribute('aria-pressed', String(!connectionMode&&!diagramInsertShape));
  $('diagram-insert-menu').disabled = original;
  $('diagram-insert-menu').setAttribute('aria-pressed', String(!!diagramInsertShape));
  board.classList.toggle('diagram-insert-mode',!!diagramInsertShape);
  $('diagram-edit-object').hidden = selection.length!==1 || !isDiagramObject(selection[0]) || selection[0].kind==='mindmap';
  $('diagram-mindmap-edit').hidden=selection.length!==1||selection[0].kind!=='mindmap';
  syncMindMapSelectionFooter();
  $('diagram-connect-menu').classList.toggle('is-connecting', connectionMode);
  $('connection-instruction').hidden = !connectionMode;
  $('diagram-selection-state').hidden = connectionMode;
  board.classList.toggle('annotation-mode', !!diagramAnnotationTool);
  $('diagram-selection-state').textContent = diagramInsertShape ? `${diagramShapes[diagramInsertShape].label} · Clique ou arraste no quadro · Esc cancela`
    : diagramAnnotationTool === 'note' ? 'Selecione uma palavra ou uma nota · Esc cancela'
    : diagramAnnotationTool === 'reverse' ? 'Selecione uma palavra para o texto complementar · Esc cancela'
    : original ? 'Texto original · somente leitura'
    : connector ? 'Conector selecionado'
    : selection.length ? (selection.length === 1 ? '1 elemento selecionado' : selection.length + ' elementos selecionados')
    : items.length ? 'Clique para selecionar · Shift + clique para ampliar a seleção'
    : 'Adicione um trecho pela aba Bíblia ou use Inserir';

  $('delete').disabled = !selection.length && !connector;
  $('delete-all-diagram').disabled = original || (!items.length && !connections.length);
  $('diagram-format-controls').disabled = !selection.length;
  $('diagram-note-menu').disabled = original || !items.length;
  $('diagram-reverse-menu').disabled = original || !hasWords;
  $('diagram-reverse-controls').disabled = !word;
  $('reverse-toggle').disabled = !word?.reverse;
  $('reverse-remove').disabled = !word?.reverse;
  const hasSplit = !!word && divisions.has(word.id);
  const splitAction = hasSplit ? 'Remover divisão de slide' : 'Iniciar slide na palavra selecionada';
  $('split-toggle').disabled = !word;
  $('split-toggle').setAttribute('aria-pressed', String(hasSplit));
  $('split-toggle').setAttribute('aria-label', splitAction);
  $('split-toggle').title = splitAction;
  $('apply-highlight').disabled = !items.some(item=>selected.has(item.id)&&['word','note'].includes(item.kind));
  const highlightedWord=selection.length===1&&selection[0].kind==='word'&&(selection[0].highlight||selection[0].highlightBorder);
  $('diagram-edit-highlight-properties').hidden=!highlightedWord;
  $('highlight').disabled = !selectedWords.length;
  $('diagram-animations-toggle').disabled=original;
  $('diagram-animations-toggle').setAttribute('aria-pressed',String(!$('diagram-animation-pane').hidden));
  $('apply-highlight').title = selectedWords.some(item=>item.highlight)
    ? 'Escolher uma cor e substituir o realce selecionado'
    : 'Escolher uma cor e aplicar realce';
  $('diagram-export-pptx').disabled = !items.length;

  for (const [control, property] of [['bold', 'bold'], ['italic', 'italic'], ['underline', 'underline']]) {
    const count = selection.filter(item => item[property]).length;
    $(control).setAttribute('aria-pressed', !count ? 'false' : count === selection.length ? 'true' : 'mixed');
  }
  for (const choice of document.querySelectorAll('.connection-choice')) {
    choice.disabled = original || !hasWords;
    choice.setAttribute('aria-pressed', String(connectionMode && choice.dataset.connectionStyle === connectionStyle));
  }
  $('diagram-connector-settings').hidden = !connector;
  if (connector) {
    const style = $('connector-style');
    style.value = connector.style || 'arrow';
    if (style.selectedIndex === -1) style.value = '';
    $('connector-color').value = connector.color || '#345e5a';
    $('connector-width').value = connector.width || 2;
    $('connector-from-anchor').value = connector.fromAnchor || 'e';
    $('connector-to-anchor').value = connector.toAnchor || 'w';
  } else {
    $('diagram-connector-editor').hidePopover();
  }
  if (word !== diagramComplementWord) {
    const complement = word?.reverse;
    $('reverse-text').value = complement?.text || '';
    $('reverse-placement').value = complement?.placement || 'replace';
    $('reverse-transparent').checked = complement?.color === 'transparent';
    $('reverse-color').value = complement?.color && complement.color !== 'transparent' ? complement.color : '#fff3bf';
    diagramComplementWord = word;
  }

}

$('diagram-animations-toggle').onclick=()=>{const pane=$('diagram-animation-pane'),open=pane.hidden;if(open){const parent=$('production-workspace').parentElement;if(pane.parentElement!==parent)parent.append(pane);closeDiagramSidePanels(pane)}pane.hidden=!open;$('diagram-animations-toggle').setAttribute('aria-pressed',String(open));if(open)renderDiagramAnimationPane()};
$('diagram-animation-pane').querySelector('[data-animation-close]').onclick=()=>{$('diagram-animation-pane').hidden=true;$('diagram-animations-toggle').setAttribute('aria-pressed','false');$('diagram-animations-toggle').focus()};
$('diagram-animation-pane').querySelector('[data-animation-reset]').onclick=()=>{for(const item of items)for(const field of ['animationOrderAtStart','highlightAnimationOrderAtStart','reverseAnimationOrderAtStart','underlineAnimationOrderAtStart','formatAnimationOrderAtStart','animationOrder','animationWithPrevious','highlightAnimationOrder','highlightAnimationWithPrevious','underlineAnimationOrder','underlineAnimationWithPrevious','formatAnimationOrder','formatAnimationWithPrevious','reverseAnimationOrder','reverseAnimationWithPrevious'])delete item[field];changed('Ordem padr\u00e3o das anima\u00e7\u00f5es restaurada.')};
$('diagram-select-mode').onclick = () => {
  exitConnectionMode();
  render();
  board.focus({preventScroll: true});
};
$('diagram-clear-format').onclick = () => mutate(item => {
  item.color = item.verseNumber ? '#b77935' : diagramNoteDefaults.color;
  item.highlight = null;
  delete item.highlightStyle;
  delete item.highlightBorder;
  delete item.labelHighlight;
  delete item.underlineColor;
  item.bold = false;
  item.italic = false;
  item.underline = null;
});

for (const trigger of document.querySelectorAll('#production-workspace [popovertarget]')) {
  const panel = $(trigger.getAttribute('popovertarget'));
  panel.addEventListener('toggle', event => {
    if (event.newState !== 'open') return;
    const anchor = trigger.getBoundingClientRect();
    const width = panel.getBoundingClientRect().width;
    const below = window.innerHeight - anchor.bottom - 16;
    const above = anchor.top - 16;
    const openAbove = below < Math.min(240, panel.scrollHeight + 2) && above > below;
    const left = Math.min(Math.max(12, anchor.left + (anchor.width - width) / 2), window.innerWidth - width - 12);
    panel.style.left = left + 'px';
    panel.style.maxHeight = Math.max(48, openAbove ? above : below) + 'px';
    panel.style.top = openAbove ? 'auto' : (anchor.bottom + 8) + 'px';
    panel.style.bottom = openAbove ? (window.innerHeight - anchor.top + 8) + 'px' : 'auto';
  });
}
window.addEventListener('resize', () => {
  for (const panel of document.querySelectorAll('.diagram-popover:popover-open')) panel.hidePopover();
});

try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved?.version===1&&Array.isArray(saved.items)){items=saved.items;repairDiagramWordBounds(items,widthOf);connections=Array.isArray(saved.connections)?saved.connections:[];divisions=new Set(Array.isArray(saved.divisions)?saved.divisions:[]);manualSlideCount=normalizeSlideCount(saved.slideCount);restoreSettings(saved.settings);}}catch{}historyCurrent=snapshot();updateHistoryButtons();render();syncDiagramViewport();



// Brazilian Portuguese Bible translations: public editions plus optional licensed texts.
const sermonStorageKey='canvas-biblico-sermon-v1';
let sermonStageSections=Object.fromEntries(Object.entries(sermonOutline.stages).map(([stage,meta])=>[stage,meta.sections]));
let sermonStageMeta=Object.fromEntries(Object.entries(sermonOutline.stages).map(([stage,meta])=>[stage,{title:meta.title,intro:meta.intro,navLabel:meta.navLabel||meta.title,passageTabMode:sermonOutlineSource.stages?.find(item=>(sermonStageAliases[item.id]||item.id)===stage)?.passageTabMode||(/livro/i.test(meta.title)?'books':/passagem|ouvintes/i.test(meta.title)?'passages':'none')}]));
let preparationStages=Object.keys(sermonStageMeta).filter(stage=>!['esboco','pulpito'].includes(stage)&&!sermonOutlineSource.stages?.find(item=>item.id===stage)?.preliminary);
const numberPreparationStage=stage=>{
  const index=preparationStages.indexOf(stage);
  return index<0?'':String(index+1).padStart(2,'0');
};
const pointCount=()=>sermonOutline._v2?v2RepeatCount(sermonOutlineSource.stages.flatMap(stage=>stage.groups||[]).find(group=>group.repeat?.key==='ponto')):Math.max(1,Math.min(12,Number(sermonData.pointCount)||1));const applicationCount=()=>sermonOutline._v2?v2RepeatCount(sermonOutlineSource.stages.flatMap(stage=>stage.groups||[]).find(group=>group.id==='aplicacoes')):Math.max(1,Math.min(12,Number(sermonData.applicationCount)||1));
function sermonFieldKey(key){
 const baseKey=String(key).replace(/__\d+$/,'');
 const matchesField=field=>field.id===key||field.id===baseKey||(String(field.id).includes('{n}')&&new RegExp('^'+String(field.id).replace('{n}','\\d+')+'$').test(key));
 const matchesGroup=group=>[...(group.fields||[]),...Object.values(sermonGenreBank(group)).flat()].some(matchesField);
 const stageEntry=sermonOutlineSource.stages?.find(stage=>(stage.groups||[]).some(matchesGroup));
 const groupEntry=stageEntry?.groups?.find(matchesGroup);
 const stageKey=sermonStageAliases[stageEntry?.id]||stageEntry?.id||currentStage,stageMode=sermonStageMeta[stageKey]?.passageTabMode;
 const mode=['books','passages'].includes(stageMode)?stageMode:groupEntry?.passageTabMode;
 if(!['books','passages'].includes(mode))return 'form_'+key;
 const sectionContext=groupEntry&&['books','passages'].includes(groupEntry.passageTabMode)&&!['books','passages'].includes(stageMode)?sermonData.sectionPassageContexts?.[groupEntry.id]:null;
 const entry=(window._passageTabs||[]).find(tab=>tab.id===sectionContext)||(window._passageTabs||[]).find(tab=>tab.id===currentPassageId)||(window._passageTabs||[])[0];if(!entry)return 'form_'+key;
 const scope=mode==='books'?entry.book:entry.book+':'+(entry.range?.chapter||entry.chapter)+':'+(entry.range?.start||'')+':'+(entry.range?.end||'');
 const scoped='form_'+key+'::'+scope,owner='fieldContext_'+key;
 if(!Object.hasOwn(sermonData,owner)){sermonData[owner]=scope;if(Object.hasOwn(sermonData,'form_'+key))sermonData[scoped]=sermonData['form_'+key]}
 return scoped;
}
function sermonGenreSelectionKey(group,stageOverride){
 const stage=sermonOutlineSource.stages?.find(item=>(item.groups||[]).includes(group));
 const stageId=sermonStageAliases[stage?.id]||stage?.id||stageOverride||currentStage;
 const stageMode=sermonStageMeta[stageId]?.passageTabMode;
 const groupMode=group.passageTabMode;
 const mode=['books','passages'].includes(stageMode)?stageMode:['books','passages'].includes(groupMode)?groupMode:null;
 if(!mode)return 'form_genre';
 const sectionContext=['books','passages'].includes(groupMode)&&!['books','passages'].includes(stageMode)
  ?sermonData.sectionPassageContexts?.[group.id]:null;
 const tabs=window._passageTabs||[];
 const entry=tabs.find(tab=>tab.id===sectionContext)||tabs.find(tab=>tab.id===currentPassageId)||tabs[0];
 if(!entry)return 'form_genre';
 const scope=mode==='books'?entry.book:entry.book+':'+(entry.range?.chapter||entry.chapter)+':'+(entry.range?.start||'')+':'+(entry.range?.end||'');
 const key='form_genre::'+scope;
 const overrides=sermonData.genreSelectionOverrides||{};
 const bookKey='form_genre::'+entry.book;
 if(!overrides[key])sermonData[key]=mode==='passages'&&Object.hasOwn(sermonData,bookKey)?sermonData[bookKey]:inferSermonGenre(entry.book);
 else if(!Object.hasOwn(sermonData,key))sermonData[key]=mode==='passages'&&Object.hasOwn(sermonData,bookKey)?sermonData[bookKey]:inferSermonGenre(entry.book);
 return key;
}
function sermonGenreBlock(group){
 if(group?.genreBlock)return group.genreBlock;
 const title=normalizeRef(group?.title);
 if(title!=='perguntasdoseugenero')return '';
 const stage=sermonOutlineSource.stages?.find(item=>(item.groups||[]).includes(group));
 const stageId=sermonStageAliases[stage?.id]||stage?.id||'';
 return /livro/i.test(stageId)||/livro/i.test(group?.id||'')?'livro':'passagem';
}
function expandSermonRelations(field, occurrence, ownerGroup = null) {
  return [...new Set([...(field.relatedQuestions || []), ...(field.dependsOn || []), ...(field.refs || [])])].flatMap(id => {
    if (occurrence && id.includes('{n}')) return [id.replaceAll('{n}',String(occurrence))];
    const template = id.replaceAll('*','{n}');
    const group = (sermonOutlineSource.stages || []).flatMap(stage=>stage.groups || [])
      .find(candidate=>(candidate.fields || []).some(item=>item.id===template||item.id===id));
    if (group?.repeat?.key) {
      if (occurrence && ownerGroup === group && !id.includes('*')) return [repeatFieldId(template, occurrence)];
      const count = v2RepeatCount(group);
      return Array.from({length:count},(_,index)=>repeatFieldId(template, index+1));
    }
    if (!id.includes('*') && !id.includes('{n}')) return [id];
    const count = group?.repeat ? v2RepeatCount(group) : pointCount();
    return Array.from({length:count},(_,index)=>template.replaceAll('{n}',String(index+1)));
  });
}
function v2RepeatCount(group){if(!group?.repeat)return 1;if(group.repeat.sameAs){const parent=sermonOutlineSource.stages.flatMap(stage=>stage.groups||[]).find(item=>item.repeat?.key===group.repeat.sameAs);return v2RepeatCount(parent)}const repeat=group.repeat,key='repeat_'+group.id,min=Number(repeat.min)||1,max=Number(repeat.max)||12,fallback=Number(repeat.default)||min;return Math.max(min,Math.min(max,Number(sermonData[key])||fallback))}
function sermonGenreBank(group){const block=sermonGenreBlock(group);return block?(group.genreQuestions||sermonOutlineSource.genreQuestions?.[block]||{}):{}}
function hasSermonGenreQuestions(){return sermonOutlineSource.stages?.some(stage=>(stage.groups||[]).some(group=>group.genreBlock&&Object.values(sermonGenreBank(group)).some(fields=>fields.length)))||false}
function sermonGenrePromptStage(){if(!hasSermonGenreQuestions())return '';const focused=Object.keys(sermonStageMeta).filter(stage=>['books','passages'].includes(sermonStageMeta[stage]?.passageTabMode));const hasQuestions=stage=>{const entry=sermonOutlineSource.stages?.find(item=>(sermonStageAliases[item.id]||item.id)===stage);return entry?.groups?.some(group=>group.genreBlock&&Object.values(sermonGenreBank(group)).some(fields=>fields.length))||false};return focused.find(hasQuestions)||focused[0]||''}
function renderV2SectionPassageTabs(group){
  const groupMode=group.passageTabMode;
  const stageId=sermonStageAliases[sermonOutlineSource.stages.find(stage=>(stage.groups||[]).includes(group))?.id]||sermonOutlineSource.stages.find(stage=>(stage.groups||[]).includes(group))?.id;
  const stageMode=sermonStageMeta[stageId]?.passageTabMode;
  if(!['books','passages'].includes(groupMode)||['books','passages'].includes(stageMode))return '';
  const passages=window._passageTabs||[];
  const tabs=groupMode==='passages'?passages:[...new Map(passages.map(entry=>[entry.book,entry])).values()];
  if(tabs.length<2)return '';
  const savedId=sermonData.sectionPassageContexts?.[group.id];
  const selected=passages.find(entry=>entry.id===savedId)||passages.find(entry=>entry.id===currentPassageId)||passages[0];
  const labelFor=entry=>{
    const name=displayBookName(apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===entry.book)?.name||entry.bookLabel||entry.label.replace(/\s+\d+$/,''));
    return groupMode==='passages'?readableReference(name,entry.range?.chapter||entry.chapter,entry.range?.start,entry.range?.end,entry.range?.endChapter||entry.range?.chapter||entry.chapter):name;
  };
  return '<nav class="stage-passage-tabs" role="tablist" aria-label="'+(groupMode==='passages'?'Passagens abertas nesta seção':'Livros das passagens desta seção')+'">'+tabs.map(entry=>{
    const active=groupMode==='passages'?entry.id===selected?.id:entry.book===selected?.book;
    return '<button type="button" role="tab" data-section-passage-tab="'+escapeHtml(group.id)+'" data-passage-id="'+escapeHtml(entry.id)+'" aria-selected="'+active+'" class="'+(active?'active':'')+'">'+escapeHtml(labelFor(entry))+'</button>';
  }).join('')+'</nav>';
}
function repeatFieldId(id,n){const raw=String(id||'');return raw.includes('{n}')?raw.split('{n}').join(String(n)):(n===1?raw:raw+'__'+n)}
function renderV2Section(section){
  const group=section._group;if(group.id==='registroPregacao')return '';
  const genreBlock=sermonGenreBlock(group);
  const repeat=group.repeat,count=v2RepeatCount(group),fields=group.fields||[];
  const repeated=Array.from({length:count},(_,index)=>{
    const n=index+1,replace=value=>String(value||'').split('{n}').join(String(n));
    const unit=repeat?.itemLabel?.trim()||(group.id==='aplicacoes'?'Aplicação':group.id==='oracaoPonto'?'Oração':group.id==='pontos'?'Ponto':(group.title||group.id));
    const title=`${unit} ${n}`;
    let applicationPointMarkup='';
    const rows=fields.map((field,fieldIndex)=>{
      const firstGenreField=sermonOutlineSource.stages.flatMap(stage=>stage.groups||[]).flatMap(item=>item.fields||[]).find(item=>item.type==='genre');
      if(field.type==='genre'&&field!==firstGenreField)return '';
      const deps=expandSermonRelations(field,repeat?n:null,group);
      const options=field.type==='genre'?Object.entries(sermonGenres).map(([value,label])=>({value,label})):field.dynamicOptions==='points'?Array.from({length:pointCount()},(_,i)=>({value:String(i+1),label:'Ponto '+(i+1)})):field.options||[];
      const normalized={k:field.type==='genre'?'form_genre':(repeat?repeatFieldId(field.id,n):replace(field.id)),...(field.type==='genre'?{storageKey:sermonGenreSelectionKey(group),genreSelector:true}:{}),q:replace(field.label||(field.type==='genre'?'Gênero literário':'' )).replace(group.id==='pontos'?/^Ponto \d+:\s*/:'').replace(/^./u,letter=>letter.toLocaleUpperCase('pt-BR')),h:[field.hint,field.help,field.example?'Exemplo: '+field.example:''].filter(Boolean).map(replace).join(' \u00b7 '),d:deps,c:field.type==='checkbox',options};
      sermonV2FieldSources[normalized.k]=field;
      if(group.id==='aplicacoes'&&sermonData[sermonFieldKey(normalized.k)]===undefined){const legacyKey=sermonFieldKey(normalized.k.replace('aplicacao1','ponto1'));if(sermonData[legacyKey]!==undefined)sermonData[sermonFieldKey(normalized.k)]=sermonData[legacyKey]}
      const markup=renderFormField(normalized,fieldIndex);
      if(group.id==='aplicacoes'&&field.dynamicOptions==='points'){applicationPointMarkup=markup;return ''}
      return markup;
    }).join('');
    return repeat?'<div class="repeat-item" data-repeat-group="'+group.id+'" data-repeat-index="'+n+'"><div class="repeat-item-heading"><h3 class="repeat-item-title">'+title+'</h3>'+applicationPointMarkup+(count>Number(repeat.min||1)?'<button type="button" class="repeat-item-remove" data-remove-repeat-item="'+group.id+'" data-index="'+n+'" aria-label="Remover '+title+'">Remover</button>':'')+'</div><div class="repeat-item-fields">'+rows+'</div></div>':rows;
  }).join('');
  const genreKey=genreBlock?sermonGenreSelectionKey(group):null;
  const genre=genreBlock?sermonGenreBank(group)[sermonData[genreKey]]||[]:[];
  const genreFields=genre.map((field,index)=>{sermonV2FieldSources[field.id]=field;return renderFormField({k:field.id,q:field.label,h:[field.hint,field.help,field.example?'Exemplo: '+field.example:''].filter(Boolean).join(' · '),d:expandSermonRelations(field),c:field.type==='checkbox',options:field.options||[]},index)}).join('');
  const genreSelector=genreBlock?`<label class="genre-selection">Gênero do texto<select data-sermon-field="${escapeHtml(genreKey)}" data-sermon-genre-selector aria-label="Gênero do texto"><option value="">Escolha um gênero</option>${Object.entries(sermonGenres).map(([value,label])=>`<option value="${escapeHtml(value)}" ${sermonData[genreKey]===value?'selected':''}>${escapeHtml(label)}</option>`).join('')}</select></label>`:'';
  const genreEmpty=genreBlock&&!genreFields?`<p class="genre-questions-empty">${sermonData[genreKey]?'Não há perguntas cadastradas para este gênero.':'Escolha um gênero para ver as perguntas correspondentes.'}</p>`:'';
  const controls=repeat?.key&&repeat.showAddButton!==false?'<div class="point-controls v2-repeat-controls"><button type="button" class="primary" data-v2-repeat="'+group.id+'" data-delta="1" '+(count>=Number(repeat.max||12)?'disabled':'')+'>+ Adicionar</button></div>':'';
  const passageTabs=renderV2SectionPassageTabs(group);
  return '<section class="form-section" data-form-section="'+escapeHtml(group.id)+'"><header><h2>'+section.t+'</h2>'+genreSelector+(section.s?'<p>'+section.s+'</p>':'')+controls+'</header>'+passageTabs+'<div class="form-section-fields">'+repeated+'</div>'+(genreFields?'<div class="genre-questions"><h3>Perguntas do g&ecirc;nero</h3><div class="genre-questions-fields">'+genreFields+'</div></div>':genreEmpty)+'</section>';
}
function removeV2RepeatItem(groupId,index,target){const group=sermonOutlineSource.stages.flatMap(stage=>stage.groups||[]).find(item=>item.id===groupId),repeat=group?.repeat;if(!repeat?.key)return;const count=v2RepeatCount(group),min=Number(repeat.min)||1;if(count<=min||index<1||index>count)return;saveSermon();for(const field of group.fields||[]){for(let n=index;n<count;n++){const to=sermonFieldKey(repeatFieldId(field.id,n)),from=sermonFieldKey(repeatFieldId(field.id,n+1));if(Object.prototype.hasOwnProperty.call(sermonData,from))sermonData[to]=sermonData[from];else delete sermonData[to]}delete sermonData[sermonFieldKey(repeatFieldId(field.id,count))]}if(groupId==='pontos'){for(const key of Object.keys(sermonData)){if(/^form_aplicacao\d+Ponto$/.test(key)){const selected=Number(sermonData[key]);if(selected===index)sermonData[key]='';else if(selected>index)sermonData[key]=String(selected-1)}}}sermonData['repeat_'+group.id]=count-1;localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));renderStage(target.dataset.stage||currentStage,target)}function renderV2Repeat(groupId,delta,target){const group=sermonOutlineSource.stages.flatMap(stage=>stage.groups||[]).find(item=>item.id===groupId);if(!group?.repeat?.key)return;const key='repeat_'+group.id,min=Number(group.repeat.min)||1,max=Number(group.repeat.max)||12,next=Math.max(min,Math.min(max,v2RepeatCount(group)+delta));if(next===v2RepeatCount(group))return;saveSermon();sermonData[key]=next;localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));renderStage(target.dataset.stage||currentStage,target)}
function relatedQuestion(id) {
  const suffixMatch = id.match(/^(.*?)__(\d+)$/);
  const match = suffixMatch ? null : id.match(/^(.*?)(\d+)(\D*)$/);
  const baseId = suffixMatch ? suffixMatch[1] : null;
  const template = (match && sermonV2FieldSources[match[1] + '{n}' + match[3]]) || (baseId && sermonV2FieldSources[baseId]);
  const fallbackField = !template && !sermonV2FieldSources[id]
    ? (sermonOutlineSource.stages || []).flatMap(s => s.groups || []).flatMap(g => [...(g.fields || []), ...Object.values(sermonGenreBank(g)).flat()]).find(f => f.id === (baseId || id) || (match && f.id === match[1] + '{n}' + match[3]))
    : null;
  const source = template || sermonV2FieldSources[id] || fallbackField
    || sermonFormSections.flatMap(section => section.f || []).find(field => field.k === id);
  const value = sermonData[sermonFieldKey(id)];
  if (!source && value === undefined) return null;
  const baseLabel = String(source?.label || source?.q || id).replaceAll('{n}', match?.[2] || '');
  const label = suffixMatch ? `${baseLabel} (${suffixMatch[2]})` : baseLabel;
  const option = source?.options?.find(entry => typeof entry === 'object' && String(entry.value) === String(value));
  const answer = value === true ? 'Marcada' : value === false ? 'Não marcada' : option?.label ?? value;
  return {label,value,type:source?.type||(source?.c?'checkbox':'text'),options:source?.options||[],answer: String(answer ?? '').trim() || 'Sem resposta registrada.'};
}

function relatedQuestionIsAnswered(id){
 const question=relatedQuestion(id),value=question?.value;
 if(question?.type==='checkbox'||typeof value==='boolean')return value===true;
 return value!==null&&value!==undefined&&String(value).trim().length>0;
}
function refreshRelatedQuestionLinks(){
 document.querySelectorAll('.field-dependencies [data-related-question]').forEach(link=>{
  link.dataset.relatedAnswered=String(relatedQuestionIsAnswered(link.dataset.relatedQuestion));
 });
}
function relatedAnswerEditor(id,question){
 const attrs='class="related-question-answer" data-related-answer="'+escapeHtml(id)+'" aria-label="Resposta: '+escapeHtml(question.label)+'"';
 if(question.type==='checkbox')return '<input type="checkbox" '+attrs+' '+(question.value===true?'checked':'')+'>';
 if(question.options?.length)return '<select '+attrs+'><option value="">Escolha uma opção</option>'+question.options.map(option=>{const value=typeof option==='object'?option.value:option,label=typeof option==='object'?option.label:option;return '<option value="'+escapeHtml(value)+'" '+(String(value)===String(question.value)?'selected':'')+'>'+escapeHtml(label)+'</option>'}).join('')+'</select>';
 return '<textarea rows="1" '+attrs+'>'+escapeHtml(question.value??'')+'</textarea>';
}
function resizeRelatedAnswer(input){
  if(!input?.matches('textarea.related-question-answer')||CSS.supports('field-sizing','content'))return;
  input.style.height='auto';
  const style=getComputedStyle(input);
  input.style.height=(input.scrollHeight+parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth))+'px';
}
function relatedQuestionStage(id) {
  return Object.keys(sermonStageSections).find(stage => sermonStageSections[stage].some(index => {
    const section = sermonFormSections[index];
    const group = section._group;
    if (!group) return section.f?.some(field => field.k === id);
    const genreFields = sermonGenreBank(group)[sermonData.form_genre] || [];
    if (genreFields.some(field => field.id === id)) return true;
    const count = v2RepeatCount(group);
    return group.fields.some(field => Array.from({length:count}, (_, i) => repeatFieldId(field.id, i+1)).includes(id));
  }));
}

function relatedQuestionOrder(id) {
  let order = 0;
  for (const stage of Object.keys(sermonStageSections)) for (const index of sermonStageSections[stage]) {
    const section = sermonFormSections[index], group = section._group;
    let ids = group
      ? group.fields.flatMap(field => Array.from({length:(group.repeat||field.id.includes('{n}'))?v2RepeatCount(group):1},(_,i)=>repeatFieldId(field.id,i+1)))
      : (section.f || []).map(field=>field.k);
    if (group?.genreBlock) ids.push(...(sermonGenreBank(group)[sermonData.form_genre] || []).map(field=>field.id));
    const found = ids.indexOf(id);
    if (found >= 0) return order + found;
    order += ids.length;
  }
  const stage = relatedQuestionStage(id), stageIndex = Object.keys(sermonStageSections).indexOf(stage);
  return stageIndex < 0 ? Number.MAX_SAFE_INTEGER : stageIndex * 1_000_000 + 500_000;
}

function relatedQuestionIds(currentId, directIds = []) {
  const related = new Set(directIds);
  const addIncoming = (field, occurrence = null, ownerGroup = null) => {
    const sourceId = occurrence ? repeatFieldId(field.id, occurrence) : field.id;
    if (sourceId === currentId) return;
    if (expandSermonRelations(field,occurrence,ownerGroup).includes(currentId)) related.add(sourceId);
  };
  for (const stage of sermonOutlineSource.stages || []) for (const group of stage.groups || []) {
    const count = group.repeat ? v2RepeatCount(group) : 1;
    for (const field of group.fields || []) {
      if (group.repeat || field.id.includes('{n}')) for (let n=1;n<=count;n++) addIncoming(field,n,group);
      else addIncoming(field,null,group);
    }
    if (group.genreBlock) for (const field of sermonGenreBank(group)[sermonData.form_genre] || []) addIncoming(field,null,group);
  }
  return [...related].filter(id=>id!==currentId);
}

function renderRelatedQuestions(dependencies, currentId) {
  const links = relatedQuestionIds(currentId,dependencies).flatMap(id => {
    const question = relatedQuestion(id);
    const currentOrder = relatedQuestionOrder(currentId), targetOrder = relatedQuestionOrder(id);
    const direction = targetOrder < currentOrder ? 'anterior' : 'posterior';
    return question ? [{id, label:question.label, direction}] : [];
  });
  if (!links.length) return '';
  const groups = [['anterior','Antes'],['posterior','Depois']].map(([direction,title]) => {
    const members = links.filter(link=>link.direction===direction);
    if(!members.length)return '';
    return `<div class="related-question-group"><strong>${title}</strong><span class="related-question-links">${members.map(({id,label},index) => `<a href="#related-question-preview" data-related-question="${escapeHtml(id)}" data-related-direction="${direction}" data-related-answered="${relatedQuestionIsAnswered(id)}" aria-controls="related-question-preview" aria-expanded="false" aria-label="${title}: ${escapeHtml(label)}" title="${title}: ${escapeHtml(label)}">[${index+1}]</a>`).join('')}</span></div>`;
  }).join('');
  return `<aside class="field-dependencies" aria-label="Questões relacionadas">\n    <span class="related-questions-label">Questões relacionadas</span>${groups}
    <button type="button" class="quiet-button" data-related-all>Ver todas <span aria-hidden="true">◫</span></button>
  </aside>`;
}
const relatedQuestionPreview = $('related-question-preview');
const relatedPreviewEdit = relatedQuestionPreview.querySelector('[data-related-edit]');
let relatedPreviewLink = null;
relatedQuestionPreview.addEventListener('beforetoggle', event => {
  if (event.newState !== 'closed') return;
  relatedPreviewLink?.setAttribute('aria-expanded', 'false');
  if (relatedQuestionPreview.contains(document.activeElement)) relatedPreviewLink?.focus({preventScroll:true});
  relatedPreviewLink = null;
});

function relatedQuestionLocation(id){for(const [stage,indices] of Object.entries(sermonStageSections)){for(const index of indices){const section=sermonFormSections[index],group=section._group;let found=false;if(group){const genreFields=group.genreBlock?sermonGenreBank(group)[sermonData.form_genre]||[]:[];found=genreFields.some(field=>field.id===id)||(group.fields||[]).some(field=>Array.from({length:field.id.includes('{n}')?v2RepeatCount(group):1},(_,i)=>field.id.replaceAll('{n}',String(i+1))).includes(id));}else found=(section.f||[]).some(field=>field.k===id);if(found)return {stage:sermonStageMeta[stage]?.navLabel||sermonStageMeta[stage]?.title||stage,section:section.t};}}return null;}

function openRelatedPreview(link) {
  if (relatedPreviewLink === link) return relatedQuestionPreview.hidePopover();
  const question = relatedQuestion(link.dataset.relatedQuestion);
  if (!question) return;
  const host = document.fullscreenElement || document.body;
  if (relatedQuestionPreview.parentElement !== host) host.append(relatedQuestionPreview);
  relatedPreviewLink?.setAttribute('aria-expanded', 'false');
  relatedPreviewLink = link;
  link.setAttribute('aria-expanded', 'true');
  $('related-question-title').textContent = question.label;
  const location=relatedQuestionLocation(link.dataset.relatedQuestion);let locationLabel=relatedQuestionPreview.querySelector('.related-question-location');if(!locationLabel){locationLabel=document.createElement('p');locationLabel.className='related-question-location';relatedQuestionPreview.querySelector('.related-questions-heading').after(locationLabel)}locationLabel.textContent=location?[location.stage,location.section].filter(Boolean).join(' \u00b7 '):'';locationLabel.hidden=!location;
  relatedQuestionPreview.querySelector('.related-question-answer').outerHTML=relatedAnswerEditor(link.dataset.relatedQuestion,question);
  relatedPreviewEdit.dataset.relatedEdit = link.dataset.relatedQuestion;
  relatedPreviewEdit.hidden = !relatedQuestionStage(link.dataset.relatedQuestion);
  relatedQuestionPreview.showPopover();
  resizeRelatedAnswer(relatedQuestionPreview.querySelector('textarea.related-question-answer'));
  positionRelatedPreview();
  $('related-question-title').focus({preventScroll:true});
}

function positionRelatedPreview() {
  if (!relatedPreviewLink || !relatedQuestionPreview.matches(':popover-open')) return;
  const anchor = relatedPreviewLink.getBoundingClientRect();
  const stage = relatedPreviewLink.closest('.sermon-stage')?.getBoundingClientRect();
  if (!anchor.height || (stage && (anchor.bottom < stage.top || anchor.top > stage.bottom))) {
    relatedQuestionPreview.hidePopover();
    return;
  }
  relatedQuestionPreview.style.maxHeight = '';
  const {width, height} = relatedQuestionPreview.getBoundingClientRect();
  const below = window.innerHeight - anchor.bottom - 16;
  const above = anchor.top - 16;
  const openAbove = height > below && above > below;
  Object.assign(relatedQuestionPreview.style, {
    left:Math.min(Math.max(8, anchor.left), window.innerWidth-width-8) + 'px',
    top:openAbove ? 'auto' : anchor.bottom + 8 + 'px',
    bottom:openAbove ? window.innerHeight - anchor.top + 8 + 'px' : 'auto',
    maxHeight:Math.max(48, Math.min(480, openAbove ? above : below)) + 'px'
  });
}
$('related-question-title').tabIndex = -1;
window.addEventListener('resize', positionRelatedPreview);
document.addEventListener('scroll', event => {
  if (!relatedQuestionPreview.contains(event.target)) positionRelatedPreview();
}, true);

function openRelatedQuestionsPane(button) {
  const field = button.closest('.field-dependencies');
  const body = field.closest('.dock-pane-body');
  if (!body) return;
  const existing = body.querySelector(':scope > .related-questions-pane');
  const panelId = body.closest('.dock-pane').dataset.paneId + '-related-questions';
  existing?.remove();
  const panel = document.createElement('aside');
  panel.className = 'related-questions-pane';
  panel.id = panelId;
  panel.setAttribute('aria-labelledby', panelId + '-heading');
  panel.innerHTML = `<header class="related-questions-heading">\n    <h2 id="${panelId}-heading" tabindex="-1">Questões relacionadas</h2>
    <button type="button" class="quiet-button related-questions-close" aria-label="Fechar questões relacionadas">×</button>\n  </header>
  <div class="related-questions-groups">${[['anterior','Antes'],['posterior','Depois']].map(([direction,title]) => {
    const items = [...field.querySelectorAll(`[data-related-question][data-related-direction="${direction}"]`)];
    if(!items.length)return '';
    return `<section class="related-questions-group"><h3>${title}</h3><ol class="related-questions-list">${items.map(link => {
      const id = link.dataset.relatedQuestion, question = relatedQuestion(id);
      if (!question) return '';
      const edit = relatedQuestionStage(id) ? `<button type="button" class="quiet-button related-question-edit" data-related-edit="${escapeHtml(id)}" title="Abrir em tela dividida" aria-label="Abrir em tela dividida">◫</button>` : '';
      return `<li><div class="related-question-row"><h4>${escapeHtml(question.label)}</h4>${edit}</div>${relatedAnswerEditor(id,question)}</li>`;
    }).join('')}</ol></section>`;
  }).join('')}</div>`;
  panel.querySelector('.related-questions-close').onclick = () => {
    panel.remove();
    button.focus({preventScroll:true});
  };
  body.append(panel);
  panel.querySelectorAll('textarea.related-question-answer').forEach(resizeRelatedAnswer);
  panel.querySelector('h2').focus({preventScroll:true});
}

async function editRelatedQuestion(button) {
  const id = button.dataset.relatedEdit;
  const stage = relatedQuestionStage(id);
  if (!stage) return;
  const from = (relatedQuestionPreview.contains(button) ? relatedPreviewLink : button)?.closest('.dock-pane');
  if (relatedQuestionPreview.matches(':popover-open')) relatedQuestionPreview.hidePopover();
  if (document.fullscreenElement) await document.exitFullscreen();
  const pane = window.openWorkspacePane(stage, false, from);
  const input = pane?.root?.querySelector(`[data-sermon-field="${CSS.escape(sermonFieldKey(id))}"]`);
  if (!input) return report('Não foi possível localizar a resposta nessa etapa.');
  input.focus({preventScroll:true});
  (input.closest('.sermon-field, .sermon-check') || input).scrollIntoView({block:'center',inline:'nearest'});
}

document.addEventListener('click', event => {
  const link = event.target.closest('[data-related-question]');
  if (link) {
    event.preventDefault();
    openRelatedPreview(link);
    return;
  }
  const edit = event.target.closest('[data-related-edit]');
  if (edit) {
    editRelatedQuestion(edit);
    return;
  }
  const button = event.target.closest('[data-related-all]');
  if (button) openRelatedQuestionsPane(button);
});
document.addEventListener('input', event => {
  const key = event.target.dataset.sermonField;
  if (!key) return;
  for (const answer of document.querySelectorAll('[data-related-answer]')) {
    const id = answer.dataset.relatedAnswer;
    if (sermonFieldKey(id) === key) {
      const question=relatedQuestion(id);
      if(answer.type==='checkbox')answer.checked=question?.value===true;
      else answer.value=question?.value??'';
      resizeRelatedAnswer(answer);
    }
  }
});

function renderFormField(field,index=0) {
  const key = field.storageKey||sermonFieldKey(field.k);
  const value = field.value ?? sermonData[key];
  const question = String(field.q || '').replace(/^undefined(?=[\p{L}])/iu,'');
  const related = renderRelatedQuestions(field.d, field.k);
  if (field.c) {
    const checkbox = `<label class="sermon-check"><input type="checkbox" data-sermon-field="${key}" ${value?'checked':''}><span>${question}</span></label>`;
    return related ? `<div class="sermon-check-related">${checkbox}${related}</div>` : checkbox;
  }
  const guidance = key === 'form_esbocoTexto' ? '' : field.h || '';
  const limits = guidance.match(/(\d+)\s*a\s*(\d+)\s+palavras/i);
  const label = question.replace(/^\s*\d+(?:\.\d+)*\s*/,'').replace(/^./u,letter=>letter.toLocaleUpperCase('pt-BR'));
  const input = field.options?.length ? `<select data-sermon-field="${key}" ${field.genreSelector?'data-sermon-genre-selector aria-label="Gênero do texto"':''}><option value="">Escolha uma opção</option>${field.options.map(option=>{
    const {value:optionValue,label:optionLabel} = typeof option === 'string' ? {value:option,label:option} : option;
    return `<option value="${escapeHtml(optionValue)}" ${String(value||'')===String(optionValue)?'selected':''}>${escapeHtml(optionLabel)}</option>`;
  }).join('')}</select>` : `<textarea data-sermon-field="${key}" rows="1" placeholder="Registre sua resposta…">${escapeHtml(value||'')}</textarea>`;
  return `<div class="sermon-field form-question"><span class="field-index">${String(index+1).padStart(2,'0')}</span><div class="form-question-body">
    <strong>${label}</strong>${guidance?`<p class="form-help">${guidance}</p>`:''}\n    ${related}${input}${limits?`<span class="word-count" data-word-count-for="${key}" data-min-words="${limits[1]}" data-max-words="${limits[2]}"></span>`:''}\n  </div></div>`;
}
document.addEventListener('change',event=>{
  const input=event.target.closest('[data-sermon-genre-selector]');
  if(!input)return;
  const key=input.dataset.sermonField;
  sermonData[key]=input.value;
  sermonData.genreSelectionOverrides||={};
  sermonData.genreSelectionOverrides[key]=true;
  const scope=key.startsWith('form_genre::')?key.slice('form_genre::'.length):'';
  if(scope&&!scope.includes(':')){
    for(const passageKey of Object.keys(sermonData)){
      if(!passageKey.startsWith(`form_genre::${scope}:`)||sermonData.genreSelectionOverrides[passageKey])continue;
      sermonData[passageKey]=input.value;
    }
  }
  document.querySelectorAll(`[data-sermon-field="${key}"]`).forEach(other=>{if(other!==input)other.value=input.value});
  saveSermon();
  const openStages=(dockPanes||[]).filter(pane=>pane.view==='stage'&&sermonStageMeta[pane.stage]);
  if(openStages.length)for(const pane of openStages)renderStage(pane.stage,pane.root);
  else renderStage(currentStage,stageRoot);
});
function renderFormSection(index,stage){const section=sermonFormSections[index];if(section._v2)return renderV2Section(section);let fields=(section.f||[]).filter(field=>!field.g);if(index===4){const base=fields.filter(field=>!/^d[2-9]\d*s?$/.test(field.k));const pointFields=Array.from({length:pointCount()},(_,i)=>{const n=i+1,key=`d${n+1}`,sub=`${key}s`;return [{k:key,q:`4.2 Ponto ${n}: senten&#231;a-&#226;ncora.`},{k:sub,q:`4.2 Ponto ${n}: subpontos.`,h:'Paralelismo, propor&#231;&#227;o e progress&#227;o.'}] }).flat();fields=[...base,...pointFields]}if(index===6){const groups={introducao:['e3','e3b','e3c','e3d','e3e'],corpo:['e1','e1b'],conclusao:['e2','e2b','e2c','e2d']};fields=fields.filter(field=>groups[stage]?.includes(field.k))}let body='';if(section.ap)body=Array.from({length:applicationCount()},(_,i)=>i+1).map(app=>{const storedPoint=sermonData[sermonFieldKey(`applicationPoint${app}`)],point=storedPoint===undefined?Math.min(app,pointCount()):Number(storedPoint);return `<div class="application-point"><header><h3>Aplica&ccedil;&atilde;o ${app}</h3><label class="application-link">Relacionada ao ponto<select data-sermon-field="applicationPoint${app}"><option value="0" ${!point?'selected':''}>Sem v&iacute;nculo</option>${Array.from({length:pointCount()},(_,i)=>`<option value="${i+1}" ${point===i+1?'selected':''}>Ponto ${i+1}</option>`).join('')}</select></label></header>${sermonApplicationQuestions.map(([key,q,dependencies,h],questionIndex)=>renderFormField({k:`ap${app}${key}`,q,h,d:dependencies.map(dep=>dep==='d@'?(point?`d${point+1}`:null):dep).filter(Boolean)},questionIndex)).join('')}</div>`}).join('');else body=fields.map(renderFormField).join('');let extra='',genreSelector='';const genreSection=index===1||index===2||normalizeRef(section.t)==='perguntasdoseugenero';if(genreSection){const stageMode=sermonStageMeta[stage]?.passageTabMode,genreIndex=stageMode==='books'?1:stageMode==='passages'?2:index===1?1:2,genreKey=sermonGenreSelectionKey({},stage),genreQuestions=sermonGenreQuestions[genreIndex]?.[sermonData[genreKey]]||[];genreSelector=`<label class="genre-selection">G&ecirc;nero do texto<select data-sermon-field="${escapeHtml(genreKey)}" data-sermon-genre-selector aria-label="G&ecirc;nero do texto"><option value="">Escolha um g&ecirc;nero</option>${Object.entries(sermonGenres).map(([value,label])=>`<option value="${escapeHtml(value)}" ${sermonData[genreKey]===value?'selected':''}>${escapeHtml(label)}</option>`).join('')}</select></label>`;if(genreQuestions.length)extra=`<div class="genre-questions"><h3>${genreIndex===1?'1.8 Perguntas do g&#234;nero':'2.10 Perguntas do g&#234;nero'}</h3><div class="genre-questions-fields">${genreQuestions.map((q,i)=>renderFormField({k:`genre_${index}_${i}`,q},i)).join('')}</div></div>`}const pointControls=index===4?renderPointControls():section.ap?`<div class="point-controls application-controls"><span>${applicationCount()} ${applicationCount()===1?'aplica&ccedil;&atilde;o':'aplica&ccedil;&otilde;es'}</span><button type="button" data-remove-application ${applicationCount()<=1?'disabled':''}>Remover &uacute;ltima</button><button type="button" class="primary" data-add-application>+ Adicionar aplica&ccedil;&atilde;o</button></div>`:'';return `<section class="form-section"><header><h2>${section.t}</h2>${genreSelector}${section.s?`<p>${section.s}</p>`:''}${pointControls}</header><div class="form-section-fields">${body}${extra}</div></section>`}
function changePointCount(delta,target=stageRoot){saveSermon();const next=pointCount()+delta;if(next<1||next>12)return;if(delta<0){const n=next+1;for(const key of Object.keys(sermonData))if(key.startsWith(sermonFieldKey(`ap${n}`))||key===sermonFieldKey(`d${n+1}`)||key===sermonFieldKey(`d${n+1}s`))delete sermonData[key]}sermonData.pointCount=next;localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));renderStage(target.dataset.stage||currentStage,target)}
function changeApplicationCount(delta,target=stageRoot){saveSermon();const next=applicationCount()+delta;if(next<1||next>12)return;if(delta<0){const n=next+1;for(const key of Object.keys(sermonData))if(key.startsWith(sermonFieldKey(`ap${n}`))||key===sermonFieldKey(`applicationPoint${n}`))delete sermonData[key]}sermonData.applicationCount=next;localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));renderStage(currentStage,target)}

const sermonLibraryKey='canvas-biblico-sermon-library-v1';
const sermonTrashKey='canvas-biblico-sermon-trash-v1';
const SERMON_TRASH_RETENTION_DAYS=30;
const SERMON_TRASH_RETENTION_MS=SERMON_TRASH_RETENTION_DAYS*24*60*60*1000;
const activeSermonKey='canvas-biblico-active-sermon-v1';
function readSermonStorage(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function legacySermons() {
  const records=[];
  const seen=new Set();
  const add=(id,data,title)=>{
    if(!data||typeof data!=='object'||Array.isArray(data)||records.some(record=>record.id===id))return;
    const entries=Object.entries(data).filter(([key,value])=>
      key!=='form_genre' && value!==false && value!=null && String(value).trim()!==''
    ).sort(([a],[b])=>a.localeCompare(b));
    if(!entries.length)return;
    const identity=JSON.stringify(entries);
    if(seen.has(identity))return;
    seen.add(identity);
    records.push({
      id,title:String(data.sermonTitle||data.h_texto||title).slice(0,100),
      updatedAt:new Date().toISOString(),data
    });
  };
  const legacyId=localStorage.getItem(activeSermonKey)||'legacy';
  add(legacyId,readSermonStorage(sermonStorageKey),'Meu primeiro serm\u00e3o');
  const legacyPassages=readSermonStorage('canvas-biblico-sermon-by-passage-v1');
  const tabs=readSermonStorage('canvas-biblico-passages-v1');
  for(const [passageId,data] of Object.entries(legacyPassages||{})){
    const tab=Array.isArray(tabs)?tabs.find(item=>item?.id===passageId):null;
    const [,book,chapter]=passageId.split(':');
    if(book&&chapter)add('passage:'+passageId,data,tab?.label||'Serm\u00e3o \u00b7 '+book.toUpperCase()+' '+chapter);
  }
  return records;
}
const storedSermonLibrary=readSermonStorage(sermonLibraryKey);
// A saved library (even empty) supersedes the old passage snapshots.
let sermonLibrary=Array.isArray(storedSermonLibrary)
  ? storedSermonLibrary.filter(item=>item&&typeof item.id==='string'&&item.data&&typeof item.data==='object'&&!isPristineExampleSermon(item)).map(item=>({...item,title:String(item.title||'').replace(/\(c\?pia\)$/u,'(cópia)')}))
  : legacySermons().filter(item=>!isPristineExampleSermon(item));
let activeSermonId='';
let sermonDataOwnerId='';
let sermonData={};
function selectSermon(record) {
  activeSermonId=record?.id||'';
  sermonDataOwnerId=activeSermonId;
  sermonData=record?{...record.data,sermonTitle:record.title||record.data.sermonTitle||''}:{};
  for(const [oldKey,newKey] of Object.entries({contexto:'contextoObs',termos:'termosObs',estrutura:'estruturaObs'})){
    if(sermonData[oldKey]&&!sermonData[newKey])sermonData[newKey]=sermonData[oldKey];
  }
  try {
    if(record){
      localStorage.setItem(activeSermonKey,activeSermonId);
      localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));
    }else{
      localStorage.removeItem(activeSermonKey);
      localStorage.removeItem(sermonStorageKey);
    }
  }catch{}
}
function makeExampleSermon(){const data={sermonTitle:'A esperan\u00e7a que n\u00e3o decepciona',h_texto:'Romanos 5:1-11',h_livro:'Paulo',h_data:'2026-12-05',form_dataPregacao:'2026-12-13',form_locais:'Igreja Esperan\u00e7a',form_genre:'ep',sermonOutlineText:'A esperan\u00e7a que n\u00e3o decepciona',sermonOutlineHtml:'<h1>A esperan\u00e7a que n\u00e3o decepciona</h1><p><strong>Texto:</strong> Romanos 5:1-11</p><h2>Introdu\u00e7\u00e3o</h2><p>Em Cristo, a tribula\u00e7\u00e3o n\u00e3o apaga a esperan\u00e7a: Deus derrama seu amor em n\u00f3s.</p><h2>1. Justificados pela f\u00e9</h2><p>Temos paz com Deus por meio de Jesus.</p><h2>2. Esperan\u00e7a formada no sofrimento</h2><p>A perseveran\u00e7a amadurece o car\u00e1ter e fortalece a esperan\u00e7a.</p><h2>3. O amor provado na cruz</h2><p>Cristo morreu por n\u00f3s quando ainda \u00e9ramos pecadores.</p><h2>Conclus\u00e3o e aplica\u00e7\u00e3o</h2><p>Descanse na gra\u00e7a e sirva com esperan\u00e7a.</p>'};const fill=(field,n)=>{const id=String(field.id||'').replaceAll('{n}',String(n));if(field.type==='checkbox')data['form_'+id]=true;else if(field.options?.length){const first=field.options[0];data['form_'+id]=typeof first==='string'?first:first.value}else data['form_'+id]=`Resposta de exemplo: ${String(field.label||field.id||'').replaceAll('{n}',String(n))}.`;};for(const stage of sermonOutlineSource.stages||[])for(const group of stage.groups||[]){const count=group.id==='pontos'?2:group.id==='aplicacoes'?2:group.repeat?.key?Math.max(1,Number(group.repeat.default)||1):1;if(group.repeat?.key)data['repeat_'+group.id]=count;for(let n=1;n<=count;n++)for(const field of group.fields||[])fill(field,n)}for(const field of sermonOutlineSource.genreQuestions?.[data.form_genre]||[])fill(field,1);for(const field of sermonFormSections.flatMap(section=>section.f||[])){const key='form_'+field.k;if(data[key]===undefined&&field.k&&!field.g)data[key]=field.c?true:`Resposta de exemplo: ${String(field.q||field.k).replace(/<[^>]+>/g,'')}.`}data.sermonTitle='A esperan\u00e7a que n\u00e3o decepciona';data.h_texto='Romanos 5:1-11';data.h_livro='Paulo';data.form_genre='ep';data.form_locais='Igreja Esperan\u00e7a';data.form_dataPregacao='2026-12-13';return data}
function stableJson(value){if(Array.isArray(value))return '['+value.map(stableJson).join(',')+']';if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+stableJson(value[key])).join(',')+'}';return JSON.stringify(value)}
function isPristineExampleSermon(record){if(record?.id!=='canvas-biblico-example-sermon'||record.title!=='A esperança que não decepciona')return false;return stableJson(record.data)===stableJson(makeExampleSermon())}
function isExpiredSermonTrashItem(item,now=Date.now()){
  const deletedMs=Date.parse(item?.deletedAt||'');
  return !Number.isFinite(deletedMs)||now-deletedMs>=SERMON_TRASH_RETENTION_MS;
}
function normalizeSermonTrash(records,now=Date.now()){
  if(!Array.isArray(records))return [];
  const byId=new Map();
  for(const item of records){
    if(!item||typeof item.id!=='string'||!item.data||typeof item.data!=='object'||Array.isArray(item.data))continue;
    if(isExpiredSermonTrashItem(item,now))continue;
    const prev=byId.get(item.id);
    if(!prev||Date.parse(item.deletedAt)>Date.parse(prev.deletedAt)){
      byId.set(item.id,{...item,title:String(item.title||'').replace(/\(c\?pia\)$/u,'(cópia)')});
    }
  }
  return [...byId.values()].sort((a,b)=>Date.parse(b.deletedAt)-Date.parse(a.deletedAt));
}
const storedSermonTrash=readSermonStorage(sermonTrashKey);
let sermonTrash=normalizeSermonTrash(storedSermonTrash);
let lastLibraryNotice=null;
function persistSermonTrash(){
  try{localStorage.setItem(sermonTrashKey,JSON.stringify(sermonTrash))}catch{}
}
function pruneSermonTrash(persist=false){
  const before=sermonTrash.length;
  sermonTrash=normalizeSermonTrash(sermonTrash);
  const changed=sermonTrash.length!==before;
  if(changed&&persist)persistSermonTrash();
  return changed;
}
function sermonTrashDaysLeft(item,now=Date.now()){
  const deletedMs=Date.parse(item?.deletedAt||'');
  if(!Number.isFinite(deletedMs))return 0;
  return Math.max(0,Math.ceil((deletedMs+SERMON_TRASH_RETENTION_MS-now)/(24*60*60*1000)));
}
function sermonTrashExpiryLabel(item,now=Date.now()){
  const days=sermonTrashDaysLeft(item,now);
  if(days<=0)return 'Expira hoje';
  return days===1?'Resta 1 dia':`Restam ${days} dias`;
}
function moveSermonToTrash(record){
  if(!record)return false;
  if(activeSermonId===record.id){saveActiveDiagramToSermon();saveSermon();}
  const current=sermonLibrary.find(item=>item.id===record.id)||record;
  const trashed={...current,data:JSON.parse(JSON.stringify(current.data||{})),deletedAt:new Date().toISOString()};
  sermonLibrary=sermonLibrary.filter(item=>item.id!==current.id);
  sermonTrash=normalizeSermonTrash([trashed,...sermonTrash.filter(item=>item.id!==current.id)]);
  try{localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary))}catch{}
  persistSermonTrash();
  if(activeSermonId===current.id){activeDiagramSermonId='';selectSermon(null);}
  lastLibraryNotice={type:'trashed',id:current.id,title:current.title||'Sermão sem título'};
  return true;
}
function restoreSermonFromTrash(id){
  pruneSermonTrash(false);
  const entry=sermonTrash.find(item=>item.id===id);
  if(!entry)return null;
  const restored={...entry,data:JSON.parse(JSON.stringify(entry.data||{}))};
  delete restored.deletedAt;
  if(sermonLibrary.some(item=>item.id===restored.id)){
    restored.id=globalThis.crypto?.randomUUID?.()||`restored-${Date.now()}`;
  }
  sermonTrash=sermonTrash.filter(item=>item.id!==id);
  sermonLibrary.unshift(restored);
  try{localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary))}catch{}
  persistSermonTrash();
  lastLibraryNotice={type:'restored',id:restored.id,title:restored.title||'Sermão sem título'};
  return restored;
}
function permanentlyDeleteSermon(id){
  const before=sermonTrash.length;
  sermonTrash=sermonTrash.filter(item=>item.id!==id);
  if(sermonTrash.length!==before){
    persistSermonTrash();
    if(lastLibraryNotice?.type==='trashed'&&lastLibraryNotice.id===id)lastLibraryNotice=null;
    return true;
  }
  return false;
}
function emptySermonTrash(){
  if(!sermonTrash.length)return false;
  sermonTrash=[];
  persistSermonTrash();
  if(lastLibraryNotice?.type==='trashed')lastLibraryNotice=null;
  return true;
}
function sanitizeSermonLibraryValue(key,value){
  if(key===sermonTrashKey){
    try{
      const serialized=typeof value==='string'?value:JSON.stringify(value),records=JSON.parse(serialized);
      if(!Array.isArray(records))return value;
      const filtered=normalizeSermonTrash(records);
      return filtered.length===records.length?value:typeof value==='string'?JSON.stringify(filtered):filtered;
    }catch{return value}
  }
  if(key!==sermonLibraryKey)return value;
  try{const serialized=typeof value==='string'?value:JSON.stringify(value),records=JSON.parse(serialized);if(!Array.isArray(records))return value;const filtered=records.filter(record=>!isPristineExampleSermon(record));return filtered.length===records.length?value:typeof value==='string'?JSON.stringify(filtered):filtered}catch{return value}
}
try { localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary)); } catch {}
if(Array.isArray(storedSermonTrash)&&storedSermonTrash.length!==sermonTrash.length)persistSermonTrash();
selectSermon(sermonLibrary.find(record=>record.id===localStorage.getItem(activeSermonKey))||sermonLibrary[0]);
let stageRoot=$('sermon-stage');let currentStage=Object.keys(sermonStageMeta)[0]||'observacao',pulpitTimer=null,pulpitAutoScroll=null,pulpitSeconds=0,pulpitFontSize=28;
function saveSermon() {
  if(isAppOfflineReadOnly())return;
  if(!activeSermonId||activeSermonId!==sermonDataOwnerId||!sermonData||typeof sermonData!=='object')return;
  refreshRelatedQuestionLinks();
  const record=sermonLibrary.find(item=>item.id===activeSermonId);
  if(!record)return;
  const title=String(sermonData.sermonTitle||record.title||'Serm\u00e3o sem t\u00edtulo').slice(0,100);
  const keys=Object.keys(sermonData);
  if(record.title===title && keys.length===Object.keys(record.data).length &&
    keys.every(key=>Object.hasOwn(record.data,key)&&Object.is(sermonData[key],record.data[key])))return;
  record.data={...sermonData};
  record.title=title;
  record.updatedAt=new Date().toISOString();
  try {
    localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary));
    localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));
  }catch{}
}
function escapeHtml(value){return String(value||'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}
function maskBrDateInput(input){const caret=input.selectionStart??input.value.length,digitsBefore=(input.value.slice(0,caret).match(/\d/g)||[]).length,digits=input.value.replace(/\D/g,'').slice(0,8);input.value=digits.length>4?`${digits.slice(0,2)}/${digits.slice(2,4)}/${digits.slice(4)}`:digits.length>2?`${digits.slice(0,2)}/${digits.slice(2)}`:digits;const nextCaret=Math.min(input.value.length,digitsBefore+(digitsBefore>2?1:0)+(digitsBefore>4?1:0));input.setSelectionRange(nextCaret,nextCaret)}
function ensurePulpitRecordFields(){const context=document.querySelector('.workspace-context');if(!context)return;let fields=context.querySelector('.pulpit-record-fields');if(!fields){fields=document.createElement('div');fields.className='pulpit-record-fields';fields.setAttribute('aria-label','Identifica\u00e7\u00e3o e registro do serm\u00e3o');fields.innerHTML='<label>Nome do serm\u00e3o<input id="pulpit-sermon-title" placeholder="Nome do serm\u00e3o"></label><label>Passagem / tema<input data-pulpit-record="h_texto" placeholder="Texto b\u00edblico ou tema"></label><label>Local de prega\u00e7\u00e3o<input data-pulpit-record="form_locais" placeholder="Onde ser\u00e1 pregado?"></label><label>Data de prega\u00e7\u00e3o<input type="text" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa" aria-label="Data de prega\u00e7\u00e3o no formato dia, m\u00eas e ano" data-pulpit-record="form_dataPregacao"></label>';context.append(fields);fields.querySelector('#pulpit-sermon-title').addEventListener('input',event=>{sermonData.sermonTitle=event.target.value;document.querySelectorAll('[data-sermon-property="sermonTitle"]').forEach(input=>{if(input!==event.target)input.value=event.target.value});window._syncPulpitViewerTitle?.();saveSermon()});fields.querySelectorAll('[data-pulpit-record]').forEach(input=>input.addEventListener('input',()=>{const key=input.dataset.pulpitRecord;if(key==='form_dataPregacao'){maskBrDateInput(input);const iso=brToIsoDate(input.value);input.setCustomValidity(input.value.trim()&&!iso?'Use o formato dd/mm/aaaa.':'');if(input.value.trim()&&!iso)return;sermonData[key]=iso}else sermonData[key]=input.value;saveSermon()}))}fields.querySelector('#pulpit-sermon-title').value=sermonData.sermonTitle||'';fields.querySelector('[data-pulpit-record="h_texto"]').value=sermonData.h_texto||sermonData.texto||'';fields.querySelector('[data-pulpit-record="form_locais"]').value=sermonData.form_locais||'';fields.querySelector('[data-pulpit-record="form_dataPregacao"]').value=isoToBrDate(sermonData.form_dataPregacao)||sermonData.form_dataPregacao||''}function bookScopedGroups(){
  const groups=[];
  for(const stage of sermonOutlineSource.stages||[]){
    const stageKey=sermonStageAliases[stage.id]||stage.id;
    const stageMode=sermonStageMeta[stageKey]?.passageTabMode||stage.passageTabMode;
    if(stageMode==='passages')continue;
    for(const group of stage.groups||[]){
      if(stageMode==='books'||group.passageTabMode==='books')groups.push({stage,group});
    }
  }
  return groups;
}
function extractBookDataFromRecord(data,book){
  const entries={},repeatCounts={};
  if(!data||!book)return {entries,repeatCounts,filledCount:0};
  let filledCount=0;
  const isFilled=val=>val!==undefined&&val!==null&&val!==''&&val!==false;
  const recordField=(key,val)=>{if(!isFilled(val))return;if(!Object.hasOwn(entries,key))filledCount++;entries[key]=val};
  for(const {group} of bookScopedGroups()){
    const allFields=[...(group.fields||[]),...Object.values(sermonGenreBank(group)).flat()];
    for(const field of allFields){
      if(!field?.id)continue;
      const rawId=String(field.id);
      if(rawId.includes('{n}')){
        const re=new RegExp('^form_'+rawId.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace('\\{n\\}','\\d+')+'::'+book.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$');
        for(const k of Object.keys(data))if(re.test(k))recordField(k,data[k]);
      }else{
        const escId=rawId.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        const escBook=book.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        const re=new RegExp('^form_'+escId+'(?:__\\d+)?::'+escBook+'$');
        for(const k of Object.keys(data))if(re.test(k))recordField(k,data[k]);
        if(data['fieldContext_'+rawId]===book&&Object.hasOwn(data,'form_'+rawId)){
          recordField('form_'+rawId+'::'+book,data['form_'+rawId]);
        }
      }
    }
    if(group.genreBlock){
      const gk='form_genre::'+book;
      if(isFilled(data[gk]))recordField(gk,data[gk]);
    }
    if(group.repeat?.key){
      const rk='repeat_'+group.id;
      if(Number(data[rk])>1)repeatCounts[rk]=Number(data[rk]);
    }
  }
  return {entries,repeatCounts,filledCount};
}
function bookImportSources(book){
  if(!book)return [];
  return (sermonLibrary||[]).filter(record=>record.id!==activeSermonId).map(record=>{
    const {entries,repeatCounts,filledCount}=extractBookDataFromRecord(record.data||{},book);
    return {id:record.id,title:record.title||record.data?.sermonTitle||'Sermão sem título',updatedAt:record.updatedAt||'',entries,repeatCounts,filledCount};
  }).filter(item=>item.filledCount>0).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
}
function openBookImportDialog(book,currentStageName,targetRoot){
  const sources=bookImportSources(book);
  if(!sources.length)return;
  let dialog=document.querySelector('#book-import-dialog');
  if(!dialog){
    document.body.insertAdjacentHTML('beforeend','<dialog id="book-import-dialog" class="structure-manager-dialog" style="max-width:480px;width:calc(100vw - 24px);height:auto;max-height:85dvh;margin:auto;border-radius:12px;"><form method="dialog" class="structure-manager-form" style="padding:20px;gap:14px;"><header style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;"><div><span class="library-eyebrow">IMPORTAR DADOS DO LIVRO</span><h2 id="book-import-title" style="margin:4px 0 0;"></h2></div><button type="button" class="dialog-close" aria-label="Fechar">×</button></header><p id="book-import-desc" style="margin:0;color:var(--muted-foreground);font-size:13px;"></p><label style="display:grid;gap:6px;font-size:13px;font-weight:600;">Sermão de origem<select id="book-import-source" style="min-height:38px;padding:6px 10px;border-radius:8px;border:1px solid var(--border-strong);background:var(--surface);color:var(--foreground);"></select></label><footer style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;"><button type="button" class="quiet-button" id="cancel-book-import">Cancelar</button><button type="button" class="primary" id="confirm-book-import">Importar</button></footer></form></dialog>');
    dialog=document.querySelector('#book-import-dialog');
    dialog.querySelector('.dialog-close').onclick=()=>dialog.close();
    dialog.querySelector('#cancel-book-import').onclick=()=>dialog.close();
  }
  const bookObj=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===book);
  const bookName=displayBookName(bookObj?.name||book);
  dialog.querySelector('#book-import-title').textContent='Importar dados de '+bookName;
  dialog.querySelector('#book-import-desc').textContent=`Escolha o sermão salvo para copiar as respostas de todas as seções referentes a ${bookName}.`;
  const select=dialog.querySelector('#book-import-source');
  select.innerHTML=sources.map(src=>`<option value="${escapeHtml(src.id)}">${escapeHtml(src.title)} (${src.filledCount} ${src.filledCount===1?'campo preenchido':'campos preenchidos'})</option>`).join('');
  dialog.querySelector('#confirm-book-import').onclick=()=>{
    const chosen=sources.find(src=>src.id===select.value)||sources[0];
    if(!chosen)return;
    for(const [k,v] of Object.entries(chosen.entries)){
      sermonData[k]=v;
      if(k==='form_genre::'+book){sermonData.genreSelectionOverrides||={};sermonData.genreSelectionOverrides[k]=true}
    }
    for(const [rk,cnt] of Object.entries(chosen.repeatCounts)){
      sermonData[rk]=Math.max(Number(sermonData[rk])||1,cnt);
    }
    saveSermon();
    const openStages=(dockPanes||[]).filter(pane=>pane.view==='stage'&&sermonStageMeta[pane.stage]);
    if(openStages.length)for(const pane of openStages)renderStage(pane.stage,pane.root);
    else renderStage(currentStageName,targetRoot);
    dialog.close();
    report(`Dados de ${bookName} importados de "${chosen.title}".`);
  };
  dialog.showModal();
}
function alignFormQuestionInputs(root){
  for(const grid of root.querySelectorAll('.form-section-fields, .repeat-item-fields, .genre-questions-fields')){
    const cards=[...grid.children].filter(el=>el.classList?.contains('form-question'));
    for(const card of cards){const ctrl=card.querySelector('.form-question-body > textarea, .form-question-body > select');if(ctrl)ctrl.style.marginTop=''}
    const rows=[];
    for(const card of cards){
      const ctrl=card.querySelector('.form-question-body > textarea, .form-question-body > select');
      if(!ctrl)continue;
      const top=Math.round(card.getBoundingClientRect().top);
      let row=rows.find(r=>Math.abs(r.top-top)<=6);
      if(!row){row={top,entries:[]};rows.push(row)}
      row.entries.push({ctrl,ctrlTop:ctrl.getBoundingClientRect().top});
    }
    for(const row of rows){
      if(row.entries.length<2)continue;
      const maxTop=Math.max(...row.entries.map(e=>e.ctrlTop));
      for(const entry of row.entries){
        const delta=maxTop-entry.ctrlTop;
        if(delta>0.5)entry.ctrl.style.marginTop=`${delta}px`;
      }
    }
  }
}
function renderStage(stage,targetRoot=stageRoot){const root=targetRoot;if(stage==='flow'||(!sermonStageMeta[stage]&&!['sermon-properties','esboco','pulpito'].includes(stage))){renderFlowStage(root);return}if(relatedPreviewLink && root.contains(relatedPreviewLink))relatedQuestionPreview.hidePopover();root.parentElement?.querySelector(':scope > .related-questions-pane')?.remove();ensurePulpitRecordFields();if(root.querySelector('.sermon-viewer')&&stage!=='pulpito')stopPulpitViewer();currentStage=stage;setMode('reader');if(!dockPanes?.length||dockPanes.some(item=>item.root===root&&item.element.classList.contains('dock-pane-focused'))){document.querySelectorAll('.sermon-step[data-stage]').forEach(button=>{const active=button.dataset.stage===stage;button.classList.toggle('active',active);active?button.setAttribute('aria-current','step'):button.removeAttribute('aria-current')});}if(stage==='esboco'){renderPulpit(root);return;}if(stage==='pulpito'){renderPulpitViewer(root);return;}const stageNumber=numberPreparationStage(stage),meta=sermonStageMeta[stage];const sections=(sermonStageSections[stage]||[]).map(index=>renderFormSection(index,stage)).join('');const stagePassages=window._passageTabs||[],passageBookLabel=entry=>displayBookName(apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===entry.book)?.name||entry.bookLabel||entry.label.replace(/\s+\d+$/,''));const configuredPassageMode=sermonStageMeta[stage]?.passageTabMode,passageMode=configuredPassageMode&&configuredPassageMode!=='none'?configuredPassageMode:(!configuredPassageMode&&['leitura-livro','passagem','ouvintes'].includes(stage)?(['passagem','ouvintes'].includes(stage)?'passages':'books'):'none'),passageTabStage=passageMode!=='none',showEveryPassage=passageMode==='passages',stageBooks=showEveryPassage?stagePassages:[...new Map(stagePassages.map(entry=>[entry.book,entry])).values()];const passageTabsMarkup=passageTabStage&&stageBooks.length>1?'<nav class="stage-passage-tabs" role="tablist" aria-label="'+(showEveryPassage?'Passagens abertas':'Livros das passagens do serm&atilde;o')+'">'+stageBooks.map(entry=>'<button type="button" role="tab" title="'+escapeHtml(showEveryPassage?readableReference(passageBookLabel(entry),entry.range?.chapter||entry.chapter,entry.range?.start,entry.range?.end,entry.range?.endChapter||entry.range?.chapter||entry.chapter):passageBookLabel(entry))+'" aria-label="'+(showEveryPassage?'Passagem ':'Livro ')+escapeHtml(showEveryPassage?readableReference(passageBookLabel(entry),entry.range?.chapter||entry.chapter,entry.range?.start,entry.range?.end,entry.range?.endChapter||entry.range?.chapter||entry.chapter):passageBookLabel(entry))+'" aria-selected="'+(showEveryPassage?entry.id===currentPassageId:entry.book===bookSelect.value)+'" class="'+((showEveryPassage?entry.id===currentPassageId:entry.book===bookSelect.value)?'active':'')+'" '+(showEveryPassage?'data-stage-passage="'+escapeHtml(entry.id)+'"':'data-stage-book="'+escapeHtml(entry.book)+'"')+'>' + escapeHtml(showEveryPassage?readableReference(passageBookLabel(entry),entry.range?.chapter||entry.chapter,entry.range?.start,entry.range?.end,entry.range?.endChapter||entry.range?.chapter||entry.chapter):passageBookLabel(entry))+'</button>').join('')+'</nav>':'';const metaFields=stage==='observacao'?`<div class="stage-meta"><label>Texto b&#237;blico ou tema<input data-sermon-field="h_texto" value="${escapeHtml(sermonData.h_texto||sermonData.texto||'')}" placeholder="Ex.: Jo 3:16-18 ou A gra&#231;a de Deus"></label><label>Autor<input data-sermon-field="h_livro" value="${escapeHtml(sermonData.h_livro||sermonData.autor||'')}"></label><label>Data<input type="text" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa" aria-label="Data no formato dia, m?s e ano" data-sermon-field="h_data" value="${escapeHtml(isoToBrDate(sermonData.h_data)||sermonData.h_data||'')}"></label></div>`:'';root.dataset.stage=stage;const dockRecord=dockPanes?.find(item=>item.root===root);if(dockRecord){dockRecord.stage=stage;dockRecord.tab.textContent=stage==='pulpito'?'P\u00falpito':stage==='esboco'?'Esbo\u00e7o':meta.title;const close=dockRecord.element.querySelector('.dock-pane-close');if(close)close.setAttribute('aria-label','Fechar aba '+meta.title);document.querySelectorAll('.sermon-step[data-stage]').forEach(button=>button.classList.toggle('is-open',dockPanes.some(item=>item.view==='stage'&&item.stage===button.dataset.stage)))}const stageHasBookGroup=bookScopedGroups().some(({stage:s})=>(sermonStageAliases[s.id]||s.id)===stage);const activeTab=(window._passageTabs||[]).find(tab=>tab.id===currentPassageId)||(window._passageTabs||[])[0];const activeBook=activeTab?.book||bookSelect?.value||'';const bookImportButton=stageHasBookGroup&&activeBook&&bookImportSources(activeBook).length?`<button type="button" class="quiet-button" data-import-book-data="${escapeHtml(activeBook)}">Importar dados do livro</button>`:'';root.innerHTML=`${passageTabsMarkup}<header class="stage-heading"><div>${stageNumber?`<span class="eyebrow">ETAPA ${stageNumber}</span>`:''}<h1>${meta.title}</h1><p>${meta.intro}</p></div><div class="stage-heading-actions"><span class="stage-save">Salvo neste navegador</span>${bookImportButton}<button id="toggle-stage-fullscreen" class="quiet-button" type="button" aria-label="Abrir etapa em tela cheia"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg>Tela cheia</button></div></header>${metaFields}<div class="stage-fields form-sections">${sections}</div>`;root.querySelector('[data-import-book-data]')?.addEventListener('click',event=>openBookImportDialog(event.currentTarget.dataset.importBookData,stage,root));const profileSelect=root.querySelector('[data-stage-structure-profile]');profileSelect?.addEventListener('change',()=>{const profiles=getStructureProfiles(),profile=profiles.profiles.find(item=>item.id===profileSelect.value);if(!profile)return;sermonData.structureProfileId=profile.id;sermonData.lastWorkspaceTab=stage;profiles.activeId=profile.id;persistStructureProfiles();saveSermon();applySermonProfile(profile.id)});root.querySelectorAll('[data-stage-passage]').forEach(button=>button.onclick=()=>{const entry=(window._passageTabs||[]).find(item=>item.id===button.dataset.stagePassage);if(entry){saveSermon();translationSelect.value=entry.version;bookSelect.value=entry.book;chapterInput.value=entry.chapter;selectedRange=entry.range||null;currentPassageId=entry.id;loadPassage()}});root.querySelectorAll('[data-stage-book]').forEach(button=>button.onclick=()=>{const entry=[...(window._passageTabs||[])].reverse().find(item=>item.book===button.dataset.stageBook);if(entry){saveSermon();translationSelect.value=entry.version;bookSelect.value=entry.book;chapterInput.value=entry.chapter;selectedRange=entry.range||null;currentPassageId=entry.id;loadPassage()}});root.querySelectorAll('[data-section-passage-tab]').forEach(button=>button.onclick=()=>{const id=button.dataset.sectionPassageTab,entry=(window._passageTabs||[]).find(item=>item.id===button.dataset.passageId);if(!entry)return;sermonData.sectionPassageContexts||={};sermonData.sectionPassageContexts[id]=entry.id;saveSermon();renderStage(stage,root)});root.querySelectorAll('textarea[data-sermon-field]').forEach(input=>{const resize=()=>{input.style.height='auto';input.style.height=Math.max(42,input.scrollHeight)+'px'};resize();input.addEventListener('input',resize)});root.querySelectorAll('[data-sermon-field]').forEach(input=>input.addEventListener('input',()=>{document.querySelectorAll('[data-sermon-field="'+input.dataset.sermonField+'"]').forEach(other=>{if(other!==input){if(other.type==='checkbox')other.checked=input.checked;else other.value=input.value}});const key=input.dataset.sermonField;sermonData[key]=input.type==='checkbox'?input.checked:key==='h_data'?(brToIsoDate(input.value)||input.value):input.value;saveSermon();if(key==='form_genre'){const openStages=(dockPanes||[]).filter(pane=>pane.view==='stage'&&sermonStageMeta[pane.stage]);if(openStages.length)for(const pane of openStages)renderStage(pane.stage,pane.root);else renderStage(stage,root)}}));root.querySelectorAll('[data-word-count-for]').forEach(counter=>{const field=root.querySelector('[data-sermon-field="'+counter.dataset.wordCountFor+'"]');const update=()=>{const count=(field.value.trim().match(/\S+/g)||[]).length,min=Number(counter.dataset.minWords),max=Number(counter.dataset.maxWords);counter.textContent=count+' / '+max+' palavras'+(count<min?' · mínimo '+min:'');counter.classList.toggle('in-range',count>=min&&count<=max)};field.addEventListener('input',update);update()});root.querySelectorAll('[data-add-point]').forEach(button=>button.onclick=()=>changePointCount(1,root));root.querySelectorAll('[data-remove-point]').forEach(button=>button.onclick=()=>changePointCount(-1,root));root.querySelectorAll('[data-add-application]').forEach(button=>button.onclick=()=>changeApplicationCount(1,root));root.querySelectorAll('[data-remove-application]').forEach(button=>button.onclick=()=>changeApplicationCount(-1,root));root.querySelectorAll('[data-v2-repeat]').forEach(button=>button.onclick=()=>renderV2Repeat(button.dataset.v2Repeat,Number(button.dataset.delta),root));root.querySelectorAll('[data-remove-repeat-item]').forEach(button=>button.onclick=()=>removeV2RepeatItem(button.dataset.removeRepeatItem,Number(button.dataset.index),root));root.querySelector('#toggle-stage-fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await (root.closest('.dock-pane-body')||root).requestFullscreen()}catch{report('Tela cheia indispon&iacute;vel neste navegador.')}};
  const sectionsRoot=root.querySelector('.stage-fields.form-sections');
  if(sectionsRoot){
    alignFormQuestionInputs(root);
    requestAnimationFrame(()=>alignFormQuestionInputs(root));
    root._alignObserver?.disconnect();
    root._alignObserver=new ResizeObserver(()=>alignFormQuestionInputs(root));
    root._alignObserver.observe(sectionsRoot);
  }
}

function v2PulpitOutline(){const chosen=[['Introdução','introducao'],['Proposição e esboço','esboco'],['Aplicação','aplicacao'],['Corpo do sermão','corpo'],['Conclusão','conclusao'],['Orações','oracao']];return chosen.map(([title,stageId])=>{const stage=sermonOutlineSource.stages.find(item=>item.id===stageId);if(!stage)return null;const lines=[];for(const group of stage.groups||[]){const count=v2RepeatCount(group);for(let i=1;i<=count;i++){for(const field of group.fields||[]){const id=String(field.id).split('{n}').join(String(i)),value=sermonData[sermonFieldKey(id)];if(value===undefined||value===null||value===''||value===false)continue;const label=String(field.label||id).split('{n}').join(String(i));lines.push((field.type==='checkbox'?'☑ ':'')+label+(field.type==='checkbox'?'':'\n'+String(value)))}}}return lines.length?{title,text:lines.join('\n\n')}:null}).filter(Boolean)}
function initialOutlineDraft(){const outline=sermonOutline._v2?v2PulpitOutline():[];return outline.map(item=>`## ${item.title}\n${item.text}`).join('\n\n')}
function pulpitPlainText(node){return String(node?.innerText||node?.textContent||'').replace(/[\r\u200b]/g,'').trim()}

const pulpitViewerSettingsKey='canvas-biblico-pulpit-viewer-settings-v1';
const defaultPulpitWpm=180;
const outlineZoomKey='canvas-biblico-outline-zoom-v1';
const bibleZoomKey='canvas-biblico-bible-zoom-v1';
function clampBibleZoom(value){const num=Number(value);return Number.isFinite(num)?Math.max(50,Math.min(200,Math.round(num))):100}
function shortVersionBadgeLabel(fullLabel,code=''){const raw=String(fullLabel||'').trim();if(raw.includes(' - '))return raw.split(' - ')[0].trim();if(raw&&raw.length<=8)return raw;return offlineVersionId(code).toUpperCase()||raw||'\u2014'}
function applyBibleBadgeLabel(badge,fullLabel,code=''){if(!badge)return;const text=String(fullLabel||'').trim()||'\u2014';badge.textContent=text;badge.dataset.shortLabel=shortVersionBadgeLabel(text,code);badge.title=`Alterar vers\u00e3o b\u00edblica (${text})`;badge.setAttribute('aria-label',`Alterar vers\u00e3o b\u00edblica: ${text}`)}
function syncMobileChapterNav(pane,prevDisabled,nextDisabled){if(!pane)return;const prev=pane.querySelector('[data-bible-nav="prev"]'),next=pane.querySelector('[data-bible-nav="next"]');if(prev)prev.disabled=Boolean(prevDisabled);if(next)next.disabled=Boolean(nextDisabled)}
function syncBibleZoomUI(pane,zoom){if(!pane)return;const clamped=clampBibleZoom(zoom);pane.style.setProperty('--bible-zoom',clamped/100);const slider=pane.querySelector('[data-bible-zoom]'),output=pane.querySelector('[data-bible-zoom-value]');if(slider)slider.value=clamped;if(output){output.value=clamped+'%';output.textContent=clamped+'%'}const minus=pane.querySelector('[data-bible-zoom-step="-10"]'),plus=pane.querySelector('[data-bible-zoom-step="10"]');if(minus)minus.disabled=clamped<=50;if(plus)plus.disabled=clamped>=200}
function bindBibleZoomControls(pane,onChange){if(!pane||pane.dataset.bibleZoomBound)return;pane.dataset.bibleZoomBound='1';const slider=pane.querySelector('[data-bible-zoom]'),output=pane.querySelector('[data-bible-zoom-value]');const commit=next=>{const clamped=clampBibleZoom(next);syncBibleZoomUI(pane,clamped);onChange?.(clamped)};slider?.addEventListener('input',event=>commit(event.target.value));pane.querySelectorAll('[data-bible-zoom-step]').forEach(btn=>btn.addEventListener('click',()=>{const current=clampBibleZoom(slider?.value||100),step=Number(btn.dataset.bibleZoomStep)||0;commit(current+step)}));const reset=()=>commit(100);output?.addEventListener('click',reset);output?.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();reset()}})}
function savedBibleZoom(){const value=Number(readSermonStorage(bibleZoomKey));return value>=50&&value<=200?value:100}
function applyBibleZoom(zoom){const pane=document.querySelector('#stage-bible-pane');if(!pane)return;syncBibleZoomUI(pane,zoom)}
const bibleZoomPane=document.querySelector('#stage-bible-pane');
if(bibleZoomPane?.querySelector('[data-bible-zoom]')){applyBibleZoom(savedBibleZoom());bindBibleZoomControls(bibleZoomPane,zoom=>{try{localStorage.setItem(bibleZoomKey,String(zoom))}catch{}})}

const formatPulpitTime=seconds=>`${Math.floor(seconds/60)}:${String(Math.floor(seconds%60)).padStart(2,'0')}`;
const countPulpitWords=text=>(text.match(/\S+/g)||[]).filter(word=>/[\p{L}\p{N}]/u.test(word)).length;
function bibleReferenceRegex(){const aliases=new Map();const addExact=value=>{const trimmed=String(value||'').trim();if(trimmed)aliases.set(strictRef(trimmed),trimmed)};for(const row of bibleReferenceBooks){for(const value of [row.name,row.id,...(row.altNames||[])])addExact(value)}for(const book of apiBooks){for(const value of [book.name,book.abbrev?.pt,book.abbrev?.en,typeof book.abbrev==='string'?book.abbrev:''])addExact(value)}for(const value of [...aliases.values()]){const plain=value.normalize('NFD').replace(/[\u0300-\u036f]/g,'');const key=strictRef(plain);if(plain!==value&&key&&!aliases.has(key))aliases.set(key,plain)}const escaped=[...aliases.values()].sort((a,b)=>b.length-a.length).map(value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+'));if(!escaped.length)return null;return new RegExp(`(^|[^\\p{L}\\p{N}])(${escaped.join('|')})\\s+(\\d+)(?:\\s*[:.]\\s*(\\d+)(?:\\s*[-–—]\\s*(?:(\\d+)\\s*[:.]\\s*)?(\\d+))?)?(?![\\p{L}\\p{N}])`,'giu')}
function linkifyOutlineAtCaret(reading,noteContext=null){
  const selection=document.getSelection();
  if(!selection?.isCollapsed||!selection.rangeCount||!reading.contains(selection.anchorNode))return;
  const node=selection.anchorNode,offset=selection.anchorOffset;
  if(node.nodeType!==Node.TEXT_NODE||!/[\s\u00a0,;)]$/.test(node.nodeValue.slice(0,offset)))return;
  const marker=document.createElement('span');marker.dataset.caretMarker='true';
  const range=selection.getRangeAt(0).cloneRange();range.insertNode(marker);
  linkifyBibleReferences(reading,noteContext);
  const restored=document.createRange();restored.setStartBefore(marker);restored.collapse(true);
  selection.removeAllRanges();selection.addRange(restored);marker.remove();
}
function relativeBibleReference(raw){
  const text=String(raw||'').trim().replace(/[–—]/g,'-');
  const verse=text.match(/^(?:v(?:s|v)?\.?|vers(?:ículos?|iculos?|os?)\.?)\s*(\d+)(?:\s*-\s*(\d+))?$/iu);
  if(verse)return {kind:'verse',start:Number(verse[1]),end:Number(verse[2]||verse[1])};
  const chapter=text.match(/^(\d+)\s*[:.]\s*(\d+)(?:\s*-\s*(?:(\d+)\s*[:.]\s*)?(\d+))?$/u);
  if(chapter)return {kind:'chapter',chapter:Number(chapter[1]),start:Number(chapter[2]),endChapter:Number(chapter[3]||chapter[1]),end:Number(chapter[4]||chapter[2])};
  return null;
}
function sermonReferenceContexts(){
  const contexts=[];
  if(!standaloneBibleWorkspace)for(const tab of passageTabs){
    const book=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===tab.book)||findApiBook(tab.book);
    if(book)contexts.push({book,chapter:Number(tab.range?.chapter||tab.chapter)});
  }
  const header=String(sermonData.h_texto||sermonData.texto||'');
  const pattern=bibleReferenceRegex();
  if(pattern)for(const match of header.matchAll(pattern)){
    const parsed=parseReference(match[0].slice(match[1].length));
    if(parsed)contexts.push({book:parsed.book,chapter:parsed.chapter});
  }
  if(!contexts.length&&currentPassageId){
    const book=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===bookSelect.value);
    if(book)contexts.push({book,chapter:Number(chapterInput.value)||1});
  }
  return contexts;
}
function pulpitReferenceOptions(raw){
  const normalized=String(raw||'').trim().replace(/[–—]/g,'-');
  const explicit=parseReference(normalized);
  if(explicit)return [{key:'explicit',parsed:explicit,label:readableReference(explicit.book.name,explicit.chapter,explicit.start,explicit.end,explicit.endChapter||explicit.chapter)}];
  const relative=relativeBibleReference(normalized);
  if(!relative||relative.start<1||relative.end<relative.start||relative.end>176)return [];
  const options=new Map();
  for(const context of sermonReferenceContexts()){
    const bookId=bookShortName(context.book),chapter=relative.kind==='verse'?context.chapter:relative.chapter;
    const endChapter=relative.kind==='verse'?chapter:relative.endChapter;if(chapter<1||endChapter<chapter||endChapter>(context.book.chapters||150))continue;
    const key=relative.kind==='verse'?`${bookId}:${chapter}`:bookId;
    const parsed={book:context.book,chapter,start:relative.start,end:relative.end,endChapter};
    options.set(key,{key,parsed,label:relative.kind==='verse'?`${context.book.name} ${chapter}`:context.book.name});
  }
  return [...options.values()];
}
function choosePulpitReference(sidebar,raw,onChange){
  const options=pulpitReferenceOptions(raw),picker=sidebar.querySelector('[data-bible-reference-context]'),label=picker.closest('label');
  if(sidebar.dataset.contextRaw!==raw){sidebar.dataset.contextRaw=raw;sidebar.dataset.contextKey=''}
  label.hidden=options.length<=1;
  picker.replaceChildren();
  if(options.length>1){const prompt=document.createElement('option');prompt.value='';prompt.textContent='Escolha a passagem';picker.append(prompt)}
  for(const option of options){const item=document.createElement('option');item.value=option.key;item.textContent=option.label;picker.append(item)}
  if(options.length===1)sidebar.dataset.contextKey=options[0].key;
  picker.value=sidebar.dataset.contextKey||'';
  picker.onchange=()=>{sidebar.dataset.contextKey=picker.value;onChange()};
  return options.find(option=>option.key===picker.value)?.parsed||null;
}
function linkifyBibleReferences(container,noteContext=null){
  const isNote=!!noteContext;
  const resolveRef=raw=>{
    if(isNote){
      const parsed=parseNoteBibleReference(raw,noteContext.bookName||'',Number(noteContext.chapter)||1);
      if(!parsed)return [];
      return [{key:'note',parsed,label:readableReference(parsed.book.name,parsed.chapter,parsed.start,parsed.end,parsed.endChapter||parsed.chapter)}];
    }
    return pulpitReferenceOptions(raw);
  };
  // Reparse connected reference runs as a whole when a chapter is extended
  // outside an existing link (e.g. <a>1co 1</a>0:31), and unwrap stale edited links.
  for(const link of [...container.querySelectorAll('a.pulpit-bible-reference')]){
    const text=(link.textContent||'').trim();
    const isContinuation=link.dataset.isContinuation==='true';
    const refToCheck=isContinuation?(link.dataset.bibleReference||text):text;
    const parsed=isNote?parseNoteBibleReference(refToCheck,noteContext.bookName||'',Number(noteContext.chapter)||1):parseReference(refToCheck);
    if(isContinuation&&(!text||!/^\d+(?:[:.]\d+)?(?:[-–—]\d+)?$/.test(text))){
      link.replaceWith(document.createTextNode(link.textContent||''));
      continue;
    }
    if(parsed){
      if(!isContinuation)link.dataset.bibleReference=text.replace(/[–—]/g,'-');
      if(isNote){
        link.classList.add('note-bible-reference');
        if(noteContext.bookName)link.dataset.refContextBook=noteContext.bookName;
        if(noteContext.chapter)link.dataset.refContextChapter=String(noteContext.chapter);
      }
      const readable=readableReference(parsed.book.name,parsed.chapter,parsed.start,parsed.end,parsed.endChapter||parsed.chapter);
      link.removeAttribute('title');
      link.setAttribute('aria-label',isNote?`Abrir ${readable} na nota`:`Mostrar texto bíblico: ${readable}`);
    }else if(isNote&&!isContinuation){
      link.replaceWith(document.createTextNode(link.textContent||''));
      continue;
    }
    let next=link.nextSibling;
    if(!next||!(next.nodeType===Node.TEXT_NODE||next.matches?.('a.pulpit-bible-reference')))continue;
    const suffix=next.textContent||'',joined=(link.textContent||'')+suffix;
    if(/^\d/.test(suffix)&&parseReference(joined.trim())){
      const replacement=document.createTextNode(joined);link.replaceWith(replacement);next.remove();
    }
  }
  const fullPattern=bibleReferenceRegex();
  const relativePattern=/(^|[^\p{L}\p{N}])((?:v(?:s|v)?\.?|vers(?:ículos?|iculos?|os?)\.?)\s*\d+(?:\s*[-–—]\s*\d+)?|\d+\s*[:.]\s*\d+(?:\s*[-–—]\s*(?:\d+\s*[:.]\s*)?\d+)?)(?![\p{L}\p{N}])/giu;
  const continuationPattern=/^([\s,;]+)(\d+(?:[:.]\d+)?(?:[-–—]\d+)?)(?![\p{L}\p{N}])/u;
  const walker=document.createTreeWalker(container,NodeFilter.SHOW_TEXT,{acceptNode(node){return node.parentElement?.closest('a,code,pre,button,script,style,[data-no-bible-link]')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT}}),nodes=[];
  while(walker.nextNode())nodes.push(walker.currentNode);
  for(const node of nodes){
    const value=node.nodeValue||'',matches=[];
    for(const [pattern,explicit] of [[fullPattern,true],[relativePattern,false]]){
      if(!pattern)continue;
      for(const match of value.matchAll(pattern)){
        const start=match.index+match[1].length,raw=match[0].slice(match[1].length);
        matches.push({start,end:match.index+match[0].length,raw,explicit});
      }
    }
    const previous=node.previousSibling?.nodeType===Node.ELEMENT_NODE?node.previousSibling:null;
    let seedContext=null;
    if(previous?.matches?.('.pulpit-bible-reference')){
      seedContext=resolveRef(previous.dataset.bibleReference)[0]?.parsed||null;
      if(seedContext){
        const continuation=value.match(continuationPattern);
        if(continuation){
          const raw=continuation[2],reference=bookShortName(seedContext.book)+' '+(raw.includes(':')||raw.includes('.')?raw:seedContext.chapter+':'+raw);
          if(parseReference(reference))matches.push({start:continuation[1].length,end:continuation[0].length,raw,reference,explicit:true,continuation:true});
        }
      }
    }
    matches.sort((a,b)=>a.start-b.start||b.end-a.end||Number(b.explicit)-Number(a.explicit));
    const fragment=document.createDocumentFragment();let cursor=0,changed=false,lastParsed=seedContext;
    const emitLink=(raw,reference,options,isCont)=>{
      const link=document.createElement('a');
      link.className=isNote?'pulpit-bible-reference note-bible-reference':'pulpit-bible-reference';
      link.href='#';
      link.dataset.bibleReference=reference.replace(/[–—]/g,'-');
      if(isCont)link.dataset.isContinuation='true';
      if(isNote){
        if(noteContext.bookName)link.dataset.refContextBook=noteContext.bookName;
        if(noteContext.chapter)link.dataset.refContextChapter=String(noteContext.chapter);
      }
      link.textContent=raw;
      const title=options.length===1?options[0].label:`Escolher passagem para ${raw}`;
      link.setAttribute('aria-label',isNote?`Abrir ${title} na nota`:`Mostrar texto bíblico: ${title}`);
      return link;
    };
    const consumeContinuations=fromIndex=>{
      let pos=fromIndex;
      while(lastParsed){
        const rest=value.slice(pos);
        const cont=rest.match(/^([\s,;]+)(\d+(?:[:.]\d+)?(?:[-–—]\d+)?)(?![\p{L}\p{N}])/u);
        if(!cont||!/[,;]/.test(cont[1]))break;
        const contRaw=cont[2],contRef=bookShortName(lastParsed.book)+' '+(contRaw.includes(':')||contRaw.includes('.')?contRaw:lastParsed.chapter+':'+contRaw);
        const contOptions=resolveRef(contRef);
        if(!contOptions.length)break;
        fragment.append(document.createTextNode(cont[1]));
        fragment.append(emitLink(contRaw,contRef,contOptions,true));
        lastParsed=contOptions[0]?.parsed||lastParsed;
        pos+=cont[0].length;
        changed=true;
      }
      return pos;
    };
    for(const match of matches){
      if(match.start<cursor)continue;
      const refValue=match.reference||match.raw;
      const options=resolveRef(refValue);
      if(!options.length)continue;
      fragment.append(document.createTextNode(value.slice(cursor,match.start)));
      fragment.append(emitLink(match.raw,refValue,options,!!match.continuation));
      lastParsed=options[0]?.parsed||null;
      cursor=consumeContinuations(match.end);
      changed=true;
    }
    if(changed){fragment.append(document.createTextNode(value.slice(cursor)));node.replaceWith(fragment)}
  }
}
function ensurePulpitBibleReferenceSidebar(root){const pane=root.closest('.dock-pane-body');if(!pane)return null;let sidebar=pane.querySelector(':scope > .pulpit-bible-reference-sidebar');if(!sidebar){sidebar=document.createElement('aside');sidebar.className='pulpit-bible-reference-sidebar';sidebar.hidden=true;sidebar.setAttribute('aria-label','Texto da referência bíblica');sidebar.innerHTML='<header><div><strong data-bible-reference-title>Referência bíblica</strong><label class="pulpit-reference-context-picker" hidden>Passagem<select data-bible-reference-context aria-label="Passagem desta referência"></select></label><label class="pulpit-reference-version-picker">Versão<select data-bible-reference-version-select aria-label="Versão do texto bíblico"></select></label></div><button type="button" data-bible-reference-close aria-label="Fechar texto bíblico">×</button></header><div class="pulpit-bible-reference-content" aria-live="polite"></div>';const select=sidebar.querySelector('[data-bible-reference-version-select]');for(const option of translationSelect.options)select.append(option.cloneNode(true));select.value=translationSelect.value;select.onchange=()=>{sidebar.dataset.version=select.value;openPulpitBibleReference(sidebar.dataset.reference,root)};sidebar.querySelector('[data-bible-reference-close]').onclick=()=>{sidebar.hidden=true};pane.append(sidebar)}return sidebar}
function hidePulpitBibleReferencePopup(root=stageRoot){const viewer=root?.querySelector?.('.sermon-viewer');const popup=viewer?.querySelector(':scope > .pulpit-bible-reference-popup');if(popup){popup.hidden=true;delete popup._activeAnchor;delete popup._contextKey}}
function positionPulpitBibleReferencePopup(popup,anchor,viewer){
  if(!popup||!anchor?.isConnected||!viewer||popup.hidden)return;
  const vr=viewer.getBoundingClientRect();
  const ar=anchor.getBoundingClientRect();
  const margin=10,gap=8;
  const maxWidth=Math.max(200,vr.width-margin*2);
  popup.style.maxWidth=`${Math.min(360,maxWidth)}px`;
  popup.style.left=`${margin}px`;
  popup.style.top=`${margin}px`;
  const pr=popup.getBoundingClientRect();
  let left=ar.left-vr.left+(ar.width-pr.width)/2;
  left=Math.max(margin,Math.min(left,vr.width-pr.width-margin));
  const belowTop=ar.bottom-vr.top+gap;
  const aboveTop=ar.top-vr.top-pr.height-gap;
  let top=belowTop+pr.height<=vr.height-margin?belowTop:(aboveTop>=margin?aboveTop:Math.max(margin,vr.height-pr.height-margin));
  popup.style.left=`${Math.round(left)}px`;
  popup.style.top=`${Math.round(top)}px`;
}
function ensurePulpitBibleReferencePopup(root){
  const viewer=root?.querySelector?.('.sermon-viewer');if(!viewer)return null;
  let popup=viewer.querySelector(':scope > .pulpit-bible-reference-popup');
  if(!popup){
    popup=document.createElement('div');
    popup.className='pulpit-bible-reference-popup';
    popup.hidden=true;
    popup.setAttribute('role','dialog');
    popup.setAttribute('aria-modal','false');
    popup.setAttribute('aria-label','Texto da referência bíblica');
    popup.innerHTML='<header class="pulpit-ref-popup-header"><div class="pulpit-ref-popup-heading"><strong data-bible-reference-title>Referência bíblica</strong><div class="pulpit-ref-popup-controls"><label class="pulpit-reference-context-picker" hidden>Passagem<select data-bible-reference-context aria-label="Passagem desta referência"></select></label><label class="pulpit-reference-version-picker"><select data-bible-reference-version-select aria-label="Versão do texto bíblico"></select></label></div></div><button type="button" class="pulpit-ref-popup-close" data-bible-reference-close aria-label="Fechar texto bíblico">×</button></header><div class="pulpit-ref-popup-body" aria-live="polite"></div>';
    popup.querySelector('[data-bible-reference-close]').onclick=event=>{event.stopPropagation();popup.hidden=true;delete popup._activeAnchor};
    popup.addEventListener('click',event=>event.stopPropagation());
    popup.addEventListener('wheel',event=>event.stopPropagation(),{passive:true});
    popup.addEventListener('touchmove',event=>event.stopPropagation(),{passive:true});
    viewer.append(popup);
  }
  return popup;
}
async function openPulpitBibleReference(raw,root=stageRoot,anchor=null){
  const viewer=root?.querySelector?.('.sermon-viewer');
  const popup=viewer?ensurePulpitBibleReferencePopup(root):null;
  const host=popup||ensurePulpitBibleReferenceSidebar(root);
  if(!host)return;
  if(popup&&anchor&&!popup.hidden&&popup._activeAnchor===anchor){
    popup.hidden=true;
    delete popup._activeAnchor;
    return;
  }
  if(popup){
    // Never leave the old sidebar open while viewing in Pulpit mode.
    root.closest('.dock-pane-body')?.querySelector(':scope > .pulpit-bible-reference-sidebar')?.setAttribute('hidden','');
    popup._activeAnchor=anchor||popup._activeAnchor||null;
  }
  host.hidden=false;host.dataset.mode='read';host.dataset.reference=raw;
  const versionSelect=host.querySelector('[data-bible-reference-version-select]');
  versionSelect.replaceChildren(...[...translationSelect.options].map(option=>option.cloneNode(true)));
  versionSelect.value=host.dataset.version||translationSelect.value;
  versionSelect.onchange=()=>{host.dataset.version=versionSelect.value;openPulpitBibleReference(raw,root,null)};
  const parsed=choosePulpitReference(host,raw,()=>openPulpitBibleReference(raw,root,null));
  root.querySelectorAll('.viewer-sidebar.open').forEach(panel=>panel.classList.remove('open'));
  const content=host.querySelector(popup?'.pulpit-ref-popup-body':'.pulpit-bible-reference-content'),request=String((Number(host.dataset.request)||0)+1);
  host.dataset.request=request;content.replaceChildren();content.removeAttribute('aria-busy');
  const reposition=()=>{if(popup&&viewer)requestAnimationFrame(()=>positionPulpitBibleReferencePopup(popup,popup._activeAnchor,viewer))};
  if(!parsed){
    host.querySelector('[data-bible-reference-title]').textContent=raw;
    content.textContent=pulpitReferenceOptions(raw).length?'Escolha acima a passagem desta referência.':'Selecione uma passagem do sermão para identificar esta referência.';
    reposition();
    return;
  }
  const title=readableReference(parsed.book.name,parsed.chapter,parsed.start,parsed.end,parsed.endChapter||parsed.chapter),version=versionSelect.value;
  host.querySelector('[data-bible-reference-title]').textContent=title;
  const bookId=parsed.book.abbrev?.pt||parsed.book.abbrev,lastChapter=parsed.endChapter||parsed.chapter;
  if(parsed.book.chapters&&lastChapter>parsed.book.chapters){content.textContent='A referência ultrapassa o último capítulo do livro.';reposition();return}
  content.textContent='Carregando…';
  content.setAttribute('aria-busy','true');
  reposition();
  try{
    const verses=[];
    for(let chapter=parsed.chapter;chapter<=lastChapter;chapter++){
      const data=await fetchChapter(version,bookId,chapter);
      if(host.dataset.request!==request)return;
      for(const verse of data.verses||[]){const number=Number(verse.number??verse.verse);if(!verse.text||chapter===parsed.chapter&&parsed.start&&number<parsed.start||chapter===lastChapter&&parsed.end&&number>parsed.end)continue;verses.push({chapter,number,text:verse.text})}
    }
    if(!verses.length)throw new Error('Nenhum versículo encontrado.');
    const fragment=document.createDocumentFragment();
    for(const verse of verses){const p=document.createElement('p'),sup=document.createElement('sup');sup.textContent=`${verse.chapter}:${verse.number}`;p.append(sup,document.createTextNode(' '+verse.text));fragment.append(p)}
    content.replaceChildren(fragment);
  }catch(error){if(host.dataset.request===request)content.textContent=error.status===401?'N\u00e3o foi poss\u00edvel autenticar a consulta. Entre novamente e confira a chave compartilhada.':error.status===403?'A chave compartilhada n\u00e3o inclui esta tradu\u00e7\u00e3o.':error.status===429?'Limite da API atingido. Tente novamente mais tarde.':'Não foi possível carregar o texto bíblico dessa referência.'}
  finally{if(host.dataset.request===request){content.removeAttribute('aria-busy');reposition()}}
}
async function getPulpitReferenceVerses(parsed,version){const bookId=parsed.book.abbrev?.pt||parsed.book.abbrev,lastChapter=parsed.endChapter||parsed.chapter;if(parsed.book.chapters&&lastChapter>parsed.book.chapters)throw new Error('O intervalo ultrapassa o último capítulo do livro.');const verses=[];for(let chapter=parsed.chapter;chapter<=lastChapter;chapter++){const data=await fetchChapter(version,bookId,chapter);for(const verse of data.verses||[]){const number=Number(verse.number??verse.verse);if(!verse.text||chapter===parsed.chapter&&parsed.start&&number<parsed.start||chapter===lastChapter&&parsed.end&&number>parsed.end)continue;verses.push({chapter,number,text:verse.text})}}if(!verses.length)throw new Error('Nenhum versículo encontrado.');return verses}
async function openOutlineReferenceInserter(raw,reading,anchor){
  const sidebar=ensurePulpitBibleReferenceSidebar(reading);if(!sidebar)return;
  sidebar.dataset.mode='insert';sidebar.hidden=false;
  const heading=sidebar.querySelector('[data-bible-reference-title]'),content=sidebar.querySelector('.pulpit-bible-reference-content');
  const unlink=document.createElement('button');unlink.type='button';unlink.textContent='Remover link';unlink.dataset.unlinkReference='';unlink.disabled=!anchor?.isConnected;
  unlink.onclick=()=>{const span=document.createElement('span');span.dataset.noBibleLink='true';span.textContent=anchor.textContent;anchor.replaceWith(span);saveOutlineEditor(reading,true);sidebar.hidden=true};
  const parsed=choosePulpitReference(sidebar,raw,()=>openOutlineReferenceInserter(raw,reading,anchor));
  if(!parsed){heading.textContent=raw;content.textContent=pulpitReferenceOptions(raw).length?'Escolha acima a passagem desta referência.':'Selecione uma passagem do sermão para identificar esta referência.';content.append(unlink);return}
  heading.textContent=`Inserir ${readableReference(parsed.book.name,parsed.chapter,parsed.start,parsed.end,parsed.endChapter||parsed.chapter)}`;
  let savedRange=document.createRange(),selection=document.getSelection();
  if(anchor?.isConnected){savedRange.setStartAfter(anchor);savedRange.collapse(true)}
  else if(selection?.rangeCount&&reading.contains(selection.getRangeAt(0).commonAncestorContainer))savedRange=selection.getRangeAt(0).cloneRange();
  else{savedRange.selectNodeContents(reading);savedRange.collapse(false)}
  const form=document.createElement('div');form.className='pulpit-reference-insert';
  const label=document.createElement('label');label.textContent='Versão bíblica';
  const version=document.createElement('select');version.setAttribute('aria-label','Versão bíblica para inserir');
  for(const option of translationSelect.options)version.append(option.cloneNode(true));version.value=translationSelect.value;
  const preview=document.createElement('div');preview.className='pulpit-reference-preview';preview.setAttribute('aria-live','polite');
  const insert=document.createElement('button');insert.type='button';insert.className='primary';insert.textContent='Inserir no esboço';insert.disabled=true;
  form.append(unlink,label,version,preview,insert);content.replaceChildren(form);
  let loadedVerses=[],request=0;
  const load=async()=>{const current=++request;preview.textContent='Carregando texto bíblico…';insert.disabled=true;try{loadedVerses=await getPulpitReferenceVerses(parsed,version.value);if(current!==request)return;preview.textContent=loadedVerses.map(verse=>`${verse.chapter}:${verse.number} ${verse.text}`).join(' ');insert.disabled=false}catch(error){if(current===request)preview.textContent=error.message||'Não foi possível carregar essa referência.'}};
  version.onchange=load;
  insert.onclick=()=>{if(!loadedVerses.length)return;const quote=loadedVerses.map(verse=>verse.text).join(' ');reading.focus();const currentSelection=document.getSelection();currentSelection?.removeAllRanges();currentSelection?.addRange(savedRange);document.execCommand('insertText',false,` — “${quote}”`);saveOutlineEditor(reading);linkifyBibleReferences(reading);sidebar.hidden=true};
  load();
}
function normalizePulpitWpm(value){
  const rate=Number(value);
  return rate>=20&&rate<=500?rate:defaultPulpitWpm;
}
function savedPulpitWpm(){return normalizePulpitWpm(readSermonStorage(pulpitViewerSettingsKey)?.wpm);}
function savedOutlineZoom(){
  const value=Number(readSermonStorage(outlineZoomKey));
  return value>=50&&value<=200?value:100;
}

function updateOutlineStats(reading,wpm=savedPulpitWpm()){
  const footer=reading.closest('.sermon-stage')?.querySelector('.outline-statusbar');
  if(!footer)return;
  const words=countPulpitWords(pulpitPlainText(reading));
  const duration=formatPulpitTime(Math.ceil(words/wpm*60));
  footer.querySelector('[data-outline-words]').value=`${words.toLocaleString('pt-BR')} ${words===1?'palavra':'palavras'}`;
  footer.querySelector('[data-outline-time]').value=`Tempo estimado: ${duration} · ${wpm} ppm`;
}

function applyOutlineZoom(root,zoom){
  root.style.setProperty('--outline-zoom',zoom/100);
  root.querySelector('[data-outline-zoom]').value=zoom;
  root.querySelector('[data-outline-zoom-value]').value=zoom+'%';
}

function mountOutlineChrome(root,toolbar,reading){
  const tabBar=root.closest('.dock-pane')?.querySelector('.dock-pane-bar');
  tabBar?.querySelector('.pulpit-editor-toolbar')?.remove();
  root.insertBefore(toolbar,root.firstChild);
  if(tabBar){
    let printButton=toolbar.querySelector('.outline-print-button');
    if(!printButton){printButton=document.createElement('button');printButton.type='button';printButton.className='outline-print-button';printButton.title='Imprimir ou salvar como PDF';printButton.setAttribute('aria-label','Imprimir ou salvar o esboço como PDF');printButton.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7zM17 12h.01"></path></svg>';printButton.onclick=()=>window.print();toolbar.append(printButton)}
  }
  updateOutlineStats(reading);
  applyOutlineZoom(root,savedOutlineZoom());
  root.querySelector('[data-outline-zoom]').addEventListener('input',event=>{
    const zoom=Number(event.target.value);
    try{localStorage.setItem(outlineZoomKey,String(zoom));}catch{}
    for(const panel of document.querySelectorAll('.sermon-stage:has(.outline-statusbar)')) applyOutlineZoom(panel,zoom);
  });
  root.querySelector('[data-outline-zoom-value]').addEventListener('click',()=>{
    try{localStorage.setItem(outlineZoomKey,'100')}catch{}
    for(const panel of document.querySelectorAll('.sermon-stage:has(.outline-statusbar)')) applyOutlineZoom(panel,100);
  });
}

document.addEventListener('change',event=>{if(event.target instanceof HTMLSelectElement)requestAnimationFrame(()=>event.target.blur())});

function refreshOutlineTimes(wpm=savedPulpitWpm()){
  for(const reading of document.querySelectorAll('.sermon-stage .pulpit-reading[contenteditable="true"]')) updateOutlineStats(reading,wpm);
}
window.addEventListener('storage',event=>{
  if(event.key===bibleZoomKey)applyBibleZoom(savedBibleZoom());
  if(event.key===pulpitViewerSettingsKey)refreshOutlineTimes();
  if(event.key===outlineZoomKey){
    const zoom=savedOutlineZoom();
    for(const panel of document.querySelectorAll('.sermon-stage:has(.outline-statusbar)')) applyOutlineZoom(panel,zoom);
  }
});
function sanitizeOutlineHtml(html){const parsed=new DOMParser().parseFromString(String(html||''),'text/html'),allowed=new Set(['P','DIV','BR','HR','PRE','CODE','H1','H2','H3','H4','H5','H6','STRONG','B','EM','I','U','S','STRIKE','DEL','SUP','SUB','UL','OL','LI','BLOCKQUOTE','MARK','SPAN']);const clean=node=>{for(const child of [...node.children]){if(!allowed.has(child.tagName)){child.replaceWith(document.createTextNode(child.textContent||''));continue}for(const attr of [...child.attributes]){if(attr.name==='data-no-bible-link'&&child.tagName==='SPAN')continue;if(attr.name==='style'&&/^(?:(?:color|background-color):\s*(#[\da-f]{3,8}|rgb\([\d\s%,.]+\)|[a-z]+)|text-align:\s*(?:left|center|right|justify))(?:\s*;\s*(?:(?:color|background-color):\s*(?:#[\da-f]{3,8}|rgb\([\d\s%,.]+\)|[a-z]+)|text-align:\s*(?:left|center|right|justify)))*\s*;?$/i.test(attr.value))continue;child.removeAttribute(attr.name)}clean(child)}};clean(parsed.body);return parsed.body.innerHTML.replace(/\u200b/g,'')}
let outlineSaveTimer=0,outlineViewerFrame=0;
function saveOutlineEditor(editor,immediate=false){
  if(isAppOfflineReadOnly())return;
  if(!activeSermonId||activeSermonId!==sermonDataOwnerId)return;
  sermonData.sermonOutlineHtml=sanitizeOutlineHtml(editor.innerHTML);
  sermonData.sermonOutlineText=pulpitPlainText(editor);
  updateOutlineStats(editor);
  cancelAnimationFrame(outlineViewerFrame);outlineViewerFrame=requestAnimationFrame(()=>window._updatePulpitViewerOutline?.(sermonData.sermonOutlineHtml));
  clearTimeout(outlineSaveTimer);outlineSaveTimer=0;
  if(immediate)saveSermon();
  else outlineSaveTimer=setTimeout(()=>{outlineSaveTimer=0;saveSermon()},250);
}
function renderPulpit(targetRoot=stageRoot){const root=targetRoot;ensurePulpitRecordFields();if(!Object.prototype.hasOwnProperty.call(sermonData,'sermonOutlineText'))sermonData.sermonOutlineText=initialOutlineDraft();if(!sermonData.sermonOutlineHtml)sermonData.sermonOutlineHtml=markdownOutlineHtml(sermonData.sermonOutlineText);const html=sanitizeOutlineHtml(sermonData.sermonOutlineHtml);root.innerHTML=`<div class="pulpit-editor-toolbar" role="toolbar" aria-label="Ferramentas de edi&#231;&#227;o do esbo&#231;o"><div class="toolbar-group" role="group" aria-label="Formata&#231;&#227;o em linha"><button type="button" data-command="bold" title="Negrito" aria-label="Negrito" aria-pressed="false"><b>B</b></button><button type="button" data-command="italic" title="It&#225;lico" aria-label="It&#225;lico" aria-pressed="false"><i>I</i></button><button type="button" data-command="underline" title="Sublinhar" aria-label="Sublinhar" aria-pressed="false"><u>U</u></button><button type="button" data-command="strikeThrough" title="Tachado" aria-label="Tachado" aria-pressed="false"><s>S</s></button></div><span class="pulpit-toolbar-divider" aria-hidden="true"></span><div class="toolbar-group pulpit-block-tools" role="group" aria-label="Blocos e listas"><button type="button" data-command="formatBlock" data-value="h1" title="Aplicar título" aria-label="Aplicar título"><strong>H</strong></button><button type="button" data-command="formatBlock" data-value="blockquote" title="Formatar como cita&ccedil;&atilde;o" aria-label="Formatar como cita&ccedil;&atilde;o"><span aria-hidden="true">❝</span></button><button type="button" data-command="insertUnorderedList" title="Lista com marcadores" aria-label="Lista com marcadores"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/></svg></button><button type="button" data-command="insertOrderedList" title="Lista numerada" aria-label="Lista numerada"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 5h1v3M4 11c0-1 2-1 2 0 0 .7-2 1-2 2h2M4 17c0-1 2-1 2 0 0 .5-.4.8-1 .9.6.1 1 .4 1 1 0 1-2 1-2 0"/></svg></button><button type="button" data-command="indent" title="Aumentar recuo" aria-label="Aumentar recuo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5h9M11 9h9M11 15h9M11 19h9M4 8l4 4-4 4"/></svg></button><button type="button" data-command="outdent" title="Diminuir recuo" aria-label="Diminuir recuo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5h9M11 9h9M11 15h9M11 19h9M8 8l-4 4 4 4"/></svg></button><button type="button" data-command="insertHorizontalRule" title="Inserir linha divis&oacute;ria" aria-label="Inserir linha divis&oacute;ria"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M7 7h10M7 17h10"/></svg></button></div><span class="pulpit-toolbar-divider" aria-hidden="true"></span><div class="toolbar-group" role="group" aria-label="Cores do texto"><label class="outline-color-control" title="Cor do texto" aria-label="Cor do texto"><span>A</span><input type="color" id="outline-text-color" value="#26332a" aria-label="Cor do texto"></label><label class="outline-highlight-control" title="Cor do realce" aria-label="Cor do realce"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16 9-9 4 4-9 9H4zM12 8l3-3 4 4-3 3M4 21h16"/></svg><input type="color" id="outline-highlight-color" value="#ffe793" aria-label="Cor do realce"></label></div><span class="pulpit-toolbar-divider" aria-hidden="true"></span><div class="toolbar-group" role="group" aria-label="Alinhamento"><button type="button" data-command="justifyLeft" title="Alinhar &agrave; esquerda" aria-label="Alinhar &agrave; esquerda" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 10h11M4 14h16M4 18h11"/></svg></button><button type="button" data-command="justifyCenter" title="Centralizar" aria-label="Centralizar" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 10h10M4 14h16M7 18h10"/></svg></button><button type="button" data-command="justifyRight" title="Alinhar &agrave; direita" aria-label="Alinhar &agrave; direita" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M9 10h11M4 14h16M9 18h11"/></svg></button></div><span class="pulpit-toolbar-divider" aria-hidden="true"></span><div class="toolbar-group" role="group" aria-label="Hist&oacute;rico e limpeza"><button type="button" data-command="undo" title="Desfazer" aria-label="Desfazer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h9a7 7 0 0 1 7 7v2"/></svg></button><button type="button" data-command="redo" title="Refazer" aria-label="Refazer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9h-9a7 7 0 0 0-7 7v2"/></svg></button><button type="button" id="outline-clear-format" title="Limpar formata&#231;&#227;o" aria-label="Limpar formata&#231;&#227;o"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 15 7-7 8 8-4 4H8zM9 10l7 8m1-11 3 3M4 21h16"/></svg></button></div></div><div class="pulpit-editor-layout"><article class="pulpit-reading" id="pulpit-reading" data-reader-theme="paper" contenteditable="true" role="textbox" aria-label="Esbo&#231;o do serm&#227;o" aria-multiline="true" data-placeholder="Escreva aqui o esbo&#231;o do serm&#227;o">${html}</article></div><footer class="outline-statusbar" aria-label="Estat?sticas e zoom do esbo?o"><div class="outline-metrics"><output data-outline-words aria-live="off"></output><output data-outline-time aria-live="off"></output></div><label class="outline-zoom">Zoom <input type="range" min="50" max="200" step="5" value="100" data-outline-zoom aria-label="Zoom do esbo?o em porcentagem"><output data-outline-zoom-value>100%</output></label></footer>`;const reading=root.querySelector('#pulpit-reading'),toolbar=root.querySelector('.pulpit-editor-toolbar'),updateToolbarState=()=>toolbar.querySelectorAll('[data-command][aria-pressed]').forEach(button=>{try{button.setAttribute('aria-pressed',String(document.queryCommandState(button.dataset.command)))}catch{button.setAttribute('aria-pressed','false')}});linkifyBibleReferences(reading);reading.addEventListener('click',event=>{const link=event.target.closest('.pulpit-bible-reference');if(!link)return;event.preventDefault();event.stopPropagation();openOutlineReferenceInserter(link.dataset.bibleReference,reading,link)});reading.addEventListener('input',event=>{saveOutlineEditor(reading);if(!event.isComposing){linkifyOutlineAtCaret(reading);saveOutlineEditor(reading)}});reading.addEventListener('blur',()=>{saveOutlineEditor(reading,true);linkifyBibleReferences(reading)});reading.addEventListener('keyup',updateToolbarState);reading.addEventListener('mouseup',updateToolbarState);toolbar.querySelectorAll('[data-command]').forEach(button=>{button.onmousedown=event=>event.preventDefault();button.onclick=()=>{reading.focus();if(button.dataset.command==='foreColor'||button.dataset.command==='hiliteColor')document.execCommand('styleWithCSS',false,true);document.execCommand(button.dataset.command,false,button.dataset.command==='hiliteColor'?toolbar.querySelector('#outline-highlight-color').value:(button.dataset.value||null));saveOutlineEditor(reading);updateToolbarState()}});toolbar.querySelector('#outline-text-color').oninput=event=>{toolbar.style.setProperty('--outline-color',event.target.value);reading.focus();document.execCommand('styleWithCSS',false,true);document.execCommand('foreColor',false,event.target.value);saveOutlineEditor(reading)};toolbar.querySelector('#outline-highlight-color').oninput=event=>{toolbar.style.setProperty('--highlight-color',event.target.value);reading.focus();document.execCommand('styleWithCSS',false,true);document.execCommand('hiliteColor',false,event.target.value);saveOutlineEditor(reading)};toolbar.querySelector('#outline-clear-format').onclick=()=>{reading.focus();document.execCommand('removeFormat',false,null);document.execCommand('formatBlock',false,'p');saveOutlineEditor(reading)};enableOutlineMarkdown(reading);mountOutlineChrome(root,toolbar,reading);initMobileToolbarCategories(toolbar,['Texto','Blocos','Cor','Alinhar','Mais'],'below');}
let activePulpitViewerCleanup=null;
function stopPulpitViewer(){if(activePulpitViewerCleanup){activePulpitViewerCleanup();activePulpitViewerCleanup=null}document.querySelectorAll('.pulpit-bible-reference-sidebar').forEach(sidebar=>sidebar.hidden=true)}
function renderPulpitViewer(targetRoot=stageRoot){stopPulpitViewer();const root=targetRoot,storageKey=pulpitViewerSettingsKey,defaults={theme:document.body.classList.contains('dark-theme')?'dark':'light',displayMode:'slides',fontFamily:'serif',fontSize:2,lineHeight:'loose',textAlign:'left',contentWidth:'standard',wpm:defaultPulpitWpm};let settings={...defaults};try{settings={...settings,...JSON.parse(localStorage.getItem(storageKey)||'{}')}}catch{}settings.theme=document.body.classList.contains('dark-theme')?'dark':'light';settings.displayMode='scroll';settings.textAlign='left';settings.zoom=Number(settings.zoom)||100;settings.wpm=normalizePulpitWpm(settings.wpm);const source=sanitizeOutlineHtml(sermonData.sermonOutlineHtml||markdownOutlineHtml(sermonData.sermonOutlineText||'')),parse=html=>{const temp=document.createElement('div');temp.innerHTML=html;
let paragraph=null;
for(const node of [...temp.childNodes]){
  const block=node.nodeType===Node.ELEMENT_NODE&&/^(P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|PRE|HR|TABLE)$/.test(node.tagName);
  if(block){paragraph=null;continue}
  if(node.nodeType===Node.TEXT_NODE&&!node.textContent.trim()&&!paragraph){node.remove();continue}
  if(!paragraph){paragraph=document.createElement('p');temp.insertBefore(paragraph,node)}
  paragraph.append(node);
}
for(const paragraph of [...temp.querySelectorAll('p')]){const match=paragraph.textContent.trim().match(/^(\/|[\p{Extended_Pictographic}\u2190-\u21ff])\s*/u);if(match){const callout=document.createElement('div');callout.className='pulpit-callout';callout.innerHTML=`<span>${escapeHtml(match[1])}</span><div>${paragraph.innerHTML.replace(/^(?:\/|[\p{Extended_Pictographic}\u2190-\u21ff])\s*/u,'')}</div>`;paragraph.replaceWith(callout)}}return [...temp.children]};let rawElements=parse(source);let currentSlide=0,overallSeconds=0,pageSeconds=0,pageTimeHistory={},timerInterval=null,clockInterval=null,autoFrame=0,isTimerRunning=false,isAutoScrolling=false;const outlineHeading=()=>rawElements.find(el=>el.tagName?.toLowerCase()==='h1')?.textContent?.trim(),viewerTitle=()=>String(sermonData.sermonTitle||outlineHeading()||sermonData.h_texto||sermonData.texto||'Serm\u00e3o').trim()||'Serm\u00e3o',slidesFromRaw=()=>{if(settings.displayMode==='scroll')return [rawElements];const slides=[];let current=[];for(const el of rawElements){if(el.tagName.toLowerCase()==='h1'&&current.length){slides.push(current);current=[]}current.push(el)}if(current.length)slides.push(current);return slides.length?slides:[[]]};let slides=slidesFromRaw();root.classList.add('pulpit-viewer-stage');root.innerHTML=`<section class="sermon-viewer theme-${settings.theme}" aria-label="Modo p\u00falpito"><header class="sermon-viewer-header"><div class="sermon-viewer-header-start"><span class="viewer-clock" id="viewer-clock"></span><span class="viewer-offline-badge"${isAppOfflineReadOnly()?'':' hidden'} title="Modo offline — somente visualização" aria-live="polite"><span class="sync-status-dot" aria-hidden="true"></span><span>Offline</span></span></div><h1 class="viewer-title" id="viewer-title">${escapeHtml(viewerTitle())}</h1><div class="sermon-viewer-header-end"><button type="button" class="viewer-icon-button" data-viewer-action="autoscroll" aria-label="Iniciar rolagem autom\u00e1tica" title="Iniciar rolagem autom\u00e1tica"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7V5Z"></path></svg></button><button type="button" class="viewer-icon-button" data-viewer-action="fullscreen" aria-label="Entrar em tela cheia" title="Tela cheia"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"></path></svg></button><button type="button" class="viewer-icon-button viewer-settings-button" data-viewer-action="settings" aria-label="Abrir ajustes" title="Ajustes">&#9881;</button></div></header><main class="sermon-viewer-main" id="viewer-scroll"><article class="sermon-viewer-content font-${settings.fontFamily}" id="viewer-content"></article></main><footer class="sermon-viewer-footer"><div class="viewer-footer-actions"><button type="button" class="viewer-icon-button viewer-text-button" data-viewer-action="timer" aria-label="Iniciar cron\u00f4metro"><span class="viewer-button-label">Iniciar cron\u00f4metro</span><span id="viewer-total-time">0:00</span></button><button type="button" class="viewer-icon-button" data-viewer-action="history" aria-label="Navega\u00e7\u00e3o / hist\u00f3rico"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg></button></div><div class="viewer-footer-progress"><div id="viewer-page-label"></div><div class="viewer-progress-track"><span id="viewer-progress"></span><div class="viewer-progress-markers" id="viewer-progress-markers" aria-label="T?tulos do esbo?o"></div></div><small id="viewer-remaining"></small></div><label class="viewer-zoom outline-zoom">Zoom <input type="range" min="50" max="200" step="5" value="${settings.zoom}" data-viewer-zoom aria-label="Zoom da pregação"><output data-viewer-zoom-value role="button" tabindex="0" aria-label="Restaurar zoom para 100%" title="Restaurar zoom para 100%">${settings.zoom}%</output></label><div class="viewer-footer-nav"><button type="button" class="viewer-icon-button" data-viewer-action="previous" aria-label="P\u00e1gina anterior">&#8249;</button><button type="button" class="viewer-icon-button" data-viewer-action="next" aria-label="Pr\u00f3xima p\u00e1gina">&#8250;</button></div></footer><aside class="viewer-sidebar viewer-history" id="viewer-history"><header><strong>Navega\u00e7\u00e3o</strong><button type="button" data-viewer-action="close" aria-label="Fechar">&times;</button></header><nav id="viewer-history-list"></nav></aside><aside class="viewer-sidebar viewer-settings" id="viewer-settings"><header><strong>Ajustes</strong><button type="button" data-viewer-action="close" aria-label="Fechar">&times;</button></header><div class="viewer-settings-content"><section><h2>Largura do texto</h2><div class="viewer-choice-row"><button data-viewer-setting="contentWidth" data-value="narrow">Estreita</button><button data-viewer-setting="contentWidth" data-value="standard">Padrão</button><button data-viewer-setting="contentWidth" data-value="wide">Ampla</button><button data-viewer-setting="contentWidth" data-value="full">Tela inteira</button></div></section><section><h2>Fonte</h2><div class="viewer-font-list"><button data-viewer-setting="fontFamily" data-value="serif">Aa <span>Padrão · Georgia</span></button><button data-viewer-setting="fontFamily" data-value="sans">Aa <span>Arial</span></button><button data-viewer-setting="fontFamily" data-value="display">Aa <span>Poppins</span></button><button data-viewer-setting="fontFamily" data-value="lora">Aa <span>Lora</span></button><button data-viewer-setting="fontFamily" data-value="baskerville">Aa <span>Baskerville</span></button></div></section><section><h2>Velocidade de leitura (PPM)</h2><p>Tamb\u00e9m ajusta a velocidade da rolagem autom\u00e1tica.</p><div class="viewer-choice-row"><button data-viewer-action="wpm-minus">&minus;</button><output id="viewer-wpm"></output><button data-viewer-action="wpm-plus">+</button></div></section></div></aside></section>`;const viewer=root.querySelector('.sermon-viewer'),scroll=root.querySelector('#viewer-scroll'),content=root.querySelector('#viewer-content'),history=root.querySelector('#viewer-history'),settingsPanel=root.querySelector('#viewer-settings'),formatTime=formatPulpitTime,countWords=els=>els.reduce((sum,el)=>sum+countPulpitWords(el.textContent),0),updateSettings=()=>{content.className=`sermon-viewer-content font-${settings.fontFamily} leading-${settings.lineHeight}`;content.style.fontSize='';content.style.setProperty('--viewer-zoom',String(settings.zoom/100));content.style.textAlign=settings.textAlign||'left';content.style.setProperty('--viewer-content-width',({narrow:'720px',standard:'1050px',wide:'1320px',full:'100%'})[settings.contentWidth]||'1050px');content.querySelectorAll('h1,h2,h3').forEach(el=>el.style.fontSize='');viewer.className=`sermon-viewer theme-${settings.theme}`;root.querySelector('#viewer-wpm').textContent=settings.wpm;root.querySelectorAll('[data-viewer-setting]').forEach(button=>button.classList.toggle('active',String(settings[button.dataset.viewerSetting])===button.dataset.value));try{localStorage.setItem(storageKey,JSON.stringify(settings))}catch{};renderProgressMarkers()},renderHistory=()=>{
 const list=root.querySelector('#viewer-history-list');list.replaceChildren();
 const headings=[...content.querySelectorAll('h1,h2,h3,h4')];history.classList.add('viewer-heading-index');history.hidden=!headings.length;
 root.querySelectorAll('[data-viewer-action="history"]').forEach(button=>button.hidden=true);
 for(const [index,heading] of headings.entries()){
  heading.id='viewer-heading-'+index;const button=document.createElement('button');button.type='button';button.className='viewer-history-item';button.textContent=heading.textContent;button.title=heading.textContent;button.style.paddingLeft=(8+Number(heading.tagName.slice(1))*6)+'px';
  button.onclick=()=>{scroll.scrollTo({top:scroll.scrollTop+heading.getBoundingClientRect().top-scroll.getBoundingClientRect().top-20,behavior:'smooth'});list.querySelectorAll('button').forEach(item=>item.classList.toggle('active',item===button))};list.append(button);
 }
},renderProgressMarkers=()=>{
 const host=root.querySelector('#viewer-progress-markers');if(!host)return;host.replaceChildren();
 const range=Math.max(1,scroll.scrollHeight-scroll.clientHeight),scrollRect=scroll.getBoundingClientRect();
 for(const heading of content.querySelectorAll('h1,h2,h3,h4')){
  const title=heading.textContent.trim();if(!title)continue;
  const top=Math.max(0,scroll.scrollTop+heading.getBoundingClientRect().top-scrollRect.top),progress=Math.max(0,Math.min(1,top/range));
  const marker=document.createElement('button');marker.type='button';marker.className='viewer-progress-marker';marker.style.left=`${progress*100}%`;marker.dataset.progress=String(progress);marker.title=title;marker.setAttribute('aria-label',`Ir para o título: ${title}`);
  marker.onclick=event=>{event.stopPropagation();scroll.scrollTo({top:Math.max(0,top-18),behavior:'smooth'})};host.append(marker);
 }
},updateProgress=()=>{const totalWords=countWords(rawElements),before=countWords(slides.slice(0,currentSlide).flat()),onPage=countWords(slides[currentSlide]||[]),range=Math.max(1,scroll.scrollHeight-scroll.clientHeight),local=scroll.scrollHeight>scroll.clientHeight?Math.max(0,Math.min(1,scroll.scrollTop/range)):1,percent=settings.displayMode==='scroll'?local:(totalWords?(before+onPage*local)/totalWords:0),markerButtons=[...root.querySelectorAll('.viewer-progress-marker')],currentMarker=markerButtons.filter(button=>Number(button.dataset.progress)<=percent).at(-1);markerButtons.forEach(button=>{button.classList.toggle('is-passed',Number(button.dataset.progress)<percent);button.classList.toggle('is-current',button===currentMarker)});const headings=[...content.querySelectorAll('h1,h2,h3,h4')],threshold=scroll.getBoundingClientRect().top+28,currentHeading=headings.filter(heading=>heading.getBoundingClientRect().top<=threshold).at(-1);root.querySelectorAll('.viewer-history-item').forEach((button,index)=>button.classList.toggle('active',headings[index]===currentHeading));root.querySelector('#viewer-progress').style.width=`${percent*100}%`;root.querySelector('#viewer-page-label').textContent=settings.displayMode==='scroll'?'Leitura cont\u00ednua':`P\u00e1gina ${currentSlide+1} de ${slides.length}`;root.querySelector('#viewer-remaining').textContent=`Tempo restante: ${formatTime(Math.ceil((totalWords*(1-percent))/settings.wpm*60))}`},renderSlide=()=>{slides=slidesFromRaw();currentSlide=Math.max(0,Math.min(currentSlide,slides.length-1));const wrapper=document.createElement('div');wrapper.className='sermon-viewer-slide';(slides[currentSlide]||[]).forEach(el=>wrapper.append(el.cloneNode(true)));linkifyBibleReferences(wrapper);const spacer=document.createElement('div');spacer.style.height='42vh';wrapper.append(spacer);content.replaceChildren(wrapper);scroll.scrollTop=0;root.querySelector('#viewer-title').textContent=viewerTitle();root.querySelector('[data-viewer-action="previous"]').hidden=settings.displayMode==='scroll';root.querySelector('[data-viewer-action="next"]').hidden=settings.displayMode==='scroll';root.querySelector('[data-viewer-action="previous"]').disabled=currentSlide===0;root.querySelector('[data-viewer-action="next"]').disabled=currentSlide>=slides.length-1;updateSettings();renderHistory();renderProgressMarkers();updateProgress()},goToSlide=index=>{if(index<0||index>=slides.length)return;if(isTimerRunning)pageTimeHistory[currentSlide]=(pageTimeHistory[currentSlide]||0)+pageSeconds;currentSlide=index;pageSeconds=0;isAutoScrolling=false;cancelAnimationFrame(autoFrame);renderSlide();history.classList.remove('open')},closePanels=()=>{history.classList.remove('open');settingsPanel.classList.remove('open')},tickClock=()=>{const now=new Date();root.querySelector('#viewer-clock').textContent=`${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`},toggleTimer=()=>{isTimerRunning=!isTimerRunning;const button=root.querySelector('[data-viewer-action="timer"]');button.setAttribute('aria-label',isTimerRunning?'Pausar cron\u00f4metro':'Iniciar cron\u00f4metro');button.querySelector('.viewer-button-label').textContent=isTimerRunning?'Pausar cron\u00f4metro':'Iniciar cron\u00f4metro';if(isTimerRunning)timerInterval=setInterval(()=>{overallSeconds++;pageSeconds++;root.querySelector('#viewer-total-time').textContent=formatTime(overallSeconds)},1000);else{clearInterval(timerInterval);pageTimeHistory[currentSlide]=(pageTimeHistory[currentSlide]||0)+pageSeconds}},setAutoLabel=label=>{const button=root.querySelector('[data-viewer-action=\"autoscroll\"]');button.setAttribute('aria-label',label);button.title=label;button.innerHTML=label.startsWith('Parar')?'<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M7 5h4v14H7zM15 5h4v14h-4z\"></path></svg>':'<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"m8 5 11 7-11 7V5Z\"></path></svg>'},toggleAuto=()=>{if(isAutoScrolling){isAutoScrolling=false;cancelAnimationFrame(autoFrame);setAutoLabel('Iniciar rolagem autom\u00e1tica');return}const max=scroll.scrollHeight-scroll.clientHeight;if(max<=scroll.scrollTop)return;const startTop=scroll.scrollTop,remainingScroll=max-startTop,words=countWords(slides[currentSlide]||[])*(1-startTop/Math.max(1,max)),duration=words/settings.wpm*60000;if(duration<=100)return;isAutoScrolling=true;setAutoLabel('Parar rolagem autom\u00e1tica');let started=0;const step=now=>{if(!isAutoScrolling)return;if(!started)started=now;const progress=Math.min(1,(now-started)/duration);scroll.scrollTop=startTop+remainingScroll*progress;updateProgress();if(progress<1)autoFrame=requestAnimationFrame(step);else{isAutoScrolling=false;setAutoLabel('Iniciar rolagem autom\u00e1tica');if(settings.displayMode==='slides'&&currentSlide<slides.length-1)setTimeout(()=>goToSlide(currentSlide+1),900)}};autoFrame=requestAnimationFrame(step)};const fitViewerViewport=()=>{viewer.style.height='100%';requestAnimationFrame(renderProgressMarkers)},progressObserver=new ResizeObserver(()=>renderProgressMarkers());progressObserver.observe(scroll);progressObserver.observe(viewer);
fitViewerViewport();window.addEventListener('resize',fitViewerViewport);document.addEventListener('fullscreenchange',fitViewerViewport);
window._syncPulpitViewerTheme=theme=>{settings.theme=theme;updateSettings()};window._syncPulpitViewerTitle=()=>{const el=root.querySelector('#viewer-title');if(el)el.textContent=viewerTitle()};
settings.showRemaining=settings.showRemaining===0?0:1;
const remainingOutput=root.querySelector('#viewer-remaining'),remainingSection=document.createElement('section');
remainingSection.innerHTML='<h2>Tempo restante</h2><p>Mostrar a estimativa de tempo restante da leitura.</p><div class="viewer-choice-row"><button type="button" data-viewer-setting="showRemaining" data-value="1">Ativado</button><button type="button" data-viewer-setting="showRemaining" data-value="0">Desativado</button></div>';
settingsPanel.querySelector('.viewer-settings-content').append(remainingSection);
remainingOutput.hidden=!settings.showRemaining;
updateSettings();
remainingSection.addEventListener('click',event=>{const button=event.target.closest('[data-viewer-setting="showRemaining"]');if(!button)return;event.preventDefault();event.stopPropagation();settings.showRemaining=Number(button.dataset.value);updateSettings();remainingOutput.hidden=!settings.showRemaining;if(settings.showRemaining)updateProgress();else remainingOutput.textContent=''});
window._updatePulpitViewerOutline=html=>{const position=scroll.scrollTop;rawElements=parse(html);slides=slidesFromRaw();renderSlide();scroll.scrollTop=position};
const setViewerZoom=zoom=>{settings.zoom=zoom;root.querySelector('[data-viewer-zoom]').value=zoom;root.querySelector('[data-viewer-zoom-value]').textContent=zoom+'%';updateSettings()};
root.querySelector('[data-viewer-zoom]').oninput=event=>setViewerZoom(Number(event.target.value));
const zoomReset=root.querySelector('[data-viewer-zoom-value]');zoomReset.onclick=()=>setViewerZoom(100);zoomReset.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setViewerZoom(100)}};
renderSlide();tickClock();clockInterval=setInterval(tickClock,1000);scroll.addEventListener('scroll',updateProgress);root.addEventListener('click',event=>{const referenceLink=event.target.closest('.pulpit-bible-reference');if(referenceLink){event.preventDefault();event.stopPropagation();openPulpitBibleReference(referenceLink.dataset.bibleReference,root,referenceLink);return}if(!event.target.closest('.pulpit-bible-reference-popup'))hidePulpitBibleReferencePopup(root);const settingButton=event.target.closest('[data-viewer-setting]');if(settingButton){const key=settingButton.dataset.viewerSetting,value=settingButton.dataset.value;if(key==='theme'){applyTheme(value==='dark');return}settings[key]=Number.isNaN(Number(value))?value:Number(value);if(key==='displayMode'){currentSlide=0;renderSlide()}else updateSettings();return}const action=event.target.closest('[data-viewer-action]')?.dataset.viewerAction;if(action==='previous')goToSlide(currentSlide-1);else if(action==='next')goToSlide(currentSlide+1);else if(action==='history'){settingsPanel.classList.remove('open');history.classList.toggle('open')}else if(action==='settings'){history.classList.remove('open');settingsPanel.classList.toggle('open')}else if(action==='fullscreen'){const viewer=root.querySelector('.sermon-viewer');if(document.fullscreenElement)document.exitFullscreen?.();else viewer.requestFullscreen?.()}else if(action==='close')closePanels();else if(action==='timer')toggleTimer();else if(action==='autoscroll')toggleAuto();else if(action==='wpm-minus'||action==='wpm-plus'){settings.wpm=Math.max(20,Math.min(500,settings.wpm+(action==='wpm-plus'?10:-10)));updateSettings();updateProgress();refreshOutlineTimes(settings.wpm)}});const onKey=event=>{if(!root.isConnected)return;if(event.key==='Escape'){const popup=viewer.querySelector(':scope > .pulpit-bible-reference-popup:not([hidden])');if(popup){event.preventDefault();hidePulpitBibleReferencePopup(root);return}closePanels();root.closest('.dock-pane-body')?.querySelector('.pulpit-bible-reference-sidebar')?.setAttribute('hidden','');return}if(settingsPanel.classList.contains('open')||history.classList.contains('open'))return;if(event.target.closest('input,textarea,select,[contenteditable="true"],button'))return;if(settings.displayMode==='slides'){if(event.key==='ArrowRight'||event.key===' ')goToSlide(currentSlide+1);else if(event.key==='ArrowLeft')goToSlide(currentSlide-1)}};document.addEventListener('keydown',onKey);activePulpitViewerCleanup=()=>{hidePulpitBibleReferencePopup(root);window.removeEventListener('resize',fitViewerViewport);document.removeEventListener('fullscreenchange',fitViewerViewport);clearInterval(timerInterval);clearInterval(clockInterval);cancelAnimationFrame(autoFrame);progressObserver.disconnect();scroll.removeEventListener('scroll',updateProgress);document.removeEventListener('keydown',onKey);if(window._syncPulpitViewerTheme)delete window._syncPulpitViewerTheme;if(window._syncPulpitViewerTitle)delete window._syncPulpitViewerTitle;if(window._updatePulpitViewerOutline)delete window._updatePulpitViewerOutline;root.classList.remove('pulpit-viewer-stage')}}
let dockPanes=[],dockPaneCounter=0;function initDocking(){const layout=$('workflow-layout'),dialog=$('passage-picker-dialog'),bible=$('stage-bible-pane'),diagram=$('production-workspace'),primaryStage=stageRoot,empty=document.createElement('div');layout.classList.add('dock-grid');diagram.hidden=true;empty.className='dock-empty-state';empty.innerHTML='<div><strong>Nenhuma aba aberta</strong><span>Use + para criar uma aba e escolha uma etapa na barra superior.</span></div>';const stash=document.createElement('div');stash.id='dock-stash';stash.hidden=true;stash.append(bible,diagram,primaryStage);dialog.remove();layout.replaceChildren(empty,stash);document.body.append(dialog);function update(){dockPanes=dockPanes.filter(item=>item.element.isConnected);layout.style.setProperty('--dock-count',String(Math.max(1,dockPanes.length)));layout.classList.toggle('dock-empty',dockPanes.length===0);empty.hidden=dockPanes.length!==0;empty.style.display=dockPanes.length?'none':'flex';document.querySelectorAll('.sermon-step').forEach(button=>{const key=button.id==='sermon-properties-tab'?'sermon-properties':button.dataset.stage||button.dataset.workspaceTab;const opened=dockPanes.some(item=>(item.view==='bible'&&key==='bible')||(item.view==='diagram'&&key==='diagram')||(item.view==='stage'&&item.stage===key));button.classList.toggle('is-open',opened);button.classList.toggle('active',dockPanes.some(item=>item.view==='stage'&&item.stage===key&&item.element.classList.contains('dock-pane-focused')))});}function openPane(view,stage='observacao',existingRoot=null,replaceActive=false,beside=null){const found=dockPanes.find(item=>item.element!==beside&&item.view===view&&(!['stage','passage'].includes(view)||item.stage===stage));if(found){if(existingRoot&&!existingRoot.isConnected&&['stage','passage','bible-copy','comparison','xref','original'].includes(view)){found.body.replaceChildren(existingRoot);found.root=existingRoot}dockPanes.forEach(item=>item.element.classList.toggle('dock-pane-focused',item===found));if(found.view==='stage'&&found.root){stageRoot=found.root;currentStage=found.stage}update();return found}let before=beside?.nextSibling,replaceRecord=null;if(replaceActive){replaceRecord=dockPanes.find(item=>item.element.classList.contains('dock-pane-focused'))||dockPanes[0]||null;if(replaceRecord)before=replaceRecord.element.nextSibling}const id='dock-pane-'+(++dockPaneCounter),pane=document.createElement('section');pane.className='dock-pane dock-pane-focused';pane.dataset.paneId=id;const bar=document.createElement('header');bar.className='dock-pane-bar';const tab=document.createElement('button');tab.className='dock-pane-tab';tab.type='button';tab.draggable=true;tab.textContent=view==='bible'?'Bíblia':view==='diagram'?'Diagrama':view==='passage'?(passageTabs.find(entry=>entry.id===stage)?.label||'Passagem'):view==='bible-copy'?'Bíblia':view==='comparison'?'Comparar vers\u00f5es':view==='xref'?'Refer\u00eancias cruzadas':view==='original'?'Original':view==='empty'?'Nova aba':(stage==='flow'?'Fluxo':stage==='pulpito'?'P\u00falpito':stage==='esboco'?'Esbo\u00e7o':sermonStageMeta[stage]?.title||'Etapa');bar.append(tab);let root=null;if(view==='stage'||view==='passage'||view==='bible-copy'||view==='comparison'||view==='xref'||view==='original'){root=existingRoot||document.createElement('section');if(view==='comparison')root.classList.add('translation-comparison-panel');else if(view==='xref')root.classList.add('xref-panel');else if(view==='original')root.classList.add('original-panel');else root.classList.add(view==='passage'||view==='bible-copy'?'parallel-passage-pane':'sermon-stage');if(!existingRoot)root.id=(view==='passage'?'parallel-passage-':view==='bible-copy'?'parallel-bible-':view==='comparison'?'translation-comparison-':view==='xref'?'xref-panel-':view==='original'?'original-panel-':'sermon-stage-')+dockPaneCounter;root.dataset.dockRoot='true'}const close=document.createElement('button');close.className='dock-pane-close';close.type='button';close.textContent='\u00D7';close.setAttribute('aria-label','Fechar aba '+tab.textContent);bar.append(close);const body=document.createElement('div');body.className='dock-pane-body';pane.append(bar,body);dockPanes.forEach(item=>item.element.classList.remove('dock-pane-focused'));if(view==='bible')body.append(bible);else if(view==='bible-copy')body.append(root);else if(view==='diagram'){diagram.hidden=false;body.append(diagram)}else if(view==='empty'){const note=document.createElement('div');note.className='dock-empty-tab';note.innerHTML='<div><strong>Aba vazia</strong><span>Escolha uma etapa na barra superior para abri-la aqui.</span></div>';body.append(note)}else body.append(root);layout.insertBefore(pane,replaceRecord?.element?.parentNode===layout?replaceRecord.element:before?.parentNode===layout?before:empty);if(replaceRecord){if(replaceRecord.stage==='pulpito'||replaceRecord.root?.querySelector('.sermon-viewer'))stopPulpitViewer();replaceRecord.root?._alignObserver?.disconnect();if(replaceRecord.view==='diagram'&&view!=='diagram'){if(activeInlineMindMapCleanup&&activeInlineMindMapState)activeInlineMindMapCleanup(false);if(activeMindMapScaleDragCleanup)activeMindMapScaleDragCleanup(false);closeDiagramTools();diagram.hidden=true;stash.append(diagram)}else if(replaceRecord.view==='bible'&&view!=='bible')stash.append(bible);else if(replaceRecord.root&&replaceRecord.root!==root)replaceRecord.root.remove();replaceRecord.element.remove();dockPanes=dockPanes.filter(item=>item!==replaceRecord);}const record={id,view,stage,element:pane,body,root,tab,pairedPaneId:view==='comparison'?beside?.dataset.paneId:null};dockPanes.push(record);update();if(view==='passage')renderParallelPassage(root,passageTabs.find(entry=>entry.id===stage));if(view==='bible-copy')renderParallelBible(root);if(view==='stage'){stageRoot=root;renderStage(stage==='sermon-properties'?'flow':stage,root)}if(view==='diagram')requestAnimationFrame(()=>{diagramAutoFitWidthPending=true;syncDiagramViewport()});if(view==='bible')requestAnimationFrame(()=>{if(!passageTabs.length&&!document.body.classList.contains('auth-required')&&!document.body.classList.contains('sermon-library-open'))showPassagePicker()});close.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(close.dataset.skipConfirm==='1'){delete close.dataset.skipConfirm;removePane(record);return}confirmClosePane(record)});tab.onclick=()=>{dockPanes.forEach(item=>item.element.classList.toggle('dock-pane-focused',item===record));if(record.view==='stage'&&record.root){stageRoot=record.root;currentStage=record.stage}if(activeSermonId){sermonData.lastWorkspaceTab=record.view==='stage'?record.stage:record.view;saveSermon()}update()};tab.addEventListener('dragstart',event=>{event.dataTransfer.setData('text/plain',id);event.dataTransfer.effectAllowed='move'});pane.addEventListener('dragover',event=>{event.preventDefault();pane.classList.add('drop-target')});pane.addEventListener('dragleave',()=>pane.classList.remove('drop-target'));pane.addEventListener('drop',event=>{event.preventDefault();pane.classList.remove('drop-target');const source=dockPanes.find(item=>item.id===event.dataTransfer.getData('text/plain'));if(!source||source===record)return;const rect=pane.getBoundingClientRect();layout.insertBefore(source.element,event.clientX<rect.left+rect.width/2?pane:pane.nextSibling);dockPanes.sort((a,b)=>{const all=[...layout.querySelectorAll('.dock-pane')];return all.indexOf(a.element)-all.indexOf(b.element)})});update();return record}function confirmClosePane(record){if(!record?.element?.isConnected)return;let dlg=document.getElementById('dock-close-confirm-dialog');if(!dlg){dlg=document.createElement('dialog');dlg.id='dock-close-confirm-dialog';dlg.className='dock-close-confirm-dialog';dlg.setAttribute('aria-labelledby','dock-close-confirm-title');dlg.innerHTML='<form method="dialog"><h2 id="dock-close-confirm-title"></h2><p>Você pode abrir este painel novamente pela barra superior quando quiser.</p><footer><button type="submit" value="cancel" class="quiet-button" autofocus>Cancelar</button><button type="submit" value="confirm" class="dock-close-confirm-btn">Fechar painel</button></footer></form>';document.body.append(dlg)}const label=(record.tab?.textContent||'este painel').trim();dlg.querySelector('#dock-close-confirm-title').textContent=`Deseja realmente fechar o painel “${label}”?`;dlg.onclose=()=>{if(dlg.returnValue==='confirm'&&record.element.isConnected)removePane(record)};dlg.returnValue='cancel';if(dlg.open)dlg.close();dlg.showModal()}function removePane(record){if(!record?.element?.isConnected)return;if(record.stage==='pulpito'||record.root?.querySelector('.sermon-viewer'))stopPulpitViewer();record.root?._alignObserver?.disconnect();record.element.remove();if(record.view==='diagram'){if(activeInlineMindMapCleanup&&activeInlineMindMapState)activeInlineMindMapCleanup(false);if(activeMindMapScaleDragCleanup)activeMindMapScaleDragCleanup(false);closeDiagramTools();diagram.hidden=true;stash.append(diagram)}else if(record.view==='bible')stash.append(bible);else if(record.root)record.root.remove();dockPanes=dockPanes.filter(item=>item!==record);if(record.root===stageRoot)stageRoot=dockPanes.find(item=>item.view==='stage')?.root||null;if(dockPanes.length){const focused=dockPanes[dockPanes.length-1];focused.element.classList.add('dock-pane-focused');if(focused.view==='stage'&&focused.root)stageRoot=focused.root}else stageRoot=null;update()}window.openWorkspacePane=(key,replaceActive=true,beside=null)=>{
  const focusedPane=dockPanes.find(item=>item.element.classList.contains('dock-pane-focused'));const comparisonPane=replaceActive?(focusedPane?.view==='comparison'?focusedPane:dockPanes.find(item=>item.view==='comparison')):null;if(comparisonPane){const companion=dockPanes.find(item=>item.id===comparisonPane.pairedPaneId)||dockPanes.find(item=>item!==comparisonPane);if(companion){dockPanes.forEach(item=>item.element.classList.toggle('dock-pane-focused',item===companion));beside=companion}}
  if(key==='sermon-properties')key='flow';if(key==='translation-comparison')return openPane('comparison','translations',null,replaceActive,beside);if(key.startsWith('passage:'))return openPane('passage',key.slice(8),null,false,beside);
  if(activeSermonId&&key!=='empty'){sermonData.lastWorkspaceTab=key;saveSermon()}
  if(key==='bible-main')return openPane('bible','observacao',null,replaceActive,beside);
  if(key==='bible'){
  if(!replaceActive)return openPane('bible-copy',`copy-${++dockPaneCounter}`,null,false,beside);
  const currentBible=dockPanes.find(item=>item.view==='bible');
  const focused=dockPanes.find(item=>item.element.classList.contains('dock-pane-focused'));
  if(currentBible&&focused&&focused!==currentBible)return openPane('bible-copy',`copy-${++dockPaneCounter}`,null,replaceActive,focused);
  return openPane('bible','observacao',null,replaceActive,beside);
}if(key==='diagram')return openPane('diagram','observacao',null,replaceActive,beside);return openPane('stage',key,null,replaceActive,beside)};window.openTranslationComparisonPane=(root,beside=null)=>openPane('comparison','translations',root,false,beside);window.openXrefPane=(root,beside=null)=>openPane('xref','xref',root,false,beside);window.openOriginalPane=(root,beside=null)=>openPane('original','original',root,false,beside);window.openStandaloneBiblePane=()=>{for(const pane of [...dockPanes])removePane(pane);return openPane('bible','observacao',null,false)};window.openEmptyWorkspaceTab=()=>openPane('empty','',null,false);openPane('bible','observacao',null,false);}
if(sermonOutline._v2){document.querySelectorAll('.sermon-step[data-stage]').forEach(button=>{if(!sermonStageMeta[button.dataset.stage]&&button.dataset.stage!=='pulpito')button.remove()});for(const [key,meta] of Object.entries(sermonStageMeta)){if(![...document.querySelectorAll('.sermon-step')].some(button=>button.dataset.stage===key)){const button=document.createElement('button');button.className='sermon-step';button.dataset.stage=key;button.innerHTML='<span></span> '+(meta.navLabel||meta.title);document.querySelector('.sermon-steps').append(button)}}if(!document.querySelector('.sermon-step[data-stage="esboco"]')){const button=document.createElement('button');button.className='sermon-step';button.dataset.stage='esboco';button.innerHTML='<span></span> Esbo\u00e7o';document.querySelector('.sermon-steps').append(button)}if(!document.querySelector('.sermon-step[data-stage="pulpito"]')){const button=document.createElement('button');button.className='sermon-step';button.dataset.stage='pulpito';button.innerHTML='<span></span> P\u00falpito';document.querySelector('.sermon-steps').append(button)}}const stageNav=document.querySelector('.sermon-steps'),stageOrder=new Map([...Object.keys(sermonStageMeta),'esboco','pulpito'].map((stage,index)=>[stage,index]));for(const button of [...stageNav.querySelectorAll('.sermon-step[data-stage]')].sort((a,b)=>(stageOrder.get(a.dataset.stage)??999)-(stageOrder.get(b.dataset.stage)??999)))stageNav.append(button);for(const button of document.querySelectorAll('.sermon-step')){const number=numberPreparationStage(button.dataset.stage);const marker=button.querySelector(':scope > span');if(!number){marker?.remove();continue}const badge=marker||document.createElement('span');badge.textContent=number;badge.setAttribute('aria-hidden','true');if(!marker)button.prepend(badge)}initDocking();document.querySelectorAll('.sermon-step:not(.sermon-step-new)').forEach(button=>{if(!button.dataset.workspaceTab&&!button.dataset.stage)return;button.draggable=false;button.onclick=()=>window.openWorkspacePane(button.dataset.workspaceTab||button.dataset.stage)});$('add-workspace-tab').onclick=()=>window.openEmptyWorkspaceTab();renderStage(currentStage,stageRoot);
// Keep pane IDs unique across reloads so independent-reader caches cannot leak into new panes.
dockPaneCounter=Date.now()*1000+Math.floor(Math.random()*1000);
let sermonLibraryPage=0,sermonLibrarySort='preachingDate',sermonLibraryDirection='desc',sermonLibraryView='table',sermonLibraryMonth=new Date();
function isoToBrDate(value){const match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);return match?`${match[3]}/${match[2]}/${match[1]}`:''}
function brToIsoDate(value){const match=String(value||'').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!match)return '';const [,day,month,year]=match,check=new Date(Number(year),Number(month)-1,Number(day));return check.getFullYear()===Number(year)&&check.getMonth()===Number(month)-1&&check.getDate()===Number(day)?`${year}-${month}-${day}`:''}
function normalizePreachingDateIso(value){const raw=String(value||'').trim();if(!raw)return '';const isoMatch=raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);if(isoMatch){const [,year,month,day]=isoMatch,check=new Date(Number(year),Number(month)-1,Number(day));return check.getFullYear()===Number(year)&&check.getMonth()===Number(month)-1&&check.getDate()===Number(day)?`${year}-${month}-${day}`:''}return brToIsoDate(raw)}
function formatStudyDayLabel(dayKey){const match=String(dayKey||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!match)return dayKey||'—';const today=new Date();const todayKey=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;const yday=new Date(today.getFullYear(),today.getMonth(),today.getDate()-1);const ydayKey=`${yday.getFullYear()}-${String(yday.getMonth()+1).padStart(2,'0')}-${String(yday.getDate()).padStart(2,'0')}`;const br=`${match[3]}/${match[2]}/${match[1]}`;if(dayKey===todayKey)return `Hoje (${br})`;if(dayKey===ydayKey)return `Ontem (${br})`;return br}
function formatStudyClockTime(iso){if(!iso)return '';const d=new Date(iso);if(Number.isNaN(d.getTime()))return '';return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`}
function buildSermonStudyLogMarkup(sermonId){
  const entry=sermonId?window._focusPomodoro?.getSermonStudyLog?.(sermonId):null;
  const totalFocusSec=Math.max(0,Number(entry?.focusSeconds)||0);
  const sessions=Array.isArray(entry?.sessionLogs)?entry.sessionLogs.filter(s=>(Number(s?.focusSeconds)||0)>0).sort((a,b)=>(b.endedAt||b.startedAt||'').localeCompare(a.endedAt||a.startedAt||'')):[];
  const readOnly=isAppOfflineReadOnly();
  if(!entry||!totalFocusSec||!sessions.length){
    return `<header class="sermon-study-log-header"><div><h2>Tempo de estudo</h2><p>Tempo contabilizado somente enquanto o timer ou cron\u00f4metro do Modo foco est\u00e1 ligado.</p></div></header><p class="sermon-study-log-empty">Ainda n\u00e3o h\u00e1 sess\u00f5es com o timer registradas para este serm\u00e3o.</p>`;
  }
  const byTabEntries=Object.entries(entry.byTab||{}).filter(([,sec])=>Number(sec)>0).sort((a,b)=>Number(b[1])-Number(a[1]));
  const maxTabSec=byTabEntries.length?Number(byTabEntries[0][1]):1;
  const tabLabels=entry.tabLabels||{};
  const topTab=byTabEntries[0]?`${escapeHtml(tabLabels[byTabEntries[0][0]]||byTabEntries[0][0])}`:'—';
  const lastDay=sessions[0]?formatStudyDayLabel(sessions[0].date||String(sessions[0].startedAt||'').slice(0,10)):(entry.lastStudiedAt?formatStudyDayLabel(entry.lastStudiedAt.slice(0,10)):'—');
  const bars=byTabEntries.slice(0,8).map(([tabId,sec])=>{
    const pct=Math.max(4,Math.round((Number(sec)/maxTabSec)*100));
    const share=totalFocusSec>0?Math.min(100,Math.round((Number(sec)/totalFocusSec)*100)):0;
    const label=tabLabels[tabId]||tabId;
    return `<div class="sermon-study-bar-row"><div class="sermon-study-bar-meta"><span class="sermon-study-bar-label">${escapeHtml(label)}</span><span class="sermon-study-bar-val">${escapeHtml(formatStudyDuration(sec))} <small>(${share}%)</small></span></div><div class="sermon-study-bar-track" aria-hidden="true"><span class="sermon-study-bar-fill" style="width:${pct}%"></span></div></div>`;
  }).join('');
  const grouped=new Map();
  for(const sess of sessions){
    const key=sess.date||String(sess.startedAt||'').slice(0,10)||'';
    if(!grouped.has(key))grouped.set(key,[]);
    grouped.get(key).push(sess);
  }
  const trashIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  const dayBlocks=[...grouped.entries()].slice(0,12).map(([dayKey,list])=>{
    const dayTotal=list.reduce((sum,s)=>sum+Math.max(0,Number(s.focusSeconds)||0),0);
    const rows=list.map(s=>{
      const tStart=formatStudyClockTime(s.startedAt),tEnd=formatStudyClockTime(s.endedAt);
      const timeRange=tStart&&tEnd&&tStart!==tEnd?`${tStart}–${tEnd}`:(tStart||'—');
      const sLabels={...tabLabels,...(s.tabLabels||{})};
      const sessTabs=Object.entries(s.byTab||{}).filter(([,sec])=>Number(sec)>0).sort((a,b)=>Number(b[1])-Number(a[1])).slice(0,3).map(([id,sec])=>`${escapeHtml(sLabels[id]||id)} (${escapeHtml(formatStudyDuration(sec))})`).join(' · ');
      const sFocus=Math.max(0,Number(s.focusSeconds)||0);
      const cycles=Number(s.pomodoroCycles)||0;
      const cycleBadge=cycles>0?` · ${cycles} ${cycles===1?'ciclo':'ciclos'}`:'';
      const deleteBtn=readOnly?'':`<button type="button" class="sermon-study-session-delete" data-delete-study-session="${escapeHtml(s.id)}" data-session-label="${escapeHtml(`${formatStudyDayLabel(dayKey)} · ${timeRange} (${formatStudyDuration(sFocus)})`)}" title="Remover esta sess\u00e3o" aria-label="Remover sess\u00e3o de ${escapeHtml(timeRange)}">${trashIcon}</button>`;
      return `<li class="sermon-study-session"><div class="sermon-study-session-top"><span class="sermon-study-session-time">${escapeHtml(timeRange)}</span><div class="sermon-study-session-meta"><strong class="sermon-study-session-dur">${escapeHtml(formatStudyDuration(sFocus))}${cycleBadge}</strong>${deleteBtn}</div></div>${sessTabs?`<div class="sermon-study-session-tabs">${sessTabs}</div>`:''}</li>`;
    }).join('');
    return `<div class="sermon-study-day"><div class="sermon-study-day-head"><strong>${escapeHtml(formatStudyDayLabel(dayKey))}</strong><span>${escapeHtml(formatStudyDuration(dayTotal))}</span></div><ul class="sermon-study-session-list">${rows}</ul></div>`;
  }).join('');
  const clearBtn=readOnly?'':`<button type="button" class="quiet-button sermon-study-log-clear" data-clear-study-log="${escapeHtml(sermonId)}">Limpar hist\u00f3rico</button>`;
  return `<header class="sermon-study-log-header"><div><h2>Tempo de estudo</h2><p>Tempo contabilizado somente enquanto o timer ou cron\u00f4metro do Modo foco est\u00e1 ligado.</p></div>${clearBtn}</header><div class="sermon-study-stats"><div><span>No timer</span><strong>${escapeHtml(formatStudyDuration(totalFocusSec))}</strong></div><div><span>Sess\u00f5es</span><strong>${sessions.length}</strong></div><div><span>Guia principal</span><strong>${topTab}</strong></div><div><span>\u00daltimo acesso</span><strong>${escapeHtml(lastDay)}</strong></div></div>${bars?`<div class="sermon-study-block"><h3>Distribui\u00e7\u00e3o por guia</h3><div class="sermon-study-bars">${bars}</div></div>`:''}${dayBlocks?`<div class="sermon-study-block"><h3>Dias e sess\u00f5es com timer</h3><div class="sermon-study-days">${dayBlocks}</div></div>`:''}`;
}
function bindSermonStudyLogActions(container,sermonId){
  if(!container||!sermonId)return;
  const clearBtn=container.querySelector('[data-clear-study-log]');
  if(clearBtn){
    clearBtn.onclick=()=>{
      if(isAppOfflineReadOnly())return;
      openAppConfirmDialog({
        title:'Limpar todo o hist\u00f3rico de tempo?',
        message:'Todas as sess\u00f5es registradas com o timer e o tempo acumulado por guia para este serm\u00e3o ser\u00e3o removidos.',
        confirmLabel:'Limpar hist\u00f3rico',
        onConfirm:()=>{
          window._focusPomodoro?.clearSermonStudyLog?.(sermonId);
          container.innerHTML=buildSermonStudyLogMarkup(sermonId);
          bindSermonStudyLogActions(container,sermonId);
        },
      });
    };
  }
  container.querySelectorAll('[data-delete-study-session]').forEach(btn=>{
    btn.onclick=()=>{
      if(isAppOfflineReadOnly())return;
      const sessionId=btn.dataset.deleteStudySession||'';
      const label=btn.dataset.sessionLabel||'esta sess\u00e3o';
      if(!sessionId)return;
      openAppConfirmDialog({
        title:'Remover esta sess\u00e3o?',
        message:`O registro ${label} ser\u00e1 removido e o total de tempo deste serm\u00e3o ser\u00e1 recalculado.`,
        confirmLabel:'Remover sess\u00e3o',
        onConfirm:()=>{
          window._focusPomodoro?.deleteSermonStudySession?.(sermonId,sessionId);
          container.innerHTML=buildSermonStudyLogMarkup(sermonId);
          bindSermonStudyLogActions(container,sermonId);
        },
      });
    };
  });
}
function refreshOpenSermonStudyLogs(){
  document.querySelectorAll('[data-sermon-study-log]').forEach(container=>{
    const sermonId=container.dataset.sermonStudyLog||'';
    if(!sermonId)return;
    container.innerHTML=buildSermonStudyLogMarkup(sermonId);
    bindSermonStudyLogActions(container,sermonId);
  });
}
function renderSermonPropertiesStage(targetRoot=null){window._focusPomodoro?.flushStudyLog?.();let root=targetRoot;let dockRecord=root?dockPanes.find(item=>item.root===root):dockPanes.find(item=>item.stage==='sermon-properties');if(!root&&dockRecord){dockPanes.forEach(item=>item.element.classList.toggle('dock-pane-focused',item===dockRecord));stageRoot=dockRecord.root;root=dockRecord.root}else if(!root||!root.closest('.dock-pane-body')){const pane=window.openWorkspacePane?.('sermon-properties',true);root=pane?.root||stageRoot;dockRecord=pane}if(!root)return;dockRecord=dockPanes.find(item=>item.root===root)||dockRecord;if(dockRecord){dockRecord.stage='sermon-properties';dockRecord.tab.textContent='Propriedades';dockRecord.element.querySelector('.dock-pane-close')?.setAttribute('aria-label','Fechar aba Propriedades')}stageRoot=root;document.querySelector('#sermon-properties-tab')?.classList.add('active');document.querySelector('#sermon-properties-tab')?.setAttribute('aria-current','page');document.querySelectorAll('.sermon-step[data-stage]').forEach(button=>{button.classList.remove('active');button.removeAttribute('aria-current')});const fields=`<header class="stage-heading"><div><h1>Propriedades do serm\u00e3o</h1><p>Informa\u00e7\u00f5es gerais usadas na biblioteca e nas etapas do estudo.</p></div><span class="stage-save">Salvo automaticamente</span></header><div class="stage-fields form-sections"><section class="form-section"><header><h2>Identifica\u00e7\u00e3o</h2></header><div class="form-section-fields sermon-properties-inline-grid"><label class="sermon-field">Nome do serm\u00e3o<input data-sermon-property="sermonTitle" maxlength="100" value="${escapeHtml(sermonData.sermonTitle||'')}" placeholder="Nome do serm\u00e3o"></label><label class="sermon-field">Local de prega\u00e7\u00e3o<input data-sermon-property="form_locais" value="${escapeHtml(sermonData.form_locais||'')}" placeholder="Onde ser\u00e1 pregado?"></label><label class="sermon-field">Data de prega\u00e7\u00e3o<input data-sermon-property="form_dataPregacao" type="text" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa" value="${escapeHtml(isoToBrDate(normalizePreachingDateIso(sermonData.form_dataPregacao))||sermonData.form_dataPregacao||'')}"></label></div></section></div>`;const logMarkup=activeSermonId?`<section class="form-section sermon-study-log-section" data-sermon-study-log="${escapeHtml(activeSermonId)}">${buildSermonStudyLogMarkup(activeSermonId)}</section>`:'';root.innerHTML=fields+structureProfileStageMarkup()+logMarkup;if(activeSermonId){const logHost=root.querySelector('[data-sermon-study-log]');bindSermonStudyLogActions(logHost,activeSermonId)}root.querySelector('[data-stage-structure-profile]').onchange=event=>{if(isAppOfflineReadOnly())return;sermonData.structureProfileId=event.target.value;applySermonProfile(event.target.value);saveSermon()};root.dataset.stage='sermon-properties';root.querySelectorAll('[data-sermon-property]').forEach(input=>input.addEventListener('input',()=>{if(isAppOfflineReadOnly())return;const key=input.dataset.sermonProperty;if(key==='form_dataPregacao'){maskBrDateInput(input);const iso=brToIsoDate(input.value);input.setCustomValidity(input.value.trim()&&!iso?'Use o formato dd/mm/aaaa.':'');if(input.value.trim()&&!iso)return;sermonData[key]=iso}else sermonData[key]=input.value;if(key==='sermonTitle'){sermonData.sermonTitle=input.value;const top=document.querySelector('#pulpit-sermon-title');if(top)top.value=input.value;window._syncPulpitViewerTitle?.()}if(key==='h_texto'){const top=document.querySelector('[data-pulpit-record="h_texto"]');if(top)top.value=input.value}if(key==='form_locais'){const top=document.querySelector('[data-pulpit-record="form_locais"]');if(top)top.value=input.value}if(key==='form_dataPregacao'){const top=document.querySelector('[data-pulpit-record="form_dataPregacao"]');if(top)top.value=input.value}saveSermon()}));}
function openSermonPropertiesEditor(id){window._focusPomodoro?.flushStudyLog?.();const record=sermonLibrary.find(item=>item.id===id);if(!record)return;let dialog=document.querySelector('#sermon-properties-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='sermon-properties-dialog';dialog.className='sermon-properties-dialog';dialog.innerHTML='<form method="dialog"><header><div><span class="library-eyebrow">BIBLIOTECA</span><h2>Propriedades do serm\u00e3o</h2><p>Atualize os dados usados na biblioteca e nas etapas do estudo.</p></div><button class="dialog-close" value="cancel" aria-label="Fechar">&times;</button></header><div class="sermon-properties-grid"><label>Nome do serm\u00e3o<input name="title" maxlength="100" required></label><label>Perfil de estrutura<select name="structureProfile"></select></label><label>Local de prega\u00e7\u00e3o<input name="location" placeholder="Onde ser\u00e1 pregado?"></label><label>Data de prega\u00e7\u00e3o<input name="date" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa"></label></div><section class="sermon-study-log-section" data-sermon-study-log></section><footer><button type="button" class="quiet-button" data-cancel>Cancelar</button><button type="submit" class="primary">Salvar propriedades</button></footer></form>';document.body.append(dialog);const dateInput=dialog.querySelector('[name=date]');dateInput.addEventListener('input',()=>{maskBrDateInput(dateInput);const iso=brToIsoDate(dateInput.value);dateInput.setCustomValidity(dateInput.value.trim()&&!iso?'Use o formato dd/mm/aaaa.':'')});dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{delete dialog.dataset.sermonId});dialog.querySelector('form').onsubmit=event=>{event.preventDefault();if(isAppOfflineReadOnly()){dialog.close();return}const targetId=dialog.dataset.sermonId,target=sermonLibrary.find(item=>item.id===targetId);if(!target){dialog.close();return}const form=event.currentTarget,date=form.querySelector('[name=date]').value.trim(),iso=brToIsoDate(date);if(date&&!iso){form.querySelector('[name=date]').setCustomValidity('Use o formato dd/mm/aaaa.');form.querySelector('[name=date]').reportValidity();return}form.querySelector('[name=date]').setCustomValidity('');const nextTitle=form.querySelector('[name=title]').value.trim().slice(0,100)||'Serm\u00e3o sem t\u00edtulo',data={...(target.data||{}),sermonTitle:nextTitle,form_locais:form.querySelector('[name=location]').value.trim(),form_dataPregacao:iso,structureProfileId:form.querySelector('[name=structureProfile]').value||target.data?.structureProfileId||''};target.title=nextTitle;target.data=data;target.updatedAt=new Date().toISOString();if(activeSermonId===target.id&&sermonDataOwnerId===target.id){sermonData={...sermonData,...data};try{localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData))}catch{}const top=document.querySelector('#pulpit-sermon-title');if(top)top.value=target.title;const topLoc=document.querySelector('[data-pulpit-record="form_locais"]');if(topLoc)topLoc.value=data.form_locais||'';const topDate=document.querySelector('[data-pulpit-record="form_dataPregacao"]');if(topDate)topDate.value=isoToBrDate(data.form_dataPregacao)||'';document.querySelectorAll('[data-sermon-property="sermonTitle"]').forEach(el=>{el.value=target.title});document.querySelectorAll('[data-sermon-property="form_locais"]').forEach(el=>{el.value=data.form_locais||''});document.querySelectorAll('[data-sermon-property="form_dataPregacao"]').forEach(el=>{el.value=isoToBrDate(data.form_dataPregacao)||''});window._syncPulpitViewerTitle?.()}try{localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary))}catch{}dialog.close();renderSermonLibrary()}}dialog.dataset.sermonId=record.id;const form=dialog.querySelector('form'),readOnly=isAppOfflineReadOnly();form.querySelector('[name=title]').value=record.title||record.data?.sermonTitle||'';const currentProfiles=getStructureProfiles(),currentProfileSelect=form.querySelector('[name=structureProfile]');currentProfileSelect.innerHTML=currentProfiles.profiles.map(profile=>`<option value="${escapeHtml(profile.id)}">${escapeHtml(profile.name)}</option>`).join('');currentProfileSelect.value=record.data?.structureProfileId||currentProfiles.activeId||'principal';if(!currentProfileSelect.value&&currentProfiles.profiles[0])currentProfileSelect.value=currentProfiles.profiles[0].id;form.querySelector('[name=location]').value=record.data?.form_locais||'';form.querySelector('[name=date]').value=isoToBrDate(normalizePreachingDateIso(record.data?.form_dataPregacao))||'';form.querySelector('[name=date]').setCustomValidity('');const submitBtn=form.querySelector('button[type="submit"]');if(submitBtn)submitBtn.disabled=readOnly;form.querySelectorAll('input,select').forEach(el=>{el.disabled=readOnly});const logHost=dialog.querySelector('[data-sermon-study-log]');if(logHost){logHost.dataset.sermonStudyLog=record.id;logHost.innerHTML=buildSermonStudyLogMarkup(record.id);bindSermonStudyLogActions(logHost,record.id)}dialog.showModal()}
function renderSermonLibrary(){
  const list=document.querySelector('#sermon-library-list');if(!list)return;
  pruneSermonTrash(true);
  const pageSize=10,query=(list.querySelector('#sermon-library-search')?.value||'').trim().toLocaleLowerCase('pt-BR'),monthStart=new Date(sermonLibraryMonth.getFullYear(),sermonLibraryMonth.getMonth(),1),monthEnd=new Date(sermonLibraryMonth.getFullYear(),sermonLibraryMonth.getMonth()+1,1);
  const isTrash=sermonLibraryView==='trash',trashCount=sermonTrash.length;
  const esc=escapeHtml;
  const matchesQuery=item=>!query||`${item.title||''} ${item.data?.h_texto||item.data?.texto||''} ${item.data?.form_locais||''}`.toLocaleLowerCase('pt-BR').includes(query);
  let records;
  if(isTrash){
    records=sermonTrash.filter(matchesQuery).sort((a,b)=>Date.parse(b.deletedAt)-Date.parse(a.deletedAt));
  }else{
    records=sermonLibrary.filter(matchesQuery);
    records.sort((a,b)=>{const av=sermonLibrarySort==='title'?(a.title||''):sermonLibrarySort==='location'?(a.data?.form_locais||''):sermonLibrarySort==='preachingDate'?normalizePreachingDateIso(a.data?.form_dataPregacao):a.updatedAt||'',bv=sermonLibrarySort==='title'?(b.title||''):sermonLibrarySort==='location'?(b.data?.form_locais||''):sermonLibrarySort==='preachingDate'?normalizePreachingDateIso(b.data?.form_dataPregacao):b.updatedAt||'';return String(av).localeCompare(String(bv),'pt-BR')*(sermonLibraryDirection==='asc'?1:-1)});
  }
  const totalPages=Math.max(1,Math.ceil(records.length/pageSize));
  sermonLibraryPage=Math.min(sermonLibraryPage,totalPages-1);
  const openButton=item=>`<button class="library-row-open" type="button" data-open-sermon="${esc(item.id)}"><span>${esc(item.title||'Serm\u00e3o sem t\u00edtulo')}</span></button>`;
  const noticeMarkup=lastLibraryNotice
    ? (lastLibraryNotice.type==='trashed'
        ? `<div class="library-notice" role="status" aria-live="polite"><span><strong>${esc(lastLibraryNotice.title)}</strong> foi movido para a lixeira. Você pode restaurá-lo por ${SERMON_TRASH_RETENTION_DAYS} dias.</span><div class="library-notice-actions"><button type="button" data-notice-undo="${esc(lastLibraryNotice.id)}">Desfazer</button>${isTrash?'':'<button type="button" data-notice-open-trash>Ver lixeira</button>'}<button type="button" class="library-notice-close" data-notice-dismiss aria-label="Fechar aviso">×</button></div></div>`
        : `<div class="library-notice" role="status" aria-live="polite"><span><strong>${esc(lastLibraryNotice.title)}</strong> foi restaurado para a biblioteca.</span><div class="library-notice-actions">${isTrash?'<button type="button" data-notice-open-library>Ver biblioteca</button>':''}<button type="button" class="library-notice-close" data-notice-dismiss aria-label="Fechar aviso">×</button></div></div>`)
    : '';
  let content='';
  const countLabel=isTrash?`${records.length} na lixeira`:`${records.length} ${records.length===1?'serm\u00e3o':'serm\u00f5es'}`;
  const rangeLabel=records.length?`${sermonLibraryPage*pageSize+1}-${Math.min((sermonLibraryPage+1)*pageSize,records.length)} de ${records.length} ${isTrash?'na lixeira':(records.length===1?'serm\u00e3o':'serm\u00f5es')}`:(isTrash?'0 na lixeira':'0 serm\u00f5es');
  if(isTrash){
    const banner=`<div class="library-trash-banner"><div class="library-trash-banner-text"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/></svg><span>Os sermões excluídos ficam na lixeira por <strong>${SERMON_TRASH_RETENTION_DAYS} dias</strong> antes de serem removidos definitivamente.</span></div>${trashCount?`<button type="button" class="library-trash-empty-btn" data-empty-trash>Esvaziar lixeira</button>`:''}</div>`;
    if(!trashCount){
      content=`${banner}<div class="sermon-library-empty library-trash-empty"><span aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/></svg></span><h2>A lixeira está vazia</h2><p>Sermões excluídos aparecerão aqui por ${SERMON_TRASH_RETENTION_DAYS} dias antes da exclusão automática.</p></div>`;
    }else if(!records.length){
      content=`${banner}<div class="sermon-library-empty library-trash-empty"><h2>Nenhum sermão encontrado</h2><p>Tente buscar com outro termo.</p></div>`;
    }else{
      const visible=records.slice(sermonLibraryPage*pageSize,(sermonLibraryPage+1)*pageSize);
      const dateFmt=new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium'});
      content=`${banner}<div class="library-table-scroll"><table class="library-table library-trash-table"><thead><tr><th>Nome</th><th>Excluído em</th><th>Expira em</th><th class="library-trash-actions-col">Ações</th></tr></thead><tbody>${visible.map(item=>{const id=esc(item.id),title=esc(item.title||'Serm\u00e3o sem t\u00edtulo'),passage=esc(item.data?.h_texto||item.data?.texto||''),deletedLabel=dateFmt.format(new Date(item.deletedAt)),daysLeft=sermonTrashDaysLeft(item),expiryLabel=sermonTrashExpiryLabel(item);return `<tr data-trash-row="${id}"><td><div class="library-trash-title">${title}${passage?`<small>${passage}</small>`:''}</div></td><td class="library-date-cell">${deletedLabel}</td><td class="library-date-cell${daysLeft<=5?' library-trash-expiring':''}">${expiryLabel}</td><td class="library-trash-actions-cell"><div class="library-trash-actions"><button type="button" class="library-trash-restore" data-restore-sermon="${id}">Restaurar</button><button type="button" class="library-trash-delete-forever" data-delete-sermon-forever="${id}" aria-label="Excluir ${title} definitivamente">Excluir</button></div></td></tr>`}).join('')}</tbody></table></div><nav class="library-pagination" aria-label="Pagina\u00e7\u00e3o da lixeira"><div class="library-pagination-summary"><span>${rangeLabel}</span></div><div class="library-pagination-controls"><button type="button" data-library-page="prev" ${sermonLibraryPage===0?'disabled':''} aria-label="P\u00e1gina anterior">&lsaquo;</button><span>P\u00e1gina ${sermonLibraryPage+1} de ${totalPages}</span><button type="button" data-library-page="next" ${sermonLibraryPage>=totalPages-1?'disabled':''} aria-label="Pr\u00f3xima p\u00e1gina">&rsaquo;</button></div></nav>`;
    }
  }else if(!sermonLibrary.length){content='<div class="sermon-library-empty"><span aria-hidden="true">?</span><h2>Sua biblioteca est\u00e1 vazia</h2><p>Crie seu primeiro serm\u00e3o para come\u00e7ar a organizar estudos, aplica\u00e7\u00f5es e revis\u00f5es.</p></div>'}else if(sermonLibraryView==='calendar'){const firstWeekday=monthStart.getDay(),daysInMonth=new Date(sermonLibraryMonth.getFullYear(),sermonLibraryMonth.getMonth()+1,0).getDate(),monthRecords=records.filter(item=>{const date=normalizePreachingDateIso(item.data?.form_dataPregacao);return date&&new Date(`${date}T12:00:00`)>=monthStart&&new Date(`${date}T12:00:00`)<monthEnd}),cells=Array.from({length:Math.ceil((firstWeekday+daysInMonth)/7)*7},(_,index)=>{const day=index-firstWeekday+1;if(day<1||day>daysInMonth)return '<div class="library-calendar-day is-empty" aria-hidden="true"></div>';const date=`${sermonLibraryMonth.getFullYear()}-${String(sermonLibraryMonth.getMonth()+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`,entries=monthRecords.filter(item=>normalizePreachingDateIso(item.data?.form_dataPregacao)===date);return `<div class="library-calendar-day"><span class="library-calendar-day-number">${day}</span>${entries.map(item=>{const label=item.title||'Serm\u00e3o sem t\u00edtulo',place=String(item.data?.form_locais||'').trim(),tipParts=[label,`Prega\u00e7\u00e3o: ${isoToBrDate(date)}`];if(place)tipParts.push(place);return `<button type="button" data-open-sermon="${esc(item.id)}" title="${esc(tipParts.join(' \u00b7 '))}"><span class="library-calendar-event-title">${esc(label)}</span>${place?`<span class="library-calendar-event-location">${esc(place)}</span>`:''}</button>`}).join('')}</div>`}).join(''),calendarCountLabel=`${monthRecords.length} ${monthRecords.length===1?'serm\u00e3o':'serm\u00f5es'} com data de prega\u00e7\u00e3o neste m\u00eas${monthRecords.length!==records.length?` \u00b7 ${records.length} no total`:''}`;content=`<div class="library-calendar"><div class="library-calendar-weekdays">${['Dom','Seg','Ter','Qua','Qui','Sex','S\u00e1b'].map(day=>`<span>${day}</span>`).join('')}</div><div class="library-calendar-grid">${cells}</div>${monthRecords.length?'':'<p class="library-calendar-empty">Nenhum serm\u00e3o com data de prega\u00e7\u00e3o neste m\u00eas.</p>'}</div><div class="library-pagination library-calendar-footer"><div class="library-pagination-summary"><span class="library-table-count">${calendarCountLabel}</span></div></div>`}else{const visible=records.slice(sermonLibraryPage*pageSize,(sermonLibraryPage+1)*pageSize);content=`<div class="library-table-scroll"><table class="library-table" data-mobile-sort-col="${esc(sermonLibrarySort)}"><thead><tr><th>Nome</th><th>Local de prega\u00e7\u00e3o</th><th>Data de prega\u00e7\u00e3o</th><th>Modificado em</th><th aria-label="A\u00e7\u00f5es"></th></tr></thead><tbody>${visible.map((item,index)=>{const title=esc(item.title||'Serm\u00e3o sem t\u00edtulo'),passage=esc(item.data?.h_texto||item.data?.texto||'\u2014'),location=esc(item.data?.form_locais||'\u2014'),preachingIso=normalizePreachingDateIso(item.data?.form_dataPregacao),preachingDate=preachingIso?new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium'}).format(new Date(`${preachingIso}T12:00:00`)):'\u2014',updated=item.updatedAt?new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium'}).format(new Date(item.updatedAt)):'Agora';return `<tr data-sermon-row><td>${openButton(item)}</td><td>${location}</td><td class="library-date-cell">${preachingDate}</td><td class="library-date-cell">${updated}</td><td class="library-actions-cell">${renderSermonRowMenu(item,index)}</td></tr>`}).join('')}</tbody></table></div><nav class="library-pagination" aria-label="Pagina\u00e7\u00e3o dos serm\u00f5es"><div class="library-pagination-summary"><span>${rangeLabel}</span></div><div class="library-pagination-controls"><button type="button" data-library-page="prev" ${sermonLibraryPage===0?'disabled':''} aria-label="P\u00e1gina anterior">&lsaquo;</button><span>P\u00e1gina ${sermonLibraryPage+1} de ${totalPages}</span><button type="button" data-library-page="next" ${sermonLibraryPage>=totalPages-1?'disabled':''} aria-label="Pr\u00f3xima p\u00e1gina">&rsaquo;</button></div></nav>`}
  const monthLabel=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric'}).format(sermonLibraryMonth).replace(/^./,ch=>ch.toLocaleUpperCase('pt-BR'));
  list.innerHTML=`${noticeMarkup}<div class="library-table-toolbar"><label class="library-search"><span aria-hidden="true">&#8981;</span><input id="sermon-library-search" type="search" placeholder="${isTrash?'Buscar na lixeira\u2026':'Buscar serm\u00f5es\u2026'}" aria-label="${isTrash?'Buscar na lixeira':'Buscar serm\u00f5es'}" value="${esc(query)}"></label>${(isTrash||sermonLibraryView==='calendar')?'':`<label class="library-sort-label">Ordenar por<select id="sermon-library-sort"><option value="preachingDate">Data de prega\u00e7\u00e3o</option><option value="updatedAt">Modificado</option><option value="title">Nome</option><option value="location">Local</option></select></label><button type="button" class="library-sort-direction" id="library-sort-direction" aria-label="${sermonLibraryDirection==='asc'?'Ordem crescente':'Ordem decrescente'}">${sermonLibraryDirection==='asc'?'\u2191':'\u2193'}</button>`}${sermonLibraryView==='calendar'?`<div class="library-month-nav"><button type="button" data-library-month="prev" aria-label="M\u00eas anterior">&lsaquo;</button><strong>${monthLabel}</strong><button type="button" data-library-month="next" aria-label="Pr\u00f3ximo m\u00eas">&rsaquo;</button></div>`:''}<div class="library-view-switch" role="group" aria-label="Visualiza\u00e7\u00e3o da biblioteca"><button type="button" data-library-view="table" class="${sermonLibraryView==='table'?'active':''}">Tabela</button><button type="button" data-library-view="calendar" class="${sermonLibraryView==='calendar'?'active':''}">Calend\u00e1rio</button><button type="button" data-library-view="trash" class="${sermonLibraryView==='trash'?'active':''}">Lixeira${trashCount?` <span class="library-view-badge">${trashCount}</span>`:''}</button></div></div>${content}`;
  bindSermonRowMenus(list);
  const sortSelect=list.querySelector('#sermon-library-sort');
  if(sortSelect){sortSelect.value=sermonLibrarySort;sortSelect.onchange=e=>{sermonLibrarySort=e.target.value;sermonLibraryPage=0;renderSermonLibrary()}}
  const sortDir=list.querySelector('#library-sort-direction');
  if(sortDir)sortDir.onclick=()=>{sermonLibraryDirection=sermonLibraryDirection==='asc'?'desc':'asc';renderSermonLibrary()};
  list.querySelector('#sermon-library-search').oninput=event=>{const caret=event.target.selectionStart;sermonLibraryPage=0;renderSermonLibrary();const search=list.querySelector('#sermon-library-search');search?.focus();search?.setSelectionRange(caret,caret)};
  list.querySelectorAll('[data-library-view]').forEach(button=>button.onclick=()=>{sermonLibraryView=button.dataset.libraryView;sermonLibraryPage=0;renderSermonLibrary()});
  list.querySelectorAll('[data-library-page]').forEach(button=>button.onclick=()=>{sermonLibraryPage+=button.dataset.libraryPage==='next'?1:-1;renderSermonLibrary()});
  list.querySelectorAll('[data-library-month]').forEach(button=>button.onclick=()=>{sermonLibraryMonth=new Date(sermonLibraryMonth.getFullYear(),sermonLibraryMonth.getMonth()+(button.dataset.libraryMonth==='next'?1:-1),1);renderSermonLibrary()});
  list.querySelectorAll('[data-open-sermon]').forEach(button=>button.onclick=()=>{const record=sermonLibrary.find(item=>item.id===button.dataset.openSermon);if(record){lastLibraryNotice=null;openSermon(record)}});
  list.querySelectorAll('[data-rename-sermon]').forEach(button=>button.onclick=()=>{const record=sermonLibrary.find(item=>item.id===button.dataset.renameSermon);if(!record)return;const next=prompt('Nome do serm\u00e3o',record.title||'Serm\u00e3o sem t\u00edtulo');if(next===null)return;record.title=next.trim().slice(0,100)||'Serm\u00e3o sem t\u00edtulo';record.data={...record.data,sermonTitle:record.title};if(record.id===activeSermonId){sermonData.sermonTitle=record.title;localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData));const top=document.querySelector('#pulpit-sermon-title');if(top)top.value=record.title;window._syncPulpitViewerTitle?.()}localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary));renderSermonLibrary()});
  list.querySelectorAll('[data-edit-sermon-properties]').forEach(button=>button.onclick=()=>openSermonPropertiesEditor(button.dataset.editSermonProperties));
  list.querySelectorAll('[data-duplicate-sermon]').forEach(button=>button.onclick=()=>{saveActiveDiagramToSermon();const source=sermonLibrary.find(item=>item.id===button.dataset.duplicateSermon);if(!source)return;const copy={...source,id:globalThis.crypto?.randomUUID?.()||String(Date.now()),title:(source.title||'Sermão sem título')+' (cópia)',updatedAt:new Date().toISOString(),data:JSON.parse(JSON.stringify(source.data||{}))};copy.data.sermonTitle=copy.title;sermonLibrary.unshift(copy);sermonLibraryPage=0;localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary));renderSermonLibrary()});
  list.querySelectorAll('[data-delete-sermon]').forEach(button=>button.onclick=()=>{const record=sermonLibrary.find(item=>item.id===button.dataset.deleteSermon);button.closest('[popover]')?.hidePopover?.();if(!record)return;openAppConfirmDialog({title:`Mover “${record.title||'Sermão sem título'}” para a lixeira?`,message:`Você poderá restaurá-lo por ${SERMON_TRASH_RETENTION_DAYS} dias.`,confirmLabel:'Mover para a lixeira',onConfirm:()=>{moveSermonToTrash(record);renderSermonLibrary()}})});
  list.querySelectorAll('[data-restore-sermon]').forEach(button=>button.onclick=()=>{restoreSermonFromTrash(button.dataset.restoreSermon);renderSermonLibrary()});
  list.querySelectorAll('[data-delete-sermon-forever]').forEach(button=>button.onclick=()=>{const item=sermonTrash.find(entry=>entry.id===button.dataset.deleteSermonForever);if(!item)return;openAppConfirmDialog({title:`Excluir definitivamente “${item.title||'Sermão sem título'}”?`,message:'Essa ação não poderá ser desfeita.',confirmLabel:'Excluir definitivamente',onConfirm:()=>{permanentlyDeleteSermon(item.id);renderSermonLibrary()}})});
  const emptyTrashBtn=list.querySelector('[data-empty-trash]');
  if(emptyTrashBtn)emptyTrashBtn.onclick=()=>{const count=sermonTrash.length;if(!count)return;openAppConfirmDialog({title:`Excluir definitivamente ${count===1?'o sermão':'todos os '+count+' sermões'} da lixeira?`,message:'Essa ação não poderá ser desfeita.',confirmLabel:'Esvaziar lixeira',onConfirm:()=>{emptySermonTrash();renderSermonLibrary()}})};
  const undoBtn=list.querySelector('[data-notice-undo]');
  if(undoBtn)undoBtn.onclick=()=>{restoreSermonFromTrash(undoBtn.dataset.noticeUndo);renderSermonLibrary()};
  const openTrashBtn=list.querySelector('[data-notice-open-trash]');
  if(openTrashBtn)openTrashBtn.onclick=()=>{sermonLibraryView='trash';sermonLibraryPage=0;renderSermonLibrary()};
  const openLibBtn=list.querySelector('[data-notice-open-library]');
  if(openLibBtn)openLibBtn.onclick=()=>{sermonLibraryView='table';sermonLibraryPage=0;renderSermonLibrary()};
  const dismissBtn=list.querySelector('[data-notice-dismiss]');
  if(dismissBtn)dismissBtn.onclick=()=>{lastLibraryNotice=null;renderSermonLibrary()};
}
function openAppConfirmDialog({title,message='',confirmLabel='Confirmar',cancelLabel='Cancelar',onConfirm}){
  let dlg=document.getElementById('app-confirm-dialog');
  if(!dlg){
    dlg=document.createElement('dialog');
    dlg.id='app-confirm-dialog';
    dlg.className='dock-close-confirm-dialog';
    dlg.setAttribute('aria-labelledby','app-confirm-title');
    dlg.innerHTML='<form method="dialog"><h2 id="app-confirm-title"></h2><p id="app-confirm-message"></p><footer><button type="submit" value="cancel" class="quiet-button" autofocus></button><button type="submit" value="confirm" class="dock-close-confirm-btn"></button></footer></form>';
    document.body.append(dlg);
  }
  dlg.querySelector('#app-confirm-title').textContent=title||'Confirmar ação?';
  const msgEl=dlg.querySelector('#app-confirm-message');
  msgEl.textContent=message;
  msgEl.hidden=!message;
  dlg.querySelector('button[value="cancel"]').textContent=cancelLabel;
  dlg.querySelector('button[value="confirm"]').textContent=confirmLabel;
  dlg.onclose=()=>{if(dlg.returnValue==='confirm'&&typeof onConfirm==='function')onConfirm()};
  dlg.returnValue='cancel';
  if(dlg.open)dlg.close();
  dlg.showModal();
}
function renderSermonRowMenu(item,index) {
  const popoverId='sermon-row-options-'+index;
  const id=escapeHtml(item.id);
  const title=escapeHtml(item.title||'Sermão sem título');
  return `<button type="button" class="library-delete" popovertarget="${popoverId}" aria-label="Opções para ${title}" title="Opções">⋯</button>
    <div id="${popoverId}" class="library-row-menu" popover role="group" aria-label="Opções para ${title}">
      <button type="button" data-rename-sermon="${id}">Renomear</button>
      <button type="button" data-edit-sermon-properties="${id}">Alterar propriedades</button>
      <button type="button" data-duplicate-sermon="${id}">Duplicar</button>
      <button type="button" class="library-menu-danger" data-delete-sermon="${id}">Mover para a lixeira</button>
    </div>`;
}

function positionSermonRowMenu(menu) {
  const trigger=menu.previousElementSibling;
  const anchor=trigger.getBoundingClientRect();
  const table=trigger.closest('.library-table-scroll').getBoundingClientRect();
  if (anchor.right < Math.max(0,table.left) || anchor.left > Math.min(innerWidth,table.right)
    || anchor.bottom < Math.max(0,table.top) || anchor.top > Math.min(innerHeight,table.bottom)) {
    menu.hidePopover();
    return;
  }
  const gap=6, edge=8;
  const below=innerHeight-anchor.bottom-gap-edge;
  const above=anchor.top-gap-edge;
  const height=menu.scrollHeight+2;
  const opensAbove=height>below && above>below;
  const width=menu.offsetWidth;
  menu.style.maxHeight=Math.max(0,opensAbove?above:below)+'px';
  menu.style.left=Math.max(edge,Math.min(anchor.right-width,innerWidth-width-edge))+'px';
  menu.style.top=opensAbove?'auto':anchor.bottom+gap+'px';
  menu.style.bottom=opensAbove?innerHeight-anchor.top+gap+'px':'auto';
}

function bindSermonRowMenus(list) {
  for (const menu of list.querySelectorAll('.library-row-menu')) {
    menu.addEventListener('toggle',event=>{
      if(event.newState==='open')positionSermonRowMenu(menu);
    });
    for (const button of menu.querySelectorAll('button')) {
      button.addEventListener('click',()=>menu.hidePopover(),{capture:true});
    }
  }
}
function repositionOpenSermonMenu() {
  const menu=document.querySelector('.library-row-menu:popover-open');
  if(menu)positionSermonRowMenu(menu);
}
document.addEventListener('scroll',repositionOpenSermonMenu,true);
window.addEventListener('resize',repositionOpenSermonMenu);

const UNIFIED_NAV_ITEMS=[
  {
    id:'sermons',
    label:'Sermões',
    description:'Biblioteca de sermões',
    ariaLabel:'Biblioteca de sermões',
    icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H19v15H6.5A2.5 2.5 0 0 0 4 21.5v-15Z"/><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H19"/><path d="M9 8.5h6M9 12h4"/></svg>'
  },
  {
    id:'bible',
    label:'Bíblia',
    description:'Leitor bíblico',
    ariaLabel:'Leitor bíblico',
    icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6.5c3.2-1.2 6.5-.8 10 1.3v12c-3.5-2.1-6.8-2.5-10-1.3v-12Zm20 0c-3.2-1.2-6.5-.8-10 1.3v12c3.5-2.1 6.8-2.5 10-1.3v-12Z"/></svg>'
  },
  {
    id:'notebooks',
    label:'Cadernos',
    description:'Notas e realces',
    ariaLabel:'Biblioteca de cadernos',
    icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M9 4v18M12.5 9H16M12.5 13H16"/></svg>'
  },
  {
    id:'search',
    label:'Pesquisar',
    description:'Busca nas versões instaladas',
    ariaLabel:'Pesquisar na Bíblia',
    icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>'
  }
];
const BRAND_CHEVRON_SVG='<svg class="brand-nav-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 9.5 5 5 5-5"/></svg>';
const BRAND_CHECK_SVG='<svg class="brand-nav-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
function closeAllBrandNavMenus(exceptWrap=null){
  document.querySelectorAll('.brand-nav-wrap').forEach(wrap=>{
    if(wrap===exceptWrap)return;
    if(wrap._brandNavCloseTimer){
      clearTimeout(wrap._brandNavCloseTimer);
      wrap._brandNavCloseTimer=null;
    }
    const menu=wrap.querySelector('.brand-nav-menu');
    const trigger=wrap.querySelector('.brand-nav-trigger');
    const isCornerArc=wrap.classList.contains('is-corner-arc');
    if(isCornerArc){
      if(wrap.classList.contains('is-open')){
        wrap.classList.remove('is-open');
        delete wrap.dataset.openMode;
        if(menu){
          menu.setAttribute('aria-hidden','true');
          menu.inert=true;
        }
        if(trigger)trigger.setAttribute('aria-expanded','false');
      }
      return;
    }
    if(menu&&!menu.hidden){
      menu.hidden=true;
      if(trigger)trigger.setAttribute('aria-expanded','false');
    }
  });
}
function closeAllHeaderDrawers(){
  closeAllBrandNavMenus();
}
function closeLibraryOverlays(){
  closeStudyNotebookLibrary();
  closeBibleSearchLibrary();
}
function getActiveAppScreen(){
  if(document.body.classList.contains('notebook-library-open'))return 'notebooks';
  if(document.body.classList.contains('bible-search-library-open'))return 'search';
  if(document.body.classList.contains('sermon-library-open'))return 'sermons';
  if(document.body.classList.contains('standalone-bible-mode')||document.body.classList.contains('reader-view'))return 'bible';
  return 'sermons';
}
function syncUnifiedHeaderActiveNav(activeOverride){
  const inSermonEditor=!document.body.classList.contains('sermon-library-open')
    &&!document.body.classList.contains('notebook-library-open')
    &&!document.body.classList.contains('bible-search-library-open')
    &&!document.body.classList.contains('standalone-bible-mode')
    &&!document.body.classList.contains('reader-view');
  document.body.classList.toggle('sermon-editor-mode',inSermonEditor);
  const active=activeOverride||getActiveAppScreen();
  const currentLabel=inSermonEditor?'Editor':(UNIFIED_NAV_ITEMS.find(item=>item.id===active)?.label||'Sermões');
  document.querySelectorAll('.brand-nav-wrap').forEach(wrap=>{
    const currentEl=wrap.querySelector('.brand-nav-current');
    if(currentEl)currentEl.textContent=currentLabel;
    const trigger=wrap.querySelector('.brand-nav-trigger');
    if(trigger){
      trigger.setAttribute('aria-label',`Téleios — ${currentLabel}. Abrir menu de navegação`);
    }
    wrap.querySelectorAll('button[data-nav-target]').forEach(button=>{
      const isActive=button.dataset.navTarget===active;
      button.classList.toggle('is-active',isActive);
      if(isActive)button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    });
  });
  window._focusPomodoro?.syncVisibility?.();
}
function navigateToAppScreen(target){
  closeAllBrandNavMenus();
  closeAccountMenus();
  if(target==='sermons'){
    closeLibraryOverlays();
    showSermonLibrary();
    return;
  }
  if(target==='bible'){
    closeLibraryOverlays();
    openStandaloneBible();
    return;
  }
  if(target==='notebooks'){
    closeBibleSearchLibrary();
    openStudyNotebookLibrary();
    return;
  }
  if(target==='search'){
    closeStudyNotebookLibrary();
    openBibleSearchLibrary();
  }
}
function createBrandNavSwitcher({menuId,itemIds={},variant='corner-arc'}={}){
  const isCornerArc=variant==='corner-arc';
  const wrap=document.createElement('div');
  wrap.className=isCornerArc?'brand-nav-wrap is-corner-arc':'brand-nav-wrap';
  const trigger=document.createElement('button');
  trigger.type='button';
  trigger.className='brand-nav-trigger';
  trigger.setAttribute('aria-haspopup','menu');
  trigger.setAttribute('aria-expanded','false');
  if(menuId)trigger.setAttribute('aria-controls',menuId);
  if(!isCornerArc)trigger.title='Navegar entre as telas';
  trigger.innerHTML=`<img src="./assets/teleios-icon.png" alt="" class="library-brand-icon"><span class="brand-nav-brand">Téleios</span><span class="brand-nav-sep" aria-hidden="true">/</span><span class="brand-nav-current">Sermões</span>${BRAND_CHEVRON_SVG}`;
  const brandIcon=trigger.querySelector('.library-brand-icon');
  const syncArcOrigin=()=>{
    if(!isCornerArc||!brandIcon)return;
    const rect=brandIcon.getBoundingClientRect();
    if(rect.width>0&&rect.height>0){
      wrap.style.setProperty('--arc-cx',`${(rect.left+rect.width/2).toFixed(1)}px`);
      wrap.style.setProperty('--arc-cy',`${(rect.top+rect.height/2).toFixed(1)}px`);
    }
  };

  const menu=document.createElement('div');
  menu.className=isCornerArc?'brand-nav-menu brand-nav-arc-menu':'brand-nav-menu';
  menu.setAttribute('role','menu');
  menu.setAttribute('aria-label','Navegação principal');
  if(menuId)menu.id=menuId;
  if(isCornerArc){
    menu.hidden=false;
    menu.setAttribute('aria-hidden','true');
    menu.inert=true;
  }else{
    menu.hidden=true;
  }

  let backdrop=null;
  if(isCornerArc){
    backdrop=document.createElement('div');
    backdrop.className='brand-nav-arc-backdrop';
    backdrop.setAttribute('aria-hidden','true');
    const innerRing=document.createElement('span');
    innerRing.className='brand-nav-arc-ring';
    innerRing.setAttribute('aria-hidden','true');
    const svgNS='http://www.w3.org/2000/svg';
    const arcPathId=`${menuId||'brand-nav'}-arc-label-path`;
    const arcLabels=document.createElementNS(svgNS,'svg');
    arcLabels.setAttribute('class','brand-nav-arc-labels');
    arcLabels.setAttribute('viewBox','0 0 324 324');
    arcLabels.setAttribute('aria-hidden','true');
    const track=document.createElementNS(svgNS,'circle');
    track.setAttribute('class','brand-nav-arc-track');
    track.setAttribute('cx','162');
    track.setAttribute('cy','162');
    track.setAttribute('r','118');
    const defs=document.createElementNS(svgNS,'defs');
    const path=document.createElementNS(svgNS,'path');
    path.setAttribute('id',arcPathId);
    path.setAttribute('d','M 122.92 307.85 A 151 151 0 0 0 307.85 122.92');
    defs.append(path);
    arcLabels.append(track,defs);
    const labelOffsets=['15.833%','38.333%','60.833%','83.333%'];
    UNIFIED_NAV_ITEMS.forEach((item,index)=>{
      const text=document.createElementNS(svgNS,'text');
      text.setAttribute('class','brand-nav-arc-label');
      text.setAttribute('data-arc-label',String(index));
      const textPath=document.createElementNS(svgNS,'textPath');
      textPath.setAttribute('href',`#${arcPathId}`);
      textPath.setAttribute('startOffset',labelOffsets[index]||'50%');
      textPath.setAttribute('text-anchor','middle');
      textPath.textContent=item.label.toLocaleUpperCase('pt-BR');
      text.append(textPath);
      arcLabels.append(text);
    });
    menu.append(innerRing,arcLabels);
  }else{
    const heading=document.createElement('div');
    heading.className='brand-nav-menu-heading';
    heading.textContent='Navegar para';
    menu.append(heading);
  }

  UNIFIED_NAV_ITEMS.forEach((item,index)=>{
    const btn=document.createElement('button');
    btn.type='button';
    btn.setAttribute('role','menuitem');
    btn.dataset.navTarget=item.id;
    if(isCornerArc)btn.dataset.arcIndex=String(index);
    if(itemIds[item.id])btn.id=itemIds[item.id];
    btn.setAttribute('aria-label',item.ariaLabel);
    btn.title=item.description?`${item.label} — ${item.description}`:item.label;
    btn.innerHTML=`<span class="brand-nav-item-icon" aria-hidden="true">${item.icon}</span><span class="brand-nav-item-copy"><span class="brand-nav-item-label">${item.label}</span><span class="brand-nav-item-desc">${item.description}</span></span>${BRAND_CHECK_SVG}`;
    btn.onclick=()=>navigateToAppScreen(item.id);
    menu.append(btn);
  });

  const cancelCloseTimer=()=>{
    if(wrap._brandNavCloseTimer){
      clearTimeout(wrap._brandNavCloseTimer);
      wrap._brandNavCloseTimer=null;
    }
  };
  const setMenuOpen=(opening,{mode='click',focus=false}={})=>{
    cancelCloseTimer();
    if(opening){
      closeAccountMenus();
      closeAllBrandNavMenus(wrap);
      if(isCornerArc){
        syncArcOrigin();
        wrap.dataset.openMode=mode;
        wrap.classList.add('is-open');
        menu.setAttribute('aria-hidden','false');
        menu.inert=false;
      }else{
        menu.hidden=false;
      }
      trigger.setAttribute('aria-expanded','true');
      if(focus){
        const focusTarget=menu.querySelector('button[aria-current="page"]')||menu.querySelector('button[data-nav-target]');
        focusTarget?.focus({preventScroll:true});
      }
    }else{
      if(isCornerArc){
        wrap.classList.remove('is-open');
        delete wrap.dataset.openMode;
        menu.setAttribute('aria-hidden','true');
        menu.inert=true;
      }else{
        menu.hidden=true;
      }
      trigger.setAttribute('aria-expanded','false');
    }
  };
  const toggleMenu=(force,opts={})=>{
    const isCurrentlyOpen=isCornerArc?wrap.classList.contains('is-open'):!menu.hidden;
    const opening=typeof force==='boolean'?force:!isCurrentlyOpen;
    setMenuOpen(opening,{mode:opts.mode||'click',focus:opts.focus??opening});
  };

  if(isCornerArc){
    let lastTouchAt=0;
    const hoverQuery=window.matchMedia?.('(hover: hover) and (pointer: fine)');
    const scheduleHoverClose=()=>{
      cancelCloseTimer();
      wrap._brandNavCloseTimer=setTimeout(()=>{
        wrap._brandNavCloseTimer=null;
        if(wrap.dataset.openMode==='hover'){
          setMenuOpen(false);
        }
      },170);
    };

    trigger.addEventListener('pointerdown',event=>{
      if(event.pointerType==='touch'){
        lastTouchAt=Date.now();
      }
    });
    if(brandIcon){
      brandIcon.addEventListener('pointerenter',event=>{
        if(event.pointerType!=='mouse')return;
        if(Date.now()-lastTouchAt<700)return;
        cancelCloseTimer();
        if(!wrap.classList.contains('is-open')){
          setMenuOpen(true,{mode:'hover',focus:false});
        }
      });
      brandIcon.addEventListener('pointerleave',event=>{
        if(event.pointerType!=='mouse')return;
        if(wrap.dataset.openMode==='hover')scheduleHoverClose();
      });
    }
    window.addEventListener('resize',()=>{
      if(wrap.classList.contains('is-open'))syncArcOrigin();
    });
    menu.addEventListener('pointerenter',event=>{
      if(event.pointerType!=='mouse')return;
      cancelCloseTimer();
    });
    menu.addEventListener('pointerleave',event=>{
      if(event.pointerType!=='mouse')return;
      if(wrap.dataset.openMode==='hover')scheduleHoverClose();
    });
    backdrop.addEventListener('click',event=>{
      event.stopPropagation();
      setMenuOpen(false);
    });
    trigger.addEventListener('click',event=>{
      event.stopPropagation();
      if(event.detail===0){
        toggleMenu(undefined,{mode:'keyboard',focus:true});
        return;
      }
      const isTouchClick=(Date.now()-lastTouchAt<700)||!(hoverQuery?.matches);
      if(isTouchClick){
        toggleMenu(undefined,{mode:'touch',focus:false});
        return;
      }
      if(wrap.classList.contains('is-open')&&wrap.dataset.openMode==='hover'){
        wrap.dataset.openMode='click';
        return;
      }
      toggleMenu(undefined,{mode:'click',focus:false});
    });
  }else{
    trigger.addEventListener('click',event=>{
      event.stopPropagation();
      toggleMenu(undefined,{mode:'click',focus:true});
    });
  }

  trigger.addEventListener('keydown',event=>{
    if(event.key==='ArrowDown'||event.key==='ArrowRight'){
      if(!isCornerArc&&event.key==='ArrowRight')return;
      event.preventDefault();
      setMenuOpen(true,{mode:'keyboard',focus:true});
    }
  });
  menu.addEventListener('keydown',event=>{
    const items=[...menu.querySelectorAll('button[data-nav-target]')];
    const index=items.indexOf(document.activeElement);
    if(event.key==='ArrowDown'||event.key==='ArrowRight'){
      if(!isCornerArc&&event.key==='ArrowRight')return;
      event.preventDefault();
      items[(index+1)%items.length]?.focus();
    }else if(event.key==='ArrowUp'||event.key==='ArrowLeft'){
      if(!isCornerArc&&event.key==='ArrowLeft')return;
      event.preventDefault();
      items[(index-1+items.length)%items.length]?.focus();
    }else if(event.key==='Home'){
      event.preventDefault();
      items[0]?.focus();
    }else if(event.key==='End'){
      event.preventDefault();
      items[items.length-1]?.focus();
    }else if(event.key==='Escape'){
      event.preventDefault();
      event.stopPropagation();
      setMenuOpen(false);
      trigger.focus();
    }
  });

  if(backdrop)wrap.append(backdrop,trigger,menu);
  else wrap.append(trigger,menu);
  return wrap;
}
if(!window._brandNavGlobalEventsBound){
  window._brandNavGlobalEventsBound=true;
  document.addEventListener('pointerdown',event=>{
    if(!(event.target instanceof Element)||!event.target.closest('.brand-nav-wrap'))closeAllBrandNavMenus();
  });
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    const openWrap=document.querySelector('.brand-nav-wrap.is-open');
    const openMenu=openWrap?.querySelector('.brand-nav-menu')||document.querySelector('.brand-nav-menu:not(.brand-nav-arc-menu):not([hidden])');
    if(openMenu){
      const trigger=openMenu.closest('.brand-nav-wrap')?.querySelector('.brand-nav-trigger');
      closeAllBrandNavMenus();
      trigger?.focus();
    }
  });
}
function syncThemeButtonState(button,dark){
  button.setAttribute('aria-pressed',String(dark));
  button.setAttribute('aria-label',dark?'Ativar modo claro':'Ativar modo escuro');
  button.title=dark?'Ativar modo claro':'Ativar modo escuro';
}
function createUnifiedUtilitiesFragment(){
  const frag=document.createDocumentFragment();
  const divider=document.createElement('span');
  divider.className='header-util-divider';
  divider.setAttribute('aria-hidden','true');
  const newWindowLink=document.createElement('a');
  newWindowLink.className='icon-button new-window-button';
  newWindowLink.href='./';
  newWindowLink.target='_blank';
  newWindowLink.rel='noopener noreferrer';
  newWindowLink.title='Abrir em nova janela';
  newWindowLink.setAttribute('aria-label','Abrir app em nova janela');
  newWindowLink.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>';
  const themeBtn=document.createElement('button');
  themeBtn.type='button';
  themeBtn.className='icon-button theme-button';
  themeBtn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.4A8.5 8.5 0 0 1 8.6 3.8 8.5 8.5 0 1 0 20.2 15.4Z"/></svg>';
  syncThemeButtonState(themeBtn,document.body.classList.contains('dark-theme'));
  themeBtn.onclick=()=>applyTheme(!document.body.classList.contains('dark-theme'));
  const accountWrap=document.createElement('div');
  accountWrap.className='account-menu-wrap';
  accountWrap.innerHTML='<span class="library-account-name" data-library-account-name hidden></span><button type="button" class="account-avatar-button" data-account-trigger aria-haspopup="menu" aria-expanded="false" aria-label="Abrir opções da conta" title="Conta"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"></circle><path d="M4.5 20a7.5 7.5 0 0 1 15 0"></path></svg></button><div class="account-context-menu" role="menu" hidden><span class="account-email" data-account-email></span><button type="button" role="menuitem" data-account-settings>Configurações</button><button type="button" role="menuitem" data-account-sign-out hidden>Sair da conta</button></div>';
  const trigger=accountWrap.querySelector('[data-account-trigger]');
  const menu=accountWrap.querySelector('.account-context-menu');
  trigger.addEventListener('click',event=>{
    event.stopPropagation();
    closeAllBrandNavMenus();
    const opening=menu.hidden;
    closeAccountMenus();
    menu.hidden=!opening;
    trigger.setAttribute('aria-expanded',String(opening));
  });
  accountWrap.querySelector('[data-account-settings]').addEventListener('click',()=>{
    closeAccountMenus();
    openCloudAccountDialog();
  });
  accountWrap.querySelector('[data-account-sign-out]').addEventListener('click',async event=>{
    const btn=event.currentTarget;
    btn.disabled=true;
    await cloudStorage.signOut();
    btn.disabled=false;
  });
  frag.append(divider,newWindowLink,themeBtn,accountWrap);
  return frag;
}
function attachUnifiedHeaderToOverlay(screen,menuId){
  const header=screen?.querySelector('.library-header');
  if(!header||header.dataset.unifiedHeader==='true')return;
  header.dataset.unifiedHeader='true';
  const brand=header.querySelector('.library-brand');
  const switcher=createBrandNavSwitcher({menuId});
  if(brand)brand.replaceWith(switcher);
  else header.prepend(switcher);
  const actions=header.querySelector('.library-header-actions');
  if(actions){
    actions.append(createUnifiedUtilitiesFragment());
  }
  ensureSyncStatusChips();
  renderAccountProfile(cloudSession?.user||null,false);
  const email=cloudSession?(cloudSession.user.email||cloudSession.user.user_metadata?.user_name||'Conta conectada'):'';
  header.querySelectorAll('[data-account-email]').forEach(node=>{node.textContent=email});
  header.querySelectorAll('[data-account-sign-out]').forEach(button=>{button.hidden=!cloudSession});
}
function showSermonLibrary(){window._focusPomodoro?.flushStudyLog?.();clearTimeout(outlineSaveTimer);outlineSaveTimer=0;closeAllHeaderDrawers();closeLibraryOverlays();closeDiagramTools();saveActiveDiagramToSermon();saveSermon();renderSermonLibrary();document.querySelector('#sermon-library-screen').hidden=false;document.body.classList.add('sermon-library-open');syncUnifiedHeaderActiveNav('sermons');window._focusPomodoro?.syncVisibility?.()}
function openStandaloneBible(showPicker=true){window._focusPomodoro?.flushStudyLog?.();clearTimeout(outlineSaveTimer);outlineSaveTimer=0;closeAllHeaderDrawers();closeLibraryOverlays();saveActiveDiagramToSermon();saveSermon();activeDiagramSermonId='';selectSermon(null);switchDiagramWorkspace(standaloneDiagramStorageKey,true);setPassageWorkspace(true,true);document.querySelector('#sermon-library-screen').hidden=true;document.body.classList.remove('sermon-library-open');document.body.classList.add('standalone-bible-mode');window.openStandaloneBiblePane();syncUnifiedHeaderActiveNav('bible');window._focusPomodoro?.syncVisibility?.();if(showPicker&&!passageTabs.length)showPassagePicker();}
const resumeSermonKey='canvas-biblico-resume-sermon-v1';
let currentAppliedProfileId='';
function snapshotSermonStructure(profile){if(!profile)return null;return {profileId:profile.id,name:profile.name,structure:JSON.parse(JSON.stringify(profile.structure))}}
function setSermonStructureProfile(profile){if(!profile)return;sermonData.structureProfileId=profile.id;sermonData.structureSnapshot=snapshotSermonStructure(profile)}
function applySermonProfile(profileId,{preserveFlowRoot=null,persistGlobalActive=true}={}){
 const state=getStructureProfiles(),snapshot=sermonData.structureSnapshot,profile=profileId==='none'?{id:'none',name:'Nenhuma',structure:{...JSON.parse(JSON.stringify(bundledSermonOutline)),parts:[],stages:[]}}:snapshot?.profileId===profileId&&snapshot.structure?{id:profileId,name:snapshot.name||'Estrutura do sermão',structure:snapshot.structure}:state.profiles.find(item=>item.id===profileId);if(!profile)return;
 currentAppliedProfileId=profileId;
 sermonOutlineSource=JSON.parse(JSON.stringify(profile.structure));
 for(const key of Object.keys(sermonV2FieldSources))delete sermonV2FieldSources[key];
 sermonOutline=normalizeSermonOutline(sermonOutlineSource);
 sermonGenres={...bundledSermonOutline.genres,...(sermonOutline.genres||{})};sermonGenreQuestions=sermonOutline.genreQuestions;sermonFormSections=sermonOutline.sections;sermonApplicationQuestions=sermonOutline.applicationQuestions;
 for(const bank of Object.values(sermonGenreQuestions||{}))for(const fields of Object.values(bank))for(const field of fields)sermonV2FieldSources[field.id]=field;
 sermonStageSections=Object.fromEntries(Object.entries(sermonOutline.stages).map(([key,value])=>[key,value.sections]));
 sermonStageMeta=Object.fromEntries(Object.entries(sermonOutline.stages).map(([key,value])=>[key,{...value,passageTabMode:sermonOutlineSource.stages.find(item=>item.id===key)?.passageTabMode||(/livro/i.test(value.title)?'books':/passagem|ouvintes/i.test(value.title)?'passages':'none')}]));
 preparationStages=Object.keys(sermonStageMeta).filter(key=>!['esboco','pulpito'].includes(key)&&!sermonOutlineSource.stages.find(item=>item.id===key)?.preliminary);
 if(persistGlobalActive){state.activeId=profileId;persistStructureProfiles()}
 const nav=document.querySelector('.sermon-steps');nav.querySelectorAll('[data-stage]').forEach(button=>button.remove());
 for(const key of [...new Set([...Object.keys(sermonStageMeta),'esboco','pulpito'])]){
  const button=document.createElement('button');button.type='button';button.className='sermon-step';button.dataset.stage=key;
  const num=numberPreparationStage(key);button.textContent=(num?num+' ':'')+(sermonStageMeta[key]?.navLabel||sermonStageMeta[key]?.title||(key==='esboco'?'Esboço':'Púlpito'));
  button.onclick=()=>window.openWorkspacePane(key);nav.append(button);
 }
 for(const pane of dockPanes.filter(pane=>pane.view==='stage')){
  if(pane.root===preserveFlowRoot&&pane.stage==='flow')continue;
  if(!sermonStageMeta[pane.stage]&&!['esboco','pulpito','flow'].includes(pane.stage)){pane.stage='flow';renderFlowStage(pane.root)}else renderStage(pane.stage,pane.root);
 }
}
function openSermon(record) {
  if(outlineSaveTimer){clearTimeout(outlineSaveTimer);outlineSaveTimer=0;saveSermon();}
  saveActiveDiagramToSermon();
  record=sermonLibrary.find(item=>item.id===record?.id)||record;
  selectSermon(record);
  const profiles=getStructureProfiles(),fallbackProfileId=profiles.activeId||profiles.profiles[0]?.id||'principal';
  let profileId=record?.data?.structureSnapshot?.profileId||record?.data?.structureProfileId;
  if(!profileId||(profileId!=='none'&&!record?.data?.structureSnapshot&&!profiles.profiles.some(item=>item.id===profileId)))profileId=fallbackProfileId;
  if(record?.data&&!record.data.structureProfileId)record.data.structureProfileId=profileId;
  if(profileId==='none'&&!sermonData.structureSnapshot)sermonData.structureSnapshot={profileId:'none',name:'Nenhuma',structure:{...JSON.parse(JSON.stringify(bundledSermonOutline)),parts:[],stages:[]}};
  if(profileId!=='none'&&sermonData.structureSnapshot?.profileId!==profileId){const profile=profiles.profiles.find(item=>item.id===profileId);if(profile)sermonData.structureSnapshot=snapshotSermonStructure(profile)}
  if(record?.data){record.data={...record.data,structureProfileId:profileId,...(sermonData.structureSnapshot?{structureSnapshot:sermonData.structureSnapshot}:{})};try{localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary))}catch{}}
  sermonData.structureProfileId=profileId;
  if(profileId!==currentAppliedProfileId)applySermonProfile(profileId,{persistGlobalActive:false});
  activeDiagramSermonId=record?.id||'';
  const sermonDiagram=record?.data?.diagram;
  if(sermonDiagram?.version===1&&Array.isArray(sermonDiagram.items))switchDiagramWorkspace(diagramStorageKey,false,sermonDiagram);
  else switchDiagramWorkspace(diagramStorageKey,true);
  setPassageWorkspace(false);
  $('sermon-library-screen').hidden=true;
  document.body.classList.remove('sermon-library-open');
  document.body.classList.remove('standalone-bible-mode');
  syncUnifiedHeaderActiveNav('sermons');
  ensurePulpitRecordFields();
  const stagePanes=dockPanes.filter(pane=>pane.view==='stage');
  const activeStage=stagePanes.find(pane=>pane.element.classList.contains('dock-pane-focused'))
    ||stagePanes.find(pane=>pane.root===stageRoot);
  for(const pane of stagePanes)if(pane!==activeStage){if(pane.stage==='sermon-properties')renderFlowStage(pane.root);else renderStage(pane.stage,pane.root)}
  if(activeStage){if(activeStage.stage==='sermon-properties')renderFlowStage(activeStage.root);else renderStage(activeStage.stage,activeStage.root)}
  const initialTab=record.data?.lastWorkspaceTab||'flow';
  window.openWorkspacePane(['bible','diagram','flow','sermon-properties','esboco','pulpito',...Object.keys(sermonStageMeta)].includes(initialTab)?initialTab:'flow');
  syncDiagramViewport();
  window._focusPomodoro?.syncVisibility?.();
}
function createSermon() {
  const title=prompt('Nome do novo serm\u00e3o','Novo serm\u00e3o');
  if(title===null)return;
  saveActiveDiagramToSermon();
  activeDiagramSermonId='';
  switchDiagramWorkspace(diagramStorageKey,true);
  setPassageWorkspace(false,false);
  const name=title.trim().slice(0,100)||'Serm\u00e3o sem t\u00edtulo';
  const profileState=getStructureProfiles();
  const record={id:globalThis.crypto?.randomUUID?.()||String(Date.now()),title:name,
    updatedAt:new Date().toISOString(),data:{sermonTitle:name,structureProfileId:profileState.activeId||profileState.profiles[0]?.id||'principal',structureSnapshot:snapshotSermonStructure(profileState.profiles.find(item=>item.id===(profileState.activeId||profileState.profiles[0]?.id))||profileState.profiles[0]),diagram:blankDiagramState()}};
  sermonLibrary.unshift(record);
  localStorage.setItem(sermonLibraryKey,JSON.stringify(sermonLibrary));
  items=[];connections=[];divisions=new Set();selected.clear();selectedConnectionIndex=-1;original=false;historyCurrent=null;undoStack=[];redoStack=[];updateHistoryButtons();
  try{localStorage.setItem(key,JSON.stringify(blankDiagramState()))}catch{}
  passageTabs=[];currentPassageId='';activeVerses=[];selectedRange=null;passageLoadSerial++;$('passage-title').textContent='Selecionar passagem';$('reference-input').value='';
  try{localStorage.setItem('canvas-biblico-passages-v1','[]')}catch{}
  passageRoot.replaceChildren(Object.assign(document.createElement('p'),{className:'reader-placeholder',textContent:'Adicione uma passagem para come\u00e7ar.'}));renderPassageTabs();render();
  openSermon(record);
}

const sermonStructureProfilesKey='canvas-biblico-sermon-structure-profiles-v1';let sermonStructureProfiles=null,selectedStructureProfileId='';
const bundledStructureProfileIds=new Set([...(bundledSermonStructureProfiles.profiles||[]).map(profile=>profile.id),'pregacao-expositiva']);
function rememberDeletedStructureProfile(state,profile){if(!state||!profile||!bundledStructureProfileIds.has(profile.id))return;state.excludedBundledProfileIds=Array.isArray(state.excludedBundledProfileIds)?state.excludedBundledProfileIds:[];if(!state.excludedBundledProfileIds.includes(profile.id))state.excludedBundledProfileIds.push(profile.id)}
function migrateExpositoryStructure(structure){
  if(!structure||!Array.isArray(structure.stages))return false;
  const sourceIds=['contexto','exegese','linha-melodica','reflexao-teologica','organizacao','contextualizacao','aplicacao'];
  const byId=new Map(structure.stages.map(stage=>[stage.id,stage]));
  if(!sourceIds.some(id=>byId.has(id))||structure.stages.length<=4)return false;
  const merge=(id,ids)=>{const base=expositorySermonOutline.stages.find(stage=>stage.id===id);return{...base,groups:ids.flatMap(sourceId=>byId.get(sourceId)?.groups||[])}};
  const preserved=structure.stages.filter(stage=>stage.preliminary||!sourceIds.includes(stage.id));
  structure.stages=[...preserved.filter(stage=>stage.preliminary),merge('exegese',['contexto','exegese','linha-melodica']),merge('teologia',['reflexao-teologica','organizacao']),merge('aplicacao',['contextualizacao','aplicacao']),...preserved.filter(stage=>!stage.preliminary)];
  structure.parts=JSON.parse(JSON.stringify(expositorySermonOutline.parts));
  return true;
}
function ensureGenreSectionBanks(structure){
  if(!structure||!Array.isArray(structure.stages))return false;
  let changed=false;const previousGenres=JSON.stringify(structure.genres||{});structure.genres={...bundledSermonOutline.genres,...(structure.genres||{})};if(JSON.stringify(structure.genres)!==previousGenres)changed=true;const seen=new Set();
  for(const stage of structure.stages)for(const group of stage.groups||[])for(const field of group.fields||[])if(field.id)seen.add(field.id);
  for(const stage of structure.stages)for(const group of stage.groups||[]){
    if(!group.genreBlock)continue;
    const canonicalSection=['leituraGenero','generoLivro','generoPassagem'].includes(group.id);
    if(!Object.hasOwn(group,'genreQuestions')){
      const titleKey=String(group.title||'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR');
      const isNewSection=/^nova-secao(?:-|$)/i.test(String(group.id||''))||titleKey==='nova secao';
      group.genreQuestions=isNewSection?{}:JSON.parse(JSON.stringify(structure.genreQuestions?.[group.genreBlock]||{}));
      changed=true;
    }else if(canonicalSection&&!Object.values(group.genreQuestions||{}).some(fields=>Array.isArray(fields)&&fields.length)){
      const legacy=structure.genreQuestions?.[group.genreBlock]||{};
      if(Object.values(legacy).some(fields=>Array.isArray(fields)&&fields.length)){group.genreQuestions=JSON.parse(JSON.stringify(legacy));changed=true}
    }
    for(const [genre,fields] of Object.entries(group.genreQuestions||{})){
      const ids=new Map();
      for(const field of fields||[]){
        const old=String(field.id||'');if(!old)continue;
        let next=old;
        if(seen.has(next)){const prefix=String(stage.id||'etapa')+'-'+String(group.id||'secao');next=prefix+'-'+old;let suffix=2;while(seen.has(next))next=prefix+'-'+old+'-'+suffix++;field.id=next;changed=true}
        seen.add(next);if(!ids.has(old))ids.set(old,next);
      }
      for(const field of fields||[])for(const prop of ['relatedQuestions','dependsOn','refs'])if(Array.isArray(field[prop]))field[prop]=field[prop].map(id=>ids.get(id)||id);
    }
  }
  return changed;
}
function ensureExpositoryGenreSetup(structure){
  if(!structure||!Array.isArray(structure.stages))return false;
  let changed=false;
  const previousGenres=JSON.stringify(structure.genres||{}),previousQuestions=JSON.stringify(structure.genreQuestions||{});
  structure.genres={...expositorySermonOutline.genres,...(structure.genres||{})};
  const saved=structure.genreQuestions||{};
  structure.genreQuestions={...saved};
  if(JSON.stringify(structure.genres)!==previousGenres||JSON.stringify(structure.genreQuestions)!==previousQuestions)changed=true;
  const exegesis=structure.stages.find(stage=>stage.id==='exegese');
  if(!exegesis)return true;
  exegesis.groups||=[];
  let genreGroup=exegesis.groups.find(group=>group.id==='leituraGenero');
  const defaultGroup=expositorySermonOutline.stages.find(stage=>stage.id==='exegese')?.groups.find(group=>group.id==='leituraGenero');
  if(!genreGroup&&defaultGroup){genreGroup=JSON.parse(JSON.stringify(defaultGroup));exegesis.groups.push(genreGroup);changed=true}
  else if(genreGroup&&!Object.hasOwn(genreGroup,'genreBlock')){genreGroup.genreBlock='passagem';changed=true}
  return changed;
}
function getStructureProfiles(){
  if(sermonStructureProfiles)return sermonStructureProfiles;
  let saved=null;
  try{saved=JSON.parse(localStorage.getItem(sermonStructureProfilesKey)||'null')}catch{}
  const hasSavedProfiles=!!saved&&Array.isArray(saved.profiles);
  const state=hasSavedProfiles?saved:{activeId:'none',profiles:[]};
  let modified=!hasSavedProfiles;
  if(!Array.isArray(state.excludedBundledProfileIds)){state.excludedBundledProfileIds=[];modified=true}
  const expository=state.profiles.find(profile=>profile.id==='pregacao-expositiva');
  if(expository){if(migrateExpositoryStructure(expository.structure))modified=true;if(ensureExpositoryGenreSetup(expository.structure))modified=true}
  for(const profile of state.profiles)if(ensureGenreSectionBanks(profile.structure))modified=true;
  if(modified)try{localStorage.setItem(sermonStructureProfilesKey,JSON.stringify(state))}catch{}
  sermonStructureProfiles=state;
  return state;
}function persistStructureProfiles(){try{const previous=JSON.parse(localStorage.getItem(sermonStructureProfilesKey)||'null');if(Array.isArray(previous?.profiles)){const currentIds=new Set((sermonStructureProfiles?.profiles||[]).map(profile=>profile.id));for(const profile of previous.profiles)if(!currentIds.has(profile.id))rememberDeletedStructureProfile(sermonStructureProfiles,profile)}localStorage.setItem(sermonStructureProfilesKey,JSON.stringify(sermonStructureProfiles))}catch{}}
function structureProfileStageMarkup(){const state=getStructureProfiles(),selected=sermonData.structureProfileId||state.activeId||state.profiles[0]?.id;return '<div class="stage-fields form-sections"><section class="stage-structure-profile form-section"><header><h2>Perfil de estrutura</h2></header><div class="form-section-fields sermon-properties-inline-grid"><label class="sermon-field"><span>Estrutura do serm\u00e3o</span><select data-stage-structure-profile aria-label="Perfil de estrutura do sermão">'+state.profiles.map(profile=>'<option value="'+escapeHtml(profile.id)+'" '+(profile.id===selected?'selected':'')+'>'+escapeHtml(profile.name)+'</option>').join('')+'</select></label></div></section></div>'}function structureProfilesMarkup(){const state=getStructureProfiles();if(!state.profiles.some(item=>item.id===selectedStructureProfileId))selectedStructureProfileId=state.profiles[0]?.id||'';return '<div class="structure-profile-toolbar"><label>Perfil de estrutura<select id="structure-profile-select">'+state.profiles.map(profile=>'<option value="'+escapeHtml(profile.id)+'" '+(profile.id===selectedStructureProfileId?'selected':'')+'>'+escapeHtml(profile.name)+'</option>').join('')+'</select></label><div class="structure-profile-reorder"><button type="button" data-profile-move="up" aria-label="Mover perfil para cima">&#8593;</button><button type="button" data-profile-move="down" aria-label="Mover perfil para baixo">&#8595;</button></div><div class="structure-profile-actions"><button type="button" data-profile-action="new">Novo perfil</button><button type="button" data-profile-action="duplicate">Duplicar perfil</button><button type="button" data-profile-action="rename">Renomear</button><button type="button" class="structure-danger" data-profile-action="delete" '+(state.profiles.length<=1?'disabled':'')+'>Excluir</button></div></div>'}function bindStructureProfiles(host){const state=getStructureProfiles(),select=host.querySelector('#structure-profile-select');select.onchange=()=>{const profile=state.profiles.find(item=>item.id===select.value);if(!profile)return;selectedStructureProfileId=profile.id;state.activeId=profile.id;structureDraft=JSON.parse(JSON.stringify(profile.structure));persistStructureProfiles();structureSelection={stage:0,group:0};renderStructureEditor()};host.querySelectorAll('[data-profile-move]').forEach(button=>button.onclick=()=>{const index=state.profiles.findIndex(item=>item.id===selectedStructureProfileId),next=index+(button.dataset.profileMove==='up'?-1:1);if(index<0||next<0||next>=state.profiles.length)return;[state.profiles[index],state.profiles[next]]=[state.profiles[next],state.profiles[index]];persistStructureProfiles();renderStructureEditor()});host.querySelectorAll('[data-profile-action]').forEach(button=>button.onclick=()=>{const action=button.dataset.profileAction,active=state.profiles.find(item=>item.id===selectedStructureProfileId);if(action==='new'||action==='duplicate'){const defaultName=action==='new'?'Nova estrutura':(active?.name||'Estrutura')+' - c\u00f3pia',name=prompt(action==='new'?'Nome do novo perfil':'Nome do perfil duplicado',defaultName);if(name===null)return;const blank={...JSON.parse(JSON.stringify(bundledSermonOutline)),parts:[],stages:[]};const profile={id:globalThis.crypto?.randomUUID?.()||String(Date.now()),name:name.trim()||defaultName,structure:JSON.parse(JSON.stringify(action==='new'?blank:structureDraft))};state.profiles.push(profile);state.activeId=profile.id;selectedStructureProfileId=profile.id;structureDraft=JSON.parse(JSON.stringify(profile.structure));structureSelection={stage:0,group:0};persistStructureProfiles();renderStructureEditor()}else if(action==='rename'&&active){const name=prompt('Nome do perfil',active.name);if(name===null)return;active.name=name.trim()||active.name;persistStructureProfiles();renderStructureEditor()}else if(action==='delete'&&active&&state.profiles.length>1){if(!confirm('Excluir o perfil ' + String.fromCharCode(34) + active.name + String.fromCharCode(34) + '?'))return;state.profiles=state.profiles.filter(item=>item!==active);state.activeId=state.profiles[0].id;selectedStructureProfileId=state.activeId;structureDraft=JSON.parse(JSON.stringify(state.profiles[0].structure));structureSelection={stage:0,group:0};persistStructureProfiles();renderStructureEditor()}})}
let structureSelection={stage:0,group:0},structureDraft=null;
let structureEditorView='map',structureMapInstance=null,flowMapInstance=null,flowProfileSaveTimer=null;
function createFlowStructureProfile(root){
  const state=getStructureProfiles(),baseName='Novo perfil',name=prompt('Nome do novo perfil',baseName);
  if(name===null)return;
  const clean=name.trim()||baseName;
  if(state.profiles.some(profile=>normalizeRef(profile.name)===normalizeRef(clean))){report('J\u00e1 existe um perfil com esse nome.');return}
  const structure={...JSON.parse(JSON.stringify(bundledSermonOutline)),parts:[],stages:[]};
  const profile={id:globalThis.crypto?.randomUUID?.()||String(Date.now()),name:clean,structure};
  state.profiles.push(profile);state.activeId=profile.id;setSermonStructureProfile(profile);
  persistStructureProfiles();applySermonProfile(profile.id,{preserveFlowRoot:root,persistGlobalActive:false});renderFlowStage(root);saveSermon();
}
function renderFlowStage(root){
  if(!root)return;
  clearTimeout(flowProfileSaveTimer);flowProfileSaveTimer=null;
  flowMapInstance?.destroy();flowMapInstance=null;
  const record=dockPanes.find(item=>item.root===root);if(record){record.stage='flow';record.tab.textContent='Fluxo';record.element.querySelector('.dock-pane-close')?.setAttribute('aria-label','Fechar aba Fluxo')}
  stageRoot=root;currentStage='flow';setMode('reader');
  let state=getStructureProfiles();
  const requestedProfileId=sermonData.structureProfileId||state.activeId||state.profiles[0]?.id||'none';
  if(requestedProfileId!=='none'&&!state.profiles.some(item=>item.id===requestedProfileId)){
    try{
      const stored=JSON.parse(localStorage.getItem(sermonStructureProfilesKey)||'null');
      if(Array.isArray(stored?.profiles)&&stored.profiles.some(item=>item.id===requestedProfileId)){sermonStructureProfiles=stored;state=stored}
    }catch{}
  }
  const sermonSnapshot=sermonData.structureSnapshot?.profileId===requestedProfileId?sermonData.structureSnapshot:null;
  const selected=sermonSnapshot||state.profiles.some(item=>item.id===requestedProfileId)||requestedProfileId==='none'?requestedProfileId:state.activeId||state.profiles[0]?.id||'none';
  const profile=sermonSnapshot?{id:selected,name:sermonSnapshot.name||'Estrutura do sermão',structure:sermonSnapshot.structure}:state.profiles.find(item=>item.id===selected),structure=selected==='none'?null:profile?.structure;
  root.dataset.stage='flow';root.innerHTML='<section class="flow-profile-picker"><label for="flow-profile-select">Perfil de fluxo exegético</label><select id="flow-profile-select" aria-label="Perfil de fluxo exegético"></select><details class="flow-profile-menu"><summary aria-label="Ações do perfil" title="Ações do perfil"><span aria-hidden="true">⋯</span></summary><div class="flow-profile-actions" role="group" aria-label="Ações do perfil"><button type="button" data-flow-profile-action="create">Criar perfil</button><button type="button" data-flow-profile-action="rename">Renomear</button><button type="button" data-flow-profile-action="duplicate">Duplicar</button><button type="button" data-flow-profile-action="delete">Excluir</button><button type="button" data-flow-profile-action="share">Compartilhar</button><button type="button" data-flow-profile-action="catalog">Carregar perfil compartilhado…</button></div></details></section><section class="flow-map" aria-label="Mapa da estrutura"></section>';
  const selectOptions='<option value="none">Nenhuma</option>'+(sermonSnapshot&&!state.profiles.some(item=>item.id===sermonSnapshot.profileId)?'<option value="'+escapeHtml(sermonSnapshot.profileId)+'">'+escapeHtml(sermonSnapshot.name||'Estrutura deste sermão')+' (cópia do sermão)</option>':'')+state.profiles.map(item=>'<option value="'+escapeHtml(item.id)+'">'+escapeHtml(item.name)+'</option>').join('');root.querySelector('#flow-profile-select').innerHTML=selectOptions;
  const select=root.querySelector('#flow-profile-select');select.value=selected;
  select.onchange=()=>{const next=select.value;const nextProfile=next==='none'?{id:'none',name:'Nenhuma',structure:{...JSON.parse(JSON.stringify(bundledSermonOutline)),parts:[],stages:[]}}:getStructureProfiles().profiles.find(item=>item.id===next);if(!nextProfile)return;setSermonStructureProfile(nextProfile);saveSermon();applySermonProfile(next,{persistGlobalActive:false})};
  const profileActions=root.querySelector('.flow-profile-actions');
   const profileMenu=root.querySelector('.flow-profile-menu');profileActions?.addEventListener('click',event=>{const button=event.target.closest('[data-flow-profile-action]');if(button&&!button.disabled)profileMenu.open=false},true);if(!root._flowProfileMenuDismissBound){root._flowProfileMenuDismissBound=true;root.addEventListener('click',event=>{const menu=root.querySelector('.flow-profile-menu');if(menu&&!menu.contains(event.target))menu.open=false});root.addEventListener('keydown',event=>{const menu=root.querySelector('.flow-profile-menu');if(event.key==='Escape'&&menu?.open){menu.open=false;menu.querySelector('summary')?.focus()}})}
   const syncProfileActionState=()=>{for(const button of profileActions?.querySelectorAll('button')||[]){const action=button.dataset.flowProfileAction;button.disabled=action==='catalog'||action==='create'?false:(select.value==='none'||(action==='delete'&&getStructureProfiles().profiles.length<=1))}};
  profileActions?.querySelector('[data-flow-profile-action="create"]')?.addEventListener('click',event=>{event.stopPropagation();createFlowStructureProfile(root)});
  syncProfileActionState();select.addEventListener('change',syncProfileActionState);
   profileActions?.addEventListener('click',event=>{const button=event.target.closest('[data-flow-profile-action]');if(!button||button.disabled)return;const action=button.dataset.flowProfileAction;if(action==='catalog'){showSharedProfilesPicker();return}const profiles=getStructureProfiles(),active=profile?.id===select.value?profile:profiles.profiles.find(item=>item.id===select.value);if(!active)return;if(action==='share'){void publishStructureProfileToCatalog(active,{button});return}if(action==='rename'){const name=prompt('Nome do perfil',active.name);if(name===null)return;const clean=name.trim();if(!clean)return;if(profiles.profiles.some(item=>item!==active&&normalizeRef(item.name)===normalizeRef(clean))){report('J\u00e1 existe um perfil com esse nome.');return}active.name=clean;if(sermonData.structureSnapshot?.profileId===active.id)sermonData.structureSnapshot.name=clean;persistStructureProfiles();renderFlowStage(root);saveSermon();return}if(action==='duplicate'){const defaultName=active.name+' - c\u00f3pia',name=prompt('Nome do perfil duplicado',defaultName);if(name===null)return;const clean=name.trim()||defaultName;if(profiles.profiles.some(item=>normalizeRef(item.name)===normalizeRef(clean))){report('J\u00e1 existe um perfil com esse nome.');return}const copy={id:globalThis.crypto?.randomUUID?.()||String(Date.now()),name:clean,structure:JSON.parse(JSON.stringify(active.structure))};profiles.profiles.push(copy);setSermonStructureProfile(copy);persistStructureProfiles();renderFlowStage(root);saveSermon();return}if(action==='delete'&&profiles.profiles.some(item=>item.id===active.id)&&profiles.profiles.length>1&&confirm('Excluir o perfil '+String.fromCharCode(34)+active.name+String.fromCharCode(34)+'?')){profiles.profiles=profiles.profiles.filter(item=>item!==active);const fallback=profiles.profiles[0];if(profiles.activeId===active.id)profiles.activeId=fallback.id;persistStructureProfiles();if(sermonData.structureProfileId===active.id&&sermonData.structureSnapshot?.profileId!==active.id){setSermonStructureProfile(fallback);applySermonProfile(fallback.id,{persistGlobalActive:false})}renderFlowStage(root);saveSermon()}});
  const mapHost=root.querySelector('.flow-map');
  if(!structure?.stages?.length){
    const canAddStage=selected!=='none'&&!!profile;
    mapHost.innerHTML=`<div class="flow-empty"><strong>${canAddStage?'Este perfil ainda não tem etapas':state.profiles.length?'Sem etapas configuradas':'Nenhum perfil carregado'}</strong><span>${canAddStage?'Crie a primeira etapa para começar a organizar este perfil.':state.profiles.length?'A opção “Nenhuma” mantém as abas gerais, sem etapas de estrutura.':'Crie um perfil vazio ou carregue um perfil compartilhado pelos botões acima.'}</span><div class="flow-empty-actions">${canAddStage?'<button type="button" class="primary" data-flow-add-stage>+ Adicionar primeira etapa</button>':''}<button type="button" data-flow-edit-structure>Editar estrutura</button></div></div>`;
    const addButton=mapHost.querySelector('[data-flow-add-stage]');
    addButton?.addEventListener('click',()=>{
      const currentProfile=getStructureProfiles().profiles.find(item=>item.id===selected);
      if(!currentProfile)return;
      const currentStages=Array.isArray(currentProfile.structure?.stages)?currentProfile.structure.stages:[];
      const usedIds=new Set(currentStages.map(item=>item.id));let index=1;
      while(usedIds.has(`nova-etapa-${index}`))index++;
      currentProfile.structure={...currentProfile.structure,stages:[...currentStages,{id:`nova-etapa-${index}`,title:'Nova etapa',navLabel:'Nova etapa',intro:'',groups:[]}]};
      setSermonStructureProfile(currentProfile);
      applySermonProfile(currentProfile.id,{preserveFlowRoot:root,persistGlobalActive:false});
      renderFlowStage(root);saveSermon();
    });
    mapHost.querySelector('[data-flow-edit-structure]')?.addEventListener('click',openStructureManager);
    return;
  }
  let lastFlowStructure=JSON.stringify(structure);
  flowMapInstance=mountStructureMap(mapHost,{structure:JSON.parse(lastFlowStructure),profile,dark:document.body.classList.contains('dark-theme'),hideTransfer:true,onChange:updated=>{const serialized=JSON.stringify(updated);if(serialized===lastFlowStructure)return;lastFlowStructure=serialized;sermonData.structureSnapshot={profileId:profile.id,name:profile.name,structure:JSON.parse(serialized)};sermonData.structureProfileId=profile.id;clearTimeout(flowProfileSaveTimer);flowProfileSaveTimer=setTimeout(()=>saveSermon(),350)}});
}
function bindStructureProfileTransfer(host){
  let menu=host.querySelector('.structure-profile-menu>div');
  if(!menu){
    const actions=host.querySelector('.structure-profile-actions');
    if(!actions)return;
    const profileMenu=document.createElement('details');
    profileMenu.className='structure-context-menu structure-profile-menu';
    profileMenu.innerHTML='<summary aria-label="Ações do perfil" title="Ações do perfil">⋯</summary><div></div>';
    menu=profileMenu.querySelector('div');
    menu.append(...actions.children);
    actions.replaceWith(profileMenu);
  }
  menu.insertAdjacentHTML('beforeend','<button type="button" data-profile-transfer="share">Compartilhar este perfil</button><button type="button" data-profile-transfer="catalog">Perfis compartilhados…</button><button type="button" data-profile-transfer="export">Exportar este perfil</button><button type="button" data-profile-transfer="export-all">Exportar todos os perfis</button><button type="button" data-profile-transfer="import">Importar perfis…</button>');
  const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.hidden=true;input.dataset.profileImport='';host.append(input);
  const status=document.createElement('p');status.className='structure-transfer-status';status.setAttribute('role','status');status.hidden=true;host.querySelector('.structure-profile-toolbar').after(status);
  const message=(text,error=false)=>{const current=host.querySelector('.structure-transfer-status');current.textContent=text;current.hidden=false;current.dataset.error=String(error)};
  menu.querySelectorAll('[data-profile-transfer]').forEach(button=>button.onclick=()=>{
    host.querySelector('.structure-profile-menu').open=false;
    if(button.dataset.profileTransfer==='import'){input.click();return}
    if(button.dataset.profileTransfer==='catalog'){showSharedProfilesPicker();return}
    if(button.dataset.profileTransfer==='share'){
      const state=getStructureProfiles(),profile=state.profiles.find(item=>item.id===selectedStructureProfileId);
      if(!profile){message('Selecione um perfil para compartilhar.',true);return}
      const target={...profile,structure:JSON.parse(JSON.stringify(structureDraft||profile.structure))};
      void publishStructureProfileToCatalog(target,{onSuccess:text=>message(text,false),onError:text=>message(text,true)});
      return;
    }
    try{
      const state=getStructureProfiles(),all=button.dataset.profileTransfer==='export-all';
      const profiles=state.profiles.filter(profile=>all||profile.id===selectedStructureProfileId).map(profile=>({id:profile.id,name:profile.name,structure:JSON.parse(JSON.stringify(profile.id===selectedStructureProfileId?structureDraft:profile.structure))}));
      if(!profiles.length)throw new Error('Selecione um perfil para exportar.');
      for(const profile of profiles)validateSermonStructure(profile.structure);
      download(all?'teleios-perfis-estrutura.json':'teleios-perfil-estrutura.json',JSON.stringify({format:'teleios-structure-profiles',version:1,exportedAt:new Date().toISOString(),activeId:selectedStructureProfileId,profiles},null,2),'application/json;charset=utf-8');
      message(all?'Todos os perfis foram exportados.':'Perfil exportado com as alterações atuais do editor.');
    }catch(error){message('Não foi possível exportar: '+error.message,true)}
  });
  input.onchange=async()=>{
    const file=input.files?.[0];if(!file)return;
    try{
      const parsed=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
      const incoming=parsed?.schemaVersion===2?[{name:file.name.replace(/\.json$/i,''),structure:parsed}]:parsed?.format==='teleios-structure-profiles'&&parsed.version===1?parsed.profiles:null;
      if(!Array.isArray(incoming)||!incoming.length)throw new Error('Escolha um arquivo de perfis do Téleios ou uma estrutura no formato versão 2.');
      const state=getStructureProfiles(),names=new Set(state.profiles.map(profile=>normalizeRef(profile.name))),ids=new Set(state.profiles.map(profile=>profile.id));
      // Validate the entire file before changing any existing profiles.
      const additions=incoming.map(profile=>{
        if(!profile||typeof profile.name!=='string'||!profile.name.trim())throw new Error('Todos os perfis precisam ter um nome.');
        if(!profile.structure||typeof profile.structure!=='object')throw new Error('Um dos perfis não contém uma estrutura válida.');
        const structure=JSON.parse(JSON.stringify(profile.structure));validateSermonStructure(structure);
        const base=profile.name.trim();let name=base,index=1;
        while(names.has(normalizeRef(name)))name=base+(index++===1?' (importado)':` (importado ${index-1})`);
        names.add(normalizeRef(name));
        let id;do{id=globalThis.crypto?.randomUUID?.()||`import-${Date.now()}-${Math.random().toString(36).slice(2)}`}while(ids.has(id));ids.add(id);
        return {id,name,structure};
      });
      const next={...state,profiles:[...state.profiles,...additions]};
      localStorage.setItem(sermonStructureProfilesKey,JSON.stringify(next));sermonStructureProfiles=next;
      renderStructureEditor();
      message(`${additions.length} ${additions.length===1?'perfil importado':'perfis importados'}. Selecione no campo Perfil de estrutura. Os perfis existentes foram preservados.`);
    }catch(error){message('Não foi possível importar: '+error.message,true)}
    finally{input.value=''}
  };
}
let sharedProfilesCatalog=[];
function refreshStructureProfileViews(){
  const flowPanes=(dockPanes||[]).filter(pane=>pane.view==='stage'&&pane.stage==='flow');
  if(flowPanes.length)for(const pane of flowPanes)renderFlowStage(pane.root);
  else if(currentStage==='flow'&&stageRoot)renderFlowStage(stageRoot);
  if(document.querySelector('#structure-manager-dialog[open]'))renderStructureEditor();
}
function findInstalledSharedProfile(state,sharedId){
  return state.profiles.find(item=>item.sharedSourceId===sharedId||item.id===sharedId);
}
async function publishStructureProfileToCatalog(profile,{button,onSuccess,onError}={}){
  const user=cloudStorage?.state?.()?.session?.user;
  if(!user){
    const msg='Entre na sua conta para compartilhar perfis no catálogo.';
    onError?onError(msg):report(msg);
    return false;
  }
  if(button)button.disabled=true;
  try{
    const structure=JSON.parse(JSON.stringify(profile.structure));
    validateSermonStructure(structure);
    const ownShared=profile.sharedSourceId&&(!profile.sharedAuthorId||profile.sharedAuthorId===user.id);
    const sharedId=ownShared?profile.sharedSourceId:(globalThis.crypto?.randomUUID?.()||`shared-${Date.now()}-${Math.random().toString(36).slice(2,8)}`);
    const saved=await cloudStorage.publishSharedStructureProfile({id:sharedId,name:profile.name,structure});
    const state=getStructureProfiles(),local=state.profiles.find(item=>item.id===profile.id);
    if(local){
      local.sharedSourceId=saved.id;
      local.sharedAuthorId=saved.author_id;
      persistStructureProfiles();
    }
    const msg=`Perfil "${saved.name}" compartilhado no catálogo.`;
    onSuccess?onSuccess(msg):report(msg);
    return true;
  }catch(error){
    const msg=error?.message||'Não foi possível compartilhar o perfil.';
    onError?onError(msg):report(msg);
    return false;
  }finally{
    if(button)button.disabled=false;
  }
}
function ensureSharedProfilesPicker(){
  let dialog=$('shared-profiles-picker');
  if(dialog)return dialog;
  dialog=document.createElement('dialog');
  dialog.id='shared-profiles-picker';
  dialog.className='bible-repository-picker shared-profiles-picker';
  dialog.setAttribute('aria-labelledby','shared-profiles-picker-title');
  dialog.innerHTML='<form method="dialog"><header><div><span class="library-eyebrow">PERFIS COMPARTILHADOS</span><h2 id="shared-profiles-picker-title">Escolha perfis de fluxo exegético</h2><p>Os perfis selecionados serão baixados do catálogo compartilhado para este dispositivo.</p></div><button type="button" data-shared-profiles-close aria-label="Fechar">&times;</button></header><div class="repository-edition-list" data-shared-profiles-list></div><p data-repository-status data-shared-profiles-status role="status"></p><footer><button type="button" data-shared-profiles-cancel>Cancelar</button><button type="button" class="primary" data-shared-profiles-download>Baixar selecionados</button></footer></form>';
  document.body.append(dialog);
  dialog.querySelector('[data-shared-profiles-close]').onclick=()=>dialog.close();
  dialog.querySelector('[data-shared-profiles-cancel]').onclick=()=>dialog.close();
  dialog.querySelector('[data-shared-profiles-download]').onclick=downloadSelectedSharedProfiles;
  return dialog;
}
function renderSharedProfilesPickerList(dialog){
  const list=dialog.querySelector('[data-shared-profiles-list]');
  if(!list)return;
  list.replaceChildren();
  const state=getStructureProfiles(),userId=cloudStorage?.state?.()?.session?.user?.id||'';
  if(!sharedProfilesCatalog.length){
    const empty=document.createElement('p');
    empty.className='shared-profiles-empty';
    empty.textContent='Nenhum perfil compartilhado no catálogo ainda.';
    list.append(empty);
    return;
  }
  for(const item of sharedProfilesCatalog){
    const row=document.createElement('div'),label=document.createElement('label'),input=document.createElement('input'),description=document.createElement('span');
    const installed=findInstalledSharedProfile(state,item.id);
    const stageCount=Array.isArray(item.structure?.stages)?item.structure.stages.length:0;
    const meta=[item.author_name?`por ${item.author_name}`:'',`${stageCount} ${stageCount===1?'etapa':'etapas'}`].filter(Boolean).join(' · ');
    row.className='repository-edition-row';
    row.dataset.sharedProfileId=item.id;
    input.type='checkbox';
    input.value=item.id;
    input.checked=!!installed;
    description.textContent=item.name+(meta?` (${meta})`:'');
    label.append(input,description);
    row.append(label);
    if(installed){
      const remove=document.createElement('button');
      remove.type='button';
      remove.textContent='Excluir';
      remove.setAttribute('aria-label',`Excluir ${item.name} deste dispositivo`);
      remove.onclick=()=>{
        const current=getStructureProfiles();
        if(current.profiles.length<=1){
          dialog.querySelector('[data-shared-profiles-status]').textContent='Mantenha ao menos um perfil neste dispositivo.';
          return;
        }
        current.profiles=current.profiles.filter(entry=>entry!==installed);
        const fallback=current.profiles[0];
        if(current.activeId===installed.id)current.activeId=fallback.id;
        if(sermonData.structureProfileId===installed.id){sermonData.structureProfileId=fallback.id;saveSermon()}
        persistStructureProfiles();
        refreshStructureProfileViews();
        dialog.querySelector('[data-shared-profiles-status]').textContent=`"${item.name}" removido deste dispositivo.`;
        renderSharedProfilesPickerList(dialog);
      };
      row.append(remove);
    }
    if(userId&&item.author_id===userId){
      const unpublish=document.createElement('button');
      unpublish.type='button';
      unpublish.textContent='Despublicar';
      unpublish.setAttribute('aria-label',`Remover ${item.name} do catálogo compartilhado`);
      unpublish.onclick=async()=>{
        if(!confirm(`Remover "${item.name}" do catálogo compartilhado para todos os usuários?`))return;
        unpublish.disabled=true;
        try{
          await cloudStorage.deleteSharedStructureProfile(item.id);
          sharedProfilesCatalog=sharedProfilesCatalog.filter(entry=>entry.id!==item.id);
          dialog.querySelector('[data-shared-profiles-status]').textContent=`"${item.name}" removido do catálogo compartilhado.`;
          renderSharedProfilesPickerList(dialog);
        }catch(error){
          dialog.querySelector('[data-shared-profiles-status]').textContent=error?.message||'Não foi possível remover do catálogo.';
        }finally{
          unpublish.disabled=false;
        }
      };
      row.append(unpublish);
    }
    list.append(row);
  }
}
async function loadSharedProfilesCatalog(dialog){
  const status=dialog.querySelector('[data-shared-profiles-status]'),downloadButton=dialog.querySelector('[data-shared-profiles-download]');
  status.textContent='Consultando catálogo compartilhado…';
  if(downloadButton)downloadButton.disabled=true;
  try{
    sharedProfilesCatalog=await cloudStorage.listSharedStructureProfiles();
    renderSharedProfilesPickerList(dialog);
    status.textContent=sharedProfilesCatalog.length?`${sharedProfilesCatalog.length} ${sharedProfilesCatalog.length===1?'perfil disponível':'perfis disponíveis'} no catálogo.`:'';
  }catch(error){
    sharedProfilesCatalog=[];
    renderSharedProfilesPickerList(dialog);
    status.textContent=error?.message||'Não foi possível consultar os perfis compartilhados.';
  }finally{
    if(downloadButton)downloadButton.disabled=!sharedProfilesCatalog.length;
  }
}
function showSharedProfilesPicker(){
  const dialog=ensureSharedProfilesPicker();
  renderSharedProfilesPickerList(dialog);
  dialog.showModal();
  void loadSharedProfilesCatalog(dialog);
  return dialog;
}
function downloadSelectedSharedProfiles(){
  const dialog=ensureSharedProfilesPicker(),status=dialog.querySelector('[data-shared-profiles-status]');
  const selectedIds=[...dialog.querySelectorAll('[data-shared-profiles-list] input:checked')].map(input=>input.value);
  if(!selectedIds.length){status.textContent='Selecione pelo menos um perfil.';return}
  const state=getStructureProfiles();
  const toDownload=selectedIds.map(id=>sharedProfilesCatalog.find(item=>item.id===id)).filter(item=>item&&!findInstalledSharedProfile(state,item.id));
  if(!toDownload.length){status.textContent='Todos os perfis selecionados já estão disponíveis neste dispositivo.';return}
  try{
    const names=new Set(state.profiles.map(item=>normalizeRef(item.name))),ids=new Set(state.profiles.map(item=>item.id));
    const additions=toDownload.map(item=>{
      const structure=JSON.parse(JSON.stringify(item.structure));
      validateSermonStructure(structure);
      const base=String(item.name||'Perfil compartilhado').trim();
      let name=base,index=1;
      while(names.has(normalizeRef(name)))name=base+(index++===1?' (compartilhado)':` (compartilhado ${index-1})`);
      names.add(normalizeRef(name));
      let id=ids.has(item.id)?'':item.id;
      while(!id||ids.has(id))id=globalThis.crypto?.randomUUID?.()||`shared-${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
      ids.add(id);
      return {id,name,structure,sharedSourceId:item.id,sharedAuthorId:item.author_id};
    });
    const hadActiveProfile=state.profiles.some(profile=>profile.id===state.activeId)&&state.activeId!=='none';
    state.profiles.push(...additions);
    if(!hadActiveProfile){state.activeId=additions[0].id;sermonData.structureProfileId=additions[0].id;applySermonProfile(additions[0].id,{persistGlobalActive:false})}
    persistStructureProfiles();
    refreshStructureProfileViews();
    status.textContent=`${additions.length} ${additions.length===1?'perfil baixado':'perfis baixados'} para este dispositivo.`;
    dialog.close();
    report(status.textContent);
  }catch(error){
    status.textContent=error?.message||'Não foi possível baixar os perfis selecionados.';
  }
}
let structureAutoSaveTimer=null;
function setStructureAutoSaveStatus(text){const el=document.querySelector('#structure-autosave-status');if(el)el.textContent=text}
async function persistStructureDraft({flushCloud=false}={}){
  const dialog=document.querySelector('#structure-manager-dialog'),error=dialog.querySelector('.structure-editor-error');
  try{
    validateSermonStructure(structureDraft);
    localStorage.setItem('canvas-biblico-sermon-structure-v1',JSON.stringify(structureDraft));
    const profiles=getStructureProfiles(),activeProfile=profiles.profiles.find(item=>item.id===selectedStructureProfileId);
    if(activeProfile)activeProfile.structure=JSON.parse(JSON.stringify(structureDraft));
    profiles.activeId=selectedStructureProfileId;persistStructureProfiles();
    applySermonProfile(selectedStructureProfileId);
    error.hidden=true;
    if(flushCloud)await cloudStorage.flush().catch(()=>{});
    setStructureAutoSaveStatus('Alterações salvas automaticamente');
    return true;
  }catch(problem){
    error.textContent=problem.message;error.hidden=false;
    setStructureAutoSaveStatus('Aguardando correção para salvar');
    return false;
  }
}
function scheduleStructureAutoSave(){
  clearTimeout(structureAutoSaveTimer);
  setStructureAutoSaveStatus('Salvando…');
  structureAutoSaveTimer=setTimeout(()=>{structureAutoSaveTimer=null;persistStructureDraft()},250);
}
function renderStructureEditor() {
  structureMapInstance?.destroy();structureMapInstance=null;
  const host=document.querySelector('#structure-editor-app');
  if(!host._autoSaveBound){host._autoSaveBound=true;host.addEventListener('input',scheduleStructureAutoSave);host.addEventListener('change',scheduleStructureAutoSave)}
  renderStructureLayout(host,structureDraft,structureSelection,renderStructureEditor,structureProfilesMarkup());
  bindStructureProfiles(host);
  bindStructureProfileTransfer(host);
  const dialog=document.querySelector('#structure-manager-dialog');
  dialog.classList.add('structure-manager-fullscreen');
  dialog.classList.toggle('structure-manager-map',structureEditorView==='map');
  const viewSwitch=document.createElement('div');viewSwitch.className='structure-view-switch';viewSwitch.setAttribute('role','group');viewSwitch.setAttribute('aria-label','Visualização das etapas');
  viewSwitch.innerHTML=`<button type="button" data-structure-view="map" aria-pressed="${structureEditorView==='map'}">Mapa</button><button type="button" data-structure-view="list" aria-pressed="${structureEditorView==='list'}">Lista</button>`;
  host.querySelector('.structure-profile-toolbar').after(viewSwitch);
  viewSwitch.querySelectorAll('button').forEach(button=>button.onclick=()=>{structureEditorView=button.dataset.structureView;renderStructureEditor()});
  host.classList.toggle('structure-editor-map',structureEditorView==='map');
  host.classList.toggle('structure-editor-list',structureEditorView==='list');
  if(structureEditorView==='map'){
    const mapHost=document.createElement('section');mapHost.className='structure-map-host';mapHost.setAttribute('aria-label','Mapa interativo da estrutura do sermão');host.append(mapHost);
    const profile=getStructureProfiles().profiles.find(item=>item.id===selectedStructureProfileId)||getStructureProfiles().profiles[0];
    structureMapInstance=mountStructureMap(mapHost,{
      structure:structureDraft,profile,dark:document.body.classList.contains('dark-theme'),
      onChange:draft=>{structureDraft=draft;scheduleStructureAutoSave()},
      onExport:()=>host.querySelector('[data-profile-transfer="export"]').click(),
      onImport:file=>{const transfer=new DataTransfer();transfer.items.add(file);const input=host.querySelector('[data-profile-import]');input.files=transfer.files;input.dispatchEvent(new Event('change'))}
    });
  }
  if(dialog.open)scheduleStructureAutoSave();
  if(!dialog._mapCleanupBound){dialog._mapCleanupBound=true;dialog.addEventListener('close',()=>{structureMapInstance?.destroy();structureMapInstance=null})}
}
async function requestCloseStructureManager(){clearTimeout(structureAutoSaveTimer);structureAutoSaveTimer=null;if(await persistStructureDraft({flushCloud:true}))document.querySelector('#structure-manager-dialog').close()}
function openStructureManager(){const dialog=document.querySelector('#structure-manager-dialog'),profiles=getStructureProfiles(),requested=sermonData.structureProfileId,profile=profiles.profiles.find(item=>item.id===requested)||profiles.profiles.find(item=>item.id===profiles.activeId)||profiles.profiles[0];selectedStructureProfileId=profile?.id||'';structureDraft=JSON.parse(JSON.stringify(profile?.structure||sermonOutlineSource));structureSelection={stage:0,group:0};renderStructureEditor();setStructureAutoSaveStatus('Alterações salvas automaticamente');dialog.showModal()}
document.body.insertAdjacentHTML('beforeend','<section id="sermon-library-screen" class="sermon-library-screen" aria-labelledby="sermon-library-title"><div class="sermon-library-shell"><header class="library-header"><a class="library-brand" href="#"><span class="library-brand-mark" aria-hidden="true">✦</span> Arquitexto</a><div class="library-header-actions"><button type="button" id="create-sermon" class="primary">＋ Novo sermão</button><span class="header-util-divider" aria-hidden="true"></span><a class="icon-button new-window-button" href="./" target="_blank" rel="noopener noreferrer" title="Abrir em nova janela" aria-label="Abrir app em nova janela"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg></a><button type="button" class="icon-button theme-button" aria-pressed="false" title="Ativar modo escuro" aria-label="Ativar modo escuro"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.4A8.5 8.5 0 0 1 8.6 3.8 8.5 8.5 0 1 0 20.2 15.4Z"/></svg></button><div class="account-menu-wrap"><span class="library-account-name" data-library-account-name hidden></span><button type="button" id="cloud-library-account-button" class="account-avatar-button" data-account-trigger aria-haspopup="menu" aria-expanded="false" aria-label="Abrir opções da conta" title="Conta"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"></circle><path d="M4.5 20a7.5 7.5 0 0 1 15 0"></path></svg></button><div class="account-context-menu" role="menu" hidden><span class="account-email" data-account-email></span><button type="button" role="menuitem" data-account-settings>Configurações</button><button type="button" role="menuitem" data-account-sign-out hidden>Sair da conta</button></div></div></div></header><main class="sermon-library-main"><h1 id="sermon-library-title">Biblioteca de sermões</h1><div id="sermon-library-list" class="sermon-library-list"></div><footer class="library-footer"><span>Seus sermões ficam salvos neste navegador.</span><button type="button" id="library-structure-link">Etapas, itens e relações</button></footer></main></div></section><dialog id="structure-manager-dialog" class="structure-manager-dialog" closedby="none"><form method="dialog" class="structure-manager-form"><header><div><span class="library-eyebrow">CONFIGURAÇÃO DO MÉTODO</span><h2>Gerenciar etapas e itens</h2><p>Selecione uma etapa e seção para editar os campos, suas opções e as respostas relacionadas.</p></div><button type="button" class="dialog-close" aria-label="Fechar">×</button></header><div id="structure-editor-app" class="structure-editor-app"></div><div class="structure-editor-error" role="alert" hidden></div><footer><span class="structure-autosave-status" id="structure-autosave-status" role="status">Alterações salvas automaticamente</span><button type="button" class="primary" id="close-structure-edit">Fechar</button></footer></form></dialog>');
document.querySelector('#create-sermon').onclick=createSermon;document.querySelector('#library-structure-link').onclick=openStructureManager;document.querySelector('#structure-manager-dialog form').onsubmit=event=>event.preventDefault();
for(const button of document.querySelectorAll('#structure-manager-dialog .dialog-close, #close-structure-edit'))button.onclick=requestCloseStructureManager;
document.querySelector('#structure-manager-dialog').addEventListener('cancel',event=>event.preventDefault());
document.querySelector('#structure-manager-dialog').addEventListener('keydown',event=>{if(event.key==='Escape')event.preventDefault()});
document.body.classList.add('sermon-library-open');
const verseNumberColor='#b77935';
let activeVerses=[],apiBooks=[],selectedRange=null;
const translationSelect=$('translation'),bookSelect=$('book'),chapterInput=$('chapter'),passageRoot=$('passage-text');
const offlineBibleDbName='teleios-offline-bibles-v1',bibleEditionSyncKey='canvas-biblico-offline-bible-editions-v1',bibleRightsConsentKey='teleios-bible-rights-consent-v1';
let offlineBibleDbPromise=null,offlineBibles=[];
function openOfflineBibleDb(){if(!('indexedDB'in window))return Promise.reject(new Error('Este navegador n\u00e3o oferece IndexedDB.'));if(!offlineBibleDbPromise)offlineBibleDbPromise=new Promise((resolve,reject)=>{const request=indexedDB.open(offlineBibleDbName,1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('bibles'))request.result.createObjectStore('bibles',{keyPath:'id'})};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||new Error('Falha ao abrir a biblioteca offline.'))});return offlineBibleDbPromise}
async function offlineBibleTransaction(mode,operation){const db=await openOfflineBibleDb();return new Promise((resolve,reject)=>{const tx=db.transaction('bibles',mode),store=tx.objectStore('bibles');let result;try{result=operation(store)}catch(error){reject(error);return}tx.oncomplete=()=>resolve(result?.result);tx.onerror=()=>reject(tx.error||new Error('Falha na biblioteca offline.'));tx.onabort=()=>reject(tx.error||new Error('Opera\u00e7\u00e3o offline cancelada.'))})}
async function readOfflineBibles(){try{return (await offlineBibleTransaction('readonly',store=>store.getAll())).filter(bible=>!!bibleEdition(bible.abbreviation||bible.id))}catch(error){console.warn('Biblioteca offline indispon\u00edvel',error);return []}}
function normalizeOfflineBible(input){if(!input||input.format!=='teleios-bible'||input.version!==1||!Array.isArray(input.books)||!input.books.length)throw new Error('Formato de B\u00edblia inv\u00e1lido.');const id=String(input.id||'').trim().toLowerCase(),edition=BIBLE_REPOSITORY_EDITIONS.find(item=>item.code.toLowerCase()===id);if(!edition)throw new Error('Vers\u00e3o n\u00e3o reconhecida.');const books=input.books.map(book=>({id:String(book.id||'').trim().toLowerCase(),name:String(book.name||'').trim(),chapters:(book.chapters||[]).map(chapter=>({number:Number(chapter.number),verses:(chapter.verses||[]).map(verse=>({number:Number(verse.number),text:String(verse.text||'')}))}))}));return {format:'teleios-bible',version:1,id,name:edition.name,abbreviation:edition.code,language:String(input.language||'pt-BR'),license:String(input.license||''),year:edition.year,publisher:edition.publisher,sourceUrl:BIBLE_REPOSITORY_URL,books}}
function bibleEdition(id){return BIBLE_REPOSITORY_EDITIONS.find(item=>item.code.toLowerCase()===String(id).toLowerCase())||null}
function bibleDisplayName(bible){const edition=bibleEdition(bible.abbreviation||bible.id);return edition?`${edition.code} - ${edition.name}`:`${bible.abbreviation||bible.id.toUpperCase()} - ${bible.name}`}
function persistBibleEditionSelection(){const codes=[...new Set(offlineBibles.map(bible=>bibleEdition(bible.abbreviation||bible.id)?.code).filter(Boolean))];try{localStorage.setItem(bibleEditionSyncKey,JSON.stringify(codes))}catch{}return codes}
function bibleRightsAccepted(){return true}
function acceptBibleRights(){return true}
function renderBibleRightsConsent(){}
const ORIGINAL_VERSION_ID='original:wlc-sblgnt';
const ORIGINAL_VERSION_LABEL='ORIG - Texto Original (Hebraico / Grego)';
function isOriginalVersion(version){return String(version||'').trim()===ORIGINAL_VERSION_ID}
function resolveBook0(bookId){
  const bookName=apiBooks.find(entry=>(entry.abbrev?.pt||entry.abbrev)===bookId)?.name||bookId;
  let idx=bibleReferenceBooks.findIndex(b=>normalizeRef(b.name)===normalizeRef(bookName));
  if(idx<0)idx=bibleReferenceBooks.findIndex(b=>normalizeRef(b.id)===normalizeRef(bookId)||b.altNames?.some(a=>normalizeRef(a)===normalizeRef(bookId)));
  return idx;
}
function applyOriginalPassageMeta(passageEl,meta){
  if(!passageEl)return;
  passageEl.classList.remove('is-original-text','is-original-he','is-original-el');
  if(meta?.language==='he'){
    passageEl.setAttribute('dir','rtl');
    passageEl.classList.add('is-original-text','is-original-he');
  }else if(meta?.language==='el'){
    passageEl.setAttribute('dir','ltr');
    passageEl.classList.add('is-original-text','is-original-el');
  }else{
    passageEl.setAttribute('dir','ltr');
  }
}
const bibleScrollSyncPanes=new Map();
const bibleScrollSyncLocks=new WeakMap();
function normalizedSyncBookKey(bookId){
  const idx=resolveBook0(bookId);
  return idx>=0?String(idx):normalizeRef(bookId);
}
function syncBibleScrollFrom(sourceScroller){
  const sourceEntry=bibleScrollSyncPanes.get(sourceScroller);
  if(!sourceEntry||!sourceScroller.isConnected)return;
  if(Date.now()<(bibleScrollSyncLocks.get(sourceScroller)||0))return;
  const sourceRef=sourceEntry.getRef();
  if(!sourceRef?.book||!sourceRef?.chapter)return;
  const sourceBookKey=normalizedSyncBookKey(sourceRef.book);
  const sourceChapter=Number(sourceRef.chapter);
  const targets=[];
  for(const [scroller,entry] of bibleScrollSyncPanes){
    if(scroller===sourceScroller)continue;
    if(!scroller.isConnected){bibleScrollSyncPanes.delete(scroller);continue}
    const ref=entry.getRef();
    if(!ref?.book||!ref?.chapter)continue;
    if(normalizedSyncBookKey(ref.book)===sourceBookKey&&Number(ref.chapter)===sourceChapter){
      targets.push(scroller);
    }
  }
  if(!targets.length)return;
  const maxSourceScroll=Math.max(0,sourceScroller.scrollHeight-sourceScroller.clientHeight);
  const atTop=sourceScroller.scrollTop<=2;
  const atBottom=maxSourceScroll>4&&sourceScroller.scrollTop>=maxSourceScroll-2;
  let anchorVerse=null,anchorOffset=0,anchorRatio=0;
  if(!atTop&&!atBottom){
    const containerTop=sourceScroller.getBoundingClientRect().top;
    const verses=sourceScroller.querySelectorAll('.verse-text[data-verse]');
    for(const el of verses){
      const rect=el.getBoundingClientRect();
      if(rect.bottom>containerTop+2){
        anchorVerse=el.dataset.verse;
        anchorOffset=rect.top-containerTop;
        anchorRatio=rect.top<containerTop?Math.max(0,Math.min(1,(containerTop-rect.top)/Math.max(1,rect.height))):0;
        break;
      }
    }
  }
  const now=Date.now();
  for(const targetScroller of targets){
    const maxTargetScroll=Math.max(0,targetScroller.scrollHeight-targetScroller.clientHeight);
    let nextTop=targetScroller.scrollTop;
    if(atTop){
      nextTop=0;
    }else if(atBottom){
      nextTop=maxTargetScroll;
    }else if(anchorVerse){
      const matchEl=targetScroller.querySelector(`.verse-text[data-verse="${anchorVerse}"]`);
      if(matchEl){
        const targetTopEdge=targetScroller.getBoundingClientRect().top;
        const matchRect=matchEl.getBoundingClientRect();
        const delta=anchorOffset<0
          ?(matchRect.top-targetTopEdge)+anchorRatio*matchRect.height
          :(matchRect.top-targetTopEdge)-anchorOffset;
        nextTop=targetScroller.scrollTop+delta;
      }else if(maxSourceScroll>0){
        nextTop=(sourceScroller.scrollTop/maxSourceScroll)*maxTargetScroll;
      }
    }else if(maxSourceScroll>0){
      nextTop=(sourceScroller.scrollTop/maxSourceScroll)*maxTargetScroll;
    }
    const clamped=Math.max(0,Math.min(maxTargetScroll,nextTop));
    if(Math.abs(clamped-targetScroller.scrollTop)<0.5)continue;
    bibleScrollSyncLocks.set(targetScroller,now+260);
    targetScroller.scrollTop=clamped;
  }
}
let bibleNavSyncDepth=0;
function syncBiblePassageChange(sourceScroller,prevRef,nextRef){
  if(bibleNavSyncDepth>0||!prevRef?.book||!prevRef?.chapter||!nextRef?.book||!nextRef?.chapter)return;
  const prevBookKey=normalizedSyncBookKey(prevRef.book);
  const prevChapter=Number(prevRef.chapter);
  const nextBookKey=normalizedSyncBookKey(nextRef.book);
  const nextChapter=Number(nextRef.chapter);
  if(prevBookKey===nextBookKey&&prevChapter===nextChapter)return;
  const targets=[];
  for(const [scroller,entry] of bibleScrollSyncPanes){
    if(scroller===sourceScroller)continue;
    if(!scroller.isConnected){bibleScrollSyncPanes.delete(scroller);continue}
    const cur=entry.getRef();
    if(!cur?.book||!cur?.chapter)continue;
    if(normalizedSyncBookKey(cur.book)===prevBookKey&&Number(cur.chapter)===prevChapter&&typeof entry.navigateTo==='function'){
      targets.push(entry);
    }
  }
  if(!targets.length)return;
  bibleNavSyncDepth++;
  try{
    for(const target of targets){
      target.lastRef={book:nextRef.book,chapter:nextChapter};
      target.navigateTo(nextRef.book,nextChapter);
    }
  }finally{
    bibleNavSyncDepth--;
  }
}
function registerBibleScrollSync(root,scroller,getRef,navigateTo){
  if(!scroller||scroller._bibleScrollSyncBound)return;
  scroller._bibleScrollSyncBound=true;
  const initial=getRef?.();
  bibleScrollSyncPanes.set(scroller,{root,getRef,navigateTo,lastRef:initial?.book&&initial?.chapter?{book:initial.book,chapter:Number(initial.chapter)}:null});
  scroller.addEventListener('scroll',()=>syncBibleScrollFrom(scroller),{passive:true});
}
function offlineVersionId(version){return String(version||'').startsWith('offline:')?String(version).slice(8):String(version||'')}
const preferredBibleVersionKey='canvas-biblico-preferred-bible-version-v1';
function normalizePreferredVersionValue(value){const raw=String(value||'').trim();if(!raw)return '';if(isOriginalVersion(raw))return ORIGINAL_VERSION_ID;const id=offlineVersionId(raw).toLowerCase();return id?`offline:${id}`:''}
function getPreferredBibleVersion(){try{return normalizePreferredVersionValue(localStorage.getItem(preferredBibleVersionKey)||'')}catch{return ''}}
function resolvePreferredBibleVersion(fallback=''){const preferred=getPreferredBibleVersion();if(preferred&&(isOriginalVersion(preferred)||offlineBibles.some(bible=>`offline:${bible.id}`===preferred)))return preferred;const normalizedFallback=normalizePreferredVersionValue(fallback);if(normalizedFallback&&(isOriginalVersion(normalizedFallback)||offlineBibles.some(bible=>`offline:${bible.id}`===normalizedFallback)))return normalizedFallback;return offlineBibles[0]?`offline:${offlineBibles[0].id}`:ORIGINAL_VERSION_ID}
function versionLabel(code){if(isOriginalVersion(code))return ORIGINAL_VERSION_LABEL;return [...translationSelect.options].find(option=>option.value===code)?.textContent||bibleDisplayName(offlineBibles.find(bible=>`offline:${bible.id}`===code)||{id:offlineVersionId(code),abbreviation:offlineVersionId(code),name:offlineVersionId(code).toUpperCase()})}
function clearPreferredBibleVersion({notify=true}={}){try{localStorage.removeItem(preferredBibleVersionKey)}catch{}if(notify)report('Versão preferida removida.');return ''}
function setPreferredBibleVersion(version,{notify=true}={}){const normalized=normalizePreferredVersionValue(version);if(!normalized)return '';try{localStorage.setItem(preferredBibleVersionKey,normalized)}catch{}if(notify)report(`Versão preferida definida: ${versionLabel(normalized)}`);return normalized}
function togglePreferredBibleVersion(version,{notify=true}={}){const normalized=normalizePreferredVersionValue(version);if(!normalized)return '';if(getPreferredBibleVersion()===normalized)return clearPreferredBibleVersion({notify});return setPreferredBibleVersion(normalized,{notify})}
function syncTranslationMenuFavoriteButtons(root=document){const preferred=getPreferredBibleVersion();for(const btn of root.querySelectorAll('.translation-version-favorite')){const active=Boolean(preferred)&&normalizePreferredVersionValue(btn.dataset.preferredVersion)===preferred,label=btn.dataset.preferredLabel||'esta versão';btn.setAttribute('aria-pressed',String(active));btn.textContent=active?'★':'☆';btn.title=active?'Remover versão preferida':'Definir como versão preferida';btn.setAttribute('aria-label',active?`Remover ${label} como versão preferida`:`Definir ${label} como versão preferida`)}}
function buildTranslationVersionMenu({selectEl,onPick}={}){const menu=document.createElement('div');menu.className='translation-version-menu';menu.setAttribute('role','listbox');menu.setAttribute('aria-label','Vers\u00f5es b\u00edblicas');const heading=document.createElement('span');heading.className='translation-menu-heading';heading.textContent='Vers\u00f5es (★ preferida)';menu.append(heading);const preferred=getPreferredBibleVersion();for(const option of selectEl.options){if(!option.value||option.disabled)continue;const row=document.createElement('div');row.className='translation-version-option-row';const choice=document.createElement('button');choice.type='button';choice.className='translation-version-choice';choice.setAttribute('role','option');choice.setAttribute('aria-selected',String(option.value===selectEl.value));choice.dataset.readerVersion=option.value;choice.textContent=option.textContent;choice.onclick=event=>{event.preventDefault();event.stopPropagation();onPick?.(option.value);menu.remove()};const fav=document.createElement('button');fav.type='button';fav.className='translation-version-favorite';fav.dataset.preferredVersion=normalizePreferredVersionValue(option.value);fav.dataset.preferredLabel=option.textContent;const isPreferred=Boolean(preferred)&&fav.dataset.preferredVersion===preferred;fav.setAttribute('aria-pressed',String(isPreferred));fav.setAttribute('aria-label',isPreferred?`Remover ${option.textContent} como versão preferida`:`Definir ${option.textContent} como versão preferida`);fav.title=isPreferred?'Remover versão preferida':'Definir como versão preferida';fav.textContent=isPreferred?'★':'☆';fav.onclick=event=>{event.preventDefault();event.stopPropagation();togglePreferredBibleVersion(option.value);syncTranslationMenuFavoriteButtons(document);const picker=$('bible-repository-picker');if(picker?.open)renderBibleRepositoryPickerList(picker)};row.append(choice,fav);menu.append(row)}appendBibleManagementActions(menu);return menu}
async function readOfflineChapter(id,book,chapter){const bible=offlineBibles.find(item=>item.id===id)|| (offlineBibles=await readOfflineBibles(),offlineBibles.find(item=>item.id===id));if(!bible)throw new Error('Esta B\u00edblia n\u00e3o est\u00e1 baixada neste dispositivo.');const row=bible.books.find(item=>item.id===book||normalizeRef(item.name)===normalizeRef(apiBooks.find(entry=>(entry.abbrev?.pt||entry.abbrev)===book)?.name||book));const found=row?.chapters.find(item=>item.number===Number(chapter));if(!found)throw Object.assign(new Error('A passagem n\u00e3o existe nesta vers\u00e3o.'),{status:404});return {verses:found.verses.map(verse=>({number:verse.number,text:verse.text}))}}
function editionMetadata(edition){if(!edition)return '';const year=edition.year&&edition.year!=='\u2014'?edition.year:'',publisher=edition.publisher&&edition.publisher!=='\u2014'?edition.publisher:'';const details=[year,publisher].filter(Boolean);return details.length?' ('+details.join('; ')+')':''}
function renderOfflineBibleList(){const list=$('offline-bible-list');if(!list)return;list.replaceChildren();for(const bible of offlineBibles){const item=document.createElement('li'),name=document.createElement('span'),remove=document.createElement('button'),edition=bibleEdition(bible.abbreviation||bible.id);name.textContent=bibleDisplayName(bible)+editionMetadata(edition)+' \u00b7 '+bible.books.length+' livros';remove.type='button';remove.textContent='Remover';remove.setAttribute('aria-label','Remover '+bibleDisplayName(bible));remove.onclick=()=>removeOfflineBibleVersion(bible.id);item.append(name,remove);list.append(item)}}
async function refreshBibleVersionOptions(preferDefault=false){const selected=translationSelect.value,options=offlineBibles.map(bible=>new Option(bibleDisplayName(bible),`offline:${bible.id}`));options.push(new Option(ORIGINAL_VERSION_LABEL,ORIGINAL_VERSION_ID));translationSelect.replaceChildren(...options);const preferred=resolvePreferredBibleVersion(preferDefault?'':selected);if(!preferDefault&&[...translationSelect.options].some(option=>option.value===selected))translationSelect.value=selected;else if(preferred&&[...translationSelect.options].some(option=>option.value===preferred))translationSelect.value=preferred;else translationSelect.selectedIndex=0;const picker=$('picker-translation');if(picker){picker.replaceChildren(...[...translationSelect.options].map(option=>option.cloneNode(true)));picker.value=translationSelect.value}document.querySelectorAll('.independent-reader-pane [data-reader-copy-id="translation"]').forEach(sel=>{const prev=sel.value;sel.replaceChildren(...[...translationSelect.options].map(option=>option.cloneNode(true)));if([...sel.options].some(option=>option.value===prev))sel.value=prev;else sel.value=translationSelect.value})}
async function removeOfflineBibleVersion(id,{confirmRemoval=true}={}){const bible=offlineBibles.find(item=>item.id===id);if(!bible||(confirmRemoval&&!confirm('Remover '+bibleDisplayName(bible)+' deste dispositivo?')))return false;await offlineBibleTransaction('readwrite',store=>store.delete(id));if(getPreferredBibleVersion()===`offline:${id}`){try{localStorage.removeItem(preferredBibleVersionKey)}catch{}}offlineBibles=await readOfflineBibles();persistBibleEditionSelection();await cloudStorage?.flush?.();renderOfflineBibleList();await refreshBibleVersionOptions();await loadBooks();const status=$('offline-bible-status');if(status)status.textContent='Vers\u00e3o removida deste dispositivo e da lista sincronizada.';return true}
function ensureBibleRepositoryPicker(){let dialog=$('bible-repository-picker');if(dialog)return dialog;dialog=document.createElement('dialog');dialog.id='bible-repository-picker';dialog.className='bible-repository-picker';dialog.setAttribute('aria-labelledby','bible-repository-picker-title');dialog.innerHTML='<form method="dialog"><header><div><span class="library-eyebrow">B\u00cdBLIAS OFFLINE</span><h2 id="bible-repository-picker-title">Escolha vers\u00f5es</h2><p>Os textos selecionados ser\u00e3o baixados do reposit\u00f3rio para este dispositivo. Clique em ★ para definir a vers\u00e3o preferida.</p></div><button type="button" data-repository-close aria-label="Fechar">&times;</button></header><p class="repository-license-note">O software e o cat\u00e1logo do reposit\u00f3rio s\u00e3o licenciados sob MIT; as tradu\u00e7\u00f5es podem ter termos pr\u00f3prios. <a href="'+BIBLE_REPOSITORY_LICENSE_URL+'" target="_blank" rel="noreferrer">Consultar LICENSE</a>.</p><div class="repository-edition-list" data-repository-editions></div><p data-repository-status role="status"></p><footer><button type="button" data-repository-cancel>Cancelar</button><button type="button" class="primary" data-repository-download>Baixar selecionadas</button></footer></form>';document.body.append(dialog);dialog.querySelector('[data-repository-close]').onclick=()=>dialog.close();dialog.querySelector('[data-repository-cancel]').onclick=()=>dialog.close();dialog.querySelector('[data-repository-download]').onclick=downloadSelectedRepositoryBibles;renderBibleRepositoryPickerList(dialog);return dialog}
function renderBibleRepositoryPickerList(dialog){const list=dialog.querySelector('[data-repository-editions]');if(!list)return;list.replaceChildren();const preferred=getPreferredBibleVersion();for(const edition of BIBLE_REPOSITORY_EDITIONS){const row=document.createElement('div'),label=document.createElement('label'),input=document.createElement('input'),description=document.createElement('span'),installed=offlineBibles.some(bible=>bible.id===edition.code.toLowerCase()),versionValue=normalizePreferredVersionValue(edition.code);row.className='repository-edition-row';row.dataset.repositoryEdition=edition.code;input.type='checkbox';input.value=edition.code;input.checked=installed;description.textContent=edition.code+' - '+edition.name+editionMetadata(edition);label.append(input,description);row.append(label);if(installed){const star=document.createElement('button'),isPreferred=Boolean(preferred)&&preferred===versionValue;star.type='button';star.className='repository-preferred-button';star.setAttribute('aria-pressed',String(isPreferred));star.setAttribute('aria-label',isPreferred?`Remover ${edition.code} como versão preferida`:`Definir ${edition.code} como versão preferida`);star.title=isPreferred?'Remover versão preferida':'Definir como versão preferida';star.textContent=isPreferred?'★':'☆';star.onclick=()=>{const next=togglePreferredBibleVersion(versionValue,{notify:false});dialog.querySelector('[data-repository-status]').textContent=next?edition.code+' definida como versão preferida.':edition.code+' removida como versão preferida.';renderBibleRepositoryPickerList(dialog);syncTranslationMenuFavoriteButtons(document)};const remove=document.createElement('button');remove.type='button';remove.textContent='Excluir';remove.setAttribute('aria-label','Excluir '+edition.code+' instalada');remove.onclick=async()=>{remove.disabled=true;try{if(await removeOfflineBibleVersion(edition.code.toLowerCase(),{confirmRemoval:false})){dialog.querySelector('[data-repository-status]').textContent=edition.code+' removida deste dispositivo.';renderBibleRepositoryPickerList(dialog);syncTranslationMenuFavoriteButtons(document)}}finally{remove.disabled=false}};row.append(star,remove)}list.append(row)}}
function showBibleRepositoryPicker(){const dialog=ensureBibleRepositoryPicker();renderBibleRepositoryPickerList(dialog);dialog.showModal();return dialog}
async function downloadSelectedRepositoryBibles(){const dialog=ensureBibleRepositoryPicker(),status=dialog.querySelector('[data-repository-status]'),button=dialog.querySelector('[data-repository-download]'),selected=[...dialog.querySelectorAll('[data-repository-editions] input:checked')].map(input=>input.value);if(!selected.length){status.textContent='Selecione pelo menos uma vers\u00e3o.';return}if(!acceptBibleRights())return;const toDownload=selected.filter(code=>!offlineBibles.some(bible=>bible.id===code.toLowerCase()));if(!toDownload.length){status.textContent='Todas as vers\u00f5es selecionadas j\u00e1 est\u00e3o dispon\u00edveis neste dispositivo.';return}button.disabled=true;try{for(const [index,code] of toDownload.entries()){const edition=bibleEdition(code);status.textContent='Baixando '+edition.code+' ('+(index+1)+' de '+toDownload.length+')...';const bible=normalizeOfflineBible(await downloadBibleEdition(code));await offlineBibleTransaction('readwrite',store=>store.put(bible));offlineBibles=offlineBibles.filter(item=>item.id!==bible.id);offlineBibles.push(bible)}persistBibleEditionSelection();renderOfflineBibleList();await refreshBibleVersionOptions();await loadBooks();status.textContent=toDownload.length+' vers\u00e3o(\u00f5es) baixada(s) neste dispositivo.';const settingsStatus=$('offline-bible-status');if(settingsStatus)settingsStatus.textContent=status.textContent;await cloudStorage?.flush?.();dialog.close()}catch(error){offlineBibles=await readOfflineBibles();renderOfflineBibleList();await refreshBibleVersionOptions();await loadBooks();status.textContent=error?.message||'N\u00e3o foi poss\u00edvel baixar as vers\u00f5es.'}finally{button.disabled=false}}
async function syncOfflineBibleLibrary(){let codes=[];try{codes=JSON.parse(localStorage.getItem(bibleEditionSyncKey)||'[]')}catch{}if(!Array.isArray(codes)||!codes.length||!acceptBibleRights())return;const missing=codes.filter(code=>bibleEdition(code)&&!offlineBibles.some(bible=>bible.id===code.toLowerCase()));for(const code of missing){const bible=normalizeOfflineBible(await downloadBibleEdition(code));await offlineBibleTransaction('readwrite',store=>store.put(bible))}if(missing.length){offlineBibles=await readOfflineBibles();renderOfflineBibleList();persistBibleEditionSelection();await refreshBibleVersionOptions();await loadBooks()}}
function appendBibleManagementActions(menu){const separator=document.createElement('div');separator.className='translation-menu-separator';menu.append(separator);const choose=document.createElement('button');choose.type='button';choose.className='translation-menu-action';choose.textContent='Escolher vers\u00f5es do reposit\u00f3rio...';choose.onclick=()=>{menu.remove();showBibleRepositoryPicker()};menu.append(choose)}

function normalizeRef(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');}
function keywordTokens(value){return String(value||'').match(/[\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*/gu)?.map(normalizeRef).filter(Boolean)||[]}
function keywordRangesForText(text,keywords,number){const tokens=[...String(text).matchAll(/[\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*/gu)],sequences=keywords.map(keywordTokens).filter(sequence=>sequence.length),ranges=[],seen=new Set();for(const sequence of sequences)for(let index=0;index<=tokens.length-sequence.length;index++){if(!sequence.every((term,offset)=>normalizeRef(tokens[index+offset][0])===term))continue;const start=tokens[index].index,end=tokens[index+sequence.length-1].index+tokens[index+sequence.length-1][0].length,key=`${number}:${start}:${end}`;if(!seen.has(key)){seen.add(key);ranges.push({number,start,end})}}return ranges}
const highlightStopWords=new Set('a abaixo acima algum alguma algumas alguns ainda ali alí algo ambos ambas ante antes ao aos após aquela aquelas aquele aqueles aquilo as até cada cá com como conforme consigo contigo contra contudo cujo cuja cujos cujas da das de dela delas dele deles depois desde desta destas deste destes disto do dos durante e ela elas ele eles em embora entre essa essas esse esses esta estas este estes eu fora isso isto lhe lhes logo mais mas mediante me mesma mesmas mesmo mesmos meu meus minha minhas na nada nas naquela naquelas naquele naqueles nem nessa nessas nesse nesses nesta nestas neste nestes ninguém no nos nossa nossas nosso nossos num numa nunca o onde os ou outra outras outro outros para pela pelas pelo pelos perante porém pois por porque qual qualquer quaisquer quando quanto quanta quantas quantos que quem se sem segundo seja sejam seu seus si sob sobre sua suas também te tem tenho ter ti toda todas todo todos trás tu tudo um uma umas uns você vocês vos the and of'.split(/\s+/));
function inferSermonGenre(book,verses=[]){
 const id=normalizeRef(book);
 const matches=aliases=>aliases.some(alias=>normalizeRef(alias)===id);
 if(matches(['1tm','2tm','tt','fm','2jo','3jo','1 Timothy','2 Timothy','Titus','Philemon','2 John','3 John']))return 'cp';
 if(matches(['rm','1co','2co','gl','ef','fp','cl','1ts','2ts','hb','tg','1pe','2pe','1jo','jd','Romans','1 Corinthians','2 Corinthians','Galatians','Ephesians','Philippians','Colossians','1 Thessalonians','2 Thessalonians','Hebrews','James','1 Peter','2 Peter','1 John','Jude']))return 'ep';
 if(matches(['gn','ex','lv','nm','dt','Genesis','Exodus','Leviticus','Numbers','Deuteronomy']))return 'lei';
 if(matches(['job','sl','pv','ec','ct','Job','Psalms','Psalm','Proverbs','Ecclesiastes','Song of Solomon','Song of Songs']))return 'poe';
 if(matches(['is','jr','lm','ez','dn','os','jl','am','ob','jn','mq','na','hc','sf','ag','zc','ml','ap','Isaiah','Jeremiah','Lamentations','Ezekiel','Daniel','Hosea','Joel','Amos','Obadiah','Jonah','Micah','Nahum','Habakkuk','Zephaniah','Haggai','Zechariah','Malachi','Revelation']))return 'pro';
 if(/par[aá]bol/.test(verses.map(item=>item.text).join(' ').toLowerCase()))return 'par';
 return 'nar';
}
function restoreBoardWorkspace(){const board=$('production-workspace');board.hidden=false;$('viewport').hidden=false;}
function showInlineBoard(){restoreBoardWorkspace();syncDiagramViewport();}
function setMode(mode){restoreBoardWorkspace();document.body.classList.remove('canvas-mode','reader-view');document.body.classList.add('workflow-view');$('workflow-layout').hidden=false;$('ppt').hidden=true;$('workspace-title').textContent=$('document-title').value.trim()||'Estudo bíblico';if(mode==='canvas')$('production-workspace').scrollIntoView({block:'nearest'});syncDiagramViewport();syncUnifiedHeaderActiveNav();}
$('document-title').oninput=()=>{$('workspace-title').textContent=$('document-title').value.trim()||'Estudo bíblico';persist();};
$('workspace-title').addEventListener('click',()=>{const current=$('document-title').value.trim()||'Estudo b\u00edblico',next=prompt('Nome do estudo',current);if(next===null)return;$('document-title').value=next.trim().slice(0,80)||'Estudo b\u00edblico';$('workspace-title').textContent=$('document-title').value;persist()});$('workspace-title').title='Clique para editar o nome do estudo';
document.querySelectorAll('[data-workspace-layout]').forEach(button=>button.onclick=()=>{const layout=$('workflow-layout'),value=button.dataset.workspaceLayout;layout.classList.remove('layout-rows','layout-reader','layout-sermon');if(value!=='columns')layout.classList.add('layout-'+value);document.querySelectorAll('[data-workspace-layout]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));});
async function getJson(url,options){const response=await fetch(url,options);let data;try{data=await response.json();}catch{data={};}if(!response.ok){const error=new Error(data.error||`HTTP ${response.status}`);error.status=response.status;throw error;}return data;}
async function fetchChapter(version,book,chapter){
  if(isOriginalVersion(version)){
    const book0=resolveBook0(book);
    if(book0<0)throw Object.assign(new Error('Livro não encontrado no texto original.'),{status:404});
    const data=await getOriginalChapter(book0,chapter);
    return {verses:data.verses,originalMeta:data};
  }
  return readOfflineChapter(offlineVersionId(version),book,chapter);
}

function createTranslationComparison(){
  const dialog=document.createElement('section');dialog.id='translation-comparison-dialog';dialog.className='translation-comparison-panel';dialog.setAttribute('aria-labelledby','translation-comparison-title');
 dialog.innerHTML='<header class="comparison-header"><div><span class="eyebrow">B\u00cdBLIA</span><h2 id="translation-comparison-title">Comparar tradu\u00e7\u00f5es</h2><p data-comparison-reference></p></div><div class="comparison-header-actions"><button type="button" data-comparison-fullscreen aria-label="Abrir comparativo em tela cheia" title="Abrir em tela cheia"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M2 6V3h3M11 3h3v3M14 10v3h-3M5 13H2v-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button><button type="button" data-comparison-close aria-label="Fechar compara\u00e7\u00e3o">\u00d7</button></div></header><div class="comparison-controls"><label>Tradu\u00e7\u00e3o-base<select data-comparison-base></select></label><fieldset><legend>Comparar com (at\u00e9 9 tradu\u00e7\u00f5es)</legend><div class="comparison-version-list" data-comparison-versions></div></fieldset></div><details class="comparison-options"><summary>Op\u00e7\u00f5es de compara\u00e7\u00e3o</summary><div><label><input type="checkbox" data-comparison-ignore-case> Ignorar mai\u00fasculas e min\u00fasculas</label><label><input type="checkbox" data-comparison-ignore-punctuation> Ignorar pontua\u00e7\u00e3o</label><label><input type="checkbox" data-comparison-ignore-marks> Ignorar acentos</label></div></details><div class="comparison-actions"><span data-comparison-status role="status"></span><button type="button" class="primary" data-comparison-run>Comparar</button></div><div class="comparison-result" data-comparison-result aria-live="polite"></div>';
 dialog.querySelector('.comparison-controls').classList.add('comparison-selection');dialog.querySelector('.comparison-controls legend').innerHTML='Selecione as vers\u00f5es para comparar <small>at\u00e9 9 vers\u00f5es</small>';dialog.querySelector('.comparison-controls>label').classList.add('comparison-base-picker');dialog.querySelector('[data-comparison-run]').textContent='Comparar vers\u00f5es';
  let comparisonPane=null,activeComparisonSnapshot=null;
  const q=selector=>dialog.querySelector(selector),base=q('[data-comparison-base]'),versions=q('[data-comparison-versions]'),status=q('[data-comparison-status]'),result=q('[data-comparison-result]');let activeRoot=null,comparisonSnapshotOverride=null;
  const close=async()=>{if(document.fullscreenElement===dialog){try{await document.exitFullscreen()}catch{}}const paneEl=comparisonPane?.element?.isConnected?comparisonPane.element:dialog.closest('.dock-pane');const closeBtn=paneEl?.querySelector('.dock-pane-close');if(closeBtn){closeBtn.click();return}dialog.remove();comparisonPane=null;activeRoot=null;activeComparisonSnapshot=null};dialog.querySelector('[data-comparison-close]').onclick=close;q('[data-comparison-close]').onclick=close;
  const fullscreenButton=q('[data-comparison-fullscreen]');
  const syncComparisonFullscreen=()=>{const active=document.fullscreenElement===dialog;fullscreenButton.title=active?'Sair da tela cheia':'Abrir em tela cheia';fullscreenButton.setAttribute('aria-label',fullscreenButton.title)};
  fullscreenButton.onclick=async()=>{try{if(document.fullscreenElement===dialog)await document.exitFullscreen();else await dialog.requestFullscreen()}catch{status.textContent='O navegador n\u00e3o permitiu abrir a tela cheia.'}};
  document.addEventListener('fullscreenchange',syncComparisonFullscreen);
  function selectionLabel(option){const match=option.textContent.match(/^([A-Z0-9]+)\s*[-–]\s*/);return match?.[1]||option.textContent}
  function renderVersionChoices(selectedBase){const available=[...translationSelect.options].filter(option=>option.value&&!option.disabled);base.replaceChildren(...available.map(option=>new Option(selectionLabel(option),option.value)));base.value=available.some(option=>option.value===selectedBase)?selectedBase:available[0]?.value||'';for(const item of base.options){const full=available.find(option=>option.value===item.value)?.textContent||item.textContent;item.title=full}versions.replaceChildren();for(const option of available){if(option.value===base.value)continue;const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=option.value;input.checked=versions.querySelectorAll('input:checked').length===0;label.title=option.textContent;input.addEventListener('change',()=>{if(versions.querySelectorAll('input:checked').length>9){input.checked=false;status.textContent='O limite desta compara\u00e7\u00e3o \u00e9 de 10 tradu\u00e7\u00f5es.'}});label.append(input,document.createTextNode(' '+selectionLabel(option)));versions.append(label)}base.onchange=()=>{const keep=[...versions.querySelectorAll('input:checked')].map(input=>input.value);renderVersionChoices(base.value);const choices=[...versions.querySelectorAll('input')];for(const input of choices)input.checked=keep.includes(input.value);if(!choices.some(input=>input.checked)&&choices[0])choices[0].checked=true};}
 function readSnapshot(root){if(root?._translationComparisonContext)return root._translationComparisonContext();return {version:translationSelect.value,book:bookSelect.value,chapter:Number(chapterInput.value),range:selectedRange,verses:activeVerses.map(item=>({number:Number(item.number),text:String(item.text||'')}))}}
 function tokens(text,options){const out=[];const pattern=/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*|[^\s]/gu;for(const match of String(text).matchAll(pattern)){const raw=match[0];if(options.punctuation&&!/[\p{L}\p{M}\p{N}]/u.test(raw))continue;let key=raw;if(options.case)key=key.toLocaleLowerCase();if(options.marks)key=key.normalize('NFD').replace(/[\u0300-\u036f]/g,'');out.push({raw,start:match.index,end:match.index+raw.length,key})}return out}
 function tokenDiff(left,right,options){const a=tokens(left,options),b=tokens(right,options),rows=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)rows[i][j]=a[i].key===b[j].key?rows[i+1][j+1]+1:Math.max(rows[i+1][j],rows[i][j+1]);let i=0,j=0;const changed=[],removed=[];while(i<a.length&&j<b.length){if(a[i].key===b[j].key){i++;j++}else if(rows[i+1][j]>=rows[i][j+1]){removed.push(a[i++])}else changed.push(b[j++])}while(i<a.length)removed.push(a[i++]);while(j<b.length)changed.push(b[j++]);const difference=Math.max(changed.length,removed.length);return {changed,removed,total:Math.max(a.length,b.length),percent:Math.round(100*difference/Math.max(1,Math.max(a.length,b.length)))}}
 function appendDiffText(node,text,changed){let cursor=0;for(const token of changed){if(token.start<cursor)continue;node.append(document.createTextNode(text.slice(cursor,token.start)));const mark=document.createElement('mark');mark.textContent=text.slice(token.start,token.end);node.append(mark);cursor=token.end}node.append(document.createTextNode(text.slice(cursor)))}
 function renderResult(snapshot,rows,selected,options,multiChapter=false){result.replaceChildren();const table=document.createElement('table');table.className='translation-comparison-table';const head=document.createElement('thead'),headRow=document.createElement('tr'),verseHead=document.createElement('th');verseHead.scope='col';verseHead.textContent='Vers\u00edculo';headRow.append(verseHead);const baseHeader=document.createElement("th");baseHeader.scope="col";baseHeader.textContent=versionLabel(snapshot.version);headRow.append(baseHeader);for(const version of selected){const th=document.createElement('th');th.scope='col';th.textContent=versionLabel(version);headRow.append(th)}head.append(headRow);table.append(head);const body=document.createElement('tbody');for(const verse of rows){const tr=document.createElement('tr'),th=document.createElement('th');th.scope='row';th.textContent=multiChapter?`${verse.chapter}:${verse.number}`:String(verse.number);tr.append(th);const base=verse.base,baseCell=document.createElement("td"),baseContent=document.createElement("div");baseContent.className="comparison-verse-text";baseContent.textContent=base;baseCell.append(baseContent);tr.append(baseCell);for(const version of selected){const td=document.createElement('td'),text=verse.compared[version];if(text){const difference=tokenDiff(base,text,options),content=document.createElement('div'),metric=document.createElement('small');content.className='comparison-verse-text';appendDiffText(content,text,difference.changed);metric.className='comparison-difference';metric.textContent=`${difference.percent}% diferente`;td.append(content,metric)}else td.textContent='—';tr.append(td)}body.append(tr)}table.append(body);result.append(table);}
 async function run(){
   const snapshot=activeComparisonSnapshot||readSnapshot(activeRoot),selected=[...versions.querySelectorAll('input:checked')].map(input=>input.value);
  if(!snapshot.verses?.length){status.textContent='Carregue uma passagem antes de comparar.';return}
  if(!snapshot.book||!snapshot.chapter||!selected.length){status.textContent='Escolha ao menos uma tradu\u00e7\u00e3o para comparar.';return}
  const range=snapshot.range,firstChapter=range?.book===snapshot.book?range.chapter:snapshot.chapter,lastChapter=range?.book===snapshot.book?(range.endChapter||range.chapter):snapshot.chapter,chapters=Array.from({length:Math.max(1,lastChapter-firstChapter+1)},(_,index)=>firstChapter+index).slice(0,2),baseMaps=new Map([[snapshot.chapter,new Map(snapshot.verses.map(verse=>[Number(verse.number),String(verse.text||'')]))]]);
  status.textContent='Carregando tradu\u00e7\u00f5es...';result.replaceChildren();q('[data-comparison-run]').disabled=true;
  try{
   const neededBase=chapters.filter(chapter=>!baseMaps.has(chapter));
   const baseFetched=await Promise.all(neededBase.map(async chapter=>{const data=await fetchChapter(snapshot.version,snapshot.book,chapter);return {chapter,map:new Map((data.verses||[]).map(item=>[Number(item.number??item.verse),String(item.text||'')]))}}));
   const otherFetched=await Promise.all(selected.map(async version=>{const chapterResults=await Promise.all(chapters.map(async chapter=>{const data=await fetchChapter(version,snapshot.book,chapter);return {chapter,map:new Map((data.verses||[]).map(item=>[Number(item.number??item.verse),String(item.text||'')]))}}));return {version,chapterResults}}));
   for(const item of baseFetched)baseMaps.set(item.chapter,item.map);
   const targetMaps=Object.fromEntries(otherFetched.map(item=>[item.version,new Map(item.chapterResults.flatMap(result=>[...result.map].map(([number,text])=>[`${result.chapter}:${number}`,text])))]));
   const all=[];
   for(const chapter of chapters)for(const [number,text] of baseMaps.get(chapter)||[]){if(range&&range.book===snapshot.book&&(chapter<range.chapter||chapter===range.chapter&&number<range.start||chapter>(range.endChapter||range.chapter)||chapter===(range.endChapter||range.chapter)&&number>range.end))continue;all.push({chapter,number,text})}
    const selectionFiltered=snapshot.onlyVerseNumbers?.length?all.filter(verse=>snapshot.onlyVerseNumbers.includes(Number(verse.number))):all,filtered=selectionFiltered.slice(0,30);if(!filtered.length){status.textContent='N\u00e3o h\u00e1 vers\u00edculos no intervalo atual.';return}
   const multiChapter=chapters.length>1,rows=filtered.map(verse=>({number:verse.number,chapter:verse.chapter,base:verse.text,compared:Object.fromEntries(selected.map(version=>[version,targetMaps[version].get(`${verse.chapter}:${verse.number}`)||'']))}));
   renderResult(snapshot,rows,selected,{case:q('[data-comparison-ignore-case]').checked,punctuation:q('[data-comparison-ignore-punctuation]').checked,marks:q('[data-comparison-ignore-marks]').checked},multiChapter);
   status.textContent=!snapshot.onlyVerseNumbers?.length&&filtered.length<all.length?'Exibindo os primeiros 30 vers\u00edculos.':lastChapter-firstChapter+1>2?'Compara\u00e7\u00e3o limitada aos dois primeiros cap\u00edtulos do intervalo.':'Textos carregados das APIs; compara\u00e7\u00e3o calculada neste dispositivo.'
  }catch(error){status.textContent=error.status===429?'Limite da API atingido. Tente novamente mais tarde.':error.status===401?'Chave da API inv\u00e1lida.':error.message||'N\u00e3o foi poss\u00edvel carregar as tradu\u00e7\u00f5es.'}
  finally{q('[data-comparison-run]').disabled=false}
 }
 q('[data-comparison-run]').onclick=run;
  function openComparison(snapshot,root){if(!snapshot.verses?.length){report('Selecione um ou mais vers\u00edculos antes de comparar.');return}activeRoot=root;activeComparisonSnapshot=snapshot;const book=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===snapshot.book)?.name||snapshot.book;const range=snapshot.range,reference=snapshot.reference||(range?.book===snapshot.book?readableReference(book,snapshot.chapter,range.start,range.end,range.endChapter||snapshot.chapter):`${book} ${snapshot.chapter}`);q('[data-comparison-reference]').textContent=reference;status.textContent='';result.replaceChildren();renderVersionChoices(snapshot.version);comparisonPane=window.openTranslationComparisonPane?.(dialog,root?.closest('.dock-pane'))||null;if(!comparisonPane){report('N\u00e3o foi poss\u00edvel abrir o painel de compara\u00e7\u00e3o.');return}}
  window.openTranslationComparisonForSelection=snapshot=>openComparison(snapshot,document.querySelector('#stage-bible-pane'));
}
createTranslationComparison();

// ── Painel de referências cruzadas ──────────────────────────────────────────
function createXrefPanel(){
  const panel=document.createElement('section');panel.id='xref-panel';panel.className='xref-panel';panel.setAttribute('aria-labelledby','xref-panel-title');
  panel.innerHTML='<header class="comparison-header"><div><span class="eyebrow">BÍBLIA CONECTADA</span><h2 id="xref-panel-title">Referências cruzadas</h2><p data-xref-reference></p></div><div class="comparison-header-actions"><button type="button" data-xref-close aria-label="Fechar referências cruzadas">×</button></div></header><div class="xref-controls"><label>Versão do texto<select data-xref-version></select></label></div><div class="xref-status" data-xref-status role="status"></div><div class="xref-result" data-xref-result aria-live="polite"></div><p class="xref-credit">Referências cruzadas: <a href="https://www.openbible.info/labs/cross-references/" target="_blank" rel="noreferrer">OpenBible.info</a> (CC BY) · via <a href="https://github.com/alexpiraginet-bot/biblia-conectada" target="_blank" rel="noreferrer">Bíblia Conectada</a> (CC BY-SA 4.0)</p>';
  let xrefPane=null,activeSnapshot=null;
  const q=s=>panel.querySelector(s);
  q('.xref-controls').insertAdjacentHTML('beforeend','<label>Filtrar por livro<select data-xref-book disabled><option value="all">Todos os livros</option></select></label>');
  let xrefBookFilter='all';
  const close=()=>{const paneEl=xrefPane?.element?.isConnected?xrefPane.element:panel.closest('.dock-pane');const closeBtn=paneEl?.querySelector('.dock-pane-close');if(closeBtn){closeBtn.click();return}panel.remove();xrefPane=null;activeSnapshot=null};
  q('[data-xref-close]').onclick=close;

  function populateVersionSelect(){
    const sel=q('[data-xref-version]');const available=[...translationSelect.options].filter(o=>o.value&&!o.disabled);
    sel.replaceChildren(...available.map(o=>new Option(o.textContent,o.value)));
    sel.value=translationSelect.value;
  }

  async function run(snapshot){
    if(!snapshot)return;
    activeSnapshot=snapshot;
    const statusEl=q('[data-xref-status]'),resultEl=q('[data-xref-result]');
    statusEl.textContent='Buscando referências cruzadas…';resultEl.replaceChildren();

    // Converte versículos da seleção para índices globais KJV
    const book0=bibleReferenceBooks.findIndex(b=>normalizeRef(b.name)===normalizeRef(apiBooks.find(a=>(a.abbrev?.pt||a.abbrev)===snapshot.book)?.name||''));
    if(book0<0){statusEl.textContent='Livro não encontrado na grade de referências.';return}
    const numbers=snapshot.onlyVerseNumbers?.length?snapshot.onlyVerseNumbers:[...new Set((snapshot.verses||[]).map(v=>Number(v.number)))];
    const globalIndices=numbers.map(v=>verseToGlobalIndex(book0,snapshot.chapter,v)).filter(i=>i>=0);
    if(!globalIndices.length){statusEl.textContent='Não foi possível indexar os versículos selecionados.';return}

    let xrefs;
    try{xrefs=await getVerseXrefs(globalIndices,{limit:60})}
    catch(err){statusEl.textContent=err.message||'Erro ao carregar referências cruzadas.';return}
    if(!xrefs.length){statusEl.textContent='Nenhuma referência cruzada encontrada para esta seleção.';return}

    // Busca o texto de cada referência
    const version=q('[data-xref-version]').value||translationSelect.value;
    statusEl.textContent=`${xrefs.length} referência${xrefs.length!==1?'s':''} encontrada${xrefs.length!==1?'s':''}. Carregando textos…`;

    // Agrupa por capítulo para minimizar requisições
    const chapMap=new Map(); // 'book0:chap' → [verseIdx]
    for(const {partner} of xrefs){
      const ref=globalIndexToRef(partner);if(!ref)continue;
      const key=`${ref.book0}:${ref.chapter1}`;
      if(!chapMap.has(key))chapMap.set(key,{ref,verses:[]});
      chapMap.get(key).verses.push(ref.verse1);
    }
    const textCache=new Map(); // 'book0:chap:verse' → text
    await Promise.allSettled([...chapMap.values()].map(async({ref})=>{
      const bookRow=bibleReferenceBooks[ref.book0];if(!bookRow)return;
      const bookId=apiBooks.find(a=>normalizeRef(a.name)===normalizeRef(bookRow.name))?.abbrev?.pt||bibleReferenceBooks[ref.book0].id.toLowerCase();
      try{
        const data=await fetchChapter(version,bookId,ref.chapter1);
        for(const verse of data.verses||[]){
          const n=Number(verse.number??verse.verse);
          if(verse.text)textCache.set(`${ref.book0}:${ref.chapter1}:${n}`,verse.text);
        }
      }catch{}
    }));

    const bookStats=new Map();
    for(const {partner,votes} of xrefs){
      const ref=globalIndexToRef(partner);if(!ref)continue;
      const stats=bookStats.get(ref.book0)||{book0:ref.book0,count:0};
      stats.count++;bookStats.set(ref.book0,stats);
    }
    const books=[...bookStats.values()].sort((a,b)=>b.count-a.count||a.book0-b.book0);
    const bookSelect=q('[data-xref-book]');
    if(xrefBookFilter!=='all'&&!bookStats.has(Number(xrefBookFilter)))xrefBookFilter='all';
    const occurrenceLabel=count=>`${count} ocorrência${count===1?'':'s'}`;
    bookSelect.replaceChildren(new Option(`Todos os livros (${occurrenceLabel(xrefs.length)})`,'all'),...books.map(book=>new Option(`${bibleReferenceBooks[book.book0].name} (${occurrenceLabel(book.count)})`,String(book.book0))));
    bookSelect.value=xrefBookFilter;bookSelect.disabled=false;
    xrefs=xrefs.filter(({partner})=>xrefBookFilter==='all'||globalIndexToRef(partner)?.book0===Number(xrefBookFilter));

    // Renderiza a tabela
    resultEl.replaceChildren();
    const list=document.createElement('div');list.className='xref-list';
    const maxRelevance=xrefs.reduce((max,{votes})=>Math.max(max,Number(votes)||0),1);
    for(const {partner,votes} of xrefs){
      const ref=globalIndexToRef(partner);if(!ref)continue;
      const bookRow=bibleReferenceBooks[ref.book0];if(!bookRow)continue;
      const text=textCache.get(`${ref.book0}:${ref.chapter1}:${ref.verse1}`)||'';
      const refLabel=`${bookRow.name} ${ref.chapter1}:${ref.verse1}`;
      const item=document.createElement('article');item.className='xref-item';
      const isNT=ref.book0>=39;
      const relevance=Number(votes)||0;
      const relevanceLabel=`Indicador de relevância: ${relevance>0?'+':''}${relevance}`;
      const relevanceWidth=Math.max(4,Math.round(Math.max(0,relevance)/maxRelevance*100));
      item.innerHTML=`<header class="xref-item-header"><strong class="xref-ref ${isNT?'xref-nt':'xref-at'}">${escapeHtml(refLabel)}</strong><span class="xref-relevance" role="img" title="${relevanceLabel}" aria-label="${relevanceLabel}"><span class="xref-relevance-fill" style="width:${relevanceWidth}%"></span></span></header>${text?`<p class="xref-text">${escapeHtml(text)}</p>`:'<p class="xref-text xref-text--missing">Versão selecionada não inclui este versículo.</p>'}`;
      // Clique: navega para a passagem na janela de leitura
      item.querySelector('.xref-ref').addEventListener('click',()=>{
        const bookId_=apiBooks.find(a=>normalizeRef(a.name)===normalizeRef(bookRow.name))?.abbrev?.pt;
        if(!bookId_)return;
        const tab=passageTabs.find(t=>t.version===version&&t.book===bookId_&&t.chapter===ref.chapter1);
        if(tab){currentPassageId=tab.id;translationSelect.value=version;bookSelect.value=bookId_;chapterInput.value=String(ref.chapter1);renderPassageTabs();loadPassage()}
        else{bookSelect.value=bookId_;chapterInput.value=String(ref.chapter1);translationSelect.value=version;loadPassage(true)}
      });
      list.append(item);
    }
    resultEl.append(list);
    statusEl.textContent=`${xrefs.length} referência${xrefs.length!==1?'s':''} · ordenadas por relevância${xrefBookFilter==='all'?'':` · ${bibleReferenceBooks[Number(xrefBookFilter)].name}`}`;
  }

  q('[data-xref-version]').onchange=()=>{if(activeSnapshot)run(activeSnapshot)};
  q('[data-xref-book]').onchange=()=>{xrefBookFilter=q('[data-xref-book]').value;if(activeSnapshot)run(activeSnapshot)};

  function openXref(snapshot,root){
    if(!snapshot?.verses?.length){report('Selecione um ou mais versículos antes de buscar referências cruzadas.');return}
    activeSnapshot=null;
    const book=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===snapshot.book);
    const numbers=[...new Set((snapshot.verses||[]).map(v=>Number(v.number)))];
    const contiguous=numbers.every((n,i)=>i===0||n===numbers[i-1]+1);
    const refText=snapshot.reference||(contiguous?readableReference(book?.name||snapshot.book,snapshot.chapter,numbers[0],numbers.at(-1)):`${bookShortName(book||{name:snapshot.book})} ${snapshot.chapter}:${numbers.join(', ')}`);
    q('[data-xref-reference]').textContent=refText;
    q('[data-xref-status]').textContent='';
    q('[data-xref-result]').replaceChildren();
    populateVersionSelect();
    xrefPane=window.openXrefPane?.(panel,root?.closest?.('.dock-pane'))||null;
    if(!xrefPane){report('Não foi possível abrir o painel de referências cruzadas.');return}
    run(snapshot);
  }
  window.openVerseXrefForSelection=snapshot=>openXref(snapshot,document.querySelector('#stage-bible-pane'));
}
createXrefPanel();

// ── Painel de texto original (Hebraico / Grego interlinear) ────────────────
function createOriginalPanel(){
  const panel=document.createElement('section');
  panel.id='original-panel';
  panel.className='original-panel';
  panel.setAttribute('aria-labelledby','original-panel-title');
  panel.innerHTML=
    '<header class="original-header">'+
      '<div>'+
        '<span class="eyebrow" data-original-eyebrow>ORIGINAL</span>'+
        '<h2 id="original-panel-title" data-original-reference>Texto original</h2>'+
      '</div>'+
      '<div class="original-header-actions">'+
        '<button type="button" class="original-fullscreen" data-original-fullscreen aria-label="Abrir análise original em tela cheia" title="Abrir em tela cheia"><svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false"><path d="M2 6V3h3M11 3h3v3M14 10v3h-3M5 13H2v-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>'+
        '<button type="button" class="original-close" data-original-close aria-label="Fechar análise original">×</button>'+
      '</div>'+
    '</header>'+
    '<div class="original-verse-tabs" data-original-verse-tabs hidden role="tablist" aria-label="Versículos selecionados"></div>'+
    '<div class="original-scroll" data-original-scroll>'+
      '<div class="original-translation-row">'+
        '<p class="original-translation" data-original-translation></p>'+
        '<div class="original-view-switch" data-original-view-switch role="group" aria-label="Modo de visualização" hidden>'+
          '<button type="button" data-original-view="interlinear" class="is-active" aria-pressed="true">Original</button>'+
          '<button type="button" data-original-view="reverse" aria-pressed="false">Reverso</button>'+
        '</div>'+
      '</div>'+
      '<div class="original-status" data-original-status role="status" aria-live="polite"></div>'+
      '<div class="original-words-grid" data-original-words role="group" aria-label="Palavras do texto original"></div>'+
      '<div class="original-reverse-wrap" data-original-reverse hidden role="region" aria-label="Alinhamento interlinear reverso"></div>'+
    '</div>'+
    '<p class="original-detail-hint" data-original-hint hidden>Selecione uma palavra acima para ver a análise gramatical e o verbete.</p>'+
    '<section class="original-detail" data-original-detail aria-live="polite" hidden></section>'+
    '<p class="original-credit" data-original-credit></p>';

  const q=sel=>panel.querySelector(sel);
  let originalPane=null,activeSnapshot=null,activeVerseNumber=null,loadSerial=0,occSerial=0,currentWords=[],selectedWordIndex=-1,currentMeta=null,viewMode='interlinear',currentPtText='',currentPtVersionCode='';
  let occState={code:'',word:null,data:null,bookFilter:'all',shownCount:25,chartMode:'books',renderingFilter:'all',ringStats:null,ringLoading:false,textCache:new Map()};
  const OCC_PAGE_SIZE=25;
  const RING_MAX_VERSES=120;
  const RING_PALETTE=['#c26a4a','#4c8560','#4a6fa5','#c99238','#836299','#3d8b8a','#b35c6e','#7a8c47'];
  const RING_OTHER_COLOR='#7a828c';

  const isPaneOpen=()=>Boolean(originalPane?.element?.isConnected&&panel.isConnected);

  const close=async()=>{
    if(document.fullscreenElement===panel){
      try{await document.exitFullscreen()}catch{}
    }
    const paneEl=originalPane?.element?.isConnected?originalPane.element:panel.closest('.dock-pane');
    const closeBtn=paneEl?.querySelector('.dock-pane-close');
    if(closeBtn){closeBtn.click();return}
    panel.remove();
    originalPane=null;activeSnapshot=null;
  };
  q('[data-original-close]').onclick=close;
  const fullscreenBtn=q('[data-original-fullscreen]');
  const syncOriginalFullscreen=()=>{
    const active=document.fullscreenElement===panel;
    fullscreenBtn.title=active?'Sair da tela cheia':'Abrir em tela cheia';
    fullscreenBtn.setAttribute('aria-label',active?'Sair da tela cheia':'Abrir análise original em tela cheia');
    fullscreenBtn.setAttribute('aria-pressed',String(active));
    fullscreenBtn.innerHTML=active
      ?'<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false"><path d="M5 2v3H2M11 2v3h3M11 14v-3h3M5 14v-3H2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      :'<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false"><path d="M2 6V3h3M11 3h3v3M14 10v3h-3M5 13H2v-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  };
  fullscreenBtn.onclick=async()=>{
    try{
      if(document.fullscreenElement===panel)await document.exitFullscreen();
      else await panel.requestFullscreen();
    }catch{report('O navegador não permitiu abrir em tela cheia.')}
  };
  document.addEventListener('fullscreenchange',syncOriginalFullscreen);

  const OCC_EXTRA_STOPWORDS=new Set([
    'isso','isto','aquele','aquela','aqueles','aquelas','disse','disseram','dizendo','dizer','falar','falou','falaram','fazem','fazer','faria','fez','foram','foi','eram','era','esta','estao','estava','estavam','tendo','assim','quando','porque','pois','todos','todas','todo','toda','sobre','entao','depois','antes','agora','tambem','ainda','muito','muitos','muita','muitas','coisa','coisas','outro','outra','outros','outras','pelo','pela','pelos','pelas','voces','vos','senhor','jesus','deus','cristo','proprio','propria','mesmo','mesma','entre','contra','onde','como','mais','menos','qual','quais','quem','nada','tudo','algo','cada','aqui','ali','fora','dentro','diante','lado','parte','meio','vez','vezes','dia','dias','terra','homem','homens','povo','casa','nome','modo','forma','palavras','palavra','uso','raiz','origem','sentido','figurativo','figurativamente','literalmente','implicacao','extensao','analogia','hebraismo','verbo','substantivo','adjetivo','adverbio','pronome','preposicao','conjuncao','particula','compare','veja','ou','nao','sim','ser','ter','estar','haver','ficar','vir','dar','indo','sendo','sido','tenha','tenham','seja','sejam','pode','podem','podera','sera','serao','sao','tem','tinha','tinham','tiver','tiverem','farei','fara','deu','deram','veio','vieram','dissera','falando','vendo','ouvindo','dando','este','esse','essa','esses','essas','estas','estes','dele','dela','deles','delas','nele','nela','neles','nelas','seu','sua','seus','suas','meu','minha','meus','minhas','teu','tua','teus','tuas','nosso','nossa','nossos','nossas','para','com','sem','por','ate','desde','apos','mas','porem','contudo','portanto','enquanto','embora','caso','senao','nem','quer','sob','tão','tao','ja','ainda','agora','la','ca','se','lhes','lhe','nos','vos','mim','ti','si','comigo','contigo','consigo'
  ]);
  const OCC_DICT_GENERIC_WORDS=new Set([
    'implicito','implicita','dado','dada','dados','dadas','dando','manter','voltado','voltada','voltados','voltadas','prestar','mente','usado','usada','usar','tornar','causar','alguem','pessoa','pessoas','tempo','lugar','estado','acao','ato','maneira','geral','comum','sentidos','significa','equivale','corresponde','propriamente','especificamente','geralmente','absolutamente','intensivamente','causativamente','reflexivamente','ocasionalmente','raramente','aparentemente','talvez','provavelmente','figurado','literal','enfatico','auxiliar','copula','mera','sempre','nunca','mesmo','algum','alguma','alguns','algumas','qualquer','certo','certa','certos','certas','bom','boa','mal','bem','grande','pequeno','alto','baixo'
  ]);
  const OCC_DISCOVERY_STOPWORDS=new Set([
    'fariseu','fariseus','saduceu','saduceus','fermento','pao','paes','vinho','espirito','espiritos','igreja','filho','filhos','pai','pais','irmao','irmaos','irma','irmas','mundo','reino','coracao','coracoes','olho','olhos','mao','maos','voz','lei','morte','vida','ceu','ceus','agua','fogo','sangue','corpo','alma','verdade','pecado','fe','graca','gloria','paz','amor','tempo','tempos','noite','ano','anos','cidade','sinagoga','sinagogas','templo','multidao','discipulo','discipulos','apostolo','apostolos','profeta','profetas','sacerdote','sacerdotes','gentio','gentios','judeu','judeus','israel','egito','jerusalem','moises','davi','paulo','pedro','joao','isaias','toda','todo','ouvir','ouvindo','ouviu','ouviam','ver','vendo','viu','viram','dizia','dizem','dizerem','disseram','chamado','chamada','escrito','escrita','comecou','chegou','saiu','entrou','passou','ficou','estava','tomem','tomassem','tenho','tinhamos','tendes','temos','tiveram','fizeram','fizer','fazendo','falam','falava','falei','falo','amigos','amigo'
  ]);
  const occNormStr=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const occStem=raw=>{
    let s=occNormStr(raw);
    if(s.length<=3)return s;
    s=s
      .replace(/(?:acoes|icoes|ucoes|acao|icao|ucao|ocao)$/,m=>m.startsWith('ac')?'ac':m.startsWith('ic')?'ic':m.startsWith('uc')?'uc':'oc')
      .replace(/(?:encias|ancias|encia|ancia)$/,m=>m.startsWith('e')?'enc':'anc')
      .replace(/(?:cao|coes)$/,'c')
      .replace(/(?:sao|soes)$/,'s');
    if(s.length<=4)return s;
    const stripOnce=str=>str.replace(/(?:mente|issimo|issima|issimos|issimas|idades|idade|mentos|mento|ando|endo|indo|aram|eram|iram|arem|erem|irem|aria|eria|iria|ariam|eriam|iriam|asse|esse|isse|assem|essem|issem|avam|iam|avao|irao|erao|iriao|ados|idos|adas|idas|ado|ido|ada|ida|osos|osas|oso|osa|ivos|ivas|ivo|iva|eis|ais|ois|oes|aes|mos|sse|ste|ram|rem|ria|ava|iam|ou|eu|iu|ar|er|ir|am|em|ai|ei|oi|as|es|os|ns|a|e|o|i|u|s)$/,'');
    let stripped=stripOnce(s);
    if(stripped.length>=4){
      const second=stripOnce(stripped);
      if(second.length>=4&&/(?:oso|osa|ivo|iva|ado|ido|ada|ida|al|el|il|ol|ul)$/.test(stripped))stripped=second;
    }
    let out=stripped.length>=4?stripped:(stripped.length>=3&&s.length<=6?stripped:(stripped.length>=2&&/(?:ando|endo|indo|aram|eram|iram|ado|ido|ar|er|ir|am|em|ei|ou|ai|a|e|o|s)$/.test(s)&&s.length<=6?stripped:s.slice(0,5)));
    if(out.length>=5&&/[aeo]$/.test(out))out=out.slice(0,-1);
    if(out.endsWith('qu'))out=out.slice(0,-2)+'c';
    if(out.endsWith('gui')&&out.length>=5)out=out.slice(0,-1);
    return out;
  };
  const occStemAliases=st=>{
    const res=new Set([st]);
    if(/(?:en|an|in)c$/.test(st)&&st.length>=4){
      const base=st.slice(0,-1);
      res.add(base+'d');
      res.add(base+'t');
    }
    if(/^[aeo].*ens$/.test(st)&&st.length>=5){
      res.add(st.slice(0,-1)+'d');
    }
    return res;
  };
  const occIsStop=norm=>norm.length<3||OCC_EXTRA_STOPWORDS.has(norm)||highlightStopWords.has(norm);
  const occIsStrongBoilerplate=clause=>/^(?:\(aramaico\)\s*)?(?:uma?\s+(?:raiz|palavra|particula|preposicao|forma|verbo|termo|adverbio|pronome|conjuncao|interjeicao|prefixo|artigo)\b|(?:adverbio|conjuncao|preposicao|particula|pronome|adjetivo|substantivo|verbo)\s+de\b|de\s+(?:origem|afinidade|uma?\s+raiz|um\s+|uma\s+)|da\s+mesma\s+origem\b|do\s+mesmo\s+que\b|talvez\b|provavelmente\b|aparente\s+contracao\b|aparentemente\b|correspondente\s+a\b|incluindo\s+todas\b|(?:neutro|masculino|feminino)\s+(?:plural|singular)\b|plural\s+(?:neutro\s+)?de\b|dual\s+de\b|feminino\s+de\b|masculino\s+de\b|comparativo\s+de\b|diminutivo\s+de\b|forma\s+(?:prolongada|abreviada|contratada|primitiva|alternativa|causativa|passiva|ativa|reflexiva)\b|a\s+(?:primeira|segunda|terceira)\s+pessoa\b|compare\b|veja\b|o\s+artigo\s+definido\b|nao\s+utilizad|derivad[oa]\s+de\b)/i.test(occNormStr(clause).trim());

  function extractStrongCandidateTerms(word){
    const rawGloss=String(word?.gloss||'').trim();
    const rawDef=String(word?.definition||'').trim();
    const primary=new Set();
    const secondary=new Set();
    const pushFrom=(target,text,{keepParens=false}={})=>{
      let clean=String(text||'')
        .replace(/…/g,' ')
        .replace(/\[[^\]]*\]/g,' ')
        .replace(/\{([^}]*)\}/g,'$1')
        .replace(/[\u0590-\u05FF\u0370-\u03FF\u1F00-\u1FFF]+/g,' ')
        .replace(/\(\s*-\S[^)]*\)/g,' ')
        .replace(/\(\s*\d+[^)]*\)/g,' ')
        .replace(/\(\s*(?:figurativamente|literalmente|propriamente|implicito|aramaico|hebraico|grego|isto\s+e|ou\s+seja)[^)]*\)/gi,' ');
      clean=keepParens?clean.replace(/[()]/g,' '):clean.replace(/\([^)]*\)/g,' ');
      for(const m of clean.matchAll(/[\p{L}\p{M}]+/gu)){
        const norm=occNormStr(m[0]);
        if(occIsStop(norm)||OCC_DICT_GENERIC_WORDS.has(norm))continue;
        target.add(norm);
      }
    };
    if(rawGloss&&!rawGloss.startsWith('['))pushFrom(primary,rawGloss);
    const usoMatch=rawDef.match(/^(.*?)(?:—\s*Uso:|Uso:|:--)\s*(.*)$/is);
    const mainBody=usoMatch?usoMatch[1]:rawDef;
    const usoBody=usoMatch?usoMatch[2]:'';
    if(usoBody)pushFrom(primary,usoBody,{keepParens:true});
    if(mainBody){
      const withoutCompare=mainBody.replace(/\bCompare\b.*$/i,'');
      for(const clause of withoutCompare.split(';')){
        const trimmed=clause.trim();
        if(!trimmed||occIsStrongBoilerplate(trimmed))continue;
        if(/^de\s+[\u0590-\u05FF\u0370-\u03FF\u1F00-\u1FFF]/i.test(trimmed))continue;
        pushFrom(usoBody?secondary:primary,trimmed,{keepParens:false});
      }
    }
    return {primary,secondary};
  }

  function discoverOccurrenceRenderings(word,verseTexts){
    const {primary:primaryTerms,secondary:secondaryTerms}=extractStrongCandidateTerms(word);
    const primaryStems=new Set();
    const secondaryStems=new Set();
    for(const term of primaryTerms){
      for(const alias of occStemAliases(occStem(term)))primaryStems.add(alias);
    }
    for(const term of secondaryTerms){
      for(const alias of occStemAliases(occStem(term))){
        if(!primaryStems.has(alias))secondaryStems.add(alias);
      }
    }
    const total=verseTexts.length;
    const stemStats=new Map(); // stem -> { df, tf, forms: Map<surface,count>, dictTier, sampleNorm, verses: Set<idx> }
    for(let idx=0;idx<verseTexts.length;idx++){
      const text=verseTexts[idx];
      if(!text)continue;
      const seenInVerse=new Set();
      for(const m of String(text).matchAll(/[\p{L}\p{M}]+/gu)){
        const raw=m[0];
        const norm=occNormStr(raw);
        if(occIsStop(norm))continue;
        const stem=occStem(norm);
        const dictTier=(primaryTerms.has(norm)||primaryStems.has(stem))?1:((secondaryTerms.has(norm)||secondaryStems.has(stem))?2:0);
        let entry=stemStats.get(stem);
        if(!entry){
          entry={stem,df:0,tf:0,forms:new Map(),dictTier,sampleNorm:norm,verses:new Set()};
          stemStats.set(stem,entry);
        }else if(dictTier>0&&(entry.dictTier===0||dictTier<entry.dictTier)){
          entry.dictTier=dictTier;
        }
        entry.tf++;
        const formKey=raw.toLowerCase();
        entry.forms.set(formKey,(entry.forms.get(formKey)||0)+1);
        if(!seenInVerse.has(stem)){
          seenInVerse.add(stem);
          entry.df++;
          entry.verses.add(idx);
        }
      }
    }
    const labelOf=entry=>{
      let best='',bestCount=-1;
      for(const [form,count] of entry.forms){
        if(count>bestCount){best=form;bestCount=count}
      }
      return best||entry.sampleNorm;
    };
    const ranked=[...stemStats.values()].map(entry=>({...entry,label:labelOf(entry)}));
    const chosen=[];
    const usedStems=new Set();
    const matchedVerses=new Set();
    const add=entry=>{
      if(!entry||usedStems.has(entry.stem)||chosen.length>=6)return;
      usedStems.add(entry.stem);
      chosen.push(entry);
      if(entry.verses)for(const vi of entry.verses)matchedVerses.add(vi);
    };
    // 1A) Coincidências com glossa e seção Uso do dicionário Strong (+ cognatos)
    ranked
      .filter(e=>e.dictTier===1&&e.df>=1)
      .sort((a,b)=>b.df-a.df||b.tf-a.tf)
      .forEach(add);

    // 1B) Termos secundários da definição principal apenas se cobrirem versículos ainda sem destaque
    ranked
      .filter(e=>e.dictTier===2&&!usedStems.has(e.stem))
      .map(e=>({...e,uDf:[...e.verses].filter(vi=>!matchedVerses.has(vi)).length}))
      .filter(e=>e.uDf>=1&&(!chosen.length||e.uDf>=e.df))
      .sort((a,b)=>b.uDf-a.uDf||b.tf-a.tf)
      .forEach(add);

    // 2A) Se nada do dicionário bateu, busca palavras dominantes entre todos os versículos
    if(!chosen.length&&total>=2){
      const minDf=total<=3?total:Math.max(3,Math.ceil(total*0.55));
      const extra=ranked
        .filter(e=>!usedStems.has(e.stem)&&!OCC_DISCOVERY_STOPWORDS.has(e.sampleNorm)&&e.df>=minDf&&e.sampleNorm.length>=4)
        .sort((a,b)=>b.df-a.df||b.tf-a.tf);
      if(extra.length){
        const topDf=extra[0].df;
        extra.filter(e=>e.df>=Math.max(minDf,Math.ceil(topDf*0.8))).slice(0,2).forEach(add);
      }
    }

    // 2B) Se já houve correspondências, mas restam >= 2 versículos sem destaque, busca termos específicos que aparecem quase só neles (ex.: "seguiam"/"seguirão")
    if(chosen.length&&total>=3){
      const unmatchedCount=verseTexts.filter((t,i)=>t&&!matchedVerses.has(i)).length;
      const matchedCount=matchedVerses.size;
      if(unmatchedCount>=2){
        const minUnmatchedDf=unmatchedCount<=3?2:Math.max(2,Math.ceil(unmatchedCount*0.4));
        const candidates=[];
        for(const e of ranked){
          if(usedStems.has(e.stem)||e.sampleNorm.length<4||OCC_DISCOVERY_STOPWORDS.has(e.sampleNorm))continue;
          let uDf=0,mDf=0;
          for(const vi of e.verses){
            if(matchedVerses.has(vi))mDf++;
            else uDf++;
          }
          if(uDf<minUnmatchedDf||mDf>1)continue;
          const uRate=uDf/unmatchedCount;
          const mRate=mDf/Math.max(1,matchedCount);
          if(mRate===0||uRate>=mRate*2.2)candidates.push({...e,uDf,mDf});
        }
        candidates.sort((a,b)=>b.uDf-a.uDf||a.mDf-b.mDf||b.tf-a.tf);
        candidates.slice(0,2).forEach(add);
      }
    }

    // 3) Fallback se nada bateu nos textos mas há glossa útil
    const fallbackTerms=primaryTerms.size?primaryTerms:secondaryTerms;
    if(!chosen.length&&fallbackTerms.size){
      return [...fallbackTerms].slice(0,3).map(t=>({stem:occStem(t),label:t,df:0,exact:t}));
    }
    return chosen;
  }

  function appendOccTextWithGloss(container,text,renderings){
    const source=String(text||'');
    if(!renderings?.length){container.append(document.createTextNode(source));return false}
    const stemSet=new Set(renderings.map(r=>r.stem).filter(Boolean));
    const tokenRe=/[\p{L}\p{M}]+/gu;
    let cursor=0,matchedAny=false,m;
    while((m=tokenRe.exec(source))!==null){
      const token=m[0];
      const norm=occNormStr(token);
      if(norm.length>=3&&!occIsStop(norm)&&stemSet.has(occStem(norm))){
        matchedAny=true;
        if(m.index>cursor)container.append(document.createTextNode(source.slice(cursor,m.index)));
        const mark=document.createElement('mark');
        mark.className='original-occ-hit';
        mark.textContent=token;
        container.append(mark);
        cursor=m.index+token.length;
      }
    }
    if(!matchedAny){container.append(document.createTextNode(source));return false}
    if(cursor<source.length)container.append(document.createTextNode(source.slice(cursor)));
    return true;
  }

  async function navigateToOccurrence(book0,chapter,verse){
    const bookRow=bibleReferenceBooks[book0];
    if(!bookRow)return;
    const bookId=apiBooks.find(a=>normalizeRef(a.name)===normalizeRef(bookRow.name))?.abbrev?.pt||bookRow.id.toLowerCase();
    const version=translationSelect.value;
    if(!bookId||!version)return;
    const targetChapter=Number(chapter);
    const targetVerse=Number(verse);
    if(document.fullscreenElement===panel)document.exitFullscreen().catch(()=>{});
    const tab=passageTabs.find(t=>t.version===version&&t.book===bookId&&t.chapter===targetChapter);
    if(tab)currentPassageId=tab.id;
    translationSelect.value=version;
    bookSelect.value=bookId;
    chapterInput.value=String(targetChapter);
    selectedRange=null;
    if(tab)renderPassageTabs();
    await loadPassage(false);
    refreshBibleArtPericope($('stage-bible-pane'));
    requestAnimationFrame(()=>{
      passageRoot.querySelectorAll('.verse-text.is-occurrence-flash').forEach(el=>el.classList.remove('is-occurrence-flash'));
      const verseEl=passageRoot.querySelector(`.verse-text[data-verse="${targetVerse}"]`);
      if(!verseEl)return;
      verseEl.scrollIntoView({block:'center',behavior:'smooth'});
      void verseEl.offsetWidth;
      verseEl.classList.add('is-occurrence-flash');
      clearTimeout(verseEl._occFlashTimer);
      verseEl._occFlashTimer=window.setTimeout(()=>verseEl.classList.remove('is-occurrence-flash'),2800);
    });
  }

  function occurrencePreviewVersion(){
    const current=translationSelect.value;
    if(!isOriginalVersion(current))return current;
    return offlineBibles[0]?`offline:${offlineBibles[0].id}`:current;
  }

  const toSubscript=n=>String(n).replace(/\d/g,d=>'₀₁₂₃₄₅₆₇₈₉'[Number(d)]);

  const ORIGINAL_FUNC_MAP={
    G3588:['o','a','os','as','aquele','aquela'],
    G2532:['e','tambem','ate','nem'],
    G235:['mas','senao','porem'],
    G1161:['mas','porem','contudo','e','entao'],
    G1063:['pois','porque'],
    G3754:['que','porque','pois'],
    G2443:['para','que','fim'],
    G5620:['modo','que','assim','portanto'],
    G3756:['nao','nem'],
    G3361:['nao','nem'],
    G1722:['em','no','na','nos','nas','com','por','entre'],
    G1519:['para','a','ao','aos','em','no','na','ate'],
    G1537:['de','do','da','dos','das','entre','por'],
    G575:['de','do','da','dos','das','desde'],
    G1223:['por','pelo','pela','pelos','pelas','causa','atraves'],
    G4314:['para','a','ao','junto','com'],
    G3326:['com','apos','depois'],
    G5259:['por','pelo','pela','sob'],
    G1909:['sobre','em','no','na','diante'],
    G2596:['segundo','conforme','contra','por'],
    G846:['ele','ela','eles','elas','seu','sua','seus','suas','lhe','lhes','dele','dela','deles','delas','mesmo','proprio'],
    G4771:['tu','te','ti','teu','tua','voce'],
    G5210:['vos','voces','vos','vossos','vosso','seus','suas'],
    G1473:['eu','me','mim','meu','minha','meus','minhas'],
    G2249:['nos','nosso','nossa','nossos','nossas'],
    G3739:['que','qual','quais','quem','cujo','cuja'],
    G3778:['este','esta','estes','estas','esse','essa','esses','essas','isso','isto','ele','ela','eles','elas'],
    G5130:['este','esta','estes','estas','esse','essa','esses','essas','isso','isto','ele','ela','eles','elas'],
    G1510:['ser','e','era','eram','foi','foram','sao','esta','estao','estava','estavam','sera','serao','seja','sejam','havia','houve'],
    G2316:['deus'],
    G2424:['jesus'],
    G5547:['cristo'],
    G2962:['senhor'],
    G4151:['espirito'],
    G3962:['pai'],
    G5207:['filho'],
    G3056:['palavra','verbo'],
    G3956:['todo','toda','todos','todas','tudo','cada'],
    G3779:['assim'],
    H3068:['senhor'],
    H430:['deus'],
    H3808:['nao','nem'],
    H408:['nao','nem'],
    H3588:['que','pois','porque','quando','se'],
    H3605:['todo','toda','todos','todas','tudo'],
    H5921:['sobre','contra','em','acima'],
    H413:['a','ao','aos','para','em','direcao','ate','junto'],
    H4480:['de','do','da','dos','das','desde'],
    H1961:['ser','foi','era','eram','foram','havia','houve','tornou','seja','sera'],
    H559:['disse','dizer','diz','dizendo','falar','falou','responder','respondeu','indicar','indicado','indicara','indicaria','indicava'],
    H1696:['falou','falar','disse','dizer','palavra'],
    H776:['terra','regiao','pais'],
    H8064:['ceu','ceus'],
    H1121:['filho','filhos'],
    H120:['homem','homens','humanidade'],
    H834:['que','qual','quais','quem','onde','quando','como'],
    H1242:['manha','amanhecer','madrugada'],
    H7925:['madrugar','madrugou','cedo','levantou','levantar'],
    H6965:['levantou','levantar','ergueu','erguer','partiu','partir','pos','ficou','estabeleceu'],
    H1980:['andar','andou','ir','foi','partir','partiu','caminhar','caminhou','seguiu'],
    H3212:['ir','foi','partir','partiu','andar','caminhar'],
    H2280:['selar','selou','preparar','preparou','arrear','arreou','amarrar','amarrou'],
    H3947:['tomar','tomou','levar','levou','pegar','pegou','trazer','trouxe'],
    H1234:['cortar','cortou','partir','partiu','rachar','rachou','fender'],
    H2543:['jumento','asno','jumenta','burro'],
    H5288:['rapaz','moco','jovem','menino','servo','servos','mocos','rapazes'],
    H8147:['dois','duas','ambos'],
    H5930:['holocausto','sacrificio'],
    H6086:['lenha','madeira','arvore','arvores','vara'],
    H4725:['lugar','local','sitio','espaco'],
    H3478:['israel'],
    H4872:['moises'],
    H4714:['egito'],
    H85:['abraao'],
    H3327:['isaque']
  };
  const ORIGINAL_PHRASE_MAP=[
    {words:['para','que'],codes:['G2443']},
    {words:['a','fim','de'],codes:['G2443','G1519']},
    {words:['de','modo','que'],codes:['G5620','G2443']},
    {words:['por','causa','de'],codes:['G1223']},
    {words:['por','causa'],codes:['G1223']},
    {words:['em','direcao','ao'],codes:['H413']},
    {words:['em','direcao','a'],codes:['H413']},
    {words:['na','manha'],codes:['H1242']},
    {words:['pela','manha'],codes:['H1242']},
    {words:['de','manha'],codes:['H1242']},
    {words:['de','madrugada'],codes:['H7925','H1242']},
    {words:['bem','cedo'],codes:['H7925']},
    {words:['depois','de'],codes:['H310','G3326']},
    {words:['se','tornassem'],codes:['G1096']},
    {words:['se','tornou'],codes:['G1096','H1961']},
    {words:['se','tornar'],codes:['G1096','H1961']},
    {words:['o','senhor'],codes:['H3068','G2962']},
    {words:['nao','se'],codes:['G3361','G3756']}
  ];

  const PT_ENCLITICS=new Set(['se','me','te','nos','vos','lhe','lhes','o','a','os','as','lo','la','los','las','no','na']);
  const PT_LEADING_PREPS=new Set(['a','ao','aos','as','o','os','e','em','no','na','nos','nas','de','do','da','dos','das','para','pro','pra','pelo','pela','pelos','pelas','com','por','sem','sobre','sob','como','ate','entre','desde','seu','sua','seus','suas','meu','minha','meus','minhas','teu','tua','teus','tuas','nosso','nossa','nossos','nossas']);
  const PT_POSSESSIVES=new Set(['seu','sua','seus','suas','dele','dela','deles','delas','meu','minha','meus','minhas','teu','tua','teus','tuas','nosso','nossa','nossos','nossas','vosso','vossa','vossos','vossas']);
  const PT_VERB_LIKE_RE=/(?:ou|eu|iu|ava|avam|iam|aram|eram|iram|ando|endo|indo|aria|eria|iria|ado|ido|ada|ida)$/;
  const PT_PRON_OBJ_MAP={
    '1s':['me','mim','comigo','meu','minha'],
    '2s':['te','ti','contigo','teu','tua','voce'],
    '3s':['o','a','ele','ela','lhe','consigo','seu','sua','dele','dela'],
    '1p':['nos','conosco','nosso','nossa'],
    '2p':['vos','voces','vosso','vossa'],
    '3p':['os','as','eles','elas','lhes','consigo','seus','suas','deles','delas']
  };
  const ALIGN_OVERRIDES_KEY='teleios:original-alignments:v1';
  let alignEditMode=false;
  let alignPickPtIdx=-1;
  let alignPickOrigIdx=-1;
  let currentAlignKey='';

  function loadAllAlignOverrides(){
    try{const raw=localStorage.getItem(ALIGN_OVERRIDES_KEY);const parsed=raw?JSON.parse(raw):null;return parsed&&typeof parsed==='object'?parsed:{}}catch{return {}}
  }
  function saveAllAlignOverrides(all){
    try{localStorage.setItem(ALIGN_OVERRIDES_KEY,JSON.stringify(all))}catch{}
  }
  function getVerseAlignOverrides(key){
    if(!key)return {};
    const all=loadAllAlignOverrides();
    const entry=all[key];
    return entry&&typeof entry==='object'?entry:{};
  }
  function setVerseAlignOverride(key,ptIdx,origIdx){
    if(!key||!Number.isFinite(ptIdx)||ptIdx<0)return;
    const all=loadAllAlignOverrides();
    const cur=all[key]&&typeof all[key]==='object'?{...all[key]}:{};
    if(origIdx===undefined)delete cur[String(ptIdx)];
    else cur[String(ptIdx)]=origIdx;
    if(Object.keys(cur).length)all[key]=cur;
    else delete all[key];
    saveAllAlignOverrides(all);
  }
  function clearVerseAlignOverrides(key){
    if(!key)return;
    const all=loadAllAlignOverrides();
    if(key in all){delete all[key];saveAllAlignOverrides(all)}
  }

  function tokenizePortugueseVerse(text){
    const tokens=[];
    const raw=String(text||'').trim();
    if(!raw)return tokens;
    const re=/[^\s—–]+/g;
    let m;
    while((m=re.exec(raw))!==null){
      const surface=m[0];
      const parts=surface.split('-').map(p=>p.match(/[\p{L}\p{M}]+/gu)?.join('')||'').filter(Boolean);
      if(!parts.length)continue;
      const letters=parts.join('');
      const norm=occNormStr(letters);
      let baseNorm=norm;
      let hasClitic=false;
      if(parts.length>=2){
        const tail=occNormStr(parts[parts.length-1]);
        if(PT_ENCLITICS.has(tail)){
          baseNorm=occNormStr(parts.slice(0,-1).join(''));
          hasClitic=true;
        }
      }
      const isCap=/^\p{Lu}/u.test(parts[0]);
      tokens.push({
        surface,
        norm,
        baseNorm,
        stem:occStem(baseNorm),
        hasClitic,
        isCap,
        isVerbLike:hasClitic||PT_VERB_LIKE_RE.test(baseNorm),
        idx:tokens.length
      });
    }
    return tokens;
  }

  function translitSimilarity(ptNorm,origWord){
    if(ptNorm.length<4)return 0;
    const tr=occNormStr(origWord?.translit||'').replace(/[^a-z]/g,'');
    if(tr.length<4)return 0;
    if(ptNorm===tr)return 9;
    const minLen=Math.min(ptNorm.length,tr.length);
    let prefix=0;
    while(prefix<minLen&&ptNorm[prefix]===tr[prefix])prefix++;
    if(prefix>=4&&prefix/Math.max(ptNorm.length,tr.length)>=0.58)return 7.2;
    if(prefix>=4&&ptNorm.slice(0,3)===tr.slice(0,3)&&Math.abs(ptNorm.length-tr.length)<=3)return 5.0;
    return 0;
  }

  function isHebrewDirectObjectMarker(w){
    return w?.strongs==='H853';
  }
  function hebrewPronSuffixKey(morphCode){
    const m=String(morphCode||'').match(/\/Sp([123])(?:[mfc])?([spd])/);
    return m?`${m[1]}${m[2]==='p'?'p':'s'}`:'';
  }

  function alignTranslationToOriginal(ptText,origWords,overrides={}){
    const ptTokens=tokenizePortugueseVerse(ptText);
    const M=ptTokens.length;
    const N=origWords.length;
    if(!M||!N)return {cols:ptTokens.map(t=>({surface:t.surface,ptIdx:t.idx,origIdx:-1,role:'none',score:0,manual:false})),unalignedOriginal:origWords.map((_,i)=>i),manualCount:0};

    const origProfiles=origWords.map((w,oIdx)=>{
      const glossTerms=new Set();
      const glossStems=new Set();
      const senseTerms=new Set();
      const senseStems=new Set();
      const isObjMarker=isHebrewDirectObjectMarker(w);
      const suffixKey=hebrewPronSuffixKey(w.morphCode);
      const isProper=String(w.morphCode||'').includes('Np')||String(w.morphTags?.join(' ')||'').includes('Nome próprio');
      const isVerb=String(w.posLabel||'').startsWith('Verbo')||/^V/.test(String(w.morphCode||'').replace(/^[HA]/,''));
      const prefixCodes=Array.isArray(w.prefixCodes)?w.prefixCodes:[];

      if(!isObjMarker){
        const rawGloss=String(w.gloss||'').replace(/…/g,' ').replace(/\[[^\]]*\]/g,' ');
        for(const mm of rawGloss.matchAll(/[\p{L}\p{M}]+/gu)){
          const n=occNormStr(mm[0]);
          if(n.length<2)continue;
          glossTerms.add(n);
          for(const a of occStemAliases(occStem(n)))glossStems.add(a);
        }
        if(Array.isArray(w.glosses)){
          for(const g of w.glosses){
            for(const mm of String(g||'').matchAll(/[\p{L}\p{M}]+/gu)){
              const n=occNormStr(mm[0]);
              if(n.length<2)continue;
              senseTerms.add(n);
              for(const a of occStemAliases(occStem(n)))senseStems.add(a);
            }
          }
        }
      }
      const {primary,secondary}=isObjMarker?{primary:new Set(),secondary:new Set()}:extractStrongCandidateTerms(w);
      const priStems=new Set();
      const secStems=new Set();
      for(const t of primary)for(const a of occStemAliases(occStem(t)))priStems.add(a);
      for(const t of secondary)for(const a of occStemAliases(occStem(t)))if(!priStems.has(a))secStems.add(a);
      const funcList=(!isObjMarker&&ORIGINAL_FUNC_MAP[w.strongs])||null;
      return {
        oIdx,code:w.strongs||'',isObjMarker,suffixKey,isProper,isVerb,prefixCodes,
        hasPronSuffix:Boolean(w.hasPronSuffix||suffixKey),
        glossTerms,glossStems,senseTerms,senseStems,primary,priStems,secondary,secStems,
        funcSet:funcList?new Set(funcList):null
      };
    });

    const assignedPt=new Array(M).fill(-1);
    const assignedRole=new Array(M).fill('none');
    const assignedScore=new Array(M).fill(0);
    const manualFlags=new Array(M).fill(false);
    const lockedPt=new Set();
    const usedOrig=new Set();

    // 0) Aplica primeiro os ajustes manuais salvos pelo usuário (sempre têm prioridade máxima)
    let manualCount=0;
    for(const [k,v] of Object.entries(overrides||{})){
      const p=Number(k),o=Number(v);
      if(!Number.isInteger(p)||p<0||p>=M)continue;
      if(!Number.isInteger(o)||o<-1||o>=N)continue;
      lockedPt.add(p);
      manualFlags[p]=true;
      manualCount++;
      if(o>=0){
        const isCont=assignedPt.some((prev,idx)=>idx<p&&prev===o);
        assignedPt[p]=o;
        assignedRole[p]=isCont?'cont':'head';
        assignedScore[p]=99;
        usedOrig.add(o);
      }
    }

    // 1) Frases fixas multi-palavras (ex.: "para que", "em direção ao", "na manhã")
    for(const phrase of ORIGINAL_PHRASE_MAP){
      const plen=phrase.words.length;
      for(let p=0;p<=M-plen;p++){
        let match=true;
        for(let k=0;k<plen;k++){
          if(lockedPt.has(p+k)||assignedPt[p+k]!==-1||ptTokens[p+k].baseNorm!==occNormStr(phrase.words[k])){match=false;break}
        }
        if(!match)continue;
        const rel=(p+plen/2)/M;
        let bestO=-1,bestDist=Infinity;
        for(const prof of origProfiles){
          if(usedOrig.has(prof.oIdx)||!phrase.codes.includes(prof.code))continue;
          const dist=Math.abs((prof.oIdx+0.5)/N-rel);
          if(dist<bestDist){bestDist=dist;bestO=prof.oIdx}
        }
        if(bestO>=0){
          usedOrig.add(bestO);
          for(let k=0;k<plen;k++){
            assignedPt[p+k]=bestO;
            assignedRole[p+k]=k===0?'head':'cont';
            assignedScore[p+k]=12.2;
          }
        }
      }
    }

    // 2) Candidatos par-a-par com múltiplos sentidos + dicas morfológicas + ordem relativa
    const pairs=[];
    for(let p=0;p<M;p++){
      if(lockedPt.has(p)||assignedPt[p]!==-1)continue;
      const tok=ptTokens[p];
      const pRel=(p+0.5)/M;
      for(let o=0;o<N;o++){
        if(usedOrig.has(o))continue;
        const prof=origProfiles[o];
        if(prof.isObjMarker){
          // H853 (אֵת) só casa se tiver sufixo pronominal (ex.: אֹתוֹ -> ele/o/consigo)
          if(prof.suffixKey&&PT_PRON_OBJ_MAP[prof.suffixKey]?.includes(tok.baseNorm)){
            const dist=Math.abs((o+0.5)/N-pRel);
            pairs.push({p,o,score:6.8+Math.max(0,1.6*(1-dist))});
          }
          continue;
        }
        let base=0;
        if(prof.glossTerms.has(tok.baseNorm)||prof.glossTerms.has(tok.norm))base=13.0;
        else if(tok.baseNorm.length>=3&&prof.glossStems.has(tok.stem))base=11.0;
        else if(prof.funcSet&&(prof.funcSet.has(tok.baseNorm)||prof.funcSet.has(tok.norm)))base=9.6;
        else if(prof.senseTerms.has(tok.baseNorm)||prof.senseTerms.has(tok.norm))base=10.4;
        else if(tok.baseNorm.length>=3&&prof.senseStems.has(tok.stem))base=9.0;
        else if(tok.baseNorm.length>=3&&(prof.primary.has(tok.baseNorm)||prof.primary.has(tok.norm)))base=7.6;
        else if(tok.baseNorm.length>=3&&prof.priStems.has(tok.stem))base=6.3;
        else if(tok.baseNorm.length>=4&&prof.secondary.has(tok.baseNorm))base=4.5;
        else if(tok.baseNorm.length>=4&&prof.secStems.has(tok.stem))base=3.5;
        else{
          const sim=translitSimilarity(tok.baseNorm,origWords[o]);
          if(sim>0)base=sim;
        }
        if(base<=0)continue;
        // Evita que artigos curtos roubem palavras de conteúdo
        const isContentPt=!occIsStop(tok.baseNorm)&&tok.baseNorm.length>=4;
        if(prof.code==='G3588'&&isContentPt)continue;
        // Dicas de classe gramatical (POS) e nomes próprios
        if(prof.isProper&&tok.isCap)base+=1.5;
        if(prof.isVerb&&tok.isVerbLike)base+=1.1;
        else if(prof.isVerb&&PT_LEADING_PREPS.has(tok.baseNorm))base-=3.5;
        // Bônus de proximidade posicional (penaliza saltos muito grandes no versículo)
        const dist=Math.abs((o+0.5)/N-pRel);
        const posScore=dist<=0.25?1.8*(1-dist):dist<=0.5?0.9*(1-dist):-1.4*(dist-0.5);
        pairs.push({p,o,score:base+posScore});
      }
    }
    pairs.sort((a,b)=>b.score-a.score);
    for(const pair of pairs){
      if(lockedPt.has(pair.p)||assignedPt[pair.p]!==-1||usedOrig.has(pair.o))continue;
      if(pair.score<3.0)continue;
      assignedPt[pair.p]=pair.o;
      assignedRole[pair.p]='head';
      assignedScore[pair.p]=pair.score;
      usedOrig.add(pair.o);
    }

    // 3) Agrupamento suave de palavras vizinhas:
    //    a) prefixos hebraicos (ex.: "Na" + "manhã" -> בַּבֹּקֶר)
    //    b) possessivo anterior para substantivos com sufixo pronominal (ex.: "seu" + "jumento" -> חֲמֹרוֹ)
    for(let p=0;p<M;p++){
      if(lockedPt.has(p)||assignedPt[p]!==-1)continue;
      const tok=ptTokens[p];
      const nextO=p+1<M?assignedPt[p+1]:-1;
      if(nextO>=0){
        const nextProf=origProfiles[nextO];
        if(nextProf&&PT_POSSESSIVES.has(tok.baseNorm)&&nextProf.hasPronSuffix){
          assignedPt[p]=nextO;
          assignedRole[p]='cont';
          assignedScore[p]=5.8;
          continue;
        }
        if(nextProf&&nextProf.prefixCodes.length&&PT_LEADING_PREPS.has(tok.baseNorm)){
          const wantsPrep=(
            (nextProf.prefixCodes.includes('b')&&['em','no','na','nos','nas'].includes(tok.baseNorm))||
            (nextProf.prefixCodes.includes('l')&&['a','ao','aos','as','para','pro','pra'].includes(tok.baseNorm))||
            (nextProf.prefixCodes.includes('m')&&['de','do','da','dos','das'].includes(tok.baseNorm))||
            (nextProf.prefixCodes.includes('k')&&tok.baseNorm==='como')||
            (nextProf.prefixCodes.includes('c')&&tok.baseNorm==='e')||
            (nextProf.prefixCodes.includes('d')&&['o','a','os','as'].includes(tok.baseNorm))
          );
          if(wantsPrep){
            assignedPt[p]=nextO;
            assignedRole[p]='cont';
            assignedScore[p]=5.6;
            continue;
          }
        }
      }
      const prevO=p>0?assignedPt[p-1]:-1;
      if(prevO>=0){
        const prevProf=origProfiles[prevO];
        if(prevProf&&(prevProf.glossTerms.size>=2||prevProf.senseTerms.size>=2)&&tok.baseNorm.length>=3&&(prevProf.glossStems.has(tok.stem)||prevProf.senseStems.has(tok.stem))){
          assignedPt[p]=prevO;
          assignedRole[p]='cont';
          assignedScore[p]=5.4;
        }
      }
    }

    const cols=ptTokens.map((t,i)=>({
      surface:t.surface,
      ptIdx:i,
      origIdx:assignedPt[i],
      role:assignedRole[i],
      score:assignedScore[i],
      manual:manualFlags[i]
    }));
    const unalignedOriginal=[];
    for(let o=0;o<N;o++)if(!usedOrig.has(o))unalignedOriginal.push(o);
    return {cols,unalignedOriginal,manualCount};
  }

  function syncActiveWordHighlight(index){
    panel.querySelectorAll('.original-word-card').forEach((btn,i)=>{
      const active=i===index;
      btn.classList.toggle('is-active',active);
      btn.setAttribute('aria-pressed',String(active));
    });
    panel.querySelectorAll('[data-rev-orig-idx]').forEach(el=>{
      const oi=Number(el.dataset.revOrigIdx);
      const active=index>=0&&oi===index;
      el.classList.toggle('is-active',active);
      el.setAttribute('aria-pressed',String(active));
    });
  }

  function syncViewModeUI(){
    const wordsEl=q('[data-original-words]');
    const revEl=q('[data-original-reverse]');
    const switchEl=q('[data-original-view-switch]');
    if(switchEl){
      switchEl.hidden=!currentWords.length;
      switchEl.querySelectorAll('[data-original-view]').forEach(btn=>{
        const active=btn.dataset.originalView===viewMode;
        btn.classList.toggle('is-active',active);
        btn.setAttribute('aria-pressed',String(active));
      });
    }
    if(wordsEl)wordsEl.hidden=!currentWords.length||viewMode!=='interlinear';
    if(revEl)revEl.hidden=!currentWords.length||viewMode!=='reverse';
    if(viewMode==='reverse'&&currentWords.length)renderReverseInterlinear();
  }

  panel.querySelectorAll('[data-original-view]').forEach(btn=>{
    btn.addEventListener('click',()=>{
      const next=btn.dataset.originalView;
      if(!next||next===viewMode)return;
      viewMode=next;
      syncViewModeUI();
      syncActiveWordHighlight(selectedWordIndex);
    });
  });

  function renderReverseInterlinear(){
    const revEl=q('[data-original-reverse]');
    if(!revEl||!currentWords.length)return;
    const isRtl=currentMeta?.dir==='rtl';
    if(!currentPtText){
      revEl.innerHTML='<p class="original-rev-empty">Abra uma tradução em português (ou baixe uma Bíblia offline) para visualizar o alinhamento interlinear reverso.</p>';
      return;
    }
    const overrides=getVerseAlignOverrides(currentAlignKey);
    const {cols,unalignedOriginal,manualCount}=alignTranslationToOriginal(currentPtText,currentWords,overrides);
    const alignedCount=new Set(cols.filter(c=>c.origIdx>=0).map(c=>c.origIdx)).size;
    const firstPtForOrig=new Map();
    for(const c of cols){
      if(c.origIdx>=0&&c.role==='head'&&!firstPtForOrig.has(c.origIdx))firstPtForOrig.set(c.origIdx,c.ptIdx);
    }
    for(const c of cols){
      if(c.origIdx>=0&&!firstPtForOrig.has(c.origIdx))firstPtForOrig.set(c.origIdx,c.ptIdx);
    }
    const labelsHtml=
      '<div class="original-rev-labels" aria-hidden="true">'+
        '<span class="original-rev-cell is-pt">Texto</span>'+
        '<span class="original-rev-cell is-mss">MSS</span>'+
        '<span class="original-rev-cell is-tr">Translit.</span>'+
        '<span class="original-rev-cell is-st">Strong</span>'+
        '<span class="original-rev-cell is-gl">Glosa</span>'+
      '</div>';

    const colsHtml=cols.map(col=>{
      const isPickPt=alignEditMode&&alignPickPtIdx===col.ptIdx;
      const manualCls=col.manual?' is-manual':'';
      if(col.origIdx<0){
        if(alignEditMode){
          return `<button type="button" class="original-rev-col is-unaligned is-editable${isPickPt?' is-pick-target':''}${manualCls}" data-rev-pt-idx="${col.ptIdx}" aria-pressed="${isPickPt}" title="Clique para vincular esta palavra a um termo original">`+
            `<span class="original-rev-cell is-pt">${escapeHtml(col.surface)}</span>`+
            `<span class="original-rev-cell is-mss is-dot">•</span>`+
            `<span class="original-rev-cell is-tr"></span>`+
            `<span class="original-rev-cell is-st"></span>`+
            `<span class="original-rev-cell is-gl"></span>`+
          `</button>`;
        }
        return `<div class="original-rev-col is-unaligned${manualCls}">`+
          `<span class="original-rev-cell is-pt">${escapeHtml(col.surface)}</span>`+
          `<span class="original-rev-cell is-mss is-dot" title="${col.manual?'Desvinculado manualmente':'Sem vínculo direto no alinhamento automático'}">•</span>`+
          `<span class="original-rev-cell is-tr"></span>`+
          `<span class="original-rev-cell is-st"></span>`+
          `<span class="original-rev-cell is-gl"></span>`+
        `</div>`;
      }
      const w=currentWords[col.origIdx];
      const active=!alignEditMode&&col.origIdx===selectedWordIndex;
      const isCont=col.role==='cont';
      const headIdx=firstPtForOrig.get(col.origIdx)??col.ptIdx;
      const arrow=col.ptIdx<headIdx?'→':'←';
      const mssText=isCont
        ?arrow
        :`<span class="original-rev-script ${isRtl?'is-hebrew':'is-greek'}" dir="${isRtl?'rtl':'ltr'}">${escapeHtml(w.text)}</span><sub class="original-rev-order">${escapeHtml(toSubscript(col.origIdx+1))}</sub>`;
      const trText=isCont?'':escapeHtml(w.translit||'');
      const stText=isCont?'':escapeHtml(w.strongs||'');
      const glText=isCont?'':escapeHtml(w.gloss||'');
      const tip=`${w.text}${w.translit?` (${w.translit})`:''}${w.strongs?` · ${w.strongs}`:''}${w.gloss?` — ${w.gloss}`:''}${col.manual?' · vínculo manual':''}`;
      return `<button type="button" class="original-rev-col${active?' is-active':''}${isCont?' is-cont':''}${alignEditMode?' is-editable':''}${isPickPt?' is-pick-target':''}${manualCls}" data-rev-orig-idx="${col.origIdx}" data-rev-pt-idx="${col.ptIdx}" aria-pressed="${alignEditMode?isPickPt:active}" title="${escapeHtml(tip)}">`+
        `<span class="original-rev-cell is-pt">${escapeHtml(col.surface)}</span>`+
        `<span class="original-rev-cell is-mss">${mssText}</span>`+
        `<span class="original-rev-cell is-tr">${trText}</span>`+
        `<span class="original-rev-cell is-st">${stText}</span>`+
        `<span class="original-rev-cell is-gl">${glText}</span>`+
      `</button>`;
    }).join('');

    const editBarHtml=alignEditMode
      ?`<div class="original-rev-editbar" role="status" aria-live="polite">`+
          (alignPickPtIdx>=0
            ?`<span>Selecione o termo original para <strong>“${escapeHtml(cols[alignPickPtIdx]?.surface||'')}”</strong>:</span>`+
             `<button type="button" class="original-rev-action" data-rev-unlink>Desvincular (•)</button>`+
             `<button type="button" class="original-rev-action" data-rev-cancel-pick>Cancelar</button>`
            :(alignPickOrigIdx>=0
              ?`<span>Clique em uma palavra em português para vincular a <strong>${escapeHtml(currentWords[alignPickOrigIdx]?.text||'')}</strong>:</span>`+
               `<button type="button" class="original-rev-action" data-rev-cancel-pick>Cancelar</button>`
              :`<span>Clique em uma palavra do texto (ou em um termo abaixo) para ligar ou corrigir o par.</span>`))
        +`</div>`
      :'';

    const chipSource=alignEditMode&&alignPickPtIdx>=0
      ?currentWords.map((_,i)=>i)
      :unalignedOriginal;
    const chipHeading=alignEditMode&&alignPickPtIdx>=0
      ?`Escolha o termo original (${chipSource.length}):`
      :`No original sem par direto (${unalignedOriginal.length}):`;
    const unalignedHtml=chipSource.length
      ?`<div class="original-rev-unaligned">`+
          `<span class="original-rev-unaligned-label">${chipHeading}</span>`+
          `<div class="original-rev-unaligned-list">`+
            chipSource.map(oi=>{
              const w=currentWords[oi];
              const isPicked=alignEditMode&&alignPickOrigIdx===oi;
              const isCurrentLink=alignEditMode&&alignPickPtIdx>=0&&cols[alignPickPtIdx]?.origIdx===oi;
              const active=(!alignEditMode&&oi===selectedWordIndex)||isPicked||isCurrentLink;
              return `<button type="button" class="original-rev-chip${active?' is-active':''}" data-rev-chip-orig-idx="${oi}" data-rev-orig-idx="${oi}" aria-pressed="${active}" title="${escapeHtml(w.gloss||w.morphText||'')}">`+
                `<span class="${isRtl?'is-hebrew':'is-greek'}" dir="${isRtl?'rtl':'ltr'}">${escapeHtml(w.text)}</span>`+
                `<sub class="original-rev-order">${escapeHtml(toSubscript(oi+1))}</sub>`+
                (w.gloss?` <span class="original-rev-chip-gloss">${escapeHtml(w.gloss)}</span>`:'')+
              `</button>`;
            }).join('')+
          `</div>`+
        `</div>`
      :'';

    const manualNote=manualCount>0?` · ${manualCount} ajuste${manualCount===1?'':'s'} manual${manualCount===1?'':'is'}`:'';
    const captionText=alignEditMode
      ?`Modo de ajuste (${escapeHtml(currentPtVersionCode||'tradução ativa')}${manualNote})`
      :`Alinhamento automático (${escapeHtml(currentPtVersionCode||'tradução ativa')} · ${alignedCount}/${currentWords.length} termos ligados${manualNote}) — clique para analisar.`;

    revEl.innerHTML=
      `<div class="original-rev-ribbon">`+
        labelsHtml+
        `<div class="original-rev-track">${colsHtml}</div>`+
      `</div>`+
      `<div class="original-rev-meta">`+
        `<p class="original-rev-caption">${captionText}</p>`+
        `<div class="original-rev-actions">`+
          (manualCount>0?`<button type="button" class="original-rev-action" data-rev-reset-manual>Restaurar automático</button>`:'')+
          `<button type="button" class="original-rev-action${alignEditMode?' is-active':''}" data-rev-toggle-edit aria-pressed="${alignEditMode}">${alignEditMode?'Concluir ajuste':'Ajustar pares'}</button>`+
        `</div>`+
      `</div>`+
      editBarHtml+
      unalignedHtml;

    revEl.querySelector('[data-rev-toggle-edit]')?.addEventListener('click',()=>{
      alignEditMode=!alignEditMode;
      alignPickPtIdx=-1;
      alignPickOrigIdx=-1;
      renderReverseInterlinear();
    });
    revEl.querySelector('[data-rev-reset-manual]')?.addEventListener('click',()=>{
      clearVerseAlignOverrides(currentAlignKey);
      alignPickPtIdx=-1;
      alignPickOrigIdx=-1;
      renderReverseInterlinear();
    });
    revEl.querySelector('[data-rev-cancel-pick]')?.addEventListener('click',()=>{
      alignPickPtIdx=-1;
      alignPickOrigIdx=-1;
      renderReverseInterlinear();
    });
    revEl.querySelector('[data-rev-unlink]')?.addEventListener('click',()=>{
      if(alignPickPtIdx>=0){
        setVerseAlignOverride(currentAlignKey,alignPickPtIdx,-1);
        alignPickPtIdx=-1;
        renderReverseInterlinear();
      }
    });

    revEl.querySelectorAll('.original-rev-col[data-rev-pt-idx]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        const ptIdx=Number(btn.dataset.revPtIdx);
        if(alignEditMode){
          if(alignPickOrigIdx>=0){
            setVerseAlignOverride(currentAlignKey,ptIdx,alignPickOrigIdx);
            alignPickOrigIdx=-1;
            alignPickPtIdx=-1;
            renderReverseInterlinear();
            return;
          }
          alignPickPtIdx=alignPickPtIdx===ptIdx?-1:ptIdx;
          renderReverseInterlinear();
          return;
        }
        const oi=btn.dataset.revOrigIdx;
        if(oi!==undefined)renderDetail(Number(oi));
      });
    });

    revEl.querySelectorAll('[data-rev-chip-orig-idx]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        const oi=Number(btn.dataset.revChipOrigIdx);
        if(alignEditMode){
          if(alignPickPtIdx>=0){
            setVerseAlignOverride(currentAlignKey,alignPickPtIdx,oi);
            alignPickPtIdx=-1;
            alignPickOrigIdx=-1;
            renderReverseInterlinear();
            return;
          }
          alignPickOrigIdx=alignPickOrigIdx===oi?-1:oi;
          renderReverseInterlinear();
          return;
        }
        renderDetail(oi);
      });
    });
  }

  function buildTranslationRingSvg(stats,word,versionCode,activeFilter){
    const entries=stats?.slices||[];
    const total=stats?.totalAnalyzed||0;
    const truncated=stats?.truncated||false;
    if(!total||!entries.length){
      return '<p class="original-ring-empty">Sem dados suficientes na tradução atual para montar a roda de traduções.</p>';
    }
    const W=560,H=320,cx=W/2,cy=H/2,rOuter=88,rInner=58;
    const isRtl=(word?.dir?word.dir==='rtl':currentMeta?.dir==='rtl');
    const lemmaText=String(word?.lemma||word?.text||'');
    const centerSub=`${versionCode||'PT'} · ${total}${truncated?'+':''} vers.`;

    // Calcula arcos
    let angle=-Math.PI/2;
    const gap=entries.length>1?0.032:0;
    const slices=entries.map((entry,idx)=>{
      const span=(entry.count/total)*Math.PI*2;
      const a0=angle+gap/2;
      const a1=angle+Math.max(span-gap/2,gap/2+0.01);
      const mid=angle+span/2;
      angle+=span;
      const color=entry.isOther?RING_OTHER_COLOR:RING_PALETTE[idx%RING_PALETTE.length];
      return {...entry,a0,a1,mid,color,pct:Math.round((entry.count/total)*100)};
    });

    const polar=(r,a)=>[cx+r*Math.cos(a),cy+r*Math.sin(a)];
    const arcPath=(a0,a1)=>{
      if(a1-a0>=Math.PI*2-0.01){
        return `M ${cx} ${cy-rOuter} A ${rOuter} ${rOuter} 0 1 1 ${cx-0.01} ${cy-rOuter} Z M ${cx} ${cy-rInner} A ${rInner} ${rInner} 0 1 0 ${cx-0.01} ${cy-rInner} Z`;
      }
      const [x0,y0]=polar(rOuter,a0);
      const [x1,y1]=polar(rOuter,a1);
      const [x2,y2]=polar(rInner,a1);
      const [x3,y3]=polar(rInner,a0);
      const large=a1-a0>Math.PI?1:0;
      return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${rOuter} ${rOuter} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} L ${x2.toFixed(2)} ${y2.toFixed(2)} A ${rInner} ${rInner} 0 ${large} 0 ${x3.toFixed(2)} ${y3.toFixed(2)} Z`;
    };

    // Distribui rótulos em coluna esquerda/direita sem sobreposição
    const leftLabels=[],rightLabels=[];
    slices.forEach(s=>{
      const [,py]=polar(rOuter+16,s.mid);
      const item={...s,ly:Math.max(24,Math.min(H-24,py))};
      if(Math.cos(s.mid)>=0)rightLabels.push(item);
      else leftLabels.push(item);
    });
    const relax=list=>{
      list.sort((a,b)=>a.ly-b.ly);
      const minGap=30;
      for(let i=1;i<list.length;i++){
        if(list[i].ly-list[i-1].ly<minGap)list[i].ly=list[i-1].ly+minGap;
      }
      const overflow=list.length?list[list.length-1].ly-(H-22):0;
      if(overflow>0)list.forEach(item=>{item.ly-=overflow});
      const under=list.length?22-list[0].ly:0;
      if(under>0)list.forEach(item=>{item.ly+=under});
      for(let i=list.length-2;i>=0;i--){
        if(list[i+1].ly-list[i].ly<minGap)list[i].ly=Math.max(20,list[i+1].ly-minGap);
      }
    };
    relax(leftLabels);
    relax(rightLabels);

    const hasFilter=activeFilter&&activeFilter!=='all';
    const sliceSvg=slices.map(s=>{
      const isAct=hasFilter&&activeFilter===s.key;
      const dimmed=hasFilter&&!isAct;
      const title=`${s.label}: ${s.count} versículo${s.count===1?'':'s'} (${s.pct}%)`;
      return `<path class="original-ring-arc${isAct?' is-active':''}${dimmed?' is-dimmed':''}" d="${arcPath(s.a0,s.a1)}" fill="${s.color}" fill-rule="evenodd" data-ring-key="${escapeHtml(s.key)}" role="button" tabindex="0" aria-pressed="${isAct}" aria-label="${escapeHtml(title)}"><title>${escapeHtml(title)}</title></path>`;
    }).join('');

    const renderLabel=(s,side)=>{
      const [sx,sy]=polar(rOuter+4,s.mid);
      const [mx,my]=polar(rOuter+16,s.mid);
      const tx=side==='right'?cx+rOuter+42:cx-rOuter-42;
      const lx=side==='right'?tx-6:tx+6;
      const isAct=hasFilter&&activeFilter===s.key;
      const dimmed=hasFilter&&!isAct;
      const shortLabel=s.label.length>18?`${s.label.slice(0,17)}…`:s.label;
      return `<g class="original-ring-label${isAct?' is-active':''}${dimmed?' is-dimmed':''}" data-ring-key="${escapeHtml(s.key)}" role="button" tabindex="0" aria-pressed="${isAct}">`+
        `<polyline points="${sx.toFixed(1)},${sy.toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)} ${lx.toFixed(1)},${s.ly.toFixed(1)}" fill="none" stroke="${s.color}" stroke-opacity="0.7" stroke-width="1.25"/>`+
        `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="2.4" fill="${s.color}"/>`+
        `<text x="${tx}" y="${(s.ly-2).toFixed(1)}" text-anchor="${side==='right'?'start':'end'}" class="original-ring-word">${escapeHtml(shortLabel)}</text>`+
        `<text x="${tx}" y="${(s.ly+12).toFixed(1)}" text-anchor="${side==='right'?'start':'end'}" class="original-ring-count">${s.count} vers. · ${s.pct}%</text>`+
      `</g>`;
    };

    const labelsSvg=leftLabels.map(s=>renderLabel(s,'left')).join('')+rightLabels.map(s=>renderLabel(s,'right')).join('');
    return `<svg class="original-ring-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Roda de traduções de ${escapeHtml(lemmaText)}">`+
      sliceSvg+
      labelsSvg+
      `<text x="${cx}" y="${cy-4}" text-anchor="middle" class="original-ring-center-lemma ${isRtl?'is-hebrew':'is-greek'}" dir="${isRtl?'rtl':'ltr'}">${escapeHtml(lemmaText)}</text>`+
      `<text x="${cx}" y="${cy+15}" text-anchor="middle" class="original-ring-center-sub">${escapeHtml(centerSub)}</text>`+
    `</svg>`;
  }

  async function ensureOccTexts(items,version,req,ctx){
    const state=ctx?.state||occState;
    const isFresh=ctx?ctx.isFresh:()=>req===occSerial;
    const chapKeys=new Map();
    for(const v of items){
      const key=`${v.book0}:${v.chapter}`;
      if(!chapKeys.has(key)&&!state.textCache.has(`${key}:${v.verse}`))chapKeys.set(key,v);
    }
    if(!chapKeys.size)return true;
    await Promise.allSettled([...chapKeys.values()].map(async item=>{
      const bookRow=bibleReferenceBooks[item.book0];
      if(!bookRow)return;
      const bookId=apiBooks.find(a=>normalizeRef(a.name)===normalizeRef(bookRow.name))?.abbrev?.pt||bookRow.id.toLowerCase();
      try{
        const chapData=await fetchChapter(version,bookId,item.chapter);
        for(const rv of chapData.verses||[]){
          const num=Number(rv.number??rv.verse);
          if(rv.text)state.textCache.set(`${item.book0}:${item.chapter}:${num}`,String(rv.text));
        }
      }catch{}
    }));
    return isFresh();
  }

  function classifyVerseRenderings(items,renderings,textCache=occState.textCache){
    const stemSet=new Set(renderings.map(r=>r.stem).filter(Boolean));
    const stemToLabel=new Map(renderings.map(r=>[r.stem,r.label]));
    const buckets=new Map(); // key -> { key, label, count, isOther, verses: [] }
    let totalAnalyzed=0;
    const verseKeyMap=new Map();
    for(const item of items){
      const vKey=`${item.book0}:${item.chapter}:${item.verse}`;
      const text=textCache.get(vKey)||'';
      if(!text)continue;
      totalAnalyzed++;
      let matchedKey=null,matchedLabel=null;
      const tokenRe=/[\p{L}\p{M}]+/gu;
      let m;
      while((m=tokenRe.exec(text))!==null){
        const norm=occNormStr(m[0]);
        if(norm.length<3||occIsStop(norm))continue;
        const st=occStem(norm);
        if(stemSet.has(st)){
          matchedKey=st;
          matchedLabel=stemToLabel.get(st)||m[0].toLowerCase();
          break;
        }
      }
      const key=matchedKey||'__other__';
      const label=matchedLabel||'outra tradução';
      verseKeyMap.set(vKey,key);
      let b=buckets.get(key);
      if(!b){b={key,label,count:0,isOther:key==='__other__',verses:[]};buckets.set(key,b)}
      b.count++;
      b.verses.push(item);
    }
    const sorted=[...buckets.values()].sort((a,b)=>(a.isOther?1:0)-(b.isOther?1:0)||b.count-a.count);
    const maxSlices=8;
    let slices=sorted;
    if(sorted.length>maxSlices){
      const head=sorted.slice(0,maxSlices-1);
      const tail=sorted.slice(maxSlices-1);
      const tailCount=tail.reduce((s,e)=>s+e.count,0);
      head.push({key:'__other__',label:'outras formas',count:tailCount,isOther:true,verses:tail.flatMap(e=>e.verses)});
      slices=head;
    }
    return {slices,totalAnalyzed,verseKeyMap,renderings};
  }

  async function renderOccurrencesRing(host,req,ctx){
    const state=ctx?.state||occState;
    const ringWrap=host.querySelector('[data-original-occ-ring]');
    if(!ringWrap||!state.data)return;
    const {verses}=state.data;
    const filtered=state.bookFilter==='all'
      ?verses
      :verses.filter(v=>v.book0===Number(state.bookFilter));
    const sample=filtered.slice(0,RING_MAX_VERSES);
    const version=ctx?.versionOverride||occurrencePreviewVersion();
    const versionCode=isOriginalVersion(version)?'ORIG':(offlineBibles.find(b=>`offline:${b.id}`===version)?.abbreviation||version||'').replace(/^offline:/i,'').toUpperCase();
    ringWrap.innerHTML='<div class="original-occ-loading">Montando roda de traduções…</div>';
    const ok=await ensureOccTexts(sample,version,req,ctx);
    if(!ok||!host.isConnected)return;
    const verseTexts=sample.map(it=>state.textCache.get(`${it.book0}:${it.chapter}:${it.verse}`)||'').filter(Boolean);
    const renderings=discoverOccurrenceRenderings(state.word,verseTexts);
    const classified=classifyVerseRenderings(sample,renderings,state.textCache);
    classified.truncated=filtered.length>sample.length;
    state.ringStats=classified;
    const clearChip=state.renderingFilter!=='all'
      ?`<button type="button" class="original-ring-clear" data-ring-clear>Limpar filtro</button>`
      :'';
    ringWrap.innerHTML=
      `<div class="original-ring-toolbar">`+
        `<span class="original-ring-hint">Clique em uma fatia para filtrar os versículos por forma traduzida${classified.truncated?` (amostra de ${sample.length} de ${filtered.length})`:''}.</span>`+
        clearChip+
      `</div>`+
      buildTranslationRingSvg(classified,state.word,versionCode,state.renderingFilter);
    const applyRingKey=key=>{
      state.renderingFilter=state.renderingFilter===key?'all':key;
      state.shownCount=OCC_PAGE_SIZE;
      renderOccurrencesRing(host,req,ctx);
      renderOccurrencesList(host,req,ctx);
    };
    ringWrap.querySelectorAll('[data-ring-key]').forEach(el=>{
      el.addEventListener('click',()=>applyRingKey(el.dataset.ringKey));
      el.addEventListener('keydown',ev=>{
        if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();applyRingKey(el.dataset.ringKey)}
      });
    });
    ringWrap.querySelector('[data-ring-clear]')?.addEventListener('click',()=>{
      state.renderingFilter='all';
      state.shownCount=OCC_PAGE_SIZE;
      renderOccurrencesRing(host,req,ctx);
      renderOccurrencesList(host,req,ctx);
    });
  }

  async function renderOccurrencesList(host,req,ctx){
    const state=ctx?.state||occState;
    const listWrap=host.querySelector('[data-original-occ-list]');
    const moreBtn=host.querySelector('[data-original-occ-more]');
    if(!listWrap||!state.data)return;
    const {verses}=state.data;
    let filtered=state.bookFilter==='all'
      ?verses
      :verses.filter(v=>v.book0===Number(state.bookFilter));
    if(state.renderingFilter!=='all'&&state.ringStats?.verseKeyMap){
      const keyMap=state.ringStats.verseKeyMap;
      filtered=filtered.filter(v=>keyMap.get(`${v.book0}:${v.chapter}:${v.verse}`)===state.renderingFilter);
    }
    const slice=filtered.slice(0,state.shownCount);
    const version=ctx?.versionOverride||occurrencePreviewVersion();
    const versionCode=isOriginalVersion(version)?'ORIG':(offlineBibles.find(b=>`offline:${b.id}`===version)?.abbreviation||version||'').replace(/^offline:/i,'').toUpperCase();

    const ok=await ensureOccTexts(slice,version,req,ctx);
    if(!ok||!host.isConnected)return;

    const verseTexts=slice.map(item=>state.textCache.get(`${item.book0}:${item.chapter}:${item.verse}`)||'').filter(Boolean);
    const renderings=(state.chartMode==='ring'&&state.ringStats?.renderings?.length)
      ?state.ringStats.renderings
      :discoverOccurrenceRenderings(state.word,verseTexts);
    const noteEl=host.querySelector('.original-occ-note');
    const frag=document.createDocumentFragment();
    let unmatchedCards=0;
    const checkCurrent=ctx?.markCurrent!==false;
    for(const item of slice){
      const bookRow=bibleReferenceBooks[item.book0];
      if(!bookRow)continue;
      const isCurrent=checkCurrent&&activeSnapshot&&item.chapter===Number(activeSnapshot.chapter)&&item.verse===Number(activeVerseNumber)&&
        bibleReferenceBooks.findIndex(b=>normalizeRef(b.name)===normalizeRef(apiBooks.find(a=>(a.abbrev?.pt||a.abbrev)===activeSnapshot.book)?.name||''))===item.book0;
      const card=document.createElement('button');
      card.type='button';
      card.className='original-occ-item'+(isCurrent?' is-current':'');
      const head=document.createElement('span');
      head.className='original-occ-item-head';
      const refEl=document.createElement('strong');
      refEl.className='original-occ-ref '+(item.book0>=39?'is-nt':'is-ot');
      refEl.textContent=`${bookRow.name} ${item.chapter}:${item.verse}`;
      head.append(refEl);
      if(isCurrent){
        const curBadge=document.createElement('span');
        curBadge.className='original-occ-current-tag';
        curBadge.textContent='Atual';
        head.append(curBadge);
      }
      const txtEl=document.createElement('span');
      txtEl.className='original-occ-text';
      const verseText=state.textCache.get(`${item.book0}:${item.chapter}:${item.verse}`)||'';
      if(verseText){
        const matched=appendOccTextWithGloss(txtEl,verseText,renderings);
        if(!matched)unmatchedCards++;
      }else{
        txtEl.classList.add('is-missing');
        txtEl.textContent=`Versículo indisponível na versão ${versionCode||'atual'}.`;
      }
      card.append(head,txtEl);
      card.addEventListener('click',()=>{
        if(ctx?.onNavigate)ctx.onNavigate(item.book0,item.chapter,item.verse,version);
        else navigateToOccurrence(item.book0,item.chapter,item.verse);
      });
      frag.append(card);
    }
    if(noteEl){
      const matchedLabels=renderings.filter(r=>r.df>0).map(r=>r.label);
      const termsHtml=matchedLabels.length
        ?` · Destacando: ${matchedLabels.map(l=>`<mark class="original-occ-hit">${escapeHtml(l)}</mark>`).join(' ')}`
        :'';
      const filterLabel=state.renderingFilter!=='all'
        ?` · Filtrando: <strong>${escapeHtml((state.ringStats?.slices||[]).find(s=>s.key===state.renderingFilter)?.label||state.renderingFilter)}</strong>`
        :'';
      const unmatchedHtml=state.renderingFilter==='all'&&matchedLabels.length&&unmatchedCards>0
        ?` · ${unmatchedCards} com outra tradução`
        :'';
      noteEl.innerHTML=`Exibindo em <strong>${escapeHtml(versionCode||'tradução atual')}</strong>${termsHtml}${filterLabel}${unmatchedHtml} — clique em um versículo para abrir no texto.`;
    }
    listWrap.replaceChildren(frag);
    if(moreBtn){
      const remaining=filtered.length-slice.length;
      moreBtn.hidden=remaining<=0;
      if(remaining>0)moreBtn.textContent=`Mostrar mais ${Math.min(OCC_PAGE_SIZE,remaining)} (${remaining} restante${remaining===1?'':'s'})`;
    }
  }

  function renderOccurrencesUI(host,req,ctx){
    const state=ctx?.state||occState;
    const data=state.data;
    if(!data||!host.isConnected)return;
    const version=ctx?.versionOverride||occurrencePreviewVersion();
    const versionCode=isOriginalVersion(version)?'ORIG':(offlineBibles.find(b=>`offline:${b.id}`===version)?.abbreviation||version||'').replace(/^offline:/i,'').toUpperCase();
    const numFmt=n=>Number(n||0).toLocaleString('pt-BR');
    const summaryText=data.totalVerses===0
      ?'Nenhuma ocorrência indexada para este código Strong.'
      :`${numFmt(data.totalOccurrences)} ocorrência${data.totalOccurrences===1?'':'s'} em ${numFmt(data.totalVerses)} versículo${data.totalVerses===1?'':'s'} · ${data.books.length} livro${data.books.length===1?'':'s'}`;

    const topBooks=[...data.books].sort((a,b)=>b.count-a.count||a.book0-b.book0).slice(0,14);
    const maxCount=topBooks.reduce((m,b)=>Math.max(m,b.count),1);
    const chartBarsHtml=topBooks.map(b=>{
      const ref=bibleReferenceBooks[b.book0];
      if(!ref)return '';
      const pct=Math.max(10,Math.round((b.count/maxCount)*100));
      const active=state.bookFilter===String(b.book0);
      const abbr=bookShortName(ref)||ref.id;
      return `<button type="button" class="original-occ-bar${active?' is-active':''}${b.book0>=39?' is-nt':' is-ot'}" data-occ-book-bar="${b.book0}" title="${escapeHtml(ref.name)}: ${b.count} versículo${b.count===1?'':'s'}" aria-pressed="${active}">`+
        `<span class="original-occ-bar-count">${b.count}</span>`+
        `<span class="original-occ-bar-track"><span class="original-occ-bar-fill" style="height:${pct}%"></span></span>`+
        `<span class="original-occ-bar-label">${escapeHtml(abbr)}</span>`+
      `</button>`;
    }).join('');

    const selectOptions=[
      `<option value="all"${state.bookFilter==='all'?' selected':''}>Todos os livros (${numFmt(data.totalVerses)})</option>`,
      ...data.books.map(b=>{
        const ref=bibleReferenceBooks[b.book0];
        if(!ref)return '';
        return `<option value="${b.book0}"${state.bookFilter===String(b.book0)?' selected':''}>${escapeHtml(ref.name)} (${numFmt(b.count)})</option>`;
      })
    ].join('');

    const isBooks=state.chartMode==='books';
    host.innerHTML=
      `<div class="original-occ-head">`+
        `<div>`+
          `<strong class="original-occ-title">Ocorrências na Bíblia</strong>`+
          `<span class="original-occ-summary">${escapeHtml(summaryText)}</span>`+
        `</div>`+
        `<div class="original-occ-controls">`+
          (data.books.length?`<div class="original-occ-mode-switch" role="group" aria-label="Visualização das ocorrências">`+
            `<button type="button" data-occ-chart-mode="books" class="${isBooks?'is-active':''}" aria-pressed="${isBooks}">Por livro</button>`+
            `<button type="button" data-occ-chart-mode="ring" class="${!isBooks?'is-active':''}" aria-pressed="${!isBooks}">Roda de traduções</button>`+
          `</div>`:'')+
          (data.books.length>1?`<select class="original-occ-filter" data-original-occ-filter aria-label="Filtrar por livro">${selectOptions}</select>`:'')+
        `</div>`+
      `</div>`+
      (data.books.length?
        `<div class="original-occ-chart" data-original-occ-chart role="group" aria-label="Distribuição por livro"${isBooks?'':' hidden'}>${chartBarsHtml}</div>`+
        `<div class="original-occ-ring" data-original-occ-ring${!isBooks?'':' hidden'}></div>`+
        `<p class="original-occ-note">Exibindo em <strong>${escapeHtml(versionCode||'tradução atual')}</strong> — clique em um versículo para abrir no texto.</p>`+
        `<div class="original-occ-list" data-original-occ-list></div>`+
        `<button type="button" class="original-occ-more" data-original-occ-more hidden></button>`
      :'');

    const chartEl=host.querySelector('[data-original-occ-chart]');
    const ringEl=host.querySelector('[data-original-occ-ring]');
    host.querySelectorAll('[data-occ-chart-mode]').forEach(btn=>{
      btn.onclick=()=>{
        const next=btn.dataset.occChartMode;
        if(!next||next===state.chartMode)return;
        state.chartMode=next;
        if(next==='books')state.renderingFilter='all';
        host.querySelectorAll('[data-occ-chart-mode]').forEach(b=>{
          const act=b.dataset.occChartMode===next;
          b.classList.toggle('is-active',act);
          b.setAttribute('aria-pressed',String(act));
        });
        if(chartEl)chartEl.hidden=next!=='books';
        if(ringEl)ringEl.hidden=next!=='ring';
        if(next==='ring')renderOccurrencesRing(host,req,ctx);
        renderOccurrencesList(host,req,ctx);
      };
    });

    const filterEl=host.querySelector('[data-original-occ-filter]');
    if(filterEl){
      filterEl.onchange=()=>{
        state.bookFilter=filterEl.value;
        state.renderingFilter='all';
        state.shownCount=OCC_PAGE_SIZE;
        host.querySelectorAll('[data-occ-book-bar]').forEach(btn=>{
          const isAct=btn.dataset.occBookBar===state.bookFilter;
          btn.classList.toggle('is-active',isAct);
          btn.setAttribute('aria-pressed',String(isAct));
        });
        if(state.chartMode==='ring')renderOccurrencesRing(host,req,ctx);
        renderOccurrencesList(host,req,ctx);
      };
    }
    host.querySelectorAll('[data-occ-book-bar]').forEach(btn=>{
      btn.onclick=()=>{
        const next=state.bookFilter===btn.dataset.occBookBar?'all':btn.dataset.occBookBar;
        state.bookFilter=next;
        state.renderingFilter='all';
        state.shownCount=OCC_PAGE_SIZE;
        if(filterEl)filterEl.value=next;
        host.querySelectorAll('[data-occ-book-bar]').forEach(b=>{
          const isAct=b.dataset.occBookBar===next;
          b.classList.toggle('is-active',isAct);
          b.setAttribute('aria-pressed',String(isAct));
        });
        renderOccurrencesList(host,req,ctx);
      };
    });
    const moreBtn=host.querySelector('[data-original-occ-more]');
    if(moreBtn){
      moreBtn.onclick=()=>{
        state.shownCount+=OCC_PAGE_SIZE;
        renderOccurrencesList(host,req,ctx);
      };
    }
    if(data.books.length){
      if(!isBooks)renderOccurrencesRing(host,req,ctx);
      renderOccurrencesList(host,req,ctx);
    }
  }

  async function loadWordOccurrences(word,host,customCtx=null){
    let req,state,ctx;
    if(customCtx){
      req=customCtx.req;
      state=customCtx.state;
      ctx=customCtx;
    }else{
      req=++occSerial;
      occState={code:word?.strongs||'',word,data:null,bookFilter:'all',shownCount:OCC_PAGE_SIZE,chartMode:occState.chartMode||'books',renderingFilter:'all',ringStats:null,ringLoading:false,textCache:new Map()};
      state=occState;
      ctx={state,isFresh:()=>req===occSerial,versionOverride:null,onNavigate:null,markCurrent:true};
    }
    if(!word?.strongs||!host){
      if(host){host.hidden=true;host.replaceChildren()}
      return;
    }
    host.hidden=false;
    host.innerHTML=`<div class="original-occ-loading">Carregando ocorrências de <strong>${escapeHtml(word.strongs)}</strong> na Bíblia…</div>`;
    try{
      const data=await getStrongsOccurrences(word.strongs);
      if(!ctx.isFresh()||!host.isConnected)return;
      state.data=data;
      renderOccurrencesUI(host,req,ctx);
    }catch(err){
      if(!ctx.isFresh()||!host.isConnected)return;
      host.innerHTML=`<div class="original-occ-loading">${escapeHtml(err?.message||'Não foi possível carregar o índice de ocorrências.')} <button type="button" class="original-retry" data-occ-retry>Tentar novamente</button></div>`;
      host.querySelector('[data-occ-retry]')?.addEventListener('click',()=>loadWordOccurrences(word,host,customCtx));
    }
  }

  function renderDetail(index){
    const detailEl=q('[data-original-detail]');
    const hintEl=q('[data-original-hint]');
    if(index===selectedWordIndex||!currentWords[index]){
      selectedWordIndex=-1;
      occSerial++;
      syncActiveWordHighlight(-1);
      detailEl.hidden=true;
      detailEl.replaceChildren();
      hintEl.hidden=!currentWords.length;
      return;
    }
    const word=currentWords[index];
    selectedWordIndex=index;
    syncActiveWordHighlight(index);
    const isRtl=currentMeta?.dir==='rtl';
    const lemmaDiff=word.lemma&&word.lemma!==word.text;
    const tagsLine=word.morphText||'Classificação indisponível';
    const prefixHtml=word.prefixes?.length?`<span class="original-detail-prefix">Prefixo(s): ${escapeHtml(word.prefixes.join(' + '))}</span>`:'';
    const strongBadge=word.strongs?`<span class="original-strong-badge">${escapeHtml(word.strongs)}</span>`:'';
    const langChip=word.langLabel?`<span class="original-lang-chip">${escapeHtml(word.langLabel)}</span>`:'';
    const lemmaHtml=lemmaDiff?`<span class="original-detail-lemma" dir="${isRtl?'rtl':'ltr'}">Lema: <strong>${escapeHtml(word.lemma)}</strong></span>`:'';
    const defHtml=word.definition?`<p class="original-detail-def">${escapeHtml(word.definition)}</p>`:'';
    detailEl.innerHTML=
      `<div class="original-detail-head">`+
        `<div class="original-detail-word-row">`+
          `<span class="original-detail-script ${isRtl?'is-hebrew':'is-greek'}" dir="${isRtl?'rtl':'ltr'}">${escapeHtml(word.text)}</span>`+
          (word.translit?`<span class="original-detail-translit">${escapeHtml(word.translit)}</span>`:'')+
        `</div>`+
        `<div class="original-detail-badges">${strongBadge}${langChip}</div>`+
      `</div>`+
      `<p class="original-detail-morph">${escapeHtml(tagsLine)}</p>`+
      (lemmaHtml||prefixHtml?`<div class="original-detail-meta">${lemmaHtml}${prefixHtml}</div>`:'')+
      defHtml+
      `<div class="original-occurrences" data-original-occurrences hidden></div>`;
    hintEl.hidden=true;
    detailEl.hidden=false;
    detailEl.scrollTop=0;
    const occHost=detailEl.querySelector('[data-original-occurrences]');
    loadWordOccurrences(word,occHost);
  }

  async function renderVerse(verseNumber){
    if(!activeSnapshot)return;
    const req=++loadSerial;
    occSerial++;
    activeVerseNumber=Number(verseNumber);
    const statusEl=q('[data-original-status]');
    const wordsEl=q('[data-original-words]');
    const detailEl=q('[data-original-detail]');
    const hintEl=q('[data-original-hint]');
    const transEl=q('[data-original-translation]');
    const creditEl=q('[data-original-credit]');
    const eyebrowEl=q('[data-original-eyebrow]');
    const titleEl=q('[data-original-reference]');

    panel.querySelectorAll('.original-verse-tab').forEach(btn=>{
      const isCurrent=Number(btn.dataset.verse)===activeVerseNumber;
      btn.classList.toggle('is-active',isCurrent);
      btn.setAttribute('aria-selected',String(isCurrent));
    });

    const bookName=apiBooks.find(a=>(a.abbrev?.pt||a.abbrev)===activeSnapshot.book)?.name||activeSnapshot.book;
    const book0=bibleReferenceBooks.findIndex(b=>normalizeRef(b.name)===normalizeRef(bookName));
    if(book0<0){statusEl.textContent='Livro não encontrado na base de originais.';return}

    titleEl.textContent=`${bookName} ${activeSnapshot.chapter}:${activeVerseNumber}`;
    const ptVerse=(activeSnapshot.verses||[]).find(v=>Number(v.number)===activeVerseNumber);
    const snapVersion=activeSnapshot.version||translationSelect.value;
    currentPtText=(!isOriginalVersion(snapVersion)&&ptVerse?.text)?String(ptVerse.text):'';
    currentPtVersionCode=isOriginalVersion(snapVersion)?'':(offlineBibles.find(b=>`offline:${b.id}`===snapVersion)?.abbreviation||snapVersion||'').replace(/^offline:/i,'').toUpperCase();
    currentAlignKey=`${currentPtVersionCode||'PT'}:${book0}:${activeSnapshot.chapter}:${activeVerseNumber}`;
    alignPickPtIdx=-1;
    alignPickOrigIdx=-1;
    transEl.textContent=currentPtText||ptVerse?.text||'';
    transEl.hidden=!(currentPtText||ptVerse?.text);

    eyebrowEl.textContent=book0<39?'ORIGINAL · HEBRAICO':'ORIGINAL · GREGO';
    statusEl.innerHTML='';
    statusEl.textContent=book0<39?'Carregando texto hebraico e léxico…':'Carregando texto grego e léxico…';
    wordsEl.replaceChildren();
    const revEl=q('[data-original-reverse]');
    if(revEl){revEl.replaceChildren();revEl.hidden=true}
    const switchEl=q('[data-original-view-switch]');
    if(switchEl)switchEl.hidden=true;
    detailEl.hidden=true;
    detailEl.replaceChildren();
    hintEl.hidden=true;
    currentWords=[];
    selectedWordIndex=-1;

    try{
      const ptFallbackPromise=(!currentPtText&&!isOriginalVersion(occurrencePreviewVersion()))
        ?(async()=>{
          const pv=occurrencePreviewVersion();
          const bookId=apiBooks.find(a=>normalizeRef(a.name)===normalizeRef(bookName))?.abbrev?.pt||activeSnapshot.book;
          const chapData=await fetchChapter(pv,bookId,activeSnapshot.chapter);
          const found=(chapData.verses||[]).find(v=>Number(v.number??v.verse)===activeVerseNumber);
          return found?.text?{text:String(found.text),code:(offlineBibles.find(b=>`offline:${b.id}`===pv)?.abbreviation||pv||'').replace(/^offline:/i,'').toUpperCase()}:null;
        })().catch(()=>null)
        :Promise.resolve(null);
      const [data,fallbackPt]=await Promise.all([
        getOriginalVerseWords(book0,activeSnapshot.chapter,activeVerseNumber),
        ptFallbackPromise
      ]);
      if(req!==loadSerial)return;
      if(!currentPtText&&fallbackPt?.text){
        currentPtText=fallbackPt.text;
        currentPtVersionCode=fallbackPt.code;
        transEl.textContent=currentPtText;
        transEl.hidden=false;
      }
      currentMeta=data;
      currentWords=data.words||[];
      eyebrowEl.textContent=`ORIGINAL · ${data.langLabel.toUpperCase()}`;
      creditEl.innerHTML=`Fonte: <a href="${escapeHtml(data.sourceUrl)}" target="_blank" rel="noreferrer">${escapeHtml(data.sourceName)}</a> (${escapeHtml(data.license)}) · Léxico e concordância: <a href="https://github.com/voltemosapalavra1-bit/B-blia_Strong" target="_blank" rel="noreferrer">Dicionário Strong em Português</a>`;

      if(!currentWords.length){
        statusEl.textContent='Nenhuma palavra encontrada para este versículo na base original.';
        return;
      }

      statusEl.textContent='';
      wordsEl.setAttribute('dir',data.dir);
      wordsEl.classList.toggle('is-hebrew',data.dir==='rtl');
      wordsEl.classList.toggle('is-greek',data.dir==='ltr');

      const frag=document.createDocumentFragment();
      currentWords.forEach((word,idx)=>{
        const btn=document.createElement('button');
        btn.type='button';
        btn.className='original-word-card';
        btn.setAttribute('aria-pressed','false');
        btn.innerHTML=
          `<span class="original-word-script ${data.dir==='rtl'?'is-hebrew':'is-greek'}" dir="${data.dir}">${escapeHtml(word.text)}</span>`+
          (word.translit?`<span class="original-word-translit">${escapeHtml(word.translit)}</span>`:'')+
          (word.gloss?`<span class="original-word-gloss">${escapeHtml(word.gloss)}</span>`:'');
        btn.addEventListener('click',()=>renderDetail(idx));
        frag.append(btn);
      });
      wordsEl.append(frag);
      syncViewModeUI();
      hintEl.hidden=false;
    }catch(err){
      if(req!==loadSerial)return;
      statusEl.innerHTML=`<span>${escapeHtml(err?.message||'Não foi possível carregar o texto original.')}</span> <button type="button" class="original-retry">Tentar novamente</button>`;
      statusEl.querySelector('.original-retry')?.addEventListener('click',()=>renderVerse(activeVerseNumber));
    }
  }

  function renderVerseTabs(numbers){
    const tabsEl=q('[data-original-verse-tabs]');
    if(numbers.length<=1){tabsEl.hidden=true;tabsEl.replaceChildren();return}
    tabsEl.replaceChildren(...numbers.map(n=>{
      const btn=document.createElement('button');
      btn.type='button';
      btn.className='original-verse-tab';
      btn.dataset.verse=String(n);
      btn.setAttribute('role','tab');
      btn.setAttribute('aria-selected','false');
      btn.textContent=`v. ${n}`;
      btn.onclick=()=>renderVerse(n);
      return btn;
    }));
    tabsEl.hidden=false;
  }

  function openOriginal(snapshot,root){
    if(!snapshot?.verses?.length){report('Selecione um ou mais versículos para ver o original.');return}
    activeSnapshot=snapshot;
    const numbers=[...new Set((snapshot.onlyVerseNumbers?.length?snapshot.onlyVerseNumbers:snapshot.verses.map(v=>Number(v.number))))].sort((a,b)=>a-b);
    renderVerseTabs(numbers);
    originalPane=window.openOriginalPane?.(panel,root?.closest?.('.dock-pane'))||null;
    if(!originalPane){report('Não foi possível abrir o painel de texto original.');return}
    renderVerse(numbers[0]);
  }
  window.renderOriginalSearchWord=(host,word,{version='',bookFilter='all',onNavigate=null}={})=>{
    if(!host)return;
    if(!word?.strongs){host.hidden=true;host.replaceChildren();return}
    const isRtl=word.dir==='rtl';
    const strongBadge=word.strongs?`<span class="original-strong-badge">${escapeHtml(word.strongs)}</span>`:'';
    const langLabel=isRtl?'Hebraico':'Grego';
    const langChip=`<span class="original-lang-chip">${escapeHtml(langLabel)}</span>`;
    const defHtml=word.definition?`<p class="original-detail-def">${escapeHtml(word.definition)}</p>`:'';
    host.innerHTML=
      `<div class="original-detail-head">`+
        `<div class="original-detail-word-row">`+
          `<span class="original-detail-script ${isRtl?'is-hebrew':'is-greek'}" dir="${isRtl?'rtl':'ltr'}">${escapeHtml(word.lemma||word.text||'')}</span>`+
          (word.translit?`<span class="original-detail-translit">${escapeHtml(word.translit)}</span>`:'')+
        `</div>`+
        `<div class="original-detail-badges">${strongBadge}${langChip}</div>`+
      `</div>`+
      defHtml+
      `<div class="original-occurrences" data-original-occurrences hidden></div>`;
    host.hidden=false;
    const occHost=host.querySelector('[data-original-occurrences]');
    const req=(host._origOccSerial=(host._origOccSerial||0)+1);
    const localState={
      code:word.strongs,
      word,
      data:null,
      bookFilter:bookFilter||'all',
      shownCount:OCC_PAGE_SIZE,
      chartMode:'books',
      renderingFilter:'all',
      ringStats:null,
      ringLoading:false,
      textCache:new Map()
    };
    const customCtx={
      req,
      state:localState,
      isFresh:()=>host._origOccSerial===req,
      versionOverride:version||null,
      onNavigate,
      markCurrent:false
    };
    loadWordOccurrences(word,occHost,customCtx);
  };
  window.isOriginalPanelOpen=isPaneOpen;
  window.openOriginalForSelection=snapshot=>openOriginal(snapshot,document.querySelector('#stage-bible-pane'));
  window.syncOriginalForVerseClick=(bookId,chapter,numbers)=>{
    if(!isPaneOpen()||!numbers?.length)return;
    const sorted=[...new Set(numbers.map(Number).filter(Number.isFinite))].sort((a,b)=>a-b);
    if(!sorted.length)return;
    const bookName=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===bookId)?.name||bookId;
    const verses=sorted.map(n=>{
      const found=activeVerses.find(item=>Number(item.number)===n);
      return found?{number:n,text:String(found.text||'')}:null;
    }).filter(Boolean);
    if(!verses.length)return;
    const contiguous=sorted.every((n,i)=>i===0||n===sorted[i-1]+1);
    const reference=contiguous?readableReference(bookName,chapter,sorted[0],sorted.at(-1),chapter):`${bookShortName({name:bookName})} ${chapter}:${sorted.join(', ')}`;
    openOriginal({version:translationSelect.value,book:bookId,chapter:Number(chapter),range:null,verses,onlyVerseNumbers:sorted,reference},document.querySelector('#stage-bible-pane'));
  };
}
createOriginalPanel();

function displayBookName(name){return String(name||'').replace(/^(\d+)\s*[\u00ba\u00aa\u00b0]\s*/u,'$1 ')}
async function loadBooks(){
  offlineBibles=offlineBibles.length?offlineBibles:await readOfflineBibles();
  if(!offlineBibles.length){apiBooks=[];bookSelect.replaceChildren();renderPassagePicker();if(localStorage.getItem('teleios-hide-no-bibles-prompt-v1')==='1'){passageRoot.replaceChildren();return}passageRoot.innerHTML='<section class="reader-no-bibles"><h2>Nenhuma vers\u00e3o instalada</h2><p>Escolha vers\u00f5es do reposit\u00f3rio para ler offline ou continue sem texto b\u00edblico.</p><div class="reader-no-bibles-actions"><button type="button" data-reader-choose-bibles>Escolher vers\u00f5es</button><button type="button" data-reader-continue>Continuar sem texto</button></div><label><input type="checkbox" data-reader-hide-no-bibles> N\u00e3o me avisar novamente</label></section>';passageRoot.querySelector('[data-reader-choose-bibles]').onclick=()=>showBibleRepositoryPicker();passageRoot.querySelector('[data-reader-continue]').onclick=()=>{if(passageRoot.querySelector('[data-reader-hide-no-bibles]').checked)localStorage.setItem('teleios-hide-no-bibles-prompt-v1','1');passageRoot.replaceChildren()};return}
  const source=offlineBibles[0],byName=new Map(source.books.map(book=>[normalizeRef(book.name),book]));
  apiBooks=bibleReferenceBooks.map(ref=>{const local=byName.get(normalizeRef(ref.name))||source.books.find(book=>book.id===normalizeRef(ref.id)||normalizeRef(book.id)===normalizeRef(ref.id));return {id:ref.id,name:ref.name,abbrev:{pt:ref.id.toLowerCase()},chapters:local?.chapters.length||ref.chapters}});
  passageTabs=passageTabs.filter(tab=>isOriginalVersion(tab.version)||offlineBibles.some(bible=>bible.id===offlineVersionId(tab.version))).map(tab=>{const book=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===tab.book);return book?{...tab,label:`${book.name} ${tab.chapter}`}:tab});
  bookSelect.replaceChildren(...apiBooks.map(book=>new Option(book.name,book.abbrev.pt)));renderPassagePicker();renderReferenceOptions();
  let savedActiveId='';if(standaloneBibleWorkspace){try{savedActiveId=localStorage.getItem(standaloneActivePassageIdKey)||''}catch{}}
  const initial=passageTabs.find(tab=>tab.id===savedActiveId)||passageTabs[0];if(initial){const targetVersion=!standaloneBibleWorkspace&&[...translationSelect.options].some(option=>option.value===initial.version)?initial.version:resolvePreferredBibleVersion(initial.version);if(targetVersion&&[...translationSelect.options].some(option=>option.value===targetVersion))translationSelect.value=targetVersion;bookSelect.value=initial.book;chapterInput.value=initial.chapter;currentPassageId=initial.id}else{const john=findApiBook('Jo')||apiBooks[0];if(john)bookSelect.value=john.abbrev.pt;const preferred=resolvePreferredBibleVersion(translationSelect.value||translationSelect.options[0]?.value);if(preferred&&[...translationSelect.options].some(option=>option.value===preferred))translationSelect.value=preferred;const version=translationSelect.value||translationSelect.options[0]?.value,book=bookSelect.value,chapter=Number(chapterInput.value)||1;if(!version){passageRoot.replaceChildren();return}const id=passageId(version,book,chapter),row=apiBooks.find(item=>item.abbrev.pt===book);passageTabs.push({id,book,chapter,version,label:`${row?.name||book} ${chapter}`});currentPassageId=id}
  renderPassageTabs();await loadPassage(true)
}

function strictRef(value){return String(value||'').toLocaleLowerCase('pt-BR').replace(/[\s.,'\u2019-]/g,'')}
function findApiBook(query){const strict=strictRef(query),loose=normalizeRef(query),exact=bibleReferenceBooks.find(row=>[row.id,row.name,...row.altNames].some(alias=>strictRef(alias)===strict));const books=apiBooks.map(book=>({book,canonical:bibleReferenceBooks.find(row=>normalizeRef(row.name)===normalizeRef(book.name))}));const values=entry=>[entry.book.name,entry.book.abbrev?.pt,typeof entry.book.abbrev==='string'?entry.book.abbrev:'',entry.canonical?.id,...(entry.canonical?.altNames||[])].filter(Boolean);let match=books.find(entry=>values(entry).some(value=>strictRef(value)===strict));if(!match&&exact)match=books.find(entry=>normalizeRef(entry.book.name)===normalizeRef(exact.name));if(!match)match=books.find(entry=>values(entry).some(value=>normalizeRef(value)===loose));if(!match)match=books.find(entry=>normalizeRef(entry.book.name).startsWith(loose));return match?.book||null}
function parseReference(raw){const query=String(raw||'').trim();const match=query.match(/^([1-3]\s*)?([\p{L}][\p{L}\s.'\-\u2019]*?)\s*(\d+)(?:\s*[:. ]\s*(\d+)(?:\s*-\s*(?:(\d+)\s*[:.]\s*)?(\d+))?)?$/iu);if(!match)return null;const bookName=`${match[1]||''}${match[2]}`.trim(),book=findApiBook(bookName),chapter=Number(match[3]);if(!book||chapter<1||chapter>(book.chapters||150)||match[4]&&Number(match[4])<1||match[6]&&Number(match[6])<1)return null;return {book,chapter,start:match[4]?Number(match[4]):null,endChapter:match[6]?Number(match[5]):chapter,end:match[6]?Number(match[6]):(match[5]?Number(match[5]):(match[4]?Number(match[4]):null))}}
function bookShortName(book){const row=bibleReferenceBooks.find(entry=>normalizeRef(entry.name)===normalizeRef(book?.name));return row?.id||book?.abbrev?.pt||book?.abbrev||book?.name||''}
function notebookAnnotatedChaptersByBook(notebookName){
  const map=new Map(),target=String(notebookName||'').trim().toLocaleLowerCase('pt-BR');
  if(!target)return map;
  for(const entry of studyNotebookLibraryEntries()){
    if(String(entry.name||'').trim().toLocaleLowerCase('pt-BR')!==target)continue;
    if(!(entry.chapterNote||entry.noteCount>0||entry.markCount>0))continue;
    const meta=bibleReferenceBooks.find(book=>normalizeRef(book.id)===normalizeRef(entry.bookId)||normalizeRef(book.name)===normalizeRef(entry.book));
    const bookKey=meta?.id||entry.bookId;
    if(!bookKey)continue;
    let chapters=map.get(bookKey);
    if(!chapters){chapters=new Set();map.set(bookKey,chapters)}
    chapters.add(Number(entry.chapter));
  }
  return map;
}
function renderPassagePicker(){const booksRoot=$('passage-picker-books'),chaptersRoot=$('passage-picker-chapters'),search=$('passage-picker-search');if(!booksRoot)return;booksRoot.replaceChildren();chaptersRoot.replaceChildren();delete chaptersRoot.dataset.category;$('picker-breadcrumb').textContent='Todos os livros';const notebookMap=passagePickerTarget==='notebook'&&passagePickerNotebookName?notebookAnnotatedChaptersByBook(passagePickerNotebookName):null;const grid=document.createElement('div');grid.className='picker-book-grid';for(const entry of bibleReferenceBooks){const button=document.createElement('button');button.type='button';button.className='picker-book';button.dataset.category=entry.cat;button.dataset.bookName=entry.name;button.dataset.bookId=entry.id;button.dataset.aliases=(entry.altNames||[]).join(' ');const annotated=notebookMap?.get(entry.id);if(annotated&&annotated.size>=entry.chapters){button.classList.add('is-notebook-complete');button.title='Todos os capítulos deste livro já possuem notas ou realces neste caderno.'}else if(annotated?.size){button.dataset.notebookAnnotatedCount=String(annotated.size);button.title=`${annotated.size} de ${entry.chapters} capítulos já possuem notas ou realces neste caderno.`}button.innerHTML=`<span>${escapeHtml(entry.id)}</span><span>${escapeHtml(entry.name)}</span>`;button.onclick=()=>showPickerChapters(entry);grid.append(button)}booksRoot.append(grid);search.oninput=()=>{const parsed=parseReference(search.value),wanted=parsed&&bibleReferenceBooks.find(row=>normalizeRef(row.name)===normalizeRef(parsed.book.name)),q=normalizeRef(search.value);for(const button of grid.querySelectorAll('.picker-book'))button.hidden=wanted?button.dataset.bookId!==wanted.id:!!q&&!normalizeRef(button.dataset.bookName+button.dataset.bookId+button.dataset.aliases).includes(q)}}
let passagePickerTarget='bible',parallelPassagePicker=null,passagePickerNotebookName='';
function showDiagramRangePicker(entry,chapter){const root=$('passage-picker-chapters'),chapters=Array.from({length:entry.chapters},(_,index)=>index+1),chapterOptions=selected=>chapters.map(value=>`<option value="${value}" ${value===selected?'selected':''}>${value}</option>`).join('');$('picker-breadcrumb').innerHTML=`<button id="picker-back" type="button">&larr; Capítulos</button><span>${escapeHtml(entry.name)} · intervalo de versículos</span>`;$('picker-back').onclick=()=>showPickerChapters(entry);root.classList.add('picker-range-step');delete root.dataset.category;root.innerHTML=`<form class="diagram-picker-range"><div class="diagram-picker-range-fields"><label>Capítulo inicial<select name="startChapter">${chapterOptions(chapter)}</select></label><label>Versículo inicial<input name="startVerse" type="number" min="1" step="1" value="1" required></label><span aria-hidden="true">–</span><label>Capítulo final<select name="endChapter">${chapterOptions(chapter)}</select></label><label>Versículo final<input name="endVerse" type="number" min="1" step="1" value="1" required></label></div><div class="diagram-picker-range-actions"><button type="button" class="quiet-button" data-whole-chapter>Adicionar capítulo inteiro</button><button type="submit" class="primary">Adicionar intervalo ao diagrama</button></div></form>`;root.querySelector('[data-whole-chapter]').onclick=()=>{const reference=readableReference(entry.name,chapter);$('passage-picker-dialog').close();addBibleReferenceToDiagram(reference)};root.querySelector('form').onsubmit=event=>{event.preventDefault();const form=event.currentTarget,startChapter=Number(form.elements.startChapter.value),startVerse=Number(form.elements.startVerse.value),endChapter=Number(form.elements.endChapter.value),endVerse=Number(form.elements.endVerse.value);if(endChapter<startChapter||endChapter===startChapter&&endVerse<startVerse){report('Confira a ordem do intervalo de versículos.');return}const reference=readableReference(entry.name,startChapter,startVerse,endVerse,endChapter);$('passage-picker-dialog').close();addBibleReferenceToDiagram(reference)}}
function showPickerChapters(entry){const book=apiBooks.find(item=>normalizeRef(item.name)===normalizeRef(entry.name));if(!book)return report('Livro não disponível na API.');const annotated=passagePickerTarget==='notebook'&&passagePickerNotebookName?notebookAnnotatedChaptersByBook(passagePickerNotebookName).get(entry.id):null;$('picker-breadcrumb').innerHTML=`<button id="picker-back" type="button">&larr; Todos os livros</button><span>${escapeHtml(entry.name)} &middot; selecione o capítulo</span>`;$('picker-back').onclick=()=>{$('passage-picker-books').hidden=false;$('passage-picker-chapters').hidden=true;delete $('passage-picker-chapters').dataset.category;$('picker-breadcrumb').textContent='Todos os livros'};$('passage-picker-books').hidden=true;const root=$('passage-picker-chapters');root.hidden=false;root.classList.remove('picker-range-step');if(entry.cat)root.dataset.category=entry.cat;else delete root.dataset.category;root.replaceChildren();for(let chapter=1;chapter<=entry.chapters;chapter++){const button=document.createElement('button');button.type='button';button.textContent=chapter;if(annotated?.has(chapter)){button.classList.add('is-notebook-annotated');button.title='Este capítulo já possui notas ou realces neste caderno.'}button.onclick=()=>{const version=$('picker-translation').value;if(passagePickerTarget==='diagram'){showDiagramRangePicker(entry,chapter);return}if(passagePickerTarget==='parallel'){const context=parallelPassagePicker;$('passage-picker-dialog').close();parallelPassagePicker=null;context?.openReference(`${entry.id} ${chapter}`,version);return}if(passagePickerTarget==='notebook'){openNotebookChapter(entry.id,chapter,version,passagePickerNotebookName);return}$('reference-input').value=`${entry.id} ${chapter}`;$('passage-picker-dialog').close();openPassageReference($('reference-input').value)};root.append(button)}}
function showPassagePicker(target='bible'){passagePickerTarget=target;const dialog=$('passage-picker-dialog');dialog.classList.toggle('diagram-passage-picker',target==='diagram');const title=$('passage-picker-title');if(title)title.textContent=target==='diagram'?'Adicionar passagem ao diagrama':target==='notebook'?`Novo capítulo · ${passagePickerNotebookName}`:'Selecionar passagem';const description=dialog.querySelector('header p');if(description)description.textContent=target==='diagram'?'Busque uma referência completa ou escolha livro, capítulo e intervalo de versículos.':target==='notebook'?'Escolha uma referência bíblica para abrir no caderno selecionado.':'Busque pelo nome ou abreviação, ou escolha um livro e capítulo.';const picker=$('picker-translation');if(picker){picker.replaceChildren(...[...translationSelect.options].map(option=>option.cloneNode(true)));picker.value=target==='parallel'?parallelPassagePicker?.version||translationSelect.value:translationSelect.value;}$('passage-picker-books').hidden=false;$('passage-picker-chapters').hidden=true;$('passage-picker-chapters').classList.remove('picker-range-step');delete $('passage-picker-chapters').dataset.category;$('passage-picker-search').value='';renderPassagePicker();dialog.showModal();const mobile=window.matchMedia('(max-width: 700px), (pointer: coarse)').matches;const focusTarget=mobile?$('close-passage-picker'):$('passage-picker-search');requestAnimationFrame(()=>focusTarget?.focus({preventScroll:true}))}
function renderReferenceOptions(){const list=$('bible-reference-options');list.replaceChildren();for(const entry of bibleReferenceBooks){const option=document.createElement('option');option.value=`${entry.id} 1`;option.label=entry.name;list.append(option)}}
function readableReference(book,chapter,start,end,endChapter=chapter){const title=`${book} ${chapter}`;if(!start)return title;if(endChapter!==chapter)return `${title}:${start}-${endChapter}:${end}`;if(start===end)return `${title}:${start}`;return `${title}:${start}-${end}`;}
const passageTabsRoot=$('passage-tabs'),sermonPassageStateKey='canvas-biblico-passages-v1',standalonePassageStateKey='canvas-biblico-reader-passages-v1',standaloneActivePassageIdKey='canvas-biblico-reader-active-passage-v1';let passageStateKey=sermonPassageStateKey,passageTabs=[],standaloneBibleWorkspace=false;try{const storedPassageTabs=JSON.parse(localStorage.getItem(passageStateKey)||'[]');if(Array.isArray(storedPassageTabs))passageTabs=storedPassageTabs}catch{}let currentPassageId='';let passageCache={};renderSermonLibrary();try{passageCache=JSON.parse(localStorage.getItem('canvas-biblico-scripture-notes-v1')||'{}');let _deduped=false;for(const data of Object.values(passageCache)){if(data?.notes&&typeof data.notes==='object')if(deduplicateLinkedNotes(data.notes))_deduped=true}if(_deduped)localStorage.setItem('canvas-biblico-scripture-notes-v1',JSON.stringify(passageCache))}catch{}
function passageId(version,book,chapter){return `${version}:${book}:${chapter}`}
function copyStudyNotebookContent(content){return {breaks:Array.isArray(content.breaks)?[...content.breaks]:[],marks:content.marks&&typeof content.marks==='object'?JSON.parse(JSON.stringify(content.marks)): {},notes:content.notes&&typeof content.notes==='object'?JSON.parse(JSON.stringify(content.notes)): {},chapterNote:typeof content.chapterNote==='string'?content.chapterNote:''}}
function studyNotebookContent(data){return copyStudyNotebookContent(data)}
function hasStudyNotebookContent(content){return hasNotebookNoteText(content?.chapterNote)||countNotebookNotes(content?.notes)>0||countNotebookMarks(content?.marks)>0||countNotebookBreaks(content?.breaks)>0}
function applyStudyNotebookContent(data,content){Object.assign(data,copyStudyNotebookContent(content));data.selected=[]}
function ensureStudyNotebooks(data){
  if(!Array.isArray(data.studyNotebooks)||!data.studyNotebooks.length){
    const profile={id:'study-default',name:'Caderno principal',content:studyNotebookContent(data)};
    data.studyNotebooks=[profile];data.activeStudyNotebookId=profile.id;
    return data.studyNotebooks;
  }
  data.studyNotebooks=data.studyNotebooks.filter(profile=>profile&&typeof profile.id==='string'&&typeof profile.name==='string');
  if(!data.studyNotebooks.length)return ensureStudyNotebooks(data);
  let active=data.studyNotebooks.find(profile=>profile.id===data.activeStudyNotebookId);
  if(!active){active=data.studyNotebooks[0];data.activeStudyNotebookId=active.id;applyStudyNotebookContent(data,active.content||studyNotebookContent(data))}
  else if(!active.content)active.content=studyNotebookContent(data);
  return data.studyNotebooks;
}
function syncStudyNotebookContent(data){
  if(!Array.isArray(data?.studyNotebooks))return;
  const active=data.studyNotebooks.find(profile=>profile.id===data.activeStudyNotebookId);
  if(active)active.content=studyNotebookContent(data);
}
function switchStudyNotebook(data,profileId){
  const profiles=ensureStudyNotebooks(data),active=profiles.find(profile=>profile.id===data.activeStudyNotebookId),target=profiles.find(profile=>profile.id===profileId);
  if(!target||target===active)return false;
  if(active)active.content=studyNotebookContent(data);
  data.activeStudyNotebookId=target.id;applyStudyNotebookContent(data,target.content||{});
  return true;
}
function transferStudyNotebookContent(data,targetId){
  const profiles=ensureStudyNotebooks(data),source=profiles.find(profile=>profile.id===data.activeStudyNotebookId),target=profiles.find(profile=>profile.id===targetId);
  if(!source||!target||source===target)return {ok:false,message:'Escolha outro caderno de destino.'};
  syncStudyNotebookContent(data);
  const moved=copyStudyNotebookContent(source.content||{}),destination=copyStudyNotebookContent(target.content||{});
  const hasContent=hasNotebookNoteText(moved.chapterNote)||countNotebookNotes(moved.notes)>0||countNotebookMarks(moved.marks)>0||countNotebookBreaks(moved.breaks)>0;
  if(!hasContent)return {ok:false,message:'O caderno atual não tem anotações ou realces para mover.'};
  const merge=(left,right)=>[...new Map([...left,...right].map(item=>[JSON.stringify(item),item])).values()],toSegments=value=>Array.isArray(value)?value:Array.isArray(value?.segments)?value.segments:value&&typeof value==='object'&&Object.keys(value).some(key=>['color','backgroundColor','fontColor','underline','bold','italic','strike','borderColor'].includes(key))?[value]:[];
  destination.breaks=[...new Set([...destination.breaks,...moved.breaks].map(Number).filter(value=>Number.isInteger(value)&&value>0))];
  for(const [verse,segments] of Object.entries(moved.marks))destination.marks[verse]=merge(toSegments(destination.marks[verse]),toSegments(segments));
  for(const [verse,notes] of Object.entries(moved.notes)){const incoming=Array.isArray(notes)?notes:typeof notes==='string'?[{text:notes}]:notes&&typeof notes==='object'?[notes]:[];const existing=destination.notes[verse],current=Array.isArray(existing)?existing:typeof existing==='string'?[{text:existing}]:existing&&typeof existing==='object'?[existing]:[];destination.notes[verse]=merge(current,incoming)}
  const targetNote=destination.chapterNote.trim(),sourceNote=moved.chapterNote.trim();destination.chapterNote=targetNote&&sourceNote&&targetNote!==sourceNote?`${targetNote}\n\n${sourceNote}`:targetNote||sourceNote;
  target.content=destination;source.content={breaks:[],marks:{},notes:{},chapterNote:''};data.activeStudyNotebookId=target.id;applyStudyNotebookContent(data,destination);
  return {ok:true,message:`Anotações e realces movidos para ${target.name}.`};
}
function createStudyNotebook(data,name){
  const cleanName=String(name||'').trim();
  if(!cleanName)return {ok:false,message:'Informe um nome para o caderno.'};
  const profiles=ensureStudyNotebooks(data);
  if(profiles.some(profile=>profile.name.trim().toLocaleLowerCase('pt-BR')===cleanName.toLocaleLowerCase('pt-BR')))return {ok:false,message:'Já existe um caderno com esse nome neste capítulo.'};
  const profile={id:`study-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`,name:cleanName,content:{breaks:[],marks:{},notes:{},chapterNote:''}};
  syncStudyNotebookContent(data);profiles.push(profile);data.activeStudyNotebookId=profile.id;applyStudyNotebookContent(data,profile.content);
  return {ok:true,profile};
}
function renameStudyNotebook(data,name){
  const cleanName=String(name||'').trim(),profiles=ensureStudyNotebooks(data),active=profiles.find(profile=>profile.id===data.activeStudyNotebookId);
  if(!cleanName)return {ok:false,message:'Informe um nome para o caderno.'};
  if(profiles.some(profile=>profile!==active&&profile.name.trim().toLocaleLowerCase('pt-BR')===cleanName.toLocaleLowerCase('pt-BR')))return {ok:false,message:'Já existe um caderno com esse nome neste capítulo.'};
  if(!active)return {ok:false,message:'Não foi possível localizar o caderno atual.'};
  active.name=cleanName;
  return {ok:true,profile:active};
}
function removeStudyNotebook(data){
  const profiles=ensureStudyNotebooks(data),index=profiles.findIndex(profile=>profile.id===data.activeStudyNotebookId);
  if(index<0)return {ok:false,message:'Não foi possível localizar o caderno atual.'};
  syncStudyNotebookContent(data);
  const [removed]=profiles.splice(index,1);
  if(!profiles.length){
    const replacement={id:'study-default',name:'Caderno principal',content:{breaks:[],marks:{},notes:{},chapterNote:''}};
    profiles.push(replacement);data.activeStudyNotebookId=replacement.id;applyStudyNotebookContent(data,replacement.content);
    return {ok:true,message:`Caderno "${removed.name}" removido. Um novo caderno principal foi criado.`};
  }
  if(removed.id===data.activeStudyNotebookId){
    const next=profiles[Math.min(index,profiles.length-1)];
    data.activeStudyNotebookId=next.id;
    applyStudyNotebookContent(data,next.content||{});
  }
  return {ok:true,message:`Caderno "${removed.name}" removido.`};
}
function persistPassageData(){for(const data of Object.values(passageCache))syncStudyNotebookContent(data);try{localStorage.setItem(passageStateKey,JSON.stringify(passageTabs));if(standaloneBibleWorkspace){if(currentPassageId)localStorage.setItem(standaloneActivePassageIdKey,currentPassageId);else localStorage.removeItem(standaloneActivePassageIdKey)}localStorage.setItem('canvas-biblico-scripture-notes-v1',JSON.stringify(passageCache))}catch{}}
function currentPassageData(){const id=passageId(translationSelect.value,bookSelect.value,Number(chapterInput.value));currentPassageId=id;const data=passageCache[id]||(passageCache[id]={breaks:[],marks:{},notes:{},selected:[],chapterNote:''});if(typeof data.chapterNote!=='string')data.chapterNote='';return data}
function paragraphStarts(book,chapter,rows){const custom=new Set(currentPassageData().breaks||[]);if(book==='jo'&&chapter===1)return new Set([1,3,6,9,14,19,29,35,43,...custom]);if(book==='mt'&&chapter===1)return new Set([1,18,...custom]);return new Set([...(rows.length?[rows[0].number]:[]),...rows.filter(v=>(v.number-1)%5===0).map(v=>v.number),...custom])}
function renderParallelBible(root){
  renderParallelPassage(root,passageTabs.find(tab=>tab.id===currentPassageId)||passageTabs[0]);
}
const passageTabDragType='application/x-canvas-biblico-passage';
function reorderPassageTabArray(tabs,draggedId,targetId,after){
  const sourceIndex=tabs.findIndex(item=>item.id===draggedId);if(sourceIndex<0)return false;
  const [moved]=tabs.splice(sourceIndex,1),targetIndex=targetId?tabs.findIndex(item=>item.id===targetId):-1;
  tabs.splice(targetIndex<0?tabs.length:targetIndex+(after?1:0),0,moved);return true;
}
function bindPassageTabDragAndDrop(root,tabsRoot,adapter){
  if(root._passageTabDragBound)return;
  root._passageTabDragBound=true;
  const panelId=()=>root.closest('.dock-pane')?.dataset.paneId||root.id;
  const hasPassageTransfer=event=>Array.from(event.dataTransfer?.types||[]).includes(passageTabDragType);
  const clearDropStyles=()=>{root.classList.remove('passage-drop-target');tabsRoot.querySelectorAll('.passage-tab-drop-target').forEach(tab=>tab.classList.remove('passage-tab-drop-target'))};
  root._passageTransfer={panelId,accept:adapter.accept,remove:adapter.remove};
  function handleDrop(event){
    if(!hasPassageTransfer(event))return;
    event.preventDefault();event.stopPropagation();clearDropStyles();
    let payload;try{payload=JSON.parse(event.dataTransfer.getData(passageTabDragType))}catch{adapter.setStatus('Não foi possível mover a passagem para este painel.');return}
    if(payload?.type!=='canvas-biblico-passage'||!payload.passage?.id)return;
    const target=event.target instanceof Element?event.target.closest('.passage-tab'):null,targetTab=target&&tabsRoot.contains(target)?target:null,targetId=targetTab?.dataset.passageId||'',after=!!targetTab&&event.clientX>targetTab.getBoundingClientRect().left+targetTab.getBoundingClientRect().width/2;
    if(payload.sourcePanel===panelId()){if(payload.passage.id!==targetId)adapter.reorder(payload.passage.id,targetId,after);return}
    const source=[...document.querySelectorAll('.stage-bible-pane')].find(reader=>reader._passageTransfer?.panelId()===payload.sourcePanel);
    if(!source?._passageTransfer){adapter.setStatus('Não foi possível localizar o painel de origem.');return}
    const tabs=adapter.getTabs(),targetIndex=targetId?Math.max(0,tabs.findIndex(item=>item.id===targetId)+(after?1:0)):tabs.length;
    if(!adapter.accept(payload,targetIndex)){adapter.setStatus('Não foi possível mover a passagem para este painel.');return}
    source._passageTransfer.remove(payload.passage.id);
  }
  tabsRoot.addEventListener('dragstart',event=>{
    const tab=event.target instanceof Element?event.target.closest('.passage-tab'):null,item=adapter.getTabs().find(value=>value.id===tab?.dataset.passageId);
    if(!item)return;
    event.dataTransfer.setData(passageTabDragType,JSON.stringify({type:'canvas-biblico-passage',sourcePanel:panelId(),passage:item,data:adapter.getData(item)}));
    event.dataTransfer.effectAllowed='move';tab.classList.add('is-dragging');
  });
  tabsRoot.addEventListener('dragend',event=>{
    (event.target instanceof Element?event.target.closest('.passage-tab'):null)?.classList.remove('is-dragging');clearDropStyles();
  });
  tabsRoot.addEventListener('dragover',event=>{
    if(!hasPassageTransfer(event))return;
    event.preventDefault();event.dataTransfer.dropEffect='move';
    const target=event.target instanceof Element?event.target.closest('.passage-tab'):null;
    tabsRoot.querySelectorAll('.passage-tab-drop-target').forEach(tab=>tab.classList.remove('passage-tab-drop-target'));
    if(target&&tabsRoot.contains(target))target.classList.add('passage-tab-drop-target');
  });
  tabsRoot.addEventListener('drop',handleDrop);
  root.addEventListener('dragover',event=>{if(!hasPassageTransfer(event))return;event.preventDefault();event.dataTransfer.dropEffect='move';root.classList.add('passage-drop-target')});
  root.addEventListener('dragleave',event=>{if(!root.contains(event.relatedTarget))root.classList.remove('passage-drop-target')});
  root.addEventListener('drop',handleDrop);
}
function bindPassagePaneClose(root){
  const button=root.querySelector('.passage-panel-close');if(!button||button._passagePaneCloseBound)return;
  button._passagePaneCloseBound=true;
  button.addEventListener('click',event=>{
    event.preventDefault();event.stopPropagation();
    const closeButton=root.closest('.dock-pane')?.querySelector('.dock-pane-close');
    if(closeButton)closeButton.click();else report('Não foi possível fechar este painel.');
  });
}
function hideStudyNotebookSidebar(body){
  const sidebar=[...body.children].find(child=>child.classList.contains('study-notebook-sidebar'));
  if(sidebar){sidebar.hidden=true;sidebar._studyNotebookContext?.trigger?.setAttribute('aria-expanded','false')}
}
function closeReaderFootnotePopovers(reader){
  reader?.querySelectorAll('.inline-footnote-ref').forEach(button=>{clearTimeout(button._popoverOpenTimer);delete button._popoverOpenTimer});
  document.querySelectorAll('.inline-footnote-popover').forEach(pop=>{const anchor=pop._popoverAnchor||pop.closest('.footnote-anchor');if(anchor&&reader?.contains(anchor))clearPopoverPosition(pop)});
}
function updateAnnotationTabBadges(sidebar){
  if(!sidebar)return;
  const context=sidebar._chapterNoteContext,data=context?.getVerseData?.(),chapterCount=hasNotebookNoteText(context?.value)?1:0;
  const verseCount=data?.verses?.reduce((count,verse)=>count+verseNotes(data.notes?.[String(verse.number)],String(verse.text).length).filter(note=>note.text).length,0)||0;
  for(const [tabName,count,label] of [['chapter',chapterCount,'notas do capítulo'],['verses',verseCount,'notas de versículo']]){
    const tab=sidebar.querySelector(`.chapter-annotation-tab[data-tab="${tabName}"]`);if(!tab)continue;
    let badge=tab.querySelector('.chapter-annotation-tab-count');
    if(!count){badge?.remove();tab.removeAttribute('aria-label');continue}
    if(!badge){badge=document.createElement('span');badge.className='chapter-annotation-tab-count';badge.setAttribute('aria-hidden','true');tab.append(badge)}
    badge.textContent=String(count);tab.setAttribute('aria-label',`${tab.textContent.replace(badge.textContent,'').trim()}: ${count} ${label}`);
  }
}
function getChapterNoteEditor(sidebar){
  return sidebar?.querySelector('[data-chapter-note-editor]')||sidebar?.querySelector('[data-panel="chapter"] textarea')||null;
}
function chapterNotePlainText(editor){
  if(!editor)return '';
  if('value' in editor)return String(editor.value||'');
  if(!editor.textContent&&!editor.querySelector('br'))return '';
  return String(editor.innerText||'').replace(/\r/g,'').replace(/\u200b/g,'');
}
function getChapterNoteRefContext(sidebar){
  const data=sidebar?._chapterNoteContext?.getVerseData?.();
  return {bookName:data?.bookName||'',chapter:Number(data?.chapter)||1};
}
function syncChapterNoteEditor(sidebar,value,force=false){
  const editor=getChapterNoteEditor(sidebar);
  if(!editor)return;
  const text=String(value||'');
  if('value' in editor){editor.value=text;return}
  if(!force&&document.activeElement===editor&&chapterNotePlainText(editor)===text)return;
  const ctx=getChapterNoteRefContext(sidebar);
  renderLinkedNoteText(editor,text,ctx.bookName,ctx.chapter);
}
function refreshOpenChapterAnnotationSidebar(reader,context){
  const body=reader.closest('.dock-pane-body'),sidebar=body&&[...body.children].find(child=>child.classList.contains('chapter-annotation-sidebar'));
  if(!sidebar||sidebar.hidden)return;
  const previous=sidebar._chapterNoteContext;
  if(previous?.trigger&&previous.trigger!==context.trigger)previous.trigger.setAttribute('aria-expanded','false');
  sidebar.dataset.noteKey=context.noteKey;sidebar._chapterNoteContext=context;sidebar._savedNoteValue=context.value||'';
  sidebar.querySelector('header span').textContent=context.title;syncChapterNoteEditor(sidebar,context.value||'',previous?.noteKey!==context.noteKey);sidebar.querySelector('.chapter-note-status').textContent='';
  updateAnnotationTabBadges(sidebar);
  const activeTab=sidebar.querySelector('.chapter-annotation-tab.is-active');if(activeTab?.dataset.tab==='verses')renderVerseAnnotationsTab(sidebar);
  context.trigger?.setAttribute('aria-expanded','true');
}
function refreshOpenStudyNotebookSidebar(reader,context){
  const body=reader.closest('.dock-pane-body'),sidebar=body&&[...body.children].find(child=>child.classList.contains('study-notebook-sidebar'));
  if(!sidebar||sidebar.hidden)return;
  const previous=sidebar._studyNotebookContext;
  if(previous?.trigger&&previous.trigger!==context.trigger)previous.trigger.setAttribute('aria-expanded','false');
  sidebar.dataset.notebookKey=context.notebookKey;sidebar._studyNotebookContext=context;
  renderStudyNotebookSidebar(sidebar,context);
  context.trigger?.setAttribute('aria-expanded','true');
}
function noteItemKey(verseNumber,noteIndex,linkedId){return linkedId||`${verseNumber}:${noteIndex}`}
function refreshOpenVerseAnnotations(passageRoot){
  const body=passageRoot?.closest('.dock-pane-body'),sidebar=body&&[...body.children].find(child=>child.classList.contains('chapter-annotation-sidebar'));
  if(sidebar&&!sidebar.hidden&&sidebar.querySelector('.chapter-annotation-tab.is-active')?.dataset.tab==='verses')renderVerseAnnotationsTab(sidebar);
}
function openVersesTabAndHighlight(sidebar,noteKey){
  if(!sidebar||sidebar.hidden)return;
  // Switch to verses tab
  const versesTab=sidebar.querySelector('.chapter-annotation-tab[data-tab="verses"]');
  if(versesTab&&!versesTab.classList.contains('is-active')){
    sidebar.querySelectorAll('.chapter-annotation-tab').forEach(t=>{t.classList.toggle('is-active',t===versesTab);t.setAttribute('aria-selected',String(t===versesTab))});
    sidebar.querySelectorAll('.chapter-annotation-panel').forEach(panel=>{panel.hidden=panel.dataset.panel!=='verses'});
    renderVerseAnnotationsTab(sidebar,noteKey);
  }else{
    // Already on verses tab — just highlight
    highlightVerseAnnotationItem(sidebar,noteKey);
  }
}
function forceOpenChapterAnnotationTab(reader,openNote){
  openNote();
  const body=reader?.closest('.dock-pane-body');
  let sidebar=body&&[...body.children].find(child=>child.classList.contains('chapter-annotation-sidebar'));
  if(sidebar?.hidden){openNote();sidebar=body&&[...body.children].find(child=>child.classList.contains('chapter-annotation-sidebar'))}
  const chapterTab=sidebar?.querySelector('.chapter-annotation-tab[data-tab="chapter"]');
  if(chapterTab&&!chapterTab.classList.contains('is-active'))chapterTab.click();
}
function highlightVerseAnnotationItem(sidebar,noteKey){
  if(!sidebar)return;
  sidebar.querySelectorAll('.verse-annotation-item').forEach(el=>{
    el.classList.toggle('is-highlighted',el.dataset.noteKey===noteKey);
  });
  const target=sidebar.querySelector(`.verse-annotation-item[data-note-key="${CSS.escape(noteKey)}"]`);
  if(target)target.scrollIntoView({block:'nearest',behavior:'smooth'});
}
function highlightNoteRefInText(passageRoot,noteKey){
  if(!passageRoot)return;
  const refs=[...passageRoot.querySelectorAll('.inline-footnote-ref')];
  refs.forEach(btn=>{
    btn.classList.toggle('is-highlighted',btn.dataset.noteKey===noteKey);
  });
  refs.find(btn=>btn.dataset.noteKey===noteKey)?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'});
}
function beginVerseNoteReferenceEdit(sidebar,group,excerpt,mode,status){
  const root=sidebar._chapterNoteContext?.getVerseData?.()?.passageRoot||passageRoot;root?._setMultiRanges?.([]);multiSelectedRanges=[];document.getSelection()?.removeAllRanges();document.querySelectorAll('.verse-multi-selected').forEach(element=>element.classList.remove('verse-multi-selected'));
  verseNoteReferenceEdit={sidebar,group,excerpt,mode,status,root,ranges:[]};
  const finish=status.parentElement?.querySelector('.verse-annotation-reference-finish');if(finish)finish.hidden=true;
  status.textContent=mode==='replace'?'Selecione no texto bíblico o novo trecho de referência. Segure Ctrl para selecionar mais trechos e clique em “Concluir seleção”.':'Selecione no texto bíblico outro trecho para vincular à mesma nota. Segure Ctrl para adicionar vários e clique em “Concluir seleção”.';
}
function locateVerseAnnotation(notes,verses,excerpt,group){
  const verseKey=excerpt.verseKey||String(excerpt.verseNumber),verse=verses.find(item=>String(item.number)===verseKey),length=String(verse?.text||'').length,items=verseNotes(notes[verseKey],length);
  let index=items.indexOf(excerpt.note);
  if(index<0)index=items.findIndex(note=>String(note.text||'')===group.noteText&&Number(note.start||0)===excerpt.start&&Number(note.end??length)===excerpt.end&&(group.linkedId?note.linkedId===group.linkedId:!note.linkedId));
  return {verseKey,items,index,note:index>=0?items[index]:null};
}
function applyVerseNoteReferenceSelection(ranges){
  const edit=verseNoteReferenceEdit,context=edit?.sidebar?._chapterNoteContext,data=context?.getVerseData?.();
  if(!edit||!data||!ranges?.length)return;
  const {notes,verses,saveNotes}=data,source=locateVerseAnnotation(notes,verses,edit.excerpt,edit.group);
  if(!source.note){edit.status.textContent='Não foi possível localizar a nota original.';verseNoteReferenceEdit=null;return}
  const valid=mergeVerseRanges(ranges).map(range=>{const verse=verses.find(item=>Number(item.number)===range.number),length=String(verse?.text||'').length;return verse?{...range,start:Math.max(0,Math.min(length,range.start)),end:Math.max(0,Math.min(length,range.end))}:null}).filter(range=>range&&range.end>range.start);
  if(!valid.length){edit.status.textContent='Selecione ao menos um trecho de texto.';return}
  const group=edit.group,sourceNote=source.note,existingLinkedId=group.linkedId||sourceNote.linkedId||null;
  let linkedId=existingLinkedId;
  if(edit.mode==='add'&&!linkedId||edit.mode==='replace'&&valid.length>1&&!linkedId)linkedId=crypto.randomUUID();
  if(edit.mode==='replace'){
    source.items.splice(source.index,1);
    if(source.items.length)notes[source.verseKey]=source.items;else delete notes[source.verseKey];
    sourceNote.start=valid[0].start;sourceNote.end=valid[0].end;
    if(linkedId)sourceNote.linkedId=linkedId;
    const firstKey=String(valid[0].number);notes[firstKey]=verseNotes(notes[firstKey],0);notes[firstKey].push(sourceNote);
    for(const range of valid.slice(1)){const key=String(range.number),copy={start:range.start,end:range.end,text:group.noteText,linkedId};notes[key]=verseNotes(notes[key],0);notes[key].push(copy)}
  }else{
    if(!existingLinkedId){
      sourceNote.linkedId=linkedId;
      notes[source.verseKey]=source.items;
    }
    for(const range of valid){
      const key=String(range.number),items=verseNotes(notes[key],0),duplicate=items.some(note=>note.linkedId===linkedId&&Number(note.start||0)===range.start&&Number(note.end)===range.end);
      if(!duplicate)items.push({start:range.start,end:range.end,text:group.noteText,linkedId});
      notes[key]=items;
    }
  }
  verseNoteReferenceEdit=null;multiSelectedRanges=[];edit.root?._setMultiRanges?.([]);document.getSelection()?.removeAllRanges();
  saveNotes?.();data.render?.();if(!data.render&&edit.root!==passageRoot)edit.root?._renderVerses?.();renderVerseAnnotationsTab(edit.sidebar,linkedId||undefined);
}
const HOVER_POPOVER_DELAY_MS=1400;
let noteVersePreviewEl=null,noteVersePreviewAnchor=null,noteVersePreviewPendingLink=null,noteVersePreviewTimer=0,noteVersePreviewRequest=0,suppressPreviewFocusTarget=null;
function annotationReferenceVersionLabel(code){
  const match=[...translationSelect.options].find(option=>option.value===code)?.textContent;
  if(match)return match;
  const offline=offlineBibles.find(bible=>`offline:${bible.id}`===code);
  return offline?bibleDisplayName(offline):offlineVersionId(code);
}
function readerActiveVersion(sidebar){
  const body=sidebar?.closest('.dock-pane-body');
  const localSelect=body?.querySelector('[data-reader-copy-id="translation"]');
  return localSelect?.value||translationSelect.value;
}
function parseNoteBibleReference(raw,bookName,chapter){
  const normalized=String(raw||'').trim().replace(/[–—]/g,'-');
  const explicit=parseReference(normalized);
  if(explicit)return explicit;
  const relative=relativeBibleReference(normalized);
  if(!relative||!bookName)return null;
  const book=findApiBook(bookName);
  if(!book)return null;
  const ch=relative.kind==='verse'?Number(chapter)||1:relative.chapter;
  const endCh=relative.kind==='verse'?ch:relative.endChapter;
  if(ch<1||endCh<ch||endCh>(book.chapters||150))return null;
  return {book,chapter:ch,start:relative.start,end:relative.end,endChapter:endCh};
}
function renderLinkedNoteText(target,rawText,bookName='',chapter=1){
  const text=String(rawText||'');
  target.replaceChildren();
  if(!text)return;
  target.append(document.createTextNode(text));
  linkifyBibleReferences(target,{bookName,chapter});
}
function ensureNoteVersePreview(){
  const host=document.fullscreenElement||document.body;
  if(noteVersePreviewEl&&noteVersePreviewEl.isConnected){
    if(noteVersePreviewEl.parentElement!==host)host.append(noteVersePreviewEl);
    return noteVersePreviewEl;
  }
  const el=document.createElement('div');
  el.className='note-verse-preview-popover';
  el.setAttribute('role','tooltip');
  el.hidden=true;
  el.innerHTML='<div class="note-verse-preview-header"><strong class="note-verse-preview-title"></strong><span class="note-verse-preview-version"></span></div><div class="note-verse-preview-body"></div>';
  host.append(el);
  noteVersePreviewEl=el;
  return el;
}
function positionNoteVersePreview(anchor){
  const pop=noteVersePreviewEl;
  if(!pop||pop.hidden||!anchor?.isConnected)return;
  const rect=anchor.getBoundingClientRect();
  const vw=document.documentElement.clientWidth,vh=document.documentElement.clientHeight;
  const margin=12,gap=8;
  pop.style.left='0px';pop.style.top='0px';
  const pw=pop.offsetWidth,ph=pop.offsetHeight;
  let left=rect.left;
  if(left+pw>vw-margin)left=vw-pw-margin;
  if(left<margin)left=margin;
  let top=rect.top-ph-gap;
  if(top<margin)top=rect.bottom+gap;
  if(top+ph>vh-margin)top=Math.max(margin,vh-ph-margin);
  pop.style.left=`${Math.round(left)}px`;
  pop.style.top=`${Math.round(top)}px`;
}
function hideNoteVersePreview(){
  clearTimeout(noteVersePreviewTimer);
  noteVersePreviewTimer=0;
  noteVersePreviewPendingLink=null;
  noteVersePreviewRequest++;
  noteVersePreviewAnchor=null;
  if(noteVersePreviewEl)noteVersePreviewEl.hidden=true;
}
function isBibleReferencePreviewBlocked(link){
  if(!link?.isConnected)return true;
  const noteSidebar=link.closest('.chapter-annotation-sidebar,.scripture-note-sidebar');
  if(noteSidebar&&(noteSidebar.hidden||noteSidebar.dataset.referenceOpen==='true'))return true;
  return false;
}
function scheduleBibleReferencePreview(link){
  if(isBibleReferencePreviewBlocked(link))return;
  clearTimeout(noteVersePreviewTimer);
  noteVersePreviewTimer=0;
  if(noteVersePreviewAnchor&&noteVersePreviewAnchor!==link){
    noteVersePreviewRequest++;
    noteVersePreviewAnchor=null;
    if(noteVersePreviewEl)noteVersePreviewEl.hidden=true;
  }
  noteVersePreviewPendingLink=link;
  noteVersePreviewTimer=setTimeout(()=>{
    noteVersePreviewTimer=0;
    const target=noteVersePreviewPendingLink;
    noteVersePreviewPendingLink=null;
    if(!target||target!==link||isBibleReferencePreviewBlocked(target))return;
    if(!target.matches(':hover')&&document.activeElement!==target)return;
    showNoteVersePreview(target);
  },HOVER_POPOVER_DELAY_MS);
}
async function showNoteVersePreview(link){
  if(isBibleReferencePreviewBlocked(link))return;
  const noteSidebar=link.closest('.chapter-annotation-sidebar,.scripture-note-sidebar');
  const raw=link.dataset.bibleReference||link.textContent||'';
  let parsed=null,multiOptions=null,version=translationSelect.value;
  if(noteSidebar||link.classList.contains('note-bible-reference')){
    parsed=parseNoteBibleReference(raw,link.dataset.refContextBook||'',Number(link.dataset.refContextChapter)||1);
    version=noteSidebar?.dataset.refVersion||readerActiveVersion(noteSidebar);
  }else{
    const options=pulpitReferenceOptions(raw);
    if(!options.length)return;
    const paneSidebar=link.closest('.dock-pane-body')?.querySelector(':scope > .pulpit-bible-reference-sidebar');
    version=paneSidebar?.dataset.version||translationSelect.value;
    if(options.length===1)parsed=options[0].parsed;
    else multiOptions=options;
  }
  const pop=ensureNoteVersePreview();
  const req=++noteVersePreviewRequest;
  noteVersePreviewAnchor=link;
  const titleEl=pop.querySelector('.note-verse-preview-title');
  const versionEl=pop.querySelector('.note-verse-preview-version');
  const body=pop.querySelector('.note-verse-preview-body');
  if(multiOptions){
    titleEl.textContent=raw.trim();
    versionEl.hidden=true;
    const status=document.createElement('p');
    status.className='note-verse-preview-status';
    status.textContent='Mais de uma passagem aberta corresponde a esta referência. Clique para escolher.';
    const list=document.createElement('p');
    list.className='note-verse-preview-options';
    const names=multiOptions.slice(0,4).map(opt=>opt.label);
    list.textContent=names.join(' · ')+(multiOptions.length>4?' · …':'');
    body.replaceChildren(status,list);
    pop.hidden=false;
    positionNoteVersePreview(link);
    return;
  }
  if(!parsed)return;
  const title=readableReference(parsed.book.name,parsed.chapter,parsed.start,parsed.end,parsed.endChapter||parsed.chapter);
  titleEl.textContent=title;
  versionEl.hidden=false;
  versionEl.textContent=annotationReferenceVersionLabel(version);
  body.innerHTML='<p class="note-verse-preview-status">Carregando versículo…</p>';
  pop.hidden=false;
  positionNoteVersePreview(link);
  try{
    const verses=await getPulpitReferenceVerses(parsed,version);
    if(req!==noteVersePreviewRequest||noteVersePreviewAnchor!==link)return;
    const frag=document.createDocumentFragment();
    const limit=6;
    for(const verse of verses.slice(0,limit)){
      const p=document.createElement('p');
      const sup=document.createElement('sup');
      sup.className='note-verse-preview-num';
      sup.textContent=`${verse.chapter}:${verse.number}`;
      p.append(sup,document.createTextNode(verse.text));
      frag.append(p);
    }
    if(verses.length>limit){
      const more=document.createElement('p');
      more.className='note-verse-preview-more';
      more.textContent=`+ ${verses.length-limit} versículo(s) · clique para ler completo`;
      frag.append(more);
    }
    body.replaceChildren(frag);
    positionNoteVersePreview(link);
  }catch(error){
    if(req!==noteVersePreviewRequest||noteVersePreviewAnchor!==link)return;
    body.innerHTML='<p class="note-verse-preview-status">Não foi possível carregar este versículo.</p>';
    positionNoteVersePreview(link);
  }
}
function ensureAnnotationReferenceView(sidebar){
  let view=sidebar.querySelector(':scope > .annotation-reference-view');
  if(!view){
    view=document.createElement('section');
    view.className='annotation-reference-view';
    view.hidden=true;
    view.setAttribute('aria-label','Texto da referência bíblica');
    view.innerHTML='<div class="annotation-reference-nav"><button type="button" class="annotation-reference-back" data-annotation-ref-back><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg><span>Voltar às notas</span></button><button type="button" class="annotation-reference-close" data-annotation-ref-close aria-label="Fechar painel">×</button></div><header class="annotation-reference-header"><h2 data-annotation-ref-title>Referência bíblica</h2><label class="annotation-reference-version-picker"><span>Versão</span><select data-annotation-ref-version aria-label="Versão do texto bíblico"></select></label><button type="button" class="annotation-reference-insert" data-annotation-ref-insert hidden disabled>Inserir texto na nota</button></header><div class="annotation-reference-content" aria-live="polite"></div>';
    sidebar.append(view);
    view.querySelector('[data-annotation-ref-back]').onclick=()=>closeAnnotationReferenceView(sidebar,true);
    view.querySelector('[data-annotation-ref-close]').onclick=()=>{
      hideNoteVersePreview();
      closeAnnotationReferenceView(sidebar,false);
      sidebar.hidden=true;
      sidebar._chapterNoteContext?.trigger?.setAttribute('aria-expanded','false');
      sidebar._scriptureNoteContext?.trigger?.setAttribute('aria-expanded','false');
    };
  }
  return view;
}
function closeAnnotationReferenceView(sidebar,restoreFocus=true){
  if(!sidebar)return;
  hideNoteVersePreview();
  const view=sidebar.querySelector(':scope > .annotation-reference-view');
  delete sidebar.dataset.referenceOpen;
  if(view){view.hidden=true;delete view.dataset.request}
  const trigger=sidebar._annotationRefTrigger;
  sidebar._annotationRefTrigger=null;
  if(restoreFocus&&trigger?.isConnected){
    requestAnimationFrame(()=>{
      if(!trigger.isConnected)return;
      suppressPreviewFocusTarget=trigger;
      try{trigger.focus({preventScroll:true})}finally{suppressPreviewFocusTarget=null}
    });
  }
}
async function openAnnotationReferenceView(sidebar,raw,triggerLink=null){
  hideNoteVersePreview();
  const view=ensureAnnotationReferenceView(sidebar);
  const editor=triggerLink?.closest?.('[data-chapter-note-editor]')||null;
  const noteCtx=getChapterNoteRefContext(sidebar);
  const bookName=triggerLink?.dataset.refContextBook||noteCtx.bookName||'';
  const chapter=Number(triggerLink?.dataset.refContextChapter)||noteCtx.chapter||1;
  const parsed=parseNoteBibleReference(raw,bookName,chapter);
  if(triggerLink)sidebar._annotationRefTrigger=triggerLink;
  sidebar.dataset.referenceOpen='true';
  view.hidden=false;
  const insertBtn=view.querySelector('[data-annotation-ref-insert]');
  insertBtn.hidden=!editor;
  insertBtn.disabled=true;
  insertBtn.onclick=null;
  const versionSelect=view.querySelector('[data-annotation-ref-version]');
  versionSelect.replaceChildren(...[...translationSelect.options].map(option=>option.cloneNode(true)));
  const selectedVersion=sidebar.dataset.refVersion||readerActiveVersion(sidebar);
  if([...versionSelect.options].some(option=>option.value===selectedVersion))versionSelect.value=selectedVersion;
  versionSelect.onchange=()=>{sidebar.dataset.refVersion=versionSelect.value;openAnnotationReferenceView(sidebar,raw,triggerLink)};
  const titleEl=view.querySelector('[data-annotation-ref-title]');
  const content=view.querySelector('.annotation-reference-content');
  const req=String((Number(view.dataset.request)||0)+1);
  view.dataset.request=req;
  content.replaceChildren();
  if(!parsed){
    titleEl.textContent=raw;
    content.innerHTML='<p class="annotation-reference-status">Não foi possível identificar esta referência bíblica.</p>';
    return;
  }
  const title=readableReference(parsed.book.name,parsed.chapter,parsed.start,parsed.end,parsed.endChapter||parsed.chapter);
  titleEl.textContent=title;
  content.setAttribute('aria-busy','true');
  content.innerHTML='<p class="annotation-reference-status">Carregando texto bíblico…</p>';
  try{
    const verses=await getPulpitReferenceVerses(parsed,versionSelect.value);
    if(view.dataset.request!==req)return;
    const frag=document.createDocumentFragment();
    for(const verse of verses){
      const p=document.createElement('p');
      const sup=document.createElement('sup');
      sup.textContent=`${verse.chapter}:${verse.number}`;
      p.append(sup,document.createTextNode(verse.text));
      frag.append(p);
    }
    content.replaceChildren(frag);
    if(editor&&verses.length){
      insertBtn.disabled=false;
      insertBtn.onclick=()=>{
        const quote=verses.map(verse=>verse.text).join(' ');
        closeAnnotationReferenceView(sidebar,false);
        const noteContext=sidebar._chapterNoteContext;
        if(editor.isConnected&&triggerLink?.isConnected){
          const range=document.createRange();
          range.setStartAfter(triggerLink);
          range.collapse(true);
          editor.focus();
          const sel=document.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
          document.execCommand('insertText',false,` — “${quote}”`);
          if(noteContext){
            const value=chapterNotePlainText(editor);
            noteContext.value=value;
            updateAnnotationTabBadges(sidebar);
            sidebar.querySelector('.chapter-note-status').textContent='Salvando…';
            noteContext.save(value);
            sidebar._savedNoteValue=value;
            sidebar.querySelector('.chapter-note-status').textContent='Salvo automaticamente';
          }
        }
      };
    }
  }catch(error){
    if(view.dataset.request!==req)return;
    content.innerHTML='<p class="annotation-reference-status">Não foi possível carregar o texto bíblico dessa referência.</p>';
  }finally{
    if(view.dataset.request===req)content.removeAttribute('aria-busy');
  }
}
document.addEventListener('pointerover',event=>{
  const link=event.target instanceof Element?event.target.closest('.pulpit-bible-reference'):null;
  if(!link||(event.relatedTarget instanceof Node&&link.contains(event.relatedTarget)))return;
  scheduleBibleReferencePreview(link);
},true);
document.addEventListener('focusin',event=>{
  const link=event.target instanceof Element?event.target.closest('.pulpit-bible-reference'):null;
  if(!link||link===suppressPreviewFocusTarget||!link.matches(':focus-visible'))return;
  scheduleBibleReferencePreview(link);
},true);
document.addEventListener('pointerout',event=>{
  const link=event.target instanceof Element?event.target.closest('.pulpit-bible-reference'):null;
  if(!link)return;
  if(event.relatedTarget instanceof Node&&link.contains(event.relatedTarget))return;
  if(link===noteVersePreviewAnchor||link===noteVersePreviewPendingLink)hideNoteVersePreview();
},true);
document.addEventListener('focusout',event=>{
  const link=event.target instanceof Element?event.target.closest('.pulpit-bible-reference'):null;
  if(link&&(link===noteVersePreviewAnchor||link===noteVersePreviewPendingLink))hideNoteVersePreview();
},true);
document.addEventListener('scroll',()=>{if(noteVersePreviewAnchor||noteVersePreviewPendingLink)hideNoteVersePreview()},true);
document.addEventListener('mousedown',event=>{
  if(event.target instanceof Element&&event.target.closest('.pulpit-bible-reference'))hideNoteVersePreview();
},true);
document.addEventListener('click',event=>{
  const link=event.target instanceof Element?event.target.closest('.pulpit-bible-reference'):null;
  if(!link)return;
  hideNoteVersePreview();
  const sidebar=link.closest('.chapter-annotation-sidebar,.scripture-note-sidebar');
  if(!sidebar)return;
  event.preventDefault();
  event.stopPropagation();
  openAnnotationReferenceView(sidebar,link.dataset.bibleReference||link.textContent,link);
},true);
function renderVerseAnnotationsTab(sidebar,highlightKey){
  const list=sidebar.querySelector('.verse-annotations-list');if(!list)return;
  list.replaceChildren();
  const noteContext=sidebar._chapterNoteContext;
  if(!noteContext){list.innerHTML='<p class="verse-annotations-empty">Nenhuma passagem carregada.</p>';return}
  const getVerseData=noteContext.getVerseData?.();
  if(!getVerseData){list.innerHTML='<p class="verse-annotations-empty">Nenhuma passagem carregada.</p>';return}
  const {verses,notes,bookName,chapter,passageRoot,saveNotes}=getVerseData,bookAbbreviation=bookShortName({name:bookName})||bookName;
  updateAnnotationTabBadges(sidebar);
  // Build groups: linked notes merged, standalone notes individual
  const groups=[];
  const seenLinked=new Set();
  for(const verse of verses){
    const key=String(verse.number),text=String(verse.text),verseNotesArr=verseNotes(notes[key],text.length).filter(n=>n.text);
    for(let ni=0;ni<verseNotesArr.length;ni++){
      const note=verseNotesArr[ni];
      if(note.linkedId){
        if(seenLinked.has(note.linkedId))continue;
        seenLinked.add(note.linkedId);
        const excerpts=[];
        for(const v of verses){
          const k=String(v.number),t=String(v.text),vn=verseNotes(notes[k],t.length).filter(n=>n.linkedId===note.linkedId);
          for(const ln of vn){
            const s=Math.max(0,Math.min(t.length,Number(ln.start)||0)),e=Math.max(s,Math.min(t.length,Number(ln.end??t.length)));
            excerpts.push({verseKey:k,noteIndex:verseNotes(notes[k],t.length).filter(n=>n.text).indexOf(ln),note:ln,verseNumber:v.number,start:s,end:e,excerpt:t.slice(s,e).trim(),isWholeVerse:s===0&&e>=t.length});
          }
        }
        groups.push({noteKey:note.linkedId,linkedId:note.linkedId,noteText:note.text,excerpts});
      }else{
        const s=Math.max(0,Math.min(text.length,Number(note.start)||0)),e=Math.max(s,Math.min(text.length,Number(note.end??text.length)));
        groups.push({noteKey:`${verse.number}:${ni}`,linkedId:null,verseNumber:verse.number,noteIndex:ni,noteText:note.text,excerpts:[{verseKey:key,noteIndex:verseNotes(notes[key],text.length).filter(n=>n.text).indexOf(note),note,verseNumber:verse.number,start:s,end:e,excerpt:text.slice(s,e).trim(),isWholeVerse:s===0&&e>=text.length}]});
      }
    }
  }
  if(!groups.length){list.innerHTML='<p class="verse-annotations-empty">Nenhuma anotação de versículo neste capítulo.</p>';return}
  for(const group of groups){
    const item=document.createElement('div');
    item.className='verse-annotation-item'+(group.noteKey===highlightKey?' is-highlighted':'');
    item.dataset.noteKey=group.noteKey;
    // Keep the card actions in their own header; pair each reference directly with its excerpt below.
    const headerEl=document.createElement('div');headerEl.className='verse-annotation-refs';
    // Action buttons
    const actions=document.createElement('div');actions.className='verse-annotation-actions';
    const editBtn=document.createElement('button');editBtn.type='button';editBtn.className='verse-annotation-action';editBtn.dataset.action='edit';editBtn.setAttribute('aria-label','Editar nota');editBtn.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11 2l3 3-8 8H3v-3L11 2Z"/></svg>';
    const delBtn=document.createElement('button');delBtn.type='button';delBtn.className='verse-annotation-action';delBtn.dataset.action='delete';delBtn.setAttribute('aria-label','Excluir nota');delBtn.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4h10M6 4V2h4v2M5 4v8h6V4"/></svg>';
    actions.append(editBtn,delBtn);
    headerEl.append(actions);
    item.append(headerEl);
    // Reference and excerpt pairs
    const excerptPairs=document.createElement('div');excerptPairs.className='verse-annotation-excerpt-pairs';
    for(const ex of group.excerpts){
      const pair=document.createElement('div');pair.className='verse-annotation-excerpt-pair';
      const badge=document.createElement('span');badge.className='verse-annotation-ref';badge.textContent=`${bookAbbreviation} ${chapter}:${ex.verseNumber}`;
      const excerptEl=document.createElement('blockquote');excerptEl.className='verse-annotation-excerpt';excerptEl.textContent=ex.excerpt;
      pair.append(badge,excerptEl);excerptPairs.append(pair);
    }
    item.append(excerptPairs);
    // Note display / edit area
    const noteDisplay=document.createElement('p');noteDisplay.className='verse-annotation-note';renderLinkedNoteText(noteDisplay,group.noteText,bookName,chapter);
    const editForm=document.createElement('div');editForm.className='verse-annotation-edit-form';editForm.hidden=true;
    const editArea=document.createElement('textarea');editArea.className='verse-annotation-edit-textarea';editArea.value=group.noteText;editArea.rows=3;
    const referenceEditor=document.createElement('div');referenceEditor.className='verse-annotation-reference-editor';
    const referenceTitle=document.createElement('strong');referenceTitle.textContent='Trechos de referência';referenceEditor.append(referenceTitle);
    const referenceStatus=document.createElement('p');referenceStatus.className='sr-only verse-annotation-reference-status';referenceStatus.setAttribute('role','status');
    for(const ex of group.excerpts){const row=document.createElement('div');row.className='verse-annotation-reference-row';const label=document.createElement('span');label.textContent=`${bookAbbreviation} ${chapter}:${ex.verseNumber} — ${ex.excerpt}`;const change=document.createElement('button');change.type='button';change.className='verse-annotation-cancel';change.textContent='Alterar trecho';change.onclick=()=>beginVerseNoteReferenceEdit(sidebar,group,ex,'replace',referenceStatus);row.append(label,change);referenceEditor.append(row)}
    const addReference=document.createElement('button');addReference.type='button';addReference.className='verse-annotation-cancel';addReference.textContent='Adicionar outro trecho';addReference.onclick=()=>beginVerseNoteReferenceEdit(sidebar,group,group.excerpts[0],'add',referenceStatus);const finishReference=document.createElement('button');finishReference.type='button';finishReference.className='primary verse-annotation-reference-finish';finishReference.textContent='Concluir seleção';finishReference.hidden=true;finishReference.onclick=()=>{const edit=verseNoteReferenceEdit;if(edit?.status===referenceStatus&&edit.ranges.length)applyVerseNoteReferenceSelection(edit.ranges)};referenceEditor.append(addReference,referenceStatus,finishReference);
    const editActions=document.createElement('div');editActions.className='verse-annotation-edit-actions';
    const saveBtn=document.createElement('button');saveBtn.type='button';saveBtn.className='primary verse-annotation-save';saveBtn.textContent='Salvar';
    const cancelBtn=document.createElement('button');cancelBtn.type='button';cancelBtn.className='verse-annotation-cancel';cancelBtn.textContent='Cancelar';
    editActions.append(saveBtn,cancelBtn);editForm.append(editArea,referenceEditor,editActions);
    item.append(noteDisplay,editForm);
    // Edit handler
    editBtn.onclick=()=>{
      noteDisplay.hidden=true;editForm.hidden=false;editArea.value=group.noteText;
      editBtn.hidden=true;delBtn.hidden=true;editArea.focus();
    };
    cancelBtn.onclick=()=>{if(verseNoteReferenceEdit?.group===group){const root=verseNoteReferenceEdit.root;verseNoteReferenceEdit=null;multiSelectedRanges=[];root?._setMultiRanges?.([]);if(root===passageRoot)renderScriptureVerses(bookSelect.value,Number(chapterInput.value));else root?._renderVerses?.()}noteDisplay.hidden=false;editForm.hidden=true;editBtn.hidden=false;delBtn.hidden=false};
    saveBtn.onclick=()=>{
      const newText=editArea.value.trim();if(!newText){editArea.focus();return}
      if(group.linkedId){
        propagateLinkedNoteText(notes,group.linkedId,newText);
      }else{
        const arr=verseNotes(notes[String(group.verseNumber)],0);
        const target=arr.filter(n=>n.text)[group.noteIndex];
        if(target)target.text=newText;
        notes[String(group.verseNumber)]=arr;
      }
      saveNotes();
      updateAnnotationTabBadges(sidebar);
      group.noteText=newText;renderLinkedNoteText(noteDisplay,newText,bookName,chapter);
      noteDisplay.hidden=false;editForm.hidden=true;editBtn.hidden=false;delBtn.hidden=false;
    };
    // Delete handler
    delBtn.onclick=()=>{
      openAppConfirmDialog({
        title:'Excluir esta anotação?',
        message:'Essa anotação será removida deste versículo.',
        confirmLabel:'Excluir anotação',
        onConfirm:()=>{
          if(group.linkedId){
            for(const v of verses){
              const k=String(v.number),arr=verseNotes(notes[k],0).filter(n=>n.linkedId!==group.linkedId);
              if(arr.length)notes[k]=arr;else delete notes[k];
            }
          }else{
            const arr=verseNotes(notes[String(group.verseNumber)],0);
            const withText=arr.filter(n=>n.text);
            withText.splice(group.noteIndex,1);
            const remaining=arr.filter(n=>!n.text).concat(withText);
            if(remaining.length)notes[String(group.verseNumber)]=remaining;else delete notes[String(group.verseNumber)];
          }
          saveNotes();
          updateAnnotationTabBadges(sidebar);
          renderVerseAnnotationsTab(sidebar);
        }
      });
    };
    // Click on item (not on buttons/links) highlights ref in text
    item.addEventListener('click',event=>{
      if(event.target.closest('button,textarea,a'))return;
      if(passageRoot)highlightNoteRefInText(passageRoot,group.noteKey);
    });
    list.append(item);
  }
  if(highlightKey)requestAnimationFrame(()=>highlightVerseAnnotationItem(sidebar,highlightKey));
}
function openChapterAnnotationSidebar(reader,context){
  const body=reader.closest('.dock-pane-body');if(!body)return;
  let sidebar=[...body.children].find(child=>child.classList.contains('chapter-annotation-sidebar'));
  if(!sidebar){
    sidebar=document.createElement('aside');sidebar.className='chapter-annotation-sidebar';sidebar.hidden=true;sidebar.setAttribute('aria-label','Anotações do capítulo');
    sidebar.innerHTML='<header><div><strong>Anotações do capítulo</strong><span></span></div><button type="button" data-note-close aria-label="Fechar anotações">×</button></header><nav class="chapter-annotation-tabs" role="tablist" aria-label="Abas de anotações"><button type="button" role="tab" class="chapter-annotation-tab is-active" data-tab="verses" aria-selected="true">Versículos</button><button type="button" role="tab" class="chapter-annotation-tab" data-tab="chapter" aria-selected="false">Capítulo</button></nav><div class="chapter-annotation-panel" data-panel="verses" role="tabpanel"><div class="verse-annotations-list"></div></div><div class="chapter-annotation-panel" data-panel="chapter" role="tabpanel" hidden><div class="chapter-note-field"><span id="chapter-note-label-'+(Math.random().toString(36).slice(2,8))+'">Suas anotações</span><div class="chapter-note-editor" data-chapter-note-editor contenteditable="true" role="textbox" aria-multiline="true" data-placeholder="Escreva suas observações sobre este capítulo..."></div></div><p class="chapter-note-status" role="status" aria-live="polite">Salvo automaticamente</p></div>';
    const noteLabel=sidebar.querySelector('.chapter-note-field > span');
    const noteEditor=sidebar.querySelector('[data-chapter-note-editor]');
    if(noteLabel&&noteEditor)noteEditor.setAttribute('aria-labelledby',noteLabel.id);
    body.append(sidebar);
    sidebar.querySelector('[data-note-close]').onclick=()=>{hideNoteVersePreview();closeAnnotationReferenceView(sidebar,false);sidebar.hidden=true;sidebar._chapterNoteContext?.trigger?.setAttribute('aria-expanded','false')};
    if(noteEditor){
      const persistEditor=()=>{
        const noteContext=sidebar._chapterNoteContext;
        if(!noteContext)return;
        const value=chapterNotePlainText(noteEditor);
        noteContext.value=value;
        updateAnnotationTabBadges(sidebar);
        sidebar.querySelector('.chapter-note-status').textContent='Salvando…';
        noteContext.save(value);
        sidebar._savedNoteValue=value;
        sidebar.querySelector('.chapter-note-status').textContent='Salvo automaticamente';
      };
      noteEditor.addEventListener('input',event=>{
        persistEditor();
        if(!event.isComposing){
          const ctx=getChapterNoteRefContext(sidebar);
          linkifyOutlineAtCaret(noteEditor,ctx);
        }
      });
      noteEditor.addEventListener('blur',()=>{
        const ctx=getChapterNoteRefContext(sidebar);
        linkifyBibleReferences(noteEditor,ctx);
        persistEditor();
      });
      noteEditor.addEventListener('paste',event=>{
        event.preventDefault();
        const pasted=event.clipboardData?.getData('text/plain')||'';
        if(!pasted)return;
        document.execCommand('insertText',false,pasted);
        const ctx=getChapterNoteRefContext(sidebar);
        linkifyOutlineAtCaret(noteEditor,ctx);
        persistEditor();
      });
    }
    sidebar.querySelectorAll('.chapter-annotation-tab').forEach(tab=>{tab.onclick=()=>{sidebar.querySelectorAll('.chapter-annotation-tab').forEach(t=>{t.classList.toggle('is-active',t===tab);t.setAttribute('aria-selected',String(t===tab))});sidebar.querySelectorAll('.chapter-annotation-panel').forEach(panel=>{panel.hidden=panel.dataset.panel!==tab.dataset.tab});if(tab.dataset.tab==='verses')renderVerseAnnotationsTab(sidebar);else if(tab.dataset.tab==='chapter')syncChapterNoteEditor(sidebar,sidebar._chapterNoteContext?.value||'',false)}});
  }
  hideStudyNotebookSidebar(body);
  hideBibleSearchSidebar(body);
  const sameOpenNote=!sidebar.hidden&&sidebar.dataset.noteKey===context.noteKey;
  if(!sameOpenNote){hideNoteVersePreview();closeAnnotationReferenceView(sidebar,false);const highlights=[...body.children].find(child=>child.classList.contains('shared-highlight-preset-sidebar'));if(highlights)highlights.hidden=true;const scriptureNote=[...body.children].find(child=>child.classList.contains('scripture-note-sidebar'));if(scriptureNote){closeAnnotationReferenceView(scriptureNote,false);scriptureNote.hidden=true;scriptureNote._scriptureNoteContext?.trigger?.setAttribute('aria-expanded','false')}body.querySelectorAll('[data-open-highlight-presets]').forEach(button=>button.setAttribute('aria-expanded','false'))}
  sidebar.hidden=sameOpenNote;
  if(sameOpenNote){hideNoteVersePreview();closeAnnotationReferenceView(sidebar,false);context.trigger?.setAttribute('aria-expanded','false');return}
  const versesTab=sidebar.querySelector('.chapter-annotation-tab[data-tab="verses"]');if(versesTab&&!versesTab.classList.contains('is-active'))versesTab.click();
  closeReaderFootnotePopovers(reader);
  refreshOpenChapterAnnotationSidebar(reader,context);
  context.trigger?.setAttribute('aria-expanded','true');
  const closeBtn=sidebar.querySelector('[data-note-close]');
  if(sidebar.querySelector('.chapter-annotation-tab.is-active')?.dataset.tab==='chapter')getChapterNoteEditor(sidebar)?.focus();
  else closeBtn?.focus();
}
function openScriptureNoteSidebar(reader,context){
  const body=reader.closest('.dock-pane-body');if(!body)return;
  let sidebar=[...body.children].find(child=>child.classList.contains('scripture-note-sidebar'));
  if(!sidebar){
    sidebar=document.createElement('aside');sidebar.className='scripture-note-sidebar';sidebar.hidden=true;sidebar.setAttribute('aria-label','Nota de estudo');
    sidebar.innerHTML='<header><div><strong>Nota de estudo</strong><span data-note-reference></span></div><button type="button" data-scripture-note-close aria-label="Fechar nota">×</button></header><div class="scripture-note-body"><section><h2>Trecho relacionado</h2><blockquote data-note-excerpt></blockquote></section><section><h2>Anotação</h2><p data-note-content></p></section></div>';
    body.append(sidebar);
    sidebar.querySelector('[data-scripture-note-close]').onclick=()=>{hideNoteVersePreview();closeAnnotationReferenceView(sidebar,false);sidebar.hidden=true;sidebar._scriptureNoteContext?.trigger?.setAttribute('aria-expanded','false')};
  }
  const sameOpenNote=!sidebar.hidden&&sidebar.dataset.noteKey===context.noteKey;
  if(!sameOpenNote){
    hideNoteVersePreview();
    closeAnnotationReferenceView(sidebar,false);
    for(const child of body.children){
      if(child===sidebar)continue;
      if(child.classList.contains('chapter-annotation-sidebar')){closeAnnotationReferenceView(child,false);child.hidden=true;child._chapterNoteContext?.trigger?.setAttribute('aria-expanded','false')}
      if(child.classList.contains('study-notebook-sidebar')){child.hidden=true;child._studyNotebookContext?.trigger?.setAttribute('aria-expanded','false')}
      if(child.classList.contains('bible-search-sidebar')){child.hidden=true;child._bibleSearchContext?.trigger?.setAttribute('aria-expanded','false')}
      if(child.classList.contains('shared-highlight-preset-sidebar'))child.hidden=true;
    }
    body.querySelectorAll('[data-open-highlight-presets]').forEach(button=>button.setAttribute('aria-expanded','false'));
  }
  sidebar.hidden=sameOpenNote;
  if(sameOpenNote){hideNoteVersePreview();closeAnnotationReferenceView(sidebar,false);context.trigger?.setAttribute('aria-expanded','false');return}
  sidebar.dataset.noteKey=context.noteKey;sidebar._scriptureNoteContext=context;
  sidebar.querySelector('[data-note-reference]').textContent=context.reference;
  sidebar.querySelector('[data-note-excerpt]').textContent=context.excerpt;
  renderLinkedNoteText(sidebar.querySelector('[data-note-content]'),context.value,context.bookName||'',context.chapter||1);
  context.trigger?.setAttribute('aria-expanded','true');
  sidebar.querySelector('[data-scripture-note-close]').focus();
}
function updateAnnotationBadge(button,state,verses){
  if(!button)return;
  const verseCount=verses?verses.reduce((n,v)=>{const notes=verseNotes(state?.notes?.[String(v.number)],String(v.text).length).filter(n=>n.text);return n+notes.length},0):0;
  const totalCount=verseCount+(hasNotebookNoteText(state?.chapterNote)?1:0);
  let badge=button.querySelector('.annotation-badge');
  if(!totalCount){if(badge)badge.remove();return}
  if(!badge){badge=document.createElement('span');badge.className='annotation-badge';badge.setAttribute('aria-hidden','true');button.append(badge)}
  const label=totalCount===1?'anotação':'anotações';
  badge.innerHTML=`<span class="annotation-badge-verses" title="${totalCount} ${label} no capítulo">${totalCount}</span>`;
}
function updateChapterNoteIndicator(reader,state){const indicator=reader?.querySelector('[data-chapter-note-indicator]');if(!indicator)return;const hasNote=hasNotebookNoteText(state?.chapterNote);indicator.hidden=false;indicator.classList.toggle('has-chapter-note',hasNote);indicator.setAttribute('aria-label',hasNote?'Abrir anotação do capítulo':'Adicionar anotação do capítulo');indicator.title=hasNote?'Abrir anotação do capítulo':'Adicionar anotação do capítulo'}
function scriptureNoteContext(bookName,chapter,number,text,note,noteIndex,noteKey,trigger){
  const start=Math.max(0,Math.min(text.length,Number(note.start)||0)),end=Math.max(start,Math.min(text.length,Number(note.end??text.length)));
  const isWholeVerse=start===0&&end>=text.length;
  return {noteKey,trigger,bookName,chapter,reference:`${bookName} ${chapter}:${number} · ${isWholeVerse?'versículo completo':'trecho selecionado'}`,excerpt:text.slice(start,end).trim(),value:String(note.text||'')};
}
function addLinkedNoteExcerpts(context,note,verses,notes,bookName,chapter){
  if(!note.linkedId)return context;
  context.excerpts=[];
  for(const verse of verses||[]){
    const verseText=String(verse.text||''),items=verseNotes(notes?.[String(verse.number)],verseText.length).filter(item=>item.linkedId===note.linkedId);
    for(const item of items){
      const start=Math.max(0,Math.min(verseText.length,Number(item.start)||0)),end=Math.max(start,Math.min(verseText.length,Number(item.end??verseText.length)));
      context.excerpts.push({reference:`${bookName} ${chapter}:${verse.number}`,text:verseText.slice(start,end).trim()});
    }
  }
  return context;
}
function mainScriptureNoteContext(button){
  const number=Number(button.closest('.verse-text')?.dataset.verse),verse=activeVerses.find(item=>Number(item.number)===number);
  if(!verse)return null;
  const data=currentPassageData(),key=String(number),text=String(verse.text),noteIndex=Number(button.dataset.noteNumber)-1,notes=verseNotes(data.notes[key],text.length).filter(note=>note.text),note=notes[noteIndex];
  if(!note)return null;
  const chapter=Number(chapterInput.value),bookName=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===bookSelect.value)?.name||bookSelect.value;
  return addLinkedNoteExcerpts(scriptureNoteContext(bookName,chapter,number,text,note,noteIndex,`${currentPassageId}:${key}:${note.start}:${note.end}:${noteIndex}`,button),note,activeVerses,data.notes,bookName,chapter);
}
function renderScriptureNoteTooltip(popover,context){
  if(!popover)return;
  popover.innerHTML='';
  const ref=document.createElement('span');ref.className='popover-reference';ref.textContent=context.reference;
  const excerptLabel=document.createElement('span');excerptLabel.className='popover-label';excerptLabel.textContent='Trecho: ';
  const excerptText=document.createElement('span');excerptText.className='popover-excerpt';excerptText.textContent=context.excerpt;
  const noteLabel=document.createElement('span');noteLabel.className='popover-label';noteLabel.textContent='Anotação: ';
  const noteText=document.createElement('span');noteText.className='popover-note';noteText.textContent=context.value;
  const excerptLines=[];
  if(context.excerpts?.length>1){
    const label=document.createElement('span');label.className='popover-label';label.textContent='Trechos: ';
    const line=document.createElement('span');line.className='popover-line';line.append(label);popover.append(ref,line);
    for(const excerpt of context.excerpts){const item=document.createElement('span');item.className='popover-line';const location=document.createElement('span');location.className='popover-excerpt-reference';location.textContent=`${excerpt.reference}: `;const content=document.createElement('span');content.className='popover-excerpt';content.textContent=excerpt.text;item.append(location,content);excerptLines.push(item)}
  }else{
    const excerptLine=document.createElement('span');excerptLine.className='popover-line';excerptLine.append(excerptLabel,excerptText);excerptLines.push(ref,excerptLine);
  }
  const noteLine=document.createElement('span');noteLine.className='popover-line';noteLine.append(noteLabel,noteText);
  popover.append(...excerptLines,noteLine);
}
function footnotePopoverFor(button){return button?._footnotePopover||button?.nextElementSibling||null}
function repositionPopover(pop){
  if(!pop)return;
  const anchor=pop._popoverAnchor||pop.closest('.footnote-anchor');
  if(!anchor)return;
  const button=anchor.querySelector('.inline-footnote-ref');if(button)button._footnotePopover=pop;
  pop._popoverAnchor=anchor;
  if(pop.parentElement!==document.body)document.body.append(pop);
  pop.classList.add('is-positioned');
  const ar=anchor.getBoundingClientRect();
  const vw=document.documentElement.clientWidth;
  const vh=document.documentElement.clientHeight;
  pop.style.cssText=`position:fixed;z-index:2600;top:0;left:0;bottom:auto;display:block;visibility:hidden;box-sizing:border-box;width:min(320px,calc(100vw - 12px));max-width:calc(100vw - 12px);max-height:calc(100vh - 12px);overflow:auto;overflow-wrap:anywhere`;
  const popWidth=pop.offsetWidth||220,popHeight=pop.offsetHeight||80;
  // Vertical: prefer above anchor, fall back to below
  const above=ar.top-popHeight-6;
  const topPos=Math.max(6,Math.min(above>=6?above:ar.bottom+6,vh-popHeight-6));
  // Horizontal: align with anchor left edge, clamp to viewport
  const left=Math.max(6,Math.min(ar.left,vw-popWidth-6));
  pop.style.top=`${topPos}px`;pop.style.left=`${left}px`;pop.style.visibility='';
}
function clearPopoverPosition(pop){
  if(!pop)return;
  const anchor=pop._popoverAnchor;
  pop.classList.remove('is-positioned');
  pop.style.cssText='';
  if(anchor?.isConnected&&pop.parentElement!==anchor)anchor.append(pop);
  delete pop._popoverAnchor;
}
function updateScriptureNoteTooltip(event){
  const button=event.target instanceof Element?event.target.closest('.inline-footnote-ref'):null;
  if(!button||(event.type==='pointerover'&&event.relatedTarget instanceof Node&&button.contains(event.relatedTarget)))return;
  clearTimeout(button._popoverOpenTimer);
  const reader=button.closest('.independent-reader-pane');
  const context=reader?._getScriptureNoteContext?.(button)||(passageRoot.contains(button)?mainScriptureNoteContext(button):null);
  if(!context)return;
  const show=()=>{
    delete button._popoverOpenTimer;
    if(!button.isConnected||(!button.matches(':hover')&&document.activeElement!==button))return;
    const pop=footnotePopoverFor(button);renderScriptureNoteTooltip(pop,context);
    requestAnimationFrame(()=>repositionPopover(pop));
  };
  button._popoverOpenTimer=setTimeout(show,HOVER_POPOVER_DELAY_MS);
}
function clearHoverPopover(event){
  const anchor=event.target instanceof Element?event.target.closest('.footnote-anchor'):null;
  if(!anchor)return;
  if(event.relatedTarget instanceof Node&&anchor.contains(event.relatedTarget))return;
  const button=anchor.querySelector('.inline-footnote-ref');if(button){clearTimeout(button._popoverOpenTimer);delete button._popoverOpenTimer;if(document.activeElement===button)button.blur()}
  anchor.classList.remove('open');
  const pop=footnotePopoverFor(button);if(pop)clearPopoverPosition(pop);
}
document.addEventListener('pointerover',updateScriptureNoteTooltip,true);
document.addEventListener('focusin',updateScriptureNoteTooltip,true);
document.addEventListener('pointerout',clearHoverPopover,true);
function closeEscapeSurface(event){
  if(event.key!=='Escape')return;
  if(noteVersePreviewAnchor||noteVersePreviewPendingLink){event.preventDefault();event.stopImmediatePropagation();hideNoteVersePreview();return}
  const dialog=[...document.querySelectorAll('dialog[open]')].at(-1);
  if(dialog){if(dialog.id==='structure-manager-dialog')return;event.preventDefault();event.stopImmediatePropagation();dialog.close();return}
  const footnoteEditor=[...document.querySelectorAll('.footnote-editor:not([hidden])')].at(-1);
  if(footnoteEditor){event.preventDefault();event.stopImmediatePropagation();footnoteEditor.querySelector('button')?.click();return}
  const floatingMenu=[...document.querySelectorAll('.translation-version-menu,.independent-reader-presets')].at(-1);
  if(floatingMenu){event.preventDefault();event.stopImmediatePropagation();floatingMenu.remove();return}
  const openRefPopup=[...document.querySelectorAll('.pulpit-bible-reference-popup:not([hidden])')].at(-1);
  if(openRefPopup){event.preventDefault();event.stopImmediatePropagation();openRefPopup.hidden=true;delete openRefPopup._activeAnchor;return}
  const openFootnote=[...document.querySelectorAll('.footnote-anchor.open')].at(-1);
  if(openFootnote){event.preventDefault();event.stopImmediatePropagation();openFootnote.classList.remove('open');const pop=footnotePopoverFor(openFootnote.querySelector('.inline-footnote-ref'));if(pop)clearPopoverPosition(pop);return}
  const selector='.chapter-annotation-sidebar,.shared-highlight-preset-sidebar,.scripture-note-sidebar,.study-notebook-sidebar,.bible-search-sidebar,.pulpit-bible-reference-sidebar,.related-questions-pane,.diagram-animation-pane';
  const sidebars=[...document.querySelectorAll(selector)].filter(sidebar=>!sidebar.hidden&&sidebar.getClientRects().length);
  const focused=document.activeElement instanceof Element?document.activeElement.closest(selector):null;
  const sidebar=focused&&sidebars.includes(focused)?focused:sidebars.at(-1);
  if(!sidebar)return;
  event.preventDefault();event.stopImmediatePropagation();
  if(sidebar.dataset.referenceOpen==='true'){closeAnnotationReferenceView(sidebar,true);return}
  const close=sidebar.querySelector('[data-note-close],[data-preset-close],[data-scripture-note-close],[data-study-notebook-close],[data-bible-search-close],[data-bible-reference-close],[data-animation-close],.related-questions-close');
  if(close)close.click();else sidebar.hidden=true;
}
document.addEventListener('keydown',closeEscapeSurface,true);
document.addEventListener('click',event=>{
  const target=event.target instanceof Element?event.target.closest('.inline-footnote-ref'):null;
  if(!target)return;
  const independentReader=target.closest('.independent-reader-pane');
  if(independentReader?._openVerseAnnotationFromRef?.(target)){event.preventDefault();event.stopImmediatePropagation();return}
  if(!passageRoot.contains(target))return;
  const noteKey=target.dataset.noteKey;
  if(!noteKey)return;
  const body=$('stage-bible-pane').closest('.dock-pane-body');
  const sidebar=body&&[...body.children].find(c=>c.classList.contains('chapter-annotation-sidebar'));
  if(sidebar&&!sidebar.hidden){
    openVersesTabAndHighlight(sidebar,noteKey);
  }else{
    openMainChapterNote();
    requestAnimationFrame(()=>{
      const s=body&&[...body.children].find(c=>c.classList.contains('chapter-annotation-sidebar'));
      if(s)openVersesTabAndHighlight(s,noteKey);
    });
  }
  event.preventDefault();event.stopImmediatePropagation();
},true);
document.addEventListener('click',event=>{
  if(event.target instanceof Element&&event.target.closest('.verse-annotation-item'))return;
  document.querySelectorAll('.inline-footnote-ref.is-highlighted').forEach(button=>button.classList.remove('is-highlighted'));
});
function passageCacheEntry(id){return passageCache[id]||(passageCache[id]={breaks:[],marks:{},notes:{},selected:[],chapterNote:''})}
function acceptMainDraggedPassage(payload,index){
  const tab=payload?.passage;if(payload?.type!=='canvas-biblico-passage'||!tab||typeof tab.version!=='string'||typeof tab.book!=='string'||!Number.isFinite(Number(tab.chapter))||Number(tab.chapter)<1)return false;
  const moved={...tab,chapter:Number(tab.chapter),id:passageId(tab.version,tab.book,Number(tab.chapter))},existingIndex=passageTabs.findIndex(item=>item.id===moved.id);let insertAt=Math.max(0,Math.min(passageTabs.length,Number(index)||0));
  if(existingIndex>=0){const [existing]=passageTabs.splice(existingIndex,1);if(existingIndex<insertAt)insertAt--;Object.assign(existing,moved);passageTabs.splice(insertAt,0,existing)}else passageTabs.splice(insertAt,0,moved);
  if(payload.data&&typeof payload.data==='object'&&!Array.isArray(payload.data))passageCache[moved.id]=JSON.parse(JSON.stringify(payload.data));else passageCacheEntry(moved.id);
  currentPassageId=moved.id;translationSelect.value=moved.version;bookSelect.value=moved.book;chapterInput.value=moved.chapter;selectedRange=moved.range||null;renderPassageTabs();persistPassageData();loadPassage();return true;
}
function removeMainDraggedPassage(id){
  if(!passageTabs.some(item=>item.id===id))return;
  passageTabs=passageTabs.filter(item=>item.id!==id);
  if(currentPassageId===id){
    const next=passageTabs[0];
    if(next){translationSelect.value=next.version;bookSelect.value=next.book;chapterInput.value=next.chapter;selectedRange=next.range||null;currentPassageId=next.id;loadPassage()}
    else{currentPassageId='';selectedRange=null;activeVerses=[];passageLoadSerial++;$('passage-title').textContent='Selecionar passagem';$('reference-input').value='';passageRoot.replaceChildren(Object.assign(document.createElement('p'),{className:'reader-placeholder',textContent:'Adicione uma passagem para começar.'}));$('chapter-annotation-button')?.setAttribute('aria-pressed','false')}
  }
  renderPassageTabs();persistPassageData();
  if(!passageTabs.length){const closeBtn=passageTabsRoot.closest('.dock-pane')?.querySelector('.dock-pane-close');if(closeBtn){closeBtn.dataset.skipConfirm='1';closeBtn.click();}}
}
function closeMainPassageTab(id){
  const entry=passageTabs.find(item=>item.id===id);if(!entry)return;
  if(passageTabs.length===1){
    const closeButton=passageTabsRoot.closest('.dock-pane')?.querySelector('.dock-pane-close');
    if(closeButton){closeButton.dataset.skipConfirm='1';closeButton.click();return}
    passageTabs=[];currentPassageId='';activeVerses=[];selectedRange=null;passageLoadSerial++;
    $('passage-title').textContent='Selecionar passagem';$('reference-input').value='';
    passageRoot.replaceChildren(Object.assign(document.createElement('p'),{className:'reader-placeholder',textContent:'Adicione uma passagem para começar.'}));
    renderPassageTabs();persistPassageData();return;
  }
  passageTabs=passageTabs.filter(item=>item.id!==id);
  if(currentPassageId===id){const next=passageTabs[0];translationSelect.value=next.version;bookSelect.value=next.book;chapterInput.value=next.chapter;selectedRange=next.range||null;currentPassageId=next.id;loadPassage()}
  renderPassageTabs();persistPassageData();
}
function setupDockSplitDropTargets(){
  const layout=$('workflow-layout');
  if(!layout||layout._dockSplitDropBound)return;
  layout._dockSplitDropBound=true;
  const preview=document.createElement('div');
  preview.className='dock-split-preview';
  preview.hidden=true;
  preview.setAttribute('aria-hidden','true');
  const label=document.createElement('span');
  label.className='dock-split-preview-label';
  preview.append(label);
  layout.append(preview);
  const clearPreview=()=>{preview.hidden=true;delete preview.dataset.side};
  const clearDropDecorations=()=>{clearPreview();layout.querySelectorAll('.dock-pane.drop-target,.stage-bible-pane.passage-drop-target,.passage-tab-drop-target').forEach(element=>element.classList.remove('drop-target','passage-drop-target','passage-tab-drop-target'))};
  const hasPassageTransfer=event=>Array.from(event.dataTransfer?.types||[]).includes(passageTabDragType);
  const isPassageTabTarget=event=>event.target instanceof Element&&!!event.target.closest('.passage-tab-strip');
  const sideAt=x=>x<layout.getBoundingClientRect().left+layout.getBoundingClientRect().width/2?'left':'right';
  layout.addEventListener('dragover',event=>{
    if(!hasPassageTransfer(event))return;
    if(isPassageTabTarget(event)){clearPreview();return}
    event.preventDefault();event.stopPropagation();
    const side=sideAt(event.clientX);
    preview.dataset.side=side;
    label.textContent=side==='left'?'Novo painel à esquerda':'Novo painel à direita';
    preview.hidden=false;
    event.dataTransfer.dropEffect='move';
  },true);
  layout.addEventListener('drop',event=>{
    if(!hasPassageTransfer(event)||isPassageTabTarget(event))return;
    event.preventDefault();event.stopPropagation();
    const side=sideAt(event.clientX);
    clearPreview();
    let payload;
    try{payload=JSON.parse(event.dataTransfer.getData(passageTabDragType))}catch{report('Não foi possível abrir a passagem em um painel dividido.');return}
    if(payload?.type!=='canvas-biblico-passage'||!payload.passage?.id)return;
    const source=[...document.querySelectorAll('.stage-bible-pane')].find(reader=>reader._passageTransfer?.panelId()===payload.sourcePanel);
    const sourcePane=source?.closest('.dock-pane');
    if(!sourcePane){report('Não foi possível localizar o painel de origem.');return}
    window._parallelReaderSeed=payload.passage;
    let pane;
    try{pane=window.openWorkspacePane?.(`passage:${payload.passage.id}`,false,sourcePane)}
    finally{delete window._parallelReaderSeed}
    if(!pane?.root?._passageTransfer?.accept(payload,0)){report('Não foi possível abrir a passagem em um painel dividido.');return}
    source._passageTransfer.remove(payload.passage.id);
    const firstPane=layout.querySelector('.dock-pane');
    layout.insertBefore(pane.element,side==='left'?(firstPane||layout.querySelector('.dock-empty-state')):layout.querySelector('.dock-empty-state'));
    const visualOrder=[...layout.querySelectorAll('.dock-pane')];
    dockPanes.sort((a,b)=>visualOrder.indexOf(a.element)-visualOrder.indexOf(b.element));
  },true);
  layout.addEventListener('dragleave',event=>{if(!layout.contains(event.relatedTarget))clearPreview()});
  document.addEventListener('dragend',clearDropDecorations,true);
  document.addEventListener('drop',clearDropDecorations,true);
  window.addEventListener('blur',clearDropDecorations);
}
function setupMainPassageTabDrag(){
  const root=$('stage-bible-pane'),tabsRoot=$('passage-tabs');if(!root||!tabsRoot||root._passageTabDragBound)return;
  setupDockSplitDropTargets();
  bindPassagePaneClose(root);
  root._openPassagePicker=()=>showPassagePicker();
  root._navigateBibleChapter=navigateMainBibleChapter;
  const makeTabsDraggable=()=>tabsRoot.querySelectorAll('.passage-tab').forEach(tab=>{tab.draggable=true;tab.title='Arraste para reordenar ou mover para outro painel'});
  new MutationObserver(makeTabsDraggable).observe(tabsRoot,{childList:true});makeTabsDraggable();
  bindPassageTabDragAndDrop(root,tabsRoot,{getTabs:()=>passageTabs,getData:item=>passageCacheEntry(item.id),accept:acceptMainDraggedPassage,remove:removeMainDraggedPassage,reorder:(id,targetId,after)=>{if(reorderPassageTabArray(passageTabs,id,targetId,after)){renderPassageTabs();persistPassageData()}},setStatus:report});
  root._parallelReaderTransfer=root._passageTransfer;
  document.addEventListener('click',handlePassageTabAction,true);
  $('chapter-annotation-button').onclick=()=>openMainChapterNote();
  const chapterNoteIndicator=root.querySelector('[data-chapter-note-indicator]');chapterNoteIndicator?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();forceOpenChapterAnnotationTab(root,openMainChapterNote)});
  root.querySelector('[data-reader-study-notebooks]').onclick=event=>{event.preventDefault();openMainStudyNotebooks()};
  bindReaderNotebookSelect(root,()=>mainStudyNotebookContext(root),()=>openMainStudyNotebooks());
  root.addEventListener('teleios:notebooks-updated',()=>{syncReaderNotebookSelect(root,mainStudyNotebookContext(root));refreshOpenStudyNotebookSidebar(root,mainStudyNotebookContext(root))});
  root.querySelector('[data-reader-bible-search]')?.addEventListener('click',event=>{event.preventDefault();openMainBibleSearch(event.currentTarget)});
  const noteButton=$('chapter-annotation-button'),readerStatus=root.querySelector('[data-reader-status]');
  new MutationObserver(()=>{const state=passageCache[currentPassageId];noteButton.setAttribute('aria-pressed',String(!!state?.chapterNote));updateAnnotationBadge(noteButton,state,activeVerses);updateChapterNoteIndicator(root,state);refreshOpenVerseAnnotations(passageRoot);if(readerStatus)readerStatus.textContent=activeVerses.length?`${activeVerses.length} versículos · ${translationSelect.selectedOptions[0]?.textContent||translationSelect.value}`:''}).observe(passageRoot,{childList:true});
}
function handlePassageTabAction(event){
  const action=event.target instanceof Element?event.target.closest('.passage-tab-split,.remove-passage-tab'):null;
  if(!action)return;
  const tab=action.closest('.passage-tab'),reader=action.closest('.stage-bible-pane');
  if(!tab||!reader)return;
  event.preventDefault();event.stopImmediatePropagation();
  const entry=reader.dataset.independentReader==='true'
    ?reader._getPassage?.(tab.dataset.passageId)
    :passageTabs.find(item=>item.id===tab.dataset.passageId);
  if(!entry){report('Não foi possível localizar a passagem desta aba.');return}
  if(action.matches('.remove-passage-tab')){
    if(reader.dataset.independentReader==='true')reader._closePassageTab?.(entry.id);
    else closeMainPassageTab(entry.id);
    return;
  }
  window._parallelReaderSeed=entry;
  try{
    const pane=window.openWorkspacePane?.(`passage:${entry.id}`,false,reader.closest('.dock-pane'));
    pane?.root?._selectPassage?.(entry);
  }finally{delete window._parallelReaderSeed}
}
document.addEventListener('mousedown',event=>{
  if(event.button===1&&event.target.closest?.('.passage-tab'))event.preventDefault();
},true);
document.addEventListener('auxclick',event=>{
  if(event.button!==1)return;
  const tab=event.target.closest?.('.passage-tab'),reader=tab?.closest('.stage-bible-pane');
  if(!reader)return;
  event.preventDefault();event.stopImmediatePropagation();
  if(reader.dataset.independentReader==='true')reader._closePassageTab?.(tab.dataset.passageId);
  else closeMainPassageTab(tab.dataset.passageId);
},true);
function openMainChapterNote(){
  const root=$('stage-bible-pane'),button=$('chapter-annotation-button'),state=currentPassageData(),book=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===bookSelect.value),chapter=Number(chapterInput.value),id=passageId(translationSelect.value,bookSelect.value,chapter),sourceId=root.closest('.dock-pane')?.dataset.paneId||root.id;
  button.setAttribute('aria-pressed',String(!!state.chapterNote));
  updateAnnotationBadge(button,state,activeVerses);
  updateChapterNoteIndicator(root,state);
  openChapterAnnotationSidebar(root,{noteKey:`${sourceId}:${id}`,title:`${book?.name||bookSelect.value} ${chapter}`,value:state.chapterNote||'',trigger:button,getVerseData(){return {verses:activeVerses,notes:currentPassageData().notes,bookName:book?.name||bookSelect.value,chapter,passageRoot,saveNotes(){persistPassageData();updateAnnotationBadge(button,currentPassageData(),activeVerses);renderScriptureVerses(bookSelect.value,Number(chapterInput.value))}}},save(value){state.chapterNote=value;persistPassageData();button.setAttribute('aria-pressed',String(!!value));updateAnnotationBadge(button,currentPassageData(),activeVerses);updateChapterNoteIndicator(root,currentPassageData())}});
}
const lastStudyNotebookKey='canvas-biblico-last-study-notebook-v1';
function applyRememberedStudyNotebook(state){ensureStudyNotebooks(state);const profiles=state.studyNotebooks,hasContent=profile=>hasStudyNotebookContent(profile?.content);let profile=profiles.find(item=>item.id===state.activeStudyNotebookId);if(!hasContent(profile)){profile=[...profiles].reverse().find(hasContent)||profile;if(profile&&profile.id!==state.activeStudyNotebookId)switchStudyNotebook(state,profile.id)}if(!hasContent(profile)){let name='';try{name=localStorage.getItem(lastStudyNotebookKey)||''}catch{}const remembered=profiles.find(item=>item.name===name);if(remembered&&remembered.id!==state.activeStudyNotebookId){switchStudyNotebook(state,remembered.id);profile=remembered}}return profile?.name||''}
function rememberStudyNotebook(state,profileId){const profile=(state.studyNotebooks||[]).find(item=>item.id===profileId);if(profile)try{localStorage.setItem(lastStudyNotebookKey,profile.name)}catch{}}
function syncReaderNotebookSelect(root,context){
  const select=root?.querySelector?.('[data-reader-notebook-select]');
  if(!select||!context)return;
  const profiles=context.profiles();
  const activeId=context.activeId();
  const seenNames=new Set(profiles.map(profile=>profile.name.trim().toLocaleLowerCase('pt-BR')));
  const options=profiles.map(profile=>({value:profile.id,label:profile.name}));
  for(const rawName of notebookCatalog()){
    const name=String(rawName||'').trim();
    const key=name.toLocaleLowerCase('pt-BR');
    if(!name||seenNames.has(key))continue;
    seenNames.add(key);
    options.push({value:`__name__:${name}`,label:name});
  }
  options.push({value:'__manage__',label:'Gerenciar cadernos…'});
  const prevSig=[...select.options].map(opt=>`${opt.value}\0${opt.textContent}`).join('\n');
  const nextSig=options.map(opt=>`${opt.value}\0${opt.label}`).join('\n');
  if(prevSig!==nextSig){
    select.replaceChildren(...options.map(opt=>{
      const el=document.createElement('option');
      el.value=opt.value;
      el.textContent=opt.label;
      return el;
    }));
  }
  const active=profiles.find(profile=>profile.id===activeId)||profiles[0];
  select.value=active?.id||'';
  select.title=active?`Caderno ativo: ${active.name}`:'Alternar caderno de estudo';
}
function bindReaderNotebookSelect(root,getContext,openSidebar){
  const select=root?.querySelector?.('[data-reader-notebook-select]');
  if(!select||select._notebookSelectBound)return;
  select._notebookSelectBound=true;
  select.addEventListener('change',()=>{
    const value=select.value;
    const context=getContext();
    if(!context)return;
    if(value==='__manage__'){
      select.value=context.activeId()||'';
      openSidebar?.();
      return;
    }
    if(value.startsWith('__name__:')){
      const name=value.slice(9);
      const existing=context.profiles().find(profile=>profile.name.trim().toLocaleLowerCase('pt-BR')===name.trim().toLocaleLowerCase('pt-BR'));
      if(existing)context.select(existing.id);
      else context.create(name);
    }else{
      context.select(value);
    }
    syncReaderNotebookSelect(root,context);
    refreshOpenStudyNotebookSidebar(root,context);
  });
}
function mainStudyNotebookContext(root){
  const trigger=root.querySelector('[data-reader-study-notebooks]'),state=currentPassageData(),book=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===bookSelect.value),chapter=Number(chapterInput.value),id=passageId(translationSelect.value,bookSelect.value,chapter),sourceId=root.closest('.dock-pane')?.dataset.paneId||root.id;
  if(!state._notebookChosen)applyRememberedStudyNotebook(state);
  const refresh=()=>{persistPassageData();if(currentPassageId===id&&passageCache[id]===state){renderScriptureVerses(bookSelect.value,Number(chapterInput.value));root.querySelector('[data-reader-chapter-note]')?.setAttribute('aria-pressed',String(!!state.chapterNote));syncReaderNotebookSelect(root,ctx)}};
  const ctx={notebookKey:`${sourceId}:${id}`,reference:`${book?.name||bookSelect.value} ${chapter}`,trigger,profiles:()=>ensureStudyNotebooks(state),activeId:()=>{ensureStudyNotebooks(state);return state.activeStudyNotebookId},select(profileId){state._notebookChosen=true;const changed=switchStudyNotebook(state,profileId);if(changed){rememberStudyNotebook(state,profileId);clearScriptureSelection(state);scriptureUndoStack=[];scriptureRedoStack=[];refresh()}return changed},create(name){state._notebookChosen=true;const result=createStudyNotebook(state,name);if(result.ok){rememberStudyNotebook(state,state.activeStudyNotebookId);clearScriptureSelection(state);scriptureUndoStack=[];scriptureRedoStack=[];refresh()}return result},rename(name){state._notebookChosen=true;const result=renameStudyNotebook(state,name);if(result.ok){rememberStudyNotebook(state,state.activeStudyNotebookId);refresh()}return result},remove(){state._notebookChosen=true;const result=removeStudyNotebook(state);if(result.ok){rememberStudyNotebook(state,state.activeStudyNotebookId);clearScriptureSelection(state);scriptureUndoStack=[];scriptureRedoStack=[];refresh()}return result},move(targetId){state._notebookChosen=true;const result=transferStudyNotebookContent(state,targetId);if(result.ok){rememberStudyNotebook(state,targetId);clearScriptureSelection(state);scriptureUndoStack=[];scriptureRedoStack=[];refresh()}return result}};
  return ctx;
}
function openMainStudyNotebooks(){const root=$('stage-bible-pane');openStudyNotebookSidebar(root,mainStudyNotebookContext(root))}
const BIBLE_SEARCH_PAGE_SIZE=80;
function hideBibleSearchSidebar(body){
  if(!body)return;
  const sidebar=[...body.children].find(child=>child.classList.contains('bible-search-sidebar'));
  if(sidebar){sidebar.hidden=true;sidebar._bibleSearchContext?.trigger?.setAttribute('aria-expanded','false')}
  body.querySelectorAll('[data-reader-bible-search]').forEach(button=>button.setAttribute('aria-expanded','false'));
}
function findBookOptionValue(selectEl,bookId,bookName){
  if(!selectEl)return bookId;
  const normId=normalizeRef(bookId),normName=normalizeRef(bookName);
  for(const option of selectEl.options){
    if(normalizeRef(option.value)===normId||normalizeRef(option.textContent)===normName)return option.value;
  }
  return bookId;
}
function scrollSelectedVerseIntoView(container,verseNum){
  requestAnimationFrame(()=>{
    const target=container?.querySelector(`.verse-text[data-verse="${Number(verseNum)}"]`);
    if(target)target.scrollIntoView({behavior:'smooth',block:'center'});
  });
}
function mainBibleSearchContext(trigger){
  const root=$('stage-bible-pane'),book=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===bookSelect.value);
  return {
    trigger,
    getActiveVersion:()=>isOriginalVersion(translationSelect.value)?ORIGINAL_VERSION_ID:offlineVersionId(translationSelect.value),
    getCurrentBook:()=>({id:bookSelect.value,name:book?.name||bookSelect.value}),
    getCurrentChapter:()=>Math.max(1,Number(chapterInput.value)||1),
    openResult:async match=>{
      const versionVal=match.version;
      if(versionVal&&[...translationSelect.options].some(opt=>opt.value===versionVal))translationSelect.value=versionVal;
      const targetBook=findBookOptionValue(bookSelect,match.bookId,match.bookName);
      bookSelect.value=targetBook;
      chapterInput.value=match.chapter;
      selectedRange={book:targetBook,chapter:match.chapter,start:match.verse,end:match.verse,endChapter:match.chapter};
      await loadPassage(true);
      scrollSelectedVerseIntoView(passageRoot,match.verse);
    }
  };
}
function openMainBibleSearch(trigger){
  const root=$('stage-bible-pane');
  openBibleSearchSidebar(root,mainBibleSearchContext(trigger||root.querySelector('[data-reader-bible-search]')));
}
function updateBibleSearchFilterCount(sidebar){
  const badge=sidebar.querySelector('[data-bs-filter-count]');
  if(!badge)return;
  let count=0;
  for(const input of sidebar.querySelectorAll('[data-bs-rules] input[type="text"]'))if(input.value.trim())count++;
  if(sidebar.querySelector('[data-bs-exclude]')?.value.trim())count++;
  if(sidebar.querySelector('[data-bs-prox-enabled]')?.checked&&sidebar.querySelector('[data-bs-prox-a]')?.value.trim()&&sidebar.querySelector('[data-bs-prox-b]')?.value.trim())count++;
  badge.hidden=!count;
  badge.textContent=String(count);
}
function compareText(a,b){return String(a??'').localeCompare(String(b??''),'pt-BR',{numeric:true,sensitivity:'base'})}
function getFavoriteBibleSearchId(installed){
  const pref=getPreferredBibleVersion();
  if(!pref)return '';
  if(isOriginalVersion(pref))return ORIGINAL_VERSION_ID;
  const id=offlineVersionId(pref);
  return installed.some(b=>b.id===id)?id:'';
}
function syncBibleSearchInputHint(sidebar){
  const input=sidebar.querySelector('[data-bs-query]');
  if(!input)return;
  const origChecked=!!sidebar.querySelector(`[data-bs-versions] input[value="${ORIGINAL_VERSION_ID}"]:checked`);
  input.placeholder=origChecked?'Ex.: maqom, logos, H4725, שָׁלוֹם, ἀγάπη':'Ex.: amor graça';
}
function populateBibleSearchVersions(sidebar,activeVersionId){
  const container=sidebar.querySelector('[data-bs-versions]'),subtitle=sidebar.querySelector('[data-bs-subtitle]'),toggleAll=sidebar.querySelector('[data-bs-toggle-all]');
  if(!container)return;
  const previousChecked=new Set([...container.querySelectorAll('input:checked')].map(input=>input.value));
  const installed=[...(offlineBibles||[])].sort((a,b)=>compareText(bibleDisplayName(a),bibleDisplayName(b)));
  if(subtitle)subtitle.textContent=installed.length?`${installed.length} ${installed.length===1?'versão instalada':'versões instaladas'} + Original`:'Original (Hebraico / Grego)';
  if(toggleAll)toggleAll.hidden=(installed.length+1)<=1;
  container.replaceChildren();
  const favId=getFavoriteBibleSearchId(installed);
  const defaultId=favId||activeVersionId||installed[0]?.id||ORIGINAL_VERSION_ID;
  sidebar._bsDefaultVersionId=defaultId;
  const hasPrev=previousChecked.size>0&&(previousChecked.has(ORIGINAL_VERSION_ID)||installed.some(bible=>previousChecked.has(bible.id)));
  for(const bible of installed){
    const isFav=favId===bible.id;
    const label=document.createElement('label');
    label.className='bible-search-version-chip'+(isFav?' is-favorite':'');
    if(isFav)label.dataset.isFavorite='true';
    const input=document.createElement('input');
    input.type='checkbox';
    input.value=bible.id;
    input.checked=hasPrev?previousChecked.has(bible.id):(bible.id===defaultId);
    input.addEventListener('change',()=>{syncBibleSearchToggleAll(sidebar);syncBibleSearchInputHint(sidebar)});
    const code=document.createElement('span');
    code.textContent=String(bible.abbreviation||bible.id||'').toUpperCase();
    label.title=isFav?`${bibleDisplayName(bible)} (Favorita)`:bibleDisplayName(bible);
    label.append(input,code);
    if(isFav){
      const star=document.createElement('span');
      star.className='bible-search-fav-star';
      star.setAttribute('aria-label','Favorita');
      star.textContent='★';
      label.append(star);
    }
    container.append(label);
  }
  const origIsFav=favId===ORIGINAL_VERSION_ID;
  const origLabel=document.createElement('label');
  origLabel.className='bible-search-version-chip is-original'+(origIsFav?' is-favorite':'');
  if(origIsFav)origLabel.dataset.isFavorite='true';
  const origInput=document.createElement('input');
  origInput.type='checkbox';
  origInput.value=ORIGINAL_VERSION_ID;
  origInput.checked=hasPrev?previousChecked.has(ORIGINAL_VERSION_ID):(ORIGINAL_VERSION_ID===defaultId);
  origInput.addEventListener('change',()=>{syncBibleSearchToggleAll(sidebar);syncBibleSearchInputHint(sidebar)});
  const origText=document.createElement('span');
  origText.textContent='Original';
  origLabel.title=origIsFav?'Original — Hebraico / Aramaico e Grego Koiné (Favorita)':'Original — Hebraico / Aramaico e Grego Koiné';
  origLabel.append(origInput,origText);
  if(origIsFav){
    const star=document.createElement('span');
    star.className='bible-search-fav-star';
    star.setAttribute('aria-label','Favorita');
    star.textContent='★';
    origLabel.append(star);
  }
  container.append(origLabel);
  if(!container.querySelector('input:checked')){const first=container.querySelector('input');if(first)first.checked=true}
  syncBibleSearchToggleAll(sidebar);
  syncBibleSearchInputHint(sidebar);
}
function syncBibleSearchToggleAll(sidebar){
  const btn=sidebar.querySelector('[data-bs-toggle-all]');
  if(!btn)return;
  const boxes=[...sidebar.querySelectorAll('[data-bs-versions] input[type="checkbox"]')];
  const allChecked=boxes.length>0&&boxes.every(box=>box.checked);
  const favId=getFavoriteBibleSearchId(offlineBibles||[]);
  btn.textContent=allChecked?(favId?'Apenas favorita':'Apenas atual'):'Selecionar todas';
}
function populateBibleSearchBooks(sidebar,currentBookId){
  const select=sidebar.querySelector('[data-bs-scope-book]');
  if(!select)return;
  const prev=select.value;
  select.replaceChildren();
  for(const book of bibleReferenceBooks){
    const option=document.createElement('option');
    option.value=book.id;
    option.textContent=book.name;
    select.append(option);
  }
  if(prev&&[...select.options].some(opt=>opt.value===prev))select.value=prev;
  else if(currentBookId&&[...select.options].some(opt=>opt.value===currentBookId))select.value=currentBookId;
}
function syncBibleSearchScopeUI(sidebar){
  const scope=sidebar.querySelector('[data-bs-scope]')?.value||'all';
  const bookWrap=sidebar.querySelector('[data-bs-scope-book-wrap]');
  const rangeWrap=sidebar.querySelector('[data-bs-scope-range-wrap]');
  const chapterHint=sidebar.querySelector('[data-bs-scope-chapter-hint]');
  if(bookWrap)bookWrap.hidden=scope!=='book'&&scope!=='range';
  if(rangeWrap)rangeWrap.hidden=scope!=='range';
  if(chapterHint){
    const ctx=sidebar._bibleSearchContext;
    chapterHint.hidden=scope!=='chapter';
    if(scope==='chapter'&&ctx)chapterHint.textContent=`Limitado a ${ctx.getCurrentBook().name} ${ctx.getCurrentChapter()}`;
  }
  updateBibleSearchFilterCount(sidebar);
}
function addBibleSearchRuleRow(sidebar,preset={}){
  const list=sidebar.querySelector('[data-bs-rules]');
  if(!list)return;
  const row=document.createElement('div');
  row.className='bible-search-rule-row';
  const mode=document.createElement('select');
  mode.dataset.ruleMode='true';
  mode.setAttribute('aria-label','Tipo de regra');
  mode.innerHTML='<option value="all">Também deve ter</option><option value="any">Pelo menos uma de</option><option value="not">Não pode ter</option>';
  mode.value=preset.mode||'all';
  const match=document.createElement('select');
  match.dataset.ruleMatch='true';
  match.setAttribute('aria-label','Como comparar');
  match.innerHTML='<option value="whole">Palavra inteira</option><option value="prefix">Início da palavra</option><option value="suffix">Final da palavra</option><option value="contains">Trecho na palavra</option><option value="exact">Frase exata</option>';
  match.value=preset.match||'whole';
  const input=document.createElement('input');
  input.type='text';
  input.dataset.ruleText='true';
  input.placeholder='Ex.: fé esperança';
  input.value=preset.text||'';
  input.addEventListener('input',()=>updateBibleSearchFilterCount(sidebar));
  const remove=document.createElement('button');
  remove.type='button';
  remove.className='bible-search-rule-remove';
  remove.setAttribute('aria-label','Remover regra');
  remove.textContent='×';
  remove.onclick=()=>{row.remove();updateBibleSearchFilterCount(sidebar)};
  row.append(mode,match,input,remove);
  list.append(row);
  if(!preset.text)input.focus();
  updateBibleSearchFilterCount(sidebar);
}
function readBibleSearchQuery(sidebar){
  const ctx=sidebar._bibleSearchContext;
  const versionIds=[...sidebar.querySelectorAll('[data-bs-versions] input:checked')].map(input=>input.value);
  const rules=[...sidebar.querySelectorAll('[data-bs-rules] .bible-search-rule-row')].map(row=>({
    mode:row.querySelector('[data-rule-mode]').value,
    match:row.querySelector('[data-rule-match]').value,
    text:row.querySelector('[data-rule-text]').value
  })).filter(rule=>rule.text.trim());
  const scopeKind=sidebar.querySelector('[data-bs-scope]')?.value||'all';
  const scopeSelect=sidebar.querySelector('[data-bs-scope-book]');
  const curBook=ctx?.getCurrentBook?.()||{id:'',name:''};
  const curChap=ctx?.getCurrentChapter?.()||1;
  const scope={kind:scopeKind};
  if(scopeKind==='chapter'){
    scope.bookId=curBook.id;scope.bookLabel=curBook.name;scope.startChapter=curChap;
  }else if(scopeKind==='book'){
    scope.bookId=scopeSelect?.value||'';
    scope.bookLabel=scopeSelect?.selectedOptions[0]?.textContent||'';
  }else if(scopeKind==='range'){
    scope.bookId=scopeSelect?.value||'';
    scope.bookLabel=scopeSelect?.selectedOptions[0]?.textContent||'';
    scope.startChapter=Math.max(1,Number(sidebar.querySelector('[data-bs-range-start]')?.value)||1);
    scope.endChapter=Math.max(scope.startChapter,Number(sidebar.querySelector('[data-bs-range-end]')?.value)||scope.startChapter);
  }
  return {
    versionIds,
    query:sidebar.querySelector('[data-bs-query]')?.value||'',
    criteria:sidebar.querySelector('[data-bs-criteria]')?.value||'all',
    unit:sidebar.querySelector('[data-bs-unit]')?.value||'verse',
    ignoreAccents:sidebar.querySelector('[data-bs-ignore-accents]')?.checked!==false,
    exclude:sidebar.querySelector('[data-bs-exclude]')?.value||'',
    rules,
    proximity:{
      enabled:!!sidebar.querySelector('[data-bs-prox-enabled]')?.checked,
      termA:sidebar.querySelector('[data-bs-prox-a]')?.value||'',
      termB:sidebar.querySelector('[data-bs-prox-b]')?.value||'',
      matchA:sidebar.querySelector('[data-bs-prox-match-a]')?.value||'whole',
      matchB:sidebar.querySelector('[data-bs-prox-match-b]')?.value||'whole',
      relation:sidebar.querySelector('[data-bs-prox-rel]')?.value||'near',
      distance:Math.max(1,Number(sidebar.querySelector('[data-bs-prox-dist]')?.value)||5),
      unit:sidebar.querySelector('[data-bs-prox-unit]')?.value||'words'
    },
    scope
  };
}
function renderBibleSearchResults(sidebar,reset=true){
  const list=sidebar.querySelector('[data-bs-results]'),moreBtn=sidebar.querySelector('[data-bs-more]'),state=sidebar._bibleSearchResults;
  if(!list||!state)return;
  if(reset){list.replaceChildren();state.shown=0}
  const showVersionBadge=state.versionCount>1;
  const slice=state.matches.slice(state.shown,state.shown+BIBLE_SEARCH_PAGE_SIZE);
  const frag=document.createDocumentFragment();
  for(const match of slice){
    const card=document.createElement('button');
    card.type='button';
    card.className='bible-search-card';
    const meta=document.createElement('div');
    meta.className='bible-search-card-meta';
    const ref=document.createElement('strong');
    ref.textContent=`${match.bookName} ${match.chapter}:${match.verse}`;
    meta.append(ref);
    if(showVersionBadge||match.versionCode){
      const badge=document.createElement('span');
      badge.className='bible-search-version-badge';
      badge.textContent=match.versionCode;
      meta.append(badge);
    }
    const text=document.createElement('p');
    text.className='bible-search-card-text';
    appendHighlightedVerse(text,match.text,match.highlights);
    card.append(meta,text);
    card.onclick=()=>sidebar._bibleSearchContext?.openResult?.(match);
    frag.append(card);
  }
  list.append(frag);
  state.shown+=slice.length;
  if(moreBtn){
    const remaining=state.matches.length-state.shown;
    moreBtn.hidden=remaining<=0;
    if(remaining>0)moreBtn.textContent=`Mostrar mais ${Math.min(remaining,BIBLE_SEARCH_PAGE_SIZE)} resultados (${remaining} restantes)`;
  }
}
function resolveOriginalSearchPreviewVersion(ptVersionIds){
  if(ptVersionIds?.length)return `offline:${ptVersionIds[0]}`;
  const pref=getPreferredBibleVersion();
  if(pref&&!isOriginalVersion(pref)){
    const prefId=offlineVersionId(pref);
    if(offlineBibles.some(b=>b.id===prefId))return `offline:${prefId}`;
  }
  const cur=translationSelect.value;
  if(cur&&!isOriginalVersion(cur)&&offlineBibles.some(b=>`offline:${b.id}`===cur))return cur;
  return offlineBibles[0]?`offline:${offlineBibles[0].id}`:ORIGINAL_VERSION_ID;
}
function renderBibleSearchOriginalEntry(sidebar,entry,ptVersionIds,bookFilter){
  const origHost=sidebar.querySelector('[data-bs-original-host]');
  if(!origHost)return;
  if(!entry){
    origHost.hidden=true;
    origHost.replaceChildren();
    return;
  }
  const previewVersion=resolveOriginalSearchPreviewVersion(ptVersionIds);
  const onNavigate=(book0,chapter,verse,ver)=>{
    const bookRow=bibleReferenceBooks[book0];
    if(!bookRow)return;
    const bookId=apiBooks.find(a=>normalizeRef(a.name)===normalizeRef(bookRow.name))?.abbrev?.pt||bookRow.id.toLowerCase();
    const targetVersion=ver&&!isOriginalVersion(ver)?ver:previewVersion;
    sidebar._bibleSearchContext?.openResult?.({
      version:isOriginalVersion(targetVersion)?ORIGINAL_VERSION_ID:targetVersion,
      bookId,
      bookName:bookRow.name,
      chapter:Number(chapter),
      verse:Number(verse)
    });
  };
  window.renderOriginalSearchWord?.(origHost,entry,{version:previewVersion,bookFilter,onNavigate});
}
function renderBibleSearchSuggestions(sidebar,exactMatches,suggestions,selectedCode,onSelect){
  const box=sidebar.querySelector('[data-bs-suggestions]');
  if(!box)return;
  const others=exactMatches.slice(1);
  const hasMultipleExact=exactMatches.length>1;
  const items=[...exactMatches,...suggestions.filter(s=>!exactMatches.some(e=>e.strongs===s.strongs))];
  const chipsToShow=exactMatches.length?items.slice(0,12):suggestions.slice(0,12);
  if(!chipsToShow.length||(exactMatches.length===1&&!suggestions.length)){
    box.hidden=true;
    box.replaceChildren();
    return;
  }
  box.hidden=false;
  const labelText=exactMatches.length
    ?(hasMultipleExact?'Resultados relacionados / Você quis dizer:':'Você quis dizer:')
    :'Você quis dizer:';
  box.innerHTML='';
  const heading=document.createElement('span');
  heading.className='bible-search-suggestions-label';
  heading.textContent=labelText;
  const list=document.createElement('div');
  list.className='bible-search-suggestions-list';
  for(const item of chipsToShow){
    const btn=document.createElement('button');
    btn.type='button';
    const isAct=item.strongs===selectedCode;
    btn.className='bible-search-suggestion-chip'+(isAct?' is-active':'');
    btn.setAttribute('aria-pressed',String(isAct));
    const isRtl=item.dir==='rtl';
    btn.innerHTML=
      `<span class="${isRtl?'is-hebrew':'is-greek'}" dir="${isRtl?'rtl':'ltr'}">${escapeHtml(item.lemma||item.text)}</span>`+
      (item.translit?` <span class="bs-sugg-xlit">${escapeHtml(item.translit)}</span>`:'')+
      ` <span class="bs-sugg-code">${escapeHtml(item.strongs)}</span>`+
      (item.gloss?` <span class="bs-sugg-gloss">· ${escapeHtml(item.gloss)}</span>`:'');
    btn.onclick=()=>onSelect(item);
    list.append(btn);
  }
  box.append(heading,list);
}
async function runBibleSearch(sidebar){
  const statusEl=sidebar.querySelector('[data-bs-status]'),summaryEl=sidebar.querySelector('[data-bs-summary]'),list=sidebar.querySelector('[data-bs-results]'),moreBtn=sidebar.querySelector('[data-bs-more]');
  const origHost=sidebar.querySelector('[data-bs-original-host]'),suggBox=sidebar.querySelector('[data-bs-suggestions]');
  if(!statusEl||!list)return;
  if(!offlineBibles.length){
    offlineBibles=await readOfflineBibles();
    populateBibleSearchVersions(sidebar,sidebar._bibleSearchContext?.getActiveVersion?.());
  }
  const query=readBibleSearchQuery(sidebar);
  if(!query.versionIds.length){
    statusEl.textContent='Selecione pelo menos uma versão para pesquisar.';
    if(summaryEl){summaryEl.textContent='';summaryEl.hidden=true}
    if(origHost){origHost.hidden=true;origHost.replaceChildren()}
    if(suggBox){suggBox.hidden=true;suggBox.replaceChildren()}
    list.replaceChildren();
    if(moreBtn)moreBtn.hidden=true;
    return;
  }
  const wantsOriginal=query.versionIds.includes(ORIGINAL_VERSION_ID);
  const ptVersionIds=query.versionIds.filter(id=>id!==ORIGINAL_VERSION_ID);
  const rawQ=String(query.query||'').trim();
  const looksLikeOriginal=/[\u0590-\u05FF\u0370-\u03FF\u1F00-\u1FFF]/.test(rawQ)||/^[HG]\s*\d{1,5}$/i.test(rawQ);
  const runOriginal=wantsOriginal||looksLikeOriginal;

  if(!rawQ&&!hasSearchInput(query)){
    statusEl.textContent='Digite uma palavra, frase ou adicione um critério para pesquisar.';
    if(summaryEl){summaryEl.textContent='';summaryEl.hidden=true}
    if(origHost){origHost.hidden=true;origHost.replaceChildren()}
    if(suggBox){suggBox.hidden=true;suggBox.replaceChildren()}
    list.replaceChildren();
    if(moreBtn)moreBtn.hidden=true;
    return;
  }
  if(!runOriginal&&!offlineBibles.length){
    statusEl.textContent='Baixe ao menos uma versão bíblica ou selecione Original para pesquisar.';
    if(summaryEl){summaryEl.textContent='';summaryEl.hidden=true}
    list.replaceChildren();
    if(moreBtn)moreBtn.hidden=true;
    return;
  }

  const req=(sidebar._bsReqSerial=(sidebar._bsReqSerial||0)+1);
  statusEl.textContent='Pesquisando…';
  if(summaryEl){summaryEl.textContent='';summaryEl.hidden=true}
  if(origHost){origHost.hidden=true;origHost.replaceChildren()}
  if(suggBox){suggBox.hidden=true;suggBox.replaceChildren()}
  list.replaceChildren();
  if(moreBtn)moreBtn.hidden=true;
  await new Promise(resolve=>requestAnimationFrame(resolve));
  if(req!==sidebar._bsReqSerial)return;

  let origResult=null;
  let selectedOrigEntry=null;
  let ptResult=null;
  const bookFilter=query.scope?.kind==='book'&&query.scope.bookId
    ?String(bibleReferenceBooks.findIndex(b=>b.id===query.scope.bookId||normalizeRef(b.name)===normalizeRef(query.scope.bookLabel||'')))
    :'all';
  const safeBookFilter=bookFilter==='-1'?'all':bookFilter;

  if(runOriginal&&rawQ){
    try{
      const langFilter=query.scope?.kind==='ot'?'ot':query.scope?.kind==='nt'?'nt':'all';
      origResult=await searchOriginalLexicon(rawQ,{maxMatches:12,maxSuggestions:10,langFilter});
      if(req!==sidebar._bsReqSerial)return;
      selectedOrigEntry=origResult.exactMatches[0]||null;
    }catch(err){
      if(req!==sidebar._bsReqSerial)return;
      statusEl.textContent=err?.message||'Não foi possível carregar o léxico original.';
    }
  }

  if(ptVersionIds.length&&hasSearchInput(query)&&offlineBibles.length){
    ptResult=searchInstalledBibles(offlineBibles,{...query,versionIds:ptVersionIds},{maxResults:600});
  }

  const statusParts=[];
  if(origResult){
    if(selectedOrigEntry){
      statusParts.push(`Original: ${selectedOrigEntry.lemma||selectedOrigEntry.text} (${selectedOrigEntry.strongs})`);
      renderBibleSearchOriginalEntry(sidebar,selectedOrigEntry,ptVersionIds,safeBookFilter);
    }else if(origResult.suggestions.length){
      statusParts.push(`Nenhum termo exato para “${rawQ}” no original`);
    }else{
      statusParts.push(`Nenhuma palavra encontrada no original para “${rawQ}”`);
    }
    const selectChip=entry=>{
      selectedOrigEntry=entry;
      renderBibleSearchOriginalEntry(sidebar,entry,ptVersionIds,safeBookFilter);
      renderBibleSearchSuggestions(sidebar,origResult.exactMatches,origResult.suggestions,entry.strongs,selectChip);
      const nextParts=[`Original: ${entry.lemma||entry.text} (${entry.strongs})`];
      if(ptResult)nextParts.push(`${ptResult.totalMatches} ${ptResult.totalMatches===1?'versículo':'versículos'} em PT`);
      statusEl.textContent=nextParts.join(' · ');
    };
    renderBibleSearchSuggestions(sidebar,origResult.exactMatches,origResult.suggestions,selectedOrigEntry?.strongs||'',selectChip);
  }

  if(ptResult){
    sidebar._bibleSearchResults={...ptResult,versionCount:ptVersionIds.length,shown:0};
    if(summaryEl){summaryEl.textContent=ptResult.summary||'';summaryEl.hidden=!ptResult.summary}
    if(ptResult.totalMatches){
      const unitWord=ptResult.totalMatches===1?'versículo encontrado':'versículos encontrados';
      statusParts.push(ptResult.truncated
        ?`${ptResult.totalMatches} ${unitWord} (mostrando os primeiros ${ptResult.matches.length})`
        :`${ptResult.totalMatches} ${unitWord}`);
      renderBibleSearchResults(sidebar,true);
    }else if(!origResult){
      statusEl.textContent='Nenhum versículo encontrado com esses critérios.';
      list.innerHTML='<p class="bible-search-empty">Tente ampliar o escopo, remover uma regra ou ativar “Ignorar acentos e maiúsculas”.</p>';
      return;
    }else{
      statusParts.push('0 versículos nas versões selecionadas');
    }
  }else if(origResult&&!selectedOrigEntry&&!origResult.suggestions.length){
    list.innerHTML='<p class="bible-search-empty">Tente buscar pelo código Strong (ex.: H4725, G3056), transliteração (ex.: maqom, shalom, logos, agape) ou diretamente em hebraico/grego.</p>';
  }

  if(statusParts.length)statusEl.textContent=statusParts.join(' · ');
}
const BIBLE_SEARCH_CRITERIA_HELP={
  all:'Encontra trechos com todas as palavras digitadas, em qualquer ordem. Ex.: “amor graça”.',
  any:'Encontra trechos com pelo menos uma das palavras digitadas. Ex.: “fé esperança”.',
  exact:'Encontra exatamente a sequência digitada, na mesma ordem. Ex.: “Deus amou”.',
  prefix:'Encontra palavras que começam com o texto digitado. Ex.: “am” → amor, amar, amigo.',
  suffix:'Encontra palavras que terminam com o texto digitado. Ex.: “ção” → oração, salvação.',
  contains:'Encontra o texto em qualquer parte da palavra. Ex.: “or” → amor, coração, orar.'
};
const BIBLE_SEARCH_UNIT_HELP={
  verse:'Todas as palavras precisam aparecer dentro do mesmo versículo.',
  chapter:'As palavras podem aparecer em versículos diferentes, desde que no mesmo capítulo.'
};
function updateBibleSearchHelpers(panel){
  const criteria=panel.querySelector('[data-bs-criteria]')?.value||'all';
  const unit=panel.querySelector('[data-bs-unit]')?.value||'verse';
  const criteriaHelp=panel.querySelector('[data-bs-criteria-help]');
  const unitHelp=panel.querySelector('[data-bs-unit-help]');
  if(criteriaHelp)criteriaHelp.textContent=BIBLE_SEARCH_CRITERIA_HELP[criteria]||'';
  if(unitHelp)unitHelp.textContent=BIBLE_SEARCH_UNIT_HELP[unit]||'';
}
function buildBibleSearchFormMarkup({allowCurrentChapter=true}={}){
  const currentChapterOption=allowCurrentChapter?'<option value="chapter">Capítulo atual</option>':'';
  return `<form class="bible-search-form" data-bs-form>
    <section class="bible-search-section">
      <div class="bible-search-label-row"><span>Versões</span><button type="button" class="bible-search-link-btn" data-bs-toggle-all hidden>Selecionar todas</button></div>
      <div class="bible-search-versions" data-bs-versions role="group" aria-label="Versões bíblicas para pesquisar"></div>
    </section>
    <label class="bible-search-field"><span>O que você procura?</span>
      <div class="bible-search-input-row">
        <input type="search" data-bs-query placeholder="Ex.: amor graça" autocomplete="off">
        <button type="submit" class="primary">Pesquisar</button>
      </div>
    </label>
    <details class="bible-search-options-collapse" data-bs-options open>
      <summary><span>Opções e filtros</span><span class="bible-search-options-summary" data-bs-options-summary></span></summary>
      <div class="bible-search-options-body">
    <div class="bible-search-field-stack">
      <label class="bible-search-field"><span>Como comparar as palavras</span>
        <select data-bs-criteria>
          <option value="all">Todas as palavras (qualquer ordem)</option>
          <option value="any">Qualquer uma das palavras</option>
          <option value="exact">Frase exata (na mesma ordem)</option>
          <option value="prefix">Início da palavra</option>
          <option value="suffix">Final da palavra</option>
          <option value="contains">Trecho dentro da palavra</option>
        </select>
      </label>
      <p class="bible-search-help" data-bs-criteria-help>${BIBLE_SEARCH_CRITERIA_HELP.all}</p>
    </div>
    <div class="bible-search-field-stack">
      <label class="bible-search-field"><span>Onde as palavras devem estar</span>
        <select data-bs-unit>
          <option value="verse">No mesmo versículo</option>
          <option value="chapter">No mesmo capítulo</option>
        </select>
      </label>
      <p class="bible-search-help" data-bs-unit-help>${BIBLE_SEARCH_UNIT_HELP.verse}</p>
    </div>
    <div class="bible-search-subsection">
      <label class="bible-search-field"><span>Limitar busca a</span>
        <select data-bs-scope>
          <option value="all">Bíblia inteira</option>
          <option value="ot">Antigo Testamento</option>
          <option value="nt">Novo Testamento</option>
          ${currentChapterOption}
          <option value="book">Um livro específico</option>
          <option value="range">Intervalo de capítulos</option>
        </select>
      </label>
      <p class="bible-search-help" data-bs-scope-chapter-hint hidden></p>
      <label class="bible-search-field" data-bs-scope-book-wrap hidden><span>Livro</span><select data-bs-scope-book></select></label>
      <div class="bible-search-grid" data-bs-scope-range-wrap hidden>
        <label class="bible-search-field"><span>Do capítulo</span><input type="number" data-bs-range-start min="1" value="1"></label>
        <label class="bible-search-field"><span>Ao capítulo</span><input type="number" data-bs-range-end min="1" value="3"></label>
      </div>
    </div>
    <label class="bible-search-check"><input type="checkbox" data-bs-ignore-accents checked><span>Ignorar acentos e maiúsculas <small class="bible-search-inline-hint">(ex.: “fe” encontra “Fé”)</small></span></label>
    <details class="bible-search-filters">
      <summary><span>Filtros avançados</span><span class="bible-search-filter-count" data-bs-filter-count hidden>0</span></summary>
      <div class="bible-search-filters-body">
        <label class="bible-search-field"><span>Não mostrar se contiver</span><input type="text" data-bs-exclude placeholder="Ex.: medo dúvida" autocomplete="off"><small class="bible-search-help">Separe palavras por espaço ou vírgula para excluir resultados que tenham qualquer uma delas.</small></label>
        <div class="bible-search-subsection">
          <div class="bible-search-label-row"><span>Outras combinações</span><button type="button" class="bible-search-link-btn" data-bs-add-rule>+ Adicionar regra</button></div>
          <p class="bible-search-help">Adicione regras extras para refinar a busca. Ex.: “Pelo menos uma de: fé esperança”.</p>
          <div class="bible-search-rules" data-bs-rules></div>
        </div>
        <div class="bible-search-subsection">
          <label class="bible-search-check"><input type="checkbox" data-bs-prox-enabled><span>Palavras próximas uma da outra</span></label>
          <p class="bible-search-help">Encontra duas palavras quando aparecem próximas (ex.: “fé” perto de “obras”, em até 5 palavras).</p>
          <div class="bible-search-proximity" data-bs-prox-panel hidden>
            <div class="bible-search-grid">
              <input type="text" data-bs-prox-a placeholder="Primeira palavra" aria-label="Primeira palavra" autocomplete="off">
              <select data-bs-prox-rel aria-label="Relação de posição">
                <option value="near">Perto de</option>
                <option value="before">Antes de</option>
                <option value="after">Depois de</option>
              </select>
            </div>
            <div class="bible-search-grid">
              <input type="text" data-bs-prox-b placeholder="Segunda palavra" aria-label="Segunda palavra" autocomplete="off">
              <div class="bible-search-distance-row">
                <span>em até</span>
                <input type="number" data-bs-prox-dist min="1" max="200" value="5" aria-label="Distância máxima">
                <select data-bs-prox-unit aria-label="Unidade de distância">
                  <option value="words">palavras</option>
                  <option value="verses">versículos</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>
    </details>
    <div class="bible-search-form-actions">
      <button type="button" class="quiet-button" data-bs-clear>Limpar filtros</button>
    </div>
      </div>
    </details>
  </form>`;
}
function buildBibleSearchResultsMarkup(){
  return `<div class="bible-search-status-bar">
    <p class="bible-search-status" data-bs-status role="status" aria-live="polite">Escolha uma ou mais versões e informe o que deseja pesquisar.</p>
    <p class="bible-search-summary" data-bs-summary hidden></p>
  </div>
  <div class="bible-search-suggestions" data-bs-suggestions hidden></div>
  <div class="original-panel-embedded" data-bs-original-host hidden></div>
  <div class="bible-search-results" data-bs-results role="list" aria-label="Resultados da pesquisa"></div>
  <button type="button" class="quiet-button bible-search-more" data-bs-more hidden>Mostrar mais resultados</button>`;
}
function wireBibleSearchPanel(panel){
  const optionsDetails=panel.querySelector('[data-bs-options]');
  if(optionsDetails&&window.innerWidth<=768)optionsDetails.open=false;
  panel.querySelector('[data-bs-form]').addEventListener('submit',event=>{
    event.preventDefault();
    if(optionsDetails&&window.innerWidth<=768)optionsDetails.open=false;
    void runBibleSearch(panel);
  });
  panel.querySelector('[data-bs-clear]').onclick=()=>clearBibleSearchForm(panel);
  panel.querySelector('[data-bs-add-rule]').onclick=()=>addBibleSearchRuleRow(panel);
  panel.querySelector('[data-bs-more]').onclick=()=>renderBibleSearchResults(panel,false);
  panel.querySelector('[data-bs-criteria]').addEventListener('change',()=>updateBibleSearchHelpers(panel));
  panel.querySelector('[data-bs-unit]').addEventListener('change',()=>updateBibleSearchHelpers(panel));
  panel.querySelector('[data-bs-toggle-all]').onclick=()=>{
    const boxes=[...panel.querySelectorAll('[data-bs-versions] input[type="checkbox"]')];
    const allChecked=boxes.length>0&&boxes.every(box=>box.checked);
    const favId=getFavoriteBibleSearchId(offlineBibles||[]);
    const keepId=favId||panel._bsDefaultVersionId||panel._bibleSearchContext?.getActiveVersion?.();
    if(allChecked){
      let kept=false;
      for(const box of boxes){box.checked=keepId?box.value===keepId:false;if(box.checked)kept=true}
      if(!kept&&boxes[0])boxes[0].checked=true;
    }else{
      for(const box of boxes)box.checked=true;
    }
    syncBibleSearchToggleAll(panel);
    syncBibleSearchInputHint(panel);
  };
  panel.querySelector('[data-bs-prox-enabled]').addEventListener('change',event=>{
    panel.querySelector('[data-bs-prox-panel]').hidden=!event.target.checked;
    updateBibleSearchFilterCount(panel);
  });
  panel.querySelector('[data-bs-exclude]').addEventListener('input',()=>updateBibleSearchFilterCount(panel));
  panel.querySelector('[data-bs-prox-a]').addEventListener('input',()=>updateBibleSearchFilterCount(panel));
  panel.querySelector('[data-bs-prox-b]').addEventListener('input',()=>updateBibleSearchFilterCount(panel));
  panel.querySelector('[data-bs-scope]').addEventListener('change',()=>syncBibleSearchScopeUI(panel));
  updateBibleSearchHelpers(panel);
}
function clearBibleSearchForm(sidebar){
  sidebar.querySelector('[data-bs-query]').value='';
  sidebar.querySelector('[data-bs-criteria]').value='all';
  sidebar.querySelector('[data-bs-unit]').value='verse';
  sidebar.querySelector('[data-bs-ignore-accents]').checked=true;
  sidebar.querySelector('[data-bs-exclude]').value='';
  sidebar.querySelector('[data-bs-rules]').replaceChildren();
  sidebar.querySelector('[data-bs-prox-enabled]').checked=false;
  sidebar.querySelector('[data-bs-prox-panel]').hidden=true;
  sidebar.querySelector('[data-bs-prox-a]').value='';
  sidebar.querySelector('[data-bs-prox-b]').value='';
  sidebar.querySelector('[data-bs-prox-rel]').value='near';
  sidebar.querySelector('[data-bs-prox-dist]').value='5';
  sidebar.querySelector('[data-bs-prox-unit]').value='words';
  sidebar.querySelector('[data-bs-scope]').value='all';
  updateBibleSearchHelpers(sidebar);
  syncBibleSearchScopeUI(sidebar);
  sidebar.querySelector('[data-bs-results]').replaceChildren();
  const suggBox=sidebar.querySelector('[data-bs-suggestions]');if(suggBox){suggBox.hidden=true;suggBox.replaceChildren()}
  const origHost=sidebar.querySelector('[data-bs-original-host]');if(origHost){origHost._origOccSerial=(origHost._origOccSerial||0)+1;origHost.hidden=true;origHost.replaceChildren()}
  const moreBtn=sidebar.querySelector('[data-bs-more]');if(moreBtn)moreBtn.hidden=true;
  const summaryEl=sidebar.querySelector('[data-bs-summary]');if(summaryEl){summaryEl.textContent='';summaryEl.hidden=true}
  sidebar.querySelector('[data-bs-status]').textContent='Escolha uma ou mais versões e informe o que deseja pesquisar.';
  sidebar._bibleSearchResults=null;
  sidebar.querySelector('[data-bs-query]').focus();
}
function openBibleSearchSidebar(reader,context){
  const body=reader.closest('.dock-pane-body');if(!body)return;
  let sidebar=[...body.children].find(child=>child.classList.contains('bible-search-sidebar'));
  if(!sidebar){
    sidebar=document.createElement('aside');
    sidebar.className='bible-search-sidebar';
    sidebar.hidden=true;
    sidebar.setAttribute('aria-label','Pesquisar na Bíblia');
    sidebar.innerHTML=`<header><div><strong>Pesquisar na Bíblia</strong><span data-bs-subtitle>Versões instaladas</span></div><button type="button" data-bible-search-close aria-label="Fechar pesquisa">×</button></header><div class="bible-search-body">${buildBibleSearchFormMarkup({allowCurrentChapter:true})}${buildBibleSearchResultsMarkup()}</div>`;
    body.append(sidebar);
    sidebar.querySelector('[data-bible-search-close]').onclick=()=>{sidebar.hidden=true;sidebar._bibleSearchContext?.trigger?.setAttribute('aria-expanded','false')};
    wireBibleSearchPanel(sidebar);
  }
  const opening=sidebar.hidden;
  if(opening){
    hideNoteVersePreview();
    for(const child of body.children){
      if(child===sidebar)continue;
      if(child.classList.contains('chapter-annotation-sidebar')){closeAnnotationReferenceView(child,false);child.hidden=true;child._chapterNoteContext?.trigger?.setAttribute('aria-expanded','false')}
      if(child.classList.contains('scripture-note-sidebar')){closeAnnotationReferenceView(child,false);child.hidden=true;child._scriptureNoteContext?.trigger?.setAttribute('aria-expanded','false')}
      if(child.classList.contains('study-notebook-sidebar')){child.hidden=true;child._studyNotebookContext?.trigger?.setAttribute('aria-expanded','false')}
      if(child.classList.contains('shared-highlight-preset-sidebar'))child.hidden=true;
    }
    body.querySelectorAll('[data-open-highlight-presets]').forEach(button=>button.setAttribute('aria-expanded','false'));
  }
  sidebar._bibleSearchContext=context;
  sidebar.hidden=!opening;
  context.trigger?.setAttribute('aria-expanded',String(opening));
  if(!opening)return;
  populateBibleSearchVersions(sidebar,context.getActiveVersion?.());
  populateBibleSearchBooks(sidebar,context.getCurrentBook?.()?.id);
  updateBibleSearchHelpers(sidebar);
  syncBibleSearchScopeUI(sidebar);
  sidebar.querySelector('[data-bs-query]')?.focus();
}
function closeBibleSearchLibrary(){
  const screen=document.querySelector('#bible-search-library-dialog');
  if(screen)screen.hidden=true;
  document.body.classList.remove('bible-search-library-open');
  syncUnifiedHeaderActiveNav();
}
async function openBibleSearchLibrary(){
  closeStudyNotebookLibrary();
  closeAllHeaderDrawers();
  let screen=document.querySelector('#bible-search-library-dialog');
  if(!screen){
    screen=document.createElement('section');
    screen.id='bible-search-library-dialog';
    screen.className='sermon-library-screen bible-search-library-screen';
    screen.hidden=true;
    screen.setAttribute('aria-labelledby','bible-search-library-title');
    screen.innerHTML=`<div class="sermon-library-shell"><header class="library-header"><a href="#" class="library-brand" data-bs-library-close><img src="./assets/teleios-icon.png" alt="" class="library-brand-icon"><span class="library-brand-label">Téleios</span></a><div class="library-header-actions"><span class="bible-search-library-subtitle" data-bs-subtitle>Versões instaladas</span></div></header><main class="sermon-library-main bible-search-library-main"><div class="bible-search-library-heading"><h1 id="bible-search-library-title">Pesquisar na Bíblia</h1><p class="library-intro">Busque palavras, frases ou combinações em todas as versões baixadas, sem precisar abrir o leitor primeiro.</p></div><div class="bible-search-library-layout"><section class="bible-search-library-controls" aria-label="Opções de pesquisa">${buildBibleSearchFormMarkup({allowCurrentChapter:false})}</section><section class="bible-search-library-results" aria-label="Resultados da pesquisa">${buildBibleSearchResultsMarkup()}</section></div></main></div>`;
    document.body.append(screen);
    attachUnifiedHeaderToOverlay(screen,'bible-search-header-nav');
    wireBibleSearchPanel(screen);
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&!screen.hidden&&!document.querySelector('dialog[open]')&&!screen.querySelector('.library-header-nav.is-open')){
        event.preventDefault();
        closeBibleSearchLibrary();
      }
    });
  }
  screen._bibleSearchContext={
    getActiveVersion:()=>isOriginalVersion(translationSelect.value)?ORIGINAL_VERSION_ID:(offlineVersionId(translationSelect.value)||offlineBibles[0]?.id||ORIGINAL_VERSION_ID),
    getCurrentBook:()=>({id:'',name:''}),
    getCurrentChapter:()=>1,
    openResult:async match=>{
      closeBibleSearchLibrary();
      openStandaloneBible(false);
      if(!offlineBibles.length)offlineBibles=await readOfflineBibles();
      const versionVal=match.version;
      if(versionVal&&[...translationSelect.options].some(opt=>opt.value===versionVal))translationSelect.value=versionVal;
      const targetBook=findBookOptionValue(bookSelect,match.bookId,match.bookName);
      bookSelect.value=targetBook;
      chapterInput.value=match.chapter;
      selectedRange={book:targetBook,chapter:match.chapter,start:match.verse,end:match.verse,endChapter:match.chapter};
      await loadPassage(false);
      scrollSelectedVerseIntoView(passageRoot,match.verse);
    }
  };
  if(!offlineBibles.length)offlineBibles=await readOfflineBibles();
  populateBibleSearchVersions(screen,screen._bibleSearchContext.getActiveVersion?.());
  populateBibleSearchBooks(screen,'');
  updateBibleSearchHelpers(screen);
  syncBibleSearchScopeUI(screen);
  screen.hidden=false;
  document.body.classList.add('bible-search-library-open');
  syncUnifiedHeaderActiveNav('search');
  screen.querySelector('[data-bs-query]')?.focus();
}
function navigateMainBibleChapter(direction){
  const chapter=Number(chapterInput.value)||1,nextChapter=chapter+direction,book=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===bookSelect.value);
  if(nextChapter<1||book?.chapters&&nextChapter>book.chapters)return false;
  chapterInput.value=nextChapter;
  if(!selectedRange||nextChapter<selectedRange.chapter||nextChapter>(selectedRange.endChapter||selectedRange.chapter))selectedRange=null;
  loadPassage(true);
  return true;
}
function handleBibleShortcut(event){
  if(!event.altKey||event.ctrlKey||event.metaKey||event.repeat||document.querySelector('dialog[open]')||document.body.classList.contains('sermon-library-open'))return;
  const activeReader=document.querySelector('.dock-pane.dock-pane-focused .stage-bible-pane');
  if(!activeReader||!activeReader.getClientRects().length)return;
  if(event.target instanceof HTMLElement&&(event.target.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)))return;
  const key=event.key.toLowerCase();
  if(key!=='b'&&key!=='arrowleft'&&key!=='arrowright')return;
  event.preventDefault();
  if(key==='b')activeReader._openPassagePicker?.();
  else activeReader._navigateBibleChapter?.(key==='arrowleft'?-1:1);
}
document.addEventListener('keydown',handleBibleShortcut,true);
function renderParallelPassage(root,entry){
  const source=$('stage-bible-pane');if(!source){root.textContent='Leitor bíblico indisponível.';return}
  root.className='stage-bible-pane independent-reader-pane';root.innerHTML=source.innerHTML;root.dataset.independentReader='true';
  bindPassagePaneClose(root);
  const idPrefix=`${root.id}-`,ids=new Map();
  root.querySelectorAll('[id]').forEach(element=>{const original=element.id;ids.set(original,`${idPrefix}${original}`);element.dataset.readerCopyId=original;element.id=ids.get(original)});
  root.querySelectorAll('*').forEach(element=>{for(const attribute of ['for','list','form','aria-labelledby','aria-describedby','aria-controls','aria-owns','aria-activedescendant']){const value=element.getAttribute(attribute);if(value)element.setAttribute(attribute,value.split(/\s+/).map(id=>ids.get(id)||id).join(' '));}const href=element.getAttribute('href');if(href?.startsWith('#')&&ids.has(href.slice(1)))element.setAttribute('href',`#${ids.get(href.slice(1))}`)});
  const $reader=id=>root.querySelector(`[data-reader-copy-id="${id}"]`),versionSelect=$reader('translation'),bookSelect=$reader('book'),chapterInput=$reader('chapter'),passageRoot=$reader('passage-text'),tabsRoot=$reader('passage-tabs'),title=$reader('passage-title'),badge=$reader('translation-badge'),referenceInput=$reader('reference-input'),status=document.createElement('span'),rangeInput=root.querySelector('[data-bible-zoom]'),zoomOutput=root.querySelector('[data-bible-zoom-value]'),noteButton=$reader('chapter-annotation-button');

  const seed=window._parallelReaderSeed||entry||passageTabs.find(tab=>tab.id===currentPassageId)||passageTabs[0],panelId=root.closest('.dock-pane')?.dataset.paneId||root.id,storageKey=seed?.readerStorageKey||`canvas-biblico-independent-reader-v1:${panelId}:${seed?.id||'default'}`;
  let saved=null;try{saved=JSON.parse(localStorage.getItem(storageKey)||'null')}catch{}
  root._translationComparisonContext=()=>({version:versionSelect.value,book:bookSelect.value,chapter:Number(chapterInput.value),range:selectedRange,verses:activeVerses.map(item=>({number:Number(item.number),text:String(item.text||'')}))});
  let localTabs=Array.isArray(saved?.tabs)?saved.tabs:[],activeId=saved?.activeId||'',localCache=saved?.cache&&typeof saved.cache==='object'?saved.cache:{},activeVerses=[],selectedRange=null,requestSerial=0,pendingRanges=[],undoStack=[],redoStack=[],footnoteTargets=[],multiRanges=[];
  {let _deduped=false;for(const data of Object.values(localCache)){if(data?.notes&&typeof data.notes==='object')if(deduplicateLinkedNotes(data.notes))_deduped=true}if(_deduped)try{localStorage.setItem(storageKey,JSON.stringify({tabs:localTabs,activeId,cache:localCache,zoom:rangeInput?.value}))}catch{}}
  if(!localTabs.length){const initial=seed?{...seed}:{version:resolvePreferredBibleVersion(translationSelect.value),book:bookSelect.value,chapter:Number(chapterInput.value)||3,label:`${bookSelect.selectedOptions[0]?.textContent||'João'} ${chapterInput.value||3}`};initial.version=initial.version||resolvePreferredBibleVersion(versionSelect.value)||versionSelect.value||'nvi';initial.book=initial.book||bookSelect.value||'jo';initial.chapter=Number(initial.chapter)||Number(chapterInput.value)||3;initial.id=passageId(initial.version,initial.book,initial.chapter);localTabs=[initial];activeId=initial.id}
  if(seed){const savedSeed=localTabs.find(tab=>tab.id===seed.id);if(savedSeed)Object.assign(savedSeed,{...seed,range:seed.range||null});else localTabs.push({...seed,range:seed.range||null});activeId=seed.id}
  if(!localTabs.some(tab=>tab.id===activeId))activeId=localTabs[0]?.id||'';
  const currentTab=()=>localTabs.find(tab=>tab.id===activeId),currentData=()=>{const key=passageId(versionSelect.value,bookSelect.value,Number(chapterInput.value)),data=localCache[key]||(localCache[key]={breaks:[],marks:{},notes:{},selected:[]});if(typeof data.chapterNote!=='string')data.chapterNote='';return data};
  root.addEventListener('teleios:notebooks-updated',()=>{try{const updated=JSON.parse(localStorage.getItem(storageKey));if(updated?.cache)localCache=updated.cache;renderVerses();const nbCtx=localStudyNotebookContext(root.querySelector('[data-reader-study-notebooks]'));syncReaderNotebookSelect(root,nbCtx);refreshOpenStudyNotebookSidebar(root,nbCtx)}catch{}});
  function persistLocal(){for(const data of Object.values(localCache))syncStudyNotebookContent(data);try{localStorage.setItem(storageKey,JSON.stringify({tabs:localTabs,activeId,cache:localCache,zoom:rangeInput.value}))}catch{}}
  function setStatus(message){status.textContent=message}
  function bookFor(id){return apiBooks.find(book=>(book.abbrev?.pt||book.abbrev)===id)}
  function updateHeader(){const book=bookFor(bookSelect.value),bookName=book?.name||bookSelect.value,chapter=Number(chapterInput.value)||1,option=versionSelect.selectedOptions[0],noteState=currentData(),id=passageId(versionSelect.value,bookSelect.value,chapter),prevDisabled=chapter<=1,nextDisabled=!!book?.chapters&&chapter>=book.chapters;title.textContent=`${bookName} ${chapter}`;applyBibleBadgeLabel(badge,option?.textContent||versionSelect.value,versionSelect.value);referenceInput.value=readableReference(bookShortName(book||{name:bookName}),chapter,selectedRange?.start,selectedRange?.end,selectedRange?.endChapter||chapter);$reader('chapter-prev').disabled=prevDisabled;$reader('chapter-next').disabled=nextDisabled;syncMobileChapterNav(root,prevDisabled,nextDisabled);noteButton.setAttribute('aria-pressed',String(!!noteState.chapterNote));updateChapterNoteIndicator(root,noteState);updateAnnotationBadge(noteButton,noteState,activeVerses);refreshOpenChapterAnnotationSidebar(root,{noteKey:`${panelId}:${id}`,title:`${bookName} ${chapter}`,value:noteState.chapterNote||'',trigger:noteButton,getVerseData(){return {verses:activeVerses,notes:currentData().notes,bookName,chapter,passageRoot,saveNotes(){persistLocal();updateAnnotationBadge(noteButton,currentData(),activeVerses);renderVerses()}}},save(value){noteState.chapterNote=value;noteButton.setAttribute('aria-pressed',String(!!value));updateAnnotationBadge(noteButton,currentData(),activeVerses);persistLocal()}});root.querySelector('.passage-heading-reference')?.classList.toggle('passage-heading-empty',!localTabs.length);const nbCtx=localStudyNotebookContext(root.querySelector('[data-reader-study-notebooks]'));syncReaderNotebookSelect(root,nbCtx);refreshOpenStudyNotebookSidebar(root,nbCtx);ensureBibleArtToggle(root,()=>syncAllBibleArtBackdrops());if(localTabs.length)updateBibleArtBackdrop(root,bookSelect.value,chapter,selectedRange);else clearBibleArtBackdrop(root)}
  root._syncBibleArt=()=>localTabs.length?updateBibleArtBackdrop(root,bookSelect.value,Math.max(1,Number(chapterInput.value)||1),selectedRange):clearBibleArtBackdrop(root);
  root._getScriptureNoteContext=button=>{
    const number=Number(button.closest('.verse-text')?.dataset.verse),verse=activeVerses.find(item=>Number(item.number)===number);
    if(!verse)return null;
    const data=currentData(),key=String(number),text=String(verse.text),noteIndex=Number(button.dataset.noteNumber)-1,notes=verseNotes(data.notes[key],text.length).filter(note=>note.text),note=notes[noteIndex];
    if(!note)return null;
    const chapter=Number(chapterInput.value),bookName=bookFor(bookSelect.value)?.name||bookSelect.value;
    return addLinkedNoteExcerpts(scriptureNoteContext(bookName,chapter,number,text,note,noteIndex,`${panelId}:${activeId}:${key}:${note.start}:${note.end}:${noteIndex}`,button),note,activeVerses,data.notes,bookName,chapter);
  };
  root._openVerseAnnotationFromRef=button=>{
    const noteKey=button.dataset.noteKey;if(!noteKey)return false;
    const body=root.closest('.dock-pane-body');
    const sidebar=body&&[...body.children].find(c=>c.classList.contains('chapter-annotation-sidebar'));
    if(sidebar&&!sidebar.hidden){openVersesTabAndHighlight(sidebar,noteKey)}
    else{
      openLocalChapterNote();
      requestAnimationFrame(()=>{const s=body&&[...body.children].find(c=>c.classList.contains('chapter-annotation-sidebar'));if(s)openVersesTabAndHighlight(s,noteKey)});
    }
    return true;
  };
  function renderTabs(){tabsRoot.querySelectorAll('.passage-tab').forEach(tab=>tab.remove());for(const item of localTabs){const bookName=bookFor(item.book)?.name||item.bookLabel||item.book,label=`${bookName} ${item.chapter}`,button=document.createElement('button');button.type='button';button.draggable=true;button.className=`passage-tab ${item.id===activeId?'active':''}`;button.dataset.passageId=item.id;button.setAttribute('role','tab');button.setAttribute('aria-selected',String(item.id===activeId));button.title='Arraste esta passagem para outro painel';button.innerHTML=`<span>${escapeHtml(label)}</span><span class="passage-tab-split" role="button" aria-label="Abrir ${escapeHtml(label)} em tela dividida" title="Abrir passagem em tela dividida"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2.5h12v11H2zM8 2.5v11M4.5 5h1M4.5 7h1M10.5 5h1M10.5 7h1"/></svg></span><span class="remove-passage-tab" role="button" aria-label="Fechar ${escapeHtml(label)}" title="Fechar passagem">×</span>`;tabsRoot.insertBefore(button,$reader('add-passage-tab'))}}
  function localParagraphStarts(book,chapter,verses){const starts=new Set(currentData().breaks||[]);if(book==='jo'&&chapter===1)[1,3,6,9,14,19,29,35,43].forEach(value=>starts.add(value));else if(book==='mt'&&chapter===1)[1,18].forEach(value=>starts.add(value));else{if(verses.length)starts.add(verses[0].number);verses.filter(verse=>(verse.number-1)%5===0).forEach(verse=>starts.add(verse.number))}return starts}
  function renderVerses(){const state=currentData(),book=bookSelect.value,chapter=Number(chapterInput.value),starts=localParagraphStarts(book,chapter,activeVerses);passageRoot.replaceChildren();let paragraph=null;for(const verse of activeVerses){if(starts.has(verse.number)||!paragraph){paragraph=document.createElement('p');paragraph.className='bible-paragraph';passageRoot.append(paragraph)}const key=String(verse.number),text=String(verse.text),span=document.createElement('span');span.className='verse-text';span.dataset.verse=key;if((state.selected||[]).includes(verse.number))span.classList.add('is-selected');const number=document.createElement('span');number.className='verse-number';number.textContent=key;number.tabIndex=0;number.setAttribute('aria-label',`Versículo ${key}`);number.title=`Selecionar versículo ${key}`;span.append(number);const marks=legacyMarkSegments(state.marks[key],text.length),notes=verseNotes(state.notes[key],text.length).filter(note=>note.text),verseMultiRanges=multiRanges.filter(range=>range.number===Number(key)),points=new Set([0,text.length]);for(const item of [...marks,...notes,...verseMultiRanges]){points.add(Math.max(0,Math.min(text.length,Number(item.start)||0)));points.add(Math.max(0,Math.min(text.length,Number(item.end??text.length)||0)))}const ordered=[...points].sort((a,b)=>a-b);for(let index=0;index<ordered.length-1;index++){const start=ordered[index],end=ordered[index+1];if(end<=start)continue;const mark=marks.filter(item=>Number(item.start)<=start&&Number(item.end??text.length)>=end).at(-1),value=text.slice(start,end),isMultiSelected=verseMultiRanges.some(range=>start>=range.start&&end<=range.end);let segmentNode;if(hasVisibleScriptureMark(mark)){const marked=document.createElement('span');marked.className='verse-mark';marked.textContent=value;paintPreset(marked,mark,themedHighlight(mark.backgroundColor||mark.color));segmentNode=marked}else segmentNode=document.createTextNode(value);if(isMultiSelected){const selected=document.createElement('span');selected.className='verse-multi-selected';selected.append(segmentNode);span.append(selected)}else span.append(segmentNode);for(const [noteIndex,note] of notes.entries())if(Number(note.end)===end){const anchor=document.createElement('span');anchor.className='footnote-anchor';const button=document.createElement('button');button.type='button';button.className='inline-footnote-ref';button.dataset.noteNumber=String(noteIndex+1);const nk=noteItemKey(verse.number,noteIndex,note.linkedId);button.dataset.noteKey=nk;button.setAttribute('aria-label',`Abrir nota ${noteIndex+1} do versículo ${key}`);button.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3.5h10v7H7l-3.5 2v-9Z"/></svg>';const popover=document.createElement('span');popover.className='inline-footnote-popover';popover.textContent=note.text;anchor.append(button,popover);span.append(anchor)}}paragraph.append(span,document.createTextNode(' '))}setStatus(`${activeVerses.length} versículos · ${badge.textContent}`);refreshBibleArtPericope(root)}
  passageRoot.addEventListener('copy',event=>{if(!multiRanges.length||!event.clipboardData)return;const copied=multiRanges.map(range=>{const verse=activeVerses.find(item=>Number(item.number)===range.number);return verse?String(verse.text||'').slice(range.start,range.end):''}).filter(Boolean).join('\n');event.clipboardData.setData('text/plain',copied);event.preventDefault()});
root._renderVerses=renderVerses;root._setMultiRanges=ranges=>{multiRanges=mergeVerseRanges(ranges||[])};
  function selectedRanges(){
    const state=currentData(),selection=document.getSelection(),native=!!(selection&&!selection.isCollapsed&&selection.rangeCount&&passageRoot.contains(selection.getRangeAt(0).commonAncestorContainer)),ranges=[...multiRanges];
    for(const number of state.selected||[]){const verse=passageRoot.querySelector(`.verse-text[data-verse="${Number(number)}"]`);if(verse)ranges.push({number:Number(number),start:0,end:verseTextLength(verse)})}
    if(native)ranges.push(...verseRangesFromSelection(selection.getRangeAt(0),passageRoot));
    const merged=mergeVerseRanges(ranges);
    if(merged.length)return merged;
    return getCachedBibleSelection(root,bookSelect.value,Number(chapterInput.value));
  }
  const buildLocalContextSnapshot=ranges=>{
    const chapter=Number(chapterInput.value),bookId=bookSelect.value,bookName=bookFor(bookId)?.name||bookId,numbers=[...new Set(ranges.map(r=>Number(r.number)))];
    const verses=numbers.map(number=>{const verse=activeVerses.find(item=>Number(item.number)===number);return {number,text:String(verse?.text||'')}}).filter(v=>v.text);
    const contiguous=numbers.every((n,i)=>i===0||n===numbers[i-1]+1),reference=contiguous?readableReference(bookName,chapter,numbers[0],numbers.at(-1),chapter):`${bookShortName({name:bookName})} ${chapter}:${numbers.join(', ')}`;
    return {version:versionSelect.value,book:bookId,chapter,range:null,verses,onlyVerseNumbers:numbers,reference};
  };
  const addLocalRangesToDiagram=ranges=>{
    if(!ranges.length)return setStatus('Selecione um trecho, vers\u00edculo ou par\u00e1grafo primeiro.');
    const chapter=Number(chapterInput.value),book=bookFor(bookSelect.value);
    const verses=ranges.map(r=>{const verse=activeVerses.find(item=>Number(item.number)===Number(r.number)),text=verse?.text.slice(r.start,r.end).trim();return text?{number:Number(r.number),chapter,text}:null}).filter(Boolean);
    if(!verses.length)return setStatus('N\u00e3o encontrei texto na sele\u00e7\u00e3o atual.');
    const numbers=verses.map(v=>v.number),contiguous=numbers.every((n,i)=>i===0||n===numbers[i-1]+1),shortName=bookShortName(book||{name:bookSelect.value}),reference=contiguous?readableReference(book?.name||bookSelect.value,chapter,numbers[0],numbers.at(-1),chapter):`${shortName} ${chapter}:${numbers.join(', ')}`;
    addVersesToBoard(verses,reference);
  };
  const openLocalContextMenu=(ranges,anchor)=>{
    if(!ranges?.length){setStatus('Selecione um vers\u00edculo ou trecho primeiro.');return}
    openScriptureContextMenuAt(ranges,{...anchor,snapshotBuilder:buildLocalContextSnapshot,onAddToDiagram:addLocalRangesToDiagram,allowDiagram:!standaloneBibleWorkspace});
  };
  bindTouchVerseContextMenu(passageRoot,(verse,clientX,clientY)=>{
    const num=Number(verse.dataset.verse);
    let ranges=selectedRanges();
    if(!ranges.length||!ranges.some(r=>Number(r.number)===num)){
      const state=currentData();
      multiRanges=[];
      document.getSelection()?.removeAllRanges();
      state.selected=[num];
      root._verseSelectionAnchor={book:bookSelect.value,chapter:Number(chapterInput.value),number:num};
      persistLocal();
      renderVerses();
      ranges=selectedRanges();
    }
    openLocalContextMenu(ranges,{clientX,clientY});
  });
  root.addEventListener('mousedown',event=>{if(!passageRoot.contains(event.target)||event.ctrlKey||event.metaKey||!multiRanges.length)return;multiRanges=[];passageRoot.querySelectorAll('.verse-multi-selected').forEach(element=>element.classList.remove('verse-multi-selected'))},true);
  root.addEventListener('mouseup',event=>{const selection=document.getSelection();if(!selection||selection.isCollapsed||!selection.rangeCount||!passageRoot.contains(selection.getRangeAt(0).commonAncestorContainer))return;lastSelectedBibleReader=root;if(verseNoteReferenceEdit?.root===passageRoot)return;if(!(event.ctrlKey||event.metaKey))return;multiRanges=mergeVerseRanges([...multiRanges,...verseRangesFromSelection(selection.getRangeAt(0),passageRoot)]);currentData().selected=[];selection.removeAllRanges();renderVerses()});
  document.addEventListener('click',event=>{if(!multiRanges.length||verseNoteReferenceEdit?.root===passageRoot||passageRoot.contains(event.target)||event.target.closest('.scripture-quick-tools,.scripture-context-menu,.footnote-editor,.mobile-cat-drawer,[popover],dialog[open]'))return;multiRanges=[];passageRoot.querySelectorAll('.verse-multi-selected').forEach(element=>element.classList.remove('verse-multi-selected'))});
  function clearSelection(state=currentData()){state.selected=[];multiRanges=[];clearCachedBibleSelection(root);const selection=document.getSelection();if(selection&&!selection.isCollapsed&&selection.rangeCount&&passageRoot.contains(selection.getRangeAt(0).commonAncestorContainer))selection.removeAllRanges()}
  function localSnapshot(state){return JSON.stringify({marks:state.marks||{},notes:state.notes||{},chapterNote:state.chapterNote||'',selected:state.selected||[]})}
  function restoreLocalSnapshot(snapshot){let value;try{value=JSON.parse(snapshot)}catch{return}const state=currentData();if(value&&typeof value==='object'&&('marks'in value||'notes'in value||'chapterNote'in value)){state.marks=value.marks||{};state.notes=value.notes||{};state.chapterNote=value.chapterNote||'';state.selected=Array.isArray(value.selected)?value.selected:[]}else state.marks=value||{};document.getSelection()?.removeAllRanges();persistLocal();updateHeader();renderVerses();refreshOpenVerseAnnotations(passageRoot)}
  function applyFormat(property,value,rangesOverride=null){const ranges=rangesOverride?.length?rangesOverride:selectedRanges();if(!ranges.length){setStatus('Selecione um trecho do texto primeiro.');return}const state=currentData();undoStack.push(localSnapshot(state));if(undoStack.length>60)undoStack.shift();redoStack=[];for(const range of ranges){const key=String(range.number),length=activeVerses.find(item=>item.number===range.number)?.text.length||range.end,segments=legacyMarkSegments(state.marks[key],length),points=new Set([0,length,range.start,range.end]);for(const mark of segments){points.add(Math.max(0,Math.min(length,Number(mark.start)||0)));points.add(Math.max(0,Math.min(length,Number(mark.end??length)||0)))}const ordered=[...points].sort((a,b)=>a-b),next=[];for(let i=0;i<ordered.length-1;i++){const start=ordered[i],end=ordered[i+1];if(end<=start)continue;const previous=segments.filter(mark=>Number(mark.start)<=start&&Number(mark.end??length)>=end).at(-1),inside=start>=range.start&&end<=range.end;if(!previous&&!inside)continue;const mark={...(previous||{}),start,end};if(inside){if(property==='clear'){for(const name of SCRIPTURE_MARK_ALL_KEYS)delete mark[name]}else mark[property]=value}if(hasVisibleScriptureMark(mark))next.push(mark)}if(next.length)state.marks[key]=next;else delete state.marks[key]}clearSelection(state);persistLocal();renderVerses();refreshOpenStudyNotebookSidebar(root,localStudyNotebookContext(root.querySelector('[data-reader-study-notebooks]')))}
  function history(action){const sourceStack=action==='undo'?undoStack:redoStack,targetStack=action==='undo'?redoStack:undoStack;if(!sourceStack.length)return;targetStack.push(localSnapshot(currentData()));restoreLocalSnapshot(sourceStack.pop())}
  function automaticLocalRanges(preset){const ranges=[],keywords=(preset.keywords||[]).map(value=>value.trim()).filter(Boolean),frequency=new Map(),words=[];for(const verse of activeVerses){const regex=/[\p{L}][\p{L}\p{M}'’\-]*/gu;for(const match of verse.text.matchAll(regex)){const term=normalizeRef(match[0]);if(!term||highlightStopWords.has(term))continue;frequency.set(term,(frequency.get(term)||0)+1);words.push({number:verse.number,start:match.index,end:match.index+match[0].length,term})}}if(preset.autoMode==='keywords'){for(const verse of activeVerses)ranges.push(...keywordRangesForText(verse.text,keywords,verse.number))}else if(preset.autoMode==='recurring')for(const word of words)if(frequency.get(word.term)>=preset.minOccurrences)ranges.push({number:word.number,start:word.start,end:word.end});return ranges}
  function recordTab(replaceActive){const version=versionSelect.value,book=bookSelect.value,chapter=Number(chapterInput.value),id=passageId(version,book,chapter),old=currentTab(),bookName=bookFor(book)?.name||book,label=selectedRange?.book===book?readableReference(bookShortName(bookFor(book)||{name:book}),selectedRange.chapter,selectedRange.start,selectedRange.end,selectedRange.endChapter||selectedRange.chapter):`${bookName} ${chapter}`;let tab;if(replaceActive&&old&&old.id!==id){const existing=localTabs.find(item=>item.id===id);if(existing&&existing!==old)localTabs=localTabs.filter(item=>item!==existing);Object.assign(old,{id,version,book,chapter,range:selectedRange,label});tab=old}else{tab=localTabs.find(item=>item.id===id);if(!tab){tab={id,version,book,chapter,range:selectedRange,label};localTabs.push(tab)}else Object.assign(tab,{version,book,chapter,range:selectedRange,label})}activeId=tab.id;return tab}
  async function loadPassage(replaceActive=false){const request=++requestSerial,version=versionSelect.value,book=bookSelect.value,chapter=Math.max(1,Number(chapterInput.value)||1);chapterInput.value=chapter;const syncEntry=bibleScrollSyncPanes.get(passageRoot),prevRef=syncEntry?.lastRef?{...syncEntry.lastRef}:null;if(syncEntry)syncEntry.lastRef={book,chapter};recordTab(replaceActive);updateHeader();renderTabs();persistLocal();if(replaceActive)syncBiblePassageChange(passageRoot,prevRef,{book,chapter});passageRoot.replaceChildren();applyOriginalPassageMeta(passageRoot,null);passageRoot.setAttribute('aria-busy','true');setStatus('Carregando texto bíblico…');try{const data=await fetchChapter(version,book,chapter);if(request!==requestSerial||!root.isConnected)return;activeVerses=(data.verses||[]).map(item=>({number:Number(item.number??item.verse),text:item.text||''})).filter(item=>item.text);if(selectedRange&&selectedRange.book===book&&chapter>=selectedRange.chapter&&chapter<=(selectedRange.endChapter||chapter)){const from=chapter===selectedRange.chapter?selectedRange.start:1,to=chapter===(selectedRange.endChapter||chapter)?selectedRange.end:Infinity;currentData().selected=activeVerses.filter(item=>item.number>=from&&item.number<=to).map(item=>item.number)}passageRoot.removeAttribute('aria-busy');if(!activeVerses.length){passageRoot.innerHTML='<p class="reader-error">Não encontramos essa passagem. Confira livro e capítulo.</p>';setStatus('Nenhum versículo encontrado.');return}applyOriginalPassageMeta(passageRoot,data.originalMeta||null);updateHeader();renderVerses();const credit=$reader('api-credit-link');if(credit){if(data.originalMeta){credit.href=data.originalMeta.sourceUrl;credit.target='_blank';credit.rel='noreferrer';credit.textContent=`${data.originalMeta.sourceName} (${data.originalMeta.license})`}else{const edition=bibleEdition(offlineVersionId(version));credit.removeAttribute('href');credit.textContent=edition?[edition.year,edition.publisher].filter(value=>value&&value!==String.fromCharCode(8212)).join(' \u00b7 '):''}}persistLocal()}catch(error){if(request!==requestSerial)return;passageRoot.removeAttribute('aria-busy');applyOriginalPassageMeta(passageRoot,null);passageRoot.innerHTML=`<p class="reader-error">${error.status===401?'Chave da API inválida.':error.status===403?'Esta versão não está disponível.':error.status===429?'Limite da API atingido. Tente mais tarde.':'Não foi possível carregar esta passagem.'}</p>`;setStatus('Não foi possível carregar a passagem.')} }
  function openReference(raw,version=versionSelect.value){const parsed=parseReference(raw);if(!parsed){setStatus('Use uma referência como João 3:16.');return false}const book=parsed.book.abbrev?.pt||parsed.book.abbrev;versionSelect.value=version;bookSelect.value=book;chapterInput.value=parsed.chapter;selectedRange=parsed.start?{book,chapter:parsed.chapter,start:parsed.start,end:parsed.end||parsed.start,endChapter:parsed.endChapter||parsed.chapter}:null;const id=passageId(version,book,parsed.chapter),existing=localTabs.find(tab=>tab.id===id);if(existing){existing.range=selectedRange;existing.label=readableReference(bookShortName(parsed.book),parsed.chapter,parsed.start,parsed.end,parsed.endChapter||parsed.chapter);activeId=existing.id}else activeId='';loadPassage(false);return true}
  function showReferencePicker(){parallelPassagePicker={version:versionSelect.value,setVersion(version){this.version=version},openReference:(reference,version)=>openReference(reference,version)};showPassagePicker('parallel')}
  root._openPassagePicker=showReferencePicker;
  root._navigateBibleChapter=direction=>{const chapter=Number(chapterInput.value)||1,nextChapter=chapter+direction,book=bookFor(bookSelect.value);if(nextChapter<1||book?.chapters&&nextChapter>book.chapters)return false;chapterInput.value=nextChapter;if(!selectedRange||nextChapter<selectedRange.chapter||nextChapter>(selectedRange.endChapter||selectedRange.chapter))selectedRange=null;loadPassage(true);return true};
  function setVersion(version){versionSelect.value=version;loadPassage(true)}
  function showVersionMenu(){const host=badge.parentElement,existing=host.querySelector('.translation-version-menu');if(existing){existing.remove();return}const menu=buildTranslationVersionMenu({selectEl:versionSelect,onPick:version=>setVersion(version)});host.append(menu);menu.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'})}
  function clearChapter(){const bookName=bookFor(bookSelect.value)?.name||bookSelect.value,chapter=Number(chapterInput.value);openAppConfirmDialog({title:`Apagar todas as formatações e notas de ${bookName} ${chapter}?`,message:'As formatações, realces e notas deste capítulo neste painel serão removidos.',confirmLabel:'Apagar tudo',onConfirm:()=>{const state=currentData();undoStack.push(localSnapshot(state));if(undoStack.length>60)undoStack.shift();redoStack=[];state.marks={};state.notes={};state.chapterNote='';clearSelection(state);noteButton.setAttribute('aria-pressed','false');persistLocal();renderVerses();updateHeader();refreshOpenVerseAnnotations(passageRoot);setStatus(`Formatações e notas de ${bookName} ${chapter} apagadas neste painel.`)}})}
  function showLocalPresets(button){let menu=root.querySelector('.independent-reader-presets');if(menu){menu.remove();button.setAttribute('aria-expanded','false');return}menu=document.createElement('div');menu.className='independent-reader-presets';menu.setAttribute('role','menu');if(!sharedHighlightPresets.length)menu.textContent='Nenhum realce disponível.';for(const preset of sharedHighlightPresets){const choice=document.createElement('button');choice.type='button';choice.textContent=preset.name;choice.title=preset.description||'';choice.onclick=()=>{const ranges=preset.autoMode==='keywords'||preset.autoMode==='recurring'?automaticLocalRanges(preset):selectedRanges();if(!ranges.length){setStatus('Selecione um trecho do texto primeiro.');return}undoStack.push(localSnapshot(currentData()));redoStack=[];for(const range of ranges){const key=String(range.number);currentData().marks[key]||=[];currentData().marks[key].push({start:range.start,end:range.end,...presetStyle(preset)})}clearSelection();persistLocal();renderVerses();menu.remove();button.setAttribute('aria-expanded','false')};menu.append(choice)}button.parentElement.append(menu);button.setAttribute('aria-expanded','true')}
  function saveFootnote(){const note=$reader('footnote-input').value.trim();if(!note){setStatus('Escreva o conteúdo da nota.');return}const state=currentData();const linkedId=footnoteTargets.length>1?crypto.randomUUID():undefined;for(const target of footnoteTargets){const key=String(target.number),length=activeVerses.find(item=>item.number===target.number)?.text.length||target.end,items=verseNotes(state.notes[key],length);const entry={start:target.start,end:target.end,text:note};if(linkedId)entry.linkedId=linkedId;items.push(entry);state.notes[key]=items}clearSelection(state);$reader('footnote-editor').hidden=true;$reader('footnote-input').value='';persistLocal();updateAnnotationBadge(noteButton,currentData(),activeVerses);renderVerses();refreshOpenVerseAnnotations(passageRoot)}
  function acceptDraggedPassage(payload,index){const tab=payload?.passage;if(payload?.type!=='canvas-biblico-passage'||!tab||typeof tab.version!=='string'||typeof tab.book!=='string'||!Number.isFinite(Number(tab.chapter))||Number(tab.chapter)<1)return false;const moved={...tab,chapter:Number(tab.chapter),id:passageId(tab.version,tab.book,Number(tab.chapter))},existingIndex=localTabs.findIndex(item=>item.id===moved.id);let insertAt=Math.max(0,Math.min(localTabs.length,Number(index)||0));if(existingIndex>=0){const [existing]=localTabs.splice(existingIndex,1);if(existingIndex<insertAt)insertAt--;Object.assign(existing,moved);localTabs.splice(insertAt,0,existing)}else localTabs.splice(insertAt,0,moved);if(payload.data&&typeof payload.data==='object'&&!Array.isArray(payload.data))localCache[moved.id]=JSON.parse(JSON.stringify(payload.data));activeId=moved.id;versionSelect.value=moved.version;bookSelect.value=moved.book;chapterInput.value=moved.chapter;selectedRange=moved.range||null;loadPassage(false);return true}
  function removeDraggedPassage(id){
    const moved=localTabs.find(item=>item.id===id);if(!moved)return;
    localTabs=localTabs.filter(item=>item!==moved);
    if(activeId===id){
      const next=localTabs[0];
      if(next){activeId=next.id;versionSelect.value=next.version;bookSelect.value=next.book;chapterInput.value=next.chapter;selectedRange=next.range||null;loadPassage(false)}
      else{activeId='';selectedRange=null;activeVerses=[];requestSerial++;noteButton.setAttribute('aria-pressed','false');passageRoot.innerHTML='<p class="reader-placeholder">Adicione uma passagem para começar.</p>';title.textContent='Selecionar passagem';setStatus('Escolha uma passagem para começar.');clearBibleArtBackdrop(root);renderTabs();persistLocal()}
    }else{renderTabs();persistLocal()}
  }
  function openLocalChapterNote(){const state=currentData(),book=bookFor(bookSelect.value),chapter=Number(chapterInput.value),id=passageId(versionSelect.value,bookSelect.value,chapter);openChapterAnnotationSidebar(root,{noteKey:`${panelId}:${id}`,title:`${book?.name||bookSelect.value} ${chapter}`,value:state.chapterNote,trigger:noteButton,getVerseData(){return {verses:activeVerses,notes:currentData().notes,bookName:book?.name||bookSelect.value,chapter,passageRoot,saveNotes(){persistLocal()},render:renderVerses}},save(value){state.chapterNote=value;noteButton.setAttribute('aria-pressed',String(!!value));updateChapterNoteIndicator(root,state);persistLocal()}})}
  function localStudyNotebookContext(trigger){
    const state=currentData(),book=bookFor(bookSelect.value),chapter=Number(chapterInput.value),id=passageId(versionSelect.value,bookSelect.value,chapter);
    if(!state._notebookChosen)applyRememberedStudyNotebook(state);
    const refresh=()=>{persistLocal();if(currentData()===state){renderVerses();noteButton.setAttribute('aria-pressed',String(!!state.chapterNote));updateChapterNoteIndicator(root,state);updateAnnotationBadge(noteButton,state,activeVerses);refreshOpenVerseAnnotations(passageRoot);syncReaderNotebookSelect(root,ctx)}};
    const ctx={notebookKey:`${panelId}:${id}`,reference:`${book?.name||bookSelect.value} ${chapter}`,trigger,profiles:()=>ensureStudyNotebooks(state),activeId:()=>{ensureStudyNotebooks(state);return state.activeStudyNotebookId},select(profileId){state._notebookChosen=true;const changed=switchStudyNotebook(state,profileId);if(changed){rememberStudyNotebook(state,profileId);clearSelection(state);undoStack=[];redoStack=[];refresh()}return changed},create(name){state._notebookChosen=true;const result=createStudyNotebook(state,name);if(result.ok){rememberStudyNotebook(state,state.activeStudyNotebookId);clearSelection(state);undoStack=[];redoStack=[];refresh()}return result},rename(name){state._notebookChosen=true;const result=renameStudyNotebook(state,name);if(result.ok){rememberStudyNotebook(state,state.activeStudyNotebookId);refresh()}return result},remove(){state._notebookChosen=true;const result=removeStudyNotebook(state);if(result.ok){rememberStudyNotebook(state,state.activeStudyNotebookId);clearSelection(state);undoStack=[];redoStack=[];refresh()}return result},move(targetId){state._notebookChosen=true;const result=transferStudyNotebookContent(state,targetId);if(result.ok){rememberStudyNotebook(state,targetId);clearSelection(state);undoStack=[];redoStack=[];refresh()}return result}};
    return ctx;
  }
  function openLocalStudyNotebooks(trigger){openStudyNotebookSidebar(root,localStudyNotebookContext(trigger))}
  bindReaderNotebookSelect(root,()=>localStudyNotebookContext(root.querySelector('[data-reader-study-notebooks]')),()=>openLocalStudyNotebooks(root.querySelector('[data-reader-study-notebooks]')));
  bindPassageTabDragAndDrop(root,tabsRoot,{getTabs:()=>localTabs,getData:item=>localCache[passageId(item.version,item.book,Number(item.chapter))]||{},accept:acceptDraggedPassage,remove:removeDraggedPassage,reorder:(id,targetId,after)=>{if(reorderPassageTabArray(localTabs,id,targetId,after)){renderTabs();persistLocal()}},setStatus});
  root._parallelReaderTransfer=root._passageTransfer;
  root._getPassage=id=>localTabs.find(item=>item.id===id);
  root._closePassageTab=id=>{const item=localTabs.find(tab=>tab.id===id);if(!item)return false;closeLocalTab(item);return true};
  root._selectPassage=item=>{
    if(!item?.id)return false;
    let selected=localTabs.find(tab=>tab.id===item.id);
    if(selected)Object.assign(selected,{...item,range:item.range||null});
    else{selected={...item,range:item.range||null};localTabs.push(selected)}
    const changed=activeId!==selected.id||versionSelect.value!==selected.version||bookSelect.value!==selected.book||Number(chapterInput.value)!==Number(selected.chapter)||JSON.stringify(selectedRange||null)!==JSON.stringify(selected.range||null);
    if(!changed){renderTabs();persistLocal();return true}
    activeId=selected.id;versionSelect.value=selected.version;bookSelect.value=selected.book;chapterInput.value=selected.chapter;selectedRange=selected.range||null;loadPassage(false);return true;
  };
  root._openSearchResult=async match=>{
    if([...versionSelect.options].some(opt=>opt.value===match.version))versionSelect.value=match.version;
    const targetBook=findBookOptionValue(bookSelect,match.bookId,match.bookName);
    bookSelect.value=targetBook;
    chapterInput.value=match.chapter;
    selectedRange={book:targetBook,chapter:match.chapter,start:match.verse,end:match.verse,endChapter:match.chapter};
    const id=passageId(versionSelect.value,targetBook,match.chapter),existing=localTabs.find(tab=>tab.id===id);
    if(existing){existing.range=selectedRange;activeId=existing.id}else activeId='';
    await loadPassage(false);
    scrollSelectedVerseIntoView(passageRoot,match.verse);
  };
  function closeLocalTab(item){
    if(localTabs.length===1){
      const closeButton=root.closest('.dock-pane')?.querySelector('.dock-pane-close');
      if(closeButton){closeButton.dataset.skipConfirm='1';closeButton.click();return}
    }
    localTabs=localTabs.filter(value=>value!==item);
    if(activeId===item.id){
      const next=localTabs[0];
      if(next){activeId=next.id;versionSelect.value=next.version;bookSelect.value=next.book;chapterInput.value=next.chapter;selectedRange=next.range||null;loadPassage(false)}
      else{activeId='';selectedRange=null;activeVerses=[];requestSerial++;noteButton.setAttribute('aria-pressed','false');passageRoot.innerHTML='<p class="reader-placeholder">Adicione uma passagem para começar.</p>';title.textContent='Selecionar passagem';setStatus('Escolha uma passagem para começar.');clearBibleArtBackdrop(root)}
    }
    renderTabs();persistLocal();
  }
  root.addEventListener('click',event=>{
    const action=event.target.closest('.remove-passage-tab');
    if(!action||!root.contains(action))return;
    event.preventDefault();event.stopImmediatePropagation();
    const tab=action.closest('.passage-tab'),item=localTabs.find(value=>value.id===tab?.dataset.passageId);
    if(item)closeLocalTab(item);
  },true);
  root.addEventListener('click',event=>{const indicator=event.target.closest('[data-chapter-note-indicator]');if(!indicator||!root.contains(indicator))return;event.preventDefault();event.stopImmediatePropagation();forceOpenChapterAnnotationTab(root,openLocalChapterNote)},true);
  root.addEventListener('click',event=>{if(event.target.closest('[data-reader-chapter-note]')===noteButton)openLocalChapterNote()});
  root.addEventListener('click',event=>{const trigger=event.target.closest('[data-reader-study-notebooks]');if(!trigger||!root.contains(trigger))return;event.preventDefault();event.stopImmediatePropagation();openLocalStudyNotebooks(trigger)},true);
  root.addEventListener('click',event=>{const trigger=event.target.closest('[data-reader-bible-search]');if(!trigger||!root.contains(trigger))return;event.preventDefault();event.stopImmediatePropagation();openBibleSearchSidebar(root,{trigger,getActiveVersion:()=>offlineVersionId(versionSelect.value),getCurrentBook:()=>({id:bookSelect.value,name:bookFor(bookSelect.value)?.name||bookSelect.value}),getCurrentChapter:()=>Math.max(1,Number(chapterInput.value)||1),openResult:match=>root._openSearchResult?.(match)})},true);
  root.querySelector('[data-reader-status]')?.remove();status.className='independent-reader-status';status.setAttribute('role','status');root.querySelector('.reader-footer')?.prepend(status);if(rangeInput)syncBibleZoomUI(root,saved?.zoom||100);root.querySelectorAll('[data-bible-nav]').forEach(btn=>btn.addEventListener('click',()=>{if(!btn.disabled)root._navigateBibleChapter(btn.dataset.bibleNav==='next'?1:-1)}));
  const initial=currentTab();if(initial){versionSelect.value=initial.version;bookSelect.value=initial.book;chapterInput.value=initial.chapter;selectedRange=initial.range||null}
  root.addEventListener('click',event=>{const target=event.target.closest('button,.verse-number');if(!target||!root.contains(target))return;const tab=target.closest('.passage-tab');if(tab){if(target.closest('.passage-tab-split')){event.preventDefault();event.stopPropagation();const item=localTabs.find(value=>value.id===tab.getAttribute('aria-controls'))||localTabs.find(value=>value.label===tab.textContent.trim())||localTabs.find(value=>value.id===activeId);const selected=localTabs.find(value=>value.id===tab.dataset.passageId)||item;if(selected){window._parallelReaderSeed=selected;try{window.openWorkspacePane?.(`passage:${selected.id}`,false,root.closest('.dock-pane'))}finally{delete window._parallelReaderSeed}}return}if(target.closest('.remove-passage-tab')){const item=localTabs.find(value=>value.id===tab.dataset.passageId);if(!item)return;if(!window.confirm(`Fechar a passagem ${item.label||item.id} deste painel?`))return;localTabs=localTabs.filter(value=>value!==item);if(activeId===item.id){const next=localTabs[0];if(next){activeId=next.id;versionSelect.value=next.version;bookSelect.value=next.book;chapterInput.value=next.chapter;selectedRange=next.range||null;loadPassage(false)}else{activeId='';selectedRange=null;activeVerses=[];passageRoot.innerHTML='<p class="reader-placeholder">Adicione uma passagem para começar.</p>';title.textContent='Selecionar passagem';setStatus('Escolha uma passagem para começar.');renderTabs();persistLocal()}}else{renderTabs();persistLocal()}return}const item=localTabs.find(value=>value.id===tab.dataset.passageId);if(item&&item.id!==activeId){activeId=item.id;versionSelect.value=item.version;bookSelect.value=item.book;chapterInput.value=item.chapter;selectedRange=item.range||null;loadPassage(false)}return}
    if(target===badge){showVersionMenu();return}if(target===$reader('passage-title-trigger')||target===$reader('add-passage-tab')||target===$reader('change-passage')){showReferencePicker();return}if(target===$reader('chapter-prev')||target===$reader('chapter-next')){root._navigateBibleChapter(target===$reader('chapter-next')?1:-1);return}if(target.classList.contains('verse-number')){const state=currentData(),number=Number(target.textContent),chapter=Number(chapterInput.value),anchor=root._verseSelectionAnchor;if(event.shiftKey&&anchor&&anchor.book===bookSelect.value&&anchor.chapter===chapter){const start=Math.min(anchor.number,number),end=Math.max(anchor.number,number);state.selected=activeVerses.filter(verse=>Number(verse.number)>=start&&Number(verse.number)<=end).map(verse=>Number(verse.number))}else{const selected=new Set(state.selected||[]);selected.has(number)?selected.delete(number):selected.add(number);state.selected=[...selected];root._verseSelectionAnchor={book:bookSelect.value,chapter,number}}persistLocal();renderVerses();return}if(target.matches('.inline-footnote-ref')){if(root._openVerseAnnotationFromRef?.(target))return;const p=footnotePopoverFor(target);if(p?.classList.contains('is-positioned')){clearTimeout(target._popoverOpenTimer);delete target._popoverOpenTimer;clearPopoverPosition(p)}else updateScriptureNoteTooltip({target,type:'pointerover',relatedTarget:null});return}if(target.matches('[data-open-highlight-presets]')){showLocalPresets(target);return}if(target.matches('[data-scripture-actions]')){const rect=target.getBoundingClientRect();openLocalContextMenu(selectedRanges(),{clientX:rect.left,clientY:rect.bottom+6});return}if(target.matches('[data-scripture-format]')){const format=target.dataset.scriptureFormat;if(format==='bold'||format==='italic'||format==='underline'||format==='strike')applyFormat(format,true);else if(format==='clear')applyFormat('clear',null);return}if(target.matches('[data-scripture-history]')){history(target.dataset.scriptureHistory);return}if(target===$reader('add-footnote')){footnoteTargets=selectedRanges();if(!footnoteTargets.length){setStatus('Selecione um trecho para vincular a nota.');return}$reader('footnote-editor').hidden=false;$reader('footnote-input').value='';$reader('footnote-input').focus();return}if(target===$reader('save-footnote')){saveFootnote();return}if(target===$reader('cancel-footnote')){$reader('footnote-editor').hidden=true;$reader('footnote-input').value='';return}if(target.dataset.readerCopyId==='clear-scripture-chapter')clearChapter()});
  root.addEventListener('click',event=>{const versionChoice=event.target.closest('.translation-version-menu [data-reader-version]');if(versionChoice){event.preventDefault();event.stopImmediatePropagation();setVersion(versionChoice.dataset.readerVersion);versionChoice.closest('.translation-version-menu').remove();return}const action=event.target.closest('.passage-tab-split,.remove-passage-tab');if(!action)return;event.preventDefault();event.stopImmediatePropagation();const tab=action.closest('.passage-tab'),item=localTabs.find(value=>value.id===tab?.dataset.passageId);if(!item)return;if(action.classList.contains('passage-tab-split')){window._parallelReaderSeed=item;try{window.openWorkspacePane?.(`passage:${item.id}`,false,root.closest('.dock-pane'))}finally{delete window._parallelReaderSeed}return}if(!window.confirm(`Fechar a passagem ${item.label||item.id} deste painel?`))return;localTabs=localTabs.filter(value=>value!==item);if(activeId===item.id){const next=localTabs[0];if(next){activeId=next.id;versionSelect.value=next.version;bookSelect.value=next.book;chapterInput.value=next.chapter;selectedRange=next.range||null;loadPassage(false)}else{activeId='';selectedRange=null;activeVerses=[];requestSerial++;passageRoot.innerHTML='<p class="reader-placeholder">Adicione uma passagem para começar.</p>';title.textContent='Selecionar passagem';setStatus('Escolha uma passagem para começar.');renderTabs();persistLocal()}}else{renderTabs();persistLocal()}},true);
  root.addEventListener('touchstart',event=>{const btn=event.target.closest('.scripture-quick-tools button');if(btn){const ranges=selectedRanges();if(ranges.length)saveCachedBibleSelection(root,bookSelect.value,Number(chapterInput.value),ranges);event.preventDefault();return}if(event.target.matches('.scripture-quick-tools input[type="color"]')){const ranges=selectedRanges();if(ranges.length){pendingRanges=ranges;saveCachedBibleSelection(root,bookSelect.value,Number(chapterInput.value),ranges)}}},{passive:false});
  root.addEventListener('pointerdown',event=>{if(event.target.closest('.scripture-quick-tools button')){const ranges=selectedRanges();if(ranges.length)saveCachedBibleSelection(root,bookSelect.value,Number(chapterInput.value),ranges);event.preventDefault()}if(event.target.matches('input[type="color"]')){const ranges=selectedRanges();if(ranges.length){pendingRanges=ranges;saveCachedBibleSelection(root,bookSelect.value,Number(chapterInput.value),ranges)}}});
  for(const colorInput of root.querySelectorAll('input[type="color"]'))colorInput.addEventListener('input',()=>applyFormat(colorInput.dataset.readerCopyId==='scripture-text-color'?'fontColor':'backgroundColor',colorInput.value,pendingRanges));
  root.addEventListener('change',event=>{if(event.target===versionSelect)setVersion(versionSelect.value)});
  root.addEventListener('teleios:clear-selection',()=>{clearSelection();renderVerses();persistLocal()});
  root.addEventListener('keydown',event=>{if(event.target.matches('.verse-number')&&(event.key==='Enter'||event.key===' ')){event.preventDefault();event.target.click()}if(event.target===$reader('footnote-input')&&event.key==='Enter'&&!event.shiftKey){event.preventDefault();saveFootnote()}});
  passageRoot.addEventListener('copy',event=>{const selection=document.getSelection();if(multiSelectedRanges.length&&event.clipboardData){const copied=multiSelectedRanges.map(range=>{const verse=activeVerses.find(item=>Number(item.number)===range.number);return verse?String(verse.text||'').slice(range.start,range.end):''}).filter(Boolean).join('\n');event.clipboardData.setData('text/plain',copied);event.preventDefault();return}if(!selection||selection.isCollapsed||!event.clipboardData||!passageRoot.contains(selection.getRangeAt(0).commonAncestorContainer))return;const holder=document.createElement('div');holder.append(selection.getRangeAt(0).cloneContents());holder.querySelectorAll('.verse-number,.inline-footnote-ref,.inline-footnote-popover').forEach(node=>node.remove());event.clipboardData.setData('text/plain',holder.innerText.replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim());event.preventDefault()});
  bindBibleZoomControls(root,()=>persistLocal());
  registerBibleScrollSync(root,passageRoot,()=>({book:bookSelect.value,chapter:Number(chapterInput.value)}),(nextBook,nextChapter)=>{bookSelect.value=nextBook;chapterInput.value=String(nextChapter);selectedRange=null;loadPassage(true)});
  renderTabs();updateHeader();if(initial)loadPassage(false);else setStatus('Escolha uma passagem para começar.');
}
function renderPassageTabs(){
  document.querySelector('.passage-heading-reference')?.classList.toggle('passage-heading-empty',!passageTabs.length);
  window._passageTabs=passageTabs;
  if(!passageTabsRoot)return;
  passageTabsRoot.querySelectorAll('.passage-tab,.parallel-passage-tab').forEach(tab=>tab.remove());
  for(const entry of passageTabs){
    const bookName=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===entry.book)?.name||entry.bookLabel||entry.label.replace(/\s+\d+$/,'');
    const label=`${bookName} ${entry.chapter}`;
    const button=document.createElement('button');
    button.type='button';
    button.className=`passage-tab ${entry.id===currentPassageId?'active':''}`;
    button.dataset.passageId=entry.id;
    button.setAttribute('role','tab');
    button.setAttribute('aria-selected',String(entry.id===currentPassageId));
    button.innerHTML=`<span>${escapeHtml(label)}</span><span class="passage-tab-split" role="button" aria-label="Abrir ${escapeHtml(label)} em tela dividida" title="Abrir passagem em tela dividida"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2.5h12v11H2zM8 2.5v11M4.5 5h1M4.5 7h1M10.5 5h1M10.5 7h1"/></svg></span><span class="remove-passage-tab" role="button" aria-label="Fechar ${escapeHtml(label)}" title="Fechar passagem">\u00D7</span>`;
    button.onclick=event=>{
      if(event.target.closest('.passage-tab-split')){
        event.preventDefault();event.stopPropagation();
        window.openWorkspacePane?.('passage:'+entry.id,false,passageTabsRoot.closest('.dock-pane'));
        return;
      }
      if(event.target.closest('.remove-passage-tab')){
        event.preventDefault();event.stopPropagation();
        closeMainPassageTab(entry.id);
        return;
      }
      if(entry.id===currentPassageId)return;
      translationSelect.value=entry.version;bookSelect.value=entry.book;chapterInput.value=entry.chapter;
      selectedRange=entry.range||null;currentPassageId=entry.id;loadPassage();renderPassageTabs();
    };
    passageTabsRoot.insertBefore(button,$('add-passage-tab'));
  }
  if(stageRoot&&document.querySelector('.sermon-step.active[data-stage]'))renderStage(currentStage,stageRoot);
}
function openPassageReference(raw){const parsed=parseReference(raw);if(!parsed){const match=String(raw||'').trim();const book=findApiBook(match);if(book){const row=bibleReferenceBooks.find(item=>normalizeRef(item.name)===normalizeRef(book.name));if(row){$('passage-picker-dialog').showModal();$('passage-picker-books').hidden=true;showPickerChapters(row);return;}}return report('Use uma refer\u00eancia como Jo 1:1-2.');}const {book,chapter,start,end,endChapter}=parsed;const bookId=book.abbrev?.pt||book.abbrev;const version=translationSelect.value,id=passageId(version,bookId,chapter);bookSelect.value=bookId;chapterInput.value=chapter;selectedRange=start?{book:bookId,chapter,start,end:end||start,endChapter:endChapter||chapter}:null;const row=bibleReferenceBooks.find(item=>normalizeRef(item.name)===normalizeRef(book.name));const label=`${book.name} ${chapter}`;const tab=passageTabs.find(item=>item.id===id);if(!tab)passageTabs.push({id,book:bookId,chapter,version,range:selectedRange,label});else Object.assign(tab,{book:bookId,chapter,version,range:selectedRange,label});currentPassageId=id;persistPassageData();renderPassageTabs();loadPassage()}
function openNotebookChapter(bookId,chapter,version,name){
  if(!name)return report('Selecione um caderno antes de abrir um novo capítulo.');
  $('passage-picker-dialog').close();closeStudyNotebookLibrary();$('sermon-library-screen').hidden=true;document.body.classList.remove('sermon-library-open');window.openWorkspacePane?.('bible-main',true);
  if([...translationSelect.options].some(option=>option.value===version)){translationSelect.value=version;translationSelect.dispatchEvent(new Event('change',{bubbles:true}))}
  selectedRange=null;bookSelect.value=bookId;chapterInput.value=String(chapter);
  const id=passageId(version,bookId,chapter);let data=passageCache[id];if(!data||typeof data!=='object')data=passageCache[id]={breaks:[],marks:{},notes:{},selected:[],chapterNote:'',studyNotebooks:[]};
  const hadNotebookProfiles=Array.isArray(data.studyNotebooks);if(!hadNotebookProfiles)data.studyNotebooks=[];
  syncStudyNotebookContent(data);
  let profile=data.studyNotebooks.find(item=>item.name?.trim().toLocaleLowerCase('pt-BR')===name.trim().toLocaleLowerCase('pt-BR'));
  if(!profile){const legacyContent=!hadNotebookProfiles&&name.trim().toLocaleLowerCase('pt-BR')==='caderno principal'?studyNotebookContent(data):{breaks:[],marks:{},notes:{},chapterNote:''};profile={id:`study-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`,name,content:legacyContent};data.studyNotebooks.push(profile)}
  data.activeStudyNotebookId=profile.id;applyStudyNotebookContent(data,profile.content||{});currentPassageId=id;persistPassageData();openPassageReference(`${bookId} ${chapter}`);
}
function renderStudyNotebookSidebar(sidebar,context){
  const available=context.profiles();for(const name of notebookCatalog())if(!available.some(profile=>profile.name===name))available.push({id:id(),name,content:{breaks:[],marks:{},notes:{},chapterNote:''}});
  const profiles=context.profiles(),select=sidebar.querySelector('[data-study-notebook-select]'),active=profiles.find(profile=>profile.id===context.activeId());
  select.replaceChildren(...profiles.map(profile=>{const option=document.createElement('option');option.value=profile.id;option.textContent=profile.name;return option}));
  select.value=active?.id||'';
  sidebar.querySelector('[data-study-notebook-rename-input]').value=active?.name||'';
  const moveTarget=sidebar.querySelector('[data-study-notebook-move-target]'),moveButton=sidebar.querySelector('[data-study-notebook-move]'),targets=profiles.filter(profile=>profile.id!==active?.id);
  moveTarget.replaceChildren(...targets.map(profile=>{const option=document.createElement('option');option.value=profile.id;option.textContent=profile.name;return option}));
  moveTarget.disabled=!targets.length;moveButton.disabled=!targets.length||!hasStudyNotebookContent(active?.content);moveButton.title=moveButton.disabled?'O caderno atual n\u00e3o tem conte\u00fado para mover.':'Mover notas, realces, formata\u00e7\u00f5es e divis\u00f5es para o caderno escolhido.';
  sidebar.querySelector('[data-study-notebook-reference]').textContent=context.reference;
  syncReaderNotebookSelect(sidebar.closest('.dock-pane-body')?.querySelector('.stage-bible-pane'),context);
}
function canonicalBibleBookName(bookId){
  const normalizedId=String(bookId).trim().toLocaleLowerCase('pt-BR');
  return apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===bookId)?.name
    ||bibleReferenceBooks.find(item=>String(item.id).toLocaleLowerCase('pt-BR')===normalizedId)?.name
    ||bibleReferenceBooks.find(item=>normalizeRef(item.id)===normalizeRef(bookId))?.name
    ||String(bookId).toUpperCase();
}
function hasNotebookNoteText(value){const visible=text=>typeof text==='string'&&!!text.replace(/[\p{Cf}\uFEFF]/gu,'').trim();return typeof value==='string'?visible(value):Array.isArray(value)?value.some(note=>visible(note?.text)):!!(value&&typeof value==='object'&&visible(value.text))}
function countNotebookNotes(notes){return Object.values(notes||{}).reduce((count,value)=>count+(Array.isArray(value)?value.filter(hasNotebookNoteText).length:Number(hasNotebookNoteText(value))),0)}
const SCRIPTURE_MARK_ALL_KEYS=['presetId','presetName','color','backgroundColor','bgStyle','fontColor','bold','italic','underline','underlineStyle','underlineColor','strike','borderEnabled','borderColor','borderOpacity','borderPosition','borderWidth','borderStyle'];
function hasVisibleScriptureMark(mark){if(!mark||typeof mark!=='object')return false;return Boolean(mark.color||mark.backgroundColor||mark.fontColor||mark.bold||mark.italic||mark.underline||mark.underlineColor||mark.strike||(mark.borderEnabled??!!mark.borderColor))}
function sanitizeScriptureMarks(marks){if(!marks||typeof marks!=='object'||Array.isArray(marks))return false;let changed=false;for(const [verseKey,value] of Object.entries(marks)){if(Array.isArray(value)){const kept=value.filter(hasVisibleScriptureMark);if(kept.length!==value.length)changed=true;if(kept.length)marks[verseKey]=kept;else{delete marks[verseKey];changed=true}}else if(Array.isArray(value?.segments)){const kept=value.segments.filter(hasVisibleScriptureMark);if(kept.length!==value.segments.length)changed=true;if(kept.length)value.segments=kept;else{delete marks[verseKey];changed=true}}else if(!hasVisibleScriptureMark(value)){delete marks[verseKey];changed=true}}return changed}
function hasNotebookMark(value){return Array.isArray(value)?value.some(hasVisibleScriptureMark):Array.isArray(value?.segments)?value.segments.some(hasVisibleScriptureMark):hasVisibleScriptureMark(value)}
function countNotebookMarks(marks){return Object.values(marks||{}).filter(hasNotebookMark).length}
function countNotebookBreaks(breaks){return Array.isArray(breaks)?new Set(breaks.map(Number).filter(value=>Number.isInteger(value)&&value>0)).size:0}
function refreshPassageCacheFromStorage(){try{const saved=JSON.parse(localStorage.getItem('canvas-biblico-scripture-notes-v1')||'{}');if(!saved||typeof saved!=='object'||Array.isArray(saved))return;let anyChanged=false;for(const [id,data] of Object.entries(saved)){if(!data||typeof data!=='object')continue;if(passageCache[id])Object.assign(passageCache[id],data);else passageCache[id]=data;if(data.notes&&typeof data.notes==='object'){if(deduplicateLinkedNotes(data.notes))anyChanged=true}if(sanitizeScriptureMarks(passageCache[id].marks))anyChanged=true;if(Array.isArray(passageCache[id].studyNotebooks))for(const nb of passageCache[id].studyNotebooks)if(nb?.content&&sanitizeScriptureMarks(nb.content.marks))anyChanged=true}if(anyChanged)try{localStorage.setItem('canvas-biblico-scripture-notes-v1',JSON.stringify(passageCache))}catch{}}catch{}}
function parseNotebookPassageId(id){const parts=String(id||'').split(':');if(parts[0]==='offline'||parts[0]==='original'){if(parts.length!==4)return null;return {version:`${parts[0]}:${parts[1]}`,bookId:parts[2],chapter:Number(parts[3])}}if(parts.length!==3)return null;return {version:parts[0],bookId:parts[1],chapter:Number(parts[2])}}
function notebookVersionLabel(version){if(isOriginalVersion(version))return 'ORIG';return [...translationSelect.options].find(option=>option.value===version)?.textContent.split(' - ')[0]||offlineVersionId(version).toUpperCase()}
function studyNotebookLibraryEntries(){
  refreshPassageCacheFromStorage();
  const deduped=new Map(),caches=[{source:'sermon',data:passageCache||{}}];
  for(let index=0;index<localStorage.length;index++){const key=localStorage.key(index);if(!key||key==='canvas-biblico-scripture-notes-v1')continue;try{const readerState=JSON.parse(localStorage.getItem(key)||'null');if(readerState?.cache&&typeof readerState.cache==='object'&&!Array.isArray(readerState.cache))caches.push({source:key,data:readerState.cache})}catch{}}
  const scoreEntry=entry=>entry.noteCount*10+entry.markCount*10+entry.breakCount*5+(entry.chapterNote?20:0);
  const pushEntry=entry=>{
    const versionNorm=isOriginalVersion(entry.version)?`original:${offlineVersionId(entry.version)}`:offlineVersionId(entry.version);
    const dedupeKey=`${normalizeRef(entry.name)}|${normalizeRef(entry.book)}|${entry.chapter}|${versionNorm}`;
    const existing=deduped.get(dedupeKey);
    if(!existing){deduped.set(dedupeKey,entry);return}
    const nextScore=scoreEntry(entry),prevScore=scoreEntry(existing);
    if(nextScore>prevScore||(nextScore===prevScore&&entry.source==='sermon'&&existing.source!=='sermon'))deduped.set(dedupeKey,entry);
  };
  for(const cache of caches)for(const [id,data] of Object.entries(cache.data)){
    if(!data||typeof data!=='object')continue;
    const parsed=parseNotebookPassageId(id);if(!parsed)continue;const {version,bookId,chapter}=parsed;
    if(!version||!bookId||!Number.isInteger(chapter)||chapter<1)continue;
    const profiles=Array.isArray(data.studyNotebooks)?data.studyNotebooks:[];
    for(const profile of profiles){
      const content=profile?.content&&typeof profile.content==='object'?copyStudyNotebookContent(profile.content):profile?.id===data.activeStudyNotebookId?studyNotebookContent(data):copyStudyNotebookContent({});
      const noteCount=countNotebookNotes(content.notes),markCount=countNotebookMarks(content.marks),breakCount=countNotebookBreaks(content.breaks);
      const chapterNote=hasNotebookNoteText(content.chapterNote),hasContent=chapterNote||noteCount>0||markCount>0||breakCount>0;
      if(!hasContent)continue;
      const book=canonicalBibleBookName(bookId);
      pushEntry({id,source:cache.source,version,bookId,chapter,book,profileId:profile.id,name:profile.name||'Caderno principal',noteCount,markCount,breakCount,chapterNote});
    }
    if(!profiles.length&&(hasNotebookNoteText(data.chapterNote)||countNotebookNotes(data.notes)>0||countNotebookMarks(data.marks)>0||countNotebookBreaks(data.breaks)>0)){
      const book=canonicalBibleBookName(bookId);
      const noteCount=countNotebookNotes(data.notes),markCount=countNotebookMarks(data.marks),breakCount=countNotebookBreaks(data.breaks);
      pushEntry({id,source:cache.source,version,bookId,chapter,book,profileId:'study-default',name:'Caderno principal',noteCount,markCount,breakCount,chapterNote:hasNotebookNoteText(data.chapterNote)});
    }
  }
  return [...deduped.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')||a.book.localeCompare(b.book,'pt-BR')||a.chapter-b.chapter);
}
let notebookLibrarySort='chapter',notebookLibraryDirection='asc',notebookLibraryPage=0;
function openStudyNotebookLibrary(){
  closeBibleSearchLibrary();
  closeAllHeaderDrawers();
  let dialog=document.querySelector('#study-notebook-library-dialog');
  if(!dialog){
    dialog=document.createElement('section');dialog.id='study-notebook-library-dialog';dialog.className='sermon-library-screen notebook-library-screen';dialog.hidden=true;dialog.setAttribute('aria-labelledby','study-notebook-library-title');
    dialog.innerHTML='<div class="sermon-library-shell"><header class="library-header"><a href="#" class="library-brand" data-notebook-library-close><img src="./assets/teleios-icon.png" alt="" class="library-brand-icon"><span class="library-brand-label">Téleios</span></a><div class="library-header-actions"><button type="button" class="primary" data-notebook-manage="create">＋ Novo caderno</button></div></header><main class="sermon-library-main"><h1 id="study-notebook-library-title">Biblioteca de cadernos</h1><p class="library-intro">Seus capítulos com notas e realces, organizados por caderno.</p><div class="notebook-library-toolbar"><label class="library-search"><input type="search" data-notebook-search placeholder="Buscar capítulo ou caderno…" aria-label="Buscar capítulo ou caderno"></label><label class="study-notebook-library-filter"><span>Caderno</span><select data-notebook-library-select></select></label><div class="notebook-manager-actions"><button type="button" data-notebook-manage="new-chapter">Novo capítulo</button><button type="button" data-notebook-manage="rename">Renomear</button><button type="button" data-notebook-manage="duplicate">Duplicar</button><button type="button" data-notebook-manage="delete">Excluir</button></div></div><p data-notebook-manager-status role="status"></p><div class="study-notebook-library-list"></div><p class="study-notebook-library-empty" hidden>Nenhum capítulo com anotações encontrado.</p></main></div>';
    document.body.append(dialog);
    attachUnifiedHeaderToOverlay(dialog,'notebook-library-header-nav');
    dialog.querySelector('.notebook-library-toolbar').classList.add('library-table-toolbar');
    dialog.querySelector('.notebook-manager-actions').insertAdjacentHTML('beforebegin','<label class="library-sort-label">Ordenar por<select data-notebook-sort aria-label="Ordenar capítulos"><option value="chapter">Livro e capítulo</option><option value="notebook">Caderno</option><option value="version">Tradução</option><option value="notes">Notas</option><option value="marks">Formatação e realces</option></select></label><button type="button" class="library-sort-direction" data-notebook-sort-direction aria-label="Ordem crescente">↑</button>');
    dialog.querySelector('.notebook-library-toolbar').insertAdjacentHTML('beforeend','<span class="library-table-count" data-notebook-count></span>');
    const management=document.createElement('div');management.className='notebook-library-management';
    dialog.querySelector('.notebook-library-toolbar').before(management);management.append(dialog.querySelector('.study-notebook-library-filter'),dialog.querySelector('.notebook-manager-actions'));
    dialog.querySelectorAll('[data-notebook-manage]').forEach(button=>button.onclick=()=>{if(button.dataset.notebookManage==='new-chapter'){passagePickerNotebookName=dialog.querySelector('[data-notebook-library-select]').value;showPassagePicker('notebook')}else manageNotebook(button.dataset.notebookManage,dialog)});
    dialog.querySelector('[data-notebook-library-select]').onchange=()=>{notebookLibraryPage=0;renderStudyNotebookLibrary(dialog)};
    dialog.querySelector('[data-notebook-search]').oninput=()=>{notebookLibraryPage=0;renderStudyNotebookLibrary(dialog)};
    dialog.querySelector('[data-notebook-sort]').onchange=event=>{notebookLibrarySort=event.target.value;notebookLibraryPage=0;renderStudyNotebookLibrary(dialog)};
    dialog.querySelector('[data-notebook-sort-direction]').onclick=()=>{notebookLibraryDirection=notebookLibraryDirection==='asc'?'desc':'asc';notebookLibraryPage=0;renderStudyNotebookLibrary(dialog)};
    dialog.querySelector('.study-notebook-library-list').addEventListener('click',event=>{
      const pagination=event.target.closest('[data-notebook-page]');
      if(pagination){notebookLibraryPage+=pagination.dataset.notebookPage==='next'?1:-1;renderStudyNotebookLibrary(dialog);return}
      const button=event.target.closest('[data-notebook-library-entry]');if(!button)return;
      const entry=studyNotebookLibraryEntries().find(item=>item.id===button.dataset.entry&&item.profileId===button.dataset.profile&&item.source===button.dataset.source);if(!entry)return;
      closeStudyNotebookLibrary();$('sermon-library-screen').hidden=true;document.body.classList.remove('sermon-library-open');
      let data;
      if(entry.source==='sermon')data=passageCache[entry.id];
      else{const state=JSON.parse(localStorage.getItem(entry.source)||'{}');data=state.cache?.[entry.id]}
      if(data){
        const profiles=entry.source==='sermon'?ensureStudyNotebooks(data):(data.studyNotebooks||[]),profile=profiles.find(item=>item.id===entry.profileId);
        if(profile){syncStudyNotebookContent(data);data.activeStudyNotebookId=profile.id;applyStudyNotebookContent(data,profile.content||{})}
        passageCache[entry.id]=data;
        try{localStorage.setItem('canvas-biblico-scripture-notes-v1',JSON.stringify(passageCache))}catch{}
      }
      openStandaloneBible(false);
      if([...translationSelect.options].some(option=>option.value===entry.version))translationSelect.value=entry.version;
      bookSelect.value=entry.bookId;chapterInput.value=String(entry.chapter);openPassageReference(`${entry.book} ${entry.chapter}`);
    });
  }
  renderStudyNotebookLibrary(dialog);dialog.hidden=false;document.body.classList.add('notebook-library-open');syncUnifiedHeaderActiveNav('notebooks');dialog.querySelector('[data-notebook-search]').focus();
}
function closeStudyNotebookLibrary(){
  const screen=document.querySelector('#study-notebook-library-dialog');if(screen)screen.hidden=true;document.body.classList.remove('notebook-library-open');
  syncUnifiedHeaderActiveNav();
}
function renderStudyNotebookLibrary(dialog){
  const entries=studyNotebookLibraryEntries(),select=dialog.querySelector('[data-notebook-library-select]'),names=[...new Set([...notebookCatalog(),...entries.map(entry=>entry.name)])].sort((a,b)=>a.localeCompare(b,'pt-BR')),previous=select.value;
  select.replaceChildren(Object.assign(document.createElement('option'),{value:'',textContent:'Todos os cadernos'}),...names.map(name=>{const option=document.createElement('option');option.value=name;option.textContent=name;return option}));
  if(names.includes(previous))select.value=previous;
  const rawQuery=dialog.querySelector('[data-notebook-search]').value.trim(),query=normalizeRef(rawQuery),parsedRef=rawQuery?parseReference(rawQuery):null,parsedBook=parsedRef?bibleReferenceBooks.find(book=>normalizeRef(book.name)===normalizeRef(parsedRef.book.name)):null;
  const entryBookMeta=entry=>bibleReferenceBooks.find(book=>book.id===entry.bookId||normalizeRef(book.name)===normalizeRef(entry.book));
  const filtered=entries.filter(entry=>{
    if(select.value&&entry.name!==select.value)return false;
    if(!query)return true;
    const refBook=entryBookMeta(entry);
    if(parsedRef&&parsedBook){
      const sameBook=refBook?refBook.id===parsedBook.id:normalizeRef(entry.book)===normalizeRef(parsedRef.book.name);
      return sameBook&&entry.chapter===parsedRef.chapter;
    }
    const aliases=refBook?[refBook.id,...(refBook.altNames||[])].join(' '):'';
    const haystack=normalizeRef(`${entry.book} ${entry.chapter} ${aliases} ${entry.name} ${offlineVersionId(entry.version)}`);
    if(haystack.includes(query))return true;
    const strictQuery=strictRef(rawQuery);
    if(strictQuery&&refBook){
      const tokens=[refBook.id,refBook.name,...(refBook.altNames||[])].map(strictRef);
      if(tokens.some(tok=>tok===strictQuery))return true;
    }
    return false;
  }),list=dialog.querySelector('.study-notebook-library-list');
  const chapterOrder=(a,b)=>{
    const bookIndex=entry=>bibleReferenceBooks.findIndex(book=>book.id===entry.bookId||normalizeRef(book.name)===normalizeRef(entry.book));
    const ai=bookIndex(a),bi=bookIndex(b);
    return (ai<0?999:ai)-(bi<0?999:bi)||compareText(a.book,b.book)||a.chapter-b.chapter||compareText(a.name,b.name)||compareText(a.version,b.version)||compareText(a.source,b.source);
  };
  const notes=entry=>entry.noteCount+Number(entry.chapterNote);
  filtered.sort((a,b)=>{
  const value=notebookLibrarySort==='notebook'?compareText(a.name,b.name):notebookLibrarySort==='version'?compareText(offlineVersionId(a.version),offlineVersionId(b.version)):notebookLibrarySort==='notes'?notes(a)-notes(b):notebookLibrarySort==='marks'?(a.markCount+a.breakCount)-(b.markCount+b.breakCount):0;
    return (value||chapterOrder(a,b))*(notebookLibraryDirection==='asc'?1:-1);
  });
  const pageSize=10,pages=Math.max(1,Math.ceil(filtered.length/pageSize));notebookLibraryPage=Math.max(0,Math.min(notebookLibraryPage,pages-1));
  const visible=filtered.slice(notebookLibraryPage*pageSize,(notebookLibraryPage+1)*pageSize),esc=escapeHtml;
  list.innerHTML=`<div class="library-table-scroll"><table class="library-table notebook-library-table"><caption class="sr-only">Capítulos com anotações, formatações e realces nos cadernos de estudo</caption><thead><tr><th scope="col">Capítulo</th><th scope="col">Caderno</th><th scope="col">Tradução</th><th scope="col">Notas</th><th scope="col">Formatação e realces</th></tr></thead><tbody>${visible.map(entry=>`<tr><td><button type="button" class="library-row-open" data-notebook-library-entry="${esc(entry.id)}" data-entry="${esc(entry.id)}" data-profile="${esc(entry.profileId)}" data-source="${esc(entry.source)}" aria-label="Abrir ${esc(entry.book)} ${entry.chapter}, ${esc(entry.name)}, ${esc(notebookVersionLabel(entry.version))}"><span>${esc(entry.book)} ${entry.chapter}</span></button></td><td>${esc(entry.name)}</td><td>${esc(notebookVersionLabel(entry.version))}</td><td>${notes(entry)}</td><td>${entry.markCount+entry.breakCount}</td></tr>`).join('')}</tbody></table></div><nav class="library-pagination" aria-label="Paginação dos capítulos"><span>${filtered.length?`${notebookLibraryPage*pageSize+1}-${Math.min((notebookLibraryPage+1)*pageSize,filtered.length)} de ${filtered.length}`:'0 capítulos'}</span><div><button type="button" data-notebook-page="prev" ${notebookLibraryPage===0?'disabled':''} aria-label="Página anterior">‹</button><span>Página ${notebookLibraryPage+1} de ${pages}</span><button type="button" data-notebook-page="next" ${notebookLibraryPage>=pages-1?'disabled':''} aria-label="Próxima página">›</button></div></nav>`;
  dialog.querySelector('[data-notebook-sort]').value=notebookLibrarySort;
  const direction=dialog.querySelector('[data-notebook-sort-direction]');direction.textContent=notebookLibraryDirection==='asc'?'↑':'↓';direction.setAttribute('aria-label',notebookLibraryDirection==='asc'?'Ordem crescente':'Ordem decrescente');
  dialog.querySelector('[data-notebook-count]').textContent=`${filtered.length} ${filtered.length===1?'capítulo':'capítulos'}`;
  dialog.querySelectorAll('.notebook-manager-actions button').forEach(button=>button.disabled=!select.value);
  dialog.querySelector('.study-notebook-library-filter').hidden=!names.length;dialog.querySelector('.study-notebook-library-empty').hidden=filtered.length>0;
}
function openStudyNotebookSidebar(reader,context){
  const body=reader.closest('.dock-pane-body');if(!body)return;
  let sidebar=[...body.children].find(child=>child.classList.contains('study-notebook-sidebar'));
  if(!sidebar){
    sidebar=document.createElement('aside');sidebar.className='study-notebook-sidebar';sidebar.hidden=true;sidebar.setAttribute('aria-label','Cadernos de estudo');
    sidebar.innerHTML='<header><div><strong>Cadernos de estudo</strong><span data-study-notebook-reference></span></div><button type="button" data-study-notebook-close aria-label="Fechar cadernos">×</button></header><div class="study-notebook-content"><label class="study-notebook-field"><span>Caderno ativo</span><select data-study-notebook-select aria-label="Selecionar caderno"></select></label><button type="button" class="quiet-button" data-study-notebook-move-toggle aria-expanded="false">Mover anota&#231;&#245;es e realces</button><div data-study-notebook-move-panel hidden><label class="study-notebook-field"><span>Para qual caderno?</span><select data-study-notebook-move-target aria-label="Caderno de destino"></select></label><button type="button" class="quiet-button" data-study-notebook-move disabled>Confirmar movimenta&#231;&#227;o</button></div><details class="study-notebook-actions-menu"><summary>Opções do caderno</summary><div class="study-notebook-actions-options"><button type="button" class="quiet-button" data-study-notebook-rename-toggle>Renomear</button><button type="button" class="quiet-button study-notebook-delete" data-study-notebook-delete>Remover</button><button type="button" class="quiet-button" data-study-notebook-create-toggle>Novo caderno</button></div></details><form data-study-notebook-rename-form hidden><label class="study-notebook-field"><span>Novo nome</span><input data-study-notebook-rename-input maxlength="60" required></label><div class="study-notebook-actions"><button type="submit" class="primary">Salvar nome</button><button type="button" class="quiet-button" data-study-notebook-rename-cancel>Cancelar</button></div></form><form data-study-notebook-create-form hidden><label class="study-notebook-field"><span>Nome do novo caderno</span><input data-study-notebook-create-input maxlength="60" placeholder="Ex.: Exegese" required></label><div class="study-notebook-actions"><button type="submit" class="primary">Criar e abrir caderno</button><button type="button" class="quiet-button" data-study-notebook-create-cancel>Cancelar</button></div></form><p class="study-notebook-status" role="status" aria-live="polite"></p></div>';
    body.append(sidebar);
    sidebar.querySelector('[data-study-notebook-close]').onclick=()=>{sidebar.hidden=true;sidebar._studyNotebookContext?.trigger?.setAttribute('aria-expanded','false')};
    sidebar.querySelector('[data-study-notebook-move-toggle]').onclick=()=>{const panel=sidebar.querySelector('[data-study-notebook-move-panel]'),toggle=sidebar.querySelector('[data-study-notebook-move-toggle]');panel.hidden=!panel.hidden;toggle.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden)sidebar.querySelector('[data-study-notebook-move-target]').focus()};
    sidebar.querySelector('[data-study-notebook-move]').onclick=()=>{const context=sidebar._studyNotebookContext,target=sidebar.querySelector('[data-study-notebook-move-target]').value,result=context.move(target);sidebar.querySelector('.study-notebook-status').textContent=result.message;if(result.ok)renderStudyNotebookSidebar(sidebar,context)};
    sidebar.querySelector('[data-study-notebook-select]').onchange=event=>{const result=sidebar._studyNotebookContext.select(event.target.value);if(result){sidebar.querySelector('[data-study-notebook-rename-form]').hidden=true;sidebar.querySelector('[data-study-notebook-create-form]').hidden=true;renderStudyNotebookSidebar(sidebar,sidebar._studyNotebookContext);sidebar.querySelector('.study-notebook-status').textContent='Caderno aberto.'}};
    sidebar.querySelector('[data-study-notebook-rename-toggle]').onclick=()=>{sidebar.querySelector('.study-notebook-actions-menu').open=false;sidebar.querySelector('[data-study-notebook-create-form]').hidden=true;const form=sidebar.querySelector('[data-study-notebook-rename-form]');form.hidden=!form.hidden;if(!form.hidden)sidebar.querySelector('[data-study-notebook-rename-input]').focus()};
    sidebar.querySelector('[data-study-notebook-create-toggle]').onclick=()=>{sidebar.querySelector('.study-notebook-actions-menu').open=false;sidebar.querySelector('[data-study-notebook-rename-form]').hidden=true;const form=sidebar.querySelector('[data-study-notebook-create-form]');form.hidden=!form.hidden;if(!form.hidden)sidebar.querySelector('[data-study-notebook-create-input]').focus()};
    sidebar.querySelector('[data-study-notebook-delete]').onclick=()=>{const context=sidebar._studyNotebookContext,active=context.profiles().find(profile=>profile.id===context.activeId());sidebar.querySelector('.study-notebook-actions-menu').open=false;sidebar.querySelector('[data-study-notebook-rename-form]').hidden=true;sidebar.querySelector('[data-study-notebook-create-form]').hidden=true;if(!active||!confirm(`Remover o caderno “${active.name}” e apagar suas notas e formatações deste capítulo?`))return;const result=context.remove();sidebar.querySelector('.study-notebook-status').textContent=result.message;if(result.ok)renderStudyNotebookSidebar(sidebar,context)};
    sidebar.querySelector('[data-study-notebook-rename-cancel]').onclick=()=>{sidebar.querySelector('[data-study-notebook-rename-form]').hidden=true;renderStudyNotebookSidebar(sidebar,sidebar._studyNotebookContext)};
    sidebar.querySelector('[data-study-notebook-create-cancel]').onclick=()=>{sidebar.querySelector('[data-study-notebook-create-form]').hidden=true};
    sidebar.querySelector('[data-study-notebook-rename-form]').onsubmit=event=>{event.preventDefault();const form=event.currentTarget,result=sidebar._studyNotebookContext.rename(sidebar.querySelector('[data-study-notebook-rename-input]').value);sidebar.querySelector('.study-notebook-status').textContent=result.message||'Caderno renomeado.';if(result.ok){renderStudyNotebookSidebar(sidebar,sidebar._studyNotebookContext);form.hidden=true}};
    sidebar.querySelector('[data-study-notebook-create-form]').onsubmit=event=>{event.preventDefault();const form=event.currentTarget,input=sidebar.querySelector('[data-study-notebook-create-input]'),result=sidebar._studyNotebookContext.create(input.value);sidebar.querySelector('.study-notebook-status').textContent=result.message||'Caderno criado e aberto.';if(result.ok){input.value='';renderStudyNotebookSidebar(sidebar,sidebar._studyNotebookContext);form.hidden=true}};
  }
  const sameOpen=!sidebar.hidden&&sidebar.dataset.notebookKey===context.notebookKey;
  if(!sameOpen){
    for(const child of body.children){
      if(child===sidebar)continue;
      if(child.classList.contains('chapter-annotation-sidebar')){child.hidden=true;child._chapterNoteContext?.trigger?.setAttribute('aria-expanded','false')}
      if(child.classList.contains('scripture-note-sidebar')){child.hidden=true;child._scriptureNoteContext?.trigger?.setAttribute('aria-expanded','false')}
      if(child.classList.contains('bible-search-sidebar')){child.hidden=true;child._bibleSearchContext?.trigger?.setAttribute('aria-expanded','false')}
      if(child.classList.contains('shared-highlight-preset-sidebar'))child.hidden=true;
    }
    body.querySelectorAll('[data-open-highlight-presets]').forEach(button=>button.setAttribute('aria-expanded','false'));
  }
  sidebar.hidden=sameOpen;
  if(sameOpen){context.trigger?.setAttribute('aria-expanded','false');return}
  sidebar.dataset.notebookKey=context.notebookKey;sidebar._studyNotebookContext=context;
  sidebar.querySelector('.study-notebook-status').textContent='';
  renderStudyNotebookSidebar(sidebar,context);
  context.trigger?.setAttribute('aria-expanded','true');
}
function verseTextLength(root){const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(node){return node.parentElement?.closest('.verse-number,.footnote-anchor,.inline-footnote-ref,.inline-footnote-popover')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT}});let length=0;while(walker.nextNode())length+=walker.currentNode.nodeValue.length;return length}
function verseTextOffset(root,container,offset){if(container.nodeType===Node.TEXT_NODE){const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(node){return node.parentElement?.closest('.verse-number,.inline-footnote-ref,.inline-footnote-popover')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT}});let total=0;while(walker.nextNode()){if(walker.currentNode===container)return Math.min(total+offset,verseTextLength(root));total+=walker.currentNode.nodeValue.length}return total}try{const range=document.createRange();range.setStartAfter(root.querySelector('.verse-number'));range.setEnd(container,offset);return Math.min(range.toString().length,verseTextLength(root))}catch{return 0}}
function mergeVerseRanges(ranges){
  const sorted=[...ranges].filter(range=>Number.isFinite(Number(range.number))&&Number(range.end)>Number(range.start)).map(range=>({number:Number(range.number),start:Number(range.start),end:Number(range.end)})).sort((a,b)=>a.number-b.number||a.start-b.start||a.end-b.end),merged=[];
  for(const range of sorted){const previous=merged.at(-1);if(previous&&previous.number===range.number&&range.start<=previous.end)previous.end=Math.max(previous.end,range.end);else merged.push(range)}
  return merged;
}
function verseRangesFromSelection(range,root=passageRoot){
  if(!range||range.collapsed||!root)return [];
  const ranges=[];
  for(const verse of root.querySelectorAll('.verse-text'))try{
    if(!range.intersectsNode(verse))continue;
    const textLength=verseTextLength(verse),startsInside=verse===range.startContainer||verse.contains(range.startContainer),endsInside=verse===range.endContainer||verse.contains(range.endContainer),start=startsInside?verseTextOffset(verse,range.startContainer,range.startOffset):0,end=endsInside?verseTextOffset(verse,range.endContainer,range.endOffset):textLength;
    if(end>start)ranges.push({number:Number(verse.dataset.verse),start,end});
  }catch{}
  return mergeVerseRanges(ranges);
}
const CACHED_BIBLE_SELECTION_TTL_MS=90_000;
let cachedBibleSelection={reader:null,book:'',chapter:0,ranges:[],at:0};
function saveCachedBibleSelection(reader,book,chapter,ranges){
  const merged=mergeVerseRanges(ranges||[]);
  if(!reader||!merged.length)return;
  cachedBibleSelection={reader,book:String(book||''),chapter:Number(chapter)||0,ranges:merged,at:Date.now()};
}
function getCachedBibleSelection(reader,book,chapter){
  if(!cachedBibleSelection.ranges.length||!reader)return [];
  if(cachedBibleSelection.reader!==reader)return [];
  if(cachedBibleSelection.book!==String(book||'')||cachedBibleSelection.chapter!==(Number(chapter)||0))return [];
  if(Date.now()-cachedBibleSelection.at>CACHED_BIBLE_SELECTION_TTL_MS)return [];
  return cachedBibleSelection.ranges.map(r=>({...r}));
}
function clearCachedBibleSelection(reader=null){
  if(!reader||cachedBibleSelection.reader===reader)cachedBibleSelection={reader:null,book:'',chapter:0,ranges:[],at:0};
}
function selectedVerseRanges(){
  const state=currentPassageData(),ranges=multiSelectedRanges.map(range=>({...range})),selection=document.getSelection(),nativeSelection=!!(selection&&!selection.isCollapsed&&selection.rangeCount&&passageRoot.contains(selection.getRangeAt(0).commonAncestorContainer));
  for(const value of state.selected||[]){const verse=passageRoot.querySelector(`.verse-text[data-verse="${Number(value)}"]`);if(verse)ranges.push({number:Number(value),start:0,end:verseTextLength(verse)})}
  if(nativeSelection)ranges.push(...verseRangesFromSelection(selection.getRangeAt(0),passageRoot));
  const merged=mergeVerseRanges(ranges);
  if(merged.length)return merged;
  return getCachedBibleSelection($('stage-bible-pane'),bookSelect.value,Number(chapterInput.value));
}
document.addEventListener('selectionchange',()=>{
  const selection=document.getSelection();
  if(!selection||selection.isCollapsed||!selection.rangeCount)return;
  const range=selection.getRangeAt(0);
  const node=range.commonAncestorContainer.nodeType===Node.ELEMENT_NODE?range.commonAncestorContainer:range.commonAncestorContainer.parentElement;
  const targetPassageRoot=node?.closest?.('.passage-text');
  if(!targetPassageRoot)return;
  const readerPane=targetPassageRoot.closest('.stage-bible-pane');
  if(!readerPane)return;
  const picked=verseRangesFromSelection(range,targetPassageRoot);
  if(!picked.length)return;
  lastSelectedBibleReader=readerPane;
  if(readerPane.dataset.independentReader==='true'){
    const bSel=readerPane.querySelector('[data-reader-copy-id="book"]');
    const cInp=readerPane.querySelector('[data-reader-copy-id="chapter"]');
    saveCachedBibleSelection(readerPane,bSel?.value||'',Number(cInp?.value)||0,picked);
  }else{
    saveCachedBibleSelection(readerPane,bookSelect.value,Number(chapterInput.value),picked);
  }
});
function captureBibleTextSelection(event){
  const selection=document.getSelection(),root=verseNoteReferenceEdit?.root||passageRoot;if(!selection||selection.isCollapsed||!selection.rangeCount||!root?.contains(selection.getRangeAt(0).commonAncestorContainer))return;
  if(root===passageRoot&&!verseNoteReferenceEdit&&!(event.ctrlKey||event.metaKey)){passageRoot._preserveNativeSelectionClick=true;lastSelectedBibleReader=root.closest('.stage-bible-pane')||$('stage-bible-pane');return}
  const picked=verseRangesFromSelection(selection.getRangeAt(0),root);if(!picked.length)return;lastSelectedBibleReader=root.closest('.stage-bible-pane')||$('stage-bible-pane');
  if(verseNoteReferenceEdit){if(event.ctrlKey||event.metaKey){const edit=verseNoteReferenceEdit;edit.ranges=mergeVerseRanges([...edit.ranges,...picked]);edit.status.textContent=`${edit.ranges.length} trecho(s) selecionado(s). Continue com Ctrl ou clique em “Concluir seleção”.`;const finish=edit.status.parentElement?.querySelector('.verse-annotation-reference-finish');if(finish)finish.hidden=false;selection.removeAllRanges();if(root===passageRoot){multiSelectedRanges=edit.ranges;renderScriptureVerses(bookSelect.value,Number(chapterInput.value))}else{root._setMultiRanges?.(edit.ranges);root._renderVerses?.()}return}const ranges=verseNoteReferenceEdit.ranges.length?mergeVerseRanges([...verseNoteReferenceEdit.ranges,...picked]):picked;applyVerseNoteReferenceSelection(ranges);return}
  if(root!==passageRoot)return;
  if(!(event.ctrlKey||event.metaKey))return;
  multiSelectedRanges=mergeVerseRanges([...multiSelectedRanges,...picked]);currentPassageData().selected=[];selection.removeAllRanges();renderScriptureVerses(bookSelect.value,Number(chapterInput.value));
}
document.addEventListener('mousedown',event=>{passageRoot._preserveNativeSelectionClick=false;if(!passageRoot.contains(event.target)||event.ctrlKey||event.metaKey||!multiSelectedRanges.length)return;multiSelectedRanges=[];document.querySelectorAll('.verse-multi-selected').forEach(element=>element.classList.remove('verse-multi-selected'))},true);
document.addEventListener('mouseup',captureBibleTextSelection);
function retainVerseSelection(state,ranges){state.selected=[]}
function selectedVerseNumbers(){return selectedVerseRanges().map(range=>range.number)}
function legacyMarkSegments(value,length){if(Array.isArray(value))return value;if(value&&typeof value==='object'){if(Array.isArray(value.segments))return value.segments;if(value.color||value.underline)return [{start:0,end:length,...value}]}return []}
function verseNotes(value,length){if(Array.isArray(value))return value;if(typeof value==='string'&&value)return [{start:0,end:length,text:value}];if(value&&typeof value==='object'&&value.text)return [{start:value.start||0,end:value.end??length,text:value.text}];return []}
function collectLinkedNotes(notesMap,linkedId){
  const linked=[];
  for(const [verseKey,value] of Object.entries(notesMap)){
    const arr=verseNotes(value,0);
    for(const note of arr){if(note.linkedId&&note.linkedId===linkedId)linked.push({verseKey,note})}
  }
  return linked;
}
function propagateLinkedNoteText(notesMap,linkedId,newText){
  for(const [verseKey,value] of Object.entries(notesMap)){
    const arr=verseNotes(value,0);
    let changed=false;
    for(const note of arr){if(note.linkedId===linkedId){note.text=newText;changed=true}}
    if(changed)notesMap[verseKey]=arr;
  }
}
// Detect notes with identical text across multiple verses and assign a shared linkedId.
// This repairs data imported before linkedId was introduced.
function deduplicateLinkedNotes(notesMap){
  // Group note entries by their text content
  const byText=new Map();// text -> [{verseKey,note,arr}]
  for(const [verseKey,value] of Object.entries(notesMap)){
    const arr=Array.isArray(value)?value:verseNotes(value,0);
    for(const note of arr){
      if(!note.text||note.linkedId)continue;
      if(!byText.has(note.text))byText.set(note.text,[]);
      byText.get(note.text).push({verseKey,note,arr});
    }
  }
  let changed=false;
  for(const [,entries] of byText){
    if(entries.length<2)continue;
    const linkedId=crypto.randomUUID();
    for(const {note,arr,verseKey} of entries){note.linkedId=linkedId;notesMap[verseKey]=arr}
    changed=true;
  }
  return changed;
}
function renderScriptureVerses(book,chapter){const state=currentPassageData(),starts=paragraphStarts(book,chapter,activeVerses);passageRoot.replaceChildren();let paragraph=null;for(const verse of activeVerses){if(starts.has(Number(verse.number))||!paragraph){paragraph=document.createElement('p');paragraph.className='bible-paragraph';passageRoot.append(paragraph)}const key=String(verse.number),text=String(verse.text),textLength=text.length,span=document.createElement('span');span.className='verse-text';span.dataset.verse=verse.number;if((state.selected||[]).includes(Number(verse.number)))span.classList.add('is-selected');const num=document.createElement('span');num.className='verse-number';num.textContent=verse.number;num.setAttribute('aria-label',`Vers\u00edculo ${verse.number}`);num.title=`Selecionar vers\u00edculo ${verse.number}`;num.tabIndex=0;num.onclick=event=>{event.stopPropagation();const number=Number(verse.number),chapterNumber=Number(chapterInput.value),anchor=passageRoot._verseSelectionAnchor;if(event.shiftKey&&anchor&&anchor.book===book&&anchor.chapter===chapterNumber){const start=Math.min(anchor.number,number),end=Math.max(anchor.number,number);state.selected=activeVerses.filter(item=>Number(item.number)>=start&&Number(item.number)<=end).map(item=>Number(item.number))}else if(window.isOriginalPanelOpen?.()&&!event.ctrlKey&&!event.metaKey){state.selected=[number];passageRoot._verseSelectionAnchor={book,chapter:chapterNumber,number}}else{const selected=new Set(state.selected||[]);selected.has(number)?selected.delete(number):selected.add(number);state.selected=[...selected];passageRoot._verseSelectionAnchor={book,chapter:chapterNumber,number}}persistPassageData();renderScriptureVerses(book,chapter);if(window.isOriginalPanelOpen?.()&&state.selected.length){window.syncOriginalForVerseClick?.(book,chapterNumber,event.shiftKey?state.selected:[number])}};num.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();num.click()}};span.append(num);const marks=legacyMarkSegments(state.marks[key],textLength),notes=verseNotes(state.notes[key],textLength).filter(note=>note.text);const verseMultiRanges=multiSelectedRanges.filter(range=>range.number===Number(verse.number)),points=new Set([0,textLength]);for(const item of [...marks,...notes,...verseMultiRanges]){points.add(Math.max(0,Math.min(textLength,Number(item.start)||0)));points.add(Math.max(0,Math.min(textLength,Number(item.end??textLength)||0)))}const ordered=[...points].sort((a,b)=>a-b);for(let index=0;index<ordered.length-1;index++){const start=ordered[index],end=ordered[index+1];if(end<=start)continue;const mark=marks.filter(item=>Number(item.start)<=start&&Number(item.end??textLength)>=end).at(-1);const value=text.slice(start,end),isMultiSelected=verseMultiRanges.some(range=>start>=range.start&&end<=range.end);let segmentNode;if(hasVisibleScriptureMark(mark)){const marked=document.createElement('span');marked.className='verse-mark';marked.textContent=value;paintPreset(marked,mark,themedHighlight(mark.backgroundColor||mark.color));segmentNode=marked}else segmentNode=document.createTextNode(value);if(isMultiSelected){const selected=document.createElement('span');selected.className='verse-multi-selected';selected.append(segmentNode);span.append(selected)}else span.append(segmentNode);for(const [noteIndex,note] of notes.entries())if(Number(note.end)===end){const anchor=document.createElement('span');anchor.className='footnote-anchor';const ref=document.createElement('button');ref.type='button';ref.className='inline-footnote-ref';ref.dataset.noteNumber=String(noteIndex+1);const nk=noteItemKey(verse.number,noteIndex,note.linkedId);ref.dataset.noteKey=nk;ref.setAttribute('aria-label',`Abrir nota ${noteIndex+1} do vers\u00edculo ${verse.number}`);ref.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3.5h10v7H7l-3.5 2v-9Z"/></svg>';const pop=document.createElement('span');pop.className='inline-footnote-popover';pop.textContent=note.text;ref.onclick=event=>{event.stopPropagation();if(pop.classList.contains('is-positioned')){clearTimeout(ref._popoverOpenTimer);delete ref._popoverOpenTimer;clearPopoverPosition(pop);return}updateScriptureNoteTooltip({target:ref,type:'pointerover',relatedTarget:null})};anchor.append(ref,pop);span.append(anchor)}}paragraph.append(span,document.createTextNode(' '))}}
let passageLoadSerial=0;
function setPassageWorkspace(standalone,loadSaved=true){
  standaloneBibleWorkspace=standalone;clearAllBibleSelections();passageStateKey=standalone?standalonePassageStateKey:sermonPassageStateKey;passageTabs=[];
  let savedActiveId='';
  if(loadSaved){
    try{const storedPassageTabs=JSON.parse(localStorage.getItem(passageStateKey)||'[]');passageTabs=Array.isArray(storedPassageTabs)?storedPassageTabs:[]}catch{passageTabs=[]}
    if(offlineBibles.length)passageTabs=passageTabs.filter(tab=>tab&&tab.book&&Number(tab.chapter)>=1&&(isOriginalVersion(tab.version)||offlineBibles.some(bible=>bible.id===offlineVersionId(tab.version))));
    if(standalone){try{savedActiveId=localStorage.getItem(standaloneActivePassageIdKey)||''}catch{}}
  }
  currentPassageId='';selectedRange=null;activeVerses=[];passageLoadSerial++;
  const first=passageTabs.find(tab=>tab.id===savedActiveId)||passageTabs[0];
  if(first){const targetVersion=!standalone&&[...translationSelect.options].some(option=>option.value===first.version)?first.version:resolvePreferredBibleVersion(first.version);if(targetVersion&&[...translationSelect.options].some(option=>option.value===targetVersion))translationSelect.value=targetVersion;bookSelect.value=first.book;chapterInput.value=first.chapter;selectedRange=first.range||null;currentPassageId=first.id;renderPassageTabs();if(loadSaved&&apiBooks.length)loadPassage(true)}
  else{const preferred=resolvePreferredBibleVersion(translationSelect.value);if(preferred&&[...translationSelect.options].some(option=>option.value===preferred))translationSelect.value=preferred;renderPassageTabs();clearBibleArtBackdrop($('stage-bible-pane'));$('passage-title').textContent='Selecionar passagem';$('reference-input').value='';applyBibleBadgeLabel($('translation-badge'),translationSelect.selectedOptions[0]?.textContent||'—',translationSelect.value);syncMobileChapterNav($('stage-bible-pane'),true,true);passageRoot.removeAttribute('aria-busy');passageRoot.replaceChildren(Object.assign(document.createElement('p'),{className:'reader-placeholder',textContent:standalone?'Escolha uma passagem para come\u00e7ar a leitura.':'Adicione uma passagem para come\u00e7ar.'}))}
}
function syncAllBibleArtBackdrops(){
  const mainPane=$('stage-bible-pane');
  if(mainPane){
    ensureBibleArtToggle(mainPane,()=>syncAllBibleArtBackdrops());
    if(passageTabs.length)updateBibleArtBackdrop(mainPane,bookSelect.value,Math.max(1,Number(chapterInput.value)||1),selectedRange);
    else clearBibleArtBackdrop(mainPane);
  }
  document.querySelectorAll('.independent-reader-pane').forEach(pane=>pane._syncBibleArt?.());
}
window.addEventListener('storage',event=>{
  if(event.key==='canvas-biblico-bible-art-v1'||event.key==='teleios-bible-art-v1'||event.key===null)syncAllBibleArtBackdrops();
});
async function loadPassage(replaceActive=false){const sermonAtRequest=sermonData,request=++passageLoadSerial,version=translationSelect.value,book=bookSelect.value,chapter=Math.max(1,Number(chapterInput.value)||1);chapterInput.value=chapter;const syncEntry=bibleScrollSyncPanes.get(passageRoot),prevRef=syncEntry?.lastRef?{...syncEntry.lastRef}:null;if(syncEntry)syncEntry.lastRef={book,chapter};const chapterBook=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===book),previousButton=$('chapter-prev'),nextButton=$('chapter-next'),prevDisabled=chapter<=1,nextDisabled=!!chapterBook?.chapters&&chapter>=chapterBook.chapters;if(previousButton)previousButton.disabled=prevDisabled;if(nextButton)nextButton.disabled=nextDisabled;syncMobileChapterNav($('stage-bible-pane'),prevDisabled,nextDisabled);const id=passageId(version,book,chapter),activeTab=passageTabs.find(tab=>tab.id===currentPassageId),existingTab=passageTabs.find(tab=>tab.id===id);if(replaceActive&&activeTab&&activeTab.id!==id){if(existingTab&&existingTab!==activeTab)passageTabs=passageTabs.filter(tab=>tab!==existingTab);activeTab.id=id;activeTab.version=version;activeTab.book=book;activeTab.chapter=chapter;currentPassageId=id;}else currentPassageId=id;if(replaceActive)syncBiblePassageChange(passageRoot,prevRef,{book,chapter});const noteState=currentPassageData(),noteButton=$('chapter-annotation-button'),bookName=chapterBook?.name||book;refreshOpenChapterAnnotationSidebar($('stage-bible-pane'),{noteKey:`${$('stage-bible-pane').closest('.dock-pane')?.dataset.paneId||'stage-bible-pane'}:${id}`,title:`${bookName} ${chapter}`,value:noteState.chapterNote||'',trigger:noteButton,getVerseData(){return {verses:activeVerses,notes:currentPassageData().notes,bookName,chapter,passageRoot,saveNotes(){persistPassageData();updateAnnotationBadge(noteButton,currentPassageData(),activeVerses);renderScriptureVerses(book,chapter)}}},save(value){noteState.chapterNote=value;persistPassageData();noteButton?.setAttribute('aria-pressed',String(!!value))}});noteButton?.setAttribute('aria-pressed',String(!!noteState.chapterNote));const nbCtx=mainStudyNotebookContext($('stage-bible-pane'));syncReaderNotebookSelect($('stage-bible-pane'),nbCtx);refreshOpenStudyNotebookSidebar($('stage-bible-pane'),nbCtx);const currentTab=passageTabs.find(tab=>tab.id===id),shortBook=bookShortName(chapterBook||{name:book}),tabLabel=selectedRange?.book===book?readableReference(shortBook,selectedRange.chapter,selectedRange.start,selectedRange.end,selectedRange.endChapter||chapter):`${shortBook} ${chapter}`;if(!currentTab)passageTabs.push({id,book,chapter,version,range:selectedRange,label:tabLabel});else Object.assign(currentTab,{book,chapter,version,range:selectedRange,label:tabLabel});renderPassageTabs();ensureBibleArtToggle($('stage-bible-pane'),()=>syncAllBibleArtBackdrops());updateBibleArtBackdrop($('stage-bible-pane'),book,chapter,selectedRange);persistPassageData();passageRoot.innerHTML='';passageRoot.setAttribute('aria-busy','true');try{let data;data=await fetchChapter(version,book,chapter);if(request!==passageLoadSerial)return;passageRoot.removeAttribute('aria-busy');activeVerses=(data.verses||[]).map(item=>({number:Number(item.number??item.verse),text:item.text||''})).filter(item=>item.text);if(!activeVerses.length)throw Error('Conteúdo vazio');if(activeSermonId&&sermonAtRequest===sermonData&&!sermonData.form_genre){
  const reference=parseReference(sermonData.h_texto||sermonData.texto);
  if((reference?.book.abbrev?.pt||reference?.book.abbrev)===book&&reference.chapter===chapter){
    sermonData.form_genre=inferSermonGenre(book,activeVerses);
    saveSermon();
    for(const pane of dockPanes)if(pane.root?.querySelector('[data-sermon-field="form_genre"]'))renderStage(pane.stage,pane.root);
  }
}const bookName=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===book)?.name||book;$('reference-input').value=readableReference(bookShortName({name:bookName}),chapter,selectedRange?.start,selectedRange?.end,selectedRange?.endChapter||chapter);const selectedName=translationSelect.selectedOptions[0]?.textContent||version;$('passage-title').textContent=`${bookName} ${chapter}`;applyBibleBadgeLabel($('translation-badge'),selectedName,version);applyOriginalPassageMeta(passageRoot,data.originalMeta||null);renderScriptureVerses(book,chapter);refreshBibleArtPericope($('stage-bible-pane'));const sourceLink=$('api-credit-link');if(sourceLink){if(data.originalMeta){sourceLink.href=data.originalMeta.sourceUrl;sourceLink.target='_blank';sourceLink.rel='noreferrer';sourceLink.textContent=`${data.originalMeta.sourceName} (${data.originalMeta.license})`}else{const edition=bibleEdition(offlineVersionId(version));sourceLink.removeAttribute('href');sourceLink.textContent=edition?[edition.year,edition.publisher].filter(value=>value&&value!=='?').join(' \u00b7 '):'';}}if(selectedRange&&selectedRange.book===book&&chapter>=selectedRange.chapter&&chapter<=(selectedRange.endChapter||selectedRange.chapter)){const state=currentPassageData(),from=chapter===selectedRange.chapter?selectedRange.start:1,to=chapter===(selectedRange.endChapter||selectedRange.chapter)?selectedRange.end:Infinity;state.selected=activeVerses.filter(v=>v.number>=from&&v.number<=to).map(v=>v.number);renderScriptureVerses(book,chapter);refreshBibleArtPericope($('stage-bible-pane'));}report(`${activeVerses.length} versículos · ${$('translation-badge').textContent}`);}catch(error){if(request!==passageLoadSerial)return;passageRoot.removeAttribute('aria-busy');applyOriginalPassageMeta(passageRoot,null);activeVerses=[];const message=error.status===401?'Chave da API inv\u00e1lida.':error.status===403?'Seu plano n\u00e3o inclui esta tradu\u00e7\u00e3o.':error.status===429?'Limite da API atingido. Tente mais tarde.':error.status>=500?'O servi\u00e7o da B\u00edblia est\u00e1 temporariamente indispon\u00edvel. Tente novamente.':error.status===400||error.status===404?'N\u00e3o encontramos essa passagem. Confira livro e cap\u00edtulo.':'N\u00e3o foi poss\u00edvel conectar ao servi\u00e7o da B\u00edblia. Verifique sua conex\u00e3o e tente novamente.';passageRoot.innerHTML=`<p class="reader-error">${message}</p><button type="button" class="reader-retry">Tentar novamente</button>`;passageRoot.querySelector(".reader-retry").onclick=()=>loadPassage(replaceActive);report(message);}}
function addVersesToBoard(verses,reference){if(!verses.length)return;const version=$('translation-badge')?.textContent||'';const multipleChapters=verses.some(verse=>verse.chapter!==verses[0].chapter);const paragraph=verses.map(verse=>`\uE000${multipleChapters?`${verse.chapter}:`:''}${verse.number}\uE001 ${verse.text}`).join(' ');if(window.openWorkspacePane)window.openWorkspacePane('diagram');if(original){original=false;$('original').setAttribute('aria-pressed','false');$('original').textContent='Texto original';}setMode('canvas');addTextToBoard(`${reference} - ${version}
${paragraph}`,`${reference} adicionada ao diagrama.`);}
function addSelectedBibleTextToDiagram(ranges=selectedVerseRanges()){if(!ranges.length)return report('Selecione um trecho, vers\u00edculo ou par\u00e1grafo primeiro.');const chapter=Number(chapterInput.value),book=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===bookSelect.value),verses=ranges.map(range=>{const verse=activeVerses.find(item=>item.number===range.number),text=verse?.text.slice(range.start,range.end).trim();return text?{number:range.number,chapter,text}:null}).filter(Boolean);if(!verses.length)return report('N\u00e3o encontrei texto na sele\u00e7\u00e3o atual.');const numbers=verses.map(verse=>verse.number),contiguous=numbers.every((number,index)=>index===0||number===numbers[index-1]+1),shortName=bookShortName(book||{name:bookSelect.value}),reference=contiguous?readableReference(book?.name||bookSelect.value,chapter,numbers[0],numbers.at(-1),chapter):shortName+' '+chapter+':'+numbers.join(', ');addVersesToBoard(verses,reference);}
let scriptureContextMenu=null,scriptureContextRanges=[],scriptureContextConfig=null;
function closeScriptureContextMenu(){if(!scriptureContextMenu)return;scriptureContextMenu.remove();scriptureContextMenu=null;scriptureContextConfig=null}
function buildMainScriptureSnapshot(ranges){const chapter=Number(chapterInput.value),bookId=bookSelect.value,bookName=apiBooks.find(item=>(item.abbrev?.pt||item.abbrev)===bookId)?.name||bookId,numbers=[...new Set(ranges.map(range=>Number(range.number)))],verses=numbers.map(number=>{const verse=activeVerses.find(item=>Number(item.number)===number);return {number,text:String(verse?.text||'')}}).filter(verse=>verse.text),contiguous=numbers.every((number,index)=>index===0||number===numbers[index-1]+1),reference=contiguous?readableReference(bookName,chapter,numbers[0],numbers.at(-1),chapter):`${bookShortName({name:bookName})} ${chapter}:${numbers.join(', ')}`;return {version:translationSelect.value,book:bookId,chapter,range:null,verses,onlyVerseNumbers:numbers,reference}}
function ensureScriptureContextMenu(){if(scriptureContextMenu)return scriptureContextMenu;const menu=document.createElement('div');menu.className='scripture-context-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','A\u00e7\u00f5es para a sele\u00e7\u00e3o b\u00edblica');menu.hidden=true;menu.innerHTML='<div class="scripture-context-menu-head"><span class="scripture-context-menu-ref" data-scripture-context-ref>A\u00e7\u00f5es da passagem</span><button type="button" class="scripture-context-menu-close" data-scripture-context-close aria-label="Fechar menu">&times;</button></div><button type="button" role="menuitem" data-scripture-context-compare>Comparar vers\u00f5es</button><button type="button" role="menuitem" data-scripture-context-xref>Refer\u00eancias cruzadas</button><button type="button" role="menuitem" data-scripture-context-original>Original (Hebraico / Grego)</button><button type="button" role="menuitem" data-scripture-context-diagram>Adicionar ao diagrama</button>';document.body.append(menu);scriptureContextMenu=menu;const compare=menu.querySelector('[data-scripture-context-compare]'),xref=menu.querySelector('[data-scripture-context-xref]'),orig=menu.querySelector('[data-scripture-context-original]'),diagram=menu.querySelector('[data-scripture-context-diagram]'),closer=menu.querySelector('[data-scripture-context-close]');const getSnapshot=ranges=>(scriptureContextConfig?.snapshotBuilder||buildMainScriptureSnapshot)(ranges);const onDiagram=ranges=>(scriptureContextConfig?.onAddToDiagram||addSelectedBibleTextToDiagram)(ranges);closer.onclick=()=>closeScriptureContextMenu();compare.onclick=()=>{const ranges=scriptureContextRanges;const snap=ranges.length?getSnapshot(ranges):null;closeScriptureContextMenu();if(!snap)return;window.openTranslationComparisonForSelection?.(snap)};xref.onclick=()=>{const ranges=scriptureContextRanges;const snap=ranges.length?getSnapshot(ranges):null;closeScriptureContextMenu();if(!snap)return;window.openVerseXrefForSelection?.(snap)};orig.onclick=()=>{const ranges=scriptureContextRanges;const snap=ranges.length?getSnapshot(ranges):null;closeScriptureContextMenu();if(!snap)return;window.openOriginalForSelection?.(snap)};diagram.onclick=()=>{const ranges=scriptureContextRanges;const fn=onDiagram;closeScriptureContextMenu();fn(ranges)};return menu}
function openScriptureContextMenuAt(ranges,{clientX=16,clientY=16,snapshotBuilder=buildMainScriptureSnapshot,onAddToDiagram=addSelectedBibleTextToDiagram,allowDiagram=!standaloneBibleWorkspace}={}){if(!ranges?.length)return false;scriptureContextRanges=ranges.map(r=>({...r}));scriptureContextConfig={snapshotBuilder,onAddToDiagram,allowDiagram};const menu=ensureScriptureContextMenu();const diagramBtn=menu.querySelector('[data-scripture-context-diagram]');if(diagramBtn)diagramBtn.hidden=!allowDiagram;const refEl=menu.querySelector('[data-scripture-context-ref]');if(refEl){try{refEl.textContent=snapshotBuilder(ranges)?.reference||'A\u00e7\u00f5es da passagem'}catch{refEl.textContent='A\u00e7\u00f5es da passagem'}}menu.hidden=false;menu.setAttribute('aria-hidden','false');if(window.matchMedia('(max-width: 768px)').matches){menu.style.left='';menu.style.top=''}else{menu.style.left=`${Math.max(8,Math.min(clientX,innerWidth-menu.offsetWidth-8))}px`;menu.style.top=`${Math.max(8,Math.min(clientY,innerHeight-menu.offsetHeight-8))}px`}menu.querySelector('[role="menuitem"]:not([hidden])')?.focus();return true}
function bindTouchVerseContextMenu(targetPassageRoot,onLongPress){if(!targetPassageRoot||targetPassageRoot.dataset.touchCtxInit)return;targetPassageRoot.dataset.touchCtxInit='1';let timer=0,startX=0,startY=0,activeVerse=null,fired=false;const cancel=()=>{if(timer){clearTimeout(timer);timer=0}activeVerse=null};targetPassageRoot.addEventListener('touchstart',event=>{if(event.touches.length!==1){cancel();return}const verse=event.target.closest?.('.verse-text');if(!verse||!targetPassageRoot.contains(verse)||event.target.closest('.inline-footnote-ref,.verse-number'))return;const touch=event.touches[0];startX=touch.clientX;startY=touch.clientY;activeVerse=verse;fired=false;timer=setTimeout(()=>{timer=0;if(!activeVerse)return;fired=true;const chosen=activeVerse;activeVerse=null;try{navigator.vibrate?.(12)}catch{}onLongPress(chosen,startX,startY)},520)},{passive:true});targetPassageRoot.addEventListener('touchmove',event=>{if(!timer||!event.touches.length)return;const touch=event.touches[0];if(Math.hypot(touch.clientX-startX,touch.clientY-startY)>10)cancel()},{passive:true});targetPassageRoot.addEventListener('touchend',cancel,{passive:true});targetPassageRoot.addEventListener('touchcancel',cancel,{passive:true});targetPassageRoot.addEventListener('contextmenu',event=>{if(fired){fired=false;event.preventDefault()}},true)}
document.addEventListener('pointerdown',event=>{if(scriptureContextMenu&&!scriptureContextMenu.contains(event.target))closeScriptureContextMenu()},true);document.addEventListener('click',event=>{if(scriptureContextMenu&&!scriptureContextMenu.contains(event.target))closeScriptureContextMenu()},true);document.addEventListener('keydown',event=>{if(event.key==='Escape')closeScriptureContextMenu()},true);
function openMainContextMenuForVerse(verse,clientX,clientY){const clickedNumber=Number(verse.dataset.verse);let ranges=selectedVerseRanges();const clickedIncluded=ranges.some(r=>Number(r.number)===clickedNumber);if(!ranges.length||!clickedIncluded){const state=currentPassageData();multiSelectedRanges=[];document.getSelection()?.removeAllRanges();state.selected=[clickedNumber];passageRoot._verseSelectionAnchor={book:bookSelect.value,chapter:Number(chapterInput.value),number:clickedNumber};persistPassageData();renderScriptureVerses(bookSelect.value,Number(chapterInput.value));refreshBibleArtPericope($('stage-bible-pane'));ranges=selectedVerseRanges()}openScriptureContextMenuAt(ranges,{clientX,clientY})}
passageRoot.addEventListener('contextmenu',event=>{const verse=event.target.closest?.('.verse-text');if(!verse||!passageRoot.contains(verse))return;event.preventDefault();openMainContextMenuForVerse(verse,event.clientX,event.clientY)});
bindTouchVerseContextMenu(passageRoot,(verse,clientX,clientY)=>openMainContextMenuForVerse(verse,clientX,clientY));
async function addBibleReferenceToDiagram(raw){const parsed=parseReference(raw);if(!parsed)return report('Use uma refer\u00eancia como Jo 3:16-4:3.');const {book,chapter,start,end,endChapter}=parsed,lastChapter=endChapter||chapter,version=translationSelect.value;if(lastChapter<chapter||book.chapters&&lastChapter>book.chapters)return report('Confira o intervalo de cap\u00edtulos da refer\u00eancia.');const bookId=book.abbrev?.pt||book.abbrev;try{const verses=[];for(let currentChapter=chapter;currentChapter<=lastChapter;currentChapter++){const data=await fetchChapter(version,bookId,currentChapter);for(const verse of data.verses||[]){const number=Number(verse.number??verse.verse);if(!verse.text||currentChapter===chapter&&start&&number<start||currentChapter===lastChapter&&end&&number>end)continue;verses.push({number,chapter:currentChapter,text:verse.text})}}if(!verses.length)return report('N\u00e3o foram encontrados vers\u00edculos nesse intervalo.');const reference=readableReference(book.name,chapter,start,end,endChapter||chapter);addVersesToBoard(verses,reference)}catch(error){report(error.status===401?'Sua sess\u00e3o expirou. Entre novamente.':error.status===403?'O servi\u00e7o compartilhado n\u00e3o inclui esta tradu\u00e7\u00e3o.':error.status===429?'Limite da API atingido. Tente mais tarde.':'N\u00e3o foi poss\u00edvel carregar toda a refer\u00eancia. Confira livro, cap\u00edtulos e vers\u00edculos.')}}
registerBibleScrollSync($('stage-bible-pane'),passageRoot,()=>({book:bookSelect.value,chapter:Number(chapterInput.value)}),(nextBook,nextChapter)=>{bookSelect.value=nextBook;chapterInput.value=String(nextChapter);selectedRange=null;loadPassage(true)});
translationSelect.onchange=()=>loadPassage(true);$('load-passage').onclick=()=>loadPassage(true);$('chapter-prev').onclick=()=>navigateMainBibleChapter(-1);$('chapter-next').onclick=()=>navigateMainBibleChapter(1);document.querySelectorAll('#stage-bible-pane [data-bible-nav]').forEach(btn=>btn.addEventListener('click',()=>{if(!btn.disabled)navigateMainBibleChapter(btn.dataset.bibleNav==='next'?1:-1)}));chapterInput.onkeydown=event=>{if(event.key==='Enter')loadPassage(true);};
document.addEventListener('click',event=>{const trigger=event.target.closest?.('.diagram-empty-passage');if(!trigger)return;event.preventDefault();event.stopPropagation();try{showPassagePicker('diagram')}catch(error){report('Não foi possível abrir o seletor de passagem.');console.error(error)}},true);
$('load-reference').onclick=()=>openPassageReference($('reference-input').value);$('reference-input').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();$('load-reference').click()}};$('passage-title').onclick=showPassagePicker;$('translation-badge').onclick=()=>{
  const host=$('translation-badge').parentElement;let menu=host.querySelector('.translation-version-menu');
  if(menu){menu.remove();return}
  menu=buildTranslationVersionMenu({selectEl:translationSelect,onPick:version=>{translationSelect.value=version;translationSelect.dispatchEvent(new Event('change'))}});
  host.append(menu);menu.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'});
};document.addEventListener('click',event=>{const menu=document.querySelector('.translation-version-menu');if(menu&&!menu.parentElement.contains(event.target))menu.remove()});$('add-passage-tab').onclick=showPassagePicker;$('change-passage').onclick=showPassagePicker;$('close-passage-picker').onclick=()=>$('passage-picker-dialog').close();$('picker-search-submit').onclick=()=>{const query=$('passage-picker-search').value.trim();if(!query)return;const parsed=parseReference(query);if(parsed){if(passagePickerTarget==='notebook'){const version=$('picker-translation').value;openNotebookChapter(parsed.book.abbrev?.pt||parsed.book.abbrev,parsed.chapter,version,passagePickerNotebookName);return}$('passage-picker-dialog').close();if(passagePickerTarget==='diagram'){addBibleReferenceToDiagram(query);return}$('reference-input').value=query;openPassageReference(query);return}const book=findApiBook(query),row=bibleReferenceBooks.find(item=>normalizeRef(item.name)===normalizeRef(book?.name));if(book&&row)showPickerChapters(row);else report('Livro ou refer\u00eancia n\u00e3o encontrados.');};$('picker-translation').onchange=()=>{translationSelect.value=$('picker-translation').value;translationSelect.dispatchEvent(new Event('change'))};$('passage-picker-search').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();$('picker-search-submit').click()}};
document.addEventListener('click',event=>{const submit=event.target.closest?.('#picker-search-submit');if(!submit||passagePickerTarget!=='parallel')return;event.preventDefault();event.stopImmediatePropagation();const query=$('passage-picker-search').value.trim();if(!query)return;const parsed=parseReference(query);if(parsed){const context=parallelPassagePicker,version=$('picker-translation').value;$('passage-picker-dialog').close();parallelPassagePicker=null;context?.openReference(query,version);return}const book=findApiBook(query),row=bibleReferenceBooks.find(item=>normalizeRef(item.name)===normalizeRef(book?.name));if(book&&row)showPickerChapters(row);else report('Livro ou referência não encontrados.')},true);$('picker-translation').addEventListener('change',event=>{if(passagePickerTarget!=='parallel')return;event.stopImmediatePropagation();parallelPassagePicker?.setVersion(event.target.value)},true);
let pendingScriptureRanges=[],scriptureUndoStack=[],scriptureRedoStack=[],multiSelectedRanges=[],verseNoteReferenceEdit=null,lastSelectedBibleReader=null;
function clearAllBibleSelections(){
 document.getSelection()?.removeAllRanges();
 clearCachedBibleSelection();
 multiSelectedRanges=[];
 for(const data of Object.values(passageCache||{}))if(data&&typeof data==='object')data.selected=[];
 document.querySelectorAll('.verse-text.is-selected,.verse-number.is-selected').forEach(element=>element.classList.remove('is-selected'));
 document.querySelectorAll('.verse-multi-selected').forEach(element=>element.classList.remove('verse-multi-selected'));
 document.querySelectorAll('.stage-bible-pane').forEach(reader=>reader.dispatchEvent(new CustomEvent('teleios:clear-selection')));
}
document.addEventListener('click',event=>{const target=event.target instanceof Element?event.target:null;if(!target)return;if(target.closest('.scripture-quick-tools,.scripture-context-menu,#footnote-editor,.mobile-cat-drawer,[popover],dialog[open]'))return;if(passageRoot._preserveNativeSelectionClick){passageRoot._preserveNativeSelectionClick=false;return}const native=document.getSelection(),nativeInside=!!(native&&!native.isCollapsed&&native.rangeCount&&passageRoot.contains(native.getRangeAt(0).commonAncestorContainer)),verse=target.closest('.verse-text');if(verse&&(target.closest('.verse-number')||verse.classList.contains('is-selected')||nativeInside||multiSelectedRanges.length))return;const hasVerseSelection=multiSelectedRanges.length||Object.values(passageCache||{}).some(data=>Array.isArray(data?.selected)&&data.selected.length);if(!hasVerseSelection&&!nativeInside)return;clearAllBibleSelections();persistPassageData()});
document.addEventListener('keydown',event=>{if(event.key==='Escape')clearAllBibleSelections()});
document.querySelector('.sermon-steps').addEventListener('click',clearAllBibleSelections,true);
function clearScriptureSelection(state=currentPassageData()){state.selected=[];multiSelectedRanges=[];clearCachedBibleSelection($('stage-bible-pane'));document.getSelection()?.removeAllRanges()}
 function scriptureSnapshot(state){return JSON.stringify({marks:state.marks||{},notes:state.notes||{},chapterNote:state.chapterNote||'',selected:state.selected||[]})}
 function restoreScriptureSnapshot(state,snapshot){let value;try{value=JSON.parse(snapshot)}catch{return}if(value&&typeof value==='object'&&('marks'in value||'notes'in value||'chapterNote'in value)){state.marks=value.marks||{};state.notes=value.notes||{};state.chapterNote=value.chapterNote||'';state.selected=Array.isArray(value.selected)?value.selected:[]}else state.marks=value||{};document.getSelection()?.removeAllRanges()}
 function syncChapterAnnotationFromState(){const button=$('chapter-annotation-button'),state=currentPassageData();button?.setAttribute('aria-pressed',String(!!state.chapterNote));updateAnnotationBadge(button,state,activeVerses);updateChapterNoteIndicator($('stage-bible-pane'),state);const body=$('stage-bible-pane')?.closest('.dock-pane-body'),sidebar=body&&[...body.children].find(child=>child.classList.contains('chapter-annotation-sidebar'));if(sidebar&&!sidebar.hidden){const context=sidebar._chapterNoteContext;if(context)context.value=state.chapterNote||'';syncChapterNoteEditor(sidebar,state.chapterNote||'',false);updateAnnotationTabBadges(sidebar);if(sidebar.querySelector('.chapter-annotation-tab.is-active')?.dataset.tab==='verses')renderVerseAnnotationsTab(sidebar)}}
function applyScriptureFormat(property,value,rangesOverride=null){const ranges=rangesOverride?.length?rangesOverride:selectedVerseRanges();if(!ranges.length)return report('Selecione um trecho do texto primeiro.');const state=currentPassageData();scriptureUndoStack.push(scriptureSnapshot(state));if(scriptureUndoStack.length>60)scriptureUndoStack.shift();scriptureRedoStack=[];for(const range of ranges){const key=String(range.number),length=activeVerses.find(item=>item.number===range.number)?.text.length||range.end,segments=legacyMarkSegments(state.marks[key],length),points=new Set([0,length,range.start,range.end]);for(const mark of segments){points.add(Math.max(0,Math.min(length,Number(mark.start)||0)));points.add(Math.max(0,Math.min(length,Number(mark.end??length)||0)))}const ordered=[...points].sort((a,b)=>a-b),next=[];for(let i=0;i<ordered.length-1;i++){const start=ordered[i],end=ordered[i+1];if(end<=start)continue;const previous=segments.filter(mark=>Number(mark.start)<=start&&Number(mark.end??length)>=end).at(-1),inside=start>=range.start&&end<=range.end;if(!previous&&!inside)continue;const mark={...(previous||{}),start,end};if(inside){if(property==='clear'){for(const name of SCRIPTURE_MARK_ALL_KEYS)delete mark[name]}else mark[property]=value}if(hasVisibleScriptureMark(mark))next.push(mark)}if(next.length)state.marks[key]=next;else delete state.marks[key]}clearScriptureSelection(state);persistPassageData();renderScriptureVerses(bookSelect.value,Number(chapterInput.value));refreshOpenStudyNotebookSidebar($('stage-bible-pane'),mainStudyNotebookContext($('stage-bible-pane')))}
function scriptureHistory(action){const source=action==='undo'?scriptureUndoStack:scriptureRedoStack,target=action==='undo'?scriptureRedoStack:scriptureUndoStack;if(!source.length)return;const state=currentPassageData();target.push(scriptureSnapshot(state));restoreScriptureSnapshot(state,source.pop());persistPassageData();renderScriptureVerses(bookSelect.value,Number(chapterInput.value));syncChapterAnnotationFromState();refreshOpenStudyNotebookSidebar($('stage-bible-pane'),mainStudyNotebookContext($('stage-bible-pane')))}
document.querySelector('#clear-scripture-chapter')?.addEventListener('click',()=>{const bookName=apiBooks.find(book=>(book.abbrev?.pt||book.abbrev)===bookSelect.value)?.name||bookSelect.value,chapter=chapterInput.value;openAppConfirmDialog({title:`Apagar todas as formatações e notas de ${bookName} ${chapter}?`,message:'As formatações, realces e notas deste capítulo serão removidos.',confirmLabel:'Apagar tudo',onConfirm:()=>{const state=currentPassageData();scriptureUndoStack.push(scriptureSnapshot(state));if(scriptureUndoStack.length>60)scriptureUndoStack.shift();scriptureRedoStack=[];state.marks={};state.notes={};state.chapterNote='';clearScriptureSelection(state);persistPassageData();renderScriptureVerses(bookSelect.value,Number(chapter));syncChapterAnnotationFromState();refreshOpenStudyNotebookSidebar($('stage-bible-pane'),mainStudyNotebookContext($('stage-bible-pane')));report(`Formatações e notas de ${bookName} ${chapter} apagadas.`)}})});
let highlightPresetTarget='bible',editingHighlightPresetId=null,presetMode='highlights',diagramHighlightEditingItemId=null;
const diagramPresetModesKey='canvas-biblico-diagram-preset-modes-v1';let diagramPresetModes={};try{diagramPresetModes=JSON.parse(localStorage.getItem(diagramPresetModesKey)||'{}')}catch{}
function currentDiagramPresetKey(){return activeSermonId||'standalone'}
function closeDiagramSidePanels(except=null){const presets=document.querySelector('.shared-highlight-preset-sidebar'),animations=$('diagram-animation-pane');if(presets&&presets!==except){presets.hidden=true;for(const button of document.querySelectorAll('[data-open-highlight-presets]'))button.setAttribute('aria-expanded','false')}if(animations&&animations!==except){animations.hidden=true;$('diagram-animations-toggle')?.setAttribute('aria-pressed','false')}}
setupMainPassageTabDrag();
function ensureHighlightPresetUI(){let sidebar=document.querySelector('.shared-highlight-preset-sidebar');if(!sidebar){sidebar=document.createElement('aside');sidebar.className='shared-highlight-preset-sidebar';sidebar.hidden=true;sidebar.setAttribute('aria-label','Realces compartilhados');sidebar.innerHTML='<header><div><strong>Realces</strong><span>Compartilhados entre Bíblia e diagrama</span></div><button type="button" data-preset-close aria-label="Fechar realces">×</button></header><div class="preset-controls"><div class="preset-profile-switch"><label for="preset-profile-select">Perfil de realces</label><div class="preset-profile-select-row"><select id="preset-profile-select" data-preset-profile aria-label="Perfil de realces"></select><button type="button" data-profile-menu-trigger aria-haspopup="menu" aria-expanded="false" aria-label="Ações do perfil" title="Ações do perfil">⋮</button><div class="preset-profile-menu" role="menu" aria-label="Ações do perfil" hidden><button type="button" role="menuitem" data-profile-action="rename">Renomear perfil</button><button type="button" role="menuitem" data-profile-action="duplicate">Duplicar perfil</button><hr><button type="button" role="menuitem" data-profile-action="delete">Excluir perfil</button></div></div></div><label class="preset-search"><span>Buscar realces</span><input type="search" placeholder="Nome ou categoria"></label></div><div class="shared-highlight-preset-list"></div><footer><button type="button" class="quiet-button" data-category-create>Nova categoria</button><button type="button" class="primary" data-preset-create>+ Criar realce</button></footer>';document.body.append(sidebar);const modeTabs=document.createElement('nav');modeTabs.className='preset-mode-tabs';modeTabs.setAttribute('role','tablist');modeTabs.setAttribute('aria-label','Modelos do diagrama');modeTabs.innerHTML='<button type="button" role="tab" aria-selected="false" data-preset-mode="highlights">Realces</button><button type="button" role="tab" aria-selected="false" data-preset-mode="annotations">Anota\u00e7\u00f5es</button>';sidebar.querySelector('.preset-controls').before(modeTabs);const noteRoot=document.createElement('div');noteRoot.className='diagram-note-preset-list';noteRoot.hidden=true;sidebar.querySelector('.shared-highlight-preset-list').after(noteRoot);modeTabs.addEventListener('click',event=>{const mode=event.target.closest('[data-preset-mode]')?.dataset.presetMode;if(mode)setHighlightPresetMode(mode)});sidebar.querySelector('[data-preset-close]').onclick=()=>closeHighlightPresetSidebar();sidebar.querySelector('[data-preset-create]').onclick=()=>openHighlightPresetEditor();sidebar.querySelector('[data-category-create]').onclick=createHighlightPresetCategory;const menu=sidebar.querySelector('.preset-profile-menu'),trigger=sidebar.querySelector('[data-profile-menu-trigger]');trigger.onclick=()=>{const opening=menu.hidden;menu.hidden=!opening;trigger.setAttribute('aria-expanded',String(opening))};document.addEventListener('pointerdown',event=>{if(!sidebar.contains(event.target)){menu.hidden=true;trigger.setAttribute('aria-expanded','false')}});menu.onclick=event=>{const action=event.target.closest('[data-profile-action]')?.dataset.profileAction;if(!action)return;menu.hidden=true;trigger.setAttribute('aria-expanded','false');const profileId=activeHighlightPresetProfileId;if(action==='rename'||action==='duplicate')openHighlightProfileNameDialog(action,profileId);else if(action==='delete')deleteHighlightPresetProfile(profileId)};sidebar.querySelector('[data-preset-profile]').onchange=event=>switchHighlightPresetProfile(event.target.value);sidebar.querySelector('.preset-search input').oninput=renderHighlightPresetSidebar;sidebar.querySelector('[data-preset-create]').onclick=()=>presetMode==='annotations'?openDiagramNotePresetEditor():openHighlightPresetEditor()}

 let editor=document.querySelector('#highlight-preset-editor');
 if(!editor){
   editor=document.createElement('dialog');
   editor.id='highlight-preset-editor';
   editor.className='highlight-preset-editor';
   renderPresetEditor(editor, fields=>{
     if(diagramHighlightEditingItemId){const item=items.find(value=>value.id===diagramHighlightEditingItemId);diagramHighlightEditingItemId=null;if(item){applyDiagramHighlightProperties(item,fields);selected=new Set([item.id]);changed('Propriedades do realce atualizadas.')}return}
     const preset=normalizeHighlightPreset({...fields,id:editingHighlightPresetId||id()});
     const existing=sharedHighlightPresets.findIndex(item=>item.id===preset.id);
     if(existing>=0)sharedHighlightPresets[existing]=preset;
     else sharedHighlightPresets.push(preset);
     if(!highlightPresetCategories.includes(preset.category))highlightPresetCategories.push(preset.category);
     saveSharedHighlightPresets();
     renderHighlightPresetSidebar();
    });
   document.body.append(editor);
   editor.addEventListener('close',()=>{diagramHighlightEditingItemId=null});
 }
 return {sidebar,editor}}
 function closeHighlightPresetSidebar(){const sidebar=document.querySelector('.shared-highlight-preset-sidebar');if(sidebar)sidebar.hidden=true;for(const button of document.querySelectorAll('[data-open-highlight-presets]'))button.setAttribute('aria-expanded','false')}
 function setHighlightPresetMode(mode){presetMode=mode==='annotations'?'annotations':'highlights';if(highlightPresetTarget==='diagram'){diagramPresetModes[currentDiagramPresetKey()]=presetMode;try{localStorage.setItem(diagramPresetModesKey,JSON.stringify(diagramPresetModes))}catch{}}const sidebar=document.querySelector('.shared-highlight-preset-sidebar');if(!sidebar)return;const annotations=presetMode==='annotations',annotationsTab=sidebar.querySelector('[data-preset-mode="annotations"]');if(annotationsTab)annotationsTab.hidden=highlightPresetTarget!=='diagram';sidebar.classList.toggle('is-annotation-mode',annotations);sidebar.querySelectorAll('[data-preset-mode]').forEach(button=>{button.setAttribute('aria-selected',String(button.dataset.presetMode===presetMode));button.setAttribute('aria-pressed',String(button.dataset.presetMode===presetMode))});sidebar.querySelector('.preset-profile-switch').hidden=annotations;sidebar.querySelector('[data-category-create]').hidden=annotations;sidebar.querySelector('.preset-search span').textContent=annotations?'Buscar modelos de anota\u00e7\u00e3o':'Buscar realces';sidebar.querySelector('.preset-search input').placeholder=annotations?'Nome, descri\u00e7\u00e3o ou categoria':'Nome ou categoria';sidebar.querySelector('[data-preset-create]').textContent=annotations?'+ Criar anota\u00e7\u00e3o':'+ Criar realce';sidebar.querySelector('.shared-highlight-preset-list').hidden=annotations;sidebar.querySelector('.diagram-note-preset-list').hidden=!annotations;sidebar.querySelector('header strong').textContent=annotations?'Anota\u00e7\u00f5es':'Realces';sidebar.querySelector('header span').textContent=annotations?'Modelos para notas no diagrama':'Compartilhados entre B\u00edblia e diagrama';renderHighlightPresetSidebar()}
 function openHighlightPresetSidebar(target,trigger){highlightPresetTarget=target;const {sidebar}=ensureHighlightPresetUI();const pane=trigger?.closest('.dock-pane-body');if(pane&&sidebar.parentElement!==pane)pane.append(sidebar);const opening=sidebar.hidden;if(opening&&target==='diagram')closeDiagramSidePanels(sidebar);if(pane){for(const noteSidebar of pane.querySelectorAll(':scope > .chapter-annotation-sidebar,:scope > .scripture-note-sidebar,:scope > .study-notebook-sidebar,:scope > .bible-search-sidebar')){noteSidebar.hidden=true;noteSidebar._chapterNoteContext?.trigger?.setAttribute('aria-expanded','false');noteSidebar._scriptureNoteContext?.trigger?.setAttribute('aria-expanded','false');noteSidebar._studyNotebookContext?.trigger?.setAttribute('aria-expanded','false');noteSidebar._bibleSearchContext?.trigger?.setAttribute('aria-expanded','false')}}sidebar.hidden=!opening;for(const button of document.querySelectorAll('[data-open-highlight-presets]'))button.setAttribute('aria-expanded',String(opening&&button===trigger));setHighlightPresetMode(target==='diagram'?(diagramPresetModes[currentDiagramPresetKey()]||'highlights'):'highlights');if(opening)sidebar.querySelector('.preset-search input').focus()}
function saveDiagramNotePresets(){try{localStorage.setItem(diagramNotePresetStorageKey,JSON.stringify(diagramNotePresets))}catch{report('N\u00e3o foi poss\u00edvel salvar os modelos neste navegador.')}}
function applyDiagramNotePreset(preset){pendingDiagramNotePreset=preset;closeHighlightPresetSidebar();beginDiagramAnnotation('note')}
function openDiagramNotePresetEditor(preset=null){let editor=document.querySelector('#diagram-note-preset-editor');if(!editor){editor=document.createElement('dialog');editor.id='diagram-note-preset-editor';document.body.append(editor)}const source=preset||{id:id(),category:'Estudo',name:'',template:'',shape:'rounded',size:20,background:'#fff2bd',border:'#dfbd62',color:'#303943'};renderDiagramNotePresetEditor(editor,source,fields=>{const index=diagramNotePresets.findIndex(item=>item.id===fields.id);if(index>=0)diagramNotePresets[index]=fields;else diagramNotePresets.push(fields);saveDiagramNotePresets();setHighlightPresetMode('annotations')});editor.showModal()}
const collapsedDiagramNotePresetCategories=new Set();
function renderDiagramNotePresetSidebar(){const sidebar=document.querySelector('.shared-highlight-preset-sidebar'),root=sidebar?.querySelector('.diagram-note-preset-list');if(!root)return;const query=normalizeRef(sidebar.querySelector('.preset-search input').value),groups=new Map();root.replaceChildren();for(const preset of diagramNotePresets){const category=preset.category||'Outros';if(query&&!normalizeRef([preset.name,category,preset.description,preset.template].join(' ')).includes(query))continue;if(!groups.has(category))groups.set(category,[]);groups.get(category).push(preset)}if(!groups.size){root.innerHTML='<p class="preset-empty">Nenhum modelo encontrado. Crie um modelo para come\u00e7ar.</p>';return}for(const [category,presets] of groups){const heading=document.createElement('div');heading.className='preset-category-heading';const toggle=document.createElement('button');toggle.type='button';toggle.className='preset-category-toggle';toggle.setAttribute('aria-expanded',String(query||!collapsedDiagramNotePresetCategories.has(category)));toggle.innerHTML='<span aria-hidden="true">'+((query||!collapsedDiagramNotePresetCategories.has(category))?'\u2304':'\u203a')+'</span><strong></strong><small></small>';toggle.querySelector('strong').textContent=category;toggle.querySelector('small').textContent=String(presets.length);toggle.onclick=()=>{if(collapsedDiagramNotePresetCategories.has(category))collapsedDiagramNotePresetCategories.delete(category);else collapsedDiagramNotePresetCategories.add(category);renderDiagramNotePresetSidebar()};const editCategory=document.createElement('button');editCategory.type='button';editCategory.className='preset-category-action';editCategory.textContent='Editar';editCategory.title='Renomear categoria';editCategory.onclick=()=>{const name=prompt('Nome da categoria:',category);if(name===null||!name.trim())return;const clean=name.trim();if(diagramNotePresets.some(item=>normalizeRef(item.category)===normalizeRef(clean)&&item.category!==category))return report('J\u00e1 existe uma categoria com esse nome.');diagramNotePresets=diagramNotePresets.map(item=>item.category===category?{...item,category:clean}:item);saveDiagramNotePresets();renderDiagramNotePresetSidebar()};const removeCategory=document.createElement('button');removeCategory.type='button';removeCategory.className='preset-category-action preset-remove';removeCategory.textContent='\u00d7';removeCategory.title='Mover modelos para Outros';removeCategory.setAttribute('aria-label','Excluir categoria '+category);removeCategory.onclick=()=>{if(category==='Outros')return report('A categoria Outros n\u00e3o pode ser exclu\u00edda.');if(!confirm('Excluir a categoria \u201c'+category+'\u201d? Os modelos dela ser\u00e3o movidos para \u201cOutros\u201d.'))return;diagramNotePresets=diagramNotePresets.map(item=>item.category===category?{...item,category:'Outros'}:item);saveDiagramNotePresets();renderDiagramNotePresetSidebar()};heading.append(toggle,editCategory,removeCategory);root.append(heading);if(!query&&collapsedDiagramNotePresetCategories.has(category))continue;for(const preset of presets){const card=document.createElement('article');card.className='shared-preset-card';const apply=document.createElement('button');apply.type='button';apply.className='shared-preset-apply';apply.title=preset.description||'';const sample=document.createElement('span');sample.className='note-model-swatch';sample.textContent='Aa';sample.style.background=preset.background;sample.style.borderColor=preset.border;sample.style.color=preset.color;sample.dataset.shape=preset.shape;const name=document.createElement('strong');name.textContent=preset.name;apply.append(sample,name);apply.onclick=()=>applyDiagramNotePreset(preset);const actions=document.createElement('div');actions.className='shared-preset-actions';const edit=document.createElement('button');edit.type='button';edit.className='preset-edit';edit.textContent='Editar';edit.onclick=()=>openDiagramNotePresetEditor(preset);const remove=document.createElement('button');remove.type='button';remove.className='preset-remove';remove.textContent='\u00d7';remove.title='Excluir modelo';remove.setAttribute('aria-label','Excluir modelo '+preset.name);remove.onclick=()=>{if(!confirm('Excluir o modelo \u201c'+preset.name+'\u201d?'))return;diagramNotePresets=diagramNotePresets.filter(item=>item.id!==preset.id);saveDiagramNotePresets();renderDiagramNotePresetSidebar()};actions.append(edit,remove);card.append(apply,actions);root.append(card)}}}
function presetSwatch(preset){
  const swatch=document.createElement('span');
  swatch.className='shared-preset-swatch';
  swatch.setAttribute('aria-hidden','true');
  const sample=document.createElement('span');
  sample.textContent='Aa';
  paintPreset(sample,preset);
  swatch.append(sample);
  return swatch.outerHTML;
}
function renderHighlightPresetSidebar(){const sidebar=document.querySelector('.shared-highlight-preset-sidebar');if(!sidebar)return;if(presetMode==='annotations'){renderDiagramNotePresetSidebar();return}const root=sidebar.querySelector('.shared-highlight-preset-list'),query=normalizeRef(sidebar.querySelector('.preset-search input').value),profileSelect=sidebar.querySelector('[data-preset-profile]');if(profileSelect){profileSelect.replaceChildren(...highlightPresetProfiles.map(profile=>{const option=document.createElement('option');option.value=profile.id;option.textContent=profile.name;return option}));profileSelect.value=activeHighlightPresetProfileId||''}root.replaceChildren();const groups=new Map();for(const category of highlightPresetCategories)groups.set(category,[]);for(const preset of sharedHighlightPresets){const category=preset.category||'Outros';if(!groups.has(category))groups.set(category,[]);if(query&&!normalizeRef([preset.name,preset.category,preset.description,...preset.keywords].join(' ')).includes(query))continue;groups.get(category).push(preset)}const visibleGroups=[...groups].filter(([category,presets])=>presets.length||(!query&&highlightPresetCategories.includes(category)));if(!visibleGroups.length){root.innerHTML='<p class="preset-empty">Nenhum realce encontrado.</p>';return}for(const [category,presets] of visibleGroups){const heading=document.createElement('div');heading.className='preset-category-heading';const toggle=document.createElement('button');toggle.type='button';toggle.className='preset-category-toggle';toggle.setAttribute('aria-expanded',String(query||!collapsedPresetCategories.has(category)));toggle.innerHTML='<span aria-hidden="true">'+((query||!collapsedPresetCategories.has(category))?'⌄':'›')+'</span><strong></strong><small></small>';toggle.querySelector('strong').textContent=category;toggle.querySelector('small').textContent=String(presets.length);toggle.onclick=()=>{if(collapsedPresetCategories.has(category))collapsedPresetCategories.delete(category);else collapsedPresetCategories.add(category);renderHighlightPresetSidebar()};const editCategory=document.createElement('button');editCategory.type='button';editCategory.className='preset-category-action';editCategory.textContent='Editar';editCategory.title='Editar, duplicar ou mover categoria';editCategory.onclick=()=>editHighlightPresetCategory(category);const removeCategory=document.createElement('button');removeCategory.type='button';removeCategory.className='preset-category-action preset-remove';removeCategory.textContent='×';removeCategory.title='Excluir categoria';removeCategory.setAttribute('aria-label','Excluir categoria '+category);removeCategory.onclick=()=>deleteHighlightPresetCategory(category);heading.append(toggle,editCategory,removeCategory);root.append(heading);if(!query&&collapsedPresetCategories.has(category))continue;for(const preset of presets){const card=document.createElement('article');card.className='shared-preset-card';const primary=document.createElement('button');primary.type='button';primary.className='shared-preset-apply';primary.title=preset.description||'';primary.innerHTML=presetSwatch(preset)+'<strong></strong>';primary.querySelector('strong').textContent=preset.name;primary.onclick=()=>applySharedHighlightPreset(preset,false);const actions=document.createElement('div');actions.className='shared-preset-actions';const hasAutomation=preset.autoMode==='recurring'||(preset.autoMode==='keywords'&&(preset.keywords||[]).length>0);if(hasAutomation){const auto=document.createElement('button');auto.type='button';auto.className='preset-automatic';auto.textContent='Automático';auto.title=preset.autoMode==='recurring'?'Aplicar pelas palavras recorrentes':'Aplicar pelas palavras-chave';auto.onclick=()=>preset.autoMode==='recurring'&&highlightPresetTarget==='bible'?openRecurringBibleWordPicker(preset):applySharedHighlightPreset(preset,true);actions.append(auto)}const edit=document.createElement('button');edit.type='button';edit.className='preset-edit';edit.textContent='Editar';edit.onclick=()=>openHighlightPresetEditor(preset);const remove=document.createElement('button');remove.type='button';remove.className='preset-remove';remove.textContent='×';remove.title='Excluir realce';remove.setAttribute('aria-label','Excluir '+preset.name);remove.onclick=()=>{if(!confirm('Excluir o realce “'+preset.name+'”?'))return;sharedHighlightPresets=sharedHighlightPresets.filter(item=>item.id!==preset.id);saveSharedHighlightPresets();renderHighlightPresetSidebar()};actions.append(edit,remove);card.append(primary,actions);root.append(card)}}}
function openHighlightPresetEditor(preset=null){
  const {editor}=ensureHighlightPresetUI();
  const categories=[...new Set([...highlightPresetCategories,...sharedHighlightPresets.map(item=>item.category||'Outros')])];
  if(preset?.category&&!categories.includes(preset.category))categories.push(preset.category);
  editingHighlightPresetId=preset?.id||null;
  openPresetEditor(editor,preset,categories.length?categories:['Outros']);
}

function presetStyle(preset){
  const {backgroundColor,bgStyle,fontColor,bold,italic,underline,underlineStyle,underlineColor,
    borderEnabled,borderColor,borderOpacity,borderPosition,borderWidth,borderStyle}=preset;
  return {presetId:preset.id,presetName:preset.name,backgroundColor,bgStyle,fontColor,bold,italic,underline,
    underlineStyle,underlineColor:underline?underlineColor:null,
    borderEnabled,borderColor,borderOpacity,borderPosition:borderPosition||'all',borderWidth,borderStyle};
}
function applyDiagramHighlightProperties(item,style){
  const baseColor=item.verseNumber?'#b77935':'#202b38';
  if(style.backgroundColor){item.highlight=style.backgroundColor;item.highlightStyle=style.bgStyle||'solid'}else{delete item.highlight;delete item.highlightStyle}
  item.color=style.fontColor||baseColor;item.bold=!!style.bold;item.italic=!!style.italic;
  item.underline=style.underline?(style.underlineStyle||'solid'):null;
  item.underlineColor=style.underline?style.underlineColor||null:null;
  if(style.borderEnabled)item.highlightBorder={borderEnabled:true,borderColor:style.borderColor||null,borderOpacity:style.borderOpacity??100,borderStyle:style.borderStyle||'solid',borderWidth:style.borderWidth||2,borderPosition:style.borderPosition||'all'};
  else delete item.highlightBorder;
}
function openDiagramHighlightProperties(item){
  if(!item||item.kind!=='word'||(!item.highlight&&!item.highlightBorder))return;
  const {editor}=ensureHighlightPresetUI(),border=item.highlightBorder||{},baseColor=item.verseNumber?'#b77935':'#202b38';
  const preset={name:`Realce: ${item.text}`.slice(0,80),category:'Outros',description:'',autoMode:'manual',minOccurrences:2,
    backgroundColor:item.highlight||null,bgStyle:item.highlightStyle||'solid',fontColor:item.color&&item.color.toLowerCase()!==baseColor?item.color:null,
    bold:!!item.bold,italic:!!item.italic,underline:!!item.underline,underlineStyle:typeof item.underline==='string'?item.underline:'solid',underlineColor:item.underlineColor||null,
    borderEnabled:border.borderEnabled??!!border.borderColor,borderColor:border.borderColor||null,borderOpacity:border.borderOpacity??100,borderStyle:border.borderStyle||'solid',borderPosition:border.borderPosition||'all',borderWidth:border.borderWidth||2};
  diagramHighlightEditingItemId=item.id;openPresetEditor(editor,preset,['Outros']);
}
function recurringBibleWords(preset){const frequency=new Map(),firstSpelling=new Map();for(const verse of activeVerses){const regex=/[\p{L}][\p{L}\p{M}'’\-]*/gu;for(const match of verse.text.matchAll(regex)){const word=match[0],term=normalizeRef(word);if(!term||highlightStopWords.has(term))continue;frequency.set(term,(frequency.get(term)||0)+1);if(!firstSpelling.has(term))firstSpelling.set(term,word)}}return [...frequency].filter(([,count])=>count>=preset.minOccurrences).map(([term,count])=>({term,count,word:firstSpelling.get(term)})).sort((a,b)=>b.count-a.count||a.word.localeCompare(b.word,'pt-BR'))}
function bibleRangesForAutomaticPreset(preset,selectedRecurringTerms=null){const ranges=[],keywords=(preset.keywords||[]).map(value=>value.trim()).filter(Boolean),frequency=new Map(),verseWords=[];for(const verse of activeVerses){const regex=/[\p{L}][\p{L}\p{M}'’\-]*/gu;for(const match of verse.text.matchAll(regex)){const word=match[0],term=normalizeRef(word);if(!term)continue;frequency.set(term,(frequency.get(term)||0)+1);verseWords.push({number:verse.number,start:match.index,end:match.index+word.length,word,term})}}if(preset.autoMode==='keywords'){for(const verse of activeVerses)ranges.push(...keywordRangesForText(verse.text,keywords,verse.number))}else if(preset.autoMode==='recurring'){const selected=selectedRecurringTerms?new Set(selectedRecurringTerms):null;for(const item of verseWords)if(!highlightStopWords.has(item.term)&&(selected?selected.has(item.term):frequency.get(item.term)>=preset.minOccurrences))ranges.push({number:item.number,start:item.start,end:item.end})}return ranges}

function openRecurringBibleWordPicker(preset){const words=recurringBibleWords(preset);let dialog=document.querySelector('#recurring-word-picker');if(!dialog){dialog=document.createElement('dialog');dialog.id='recurring-word-picker';dialog.className='recurring-word-picker';document.body.append(dialog)}dialog.innerHTML='<form><header><div><span class="library-eyebrow">REALCE AUTOM\u00c1TICO</span><h2>Palavras recorrentes</h2><p data-recurring-reference></p></div><button type="button" data-recurring-close aria-label="Fechar">\u00d7</button></header><p class="recurring-word-hint">Escolha uma ou mais palavras para real\u00e7ar neste cap\u00edtulo. A lista est\u00e1 ordenada por n\u00famero de ocorr\u00eancias.</p><div class="recurring-word-toolbar"><span data-recurring-count></span><button type="button" data-recurring-toggle>Selecionar todas</button></div><div class="recurring-word-list" data-recurring-list></div><footer><button type="button" data-recurring-cancel>Cancelar</button><button type="submit" class="primary" data-recurring-apply disabled>Real\u00e7ar selecionadas</button></footer></form>';const form=dialog.querySelector('form'),list=dialog.querySelector('[data-recurring-list]'),apply=dialog.querySelector('[data-recurring-apply]'),chapterLabel=bookSelect.options[bookSelect.selectedIndex]?.textContent||bookSelect.value;dialog.querySelector('[data-recurring-reference]').textContent=`${chapterLabel} ${chapterInput.value} · ${words.length} palavras com ${preset.minOccurrences}+ ocorr\u00eancias`;list.replaceChildren();if(!words.length){const empty=document.createElement('p');empty.className='preset-empty';empty.textContent='N\u00e3o h\u00e1 palavras que atinjam o m\u00ednimo de ocorr\u00eancias deste modelo.';list.append(empty)}for(const entry of words){const label=document.createElement('label');label.className='recurring-word-option';const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.value=entry.term;const word=document.createElement('span');word.textContent=entry.word;const count=document.createElement('small');count.textContent=`${entry.count} ${entry.count===1?'ocorr\u00eancia':'ocorr\u00eancias'}`;label.append(checkbox,word,count);list.append(label)}const refresh=()=>{const checked=list.querySelectorAll('input:checked').length;apply.disabled=!checked;dialog.querySelector('[data-recurring-count]').textContent=`${checked} selecionada(s) de ${words.length}`;dialog.querySelector('[data-recurring-toggle]').textContent=checked===words.length&&words.length?'Desmarcar todas':'Selecionar todas'};list.onchange=refresh;dialog.querySelector('[data-recurring-toggle]').onclick=()=>{const check=list.querySelectorAll('input'),all=[...check].every(input=>input.checked);check.forEach(input=>input.checked=!all);refresh()};dialog.querySelector('[data-recurring-close]').onclick=()=>dialog.close();dialog.querySelector('[data-recurring-cancel]').onclick=()=>dialog.close();form.onsubmit=event=>{event.preventDefault();const selected=[...list.querySelectorAll('input:checked')].map(input=>input.value);if(!selected.length)return;dialog.close();applySharedHighlightPreset(preset,true,selected)};refresh();dialog.showModal()}
function automaticDiagramItems(preset){const words=items.filter(item=>item.kind==='word'),keywords=(preset.keywords||[]).map(keywordTokens).filter(sequence=>sequence.length===1).map(sequence=>sequence[0]),counts=new Map();for(const item of words){const term=normalizeRef(item.text);if(term&&!highlightStopWords.has(term))counts.set(term,(counts.get(term)||0)+1)}return words.filter(item=>{const term=normalizeRef(item.text);return preset.autoMode==='keywords'?keywords.includes(term):preset.autoMode==='recurring'&&!highlightStopWords.has(term)&&(counts.get(term)||0)>=preset.minOccurrences})}
function applyPresetToDiagramItem(item,style){
  if(item.kind==='word'){
    if(style.backgroundColor){
      item.highlight=style.backgroundColor;
      item.highlightStyle=style.bgStyle;
    }
    if(style.borderEnabled??!!style.borderColor){
      const {borderEnabled,borderColor,borderOpacity,borderStyle,borderWidth,borderPosition}=style;
      item.highlightBorder={borderEnabled,borderColor,borderOpacity,borderStyle,borderWidth,borderPosition};
    }
  }else{
    item.labelHighlight={...item.labelHighlight};
    if(style.backgroundColor)Object.assign(item.labelHighlight,{backgroundColor:style.backgroundColor,bgStyle:style.bgStyle});
    if(style.borderEnabled??!!style.borderColor){
      const {borderEnabled,borderColor,borderOpacity,borderStyle,borderWidth,borderPosition}=style;
      Object.assign(item.labelHighlight,{borderEnabled,borderColor,borderOpacity,borderStyle,borderWidth,borderPosition});
    }
  }
  if(style.fontColor)item.color=style.fontColor;
  if(style.bold)item.bold=true;
  if(style.italic)item.italic=true;
  if(style.underline){
    item.underline=style.underlineStyle||'solid';
    item.underlineColor=style.underlineColor||null;
  }
}

function applySharedHighlightPreset(preset,automatic,selectedRecurringTerms=null){if(highlightPresetTarget==='bible'){let ranges=automatic?bibleRangesForAutomaticPreset(preset,selectedRecurringTerms):selectedVerseRanges();if(!ranges.length)return report(automatic?'Nenhuma palavra correspondente foi encontrada.':'Selecione um trecho do texto bíblico primeiro.');const state=currentPassageData(),style=presetStyle(preset);scriptureUndoStack.push(scriptureSnapshot(state));if(scriptureUndoStack.length>60)scriptureUndoStack.shift();scriptureRedoStack=[];for(const range of ranges){const key=String(range.number);if(!state.marks[key])state.marks[key]=[];state.marks[key].push({start:range.start,end:range.end,...style})}clearScriptureSelection(state);persistPassageData();renderScriptureVerses(bookSelect.value,Number(chapterInput.value));report(`Preset “${preset.name}” aplicado ao texto.`)}else{const targets=automatic?automaticDiagramItems(preset):items.filter(item=>selected.has(item.id));if(!targets.length)return report(automatic?'Nenhuma palavra correspondente foi encontrada.':'Selecione palavras ou formas no diagrama primeiro.');const style=presetStyle(preset);for(const item of targets)applyPresetToDiagramItem(item,style);selected=new Set(targets.map(item=>item.id));changed(`Preset “${preset.name}” aplicado ao diagrama.`)}}

for(const button of document.querySelectorAll('[data-open-highlight-presets]'))button.addEventListener('click',()=>openHighlightPresetSidebar(button.id==='diagram-preset-toggle'?'diagram':'bible',button));
for(const button of document.querySelectorAll('.scripture-quick-tools button')){
  const preserve=()=>{const ranges=selectedVerseRanges();if(ranges.length)saveCachedBibleSelection($('stage-bible-pane'),bookSelect.value,Number(chapterInput.value),ranges)};
  button.addEventListener('touchstart',event=>{preserve();event.preventDefault()},{passive:false});
  button.addEventListener('pointerdown',event=>{preserve();event.preventDefault()});
  button.addEventListener('click',()=>{
    const format=button.dataset.scriptureFormat;
    if(button.hasAttribute('data-scripture-actions')){
      const ranges=selectedVerseRanges();
      if(!ranges.length)return report('Selecione um vers\u00edculo ou trecho primeiro.');
      const rect=button.getBoundingClientRect();
      openScriptureContextMenuAt(ranges,{clientX:rect.left,clientY:rect.bottom+6});
      return;
    }
    if(format==='bold')applyScriptureFormat('bold',true);
    else if(format==='italic')applyScriptureFormat('italic',true);
    else if(format==='underline')applyScriptureFormat('underline',true);
    else if(format==='strike')applyScriptureFormat('strike',true);
    else if(format==='highlight')applyScriptureFormat('backgroundColor',$('scripture-highlight-color').value);
    else if(format==='clear')applyScriptureFormat('clear',null);
    else if(button.dataset.scriptureHistory)scriptureHistory(button.dataset.scriptureHistory);
  });
}
const captureColorPending=()=>{const ranges=selectedVerseRanges();if(ranges.length){pendingScriptureRanges=ranges;saveCachedBibleSelection($('stage-bible-pane'),bookSelect.value,Number(chapterInput.value),ranges)}};
$('scripture-text-color').addEventListener('touchstart',captureColorPending,{passive:true});$('scripture-text-color').addEventListener('pointerdown',captureColorPending);$('scripture-text-color').oninput=event=>applyScriptureFormat('fontColor',event.target.value,pendingScriptureRanges);$('scripture-highlight-color').addEventListener('touchstart',captureColorPending,{passive:true});$('scripture-highlight-color').addEventListener('pointerdown',captureColorPending);$('scripture-highlight-color').oninput=event=>applyScriptureFormat('backgroundColor',event.target.value,pendingScriptureRanges);document.addEventListener('keydown',event=>{if(!event.altKey||event.ctrlKey||event.metaKey||event.key.toLowerCase()!=='n')return;const target=event.target;if(target instanceof HTMLElement&&(target.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)))return;const selection=document.getSelection(),selectionReader=selection&&!selection.isCollapsed&&selection.rangeCount?(selection.getRangeAt(0).commonAncestorContainer.nodeType===Node.ELEMENT_NODE?selection.getRangeAt(0).commonAncestorContainer:selection.getRangeAt(0).commonAncestorContainer.parentElement)?.closest('.stage-bible-pane'):null,reader=selectionReader||lastSelectedBibleReader||document.querySelector('.dock-pane.dock-pane-focused .stage-bible-pane'),button=reader?.dataset.independentReader==='true'?reader.querySelector('[data-reader-copy-id="add-footnote"]'):$('add-footnote');if(!button)return;event.preventDefault();button.click()},true);
let footnoteTargets=[];$('add-footnote').onclick=()=>{footnoteTargets=selectedVerseRanges();if(!footnoteTargets.length)return report('Selecione um trecho para vincular a nota.');$('footnote-editor').hidden=false;$('footnote-input').value='';$('footnote-input').focus()};$('cancel-footnote').onclick=()=>{$('footnote-editor').hidden=true;$('footnote-input').value=''};$('footnote-input').onkeydown=event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();$('save-footnote').click()}};$('save-footnote').onclick=()=>{const note=$('footnote-input').value.trim();if(!note)return report('Escreva o conteúdo da nota.');const state=currentPassageData();const linkedId=footnoteTargets.length>1?crypto.randomUUID():undefined;for(const target of footnoteTargets){const key=String(target.number),length=activeVerses.find(item=>item.number===target.number)?.text.length||target.end,items=verseNotes(state.notes[key],length);const entry={start:target.start,end:target.end,text:note};if(linkedId)entry.linkedId=linkedId;items.push(entry);state.notes[key]=items;}clearScriptureSelection(state);persistPassageData();$('footnote-editor').hidden=true;$('footnote-input').value='';updateAnnotationBadge($('chapter-annotation-button'),currentPassageData(),activeVerses);renderScriptureVerses(bookSelect.value,Number(chapterInput.value))};passageRoot.addEventListener('copy',event=>{const selection=document.getSelection();if(multiSelectedRanges.length&&event.clipboardData){const copied=multiSelectedRanges.map(range=>{const verse=activeVerses.find(item=>Number(item.number)===range.number);return verse?String(verse.text||'').slice(range.start,range.end):''}).filter(Boolean).join('\n');event.clipboardData.setData('text/plain',copied);event.preventDefault();return}if(!selection||selection.isCollapsed||!event.clipboardData||!passageRoot.contains(selection.getRangeAt(0).commonAncestorContainer))return;const holder=document.createElement('div');holder.append(selection.getRangeAt(0).cloneContents());holder.querySelectorAll('.verse-number,.inline-footnote-ref,.inline-footnote-popover').forEach(node=>node.remove());event.clipboardData.setData('text/plain',holder.innerText.replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim());event.preventDefault()});
const downloadRepoButton=$('download-repository-bibles');if(downloadRepoButton)downloadRepoButton.onclick=()=>showBibleRepositoryPicker();
// Opening IndexedDB can be delayed or blocked by another tab. Keep that
// optional local-library read from blocking the rest of app initialization.
void (async()=>{offlineBibles=await readOfflineBibles();renderOfflineBibleList();await refreshBibleVersionOptions(true);await loadBooks();preloadXref()})();

 $('diagram-zoom-in').onclick=()=>zoomBy(1.15);$('diagram-zoom-out').onclick=()=>zoomBy(1/1.15);$('diagram-export-pptx').onclick=exportDiagramToPptx;new ResizeObserver(syncDiagramViewport).observe(diagramViewport);
const themeToggle=$('theme-toggle');
function applyTheme(dark,{persist=true}={}){document.body.classList.toggle('dark-theme',dark);document.documentElement.dataset.theme=dark?'dark':'light';document.documentElement.style.colorScheme=dark?'dark':'light';document.documentElement.style.backgroundColor=dark?'#191919':'#f5f6f3';window._syncPulpitViewerTheme?.(dark?'dark':'light');flowMapInstance?.setTheme(dark);document.querySelectorAll('.theme-button').forEach(button=>{button.setAttribute('aria-pressed',String(dark));button.setAttribute('aria-label',dark?'Ativar modo claro':'Ativar modo escuro');button.title=dark?'Ativar modo claro':'Ativar modo escuro'});document.querySelector('meta[name="theme-color"]')?.setAttribute('content','#191919');document.querySelectorAll('.quick-mark').forEach(mark=>mark.style.setProperty('--mark-color',themedHighlight(mark.dataset.markColor)));render();try{localStorage.setItem('teleios-theme-v1',dark?'dark':'light');if(persist)localStorage.setItem('canvas-biblico-theme',dark?'dark':'light');}catch{}}
let darkTheme=document.documentElement.dataset.theme==='dark';
applyTheme(darkTheme,{persist:false});
document.querySelectorAll('.theme-button').forEach(button=>button.onclick=()=>applyTheme(!document.body.classList.contains('dark-theme')));

const cloudDialog=$('cloud-account-dialog'),cloudForm=$('cloud-account-form'),cloudStatus=$('cloud-account-status'),cloudConnectButton=$('cloud-connect'),cloudAccountButton=$('cloud-account-button'),cloudLoginOptions=$('cloud-login-options'),cloudAccountFields=$('cloud-account-fields'),authGate=$('auth-gate'),authGateStatus=$('auth-gate-status'),authProviderButtons=document.querySelector('.auth-provider-buttons'),authEmailForm=$('auth-email-form'),authEmailLinks=document.querySelector('.auth-email-links'),authDivider=document.querySelector('.auth-divider');
let cloudSession=null;
let accountProfileUserId='';
function accountProfileValues(user){
  const metadata=user?.user_metadata||{},full=String(metadata.full_name||metadata.name||metadata.user_name||'').trim().split(/\s+/).filter(Boolean);
  return {firstName:metadata.first_name||metadata.given_name||full.shift()||'',lastName:metadata.last_name||metadata.family_name||full.join('')||''};
}
function renderAccountProfile(user,reset=false){
  const editor=$('cloud-profile-editor'),passwordEditor=$('cloud-password-editor'),preview=$('cloud-profile-avatar-preview'),metadata=user?.user_metadata||{};
  if(editor)editor.hidden=!user;
  if(passwordEditor)passwordEditor.hidden=!user;
  const avatar=metadata.profile_avatar_url||metadata.avatar_url||metadata.picture||'';
  const values=accountProfileValues(user),displayName=[values.firstName,values.lastName].filter(Boolean).join(' ').trim()||String(metadata.user_name||metadata.preferred_username||user?.email?.split('@')[0]||'Conta').trim();
  for(const button of document.querySelectorAll('[data-account-trigger]')){
    let image=button.querySelector('img');
    if(!image){image=document.createElement('img');image.alt='';button.prepend(image)}
    image.hidden=!avatar;
    if(avatar&&image.src!==avatar)image.src=avatar;
    button.querySelector('svg')?.toggleAttribute('hidden',!!avatar);
    button.title=user?'Conta: '+displayName:'Conta';
    button.setAttribute('aria-label',user?'Abrir op\u00e7\u00f5es da conta de '+displayName:'Abrir op\u00e7\u00f5es da conta');
  }
  for(const nameEl of document.querySelectorAll('[data-library-account-name]')){
    nameEl.textContent=displayName;
    nameEl.hidden=!user;
  }
  if(!user){accountProfileUserId='';return}
  const first=$('cloud-profile-first-name'),last=$('cloud-profile-last-name'),userId=user.id||'';
  if(reset||accountProfileUserId!==userId){if(first)first.value=values.firstName;if(last)last.value=values.lastName;accountProfileUserId=userId}
  if(preview&&avatar&&!preview.src)preview.src=avatar;if(preview&&avatar&&preview.dataset.profileUrl!==avatar){preview.src=avatar;preview.dataset.profileUrl=avatar}
}

let authMode='signin';
let deferredInstallPrompt=null;
const installGuide=document.createElement('dialog');
installGuide.className='install-guide-dialog';
installGuide.setAttribute('aria-labelledby','install-guide-title');
installGuide.innerHTML='<header><div><span class="auth-eyebrow">TÉLEIOS</span><h2 id="install-guide-title">Instalar o Téleios</h2></div><button type="button" data-install-guide-close aria-label="Fechar">×</button></header><p>A instalação é iniciada pelo próprio navegador. Escolha a opção correspondente:</p><ul><li><strong>Chrome ou Edge:</strong> abra o menu <b>⋮</b> e escolha “Instalar Téleios” ou “Instalar página como app”.</li><li><strong>Safari no iPhone ou iPad:</strong> toque em <b>Compartilhar</b> e depois em “Adicionar à Tela de Início”.</li><li><strong>Safari no Mac:</strong> use <b>Arquivo → Adicionar ao Dock</b>.</li></ul><p class="install-guide-note">Se a opção não aparecer, atualize o navegador e abra o endereço publicado em HTTPS.</p>';
document.body.append(installGuide);
installGuide.querySelector('[data-install-guide-close]').onclick=()=>installGuide.close();
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferredInstallPrompt=event});
window.addEventListener('appinstalled',()=>{deferredInstallPrompt=null;document.querySelectorAll('[data-install-app]').forEach(button=>{button.disabled=true;button.querySelector('span')?.replaceChildren(document.createTextNode('App instalado'));if(!button.querySelector('span'))button.textContent='App instalado'})});
document.addEventListener('click',async event=>{
  const button=event.target.closest?.('[data-install-app]');if(!button)return;
  if(deferredInstallPrompt){const prompt=deferredInstallPrompt;deferredInstallPrompt=null;await prompt.prompt();await prompt.userChoice;return}
  installGuide.showModal();
});
if('serviceWorker'in navigator&&window.isSecureContext){let embedded=false;try{embedded=window.self!==window.top}catch{embedded=true}if(embedded)navigator.serviceWorker.getRegistrations().then(regs=>regs.forEach(reg=>reg.unregister())).catch(()=>{});else navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>{})}
function setAuthMode(mode){
  authMode=mode;
  const email=$('auth-email'),password=$('auth-password'),title=$('auth-gate-title'),submit=$('auth-email-submit'),emailLabel=email.previousElementSibling,passwordLabel=password.previousElementSibling;
  const recovery=mode==='recovery',newPassword=mode==='new-password',signup=mode==='signup';
  title.textContent=recovery?'Recuperar senha':newPassword?'Defina uma nova senha':signup?'Criar sua conta':'Entre na sua conta';
  email.hidden=newPassword;emailLabel.hidden=newPassword;email.required=!newPassword;
  password.hidden=recovery;passwordLabel.hidden=recovery;password.required=!recovery;password.autocomplete=signup||newPassword?'new-password':'current-password';
  submit.textContent=recovery?'Enviar link de recuperação':newPassword?'Salvar nova senha':signup?'Criar conta':'Entrar';
  const modeButtons=authGate.querySelectorAll('[data-auth-mode]');
  modeButtons[0].dataset.authMode=mode==='signin'?'signup':'signin';modeButtons[0].textContent=mode==='signin'?'Criar conta':'Já tenho uma conta';
  modeButtons[0].hidden=newPassword;modeButtons[1].hidden=mode!=='signin';authEmailLinks.hidden=newPassword;
}
const OFFLINE_DISABLED_SELECTOR='#create-sermon,[data-notebook-manage],#save-footnote,#cloud-profile-save,#cloud-password-save,[data-sermon-delete],#clear-scripture-chapter,#library-structure-link';
const OFFLINE_READONLY_SELECTOR='.sermon-stage input,.sermon-stage textarea,.pulpit-record-fields input,.pulpit-record-fields textarea';
let syncUIState='idle',syncLastSyncedAt=null,syncSyncedCollapseTimer=0,syncHintTimer=0,offlineMutationObserver=null;
function isBrowserOfflineNow(){return typeof navigator!=='undefined'&&navigator.onLine===false}
function isNetworkSyncError(error){
  if(isBrowserOfflineNow())return true;
  const text=`${error?.name||''} ${error?.message||''}`;
  return /failed to fetch|networkerror|network request failed|load failed|abort|timeout/i.test(text);
}
function isAppOfflineReadOnly(){return Boolean(globalThis.document?.body?.classList.contains('offline-readonly'))}
function hasLocalCachedSermons(){
  try{
    if(typeof sermonLibrary!=='undefined'&&Array.isArray(sermonLibrary)&&sermonLibrary.length>0)return true;
    const raw=typeof sermonLibraryKey!=='undefined'?localStorage.getItem(sermonLibraryKey):null;
    const parsed=raw?JSON.parse(raw):null;
    return Array.isArray(parsed)&&parsed.length>0;
  }catch{return false}
}
function formatSyncTime(iso){
  if(!iso)return '';
  const date=new Date(iso);
  if(Number.isNaN(date.getTime()))return '';
  return date.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
}
function applyOfflineControlLockToRoot(root,offline){
  if(!root||!(root instanceof Document||root instanceof Element))return;
  const buttons=root.querySelectorAll(OFFLINE_DISABLED_SELECTOR);
  buttons.forEach(el=>{
    if(!(el instanceof HTMLButtonElement||el instanceof HTMLInputElement||el instanceof HTMLSelectElement))return;
    if(offline){
      if(!('offlinePrevDisabled'in el.dataset))el.dataset.offlinePrevDisabled=String(Boolean(el.disabled));
      el.disabled=true;
      el.dataset.offlineLocked='true';
    }else if('offlinePrevDisabled'in el.dataset){
      el.disabled=el.dataset.offlinePrevDisabled==='true';
      delete el.dataset.offlinePrevDisabled;
      delete el.dataset.offlineLocked;
    }
  });
  const fields=root.querySelectorAll(OFFLINE_READONLY_SELECTOR);
  fields.forEach(el=>{
    if(!(el instanceof HTMLInputElement||el instanceof HTMLTextAreaElement))return;
    if(el.type==='button'||el.type==='submit'||el.type==='search')return;
    if(offline){
      if(!('offlinePrevReadonly'in el.dataset))el.dataset.offlinePrevReadonly=String(Boolean(el.readOnly));
      el.readOnly=true;
      el.dataset.offlineReadonly='true';
    }else if('offlinePrevReadonly'in el.dataset){
      el.readOnly=el.dataset.offlinePrevReadonly==='true';
      delete el.dataset.offlinePrevReadonly;
      delete el.dataset.offlineReadonly;
    }
  });
}
function applyReadOnlyControls(offline){
  applyOfflineControlLockToRoot(document,offline);
  if(offline){
    if(!offlineMutationObserver&&typeof MutationObserver!=='undefined'){
      offlineMutationObserver=new MutationObserver(mutations=>{
        if(!isAppOfflineReadOnly())return;
        for(const mutation of mutations){
          for(const node of mutation.addedNodes){
            if(node instanceof Element)applyOfflineControlLockToRoot(node,true);
          }
        }
      });
      offlineMutationObserver.observe(document.body,{childList:true,subtree:true});
    }
  }else if(offlineMutationObserver){
    offlineMutationObserver.disconnect();
    offlineMutationObserver=null;
  }
}
function createSyncStatusChip(){
  const btn=document.createElement('button');
  btn.type='button';
  btn.className='sync-status-chip';
  btn.dataset.syncChip='';
  btn.dataset.state='idle';
  btn.setAttribute('aria-live','polite');
  btn.innerHTML='<span class="sync-status-dot" aria-hidden="true"></span><span class="sync-status-label"></span>';
  btn.addEventListener('click',()=>{
    const state=btn.dataset.state;
    if(state==='offline'){
      if(isBrowserOfflineNow()){
        renderSyncChipElement(btn,'offline',{labelOverride:'Sem conexão no momento'});
        clearTimeout(syncHintTimer);
        syncHintTimer=window.setTimeout(()=>renderAllSyncChips(),2200);
        return;
      }
      void retryCloudSync();
    }else if(state==='error'){
      void retryCloudSync();
    }else if(state==='synced'){
      renderSyncChipElement(btn,'synced',{showSyncedTime:true});
      clearTimeout(syncSyncedCollapseTimer);
      syncSyncedCollapseTimer=window.setTimeout(()=>renderAllSyncChips({showSyncedTime:false}),2800);
    }
  });
  renderSyncChipElement(btn,syncUIState,{showSyncedTime:false});
  return btn;
}
function ensureSyncStatusChips(){
  // Remove any legacy chip mounted in top bars
  document.querySelectorAll('header [data-sync-chip], .library-header [data-sync-chip]').forEach(el=>el.remove());

  const libFooter=document.querySelector('#sermon-library-screen .library-footer');
  if(libFooter&&!libFooter.querySelector('[data-sync-chip]')){
    let meta=libFooter.querySelector('.library-footer-meta');
    if(!meta){
      meta=document.createElement('div');
      meta.className='library-footer-meta';
      const note=libFooter.querySelector(':scope > span');
      if(note)meta.append(note);
      libFooter.prepend(meta);
    }
    meta.append(createSyncStatusChip());
  }

  document.querySelectorAll('#study-notebook-library-dialog .sermon-library-main, #bible-search-library-dialog .sermon-library-main').forEach(main=>{
    let footer=main.querySelector(':scope > .library-footer');
    if(!footer){
      footer=document.createElement('footer');
      footer.className='library-footer sync-only-footer';
      main.append(footer);
    }
    if(!footer.querySelector('[data-sync-chip]')){
      footer.append(createSyncStatusChip());
    }
  });

  if(document.body&&!document.getElementById('sync-status-dock')){
    const dock=document.createElement('footer');
    dock.id='sync-status-dock';
    dock.className='sync-status-dock';
    dock.setAttribute('aria-label','Status de sincronização');
    dock.append(createSyncStatusChip());
    document.body.append(dock);
  }
}
function renderSyncChipElement(chip,state,{showSyncedTime=false,labelOverride=''}={}){
  const labelEl=chip.querySelector('.sync-status-label');
  const time=formatSyncTime(syncLastSyncedAt);
  chip.dataset.state=state;
  let text='',title='',ariaLabel='',compact=false;
  if(state==='offline'){
    text=labelOverride||'Offline · visualização';
    title=time?`Modo somente leitura — usando cache local. Última sincronização às ${time}. Clique para tentar reconectar.`:'Modo somente leitura — usando cache local. Clique para tentar reconectar.';
    ariaLabel=title;
  }else if(state==='syncing'){
    text='Sincronizando…';
    title='Sincronizando sua biblioteca…';
    ariaLabel=title;
  }else if(state==='error'){
    text='Sem sincronização';
    title=time?`Não foi possível sincronizar. Última sincronização às ${time}. Clique para tentar novamente.`:'Não foi possível sincronizar. Clique para tentar novamente.';
    ariaLabel=title;
  }else if(state==='synced'){
    text=showSyncedTime&&time?`Sincronizado às ${time}`:'Sincronizado';
    title=time?`Sincronizado às ${time}`:'Sincronizado';
    ariaLabel=title;
  }else{
    compact=true;
    title=time?`Última sincronização às ${time}`:'Status de sincronização';
    ariaLabel=title;
  }
  chip.dataset.compact=String(compact);
  chip.hidden=state==='idle';
  chip.title=title;
  chip.setAttribute('aria-label',ariaLabel);
  if(labelEl)labelEl.textContent=text;
}
function renderAllSyncChips(options={}){
  ensureSyncStatusChips();
  document.querySelectorAll('[data-sync-chip]').forEach(chip=>renderSyncChipElement(chip,syncUIState,options));
  document.querySelectorAll('.viewer-offline-badge').forEach(badge=>{badge.hidden=syncUIState!=='offline'});
}
function setSyncUIState(state,{lastSyncedAt,transientSynced=false}={}){
  if(lastSyncedAt!==undefined)syncLastSyncedAt=lastSyncedAt;
  else if(typeof cloudStorage!=='undefined'){try{const at=cloudStorage.state().lastSyncedAt;if(at)syncLastSyncedAt=at}catch{}}
  syncUIState=state;
  clearTimeout(syncSyncedCollapseTimer);
  clearTimeout(syncHintTimer);
  const offline=state==='offline';
  document.body.classList.toggle('offline-readonly',offline);
  applyReadOnlyControls(offline);
  renderAllSyncChips({showSyncedTime:false});
  if(state==='synced'&&transientSynced){
    syncSyncedCollapseTimer=window.setTimeout(()=>{
      if(syncUIState==='synced')renderAllSyncChips({showSyncedTime:false});
    },4000);
  }
}
async function retryCloudSync(){
  if(isBrowserOfflineNow()){
    setSyncUIState('offline',{lastSyncedAt:cloudStorage.state().lastSyncedAt});
    return false;
  }
  setSyncUIState('syncing');
  try{
    if(!cloudStorage.state().session)return await cloudStorage.start();
    return await cloudStorage.sync();
  }catch{
    return false;
  }
}
function enterOfflineReadOnlyLibrary(){
  if(authGate)authGate.hidden=true;
  document.body.classList.remove('auth-pending','auth-required');
  const libScreen=document.querySelector('#sermon-library-screen');
  const hasActiveScreen=document.body.classList.contains('sermon-editor-mode')||document.body.classList.contains('sermon-viewer-open')||document.body.classList.contains('independent-reader-mode')||document.querySelector('.notebook-library-screen:not([hidden]),.bible-search-library-screen:not([hidden])');
  if(libScreen&&!hasActiveScreen)libScreen.hidden=false;
  setSyncUIState('offline',{lastSyncedAt:cloudStorage.state().lastSyncedAt});
}
function updateAuthGate(state,error){
  const configured=cloudStorage.state().configured;
  const offlineFallback=(isBrowserOfflineNow()||(state==='error'&&isNetworkSyncError(error)))&&hasLocalCachedSermons();
  if(state==='password-recovery'){
    authGate.hidden=false;document.body.classList.remove('auth-pending');document.body.classList.add('auth-required');
    if(authProviderButtons)authProviderButtons.hidden=true;if(authDivider)authDivider.hidden=true;
    if(authEmailForm)authEmailForm.hidden=false;
    if(authResendButton)authResendButton.hidden=true;
    const retry=$('auth-sync-retry');if(retry)retry.hidden=true;
    setAuthMode('new-password');
    const pw=$('auth-password');if(pw){pw.value='';pw.placeholder='Nova senha (mín. 6 caracteres)';requestAnimationFrame(()=>pw.focus({preventScroll:true}))}
    if(authGateStatus){authGateStatus.textContent='Digite sua nova senha para concluir a recuperação.';authGateStatus.dataset.error='false'}
    return;
  }
  if(offlineFallback){
    enterOfflineReadOnlyLibrary();
    return;
  }
  if(state==='syncing'){
    setSyncUIState('syncing');
    if(authGate){authGate.dataset.loading='true';authGate.setAttribute('aria-busy','true')}
    const title=$('auth-gate-title'),description=authGate?.querySelector('.auth-description');
    if(title)title.textContent='Carregando sua biblioteca…';
    if(description)description.textContent='Estamos sincronizando seus dados com segurança. Isso pode levar alguns instantes.';
    if(authGateStatus){authGateStatus.textContent='Aguarde enquanto seus dados são carregados.';authGateStatus.dataset.error='false'}
    return;
  }
  if(authGate){delete authGate.dataset.loading;authGate.removeAttribute('aria-busy')}
  const description=authGate?.querySelector('.auth-description');
  if(description)description.textContent='Acesse sua biblioteca e mantenha sermões, diagramas e estudos sincronizados com segurança.';
  if(cloudSession&&state==='error'){
    setSyncUIState(isNetworkSyncError(error)?'offline':'error');
    authGate.hidden=true;document.body.classList.remove('auth-pending','auth-required');
    if(authProviderButtons)authProviderButtons.hidden=true;if(authDivider)authDivider.hidden=true;if(authEmailForm)authEmailForm.hidden=true;if(authEmailLinks)authEmailLinks.hidden=true;
    const title=$('auth-gate-title');if(title)title.textContent='Não foi possível sincronizar';
    if(authGateStatus){authGateStatus.textContent=error?.name==='AbortError'?'A sincronização ultrapassou 20 segundos. Confira sua conexão e tente novamente.':'Sua sessão está ativa, mas não foi possível carregar seus dados. Verifique a conexão e tente novamente.';authGateStatus.dataset.error='true'}
    return;
  }
  if(cloudSession&&state==='synced'){
    setSyncUIState('synced',{lastSyncedAt:cloudStorage.state().lastSyncedAt,transientSynced:true});
    authGate.hidden=true;document.body.classList.remove('auth-pending','auth-required');
    if(state==='synced')window.setTimeout(()=>syncOfflineBibleLibrary().catch(error=>{const status=$('offline-bible-status');if(status)status.textContent=error.message||'N\u00e3o foi poss\u00edvel sincronizar as vers\u00f5es.'}),0);
    return;
  }
  if(state==='signed-out'||state==='not-configured'||state==='error'){
    if(state==='error')setSyncUIState(isNetworkSyncError(error)?'offline':'error');
    authGate.hidden=false;document.body.classList.remove('auth-pending');document.body.classList.add('auth-required');
    if(state!=='error')setAuthMode('signin');
    const retry=$('auth-sync-retry');if(retry)retry.hidden=state!=='error';
    if(authProviderButtons)authProviderButtons.hidden=!configured;
    if(authEmailForm)authEmailForm.hidden=!configured;
    if(authEmailLinks)authEmailLinks.hidden=!configured;
    if(authDivider)authDivider.hidden=!configured;
    if(authGateStatus){
      authGateStatus.textContent=state==='signed-out'?'Entre com Google ou e-mail para acessar sua biblioteca.':state==='not-configured'?'O serviço de autenticação está indisponível. Tente novamente mais tarde.':(error?.message||'Não foi possível conectar ao serviço de autenticação.');
      authGateStatus.dataset.error=String(state==='error');
    }
  }
}
const cloudStorage=createCloudStorage({
  onStatus:(state,error)=>{
    const messages={'not-configured':'Informe a URL e a chave publicável do projeto Supabase.','signed-out':'Nuvem conectada. Entre com Google ou e-mail para sincronizar seus dados.','syncing':'Sincronizando seus dados…','synced':'Dados sincronizados com o Supabase.','error':'Não foi possível sincronizar agora. Verifique a conexão e as políticas do projeto.'};
    if(cloudStatus)cloudStatus.textContent=state==='error'&&error?.message?`${messages.error} (${error.message})`:messages[state]||messages['not-configured'];
    const configured=cloudStorage.state().configured;
    if(cloudLoginOptions)cloudLoginOptions.hidden=!!cloudSession||!configured;
    if(cloudAccountFields)cloudAccountFields.hidden=!!cloudSession||configured;
    if(cloudConnectButton)cloudConnectButton.hidden=!!cloudSession||!cloudAccountFields||cloudAccountFields.hidden;
    updateAuthGate(state,error);
  },
  onSession:session=>{
    const wasSignedIn=!!cloudSession;
    cloudSession=session;
    renderAccountProfile(session?.user||null,true);
    const recovering=cloudStorage.state().passwordRecovery||authMode==='new-password';
    if(session&&!wasSignedIn&&!recovering){
      if(isBrowserOfflineNow()&&hasLocalCachedSermons())enterOfflineReadOnlyLibrary();
      else{authGate.hidden=false;document.body.classList.add('auth-pending','auth-required');updateAuthGate('syncing')}
    }
    for(const email of document.querySelectorAll('[data-account-email]'))email.textContent=session?(session.user.email||session.user.user_metadata?.user_name||'Conta conectada'):'';
    const identity=$('cloud-account-identity');if(identity){identity.hidden=!session;identity.textContent=session?`Conectado como ${session.user.email||session.user.user_metadata?.user_name||'usuário'}. Seus dados ficam privados na sua conta.`:''}
    for(const button of document.querySelectorAll('[data-account-sign-out]'))button.hidden=!session;
    const configured=cloudStorage.state().configured;
    if(cloudLoginOptions)cloudLoginOptions.hidden=!!session||!configured;
    if(cloudAccountFields)cloudAccountFields.hidden=!!session||configured;
    cloudConnectButton.hidden=!!session||configured;
    if(!session)updateAuthGate(configured?'signed-out':'not-configured');
  },
  sanitizeStorageValue:sanitizeSermonLibraryValue
});
ensureSyncStatusChips();
syncLastSyncedAt=cloudStorage.state().lastSyncedAt;
if(isBrowserOfflineNow()&&hasLocalCachedSermons())enterOfflineReadOnlyLibrary();
else if(isBrowserOfflineNow())setSyncUIState('offline',{lastSyncedAt:syncLastSyncedAt});
window.addEventListener('offline',()=>{
  setSyncUIState('offline',{lastSyncedAt:cloudStorage.state().lastSyncedAt});
});
window.addEventListener('online',()=>{
  if(!cloudSession&&cloudStorage.state().configured){
    setSyncUIState('syncing');
    void cloudStorage.start();
    return;
  }
  if(!cloudStorage.state().configured){
    setSyncUIState('syncing');
    void cloudStorage.start();
    return;
  }
  setSyncUIState('syncing');
});
const profileAvatarInput=$('cloud-profile-avatar-file'),profileAvatarPreview=$('cloud-profile-avatar-preview'),profileStatus=$('cloud-profile-status');
  profileAvatarInput?.addEventListener('change',()=>{const file=profileAvatarInput.files?.[0];if(!file)return;if(!file.type.startsWith('image/')){profileAvatarInput.value='';if(profileStatus)profileStatus.textContent='Escolha um arquivo de imagem.';return}if(file.size>12*1024*1024){profileAvatarInput.value='';if(profileStatus)profileStatus.textContent='A imagem deve ter no m\u00e1ximo 12 MB.';return}if(profileAvatarPreview){profileAvatarPreview.src=URL.createObjectURL(file);profileAvatarPreview.dataset.profileUrl=''}});
$('cloud-profile-save')?.addEventListener('click',async event=>{const button=event.currentTarget,firstName=$('cloud-profile-first-name')?.value||'',lastName=$('cloud-profile-last-name')?.value||'',avatarFile=profileAvatarInput?.files?.[0];button.disabled=true;if(profileStatus)profileStatus.textContent='Salvando perfil\u2026';try{const user=await cloudStorage.updateProfile({firstName,lastName,avatarFile});if(profileAvatarInput)profileAvatarInput.value='';accountProfileUserId='';renderAccountProfile(user,true);if(profileStatus)profileStatus.textContent='Perfil salvo.'}catch(error){if(profileStatus)profileStatus.textContent=error?.message||'N\u00e3o foi poss\u00edvel salvar o perfil.'}finally{button.disabled=false}});
function resetCloudPasswordForm(){
  const next=$('cloud-new-password'),confirm=$('cloud-confirm-password'),pwStatus=$('cloud-password-status');
  if(next)next.value='';
  if(confirm)confirm.value='';
  if(pwStatus){pwStatus.textContent='';pwStatus.dataset.error='false'}
}
$('cloud-password-save')?.addEventListener('click',async event=>{
  const button=event.currentTarget,next=$('cloud-new-password'),confirm=$('cloud-confirm-password'),pwStatus=$('cloud-password-status');
  const nextPassword=next?.value||'',confirmPassword=confirm?.value||'';
  if(nextPassword.length<6){if(pwStatus){pwStatus.textContent='A nova senha deve ter pelo menos 6 caracteres.';pwStatus.dataset.error='true'}next?.focus();return}
  if(nextPassword!==confirmPassword){if(pwStatus){pwStatus.textContent='As senhas não coincidem.';pwStatus.dataset.error='true'}confirm?.focus();return}
  button.disabled=true;
  if(pwStatus){pwStatus.textContent='Alterando senha…';pwStatus.dataset.error='false'}
  try{
    await cloudStorage.updatePassword(nextPassword);
    if(next)next.value='';
    if(confirm)confirm.value='';
    if(pwStatus){pwStatus.textContent='Senha alterada com sucesso.';pwStatus.dataset.error='false'}
  }catch(error){
    if(pwStatus){pwStatus.textContent=formatAuthError(error);pwStatus.dataset.error='true'}
  }finally{button.disabled=false}
});
const openCloudAccountDialog=()=>{resetCloudPasswordForm();cloudDialog?.showModal()};
cloudDialog?.addEventListener('close',resetCloudPasswordForm);
const closeAccountMenus=()=>document.querySelectorAll('.account-context-menu:not([hidden])').forEach(menu=>{menu.hidden=true;menu.parentElement?.querySelector('[data-account-trigger]')?.setAttribute('aria-expanded','false')});
document.querySelectorAll('[data-account-trigger]').forEach(button=>button.addEventListener('click',event=>{event.stopPropagation();const menu=button.parentElement.querySelector('.account-context-menu'),opening=menu.hidden;closeAccountMenus();menu.hidden=!opening;button.setAttribute('aria-expanded',String(opening))}));
document.addEventListener('pointerdown',event=>{if(!event.target.closest('.account-menu-wrap'))closeAccountMenus()});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeAccountMenus()});
document.querySelectorAll('[data-account-details]').forEach(button=>button.addEventListener('click',()=>{closeAccountMenus();openCloudAccountDialog()}));
document.querySelectorAll('[data-account-settings]').forEach(button=>button.addEventListener('click',()=>{closeAccountMenus();openCloudAccountDialog()}));
document.querySelectorAll('[data-account-sign-out]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;await cloudStorage.signOut();button.disabled=false}));
const startProviderSignIn=button=>{let inIframe=false;try{inIframe=window.self!==window.top}catch{inIframe=true}const provider=button.dataset.cloudProvider||button.dataset.authProvider,statusText=inIframe?'Conclua o login com o Google na janela aberta…':'Redirecionando para o Google…';if(cloudStatus)cloudStatus.textContent=statusText;if(authGateStatus){authGateStatus.textContent=statusText;authGateStatus.dataset.error='false'}button.disabled=true;if(inIframe)window.setTimeout(()=>{if(button.disabled)button.disabled=false},1200);void cloudStorage.signIn(provider).then(started=>{button.disabled=false;if(!started&&authGateStatus)authGateStatus.textContent='Não foi possível iniciar o login. Confira a configuração do Google no Supabase.'}).catch(error=>{button.disabled=false;if(authGateStatus){authGateStatus.textContent=error?.message||'Não foi possível iniciar o login.';authGateStatus.dataset.error='true'}})};
cloudDialog?.querySelectorAll('[data-cloud-provider]').forEach(button=>button.addEventListener('click',()=>startProviderSignIn(button)));
authGate?.querySelectorAll('[data-auth-provider]').forEach(button=>button.addEventListener('click',()=>startProviderSignIn(button)));
authGate?.querySelectorAll('[data-auth-mode]').forEach(button=>button.addEventListener('click',()=>{
  setAuthMode(button.dataset.authMode);
  if(authResendButton)authResendButton.hidden=true;
  if(authGateStatus){authGateStatus.textContent=authMode==='recovery'?'Informe seu e-mail para receber o link de recuperação.':'';authGateStatus.dataset.error='false'}
}));
function formatAuthError(error){
  const msg=String(error?.message||'').trim();
  const lower=msg.toLowerCase();
  if(lower.includes('invalid login credentials'))return 'E-mail ou senha incorretos. Se você criou a conta com o Google, clique em “Esqueci minha senha” para definir uma senha.';
  if(lower.includes('email not confirmed'))return 'E-mail ainda não confirmado. Confira sua caixa de entrada e o spam, ou crie novamente/reenvie a confirmação.';
  if(lower.includes('user already registered'))return 'Este e-mail já está cadastrado. Use “Entrar” ou clique em “Esqueci minha senha” para definir uma senha.';
  if(lower.includes('rate limit')||lower.includes('too many requests'))return 'Limite de envio de e-mails do Supabase atingido. Aguarde alguns minutos (ou configure SMTP próprio no Supabase) e tente novamente.';
  return msg||'Não foi possível concluir a solicitação.';
}
let authResendButton=null;
function ensureAuthResendButton(){
  if(authResendButton&&authResendButton.isConnected)return authResendButton;
  authResendButton=document.createElement('button');
  authResendButton.type='button';
  authResendButton.hidden=true;
  authResendButton.textContent='Reenviar e-mail de confirmação';
  authResendButton.onclick=async()=>{
    const email=authEmailForm?.elements.email.value.trim();
    if(!email){authGateStatus.textContent='Informe seu e-mail acima para reenviar a confirmação.';authGateStatus.dataset.error='true';return}
    authResendButton.disabled=true;
    authGateStatus.dataset.error='false';
    authGateStatus.textContent='Reenviando e-mail de confirmação…';
    try{
      await cloudStorage.resendSignUpConfirmation(email);
      authGateStatus.textContent='E-mail reenviado! Confira sua caixa de entrada e o spam (o envio gratuito do Supabase tem limite por hora).';
    }catch(error){
      authGateStatus.textContent=formatAuthError(error);
      authGateStatus.dataset.error='true';
    }finally{authResendButton.disabled=false}
  };
  authEmailLinks?.append(authResendButton);
  return authResendButton;
}
authEmailForm?.addEventListener('submit',async event=>{
  event.preventDefault();
  const email=authEmailForm.elements.email.value.trim(),password=authEmailForm.elements.password.value,submit=$('auth-email-submit');
  const resend=ensureAuthResendButton();resend.hidden=true;
  submit.disabled=true;if(authGateStatus){authGateStatus.dataset.error='false';authGateStatus.textContent=authMode==='recovery'?'Enviando link de recuperação…':authMode==='signup'?'Criando sua conta…':'Entrando…'}
  try{
    if(authMode==='recovery'){
      await cloudStorage.resetPassword(email);
      authGateStatus.textContent='Se houver uma conta para este e-mail, enviaremos um link para redefinir a senha. Confira também a pasta de spam.';
    }else if(authMode==='signup'){
      const result=await cloudStorage.signUp({email,password});
      if(result?.user&&Array.isArray(result.user.identities)&&result.user.identities.length===0){
        authGateStatus.dataset.error='true';
        authGateStatus.textContent='Este e-mail já está cadastrado (provavelmente via Google ou senha). Use “Entrar” ou clique em “Esqueci minha senha” para definir uma senha.';
      }else if(result?.session){
        authGateStatus.textContent='Conta criada. Carregando seus dados…';
      }else{
        authGateStatus.textContent='Conta criada. Confira sua caixa de entrada e o spam para confirmar o cadastro.';
        resend.hidden=false;
      }
    }else if(authMode==='new-password'){
      await cloudStorage.updatePassword(password);
      authGateStatus.textContent='Senha atualizada. Carregando sua biblioteca…';
      await cloudStorage.sync();
    }else await cloudStorage.signInWithPassword({email,password});
  }catch(error){
    if(/email not confirmed/i.test(String(error?.message||'')))resend.hidden=false;
    authGateStatus.textContent=formatAuthError(error);
    authGateStatus.dataset.error='true';
  }
  finally{submit.disabled=false}
});
cloudDialog?.querySelector('[data-cloud-close]')?.addEventListener('click',()=>cloudDialog.close());
cloudDialog?.querySelector('[data-cloud-cancel]')?.addEventListener('click',()=>cloudDialog.close());
cloudForm?.addEventListener('submit',async event=>{event.preventDefault();const url=cloudForm.elements.url.value.trim(),publishableKey=cloudForm.elements.publishableKey.value.trim();cloudConnectButton.disabled=true;cloudStatus.textContent='Conectando ao projeto…';try{const connected=await cloudStorage.configure({url,publishableKey});if(connected){cloudAccountFields.hidden=true;cloudConnectButton.hidden=true;cloudLoginOptions.hidden=false;cloudStatus.textContent='Projeto conectado. Escolha como deseja entrar.'}}catch(error){cloudStatus.textContent='Não foi possível conectar. Confira a URL e a chave publicável do projeto.'}finally{cloudConnectButton.disabled=false}});
window.teleiosCloudStorage=cloudStorage;
void cloudStorage.start();
window.addEventListener('teleios:cloud-update',event=>{
  const updatedKey=event?.detail?.key;
  if(updatedKey===sermonLibraryKey){
    const incoming=readSermonStorage(sermonLibraryKey);
    if(Array.isArray(incoming)){
      const prevActive=sermonLibrary.find(item=>item.id===activeSermonId);
      sermonLibrary=incoming.filter(item=>item&&typeof item.id==='string'&&item.data&&typeof item.data==='object'&&!isPristineExampleSermon(item));
      const activeRecord=sermonLibrary.find(item=>item.id===activeSermonId);
      if(activeRecord&&sermonDataOwnerId===activeRecord.id){
        const activeEl=document.activeElement;
        const isEditingSermon=activeEl instanceof HTMLElement&&Boolean(activeEl.closest('.sermon-stage,.pulpit-record-fields'))&&(activeEl.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(activeEl.tagName));
        const incomingMs=Date.parse(activeRecord.updatedAt||''),prevMs=Date.parse(prevActive?.updatedAt||'');
        if(!isEditingSermon&&Number.isFinite(incomingMs)&&(!Number.isFinite(prevMs)||incomingMs>prevMs)){
          sermonData={...activeRecord.data,sermonTitle:activeRecord.title||activeRecord.data.sermonTitle||''};
          try{localStorage.setItem(sermonStorageKey,JSON.stringify(sermonData))}catch{}
          const top=document.querySelector('#pulpit-sermon-title');if(top)top.value=sermonData.sermonTitle||'';
          const topLoc=document.querySelector('[data-pulpit-record="form_locais"]');if(topLoc)topLoc.value=sermonData.form_locais||'';
          const topDate=document.querySelector('[data-pulpit-record="form_dataPregacao"]');if(topDate)topDate.value=isoToBrDate(sermonData.form_dataPregacao)||'';
          window._syncPulpitViewerTitle?.();
        }
      }
      if(activeRecord&&activeDiagramSermonId===activeRecord.id&&hasDiagramContent(activeRecord.data?.diagram)&&undoStack.length===0&&JSON.stringify(activeRecord.data.diagram)!==JSON.stringify(currentDiagramState())){
        switchDiagramWorkspace(diagramStorageKey,false,activeRecord.data.diagram);
      }
      if(!document.querySelector('#sermon-library-screen')?.hidden)renderSermonLibrary();
    }
  }else if(updatedKey===sermonTrashKey){
    sermonTrash=normalizeSermonTrash(readSermonStorage(sermonTrashKey));
    if(!document.querySelector('#sermon-library-screen')?.hidden)renderSermonLibrary();
  }else if(updatedKey===diagramStorageKey&&undoStack.length===0&&key===diagramStorageKey){
    const incomingDiagram=readStoredDiagram(diagramStorageKey);
    if(hasDiagramContent(incomingDiagram)&&!hasDiagramContent(currentDiagramState())){
      switchDiagramWorkspace(diagramStorageKey,false,incomingDiagram);
    }
  }else if(updatedKey==='canvas-biblico-focus-pomodoro-v1'||updatedKey==='canvas-biblico-focus-study-log-v1'){
    window._focusPomodoro?.reloadFromStorage?.();
  }else if(updatedKey==='canvas-biblico-theme'){
    const incomingTheme=localStorage.getItem('canvas-biblico-theme');
    if(incomingTheme==='dark'||incomingTheme==='light')applyTheme(incomingTheme==='dark',{persist:false});
  }
  if(cloudStatus)cloudStatus.textContent='Outro dispositivo sincronizou alterações. Os dados atualizados foram carregados.';
});

// Profile changes rebuild the stage navigation, then resume the requested sermon once.
const resumeSermonId=sessionStorage.getItem(resumeSermonKey);
if(resumeSermonId){
  sessionStorage.removeItem(resumeSermonKey);
  const record=sermonLibrary.find(item=>item.id===resumeSermonId);
  if(record)openSermon(record);
}















document.addEventListener('input',event=>{
 const input=event.target.closest('[data-related-answer]');if(!input)return;
 resizeRelatedAnswer(input);
 const key=sermonFieldKey(input.dataset.relatedAnswer),value=input.type==='checkbox'?input.checked:input.value;
 sermonData[key]=value;document.querySelectorAll('[data-sermon-field]').forEach(other=>{if(other.dataset.sermonField===key)other.value=value});saveSermon();
});

const notebookCatalogKey='canvas-biblico-notebook-catalog-v1';
function notebookCatalog(){try{return JSON.parse(localStorage.getItem(notebookCatalogKey)||'[]')}catch{return []}}
function manageNotebook(action,dialog){
 const selected=dialog.querySelector('[data-notebook-library-select]').value,status=dialog.querySelector('[data-notebook-manager-status]');
 if(action!=='create'&&!selected)return;
 const entries=studyNotebookLibraryEntries(),names=[...new Set([...notebookCatalog(),...entries.map(entry=>entry.name)])];
 const name=action==='delete'?selected:prompt(action==='create'?'Nome do caderno':action==='rename'?'Novo nome do caderno':'Nome da cópia',action==='create'?'':action==='duplicate'?selected+' (cópia)':selected)?.trim();if(!name)return;
 if(action!=='delete'&&names.some(item=>normalizeRef(item)===normalizeRef(name)&&!(action==='rename'&&item===selected))){status.textContent='Já existe um caderno com esse nome.';return}
 if(action==='delete'&&!confirm('Excluir o caderno “'+selected+'” e suas anotações de todos os capítulos?'))return;
 const catalog=action==='delete'?names.filter(item=>item!==selected):action==='rename'?names.map(item=>item===selected?name:item):[...names,name];
 const mutateCache=cache=>{for(const data of Object.values(cache||{})){
  if(!Array.isArray(data?.studyNotebooks))continue;syncStudyNotebookContent(data);
  const originals=data.studyNotebooks.filter(profile=>profile.name===selected);
  if(action==='rename')originals.forEach(profile=>profile.name=name);
  if(action==='duplicate')originals.forEach(profile=>data.studyNotebooks.push({...profile,id:id(),name,content:copyStudyNotebookContent(profile.content||{})}));
  if(action==='delete'){data.studyNotebooks=data.studyNotebooks.filter(profile=>profile.name!==selected);if(!data.studyNotebooks.some(profile=>profile.id===data.activeStudyNotebookId)){data.activeStudyNotebookId='';if(data.studyNotebooks.length){data.activeStudyNotebookId=data.studyNotebooks[0].id;applyStudyNotebookContent(data,data.studyNotebooks[0].content||{})}else{applyStudyNotebookContent(data,{});ensureStudyNotebooks(data)}}}
 }};
 mutateCache(passageCache);persistPassageData();
 for(const key of Object.keys(localStorage).filter(key=>key.startsWith('canvas-biblico-independent-reader-v1:'))){try{const state=JSON.parse(localStorage.getItem(key));mutateCache(state.cache);localStorage.setItem(key,JSON.stringify(state))}catch{}}
 localStorage.setItem(notebookCatalogKey,JSON.stringify(catalog));document.querySelectorAll('.stage-bible-pane').forEach(reader=>reader.dispatchEvent(new Event('teleios:notebooks-updated')));renderStudyNotebookLibrary(dialog);dialog.querySelector('[data-notebook-library-select]').value=action==='delete'?'':name;renderStudyNotebookLibrary(dialog);status.textContent=action==='delete'?'Caderno excluído.':'Caderno salvo.';
 if(activeVerses.length)renderScriptureVerses(bookSelect.value,Number(chapterInput.value));
}
 {
   const libHeader=document.querySelector('#sermon-library-screen .library-header');
   const libBrand=libHeader?.querySelector('.library-brand');
   if(libHeader&&libBrand){
     libBrand.replaceWith(createBrandNavSwitcher({
       menuId:'library-brand-nav-menu',
       itemIds:{bible:'open-library-bible',search:'open-library-search'},
       variant:'corner-arc'
     }));
   }
   const appHeader=document.querySelector('header.app-header');
   const appBrand=appHeader?.querySelector('.brand');
   if(appHeader&&appBrand){
     appBrand.replaceWith(createBrandNavSwitcher({menuId:'app-brand-nav-menu'}));
   }
   syncUnifiedHeaderActiveNav();
 }
 function isPhoneViewport(){
   const shortSide=Math.min(window.screen?.width||window.innerWidth,window.screen?.height||window.innerHeight);
   return shortSide<=600&&window.innerWidth<=768;
 }
 function syncPhoneToolbarClass(){
   const next=isPhoneViewport(),prev=document.body.classList.contains('is-phone-viewport');
   document.body.classList.toggle('is-phone-viewport',next);
   if(next!==prev&&typeof syncAllBibleArtBackdrops==='function')syncAllBibleArtBackdrops();
 }
 syncPhoneToolbarClass();
 window.addEventListener('resize',syncPhoneToolbarClass);
 window.addEventListener('orientationchange',syncPhoneToolbarClass);
 function initMobileToolbarCategories(toolbar,labels,direction='below'){
   if(!toolbar||toolbar.dataset.mobileCatInit)return;
   toolbar.dataset.mobileCatInit='1';
   toolbar.dataset.mobileCatDir=direction;
   const groups=[...toolbar.querySelectorAll(':scope > .toolbar-group, :scope > .diagram-command-group')];
   let activeGroup=null;
   const drawer=document.createElement('div');
   drawer.className='mobile-cat-drawer';
   drawer.hidden=true;
   drawer.setAttribute('role','group');
   toolbar.append(drawer);
   const restoreActive=()=>{
     if(!activeGroup)return;
     while(drawer.firstChild)activeGroup.append(drawer.firstChild);
     activeGroup.classList.remove('is-cat-open');
     activeGroup.querySelector(':scope > .mobile-cat-trigger')?.setAttribute('aria-expanded','false');
     activeGroup=null;
     drawer.hidden=true;
   };
   groups.forEach((group,idx)=>{
     const label=labels[idx]||group.getAttribute('aria-label')||'Mais';
     const trigger=document.createElement('button');
     trigger.type='button';
     trigger.className='mobile-cat-trigger';
     trigger.setAttribute('aria-expanded','false');
     trigger.setAttribute('aria-haspopup','true');
     trigger.innerHTML=`<span>${label}</span><span class="mobile-cat-caret" aria-hidden="true">▾</span>`;
     const captureSelectionBeforeMenu=()=>{
       if(!toolbar.classList.contains('pulpit-editor-toolbar'))return;
       const sel=document.getSelection();
       if(!sel||sel.isCollapsed||!sel.rangeCount)return;
       const range=sel.getRangeAt(0);
       const node=range.commonAncestorContainer.nodeType===Node.ELEMENT_NODE?range.commonAncestorContainer:range.commonAncestorContainer.parentElement;
       const pane=node?.closest?.('.stage-bible-pane');
       const pRoot=node?.closest?.('.passage-text');
       if(!pane||!pRoot)return;
       const picked=verseRangesFromSelection(range,pRoot);
       if(!picked.length)return;
       if(pane.dataset.independentReader==='true'){
         const bSel=pane.querySelector('[data-reader-copy-id="book"]');
         const cInp=pane.querySelector('[data-reader-copy-id="chapter"]');
         saveCachedBibleSelection(pane,bSel?.value||'',Number(cInp?.value)||0,picked);
       }else{
         saveCachedBibleSelection(pane,bookSelect.value,Number(chapterInput.value),picked);
       }
     };
     trigger.addEventListener('touchstart',event=>{
       if(toolbar.classList.contains('pulpit-editor-toolbar')){
         captureSelectionBeforeMenu();
         event.preventDefault();
       }
     },{passive:false});
     trigger.addEventListener('pointerdown',event=>{
       if(toolbar.classList.contains('pulpit-editor-toolbar')){
         captureSelectionBeforeMenu();
         event.preventDefault();
       }
     });
     trigger.addEventListener('click',event=>{
       event.preventDefault();
       event.stopPropagation();
       const same=activeGroup===group;
       restoreActive();
       if(same)return;
       activeGroup=group;
       drawer.setAttribute('aria-label',label);
       [...group.children].forEach(child=>{if(child!==trigger)drawer.append(child)});
       group.classList.add('is-cat-open');
       trigger.setAttribute('aria-expanded','true');
       drawer.hidden=false;
     });
     group.prepend(trigger);
   });
   drawer.addEventListener('click',event=>{
     const btn=event.target.closest('button');
     if(!btn)return;
     setTimeout(()=>restoreActive(),50);
   });
   document.addEventListener('pointerdown',event=>{
     if(activeGroup&&!toolbar.contains(event.target))restoreActive();
   });
   document.addEventListener('keydown',event=>{
     if(event.key==='Escape'&&activeGroup)restoreActive();
   });
   window.addEventListener('resize',()=>{
     if(!isPhoneViewport()&&activeGroup)restoreActive();
   });
 }
 document.querySelectorAll('.scripture-quick-tools.pulpit-editor-toolbar').forEach(tb=>initMobileToolbarCategories(tb,['Texto','Cor','Editar','Notas'],'above'));
 initMobileToolbarCategories(document.querySelector('.diagram-command-strip'),['Ação','Inserir','Editar','Ver','Animar'],'below');
 window._focusPomodoro = initFocusPomodoro({
   getActiveSermon: () => {
     if (!activeSermonId) return null;
     const rec = sermonLibrary.find(item => item.id === activeSermonId);
     const title = (rec?.title || sermonData?.sermonTitle || 'Sermão sem título').trim();
     return { id: activeSermonId, title };
   },
   getActiveTab: () => {
     const focused = dockPanes.find(item => item.element?.classList.contains('dock-pane-focused')) || dockPanes[0];
     if (!focused) return null;
     if (focused.view === 'bible' || focused.view === 'bible-copy' || focused.view === 'passage') {
       return { id: 'bible', label: 'Bíblia' };
     }
     if (focused.view === 'diagram') return { id: 'diagram', label: 'Diagrama' };
     if (focused.view === 'comparison') return { id: 'comparison', label: 'Comparar versões' };
     if (focused.view === 'xref') return { id: 'xref', label: 'Referências' };
     if (focused.view === 'original') return { id: 'original', label: 'Original' };
     if (focused.view === 'stage') {
       const st = focused.stage || currentStage || 'flow';
       const label = st === 'flow' ? 'Fluxo'
         : st === 'pulpito' ? 'Púlpito'
         : st === 'esboco' ? 'Esboço'
         : st === 'sermon-properties' ? 'Propriedades'
         : (sermonStageMeta[st]?.navLabel || sermonStageMeta[st]?.title || st);
       return { id: st, label };
     }
     return null;
   },
   canDisplay: () => {
     const cls = document.body.classList;
     if (cls.contains('auth-required') || cls.contains('auth-pending')) return false;
     const libScreen = document.querySelector('#sermon-library-screen');
     if (libScreen && !libScreen.hidden) return false;
     if (cls.contains('sermon-library-open') || cls.contains('notebook-library-open') || cls.contains('bible-search-library-open')) return false;
     if (cls.contains('standalone-bible-mode') || cls.contains('reader-view')) return true;
     if (cls.contains('sermon-editor-mode') && Boolean(activeSermonId)) return true;
     return Boolean(document.querySelector('#workflow-layout .stage-bible-pane, .independent-reader-pane'));
   },
   canPersist: () => !isAppOfflineReadOnly(),
   confirmHide: onConfirm => {
     openAppConfirmDialog({
       title: 'Ocultar ícone do modo foco?',
       message: 'O ícone do modo foco deixará de aparecer nas telas de estudo. Ele só voltará a aparecer se você reativar a opção em Configurações.',
       confirmLabel: 'Ocultar ícone',
       onConfirm,
     });
   },
   onStudyLogChange: () => {
     refreshOpenSermonStudyLogs();
   },
   notify: message => {
     if (typeof report === 'function') report(message);
   },
 });
 if (document.body && typeof MutationObserver !== 'undefined') {
   const focusBodyObserver = new MutationObserver(() => {
     window._focusPomodoro?.syncVisibility?.();
   });
   focusBodyObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
 }

 // Global typing shortcut: typing "-" then ">" anywhere editable inserts "→"
 {
   const SKIP_ARROW_INPUT_TYPES = new Set([
     'password', 'email', 'url', 'number', 'date', 'time', 'datetime-local',
     'month', 'week', 'color', 'range', 'file', 'hidden', 'checkbox', 'radio',
   ]);
   let replacingArrow = false;
   const canReplaceArrowTarget = el => {
     if (!(el instanceof HTMLElement)) return false;
     if (el.closest('[data-no-arrow-replace], code, pre')) return false;
     if (el instanceof HTMLInputElement) {
       const type = (el.type || 'text').toLowerCase();
       return !el.readOnly && !el.disabled && !SKIP_ARROW_INPUT_TYPES.has(type);
     }
     if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
     return el.isContentEditable;
   };
   const replaceArrowInEditable = (el, mode) => {
     if (replacingArrow || !canReplaceArrowTarget(el)) return false;
     if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
       const start = el.selectionStart, end = el.selectionEnd;
       if (start == null || end == null || start !== end) return false;
       if (mode === 'before') {
         if (start < 1 || el.value[start - 1] !== '-') return false;
         replacingArrow = true;
         try {
           el.setRangeText('→', start - 1, start, 'end');
           el.dispatchEvent(new Event('input', { bubbles: true }));
         } finally {
           replacingArrow = false;
         }
         return true;
       }
       if (start < 2 || el.value.slice(start - 2, start) !== '->') return false;
       replacingArrow = true;
       try {
         el.setRangeText('→', start - 2, start, 'end');
         el.dispatchEvent(new Event('input', { bubbles: true }));
       } finally {
         replacingArrow = false;
       }
       return true;
     }
     const sel = window.getSelection();
     if (!sel || !sel.isCollapsed || !sel.rangeCount) return false;
     const range = sel.getRangeAt(0);
     const node = range.startContainer, offset = range.startOffset;
     if (node.nodeType !== Node.TEXT_NODE) return false;
     const text = node.nodeValue || '';
     const matched = mode === 'before'
       ? (offset >= 1 && text[offset - 1] === '-')
       : (offset >= 2 && text.slice(offset - 2, offset) === '->');
     if (!matched) return false;
     const removeLen = mode === 'before' ? 1 : 2;
     replacingArrow = true;
     try {
       const replaceRange = document.createRange();
       replaceRange.setStart(node, offset - removeLen);
       replaceRange.setEnd(node, offset);
       sel.removeAllRanges();
       sel.addRange(replaceRange);
       if (!document.execCommand?.('insertText', false, '→')) {
         replaceRange.deleteContents();
         const arrowNode = document.createTextNode('→');
         replaceRange.insertNode(arrowNode);
         const after = document.createRange();
         after.setStartAfter(arrowNode);
         after.collapse(true);
         sel.removeAllRanges();
         sel.addRange(after);
         el.dispatchEvent(new Event('input', { bubbles: true }));
       }
     } finally {
       replacingArrow = false;
     }
     return true;
   };
   document.addEventListener('beforeinput', event => {
     if (event.isComposing || event.inputType !== 'insertText' || event.data !== '>') return;
     if (replaceArrowInEditable(event.target, 'before')) event.preventDefault();
   }, true);
   document.addEventListener('input', event => {
     if (replacingArrow || event.isComposing) return;
     if (event.inputType && event.inputType.startsWith('delete')) return;
     if (event.data !== null && event.data !== '>' && !String(event.data || '').endsWith('>')) return;
     replaceArrowInEditable(event.target, 'after');
   }, true);
 }
