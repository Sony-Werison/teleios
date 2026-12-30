"""Gera assets/teleios-abertura.mp3, o som da abertura do app (requer numpy, scipy e ffmpeg).

Os tempos seguem a animação de style.css: a semente cai, o caule cresce, cada folha se abre e o nome entra.
A frase fica no ar de propósito; ela só se resolve no trecho do pouso, quando o broto chega ao logo.
  0,0 s a 2,9 s  brotar
  3,0 s a 5,2 s  pousar
Uso: python3 scripts/startup-sound.py [saida.wav]
"""
import subprocess, sys
from pathlib import Path
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
rng = np.random.default_rng(7)
F4, A4, C5, D5, F5, G5, A5, C6 = 349.23, 440.0, 523.25, 587.33, 698.46, 783.99, 880.0, 1046.5
sprout, landing = (np.zeros((int(5.3 * SR), 2)) for _ in range(2))


def put(dry, at, sound, gain, pan=0.0):
    start = int(at * SR)
    sound = sound[: len(dry) - start]
    dry[start:start + len(sound), 0] += sound * gain * np.cos((pan + 1) * np.pi / 4)
    dry[start:start + len(sound), 1] += sound * gain * np.sin((pan + 1) * np.pi / 4)


def soften(sound, attack=0.003, release=0.02):
    a, r = int(attack * SR), int(release * SR)
    sound[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    sound[-r:] *= np.linspace(1, 0, r)
    return sound


def noise(seconds, low, high):
    return sosfilt(butter(2, [low, high], 'band', fs=SR, output='sos'), rng.normal(size=int(seconds * SR)))


def kalimba(freq, decay=0.55):
    """Lâmina de kalimba: fundamental redonda, um brilho curto e o toque do dedo na madeira."""
    t = np.arange(int(1.9 * SR)) / SR
    tone = np.sin(2 * np.pi * freq * t) * np.exp(-t / decay)
    tone += 0.16 * np.sin(2 * np.pi * freq * 2.003 * t) * np.exp(-t / (decay * 0.45))
    tone += 0.07 * np.sin(2 * np.pi * freq * 5.4 * t) * np.exp(-t / 0.045)
    thumb = noise(0.05, 300, 1400) * np.exp(-np.arange(int(0.05 * SR)) / SR / 0.009)
    tone[: len(thumb)] += 0.12 * thumb
    return soften(tone)


def seed():
    """Semente caindo na terra: um "tup" grave e macio."""
    t = np.arange(int(0.3 * SR)) / SR
    freq = 120 + 130 * np.exp(-t / 0.028)
    body = np.sin(2 * np.pi * np.cumsum(freq) / SR) * np.exp(-t / 0.06)
    earth = noise(0.3, 200, 900) * np.exp(-t / 0.014)
    return soften(body + 0.25 * earth, 0.002)


def stem(seconds=0.5):
    """Caule crescendo: um assobio pequenino que sobe de fá a dó."""
    t = np.arange(int(seconds * SR)) / SR
    p = t / seconds
    freq = F4 * (C5 / F4) ** (p ** 1.6) * (1 + 0.006 * np.sin(2 * np.pi * 7 * t))
    phase = 2 * np.pi * np.cumsum(freq) / SR
    return soften((np.sin(phase) + 0.12 * np.sin(2 * phase)) * np.sin(np.pi * p) ** 1.4)


put(sprout, 0.24, seed(), 0.55, -0.1)
put(sprout, 0.42, stem(), 0.17)
put(sprout, 0.88, kalimba(A4), 0.42, -0.35)   # folha esquerda
put(sprout, 1.04, kalimba(C5), 0.42, 0.35)    # folha direita
put(sprout, 1.22, kalimba(G5, 0.7), 0.40)     # nome; a nona deixa a frase em aberto
put(sprout, 1.30, kalimba(D5, 0.7), 0.16, 0.2)

put(landing, 3.03, kalimba(C5, 0.35), 0.34, 0.1)  # pouso: dó e fá, em casa
put(landing, 3.15, kalimba(F5, 0.75), 0.46)
put(landing, 3.15, kalimba(F4, 0.7), 0.24, -0.25)
put(landing, 3.17, kalimba(A4, 0.6), 0.16, 0.25)
put(landing, 3.24, kalimba(C6, 0.4), 0.09, 0.3)

# Sala pequena e quente, só para não soar seco.
t = np.arange(int(0.9 * SR)) / SR
room = np.stack([sosfilt(butter(2, [250, 4200], 'band', fs=SR, output='sos'), rng.normal(size=len(t))) * np.exp(-t / 0.2) for _ in range(2)], 1)
room /= np.sqrt((room ** 2).sum(0))


def finish(dry, fade_from, fade_to):
    wet = np.stack([fftconvolve(dry[:, c], room[:, c])[: len(dry)] for c in range(2)], 1)
    return (dry + 0.22 * wet) * np.clip((fade_to - np.arange(len(dry)) / SR) / (fade_to - fade_from), 0, 1)[:, None]


mix = finish(sprout, 2.4, 2.9) + finish(landing, 4.6, 5.2)
mix *= 0.32 / np.abs(mix).max()  # discreto: cerca de -10 dB de pico

out = Path(__file__).resolve().parent.parent / 'assets' / 'teleios-abertura.mp3'
pcm = (mix * 32767).astype('<i2').tobytes()
raw = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-']
subprocess.run(raw + ['-c:a', 'libmp3lame', '-b:a', '96k', str(out)], input=pcm, check=True)
if len(sys.argv) > 1:
    subprocess.run(raw + [sys.argv[1]], input=pcm, check=True)
