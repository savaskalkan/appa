// Diction coach storage: practice sessions and the words I say unclearly (from daily speech and from drills).
import { db, notify } from './db';
import { LOW_WORD_SCORE, isContentWord } from '../services/diction-core';
import type { Coach, Pronunciation, WordScore } from '../services/diction-core';

// Every content word Azure scored in my own voice (daily speech and drills): how often seen, how often low.
export function recordDictionWords(words: WordScore[], at: number) {
  for (const w of words) {
    if (!isContentWord(w.word) || w.error === 'Insertion') continue;
    const low = w.accuracy < LOW_WORD_SCORE || w.error === 'Mispronunciation' || w.error === 'Omission' ? 1 : 0;
    db.runSync(
      `INSERT INTO diction_words (word, seen, low, last_at) VALUES (?, 1, ?, ?)
       ON CONFLICT(word) DO UPDATE SET seen = seen + 1, low = low + excluded.low, last_at = MAX(last_at, excluded.last_at)`,
      [w.word.toLocaleLowerCase('tr-TR'), low, at],
    );
  }
}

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
  if (p) recordDictionWords(p.words, Date.now());
  notify();
  return id;
}

const parse = (r: Row): Session => ({ ...r, words: r.words ? JSON.parse(r.words) : [], tips: r.tips ? JSON.parse(r.tips) : [] });

export const sessions = (limit = 30): Session[] =>
  db.getAllSync<Row>('SELECT * FROM diction_sessions ORDER BY at DESC LIMIT ?', [limit]).map(parse);

export const lastSession = (): Session | null => sessions(1)[0] ?? null;

// Words I really struggle with: Azure scored them low in my own voice at least twice and in at least half of
// the times they came up. (The recognizer's own uncertainty is not used; that is noise, not pronunciation.)
export function weakWords(limit = 12): { word: string; n: number; seen: number }[] {
  return db.getAllSync<{ word: string; n: number; seen: number }>(
    'SELECT word, low AS n, seen FROM diction_words WHERE low >= 2 AND low * 2 >= seen ORDER BY low DESC, last_at DESC LIMIT ?',
    [limit],
  );
}
