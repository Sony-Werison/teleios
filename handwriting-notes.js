const PREFS_KEY = 'canvas-biblico-handwriting-prefs-v1';
const MAX_HISTORY = 50;
const BASE_HEIGHT = 820;
const GROW_MARGIN = 180;
const GROW_STEP = 420;

const DEFAULT_PREFS = {
  side: 'left',
  penOnly: false,
  tool: 'pen',
  eraserMode: 'stroke',
  color: 'ink-auto',
  penWidth: 2.6,
  pencilWidth: 1.8,
  highlighterWidth: 18,
  highlighterOpacity: 0.34,
  template: 'lined',
};

const PALETTE = [
  { id: 'ink-auto', label: 'Tinta adaptativa (preto/branco)', light: '#1c1f1d', dark: '#f2f3f0' },
  { id: '#525b56', label: 'Grafite', light: '#525b56', dark: '#a8b2ac' },
  { id: '#1d5ec4', label: 'Azul', light: '#1d5ec4', dark: '#6fa4ff' },
  { id: '#0e8599', label: 'Azul-petróleo', light: '#0e8599', dark: '#5ccce0' },
  { id: '#c73a32', label: 'Vermelho', light: '#c73a32', dark: '#f27c74' },
  { id: '#2d6a4f', label: 'Verde', light: '#2d6a4f', dark: '#77c29e' },
  { id: '#c97e12', label: 'Âmbar', light: '#c97e12', dark: '#f0b65c' },
  { id: '#6f42b5', label: 'Roxo', light: '#6f42b5', dark: '#b792f2' },
];

const TEMPLATES = [
  { id: 'blank', label: 'Liso' },
  { id: 'lined', label: 'Pautado' },
  { id: 'dotted', label: 'Pontilhado' },
  { id: 'grid', label: 'Quadriculado' },
];

const ICONS = {
  pen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>',
  highlighter: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/></svg>',
  eraser: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 21-4.3-4.3a2 2 0 0 1 0-2.8L14.3 2.3a2 2 0 0 1 2.8 0l4.6 4.6a2 2 0 0 1 0 2.8L10.1 21Z"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>',
  lasso: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 22a5 5 0 0 1-2-4"/><path d="M3.3 14A6.8 6.8 0 0 1 2 10c0-4.4 4.5-8 10-8s10 3.6 10 8-4.5 8-10 8a12 12 0 0 1-5-1"/><path d="M5 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/></svg>',
  undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  redo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  dockLeft: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="m15 9-3 3 3 3"/></svg>',
  dockRight: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/><path d="m9 9 3 3-3 3"/></svg>',
  expand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
  shrink: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>',
  stylus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 19 7-7 3 3-7 7-3-3Z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5Z"/><path d="m2 2 7.5 7.5"/><circle cx="11" cy="11" r="2"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>',
  palette: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="14" cy="9" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="14" r="1.2" fill="currentColor" stroke="none"/></svg>',
};

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function makeStrokeId() {
  return `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function loadHandwritingPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        ...DEFAULT_PREFS,
        ...raw,
        side: raw.side === 'right' ? 'right' : 'left',
        penOnly: Boolean(raw.penOnly),
        eraserMode: raw.eraserMode === 'partial' ? 'partial' : 'stroke',
        template: TEMPLATES.some(t => t.id === raw.template) ? raw.template : 'lined',
        tool: ['pen', 'pencil', 'highlighter', 'eraser', 'lasso'].includes(raw.tool) ? raw.tool : 'pen',
        penWidth: Math.min(14, Math.max(1, Number(raw.penWidth) || DEFAULT_PREFS.penWidth)),
        pencilWidth: Math.min(10, Math.max(0.8, Number(raw.pencilWidth) || DEFAULT_PREFS.pencilWidth)),
        highlighterWidth: Math.min(40, Math.max(8, Number(raw.highlighterWidth) || DEFAULT_PREFS.highlighterWidth)),
        highlighterOpacity: Math.min(0.65, Math.max(0.15, Number(raw.highlighterOpacity) || DEFAULT_PREFS.highlighterOpacity)),
      };
    }
  } catch {}
  return { ...DEFAULT_PREFS };
}

function saveHandwritingPrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}

export function normalizeHandwritingData(raw, fallbackTemplate = 'lined') {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.strokes)) {
    return { template: TEMPLATES.some(t => t.id === fallbackTemplate) ? fallbackTemplate : 'lined', strokes: [] };
  }
  const strokes = raw.strokes
    .filter(s => s && typeof s === 'object' && Array.isArray(s.points) && s.points.length > 0)
    .map(s => ({
      id: String(s.id || makeStrokeId()),
      tool: ['pen', 'pencil', 'highlighter'].includes(s.tool) ? s.tool : 'pen',
      color: typeof s.color === 'string' && s.color ? s.color : 'ink-auto',
      width: Math.max(0.5, Math.min(44, Number(s.width) || 2.5)),
      opacity: Math.max(0.1, Math.min(1, Number(s.opacity) || 1)),
      points: s.points
        .filter(pt => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
        .map(pt => [round1(pt[0]), round1(pt[1]), round2(Math.max(0.05, Math.min(1, Number(pt[2] ?? 0.5))))]),
    }))
    .filter(s => s.points.length > 0);
  return {
    template: TEMPLATES.some(t => t.id === raw.template) ? raw.template : fallbackTemplate,
    strokes,
  };
}

export function countHandwritingStrokes(raw) {
  if (!raw || !Array.isArray(raw.strokes)) return 0;
  return raw.strokes.filter(s => s && Array.isArray(s.points) && s.points.length > 0).length;
}

export function cloneHandwritingData(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const count = countHandwritingStrokes(raw);
  const template = TEMPLATES.some(t => t.id === raw.template) ? raw.template : 'lined';
  if (count === 0) return undefined;
  return {
    template,
    strokes: raw.strokes
      .filter(s => s && Array.isArray(s.points) && s.points.length > 0)
      .map(s => ({
        id: String(s.id || makeStrokeId()),
        tool: s.tool,
        color: s.color,
        width: s.width,
        opacity: s.opacity,
        points: s.points.map(pt => [pt[0], pt[1], pt[2]]),
      })),
  };
}

function resolveColor(colorId, isDark) {
  const match = PALETTE.find(item => item.id === colorId);
  if (match) return isDark ? match.dark : match.light;
  return colorId || (isDark ? '#f2f3f0' : '#1c1f1d');
}

function distToSegmentSq(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy);
}

function strokeHitTest(stroke, x, y, radius) {
  const rSq = (radius + stroke.width * 0.5) ** 2;
  const pts = stroke.points;
  if (pts.length === 1) {
    const dx = pts[0][0] - x;
    const dy = pts[0][1] - y;
    return dx * dx + dy * dy <= rSq;
  }
  for (let i = 1; i < pts.length; i++) {
    if (distToSegmentSq(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= rSq) {
      return true;
    }
  }
  return false;
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-6) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function strokeBounds(stroke) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of stroke.points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const pad = stroke.width * 0.5 + 4;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

function eraseStrokePartially(stroke, x, y, radius) {
  const rSq = radius * radius;
  const segments = [];
  let current = [];
  for (const pt of stroke.points) {
    const dx = pt[0] - x;
    const dy = pt[1] - y;
    if (dx * dx + dy * dy <= rSq) {
      if (current.length >= 2) segments.push(current);
      current = [];
    } else {
      current.push(pt);
    }
  }
  if (current.length >= 2) segments.push(current);
  if (segments.length === 1 && segments[0].length === stroke.points.length) {
    return [stroke];
  }
  return segments.map((pts, idx) => ({
    ...stroke,
    id: idx === 0 ? stroke.id : makeStrokeId(),
    points: pts,
  }));
}

function drawStroke(ctx, stroke, isDark) {
  const pts = stroke.points;
  if (!pts || !pts.length) return;
  const color = resolveColor(stroke.color, isDark);
  ctx.save();
  ctx.lineCap = stroke.tool === 'highlighter' ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  if (stroke.tool === 'highlighter') {
    ctx.globalAlpha = stroke.opacity ?? 0.34;
    ctx.lineWidth = stroke.width;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 1) {
      ctx.lineTo(pts[0][0] + 0.5, pts[0][1]);
    } else {
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
        const my = (pts[i][1] + pts[i + 1][1]) * 0.5;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.globalAlpha = stroke.tool === 'pencil' ? 0.72 : (stroke.opacity ?? 1);

  if (pts.length === 1) {
    const p = pts[0][2] ?? 0.5;
    const r = Math.max(0.6, stroke.width * (0.45 + p * 0.65) * 0.5);
    ctx.beginPath();
    ctx.arc(pts[0][0], pts[0][1], r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Smooth variable-width pressure-sensitive segments (S-Pen feel)
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const pressure = ((prev[2] ?? 0.5) + (curr[2] ?? 0.5)) * 0.5;
    const widthFactor = stroke.tool === 'pencil'
      ? (0.72 + pressure * 0.55)
      : (0.48 + pressure * 0.92);
    ctx.lineWidth = Math.max(0.6, stroke.width * widthFactor);
    ctx.beginPath();
    if (i === 1) {
      ctx.moveTo(prev[0], prev[1]);
      ctx.lineTo((prev[0] + curr[0]) * 0.5, (prev[1] + curr[1]) * 0.5);
    } else {
      const pp = pts[i - 2];
      const smx = (pp[0] + prev[0]) * 0.5;
      const smy = (pp[1] + prev[1]) * 0.5;
      const emx = (prev[0] + curr[0]) * 0.5;
      const emy = (prev[1] + curr[1]) * 0.5;
      ctx.moveTo(smx, smy);
      ctx.quadraticCurveTo(prev[0], prev[1], emx, emy);
    }
    ctx.stroke();
  }
  const last = pts[pts.length - 1];
  const beforeLast = pts[pts.length - 2];
  ctx.beginPath();
  ctx.moveTo((beforeLast[0] + last[0]) * 0.5, (beforeLast[1] + last[1]) * 0.5);
  ctx.lineTo(last[0], last[1]);
  ctx.stroke();

  ctx.restore();
}

export function updateHandwritingTriggerBadge(trigger, hasStrokes) {
  if (!trigger) return;
  trigger.classList.toggle('has-handwriting', Boolean(hasStrokes));
}

export function openHandwritingSidebar(reader, context, { confirmClear = onConfirm => onConfirm() } = {}) {
  const body = reader?.closest('.dock-pane-body');
  if (!body) return;
  let sidebar = [...body.children].find(child => child.classList.contains('handwriting-sidebar'));

  if (!sidebar) {
    sidebar = createHandwritingSidebarElement(body, confirmClear);
    body.append(sidebar);
  }

  const sameOpen = !sidebar.hidden && sidebar.dataset.handwritingKey === context.handwritingKey;
  if (sameOpen) {
    sidebar._hwFlush?.();
    sidebar.hidden = true;
    context.trigger?.setAttribute('aria-expanded', 'false');
    return;
  }

  for (const child of body.children) {
    if (child === sidebar) continue;
    if (child.classList.contains('chapter-annotation-sidebar')) {
      child.hidden = true;
      child._chapterNoteContext?.trigger?.setAttribute('aria-expanded', 'false');
    }
    if (child.classList.contains('scripture-note-sidebar')) {
      child.hidden = true;
      child._scriptureNoteContext?.trigger?.setAttribute('aria-expanded', 'false');
    }
    if (child.classList.contains('study-notebook-sidebar')) {
      child.hidden = true;
      child._studyNotebookContext?.trigger?.setAttribute('aria-expanded', 'false');
    }
    if (child.classList.contains('bible-search-sidebar')) {
      child.hidden = true;
      child._bibleSearchContext?.trigger?.setAttribute('aria-expanded', 'false');
    }
    if (child.classList.contains('shared-highlight-preset-sidebar')) {
      child.hidden = true;
    }
  }
  body.querySelectorAll('[data-open-highlight-presets]').forEach(btn => btn.setAttribute('aria-expanded', 'false'));

  sidebar.hidden = false;
  sidebar._hwLoadContext(context);
  context.trigger?.setAttribute('aria-expanded', 'true');
}

export function refreshOpenHandwritingSidebar(reader, context) {
  const body = reader?.closest('.dock-pane-body');
  if (!body) return;
  const sidebar = [...body.children].find(child => child.classList.contains('handwriting-sidebar'));
  if (!sidebar || sidebar.hidden) return;
  sidebar._hwLoadContext(context);
}

function createHandwritingSidebarElement(body, confirmClear) {
  let prefs = loadHandwritingPrefs();
  let context = null;
  let data = normalizeHandwritingData(null, prefs.template);
  let undoStack = [];
  let redoStack = [];
  let dirty = false;
  let saveTimer = 0;
  let activePointerId = null;
  let activeStroke = null;
  let tempEraserActive = false;
  let lassoPoints = [];
  let selectedIds = new Set();
  let draggingSelection = false;
  let dragLast = null;
  let expanded = false;
  let popoverOpen = '';
  let canvasCssWidth = 0;
  let canvasCssHeight = BASE_HEIGHT;

  const sidebar = document.createElement('aside');
  sidebar.className = 'handwriting-sidebar';
  sidebar.hidden = true;
  sidebar.setAttribute('aria-label', 'Anotações à mão');
  sidebar.dataset.dockSide = prefs.side;
  sidebar.innerHTML = `
    <header class="hw-header">
      <div class="hw-title-group">
        <strong>Anotações à mão</strong>
        <span data-hw-ref></span>
      </div>
      <div class="hw-header-actions">
        <button type="button" class="hw-icon-btn" data-hw-pen-only title="Só caneta S-Pen (rejeição de palma)" aria-label="Ativar modo só caneta" aria-pressed="false">${ICONS.stylus}</button>
        <button type="button" class="hw-icon-btn" data-hw-side title="Alternar lado (esquerda/direita)" aria-label="Mover painel para o outro lado">${prefs.side === 'left' ? ICONS.dockRight : ICONS.dockLeft}</button>
        <button type="button" class="hw-icon-btn" data-hw-expand title="Expandir área de escrita" aria-label="Expandir área de escrita" aria-pressed="false">${ICONS.expand}</button>
        <button type="button" class="hw-icon-btn" data-hw-close title="Fechar" aria-label="Fechar anotações à mão">${ICONS.close}</button>
      </div>
    </header>
    <div class="hw-workspace">
      <nav class="hw-rail" aria-label="Ferramentas de escrita">
        <button type="button" class="hw-tool-btn" data-hw-tool="pen" title="Caneta (sensível à pressão)" aria-label="Caneta">${ICONS.pen}</button>
        <button type="button" class="hw-tool-btn" data-hw-tool="pencil" title="Lápis" aria-label="Lápis">${ICONS.pencil}</button>
        <button type="button" class="hw-tool-btn" data-hw-tool="highlighter" title="Marca-texto" aria-label="Marca-texto">${ICONS.highlighter}</button>
        <button type="button" class="hw-tool-btn" data-hw-tool="eraser" title="Borracha (ou botão lateral da S-Pen)" aria-label="Borracha">${ICONS.eraser}</button>
        <button type="button" class="hw-tool-btn" data-hw-tool="lasso" title="Laço (selecionar e mover)" aria-label="Laço de seleção">${ICONS.lasso}</button>
        <span class="hw-rail-sep" aria-hidden="true"></span>
        <button type="button" class="hw-tool-btn hw-color-trigger" data-hw-popover="style" title="Cor e espessura" aria-label="Cor e espessura">
          <span class="hw-color-dot" data-hw-color-dot></span>
        </button>
        <button type="button" class="hw-tool-btn" data-hw-popover="template" title="Papel de fundo" aria-label="Papel de fundo">${ICONS.grid}</button>
        <span class="hw-rail-sep" aria-hidden="true"></span>
        <button type="button" class="hw-tool-btn" data-hw-undo title="Desfazer" aria-label="Desfazer" disabled>${ICONS.undo}</button>
        <button type="button" class="hw-tool-btn" data-hw-redo title="Refazer" aria-label="Refazer" disabled>${ICONS.redo}</button>
        <button type="button" class="hw-tool-btn hw-tool-danger" data-hw-clear title="Limpar página" aria-label="Limpar página">${ICONS.trash}</button>
      </nav>
      <div class="hw-popover" data-hw-popover-panel hidden></div>
      <div class="hw-canvas-scroll" data-hw-scroll>
        <div class="hw-sheet" data-hw-sheet data-template="${prefs.template}">
          <canvas class="hw-canvas" data-hw-canvas></canvas>
          <div class="hw-selection-bar" data-hw-selection-bar hidden>
            <span data-hw-selection-count></span>
            <button type="button" class="hw-sel-delete" data-hw-sel-delete aria-label="Apagar seleção">${ICONS.trash}<span>Excluir</span></button>
            <button type="button" class="hw-sel-cancel" data-hw-sel-cancel aria-label="Desmarcar">Pronto</button>
          </div>
          <p class="hw-empty-hint" data-hw-empty>Use a caneta stylus (S-Pen) ou mouse para escrever aqui.</p>
        </div>
      </div>
    </div>
    <footer class="hw-footer">
      <span data-hw-mode-status></span>
      <span data-hw-count></span>
    </footer>
  `;

  const scrollEl = sidebar.querySelector('[data-hw-scroll]');
  const sheetEl = sidebar.querySelector('[data-hw-sheet]');
  const canvas = sidebar.querySelector('[data-hw-canvas]');
  const ctx = canvas.getContext('2d');
  const popoverEl = sidebar.querySelector('[data-hw-popover-panel]');
  const selBar = sidebar.querySelector('[data-hw-selection-bar]');
  const selCount = sidebar.querySelector('[data-hw-selection-count]');
  const emptyHint = sidebar.querySelector('[data-hw-empty]');
  const colorDot = sidebar.querySelector('[data-hw-color-dot]');
  const refEl = sidebar.querySelector('[data-hw-ref]');
  const modeStatus = sidebar.querySelector('[data-hw-mode-status]');
  const countEl = sidebar.querySelector('[data-hw-count]');
  const undoBtn = sidebar.querySelector('[data-hw-undo]');
  const redoBtn = sidebar.querySelector('[data-hw-redo]');
  const penOnlyBtn = sidebar.querySelector('[data-hw-pen-only]');
  const sideBtn = sidebar.querySelector('[data-hw-side]');
  const expandBtn = sidebar.querySelector('[data-hw-expand]');

  const isDarkTheme = () => document.body.classList.contains('dark-theme');

  function snapshotStrokes() {
    return data.strokes.map(s => ({
      ...s,
      points: s.points.map(pt => [pt[0], pt[1], pt[2]]),
    }));
  }

  function pushUndo() {
    undoStack.push(snapshotStrokes());
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack = [];
    syncHistoryButtons();
  }

  function syncHistoryButtons() {
    undoBtn.disabled = undoStack.length === 0;
    redoBtn.disabled = redoStack.length === 0;
  }

  function scheduleSave(immediate = false) {
    dirty = true;
    window.clearTimeout(saveTimer);
    if (immediate) {
      flushSave();
    } else {
      saveTimer = window.setTimeout(flushSave, 260);
    }
  }

  function flushSave() {
    if (!dirty || !context) return;
    dirty = false;
    window.clearTimeout(saveTimer);
    const saved = cloneHandwritingData({
      template: data.template,
      strokes: data.strokes,
    });
    context.save(saved);
    updateHandwritingTriggerBadge(context.trigger, Boolean(saved));
    updateFooter();
  }

  function computeNeededHeight() {
    let maxY = BASE_HEIGHT;
    for (const s of data.strokes) {
      for (const pt of s.points) {
        if (pt[1] + GROW_MARGIN > maxY) maxY = pt[1] + GROW_MARGIN;
      }
    }
    return Math.ceil(maxY / 100) * 100;
  }

  function resizeCanvas() {
    const w = Math.max(240, Math.floor(scrollEl.clientWidth || 360));
    const h = Math.max(canvasCssHeight, computeNeededHeight());
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (w !== canvasCssWidth || h !== canvasCssHeight || canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvasCssWidth = w;
      canvasCssHeight = h;
      sheetEl.style.height = `${h}px`;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    render();
  }

  function render() {
    const isDark = isDarkTheme();
    ctx.clearRect(0, 0, canvasCssWidth, canvasCssHeight);

    // Draw highlighter strokes first so ink remains crisp on top
    for (const stroke of data.strokes) {
      if (stroke.tool === 'highlighter') drawStroke(ctx, stroke, isDark);
    }
    for (const stroke of data.strokes) {
      if (stroke.tool !== 'highlighter') drawStroke(ctx, stroke, isDark);
    }
    if (activeStroke) {
      drawStroke(ctx, activeStroke, isDark);
    }

    // Lasso path
    if (lassoPoints.length > 1) {
      ctx.save();
      ctx.strokeStyle = isDark ? '#77c29e' : '#2d6a4f';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(lassoPoints[0][0], lassoPoints[0][1]);
      for (let i = 1; i < lassoPoints.length; i++) {
        ctx.lineTo(lassoPoints[i][0], lassoPoints[i][1]);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Selection bounding box
    if (selectedIds.size > 0) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const stroke of data.strokes) {
        if (!selectedIds.has(stroke.id)) continue;
        const b = strokeBounds(stroke);
        minX = Math.min(minX, b.minX);
        minY = Math.min(minY, b.minY);
        maxX = Math.max(maxX, b.maxX);
        maxY = Math.max(maxY, b.maxY);
      }
      if (Number.isFinite(minX)) {
        ctx.save();
        ctx.strokeStyle = isDark ? '#77c29e' : '#2d6a4f';
        ctx.fillStyle = isDark ? 'rgba(119, 194, 158, 0.08)' : 'rgba(45, 106, 79, 0.07)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 3]);
        ctx.fillRect(minX - 6, minY - 6, maxX - minX + 12, maxY - minY + 12);
        ctx.strokeRect(minX - 6, minY - 6, maxX - minX + 12, maxY - minY + 12);
        ctx.restore();
      }
    }

    emptyHint.hidden = data.strokes.length > 0 || Boolean(activeStroke);
    selBar.hidden = selectedIds.size === 0;
    if (selectedIds.size > 0) {
      selCount.textContent = `${selectedIds.size} ${selectedIds.size === 1 ? 'traço' : 'traços'}`;
    }
  }

  function updateFooter() {
    const toolLabel = prefs.tool === 'pen' ? 'Caneta'
      : prefs.tool === 'pencil' ? 'Lápis'
        : prefs.tool === 'highlighter' ? 'Marca-texto'
          : prefs.tool === 'eraser' ? (prefs.eraserMode === 'stroke' ? 'Borracha (traço)' : 'Borracha (área)')
            : 'Laço';
    modeStatus.textContent = `${toolLabel}${prefs.penOnly ? ' · Só S-Pen' : ''}`;
    const n = data.strokes.length;
    countEl.textContent = n === 0 ? 'Vazio' : `${n} ${n === 1 ? 'traço' : 'traços'}`;
  }

  function syncToolbarUI() {
    sidebar.dataset.dockSide = prefs.side;
    sidebar.classList.toggle('is-left', prefs.side === 'left');
    sidebar.classList.toggle('is-expanded', expanded);
    sidebar.classList.toggle('is-pen-only', prefs.penOnly);
    canvas.dataset.tool = prefs.tool;
    sheetEl.dataset.template = data.template;

    sidebar.querySelectorAll('[data-hw-tool]').forEach(btn => {
      const active = btn.dataset.hwTool === prefs.tool;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    colorDot.style.background = resolveColor(prefs.color, isDarkTheme());
    penOnlyBtn.classList.toggle('is-active', prefs.penOnly);
    penOnlyBtn.setAttribute('aria-pressed', String(prefs.penOnly));
    sideBtn.innerHTML = prefs.side === 'left' ? ICONS.dockRight : ICONS.dockLeft;
    sideBtn.title = prefs.side === 'left' ? 'Mover painel para a direita' : 'Mover painel para a esquerda';
    expandBtn.innerHTML = expanded ? ICONS.shrink : ICONS.expand;
    expandBtn.setAttribute('aria-pressed', String(expanded));
    expandBtn.title = expanded ? 'Voltar ao tamanho normal' : 'Expandir área de escrita';
    updateFooter();
  }

  function currentStrokeWidth() {
    if (prefs.tool === 'highlighter') return prefs.highlighterWidth;
    if (prefs.tool === 'pencil') return prefs.pencilWidth;
    return prefs.penWidth;
  }

  function closePopover() {
    popoverOpen = '';
    popoverEl.hidden = true;
    sidebar.querySelectorAll('[data-hw-popover]').forEach(btn => btn.classList.remove('is-popover-open'));
  }

  function renderPopover() {
    if (!popoverOpen) {
      popoverEl.hidden = true;
      return;
    }
    popoverEl.hidden = false;
    sidebar.querySelectorAll('[data-hw-popover]').forEach(btn => {
      btn.classList.toggle('is-popover-open', btn.dataset.hwPopover === popoverOpen);
    });

    if (popoverOpen === 'template') {
      popoverEl.innerHTML = `
        <div class="hw-pop-section">
          <span class="hw-pop-label">Papel de fundo</span>
          <div class="hw-template-grid">
            ${TEMPLATES.map(t => `
              <button type="button" class="hw-template-btn${data.template === t.id ? ' is-active' : ''}" data-hw-set-template="${t.id}">
                <span class="hw-tpl-preview" data-tpl="${t.id}"></span>
                <span>${t.label}</span>
              </button>
            `).join('')}
          </div>
        </div>
      `;
      popoverEl.querySelectorAll('[data-hw-set-template]').forEach(btn => {
        btn.addEventListener('click', () => {
          data.template = btn.dataset.hwSetTemplate;
          prefs.template = data.template;
          saveHandwritingPrefs(prefs);
          sheetEl.dataset.template = data.template;
          if (data.strokes.length > 0) scheduleSave();
          renderPopover();
        });
      });
      return;
    }

    const isEraser = prefs.tool === 'eraser';
    if (isEraser) {
      popoverEl.innerHTML = `
        <div class="hw-pop-section">
          <span class="hw-pop-label">Modo da borracha</span>
          <div class="hw-segmented">
            <button type="button" class="${prefs.eraserMode === 'stroke' ? 'is-active' : ''}" data-hw-eraser-mode="stroke">Por traço</button>
            <button type="button" class="${prefs.eraserMode === 'partial' ? 'is-active' : ''}" data-hw-eraser-mode="partial">Por área</button>
          </div>
          <small class="hw-pop-hint">O botão lateral da S-Pen apaga traços automaticamente.</small>
        </div>
      `;
      popoverEl.querySelectorAll('[data-hw-eraser-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
          prefs.eraserMode = btn.dataset.hwEraserMode;
          saveHandwritingPrefs(prefs);
          syncToolbarUI();
          renderPopover();
        });
      });
      return;
    }

    const isHi = prefs.tool === 'highlighter';
    const minW = isHi ? 8 : (prefs.tool === 'pencil' ? 1 : 1);
    const maxW = isHi ? 40 : (prefs.tool === 'pencil' ? 10 : 14);
    const curW = currentStrokeWidth();
    const isDark = isDarkTheme();
    const quickSizes = isHi ? [12, 18, 26, 34] : [1.5, 2.6, 4.5, 7.5];

    popoverEl.innerHTML = `
      <div class="hw-pop-section">
        <span class="hw-pop-label">Cor</span>
        <div class="hw-swatches">
          ${PALETTE.map(sw => `
            <button type="button" class="hw-swatch${prefs.color === sw.id ? ' is-active' : ''}" data-hw-color="${sw.id}" title="${sw.label}" aria-label="${sw.label}" style="background:${isDark ? sw.dark : sw.light}"></button>
          `).join('')}
          <label class="hw-swatch-custom" title="Outra cor">
            <input type="color" data-hw-color-custom value="${prefs.color.startsWith('#') ? prefs.color : (isDark ? '#f2f3f0' : '#1c1f1d')}" aria-label="Escolher cor personalizada">
            <span>+</span>
          </label>
        </div>
      </div>
      <div class="hw-pop-section">
        <span class="hw-pop-label">Espessura <strong>${curW.toFixed(isHi ? 0 : 1)}</strong></span>
        <div class="hw-size-dots">
          ${quickSizes.map(size => `
            <button type="button" class="hw-size-dot-btn${Math.abs(curW - size) < 0.4 ? ' is-active' : ''}" data-hw-size="${size}" aria-label="Espessura ${size}">
              <i style="width:${Math.min(20, Math.max(4, isHi ? size * 0.55 : size * 2.2))}px;height:${Math.min(20, Math.max(4, isHi ? size * 0.55 : size * 2.2))}px"></i>
            </button>
          `).join('')}
        </div>
        <input type="range" min="${minW}" max="${maxW}" step="${isHi ? 2 : 0.5}" value="${curW}" data-hw-width-range aria-label="Espessura do traço">
      </div>
      ${isHi ? `
        <div class="hw-pop-section">
          <span class="hw-pop-label">Opacidade <strong>${Math.round(prefs.highlighterOpacity * 100)}%</strong></span>
          <input type="range" min="0.15" max="0.65" step="0.05" value="${prefs.highlighterOpacity}" data-hw-opacity-range aria-label="Opacidade do marca-texto">
        </div>
      ` : ''}
    `;

    popoverEl.querySelectorAll('[data-hw-color]').forEach(btn => {
      btn.addEventListener('click', () => {
        prefs.color = btn.dataset.hwColor;
        saveHandwritingPrefs(prefs);
        syncToolbarUI();
        renderPopover();
      });
    });
    popoverEl.querySelector('[data-hw-color-custom]')?.addEventListener('input', event => {
      prefs.color = event.target.value;
      saveHandwritingPrefs(prefs);
      syncToolbarUI();
    });
    popoverEl.querySelectorAll('[data-hw-size]').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.hwSize);
        if (prefs.tool === 'highlighter') prefs.highlighterWidth = val;
        else if (prefs.tool === 'pencil') prefs.pencilWidth = val;
        else prefs.penWidth = val;
        saveHandwritingPrefs(prefs);
        renderPopover();
      });
    });
    popoverEl.querySelector('[data-hw-width-range]')?.addEventListener('input', event => {
      const val = Number(event.target.value);
      if (prefs.tool === 'highlighter') prefs.highlighterWidth = val;
      else if (prefs.tool === 'pencil') prefs.pencilWidth = val;
      else prefs.penWidth = val;
      saveHandwritingPrefs(prefs);
      const label = event.target.closest('.hw-pop-section')?.querySelector('strong');
      if (label) label.textContent = val.toFixed(isHi ? 0 : 1);
    });
    popoverEl.querySelector('[data-hw-opacity-range]')?.addEventListener('input', event => {
      prefs.highlighterOpacity = Number(event.target.value);
      saveHandwritingPrefs(prefs);
      const label = event.target.closest('.hw-pop-section')?.querySelector('strong');
      if (label) label.textContent = `${Math.round(prefs.highlighterOpacity * 100)}%`;
    });
  }

  function canvasCoords(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: round1(event.clientX - rect.left),
      y: round1(event.clientY - rect.top),
      p: event.pointerType === 'pen' ? Math.max(0.08, Math.min(1, event.pressure || 0.5)) : 0.5,
    };
  }

  function applyEraseAt(x, y, forceStrokeMode = false) {
    const strokeMode = forceStrokeMode || prefs.eraserMode === 'stroke';
    const radius = strokeMode ? 10 : 13;
    let changed = false;
    if (strokeMode) {
      const kept = data.strokes.filter(s => !strokeHitTest(s, x, y, radius));
      if (kept.length !== data.strokes.length) {
        data.strokes = kept;
        changed = true;
      }
    } else {
      const next = [];
      for (const s of data.strokes) {
        if (strokeHitTest(s, x, y, radius)) {
          const pieces = eraseStrokePartially(s, x, y, radius);
          if (pieces.length !== 1 || pieces[0] !== s) changed = true;
          next.push(...pieces);
        } else {
          next.push(s);
        }
      }
      if (changed) data.strokes = next;
    }
    if (changed) {
      selectedIds.clear();
      render();
      scheduleSave();
    }
  }

  function isPointInSelectionBounds(x, y) {
    if (selectedIds.size === 0) return false;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of data.strokes) {
      if (!selectedIds.has(s.id)) continue;
      const b = strokeBounds(s);
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
    return x >= minX - 8 && x <= maxX + 8 && y >= minY - 8 && y <= maxY + 8;
  }

  canvas.addEventListener('pointerdown', event => {
    if (popoverOpen) closePopover();
    if (event.button !== 0 && event.button !== 5 && event.buttons !== 32) return;
    if (prefs.penOnly && event.pointerType !== 'pen') return;

    event.preventDefault();
    canvas.setPointerCapture?.(event.pointerId);
    activePointerId = event.pointerId;
    const { x, y, p } = canvasCoords(event);

    // Samsung S-Pen side button acts as instant stroke eraser while held
    tempEraserActive = event.pointerType === 'pen' && (event.buttons === 32 || event.button === 5);

    if (tempEraserActive || prefs.tool === 'eraser') {
      pushUndo();
      applyEraseAt(x, y, tempEraserActive);
      return;
    }

    if (prefs.tool === 'lasso') {
      if (isPointInSelectionBounds(x, y)) {
        pushUndo();
        draggingSelection = true;
        dragLast = { x, y };
      } else {
        selectedIds.clear();
        lassoPoints = [[x, y]];
        render();
      }
      return;
    }

    selectedIds.clear();
    pushUndo();
    activeStroke = {
      id: makeStrokeId(),
      tool: prefs.tool,
      color: prefs.color,
      width: currentStrokeWidth(),
      opacity: prefs.tool === 'highlighter' ? prefs.highlighterOpacity : (prefs.tool === 'pencil' ? 0.72 : 1),
      points: [[x, y, p]],
    };
    render();
  });

  canvas.addEventListener('pointermove', event => {
    if (activePointerId !== event.pointerId) return;
    event.preventDefault();
    const events = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [event];
    const samples = events.length ? events : [event];

    if (tempEraserActive || prefs.tool === 'eraser') {
      for (const sample of samples) {
        const { x, y } = canvasCoords(sample);
        applyEraseAt(x, y, tempEraserActive);
      }
      return;
    }

    if (prefs.tool === 'lasso') {
      if (draggingSelection && dragLast) {
        const { x, y } = canvasCoords(event);
        const dx = x - dragLast.x;
        const dy = y - dragLast.y;
        dragLast = { x, y };
        for (const s of data.strokes) {
          if (!selectedIds.has(s.id)) continue;
          s.points = s.points.map(pt => [round1(pt[0] + dx), round1(pt[1] + dy), pt[2]]);
        }
        render();
        return;
      }
      for (const sample of samples) {
        const { x, y } = canvasCoords(sample);
        lassoPoints.push([x, y]);
      }
      render();
      return;
    }

    if (!activeStroke) return;
    let shouldGrow = false;
    for (const sample of samples) {
      const { x, y, p } = canvasCoords(sample);
      const last = activeStroke.points[activeStroke.points.length - 1];
      const dx = x - last[0];
      const dy = y - last[1];
      if (dx * dx + dy * dy >= 1.2) {
        activeStroke.points.push([x, y, p]);
      }
      if (y > canvasCssHeight - GROW_MARGIN) shouldGrow = true;
    }
    if (shouldGrow) {
      canvasCssHeight += GROW_STEP;
      resizeCanvas();
    } else {
      render();
    }
  });

  const finishPointer = event => {
    if (activePointerId !== event.pointerId) return;
    canvas.releasePointerCapture?.(event.pointerId);
    activePointerId = null;

    if (tempEraserActive) {
      tempEraserActive = false;
      scheduleSave();
      return;
    }

    if (prefs.tool === 'lasso') {
      if (draggingSelection) {
        draggingSelection = false;
        dragLast = null;
        scheduleSave();
        return;
      }
      if (lassoPoints.length > 3) {
        selectedIds.clear();
        for (const s of data.strokes) {
          const hits = s.points.some(([px, py]) => pointInPolygon(px, py, lassoPoints));
          if (hits) selectedIds.add(s.id);
        }
      }
      lassoPoints = [];
      render();
      return;
    }

    if (activeStroke) {
      data.strokes.push(activeStroke);
      activeStroke = null;
      render();
      scheduleSave();
    }
  };

  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', finishPointer);
  canvas.addEventListener('contextmenu', event => event.preventDefault());

  // Toolbar bindings
  sidebar.querySelectorAll('[data-hw-tool]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tool = btn.dataset.hwTool;
      if (prefs.tool === tool && (tool === 'pen' || tool === 'pencil' || tool === 'highlighter' || tool === 'eraser')) {
        popoverOpen = popoverOpen === 'style' ? '' : 'style';
        renderPopover();
        return;
      }
      prefs.tool = tool;
      saveHandwritingPrefs(prefs);
      selectedIds.clear();
      closePopover();
      syncToolbarUI();
      render();
    });
  });

  sidebar.querySelectorAll('[data-hw-popover]').forEach(btn => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.hwPopover;
      popoverOpen = popoverOpen === next ? '' : next;
      renderPopover();
    });
  });

  sidebar.querySelector('[data-hw-undo]').addEventListener('click', () => {
    if (!undoStack.length) return;
    redoStack.push(snapshotStrokes());
    data.strokes = undoStack.pop();
    selectedIds.clear();
    syncHistoryButtons();
    render();
    scheduleSave();
  });

  sidebar.querySelector('[data-hw-redo]').addEventListener('click', () => {
    if (!redoStack.length) return;
    undoStack.push(snapshotStrokes());
    data.strokes = redoStack.pop();
    selectedIds.clear();
    syncHistoryButtons();
    render();
    scheduleSave();
  });

  sidebar.querySelector('[data-hw-clear]').addEventListener('click', () => {
    if (!data.strokes.length) return;
    confirmClear(() => {
      pushUndo();
      data.strokes = [];
      selectedIds.clear();
      render();
      scheduleSave(true);
    });
  });

  sidebar.querySelector('[data-hw-sel-delete]').addEventListener('click', () => {
    if (!selectedIds.size) return;
    pushUndo();
    data.strokes = data.strokes.filter(s => !selectedIds.has(s.id));
    selectedIds.clear();
    render();
    scheduleSave(true);
  });

  sidebar.querySelector('[data-hw-sel-cancel]').addEventListener('click', () => {
    selectedIds.clear();
    render();
  });

  penOnlyBtn.addEventListener('click', () => {
    prefs.penOnly = !prefs.penOnly;
    saveHandwritingPrefs(prefs);
    syncToolbarUI();
  });

  sideBtn.addEventListener('click', () => {
    prefs.side = prefs.side === 'left' ? 'right' : 'left';
    saveHandwritingPrefs(prefs);
    syncToolbarUI();
  });

  expandBtn.addEventListener('click', () => {
    expanded = !expanded;
    syncToolbarUI();
    requestAnimationFrame(resizeCanvas);
  });

  sidebar.querySelector('[data-hw-close]').addEventListener('click', () => {
    flushSave();
    closePopover();
    sidebar.hidden = true;
    context?.trigger?.setAttribute('aria-expanded', 'false');
  });

  const resizeObserver = new ResizeObserver(() => {
    if (!sidebar.hidden) resizeCanvas();
  });
  resizeObserver.observe(scrollEl);

  const themeObserver = new MutationObserver(() => {
    syncToolbarUI();
    if (!sidebar.hidden) render();
  });
  themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

  sidebar._hwFlush = flushSave;
  sidebar._hwLoadContext = nextContext => {
    if (dirty && context) flushSave();
    const sameChapter = context?.handwritingKey === nextContext.handwritingKey;
    context = nextContext;
    sidebar.dataset.handwritingKey = nextContext.handwritingKey;
    refEl.textContent = nextContext.notebookName
      ? `${nextContext.title} · ${nextContext.notebookName}`
      : nextContext.title;
    data = normalizeHandwritingData(nextContext.value, prefs.template);
    if (!sameChapter) {
      undoStack = [];
      redoStack = [];
      selectedIds.clear();
      canvasCssHeight = BASE_HEIGHT;
      scrollEl.scrollTop = 0;
    }
    syncHistoryButtons();
    syncToolbarUI();
    requestAnimationFrame(resizeCanvas);
    updateHandwritingTriggerBadge(nextContext.trigger, countHandwritingStrokes(data) > 0);
  };

  return sidebar;
}
