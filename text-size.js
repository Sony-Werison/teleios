// Tamanho do texto de apoio: painéis laterais, perguntas do sermão e campos de anotação. O style.css aplica o valor em --text-size.
// A Bíblia e o esboço têm o próprio zoom, e a escolha fica só neste aparelho, como a deles.
const KEY = 'teleios-text-size', MIN = 80, MAX = 200;
const clamp = value => Math.min(MAX, Math.max(MIN, Math.round(value / 10) * 10));
let size = 100;

function read() {
  try { return clamp(Number(localStorage.getItem(KEY)) || 100); } catch { return 100; }
}
function paint(root = document) {
  for (const button of root.querySelectorAll('[data-text-size-step]')) {
    const step = Number(button.dataset.textSizeStep);
    button.disabled = clamp(size + step) === size;
    button.title = `${step < 0 ? 'Diminuir' : 'Aumentar'} o texto (agora ${size}%)`;
  }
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
const JUSTIFY = 'teleios-text-justify', JUSTIFY_ICON = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 10h16M4 14h16M4 18h16"/></svg>';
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

/** `justify`: onde há campos de escrita, o controle também liga o texto justificado. */
export const textSizeControl = ({ justify = false } = {}) => '<span class="text-size-control" role="group" aria-label="Tamanho do texto">' + (justify ? justifyButton() : '') + [[-10, 'Diminuir', 'A−'], [10, 'Aumentar', 'A+']].map(([step, verb, label]) =>
  `<button type="button" data-text-size-step="${step}" aria-label="${verb} o texto" title="${verb} o texto (agora ${size}%)"${clamp(size + step) === size ? ' disabled' : ''}>${label}</button>`).join('') + '</span>';
/** Põe A− e A+ no cabeçalho do painel, antes do botão indicado, e faz o conteúdo dele seguir a escolha. */
export function addTextSize(panel, before, options) {
  panel.dataset.textSize = '';
  panel.querySelector(before).insertAdjacentHTML('beforebegin', textSizeControl(options));
}

// Alguns testes carregam este arquivo fora do navegador.
if (typeof document !== 'undefined') {
  document.addEventListener('click', event => {
    if (event.target.closest?.('[data-text-justify]')) { setJustify(!justified); return; }
    const button = event.target.closest?.('[data-text-size-step]');
    if (!button) return;
    const next = clamp(size + Number(button.dataset.textSizeStep));
    try { localStorage.setItem(KEY, String(next)); } catch { /* sem armazenamento, vale até fechar */ }
    apply(next);
  }, true);
  window.addEventListener('storage', event => { if (event.key === JUSTIFY || event.key === null) applyJustify(readJustify()); if (event.key === KEY || event.key === null) apply(read()); });
  apply(read());
  applyJustify(readJustify());
}
