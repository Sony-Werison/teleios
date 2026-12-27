const PREFS_KEY = 'canvas-biblico-handwriting-prefs-v1';
const PREFS_VERSION = 2;
const MAX_HISTORY = 50;
const BASE_HEIGHT = 820;
const VERSE_BASE_HEIGHT = 420;
const GROW_MARGIN = 180;
const GROW_STEP = 420;
const HOLD_SNAP_MS = 420;
const HOLD_SNAP_MOVE_THRESHOLD = 6;
const HOLD_SNAP_MIN_LENGTH = 22;

const DEFAULT_QUICK_PENS = [
  { color: 'ink-auto', width: 2.6, nib: 'fountain' },
  { color: '#1d5ec4', width: 2.4, nib: 'fountain' },
  { color: '#c73a32', width: 2.6, nib: 'ballpoint' },
];

const DEFAULT_PREFS = {
  prefsVersion: PREFS_VERSION,
  side: 'left',
  portraitSide: 'bottom',
  penOnly: true, // Palm rejection enabled by default (blocks touch, allows S-Pen & mouse)
  snapLines: true,
  tool: 'pen',
  penNib: 'fountain',
  eraserMode: 'stroke',
  color: 'ink-auto',
  penWidth: 2.6,
  pencilWidth: 1.8,
  highlighterWidth: 18,
  highlighterOpacity: 0.34,
  template: 'lined',
  activeQuickPen: 0,
  quickPens: DEFAULT_QUICK_PENS.map(p => ({ ...p })),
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
  { id: 'margin', label: 'Margem' },
  { id: 'dotted', label: 'Pontilhado' },
  { id: 'grid', label: 'Quadriculado' },
];

const PEN_NIBS = [
  { id: 'ballpoint', label: 'Esferográfica' },
  { id: 'fountain', label: 'Tinteiro' },
  { id: 'brush', label: 'Pincel' },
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
  dockTop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="m9 16 3-3 3 3"/></svg>',
  dockBottom: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/><path d="m9 8 3 3 3-3"/></svg>',
  expand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
  shrink: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>',
  stylus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 19 7-7 3 3-7 7-3-3Z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5Z"/><path d="m2 2 7.5 7.5"/><circle cx="11" cy="11" r="2"/></svg>',
  palm: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/><line x1="3" y1="3" x2="21" y2="21"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>',
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  palette: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="14" cy="9" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="14" r="1.2" fill="currentColor" stroke="none"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7"/></svg>',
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

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => (
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;'
  ));
}

function sanitizeQuickPens(raw) {
  if (!Array.isArray(raw) || raw.length !== 3) {
    return DEFAULT_QUICK_PENS.map(p => ({ ...p }));
  }
  return raw.map((item, idx) => {
    const fb = DEFAULT_QUICK_PENS[idx] || DEFAULT_QUICK_PENS[0];
    return {
      color: typeof item?.color === 'string' && item.color ? item.color : fb.color,
      width: Math.min(14, Math.max(1, Number(item?.width) || fb.width)),
      nib: PEN_NIBS.some(n => n.id === item?.nib) ? item.nib : fb.nib,
    };
  });
}

export function loadHandwritingPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      const migratedToV2 = Number(raw.prefsVersion || 0) >= PREFS_VERSION;
      return {
        ...DEFAULT_PREFS,
        ...raw,
        prefsVersion: PREFS_VERSION,
        side: raw.side === 'right' ? 'right' : 'left',
        portraitSide: raw.portraitSide === 'top' ? 'top' : 'bottom',
        penOnly: migratedToV2 ? Boolean(raw.penOnly) : true,
        snapLines: raw.snapLines !== false,
        penNib: PEN_NIBS.some(n => n.id === raw.penNib) ? raw.penNib : 'fountain',
        eraserMode: raw.eraserMode === 'partial' ? 'partial' : 'stroke',
        template: TEMPLATES.some(t => t.id === raw.template) ? raw.template : 'lined',
        tool: ['pen', 'pencil', 'highlighter', 'eraser', 'lasso'].includes(raw.tool) ? raw.tool : 'pen',
        penWidth: Math.min(14, Math.max(1, Number(raw.penWidth) || DEFAULT_PREFS.penWidth)),
        pencilWidth: Math.min(10, Math.max(0.8, Number(raw.pencilWidth) || DEFAULT_PREFS.pencilWidth)),
        highlighterWidth: Math.min(40, Math.max(8, Number(raw.highlighterWidth) || DEFAULT_PREFS.highlighterWidth)),
        highlighterOpacity: Math.min(0.65, Math.max(0.15, Number(raw.highlighterOpacity) || DEFAULT_PREFS.highlighterOpacity)),
        activeQuickPen: Math.min(2, Math.max(0, Number.isInteger(raw.activeQuickPen) ? raw.activeQuickPen : 0)),
        quickPens: sanitizeQuickPens(raw.quickPens),
      };
    }
  } catch {}
  return {
    ...DEFAULT_PREFS,
    quickPens: DEFAULT_QUICK_PENS.map(p => ({ ...p })),
  };
}

function saveHandwritingPrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...prefs, prefsVersion: PREFS_VERSION }));
  } catch {}
}

export function normalizeHandwritingData(raw, fallbackTemplate = 'lined') {
  const safeTemplate = TEMPLATES.some(t => t.id === fallbackTemplate) ? fallbackTemplate : 'lined';
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.strokes)) {
    return { template: safeTemplate, strokes: [] };
  }
  const strokes = raw.strokes
    .filter(s => s && typeof s === 'object' && Array.isArray(s.points) && s.points.length > 0)
    .map(s => ({
      id: String(s.id || makeStrokeId()),
      tool: ['pen', 'pencil', 'highlighter'].includes(s.tool) ? s.tool : 'pen',
      nib: PEN_NIBS.some(n => n.id === s.nib) ? s.nib : 'fountain',
      color: typeof s.color === 'string' && s.color ? s.color : 'ink-auto',
      width: Math.max(0.5, Math.min(44, Number(s.width) || 2.5)),
      opacity: Math.max(0.1, Math.min(1, Number(s.opacity) || 1)),
      points: s.points
        .filter(pt => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
        .map(pt => [round1(pt[0]), round1(pt[1]), round2(Math.max(0.05, Math.min(1, Number(pt[2] ?? 0.5))))]),
    }))
    .filter(s => s.points.length > 0);
  return {
    template: TEMPLATES.some(t => t.id === raw.template) ? raw.template : safeTemplate,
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
        nib: PEN_NIBS.some(n => n.id === s.nib) ? s.nib : 'fountain',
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

function allStrokesBounds(strokes) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of strokes) {
    const b = strokeBounds(s);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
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

function strokeWidthFactor(stroke, pressure) {
  if (stroke.tool === 'pencil') return 0.72 + pressure * 0.55;
  const nib = stroke.nib || 'fountain';
  if (nib === 'ballpoint') return 0.92 + pressure * 0.16;
  if (nib === 'brush') return 0.25 + pressure * 1.6;
  return 0.48 + pressure * 0.92;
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
    const r = Math.max(0.6, stroke.width * strokeWidthFactor(stroke, p) * 0.5);
    ctx.beginPath();
    ctx.arc(pts[0][0], pts[0][1], r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (stroke.tool === 'pen' && (stroke.nib === 'ballpoint' || pts.length === 2)) {
    const avgP = pts.reduce((sum, pt) => sum + (pt[2] ?? 0.5), 0) / pts.length;
    ctx.lineWidth = Math.max(0.6, stroke.width * strokeWidthFactor(stroke, avgP));
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
      const my = (pts[i][1] + pts[i + 1][1]) * 0.5;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Smooth variable-width pressure-sensitive segments (S-Pen feel)
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const pressure = ((prev[2] ?? 0.5) + (curr[2] ?? 0.5)) * 0.5;
    ctx.lineWidth = Math.max(0.6, stroke.width * strokeWidthFactor(stroke, pressure));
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

function drawPaperTemplate(ctx, width, height, template, isDark) {
  ctx.fillStyle = isDark ? '#1c1d1c' : '#fbfbf9';
  ctx.fillRect(0, 0, width, height);

  if (template === 'lined' || template === 'margin') {
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(49, 91, 73, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = 32; y < height; y += 32) {
      ctx.moveTo(0, y - 0.5);
      ctx.lineTo(width, y - 0.5);
    }
    ctx.stroke();
    if (template === 'margin') {
      ctx.strokeStyle = isDark ? 'rgba(242, 124, 116, 0.25)' : 'rgba(199, 58, 50, 0.22)';
      ctx.beginPath();
      ctx.moveTo(46.5, 0);
      ctx.lineTo(46.5, height);
      ctx.stroke();
    }
  } else if (template === 'dotted') {
    ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(49, 91, 73, 0.25)';
    for (let y = 11; y < height; y += 22) {
      for (let x = 11; x < width; x += 22) {
        ctx.fillRect(x, y, 1.8, 1.8);
      }
    }
  } else if (template === 'grid') {
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(49, 91, 73, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 24; x < width; x += 24) {
      ctx.moveTo(x - 0.5, 0);
      ctx.lineTo(x - 0.5, height);
    }
    for (let y = 24; y < height; y += 24) {
      ctx.moveTo(0, y - 0.5);
      ctx.lineTo(width, y - 0.5);
    }
    ctx.stroke();
  }
}

export function renderHandwritingThumbnailDataUrl(raw, { width = 280, height = 128, isDark = false } = {}) {
  const normalized = normalizeHandwritingData(raw, 'blank');
  if (!normalized.strokes.length) return '';
  const bounds = allStrokesBounds(normalized.strokes);
  if (!bounds) return '';
  const pad = 14;
  const contentW = Math.max(40, bounds.width + pad * 2);
  const contentH = Math.max(30, bounds.height + pad * 2);
  const scale = Math.min(width / contentW, height / contentH, 1.6);
  const drawW = Math.max(1, contentW * scale);
  const drawH = Math.max(1, contentH * scale);
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.scale(dpr, dpr);
  drawPaperTemplate(ctx, width, height, normalized.template === 'blank' ? 'blank' : 'lined', isDark);
  ctx.save();
  ctx.translate((width - drawW) * 0.5 + (pad - bounds.minX) * scale, (height - drawH) * 0.5 + (pad - bounds.minY) * scale);
  ctx.scale(scale, scale);
  for (const s of normalized.strokes) if (s.tool === 'highlighter') drawStroke(ctx, s, isDark);
  for (const s of normalized.strokes) if (s.tool !== 'highlighter') drawStroke(ctx, s, isDark);
  ctx.restore();
  try {
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

export function updateHandwritingTriggerBadge(trigger, hasStrokes) {
  if (!trigger) return;
  trigger.classList.toggle('has-handwriting', Boolean(hasStrokes));
}

function hideSiblingSidebars(body, keep) {
  for (const child of body.children) {
    if (child === keep) continue;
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
}

function ensureSidebar(body, confirmClear) {
  let sidebar = [...body.children].find(child => child.classList.contains('handwriting-sidebar'));
  if (!sidebar) {
    sidebar = createHandwritingSidebarElement(body, confirmClear);
    body.append(sidebar);
  }
  return sidebar;
}

export function openHandwritingSidebar(reader, context, { confirmClear = onConfirm => onConfirm(), initialTab = 'chapter' } = {}) {
  const body = reader?.closest('.dock-pane-body');
  if (!body) return;
  const sidebar = ensureSidebar(body, confirmClear);

  const sameOpen = !sidebar.hidden && sidebar.dataset.handwritingKey === context.handwritingKey && !sidebar._hwIsInVerseEditor?.() && initialTab === 'chapter';
  if (sameOpen) {
    sidebar._hwFlush?.();
    sidebar.hidden = true;
    context.trigger?.setAttribute('aria-expanded', 'false');
    return;
  }

  hideSiblingSidebars(body, sidebar);
  sidebar.hidden = false;
  sidebar._hwLoadContext(context, { mode: initialTab });
  context.trigger?.setAttribute('aria-expanded', 'true');
}

export function openHandwritingVerseNoteSidebar(reader, chapterContext, verseNoteTarget, { confirmClear = onConfirm => onConfirm() } = {}) {
  const body = reader?.closest('.dock-pane-body');
  if (!body) return;
  const sidebar = ensureSidebar(body, confirmClear);
  hideSiblingSidebars(body, sidebar);
  sidebar.hidden = false;
  sidebar._hwLoadContext(chapterContext, { mode: 'verse-edit', verseNoteTarget });
  chapterContext.trigger?.setAttribute('aria-expanded', 'true');
}

export function refreshOpenHandwritingSidebar(reader, context) {
  const body = reader?.closest('.dock-pane-body');
  if (!body) return;
  const sidebar = [...body.children].find(child => child.classList.contains('handwriting-sidebar'));
  if (!sidebar || sidebar.hidden) return;
  sidebar._hwLoadContext(context, { preserveMode: true });
}

function createHandwritingSidebarElement(body, confirmClear) {
  let prefs = loadHandwritingPrefs();
  let context = null;
  let viewMode = 'chapter'; // 'chapter' | 'verses-list' | 'verse-edit'
  let verseTarget = null; // { id?, reference, excerpt, caption, value, save(hw, caption), remove?() }
  let data = normalizeHandwritingData(null, prefs.template);
  let undoStack = [];
  let redoStack = [];
  let dirty = false;
  let saveTimer = 0;
  let activePointerId = null;
  let activeStroke = null;
  let tempEraserActive = false;
  let holdSnapTimer = 0;
  let holdSnapAnchor = null;
  let snappedCurrentStroke = false;
  let lassoPoints = [];
  let selectedIds = new Set();
  let draggingSelection = false;
  let dragLast = null;
  let expanded = false;
  let popoverOpen = '';
  let canvasCssWidth = 0;
  let canvasCssHeight = BASE_HEIGHT;
  let lastNotice = '';
  let noticeTimer = 0;

  const portraitQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(orientation: portrait)') : null;
  const isPortraitViewport = () => Boolean(portraitQuery?.matches || window.innerHeight > window.innerWidth);
  const effectiveDockSide = () => (isPortraitViewport() ? prefs.portraitSide : prefs.side);

  const sidebar = document.createElement('aside');
  sidebar.className = 'handwriting-sidebar';
  sidebar.hidden = true;
  sidebar.setAttribute('aria-label', 'Anotações à mão');
  sidebar.dataset.orientation = isPortraitViewport() ? 'portrait' : 'landscape';
  sidebar.dataset.dockSide = effectiveDockSide();
  sidebar.tabIndex = -1;
  sidebar.innerHTML = `
    <header class="hw-header">
      <div class="hw-title-group">
        <strong>Anotações à mão</strong>
        <span data-hw-ref></span>
      </div>
      <div class="hw-header-actions">
        <button type="button" class="hw-icon-btn" data-hw-pen-only title="Rejeição de palma ativada (ignora toques da mão; S-Pen e mouse funcionam)" aria-label="Rejeição de palma" aria-pressed="true">${ICONS.palm}</button>
        <button type="button" class="hw-icon-btn" data-hw-side title="Alternar posição do painel" aria-label="Alternar posição do painel">${ICONS.dockRight}</button>
        <button type="button" class="hw-icon-btn" data-hw-expand title="Expandir área de escrita" aria-label="Expandir área de escrita" aria-pressed="false">${ICONS.expand}</button>
        <button type="button" class="hw-icon-btn" data-hw-close title="Fechar" aria-label="Fechar anotações à mão">${ICONS.close}</button>
      </div>
    </header>
    <div class="hw-mode-tabs" role="tablist" aria-label="Escopo da escrita" data-hw-mode-tabs>
      <button type="button" role="tab" data-hw-tab="chapter" aria-selected="true">Página</button>
      <button type="button" role="tab" data-hw-tab="verses-list" aria-selected="false">Versículos <span class="hw-tab-count" data-hw-verse-count hidden>0</span></button>
    </div>
    <div class="hw-verse-banner" data-hw-verse-banner hidden>
      <div class="hw-verse-banner-top">
        <button type="button" class="hw-back-btn" data-hw-back-verses aria-label="Voltar para lista">${ICONS.back}<span>Voltar</span></button>
        <span class="hw-verse-ref-pill" data-hw-verse-ref></span>
        <button type="button" class="hw-verse-delete-btn" data-hw-verse-delete title="Excluir anotação manuscrita deste trecho" aria-label="Excluir anotação manuscrita">${ICONS.trash}</button>
      </div>
      <blockquote class="hw-verse-excerpt" data-hw-verse-excerpt></blockquote>
      <input type="text" class="hw-verse-caption" data-hw-verse-caption placeholder="Legenda opcional (ex.: ideia central, aplicação)..." maxlength="240" aria-label="Legenda opcional da anotação manuscrita">
    </div>
    <div class="hw-verses-panel" data-hw-verses-panel hidden>
      <div class="hw-verses-actions">
        <button type="button" class="primary hw-new-verse-hw-btn" data-hw-new-verse-note>${ICONS.plus}<span>Anotar versículo ou trecho selecionado</span></button>
        <p class="hw-verses-tip">Selecione um ou mais versículos (ou um trecho) no texto bíblico e toque no botão acima, ou pressione e segure um versículo.</p>
      </div>
      <div class="hw-verses-list" data-hw-verses-list></div>
    </div>
    <div class="hw-workspace" data-hw-workspace>
      <nav class="hw-rail" aria-label="Ferramentas de escrita">
        <button type="button" class="hw-tool-btn" data-hw-tool="pen" title="Caneta (sensível à pressão)" aria-label="Caneta">${ICONS.pen}</button>
        <button type="button" class="hw-tool-btn" data-hw-tool="pencil" title="Lápis" aria-label="Lápis">${ICONS.pencil}</button>
        <button type="button" class="hw-tool-btn" data-hw-tool="highlighter" title="Marca-texto" aria-label="Marca-texto">${ICONS.highlighter}</button>
        <button type="button" class="hw-tool-btn" data-hw-tool="eraser" title="Borracha (ou botão lateral da S-Pen)" aria-label="Borracha">${ICONS.eraser}</button>
        <button type="button" class="hw-tool-btn" data-hw-tool="lasso" title="Laço (selecionar, mover, recolorir)" aria-label="Laço de seleção">${ICONS.lasso}</button>
        <span class="hw-rail-sep" aria-hidden="true"></span>
        <div class="hw-quick-pens" role="group" aria-label="Canetas favoritas">
          <button type="button" class="hw-quick-pen-btn" data-hw-quick-pen="0" title="Caneta favorita 1" aria-label="Caneta favorita 1"><i></i></button>
          <button type="button" class="hw-quick-pen-btn" data-hw-quick-pen="1" title="Caneta favorita 2" aria-label="Caneta favorita 2"><i></i></button>
          <button type="button" class="hw-quick-pen-btn" data-hw-quick-pen="2" title="Caneta favorita 3" aria-label="Caneta favorita 3"><i></i></button>
        </div>
        <button type="button" class="hw-tool-btn hw-color-trigger" data-hw-popover="style" title="Cor, ponta e espessura" aria-label="Cor, ponta e espessura">
          <span class="hw-color-dot" data-hw-color-dot></span>
        </button>
        <button type="button" class="hw-tool-btn" data-hw-popover="template" title="Papel, espaço e exportação" aria-label="Papel e opções da página">${ICONS.grid}</button>
        <span class="hw-rail-sep" aria-hidden="true"></span>
        <button type="button" class="hw-tool-btn" data-hw-undo title="Desfazer (Ctrl+Z)" aria-label="Desfazer" disabled>${ICONS.undo}</button>
        <button type="button" class="hw-tool-btn" data-hw-redo title="Refazer (Ctrl+Y)" aria-label="Refazer" disabled>${ICONS.redo}</button>
        <button type="button" class="hw-tool-btn hw-tool-danger" data-hw-clear title="Limpar área atual" aria-label="Limpar área atual">${ICONS.trash}</button>
      </nav>
      <div class="hw-popover" data-hw-popover-panel hidden></div>
      <div class="hw-canvas-scroll" data-hw-scroll>
        <div class="hw-sheet" data-hw-sheet data-template="${prefs.template}">
          <canvas class="hw-canvas" data-hw-canvas></canvas>
          <div class="hw-cursor-ring" data-hw-cursor-ring hidden></div>
          <div class="hw-selection-bar" data-hw-selection-bar hidden>
            <span data-hw-selection-count></span>
            <button type="button" class="hw-sel-icon-btn" data-hw-sel-recolor title="Aplicar cor ativa à seleção" aria-label="Aplicar cor ativa">${ICONS.palette}</button>
            <button type="button" class="hw-sel-icon-btn" data-hw-sel-duplicate title="Duplicar seleção" aria-label="Duplicar seleção">${ICONS.copy}</button>
            <button type="button" class="hw-sel-delete" data-hw-sel-delete aria-label="Apagar seleção">${ICONS.trash}<span>Excluir</span></button>
            <button type="button" class="hw-sel-cancel" data-hw-sel-cancel aria-label="Desmarcar">Pronto</button>
          </div>
          <p class="hw-empty-hint" data-hw-empty>Escreva com a S-Pen ou mouse. Segure parado no fim de um traço para fazer linha reta.</p>
        </div>
      </div>
    </div>
    <footer class="hw-footer">
      <span data-hw-mode-status></span>
      <span data-hw-count></span>
    </footer>
  `;

  const modeTabsEl = sidebar.querySelector('[data-hw-mode-tabs]');
  const verseCountBadge = sidebar.querySelector('[data-hw-verse-count]');
  const verseBanner = sidebar.querySelector('[data-hw-verse-banner]');
  const verseRefEl = sidebar.querySelector('[data-hw-verse-ref]');
  const verseExcerptEl = sidebar.querySelector('[data-hw-verse-excerpt]');
  const verseCaptionInput = sidebar.querySelector('[data-hw-verse-caption]');
  const verseDeleteBtn = sidebar.querySelector('[data-hw-verse-delete]');
  const versesPanel = sidebar.querySelector('[data-hw-verses-panel]');
  const versesListEl = sidebar.querySelector('[data-hw-verses-list]');
  const newVerseBtn = sidebar.querySelector('[data-hw-new-verse-note]');
  const workspaceEl = sidebar.querySelector('[data-hw-workspace]');
  const scrollEl = sidebar.querySelector('[data-hw-scroll]');
  const sheetEl = sidebar.querySelector('[data-hw-sheet]');
  const canvas = sidebar.querySelector('[data-hw-canvas]');
  const ctx = canvas.getContext('2d');
  const cursorRing = sidebar.querySelector('[data-hw-cursor-ring]');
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

  function showTransientNotice(msg, ms = 1900) {
    lastNotice = msg;
    updateFooter();
    window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => {
      lastNotice = '';
      updateFooter();
    }, ms);
  }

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
    if (viewMode === 'verse-edit' && verseTarget) {
      const caption = verseCaptionInput.value.trim();
      verseTarget.value = saved;
      verseTarget.caption = caption;
      verseTarget.save(saved, caption);
      updateVerseCountBadge();
      updateFooter();
      return;
    }
    context.save(saved);
    updateHandwritingTriggerBadge(context.trigger, hasAnyChapterHandwriting());
    updateFooter();
  }

  function hasAnyChapterHandwriting() {
    if (!context) return false;
    if (countHandwritingStrokes(context.value) > 0) return true;
    const verseNotes = context.getVerseHandwritingNotes?.() || [];
    return verseNotes.length > 0;
  }

  function updateVerseCountBadge() {
    const items = context?.getVerseHandwritingNotes?.() || [];
    verseCountBadge.textContent = String(items.length);
    verseCountBadge.hidden = items.length === 0;
  }

  function baseHeightForMode() {
    return viewMode === 'verse-edit' ? VERSE_BASE_HEIGHT : BASE_HEIGHT;
  }

  function computeNeededHeight() {
    let maxY = baseHeightForMode();
    for (const s of data.strokes) {
      for (const pt of s.points) {
        if (pt[1] + GROW_MARGIN > maxY) maxY = pt[1] + GROW_MARGIN;
      }
    }
    return Math.ceil(maxY / 100) * 100;
  }

  function resizeCanvas() {
    if (viewMode === 'verses-list') return;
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
    if (viewMode === 'verses-list') return;
    const isDark = isDarkTheme();
    ctx.clearRect(0, 0, canvasCssWidth, canvasCssHeight);

    for (const stroke of data.strokes) {
      if (stroke.tool === 'highlighter') drawStroke(ctx, stroke, isDark);
    }
    for (const stroke of data.strokes) {
      if (stroke.tool !== 'highlighter') drawStroke(ctx, stroke, isDark);
    }
    if (activeStroke) {
      drawStroke(ctx, activeStroke, isDark);
    }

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

    if (selectedIds.size > 0) {
      const selected = data.strokes.filter(s => selectedIds.has(s.id));
      const b = allStrokesBounds(selected);
      if (b) {
        ctx.save();
        ctx.strokeStyle = isDark ? '#77c29e' : '#2d6a4f';
        ctx.fillStyle = isDark ? 'rgba(119, 194, 158, 0.08)' : 'rgba(45, 106, 79, 0.07)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 3]);
        ctx.fillRect(b.minX - 6, b.minY - 6, b.width + 12, b.height + 12);
        ctx.strokeRect(b.minX - 6, b.minY - 6, b.width + 12, b.height + 12);
        ctx.restore();
      }
    }

    emptyHint.hidden = data.strokes.length > 0 || Boolean(activeStroke);
    emptyHint.textContent = viewMode === 'verse-edit'
      ? 'Anote à mão sobre este versículo ou trecho. Segure parado no fim de um traço para fazer linha reta.'
      : 'Escreva com a S-Pen ou mouse. Segure parado no fim de um traço para fazer linha reta.';
    selBar.hidden = selectedIds.size === 0;
    if (selectedIds.size > 0) {
      selCount.textContent = `${selectedIds.size} ${selectedIds.size === 1 ? 'traço' : 'traços'}`;
    }
  }

  function renderVersesList() {
    const items = context?.getVerseHandwritingNotes?.() || [];
    updateVerseCountBadge();
    if (!items.length) {
      versesListEl.innerHTML = '<p class="hw-verses-empty">Nenhuma anotação manuscrita vinculada a versículos neste capítulo ainda.</p>';
      return;
    }
    const isDark = isDarkTheme();
    versesListEl.innerHTML = items.map((item, idx) => {
      const thumb = renderHandwritingThumbnailDataUrl(item.handwriting, { width: 320, height: 112, isDark });
      const strokeCount = countHandwritingStrokes(item.handwriting);
      return `
        <article class="hw-verse-card" data-hw-verse-card="${idx}">
          <div class="hw-verse-card-head">
            <span class="hw-verse-ref-pill">${escapeHtml(item.reference)}</span>
            <span class="hw-verse-card-meta">${strokeCount} ${strokeCount === 1 ? 'traço' : 'traços'}</span>
            <button type="button" class="hw-icon-btn hw-card-del" data-hw-card-del="${idx}" title="Excluir" aria-label="Excluir anotação de ${escapeHtml(item.reference)}">${ICONS.trash}</button>
          </div>
          ${item.excerpt ? `<blockquote class="hw-verse-card-excerpt">${escapeHtml(item.excerpt)}</blockquote>` : ''}
          ${thumb ? `<button type="button" class="hw-verse-card-thumb" data-hw-card-open="${idx}" aria-label="Editar anotação manuscrita de ${escapeHtml(item.reference)}"><img src="${thumb}" alt="Prévia da anotação manuscrita"></button>` : ''}
          ${item.caption ? `<p class="hw-verse-card-caption">${escapeHtml(item.caption)}</p>` : ''}
          <div class="hw-verse-card-footer">
            <button type="button" class="quiet-button" data-hw-card-open="${idx}">Editar à mão</button>
          </div>
        </article>
      `;
    }).join('');

    versesListEl.querySelectorAll('[data-hw-card-open]').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = items[Number(btn.dataset.hwCardOpen)];
        if (!item) return;
        enterVerseEditMode(item);
      });
    });
    versesListEl.querySelectorAll('[data-hw-card-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = items[Number(btn.dataset.hwCardDel)];
        if (!item?.remove) return;
        confirmClear(() => {
          item.remove();
          renderVersesList();
          updateHandwritingTriggerBadge(context?.trigger, hasAnyChapterHandwriting());
        });
      });
    });
  }

  function applyViewModeUI() {
    const isList = viewMode === 'verses-list';
    const isVerseEdit = viewMode === 'verse-edit';
    modeTabsEl.hidden = isVerseEdit;
    modeTabsEl.querySelectorAll('[data-hw-tab]').forEach(btn => {
      const active = btn.dataset.hwTab === viewMode;
      btn.setAttribute('aria-selected', String(active));
      btn.classList.toggle('is-active', active);
    });
    versesPanel.hidden = !isList;
    verseBanner.hidden = !isVerseEdit;
    workspaceEl.hidden = isList;

    if (isVerseEdit && verseTarget) {
      verseRefEl.textContent = verseTarget.reference || 'Trecho selecionado';
      verseExcerptEl.textContent = verseTarget.excerpt || '';
      verseExcerptEl.hidden = !verseTarget.excerpt;
      verseCaptionInput.value = verseTarget.caption || '';
      verseDeleteBtn.hidden = typeof verseTarget.remove !== 'function';
    }
    updateVerseCountBadge();
  }

  function enterChapterMode() {
    if (dirty) flushSave();
    viewMode = 'chapter';
    verseTarget = null;
    closePopover();
    data = normalizeHandwritingData(context?.value, prefs.template);
    undoStack = [];
    redoStack = [];
    selectedIds.clear();
    canvasCssHeight = BASE_HEIGHT;
    scrollEl.scrollTop = 0;
    applyViewModeUI();
    syncHistoryButtons();
    syncToolbarUI();
    requestAnimationFrame(resizeCanvas);
  }

  function enterVersesListMode() {
    if (dirty) flushSave();
    viewMode = 'verses-list';
    verseTarget = null;
    closePopover();
    selectedIds.clear();
    applyViewModeUI();
    renderVersesList();
    updateFooter();
  }

  function enterVerseEditMode(target) {
    if (dirty) flushSave();
    viewMode = 'verse-edit';
    verseTarget = target;
    closePopover();
    data = normalizeHandwritingData(target.value || target.handwriting, prefs.template);
    undoStack = [];
    redoStack = [];
    selectedIds.clear();
    canvasCssHeight = VERSE_BASE_HEIGHT;
    scrollEl.scrollTop = 0;
    applyViewModeUI();
    syncHistoryButtons();
    syncToolbarUI();
    requestAnimationFrame(resizeCanvas);
  }

  function updateFooter() {
    if (lastNotice) {
      modeStatus.textContent = lastNotice;
      const n = data.strokes.length;
      countEl.textContent = viewMode === 'verses-list' ? '' : (n === 0 ? 'Vazio' : `${n} ${n === 1 ? 'traço' : 'traços'}`);
      return;
    }
    if (viewMode === 'verses-list') {
      const items = context?.getVerseHandwritingNotes?.() || [];
      modeStatus.textContent = 'Manuscritos por versículo';
      countEl.textContent = items.length === 0 ? 'Nenhum' : `${items.length} ${items.length === 1 ? 'nota' : 'notas'}`;
      return;
    }
    const toolLabel = prefs.tool === 'pen'
      ? `Caneta (${PEN_NIBS.find(n => n.id === prefs.penNib)?.label || 'Tinteiro'})`
      : prefs.tool === 'pencil' ? 'Lápis'
        : prefs.tool === 'highlighter' ? 'Marca-texto'
          : prefs.tool === 'eraser' ? (prefs.eraserMode === 'stroke' ? 'Borracha (traço)' : 'Borracha (área)')
            : 'Laço';
    modeStatus.textContent = `${toolLabel}${prefs.penOnly ? ' · Palma bloqueada' : ''}`;
    const n = data.strokes.length;
    countEl.textContent = n === 0 ? 'Vazio' : `${n} ${n === 1 ? 'traço' : 'traços'}`;
  }

  function syncToolbarUI() {
    const isDark = isDarkTheme();
    const isPortrait = isPortraitViewport();
    const activeSide = isPortrait ? prefs.portraitSide : prefs.side;
    sidebar.dataset.orientation = isPortrait ? 'portrait' : 'landscape';
    sidebar.dataset.dockSide = activeSide;
    sidebar.classList.toggle('is-portrait', isPortrait);
    sidebar.classList.toggle('is-left', !isPortrait && activeSide === 'left');
    sidebar.classList.toggle('is-top', isPortrait && activeSide === 'top');
    sidebar.classList.toggle('is-expanded', expanded);
    sidebar.classList.toggle('is-pen-only', prefs.penOnly);
    canvas.dataset.tool = prefs.tool;
    sheetEl.dataset.template = data.template;

    sidebar.querySelectorAll('[data-hw-tool]').forEach(btn => {
      const active = btn.dataset.hwTool === prefs.tool;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    sidebar.querySelectorAll('[data-hw-quick-pen]').forEach(btn => {
      const idx = Number(btn.dataset.hwQuickPen);
      const qp = prefs.quickPens[idx] || DEFAULT_QUICK_PENS[0];
      const dot = btn.querySelector('i');
      if (dot) {
        dot.style.background = resolveColor(qp.color, isDark);
        const s = Math.min(16, Math.max(7, qp.width * 3.1));
        dot.style.width = `${s}px`;
        dot.style.height = `${s}px`;
      }
      const isSelected = prefs.tool === 'pen' && prefs.activeQuickPen === idx;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
    });

    colorDot.style.background = resolveColor(prefs.color, isDark);
    penOnlyBtn.classList.toggle('is-active', prefs.penOnly);
    penOnlyBtn.setAttribute('aria-pressed', String(prefs.penOnly));
    penOnlyBtn.title = prefs.penOnly
      ? 'Rejeição de palma ativada (ignora mão/dedo; S-Pen e mouse funcionam). Toque para permitir dedo.'
      : 'Rejeição de palma desativada (toque, dedo, S-Pen e mouse desenham). Toque para ativar.';
    if (isPortrait) {
      sideBtn.innerHTML = activeSide === 'top' ? ICONS.dockBottom : ICONS.dockTop;
      sideBtn.title = activeSide === 'top' ? 'Mover painel para baixo do texto' : 'Mover painel para cima do texto';
      sideBtn.setAttribute('aria-label', sideBtn.title);
    } else {
      sideBtn.innerHTML = activeSide === 'left' ? ICONS.dockRight : ICONS.dockLeft;
      sideBtn.title = activeSide === 'left' ? 'Mover painel para a direita' : 'Mover painel para a esquerda';
      sideBtn.setAttribute('aria-label', sideBtn.title);
    }
    expandBtn.innerHTML = expanded ? ICONS.shrink : ICONS.expand;
    expandBtn.setAttribute('aria-pressed', String(expanded));
    expandBtn.title = expanded ? 'Voltar ao tamanho normal' : 'Expandir área de escrita';
    updateFooter();
  }

  function syncActiveQuickPenFromPrefs() {
    if (prefs.tool !== 'pen') return;
    const qp = prefs.quickPens[prefs.activeQuickPen];
    if (!qp) return;
    qp.color = prefs.color;
    qp.width = prefs.penWidth;
    qp.nib = prefs.penNib;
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

  function exportCurrentSheetPng() {
    if (!data.strokes.length) {
      showTransientNotice('Nada para exportar ainda.');
      return;
    }
    const isDark = isDarkTheme();
    const bounds = allStrokesBounds(data.strokes);
    const width = Math.max(420, Math.min(2000, Math.ceil(Math.max(canvasCssWidth, (bounds?.maxX || 0) + 32))));
    const height = Math.max(320, Math.min(4000, Math.ceil((bounds?.maxY || BASE_HEIGHT) + 48)));
    const scale = 2;
    const out = document.createElement('canvas');
    out.width = width * scale;
    out.height = height * scale;
    const octx = out.getContext('2d');
    if (!octx) return;
    octx.scale(scale, scale);
    drawPaperTemplate(octx, width, height, data.template, isDark);
    for (const s of data.strokes) if (s.tool === 'highlighter') drawStroke(octx, s, isDark);
    for (const s of data.strokes) if (s.tool !== 'highlighter') drawStroke(octx, s, isDark);
    const refLabel = (viewMode === 'verse-edit' && verseTarget?.reference) || context?.title || 'anotacoes';
    const slug = refLabel.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'anotacoes';
    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = `canvas-biblico-${slug}.png`;
    document.body.append(a);
    a.click();
    a.remove();
    showTransientNotice('Imagem PNG exportada.');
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
        <div class="hw-pop-section">
          <label class="hw-pop-toggle">
            <input type="checkbox" data-hw-snap-toggle ${prefs.snapLines ? 'checked' : ''}>
            <span>Linha reta ao segurar parado</span>
          </label>
        </div>
        <div class="hw-pop-actions">
          <button type="button" class="quiet-button hw-pop-action-btn" data-hw-add-space>${ICONS.plus}<span>Mais espaço</span></button>
          <button type="button" class="quiet-button hw-pop-action-btn" data-hw-export-png>${ICONS.download}<span>Exportar PNG</span></button>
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
      popoverEl.querySelector('[data-hw-snap-toggle]')?.addEventListener('change', event => {
        prefs.snapLines = Boolean(event.target.checked);
        saveHandwritingPrefs(prefs);
      });
      popoverEl.querySelector('[data-hw-add-space]')?.addEventListener('click', () => {
        canvasCssHeight += GROW_STEP;
        resizeCanvas();
        scrollEl.scrollTo({ top: scrollEl.scrollHeight, behavior: 'smooth' });
        closePopover();
        showTransientNotice('Mais espaço adicionado.');
      });
      popoverEl.querySelector('[data-hw-export-png]')?.addEventListener('click', () => {
        closePopover();
        exportCurrentSheetPng();
      });
      return;
    }

    if (prefs.tool === 'eraser') {
      popoverEl.innerHTML = `
        <div class="hw-pop-section">
          <span class="hw-pop-label">Modo da borracha</span>
          <div class="hw-segmented">
            <button type="button" class="${prefs.eraserMode === 'stroke' ? 'is-active' : ''}" data-hw-eraser-mode="stroke">Por traço</button>
            <button type="button" class="${prefs.eraserMode === 'partial' ? 'is-active' : ''}" data-hw-eraser-mode="partial">Por área</button>
          </div>
          <small class="hw-pop-hint">O botão lateral da S-Pen apaga traços automaticamente enquanto pressionado.</small>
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
    const isPen = prefs.tool === 'pen';
    const minW = isHi ? 8 : 1;
    const maxW = isHi ? 40 : (prefs.tool === 'pencil' ? 10 : 14);
    const curW = currentStrokeWidth();
    const isDark = isDarkTheme();
    const quickSizes = isHi ? [12, 18, 26, 34] : [1.5, 2.6, 4.5, 7.5];

    popoverEl.innerHTML = `
      ${isPen ? `
        <div class="hw-pop-section">
          <span class="hw-pop-label">Tipo de ponta</span>
          <div class="hw-segmented hw-segmented-3">
            ${PEN_NIBS.map(nib => `
              <button type="button" class="${prefs.penNib === nib.id ? 'is-active' : ''}" data-hw-nib="${nib.id}">${nib.label}</button>
            `).join('')}
          </div>
        </div>
      ` : ''}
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

    popoverEl.querySelectorAll('[data-hw-nib]').forEach(btn => {
      btn.addEventListener('click', () => {
        prefs.penNib = btn.dataset.hwNib;
        syncActiveQuickPenFromPrefs();
        saveHandwritingPrefs(prefs);
        syncToolbarUI();
        renderPopover();
      });
    });
    popoverEl.querySelectorAll('[data-hw-color]').forEach(btn => {
      btn.addEventListener('click', () => {
        prefs.color = btn.dataset.hwColor;
        syncActiveQuickPenFromPrefs();
        saveHandwritingPrefs(prefs);
        syncToolbarUI();
        renderPopover();
      });
    });
    popoverEl.querySelector('[data-hw-color-custom]')?.addEventListener('input', event => {
      prefs.color = event.target.value;
      syncActiveQuickPenFromPrefs();
      saveHandwritingPrefs(prefs);
      syncToolbarUI();
    });
    popoverEl.querySelectorAll('[data-hw-size]').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.hwSize);
        if (prefs.tool === 'highlighter') prefs.highlighterWidth = val;
        else if (prefs.tool === 'pencil') prefs.pencilWidth = val;
        else prefs.penWidth = val;
        syncActiveQuickPenFromPrefs();
        saveHandwritingPrefs(prefs);
        syncToolbarUI();
        renderPopover();
      });
    });
    popoverEl.querySelector('[data-hw-width-range]')?.addEventListener('input', event => {
      const val = Number(event.target.value);
      if (prefs.tool === 'highlighter') prefs.highlighterWidth = val;
      else if (prefs.tool === 'pencil') prefs.pencilWidth = val;
      else prefs.penWidth = val;
      syncActiveQuickPenFromPrefs();
      saveHandwritingPrefs(prefs);
      syncToolbarUI();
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

  function clearHoldSnap() {
    window.clearTimeout(holdSnapTimer);
    holdSnapTimer = 0;
    holdSnapAnchor = null;
  }

  function scheduleHoldSnap(x, y, p) {
    if (!prefs.snapLines || !activeStroke || snappedCurrentStroke) return;
    if (!holdSnapAnchor || Math.hypot(x - holdSnapAnchor.x, y - holdSnapAnchor.y) > HOLD_SNAP_MOVE_THRESHOLD) {
      window.clearTimeout(holdSnapTimer);
      holdSnapAnchor = { x, y, p };
      holdSnapTimer = window.setTimeout(() => {
        if (!activeStroke || snappedCurrentStroke || activeStroke.points.length < 3) return;
        const start = activeStroke.points[0];
        const end = activeStroke.points[activeStroke.points.length - 1];
        const len = Math.hypot(end[0] - start[0], end[1] - start[1]);
        if (len < HOLD_SNAP_MIN_LENGTH) return;
        snappedCurrentStroke = true;
        const avgP = activeStroke.points.reduce((s, pt) => s + (pt[2] ?? 0.5), 0) / activeStroke.points.length;
        const pressure = round2(Math.max(0.25, Math.min(0.95, avgP)));
        activeStroke.points = [
          [start[0], start[1], pressure],
          [end[0], end[1], pressure],
        ];
        try { navigator.vibrate?.(8); } catch {}
        render();
        showTransientNotice('Linha reta ajustada.', 1200);
      }, HOLD_SNAP_MS);
    }
  }

  function updateCursorRing(event) {
    if (event.pointerType === 'touch' || prefs.tool === 'lasso' || viewMode === 'verses-list') {
      cursorRing.hidden = true;
      return;
    }
    const { x, y } = canvasCoords(event);
    const isEraser = tempEraserActive || prefs.tool === 'eraser';
    const size = isEraser
      ? (prefs.eraserMode === 'partial' ? 26 : 20)
      : Math.max(6, Math.min(44, currentStrokeWidth() * (prefs.tool === 'highlighter' ? 1 : 1.4)));
    cursorRing.hidden = false;
    cursorRing.style.width = `${size}px`;
    cursorRing.style.height = `${size}px`;
    cursorRing.style.left = `${x}px`;
    cursorRing.style.top = `${y}px`;
    cursorRing.classList.toggle('is-eraser', isEraser);
    cursorRing.style.borderColor = isEraser ? '' : resolveColor(prefs.color, isDarkTheme());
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
    const b = allStrokesBounds(data.strokes.filter(s => selectedIds.has(s.id)));
    if (!b) return false;
    return x >= b.minX - 8 && x <= b.maxX + 8 && y >= b.minY - 8 && y <= b.maxY + 8;
  }

  canvas.addEventListener('pointerdown', event => {
    if (popoverOpen) closePopover();
    if (event.button !== 0 && event.button !== 5 && event.buttons !== 32) return;
    // Smart palm rejection: block touch (palm/finger) while letting S-Pen ('pen') and mouse/trackpad work
    if (prefs.penOnly && event.pointerType === 'touch') return;

    event.preventDefault();
    canvas.setPointerCapture?.(event.pointerId);
    activePointerId = event.pointerId;
    const { x, y, p } = canvasCoords(event);
    snappedCurrentStroke = false;
    clearHoldSnap();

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
      nib: prefs.tool === 'pen' ? prefs.penNib : 'fountain',
      color: prefs.color,
      width: currentStrokeWidth(),
      opacity: prefs.tool === 'highlighter' ? prefs.highlighterOpacity : (prefs.tool === 'pencil' ? 0.72 : 1),
      points: [[x, y, p]],
    };
    render();
  });

  canvas.addEventListener('pointermove', event => {
    updateCursorRing(event);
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
    let lastX = 0, lastY = 0, lastP = 0.5;
    if (snappedCurrentStroke) {
      const { x, y, p } = canvasCoords(event);
      const start = activeStroke.points[0];
      activeStroke.points = [start, [x, y, round2(Math.max(0.25, Math.min(0.95, p)))]];
      if (y > canvasCssHeight - GROW_MARGIN) shouldGrow = true;
    } else {
      for (const sample of samples) {
        const { x, y, p } = canvasCoords(sample);
        lastX = x; lastY = y; lastP = p;
        const last = activeStroke.points[activeStroke.points.length - 1];
        const dx = x - last[0];
        const dy = y - last[1];
        if (dx * dx + dy * dy >= 1.2) {
          activeStroke.points.push([x, y, p]);
        }
        if (y > canvasCssHeight - GROW_MARGIN) shouldGrow = true;
      }
      scheduleHoldSnap(lastX, lastY, lastP);
    }
    if (shouldGrow) {
      canvasCssHeight += GROW_STEP;
      resizeCanvas();
    } else {
      render();
    }
  });

  const finishPointer = event => {
    clearHoldSnap();
    if (activePointerId !== event.pointerId) return;
    canvas.releasePointerCapture?.(event.pointerId);
    activePointerId = null;
    snappedCurrentStroke = false;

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
          if (s.points.some(([px, py]) => pointInPolygon(px, py, lassoPoints))) {
            selectedIds.add(s.id);
          }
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
  canvas.addEventListener('pointerleave', () => { cursorRing.hidden = true; });
  canvas.addEventListener('contextmenu', event => event.preventDefault());

  // Mode tabs & verse note controls
  modeTabsEl.querySelectorAll('[data-hw-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.hwTab === 'verses-list') enterVersesListMode();
      else enterChapterMode();
    });
  });

  sidebar.querySelector('[data-hw-back-verses]').addEventListener('click', () => {
    enterVersesListMode();
  });

  verseCaptionInput.addEventListener('input', () => {
    if (viewMode !== 'verse-edit' || !verseTarget) return;
    scheduleSave();
  });

  verseDeleteBtn.addEventListener('click', () => {
    if (viewMode !== 'verse-edit' || !verseTarget?.remove) return;
    const removeFn = verseTarget.remove;
    confirmClear(() => {
      dirty = false;
      window.clearTimeout(saveTimer);
      removeFn();
      updateHandwritingTriggerBadge(context?.trigger, hasAnyChapterHandwriting());
      enterVersesListMode();
    });
  });

  newVerseBtn.addEventListener('click', () => {
    const target = context?.createVerseNoteFromSelection?.();
    if (!target) {
      showTransientNotice('Selecione um versículo ou trecho no texto bíblico primeiro.', 2600);
      return;
    }
    enterVerseEditMode(target);
  });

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

  sidebar.querySelectorAll('[data-hw-quick-pen]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.hwQuickPen);
      const alreadyActive = prefs.tool === 'pen' && prefs.activeQuickPen === idx;
      prefs.activeQuickPen = idx;
      const qp = prefs.quickPens[idx] || DEFAULT_QUICK_PENS[0];
      prefs.tool = 'pen';
      prefs.color = qp.color;
      prefs.penWidth = qp.width;
      prefs.penNib = qp.nib;
      saveHandwritingPrefs(prefs);
      selectedIds.clear();
      if (alreadyActive) {
        popoverOpen = popoverOpen === 'style' ? '' : 'style';
        renderPopover();
      } else {
        closePopover();
      }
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

  function performUndo() {
    if (!undoStack.length) return;
    redoStack.push(snapshotStrokes());
    data.strokes = undoStack.pop();
    selectedIds.clear();
    syncHistoryButtons();
    render();
    scheduleSave();
  }

  function performRedo() {
    if (!redoStack.length) return;
    undoStack.push(snapshotStrokes());
    data.strokes = redoStack.pop();
    selectedIds.clear();
    syncHistoryButtons();
    render();
    scheduleSave();
  }

  undoBtn.addEventListener('click', performUndo);
  redoBtn.addEventListener('click', performRedo);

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

  sidebar.querySelector('[data-hw-sel-recolor]').addEventListener('click', () => {
    if (!selectedIds.size) return;
    pushUndo();
    for (const s of data.strokes) {
      if (selectedIds.has(s.id)) s.color = prefs.color;
    }
    render();
    scheduleSave(true);
    showTransientNotice('Cor aplicada à seleção.');
  });

  sidebar.querySelector('[data-hw-sel-duplicate]').addEventListener('click', () => {
    if (!selectedIds.size) return;
    pushUndo();
    const copies = [];
    const nextSelected = new Set();
    for (const s of data.strokes) {
      if (!selectedIds.has(s.id)) continue;
      const id = makeStrokeId();
      copies.push({
        ...s,
        id,
        points: s.points.map(pt => [round1(pt[0] + 18), round1(pt[1] + 18), pt[2]]),
      });
      nextSelected.add(id);
    }
    data.strokes.push(...copies);
    selectedIds = nextSelected;
    render();
    scheduleSave(true);
    showTransientNotice('Seleção duplicada.');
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
    showTransientNotice(prefs.penOnly ? 'Rejeição de palma ativada.' : 'Toque com o dedo liberado.');
  });

  sideBtn.addEventListener('click', () => {
    if (isPortraitViewport()) {
      prefs.portraitSide = prefs.portraitSide === 'top' ? 'bottom' : 'top';
    } else {
      prefs.side = prefs.side === 'left' ? 'right' : 'left';
    }
    saveHandwritingPrefs(prefs);
    closePopover();
    syncToolbarUI();
    requestAnimationFrame(resizeCanvas);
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

  sidebar.addEventListener('keydown', event => {
    const inInput = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
    if (inInput) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) performRedo();
      else performUndo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      performRedo();
      return;
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && selectedIds.size > 0) {
      event.preventDefault();
      pushUndo();
      data.strokes = data.strokes.filter(s => !selectedIds.has(s.id));
      selectedIds.clear();
      render();
      scheduleSave(true);
      return;
    }
    if (event.key === 'Escape') {
      if (popoverOpen) {
        event.preventDefault();
        closePopover();
      } else if (selectedIds.size > 0) {
        event.preventDefault();
        selectedIds.clear();
        render();
      }
    }
  });

  const resizeObserver = new ResizeObserver(() => {
    if (!sidebar.hidden && viewMode !== 'verses-list') resizeCanvas();
  });
  resizeObserver.observe(scrollEl);

  const onOrientationChange = () => {
    closePopover();
    syncToolbarUI();
    if (!sidebar.hidden && viewMode !== 'verses-list') {
      requestAnimationFrame(resizeCanvas);
    }
  };
  if (portraitQuery?.addEventListener) portraitQuery.addEventListener('change', onOrientationChange);
  else if (portraitQuery?.addListener) portraitQuery.addListener(onOrientationChange);
  window.addEventListener('resize', () => {
    const nextOrientation = isPortraitViewport() ? 'portrait' : 'landscape';
    if (sidebar.dataset.orientation !== nextOrientation) onOrientationChange();
  });

  const themeObserver = new MutationObserver(() => {
    syncToolbarUI();
    if (!sidebar.hidden) {
      if (viewMode === 'verses-list') renderVersesList();
      else render();
    }
  });
  themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

  sidebar._hwFlush = flushSave;
  sidebar._hwIsInVerseEditor = () => viewMode === 'verse-edit';
  sidebar._hwLoadContext = (nextContext, { mode = 'chapter', verseNoteTarget = null, preserveMode = false } = {}) => {
    if (dirty && context) flushSave();
    const sameChapter = context?.handwritingKey === nextContext.handwritingKey;
    context = nextContext;
    sidebar.dataset.handwritingKey = nextContext.handwritingKey;
    refEl.textContent = nextContext.notebookName
      ? `${nextContext.title} · ${nextContext.notebookName}`
      : nextContext.title;

    if (mode === 'verse-edit' && verseNoteTarget) {
      enterVerseEditMode(verseNoteTarget);
      updateHandwritingTriggerBadge(nextContext.trigger, hasAnyChapterHandwriting());
      return;
    }

    if (preserveMode && sameChapter) {
      updateVerseCountBadge();
      if (viewMode === 'verses-list') {
        renderVersesList();
      } else if (viewMode === 'chapter') {
        data = normalizeHandwritingData(nextContext.value, prefs.template);
        render();
      }
      updateHandwritingTriggerBadge(nextContext.trigger, hasAnyChapterHandwriting());
      return;
    }

    if (mode === 'verses-list') {
      enterVersesListMode();
      updateHandwritingTriggerBadge(nextContext.trigger, hasAnyChapterHandwriting());
      return;
    }

    viewMode = 'chapter';
    verseTarget = null;
    data = normalizeHandwritingData(nextContext.value, prefs.template);
    if (!sameChapter) {
      undoStack = [];
      redoStack = [];
      selectedIds.clear();
      canvasCssHeight = BASE_HEIGHT;
      scrollEl.scrollTop = 0;
    }
    applyViewModeUI();
    syncHistoryButtons();
    syncToolbarUI();
    requestAnimationFrame(resizeCanvas);
    updateHandwritingTriggerBadge(nextContext.trigger, hasAnyChapterHandwriting());
  };

  return sidebar;
}
