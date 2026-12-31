// "Plim" de capítulo concluído, nos planos e nos livros da Estante: duas notas curtas de sino, geradas na hora para não depender de rede.
const NOTES = [{ hz: 1318.5, at: 0 }, { hz: 1975.5, at: 0.09 }]; // Mi6 e Si6
const PARTIALS = [[1, 0.16], [2.76, 0.035]]; // o segundo harmônico, desafinado, dá o brilho metálico
// Parado, o alto-falante (e mais ainda o fone sem fio) leva um instante para acordar e come o começo do som.
// Um sinal inaudível abre o aparelho antes; o "plim" só espera o que faltar desse tempo.
const WAKE_TIME = 0.25, KEEP_AWAKE = 3;
let audio = null, wokeAt = 0, awakeUntil = -1;

function keepAwake() {
  const now = audio.currentTime;
  if (now > awakeUntil) wokeAt = now;
  if (awakeUntil - now > 1) return;
  awakeUntil = now + KEEP_AWAKE;
  const signal = audio.createConstantSource();
  signal.offset.value = 0.0005;
  signal.connect(audio.destination);
  signal.start(now);
  signal.stop(awakeUntil);
}

function ring() {
  keepAwake();
  const start = Math.max(audio.currentTime + 0.01, wokeAt + WAKE_TIME);
  for (const { hz, at } of NOTES) for (const [ratio, level] of PARTIALS) {
    const tone = audio.createOscillator(), gain = audio.createGain(), from = start + at, length = ratio === 1 ? 0.7 : 0.25;
    tone.frequency.value = hz * ratio;
    gain.gain.setValueAtTime(0.0001, from);
    gain.gain.exponentialRampToValueAtTime(level, from + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, from + length);
    tone.connect(gain).connect(audio.destination);
    tone.start(from);
    tone.stop(from + length + 0.02);
  }
}

function whenRunning(action) {
  try {
    audio ||= new (globalThis.AudioContext || globalThis.webkitAudioContext)();
    if (audio.state === 'running') action();
    else audio.resume().then(action).catch(() => {});
  } catch { /* aparelho sem Web Audio */ }
}

/** Chamar dentro do toque da pessoa: é o que libera o áudio no navegador. Sem áudio, a marcação segue normal. */
export function playChapterChime() { whenRunning(ring); }

/** Acorda o som assim que o ponteiro chega a um botão que marca leitura, para o "plim" sair junto com o clique. */
export function wakeChimeOn(element, selector) {
  const wake = event => { if (navigator.userActivation?.hasBeenActive && event.target.closest?.(selector)) whenRunning(keepAwake); };
  element.addEventListener('pointerover', wake);
  element.addEventListener('pointerdown', wake);
}
