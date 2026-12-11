/**
 * Referências cruzadas bíblicas — dados abertos da Bíblia Conectada.
 * Fonte: https://github.com/alexpiraginet-bot/biblia-conectada
 * Licença dos dados: CC BY-SA 4.0 (derivado de OpenBible.info, CC BY)
 *
 * Carrega arestas.bin (1,8 MB) uma única vez e mantém em memória.
 * Formato SoA: [uint16 × N (índices a)] ++ [uint16 × N (índices b)] ++ [int16 × N (votos)]
 * Ordenado por (a, b). N = 301.539. Índices na grade KJV (Gênesis 1:1 = 0 … Apocalipse 22:21 = 31.101).
 */

// Versículos por capítulo na grade KJV (1.189 capítulos, 31.102 versículos no total).
// Fonte: biblia-conectada/grafo/dados/capitulos.csv (campo versiculos), CC BY-SA 4.0
const VERSES_PER_CHAPTER = [31,25,24,26,32,22,24,22,29,32,32,20,18,24,21,16,27,33,38,18,34,24,20,67,34,35,46,22,35,43,55,32,20,31,29,43,36,30,23,23,57,38,34,34,28,34,31,22,33,26,22,25,22,31,23,30,25,32,35,29,10,51,22,31,27,36,16,27,25,26,36,31,33,18,40,37,21,43,46,38,18,35,23,35,35,38,29,31,43,38,17,16,17,35,19,30,38,36,24,20,47,8,59,57,33,34,16,30,37,27,24,33,44,23,55,46,34,54,34,51,49,31,27,89,26,23,36,35,16,33,45,41,50,13,32,22,29,35,41,30,25,18,65,23,31,40,16,54,42,56,29,34,13,46,37,29,49,33,25,26,20,29,22,32,32,18,29,23,22,20,22,21,20,23,30,25,22,19,19,26,68,29,20,30,52,29,12,18,24,17,24,15,27,26,35,27,43,23,24,33,15,63,10,18,28,51,9,45,34,16,33,36,23,31,24,31,40,25,35,57,18,40,15,25,20,20,31,13,31,30,48,25,22,23,18,22,28,36,21,22,12,21,17,22,27,27,15,25,23,52,35,23,58,30,24,42,15,23,29,22,44,25,12,25,11,31,13,27,32,39,12,25,23,29,18,13,19,27,31,39,33,37,23,29,33,43,26,22,51,39,25,53,46,28,34,18,38,51,66,28,29,43,33,34,31,34,34,24,46,21,43,29,53,18,25,27,44,27,33,20,29,37,36,21,21,25,29,38,20,41,37,37,21,26,20,37,20,30,54,55,24,43,26,81,40,40,44,14,47,40,14,17,29,43,27,17,19,8,30,19,32,31,31,32,34,21,30,17,18,17,22,14,42,22,18,31,19,23,16,22,15,19,14,19,34,11,37,20,12,21,27,28,23,9,27,36,27,21,33,25,33,27,23,11,70,13,24,17,22,28,36,15,44,11,20,32,23,19,19,73,18,38,39,36,47,31,22,23,15,17,14,14,10,17,32,3,22,13,26,21,27,30,21,22,35,22,20,25,28,22,35,22,16,21,29,29,34,30,17,25,6,14,23,28,25,31,40,22,33,37,16,33,24,41,30,24,34,17,6,12,8,8,12,10,17,9,20,18,7,8,6,7,5,11,15,50,14,9,13,31,6,10,22,12,14,9,11,12,24,11,22,22,28,12,40,22,13,17,13,11,5,26,17,11,9,14,20,23,19,9,6,7,23,13,11,11,17,12,8,12,11,10,13,20,7,35,36,5,24,20,28,23,10,12,20,72,13,19,16,8,18,12,13,17,7,18,52,17,16,15,5,23,11,13,12,9,9,5,8,28,22,35,45,48,43,13,31,7,10,10,9,8,18,19,2,29,176,7,8,9,4,8,5,6,5,6,8,8,3,18,3,3,21,26,9,8,24,13,10,7,12,15,21,10,20,14,9,6,33,22,35,27,23,35,27,36,18,32,31,28,25,35,33,33,28,24,29,30,31,29,35,34,28,28,27,28,27,33,31,18,26,22,16,20,12,29,17,18,20,10,14,17,17,11,16,16,13,13,14,31,22,26,6,30,13,25,22,21,34,16,6,22,32,9,14,14,7,25,6,17,25,18,23,12,21,13,29,24,33,9,20,24,17,10,22,38,22,8,31,29,25,28,28,25,13,15,22,26,11,23,15,12,17,13,12,21,14,21,22,11,12,19,12,25,24,19,37,25,31,31,30,34,22,26,25,23,17,27,22,21,21,27,23,15,18,14,30,40,10,38,24,22,17,32,24,40,44,26,22,19,32,21,28,18,16,18,22,13,30,5,28,7,47,39,46,64,34,22,22,66,22,22,28,10,27,17,17,14,27,18,11,22,25,28,23,23,8,63,24,32,14,49,32,31,49,27,17,21,36,26,21,26,18,32,33,31,15,38,28,23,29,49,26,20,27,31,25,24,23,35,21,49,30,37,31,28,28,27,27,21,45,13,11,23,5,19,15,11,16,14,17,15,12,14,16,9,20,32,21,15,16,15,13,27,14,17,14,15,21,17,10,10,11,16,13,12,13,15,16,20,15,13,19,17,20,19,18,15,20,15,23,21,13,10,14,11,15,14,23,17,12,17,14,9,21,14,17,18,6,25,23,17,25,48,34,29,34,38,42,30,50,58,36,39,28,27,35,30,34,46,46,39,51,46,75,66,20,45,28,35,41,43,56,37,38,50,52,33,44,37,72,47,20,80,52,38,44,39,49,50,56,62,42,54,59,35,35,32,31,37,43,48,47,38,71,56,53,51,25,36,54,47,71,53,59,41,42,57,50,38,31,27,33,26,40,42,31,25,26,47,26,37,42,15,60,40,43,48,30,25,52,28,41,40,34,28,41,38,40,30,35,27,27,32,44,31,32,29,31,25,21,23,25,39,33,21,36,21,14,23,33,27,31,16,23,21,13,20,40,13,27,33,34,31,13,40,58,24,24,17,18,18,21,18,16,24,15,18,33,21,14,24,21,29,31,26,18,23,22,21,32,33,24,30,30,21,23,29,23,25,18,10,20,13,18,28,12,17,18,20,15,16,16,25,21,18,26,17,22,16,15,15,25,14,18,19,16,14,20,28,13,28,39,40,29,25,27,26,18,17,20,25,25,22,19,14,21,22,18,10,29,24,21,21,13,14,25,20,29,22,11,14,17,17,13,21,11,19,17,18,20,8,21,18,24,21,15,27,21];

// Capítulos por livro (66 livros, na ordem canônica)
const BOOK_CHAPTER_COUNT = [
  50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,
  28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22,
];

// Offset do primeiro capítulo absoluto de cada livro (soma cumulativa de BOOK_CHAPTER_COUNT)
const BOOK_CHAPTER_OFFSET = (() => {
  const off = new Int32Array(67);
  for (let b = 0; b < 66; b++) off[b + 1] = off[b] + BOOK_CHAPTER_COUNT[b];
  return off;
})();

// Índice global do primeiro versículo de cada capítulo absoluto (0-based, 1189 capítulos)
const CHAPTER_START = (() => {
  const starts = new Int32Array(1189);
  let idx = 0;
  for (let c = 0; c < VERSES_PER_CHAPTER.length; c++) {
    starts[c] = idx;
    idx += VERSES_PER_CHAPTER[c];
  }
  return starts;
})();

/**
 * Converte livro (0-based), capítulo (1-based), versículo (1-based) → índice global KJV.
 * Retorna -1 se fora do intervalo.
 */
export function verseToGlobalIndex(book0, chapter1, verse1) {
  if (book0 < 0 || book0 > 65) return -1;
  const absChapter = BOOK_CHAPTER_OFFSET[book0] + (chapter1 - 1);
  if (absChapter < 0 || absChapter >= 1189) return -1;
  const chapterStart = CHAPTER_START[absChapter];
  const verseIdx = verse1 - 1;
  if (verseIdx < 0 || verseIdx >= VERSES_PER_CHAPTER[absChapter]) return -1;
  return chapterStart + verseIdx;
}

/**
 * Converte índice global KJV (0-based) → { book0, chapter1, verse1 }.
 * Usa busca binária nos capítulos.
 */
export function globalIndexToRef(idx) {
  if (idx < 0 || idx > 31101) return null;
  let lo = 0, hi = 1188;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (CHAPTER_START[mid] <= idx) lo = mid; else hi = mid - 1;
  }
  const absChapter = lo;
  const verse1 = idx - CHAPTER_START[absChapter] + 1;
  let book0 = 0;
  while (book0 < 65 && BOOK_CHAPTER_OFFSET[book0 + 1] <= absChapter) book0++;
  const chapter1 = absChapter - BOOK_CHAPTER_OFFSET[book0] + 1;
  return { book0, chapter1, verse1 };
}

const XREF_URL = 'https://raw.githubusercontent.com/alexpiraginet-bot/biblia-conectada/main/grafo/dados/arestas.bin';
const N = 301539; // número de pares

let _xrefCache = null;    // { a: Uint16Array, b: Uint16Array, v: Int16Array }
let _xrefPromise = null;  // Promise em voo

function _loadXref() {
  if (_xrefCache) return Promise.resolve(_xrefCache);
  if (_xrefPromise) return _xrefPromise;
  _xrefPromise = (async () => {
    // Tenta cache em sessionStorage (evita re-download na mesma sessão)
    let buf = null;
    try {
      const stored = sessionStorage.getItem('teleios-xref-v1-len');
      if (stored && Number(stored) === N * 6) {
        const bytes = new Uint8Array(N * 6);
        const a = sessionStorage.getItem('teleios-xref-v1-a');
        const b = sessionStorage.getItem('teleios-xref-v1-b');
        const v = sessionStorage.getItem('teleios-xref-v1-v');
        if (a && b && v) {
          // Dados armazenados como base64
          const decode = str => {
            const bin = atob(str);
            const arr = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
            return arr.buffer;
          };
          const ab = decode(a), bb = decode(b), vb = decode(v);
          if (ab.byteLength === N * 2 && bb.byteLength === N * 2 && vb.byteLength === N * 2) {
            _xrefCache = { a: new Uint16Array(ab), b: new Uint16Array(bb), v: new Int16Array(vb) };
            _xrefPromise = null;
            return _xrefCache;
          }
        }
      }
    } catch {}

    const resp = await fetch(XREF_URL);
    if (!resp.ok) throw new Error(`Referências cruzadas indisponíveis (${resp.status}).`);
    buf = await resp.arrayBuffer();
    if (buf.byteLength < N * 6) throw new Error('Arquivo de referências cruzadas incompleto.');

    // Salva no sessionStorage (3 chaves separadas para evitar limite de 5 MB por chave)
    try {
      const encode = ab => {
        const bytes = new Uint8Array(ab);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin);
      };
      sessionStorage.setItem('teleios-xref-v1-a', encode(buf.slice(0, N * 2)));
      sessionStorage.setItem('teleios-xref-v1-b', encode(buf.slice(N * 2, N * 4)));
      sessionStorage.setItem('teleios-xref-v1-v', encode(buf.slice(N * 4, N * 6)));
      sessionStorage.setItem('teleios-xref-v1-len', String(N * 6));
    } catch {}

    _xrefCache = {
      a: new Uint16Array(buf, 0, N),
      b: new Uint16Array(buf, N * 2, N),
      v: new Int16Array(buf, N * 4, N),
    };
    _xrefPromise = null;
    return _xrefCache;
  })();
  return _xrefPromise;
}

/**
 * Busca binária: primeira posição onde a[pos] >= target.
 */
function _lowerBound(arr, target) {
  let lo = 0, hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < target) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/**
 * Retorna as referências cruzadas para o(s) versículo(s) indicado(s).
 * @param {number[]} globalIndices - índices globais KJV dos versículos da seleção
 * @param {{limit?:number}} [opts]
 * @returns {Promise<Array<{partner:number, votes:number}>>}
 *   partner = índice global do versículo parceiro, votes = votos (maior = mais relevante)
 */
export async function getVerseXrefs(globalIndices, { limit = 60 } = {}) {
  const { a, b, v } = await _loadXref();
  const querySet = new Set(globalIndices.filter(i => i >= 0 && i <= 31101));
  if (!querySet.size) return [];

  const seen = new Map(); // partner → votos máximos

  for (const qi of querySet) {
    // Arestas onde a[i] = qi (a array é ordenado → busca binária)
    const start = _lowerBound(a, qi);
    for (let i = start; i < N && a[i] === qi; i++) {
      const partner = b[i];
      if (querySet.has(partner)) continue;
      const cur = seen.get(partner) ?? -Infinity;
      if (v[i] > cur) seen.set(partner, v[i]);
    }
    // Arestas onde b[i] = qi (b values não estão ordenados, mas a[i] <= b[i] sempre)
    // Portanto b[i] = qi só existe para i < start (onde a[i] <= qi).
    for (let i = start - 1; i >= 0; i--) {
      if (b[i] !== qi) continue;
      const partner = a[i];
      if (querySet.has(partner)) continue;
      const cur = seen.get(partner) ?? -Infinity;
      if (v[i] > cur) seen.set(partner, v[i]);
    }
  }

  return [...seen.entries()]
    .map(([partner, votes]) => ({ partner, votes }))
    .sort((x, y) => y.votes - x.votes || x.partner - y.partner)
    .slice(0, limit);
}

/**
 * Pré-aquece o cache em background (chame após o app carregar).
 */
export function preloadXref() {
  _loadXref().catch(() => {});
}
