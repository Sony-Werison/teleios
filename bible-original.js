/**
 * Texto original (Hebraico/Aramaico e Grego) com análise morfológica e léxico Strong.
 *
 * Fontes abertas carregadas sob demanda:
 * - Antigo Testamento: Open Scriptures Hebrew Bible (morphhb, WLC) — CC BY 4.0
 *   https://github.com/openscriptures/morphhb
 * - Novo Testamento: MorphGNT (SBLGNT) — morfologia e lemas sob CC BY-SA
 *   https://github.com/morphgnt/sblgnt
 * - Léxico Strong em português (hebraico/aramaico e grego — 14.298 verbetes):
 *   https://github.com/voltemosapalavra1-bit/B-blia_Strong
 */

const OSHB_BASE = 'https://raw.githubusercontent.com/openscriptures/morphhb/master/wlc/';
const GNT_BASE = 'https://raw.githubusercontent.com/morphgnt/sblgnt/master/';
const STRONGS_PT_URL = 'https://raw.githubusercontent.com/voltemosapalavra1-bit/B-blia_Strong/main/data/strong.json';

// Índices canônicos 0–38 (AT, ordem protestante / bibleReferenceBooks)
const OSHB_FILES = [
  'Gen.xml', 'Exod.xml', 'Lev.xml', 'Num.xml', 'Deut.xml',
  'Josh.xml', 'Judg.xml', 'Ruth.xml', '1Sam.xml', '2Sam.xml',
  '1Kgs.xml', '2Kgs.xml', '1Chr.xml', '2Chr.xml', 'Ezra.xml',
  'Neh.xml', 'Esth.xml', 'Job.xml', 'Ps.xml', 'Prov.xml',
  'Eccl.xml', 'Song.xml', 'Isa.xml', 'Jer.xml', 'Lam.xml',
  'Ezek.xml', 'Dan.xml', 'Hos.xml', 'Joel.xml', 'Amos.xml',
  'Obad.xml', 'Jonah.xml', 'Mic.xml', 'Nah.xml', 'Hab.xml',
  'Zeph.xml', 'Hag.xml', 'Zech.xml', 'Mal.xml'
];

// Índices canônicos 39–65 (NT)
const GNT_FILES = [
  '61-Mt-morphgnt.txt', '62-Mk-morphgnt.txt', '63-Lk-morphgnt.txt', '64-Jn-morphgnt.txt', '65-Ac-morphgnt.txt',
  '66-Ro-morphgnt.txt', '67-1Co-morphgnt.txt', '68-2Co-morphgnt.txt', '69-Ga-morphgnt.txt', '70-Eph-morphgnt.txt',
  '71-Php-morphgnt.txt', '72-Col-morphgnt.txt', '73-1Th-morphgnt.txt', '74-2Th-morphgnt.txt', '75-1Ti-morphgnt.txt',
  '76-2Ti-morphgnt.txt', '77-Tit-morphgnt.txt', '78-Phm-morphgnt.txt', '79-Heb-morphgnt.txt', '80-Jas-morphgnt.txt',
  '81-1Pe-morphgnt.txt', '82-2Pe-morphgnt.txt', '83-1Jn-morphgnt.txt', '84-2Jn-morphgnt.txt', '85-3Jn-morphgnt.txt',
  '86-Jud-morphgnt.txt', '87-Re-morphgnt.txt'
];

const bookCache = new Map();
const bookPromises = new Map();
let ptLexicon = null;
let greekLemmaIndex = null;
let ptLexiconPromise = null;

function normalizeGreekLemma(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ς/g, 'σ')
    .replace(/[^α-ω]/g, '');
}

function loadPtLexicon() {
  if (ptLexicon && greekLemmaIndex) return Promise.resolve({ dict: ptLexicon, greekIndex: greekLemmaIndex });
  if (!ptLexiconPromise) {
    ptLexiconPromise = fetch(STRONGS_PT_URL)
      .then(res => {
        if (!res.ok) throw new Error('Não foi possível carregar o dicionário Strong em português.');
        return res.json();
      })
      .then(dict => {
        const exact = new Map();
        const norm = new Map();
        for (const [code, entry] of Object.entries(dict)) {
          if (!code.startsWith('G')) continue;
          const rawLemma = String(entry?.l || '').trim();
          if (!rawLemma) continue;
          const lowerExact = rawLemma.toLowerCase().normalize('NFC');
          if (!exact.has(lowerExact)) exact.set(lowerExact, code);
          const normKey = normalizeGreekLemma(rawLemma);
          if (normKey && !norm.has(normKey)) norm.set(normKey, code);
        }
        ptLexicon = dict;
        greekLemmaIndex = { exact, norm };
        return { dict: ptLexicon, greekIndex: greekLemmaIndex };
      })
      .catch(err => {
        ptLexiconPromise = null;
        throw err;
      });
  }
  return ptLexiconPromise;
}

function stripHebrewCantillation(word) {
  return String(word || '')
    .replace(/[\u0591-\u05AF\u05BD\u05BF\u05C0\u05C3\u05C4\u05C5\u05C6]/g, '')
    .replace(/\//g, '')
    .trim();
}

const PT_GLOSS_OVERRIDES = {
  H120: 'homem', H175: 'Aarão', H413: 'a, para', H430: 'Deus', H559: 'dizer',
  H776: 'terra', H853: '[obj. dir.]', H1121: 'filho', H1254: 'criar', H1696: 'falar',
  H1961: 'ser, haver', H3068: 'SENHOR', H3318: 'sair', H3478: 'Israel', H3588: 'que, pois',
  H3605: 'todo', H3808: 'não', H4480: 'de, desde', H4714: 'Egito', H4872: 'Moisés',
  H5315: 'alma, vida', H5921: 'sobre', H6547: 'Faraó', H6680: 'ordenar', H7225: 'princípio',
  H7965: 'paz', H8064: 'céus',
  G25: 'amar', G26: 'amor', G40: 'santo', G80: 'irmão', G166: 'eterno',
  G191: 'ouvir', G225: 'verdade', G235: 'mas, senão', G266: 'pecado', G444: 'homem', G746: 'princípio',
  G846: 'ele, próprio', G1063: 'pois', G1096: 'tornar-se', G1161: 'mas, porém',
  G1510: 'ser, estar', G1519: 'para', G1537: 'de', G1722: 'em', G2222: 'vida',
  G2316: 'Deus', G2424: 'Jesus', G2443: 'para que', G2532: 'e', G2889: 'mundo', G2962: 'Senhor',
  G3056: 'palavra', G3361: 'não', G3588: 'o, a', G3739: 'que, o qual',
  G3754: 'que, porque', G3756: 'não', G3778: 'este', G3779: 'assim', G3956: 'todo, cada',
  G3962: 'Pai', G4100: 'crer', G4102: 'fé', G4151: 'espírito', G4314: 'para, junto a',
  G5207: 'Filho', G5485: 'graça', G5547: 'Cristo', G5620: 'de modo que'
};

function isBoilerplateClause(s) {
  return /^(?:\(aramaico\)\s*)?(?:uma?\s+(?:raiz|palavra|partícula|preposição|forma|verbo|termo|advérbio|pronome|conjunção|interjeição|prefixo|artigo)\b|(?:advérbio|conjunção|preposição|partícula|pronome|adjetivo|substantivo|verbo)\s+de\b|de\s+(?:origem|afinidade|uma?\s+raiz|um\s+|uma\s+|[\u0590-\u05FF\u0370-\u03FF\u1F00-\u1FFF])|da\s+mesma\s+origem\b|do\s+mesmo\s+que\b|talvez\s+(?:de|propriamente|aparentada)\b|provavelmente\s+(?:de|da|do)\b|aparente\s+contração\b|aparentemente\b|correspondente\s+a\b|incluindo\s+todas\s+as\s+formas\b|(?:neutro|masculino|feminino)\s+(?:plural|singular)\s+de\b|plural\s+(?:neutro\s+)?de\b|dual\s+de\b|feminino\s+de\b|masculino\s+de\b|comparativo\s+de\b|diminutivo\s+de\b|forma\s+(?:prolongada|abreviada|contratada|primitiva|alternativa|causativa|passiva|ativa|reflexiva)\b|a\s+primeira\s+pessoa\b|a\s+segunda\s+pessoa\b|a\s+terceira\s+pessoa\b|compare\b|veja\b|ou\s+[\u0590-\u05FF\u0370-\u03FF\u1F00-\u1FFF]|o\s+artigo\s+definido\b|não\s+utilizad|derivad[oa]\s+de\b)/i.test(s.trim());
}

function cleanGlossCandidate(text) {
  return String(text || '')
    .replace(/\{([^}]*)\}/g, '$1')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\(.*$/g, '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[\u0590-\u05FF\u0370-\u03FF\u1F00-\u1FFF]+/g, ' ')
    .replace(/\bX\b/g, ' ')
    .replace(/[+]+/g, ' ')
    .replace(/^(?:propriamente|figurativamente|literalmente|especificamente|geralmente|absolutamente|intensivamente|causativamente|reflexivamente|ocasionalmente|raramente|mas|ou|isto é|ou seja|no sentido(?: comum)?|por extensão|por implicação|por hebraísmo|por analogia|usado(?:\s+\w+){0,3})[\s,:-]+/gi, '')
    .replace(/^(?:um|uma|uns|umas|o|a|os|as)\s+/i, '')
    .replace(/^[×\s\-.,;:()]+|[×\s\-.,;:()]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractPtGloss(code, entry, fallback = '') {
  if (code && PT_GLOSS_OVERRIDES[code]) return PT_GLOSS_OVERRIDES[code];
  const raw = String(entry?.d || fallback || '').trim();
  if (!raw) return '';
  let candidate = '';
  const withoutCompare = raw.replace(/\bCompare\b.*$/i, '').replace(/\[idioma\]/gi, '');
  const colonIdx = withoutCompare.indexOf(':--');
  const mainBody = colonIdx >= 0 ? withoutCompare.slice(0, colonIdx) : withoutCompare;
  const clauses = mainBody.split(';').map(c => c.trim()).filter(Boolean);

  // Para hebraico com lista final curta (ex.: "; rei, real." ou "; Moisés."), prioriza o último segmento se for bem curto
  if (colonIdx < 0 && clauses.length >= 3) {
    const tail = cleanGlossCandidate(clauses[clauses.length - 1].split(',')[0]);
    if (tail && tail.length >= 2 && tail.length <= 22 && !isBoilerplateClause(clauses[clauses.length - 1])) {
      candidate = tail;
    }
  }
  if (!candidate) {
    const useful = clauses.find(c => !isBoilerplateClause(c)) || '';
    if (useful) {
      const cleaned = cleanGlossCandidate(useful.split(',')[0]);
      if (cleaned && cleaned.length >= 2) candidate = cleaned;
    }
  }
  if (!candidate && colonIdx >= 0) {
    const afterParts = withoutCompare.slice(colonIdx + 3).split(/[,;]/);
    for (const part of afterParts) {
      const cleaned = cleanGlossCandidate(part);
      if (cleaned && cleaned.length >= 2 && !/^(etc|ou|mais|algo)$/i.test(cleaned)) {
        candidate = cleaned;
        break;
      }
    }
  }
  if (!candidate) return '';
  return candidate.length > 26 ? `${candidate.slice(0, 24).trim()}…` : candidate;
}

function cleanDefinition(entry) {
  if (!entry?.d) return '';
  return String(entry.d)
    .replace(/\[idioma\]\s*/gi, '')
    .replace(/:--/g, ' — Uso: ')
    .replace(/\bX\s+/g, '')
    .replace(/(?:^|[,;\s])\+\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .trim();
}

// ── Decodificação morfológica: Hebraico / Aramaico (OSHB) ──────────────────
const HEB_STEMS = {
  q: 'Qal', N: 'Niphal', p: 'Piel', P: 'Pual', h: 'Hiphil', H: 'Hophal', t: 'Hitpael',
  o: 'Polel', O: 'Polal', r: 'Hitpolel', m: 'Poel', M: 'Poal', k: 'Palel', K: 'Pulal',
  Q: 'Qal passivo', l: 'Pilpel', L: 'Polpal', f: 'Hitpalpel', D: 'Nitpael', j: 'Pealal',
  i: 'Pilel', u: 'Hothpaal', c: 'Tiphil', v: 'Hishtaphel', w: 'Nithpael', y: 'Peal (aram.)',
  z: 'Peil (aram.)'
};

const HEB_CONJ = {
  p: 'Perfeito', q: 'Perfeito sequencial', i: 'Imperfeito', w: 'Imperfeito sequencial',
  h: 'Coortativo', j: 'Jussivo', v: 'Imperativo', r: 'Particípio ativo', s: 'Particípio passivo',
  a: 'Infinitivo absoluto', c: 'Infinitivo construto'
};

const HEB_PERS = { '1': '1ª pessoa', '2': '2ª pessoa', '3': '3ª pessoa' };
const HEB_GEN = { m: 'Masculino', f: 'Feminino', b: 'Comum', c: 'Comum' };
const HEB_NUM = { s: 'Singular', p: 'Plural', d: 'Dual' };
const HEB_STATE = { a: 'Absoluto', c: 'Construto', d: 'Determinado' };

const HEB_PREFIX_GLOSS = {
  c: 'e',
  b: 'em',
  l: 'para',
  k: 'como',
  m: 'de',
  d: 'o/a',
  s: 'que'
};

function decodeHebrewSegment(seg) {
  if (!seg) return [];
  const tags = [];
  const type = seg[0];
  if (type === 'C') {
    tags.push('Conjunção');
  } else if (type === 'D') {
    tags.push('Advérbio');
  } else if (type === 'R') {
    tags.push('Preposição');
    if (seg[1] === 'd') tags.push('Artigo definido');
  } else if (type === 'T') {
    const sub = { a: 'Partícula de afirmação', d: 'Artigo definido', e: 'Exortação', i: 'Interrogativo', j: 'Interjeição', m: 'Demonstração', n: 'Negação', o: 'Marcador de objeto direto', r: 'Relativo' };
    tags.push(sub[seg[1]] || 'Partícula');
  } else if (type === 'N') {
    const sub = { c: 'Substantivo comum', g: 'Gentílico', p: 'Nome próprio' };
    tags.push(sub[seg[1]] || 'Substantivo');
    if (HEB_GEN[seg[2]]) tags.push(HEB_GEN[seg[2]]);
    if (HEB_NUM[seg[3]]) tags.push(HEB_NUM[seg[3]]);
    if (HEB_STATE[seg[4]]) tags.push(HEB_STATE[seg[4]]);
  } else if (type === 'A') {
    const sub = { a: 'Adjetivo', c: 'Numeral cardinal', g: 'Gentílico', o: 'Numeral ordinal' };
    tags.push(sub[seg[1]] || 'Adjetivo');
    if (HEB_GEN[seg[2]]) tags.push(HEB_GEN[seg[2]]);
    if (HEB_NUM[seg[3]]) tags.push(HEB_NUM[seg[3]]);
    if (HEB_STATE[seg[4]]) tags.push(HEB_STATE[seg[4]]);
  } else if (type === 'P') {
    const sub = { d: 'Pronome demonstrativo', f: 'Pronome indefinido', i: 'Pronome interrogativo', p: 'Pronome pessoal', r: 'Pronome relativo' };
    tags.push(sub[seg[1]] || 'Pronome');
    if (HEB_PERS[seg[2]]) tags.push(HEB_PERS[seg[2]]);
    if (HEB_GEN[seg[3]]) tags.push(HEB_GEN[seg[3]]);
    if (HEB_NUM[seg[4]]) tags.push(HEB_NUM[seg[4]]);
  } else if (type === 'S') {
    const sub = { d: 'He direcional', h: 'He paragógico', n: 'Nun paragógico', p: 'Sufixo pronominal' };
    tags.push(sub[seg[1]] || 'Sufixo');
    if (seg[1] === 'p') {
      if (HEB_PERS[seg[2]]) tags.push(HEB_PERS[seg[2]]);
      if (HEB_GEN[seg[3]]) tags.push(HEB_GEN[seg[3]]);
      if (HEB_NUM[seg[4]]) tags.push(HEB_NUM[seg[4]]);
    }
  } else if (type === 'V') {
    tags.push('Verbo');
    if (HEB_STEMS[seg[1]]) tags.push(HEB_STEMS[seg[1]]);
    const conj = seg[2];
    if (HEB_CONJ[conj]) tags.push(HEB_CONJ[conj]);
    if (conj === 'r' || conj === 's') {
      if (HEB_GEN[seg[3]]) tags.push(HEB_GEN[seg[3]]);
      if (HEB_NUM[seg[4]]) tags.push(HEB_NUM[seg[4]]);
      if (HEB_STATE[seg[5]]) tags.push(HEB_STATE[seg[5]]);
    } else if (conj === 'a' || conj === 'c') {
      // Sem pessoa/gênero/número
    } else {
      if (HEB_PERS[seg[3]]) tags.push(HEB_PERS[seg[3]]);
      if (HEB_GEN[seg[4]]) tags.push(HEB_GEN[seg[4]]);
      if (HEB_NUM[seg[5]]) tags.push(HEB_NUM[seg[5]]);
    }
  }
  return tags;
}

function decodeHebrewMorph(morph) {
  const raw = String(morph || '').trim();
  if (!raw) return { posLabel: '', tags: [], langLabel: 'Hebraico' };
  const langPrefix = raw[0] === 'A' ? 'Aramaico' : 'Hebraico';
  const body = raw.slice(1);
  const segs = body.split('/').filter(Boolean);
  const tags = [];
  for (const seg of segs) tags.push(...decodeHebrewSegment(seg));
  const mainSeg = segs.find(s => ['V', 'N', 'A', 'P', 'D'].includes(s[0])) || segs[0];
  const posLabel = decodeHebrewSegment(mainSeg)[0] || '';
  return { posLabel, tags, langLabel: langPrefix };
}

function extractHebrewStrongs(lemmaAttr) {
  const parts = String(lemmaAttr || '').split('/').map(p => p.trim()).filter(Boolean);
  const prefixes = [];
  let mainCode = '';
  for (const part of parts) {
    const numMatch = part.match(/^(\d+)/);
    if (numMatch) {
      if (!mainCode) mainCode = `H${numMatch[1]}`;
    } else if (/^[a-z]$/i.test(part)) {
      prefixes.push(part.toLowerCase());
    }
  }
  return { mainCode, prefixes, parts };
}

const HEB_TO_LATIN = {
  'א': 'ʾ', 'ב': 'b', 'ג': 'g', 'ד': 'd', 'ה': 'h', 'ו': 'w', 'ז': 'z', 'ח': 'ḥ', 'ט': 'ṭ',
  'י': 'y', 'כ': 'k', 'ך': 'k', 'ל': 'l', 'מ': 'm', 'ם': 'm', 'נ': 'n', 'ן': 'n', 'ס': 's',
  'ע': 'ʿ', 'פ': 'p', 'ף': 'p', 'צ': 'ṣ', 'ץ': 'ṣ', 'ק': 'q', 'ר': 'r', 'ש': 'š', 'ת': 't'
};

function simpleHebrewTranslit(word) {
  let out = '';
  for (const ch of stripHebrewCantillation(word)) {
    if (HEB_TO_LATIN[ch]) out += HEB_TO_LATIN[ch];
    else if (ch === '\u05B0') out += 'e';
    else if (ch === '\u05B1' || ch === '\u05B6') out += 'e';
    else if (ch === '\u05B2' || ch === '\u05B7' || ch === '\u05B8') out += 'a';
    else if (ch === '\u05B3' || ch === '\u05B9' || ch === '\u05BA') out += 'o';
    else if (ch === '\u05B4') out += 'i';
    else if (ch === '\u05B5') out += 'ē';
    else if (ch === '\u05BB') out += 'u';
  }
  return out;
}

// ── Decodificação morfológica: Grego (MorphGNT SBLGNT) ─────────────────────
const GRK_POS = {
  'A-': 'Adjetivo', 'C-': 'Conjunção', 'D-': 'Advérbio', 'I-': 'Interjeição',
  'N-': 'Substantivo', 'P-': 'Preposição', 'RA': 'Artigo definido', 'RD': 'Pronome demonstrativo',
  'RI': 'Pronome interrogativo / indefinido', 'RP': 'Pronome pessoal', 'RR': 'Pronome relativo',
  'V-': 'Verbo', 'X-': 'Partícula'
};
const GRK_PERS = { '1': '1ª pessoa', '2': '2ª pessoa', '3': '3ª pessoa' };
const GRK_TENSE = { P: 'Presente', I: 'Imperfeito', F: 'Futuro', A: 'Aoristo', X: 'Perfeito', Y: 'Mais-que-perfeito' };
const GRK_VOICE = { A: 'Ativa', M: 'Média', P: 'Passiva' };
const GRK_MOOD = { I: 'Indicativo', D: 'Imperativo', S: 'Subjuntivo', O: 'Optativo', N: 'Infinitivo', P: 'Particípio' };
const GRK_CASE = { N: 'Nominativo', G: 'Genitivo', D: 'Dativo', A: 'Acusativo', V: 'Vocativo' };
const GRK_NUM = { S: 'Singular', P: 'Plural' };
const GRK_GEN = { M: 'Masculino', F: 'Feminino', N: 'Neutro' };
const GRK_DEG = { C: 'Comparativo', S: 'Superlativo' };

function decodeGreekMorph(pos, parse) {
  const tags = [];
  const posLabel = GRK_POS[pos] || pos || '';
  if (posLabel) tags.push(posLabel);
  const p = String(parse || '').padEnd(8, '-');
  if (GRK_PERS[p[0]]) tags.push(GRK_PERS[p[0]]);
  if (GRK_TENSE[p[1]]) tags.push(GRK_TENSE[p[1]]);
  if (GRK_VOICE[p[2]]) tags.push(GRK_VOICE[p[2]]);
  if (GRK_MOOD[p[3]]) tags.push(GRK_MOOD[p[3]]);
  if (GRK_CASE[p[4]]) tags.push(GRK_CASE[p[4]]);
  if (GRK_NUM[p[5]]) tags.push(GRK_NUM[p[5]]);
  if (GRK_GEN[p[6]]) tags.push(GRK_GEN[p[6]]);
  if (GRK_DEG[p[7]]) tags.push(GRK_DEG[p[7]]);
  return { posLabel, tags, langLabel: 'Grego Koiné' };
}

const GRK_TO_LATIN = {
  α: 'a', β: 'b', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'ē', θ: 'th', ι: 'i', κ: 'k', λ: 'l',
  μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'ph',
  χ: 'ch', ψ: 'ps', ω: 'ō'
};

function simpleGreekTranslit(word) {
  const nfd = String(word || '').toLowerCase().normalize('NFD');
  let out = '';
  let rough = false;
  for (let i = 0; i < nfd.length; i++) {
    const ch = nfd[i];
    if (ch === '\u0314') { rough = true; continue; }
    if (/[\u0300-\u036f]/.test(ch)) continue;
    if (GRK_TO_LATIN[ch]) out += GRK_TO_LATIN[ch];
  }
  return (rough ? 'h' : '') + out;
}

// ── Carregamento e parse dos livros ────────────────────────────────────────
async function loadHebrewBook(book0) {
  const file = OSHB_FILES[book0];
  if (!file) throw new Error('Livro não encontrado na base hebraica.');
  const [xmlText, lex] = await Promise.all([
    fetch(`${OSHB_BASE}${file}`).then(res => {
      if (!res.ok) throw new Error(`Não foi possível baixar o texto hebraico (${res.status}).`);
      return res.text();
    }),
    loadPtLexicon().catch(() => null)
  ]);
  const lexicon = lex?.dict || {};
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Erro ao interpretar o texto hebraico.');
  const chapters = new Map();
  doc.querySelectorAll('verse[osisID]').forEach(verseEl => {
    const osisID = verseEl.getAttribute('osisID') || '';
    const parts = osisID.split('.');
    if (parts.length < 3) return;
    const ch = Number(parts[1]);
    const vs = Number(parts[2]);
    if (!Number.isFinite(ch) || !Number.isFinite(vs)) return;
    const words = [];
    verseEl.querySelectorAll('w').forEach(wEl => {
      const rawText = wEl.textContent || '';
      const displayText = stripHebrewCantillation(rawText);
      if (!displayText) return;
      const lemmaAttr = wEl.getAttribute('lemma') || '';
      const morphAttr = wEl.getAttribute('morph') || '';
      const { mainCode, prefixes } = extractHebrewStrongs(lemmaAttr);
      const entry = mainCode ? lexicon[mainCode] : null;
      const morph = decodeHebrewMorph(morphAttr);
      const prefixNotes = prefixes.map(p => HEB_PREFIX_GLOSS[p]).filter(Boolean);
      const baseGloss = extractPtGloss(mainCode, entry);
      const gloss = baseGloss || (prefixNotes.length ? prefixNotes.join(' ') : '');
      const xlit = String(entry?.x || '').trim() || simpleHebrewTranslit(displayText);
      words.push({
        text: displayText,
        raw: rawText,
        lemma: String(entry?.l || '').trim(),
        translit: xlit,
        gloss,
        strongs: mainCode,
        posLabel: morph.posLabel,
        langLabel: morph.langLabel,
        morphTags: morph.tags,
        morphText: morph.tags.join(' · '),
        morphCode: morphAttr,
        prefixes: prefixNotes,
        definition: cleanDefinition(entry)
      });
    });
    if (!chapters.has(ch)) chapters.set(ch, new Map());
    chapters.get(ch).set(vs, words);
  });
  return {
    language: 'he',
    dir: 'rtl',
    langLabel: 'Hebraico / Aramaico',
    sourceName: 'Open Scriptures Hebrew Bible (WLC)',
    sourceUrl: 'https://github.com/openscriptures/morphhb',
    license: 'CC BY 4.0',
    chapters
  };
}

async function loadGreekBook(book0) {
  const file = GNT_FILES[book0 - 39];
  if (!file) throw new Error('Livro não encontrado na base grega.');
  const [txt, lex] = await Promise.all([
    fetch(`${GNT_BASE}${file}`).then(res => {
      if (!res.ok) throw new Error(`Não foi possível baixar o texto grego (${res.status}).`);
      return res.text();
    }),
    loadPtLexicon().catch(() => null)
  ]);
  const chapters = new Map();
  const lines = txt.split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim()) continue;
    const cols = line.trim().split(/\s+/);
    if (cols.length < 7) continue;
    const [bcv, pos, parse, surface, cleanWord, , lemma] = cols;
    const ch = Number(bcv.slice(2, 4));
    const vs = Number(bcv.slice(4, 6));
    if (!Number.isFinite(ch) || !Number.isFinite(vs)) continue;
    let strongs = '';
    let entry = null;
    if (lex) {
      const cleanLemma = String(lemma || '').replace(/\([^)]*\)/g, '').trim();
      const exactKey = cleanLemma.toLowerCase().normalize('NFC');
      strongs = lex.greekIndex.exact.get(exactKey) || lex.greekIndex.norm.get(normalizeGreekLemma(cleanLemma)) || '';
      entry = strongs ? lex.dict[strongs] : null;
    }
    const morph = decodeGreekMorph(pos, parse);
    const displayText = cleanWord || surface;
    const translit = String(entry?.x || '').trim() || simpleGreekTranslit(displayText);
    const gloss = extractPtGloss(strongs, entry);
    const words = (() => {
      if (!chapters.has(ch)) chapters.set(ch, new Map());
      const map = chapters.get(ch);
      if (!map.has(vs)) map.set(vs, []);
      return map.get(vs);
    })();
    words.push({
      text: displayText,
      raw: surface,
      lemma: String(lemma || entry?.l || '').trim(),
      translit,
      gloss,
      strongs,
      posLabel: morph.posLabel,
      langLabel: morph.langLabel,
      morphTags: morph.tags,
      morphText: morph.tags.join(' · '),
      morphCode: `${pos} ${parse}`,
      prefixes: [],
      definition: cleanDefinition(entry)
    });
  }
  return {
    language: 'el',
    dir: 'ltr',
    langLabel: 'Grego Koiné',
    sourceName: 'MorphGNT (SBLGNT)',
    sourceUrl: 'https://github.com/morphgnt/sblgnt',
    license: 'CC BY-SA (morfologia e lemas)',
    chapters
  };
}

export async function loadOriginalBook(book0) {
  if (book0 < 0 || book0 > 65) throw new Error('Índice de livro inválido.');
  if (bookCache.has(book0)) return bookCache.get(book0);
  if (!bookPromises.has(book0)) {
    const promise = (book0 < 39 ? loadHebrewBook(book0) : loadGreekBook(book0))
      .then(data => {
        bookCache.set(book0, data);
        return data;
      })
      .finally(() => {
        bookPromises.delete(book0);
      });
    bookPromises.set(book0, promise);
  }
  return bookPromises.get(book0);
}

export async function getOriginalVerseWords(book0, chapter, verse) {
  const book = await loadOriginalBook(book0);
  const words = book.chapters.get(Number(chapter))?.get(Number(verse)) || [];
  return {
    language: book.language,
    dir: book.dir,
    langLabel: book.langLabel,
    sourceName: book.sourceName,
    sourceUrl: book.sourceUrl,
    license: book.license,
    words
  };
}

export async function getOriginalChapter(book0, chapter) {
  const book = await loadOriginalBook(book0);
  const verseMap = book.chapters.get(Number(chapter));
  if (!verseMap || !verseMap.size) {
    throw Object.assign(new Error('A passagem não existe no texto original.'), { status: 404 });
  }
  const verses = [...verseMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([number, words]) => ({
      number: Number(number),
      text: words.map(w => w.text).filter(Boolean).join(' ')
    }))
    .filter(v => v.text);
  return {
    language: book.language,
    dir: book.dir,
    langLabel: book.langLabel,
    sourceName: book.sourceName,
    sourceUrl: book.sourceUrl,
    license: book.license,
    verses
  };
}

// ── Concordância Strong (todas as ocorrências nos 66 livros) ───────────────
const STRONGS_KJV_URL = 'https://raw.githubusercontent.com/voltemosapalavra1-bit/B-blia_Strong/main/data/kjv.json';
const KJV_BOOKS = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy',
  'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
  '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
  'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
  'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations',
  'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk',
  'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
  'Matthew', 'Mark', 'Luke', 'John', 'Acts',
  'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians',
  'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy',
  '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James',
  '1 Peter', '2 Peter', '1 John', '2 John', '3 John',
  'Jude', 'Revelation'
];
const STRONGS_TAG_RE = /\{([HG]0*(\d+))\}/g;

let concordanceIndex = null;
let concordancePromise = null;

export function normalizeStrongsCode(code) {
  const m = String(code || '').trim().toUpperCase().match(/^([HG])0*(\d+)$/);
  return m ? `${m[1]}${Number(m[2])}` : '';
}

function buildConcordanceIndex(kjvData) {
  const index = new Map(); // strongsCode -> { refs: number[], rawCount: number }
  const bookKeyLookup = new Map(Object.keys(kjvData || {}).map(k => [k.toLowerCase(), k]));

  for (let book0 = 0; book0 < KJV_BOOKS.length; book0++) {
    const canonical = KJV_BOOKS[book0];
    const key = kjvData[canonical] ? canonical : bookKeyLookup.get(canonical.toLowerCase());
    const bookObj = key ? kjvData[key] : null;
    if (!bookObj || typeof bookObj !== 'object') continue;

    for (const [chKey, verses] of Object.entries(bookObj)) {
      const ch = Number(chKey);
      if (!Number.isFinite(ch) || ch < 1 || !Array.isArray(verses)) continue;
      for (const item of verses) {
        const v = Number(item?.v);
        const t = item?.t;
        if (!Number.isFinite(v) || v < 1 || typeof t !== 'string') continue;
        const packed = (book0 << 16) | (ch << 8) | v;
        STRONGS_TAG_RE.lastIndex = 0;
        let match;
        while ((match = STRONGS_TAG_RE.exec(t)) !== null) {
          const code = `${match[1][0]}${Number(match[2])}`;
          let bucket = index.get(code);
          if (!bucket) {
            bucket = { refs: [], rawCount: 0, lastPacked: -1 };
            index.set(code, bucket);
          }
          bucket.rawCount++;
          if (bucket.lastPacked !== packed) {
            bucket.refs.push(packed);
            bucket.lastPacked = packed;
          }
        }
      }
    }
  }
  return index;
}

export function loadStrongsConcordance() {
  if (concordanceIndex) return Promise.resolve(concordanceIndex);
  if (!concordancePromise) {
    concordancePromise = fetch(STRONGS_KJV_URL)
      .then(res => {
        if (!res.ok) throw new Error(`Não foi possível carregar o índice Strong (${res.status}).`);
        return res.json();
      })
      .then(data => {
        concordanceIndex = buildConcordanceIndex(data);
        return concordanceIndex;
      })
      .catch(err => {
        concordancePromise = null;
        throw err;
      });
  }
  return concordancePromise;
}

export async function getStrongsOccurrences(strongsCode) {
  const code = normalizeStrongsCode(strongsCode);
  if (!code) return { code: '', totalOccurrences: 0, totalVerses: 0, books: [], verses: [] };
  const idx = await loadStrongsConcordance();
  const bucket = idx.get(code);
  if (!bucket || !bucket.refs.length) {
    return { code, totalOccurrences: 0, totalVerses: 0, books: [], verses: [] };
  }
  const bookMap = new Map();
  const verses = new Array(bucket.refs.length);
  for (let i = 0; i < bucket.refs.length; i++) {
    const packed = bucket.refs[i];
    const book0 = (packed >> 16) & 0xff;
    const chapter = (packed >> 8) & 0xff;
    const verse = packed & 0xff;
    verses[i] = { book0, chapter, verse };
    bookMap.set(book0, (bookMap.get(book0) || 0) + 1);
  }
  const books = [...bookMap.entries()]
    .map(([book0, count]) => ({ book0, count }))
    .sort((a, b) => a.book0 - b.book0);
  return {
    code,
    totalOccurrences: bucket.rawCount,
    totalVerses: verses.length,
    books,
    verses
  };
}

