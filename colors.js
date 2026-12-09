const presets = [
 ['Branco','#ffffff'],['Preto','#202020'],['Cinza','#9e9e9e'],['Marrom','#8d5524'],
 ['Vermelho','#ef4444'],['Laranja','#fb923c'],['Amarelo','#fde047'],['Verde','#4ade80'],
 ['Azul','#60a5fa'],['Roxo','#a78bfa'],['Rosa','#f472b6'],['Turquesa','#2dd4bf'],
 ['Amarelo claro','#fef08a'],['Verde claro','#bbf7d0'],['Azul claro','#bfdbfe'],['Rosa claro','#fbcfe8'],
];
const favoritesKey='canvas-biblico-favorite-colors-v1';
function favoriteColors(){try{return JSON.parse(localStorage.getItem(favoritesKey)||'[]').map(color=>/^#[0-9a-f]{6}$/i.test(color)?color:null).slice(0,8)}catch{return []}}

let palette;

function createPalette() {
  const panel = document.createElement('section');
  panel.className = 'app-color-palette';
  panel.setAttribute('popover', 'auto');
  panel.setAttribute('aria-label', 'Paleta de cores');
  panel.innerHTML = `
    <div class="app-color-swatches" role="group" aria-label="Cores predefinidas"></div>
    <div class="app-color-favorites" role="group" aria-label="Cores favoritas"></div>
    <button type="button" data-color-custom>+ Cor personalizada</button>
    <div class="app-color-custom" hidden>
      <label>Seletor <input type="color" data-full-color></label>
      <label>Hexadecimal <input type="text" maxlength="7" placeholder="#RRGGBB" spellcheck="false" data-color-hex></label>
      <button type="button" data-color-favorite>Salvar como favorita</button><button type="button" data-color-apply>Aplicar</button>
    </div>`;
  for (const [name, color] of presets) {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.dataset.color = color;
    swatch.style.setProperty('--swatch-color', color);
    swatch.setAttribute('aria-label', name);
    swatch.title = `${name} · ${color.toUpperCase()}`;
    panel.firstElementChild.append(swatch);
  }
  return panel;
}

export function openColorPalette(input, anchor = input) {
  if (input.matches(':disabled')) return;
  const selection = document.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
  const editable = anchor.closest('.pulpit-editor-toolbar')?.parentElement
    .querySelector('[contenteditable="true"]');
  palette ||= createPalette();
  palette.hidePopover();
  const container = anchor.closest('dialog[open], [popover]:popover-open') || document.fullscreenElement || document.body;
  container.append(palette);
  const custom = palette.querySelector('.app-color-custom');
  const customButton = palette.querySelector('[data-color-custom]');
  const picker = palette.querySelector('[data-full-color]');
  const hex = palette.querySelector('[data-color-hex]');
  custom.hidden = true;
  customButton.hidden = false;
  picker.value = input.value;
  hex.value = input.value.toUpperCase();
  hex.setCustomValidity('');

  const position = () => {
    const rect = anchor.getBoundingClientRect();
    const {width, height} = palette.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 8;
    const y = below >= height || below > rect.top ? rect.bottom + 6 : rect.top - height - 6;
    palette.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
    palette.style.top = Math.max(8, Math.min(y, window.innerHeight - height - 8)) + 'px';
  };

  const apply = color => {
    palette.hidePopover();
    if (editable?.isConnected && range && editable.contains(range.commonAncestorContainer)) {
      editable.focus({preventScroll:true});
      selection.removeAllRanges();
      selection.addRange(range);
    }
    input.value = color;
    input.dispatchEvent(new Event('input', {bubbles:true}));
    input.dispatchEvent(new Event('change', {bubbles:true}));
    if (!editable) anchor.focus({preventScroll:true});
  };

  const favorites=palette.querySelector('.app-color-favorites');
  const renderFavorites=()=>{
    favorites.replaceChildren();
    for(let index=0;index<8;index++){
      const color=favoriteColors()[index],button=document.createElement('button');button.type='button';
      button.textContent=color?'':'+';button.style.setProperty('--swatch-color',color||'transparent');
      button.title=color?'Aplicar favorita. Clique direito para remover.':'Salvar a cor personalizada nesta posição';
      button.setAttribute('aria-label',color?'Favorita '+(index+1)+' '+color:'Definir favorita '+(index+1));
      button.onclick=()=>{if(color)apply(color);else{const colors=favoriteColors();colors[index]=picker.value;localStorage.setItem(favoritesKey,JSON.stringify(colors));renderFavorites()}};
      button.oncontextmenu=event=>{event.preventDefault();const colors=favoriteColors();colors.splice(index,1);localStorage.setItem(favoritesKey,JSON.stringify(colors));renderFavorites()};favorites.append(button);
    }
  };renderFavorites();
  palette.querySelector('[data-color-favorite]').onclick=()=>{
    const color='#'+hex.value.trim().replace(/^#/,'');if(!/^#[\da-f]{6}$/i.test(color))return;
    const colors=favoriteColors();if(!colors.includes(color)){const empty=colors.indexOf(null);if(empty>=0)colors[empty]=color;else{if(colors.length>=8)colors.shift();colors.push(color)};localStorage.setItem(favoritesKey,JSON.stringify(colors))}renderFavorites();position();
  };
  for (const swatch of palette.querySelectorAll('[data-color]')) {
    swatch.setAttribute('aria-pressed', String(swatch.dataset.color === input.value));
    swatch.onclick = () => apply(swatch.dataset.color);
  }
  customButton.onclick = () => {
    customButton.hidden = true;
    custom.hidden = false;
    position();
    hex.focus();
    hex.select();
  };
  picker.oninput = () => { hex.setCustomValidity(''); hex.value = picker.value.toUpperCase(); };
  hex.oninput = () => {
    hex.setCustomValidity('');
    const color = '#' + hex.value.trim().replace(/^#/, '');
    if (/^#[\da-f]{6}$/i.test(color)) picker.value = color;
  };
  const applyHex = () => {
    const color = '#' + hex.value.trim().replace(/^#/, '');
    if (/^#[\da-f]{6}$/i.test(color)) apply(color);
    else {
      hex.setCustomValidity('Digite seis dígitos hexadecimais, como #345E5A.');
      hex.reportValidity();
    }
  };
  palette.querySelector('[data-color-apply]').onclick = applyHex;
  hex.onkeydown = event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    applyHex();
  };
  palette.showPopover();
  position();
  (palette.querySelector('[aria-pressed="true"]') || palette.firstElementChild.firstElementChild).focus({preventScroll:true});
}

function handleColorControl(event) {
  if (!(event.target instanceof HTMLInputElement) || event.target.type !== 'color' || event.target.hasAttribute('data-full-color')) return;
  event.preventDefault();
  openColorPalette(event.target);
}

document.addEventListener('click', handleColorControl, true);
document.addEventListener('keydown', event => {
  if (event.key === 'Enter' || event.key === ' ') handleColorControl(event);
}, true);
