// Importador de arquivos .sdocx (Samsung Notes) para traços manuscritos nativos.
// Roda 100% no navegador (sem enviar arquivos para servidores).
// Baseado na engenharia reversa sob licença MIT de squ1dd13/sdocx2pdf,
// Downhillghost/Dietrich, bxff/samsung-notes-format e leivorn/sdocx.
import { unzipSync } from 'fflate';

export const MAX_SDOCX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 500;
const MAX_ENTRY_UNCOMPRESSED_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 64 * 1024 * 1024;
const MAX_PAGES = 200;
const MAX_OBJECTS_PER_PAGE = 50000;
const MAX_POINTS_PER_STROKE = 20000;
const MAX_IMPORTED_STROKES = 12000;
const PAGE_GAP = 36;
const MARGIN = 16;

export class SdocxFormatError extends Error {}

class Reader {
  constructor(bytes, start = 0, end = bytes.length) {
    this.bytes = bytes;
    this.end = end;
    this.dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.pos = start;
  }
  need(n) {
    if (n < 0 || !Number.isFinite(n) || this.pos + n > this.end) {
      throw new SdocxFormatError('Estrutura interna inválida ou truncada.');
    }
  }
  get left() { return this.end - this.pos; }
  skip(n) { this.need(n); this.pos += n; }
  u8() { this.need(1); return this.dv.getUint8(this.pos++); }
  u16() { this.need(2); const v = this.dv.getUint16(this.pos, true); this.pos += 2; return v; }
  u32() { this.need(4); const v = this.dv.getUint32(this.pos, true); this.pos += 4; return v; }
  i32() { this.need(4); const v = this.dv.getInt32(this.pos, true); this.pos += 4; return v; }
  f32() { this.need(4); const v = this.dv.getFloat32(this.pos, true); this.pos += 4; return v; }
  f64() { this.need(8); const v = this.dv.getFloat64(this.pos, true); this.pos += 8; return v; }
  i64() { this.need(8); const v = this.dv.getBigInt64(this.pos, true); this.pos += 8; return Number(v); }
  take(n) { this.need(n); const out = this.bytes.subarray(this.pos, this.pos + n); this.pos += n; return out; }
  bitfield() {
    const n = this.u8();
    if (n > 4) throw new SdocxFormatError('Campo de flags inválido.');
    let v = 0;
    for (let i = 0; i < n; i++) v |= this.u8() << (8 * i);
    return v >>> 0;
  }
  utf16(chars) {
    if (chars > 65536) throw new SdocxFormatError('Texto interno grande demais.');
    const raw = this.take(chars * 2);
    let s = '';
    for (let i = 0; i < chars; i++) s += String.fromCharCode(raw[2 * i] | (raw[2 * i + 1] << 8));
    return s;
  }
  str16() { return this.utf16(this.u16()); }
  sub(n) {
    this.need(n);
    const r = new Reader(this.bytes, this.pos, this.pos + n);
    this.pos += n;
    return r;
  }
}

function header(r) {
  const start = r.pos;
  r.u32();
  r.u16();
  const flex = r.u32();
  const props = r.bitfield();
  const fields = r.bitfield();
  return { start, flex, props, fields };
}

function fixedPoint(v) {
  const a = ((v & 0x7fff) >> 5) + (v & 0x1f) / 32;
  return v & 0x8000 ? -a : a;
}

function smallDelta(v) {
  const a = ((v & 0x7fff) >> 12) + (v & 0xfff) / 4096;
  return v & 0x8000 ? -a : a;
}

function parsePageOrder(bytes) {
  if (!bytes) return [];
  try {
    const r = new Reader(bytes);
    r.skip(32);
    const n = Math.min(r.u16(), MAX_PAGES);
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push(r.str16());
      r.skip(32);
    }
    return out;
  } catch {
    return [];
  }
}

function parseNoteStrings(bytes) {
  const strings = new Map();
  if (!bytes) return { width: 0, strings };
  let width = 0;
  try {
    const r = new Reader(bytes);
    const flexAt = r.u32();
    r.bitfield();
    const fields = r.bitfield();
    r.u32(); // format version
    r.str16(); // note id
    r.u32(); // file revision
    r.i64(); // created
    r.i64(); // modified
    width = r.u32();
    r.u32(); // height
    r.u32(); // h padding
    r.u32(); // v padding
    r.u32(); // min format version
    r.skip(r.u32()); // title object
    r.skip(r.u32()); // body object
    r.pos = flexAt;
    if (fields & (1 << 0)) r.str16();
    if (fields & (1 << 1)) { r.u32(); r.u32(); r.str16(); }
    if (fields & (1 << 2)) { r.str16(); r.str16(); r.str16(); r.u32(); }
    if (fields & (1 << 3)) r.skip(16);
    if (fields & (1 << 6)) r.str16();
    if (fields & (1 << 7)) r.u32();
    if (fields & (1 << 9)) r.skip(12);
    if (fields & (1 << 10)) {
      const size = r.u32();
      if (size > 0 && size <= r.left) {
        const s = r.sub(size);
        const n = Math.min(s.u16(), 4096);
        for (let i = 0; i < n; i++) {
          const id = s.u32();
          strings.set(id, s.str16());
        }
      }
    }
  } catch {
    // Segue sem tabela de nomes de canetas caso o cabeçalho opcional tenha variação.
  }
  return { width, strings };
}

function parseStroke(r, strings) {
  const h = header(r);
  const compressed = (h.props & 1) !== 0;
  const tilt = (h.props & 4) !== 0;
  const fixedWidth = (h.props & (1 << 4)) !== 0;
  const n = r.u16();
  if (n === 0 || n > MAX_POINTS_PER_STROKE) return null;
  const points = new Float64Array(n * 2);
  const pressures = new Float32Array(n);
  if (compressed) {
    let x = r.f64();
    let y = r.f64();
    points[0] = x;
    points[1] = y;
    const deltas = r.take(4 * (n - 1));
    const dv = new DataView(deltas.buffer, deltas.byteOffset, deltas.byteLength);
    for (let i = 1; i < n; i++) {
      x += fixedPoint(dv.getUint16(4 * (i - 1), true));
      y += fixedPoint(dv.getUint16(4 * (i - 1) + 2, true));
      points[2 * i] = x;
      points[2 * i + 1] = y;
    }
    let p = r.f32();
    pressures[0] = p;
    for (let i = 1; i < n; i++) {
      p += smallDelta(r.u16());
      pressures[i] = p;
    }
    r.u32();
    r.skip(2 * (n - 1)); // timestamps
    if (tilt) r.skip(2 * (4 + 2 * (n - 1)));
  } else {
    for (let i = 0; i < 2 * n; i++) points[i] = r.f64();
    for (let i = 0; i < n; i++) pressures[i] = r.f32();
    r.skip(4 * n); // timestamps
    if (tilt) r.skip(8 * n);
  }
  r.u16(); // tool type
  let color = [0, 0, 0, 255];
  let size = 2;
  let pen = '';
  const f = h.fields;
  if (h.flex && h.start + h.flex <= r.end) {
    r.pos = h.start + h.flex;
    try {
      if (f & (1 << 1)) r.u32(); // advanced setting id
      if (f & (1 << 2)) {
        const b = r.take(4); // BGRA
        color = [b[2], b[1], b[0], b[3]];
      }
      if (f & (1 << 3)) size = r.f32();
      if (f & (1 << 4)) r.u32();
      if (!(f & (1 << 5)) && (f & (1 << 7))) pen = strings.get(r.u32()) ?? '';
    } catch {
      // Mantém a geometria mesmo se algum estilo opcional variar.
    }
  }
  return { points, pressures, color, size, pen, fixedWidth };
}

function decodeStrokeObject(payload, strings) {
  while (payload.left >= 6) {
    const start = payload.pos;
    const size = payload.u32();
    const type = payload.u16();
    if (size < 6 || start + size > payload.end) break;
    if (type === 1) return parseStroke(new Reader(payload.bytes, start, start + size), strings);
    payload.pos = start + size;
  }
  return null;
}

function readObject(r, strings, out, counter) {
  if (++counter.seen > MAX_OBJECTS_PER_PAGE) throw new SdocxFormatError('Página com objetos demais.');
  const type = r.u8();
  const children = r.u16();
  const size = r.u32();
  if (size < 32) throw new SdocxFormatError('Objeto interno inválido.');
  const payload = r.sub(size - 32);
  r.skip(32); // hash
  if (type === 1) {
    try {
      const stroke = decodeStrokeObject(payload, strings);
      if (stroke) out.push(stroke);
    } catch {
      // Ignora traços isolados que não puderem ser lidos.
    }
  }
  for (let i = 0; i < children; i++) readObject(r, strings, out, counter);
}

function parsePage(bytes, strings) {
  const r = new Reader(bytes);
  const layerOffset = r.u32();
  const propertyOffset = r.u32();
  r.bitfield(); // text-only flag
  const mask = r.bitfield();
  r.u32(); // orientation
  const width = r.u32();
  const height = r.u32();
  r.u32(); // offset x
  r.u32(); // offset y
  r.str16(); // id
  r.i64(); // modified
  const formatVersion = r.u32();
  r.u32(); // min format version
  r.pos = propertyOffset;
  let propsEnd = -1;
  try {
    if (mask & 0x1) r.skip(32);
    if (mask & 0x2) { const n = r.u16(); for (let i = 0; i < n; i++) r.str16(); }
    if (mask & 0x4) r.str16();
    if (mask & 0x8) r.u32();
    if (mask & 0x10) r.u32();
    if (mask & 0x20) r.u32();
    if (mask & 0x40) r.u32();
    if (mask & 0x80) r.u32();
    if (mask & 0x100) {
      const n = r.u16();
      for (let i = 0; i < n; i++) {
        r.i32();
        r.i32();
        r.skip(formatVersion >= 2034 ? 16 : 16);
      }
    }
    if (mask & 0x200) r.u32();
    if (mask & 0x400) {
      const n = r.u32();
      const recordSize = r.u16();
      r.skip(n * recordSize);
    }
    if (mask & 0x800) r.u32();
    if (mask & 0x1000) r.u32();
    if (mask & 0x40000) {
      const n = r.u32();
      for (let i = 0; i < n; i++) { r.u32(); r.skip(r.u32()); }
    }
    if (!(mask & ~0x41fff)) propsEnd = r.pos;
  } catch {
    propsEnd = -1;
  }
  let layerAt = layerOffset;
  if (layerOffset >= bytes.length - 60 && propsEnd > 0) layerAt = propsEnd;
  const L = new Reader(bytes, layerAt);
  const layerCount = L.u16();
  L.u16(); // current layer
  const layers = [];
  const counter = { seen: 0 };
  for (let i = 0; i < layerCount; i++) {
    const start = L.pos;
    const headerSize = L.u32();
    L.u32(); // metadata offset
    const flags1 = L.bitfield();
    L.bitfield(); // metadata mask
    const order = L.u32();
    L.pos = start + headerSize;
    const count = L.u32();
    const list = [];
    for (let k = 0; k < count; k++) readObject(L, strings, list, counter);
    L.skip(32); // hash
    layers.push({ order, hidden: (flags1 & 1) !== 0, strokes: list });
  }
  layers.sort((a, b) => a.order - b.order);
  const strokes = [];
  for (const layer of layers) if (!layer.hidden) strokes.push(...layer.strokes);
  return { width, height, strokes };
}

const toHex = ([r, g, b]) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, '0')).join('');
const round1 = n => Math.round(n * 10) / 10;
const round2 = n => Math.round(n * 100) / 100;
const luminance = ([r, g, b]) => [r, g, b].map(v => {
  const c = Math.max(0, Math.min(255, v)) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);

function classifyStroke(raw) {
  const penName = String(raw.pen || '').toLowerCase();
  const alpha = Math.max(0, Math.min(1, (raw.color[3] ?? 255) / 255));
  const isHighlighter = /highlight|marker|marcador/.test(penName) || (alpha > 0.05 && alpha < 0.7);
  const isPencil = !isHighlighter && /pencil|lapis|lápis/.test(penName);
  const tool = isHighlighter ? 'highlighter' : isPencil ? 'pencil' : 'pen';
  let nib = 'fountain';
  if (tool === 'pen') {
    if (/brush|callig|calig|pincel/.test(penName)) nib = 'brush';
    else if (/ball|esfero|ink|gel/.test(penName) || raw.fixedWidth) nib = 'ballpoint';
  }
  const lum = luminance(raw.color);
  // Tinta preta/branca neutra se adapta automaticamente entre tema claro e escuro.
  const color = !isHighlighter && (lum < 0.04 || lum > 0.94) ? 'ink-auto' : toHex(raw.color);
  const opacity = isHighlighter ? round2(Math.max(0.18, Math.min(0.6, alpha < 0.9 ? alpha : 0.34))) : (isPencil ? 0.72 : 1);
  return { tool, nib, color, opacity };
}

function makeImportedId(index) {
  return `s${Date.now().toString(36)}-${index.toString(36)}`;
}

// Simplificação iterativa (Ramer-Douglas-Peucker) para reduzir pontos redundantes da S-Pen sem deformar as letras.
function simplifyPoints(pts, epsilon) {
  const n = pts.length;
  if (n <= 2 || !(epsilon > 0)) return pts;
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const epsSq = epsilon * epsilon;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    const ax = pts[start][0], ay = pts[start][1];
    const bx = pts[end][0], by = pts[end][1];
    const dx = bx - ax, dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let maxDistSq = -1;
    let index = -1;
    for (let i = start + 1; i < end; i++) {
      const px = pts[i][0], py = pts[i][1];
      let distSq;
      if (lenSq <= 0.0001) {
        const ex = px - ax, ey = py - ay;
        distSq = ex * ex + ey * ey;
      } else {
        let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const cx = ax + t * dx - px;
        const cy = ay + t * dy - py;
        distSq = cx * cx + cy * cy;
      }
      if (distSq > maxDistSq) {
        maxDistSq = distSq;
        index = i;
      }
    }
    if (maxDistSq > epsSq && index > start) {
      keep[index] = 1;
      if (index - start > 1) stack.push([start, index]);
      if (end - index > 1) stack.push([index, end]);
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
  return out;
}

/**
 * Lê um arquivo `.sdocx` e devolve os traços já escalados para o campo manuscrito.
 * `targetWidth`: largura útil em px da folha; `offsetY`: onde começar (abaixo de traços já existentes).
 */
export function parseSdocxToStrokes(zipBytes, { targetWidth = 720, offsetY = 0 } = {}) {
  if (!(zipBytes instanceof Uint8Array)) throw new SdocxFormatError('Arquivo inválido.');
  if (zipBytes.byteLength > MAX_SDOCX_FILE_BYTES) {
    throw new SdocxFormatError('Arquivo .sdocx grande demais (máx. 25 MB).');
  }
  let entryCount = 0;
  let totalBytes = 0;
  let files;
  try {
    files = unzipSync(zipBytes, {
      filter(entry) {
        if (++entryCount > MAX_ZIP_ENTRIES) throw new SdocxFormatError('Arquivo .sdocx com itens demais.');
        const name = String(entry.name || '');
        if (!name || name.includes('..') || name.startsWith('/')) return false;
        const needed = name === 'note.note' || name.endsWith('/note.note')
          || name === 'pageIdInfo.dat' || name.endsWith('/pageIdInfo.dat')
          || name.endsWith('.page');
        if (!needed) return false;
        const size = Number(entry.originalSize) || 0;
        if (size > MAX_ENTRY_UNCOMPRESSED_BYTES) throw new SdocxFormatError('Página grande demais no arquivo .sdocx.');
        totalBytes += size;
        if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) throw new SdocxFormatError('Conteúdo descompactado grande demais.');
        return true;
      }
    });
  } catch (err) {
    if (err instanceof SdocxFormatError) throw err;
    throw new SdocxFormatError('Este arquivo não é um .sdocx válido do Samsung Notes.');
  }

  const notePath = Object.keys(files).find(p => p === 'note.note' || p.endsWith('/note.note'));
  if (!notePath) {
    throw new SdocxFormatError('Este arquivo não contém note.note (não é uma nota do Samsung Notes).');
  }
  const root = notePath.slice(0, notePath.length - 'note.note'.length);
  const at = p => files[root + p];
  const doc = parseNoteStrings(at('note.note'));
  const ordered = parsePageOrder(at('pageIdInfo.dat'));
  const pageIds = (ordered.length
    ? ordered
    : Object.keys(files)
      .filter(p => p.startsWith(root) && p.endsWith('.page'))
      .map(p => p.slice(root.length, -5))
      .sort()
  ).slice(0, MAX_PAGES);

  const usableWidth = Math.max(240, Number(targetWidth) - MARGIN * 2);
  const strokes = [];
  let cursorY = Math.max(0, Number(offsetY) || 0) + MARGIN;
  let pagesWithInk = 0;

  for (const id of pageIds) {
    const bytes = at(`${id}.page`);
    if (!bytes) continue;
    let page;
    try { page = parsePage(bytes, doc.strings); } catch { continue; }
    if (!page.strokes.length) continue;

    // Descobre a extensão real dos traços para escalar corretamente mesmo se a página for larga.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of page.strokes) {
      const pts = s.points;
      for (let i = 0; i < pts.length; i += 2) {
        const x = pts[i], y = pts[i + 1];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
    if (!Number.isFinite(minX)) continue;
    const refW = Math.max(page.width > 0 ? page.width : 0, doc.width > 0 ? doc.width : 0, maxX - minX, 1);
    const scale = usableWidth / refW;
    const originX = page.width > 0 && minX >= -10 && maxX <= page.width + 10 ? 0 : minX;
    const originY = page.height > 0 && minY >= -10 && maxY <= page.height + 10 ? 0 : minY;
    const pageSpanY = Math.max(1, (maxY - originY) * scale);

    for (const s of page.strokes) {
      if (strokes.length >= MAX_IMPORTED_STROKES) break;
      const count = s.points.length >> 1;
      const mapped = [];
      let prevX = NaN, prevY = NaN;
      for (let i = 0; i < count; i++) {
        const x = s.points[2 * i];
        const y = s.points[2 * i + 1];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const mx = round1(MARGIN + (x - originX) * scale);
        const my = round1(cursorY + (y - originY) * scale);
        if (i > 0 && i < count - 1) {
          const ddx = mx - prevX, ddy = my - prevY;
          if (ddx * ddx + ddy * ddy < 0.12) continue;
        }
        const rawP = Number.isFinite(s.pressures[i]) ? s.pressures[i] : 0.5;
        const p = s.fixedWidth ? 0.5 : Math.max(0.08, Math.min(1, rawP > 1 ? rawP / 4096 : rawP));
        mapped.push([mx, my, round2(p)]);
        prevX = mx;
        prevY = my;
      }
      if (!mapped.length) continue;
      const style = classifyStroke(s);
      const simplified = simplifyPoints(mapped, style.tool === 'highlighter' ? 0.9 : 0.5);
      // No Samsung Notes `size` já representa a espessura máxima; no Téleios a curva de pressão multiplica
      // a espessura (até 1,4× na tinteiro e 1,85× na pincel), então compensamos para manter os traços fiéis.
      const widthFactor = style.tool === 'highlighter' ? 1 : (style.tool === 'pencil' ? 0.62 : (style.nib === 'brush' ? 0.45 : style.nib === 'ballpoint' ? 0.6 : 0.52));
      const rawW = Number.isFinite(s.size) && s.size > 0
        ? s.size * scale * widthFactor
        : (style.tool === 'highlighter' ? 18 : 1.1);
      const width = style.tool === 'highlighter'
        ? round1(Math.max(6, Math.min(36, rawW)))
        : round1(Math.max(0.6, Math.min(10, rawW)));
      strokes.push({
        id: makeImportedId(strokes.length),
        tool: style.tool,
        nib: style.nib,
        color: style.color,
        width,
        opacity: style.opacity,
        points: simplified,
      });
    }
    pagesWithInk++;
    cursorY += pageSpanY + PAGE_GAP;
    if (strokes.length >= MAX_IMPORTED_STROKES) break;
  }

  if (!strokes.length) {
    throw new SdocxFormatError('Nenhum traço manuscrito encontrado neste arquivo .sdocx.');
  }

  return { strokes, pages: pagesWithInk, truncated: strokes.length >= MAX_IMPORTED_STROKES };
}
