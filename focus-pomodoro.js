const CONFIG_KEY = 'teleios-focus-pomodoro-v1';
const STUDY_LOG_KEY = 'teleios-focus-study-log-v1';

const DEFAULT_PRESETS = [
  {
    id: 'classic',
    name: 'Clássico (25/5)',
    focusMin: 25,
    shortBreakMin: 5,
    longBreakMin: 15,
    cyclesBeforeLong: 4,
    startPaused: true,
    keepMusicWhenPaused: true,
    alertBeforeEndSec: 60,
  },
  {
    id: 'immersion',
    name: 'Imersão (50/10)',
    focusMin: 50,
    shortBreakMin: 10,
    longBreakMin: 25,
    cyclesBeforeLong: 2,
    startPaused: true,
    keepMusicWhenPaused: true,
    alertBeforeEndSec: 120,
  },
  {
    id: 'short',
    name: 'Curto (15/3)',
    focusMin: 15,
    shortBreakMin: 3,
    longBreakMin: 10,
    cyclesBeforeLong: 4,
    startPaused: false,
    keepMusicWhenPaused: false,
    alertBeforeEndSec: 30,
  },
];

const PHASE_LABELS = {
  focus: 'Foco',
  short: 'Pausa curta',
  long: 'Pausa longa',
};

function makeId(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}

function clampNum(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function normalizePreset(raw, fallbackIndex = 0) {
  const base = DEFAULT_PRESETS[fallbackIndex % DEFAULT_PRESETS.length];
  return {
    id: String(raw?.id || makeId('preset')),
    name: String(raw?.name || base.name).trim().slice(0, 48) || 'Esquema',
    focusMin: clampNum(raw?.focusMin, 1, 180, base.focusMin),
    shortBreakMin: clampNum(raw?.shortBreakMin, 1, 60, base.shortBreakMin),
    longBreakMin: clampNum(raw?.longBreakMin, 1, 90, base.longBreakMin),
    cyclesBeforeLong: clampNum(raw?.cyclesBeforeLong, 1, 12, base.cyclesBeforeLong),
    startPaused: Boolean(raw?.startPaused ?? base.startPaused),
    keepMusicWhenPaused: Boolean(raw?.keepMusicWhenPaused ?? base.keepMusicWhenPaused),
    alertBeforeEndSec: clampNum(raw?.alertBeforeEndSec, 0, 900, base.alertBeforeEndSec),
  };
}

function parseYouTubeUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\.|^music\./i, '').toLowerCase();
  if (host !== 'youtube.com' && host !== 'youtu.be' && host !== 'youtube-nocookie.com') {
    return null;
  }
  const listId = url.searchParams.get('list')?.replace(/[^A-Za-z0-9_-]/g, '') || '';
  let videoId = '';
  if (host === 'youtu.be') {
    videoId = url.pathname.split('/').filter(Boolean)[0] || '';
  } else if (url.pathname.startsWith('/watch')) {
    videoId = url.searchParams.get('v') || '';
  } else {
    const match = url.pathname.match(/^\/(?:embed|live|shorts|v)\/([A-Za-z0-9_-]{6,})/);
    if (match) videoId = match[1];
  }
  videoId = videoId.replace(/[^A-Za-z0-9_-]/g, '');
  if (!videoId && !listId) return null;
  return {
    videoId,
    listId,
    url: url.toString(),
    kind: listId && !videoId ? 'playlist' : 'video',
  };
}

function formatClock(totalSeconds) {
  const sec = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatStudyDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds || 0));
  if (sec < 60) return `${sec}s`;
  const totalMin = Math.floor(sec / 60);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) return `${mins} min`;
  return mins > 0 ? `${hours}h ${mins}min` : `${hours}h`;
}

function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      const presets = Array.isArray(saved.presets) && saved.presets.length
        ? saved.presets.map((p, i) => normalizePreset(p, i))
        : DEFAULT_PRESETS.map(p => ({ ...p }));
      const activePresetId = presets.some(p => p.id === saved.activePresetId)
        ? saved.activePresetId
        : presets[0].id;
      const youtubeLinks = Array.isArray(saved.youtubeLinks)
        ? saved.youtubeLinks
            .map(item => {
              const parsed = parseYouTubeUrl(item?.url);
              if (!parsed) return null;
              return {
                id: String(item.id || makeId('yt')),
                title: String(item.title || (parsed.kind === 'playlist' ? 'Playlist do YouTube' : 'Áudio do YouTube')).trim().slice(0, 64),
                url: parsed.url,
                videoId: parsed.videoId,
                listId: parsed.listId,
                kind: parsed.kind,
              };
            })
            .filter(Boolean)
        : [];
      const activeYoutubeId = youtubeLinks.some(l => l.id === saved.activeYoutubeId)
        ? saved.activeYoutubeId
        : (youtubeLinks[0]?.id || '');
      return {
        showIcon: saved.showIcon !== false,
        activePresetId,
        presets,
        youtubeLinks,
        activeYoutubeId,
        audioVolume: clampNum(saved.audioVolume, 0, 100, 55),
        audioMuted: Boolean(saved.audioMuted),
      };
    }
  } catch {}
  return {
    showIcon: true,
    activePresetId: DEFAULT_PRESETS[0].id,
    presets: DEFAULT_PRESETS.map(p => ({ ...p })),
    youtubeLinks: [],
    activeYoutubeId: '',
    audioVolume: 55,
    audioMuted: false,
  };
}

function saveConfig(config) {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  } catch {}
}

function loadStudyLog() {
  try {
    const saved = JSON.parse(localStorage.getItem(STUDY_LOG_KEY) || '{}');
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

function saveStudyLog(log) {
  try {
    localStorage.setItem(STUDY_LOG_KEY, JSON.stringify(log));
  } catch {}
}

let audioCtx = null;
function playGentleChime(kind = 'alert') {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;
    const notes = kind === 'done'
      ? [
          { freq: 523.25, start: 0, dur: 0.45, gain: 0.08 },
          { freq: 659.25, start: 0.18, dur: 0.58, gain: 0.09 },
          { freq: 783.99, start: 0.36, dur: 0.72, gain: 0.06 },
        ]
      : [
          { freq: 440, start: 0, dur: 0.35, gain: 0.055 },
        ];
    for (const note of notes) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(note.gain, now + note.start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.04);
    }
  } catch {}
}

let ytApiPromise = null;
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    const timer = window.setTimeout(() => {
      reject(new Error('Tempo esgotado ao carregar o player do YouTube.'));
    }, 12000);
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timer);
      if (typeof prev === 'function') prev();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error('API do YouTube indisponível.'));
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => {
      window.clearTimeout(timer);
      ytApiPromise = null;
      reject(new Error('Não foi possível conectar ao YouTube.'));
    };
    document.head.append(script);
  });
  return ytApiPromise;
}

const ICONS = {
  timer: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2"/><path d="M9 2h6M12 2v3"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5v14l11-7Z" fill="currentColor" stroke="none"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/></svg>',
  reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v14l9-7Z" fill="currentColor" stroke="none"/><path d="M18 5v14"/></svg>',
  volume: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>',
  muted: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4Z"/><path d="m16 9 5 6M21 9l-5 6"/></svg>',
  music: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l11-2v12"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.4 10.4 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17.7 17.7 0 0 0 2 12s4 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/></svg>',
};

export function initFocusPomodoro({ getActiveSermon = () => null, notify = () => {}, settingsToggleSelector = '#setting-pomodoro-visible' } = {}) {
  if (document.getElementById('focus-pomodoro-root')) return null;

  let config = loadConfig();
  let studyLog = loadStudyLog();
  let activeTab = 'timer';
  let isOpen = false;
  let phase = 'focus';
  let completedFocusCycles = 0;
  let running = false;
  let lastTickMs = 0;
  let tickTimer = null;
  let dirtyStudySeconds = 0;
  let preAlertFired = false;
  let alertNoticeText = '';
  let alertNoticeTimeout = null;
  let ytPlayer = null;
  let ytPlayerReady = false;
  let ytCurrentTrackId = '';
  let ytPlaying = false;
  let ytStatusText = '';
  let ytLoading = false;
  let ytPendingPlay = false;

  const currentPreset = () => config.presets.find(p => p.id === config.activePresetId) || config.presets[0];
  const phaseDurationSec = (targetPhase = phase) => {
    const p = currentPreset();
    if (targetPhase === 'short') return p.shortBreakMin * 60;
    if (targetPhase === 'long') return p.longBreakMin * 60;
    return p.focusMin * 60;
  };
  let remainingSec = phaseDurationSec('focus');
  let phaseTotalSec = remainingSec;

  const root = document.createElement('div');
  root.id = 'focus-pomodoro-root';
  root.className = 'focus-pomodoro-root';
  root.innerHTML = `
    <div class="focus-yt-sink" aria-hidden="true"><div id="focus-yt-player-host"></div></div>
    <section id="focus-pomodoro-panel" class="focus-pomodoro-panel" role="dialog" aria-modal="false" aria-label="Modo foco e Pomodoro" hidden>
      <header class="focus-panel-header">
        <span class="focus-panel-title">Modo foco</span>
        <div class="focus-panel-header-actions">
          <button type="button" class="focus-icon-btn" data-fp-hide-icon title="Ocultar ícone (reative em Configurações)" aria-label="Ocultar ícone do Pomodoro">${ICONS.eyeOff}</button>
          <button type="button" class="focus-icon-btn" data-fp-close title="Recolher" aria-label="Recolher painel">${ICONS.close}</button>
        </div>
      </header>
      <div class="focus-panel-tabs" role="tablist" aria-label="Seções do modo foco">
        <button type="button" role="tab" data-fp-tab="timer" aria-selected="true" class="is-active">Timer</button>
        <button type="button" role="tab" data-fp-tab="schemes" aria-selected="false">Esquemas</button>
        <button type="button" role="tab" data-fp-tab="media" aria-selected="false">Áudio e estudo</button>
      </div>
      <div class="focus-panel-body" data-fp-body></div>
    </section>
    <button type="button" id="focus-pomodoro-fab" class="focus-pomodoro-fab" aria-expanded="false" aria-controls="focus-pomodoro-panel" title="Modo foco e Pomodoro" aria-label="Abrir modo foco e Pomodoro">
      <span class="focus-fab-icon">${ICONS.timer}</span>
      <span class="focus-fab-time" data-fp-fab-time hidden></span>
      <span class="focus-fab-dot" aria-hidden="true"></span>
    </button>
  `;
  document.body.append(root);

  const panel = root.querySelector('#focus-pomodoro-panel');
  const body = root.querySelector('[data-fp-body]');
  const fab = root.querySelector('#focus-pomodoro-fab');
  const fabTime = root.querySelector('[data-fp-fab-time]');

  const activeTrack = () => config.youtubeLinks.find(l => l.id === config.activeYoutubeId) || null;

  function syncSettingsCheckbox() {
    document.querySelectorAll(settingsToggleSelector).forEach(el => {
      if (el instanceof HTMLInputElement && el.type === 'checkbox') {
        el.checked = config.showIcon;
      }
    });
  }

  function applyVisibility() {
    root.classList.toggle('is-hidden', !config.showIcon);
    if (!config.showIcon && isOpen) {
      isOpen = false;
      panel.hidden = true;
      fab.setAttribute('aria-expanded', 'false');
    }
    syncSettingsCheckbox();
  }

  function setAlertNotice(text) {
    alertNoticeText = text;
    if (alertNoticeTimeout) window.clearTimeout(alertNoticeTimeout);
    root.classList.add('is-alerting');
    alertNoticeTimeout = window.setTimeout(() => {
      alertNoticeText = '';
      root.classList.remove('is-alerting');
      if (isOpen && activeTab === 'timer') renderTimerNotice();
    }, 6500);
    if (isOpen && activeTab === 'timer') renderTimerNotice();
  }

  function renderTimerNotice() {
    const el = body.querySelector('[data-fp-notice]');
    if (!el) return;
    el.textContent = alertNoticeText;
    el.hidden = !alertNoticeText;
  }

  function updateFab() {
    const active = running || remainingSec < phaseTotalSec;
    fab.classList.toggle('is-running', running);
    fab.classList.toggle('is-break', phase !== 'focus');
    fab.classList.toggle('is-compact-time', active);
    fabTime.hidden = !active;
    if (active) fabTime.textContent = formatClock(remainingSec);
    const label = active
      ? `${PHASE_LABELS[phase]} · ${formatClock(remainingSec)}`
      : 'Abrir modo foco e Pomodoro';
    fab.setAttribute('aria-label', label);
    fab.title = active ? `${label} (clique para abrir)` : 'Modo foco e Pomodoro';
  }

  function updateLiveTimerDom() {
    updateFab();
    if (!isOpen || activeTab !== 'timer') return;
    const clockEl = body.querySelector('[data-fp-clock]');
    if (clockEl) clockEl.textContent = formatClock(remainingSec);
    const ringEl = body.querySelector('[data-fp-ring-progress]');
    if (ringEl) {
      const circumference = 2 * Math.PI * 52;
      const ratio = phaseTotalSec > 0 ? Math.max(0, Math.min(1, remainingSec / phaseTotalSec)) : 0;
      ringEl.style.strokeDashoffset = String(circumference * (1 - ratio));
    }
    const toggleBtn = body.querySelector('[data-fp-toggle]');
    if (toggleBtn) {
      toggleBtn.innerHTML = `${running ? ICONS.pause : ICONS.play}<span>${running ? 'Pausar' : 'Iniciar'}</span>`;
      toggleBtn.setAttribute('aria-label', running ? 'Pausar cronômetro' : 'Iniciar cronômetro');
    }
    const studyEl = body.querySelector('[data-fp-current-study]');
    if (studyEl) {
      const sermon = getActiveSermon();
      const total = sermon?.id ? (studyLog[sermon.id]?.totalSeconds || 0) : 0;
      studyEl.textContent = sermon?.id ? formatStudyDuration(total) : '—';
    }
    const statusDot = body.querySelector('[data-fp-phase-label]');
    if (statusDot) statusDot.textContent = PHASE_LABELS[phase];
  }

  function flushStudyLog() {
    if (dirtyStudySeconds > 0) {
      dirtyStudySeconds = 0;
      saveStudyLog(studyLog);
    }
  }

  function recordFocusSeconds(deltaSec) {
    if (phase !== 'focus' || deltaSec <= 0) return;
    const sermon = getActiveSermon();
    if (!sermon?.id) return;
    const key = String(sermon.id);
    const prev = studyLog[key] || { totalSeconds: 0, sessions: 0, lastStudiedAt: '', titleSnapshot: '' };
    studyLog[key] = {
      totalSeconds: prev.totalSeconds + deltaSec,
      sessions: prev.sessions,
      lastStudiedAt: new Date().toISOString(),
      titleSnapshot: String(sermon.title || prev.titleSnapshot || 'Sermão sem título').slice(0, 100),
    };
    dirtyStudySeconds += deltaSec;
    if (dirtyStudySeconds >= 15) flushStudyLog();
  }

  function bumpStudySession() {
    const sermon = getActiveSermon();
    if (!sermon?.id) return;
    const key = String(sermon.id);
    const prev = studyLog[key] || { totalSeconds: 0, sessions: 0, lastStudiedAt: '', titleSnapshot: '' };
    studyLog[key] = {
      ...prev,
      sessions: (prev.sessions || 0) + 1,
      lastStudiedAt: new Date().toISOString(),
      titleSnapshot: String(sermon.title || prev.titleSnapshot || 'Sermão sem título').slice(0, 100),
    };
    saveStudyLog(studyLog);
  }

  function syncYouTubeVolume() {
    if (!ytPlayer || !ytPlayerReady) return;
    try {
      if (config.audioMuted) ytPlayer.mute();
      else {
        ytPlayer.unMute();
        ytPlayer.setVolume(config.audioVolume);
      }
    } catch {}
  }

  function loadAndControlTrack(track, shouldPlay) {
    if (!track) return;
    ytPendingPlay = shouldPlay;
    ytStatusText = shouldPlay ? 'Carregando áudio…' : '';
    if (isOpen) renderPanel();

    const applyToPlayer = () => {
      try {
        syncYouTubeVolume();
        if (ytCurrentTrackId !== track.id) {
          ytCurrentTrackId = track.id;
          if (track.kind === 'playlist') {
            ytPlayer.loadPlaylist({ listType: 'playlist', list: track.listId, index: 0 });
            if (!shouldPlay) ytPlayer.pauseVideo();
          } else {
            if (shouldPlay) ytPlayer.loadVideoById(track.videoId);
            else ytPlayer.cueVideoById(track.videoId);
          }
        } else if (shouldPlay) {
          ytPlayer.playVideo();
        } else {
          ytPlayer.pauseVideo();
        }
      } catch {
        ytStatusText = 'Não foi possível controlar o player do YouTube.';
        ytPlaying = false;
        if (isOpen) renderPanel();
      }
    };

    if (ytPlayer && ytPlayerReady) {
      applyToPlayer();
      return;
    }
    if (ytLoading) return;
    ytLoading = true;
    loadYouTubeApi()
      .then(YT => {
        ytLoading = false;
        const playerVars = {
          autoplay: ytPendingPlay ? 1 : 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
        };
        if (track.kind === 'playlist') {
          playerVars.listType = 'playlist';
          playerVars.list = track.listId;
        }
        ytPlayer = new YT.Player('focus-yt-player-host', {
          height: '1',
          width: '1',
          videoId: track.kind === 'video' ? track.videoId : undefined,
          playerVars,
          events: {
            onReady: () => {
              ytPlayerReady = true;
              ytCurrentTrackId = track.id;
              syncYouTubeVolume();
              if (ytPendingPlay) {
                try { ytPlayer.playVideo(); } catch {}
              }
              ytStatusText = '';
              if (isOpen) renderPanel();
            },
            onStateChange: event => {
              if (!window.YT?.PlayerState) return;
              if (event.data === window.YT.PlayerState.PLAYING) {
                ytPlaying = true;
                ytStatusText = '';
              } else if (event.data === window.YT.PlayerState.PAUSED) {
                ytPlaying = false;
              } else if (event.data === window.YT.PlayerState.ENDED) {
                const cur = activeTrack();
                if (cur && cur.kind === 'video') {
                  try { ytPlayer.seekTo(0); ytPlayer.playVideo(); } catch {}
                } else {
                  ytPlaying = false;
                }
              }
              if (isOpen) updateMiniPlayerDom();
            },
            onError: () => {
              ytPlaying = false;
              ytStatusText = 'Vídeo indisponível para reprodução incorporada.';
              if (isOpen) renderPanel();
            },
          },
        });
      })
      .catch(err => {
        ytLoading = false;
        ytPlaying = false;
        ytStatusText = err?.message || 'Erro ao carregar áudio do YouTube.';
        if (isOpen) renderPanel();
      });
  }

  function pauseYouTubeIfNeeded() {
    if (!currentPreset().keepMusicWhenPaused && ytPlayer && ytPlayerReady && ytPlaying) {
      try { ytPlayer.pauseVideo(); } catch {}
    }
  }

  function toggleYouTubePlayback() {
    const track = activeTrack();
    if (!track) {
      activeTab = 'media';
      renderPanel();
      return;
    }
    if (ytPlaying) {
      ytPendingPlay = false;
      try { ytPlayer?.pauseVideo(); } catch {}
      ytPlaying = false;
      updateMiniPlayerDom();
    } else {
      loadAndControlTrack(track, true);
    }
  }

  function updateMiniPlayerDom() {
    const btn = body.querySelector('[data-fp-yt-toggle]');
    if (btn) {
      btn.innerHTML = ytPlaying ? ICONS.pause : ICONS.play;
      btn.setAttribute('aria-label', ytPlaying ? 'Pausar áudio' : 'Tocar áudio');
    }
    const status = body.querySelector('[data-fp-yt-status]');
    if (status) {
      status.textContent = ytStatusText;
      status.hidden = !ytStatusText;
    }
  }

  function stopInterval() {
    if (tickTimer) {
      window.clearInterval(tickTimer);
      tickTimer = null;
    }
  }

  function switchPhase(nextPhase, { fromCompletion = false, autoStart = null } = {}) {
    flushStudyLog();
    phase = nextPhase;
    phaseTotalSec = phaseDurationSec(nextPhase);
    remainingSec = phaseTotalSec;
    preAlertFired = false;
    const preset = currentPreset();
    const shouldStart = autoStart !== null ? autoStart : (fromCompletion ? !preset.startPaused : false);
    running = shouldStart;
    if (running) {
      lastTickMs = Date.now();
      ensureInterval();
    } else {
      stopInterval();
      pauseYouTubeIfNeeded();
    }
    updateFab();
    if (isOpen) renderPanel();
  }

  function advanceAfterComplete() {
    playGentleChime('done');
    const preset = currentPreset();
    if (phase === 'focus') {
      bumpStudySession();
      completedFocusCycles += 1;
      const goLong = completedFocusCycles % preset.cyclesBeforeLong === 0;
      const next = goLong ? 'long' : 'short';
      const msg = goLong ? 'Foco concluído. Hora da pausa longa.' : 'Foco concluído. Hora de uma pausa curta.';
      setAlertNotice(msg);
      notify(msg);
      switchPhase(next, { fromCompletion: true });
    } else {
      const msg = 'Pausa finalizada. Pronto para retomar o foco.';
      setAlertNotice(msg);
      notify(msg);
      switchPhase('focus', { fromCompletion: true });
    }
  }

  function tick() {
    if (!running) return;
    const now = Date.now();
    const elapsed = (now - lastTickMs) / 1000;
    if (elapsed <= 0) return;
    lastTickMs = now;
    remainingSec = Math.max(0, remainingSec - elapsed);
    recordFocusSeconds(elapsed);

    const alertSec = currentPreset().alertBeforeEndSec;
    if (alertSec > 0 && !preAlertFired && remainingSec > 0 && remainingSec <= alertSec && phaseTotalSec > alertSec) {
      preAlertFired = true;
      playGentleChime('alert');
      const label = phase === 'focus' ? 'pausa' : 'fim da pausa';
      setAlertNotice(`${formatClock(remainingSec)} para ${label}`);
    }

    if (remainingSec <= 0.05) {
      remainingSec = 0;
      running = false;
      stopInterval();
      advanceAfterComplete();
      return;
    }
    updateLiveTimerDom();
  }

  function ensureInterval() {
    if (tickTimer) return;
    tickTimer = window.setInterval(tick, 250);
  }

  function toggleTimer() {
    if (running) {
      tick();
      running = false;
      stopInterval();
      flushStudyLog();
      pauseYouTubeIfNeeded();
    } else {
      if (remainingSec <= 0) {
        remainingSec = phaseDurationSec(phase);
        phaseTotalSec = remainingSec;
        preAlertFired = false;
      }
      running = true;
      lastTickMs = Date.now();
      ensureInterval();
    }
    updateLiveTimerDom();
  }

  function resetTimer() {
    flushStudyLog();
    running = false;
    stopInterval();
    phaseTotalSec = phaseDurationSec(phase);
    remainingSec = phaseTotalSec;
    preAlertFired = false;
    pauseYouTubeIfNeeded();
    updateLiveTimerDom();
  }

  function renderTimerTab() {
    const preset = currentPreset();
    const track = activeTrack();
    const sermon = getActiveSermon();
    const sermonSeconds = sermon?.id ? (studyLog[sermon.id]?.totalSeconds || 0) : 0;
    const circumference = 2 * Math.PI * 52;
    const ratio = phaseTotalSec > 0 ? Math.max(0, Math.min(1, remainingSec / phaseTotalSec)) : 0;
    const dashOffset = circumference * (1 - ratio);
    const cycleIndex = completedFocusCycles % preset.cyclesBeforeLong;

    body.innerHTML = `
      <div class="focus-phase-row" role="group" aria-label="Fase atual">
        ${['focus', 'short', 'long'].map(p => `
          <button type="button" class="focus-phase-chip${phase === p ? ' is-active' : ''}" data-fp-phase="${p}">${PHASE_LABELS[p]}</button>
        `).join('')}
      </div>
      <div class="focus-ring-wrap">
        <svg class="focus-ring" viewBox="0 0 124 124" aria-hidden="true">
          <circle class="focus-ring-track" cx="62" cy="62" r="52" />
          <circle class="focus-ring-progress${phase !== 'focus' ? ' is-break' : ''}" data-fp-ring-progress cx="62" cy="62" r="52"
            stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}" />
        </svg>
        <div class="focus-ring-center">
          <strong class="focus-clock" data-fp-clock>${formatClock(remainingSec)}</strong>
          <span class="focus-phase-sub" data-fp-phase-label>${PHASE_LABELS[phase]}</span>
          <div class="focus-cycle-dots" title="Ciclos concluídos antes da pausa longa">
            ${Array.from({ length: preset.cyclesBeforeLong }, (_, i) => `<i class="${i < cycleIndex ? 'is-done' : ''}"></i>`).join('')}
          </div>
        </div>
      </div>
      <p class="focus-alert-notice" data-fp-notice role="status" ${alertNoticeText ? '' : 'hidden'}>${escapeHtml(alertNoticeText)}</p>
      <div class="focus-controls">
        <button type="button" class="focus-control-btn" data-fp-reset title="Reiniciar fase" aria-label="Reiniciar">${ICONS.reset}</button>
        <button type="button" class="focus-control-primary" data-fp-toggle aria-label="${running ? 'Pausar cronômetro' : 'Iniciar cronômetro'}">
          ${running ? ICONS.pause : ICONS.play}<span>${running ? 'Pausar' : 'Iniciar'}</span>
        </button>
        <button type="button" class="focus-control-btn" data-fp-skip title="Avançar para próxima fase" aria-label="Avançar">${ICONS.skip}</button>
      </div>
      <div class="focus-preset-row">
        <label for="focus-preset-select">Esquema</label>
        <select id="focus-preset-select" data-fp-preset-select>
          ${config.presets.map(p => `<option value="${escapeHtml(p.id)}"${p.id === preset.id ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
        </select>
      </div>
      <div class="focus-mini-audio">
        <span class="focus-mini-icon">${ICONS.music}</span>
        <span class="focus-mini-title">${track ? escapeHtml(track.title) : 'Nenhum áudio do YouTube'}</span>
        ${track ? `
          <button type="button" class="focus-icon-btn" data-fp-yt-toggle aria-label="${ytPlaying ? 'Pausar áudio' : 'Tocar áudio'}">${ytPlaying ? ICONS.pause : ICONS.play}</button>
          <button type="button" class="focus-icon-btn" data-fp-yt-mute aria-label="${config.audioMuted ? 'Ativar som' : 'Silenciar'}">${config.audioMuted ? ICONS.muted : ICONS.volume}</button>
        ` : `<button type="button" class="focus-text-btn" data-fp-open-media>Adicionar</button>`}
      </div>
      ${ytStatusText ? `<p class="focus-muted-note" data-fp-yt-status>${escapeHtml(ytStatusText)}</p>` : '<p class="focus-muted-note" data-fp-yt-status hidden></p>'}
      <div class="focus-study-strip">
        <span>${sermon?.id ? `Estudo em <strong>${escapeHtml(sermon.title || 'Sermão atual')}</strong>` : 'Abra um sermão para registrar o tempo'}</span>
        <strong data-fp-current-study>${sermon?.id ? formatStudyDuration(sermonSeconds) : '—'}</strong>
      </div>
    `;

    body.querySelectorAll('[data-fp-phase]').forEach(btn => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.fpPhase;
        if (!next || next === phase) return;
        switchPhase(next, { autoStart: !currentPreset().startPaused && running });
      });
    });
    body.querySelector('[data-fp-toggle]')?.addEventListener('click', toggleTimer);
    body.querySelector('[data-fp-reset]')?.addEventListener('click', resetTimer);
    body.querySelector('[data-fp-skip]')?.addEventListener('click', () => {
      const p = currentPreset();
      if (phase === 'focus') {
        const next = ((completedFocusCycles + 1) % p.cyclesBeforeLong === 0) ? 'long' : 'short';
        switchPhase(next, { autoStart: !p.startPaused });
      } else {
        switchPhase('focus', { autoStart: !p.startPaused });
      }
    });
    body.querySelector('[data-fp-preset-select]')?.addEventListener('change', event => {
      config.activePresetId = event.target.value;
      saveConfig(config);
      completedFocusCycles = 0;
      switchPhase('focus', { autoStart: false });
    });
    body.querySelector('[data-fp-yt-toggle]')?.addEventListener('click', toggleYouTubePlayback);
    body.querySelector('[data-fp-yt-mute]')?.addEventListener('click', () => {
      config.audioMuted = !config.audioMuted;
      saveConfig(config);
      syncYouTubeVolume();
      renderTimerTab();
    });
    body.querySelector('[data-fp-open-media]')?.addEventListener('click', () => {
      activeTab = 'media';
      renderPanel();
    });
  }

  function renderSchemesTab() {
    const preset = currentPreset();
    const canDelete = config.presets.length > 1;
    body.innerHTML = `
      <div class="focus-preset-toolbar">
        <select data-fp-edit-select aria-label="Selecionar esquema para editar">
          ${config.presets.map(p => `<option value="${escapeHtml(p.id)}"${p.id === preset.id ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
        </select>
        <button type="button" class="focus-text-btn" data-fp-add-preset>+ Novo</button>
        ${canDelete ? `<button type="button" class="focus-icon-btn" data-fp-del-preset title="Excluir esquema" aria-label="Excluir esquema">${ICONS.trash}</button>` : ''}
      </div>
      <form class="focus-scheme-form" data-fp-scheme-form>
        <label class="focus-field">
          <span>Nome do esquema</span>
          <input name="name" type="text" maxlength="48" value="${escapeHtml(preset.name)}" required>
        </label>
        <div class="focus-field-grid">
          <label class="focus-field">
            <span>Foco (min)</span>
            <input name="focusMin" type="number" min="1" max="180" value="${preset.focusMin}" required>
          </label>
          <label class="focus-field">
            <span>Pausa curta</span>
            <input name="shortBreakMin" type="number" min="1" max="60" value="${preset.shortBreakMin}" required>
          </label>
          <label class="focus-field">
            <span>Pausa longa</span>
            <input name="longBreakMin" type="number" min="1" max="90" value="${preset.longBreakMin}" required>
          </label>
          <label class="focus-field">
            <span>Ciclos</span>
            <input name="cyclesBeforeLong" type="number" min="1" max="12" value="${preset.cyclesBeforeLong}" required>
          </label>
        </div>
        <label class="focus-field">
          <span>Alerta antes do fim (segundos · 0 desativa)</span>
          <input name="alertBeforeEndSec" type="number" min="0" max="900" step="10" value="${preset.alertBeforeEndSec}">
        </label>
        <label class="focus-check">
          <input name="startPaused" type="checkbox"${preset.startPaused ? ' checked' : ''}>
          <span>Começar pausado ao trocar de fase</span>
        </label>
        <label class="focus-check">
          <input name="keepMusicWhenPaused" type="checkbox"${preset.keepMusicWhenPaused ? ' checked' : ''}>
          <span>Continuar música mesmo quando pausado</span>
        </label>
        <div class="focus-form-actions">
          <button type="submit" class="focus-save-btn">Salvar esquema</button>
        </div>
      </form>
      <div class="focus-visibility-note">
        <button type="button" class="focus-text-btn" data-fp-hide-icon-inline>Ocultar ícone da tela</button>
        <small>Pode ser reativado em Configurações.</small>
      </div>
    `;

    body.querySelector('[data-fp-edit-select]')?.addEventListener('change', event => {
      config.activePresetId = event.target.value;
      saveConfig(config);
      switchPhase('focus', { autoStart: false });
    });
    body.querySelector('[data-fp-add-preset]')?.addEventListener('click', () => {
      const next = normalizePreset({
        id: makeId('preset'),
        name: `Esquema ${config.presets.length + 1}`,
        focusMin: 25,
        shortBreakMin: 5,
        longBreakMin: 15,
        cyclesBeforeLong: 4,
        startPaused: true,
        keepMusicWhenPaused: true,
        alertBeforeEndSec: 60,
      });
      config.presets.push(next);
      config.activePresetId = next.id;
      saveConfig(config);
      renderSchemesTab();
    });
    body.querySelector('[data-fp-del-preset]')?.addEventListener('click', () => {
      if (config.presets.length <= 1) return;
      config.presets = config.presets.filter(p => p.id !== preset.id);
      config.activePresetId = config.presets[0].id;
      saveConfig(config);
      switchPhase('focus', { autoStart: false });
    });
    body.querySelector('[data-fp-scheme-form]')?.addEventListener('submit', event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const updated = normalizePreset({
        id: preset.id,
        name: fd.get('name'),
        focusMin: fd.get('focusMin'),
        shortBreakMin: fd.get('shortBreakMin'),
        longBreakMin: fd.get('longBreakMin'),
        cyclesBeforeLong: fd.get('cyclesBeforeLong'),
        alertBeforeEndSec: fd.get('alertBeforeEndSec'),
        startPaused: fd.get('startPaused') === 'on',
        keepMusicWhenPaused: fd.get('keepMusicWhenPaused') === 'on',
      });
      config.presets = config.presets.map(p => (p.id === preset.id ? updated : p));
      saveConfig(config);
      if (!running) {
        phaseTotalSec = phaseDurationSec(phase);
        remainingSec = phaseTotalSec;
        preAlertFired = false;
        updateFab();
      }
      notify(`Esquema “${updated.name}” salvo.`);
      activeTab = 'timer';
      renderPanel();
    });
    body.querySelector('[data-fp-hide-icon-inline]')?.addEventListener('click', () => {
      setShowIcon(false, { announce: true });
    });
  }

  function renderMediaAndStudyTab() {
    const entries = Object.entries(studyLog)
      .filter(([, entry]) => entry && entry.totalSeconds > 0)
      .sort((a, b) => (b[1].lastStudiedAt || '').localeCompare(a[1].lastStudiedAt || ''));

    body.innerHTML = `
      <div class="focus-section">
        <h3 class="focus-section-title">Áudio do YouTube</h3>
        <form class="focus-yt-form" data-fp-yt-form>
          <input name="title" type="text" maxlength="64" placeholder="Nome (ex.: Piano suave)">
          <input name="url" type="url" placeholder="Cole o link do YouTube ou playlist" required>
          <button type="submit" class="focus-save-btn">Adicionar</button>
        </form>
        ${ytStatusText ? `<p class="focus-muted-note" data-fp-yt-status>${escapeHtml(ytStatusText)}</p>` : '<p class="focus-muted-note" data-fp-yt-status hidden></p>'}
        <div class="focus-yt-list">
          ${config.youtubeLinks.length ? config.youtubeLinks.map(track => `
            <div class="focus-yt-item${track.id === config.activeYoutubeId ? ' is-active' : ''}">
              <button type="button" class="focus-yt-select" data-fp-yt-select="${escapeHtml(track.id)}">
                <span>${escapeHtml(track.title)}</span>
                <small>${track.kind === 'playlist' ? 'Playlist' : 'Vídeo'}</small>
              </button>
              <button type="button" class="focus-icon-btn" data-fp-yt-remove="${escapeHtml(track.id)}" aria-label="Remover ${escapeHtml(track.title)}">${ICONS.trash}</button>
            </div>
          `).join('') : '<p class="focus-empty">Adicione um link de vídeo ou playlist do YouTube para ouvir enquanto estuda.</p>'}
        </div>
        ${config.youtubeLinks.length ? `
          <div class="focus-volume-row">
            <button type="button" class="focus-icon-btn" data-fp-yt-mute aria-label="${config.audioMuted ? 'Ativar som' : 'Silenciar'}">${config.audioMuted ? ICONS.muted : ICONS.volume}</button>
            <input type="range" min="0" max="100" value="${config.audioVolume}" data-fp-yt-volume aria-label="Volume">
            <span>${config.audioMuted ? '0%' : `${config.audioVolume}%`}</span>
          </div>
        ` : ''}
      </div>
      <div class="focus-section">
        <div class="focus-section-head">
          <h3 class="focus-section-title">Tempo por sermão</h3>
          ${entries.length ? `<button type="button" class="focus-text-btn" data-fp-clear-log>Limpar tudo</button>` : ''}
        </div>
        <div class="focus-study-list">
          ${entries.length ? entries.map(([id, item]) => `
            <div class="focus-study-item">
              <div>
                <strong>${escapeHtml(item.titleSnapshot || 'Sermão sem título')}</strong>
                <small>${formatStudyDuration(item.totalSeconds)}${item.sessions ? ` · ${item.sessions} ${item.sessions === 1 ? 'ciclo' : 'ciclos'}` : ''}</small>
              </div>
              <button type="button" class="focus-icon-btn" data-fp-del-log="${escapeHtml(id)}" aria-label="Zerar registro">${ICONS.trash}</button>
            </div>
          `).join('') : '<p class="focus-empty">O tempo de foco será registrado automaticamente para o sermão aberto.</p>'}
        </div>
      </div>
    `;

    body.querySelector('[data-fp-yt-form]')?.addEventListener('submit', event => {
      event.preventDefault();
      const form = event.currentTarget;
      const fd = new FormData(form);
      const parsed = parseYouTubeUrl(fd.get('url'));
      if (!parsed) {
        ytStatusText = 'Informe um link válido do YouTube (vídeo ou playlist).';
        renderMediaAndStudyTab();
        return;
      }
      const track = {
        id: makeId('yt'),
        title: String(fd.get('title') || '').trim().slice(0, 64) || (parsed.kind === 'playlist' ? 'Playlist do YouTube' : 'Áudio do YouTube'),
        url: parsed.url,
        videoId: parsed.videoId,
        listId: parsed.listId,
        kind: parsed.kind,
      };
      config.youtubeLinks.unshift(track);
      config.activeYoutubeId = track.id;
      saveConfig(config);
      ytStatusText = '';
      form.reset();
      renderMediaAndStudyTab();
    });
    body.querySelectorAll('[data-fp-yt-select]').forEach(btn => {
      btn.addEventListener('click', () => {
        config.activeYoutubeId = btn.dataset.fpYtSelect;
        saveConfig(config);
        const track = activeTrack();
        if (track) loadAndControlTrack(track, true);
        renderMediaAndStudyTab();
      });
    });
    body.querySelectorAll('[data-fp-yt-remove]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.fpYtRemove;
        config.youtubeLinks = config.youtubeLinks.filter(t => t.id !== id);
        if (config.activeYoutubeId === id) {
          config.activeYoutubeId = config.youtubeLinks[0]?.id || '';
          if (ytCurrentTrackId === id) {
            try { ytPlayer?.stopVideo(); } catch {}
            ytPlaying = false;
            ytCurrentTrackId = '';
          }
        }
        saveConfig(config);
        renderMediaAndStudyTab();
      });
    });
    body.querySelector('[data-fp-yt-mute]')?.addEventListener('click', () => {
      config.audioMuted = !config.audioMuted;
      saveConfig(config);
      syncYouTubeVolume();
      renderMediaAndStudyTab();
    });
    body.querySelector('[data-fp-yt-volume]')?.addEventListener('input', event => {
      config.audioVolume = clampNum(event.target.value, 0, 100, config.audioVolume);
      if (config.audioVolume > 0 && config.audioMuted) config.audioMuted = false;
      saveConfig(config);
      syncYouTubeVolume();
      const span = event.target.parentElement?.querySelector('span');
      if (span) span.textContent = `${config.audioVolume}%`;
    });
    body.querySelectorAll('[data-fp-del-log]').forEach(btn => {
      btn.addEventListener('click', () => {
        delete studyLog[btn.dataset.fpDelLog];
        saveStudyLog(studyLog);
        renderMediaAndStudyTab();
      });
    });
    body.querySelector('[data-fp-clear-log]')?.addEventListener('click', () => {
      studyLog = {};
      dirtyStudySeconds = 0;
      saveStudyLog(studyLog);
      renderMediaAndStudyTab();
    });
  }

  function renderPanel() {
    root.querySelectorAll('[data-fp-tab]').forEach(tab => {
      const selected = tab.dataset.fpTab === activeTab;
      tab.classList.toggle('is-active', selected);
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
    if (activeTab === 'schemes') renderSchemesTab();
    else if (activeTab === 'media') renderMediaAndStudyTab();
    else renderTimerTab();
  }

  function setOpen(next) {
    isOpen = Boolean(next);
    panel.hidden = !isOpen;
    fab.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    if (isOpen) renderPanel();
  }

  function setShowIcon(visible, { announce = false } = {}) {
    config.showIcon = Boolean(visible);
    saveConfig(config);
    applyVisibility();
    if (announce && !config.showIcon) {
      notify('Ícone do Pomodoro ocultado. Reative em Configurações.');
    }
  }

  fab.addEventListener('click', () => setOpen(!isOpen));
  root.querySelector('[data-fp-close]')?.addEventListener('click', () => setOpen(false));
  root.querySelector('[data-fp-hide-icon]')?.addEventListener('click', () => setShowIcon(false, { announce: true }));
  root.querySelectorAll('[data-fp-tab]').forEach(tab => {
    tab.addEventListener('click', () => {
      activeTab = tab.dataset.fpTab;
      renderPanel();
    });
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && isOpen) setOpen(false);
  });
  document.addEventListener('pointerdown', event => {
    if (isOpen && !root.contains(event.target)) setOpen(false);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushStudyLog();
  });
  window.addEventListener('beforeunload', flushStudyLog);

  document.addEventListener('change', event => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.matches(settingsToggleSelector)) {
      setShowIcon(target.checked, { announce: false });
    }
  });

  applyVisibility();
  updateFab();

  return {
    setShowIcon,
    isVisible: () => config.showIcon,
    open: () => setOpen(true),
    close: () => setOpen(false),
    refresh: () => {
      syncSettingsCheckbox();
      updateLiveTimerDom();
    },
  };
}
