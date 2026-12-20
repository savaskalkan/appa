// Local SQLite store. Screens read with useQuery(); writers call notify() so open screens refresh.
import { openDatabaseSync, SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useReducer, useRef } from 'react';

const SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS recordings (
  id TEXT PRIMARY KEY, uri TEXT NOT NULL, started_at INTEGER NOT NULL, duration_ms INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'live', status TEXT NOT NULL DEFAULT 'pending', error TEXT,
  backed_up INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS people (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, color TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tracks (
  id TEXT PRIMARY KEY, recording_id TEXT NOT NULL, n INTEGER NOT NULL, person_id INTEGER, is_me INTEGER NOT NULL DEFAULT 0,
  talk_ms INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, started_at INTEGER NOT NULL, ended_at INTEGER NOT NULL,
  title TEXT, summary TEXT, mood TEXT, enriched_at INTEGER
);
CREATE TABLE IF NOT EXISTS utterances (
  id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER NOT NULL, recording_id TEXT NOT NULL, track_id TEXT NOT NULL,
  start_at INTEGER NOT NULL, end_at INTEGER NOT NULL, text TEXT NOT NULL,
  words INTEGER NOT NULL DEFAULT 0, pause_ms INTEGER NOT NULL DEFAULT 0, fillers TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS utterances_conv ON utterances(conversation_id, start_at);
CREATE INDEX IF NOT EXISTS utterances_time ON utterances(start_at);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, created_at INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL, conversation_id INTEGER
);
CREATE TABLE IF NOT EXISTS phrases (
  kind TEXT NOT NULL, norm TEXT NOT NULL, text TEXT NOT NULL, count INTEGER NOT NULL, last_at INTEGER NOT NULL,
  english TEXT, english_casual TEXT, learned INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (kind, norm)
);
CREATE TABLE IF NOT EXISTS afat (
  id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER NOT NULL, utterance_id INTEGER NOT NULL,
  afet TEXT NOT NULL, note TEXT NOT NULL, at INTEGER NOT NULL, dismissed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS afat_time ON afat(at);
CREATE TABLE IF NOT EXISTS afat_runs (conversation_id INTEGER PRIMARY KEY, analyzed_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS my_sentences (
  id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, english TEXT, casual TEXT,
  learned INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS my_sentence_days (
  sentence_id INTEGER NOT NULL, day INTEGER NOT NULL, count INTEGER NOT NULL, said TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (sentence_id, day)
);
CREATE INDEX IF NOT EXISTS my_sentence_days_day ON my_sentence_days(day);
CREATE TABLE IF NOT EXISTS sentence_days_done (day INTEGER PRIMARY KEY, counted_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS daily_metrics (day INTEGER PRIMARY KEY, metrics TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS word_clarity (word TEXT PRIMARY KEY, unclear INTEGER NOT NULL, last_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS diction_words (word TEXT PRIMARY KEY, seen INTEGER NOT NULL DEFAULT 0, low INTEGER NOT NULL DEFAULT 0, last_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS chat_threads (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, thread_id INTEGER NOT NULL, at INTEGER NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL,
  note INTEGER NOT NULL DEFAULT 0, sources TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS chat_messages_thread ON chat_messages(thread_id, at);
CREATE TABLE IF NOT EXISTS daily_reports (day INTEGER PRIMARY KEY, created_at INTEGER NOT NULL, report TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS diction_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, text TEXT NOT NULL, uri TEXT,
  overall REAL, accuracy REAL, fluency REAL, completeness REAL, words TEXT,
  intonation INTEGER, stress INTEGER, pace INTEGER, summary TEXT, tips TEXT, error TEXT
);
CREATE TABLE IF NOT EXISTS study_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL UNIQUE, english TEXT NOT NULL, casual TEXT, better TEXT,
  count INTEGER NOT NULL DEFAULT 0, learned INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
`;

export const db: SQLiteDatabase = openDatabaseSync('appa.db');
db.execSync(SCHEMA);

// Columns added after the first release.
function addColumn(table: string, column: string, type: string) {
  const cols = db.getAllSync<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === column)) db.execSync(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}
addColumn('utterances', 'confidence', 'REAL');
addColumn('notes', 'todo', 'INTEGER NOT NULL DEFAULT 0');
addColumn('notes', 'due_at', 'INTEGER');
addColumn('notes', 'done_at', 'INTEGER');
addColumn('afat', 'better', 'TEXT');

const listeners = new Set<() => void>();

export function notify() {
  listeners.forEach((l) => l());
}

// Runs a synchronous read and re-runs it whenever notify() fires.
export function useQuery<T>(read: () => T): T {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const readRef = useRef(read);
  readRef.current = read;
  useEffect(() => {
    listeners.add(bump);
    return () => {
      listeners.delete(bump);
    };
  }, []);
  return readRef.current();
}

export function getKv(key: string): string | null {
  return db.getFirstSync<{ value: string }>('SELECT value FROM kv WHERE key = ?', [key])?.value ?? null;
}

export function setKv(key: string, value: string) {
  db.runSync('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
  notify();
}
