// The pure part of counting my sentences by meaning: the day's lines for Claude and how to read its answer.
import { normalize } from './phrases';

export type KnownSentence = { id: number; text: string };
export type SentenceAnswer = { ref: string; text: string; english: string; casual: string; count: number; said: string[] };
// One sentence of the day: a known sentence (id) or a new one (id null), with how often and how I said it.
export type DaySentence = { id: number | null; text: string; english: string; casual: string; count: number; said: string[] };

const MAX_SAID = 3;

// The day's lines in time order; a line said again is sent once with its count, so a long day fits the budget.
export function linesForCounting(texts: string[], budget = 60_000): string {
  const seen = new Map<string, { text: string; n: number }>();
  for (const t of texts) {
    const key = normalize(t);
    if (!key) continue;
    const cur = seen.get(key);
    if (cur) cur.n++;
    else seen.set(key, { text: t.trim(), n: 1 });
  }
  const out: string[] = [];
  let size = 0;
  for (const { text, n } of seen.values()) {
    const line = n > 1 ? `${text} ×${n}` : text;
    if (size + line.length + 1 > budget) break;
    out.push(line);
    size += line.length + 1;
  }
  return out.join('\n');
}

// Turns Claude's answer into one row per sentence. A known code, or the same corrected text as a known sentence,
// reuses that sentence; the rest are new. The same sentence twice in the answer is summed.
export function planDay(answer: SentenceAnswer[], known: KnownSentence[]): DaySentence[] {
  const byId = new Map(known.map((k) => [k.id, k]));
  const byText = new Map(known.map((k) => [normalize(k.text), k.id]));
  const out = new Map<string, DaySentence>();
  for (const a of answer) {
    const text = (a.text ?? '').trim();
    const count = Math.round(Number(a.count));
    if (!text || !(count > 0)) continue;
    const said = (a.said ?? []).map((s) => s.trim()).filter(Boolean);
    const ref = /^s(\d+)$/.exec((a.ref ?? '').trim());
    const id = ref && byId.has(Number(ref[1])) ? Number(ref[1]) : (byText.get(normalize(text)) ?? null);
    const key = id !== null ? `s${id}` : normalize(text);
    const cur = out.get(key);
    if (cur) {
      cur.count += count;
      cur.said = [...new Set([...cur.said, ...said])].slice(0, MAX_SAID);
      continue;
    }
    out.set(key, {
      id, text: id !== null ? byId.get(id)!.text : text, english: (a.english ?? '').trim(), casual: (a.casual ?? '').trim(),
      count, said: [...new Set(said)].slice(0, MAX_SAID),
    });
  }
  return [...out.values()].sort((x, y) => y.count - x.count);
}
