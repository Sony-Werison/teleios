// Tamanho do texto de apoio: painéis laterais, perguntas do sermão e campos de anotação. O style.css aplica o valor em --text-size.
// A Bíblia e o esboço têm o próprio zoom, e a escolha fica só neste aparelho, como a deles.
const KEY = 'teleios-text-size', MIN = 50, MAX = 200;
const clamp = value => Math.min(MAX, Math.max(MIN, Math.round(value / 5) * 5));
let size = 100;

function read() {
  try { return clamp(Number(localStorage.getItem(KEY)) || 100); } catch { return 100; }
}
function paint(root = document) {
  for (const button of root.querySelectorAll('[data-text-size-step]')) button.disabled = clamp(size + Number(button.dataset.textSizeStep)) === size;
  for (const slider of root.querySelectorAll('[data-text-size-range]')) slider.value = size;
  for (const output of root.querySelectorAll('[data-text-size-value]')) output.textContent = `${size}%`;
}
function apply(next) {
  size = next;
  document.documentElement.style.setProperty('--text-size', String(size / 100));
  paint();
  // Quem ajusta a altura do campo ao texto mede de novo.
  window.dispatchEvent(new Event('teleios:text-size'));
}

/* Texto justificado nos campos digitados. É só a aparência: o que fica guardado não muda. */
const JUSTIFY = 'teleios-text-justify', JUSTIFY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 10h16M4 14h16M4 18h16"/></svg>';
let justified = false;
const readJustify = () => { try { return localStorage.getItem(JUSTIFY) === '1'; } catch { return false; } };
function applyJustify(on) {
  justified = on;
  document.documentElement.toggleAttribute('data-justify', on);
  for (const button of document.querySelectorAll('[data-text-justify]')) button.setAttribute('aria-pressed', String(on));
  window.dispatchEvent(new Event('teleios:text-size'));
}
function setJustify(on) {
  try { localStorage.setItem(JUSTIFY, on ? '1' : '0'); } catch { /* sem armazenamento, vale até fechar */ }
  applyJustify(on);
}
const justifyButton = () => `<button type="button" data-text-justify title="Justificar os textos digitados" aria-label="Justificar os textos digitados" aria-pressed="${justified}">${JUSTIFY_ICON}</button>`;

const stepButton = (step, verb, path) => `<button type="button" class="outline-zoom-step" data-text-size-step="${step}" aria-label="${verb} o texto" title="${verb} o texto"${clamp(size + step) === size ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></button>`;
/** A mesma barra de zoom da Bíblia: menos, controle deslizante, valor e mais. */
export const textSizeControl = () => `<div class="outline-zoom text-size-zoom" role="group" aria-label="Tamanho do texto"><span class="outline-zoom-label">Zoom</span>${stepButton(-10, 'Diminuir', 'M5 12h14')}<input type="range" min="${MIN}" max="${MAX}" step="5" value="${size}" data-text-size-range aria-label="Tamanho do texto em porcentagem"><output data-text-size-value role="button" tabindex="0" aria-label="Restaurar o texto para 100%" title="Restaurar para 100%">${size}%</output>${stepButton(10, 'Aumentar', 'M12 5v14M5 12h14')}</div>`;
/** `justify`: onde há campos de escrita, a barra também liga o texto justificado. */
export const textSizeBar = ({ justify = false } = {}) => `<div class="text-size-bar">${justify ? justifyButton() : ''}${textSizeControl()}</div>`;
/** Põe a barra de zoom no rodapé do painel e faz o conteúdo dele seguir a escolha. */
export function addTextSize(panel, options) {
  panel.dataset.textSize = '';
  panel.insertAdjacentHTML('beforeend', textSizeBar(options));
}

// Alguns testes carregam este arquivo fora do navegador.
if (typeof document !== 'undefined') {
  const commit = next => {
    try { localStorage.setItem(KEY, String(next)); } catch { /* sem armazenamento, vale até fechar */ }
    apply(next);
  };
  document.addEventListener('click', event => {
    if (event.target.closest?.('[data-text-justify]')) { setJustify(!justified); return; }
    const button = event.target.closest?.('[data-text-size-step], [data-text-size-value]');
    if (button) commit(button.dataset.textSizeStep ? clamp(size + Number(button.dataset.textSizeStep)) : 100);
  }, true);
  document.addEventListener('keydown', event => {
    if (!event.target.matches?.('[data-text-size-value]') || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    commit(100);
  }, true);
  // O controle fica dentro de telas que salvam qualquer campo alterado; este valor não é conteúdo delas.
  for (const type of ['input', 'change']) document.addEventListener(type, event => {
    if (!event.target.matches?.('[data-text-size-range]')) return;
    event.stopPropagation();
    if (type === 'input') commit(clamp(Number(event.target.value)));
  }, true);
  // As Configurações já vêm prontas no index.html, só com o lugar do controle.
  for (const slot of document.querySelectorAll('[data-text-size-slot]')) slot.innerHTML = textSizeControl();
  window.addEventListener('storage', event => { if (event.key === JUSTIFY || event.key === null) applyJustify(readJustify()); if (event.key === KEY || event.key === null) apply(read()); });
  apply(read());
  applyJustify(readJustify());
}
