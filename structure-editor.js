const relations = [
  ['relatedQuestions', 'Relaciona perguntas', 'Mostra perguntas relacionadas como contexto e referência.'],
];
const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const searchKey = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR');

function fieldEntries(draft) {
  const entries = [];
  for (const stage of draft.stages) {
    for (const group of stage.groups) {
      for (const field of group.fields) entries.push({stage,group,field});
      const bank = group.genreQuestions || draft.genreQuestions?.[group.genreBlock] || {};
      for (const [genre, fields] of Object.entries(bank)) {
        for (const field of fields) entries.push({stage,group,field,genre});
      }
    }
  }
  return entries;
}

export function validateSermonStructure(draft) {
  if (draft?.schemaVersion !== 2 || !Array.isArray(draft.stages) || !draft.stages.length) {
    throw Error('A estrutura precisa ter pelo menos uma etapa.');
  }
  for (const stage of draft.stages) {
    if (!stage.id || !stage.title?.trim() || !Array.isArray(stage.groups)) throw Error('Preencha o nome de cada etapa.');
    for (const group of stage.groups) {
      if (!group.id || !Array.isArray(group.fields)) throw Error('Preencha o identificador de cada seção.');
    }
  }
  const entries = fieldEntries(draft);
  for (const {field} of entries) {
    field.relatedQuestions = [...new Set([...(field.relatedQuestions || []), ...(field.dependsOn || []), ...(field.refs || [])])];
    delete field.dependsOn;
    delete field.refs;
  }
  const ids = new Set();
  for (const {field,group,genre} of entries) {
    if (!field.id?.trim() || !field.label?.trim()) {
      const where = genre ? `${group.title} · ${draft.genres?.[genre] || genre}` : group.title;
      throw Error(`Preencha a pergunta e seu identificador em “${where}”.`);
    }
    if (ids.has(field.id)) throw Error('Identificador de campo repetido: '+field.id);
    ids.add(field.id);
  }
  for (const {field} of entries) {
    for (const id of (field.relatedQuestions || [])) {
      if (id.includes('*') || id.includes('{n}')) continue; // Compatibilidade com perfis e modelos já salvos.
      if (!ids.has(id)) throw Error('Vínculo sem pergunta correspondente: '+id);
    }
  }
}

function catalogFor(draft, field, group) {
  return fieldEntries(draft).flatMap(entry => {
    const {stage, group:section, field:source, genre} = entry;
    if (source === field) return [];
    const location = [stage.title,section.title,genre && (draft.genres?.[genre] || genre)].filter(Boolean).join(' › ');
    const base = {stage:stage.id, location};
    if (!source.id.includes('{n}')) return [{...base,id:source.id,label:source.label || source.id}];
    const label = (source.label || source.id).replaceAll('{n}','n');
    const all = {...base,id:source.id.replaceAll('{n}','*'),label:label+' — todos os itens'};
    return group.repeat ? [{...base,id:source.id,label:label+' — mesmo número'}, all] : [all];
  });
}

function mountRelations(card, draft, field, group) {
  field.relatedQuestions = [...new Set([...(field.relatedQuestions || []), ...(field.dependsOn || []), ...(field.refs || [])])];
  delete field.dependsOn;
  delete field.refs;
  const details = card.querySelector('.structure-relations');
  const linkedIds = source => [...new Set([...(source.relatedQuestions || []), ...(source.dependsOn || []), ...(source.refs || [])])];
  const pointsTo = (source,targetId) => linkedIds(source).some(id => id === targetId
    || (id.includes('*') && targetId.includes('{n}') && id.replaceAll('*','{n}') === targetId));
  const updateCount = () => {
    const count = new Set([...linkedIds(field),...fieldEntries(draft).filter(entry=>entry.field!==field&&pointsTo(entry.field,field.id)).map(entry=>entry.field.id)]).size;
    details.querySelector('summary span').textContent = count;
  };
  for (const [key,title,description] of relations) {
    const control = document.createElement('section');
    control.className = 'structure-relation';
    control.innerHTML = `<h4>${title}</h4><p>${description}</p><ul class="structure-link-chips"></ul>
      <button type="button" class="structure-link-toggle" aria-expanded="false" aria-label="Adicionar vínculo: ${title}">＋ Adicionar vínculo</button>
      <div class="structure-link-picker" hidden>
        <label>Buscar pergunta<input type="search" placeholder="Pergunta, seção ou gênero"></label>
        <label>Etapa<select><option value="">Todas as etapas</option>${draft.stages.map(stage =>
          `<option value="${esc(stage.id)}">${esc(stage.title)}</option>`).join('')}</select></label>
        <div class="structure-link-results"></div>
      </div>`;
    details.querySelector('.structure-relation-grid').append(control);
    const chips = control.querySelector('ul');
    const picker = control.querySelector('.structure-link-picker');
    const toggle = control.querySelector('.structure-link-toggle');
    const search = picker.querySelector('input');
    const stageFilter = picker.querySelector('select');
    const results = picker.querySelector('.structure-link-results');
    const choices = () => catalogFor(draft,field,group);
    const selected = () => [...new Set([
      ...linkedIds(field),
      ...fieldEntries(draft).filter(entry=>entry.field!==field&&pointsTo(entry.field,field.id)).map(entry=>entry.field.id),
    ])];
    const setLink = (id,checked) => {
      field.relatedQuestions = linkedIds(field).filter(value=>value!==id);
      const target = fieldEntries(draft).find(entry=>entry.field!==field&&(entry.field.id===id||id.includes('*')&&entry.field.id.includes('{n}')&&id.replaceAll('*','{n}')===entry.field.id))?.field;
      if (target) target.relatedQuestions = linkedIds(target).filter(value=>value!==field.id);
      if (checked) {
        field.relatedQuestions = [...new Set([...field.relatedQuestions,id])];
        if (target) target.relatedQuestions = [...new Set([...target.relatedQuestions,field.id])];
      }
      updateCount();
      renderChips();
    };
    function renderChips() {
      chips.replaceChildren();
      if (!selected().length) {
        const empty = document.createElement('li');
        empty.textContent = 'Nenhum vínculo';
        chips.append(empty);
        return;
      }
      const catalog = choices();
      for (const id of selected()) {
        const label = catalog.find(item=>item.id===id)?.label || id;
        const chip = document.createElement('li');
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '×';
        remove.setAttribute('aria-label', 'Remover vínculo: '+label);
        remove.onclick = () => {
          setLink(id,false);
          if (!picker.hidden) renderResults();
          toggle.focus({preventScroll:true});
        };
        chip.append(label,remove);
        chips.append(chip);
      }
    }
    function renderResults() {
      const terms = searchKey(search.value).trim().split(/\s+/).filter(Boolean);
      const matches = choices().filter(item => {
        if (stageFilter.value && item.stage !== stageFilter.value) return false;
        const haystack = searchKey(`${item.label} ${item.location} ${item.id}`);
        return terms.every(term=>haystack.includes(term));
      });
      results.innerHTML = matches.length ? matches.map(item => `<label class="structure-link-result">
        <input type="checkbox" value="${esc(item.id)}" ${selected().includes(item.id)?'checked':''}>
        <span><strong>${esc(item.label)}</strong><small>${esc(item.location)}</small></span>
      </label>`).join('') : '<p class="structure-empty-note">Nenhuma pergunta encontrada.</p>';
    }
    function setPicker(open) {
      picker.hidden = !open;
      toggle.setAttribute('aria-expanded',String(open));
      toggle.textContent = open ? 'Concluir seleção' : '+ Adicionar pergunta';
      if (open) {
        renderResults();
        search.focus({preventScroll:true});
      } else toggle.focus({preventScroll:true});
    }
    toggle.onclick = () => setPicker(picker.hidden);
    picker.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setPicker(false);
    });
    search.oninput = renderResults;
    stageFilter.onchange = renderResults;
    results.onchange = event => setLink(event.target.value,event.target.checked);
    renderChips();
  }
  updateCount();
}

function rewriteLinks(draft, replaced, replacement) {
  const wildcard = replaced.replaceAll('{n}','*');
  for (const {field} of fieldEntries(draft)) {
    for (const key of ['relatedQuestions','dependsOn','refs']) {
      if (!Array.isArray(field[key])) continue;
      field[key] = [...new Set(field[key].flatMap(id => {
        if (id === replaced) return replacement ? [replacement] : [];
        if (id === wildcard) return replacement ? [replacement.replaceAll('{n}','*')] : [];
        return [id];
      }))];
    }
  }
}

function move(items,index,step) {
  const target = index + step;
  if (target < 0 || target >= items.length) return index;
  [items[index],items[target]] = [items[target],items[index]];
  return target;
}

function bindStructureDisclosure(container) {
  const button = container.querySelector('[data-structure-disclosure]');
  const panel = container.querySelector('[data-structure-details]');
  button.onclick = () => {
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
  };
}

function fieldCard(draft,group,fields,index,genre,rerender) {
  const field = fields[index];
  const card = document.createElement('article');
  card.className = 'structure-field-card';
  card.dataset.fieldId = field.id;
  const options = field.options || [];
  let idManuallyEdited = false;
  const uniqueFieldId = (label) => {
    const base = (label || '')
      .normalize('NFD')
      .replace(/\p{M}/gu,'')
      .toLocaleLowerCase('pt-BR')
      .replace(/[^a-z0-9]+/g,'-')
      .replace(/^-|-$/g,'')
      || (genre ? 'nova-pergunta' : 'novo-item');
    let candidate = base;
    let suffix = 2;
    while (fieldEntries(draft).some(entry => entry.field !== field && entry.field.id === candidate)) {
      candidate = `${base}-${suffix++}`;
    }
    return candidate;
  };
  card.innerHTML = `
    <header class="structure-editor-row">
      <button type="button" data-structure-disclosure aria-expanded="false" aria-label="Detalhes da pergunta" title="Detalhes da pergunta"></button>
      <textarea rows="1" wrap="off" data-prop="label" aria-label="Pergunta ou rótulo">${esc(field.label)}</textarea>
      <details class="structure-context-menu"><summary aria-label="Ações do item" title="Ações do item">⋯</summary><div>
      <button type="button" data-up aria-label="Mover pergunta para cima" ${index===0?'disabled':''}>↑</button>
      <button type="button" data-down aria-label="Mover pergunta para baixo" ${index===fields.length-1?'disabled':''}>↓</button>
      <button type="button" data-delete class="structure-danger">Excluir</button>
      </div></details></header>
    <div class="structure-field-grid" data-structure-details hidden>
      ${genre ? '' : `<label>Identificador<input data-prop="id" value="${esc(field.id)}"></label>`}
      <label>Tipo<select data-prop="type">
        ${[['text','Texto'],['checkbox','Caixa de seleção'],['select','Lista de opções'],...(!genre?[['genre','Gênero literário']]:[])].map(([key,name]) =>
          `<option value="${key}" ${(field.type || 'text')===key?'selected':''}>${name}</option>`).join('')}
      </select></label>
      <label class="structure-wide">Orientação<textarea rows="2" data-prop="hint">${esc(field.hint)}</textarea></label>
      <details class="structure-relations"><summary>Perguntas relacionadas <span></span></summary><div class="structure-relation-grid"></div></details>
      ${field.dynamicOptions ? '' : `<details class="structure-options" ${field.type==='select'?'open':''}><summary>Opções de resposta</summary>
        <label>Uma opção por linha<textarea rows="3" data-options>${esc(options.map(option => typeof option==='string'?option:option.label??option.value).join('\n'))}</textarea></label>
      </details>`}
    </div>`;
  card.querySelector('[data-up]').onclick = () => { move(fields,index,-1); rerender(); };
  card.querySelector('[data-down]').onclick = () => { move(fields,index,1); rerender(); };
  card.querySelector('[data-delete]').onclick = () => {
    fields.splice(index,1);
    rewriteLinks(draft,field.id,null);
    rerender();
  };
  for (const input of card.querySelectorAll('[data-prop]')) {
    const prop = input.dataset.prop;
    if (prop === 'id') {
      input.onchange = () => {
        const id = input.value.trim();
        if (!id || fieldEntries(draft).some(entry=>entry.field!==field && entry.field.id===id)) {
          input.value = field.id;
          return;
        }
        if (id!==field.id) rewriteLinks(draft,field.id,id);
        field.id = id;
        idManuallyEdited = true;
        card.dataset.fieldId = id;
        rerender();
      };
    } else input.oninput = () => {
      field[prop] = input.value;
      if (prop === 'label' && !idManuallyEdited) {
        const nextId = uniqueFieldId(input.value);
        if (nextId !== field.id) {
          rewriteLinks(draft,field.id,nextId);
          field.id = nextId;
          card.dataset.fieldId = nextId;
          const idInput = card.querySelector('[data-prop="id"]');
          if (idInput) idInput.value = nextId;
        }
      }
      if (prop === 'type' && input.value === 'select') {
        const optionsPanel = card.querySelector('.structure-options');
        if (optionsPanel) optionsPanel.open = true;
      }
    };
  }
  const optionInput = card.querySelector('[data-options]');
  if (optionInput) {
    const byLabel = new Map(options.filter(option=>typeof option==='object').map(option=>[option.label ?? option.value,option]));
    optionInput.oninput = () => {
      field.options = optionInput.value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(label=>byLabel.get(label) || label);
    };
  }
  bindStructureDisclosure(card);
  mountRelations(card,draft,field,group);
  return card;
}

function renderStructureFields(host, draft, group, selection, rerender) {
  const bank = group.genreQuestions || draft.genreQuestions?.[group.genreBlock] || {};
  const genres = group.genreBlock ? {...draft.genres,...Object.fromEntries(Object.keys(bank).filter(key=>!draft.genres?.[key]).map(key=>[key,key]))} : {};
  if (!Object.hasOwn(genres,selection.genre)) selection.genre = Object.keys(genres)[0];

  function appendList(fields,genre) {
    if (!fields.length) {
      const empty = document.createElement('p');
      empty.className = 'structure-empty-note';
      empty.textContent = genre ? 'Ainda não há perguntas para este gênero.' : 'Esta seção ainda não tem itens.';
      host.append(empty);
    }
    fields.forEach((_,index)=>host.append(fieldCard(draft,group,fields,index,genre,rerender)));
  }
  function addField(genre) {
    draft.genreQuestions ||= {};
    const fields = genre ? (((group.genreQuestions ||= {})[genre] ||= [])) : group.fields;
    const label = genre ? 'Nova pergunta' : 'Novo item';
    const prefix = genre ? 'nova-pergunta' : 'novo-item';
    const used = new Set(fieldEntries(draft).map(entry => entry.field.id));
    let id = prefix;
    let suffix = 2;
    while (used.has(id)) id = `${prefix}-${suffix++}`;
    fields.push({id,type:'text',label});
    rerender();
    const input = host.ownerDocument.querySelector(`[data-field-id="${CSS.escape(id)}"] [data-prop="label"]`);
    input?.focus();
    input?.select();
  }

  if (selection.genre) {
    const toolbar = document.createElement('div');
    toolbar.className = 'structure-genre-toolbar';
    toolbar.innerHTML = `<label>G&ecirc;nero liter&aacute;rio<select>${Object.entries(genres).map(([key,label]) =>
      `<option value="${esc(key)}" ${selection.genre===key?'selected':''}>${esc(label)} (${bank[key]?.length || 0})</option>`).join('')}</select></label>
      <button class="primary" type="button" data-add-genre>+ G&ecirc;nero</button><button class="primary" type="button" data-add-genre-question>+ Nova pergunta</button>`;
    toolbar.querySelector('select').onchange = event => { selection.genre = event.target.value; rerender(); host.ownerDocument.querySelector('.structure-genre-toolbar select')?.focus(); };
    toolbar.querySelector('[data-add-genre-question]').onclick = () => addField(selection.genre);
    toolbar.querySelector('[data-add-genre]').onclick = () => {
      const label=prompt('Nome do novo gênero literário');
      if(label===null||!label.trim())return;
      const clean=label.trim(),existing=Object.entries(draft.genres||{}).find(([,value])=>searchKey(value)===searchKey(clean));
      let key=existing?.[0];
      if(!key){const base=clean.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'genero';key=base;let suffix=2;while(Object.hasOwn(draft.genres||{},key))key=base+'-'+suffix++;draft.genres||={};draft.genres[key]=clean}
      group.genreQuestions||={};group.genreQuestions[key]||=[];selection.genre=key;rerender();host.ownerDocument.querySelector('.structure-genre-toolbar select')?.focus();
    };
    host.append(toolbar);
    appendList(bank[selection.genre] || [],selection.genre);
  }
  if (!selection.genre || group.fields.length) {
    const heading = document.createElement('header');
    heading.className = 'structure-fields-heading';
    heading.innerHTML = '<h3>Itens da seção</h3><button type="button" class="primary">＋ Novo item</button>';
    heading.querySelector('button').onclick = () => addField(null);
    host.append(heading);
    appendList(group.fields,null);
  }
}

function removeStructureSectionLinks(draft, groups) {
  for (const group of groups) {
    const bank = group.genreQuestions || draft.genreQuestions?.[group.genreBlock] || {};
    for (const field of [...group.fields,...Object.values(bank).flat()]) rewriteLinks(draft,field.id,null);
  }
}

export function renderStructureLayout(host, draft, selection, rerender, profileToolbar) {
  if (!draft.stages.length) {
    host.innerHTML = `${profileToolbar}<section class="structure-empty-state"><h3>Estrutura vazia</h3><p>Adicione a primeira etapa para começar a montar este perfil.</p><button type="button" class="primary" data-create-first-stage>+ Nova etapa</button></section>`;
    host.querySelector('[data-create-first-stage]').onclick = () => {
      draft.parts ||= [];
      draft.stages.push({id:'nova-etapa-1',title:'Nova etapa',navLabel:'Nova etapa',intro:'',groups:[]});
      selection.stage=0;selection.group=0;rerender();
    };
    return;
  }
  const stage = draft.stages[selection.stage];
  const group = stage.groups[selection.group];
  const buttons = (scope,index,count) => `
    <button type="button" data-action="up-${scope}" aria-label="Mover ${scope} para cima" ${index===0?'disabled':''}>↑</button>
    <button type="button" data-action="down-${scope}" aria-label="Mover ${scope} para baixo" ${index>=count-1?'disabled':''}>↓</button>
    <button type="button" data-action="delete-${scope}" class="structure-danger" ${scope==='etapa'&&count<=1?'disabled':''}>Excluir ${scope}</button>`;
  host.innerHTML = `${profileToolbar}
    <div class="structure-toolbar">
      <label>Etapa<select id="structure-stage-select">${draft.stages.map((item,index)=>
        `<option value="${index}" ${index===selection.stage?'selected':''}>${esc(item.navLabel||item.title)}</option>`).join('')}</select></label>
      <button type="button" data-action="add-stage" class="structure-icon-action" aria-label="Nova etapa" title="Nova etapa">＋</button>
      <button type="button" class="structure-icon-action" data-stage-details-toggle aria-expanded="false" aria-controls="structure-stage-details" aria-label="Detalhes da etapa" title="Detalhes da etapa"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m3 4.5 3 3 3-3" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <details class="structure-context-menu"><summary aria-label="Ações da etapa" title="Ações da etapa">⋯</summary><div>${buttons('etapa',selection.stage,draft.stages.length)}</div></details>
    </div>
    <section id="structure-stage-details" class="structure-meta-grid" hidden>
      <label>Nome da etapa<input data-stage-prop="title" value="${esc(stage.title)}"></label>
      <label>Nome curto na navegação<input data-stage-prop="navLabel" value="${esc(stage.navLabel)}"></label>
      <label>Esta etapa se refere a<select data-stage-prop="passageTabMode"><option value="none" ${!stage.passageTabMode||stage.passageTabMode==='none'?'selected':''}>Indiferente</option><option value="books" ${stage.passageTabMode==='books'?'selected':''}>Livro</option><option value="passages" ${stage.passageTabMode==='passages'?'selected':''}>Passagem</option></select></label>
      <label class="structure-wide">Orientação<textarea rows="2" data-stage-prop="intro">${esc(stage.intro)}</textarea></label>
    </section>
    <div class="structure-workspace">
      <nav class="structure-groups" aria-label="Seções da etapa">
        <div class="structure-subheading"><strong>Seções</strong><button type="button" data-action="add-group" aria-label="Nova seção">＋</button></div>
        ${stage.groups.map((item,index)=>{
          const count = item.fields.length + Object.values(item.genreQuestions || draft.genreQuestions?.[item.genreBlock] || {}).flat().length;
          return `<button type="button" class="structure-group-option ${index===selection.group?'active':''}" data-group-index="${index}">
            <span>${esc(item.title||item.id)}</span><small>${count} ${count===1?'item':'itens'}</small></button>`;
        }).join('')}
      </nav>
      <section class="structure-group-editor">${group ? `
        <div class="structure-section-settings">
          <div class="structure-editor-row">
            <button type="button" data-structure-disclosure aria-expanded="false" aria-label="Detalhes da seção" title="Detalhes da seção"></button>
            <input data-group-prop="title" aria-label="Nome da seção" value="${esc(group.title)}">
            <details class="structure-context-menu"><summary aria-label="Ações da seção" title="Ações da seção">⋯</summary><div>${buttons('seção',selection.group,stage.groups.length)}</div></details>
          </div>
          <div class="structure-meta-grid" data-structure-details hidden>
            <label>Identificador<input data-group-prop="id" value="${esc(group.id)}"></label>
            <label class="structure-wide structure-repeat-setting"><input type="checkbox" data-group-genre-related ${group.genreBlock?'checked':''}> Perguntas relacionadas ao g&ecirc;nero liter&aacute;rio</label>
            ${stage.passageTabMode&&stage.passageTabMode!=='none'?`<p class="structure-empty-note structure-wide">A etapa já define a referência por ${stage.passageTabMode==='books'?'livro':'passagem'}. Desative essa opção na etapa para configurar seções separadamente.</p>`:`<label>Esta seção se refere a<select data-group-prop="passageTabMode"><option value="none" ${!group.passageTabMode||group.passageTabMode==='none'?'selected':''}>Indiferente</option><option value="books" ${group.passageTabMode==='books'?'selected':''}>Livro</option><option value="passages" ${group.passageTabMode==='passages'?'selected':''}>Passagem</option></select></label>`}
            <label class="structure-wide">Descrição<textarea rows="2" data-group-prop="hint">${esc(group.hint)}</textarea></label>
            <label class="structure-wide structure-repeat-setting"><input type="checkbox" data-repeat-add-button ${group.repeat?.key&&group.repeat.showAddButton!==false?'checked':''} ${group.repeat?.sameAs&&!group.repeat?.key?'disabled':''}> Exibir botão Adicionar nesta seção</label>
            <label class="structure-wide" data-repeat-item-label-wrap ${group.repeat?.key?'':'hidden'}>Nome da unidade que se repete<input data-repeat-item-label value="${esc(group.repeat?.itemLabel??(group.id==='aplicacoes'?'Aplicação':group.id==='oracaoPonto'?'Oração':group.id==='pontos'?'Ponto':''))}" placeholder="Ex.: Ponto, Aplicação"></label>
            ${group.repeat?.sameAs&&!group.repeat?.key?'<p class="structure-empty-note">Esta seção segue a repetição de outra seção.</p>':''}
          </div>
        </div>
        <div id="structure-field-container" class="structure-field-list"></div>` :
        '<p class="structure-empty-note">Adicione uma seção para começar.</p>'}
      </section>
    </div>`;

  const profileActions = host.querySelector('.structure-profile-actions');
  if (profileActions) {
    const menu = document.createElement('details');
    menu.className = 'structure-context-menu structure-profile-menu';
    menu.innerHTML = '<summary aria-label="Ações do perfil" title="Ações do perfil">⋯</summary><div></div>';
    menu.querySelector('div').append(...profileActions.children);
    profileActions.replaceWith(menu);
  }

  const selectStage = (index) => { selection.stage=index; selection.group=0; selection.genre=undefined; };
  host.querySelector('#structure-stage-select').onchange = event => {
    selectStage(Number(event.target.value));
    rerender();
    host.querySelector('#structure-stage-select').focus();
  };
  const stageDetailsToggle = host.querySelector('[data-stage-details-toggle]');
  stageDetailsToggle.onclick = () => {
    const details = host.querySelector('#structure-stage-details');
    details.hidden = !details.hidden;
    stageDetailsToggle.setAttribute('aria-expanded', String(!details.hidden));
  };
  for (const button of host.querySelectorAll('[data-group-index]')) button.onclick = () => {
    selection.group = Number(button.dataset.groupIndex);
    selection.genre = undefined;
    rerender();
  };
  for (const input of host.querySelectorAll('[data-stage-prop]')) input.oninput = () => {
    const prop = input.dataset.stageProp, previousTitle = stage.title;
    stage[prop] = input.value;
    if (prop === 'title' && (!stage.navLabel || stage.navLabel === previousTitle)) {
      stage.navLabel = input.value;
      const navInput = host.querySelector('[data-stage-prop="navLabel"]');
      if (navInput) navInput.value = input.value;
    }
  };
  const stagePassageMode=host.querySelector('[data-stage-prop="passageTabMode"]');
  if(stagePassageMode)stagePassageMode.onchange=()=>{stage.passageTabMode=stagePassageMode.value;if(stage.passageTabMode!=='none')for(const section of stage.groups)section.passageTabMode='none';rerender()};
  if (group) bindStructureDisclosure(host.querySelector('.structure-section-settings'));
  const genreRelated=host.querySelector('[data-group-genre-related]');
  if(genreRelated)genreRelated.onchange=()=>{if(genreRelated.checked){group.genreBlock||=Object.keys(draft.genreQuestions||{})[0]||'passagem';group.genreQuestions||={}}else group.genreBlock='';selection.genre=undefined;rerender()};
  const repeatButton=host.querySelector('[data-repeat-add-button]');
  const repeatItemLabelWrap=host.querySelector('[data-repeat-item-label-wrap]');
  const repeatItemLabelInput=host.querySelector('[data-repeat-item-label]');
  if(repeatItemLabelInput)repeatItemLabelInput.oninput=()=>{if(group.repeat)group.repeat.itemLabel=repeatItemLabelInput.value};
  if(repeatButton)repeatButton.onchange=()=>{
    if(repeatButton.checked){
      if(!group.repeat)group.repeat={key:group.id||'item',min:1,max:12,default:1,as:'n',showAddButton:true};
      else{group.repeat.key||=group.id||'item';group.repeat.min??=1;group.repeat.max??=12;group.repeat.default??=1;group.repeat.as||='n';group.repeat.showAddButton=true;}
    }else if(group.repeat){
      group.repeat.showAddButton=false;
    }
    if(repeatItemLabelWrap){
      repeatItemLabelWrap.hidden=!group.repeat?.key;
      if(repeatButton.checked&&!group.repeat?.itemLabel)repeatItemLabelInput?.focus();
    }
  };
  for (const input of host.querySelectorAll('[data-group-prop]')) input.oninput = () => {
    group[input.dataset.groupProp]=input.value;
    if (input.dataset.groupProp==='title') {
      host.querySelector(`[data-group-index="${selection.group}"] > span`).textContent = input.value || group.id;
    }
  };
  for (const input of host.querySelectorAll('select[data-group-prop]')) input.onchange=()=>{group[input.dataset.groupProp]=input.value;if(input.dataset.groupProp==='genreBlock'){selection.genre=undefined;rerender()}};
  const actions = {
    'add-stage': () => {
      const used = new Set(draft.stages.map(item=>item.id));
      let n=1;
      while (used.has('nova-etapa-'+n)) n++;
      draft.stages.push({id:'nova-etapa-'+n,title:'Nova etapa',navLabel:'Nova etapa',intro:'',groups:[]});
      selectStage(draft.stages.length-1);
    },
    'delete-etapa': () => {
      if (draft.stages.length <= 1) return;
      removeStructureSectionLinks(draft,stage.groups);
      draft.stages.splice(selection.stage,1);
      for (const part of draft.parts || []) part.stages=(part.stages || []).filter(id=>id!==stage.id);
      selectStage(Math.max(0,selection.stage-1));
    },
    'up-etapa': () => { selection.stage=move(draft.stages,selection.stage,-1); },
    'down-etapa': () => { selection.stage=move(draft.stages,selection.stage,1); },
    'add-group': () => {
      const used = new Set(stage.groups.map(item=>item.id));
      let n=1;
      while (used.has('nova-secao-'+n)) n++;
      stage.groups.push({id:'nova-secao-'+n,title:'Nova seção',fields:[]});
      selection.group=stage.groups.length-1;
      selection.genre=undefined;
    },
    'delete-seção': () => {
      removeStructureSectionLinks(draft,[group]);
      stage.groups.splice(selection.group,1);
      selection.group=Math.max(0,selection.group-1);
      selection.genre=undefined;
    },
    'up-seção': () => { selection.group=move(stage.groups,selection.group,-1); },
    'down-seção': () => { selection.group=move(stage.groups,selection.group,1); },
  };
  for (const button of host.querySelectorAll('[data-action]')) button.onclick = () => {
    actions[button.dataset.action]();
    rerender();
  };
  if (group) renderStructureFields(host.querySelector('#structure-field-container'),draft,group,selection,rerender);
}
