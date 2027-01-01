const CONFIG_KEY = 'canvas-biblico-focus-pomodoro-v1';
const LEGACY_CONFIG_KEY = 'teleios-focus-pomodoro-v1';
const STUDY_LOG_KEY = 'canvas-biblico-focus-study-log-v1';
const LEGACY_STUDY_LOG_KEY = 'teleios-focus-study-log-v1';
const MAX_SESSION_LOGS = 60;
const SESSION_GAP_MS = 30 * 60_000;

const DEFAULT_PRESETS = [
  {
    id: 'classic',
    name: 'Clássico (25/5)',
    mode: 'pomodoro',
    focusMin: 25,
    shortBreakMin: 5,
    longBreakMin: 15,
    cyclesBeforeLong: 4,
    startPaused: false,
    keepMusicWhenPaused: false,
    alertBeforeEndSec: 60,
  },
  {
    id: 'immersion',
    name: 'Imersão (50/10)',
    mode: 'pomodoro',
    focusMin: 50,
    shortBreakMin: 10,
    longBreakMin: 25,
    cyclesBeforeLong: 2,
    startPaused: false,
    keepMusicWhenPaused: false,
    alertBeforeEndSec: 120,
  },
  {
    id: 'short',
    name: 'Curto (15/3)',
    mode: 'pomodoro',
    focusMin: 15,
    shortBreakMin: 3,
    longBreakMin: 10,
    cyclesBeforeLong: 4,
    startPaused: false,
    keepMusicWhenPaused: false,
    alertBeforeEndSec: 30,
  },
  {
    id: 'stopwatch',
    name: 'Apenas cronômetro',
    mode: 'stopwatch',
    focusMin: 60,
    shortBreakMin: 0,
    longBreakMin: 0,
    cyclesBeforeLong: 1,
    startPaused: false,
    keepMusicWhenPaused: false,
    alertBeforeEndSec: 0,
  },
];

const PHASE_LABELS = {
  focus: 'Foco',
  short: 'Pausa curta',
  long: 'Pausa longa',
  stopwatch: 'Cronômetro',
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

function localDayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeBreakMode(rawMode, rawMinutes, fallbackMode = 'timed') {
  if (rawMode === 'timed' || rawMode === 'manual' || rawMode === 'disabled') return rawMode;
  if (Number(rawMinutes) === 0 && rawMinutes !== undefined && rawMinutes !== '') return 'disabled';
  return fallbackMode;
}

function normalizePreset(raw, fallbackIndex = 0) {
  const base = DEFAULT_PRESETS[fallbackIndex % DEFAULT_PRESETS.length];
  const mode = raw?.mode === 'stopwatch' ? 'stopwatch' : 'pomodoro';
  const shortBreakMode = mode === 'stopwatch'
    ? 'disabled'
    : normalizeBreakMode(raw?.shortBreakMode, raw?.shortBreakMin, 'timed');
  const longBreakMode = mode === 'stopwatch'
    ? 'disabled'
    : normalizeBreakMode(raw?.longBreakMode, raw?.longBreakMin, 'timed');
  return {
    id: String(raw?.id || makeId('preset')),
    name: String(raw?.name || base.name).trim().slice(0, 48) || 'Esquema',
    mode,
    focusMin: clampNum(raw?.focusMin, 1, 180, base.focusMin || 25),
    shortBreakMode,
    shortBreakMin: mode === 'stopwatch' ? 0 : clampNum(raw?.shortBreakMin, 1, 60, base.shortBreakMin || 5),
    longBreakMode,
    longBreakMin: mode === 'stopwatch' ? 0 : clampNum(raw?.longBreakMin, 1, 90, base.longBreakMin || 15),
    cyclesBeforeLong: mode === 'stopwatch' ? 1 : clampNum(raw?.cyclesBeforeLong, 1, 12, base.cyclesBeforeLong || 4),
    startPaused: false,
    keepMusicWhenPaused: raw?.keepMusicWhenPaused === undefined ? false : Boolean(raw.keepMusicWhenPaused),
    alertBeforeEndSec: mode === 'stopwatch' ? 0 : clampNum(raw?.alertBeforeEndSec, 0, 900, base.alertBeforeEndSec || 0),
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

export function formatClock(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatStudyDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds || 0));
  if (sec < 60) return `${sec}s`;
  const totalMin = Math.floor(sec / 60);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) return `${mins} min`;
  return mins > 0 ? `${hours}h ${mins}min` : `${hours}h`;
}

function readJsonWithMigration(primaryKey, legacyKey) {
  try {
    const current = localStorage.getItem(primaryKey);
    if (current) return { value: JSON.parse(current), migrated: false };
    const legacy = legacyKey ? localStorage.getItem(legacyKey) : null;
    if (legacy) {
      const parsed = JSON.parse(legacy);
      return { value: parsed, migrated: true };
    }
  } catch {}
  return { value: null, migrated: false };
}

function loadConfig() {
  const { value: saved, migrated } = readJsonWithMigration(CONFIG_KEY, LEGACY_CONFIG_KEY);
  let shouldPersist = migrated;
  if (saved && typeof saved === 'object') {
    const presets = Array.isArray(saved.presets) && saved.presets.length
      ? saved.presets.map((p, i) => normalizePreset(p, i))
      : DEFAULT_PRESETS.map(p => ({ ...p }));
    if (!saved.defaultsSeededV2 && !presets.some(p => p.mode === 'stopwatch')) {
      presets.push({ ...DEFAULT_PRESETS[3] });
      shouldPersist = true;
    }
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
    const config = {
      showIcon: saved.showIcon !== false,
      defaultsSeededV2: true,
      activePresetId,
      presets,
      youtubeLinks,
      activeYoutubeId,
      audioVolume: clampNum(saved.audioVolume, 0, 100, 55),
      audioMuted: Boolean(saved.audioMuted),
    };
    if (shouldPersist) saveConfig(config);
    return config;
  }
  return {
    showIcon: true,
    defaultsSeededV2: true,
    activePresetId: DEFAULT_PRESETS[0].id,
    presets: DEFAULT_PRESETS.map(p => ({ ...p })),
    youtubeLinks: [],
    activeYoutubeId: '',
    audioVolume: 55,
    audioMuted: false,
  };
}

function saveConfig(config, allowPersist = true) {
  if (!allowPersist) return;
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  } catch {}
}

function recalculateStudyEntry(entry) {
  const sessions = Array.isArray(entry.sessionLogs) ? entry.sessionLogs : [];
  let focusSeconds = 0;
  const byTab = {};
  const tabLabels = {};
  let lastStudiedAt = '';
  for (const s of sessions) {
    const sf = Math.max(0, Number(s.focusSeconds) || 0);
    focusSeconds += sf;
    const ended = s.endedAt || s.startedAt || '';
    if (ended && ended > lastStudiedAt) lastStudiedAt = ended;
    if (s.byTab && typeof s.byTab === 'object') {
      for (const [k, v] of Object.entries(s.byTab)) {
        const val = Math.max(0, Number(v) || 0);
        if (val > 0) byTab[k] = (byTab[k] || 0) + val;
      }
    }
    if (s.tabLabels && typeof s.tabLabels === 'object') {
      for (const [k, v] of Object.entries(s.tabLabels)) {
        if (v) tabLabels[k] = String(v).slice(0, 48);
      }
    }
  }
  entry.focusSeconds = focusSeconds;
  entry.activeSeconds = focusSeconds;
  entry.totalSeconds = focusSeconds;
  entry.sessions = sessions.length;
  entry.lastStudiedAt = lastStudiedAt;
  entry.byTab = byTab;
  entry.tabLabels = tabLabels;
  return entry;
}

function normalizeStudyEntry(entry) {
  if (!entry || typeof entry !== 'object') {
    return {
      totalSeconds: 0,
      activeSeconds: 0,
      focusSeconds: 0,
      sessions: 0,
      lastStudiedAt: '',
      titleSnapshot: '',
      byTab: {},
      tabLabels: {},
      sessionLogs: [],
    };
  }
  const hasSessionLogs = Array.isArray(entry.sessionLogs);
  const sessionLogs = hasSessionLogs
    ? entry.sessionLogs
        .filter(s => s && typeof s === 'object' && (Number(s.focusSeconds) || 0) > 0)
        .slice(0, MAX_SESSION_LOGS)
        .map(s => {
          const sf = Math.max(0, Number(s.focusSeconds) || 0);
          return {
            id: String(s.id || makeId('sess')),
            date: String(s.date || localDayKey()),
            startedAt: String(s.startedAt || ''),
            endedAt: String(s.endedAt || ''),
            activeSeconds: sf,
            focusSeconds: sf,
            pomodoroCycles: Math.max(0, Number(s.pomodoroCycles) || 0),
            byTab: s.byTab && typeof s.byTab === 'object' ? { ...s.byTab } : {},
            tabLabels: s.tabLabels && typeof s.tabLabels === 'object' ? { ...s.tabLabels } : {},
          };
        })
    : [];
  if (hasSessionLogs) {
    // Discard passive background time from older versions where activeSeconds > focusSeconds
    const hadPassiveMismatch = sessionLogs.some(s => {
      const tabSum = Object.values(s.byTab || {}).reduce((acc, v) => acc + (Number(v) || 0), 0);
      return tabSum > s.focusSeconds + 2;
    });
    if (hadPassiveMismatch) {
      for (const s of sessionLogs) {
        const tabSum = Object.values(s.byTab || {}).reduce((acc, v) => acc + (Number(v) || 0), 0);
        if (tabSum > 0 && tabSum > s.focusSeconds + 2) {
          const ratio = s.focusSeconds / tabSum;
          const scaled = {};
          for (const [k, v] of Object.entries(s.byTab)) {
            const next = Math.round((Number(v) || 0) * ratio);
            if (next > 0) scaled[k] = next;
          }
          s.byTab = scaled;
        }
      }
    }
    const normalized = {
      titleSnapshot: String(entry.titleSnapshot || '').slice(0, 100),
      sessionLogs,
    };
    return recalculateStudyEntry(normalized);
  }
  const focusSeconds = Math.max(0, Number(entry.focusSeconds) || 0);
  return {
    totalSeconds: focusSeconds,
    activeSeconds: focusSeconds,
    focusSeconds,
    sessions: Math.max(0, Number(entry.sessions) || 0),
    lastStudiedAt: String(entry.lastStudiedAt || ''),
    titleSnapshot: String(entry.titleSnapshot || '').slice(0, 100),
    byTab: entry.byTab && typeof entry.byTab === 'object' ? { ...entry.byTab } : {},
    tabLabels: entry.tabLabels && typeof entry.tabLabels === 'object' ? { ...entry.tabLabels } : {},
    sessionLogs: [],
  };
}

function loadStudyLog() {
  const { value: saved, migrated } = readJsonWithMigration(STUDY_LOG_KEY, LEGACY_STUDY_LOG_KEY);
  const result = {};
  if (saved && typeof saved === 'object') {
    for (const [key, val] of Object.entries(saved)) {
      if (val && typeof val === 'object') result[key] = normalizeStudyEntry(val);
    }
  }
  if (migrated) saveStudyLog(result);
  return result;
}

function saveStudyLog(log, allowPersist = true) {
  if (!allowPersist) return;
  try {
    localStorage.setItem(STUDY_LOG_KEY, JSON.stringify(log));
  } catch {}
}

let audioCtx = null;
function playGentleChime(kind = 'alert', onRing = null) {
  try {
    if (typeof onRing === 'function') onRing(kind);
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;
    const notes = kind === 'done'
      ? [
          { freq: 523.25, start: 0, dur: 0.55, gain: 0.085 },
          { freq: 659.25, start: 0.16, dur: 0.65, gain: 0.09 },
          { freq: 783.99, start: 0.34, dur: 0.9, gain: 0.07 },
        ]
      : [
          { freq: 587.33, start: 0, dur: 0.36, gain: 0.065 },
          { freq: 659.25, start: 0.18, dur: 0.52, gain: 0.055 },
        ];
    for (const note of notes) {
      const osc = audioCtx.createOscillator();
      const overtone = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const overGain = audioCtx.createGain();
      osc.type = 'sine';
      overtone.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      overtone.frequency.setValueAtTime(note.freq * 2, now + note.start);
      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(note.gain, now + note.start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur);
      overGain.gain.setValueAtTime(0.0001, now + note.start);
      overGain.gain.exponentialRampToValueAtTime(note.gain * 0.18, now + note.start + 0.02);
      overGain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur * 0.6);
      osc.connect(gain);
      overtone.connect(overGain);
      overGain.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + note.start);
      overtone.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.05);
      overtone.stop(now + note.start + note.dur + 0.05);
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
    script.referrerPolicy = 'strict-origin-when-cross-origin';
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
  stopwatch: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 13l3-3"/><path d="M9 2h6M12 2v3M19 5l1.5 1.5"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5v14l11-7Z" fill="currentColor" stroke="none"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/></svg>',
  reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/></svg>',
  skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v14l9-7Z" fill="currentColor" stroke="none"/><path d="M18 5v14"/></svg>',
  volume: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>',
  muted: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4Z"/><path d="m16 9 5 6M21 9l-5 6"/></svg>',
  music: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l11-2v12"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.4 10.4 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17.7 17.7 0 0 0 2 12s4 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/></svg>',
};

export function initFocusPomodoro({
  getActiveSermon = () => null,
  getActiveTab = () => null,
  canDisplay = () => true,
  canPersist = () => true,
  onHide = () => {},
  notify = () => {},
  onStudyLogChange = () => {},
  settingsToggleSelector = '#setting-pomodoro-visible',
} = {}) {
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
  let elapsedStopwatchSec = 0;
  let elapsedManualBreakSec = 0;
  let dirtyStudySeconds = 0;
  let preAlertFired = false;
  let alertNoticeText = '';
  let alertNoticeTimeout = null;
  let screenFlashTimeout = null;
  let ytPlayer = null;
  let ytPlayerReady = false;
  let ytCurrentTrackId = '';
  let ytPlaying = false;
  let ytStatusText = '';
  let ytLoading = false;
  let ytPendingPlay = false;
  let ytCancelledLoad = false;
  let timerPaused = false;
  let ytPausedByTimer = false;
  let panelHideTimer = 0;

  // Active session tracker (strictly while timer/stopwatch is running)
  let activeTrackerSermonId = '';
  let activeSessionId = '';

  const currentPreset = () => config.presets.find(p => p.id === config.activePresetId) || config.presets[0];
  const isStopwatch = () => currentPreset()?.mode === 'stopwatch';
  const breakModeFor = (targetPhase, preset = currentPreset()) => {
    if (!preset || preset.mode === 'stopwatch') return 'disabled';
    if (targetPhase === 'short') return preset.shortBreakMode || 'timed';
    if (targetPhase === 'long') return preset.longBreakMode || 'timed';
    return 'timed';
  };
  const isBreakEnabled = (targetPhase, preset = currentPreset()) => breakModeFor(targetPhase, preset) !== 'disabled';
  const isManualBreak = (targetPhase = phase, preset = currentPreset()) => {
    if (!preset || preset.mode === 'stopwatch') return false;
    return (targetPhase === 'short' || targetPhase === 'long') && breakModeFor(targetPhase, preset) === 'manual';
  };
  const getNextBreakPhase = (preset = currentPreset(), nextCycleCount = completedFocusCycles + 1) => {
    if (!preset || preset.mode === 'stopwatch') return 'focus';
    const shortOn = isBreakEnabled('short', preset);
    const longOn = isBreakEnabled('long', preset);
    if (!shortOn && !longOn) return 'focus';
    const goLong = longOn && (nextCycleCount % Math.max(1, preset.cyclesBeforeLong) === 0);
    if (goLong) return 'long';
    if (shortOn) return 'short';
    return 'focus';
  };
  const phaseDurationSec = (targetPhase = phase) => {
    const p = currentPreset();
    if (p.mode === 'stopwatch') return 0;
    if (targetPhase === 'short') {
      if (breakModeFor('short', p) !== 'timed') return 0;
      return Math.max(1, p.shortBreakMin) * 60;
    }
    if (targetPhase === 'long') {
      if (breakModeFor('long', p) !== 'timed') return 0;
      return Math.max(1, p.longBreakMin) * 60;
    }
    return Math.max(1, p.focusMin) * 60;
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
        <div class="focus-panel-heading">
          <span class="focus-panel-badge" aria-hidden="true">${ICONS.timer}</span>
          <span class="focus-panel-title">Modo foco</span>
        </div>
        <div class="focus-panel-header-actions">
          <button type="button" class="focus-icon-btn" data-fp-hide-icon title="Ocultar ícone (reative em Configurações)" aria-label="Ocultar ícone do modo foco">${ICONS.eyeOff}</button>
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
      <span class="focus-fab-glow" aria-hidden="true"></span>
      <span class="focus-fab-icon" data-fp-fab-icon>${ICONS.timer}</span>
      <span class="focus-fab-time" data-fp-fab-time hidden></span>
      <span class="focus-fab-dot" aria-hidden="true"></span>
    </button>
  `;
  document.body.append(root);

  const panel = root.querySelector('#focus-pomodoro-panel');
  const body = root.querySelector('[data-fp-body]');
  const fab = root.querySelector('#focus-pomodoro-fab');
  const fabIcon = root.querySelector('[data-fp-fab-icon]');
  const fabTime = root.querySelector('[data-fp-fab-time]');

  const activeTrack = () => config.youtubeLinks.find(l => l.id === config.activeYoutubeId) || null;
  const shouldBeVisible = () => Boolean(config.showIcon && canDisplay());

  function syncSettingsCheckbox() {
    document.querySelectorAll(settingsToggleSelector).forEach(el => {
      if (el instanceof HTMLInputElement && el.type === 'checkbox') {
        el.checked = config.showIcon;
      }
    });
  }

  function applyVisibility() {
    const visible = shouldBeVisible();
    root.classList.toggle('is-hidden', !visible);
    if (!visible && isOpen) {
      setOpen(false, { immediate: true });
    }
    syncSettingsCheckbox();
  }

  function requestHideIcon() {
    setShowIcon(false);
    onHide(() => setShowIcon(true));
  }

  const screenFlash = document.createElement('div');
  screenFlash.className = 'focus-screen-flash';
  screenFlash.setAttribute('aria-hidden', 'true');
  document.body.append(screenFlash);

  function triggerScreenFlash(kind = 'alert') {
    if (screenFlashTimeout) window.clearTimeout(screenFlashTimeout);
    screenFlash.classList.remove('is-alert', 'is-done');
    void screenFlash.offsetWidth;
    screenFlash.classList.add(kind === 'done' ? 'is-done' : 'is-alert');
    screenFlashTimeout = window.setTimeout(() => {
      screenFlash.classList.remove('is-alert', 'is-done');
    }, kind === 'done' ? 2500 : 2300);
  }

  function clearAlertNotice() {
    if (alertNoticeTimeout) window.clearTimeout(alertNoticeTimeout);
    alertNoticeText = '';
    root.classList.remove('is-alerting');
    body.querySelector('.focus-ring-wrap')?.classList.remove('is-alerting');
    if (isOpen && activeTab === 'timer') renderTimerNotice();
  }

  function setAlertNotice(text, kind = 'alert') {
    alertNoticeText = text;
    if (alertNoticeTimeout) window.clearTimeout(alertNoticeTimeout);
    root.classList.add('is-alerting');
    body.querySelector('.focus-ring-wrap')?.classList.add('is-alerting');
    triggerScreenFlash(kind);
    alertNoticeTimeout = window.setTimeout(() => {
      alertNoticeText = '';
      root.classList.remove('is-alerting');
      body.querySelector('.focus-ring-wrap')?.classList.remove('is-alerting');
      if (isOpen && activeTab === 'timer') renderTimerNotice();
    }, 4500);
    if (isOpen && activeTab === 'timer') renderTimerNotice();
  }

  function renderTimerNotice() {
    const el = body.querySelector('[data-fp-notice]');
    if (!el) return;
    el.textContent = alertNoticeText;
    el.hidden = !alertNoticeText;
  }

  function currentClockSeconds() {
    if (isStopwatch()) return elapsedStopwatchSec;
    if (isManualBreak()) return elapsedManualBreakSec;
    return remainingSec;
  }

  function currentPhaseLabel() {
    if (isStopwatch()) return PHASE_LABELS.stopwatch;
    if (isManualBreak()) return `${PHASE_LABELS[phase]} · livre`;
    return PHASE_LABELS[phase];
  }

  function getCycleStatus() {
    const preset = currentPreset();
    const total = Math.max(1, Number(preset?.cyclesBeforeLong) || 4);
    const completedMod = completedFocusCycles % total;
    const isBreak = phase === 'short' || phase === 'long';
    const doneDots = isBreak
      ? (completedFocusCycles > 0 && completedMod === 0 ? total : completedMod)
      : completedMod;
    const currentNum = isBreak
      ? doneDots
      : Math.min(total, completedMod + 1);
    const label = isBreak
      ? `${doneDots}/${total} feitos`
      : `Ciclo ${currentNum}/${total}`;
    const title = isBreakEnabled('long', preset)
      ? 'Ciclos concluídos antes da pausa longa'
      : 'Contagem de ciclos até concluir a sessão';
    return { total, doneDots, currentNum, label, title };
  }

  function updateFab() {
    const sw = isStopwatch();
    const manual = isManualBreak();
    const active = sw
      ? (running || elapsedStopwatchSec > 0)
      : manual
        ? true
        : (running || remainingSec < phaseTotalSec);
    fab.classList.toggle('is-running', running || manual);
    fab.classList.toggle('is-break', !sw && phase !== 'focus');
    fab.classList.toggle('is-stopwatch', sw);
    fab.classList.toggle('is-compact-time', active);
    if (fabIcon) fabIcon.innerHTML = sw ? ICONS.stopwatch : ICONS.timer;
    fabTime.hidden = !active;
    if (active) fabTime.textContent = formatClock(currentClockSeconds());
    const label = active
      ? `${currentPhaseLabel()} · ${formatClock(currentClockSeconds())}`
      : 'Abrir modo foco e Pomodoro';
    fab.setAttribute('aria-label', label);
    fab.title = active ? `${label} (clique para abrir)` : 'Modo foco e Pomodoro';
  }

  function updateLiveTimerDom() {
    updateFab();
    if (!isOpen || activeTab !== 'timer') return;
    const sw = isStopwatch();
    const manual = isManualBreak();
    const clockEl = body.querySelector('[data-fp-clock]');
    if (clockEl) clockEl.textContent = formatClock(currentClockSeconds());
    const ringEl = body.querySelector('[data-fp-ring-progress]');
    if (ringEl) {
      const circumference = 2 * Math.PI * 52;
      if (sw) {
        const ratio = (elapsedStopwatchSec % 60) / 60;
        ringEl.style.strokeDashoffset = String(circumference * (1 - ratio));
      } else if (manual) {
        const ratio = (elapsedManualBreakSec % 60) / 60;
        ringEl.style.strokeDashoffset = String(circumference * (1 - ratio));
      } else {
        const ratio = phaseTotalSec > 0 ? Math.max(0, Math.min(1, remainingSec / phaseTotalSec)) : 0;
        ringEl.style.strokeDashoffset = String(circumference * (1 - ratio));
      }
    }
    const wrapEl = body.querySelector('.focus-ring-wrap');
    if (wrapEl) {
      wrapEl.classList.toggle('is-running', running);
      wrapEl.classList.toggle('is-alerting', Boolean(alertNoticeText));
    }
    const toggleBtn = body.querySelector('[data-fp-toggle]');
    if (toggleBtn) {
      const nextState = manual ? 'manual' : (running ? '1' : '0');
      if (toggleBtn.dataset.fpRunning !== nextState) {
        const actionLabel = manual
          ? 'Retomar foco'
          : (running ? 'Pausar cronômetro' : 'Iniciar cronômetro');
        const hintText = manual
          ? 'Clique ou toque para retomar'
          : (running ? 'Clique ou toque para pausar' : 'Clique ou toque para iniciar');
        toggleBtn.dataset.fpRunning = nextState;
        toggleBtn.setAttribute('aria-label', actionLabel);
        toggleBtn.setAttribute('aria-pressed', running && !manual ? 'true' : 'false');
        toggleBtn.title = actionLabel;
        const hintEl = body.querySelector('[data-fp-ring-hint]');
        if (hintEl) hintEl.textContent = hintText;
      }
    }
    const stopBtn = body.querySelector('[data-fp-stop]');
    if (stopBtn) stopBtn.disabled = isAtSessionStart();
    const studyStrip = body.querySelector('[data-fp-study-strip]');
    const studyLabel = body.querySelector('[data-fp-current-study-label]');
    const studyEl = body.querySelector('[data-fp-current-study]');
    if (studyStrip || studyEl) {
      const sermon = getActiveSermon();
      const hasSermon = Boolean(sermon?.id);
      if (studyStrip) studyStrip.hidden = !hasSermon;
      if (studyLabel && hasSermon) {
        studyLabel.innerHTML = `Foco em <strong>${escapeHtml(sermon.title || 'Sermão atual')}</strong>`;
      }
      if (studyEl) {
        const total = hasSermon ? getDisplayedSermonTotal(studyLog[sermon.id]) : 0;
        studyEl.textContent = hasSermon ? formatStudyDuration(total) : '';
      }
    }
    const statusDot = body.querySelector('[data-fp-phase-label]');
    if (statusDot) statusDot.textContent = currentPhaseLabel();
    const cycleCountEl = body.querySelector('[data-fp-cycle-count]');
    if (cycleCountEl && !sw) {
      const cs = getCycleStatus();
      if (cycleCountEl.textContent !== cs.label) cycleCountEl.textContent = cs.label;
      const dotsWrap = body.querySelector('[data-fp-cycle-dots]');
      if (dotsWrap) {
        dotsWrap.querySelectorAll('i').forEach((dot, idx) => {
          dot.classList.toggle('is-done', idx < cs.doneDots);
        });
      }
    }
  }

  function getDisplayedSermonTotal(entry) {
    if (!entry) return 0;
    return Math.max(0, Number(entry.focusSeconds) || 0);
  }

  function ensureSermonEntry(sermon) {
    const key = String(sermon.id);
    if (!studyLog[key]) {
      studyLog[key] = normalizeStudyEntry({ titleSnapshot: sermon.title || 'Sermão sem título' });
    }
    if (sermon.title) {
      studyLog[key].titleSnapshot = String(sermon.title).slice(0, 100);
    }
    return studyLog[key];
  }

  function ensureActiveSession(entry, nowMs) {
    const today = localDayKey(new Date(nowMs));
    let session = entry.sessionLogs.find(s => s.id === activeSessionId);
    const lastEnded = session?.endedAt ? Date.parse(session.endedAt) : 0;
    const isSameSession = session
      && session.date === today
      && (!lastEnded || nowMs - lastEnded <= SESSION_GAP_MS);
    if (!isSameSession) {
      const nowIso = new Date(nowMs).toISOString();
      session = {
        id: makeId('sess'),
        date: today,
        startedAt: nowIso,
        endedAt: nowIso,
        activeSeconds: 0,
        focusSeconds: 0,
        pomodoroCycles: 0,
        byTab: {},
        tabLabels: {},
      };
      activeSessionId = session.id;
      entry.sessionLogs.unshift(session);
      if (entry.sessionLogs.length > MAX_SESSION_LOGS) {
        entry.sessionLogs = entry.sessionLogs.slice(0, MAX_SESSION_LOGS);
      }
      entry.sessions = entry.sessionLogs.length;
    }
    return session;
  }

  function flushStudyLog() {
    if (dirtyStudySeconds > 0) {
      dirtyStudySeconds = 0;
      saveStudyLog(studyLog, canPersist());
      onStudyLogChange();
    }
  }

  function recordActiveSermonTime(deltaSec) {
    if (!running || deltaSec <= 0) return;
    const sermon = getActiveSermon();
    if (!sermon?.id) return;
    const sermonId = String(sermon.id);
    if (sermonId !== activeTrackerSermonId) {
      if (activeTrackerSermonId) flushStudyLog();
      activeTrackerSermonId = sermonId;
      activeSessionId = '';
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const entry = ensureSermonEntry(sermon);
    const session = ensureActiveSession(entry, nowMs);
    const tab = getActiveTab();
    const tabId = String(tab?.id || 'editor');
    const tabLabel = String(tab?.label || 'Editor').slice(0, 48);

    entry.lastStudiedAt = nowIso;
    session.endedAt = nowIso;
    entry.focusSeconds = (entry.focusSeconds || 0) + deltaSec;
    entry.activeSeconds = entry.focusSeconds;
    entry.totalSeconds = entry.focusSeconds;
    session.focusSeconds = (session.focusSeconds || 0) + deltaSec;
    session.activeSeconds = session.focusSeconds;
    entry.byTab[tabId] = (entry.byTab[tabId] || 0) + deltaSec;
    entry.tabLabels[tabId] = tabLabel;
    session.byTab[tabId] = (session.byTab[tabId] || 0) + deltaSec;
    session.tabLabels[tabId] = tabLabel;
    dirtyStudySeconds += deltaSec;

    if (dirtyStudySeconds >= 15) {
      flushStudyLog();
    }
  }

  function bumpStudySession() {
    const sermon = getActiveSermon();
    if (!sermon?.id) return;
    const nowMs = Date.now();
    const entry = ensureSermonEntry(sermon);
    const session = ensureActiveSession(entry, nowMs);
    session.pomodoroCycles = (session.pomodoroCycles || 0) + 1;
    session.endedAt = new Date(nowMs).toISOString();
    entry.lastStudiedAt = session.endedAt;
    saveStudyLog(studyLog, canPersist());
    onStudyLogChange();
  }

  let ytDuckTimer = null;
  let ytDuckRampTimer = null;

  function cancelYouTubeDuck() {
    if (ytDuckTimer) { window.clearTimeout(ytDuckTimer); ytDuckTimer = null; }
    if (ytDuckRampTimer) { window.clearInterval(ytDuckRampTimer); ytDuckRampTimer = null; }
  }

  function rampYouTubeVolume(fromVol, toVol, durationMs, onDone) {
    if (ytDuckRampTimer) { window.clearInterval(ytDuckRampTimer); ytDuckRampTimer = null; }
    const steps = 6;
    const stepMs = Math.max(25, Math.round(durationMs / steps));
    let current = 0;
    ytDuckRampTimer = window.setInterval(() => {
      current += 1;
      if (!ytPlayer || !ytPlayerReady || config.audioMuted) {
        cancelYouTubeDuck();
        return;
      }
      const next = Math.round(fromVol + ((toVol - fromVol) * current) / steps);
      try { ytPlayer.setVolume(Math.max(0, Math.min(100, next))); } catch {}
      if (current >= steps) {
        window.clearInterval(ytDuckRampTimer);
        ytDuckRampTimer = null;
        if (typeof onDone === 'function') onDone();
      }
    }, stepMs);
  }

  function duckYouTubeVolume(kind = 'alert') {
    if (!ytPlayer || !ytPlayerReady || !ytPlaying || config.audioMuted) return;
    const baseVol = Math.max(0, Math.min(100, Number(config.audioVolume) || 0));
    if (baseVol <= 8) return;
    const targetDuck = Math.max(4, Math.round(baseVol * 0.22));
    const holdMs = kind === 'done' ? 1900 : 1400;
    cancelYouTubeDuck();
    rampYouTubeVolume(baseVol, targetDuck, 180);
    ytDuckTimer = window.setTimeout(() => {
      ytDuckTimer = null;
      if (!ytPlayer || !ytPlayerReady || config.audioMuted) return;
      const restoreVol = Math.max(0, Math.min(100, Number(config.audioVolume) || 0));
      rampYouTubeVolume(targetDuck, restoreVol, 520);
    }, holdMs);
  }

  function syncYouTubeVolume() {
    cancelYouTubeDuck();
    if (!ytPlayer || !ytPlayerReady) return;
    try {
      if (config.audioMuted) ytPlayer.mute();
      else {
        ytPlayer.unMute();
        ytPlayer.setVolume(config.audioVolume);
      }
    } catch {}
  }

  function loadAndControlTrack(track, shouldPlay, { skipRender = false } = {}) {
    if (!track) return;
    ytPendingPlay = shouldPlay;
    ytCancelledLoad = false;
    ytStatusText = shouldPlay ? 'Carregando áudio…' : '';
    if (isOpen) {
      if (skipRender && activeTab === 'timer') updateMiniPlayerDom();
      else renderPanel();
    }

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
        if (isOpen) {
          if (skipRender && activeTab === 'timer') updateMiniPlayerDom();
          else renderPanel();
        }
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
        const pageOrigin = /^https?:$/i.test(window.location.protocol) ? window.location.origin : '';
        const playerVars = {
          autoplay: ytPendingPlay ? 1 : 0,
          controls: 0,
          disablekb: 1,
          enablejsapi: 1,
          fs: 0,
          playsinline: 1,
          rel: 0,
        };
        if (pageOrigin) playerVars.origin = pageOrigin;
        if (track.kind === 'playlist') {
          playerVars.listType = 'playlist';
          playerVars.list = track.listId;
        }
        const hostEl = document.getElementById('focus-yt-player-host');
        let attachedIframe = false;
        if (hostEl && hostEl.tagName !== 'IFRAME') {
          const embedBase = track.kind === 'playlist'
            ? 'https://www.youtube-nocookie.com/embed/videoseries'
            : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(track.videoId)}`;
          const params = new URLSearchParams();
          for (const [key, value] of Object.entries(playerVars)) {
            if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
          }
          const iframe = document.createElement('iframe');
          iframe.id = 'focus-yt-player-host';
          iframe.width = '1';
          iframe.height = '1';
          iframe.title = 'Áudio do YouTube';
          iframe.setAttribute('frameborder', '0');
          iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
          iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
          iframe.referrerPolicy = 'strict-origin-when-cross-origin';
          iframe.src = `${embedBase}?${params.toString()}`;
          hostEl.replaceWith(iframe);
          attachedIframe = true;
        } else if (hostEl?.tagName === 'IFRAME') {
          hostEl.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
          hostEl.referrerPolicy = 'strict-origin-when-cross-origin';
          attachedIframe = true;
        }
        const events = {
          onReady: () => {
            ytPlayerReady = true;
            ytCurrentTrackId = track.id;
            syncYouTubeVolume();
            if (ytPendingPlay) {
              try { ytPlayer.playVideo(); } catch {}
            } else {
              ytStatusText = '';
            }
            if (isOpen) {
              if (activeTab === 'timer') updateMiniPlayerDom();
              else renderPanel();
            }
          },
          onStateChange: event => {
            if (!window.YT?.PlayerState) return;
            if (event.data === window.YT.PlayerState.PLAYING) {
              // Parado enquanto ainda carregava: o YouTube pode começar a tocar depois do pedido de pausa.
              if (ytCancelledLoad) {
                ytCancelledLoad = false;
                try { ytPlayer.pauseVideo(); } catch {}
                return;
              }
              ytPlaying = true;
              ytPendingPlay = false;
              ytStatusText = '';
            } else if (event.data === window.YT.PlayerState.PAUSED) {
              ytPlaying = false;
              ytPendingPlay = false;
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
          onError: event => {
            ytPlaying = false;
            const code = Number(event?.data);
            if (code === 153) {
              ytStatusText = 'O YouTube recusou a incorporação (Erro 153). Recarregue o app e tente novamente.';
            } else if (code === 101 || code === 150) {
              ytStatusText = 'O proprietário deste vídeo não permite reprodução incorporada.';
            } else if (code === 100) {
              ytStatusText = 'Vídeo não encontrado ou privado no YouTube.';
            } else {
              ytStatusText = 'Vídeo indisponível para reprodução incorporada.';
            }
            if (isOpen) renderPanel();
          },
        };
        ytPlayer = new YT.Player('focus-yt-player-host', attachedIframe ? { events } : {
          height: '1',
          width: '1',
          videoId: track.kind === 'video' ? track.videoId : undefined,
          playerVars,
          events,
        });
        try {
          const frame = ytPlayer?.getIframe?.();
          if (frame) {
            frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
            frame.referrerPolicy = 'strict-origin-when-cross-origin';
          }
        } catch {}
      })
      .catch(err => {
        ytLoading = false;
        ytPlaying = false;
        ytStatusText = err?.message || 'Erro ao carregar áudio do YouTube.';
        if (isOpen) renderPanel();
      });
  }

  function stopYouTube() {
    if (ytPendingPlay && !ytPlaying) ytCancelledLoad = true;
    ytPendingPlay = false;
    if (ytPlayer && ytPlayerReady) {
      try { ytPlayer.pauseVideo(); } catch {}
    }
    if (ytPlaying) {
      ytPlaying = false;
    }
    if (ytStatusText === 'Carregando áudio…') ytStatusText = '';
    if (isOpen && activeTab === 'timer') updateMiniPlayerDom();
  }

  function isYouTubeActive() {
    if (ytPlaying || ytPendingPlay) return true;
    try {
      const state = ytPlayer?.getPlayerState?.();
      const ps = window.YT?.PlayerState;
      return Boolean(ps && typeof state === 'number' && (state === ps.PLAYING || state === ps.BUFFERING));
    } catch {
      return false;
    }
  }

  // "Continuar música mesmo quando pausado" vale só para a pausa; ao encerrar, a música sempre para.
  function pauseYouTubeIfNeeded({ fromPause = false } = {}) {
    if (currentPreset().keepMusicWhenPaused) return;
    const wasActive = isYouTubeActive();
    if (fromPause && wasActive) ytPausedByTimer = true;
    stopYouTube();
  }

  function startYouTubeIfConfigured() {
    const track = activeTrack();
    if (!track) return;
    if (!ytPlaying) {
      loadAndControlTrack(track, true, { skipRender: true });
    }
  }

  function toggleYouTubePlayback() {
    const track = activeTrack();
    if (!track) {
      activeTab = 'media';
      renderPanel();
      return;
    }
    ytPausedByTimer = false;
    if (ytPlaying || ytPendingPlay) {
      stopYouTube();
    } else {
      loadAndControlTrack(track, true);
    }
  }

  function updateMiniPlayerDom() {
    const btn = body.querySelector('[data-fp-yt-toggle]');
    if (btn) {
      const activePlay = ytPlaying ? '1' : '0';
      if (btn.dataset.fpYtPlaying !== activePlay) {
        btn.dataset.fpYtPlaying = activePlay;
        btn.innerHTML = ytPlaying ? ICONS.pause : ICONS.play;
        btn.setAttribute('aria-label', ytPlaying ? 'Pausar áudio' : 'Tocar áudio');
      }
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

  function switchPhase(nextPhase, { fromCompletion = false, autoStart = null, ended = false } = {}) {
    const timerEnded = ended || running;
    timerPaused = false;
    ytPausedByTimer = false;
    flushStudyLog();
    if (!fromCompletion) clearAlertNotice();
    if (isStopwatch()) {
      phase = 'focus';
      phaseTotalSec = 0;
      remainingSec = 0;
      elapsedStopwatchSec = 0;
      elapsedManualBreakSec = 0;
      preAlertFired = false;
      running = Boolean(autoStart);
      if (running) {
        lastTickMs = Date.now();
        ensureInterval();
      } else {
        stopInterval();
        if (timerEnded) stopYouTube();
        else pauseYouTubeIfNeeded();
      }
      updateFab();
      if (isOpen) renderPanel();
      return;
    }
    const preset = currentPreset();
    const resolvedPhase = (nextPhase === 'short' || nextPhase === 'long') && !isBreakEnabled(nextPhase, preset)
      ? 'focus'
      : nextPhase;
    phase = resolvedPhase;
    const manual = isManualBreak(phase, preset);
    elapsedManualBreakSec = 0;
    phaseTotalSec = phaseDurationSec(phase);
    remainingSec = phaseTotalSec;
    preAlertFired = false;
    const shouldStart = manual
      ? true
      : (autoStart !== null ? autoStart : Boolean(fromCompletion));
    running = shouldStart;
    if (running) {
      lastTickMs = Date.now();
      ensureInterval();
      if (!manual && phase === 'focus') startYouTubeIfConfigured();
    } else {
      stopInterval();
      if (timerEnded) stopYouTube();
      else pauseYouTubeIfNeeded();
    }
    updateFab();
    if (isOpen) renderPanel();
  }

  function advanceAfterComplete() {
    playGentleChime('done', duckYouTubeVolume);
    const preset = currentPreset();
    const longOn = isBreakEnabled('long', preset);
    const targetCycles = Math.max(1, Number(preset.cyclesBeforeLong) || 4);
    if (phase === 'focus') {
      bumpStudySession();
      completedFocusCycles += 1;
      if (!longOn && completedFocusCycles >= targetCycles) {
        completedFocusCycles = 0;
        const msg = targetCycles === 1
          ? 'Ciclo concluído! Sessão finalizada.'
          : `Todos os ${targetCycles} ciclos concluídos! Sessão finalizada.`;
        setAlertNotice(msg, 'done');
        notify(msg);
        switchPhase('focus', { fromCompletion: true, autoStart: false, ended: true });
        return;
      }
      const next = getNextBreakPhase(preset, completedFocusCycles);
      if (next === 'focus') {
        const msg = 'Foco concluído. Novo ciclo pronto.';
        setAlertNotice(msg, 'done');
        notify(msg);
        switchPhase('focus', { fromCompletion: true, autoStart: true });
        return;
      }
      const isManual = isManualBreak(next, preset);
      const msg = isManual
        ? `Foco concluído. ${PHASE_LABELS[next]} livre — retome manualmente quando estiver pronto.`
        : (next === 'long' ? 'Foco concluído. Hora da pausa longa.' : 'Foco concluído. Hora de uma pausa curta.');
      setAlertNotice(msg, 'done');
      notify(msg);
      switchPhase(next, { fromCompletion: true, autoStart: true });
    } else {
      const msg = 'Pausa finalizada. Voltando ao foco.';
      setAlertNotice(msg, 'done');
      notify(msg);
      switchPhase('focus', { fromCompletion: true, autoStart: true });
    }
  }

  function tick({ allowComplete = true } = {}) {
    if (!running) return;
    const now = Date.now();
    const elapsed = (now - lastTickMs) / 1000;
    if (elapsed <= 0) return;
    lastTickMs = now;

    if (isStopwatch()) {
      elapsedStopwatchSec += elapsed;
      recordActiveSermonTime(elapsed);
      if (allowComplete) updateLiveTimerDom();
      return;
    }

    if (isManualBreak()) {
      elapsedManualBreakSec += elapsed;
      if (allowComplete) updateLiveTimerDom();
      return;
    }

    remainingSec = Math.max(0, remainingSec - elapsed);
    if (phase === 'focus') {
      recordActiveSermonTime(elapsed);
    }

    if (!allowComplete) return;

    const alertSec = currentPreset().alertBeforeEndSec;
    if (alertSec > 0 && !preAlertFired && remainingSec > 0 && remainingSec <= alertSec && phaseTotalSec > alertSec) {
      preAlertFired = true;
      playGentleChime('alert', duckYouTubeVolume);
      const nextAfterFocus = getNextBreakPhase(currentPreset(), completedFocusCycles + 1);
      const label = phase === 'focus'
        ? (nextAfterFocus === 'focus' ? 'fim do ciclo' : 'pausa')
        : 'fim da pausa';
      setAlertNotice(`${formatClock(remainingSec)} para ${label}`, 'alert');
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
    tickTimer = window.setInterval(() => tick(), 250);
  }

  function toggleTimer() {
    if (isManualBreak()) {
      switchPhase('focus', { autoStart: true });
      return;
    }
    clearAlertNotice();
    if (running) {
      tick({ allowComplete: false });
      running = false;
      timerPaused = true;
      stopInterval();
      flushStudyLog();
      pauseYouTubeIfNeeded({ fromPause: true });
    } else {
      const resuming = timerPaused;
      timerPaused = false;
      const shouldResumeMusic = ytPausedByTimer;
      ytPausedByTimer = false;
      if (!isStopwatch() && remainingSec <= 0) {
        remainingSec = phaseDurationSec(phase);
        phaseTotalSec = remainingSec;
        preAlertFired = false;
      }
      running = true;
      lastTickMs = Date.now();
      ensureInterval();
      if (!resuming || shouldResumeMusic) {
        startYouTubeIfConfigured();
      }
    }
    updateLiveTimerDom();
  }

  function isAtSessionStart() {
    if (running) return false;
    if (isStopwatch()) return elapsedStopwatchSec <= 0;
    return phase === 'focus' && completedFocusCycles === 0 && remainingSec >= phaseTotalSec;
  }

  function resetTimer() {
    flushStudyLog();
    clearAlertNotice();
    activeSessionId = '';
    running = false;
    timerPaused = false;
    ytPausedByTimer = false;
    stopInterval();
    if (isStopwatch()) {
      elapsedStopwatchSec = 0;
    } else if (isManualBreak()) {
      elapsedManualBreakSec = 0;
    } else {
      phaseTotalSec = phaseDurationSec(phase);
      remainingSec = phaseTotalSec;
    }
    preAlertFired = false;
    stopYouTube();
    updateLiveTimerDom();
  }

  function stopTimer() {
    flushStudyLog();
    clearAlertNotice();
    activeSessionId = '';
    running = false;
    timerPaused = false;
    ytPausedByTimer = false;
    completedFocusCycles = 0;
    elapsedStopwatchSec = 0;
    elapsedManualBreakSec = 0;
    phase = 'focus';
    phaseTotalSec = phaseDurationSec('focus');
    remainingSec = phaseTotalSec;
    preAlertFired = false;
    stopInterval();
    stopYouTube();
    updateFab();
    if (isOpen) renderPanel();
  }

  function renderTimerTab() {
    const preset = currentPreset();
    const sw = isStopwatch();
    const manual = isManualBreak();
    const shortOn = !sw && isBreakEnabled('short', preset);
    const longOn = !sw && isBreakEnabled('long', preset);
    const enabledPhases = ['focus', ...(shortOn ? ['short'] : []), ...(longOn ? ['long'] : [])];
    const hasBreaks = shortOn || longOn;
    const track = activeTrack();
    const sermon = getActiveSermon();
    const sermonSeconds = sermon?.id ? getDisplayedSermonTotal(studyLog[sermon.id]) : 0;
    const circumference = 2 * Math.PI * 52;
    const ratio = sw
      ? (elapsedStopwatchSec % 60) / 60
      : manual
        ? (elapsedManualBreakSec % 60) / 60
        : (phaseTotalSec > 0 ? Math.max(0, Math.min(1, remainingSec / phaseTotalSec)) : 0);
    const dashOffset = circumference * (1 - ratio);
    const cycleStatus = getCycleStatus();
    const showCycleDots = !sw && cycleStatus.total <= 8;

    const ringState = manual ? 'manual' : (running ? '1' : '0');
    const ringActionLabel = manual
      ? 'Retomar foco'
      : (running ? 'Pausar cronômetro' : 'Iniciar cronômetro');
    const ringHintText = manual
      ? 'Clique ou toque para retomar'
      : (running ? 'Clique ou toque para pausar' : 'Clique ou toque para iniciar');

    body.innerHTML = `
      ${!hasBreaks ? '' : `
        <div class="focus-phase-row" role="group" aria-label="Fase atual">
          ${enabledPhases.map(p => `
            <button type="button" class="focus-phase-chip${phase === p ? ' is-active' : ''}" data-fp-phase="${p}">${PHASE_LABELS[p]}</button>
          `).join('')}
        </div>
      `}
      <button type="button" class="focus-ring-wrap focus-ring-btn${running ? ' is-running' : ''}${sw ? ' is-stopwatch' : ''}${alertNoticeText ? ' is-alerting' : ''}" data-fp-toggle data-fp-running="${ringState}" aria-label="${ringActionLabel}" aria-pressed="${running && !manual ? 'true' : 'false'}" title="${ringActionLabel}">
        <svg class="focus-ring" viewBox="0 0 124 124" aria-hidden="true">
          <circle class="focus-ring-inner" cx="62" cy="62" r="44" />
          <circle class="focus-ring-track" cx="62" cy="62" r="52" />
          <circle class="focus-ring-progress${!sw && phase !== 'focus' ? ' is-break' : ''}${sw ? ' is-stopwatch' : ''}" data-fp-ring-progress cx="62" cy="62" r="52"
            stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}" />
        </svg>
        <span class="focus-ring-center">
          <strong class="focus-clock" data-fp-clock>${formatClock(currentClockSeconds())}</strong>
          <span class="focus-phase-sub" data-fp-phase-label>${currentPhaseLabel()}</span>
          ${sw ? '' : `
            <span class="focus-cycle-count" data-fp-cycle-count title="${cycleStatus.title}">${cycleStatus.label}</span>
            ${showCycleDots ? `
              <span class="focus-cycle-dots" data-fp-cycle-dots title="${cycleStatus.title}">
                ${Array.from({ length: cycleStatus.total }, (_, i) => `<i class="${i < cycleStatus.doneDots ? 'is-done' : ''}"></i>`).join('')}
              </span>
            ` : ''}
          `}
        </span>
      </button>
      <p class="focus-ring-hint" data-fp-ring-hint aria-hidden="true">${ringHintText}</p>
      <p class="focus-alert-notice" data-fp-notice role="status" ${alertNoticeText ? '' : 'hidden'}>${escapeHtml(alertNoticeText)}</p>
      <div class="focus-controls">
        <button type="button" class="focus-control-btn" data-fp-reset title="${sw ? 'Zerar cronômetro' : 'Reiniciar ciclo atual'}" aria-label="${sw ? 'Zerar cronômetro' : 'Reiniciar ciclo atual'}">${ICONS.reset}</button>
        ${sw ? '' : `<button type="button" class="focus-control-btn focus-control-stop" data-fp-stop title="Encerrar e zerar sessão" aria-label="Encerrar e zerar sessão"${isAtSessionStart() ? ' disabled' : ''}>${ICONS.stop}</button>`}
        ${!hasBreaks ? '' : `<button type="button" class="focus-control-btn" data-fp-skip title="Avançar para próxima fase" aria-label="Avançar">${ICONS.skip}</button>`}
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
          <button type="button" class="focus-icon-btn" data-fp-yt-toggle data-fp-yt-playing="${ytPlaying ? '1' : '0'}" aria-label="${ytPlaying ? 'Pausar áudio' : 'Tocar áudio'}">${ytPlaying ? ICONS.pause : ICONS.play}</button>
          <button type="button" class="focus-icon-btn" data-fp-yt-mute aria-label="${config.audioMuted ? 'Ativar som' : 'Silenciar'}">${config.audioMuted ? ICONS.muted : ICONS.volume}</button>
        ` : `<button type="button" class="focus-text-btn" data-fp-open-media>Adicionar</button>`}
      </div>
      ${ytStatusText ? `<p class="focus-muted-note" data-fp-yt-status>${escapeHtml(ytStatusText)}</p>` : '<p class="focus-muted-note" data-fp-yt-status hidden></p>'}
      <div class="focus-study-strip" data-fp-study-strip${sermon?.id ? '' : ' hidden'}>
        <span data-fp-current-study-label title="Tempo contabilizado somente com o timer ou cronômetro ligado.">${sermon?.id ? `Foco em <strong>${escapeHtml(sermon.title || 'Sermão atual')}</strong>` : ''}</span>
        <strong data-fp-current-study>${sermon?.id ? formatStudyDuration(sermonSeconds) : ''}</strong>
      </div>
    `;

    body.querySelectorAll('[data-fp-phase]').forEach(btn => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.fpPhase;
        if (!next || next === phase) return;
        switchPhase(next, { autoStart: running });
      });
    });
    body.querySelector('[data-fp-toggle]')?.addEventListener('click', toggleTimer);
    body.querySelector('[data-fp-reset]')?.addEventListener('click', resetTimer);
    body.querySelector('[data-fp-stop]')?.addEventListener('click', stopTimer);
    body.querySelector('[data-fp-skip]')?.addEventListener('click', () => {
      const p = currentPreset();
      if (phase === 'focus') {
        const next = getNextBreakPhase(p, completedFocusCycles + 1);
        switchPhase(next, { autoStart: true });
      } else {
        switchPhase('focus', { autoStart: true });
      }
    });
    body.querySelector('[data-fp-preset-select]')?.addEventListener('change', event => {
      config.activePresetId = event.target.value;
      saveConfig(config, canPersist());
      completedFocusCycles = 0;
      switchPhase('focus', { autoStart: false });
    });
    body.querySelector('[data-fp-yt-toggle]')?.addEventListener('click', toggleYouTubePlayback);
    body.querySelector('[data-fp-yt-mute]')?.addEventListener('click', () => {
      config.audioMuted = !config.audioMuted;
      saveConfig(config, canPersist());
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
    const sw = preset.mode === 'stopwatch';
    const shortMode = preset.shortBreakMode || 'timed';
    const longMode = preset.longBreakMode || 'timed';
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
        <label class="focus-field">
          <span>Modo</span>
          <select name="mode" data-fp-mode-select>
            <option value="pomodoro"${sw ? '' : ' selected'}>Pomodoro (com pausas)</option>
            <option value="stopwatch"${sw ? ' selected' : ''}>Apenas cronômetro (sem intervalos)</option>
          </select>
        </label>
        <div class="focus-pomodoro-only"${sw ? ' hidden' : ''}>
          <div class="focus-field-grid">
            <label class="focus-field">
              <span>Foco (min)</span>
              <input name="focusMin" type="number" min="1" max="180" value="${preset.focusMin || 25}"${sw ? '' : ' required'}>
            </label>
            <label class="focus-field" data-fp-cycles-field>
              <span data-fp-cycles-label>${longMode === 'disabled' ? 'Total de ciclos' : 'Ciclos p/ pausa longa'}</span>
              <input name="cyclesBeforeLong" type="number" min="1" max="12" value="${preset.cyclesBeforeLong || 4}"${sw ? '' : ' required'}>
            </label>
          </div>
          <div class="focus-break-config">
            <label class="focus-field">
              <span>Pausa curta</span>
              <div class="focus-break-control-row">
                <select name="shortBreakMode" data-fp-break-mode="short">
                  <option value="timed"${shortMode === 'timed' ? ' selected' : ''}>Com tempo</option>
                  <option value="manual"${shortMode === 'manual' ? ' selected' : ''}>Sem tempo (manual)</option>
                  <option value="disabled"${shortMode === 'disabled' ? ' selected' : ''}>Desabilitada</option>
                </select>
                <input name="shortBreakMin" type="number" min="1" max="60" value="${preset.shortBreakMin || 5}" aria-label="Minutos de pausa curta" data-fp-break-min="short"${shortMode === 'timed' ? '' : ' hidden'}>
              </div>
              <small class="focus-break-hint" data-fp-break-hint="short"${shortMode === 'manual' ? '' : ' hidden'}>Retome o foco manualmente quando terminar a pausa.</small>
            </label>
            <label class="focus-field">
              <span>Pausa longa</span>
              <div class="focus-break-control-row">
                <select name="longBreakMode" data-fp-break-mode="long">
                  <option value="timed"${longMode === 'timed' ? ' selected' : ''}>Com tempo</option>
                  <option value="manual"${longMode === 'manual' ? ' selected' : ''}>Sem tempo (manual)</option>
                  <option value="disabled"${longMode === 'disabled' ? ' selected' : ''}>Desabilitada</option>
                </select>
                <input name="longBreakMin" type="number" min="1" max="90" value="${preset.longBreakMin || 15}" aria-label="Minutos de pausa longa" data-fp-break-min="long"${longMode === 'timed' ? '' : ' hidden'}>
              </div>
              <small class="focus-break-hint" data-fp-break-hint="long"${longMode === 'manual' ? '' : ' hidden'}>Retome o foco manualmente quando terminar a pausa.</small>
            </label>
          </div>
          <label class="focus-field">
            <span>Alerta antes do fim (segundos · 0 desativa)</span>
            <input name="alertBeforeEndSec" type="number" min="0" max="900" step="1" value="${preset.alertBeforeEndSec || 0}">
          </label>
        </div>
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
        <small>Reative em Configurações.</small>
      </div>
    `;

    const syncSchemeVisibility = () => {
      const modeSelect = body.querySelector('[data-fp-mode-select]');
      const isSw = modeSelect?.value === 'stopwatch';
      const only = body.querySelector('.focus-pomodoro-only');
      if (only) only.hidden = isSw;
      const focusInput = body.querySelector('input[name="focusMin"]');
      if (focusInput) focusInput.required = !isSw;
      const longModeSel = body.querySelector('[data-fp-break-mode="long"]');
      const cyclesLabel = body.querySelector('[data-fp-cycles-label]');
      const cyclesInput = body.querySelector('input[name="cyclesBeforeLong"]');
      if (cyclesLabel) {
        cyclesLabel.textContent = longModeSel?.value === 'disabled' ? 'Total de ciclos' : 'Ciclos p/ pausa longa';
      }
      if (cyclesInput) cyclesInput.required = !isSw;
      for (const kind of ['short', 'long']) {
        const sel = body.querySelector(`[data-fp-break-mode="${kind}"]`);
        const minInp = body.querySelector(`[data-fp-break-min="${kind}"]`);
        const hint = body.querySelector(`[data-fp-break-hint="${kind}"]`);
        const val = sel?.value || 'timed';
        if (minInp) {
          minInp.hidden = val !== 'timed';
          minInp.required = !isSw && val === 'timed';
        }
        if (hint) hint.hidden = val !== 'manual';
      }
    };

    body.querySelector('[data-fp-edit-select]')?.addEventListener('change', event => {
      config.activePresetId = event.target.value;
      saveConfig(config, canPersist());
      switchPhase('focus', { autoStart: false });
      activeTab = 'schemes';
      renderPanel();
    });
    body.querySelector('[data-fp-mode-select]')?.addEventListener('change', syncSchemeVisibility);
    body.querySelectorAll('[data-fp-break-mode]').forEach(sel => {
      sel.addEventListener('change', syncSchemeVisibility);
    });
    body.querySelector('[data-fp-add-preset]')?.addEventListener('click', () => {
      const next = normalizePreset({
        id: makeId('preset'),
        name: `Esquema ${config.presets.length + 1}`,
        mode: 'pomodoro',
        focusMin: 25,
        shortBreakMode: 'timed',
        shortBreakMin: 5,
        longBreakMode: 'timed',
        longBreakMin: 15,
        cyclesBeforeLong: 4,
        startPaused: false,
        keepMusicWhenPaused: false,
        alertBeforeEndSec: 60,
      });
      config.presets.push(next);
      config.activePresetId = next.id;
      saveConfig(config, canPersist());
      renderSchemesTab();
    });
    body.querySelector('[data-fp-del-preset]')?.addEventListener('click', () => {
      if (config.presets.length <= 1) return;
      config.presets = config.presets.filter(p => p.id !== preset.id);
      config.activePresetId = config.presets[0].id;
      saveConfig(config, canPersist());
      switchPhase('focus', { autoStart: false });
      activeTab = 'schemes';
      renderPanel();
    });
    body.querySelector('[data-fp-scheme-form]')?.addEventListener('submit', event => {
      event.preventDefault();
      const fd = new FormData(event.currentTarget);
      const updated = normalizePreset({
        id: preset.id,
        name: fd.get('name'),
        mode: fd.get('mode'),
        focusMin: fd.get('focusMin'),
        shortBreakMode: fd.get('shortBreakMode'),
        shortBreakMin: fd.get('shortBreakMin') || preset.shortBreakMin || 5,
        longBreakMode: fd.get('longBreakMode'),
        longBreakMin: fd.get('longBreakMin') || preset.longBreakMin || 15,
        cyclesBeforeLong: fd.get('cyclesBeforeLong') || preset.cyclesBeforeLong || 4,
        alertBeforeEndSec: fd.get('alertBeforeEndSec'),
        startPaused: false,
        keepMusicWhenPaused: fd.get('keepMusicWhenPaused') === 'on',
      });
      config.presets = config.presets.map(p => (p.id === preset.id ? updated : p));
      saveConfig(config, canPersist());
      if ((phase === 'short' || phase === 'long') && !isBreakEnabled(phase, updated)) {
        switchPhase('focus', { autoStart: false });
      } else if (!running) {
        if (updated.mode === 'stopwatch') {
          elapsedStopwatchSec = 0;
        } else {
          phaseTotalSec = phaseDurationSec(phase);
          remainingSec = phaseTotalSec;
        }
        preAlertFired = false;
        updateFab();
      }
      notify(`Esquema “${updated.name}” salvo.`);
      activeTab = 'timer';
      renderPanel();
    });
    body.querySelector('[data-fp-hide-icon-inline]')?.addEventListener('click', requestHideIcon);
  }

  function renderMediaAndStudyTab() {
    const entries = Object.entries(studyLog)
      .filter(([, entry]) => entry && getDisplayedSermonTotal(entry) > 0)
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
                <small>${formatStudyDuration(getDisplayedSermonTotal(item))}${item.sessionLogs?.length ? ` · ${item.sessionLogs.length} ${item.sessionLogs.length === 1 ? 'sessão' : 'sessões'}` : ''}</small>
              </div>
              <button type="button" class="focus-icon-btn" data-fp-del-log="${escapeHtml(id)}" aria-label="Zerar registro">${ICONS.trash}</button>
            </div>
          `).join('') : '<p class="focus-empty">O tempo será registrado somente enquanto o timer ou cronômetro estiver ligado.</p>'}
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
      saveConfig(config, canPersist());
      ytStatusText = '';
      form.reset();
      renderMediaAndStudyTab();
    });
    body.querySelectorAll('[data-fp-yt-select]').forEach(btn => {
      btn.addEventListener('click', () => {
        config.activeYoutubeId = btn.dataset.fpYtSelect;
        saveConfig(config, canPersist());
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
            ytPausedByTimer = false;
            ytCurrentTrackId = '';
          }
        }
        saveConfig(config, canPersist());
        renderMediaAndStudyTab();
      });
    });
    body.querySelector('[data-fp-yt-mute]')?.addEventListener('click', () => {
      config.audioMuted = !config.audioMuted;
      saveConfig(config, canPersist());
      syncYouTubeVolume();
      renderMediaAndStudyTab();
    });
    body.querySelector('[data-fp-yt-volume]')?.addEventListener('input', event => {
      config.audioVolume = clampNum(event.target.value, 0, 100, config.audioVolume);
      if (config.audioVolume > 0 && config.audioMuted) config.audioMuted = false;
      saveConfig(config, canPersist());
      syncYouTubeVolume();
      const span = event.target.parentElement?.querySelector('span');
      if (span) span.textContent = `${config.audioVolume}%`;
    });
    body.querySelectorAll('[data-fp-del-log]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.fpDelLog;
        delete studyLog[sid];
        if (activeTrackerSermonId === sid) activeSessionId = '';
        saveStudyLog(studyLog, canPersist());
        onStudyLogChange();
        updateLiveTimerDom();
        renderMediaAndStudyTab();
      });
    });
    body.querySelector('[data-fp-clear-log]')?.addEventListener('click', () => {
      studyLog = {};
      dirtyStudySeconds = 0;
      activeSessionId = '';
      saveStudyLog(studyLog, canPersist());
      onStudyLogChange();
      updateLiveTimerDom();
      renderMediaAndStudyTab();
    });
  }

  function renderPanel({ animateTab = false } = {}) {
    root.querySelectorAll('[data-fp-tab]').forEach(tab => {
      const selected = tab.dataset.fpTab === activeTab;
      tab.classList.toggle('is-active', selected);
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
    if (activeTab === 'schemes') renderSchemesTab();
    else if (activeTab === 'media') renderMediaAndStudyTab();
    else renderTimerTab();
    if (animateTab) {
      body.classList.remove('is-tab-entering');
      void body.offsetWidth;
      body.classList.add('is-tab-entering');
    }
  }

  function setOpen(next, { immediate = false } = {}) {
    window.clearTimeout(panelHideTimer);
    isOpen = Boolean(next);
    fab.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    if (isOpen) {
      panel.hidden = false;
      body.classList.remove('is-tab-entering');
      renderPanel();
      requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.add('is-open')));
    } else {
      panel.classList.remove('is-open');
      if (immediate) {
        panel.hidden = true;
      } else {
        panelHideTimer = window.setTimeout(() => {
          if (!isOpen) panel.hidden = true;
        }, 250);
      }
    }
  }

  function setShowIcon(visible) {
    config.showIcon = Boolean(visible);
    saveConfig(config, canPersist());
    applyVisibility();
  }

  function reloadFromStorage() {
    config = loadConfig();
    studyLog = loadStudyLog();
    if (!running) {
      phaseTotalSec = phaseDurationSec(phase);
      remainingSec = phaseTotalSec;
    }
    applyVisibility();
    updateFab();
    if (isOpen) renderPanel();
    onStudyLogChange();
  }

  fab.addEventListener('click', () => setOpen(!isOpen));
  root.querySelector('[data-fp-close]')?.addEventListener('click', () => setOpen(false));
  root.querySelector('[data-fp-hide-icon]')?.addEventListener('click', requestHideIcon);
  root.querySelectorAll('[data-fp-tab]').forEach(tab => {
    tab.addEventListener('click', () => {
      if (activeTab === tab.dataset.fpTab) return;
      activeTab = tab.dataset.fpTab;
      renderPanel({ animateTab: true });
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
      setShowIcon(target.checked);
    }
  });

  applyVisibility();
  updateFab();

  return {
    setShowIcon,
    isVisible: shouldBeVisible,
    open: () => setOpen(true),
    close: () => setOpen(false),
    syncVisibility: applyVisibility,
    reloadFromStorage,
    flushStudyLog,
    getSermonStudyLog: sermonId => (sermonId && studyLog[sermonId] ? normalizeStudyEntry(studyLog[sermonId]) : null),
    deleteSermonStudySession: (sermonId, sessionId) => {
      if (!sermonId || !sessionId || !studyLog[sermonId]) return false;
      const entry = studyLog[sermonId];
      const before = entry.sessionLogs.length;
      entry.sessionLogs = entry.sessionLogs.filter(s => s.id !== sessionId);
      if (entry.sessionLogs.length === before) return false;
      if (activeSessionId === sessionId) activeSessionId = '';
      if (activeTrackerSermonId === String(sermonId)) dirtyStudySeconds = 0;
      if (entry.sessionLogs.length === 0) {
        delete studyLog[sermonId];
      } else {
        recalculateStudyEntry(entry);
      }
      saveStudyLog(studyLog, canPersist());
      onStudyLogChange();
      updateLiveTimerDom();
      if (isOpen && activeTab === 'media') renderMediaAndStudyTab();
      return true;
    },
    clearSermonStudyLog: sermonId => {
      if (!sermonId || !studyLog[sermonId]) return;
      delete studyLog[sermonId];
      if (activeTrackerSermonId === String(sermonId)) {
        activeSessionId = '';
        dirtyStudySeconds = 0;
      }
      saveStudyLog(studyLog, canPersist());
      onStudyLogChange();
      updateLiveTimerDom();
      if (isOpen && activeTab === 'media') renderMediaAndStudyTab();
    },
    refresh: () => {
      applyVisibility();
      updateLiveTimerDom();
    },
  };
}
