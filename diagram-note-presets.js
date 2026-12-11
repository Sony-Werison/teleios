export const defaultDiagramNotePresets = [
  {id:'note-central',name:'Ideia central',category:'Estudo',description:'Sintetize o argumento em uma frase.',template:'Ideia central:\n\nComo esta ideia se conecta ao contexto?',shape:'rounded',size:20,background:'#fff2bd',border:'#dfbd62',color:'#3a3020'},
  {id:'note-context',name:'Contexto hist\u00f3rico',category:'Exegese',description:'Registre cen\u00e1rio, destinat\u00e1rios e circunst\u00e2ncias.',template:'CONTEXTO\n\n\u00c9poca e lugar:\nDestinat\u00e1rios:\nSitua\u00e7\u00e3o:',shape:'square',size:16,background:'#e7f1fc',border:'#9dbad9',color:'#24384c'},
  {id:'note-observation',name:'Observa\u00e7\u00e3o do texto',category:'Exegese',description:'Anote uma repeti\u00e7\u00e3o, contraste ou palavra-chave.',template:'OBSERVA\u00c7\u00c3O\n\nO que o texto destaca?\nQue detalhe merece aten\u00e7\u00e3o?',shape:'borderless',size:16,background:'#f1f3f5',border:'#c5cbd2',color:'#303943'},
  {id:'note-question',name:'Pergunta para discuss\u00e3o',category:'Ensino',description:'Prepare uma pergunta aberta para o grupo.',template:'PERGUNTA\n\nO que este texto nos leva a perguntar?',shape:'rounded',size:20,background:'#eee7fa',border:'#b9a2da',color:'#38294d'},
  {id:'note-application',name:'Aplica\u00e7\u00e3o pr\u00e1tica',category:'Ensino',description:'Relacione a mensagem a uma resposta concreta.',template:'APLICA\u00c7\u00c3O\n\nO que devemos crer, mudar ou praticar?',shape:'rounded',size:20,background:'#e4f2e8',border:'#9bc6a6',color:'#23412d'},
  {id:'note-sermon',name:'Rascunho de serm\u00e3o',category:'Prega\u00e7\u00e3o',description:'Organize um ponto, sua explica\u00e7\u00e3o e transi\u00e7\u00e3o.',template:'PONTO\n\nExplica\u00e7\u00e3o:\nIlustra\u00e7\u00e3o:\nAplica\u00e7\u00e3o:\nTransi\u00e7\u00e3o:',shape:'square',size:16,background:'#ffead8',border:'#dda97c',color:'#4a3424'},
  {id:'note-crossref',name:'Conex\u00e3o b\u00edblica',category:'Refer\u00eancias',description:'Ligue esta ideia a outra passagem ou tema.',template:'CONEX\u00c3O\n\nPassagem relacionada:\nRela\u00e7\u00e3o com o texto:',shape:'borderless',size:16,background:'#e4eff0',border:'#8eb7bb',color:'#244044'}
];

export function normalizeDiagramNotePreset(preset) {
  return {
    ...preset,
    id:String(preset?.id||''),
    name:String(preset?.name||'Modelo de anota\u00e7\u00e3o'),
    category:String(preset?.category||'Outros'),
    description:String(preset?.description||''),
    template:String(preset?.template||''),
    shape:['square','rounded','borderless'].includes(preset?.shape)?preset.shape:'rounded',
    size:[16,20,24].includes(Number(preset?.size))?Number(preset.size):20,
    background:/^#[\da-f]{6}$/i.test(preset?.background||'')?preset.background:'#fff2bd',
    border:/^#[\da-f]{6}$/i.test(preset?.border||'')?preset.border:'#dfbd62',
    color:/^#[\da-f]{6}$/i.test(preset?.color||'')?preset.color:'#303943'
  };
}

export function renderDiagramNotePresetEditor(dialog, preset, onSave) {
  const current=normalizeDiagramNotePreset(preset||{});
  const categories=['Estudo','Exegese','Ensino','Prega\u00e7\u00e3o','Refer\u00eancias','Outros'];
  dialog.className='diagram-note-preset-editor';
  dialog.innerHTML='<form><header><div><span class="library-eyebrow">MODELOS DE ANOTA\u00c7\u00c3O</span><h2 data-note-model-title></h2></div><button type="button" data-model-close aria-label="Fechar">\u00d7</button></header><div class="note-model-editor-body"><label>Nome<input name="name" maxlength="80" required></label><label>Categoria<input name="category" list="note-model-categories" maxlength="40" required><datalist id="note-model-categories">'+categories.map(name=>'<option value="'+name+'">').join('')+'</datalist></label><label>Descri\u00e7\u00e3o<textarea name="description" rows="2" maxlength="240"></textarea></label><label>Texto-base<textarea name="template" rows="5" maxlength="3000"></textarea></label><div class="note-model-editor-grid"><label>Caixa<select name="shape"><option value="square">Retangular</option><option value="rounded">Arredondada</option><option value="borderless">Sem borda</option></select></label><label>Tamanho do texto<select name="size"><option value="16">Pequeno</option><option value="20">M\u00e9dio</option><option value="24">Grande</option></select></label><label>Fundo<input name="background" type="color"></label><label>Borda<input name="border" type="color"></label><label>Cor do texto<input name="color" type="color"></label></div></div><p data-note-model-status role="status"></p><footer><button type="button" class="quiet-button" data-model-cancel>Cancelar</button><button type="submit" class="primary">Salvar modelo</button></footer></form>';
  const form=dialog.querySelector('form');
  dialog.querySelector('[data-note-model-title]').textContent=preset?'Editar modelo':'Criar modelo de anota\u00e7\u00e3o';
  for(const button of form.querySelectorAll('[data-model-close],[data-model-cancel]'))button.onclick=()=>dialog.close();
  for(const [field,value] of Object.entries(current))if(form.elements[field])form.elements[field].value=value;
  form.onsubmit=event=>{event.preventDefault();const name=form.elements.name.value.trim();if(!name){form.elements.name.focus();return}onSave(normalizeDiagramNotePreset({...current,id:current.id||'note-'+Date.now().toString(36),name,category:form.elements.category.value.trim()||'Outros',description:form.elements.description.value.trim(),template:form.elements.template.value,shape:form.elements.shape.value,size:Number(form.elements.size.value),background:form.elements.background.value,border:form.elements.border.value,color:form.elements.color.value}));dialog.close()};
}
