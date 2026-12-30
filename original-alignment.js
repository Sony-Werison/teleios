/**
 * Pares entre uma tradução em português e o texto original.
 *
 * Os pesos vêm de `assets/original-alignment/*.json`, uma tabela estatística com a frequência em
 * que cada palavra portuguesa traduz cada lema hebraico ou grego, aprendida pela comparação de
 * traduções completas da Bíblia (ver scripts/alignment). A tabela não contém texto bíblico e vale
 * para qualquer versão, inclusive as importadas.
 *
 * Aqui, um modelo oculto de Markov percorre o versículo nos dois sentidos (português → original e
 * original → português) e os pares são escolhidos onde os dois concordam.
 */

// ── Português ─────────────────────────────────────────────────────────────
const CLITICS = new Set(['se', 'me', 'te', 'nos', 'vos', 'lhe', 'lhes', 'o', 'a', 'os', 'as', 'lo', 'la', 'los', 'las', 'no', 'na']);
const KEEP_ACCENT = new Set(['está', 'estão', 'estás', 'pôde']);

const stripMarks = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Forma de comparação: sem acentos, salvo nas curtas em que o acento muda a palavra (e/é, a/à). */
export function normalizePortuguese(raw) {
  const lower = String(raw || '').normalize('NFC').toLowerCase();
  return lower.length <= 3 || KEEP_ACCENT.has(lower) ? lower : stripMarks(lower);
}

/**
 * Palavras do versículo. O índice de cada uma identifica os ajustes manuais já salvos, por isso a
 * divisão não pode mudar. `forms` separa os pronomes ligados por hífen ("disse-lhe" → disse, lhe).
 */
export function tokenizePortuguese(text) {
  const tokens = [];
  for (const [surface] of String(text || '').matchAll(/[^\s—–]+/g)) {
    const parts = surface.split('-').map(part => part.match(/[\p{L}\p{M}]+/gu)?.join('') || '').filter(Boolean);
    if (!parts.length) continue;
    let head = parts[0];
    const clitics = [];
    parts.slice(1).forEach(part => {
      const norm = normalizePortuguese(part);
      if (CLITICS.has(norm)) clitics.push(norm);
      else if (!clitics.length) head += part;
    });
    tokens.push({ surface, forms: [normalizePortuguese(head), ...clitics], isCap: /^\p{Lu}/u.test(parts[0]) });
  }
  return tokens;
}

// ── Original ──────────────────────────────────────────────────────────────
const isGreekNominal = pos => /^(?:N-|A-|RP|RD|RR|RI)$/.test(pos);

/**
 * Unidades de sentido de uma palavra original. A principal é o lema; as demais são o que o
 * português costuma escrever à parte: prefixos e sufixos hebraicos, casos gregos ("de", "a") e a
 * pessoa do verbo ("eu", "nós").
 */
export function originalUnits(word) {
  const morph = String(word?.morphCode || '');
  if (word?.langLabel === 'Grego Koiné') {
    const [pos, parse = ''] = morph.split(' ');
    const lemma = String(word.lemma || word.text || '').replace(/\([^)]*\)/g, '').normalize('NFC');
    const caseCode = parse[4] && parse[4] !== '-' ? parse[4] : '';
    if (pos === 'RA') return [`${lemma}|${caseCode}`];
    const units = [lemma];
    if ((isGreekNominal(pos) || (pos === 'V-' && parse[3] === 'P')) && (caseCode === 'G' || caseCode === 'D')) units.push(`*${caseCode}`);
    if (pos === 'V-' && /[123]/.test(parse[0])) units.push(`*${parse[0]}${parse[5]}`);
    return units;
  }
  const units = [];
  const segments = morph.slice(1).split('/');
  const lemmaParts = word?.lemmaParts || [];
  const code = String(word?.strongs || '');
  units.push(code || `=${lemmaParts.join('/') || word?.text || ''}`);
  lemmaParts.forEach(part => { if (/^[a-z]$/.test(part)) units.push(`+${part}`); });
  for (const segment of segments) {
    if (segment === 'Rd') units.push('+d');
    const suffix = segment.match(/^Sp([123])([mfcb]?)([spd])/);
    if (suffix) units.push(`+S${suffix[1]}${suffix[1] === '3' ? suffix[2] : ''}${suffix[3]}`);
    const verb = segment.match(/^V.[pqiwhjv]([123])[mfcb]([sp])/);
    if (verb) units.push(`*${verb[1]}${verb[2].toUpperCase()}`);
    if (/^(?:N..{2}c|A..{2}c|V.[rs]..c)$/.test(segment)) units.push('*c');
  }
  return units;
}

// ── Tabela de pesos ───────────────────────────────────────────────────────
const JUMP_MAX = 8;
const NO_PAIR = 0.12;
const FLOOR = 1e-7;
const decodeCount = value => 2 ** (value / 4) - 1;

const STEM_WEIGHT = 0.25;
// Começo da palavra, comum às flexões: liga uma forma rara ("apanhasse") às que a tabela conhece.
const stemOf = form => (form.length < 5 ? '' : stripMarks(form).slice(0, form.length < 8 ? 4 : 5));

/** Prepara a tabela publicada em `assets/original-alignment` para consulta. */
export function createAlignmentTable(data) {
  const forms = data.forms.split(' ');
  const formIndex = new Map(forms.map((form, index) => [form, index]));
  const formNull = data.formNull.map(decodeCount);
  const formTotal = Float64Array.from(formNull);
  const units = new Map();
  for (const [unit, [nullCount, packed]] of Object.entries(data.units)) {
    const pairs = new Map();
    let total = decodeCount(nullCount);
    let index = 0;
    const numbers = packed ? packed.split(' ') : [];
    for (let i = 0; i < numbers.length; i += 2) {
      index += parseInt(numbers[i], 36);
      const count = decodeCount(parseInt(numbers[i + 1], 36));
      pairs.set(index, count);
      total += count;
      formTotal[index] += count;
    }
    const stems = new Map();
    for (const [form, count] of pairs) {
      const stem = stemOf(forms[form]);
      if (stem) stems.set(stem, (stems.get(stem) || 0) + count);
    }
    units.set(unit, { pairs, stems, total, none: decodeCount(nullCount) });
  }
  const allFormNull = formNull.reduce((sum, n) => sum + n, 1);
  const allUnitNull = [...units.values()].reduce((sum, u) => sum + u.none, 1);
  const stemTotal = new Map();
  forms.forEach((form, i) => { const stem = stemOf(form); if (stem) stemTotal.set(stem, (stemTotal.get(stem) || 0) + formTotal[i]); });
  return { formIndex, stemTotal, formNull, formTotal, units, allFormNull, allUnitNull, jumps: data.jumps };
}

const tables = new Map();

/** Carrega a tabela uma vez por idioma: 'hebrew' ou 'greek'. */
export function loadAlignmentTable(language) {
  if (!tables.has(language)) {
    const loading = fetch(`./assets/original-alignment/${language}.json`).then(response => {
      if (!response.ok) throw new Error('Não foi possível carregar a tabela de pares.');
      return response.json();
    }).then(createAlignmentTable);
    loading.catch(() => tables.delete(language));
    tables.set(language, loading);
  }
  return tables.get(language);
}

const latinKey = text => stripMarks(String(text || '').toLowerCase())
  .replace(/ph/g, 'f').replace(/th/g, 't').replace(/ch|k|q/g, 'c').replace(/[yj]/g, 'i').replace(/w/g, 'v').replace(/h/g, '').replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');

// Nome próprio que a tabela não conhece: compara a grafia com a transliteração.
function nameSimilarity(form, word) {
  const a = latinKey(form);
  const b = latinKey(word.translit);
  if (a.length < 3 || b.length < 3) return 0;
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  return same >= 3 ? same / Math.max(a.length, b.length) : 0;
}

// Probabilidade de cada palavra gerada (M) vir de cada geradora (N), pelo modelo de Markov.
function posterior(M, N, emit, none, positions, jump) {
  const move = new Float64Array(N * N);
  for (let i = 0; i < N; i++) {
    let sum = 0;
    for (let k = 0; k < N; k++) {
      const step = Math.max(-JUMP_MAX, Math.min(JUMP_MAX, positions[k] - positions[i])) + JUMP_MAX;
      sum += move[i * N + k] = jump[step];
    }
    for (let k = 0; k < N; k++) move[i * N + k] *= (1 - NO_PAIR) / sum;
  }
  const ahead = new Float64Array(M * N);
  const aheadNone = new Float64Array(M * N);
  const back = new Float64Array(M * N).fill(1);
  for (let j = 0; j < M; j++) {
    let sum = 0;
    for (let k = 0; k < N; k++) {
      let into = j ? 0 : (1 - NO_PAIR) / N;
      if (j) for (let i = 0; i < N; i++) into += (ahead[(j - 1) * N + i] + aheadNone[(j - 1) * N + i]) * move[i * N + k];
      const stay = j ? (ahead[(j - 1) * N + k] + aheadNone[(j - 1) * N + k]) * NO_PAIR : NO_PAIR / N;
      ahead[j * N + k] = into * emit[j * N + k];
      aheadNone[j * N + k] = stay * none[j];
      sum += ahead[j * N + k] + aheadNone[j * N + k];
    }
    for (let k = 0; k < N; k++) { ahead[j * N + k] /= sum; aheadNone[j * N + k] /= sum; }
  }
  for (let j = M - 2; j >= 0; j--) {
    let sum = 0;
    for (let i = 0; i < N; i++) {
      let value = NO_PAIR * none[j + 1] * back[(j + 1) * N + i];
      for (let k = 0; k < N; k++) value += move[i * N + k] * emit[(j + 1) * N + k] * back[(j + 1) * N + k];
      sum += back[j * N + i] = value;
    }
    for (let i = 0; i < N; i++) back[j * N + i] *= N / sum;
  }
  const out = new Float64Array(M * N);
  for (let j = 0; j < M; j++) {
    let sum = 0;
    for (let i = 0; i < N; i++) sum += (ahead[j * N + i] + aheadNone[j * N + i]) * back[j * N + i];
    for (let i = 0; i < N; i++) out[j * N + i] = ahead[j * N + i] * back[j * N + i] / sum;
  }
  return out;
}

/**
 * Força do vínculo entre cada palavra em português e cada palavra original.
 * Devolve { agree, forward, main, lexical }, matrizes [português × original]:
 * `agree` é onde os dois sentidos concordam; `main` considera só o lema, sem prefixos e flexões;
 * `lexical` é a frequência da palavra como tradução do lema, sem olhar a posição.
 */
export function scoreAlignment(table, tokens, words) {
  const target = tokens.flatMap((token, pos) => token.forms.map(form => ({ form, pos, index: table.formIndex.get(form), stem: stemOf(form), isCap: token.isCap })));
  const source = words.flatMap((word, pos) => word.isKetiv || word.isAbsent ? [] : originalUnits(word).map((unit, order) => ({ word, pos, order, entry: table.units.get(unit) })));
  const size = tokens.length * words.length;
  const result = { lexical: new Float64Array(size), agree: new Float64Array(size), forward: new Float64Array(size), main: new Float64Array(size) };
  const M = target.length;
  const N = source.length;
  if (!M || !N) return result;
  const emitForm = new Float64Array(M * N);
  const emitUnit = new Float64Array(N * M);
  for (let j = 0; j < M; j++) {
    const { index, form, stem, isCap } = target[j];
    const stemTotal = table.stemTotal.get(stem) || 0;
    for (let i = 0; i < N; i++) {
      const { entry, order, word } = source[i];
      const count = index === undefined ? 0 : entry?.pairs.get(index) || 0;
      let forward = count / ((entry?.total || 0) + 1);
      let reverse = index === undefined ? 0 : count / (table.formTotal[index] + 1);
      const related = stem ? entry?.stems.get(stem) || 0 : 0;
      if (related) {
        forward = Math.max(forward, STEM_WEIGHT * related / (entry.total + 1));
        reverse = Math.max(reverse, STEM_WEIGHT * related / (stemTotal + 1));
      }
      if (!count && !related && !order && isCap && (index === undefined || !entry)) {
        const alike = nameSimilarity(form, word);
        if (alike >= 0.5) forward = reverse = alike / 4;
      }
      if (!order) {
        const cell = target[j].pos * words.length + source[i].pos;
        result.lexical[cell] = Math.max(result.lexical[cell], forward);
      }
      emitForm[j * N + i] = forward + FLOOR;
      emitUnit[i * M + j] = reverse + FLOOR;
    }
  }
  const noneForm = target.map(({ index }) => (index === undefined ? 0.5 : table.formNull[index] + 0.01) / table.allFormNull);
  const noneUnit = source.map(({ entry }) => ((entry ? entry.none : 0.5) + 0.01) / table.allUnitNull);
  const fromSource = posterior(M, N, emitForm, noneForm, source.map(s => s.pos), table.jumps[0]);
  const fromTarget = posterior(N, M, emitUnit, noneUnit, target.map(t => t.pos), table.jumps[1]);
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < N; i++) {
      const cell = target[j].pos * words.length + source[i].pos;
      const f = fromSource[j * N + i];
      const r = fromTarget[i * M + j];
      result.agree[cell] = Math.max(result.agree[cell], Math.sqrt(f * r));
      result.forward[cell] = Math.max(result.forward[cell], f);
      if (!source[i].order) result.main[cell] = Math.max(result.main[cell], Math.sqrt(f * r), r);
    }
  }
  return result;
}

// ── Escolha dos pares ─────────────────────────────────────────────────────
const AGREE_MIN = 0.22;
const FORWARD_MIN = 0.5;
const REVERSE_MIN = 0.35;
const LONE_MIN = 0.08;
const LEXICAL_MIN = 0.004;
const SHARED_LEXICAL_MIN = 0.02;
const DETERMINERS = new Set(['o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas']);
const FUNCTION_WORDS = new Set([...DETERMINERS, ...CLITICS, ...('e à às ao aos de do da dos das em no na nos nas num numa por pelo pela pelos pelas para com sem sob sobre '
  + 'até entre desde que se mas nem ou pois porque como quando seu sua seus suas meu minha meus minhas teu tua teus tuas nosso nossa nossos nossas '
  + 'vosso vossa vossos vossas ele ela eles elas eu tu nós vós dele dela deles delas este esta estes estas esse essa esses essas isso isto aquele aquela '
  + 'aqueles aquelas aquilo daquele daquela daqueles daquelas neste nesta nesse nessa naquele naquela deste desta desse dessa nele nela neles nelas mim ti '
  + 'si quem qual quais cujo cuja cujos cujas ó também não').split(' ')]);

// Poucas traduções trazem o título do salmo no versículo 1; nas outras, ele fica fora dos pares.
const TITLE_START = /^\s*(?:ao? (?:regente|mestre|diretor|músico)|(?:para|do) o? ?(?:regente|mestre|diretor|músico)|salmo\b|cântico\b|canção\b|poema\b|oração de\b|hino\b|mas[qk]uil|mi[ck]t[ãa]o|de davi\b|de asafe\b|instrução)/i;

const isFunctionToken = token => token.forms.length === 1 && FUNCTION_WORDS.has(token.forms[0]);
const isContentWord = word => /^(?:Substantivo|Adjetivo|Nome próprio|Gentílico|Numeral|Verbo)/.test(word?.posLabel || '');
const isGreekArticle = word => String(word?.morphCode || '').startsWith('RA ');
const isObjectMarker = word => word?.strongs === 'H853' && !word.hasPronSuffix;
/** Palavras que só acompanham outra e não têm tradução própria: artigo grego e את. */
export const isCompanionWord = word => isGreekArticle(word) || isObjectMarker(word);

// Palavra que o artigo grego (mesmo caso, número e gênero) ou o את acompanha.
function companionHead(words, index) {
  const word = words[index];
  if (isObjectMarker(word)) return index + 1 < words.length ? index + 1 : -1;
  const agreement = morph => String(morph || '').split(' ')[1]?.slice(4, 7);
  for (let i = index + 1; i < Math.min(words.length, index + 8); i++) {
    if (!isGreekArticle(words[i]) && /^(?:N-|A-|V-|RD|RP|RI)/.test(words[i].morphCode) && agreement(words[i].morphCode) === agreement(word.morphCode)) return i;
  }
  return -1;
}

/**
 * Liga as palavras de um versículo em português às do original.
 * `overrides` traz os ajustes manuais: { índice em português: índice original, ou -1 para nenhum }.
 *
 * Cada coluna devolvida tem `origIdxs`, com a palavra principal primeiro: o português muitas vezes
 * junta em uma palavra o que o original separa ("no" = ἐν + τῷ, "disse-lhe" = εἶπεν + αὐτῷ).
 */
export function alignVerse(table, text, allWords, overrides = {}) {
  const words = TITLE_START.test(text) ? allWords : allWords.map(word => (word.isTitle ? { ...word, isAbsent: true } : word));
  const tokens = tokenizePortuguese(text);
  const M = tokens.length;
  const N = words.length;
  const links = tokens.map(() => new Map());
  const fixed = new Set();
  for (const [key, value] of Object.entries(overrides || {})) {
    const p = Number(key);
    const o = Number(value);
    if (!Number.isInteger(p) || p < 0 || p >= M || !Number.isInteger(o) || o < -1 || o >= N) continue;
    fixed.add(p);
    if (o >= 0) links[p].set(o, 9);
  }
  const { agree, forward, main, lexical } = scoreAlignment(table, tokens, words);
  const linked = new Set([...links.flatMap(map => [...map.keys()])]);
  const link = (p, o, score) => { links[p].set(o, Math.max(score, links[p].get(o) || 0)); linked.add(o); };

  const functional = tokens.map(isFunctionToken);
  const content = words.map(isContentWord);
  const usable = words.map(word => !word.isKetiv && !word.isAbsent);
  // Artigos e preposições acompanham um substantivo ou verbo, mas não bastam para traduzi-lo.
  const companions = [];

  // 1) Cada palavra em português procura sua origem.
  for (let p = 0; p < M; p++) {
    if (fixed.has(p)) continue;
    let best = -1;
    let bestScore = 0;
    for (let o = 0; o < N; o++) {
      const score = agree[p * N + o] + forward[p * N + o] / 10;
      if (usable[o] && score > bestScore) { best = o; bestScore = score; }
    }
    const cell = p * N + best;
    if (best < 0 || (agree[cell] < AGREE_MIN && forward[cell] < FORWARD_MIN)) continue;
    if (functional[p] && content[best]) companions.push([p, best, agree[cell]]);
    else if (lexical[cell] >= LEXICAL_MIN) link(p, best, agree[cell] + main[cell]);
  }
  // 2) Cada palavra original solta procura quem a traduz: primeiro entre as que também estão soltas...
  const search = (shared, accept) => {
    const pending = [];
    for (let o = 0; o < N; o++) {
      if (!usable[o] || linked.has(o)) continue;
      for (let p = 0; p < M; p++) {
        const cell = p * N + o;
        if (fixed.has(p) || (functional[p] && content[o]) || lexical[cell] < LEXICAL_MIN || (!shared && links[p].size)) continue;
        if (accept(cell)) pending.push([main[cell] + Math.min(0.5, 4 * lexical[cell]), p, o]);
      }
    }
    pending.sort((a, b) => b[0] - a[0]);
    for (const [, p, o] of pending) if (!linked.has(o) && (shared || !links[p].size)) link(p, o, main[p * N + o]);
  };
  search(false, cell => main[cell] >= LONE_MIN || lexical[cell] >= SHARED_LEXICAL_MIN);
  // 3) Sobras no mesmo intervalo: entre dois pares vizinhos, o que ficou solto dos dois lados se
  //    corresponde, ainda que a tradução seja incomum ("Registro" = Βίβλος).
  const placeOf = o => {
    let place = -1;
    links.forEach((map, p) => { if (map.has(o) && (place < 0 || map.get(o) > links[place].get(o))) place = p; });
    return place;
  };
  const strays = tokens.map((_, p) => p).filter(p => !fixed.has(p) && !functional[p] && !links[p].size);
  for (let o = 0; o < N && strays.length; o++) {
    if (!usable[o] || !content[o] || linked.has(o)) continue;
    let before = o - 1;
    let after = o + 1;
    while (before >= 0 && !(content[before] && linked.has(before))) before--;
    while (after < N && !(content[after] && linked.has(after))) after++;
    const left = before >= 0 ? placeOf(before) : -1;
    const right = after < N ? placeOf(after) : M;
    const anchors = [left, right].filter(p => p >= 0 && p < M);
    const nearby = strays.filter(p => !links[p].size && (left < right ? p > left && p < right : anchors.some(anchor => Math.abs(anchor - p) <= 2)));
    if (nearby.length) {
      const pick = nearby.reduce((a, b) => (main[b * N + o] + forward[b * N + o] > main[a * N + o] + forward[a * N + o] ? b : a));
      link(pick, o, 0.05);
    }
  }
  // 4) ...e, com mais exigência, entre as que já têm outro par ("disse-lhe" = εἶπεν + αὐτῷ).
  search(true, cell => main[cell] >= REVERSE_MIN && lexical[cell] >= SHARED_LEXICAL_MIN);
  for (const [p, o, score] of companions) if (linked.has(o) && !links[p].size) links[p].set(o, Math.min(score, 0.04));

  // Um artigo só vale como par ao lado do que ele acompanha ("o mundo" = τὸν κόσμον).
  for (let o = 0; o < N; o++) {
    if (!isCompanionWord(words[o]) || !linked.has(o)) continue;
    const head = companionHead(words, o);
    const place = head >= 0 && linked.has(head) ? placeOf(head) : -1;
    if (place < 0) continue;
    links.forEach((map, p) => { if (!fixed.has(p) && functional[p] && (p > place || p < place - 3)) map.delete(o); });
    if (!links.some(map => map.has(o))) linked.delete(o);
  }
  // 5) Artigos e marcadores sem tradução própria seguem a palavra que acompanham.
  for (let o = N - 1; o >= 0; o--) {
    if (linked.has(o)) continue;
    const head = words[o].isKetiv ? o + 1 : isCompanionWord(words[o]) ? companionHead(words, o) : -1;
    if (head < 0 || !linked.has(head)) continue;
    let best = -1;
    for (let p = 0; p < M; p++) if (!fixed.has(p) && links[p].has(head) && (best < 0 || links[p].get(head) > links[best].get(head))) best = p;
    if (best >= 0) link(best, o, 0.01);
  }
  // 6) Artigo em português sem equivalente no original acompanha a palavra seguinte.
  for (let p = M - 2; p >= 0; p--) {
    if (fixed.has(p) || links[p].size || !DETERMINERS.has(tokens[p].forms[0]) || !links[p + 1].size) continue;
    const [o, score] = [...links[p + 1]].sort((a, b) => b[1] - a[1])[0];
    if (/^(?:Substantivo|Adjetivo|Nome|Gent|Numeral)/.test(words[o].posLabel || '')) links[p].set(o, Math.min(score, 0.02));
  }

  // A coluna principal de cada palavra original é a de vínculo mais forte; as outras a acompanham.
  const headOf = new Map();
  links.forEach((map, p) => {
    for (const [o, score] of map) if (!headOf.has(o) || score > headOf.get(o).score) headOf.set(o, { p, score });
  });
  const cols = tokens.map((token, p) => {
    const origIdxs = [...links[p]].sort((a, b) => b[1] - a[1]).map(([o]) => o);
    const owned = origIdxs.filter(o => headOf.get(o).p === p);
    return {
      surface: token.surface,
      ptIdx: p,
      origIdxs: owned.length ? owned : origIdxs.slice(0, 1),
      role: !origIdxs.length ? 'none' : owned.length ? 'head' : 'cont',
      headIdx: origIdxs.length && !owned.length ? headOf.get(origIdxs[0]).p : p,
      manual: fixed.has(p)
    };
  });
  return {
    cols,
    linkedOriginal: [...linked].sort((a, b) => a - b),
    unalignedOriginal: words.map((_, o) => o).filter(o => !linked.has(o) && !words[o].isAbsent),
    absentOriginal: words.map((_, o) => o).filter(o => !linked.has(o) && words[o].isAbsent),
    manualCount: fixed.size
  };
}
