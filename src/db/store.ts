// All writes. Each public function ends with notify() so open screens refresh.
import { db, notify } from './db';
import { CONVERSATION_GAP_MS, Utterance, guessMe } from '../services/transcript';
import { extractPhrases } from '../services/phrases';
import { DaySentence } from '../services/sentences-core';
import { personPalette } from '../theme';

export function addRecording(id: string, uri: string, startedAt: number, durationMs: number, source: 'live' | 'device') {
  db.runSync(
    'INSERT OR IGNORE INTO recordings (id, uri, started_at, duration_ms, source, status) VALUES (?, ?, ?, ?, ?, ?)',
    [id, uri, startedAt, durationMs, source, 'pending'],
  );
  notify();
}

export function setRecordingStatus(id: string, status: 'pending' | 'transcribing' | 'done' | 'error', error: string | null = null) {
  db.runSync('UPDATE recordings SET status = ?, error = ? WHERE id = ?', [status, error, id]);
  notify();
}

// Failed transcriptions are retried only on app start or when asked, not every minute.
// iOS moves the app's data folder on reinstall and update; files keep their names (the id), stored paths go stale.
export function relinkRecordings(dirUri: string) {
  const base = dirUri.endsWith('/') ? dirUri : `${dirUri}/`;
  db.runSync('UPDATE recordings SET uri = ? || id WHERE uri <> ? || id', [base, base]);
  notify();
}

// Throws away everything made from transcripts and queues every recording again, after the transcription
// got better. Kept: recordings, people, voiceprints, my own notes, chats, reports, phrase translations.
export function reprocessAllRecordings() {
  const has = (t: string) => !!db.getFirstSync("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [t]);
  db.withTransactionSync(() => {
    for (const t of ['utterances', 'tracks', 'conversations', 'afat', 'afat_runs', 'word_clarity', 'recording_identity', 'voice_mood', 'my_sentence_days', 'sentence_days_done', 'daily_metrics']) {
      if (has(t)) db.runSync(`DELETE FROM ${t}`);
    }
    // To-dos found in conversations come back with the new transcripts; the ones I kept or checked stay.
    db.runSync("DELETE FROM notes WHERE source = 'conversation' AND todo = 0 AND done = 0");
    db.runSync('UPDATE phrases SET count = 0');
    db.runSync("UPDATE recordings SET status = 'pending', error = NULL");
  });
  notify();
}

export function retryFailedRecordings() {
  db.runSync("UPDATE recordings SET status = 'pending' WHERE status IN ('error', 'transcribing')");
  notify();
}

export function markBackedUp(id: string) {
  db.runSync('UPDATE recordings SET backed_up = 1 WHERE id = ?', [id]);
  notify();
}

function countPhrases(text: string, at: number) {
  for (const hit of extractPhrases(text)) {
    db.runSync(
      `INSERT INTO phrases (kind, norm, text, count, last_at) VALUES (?, ?, ?, 1, ?)
       ON CONFLICT(kind, norm) DO UPDATE SET count = count + 1, last_at = MAX(last_at, excluded.last_at)`,
      [hit.kind, hit.norm, hit.text, at],
    );
  }
}

// Stores one transcribed recording: speaker tracks, conversation grouping, utterances and my phrases.
// `labels` (speaker -> 'me' | 'person:<id>' | other) come from voiceprints; with them only a voice that
// matched my voiceprint is me. Without them the longest talker is taken as me.
export function ingestTranscript(recordingId: string, startedAt: number, utterances: Utterance[], labels?: Map<number, string>) {
  const me = labels ? ([...labels].find(([, l]) => l === 'me')?.[0] ?? null) : guessMe(utterances);
  db.withTransactionSync(() => {
    const talk = new Map<number, number>();
    for (const u of utterances) talk.set(u.speaker, (talk.get(u.speaker) ?? 0) + u.endMs - u.startMs);
    for (const [speaker, ms] of talk) {
      const personId = Number(labels?.get(speaker)?.match(/^person:(\d+)$/)?.[1]) || null;
      const known = personId && db.getFirstSync('SELECT id FROM people WHERE id = ?', [personId]) ? personId : null;
      db.runSync('INSERT OR REPLACE INTO tracks (id, recording_id, n, is_me, talk_ms, person_id) VALUES (?, ?, ?, ?, ?, ?)', [
        `${recordingId}:${speaker}`, recordingId, speaker, speaker === me ? 1 : 0, ms, known,
      ]);
    }
    for (const u of [...utterances].sort((a, b) => a.startMs - b.startMs)) {
      const start = startedAt + u.startMs;
      const end = startedAt + u.endMs;
      const open = db.getFirstSync<{ id: number }>(
        'SELECT id FROM conversations WHERE ended_at >= ? AND started_at <= ? ORDER BY ended_at DESC LIMIT 1',
        [start - CONVERSATION_GAP_MS, end],
      );
      let conversationId = open?.id;
      if (conversationId) {
        db.runSync('UPDATE conversations SET ended_at = MAX(ended_at, ?), enriched_at = NULL WHERE id = ?', [end, conversationId]);
      } else {
        conversationId = db.runSync('INSERT INTO conversations (started_at, ended_at) VALUES (?, ?)', [start, end]).lastInsertRowId;
      }
      db.runSync(
        'INSERT INTO utterances (conversation_id, recording_id, track_id, start_at, end_at, text, words, pause_ms, fillers, confidence) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [conversationId, recordingId, `${recordingId}:${u.speaker}`, start, end, u.text, u.words, u.pauseMs, JSON.stringify(u.fillers), u.confidence],
      );
      if (u.speaker === me) countPhrases(u.text, start);
    }
    db.runSync("UPDATE recordings SET status = 'done', error = NULL WHERE id = ?", [recordingId]);
  });
  notify();
}

// Recounts my phrases from scratch (after "this is me" corrections). Translations are kept.
export function rebuildPhrases() {
  db.withTransactionSync(() => {
    db.runSync('UPDATE phrases SET count = 0');
    const mine = db.getAllSync<{ text: string; start_at: number }>(
      'SELECT u.text, u.start_at FROM utterances u JOIN tracks t ON t.id = u.track_id WHERE t.is_me = 1',
    );
    for (const u of mine) countPhrases(u.text, u.start_at);
    db.runSync('DELETE FROM phrases WHERE count = 0 AND english IS NULL');
  });
  notify();
}

export function setTrackMe(trackId: string) {
  const track = db.getFirstSync<{ recording_id: string }>('SELECT recording_id FROM tracks WHERE id = ?', [trackId]);
  if (!track) return;
  db.runSync('UPDATE tracks SET is_me = (id = ?) WHERE recording_id = ?', [trackId, track.recording_id]);
  db.runSync('UPDATE tracks SET person_id = NULL WHERE id = ?', [trackId]);
  // Only my lines are checked for the faults of the tongue, so these conversations need a fresh look.
  db.runSync('DELETE FROM afat_runs WHERE conversation_id IN (SELECT DISTINCT conversation_id FROM utterances WHERE recording_id = ?)', [track.recording_id]);
  rebuildPhrases();
}

export function createPerson(name: string): number {
  const count = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM people')?.n ?? 0;
  const id = db.runSync('INSERT INTO people (name, color, created_at) VALUES (?, ?, ?)', [
    name.trim(), personPalette[count % personPalette.length], Date.now(),
  ]).lastInsertRowId;
  notify();
  return id;
}

export function setTrackPerson(trackId: string, personId: number | null) {
  db.runSync('UPDATE tracks SET person_id = ?, is_me = 0 WHERE id = ?', [personId, trackId]);
  notify();
}

export function renamePerson(personId: number, name: string) {
  db.runSync('UPDATE people SET name = ? WHERE id = ?', [name.trim(), personId]);
  notify();
}

// A conversation that grew is summarized again, so its open to-dos are replaced, not appended.
export function saveEnrichment(conversationId: number, title: string, summary: string, mood: string, todos: string[]) {
  db.withTransactionSync(() => {
    db.runSync('UPDATE conversations SET title = ?, summary = ?, mood = ?, enriched_at = ? WHERE id = ?', [
      title, summary, mood, Date.now(), conversationId,
    ]);
    db.runSync("DELETE FROM notes WHERE source = 'conversation' AND conversation_id = ? AND done = 0 AND todo = 0", [conversationId]);
    for (const t of todos) {
      db.runSync("INSERT INTO notes (text, created_at, source, conversation_id) VALUES (?, ?, 'conversation', ?)", [t.trim(), Date.now(), conversationId]);
    }
  });
  notify();
}

export function addNote(text: string, source: 'assistant' | 'conversation' | 'manual', conversationId: number | null = null) {
  db.runSync('INSERT INTO notes (text, created_at, source, conversation_id) VALUES (?, ?, ?, ?)', [text.trim(), Date.now(), source, conversationId]);
  notify();
}

export function notesToTodos(ids: number[]) {
  for (const id of ids) db.runSync('UPDATE notes SET todo = 1, done = 0 WHERE id = ?', [id]);
  notify();
}

export function deleteNotes(ids: number[]) {
  for (const id of ids) db.runSync('DELETE FROM notes WHERE id = ?', [id]);
  notify();
}

export const MAX_COACH_TASKS = 5;

// Report tasks roll over: an unchecked task stays until I check it, and a new report only adds tasks up to
// MAX_COACH_TASKS open in total, so they never pile up. Re-running a day's report replaces what it added.
export function addCoachTasks(reportDay: number, tasks: string[]) {
  db.withTransactionSync(() => {
    db.runSync("DELETE FROM notes WHERE source = 'coach' AND due_at = ? AND done = 0", [reportDay]);
    const open = db.getAllSync<{ text: string }>("SELECT text FROM notes WHERE source = 'coach' AND done = 0");
    const seen = new Set(open.map((t) => t.text.trim().toLocaleLowerCase('tr-TR')));
    let n = open.length;
    for (const t of tasks) {
      const key = t.trim().toLocaleLowerCase('tr-TR');
      if (n >= MAX_COACH_TASKS) break;
      if (!key || seen.has(key)) continue;
      db.runSync("INSERT INTO notes (text, created_at, source, todo, due_at) VALUES (?, ?, 'coach', 1, ?)", [t.trim(), Date.now(), reportDay]);
      seen.add(key);
      n++;
    }
  });
  notify();
}

export function toggleNote(id: number) {
  db.runSync('UPDATE notes SET done = 1 - done, done_at = CASE WHEN done = 0 THEN ? ELSE NULL END WHERE id = ?', [Date.now(), id]);
  notify();
}

// Replaces one day's sentence counts; a new sentence is added, a known one keeps its text and gets English if missing.
export function saveDaySentences(day: number, rows: DaySentence[]) {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM my_sentence_days WHERE day = ?', [day]);
    for (const r of rows) {
      const english = r.english || null;
      const casual = r.casual || null;
      let id = r.id;
      if (id === null) {
        id = db.runSync('INSERT INTO my_sentences (text, english, casual, created_at) VALUES (?, ?, ?, ?)', [r.text, english, casual, Date.now()]).lastInsertRowId;
      } else {
        db.runSync('UPDATE my_sentences SET english = COALESCE(english, ?), casual = COALESCE(casual, ?) WHERE id = ?', [english, casual, id]);
      }
      db.runSync('INSERT OR REPLACE INTO my_sentence_days (sentence_id, day, count, said) VALUES (?, ?, ?, ?)', [id, day, r.count, JSON.stringify(r.said)]);
    }
    db.runSync('INSERT OR REPLACE INTO sentence_days_done (day, counted_at) VALUES (?, ?)', [day, Date.now()]);
  });
  notify();
}

export function setSentenceLearned(id: number, learned: boolean) {
  db.runSync('UPDATE my_sentences SET learned = ? WHERE id = ?', [learned ? 1 : 0, id]);
  notify();
}

// ---- Swipe deck: my sentences with their English ----

export type StudyCard = { text: string; english: string; casual?: string; better?: string; count?: number };

// Importing a sentence again updates its English and count and keeps whether I learned it.
export function importStudyCards(cards: StudyCard[]) {
  db.withTransactionSync(() => {
    for (const c of cards) {
      db.runSync(
        `INSERT INTO study_cards (text, english, casual, better, count, created_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(text) DO UPDATE SET english = excluded.english, casual = excluded.casual, better = excluded.better, count = excluded.count`,
        [c.text, c.english, c.casual ?? null, c.better ?? null, c.count ?? 0, Date.now()],
      );
    }
  });
  notify();
}

export function setCardLearned(id: number, learned: boolean) {
  db.runSync('UPDATE study_cards SET learned = ? WHERE id = ?', [learned ? 1 : 0, id]);
  notify();
}

export function resetLearnedCards() {
  db.runSync('UPDATE study_cards SET learned = 0');
  notify();
}

// Replaces a conversation's open findings; ones I marked as wrong stay dismissed and are not re-added.
export function saveAfat(conversationId: number, findings: { utteranceId: number; afet: string; note: string; better: string; at: number }[]) {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM afat WHERE conversation_id = ? AND dismissed = 0', [conversationId]);
    for (const f of findings) {
      const dismissed = db.getFirstSync('SELECT id FROM afat WHERE utterance_id = ? AND afet = ? AND dismissed = 1', [f.utteranceId, f.afet]);
      if (dismissed) continue;
      db.runSync('INSERT INTO afat (conversation_id, utterance_id, afet, note, better, at) VALUES (?, ?, ?, ?, ?, ?)', [
        conversationId, f.utteranceId, f.afet, f.note, f.better || null, f.at,
      ]);
    }
    db.runSync('INSERT OR REPLACE INTO afat_runs (conversation_id, analyzed_at) VALUES (?, ?)', [conversationId, Date.now()]);
  });
  notify();
}

export function saveAfatBetter(rows: { id: number; better: string }[]) {
  db.withTransactionSync(() => {
    for (const r of rows) db.runSync('UPDATE afat SET better = ? WHERE id = ?', [r.better, r.id]);
  });
  notify();
}

export function dismissAfat(id: number, dismissed = true) {
  db.runSync('UPDATE afat SET dismissed = ? WHERE id = ?', [dismissed ? 1 : 0, id]);
  notify();
}
