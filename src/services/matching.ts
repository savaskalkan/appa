// Small pure helpers: the "appa" wake word in live text, and mapping voice-identification segments
// onto Deepgram's per-recording speakers.
import { normalize } from './phrases';

// How Deepgram tends to spell "appa" in Turkish speech.
const WAKE = new Set(['appa', 'apa', 'aba', 'abba', 'appah', 'apah', 'heyappa']);

export function detectWake(text: string): { wake: boolean; rest: string } {
  const words = normalize(text).split(' ').filter(Boolean);
  const i = words.findIndex((w) => WAKE.has(w) || WAKE.has(w.replace(/(cığım|cım|ya|yı)$/u, '')));
  if (i === -1) return { wake: false, rest: '' };
  const restWords = text.trim().split(/\s+/).slice(i + 1);
  return { wake: true, rest: restWords.join(' ').replace(/^[,.!?;:\s]+/u, '').trim() };
}

export type Span = { startMs: number; endMs: number };

// For each Deepgram speaker, the identified label covering at least `minShare` of its talk time.
export function mapSpeakersToLabels(
  speakers: (Span & { speaker: number })[],
  identified: (Span & { label: string | null })[],
  minShare = 0.5,
): Map<number, string> {
  const talk = new Map<number, number>();
  const overlap = new Map<number, Map<string, number>>();
  for (const s of speakers) {
    talk.set(s.speaker, (talk.get(s.speaker) ?? 0) + s.endMs - s.startMs);
    for (const id of identified) {
      if (!id.label) continue;
      const ms = Math.min(s.endMs, id.endMs) - Math.max(s.startMs, id.startMs);
      if (ms <= 0) continue;
      const per = overlap.get(s.speaker) ?? new Map<string, number>();
      per.set(id.label, (per.get(id.label) ?? 0) + ms);
      overlap.set(s.speaker, per);
    }
  }
  const out = new Map<number, string>();
  const taken = new Set<string>();
  const candidates = [...overlap.entries()]
    .map(([speaker, per]) => {
      const [label, ms] = [...per.entries()].sort((a, b) => b[1] - a[1])[0];
      return { speaker, label, share: ms / (talk.get(speaker) || 1) };
    })
    .sort((a, b) => b.share - a.share);
  for (const c of candidates) {
    if (c.share >= minShare && !taken.has(c.label)) {
      out.set(c.speaker, c.label);
      taken.add(c.label);
    }
  }
  return out;
}
