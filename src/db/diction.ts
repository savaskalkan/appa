// Diction coach storage: practice sessions and the words I say unclearly (from daily speech and from drills).
import { db, notify } from './db';
import type { Coach, Pronunciation } from '../services/diction-core';

export type Session = {
  id: number; at: number; text: string; uri: string | null; overall: number | null; accuracy: number | null; fluency: number | null;
  completeness: number | null; words: { word: string; accuracy: number; error: string }[]; intonation: number | null; stress: number | null;
  pace: number | null; summary: string | null; tips: string[]; error: string | null;
};

type Row = Omit<Session, 'words' | 'tips'> & { words: string | null; tips: string | null };

export function saveSession(text: string, uri: string | null, p: Pronunciation | null, c: Coach | null, error: string | null): number {
  const id = db.runSync(
    `INSERT INTO diction_sessions (at, text, uri, overall, accuracy, fluency, completeness, words, intonation, stress, pace, summary, tips, error)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [Date.now(), text, uri, p?.overall ?? null, p?.accuracy ?? null, p?.fluency ?? null, p?.completeness ?? null,
      p ? JSON.stringify(p.words) : null, c?.intonation ?? null, c?.stress ?? null, c?.pace ?? null, c?.summary ?? null,
      c ? JSON.stringify(c.tips) : null, error],
  ).lastInsertRowId;
  notify();
  return id;
}

const parse = (r: Row): Session => ({ ...r, words: r.words ? JSON.parse(r.words) : [], tips: r.tips ? JSON.parse(r.tips) : [] });

export const sessions = (limit = 30): Session[] =>
  db.getAllSync<Row>('SELECT * FROM diction_sessions ORDER BY at DESC LIMIT ?', [limit]).map(parse);

export const lastSession = (): Session | null => sessions(1)[0] ?? null;

// Weak words: unclear in daily speech (Deepgram) plus scored under 70 in drills (Azure), most frequent first.
export function weakWords(limit = 12): { word: string; n: number; source: 'konuşma' | 'alıştırma' }[] {
  const daily = db.getAllSync<{ word: string; n: number }>('SELECT word, unclear AS n FROM word_clarity WHERE unclear >= 2 ORDER BY unclear DESC LIMIT ?', [limit]);
  const drill = new Map<string, number>();
  for (const s of sessions(20)) {
    for (const w of s.words) {
      if (w.accuracy < 70 || (w.error !== 'None' && w.error !== 'Insertion')) {
        const k = w.word.toLocaleLowerCase('tr-TR');
        drill.set(k, (drill.get(k) ?? 0) + 1);
      }
    }
  }
  return [
    ...[...drill.entries()].map(([word, n]) => ({ word, n, source: 'alıştırma' as const })),
    ...daily.map((d) => ({ ...d, source: 'konuşma' as const })),
  ]
    .sort((a, b) => b.n - a.n)
    .filter((w, i, all) => all.findIndex((o) => o.word === w.word) === i)
    .slice(0, limit);
}
