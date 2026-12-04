// Turns a Deepgram pre-recorded response (diarize + utterances) into appa's utterance rows. Pure, no I/O.
import { unclearWords } from './diction-core';

export type DgWord = { word: string; punctuated_word?: string; start: number; end: number; speaker?: number; confidence?: number };
export type DgUtterance = { start: number; end: number; transcript: string; speaker?: number; words: DgWord[] };
export type DgResponse = { results?: { utterances?: DgUtterance[] } };

export type Utterance = {
  speaker: number;
  startMs: number; // offset from the start of the recording
  endMs: number;
  text: string;
  words: number;
  pauseMs: number; // silence between words longer than PAUSE_MS
  fillers: Record<string, number>;
  confidence: number; // mean word confidence, a rough clarity signal
  unclear: string[]; // words the recognizer heard poorly in an otherwise clear line
};

const PAUSE_MS = 400;
export const FILLERS = ['yani', 'şey', 'hani', 'işte', 'falan', 'filan', 'ee', 'ıı', 'eee', 'ııı', 'hmm'];

function bare(word: string) {
  return word.toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N}]/gu, '');
}

function line(speaker: number, start: number, end: number, text: string, words: DgWord[]): Utterance {
  const confidence = words.length ? words.reduce((n, w) => n + (w.confidence ?? 0), 0) / words.length : 0;
  let pauseMs = 0;
  const fillers: Record<string, number> = {};
  words.forEach((w, i) => {
    const gap = i > 0 ? (w.start - words[i - 1].end) * 1000 : 0;
    if (gap > PAUSE_MS) pauseMs += gap;
    const b = bare(w.word);
    if (FILLERS.includes(b)) fillers[b] = (fillers[b] ?? 0) + 1;
  });
  return {
    speaker,
    startMs: Math.round(start * 1000),
    endMs: Math.round(end * 1000),
    text: text.trim(),
    words: words.length,
    pauseMs: Math.round(pauseMs),
    fillers,
    confidence,
    unclear: unclearWords(words, confidence),
  };
}

export function parseDeepgram(res: DgResponse): Utterance[] {
  return (res.results?.utterances ?? [])
    .filter((u) => u.transcript.trim().length > 0)
    .map((u) => line(u.speaker ?? 0, u.start, u.end, u.transcript, u.words));
}

// Who spoke when, from the voiceprint service: 'me', 'person:<id>' or an unnamed diarization speaker.
export type Turn = { start: number; end: number; label: string };

const SAME_LINE_GAP_S = 1.5;

// The turn a word belongs to: most time overlap, else the nearest turn.
function turnOf(w: DgWord, turns: Turn[]): string {
  let best: Turn | null = null;
  let bestOverlap = 0;
  for (const t of turns) {
    const o = Math.min(t.end, w.end) - Math.max(t.start, w.start);
    if (o > bestOverlap) [best, bestOverlap] = [t, o];
  }
  if (best) return best.label;
  const dist = (t: Turn) => Math.max(t.start - w.end, w.start - t.end, 0);
  return turns.reduce((a, b) => (dist(b) < dist(a) ? b : a)).label;
}

const MAX_EDGE_WORDS = 3;
const ends = (w: DgWord) => /[.?!…]$/.test(w.punctuated_word ?? w.word);
const startsLower = (w: DgWord) => {
  const c = (w.punctuated_word ?? w.word).charAt(0);
  return c !== c.toLocaleUpperCase('tr-TR');
};

// Voice turns and words disagree by a fraction of a second at speaker changes, so a sentence can lose its
// first or last word to the other speaker ("…iyisin değil" | "mi? Ben iyiyim"). When the next line starts
// mid-sentence (lowercase) and the previous one has no full stop, the shorter fix of up to 3 words wins:
// pull the sentence's end back, or push the previous line's dangling start forward.
function fixSentenceEdges(groups: { speaker: number; words: DgWord[] }[]) {
  for (let i = 1; i < groups.length; i++) {
    const prev = groups[i - 1].words;
    const cur = groups[i].words;
    if (!prev.length || !cur.length || ends(prev[prev.length - 1]) || !startsLower(cur[0])) continue;
    if (cur[0].start - prev[prev.length - 1].end >= SAME_LINE_GAP_S) continue;
    const back = cur.findIndex(ends) + 1; // words to move back: up to the first sentence end
    let lastEnd = prev.length - 1;
    while (lastEnd >= 0 && !ends(prev[lastEnd])) lastEnd--;
    const forward = prev.length - 1 - lastEnd; // dangling words after the previous line's last sentence end
    if (back > 0 && back <= MAX_EDGE_WORDS && (back <= forward || forward > MAX_EDGE_WORDS || lastEnd < 0)) {
      prev.push(...cur.splice(0, back));
    } else if (lastEnd >= 0 && forward <= MAX_EDGE_WORDS) {
      cur.unshift(...prev.splice(lastEnd + 1));
    }
  }
}

// Deepgram's words re-split by who was really speaking: each word goes to its turn, and consecutive words
// of one speaker form a line. Deepgram's own speakers are ignored; they often merge people in a crowd.
// Returns the lines plus each line speaker's label (speaker numbers follow first appearance).
export function splitByTurns(res: DgResponse, turns: Turn[]): { utterances: Utterance[]; labels: Map<number, string> } {
  const words = (res.results?.utterances ?? []).flatMap((u) => u.words).sort((a, b) => a.start - b.start);
  const labels = new Map<number, string>();
  if (!words.length || !turns.length) return { utterances: words.length ? parseDeepgram(res) : [], labels };
  const numbers = new Map<string, number>();
  const groups: { speaker: number; words: DgWord[] }[] = [];
  for (const w of words) {
    const label = turnOf(w, turns);
    if (!numbers.has(label)) {
      numbers.set(label, numbers.size);
      labels.set(numbers.get(label)!, label);
    }
    const speaker = numbers.get(label)!;
    const last = groups[groups.length - 1];
    if (last && last.speaker === speaker && w.start - last.words[last.words.length - 1].end < SAME_LINE_GAP_S) last.words.push(w);
    else groups.push({ speaker, words: [w] });
  }
  fixSentenceEdges(groups);
  const utterances = groups.filter((g) => g.words.length).map((g) =>
    line(g.speaker, g.words[0].start, g.words[g.words.length - 1].end, g.words.map((w) => w.punctuated_word ?? w.word).join(' '), g.words),
  );
  return { utterances, labels };
}

// The pendant sits on the wearer, so the speaker who talks longest in a recording is taken as "me".
export function guessMe(utterances: Utterance[]): number | null {
  const talk = new Map<number, number>();
  for (const u of utterances) talk.set(u.speaker, (talk.get(u.speaker) ?? 0) + (u.endMs - u.startMs));
  let best: number | null = null;
  for (const [speaker, ms] of talk) if (best === null || ms > (talk.get(best) ?? 0)) best = speaker;
  return best;
}

// Utterances closer than this to the previous one belong to the same conversation.
export const CONVERSATION_GAP_MS = 2 * 60 * 1000;
