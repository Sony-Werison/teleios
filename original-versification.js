/**
 * Numeração de versículos: texto hebraico (WLC) → traduções em português.
 *
 * O hebraico numera à parte alguns trechos: o título dos salmos costuma ser o versículo 1, e
 * Joel, Malaquias e outros livros dividem os capítulos em lugares diferentes. Sem a conversão,
 * o Salmo 13:1 em português seria comparado com o título em hebraico.
 *
 * Fonte: wlc/VerseMap.xml do Open Scriptures Hebrew Bible (CC BY 4.0).
 * Cada faixa: [livro, capítulo WLC, versículo inicial, versículo final, capítulo, versículo inicial].
 */
const RANGES = [
  [0,32,1,1,31,55],[0,32,2,33,32,1],[1,7,26,29,8,1],[1,8,1,28,8,5],[1,21,37,37,22,1],[1,22,1,30,22,2],
  [2,5,20,26,6,1],[2,6,1,23,6,8],[3,17,1,15,16,36],[3,17,16,28,17,1],[3,25,19,19,26,1],[3,30,1,1,29,40],
  [3,30,2,17,30,1],[4,13,1,1,12,32],[4,13,2,19,13,1],[4,23,1,1,22,30],[4,23,2,26,23,1],[4,28,69,69,29,1],
  [4,29,1,28,29,2],[8,21,1,1,20,42],[8,21,2,16,21,1],[8,24,1,1,23,29],[8,24,2,23,24,1],[9,19,1,1,18,33],
  [9,19,2,44,19,1],[10,5,1,14,4,21],[10,5,15,32,5,1],[10,22,44,54,22,43],[11,12,1,1,11,21],[11,12,2,22,12,1],
  [12,5,27,41,6,1],[12,6,1,66,6,16],[12,12,5,41,12,4],[13,1,18,18,2,1],[13,2,1,17,2,2],[13,13,23,23,14,1],
  [13,14,1,14,14,2],[15,3,33,38,4,1],[15,4,1,17,4,7],[15,7,68,72,7,69],[15,10,1,1,9,38],[15,10,2,40,10,1],
  [17,40,25,32,41,1],[17,41,1,26,41,9],[18,3,2,9,3,1],[18,4,2,9,4,1],[18,5,2,13,5,1],[18,6,2,11,6,1],
  [18,7,2,18,7,1],[18,8,2,10,8,1],[18,9,2,21,9,1],[18,12,2,9,12,1],[18,13,2,5,13,1],[18,18,2,51,18,1],
  [18,19,2,15,19,1],[18,20,2,10,20,1],[18,21,2,14,21,1],[18,22,2,32,22,1],[18,30,2,13,30,1],[18,31,2,25,31,1],
  [18,34,2,23,34,1],[18,36,2,13,36,1],[18,38,2,23,38,1],[18,39,2,14,39,1],[18,40,2,18,40,1],[18,41,2,14,41,1],
  [18,42,2,12,42,1],[18,44,2,27,44,1],[18,45,2,18,45,1],[18,46,2,12,46,1],[18,47,2,10,47,1],[18,48,2,15,48,1],
  [18,49,2,21,49,1],[18,51,2,2,51,1],[18,51,3,21,51,1],[18,52,2,2,52,1],[18,52,3,11,52,1],[18,53,2,7,53,1],
  [18,54,2,2,54,1],[18,54,3,9,54,1],[18,55,2,24,55,1],[18,56,2,14,56,1],[18,57,2,12,57,1],[18,58,2,12,58,1],
  [18,59,2,18,59,1],[18,60,2,2,60,1],[18,60,3,14,60,1],[18,61,2,9,61,1],[18,62,2,13,62,1],[18,63,2,12,63,1],
  [18,64,2,11,64,1],[18,65,2,14,65,1],[18,67,2,8,67,1],[18,68,2,36,68,1],[18,69,2,37,69,1],[18,70,2,6,70,1],
  [18,75,2,11,75,1],[18,76,2,13,76,1],[18,77,2,21,77,1],[18,80,2,20,80,1],[18,81,2,17,81,1],[18,83,2,19,83,1],
  [18,84,2,13,84,1],[18,85,2,14,85,1],[18,88,2,19,88,1],[18,89,2,53,89,1],[18,92,2,16,92,1],
  [18,102,2,29,102,1],[18,108,2,14,108,1],[18,140,2,14,140,1],[18,142,2,8,142,1],[20,4,17,17,5,1],
  [20,5,1,19,5,2],[21,7,1,1,6,13],[21,7,2,14,7,1],[22,8,23,23,9,1],[22,9,1,20,9,2],[22,64,1,11,64,2],
  [23,8,23,23,9,1],[23,9,1,25,9,2],[25,21,1,5,20,45],[25,21,6,37,21,1],[26,3,31,33,4,1],[26,4,1,34,4,4],
  [26,6,1,1,5,31],[26,6,2,29,6,1],[27,2,1,2,1,10],[27,2,3,25,2,1],[27,12,1,1,11,12],[27,12,2,15,12,1],
  [27,14,1,1,13,16],[27,14,2,10,14,1],[28,3,1,5,2,28],[28,4,1,21,3,1],[31,2,1,1,1,17],[31,2,2,11,2,1],
  [32,4,14,14,5,1],[32,5,1,14,5,2],[33,2,1,1,1,15],[33,2,2,14,2,1],[37,2,1,4,1,18],[37,2,5,17,2,1],
  [38,3,19,24,4,1]
];

const PSALMS = 18;

// Versículos hebraicos divididos em dois nas traduções: a partir da palavra `at`, vai para `to`.
const SPLITS = {
  '18:13:6': { at: 6, before: [13, 5], to: [13, 6] },
  '22:63:19': { at: 9, before: [63, 19], to: [64, 1] }
};

const byChapter = new Map();
for (const range of RANGES) {
  const key = `${range[0]}:${range[1]}`;
  if (!byChapter.has(key)) byChapter.set(key, []);
  byChapter.get(key).push(range);
}

/** Capítulo e versículo, na numeração das traduções, de um versículo do texto hebraico. */
export function mapHebrewVerse(book0, chapter, verse) {
  for (const [, , from, to, targetChapter, targetVerse] of byChapter.get(`${book0}:${chapter}`) || []) {
    if (verse >= from && verse <= to) return [targetChapter, targetVerse + verse - from];
  }
  return [chapter, verse];
}

/**
 * Renumera um livro hebraico. Recebe e devolve Map(capítulo → Map(versículo → palavras)).
 * `renumbered` reúne os versículos ("capítulo:versículo") cujas palavras mudaram; as palavras do
 * título de um salmo entram no versículo 1 com `isTitle`.
 */
export function renumberHebrewBook(book0, chapters) {
  const out = new Map();
  const renumbered = new Set();
  const add = (chapter, verse, words) => {
    if (!out.has(chapter)) out.set(chapter, new Map());
    const verses = out.get(chapter);
    if (verses.has(verse)) verses.get(verse).push(...words);
    else verses.set(verse, [...words]);
  };
  for (const [chapter, verses] of chapters) {
    const last = Math.max(...verses.keys());
    let firstLine = 1;
    if (book0 === PSALMS) {
      for (let verse = 2; verse <= last && mapHebrewVerse(book0, chapter, verse)[1] === 1; verse++) firstLine = verse;
    }
    for (const [verse, words] of verses) {
      const split = SPLITS[`${book0}:${chapter}:${verse}`];
      if (split) {
        add(...split.before, words.slice(0, split.at));
        add(...split.to, words.slice(split.at));
        renumbered.add(split.before.join(':')).add(split.to.join(':'));
        continue;
      }
      const [toChapter, toVerse] = mapHebrewVerse(book0, chapter, verse);
      const isTitle = verse < firstLine;
      add(toChapter, toVerse, isTitle ? words.map(word => ({ ...word, isTitle: true })) : words);
      if (toChapter !== chapter || toVerse !== verse || isTitle) renumbered.add(`${toChapter}:${toVerse}`);
    }
  }
  return { chapters: out, renumbered };
}
