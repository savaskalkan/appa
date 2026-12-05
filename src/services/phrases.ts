// Finds the sentences and expressions you say most often. Pure; the DB layer stores the counts.

export type PhraseKind = 'sentence' | 'expression';
export type PhraseHit = { kind: PhraseKind; norm: string; text: string };

const MIN_SENTENCE_WORDS = 2;
const MAX_SENTENCE_WORDS = 14;
const EXPRESSION_SIZES = [3, 4, 5];

// Words that make a 3-5 word window meaningless on their own.
const STOP = new Set([
  've', 'ile', 'de', 'da', 'ki', 'bu', 'şu', 'o', 'bir', 'mi', 'mı', 'mu', 'mü', 'ne', 'ya', 'ama', 'çok', 'daha',
  'yani', 'şey', 'hani', 'işte', 'falan', 'filan', 'ee', 'ıı', 'hmm', 'evet', 'hayır', 'tamam',
]);

export function normalize(text: string): string {
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

// All sentence and expression occurrences in one of my utterances.
export function extractPhrases(utterance: string): PhraseHit[] {
  const hits: PhraseHit[] = [];
  for (const sentence of splitSentences(utterance)) {
    const norm = normalize(sentence);
    const words = norm.split(' ').filter(Boolean);
    const meaningful = !words.every((w) => STOP.has(w));
    if (meaningful && words.length >= MIN_SENTENCE_WORDS && words.length <= MAX_SENTENCE_WORDS) {
      hits.push({ kind: 'sentence', norm, text: sentence });
    }
    const seen = new Set<string>();
    for (const size of EXPRESSION_SIZES) {
      for (let i = 0; i + size <= words.length; i++) {
        const window = words.slice(i, i + size);
        if (STOP.has(window[0]) || STOP.has(window[size - 1])) continue;
        if (window.every((w) => STOP.has(w))) continue;
        const expr = window.join(' ');
        if (expr === norm || seen.has(expr)) continue;
        seen.add(expr);
        hits.push({ kind: 'expression', norm: expr, text: expr });
      }
    }
  }
  return hits;
}

// Address words and interjections: a sentence made only of these teaches nothing ("ya oğlum ya").
const SLANG = new Set(['kanka', 'abi', 'lan', 'oğlum', 'aga', 'bro', 'aynen', 'vallahi', 'hıhı', 'he', 'ha', 'hı', 'tamam', 'okay', 'ok', 'eyvallah', 'kardeşim', 'baba', 'canım']);
const MIN_REAL_WORDS = 4;

// A full sentence worth learning in English: at least 4 words, at least 2 of them carrying meaning.
export function isRealSentence(norm: string): boolean {
  const ws = norm.split(' ').filter(Boolean);
  return ws.length >= MIN_REAL_WORDS && ws.filter((w) => !STOP.has(w) && !SLANG.has(w)).length >= 2;
}

// My real sentences in a set of lines, counted and ranked (most used first).
export function rankSentences(texts: string[]): { norm: string; text: string; count: number }[] {
  const counts = new Map<string, { norm: string; text: string; count: number }>();
  for (const t of texts) {
    for (const h of extractPhrases(t)) {
      if (h.kind !== 'sentence' || !isRealSentence(h.norm)) continue;
      const cur = counts.get(h.norm) ?? { norm: h.norm, text: h.text, count: 0 };
      cur.count++;
      counts.set(h.norm, cur);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.norm.localeCompare(b.norm));
}

export type RankedPhrase = { kind: PhraseKind; norm: string; text: string; count: number };

// Drops an expression when a longer phrase containing it is said just as often (it adds nothing).
export function pruneExpressions(list: RankedPhrase[]): RankedPhrase[] {
  return list.filter(
    (p) =>
      p.kind !== 'expression' ||
      !list.some((q) => q.norm.length > p.norm.length && q.count >= p.count && ` ${q.norm} `.includes(` ${p.norm} `)),
  );
}

// Hesitation sounds are not vocabulary.
const SOUNDS = new Set(['e', 'ee', 'eee', 'ı', 'ıı', 'ııı', 'hmm', 'mm', 'aa', 'ah', 'oh']);

// How many words I said and how many of them were different (vocabulary size for a period).
export function wordStats(texts: string[]): { total: number; distinct: number } {
  const seen = new Set<string>();
  let total = 0;
  for (const text of texts) {
    for (const word of normalize(text).split(' ')) {
      if (!word || SOUNDS.has(word) || !/\p{L}/u.test(word)) continue;
      total++;
      seen.add(word);
    }
  }
  return { total, distinct: seen.size };
}
