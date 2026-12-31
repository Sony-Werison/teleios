// "Plim" de capítulo concluído, nos planos e nos livros da Estante: duas notas curtas de sino, geradas na hora para não depender de rede.
const NOTES = [{ hz: 1318.5, at: 0 }, { hz: 1975.5, at: 0.09 }]; // Mi6 e Si6
const PARTIALS = [[1, 0.16], [2.76, 0.035]]; // o segundo harmônico, desafinado, dá o brilho metálico
let audio = null;

function ring() {
  const start = audio.currentTime + 0.01;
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

/** Chamar dentro do toque da pessoa: é o que libera o áudio no navegador. Sem áudio, a marcação segue normal. */
export function playChapterChime() {
  try {
    audio ||= new (globalThis.AudioContext || globalThis.webkitAudioContext)();
    if (audio.state === 'running') ring();
    else audio.resume().then(ring).catch(() => {});
  } catch { /* aparelho sem Web Audio */ }
}
