import { merge3, same } from './share-merge.js';
import { isAndroidApp, androidSend, androidOn } from './android-app.js';
import { DOCK_ICONS, askPanelSide, oppositeSide } from './panel-side.js';
import { attachToolbarOverflow } from './toolbar-overflow.js';
import { MAX_SDOCX_FILE_BYTES, SdocxFormatError, parseSdocxToStrokes } from './sdocx-import.js';

// O app Android lê o botão da S Pen direto do sistema, inclusive com a ponta encostada, o que o navegador não informa.
let nativePenErase = false;
androidOn('pen', message => { nativePenErase = message.erase === true; });
// O Android já desenha um anel sob a caneta no ar, sem atraso, e o navegador não consegue escondê-lo.
// Com "Site para computador" ligado, o Chrome do tablet se apresenta como Linux.
const systemDrawsPenHover = () => /Android/i.test(navigator.userAgent) || (/Linux/i.test(navigator.platform) && navigator.maxTouchPoints > 0);

const PREFS_KEY = 'canvas-biblico-handwriting-prefs-v1';
const PREFS_VERSION = 3;
const MAX_HISTORY = 50;
const BASE_HEIGHT = 1000;
const GROW_MARGIN = 200;
const GROW_STEP = 480;
// Campo embutido: a altura sobe em degraus fixos quando um traço entra no último quarto da folha (no máximo duas
// linhas, nas folhas altas) e desce pelos mesmos degraus quando esse traço é apagado ou desfeito.
const FIT_LINE = 32;
const FIT_STEP = FIT_LINE * 3;
const fitReserve = height => Math.min(height / 4, FIT_LINE * 2);
function fitHeight(base, bottom) {
  let height = base;
  while (bottom > height - fitReserve(height)) height += FIT_STEP;
  return height;
}
const HOVER_RING_MS = 350;
const SAVE_DELAY_MS = 260;
const SAVE_MAX_WAIT_MS = 2500; // com a caneta em movimento, salvar espera uma pausa até este limite
const HOLD_SNAP_MS = 650;
const HOLD_SNAP_MOVE_THRESHOLD = 4.5;
const HOLD_SNAP_MIN_LENGTH = 36;

const DEFAULT_QUICK_PENS = [
  { color: 'ink-auto', width: 1.6, nib: 'fountain' },
  { color: '#1d5ec4', width: 1.6, nib: 'fountain' },
  { color: '#c73a32', width: 1.6, nib: 'ballpoint' },
];

const DEFAULT_PREFS = {
  prefsVersion: PREFS_VERSION,
  side: 'left',
  portraitSide: 'bottom',
  sideAsked: { landscape: false, portrait: false },
  penOnly: true, // Palm rejection enabled by default (blocks touch, allows S-Pen & mouse)
  snapLines: true,
  tool: 'pen',
  penNib: 'fountain',
  eraserMode: 'stroke',
  color: 'ink-auto',
  penWidth: 1.6,
  pencilWidth: 1.2,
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
  dockLeft: DOCK_ICONS.left, dockRight: DOCK_ICONS.right, dockTop: DOCK_ICONS.top, dockBottom: DOCK_ICONS.bottom,
  pen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>',
  highlighter: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/></svg>',
  eraser: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 21-4.3-4.3a2 2 0 0 1 0-2.8L14.3 2.3a2 2 0 0 1 2.8 0l4.6 4.6a2 2 0 0 1 0 2.8L10.1 21Z"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>',
  lasso: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 22a5 5 0 0 1-2-4"/><path d="M3.3 14A6.8 6.8 0 0 1 2 10c0-4.4 4.5-8 10-8s10 3.6 10 8-4.5 8-10 8a12 12 0 0 1-5-1"/><path d="M5 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/></svg>',
  undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  redo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  expand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
  shrink: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>',
  stylus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 19 7-7 3 3-7 7-3-3Z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5Z"/><path d="m2 2 7.5 7.5"/><circle cx="11" cy="11" r="2"/></svg>',
  palm: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/><line x1="3" y1="3" x2="21" y2="21"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>',
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
  importFile: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M12 18v-6m-3 3 3-3 3 3"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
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

// Até a versão 2 a caneta vinha mais grossa. Quem nunca mexeu na espessura passa para a nova; a escolhida à mão fica.
const OLD_PEN_WIDTHS = [2.6, 2.4, 2.6];
function thinnerDefaults(raw) {
  if (Number(raw.prefsVersion || 0) >= 3) return raw;
  const pens = Array.isArray(raw.quickPens) ? raw.quickPens.map((pen, idx) => pen?.width === OLD_PEN_WIDTHS[idx] ? { ...pen, width: DEFAULT_QUICK_PENS[idx].width } : pen) : raw.quickPens;
  const active = OLD_PEN_WIDTHS[raw.activeQuickPen] ?? OLD_PEN_WIDTHS[0];
  return {
    ...raw,
    quickPens: pens,
    penWidth: raw.penWidth === active ? DEFAULT_PREFS.penWidth : raw.penWidth,
    pencilWidth: raw.pencilWidth === 1.8 ? DEFAULT_PREFS.pencilWidth : raw.pencilWidth,
  };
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
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      const raw = thinnerDefaults(saved);
      const migratedToV2 = Number(raw.prefsVersion || 0) >= 2;
      return {
        ...DEFAULT_PREFS,
        ...raw,
        prefsVersion: PREFS_VERSION,
        side: raw.side === 'right' ? 'right' : 'left',
        portraitSide: raw.portraitSide === 'top' ? 'top' : 'bottom',
        // Quem já tirou o painel do lugar padrão já escolheu.
        sideAsked: { landscape: raw.sideAsked?.landscape === true || raw.side === 'right', portrait: raw.sideAsked?.portrait === true || raw.portraitSide === 'top' },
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

const sideChoice = ({ side, portraitSide, sideAsked }) => ({ side, portraitSide, sideAsked });
/** Cada folha aberta tem a sua cópia das preferências; só quem mudou o lado do painel o grava. */
function saveHandwritingPrefs(prefs, { withSide = false } = {}) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...prefs, ...(withSide ? {} : sideChoice(loadHandwritingPrefs())), prefsVersion: PREFS_VERSION }));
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

/** Cópia no mesmo formato em que o manuscrito volta do armazenamento, para as comparações da junção baterem. */
export function cloneHandwritingData(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const copy = normalizeHandwritingData(raw);
  return copy.strokes.length ? copy : undefined;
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

// Os pontos de um traço pronto nunca mudam no lugar, então a lista serve de chave.
const boundsCache = new WeakMap();
function pointBounds(points) {
  let box = boundsCache.get(points);
  if (!box) {
    box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of points) {
      if (x < box[0]) box[0] = x;
      if (y < box[1]) box[1] = y;
      if (x > box[2]) box[2] = x;
      if (y > box[3]) box[3] = y;
    }
    boundsCache.set(points, box);
  }
  return box;
}

function strokeHitTest(stroke, x, y, radius) {
  const reach = radius + stroke.width * 0.5, box = pointBounds(stroke.points);
  if (x < box[0] - reach || y < box[1] - reach || x > box[2] + reach || y > box[3] + reach) return false;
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

export function openHandwritingSidebar(reader, context, { confirmClear = onConfirm => onConfirm() } = {}) {
  const body = reader?.closest('.dock-pane-body');
  if (!body) return;
  const sidebar = ensureSidebar(body, confirmClear);

  const sameOpen = !sidebar.hidden && sidebar.dataset.handwritingKey === context.handwritingKey;
  if (sameOpen) {
    sidebar._hwHideCursor?.();
    sidebar._hwFlush?.();
    sidebar.hidden = true;
    context.trigger?.setAttribute('aria-expanded', 'false');
    return;
  }

  hideSiblingSidebars(body, sidebar);
  sidebar.hidden = false;
  sidebar._hwHideCursor?.();
  sidebar._hwLoadContext(context);
  context.trigger?.setAttribute('aria-expanded', 'true');
  sidebar._hwAskSide();
}

export function refreshOpenHandwritingSidebar(reader, context) {
  const body = reader?.closest('.dock-pane-body');
  if (!body) return;
  const sidebar = [...body.children].find(child => child.classList.contains('handwriting-sidebar'));
  if (!sidebar || sidebar.hidden) return;
  sidebar._hwLoadContext(context, { preserveState: true });
}

export function createEmbeddedHandwritingPad({
  handwritingKey = 'embedded',
  title = 'Manuscrito',
  value = undefined,
  onSave = () => {},
  confirmClear = onConfirm => onConfirm(),
  minHeight = 480,
  addedHeight = 0,
  onAddedHeight = () => {},
  emptyText = 'Escreva com a S-Pen ou mouse. Segure parado no fim de um traço para linha reta.',
  pageWidth = 0,
  onSheet = false,
  read = undefined,
} = {}) {
  const el = createHandwritingSidebarElement(null, confirmClear, {
    embedded: true,
    minHeight,
    addedHeight,
    onAddedHeight,
    emptyText,
    pageWidth,
    onSheet,
  });
  const context = { handwritingKey, title, value, save: onSave, ...(read ? { read } : {}) };
  el.hidden = false;
  el._hwLoadContext(context);
  return {
    element: el,
    flush: () => el._hwFlush?.(),
    destroy: () => el._hwDestroy?.(),
    getStrokeCount: () => el._hwGetStrokeCount?.() || 0,
    resize: () => el._hwResize?.(),
    /** A cor da folha em volta mudou. */
    repaint: () => el._hwRepaint?.(),
    /** Traz para a folha o que `read` devolve agora, sem perder o que acabou de ser escrito. */
    reload: () => { el._hwLoadContext(context, { preserveState: true }); el._hwResize(); },
  };
}

// Cópia do que já está escrito, usada só durante um traço: assim cada quadro redesenha apenas o traço novo.
let inkLayer = null;
let inkLayerOwner = null;

function createHandwritingSidebarElement(body, confirmClear, options = {}) {
  const embedded = Boolean(options?.embedded);
  const baseHeight = embedded ? Math.max(FIT_LINE * 4, Number(options?.minHeight) || 480) : BASE_HEIGHT;
  const customEmptyText = typeof options?.emptyText === 'string' && options.emptyText.trim()
    ? options.emptyText.trim()
    : 'Escreva com a S-Pen ou mouse. Segure o botão lateral da S-Pen para apagar traços.';
  let prefs = loadHandwritingPrefs();
  let context = null;
  let data = normalizeHandwritingData(null, prefs.template);
  let undoStack = [];
  let redoStack = [];
  let dirty = false;
  let known; // manuscrito que esta página abriu ou salvou por último
  let saveTimer = 0;
  let activePointerId = null;
  let activeStroke = null;
  let activeCaptured = false;
  let tempEraserActive = false;
  let tempEraserFromDown = false;
  let inkPreviewOn = false;
  let tempEraserEndedMidDrag = false;
  let hoverEraserArmed = false;
  let hoverEraserArmedAt = 0;
  let hoverEraserSince = 0;
  let hoverErasing = false;
  let hoverEraseChanged = false;
  let userDisabledPenOnly = false;
  let lastErasePos = null;
  let ringTimer = 0;
  let ringFrame = 0;
  let ringPos = null;
  let ringLook = '';
  let drawFrame = 0;
  let activeRegion = null;
  let dirtySince = 0;
  let lastPenAt = -Infinity;
  let strokeStartTime = 0;
  let strokeStartPos = null;
  let touchScrollPointerId = null;
  let touchScrollLastY = 0;
  let pendingResize = false;
  let pendingGrow = false;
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
  let canvasCssHeight = baseHeight;
  // Com largura de folha fixa, os traços guardam as medidas da folha e só a escala muda com o espaço que há na tela.
  const pageWidth = Number(options?.pageWidth) || 0;
  let viewScale = 1;
  let addedHeight = Number(options?.addedHeight) || 0; // altura pedida em "Mais espaço" no campo embutido
  const setAddedHeight = value => {
    addedHeight = value;
    options.onAddedHeight?.(value);
  };
  let lastNotice = '';
  let noticeTimer = 0;

  const portraitQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(orientation: portrait)') : null;
  const isPortraitViewport = () => Boolean(portraitQuery?.matches || window.innerHeight > window.innerWidth);
  const effectiveDockSide = () => (isPortraitViewport() ? prefs.portraitSide : prefs.side);

  const sidebar = document.createElement(embedded ? 'div' : 'aside');
  sidebar.className = embedded ? 'handwriting-sidebar hw-embedded' : 'handwriting-sidebar';
  sidebar.hidden = !embedded;
  sidebar.setAttribute('aria-label', 'Anotações à mão');
  sidebar.dataset.orientation = isPortraitViewport() ? 'portrait' : 'landscape';
  sidebar.dataset.dockSide = embedded ? 'top' : effectiveDockSide();
  sidebar.tabIndex = -1;
  sidebar.innerHTML = `
    <header class="hw-header">
      <div class="hw-title-group">
        <strong>Anotações manuscritas</strong>
        <span data-hw-ref></span>
      </div>
      <div class="hw-header-actions">
        <button type="button" class="hw-icon-btn" data-hw-pen-only title="Rejeição de palma ativada (ignora toques da mão; S-Pen e mouse funcionam)" aria-label="Rejeição de palma" aria-pressed="true">${ICONS.palm}</button>
        ${embedded ? '' : `<button type="button" class="hw-icon-btn" data-hw-side title="Alternar posição do painel" aria-label="Alternar posição do painel">${ICONS.dockRight}</button>
        <button type="button" class="hw-icon-btn" data-hw-expand title="Expandir área de escrita" aria-label="Expandir área de escrita" aria-pressed="false">${ICONS.expand}</button>
        <button type="button" class="hw-icon-btn" data-hw-close title="Fechar" aria-label="Fechar anotações à mão">${ICONS.close}</button>`}
      </div>
    </header>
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
        <button type="button" class="hw-tool-btn" data-hw-import-sdocx title="Importar nota do Samsung Notes (.sdocx)" aria-label="Importar nota do Samsung Notes (.sdocx)">${ICONS.importFile}</button>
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
            <span>Seleção</span>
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
    </footer>
  `;

  const scrollEl = sidebar.querySelector('[data-hw-scroll]');
  const sheetEl = sidebar.querySelector('[data-hw-sheet]');
  const canvas = sidebar.querySelector('[data-hw-canvas]');
  const ctx = canvas.getContext('2d');
  const cursorRing = sidebar.querySelector('[data-hw-cursor-ring]');
  const popoverEl = sidebar.querySelector('[data-hw-popover-panel]');
  const selBar = sidebar.querySelector('[data-hw-selection-bar]');
  const emptyHint = sidebar.querySelector('[data-hw-empty]');
  const colorDot = sidebar.querySelector('[data-hw-color-dot]');
  const refEl = sidebar.querySelector('[data-hw-ref]');
  const modeStatus = sidebar.querySelector('[data-hw-mode-status]');
  const undoBtn = sidebar.querySelector('[data-hw-undo]');
  const redoBtn = sidebar.querySelector('[data-hw-redo]');
  const penOnlyBtn = sidebar.querySelector('[data-hw-pen-only]');
  const sideBtn = sidebar.querySelector('[data-hw-side]');
  const expandBtn = sidebar.querySelector('[data-hw-expand]');
  // Direto na folha de quem hospeda, sem título nem rodapé: a palma vai para a barra e os avisos aparecem só na hora.
  const onSheet = embedded && options?.onSheet === true;
  if (onSheet) {
    sidebar.classList.add('is-on-sheet');
    penOnlyBtn.classList.add('hw-tool-btn');
    undoBtn.before(penOnlyBtn, Object.assign(document.createElement('span'), { className: 'hw-rail-sep' }));
    modeStatus.setAttribute('role', 'status');
  }
  if (embedded) {
    const hwRail = sidebar.querySelector('.hw-rail');
    if (hwRail) attachToolbarOverflow(hwRail, { preferDirection: 'below', skipWhenMobileCats: false });
  }
  const importSdocxBtn = sidebar.querySelector('[data-hw-import-sdocx]');
  const importSdocxInput = document.createElement('input');
  importSdocxInput.type = 'file';
  importSdocxInput.accept = '.sdocx,application/zip';
  importSdocxInput.className = 'sr-only';
  importSdocxInput.setAttribute('aria-hidden', 'true');
  importSdocxInput.tabIndex = -1;
  sidebar.append(importSdocxInput);

  // Uma folha com cor própria (`data-paper`) decide o tom da tinta no lugar do tema.
  const isDarkTheme = () => { const paper = sidebar.closest('[data-paper]')?.dataset.paper; return paper ? paper === 'dark' : document.body.classList.contains('dark-theme'); };

  function showTransientNotice(msg, ms = 1900) {
    lastNotice = msg;
    updateFooter();
    window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => {
      lastNotice = '';
      updateFooter();
    }, ms);
  }

  // As listas de pontos são trocadas, nunca alteradas, então o histórico pode compartilhá-las.
  function snapshotStrokes(strokes = data.strokes) {
    return strokes.map(s => ({ ...s }));
  }

  function pushUndo(strokes = snapshotStrokes()) {
    undoStack.push(strokes);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack = [];
    syncHistoryButtons();
  }

  /** Troca a folha pela versão juntada. O que veio de fora entra também no histórico: Desfazer só mexe no que foi feito aqui. */
  function adoptStrokes(next) {
    const before = new Set(data.strokes.map(s => s.id)), after = new Set(next.strokes.map(s => s.id));
    const added = next.strokes.filter(s => !before.has(s.id)), rebase = list => [...list.filter(s => after.has(s.id) || !before.has(s.id)), ...added.filter(s => !list.some(own => own.id === s.id))];
    if (added.length || data.strokes.some(s => !after.has(s.id))) {
      undoStack = undoStack.map(rebase);
      redoStack = redoStack.map(rebase);
    }
    data = next;
  }

  function syncHistoryButtons() {
    undoBtn.disabled = undoStack.length === 0;
    redoBtn.disabled = redoStack.length === 0;
  }

  // Salvar ocupa o navegador por um instante e travaria a caneta; por isso espera uma pausa.
  function saveWhenIdle() {
    const now = performance.now();
    const busy = activePointerId !== null || now - lastPenAt < 150;
    if (busy && now - dirtySince < SAVE_MAX_WAIT_MS) saveTimer = window.setTimeout(saveWhenIdle, 120);
    else flushSave();
  }

  function scheduleSave(immediate = false) {
    if (!dirty) dirtySince = performance.now();
    dirty = true;
    window.clearTimeout(saveTimer);
    if (immediate) {
      flushSave();
    } else {
      saveTimer = window.setTimeout(saveWhenIdle, SAVE_DELAY_MS);
    }
  }

  function flushSave() {
    if (!dirty || !context) return;
    dirty = false;
    window.clearTimeout(saveTimer);
    let saved = cloneHandwritingData({
      template: data.template,
      strokes: data.strokes,
    });
    // Traços que outra pessoa fez no mesmo capítulo entram junto com os daqui.
    const stored = cloneHandwritingData(context.read?.());
    if (stored && !same(stored, known)) {
      saved = merge3(known, saved, stored);
      adoptStrokes(normalizeHandwritingData(saved, prefs.template));
      requestAnimationFrame(refit);
    }
    known = cloneHandwritingData(saved);
    context.value = saved;
    context.save(saved);
    updateHandwritingTriggerBadge(context.trigger, hasChapterHandwriting());
    updateFooter();
  }

  function hasChapterHandwriting() {
    return countHandwritingStrokes(context?.value) > 0;
  }

  function computeNeededHeight() {
    if (embedded) {
      const end = allStrokesBounds(data.strokes)?.maxY || 0;
      const active = activeStroke ? strokeBounds(activeStroke).maxY : 0;
      return Math.max(addedHeight, fitHeight(baseHeight, Math.max(end, active)));
    }
    let maxY = baseHeight;
    for (const s of data.strokes) {
      for (const pt of s.points) {
        if (pt[1] + GROW_MARGIN > maxY) maxY = pt[1] + GROW_MARGIN;
      }
    }
    return Math.ceil(maxY / 100) * 100;
  }

  function resizeCanvas(duringStroke = false) {
    if (activePointerId !== null && duringStroke !== true) {
      pendingResize = true;
      return;
    }
    pendingResize = false;
    const room = Math.max(240, Math.floor(scrollEl.clientWidth || 360));
    const inkMaxX = pageWidth && embedded ? (allStrokesBounds(data.strokes)?.maxX || 0) : 0;
    const w = pageWidth ? Math.max(pageWidth, Math.ceil(inkMaxX + 16)) : room;
    viewScale = pageWidth ? room / w : 1;
    const h = embedded ? computeNeededHeight() : Math.max(canvasCssHeight, computeNeededHeight());
    // Folhas muito altas passam do limite de tamanho do canvas do navegador.
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5, 16000 / (h * viewScale)) * viewScale;
    if (w !== canvasCssWidth || h !== canvasCssHeight || canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvasCssWidth = w;
      canvasCssHeight = h;
      sheetEl.style.setProperty('--hw-scale', viewScale);
      sheetEl.style.height = `${h * viewScale}px`;
      canvas.style.width = `${w * viewScale}px`;
      canvas.style.height = `${h * viewScale}px`;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    render();
  }

  /** Redesenha depois de os traços mudarem; no campo embutido a altura acompanha. */
  function refit() {
    if (embedded) resizeCanvas();
    else render();
  }

  /** Pede um desenho para o próximo quadro: a caneta manda mais sinais do que a tela consegue mostrar. */
  function requestRender() {
    if (drawFrame) return;
    drawFrame = window.requestAnimationFrame(() => {
      drawFrame = 0;
      if (activeStroke) renderActiveStroke();
      else render();
    });
  }

  function renderActiveStroke() {
    if (inkLayerOwner !== canvas) {
      const stroke = activeStroke;
      activeStroke = null;
      render();
      activeStroke = stroke;
      inkLayer ||= document.createElement('canvas');
      inkLayer.width = canvas.width;
      inkLayer.height = canvas.height;
      inkLayer.getContext('2d').drawImage(canvas, 0, 0);
      inkLayerOwner = canvas;
      emptyHint.hidden = true;
    }
    const b = strokeBounds(activeStroke), pad = activeStroke.width * 2 + 4, last = activeRegion;
    const region = [b.minX - pad, b.minY - pad, b.maxX + pad, b.maxY + pad];
    activeRegion = region;
    // Inclui a área anterior: ao virar linha reta, o traço encolhe.
    const area = last ? [Math.min(last[0], region[0]), Math.min(last[1], region[1]), Math.max(last[2], region[2]), Math.max(last[3], region[3])] : region;
    const scale = canvas.width / canvasCssWidth;
    const x = Math.max(0, Math.floor(area[0] * scale)), y = Math.max(0, Math.floor(area[1] * scale));
    const w = Math.min(canvas.width, Math.ceil(area[2] * scale)) - x, h = Math.min(canvas.height, Math.ceil(area[3] * scale)) - y;
    if (w > 0 && h > 0) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(x, y, w, h);
      ctx.drawImage(inkLayer, x, y, w, h, x, y, w, h);
      ctx.restore();
    }
    drawStroke(ctx, activeStroke, isDarkTheme());
  }

  function render() {
    window.cancelAnimationFrame(drawFrame);
    drawFrame = 0;
    activeRegion = null;
    if (inkLayerOwner === canvas) inkLayerOwner = null;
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
    emptyHint.textContent = customEmptyText;
    selBar.hidden = selectedIds.size === 0;
  }

  function updateFooter() {
    sidebar.classList.toggle('has-notice', Boolean(lastNotice));
    if (onSheet && !lastNotice) {
      modeStatus.textContent = '';
      return;
    }
    if (lastNotice) {
      modeStatus.textContent = lastNotice;
      return;
    }
    const toolLabel = tempEraserActive || hoverErasing
      ? 'Borracha (botão S-Pen)'
      : prefs.tool === 'pen'
        ? `Caneta (${PEN_NIBS.find(n => n.id === prefs.penNib)?.label || 'Tinteiro'})`
        : prefs.tool === 'pencil' ? 'Lápis'
          : prefs.tool === 'highlighter' ? 'Marca-texto'
            : prefs.tool === 'eraser' ? (prefs.eraserMode === 'stroke' ? 'Borracha (traço)' : 'Borracha (área)')
              : 'Laço';
    modeStatus.textContent = `${toolLabel}${prefs.penOnly ? ' · Palma bloqueada' : ''}`;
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
    if (sideBtn) {
      if (isPortrait) {
        sideBtn.innerHTML = activeSide === 'top' ? ICONS.dockBottom : ICONS.dockTop;
        sideBtn.title = activeSide === 'top' ? 'Mover painel para baixo do texto' : 'Mover painel para cima do texto';
        sideBtn.setAttribute('aria-label', sideBtn.title);
      } else {
        sideBtn.innerHTML = activeSide === 'left' ? ICONS.dockRight : ICONS.dockLeft;
        sideBtn.title = activeSide === 'left' ? 'Mover painel para a direita' : 'Mover painel para a esquerda';
        sideBtn.setAttribute('aria-label', sideBtn.title);
      }
    }
    if (expandBtn) {
      expandBtn.innerHTML = expanded ? ICONS.shrink : ICONS.expand;
      expandBtn.setAttribute('aria-pressed', String(expanded));
      expandBtn.title = expanded ? 'Voltar ao tamanho normal' : 'Expandir área de escrita';
    }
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
    const refLabel = context?.title || 'anotacoes';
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
      sidebar.querySelectorAll('[data-hw-popover]').forEach(btn => btn.classList.remove('is-popover-open'));
      return;
    }
    popoverEl.hidden = false;
    if (onSheet) {
      // A barra acompanha a rolagem; as opções abrem logo abaixo de onde ela está.
      const rail = sidebar.querySelector('.hw-rail');
      popoverEl.style.top = `${rail.offsetTop + rail.offsetHeight + 6}px`;
    }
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
        if (embedded) setAddedHeight(canvasCssHeight + FIT_LINE * 5);
        else canvasCssHeight += GROW_STEP;
        resizeCanvas();
        if (!embedded) scrollEl.scrollTo({ top: scrollEl.scrollHeight, behavior: 'smooth' });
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
          <small class="hw-pop-hint">Segure o botão lateral da S-Pen e passe a ponta sobre os traços para apagar.</small>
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
    const quickSizes = isHi ? [12, 18, 26, 34] : [1, 1.6, 2.6, 4.5];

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
            <button type="button" class="hw-size-dot-btn${Math.abs(curW - size) < 0.3 ? ' is-active' : ''}" data-hw-size="${size}" aria-label="Espessura ${size}">
              <i style="width:${Math.min(20, Math.max(4, isHi ? size * 0.55 : size * 2.2))}px;height:${Math.min(20, Math.max(4, isHi ? size * 0.55 : size * 2.2))}px"></i>
            </button>
          `).join('')}
        </div>
        <input type="range" min="${minW}" max="${maxW}" step="${isHi ? 2 : 0.1}" value="${curW}" data-hw-width-range aria-label="Espessura do traço">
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
      x: round1((event.clientX - rect.left) / viewScale),
      y: round1((event.clientY - rect.top) / viewScale),
      p: event.pointerType === 'pen' ? Math.max(0.08, Math.min(1, event.pressure || 0.5)) : 0.5,
    };
  }

  // O campo embutido não rola por dentro: o dedo sobre a folha rola a página.
  function pageScroller() {
    let node = sidebar.parentElement;
    while (node && node !== document.body && !(node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY))) node = node.parentElement;
    return node && node !== document.body ? node : document.scrollingElement;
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
        sendInkPreview(false);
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

  // No app Android, a caneta também é desenhada por cima da página enquanto o traço não chega aqui.
  function sendInkPreview(on) {
    if (!isAndroidApp) return;
    if (!on) { if (inkPreviewOn) androidSend('ink', { on: false }); inkPreviewOn = false; return; }
    const rect = canvas.getBoundingClientRect();
    inkPreviewOn = true;
    androidSend('ink', {
      on: true, rect: [rect.left, rect.top, rect.right, embedded ? rect.bottom + 40 : rect.bottom], viewport: window.innerWidth,
      color: resolveColor(activeStroke.color, isDarkTheme()), width: activeStroke.width * viewScale, nib: activeStroke.nib
    });
  }

  function isPenEraserButtons(event) {
    if (event.pointerType !== 'pen') return false;
    if (nativePenErase) return true;
    const buttons = Number(event.buttons) || 0;
    return ((buttons & 32) !== 0) || ((buttons & 2) !== 0);
  }

  function isPenEraserEvent(event) {
    if (event.pointerType !== 'pen') return false;
    const isHoverArmed = hoverEraserArmed && (performance.now() - hoverEraserArmedAt < 900);
    return isPenEraserButtons(event) || event.button === 5 || event.button === 2 || isHoverArmed;
  }

  // O Chrome do Android não informa o botão da S Pen durante o toque. Com a caneta no ar, ele chega como
  // botão principal apertado e pressão zero; às vezes o toque com o botão nem gera pointerdown.
  function isPenButtonInAir(event) {
    if (event.pointerType !== 'pen') return false;
    return isPenEraserButtons(event) || (((Number(event.buttons) || 0) & 1) !== 0 && !event.pressure);
  }

  function clearHoverEraserArm() {
    hoverEraserArmed = false;
    hoverEraserArmedAt = 0;
  }

  function endHoverErase() {
    hoverEraserSince = 0;
    if (!hoverErasing) return;
    hoverErasing = false;
    lastErasePos = null;
    updateFooter();
    if (hoverEraseChanged && activePointerId === null) refit();
  }

  function ensurePalmRejectionForPen(event) {
    if (event?.pointerType !== 'pen' || userDisabledPenOnly || prefs.penOnly) return;
    prefs.penOnly = true;
    saveHandwritingPrefs(prefs);
    syncToolbarUI();
    showTransientNotice('S-Pen detectada · rejeição de palma ativada.');
  }

  /** Botão apertado com a caneta tocando a tela sem gerar pointerdown (fallback do Chrome Android). */
  function handleHoverEraser(event) {
    const now = performance.now();
    hoverEraserArmed = true;
    hoverEraserArmedAt = now;
    if (popoverOpen || (Number(event.pressure) || 0) <= 0) return;
    if (!hoverEraserSince) hoverEraserSince = now;
    if (!hoverErasing) {
      hoverErasing = true;
      hoverEraseChanged = false;
      lastErasePos = null;
      updateFooter();
    }
    const before = data.strokes;
    if (eraseTo(event, true) && !hoverEraseChanged) {
      hoverEraseChanged = true;
      pushUndo(snapshotStrokes(before));
    }
  }

  // Ao afastar a S Pen, o Android nem sempre avisa que ela saiu. Sem sinal novo, o cursor some sozinho.
  function scheduleRingHide() {
    window.clearTimeout(ringTimer);
    ringTimer = window.setTimeout(() => {
      if (activePointerId !== null) return;
      hideCursorRing();
      endHoverErase();
    }, HOVER_RING_MS);
  }

  function placeRing() {
    window.cancelAnimationFrame(ringFrame);
    ringFrame = 0;
    if (!ringPos) return;
    const rect = canvas.getBoundingClientRect();
    cursorRing.style.transform = `translate3d(${round1(ringPos.x - rect.left)}px, ${round1(ringPos.y - rect.top)}px, 0) translate(-50%, -50%)`;
  }

  function hideCursorRing() {
    window.clearTimeout(ringTimer);
    window.cancelAnimationFrame(ringFrame);
    ringFrame = 0;
    ringPos = null;
    cursorRing.hidden = true;
    cursorRing.classList.remove('is-eraser');
  }

  function updateCursorRing(event, forceEraser = false) {
    if (sidebar.hidden || popoverOpen || event.pointerType === 'touch' || (prefs.tool === 'lasso' && !forceEraser)) {
      hideCursorRing();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    if (
      rect.width <= 0 || rect.height <= 0 ||
      event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom
    ) {
      hideCursorRing();
      return;
    }
    const isEraser = forceEraser || tempEraserActive || prefs.tool === 'eraser' || isPenEraserButtons(event);
    canvas.classList.toggle('is-pen', event.pointerType === 'pen');
    // Como no Samsung Notes: escrevendo, só a tinta aparece; no ar, um anel só. A borracha mostra a área que apaga.
    if (!isEraser && (activePointerId !== null || (event.pointerType === 'pen' && systemDrawsPenHover()))) {
      hideCursorRing();
      return;
    }
    const size = isEraser
      ? 26 * viewScale
      : Math.max(6, Math.min(44, currentStrokeWidth() * viewScale * (prefs.tool === 'highlighter' ? 1 : 1.4)));
    // Tamanho e cor só mudam com a ferramenta; o movimento é um transform por quadro, sem recalcular a página.
    const look = `${size}|${isEraser ? '' : resolveColor(prefs.color, isDarkTheme())}`;
    if (look !== ringLook) {
      ringLook = look;
      cursorRing.style.width = `${size}px`;
      cursorRing.style.height = `${size}px`;
      cursorRing.style.borderColor = look.split('|')[1];
    }
    if (cursorRing.classList.contains('is-eraser') !== isEraser) cursorRing.classList.toggle('is-eraser', isEraser);
    ringPos = { x: event.clientX, y: event.clientY };
    if (cursorRing.hidden) {
      placeRing();
      cursorRing.hidden = false;
    } else if (!ringFrame) {
      ringFrame = window.requestAnimationFrame(placeRing);
    }
    if (event.pointerType === 'pen') scheduleRingHide();
    else window.clearTimeout(ringTimer);
  }

  /** Apaga do último ponto até este, sem pular traços quando a caneta anda rápido. */
  function eraseTo(event, forceStrokeMode = false) {
    const samples = event.getCoalescedEvents?.() || [];
    let changed = false;
    for (const sample of samples.length ? samples : [event]) {
      const { x, y } = canvasCoords(sample);
      const from = lastErasePos || { x, y };
      const steps = Math.max(1, Math.min(200, Math.ceil(Math.hypot(x - from.x, y - from.y) / 8)));
      for (let i = 1; i <= steps; i++) {
        if (applyEraseAt(from.x + (x - from.x) * i / steps, from.y + (y - from.y) * i / steps, forceStrokeMode)) changed = true;
      }
      lastErasePos = { x, y };
    }
    return changed;
  }

  function applyEraseAt(x, y, forceStrokeMode = false) {
    const strokeMode = forceStrokeMode || prefs.eraserMode === 'stroke';
    const radius = forceStrokeMode ? 14 : (strokeMode ? 11 : 13);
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
      requestRender();
      scheduleSave();
    }
    return changed;
  }

  function isPointInSelectionBounds(x, y) {
    if (selectedIds.size === 0) return false;
    const b = allStrokesBounds(data.strokes.filter(s => selectedIds.has(s.id)));
    if (!b) return false;
    return x >= b.minX - 8 && x <= b.maxX + 8 && y >= b.minY - 8 && y <= b.maxY + 8;
  }

  function handlePointerDown(event) {
    if (popoverOpen) closePopover();
    ensurePalmRejectionForPen(event);

    // When palm rejection is active, allow vertical scrolling with a finger without hijacking S-Pen strokes
    if (prefs.penOnly && event.pointerType === 'touch') {
      hideCursorRing();
      if (activePointerId === null && touchScrollPointerId === null) {
        touchScrollPointerId = event.pointerId;
        touchScrollLastY = event.clientY;
      }
      return;
    }

    const isPenEraser = isPenEraserEvent(event);
    clearHoverEraserArm();
    endHoverErase();
    const isPrimary = event.button === 0 || (event.pointerType === 'pen' && ((event.buttons & 1) !== 0 || (event.pressure || 0) > 0));
    if (!isPrimary && !isPenEraser) return;

    // Never let a secondary touch/pointer overwrite or cut off an active stroke
    if (activePointerId !== null && activePointerId !== event.pointerId) return;

    event.preventDefault();
    touchScrollPointerId = null;
    activePointerId = event.pointerId;
    activeCaptured = false;
    try {
      canvas.setPointerCapture?.(event.pointerId);
      activeCaptured = Boolean(canvas.hasPointerCapture?.(event.pointerId));
    } catch {}

    const { x, y, p } = canvasCoords(event);
    snappedCurrentStroke = false;
    pendingGrow = false;
    tempEraserEndedMidDrag = false;
    clearHoldSnap();

    tempEraserActive = isPenEraser;
    tempEraserFromDown = isPenEraser;
    strokeStartTime = performance.now();
    strokeStartPos = { x, y };
    updateCursorRing(event, tempEraserActive);
    if (tempEraserActive) updateFooter();

    if (tempEraserActive || prefs.tool === 'eraser') {
      pushUndo();
      lastErasePos = { x, y };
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
    renderActiveStroke();
    if (event.pointerType === 'pen' && prefs.tool === 'pen') sendInkPreview(true);
  }

  function handlePointerMove(event) {
    lastPenAt = performance.now();
    ensurePalmRejectionForPen(event);
    if (touchScrollPointerId === event.pointerId && event.pointerType === 'touch') {
      if (activePointerId !== null) {
        touchScrollPointerId = null;
        return;
      }
      const dy = touchScrollLastY - event.clientY;
      touchScrollLastY = event.clientY;
      if (Math.abs(dy) > 0.2) (embedded ? pageScroller() : scrollEl).scrollTop += dy;
      return;
    }

    if (activePointerId !== event.pointerId) {
      if (event.pointerType === 'pen') {
        const hasContact = (Number(event.pressure) || 0) > 0;
        if (activePointerId === null && event.target === canvas) {
          if (hasContact && isPenEraserEvent(event)) {
            handleHoverEraser(event);
            updateCursorRing(event, true);
            return;
          }
          if (!hasContact && isPenButtonInAir(event)) {
            endHoverErase();
            hoverEraserArmed = true;
            hoverEraserArmedAt = performance.now();
            updateCursorRing(event, true);
            return;
          }
        }
        clearHoverEraserArm();
        endHoverErase();
      }
      if (event.target === canvas) updateCursorRing(event);
      return;
    }

    event.preventDefault();
    const events = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [event];
    const samples = events.length ? events : [event];

    // Samsung Notes behavior: pressing the S-Pen side button activates stroke eraser cleanly.
    // IMPORTANT: Many Android/Samsung Chromium builds report the barrel button on pointerdown/hover
    // and then drop bit 32/2 from event.buttons during contact moves. Keeping tempEraserFromDown
    // active until pointerup avoids cutting off erasing mid-drag.
    if (event.pointerType === 'pen') {
      const sideBtnHeld = isPenEraserButtons(event) || samples.some(s => isPenEraserButtons(s));
      if (sideBtnHeld && !tempEraserActive) {
        clearHoldSnap();
        sendInkPreview(false);
        snappedCurrentStroke = false;
        if (activeStroke) {
          const elapsed = performance.now() - strokeStartTime;
          const lastPt = activeStroke.points[activeStroke.points.length - 1];
          const moved = strokeStartPos && lastPt ? Math.hypot(lastPt[0] - strokeStartPos.x, lastPt[1] - strokeStartPos.y) : 999;
          const isAccidentalStartDot = elapsed < 180 && moved < 14 && activeStroke.points.length <= 5;
          if (!isAccidentalStartDot && activeStroke.points.length > 0) {
            data.strokes.push(activeStroke);
            pushUndo();
          }
          activeStroke = null;
          render();
        } else {
          pushUndo();
        }
        draggingSelection = false;
        dragLast = null;
        lassoPoints = [];
        tempEraserActive = true;
        tempEraserEndedMidDrag = false;
        lastErasePos = null;
        updateFooter();
      }
    }

    updateCursorRing(event, tempEraserActive);

    if (tempEraserEndedMidDrag) return;

    if (tempEraserActive || prefs.tool === 'eraser') {
      eraseTo(event, tempEraserActive);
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
        requestRender();
        return;
      }
      for (const sample of samples) {
        const { x, y } = canvasCoords(sample);
        lassoPoints.push([x, y]);
      }
      requestRender();
      return;
    }

    if (!activeStroke) return;
    let lastX = 0, lastY = 0, lastP = 0.5;
    if (snappedCurrentStroke) {
      const { x, y, p } = canvasCoords(event);
      const start = activeStroke.points[0];
      activeStroke.points = [start, [x, y, round2(Math.max(0.25, Math.min(0.95, p)))]];
      if (y > canvasCssHeight - GROW_MARGIN) pendingGrow = true;
    } else {
      for (const sample of samples) {
        const { x, y, p } = canvasCoords(sample);
        lastX = x; lastY = y; lastP = p;
        const last = activeStroke.points[activeStroke.points.length - 1];
        const dx = x - last[0];
        const dy = y - last[1];
        if (dx * dx + dy * dy >= 1.0) {
          activeStroke.points.push([x, y, p]);
        }
        if (y > canvasCssHeight - GROW_MARGIN) pendingGrow = true;
      }
      scheduleHoldSnap(lastX, lastY, lastP);
    }
    // O campo é baixo: a folha cresce já durante o traço, para ele não ser cortado na borda.
    if (embedded && (event.clientY - canvas.getBoundingClientRect().top) / viewScale > canvasCssHeight - fitReserve(canvasCssHeight) - 8 && computeNeededHeight() > canvasCssHeight) resizeCanvas(true);
    requestRender();
  }

  const finishPointer = event => {
    if (touchScrollPointerId === event.pointerId) {
      touchScrollPointerId = null;
      return;
    }
    clearHoldSnap();
    if (activePointerId !== event.pointerId) return;
    if (activeCaptured) {
      try { canvas.releasePointerCapture?.(event.pointerId); } catch {}
    }
    activeCaptured = false;
    activePointerId = null;
    nativePenErase = false;
    sendInkPreview(false);
    snappedCurrentStroke = false;
    const wasTempEraser = tempEraserActive || tempEraserFromDown || tempEraserEndedMidDrag;
    tempEraserActive = false;
    tempEraserFromDown = false;
    tempEraserEndedMidDrag = false;
    strokeStartPos = null;
    lastErasePos = null;
    clearHoverEraserArm();

    if (event.type === 'pointercancel' || event.pointerType === 'touch') {
      hideCursorRing();
    } else if (event.pointerType === 'pen') {
      scheduleRingHide();
    }

    if (wasTempEraser) {
      updateFooter();
      scheduleSave();
      if (pendingResize) resizeCanvas();
      else refit();
      return;
    }

    if (prefs.tool === 'lasso') {
      if (draggingSelection) {
        draggingSelection = false;
        dragLast = null;
        scheduleSave();
        if (pendingResize) resizeCanvas();
        else refit();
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
      if (pendingResize) resizeCanvas();
      return;
    }

    if (activeStroke) {
      data.strokes.push(activeStroke);
      activeStroke = null;
      if (pendingGrow) {
        pendingGrow = false;
        if (!embedded) canvasCssHeight = Math.max(canvasCssHeight + GROW_STEP, computeNeededHeight());
        resizeCanvas();
      } else if (pendingResize) {
        resizeCanvas();
      } else {
        refit();
      }
      scheduleSave();
      return;
    }

    if (pendingResize) resizeCanvas();
    else refit();
  };

  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', finishPointer);
  canvas.addEventListener('lostpointercapture', event => {
    if (activePointerId === event.pointerId) finishPointer(event);
  });
  canvas.addEventListener('pointerleave', () => {
    // O toque também encerra o hover: a borracha preparada pelo botão continua valendo por um instante.
    if (activePointerId === null) {
      endHoverErase();
      hideCursorRing();
    }
  });
  canvas.addEventListener('pointerout', () => {
    if (activePointerId === null) {
      endHoverErase();
      hideCursorRing();
    }
  });
  canvas.addEventListener('auxclick', event => {
    if (event.button === 2 || event.button === 5) event.preventDefault();
  });
  canvas.addEventListener('contextmenu', event => {
    event.preventDefault();
  }, { capture: true });
  sidebar.addEventListener('contextmenu', event => {
    if (event.target === canvas || sheetEl.contains(event.target)) event.preventDefault();
  });
  scrollEl.addEventListener('scroll', () => {
    if (activePointerId === null) hideCursorRing();
  }, { passive: true });

  // Global safeguards so S-Pen hover ring never stays stuck on screen or mid-stroke loses up event
  const onWinPointerDown = event => {
    if (!sidebar.hidden && !cursorRing.hidden && event.target !== canvas) {
      hideCursorRing();
    }
  };
  const onWinPointerMove = event => {
    if (activePointerId === event.pointerId && !activeCaptured) {
      handlePointerMove(event);
      return;
    }
    if (!sidebar.hidden && !cursorRing.hidden && activePointerId === null && event.target !== canvas) {
      hideCursorRing();
    }
  };
  const onWinPointerUp = event => {
    if (event.pointerType === 'pen') endHoverErase();
    if (activePointerId === event.pointerId || touchScrollPointerId === event.pointerId) {
      finishPointer(event);
    }
  };
  const onWinPointerCancel = event => {
    if (activePointerId === event.pointerId || touchScrollPointerId === event.pointerId) {
      finishPointer(event);
    }
    if (!cursorRing.hidden) hideCursorRing();
  };
  const onVisibilityChange = () => {
    if (document.hidden) {
      flushSave();
      clearHoverEraserArm();
      hideCursorRing();
    }
  };
  const onWinBlur = () => {
    clearHoverEraserArm();
    hideCursorRing();
  };
  window.addEventListener('pointerdown', onWinPointerDown, { capture: true, passive: true });
  window.addEventListener('pointermove', onWinPointerMove, { passive: false });
  window.addEventListener('pointerup', onWinPointerUp);
  window.addEventListener('pointercancel', onWinPointerCancel);
  window.addEventListener('blur', onWinBlur);
  document.addEventListener('visibilitychange', onVisibilityChange);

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
      hideCursorRing();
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
    refit();
    scheduleSave();
  }

  function performRedo() {
    if (!redoStack.length) return;
    undoStack.push(snapshotStrokes());
    data.strokes = redoStack.pop();
    selectedIds.clear();
    syncHistoryButtons();
    refit();
    scheduleSave();
  }

  undoBtn.addEventListener('click', performUndo);
  redoBtn.addEventListener('click', performRedo);

  async function importSdocxFile(file) {
    if (!file) return;
    if (!/\.sdocx$/i.test(file.name || '') && file.type && !/zip|octet-stream/i.test(file.type)) {
      showTransientNotice('Selecione um arquivo .sdocx do Samsung Notes.', 2800);
      return;
    }
    if (file.size > MAX_SDOCX_FILE_BYTES) {
      showTransientNotice('Arquivo .sdocx grande demais (máx. 25 MB).', 2800);
      return;
    }
    showTransientNotice('Importando Samsung Notes…', 4000);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const existing = allStrokesBounds(data.strokes);
      const targetWidth = Math.max(320, pageWidth || canvasCssWidth || scrollEl.clientWidth || 720);
      const offsetY = existing ? existing.maxY + 24 : 0;
      const result = parseSdocxToStrokes(bytes, { targetWidth, offsetY });
      const importedStrokes = normalizeHandwritingData({ template: data.template, strokes: result.strokes }, data.template).strokes;
      if (!importedStrokes.length) {
        showTransientNotice('Nenhum traço manuscrito encontrado no arquivo.', 2800);
        return;
      }
      pushUndo();
      data.strokes = [...data.strokes, ...importedStrokes];
      selectedIds.clear();
      if (!embedded) canvasCssHeight = Math.max(canvasCssHeight, computeNeededHeight());
      refit();
      scheduleSave(true);
      if (!embedded && existing) scrollEl.scrollTo({ top: Math.max(0, offsetY * viewScale - 24), behavior: 'smooth' });
      const pagesNote = result.pages > 1 ? ` (${result.pages} páginas)` : '';
      const limitNote = result.truncated ? ' · limite atingido' : '';
      showTransientNotice(`${importedStrokes.length} traços importados${pagesNote}${limitNote}.`, 3400);
    } catch (err) {
      const msg = err instanceof SdocxFormatError
        ? err.message
        : 'Não foi possível ler este arquivo .sdocx.';
      showTransientNotice(msg, 3400);
    }
  }
  importSdocxBtn?.addEventListener('click', () => {
    closePopover();
    importSdocxInput.value = '';
    importSdocxInput.click();
  });
  importSdocxInput.addEventListener('change', () => {
    const file = importSdocxInput.files?.[0];
    importSdocxInput.value = '';
    if (file) void importSdocxFile(file);
  });

  sidebar.querySelector('[data-hw-clear]').addEventListener('click', () => {
    if (!data.strokes.length) return;
    confirmClear(() => {
      pushUndo();
      data.strokes = [];
      selectedIds.clear();
      setAddedHeight(0);
      refit();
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
    refit();
    scheduleSave(true);
    showTransientNotice('Seleção duplicada.');
  });

  sidebar.querySelector('[data-hw-sel-delete]').addEventListener('click', () => {
    if (!selectedIds.size) return;
    pushUndo();
    data.strokes = data.strokes.filter(s => !selectedIds.has(s.id));
    selectedIds.clear();
    refit();
    scheduleSave(true);
  });

  sidebar.querySelector('[data-hw-sel-cancel]').addEventListener('click', () => {
    selectedIds.clear();
    render();
  });

  penOnlyBtn.addEventListener('click', () => {
    prefs.penOnly = !prefs.penOnly;
    userDisabledPenOnly = !prefs.penOnly;
    saveHandwritingPrefs(prefs);
    syncToolbarUI();
    showTransientNotice(prefs.penOnly ? 'Rejeição de palma ativada.' : 'Toque com o dedo liberado.');
  });

  function moveTo(portrait, side) {
    prefs[portrait ? 'portraitSide' : 'side'] = side;
    prefs.sideAsked = { ...prefs.sideAsked, [portrait ? 'portrait' : 'landscape']: true };
    saveHandwritingPrefs(prefs, { withSide: true });
    closePopover();
    syncToolbarUI();
    requestAnimationFrame(resizeCanvas);
  }
  sideBtn?.addEventListener('click', () => {
    const portrait = isPortraitViewport();
    moveTo(portrait, oppositeSide(portrait ? prefs.portraitSide : prefs.side));
  });
  sidebar._hwAskSide = async () => {
    Object.assign(prefs, sideChoice(loadHandwritingPrefs()));
    syncToolbarUI();
    const portrait = isPortraitViewport();
    if (prefs.sideAsked[portrait ? 'portrait' : 'landscape']) return;
    moveTo(portrait, await askPanelSide({ title: 'Onde você prefere as notas manuscritas?', portrait, current: portrait ? prefs.portraitSide : prefs.side }));
  };

  expandBtn?.addEventListener('click', () => {
    expanded = !expanded;
    syncToolbarUI();
    requestAnimationFrame(resizeCanvas);
  });

  sidebar.querySelector('[data-hw-close]')?.addEventListener('click', () => {
    flushSave();
    closePopover();
    hideCursorRing();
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
      refit();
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
    if (!sidebar.hidden) resizeCanvas();
  });
  resizeObserver.observe(scrollEl);

  const onOrientationChange = () => {
    closePopover();
    hideCursorRing();
    syncToolbarUI();
    if (!sidebar.hidden) {
      requestAnimationFrame(resizeCanvas);
    }
  };
  const onWinResize = () => {
    const nextOrientation = isPortraitViewport() ? 'portrait' : 'landscape';
    if (sidebar.dataset.orientation !== nextOrientation) onOrientationChange();
  };
  if (portraitQuery?.addEventListener) portraitQuery.addEventListener('change', onOrientationChange);
  else if (portraitQuery?.addListener) portraitQuery.addListener(onOrientationChange);
  window.addEventListener('resize', onWinResize);

  const themeObserver = new MutationObserver(() => {
    syncToolbarUI();
    if (!sidebar.hidden) render();
  });
  themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

  sidebar._hwFlush = flushSave;
  sidebar._hwHideCursor = hideCursorRing;
  sidebar._hwResize = resizeCanvas;
  sidebar._hwRepaint = () => { syncToolbarUI(); render(); };
  sidebar._hwGetStrokeCount = () => data.strokes.length;
  sidebar._hwDestroy = () => {
    flushSave();
    clearHoldSnap();
    hideCursorRing();
    window.cancelAnimationFrame(drawFrame);
    if (inkLayerOwner === canvas) inkLayerOwner = null;
    window.clearTimeout(saveTimer);
    window.clearTimeout(noticeTimer);
    resizeObserver.disconnect();
    themeObserver.disconnect();
    if (portraitQuery?.removeEventListener) portraitQuery.removeEventListener('change', onOrientationChange);
    else if (portraitQuery?.removeListener) portraitQuery.removeListener(onOrientationChange);
    window.removeEventListener('resize', onWinResize);
    window.removeEventListener('pointerdown', onWinPointerDown, { capture: true });
    window.removeEventListener('pointermove', onWinPointerMove);
    window.removeEventListener('pointerup', onWinPointerUp);
    window.removeEventListener('pointercancel', onWinPointerCancel);
    window.removeEventListener('blur', onWinBlur);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
  sidebar._hwLoadContext = (nextContext, { preserveState = false } = {}) => {
    if (dirty && context) flushSave();
    const sameChapter = context?.handwritingKey === nextContext.handwritingKey;
    context = nextContext;
    // Cópia: o objeto do capítulo é alterado no lugar quando chega uma mudança de outro aparelho.
    if (nextContext.read) nextContext.value = nextContext.read();
    known = cloneHandwritingData(nextContext.value);
    sidebar.dataset.handwritingKey = nextContext.handwritingKey;
    refEl.textContent = nextContext.notebookName
      ? `${nextContext.title} · ${nextContext.notebookName}`
      : nextContext.title;
    hideCursorRing();

    if (preserveState && sameChapter) {
      adoptStrokes(normalizeHandwritingData(nextContext.value, prefs.template));
      render();
      updateHandwritingTriggerBadge(nextContext.trigger, hasChapterHandwriting());
      return;
    }

    data = normalizeHandwritingData(nextContext.value, prefs.template);
    if (!sameChapter) {
      undoStack = [];
      redoStack = [];
      selectedIds.clear();
      canvasCssHeight = baseHeight;
      scrollEl.scrollTop = 0;
    }
    syncHistoryButtons();
    syncToolbarUI();
    requestAnimationFrame(resizeCanvas);
    updateHandwritingTriggerBadge(nextContext.trigger, hasChapterHandwriting());
  };

  return sidebar;
}
