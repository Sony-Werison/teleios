const backgroundStyles = {solid: 'Reto', rounded: 'Arredondado', realistic: 'Marca-texto'};
const borderStyles = {solid: 'Sólida', dashed: 'Tracejada', dotted: 'Pontilhada', double: 'Dupla'};
const borderPositions = {all: 'Todo o contorno', left: 'Apenas à esquerda', right: 'Apenas à direita', top: 'Apenas em cima', bottom: 'Apenas embaixo'};
const underlineStyles = {...borderStyles, wavy: 'Ondulada'};
const options = values => Object.entries(values).map(([value, label]) =>
  `<option value="${value}">${label}</option>`).join('');

function pairedControl(name, label, min, max, unit, resetValue) {
  const reset = resetValue === undefined ? '' :
    `<button type="button" class="quiet-button" data-reset="${name}" value="${resetValue}" title="Restaurar espessura padrão" aria-label="Restaurar espessura padrão">↺</button>`;
  return `<div class="preset-adjustment">
    <label for="preset-${name}">${label}</label>
    <div><input type="range" min="${min}" max="${max}" aria-label="${label}" data-pair="${name}">
    <input id="preset-${name}" name="${name}" type="number" min="${min}" max="${max}" required><span>${unit}</span>${reset}</div>
  </div>`;
}

function colorToggle(name, label) {
  return `<label class="preset-toggle"><input type="checkbox" name="${name}Enabled"> ${label}</label>`;
}

export function renderPresetEditor(dialog, onSave, onTransfer) {
  dialog.setAttribute('aria-labelledby', 'preset-editor-title');
  dialog.innerHTML = `<form method="dialog">
    <header><h2 id="preset-editor-title"></h2><button type="button" class="quiet-button" data-cancel aria-label="Fechar">×</button></header>
    <div class="preset-editor-body">
      <div class="preset-preview"><span>Prévia</span><p>Assim fica o <span data-preset-preview>texto realçado</span> na leitura.</p></div>
      <fieldset><legend>Identificação</legend>
        <div class="preset-editor-grid">
          <label>Nome<input name="name" required maxlength="80"></label>
          <label>Categoria<select name="category"></select></label>
          <label class="preset-editor-wide">Descrição<textarea name="description" rows="1" data-auto-grow></textarea></label>
        </div>
      </fieldset>
      <fieldset><legend>Fundo</legend>
        ${colorToggle('backgroundColor', 'Usar cor de fundo')}
        <div class="preset-editor-grid" data-enabled-by="backgroundColorEnabled">
          <label>Cor do fundo<input name="backgroundColor" type="color"></label>
          <label>Estilo do fundo<select name="bgStyle">${options(backgroundStyles)}</select></label>
          ${pairedControl('backgroundOpacity', 'Opacidade do fundo', 0, 100, '%')}
        </div>
      </fieldset>
      <fieldset><legend>Texto</legend>
        <div class="preset-editor-toggles">
          ${colorToggle('fontColor', 'Usar cor da fonte')}
          <label class="preset-toggle"><input name="bold" type="checkbox"> Negrito</label>
          <label class="preset-toggle"><input name="italic" type="checkbox"> Itálico</label>
          <label class="preset-toggle"><input name="underline" type="checkbox"> Sublinhado</label>
        </div>
        <div data-enabled-by="fontColorEnabled"><label>Cor da fonte<input name="fontColor" type="color"></label></div>
        <div class="preset-editor-grid" data-enabled-by="underline">
          <label>Estilo do sublinhado<select name="underlineStyle">${options(underlineStyles)}</select></label>
          <label>Cor do sublinhado<input name="underlineColor" type="color"></label>
        </div>
      </fieldset>
      <fieldset><legend>Borda</legend>
        <label class="preset-toggle"><input type="checkbox" name="borderEnabled"> Mostrar borda</label>
        <div class="preset-editor-grid" data-enabled-by="borderEnabled">
          <label>Estilo da borda<select name="borderStyle">${options(borderStyles)}</select></label>
          <label>Posição da borda<select name="borderPosition">${options(borderPositions)}</select></label>
          ${pairedControl('borderWidth', 'Espessura da borda', 1, 12, 'px', 2)}
          ${colorToggle('borderColor', 'Usar cor própria na borda')}
          <label data-enabled-by="borderColorEnabled">Cor da borda<input name="borderColor" type="color"></label>
          ${pairedControl('borderOpacity', 'Opacidade da borda', 0, 100, '%')}
        </div>
      </fieldset>
      <fieldset><legend>Automação</legend>
        <div class="preset-editor-grid">
          <label>Aplicação automática<select name="autoMode"><option value="manual">Somente manual</option><option value="keywords">Encontrar palavras-chave</option><option value="recurring">Encontrar palavras recorrentes</option></select></label>
          <label data-auto-mode="recurring">Ocorrências mínimas<input name="minOccurrences" type="number" min="2" max="50"></label>
          <label class="preset-editor-wide" data-auto-mode="keywords">Palavras-chave<textarea name="keywords" rows="2" placeholder="Separe por vírgulas ou linhas"></textarea></label>
        </div>
      </fieldset>
    </div>
    <footer><div class="preset-editor-transfer" data-preset-transfer hidden><label>Perfil de destino<select name="destinationProfile"></select></label><label data-new-profile-field hidden>Nome do novo perfil<input name="newProfileName" type="text" maxlength="60" placeholder="Ex.: Estudo indutivo"></label><button type="button" data-preset-duplicate>Duplicar</button><button type="button" data-preset-move>Mover</button></div><div class="preset-editor-save-actions"><button type="button" class="quiet-button" data-cancel>Cancelar</button><button type="submit" class="primary">Salvar preset</button></div></footer>
  </form>`;
  const form = dialog.querySelector('form');
  for (const button of form.querySelectorAll('[data-cancel]')) button.onclick = () => dialog.close();
  for (const button of form.querySelectorAll('[data-preset-duplicate],[data-preset-move]')) button.onclick = () => {
    const destinationProfileId = form.elements.destinationProfile.value;
    if (!destinationProfileId) return;
    if (destinationProfileId === '__new__' && !form.elements.newProfileName.value.trim()) return form.elements.newProfileName.focus();
    form.dataset.transferAction = button.hasAttribute('data-preset-move') ? 'move' : 'duplicate';
    form.dataset.transferDestination = destinationProfileId;
    form.dataset.newProfileName = form.elements.newProfileName.value.trim();
    form.requestSubmit();
  };
  form.elements.destinationProfile.onchange = () => {
    const creating = form.elements.destinationProfile.value === '__new__';
    form.querySelector('[data-new-profile-field]').hidden = !creating;
    form.elements.newProfileName.required = creating;
    if (creating) form.elements.newProfileName.focus();
  };
  const resetWidth = form.querySelector('[data-reset="borderWidth"]');
  resetWidth.onclick = () => {
    form.elements.borderWidth.value = resetWidth.value;
    refreshPresetEditor(form);
  };
  form.oninput = ({target}) => {
    if (target.dataset.pair) form.elements[target.dataset.pair].value = target.value;
    if (target.matches('[data-auto-grow]')) { target.style.height = 'auto'; target.style.height = `${target.scrollHeight}px`; }
    refreshPresetEditor(form);
  };
  form.onsubmit = event => {
    event.preventDefault();
    const name = form.elements.name.value.trim();
    if (!name) { delete form.dataset.transferAction; delete form.dataset.transferDestination; delete form.dataset.newProfileName; return form.elements.name.focus(); }
    onSave({
      ...readPresetAppearance(form), name,
      category: form.elements.category.value || 'Outros',
      description: form.elements.description.value.trim(),
      keywords: form.elements.keywords.value.split(/[\n,;]+/).map(word => word.trim()).filter(Boolean),
      autoMode: form.elements.autoMode.value,
      minOccurrences: form.elements.minOccurrences.valueAsNumber || 2
    });
    if (form.dataset.transferAction) {
      onTransfer?.({action: form.dataset.transferAction, destinationProfileId: form.dataset.transferDestination, newProfileName: form.dataset.newProfileName});
      delete form.dataset.transferAction;
      delete form.dataset.transferDestination;
      delete form.dataset.newProfileName;
    }
    dialog.close();
  };
}

const clamp = (value, min, max, fallback) =>
  Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

function splitColor(value, fallback) {
  if (!/^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(value || '')) return [fallback, 100];
  return [value.slice(0, 7), value.length === 9 ? Math.round(parseInt(value.slice(7), 16) / 2.55) : 100];
}

function readPresetAppearance(form) {
  const field = form.elements;
  const color = (name, opacity) => {
    if (!field[name + 'Enabled'].checked) return null;
    const alpha = opacity ? Math.round(clamp(field[opacity].valueAsNumber, 0, 100, 100) * 255 / 100) : 255;
    return field[name].value + (alpha === 255 ? '' : alpha.toString(16).padStart(2, '0'));
  };
  const backgroundColor = color('backgroundColor', 'backgroundOpacity');
  const borderEnabled = field.borderEnabled.checked;
  return {
    backgroundColor, bgStyle: field.bgStyle.value,
    fontColor: color('fontColor'),
    bold: field.bold.checked, italic: field.italic.checked, underline: field.underline.checked,
    underlineColor: field.underline.checked ? field.underlineColor.value : null,
    underlineStyle: field.underlineStyle.value,
    borderEnabled, borderColor: color('borderColor', 'borderOpacity'),
    borderOpacity: clamp(field.borderOpacity.valueAsNumber, 0, 100, 100),
    borderStyle: field.borderStyle.value, borderPosition: field.borderPosition.value,
    borderWidth: clamp(field.borderWidth.valueAsNumber, 1, 12, 2)
  };
}

function refreshPresetEditor(form) {
  for (const group of form.querySelectorAll('[data-enabled-by]')) {
    group.hidden = !form.elements[group.dataset.enabledBy].checked;
  }
  for (const group of form.querySelectorAll('[data-auto-mode]')) {
    group.hidden = group.dataset.autoMode !== form.elements.autoMode.value;
  }
  for (const range of form.querySelectorAll('[data-pair]')) {
    const number = form.elements[range.dataset.pair];
    range.value = number.value || range.value;
    number.disabled = !!number.closest('[hidden]');
  }
  const preview = form.querySelector('[data-preset-preview]');
  preview.removeAttribute('style');
  paintPreset(preview, readPresetAppearance(form));
}

export function openPresetEditor(dialog, preset, categories, profiles = [], activeProfileId = '') {
  const form = dialog.querySelector('form');
  form.reset();
  const field = form.elements;
  const [backgroundColor, backgroundOpacity] = splitColor(preset?.backgroundColor, '#f5df83');
  const [borderColor, borderOpacity] = splitColor(preset?.borderColor, '#5bb580');
  const values = {
    name: preset?.name || '', description: preset?.description || '',
    keywords: (preset?.keywords || []).join(', '), autoMode: preset?.autoMode || 'manual',
    minOccurrences: preset?.minOccurrences || 2,
    backgroundColor, backgroundOpacity, bgStyle: preset?.bgStyle || 'solid',
    fontColor: splitColor(preset?.fontColor, '#202b38')[0],
    borderColor, borderOpacity: preset?.borderOpacity ?? borderOpacity,
    borderStyle: preset?.borderStyle || 'solid', borderPosition: preset?.borderPosition || 'all',
    borderWidth: clamp(preset?.borderWidth, 1, 12, 2),
    underlineStyle: preset?.underlineStyle || 'solid',
    underlineColor: splitColor(preset?.underlineColor || preset?.borderColor || preset?.fontColor, '#5bb580')[0]
  };
  for (const [key, value] of Object.entries(values)) field[key].value = value;
  for (const input of form.querySelectorAll('[data-auto-grow]')) { input.style.height = 'auto'; input.style.height = `${input.scrollHeight}px`; }
  field.backgroundColorEnabled.checked = !!preset?.backgroundColor;
  field.fontColorEnabled.checked = !!preset?.fontColor;
  field.borderEnabled.checked = preset?.borderEnabled ?? !!preset?.borderColor;
  field.borderColorEnabled.checked = !!preset?.borderColor;
  for (const key of ['bold', 'italic', 'underline']) field[key].checked = !!preset?.[key];
  field.category.replaceChildren(...categories.map(category => new Option(category, category)));
  field.category.value = preset?.category || categories[0];
  const transfer = form.querySelector('[data-preset-transfer]');
  const destinations = profiles.filter(profile => profile.id !== activeProfileId);
  field.destinationProfile.replaceChildren(...destinations.map(profile => new Option(profile.name, profile.id)), new Option('Criar novo perfil…', '__new__'));
  field.destinationProfile.value = destinations[0]?.id || '__new__';
  form.querySelector('[data-new-profile-field]').hidden = !preset || !!destinations.length;
  field.newProfileName.required = !!preset && !destinations.length;
  field.newProfileName.value = '';
  transfer.hidden = !preset;
  for (const button of transfer.querySelectorAll('button')) button.disabled = !preset;
  dialog.querySelector('#preset-editor-title').textContent = preset ? 'Editar preset' : 'Novo preset';
  refreshPresetEditor(form);
  dialog.showModal();
  dialog.querySelector('.preset-editor-body').scrollTop = 0;
  field.name.focus();
}

export function paintPreset(element, style, backgroundColor = style.backgroundColor) {
  const css = element.style;
  if (backgroundColor) {
    css.backgroundColor = backgroundColor;
    if (style.bgStyle === 'rounded') css.borderRadius = '4px';
    if (style.bgStyle === 'realistic') {
      css.backgroundColor = '';
      css.backgroundImage = `linear-gradient(178deg, transparent 10%, ${backgroundColor} 16% 85%, transparent 92%)`;
    }
  }
  if (style.fontColor) css.color = style.fontColor;
  if (style.bold) css.fontWeight = '700';
  if (style.italic) css.fontStyle = 'italic';
  if (style.borderEnabled ?? !!style.borderColor) {
    const opacity = clamp(style.borderOpacity, 0, 100, 100);
    const color = style.borderColor || `color-mix(in srgb, currentColor ${opacity}%, transparent)`;
    const border = `${clamp(Number(style.borderWidth), 1, 12, 2)}px ${borderStyles[style.borderStyle] ? style.borderStyle : 'solid'} ${color}`;
    const position = style.borderPosition || 'all';
    css.setProperty(position === 'all' ? 'border' : `border-${position}`, border);
  }
  if (style.underline || style.underlineColor || style.strike) {
    css.textDecorationLine = [style.underline || style.underlineColor ? 'underline' : '', style.strike ? 'line-through' : ''].filter(Boolean).join(' ');
    css.textDecorationStyle = style.underlineStyle || 'solid';
    if (style.underlineColor) css.textDecorationColor = style.underlineColor;
  }
}
