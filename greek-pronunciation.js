/**
 * Transliteração do grego pela pronúncia iotacista (reuchliniana/moderna).
 *
 * - η, ι, υ, ει, οι, υι → i; αι → e; ου → u
 * - αυ, ευ, ηυ → av/ev/iv antes de vogal ou consoante sonora; af/ef/if nos demais casos
 * - β → v; φ → f; γ → y antes de som de "e" ou "i"; γγ/γκ → ng; μπ → mb; ντ → nd
 * - o espírito rude não é pronunciado; todo acento marca só a sílaba tônica (á)
 */
const SINGLE = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm',
  ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'i', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o'
};
const VOWEL_PAIRS = { αι: 'e', ει: 'i', οι: 'i', υι: 'i', ου: 'u' };
const UPSILON_PAIRS = { αυ: 'a', ευ: 'e', ηυ: 'i' };
const CONSONANT_PAIRS = { γγ: 'ng', γκ: 'ng', γχ: 'nch', γξ: 'nx', μπ: 'mb', ντ: 'nd' };
const VOICED = new Set('αεηιουωβγδζλμνρ');
const ACCENT = /[\u0300\u0301\u0342]/;
const BREAKS_PAIR = /[\u0300\u0301\u0313\u0314\u0342]/; // acento ou espírito na primeira vogal
const DIAERESIS = '\u0308';

export const GREEK_LETTER = /[\u0370-\u03ff\u1f00-\u1fff]/;

export function iotacistTranslit(text) {
  const letters = [...String(text || '').normalize('NFD').matchAll(/([^\u0300-\u036f])([\u0300-\u036f]*)/gu)]
    .map(([, char, marks]) => ({ char, base: char.toLowerCase(), marks }));
  const pairAt = i => {
    const a = letters[i], b = letters[i + 1];
    if (!a || !b) return '';
    const pair = a.base + b.base;
    if (CONSONANT_PAIRS[pair]) return pair;
    const isVowelPair = VOWEL_PAIRS[pair] || UPSILON_PAIRS[pair];
    return isVowelPair && !BREAKS_PAIR.test(a.marks) && !b.marks.includes(DIAERESIS) ? pair : '';
  };
  const soundsFront = i => {
    const pair = pairAt(i);
    if (VOWEL_PAIRS[pair]) return pair !== 'ου';
    return 'εηιυ'.includes(letters[i]?.base || ' ');
  };

  let out = '';
  for (let i = 0; i < letters.length; i++) {
    const { char, base, marks } = letters[i];
    const pair = pairAt(i);
    let sound, stressed = ACCENT.test(marks);
    if (pair) {
      stressed = stressed || ACCENT.test(letters[i + 1].marks);
      i++;
      if (UPSILON_PAIRS[pair]) sound = UPSILON_PAIRS[pair] + (VOICED.has(letters[i + 1]?.base) ? 'v' : 'f');
      else sound = VOWEL_PAIRS[pair] || CONSONANT_PAIRS[pair];
    } else if (base === 'γ' && soundsFront(i + 1)) sound = 'y';
    else sound = SINGLE[base] ?? (GREEK_LETTER.test(char) ? '' : char);
    if (stressed) sound = sound.replace(/[aeiou]/, '$&\u0301');
    out += char !== base ? sound.charAt(0).toUpperCase() + sound.slice(1) : sound;
  }
  return out.normalize('NFC');
}
