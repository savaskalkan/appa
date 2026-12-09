// The pure part of sentence grouping: which existing groups to offer Claude, and how to read its answer.
import { normalize } from './phrases';

export type SentenceGroup = { id: number; text: string };
export type GroupAnswer = { i: number; group: string; corrected: string; english: string; casual: string };
export type GroupPlan = {
  created: { key: string; text: string; english: string; casual: string }[];
  assign: { index: number; ref: { id: number } | { key: string } }[];
};

const STEM = 5;
const stems = (text: string) => new Set(normalize(text).split(' ').filter((w) => w.length >= 3).map((w) => w.slice(0, STEM)));

// Existing groups worth showing Claude for this batch: the ones sharing a word stem with it, most shared first.
export function candidateGroups(items: { text: string }[], groups: SentenceGroup[], max = 150): SentenceGroup[] {
  const batch = new Set(items.flatMap((i) => [...stems(i.text)]));
  return groups
    .map((g) => ({ g, n: [...stems(g.text)].filter((s) => batch.has(s)).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || b.g.id - a.g.id)
    .slice(0, max)
    .map((x) => x.g);
}

// Turns Claude's answer into groups to create and an assignment per sentence. A reference to a group that was
// not offered becomes a new group; a new key's text comes from the first sentence carrying it.
export function planGroups(count: number, answer: GroupAnswer[], offered: Set<number>): GroupPlan {
  const plan: GroupPlan = { created: [], assign: [] };
  const seen = new Set<number>();
  for (const a of answer) {
    if (a.i < 0 || a.i >= count || seen.has(a.i) || !a.corrected.trim()) continue;
    seen.add(a.i);
    const id = /^g(\d+)$/.exec(a.group.trim())?.[1];
    if (id && offered.has(Number(id))) {
      plan.assign.push({ index: a.i, ref: { id: Number(id) } });
      continue;
    }
    const key = id ? `i${a.i}` : a.group.trim() || `i${a.i}`;
    if (!plan.created.some((c) => c.key === key)) plan.created.push({ key, text: a.corrected.trim(), english: a.english.trim(), casual: a.casual.trim() });
    plan.assign.push({ index: a.i, ref: { key } });
  }
  return plan;
}
