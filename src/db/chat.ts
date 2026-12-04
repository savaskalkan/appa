// Chat threads with the assistant. "Yeni sohbet" starts a thread; old ones stay listed and can be reopened.
import { db, getKv, notify, setKv } from './db';
import type { Exchange } from '../services/assistant';

export type Thread = { id: number; title: string; updated_at: number; n: number };

const CURRENT = 'assistant.thread';

// One-time move of the single history kept in kv before threads existed.
function migrateOldHistory() {
  const old = getKv('assistant.history');
  if (!old) return;
  const list = (JSON.parse(old) as Exchange[]).slice().reverse();
  if (list.length) {
    const id = db.runSync('INSERT INTO chat_threads (title, created_at, updated_at) VALUES (?, ?, ?)', [
      titleOf(list[0].question), list[0].at, list[list.length - 1].at,
    ]).lastInsertRowId;
    for (const x of list) insert(id, x);
    setKv(CURRENT, String(id));
  }
  db.runSync("DELETE FROM kv WHERE key = 'assistant.history'");
}

const titleOf = (q: string) => (q.length > 48 ? `${q.slice(0, 47).trim()}…` : q);

function insert(threadId: number, x: Exchange) {
  db.runSync('INSERT INTO chat_messages (thread_id, at, question, answer, note, sources) VALUES (?, ?, ?, ?, ?, ?)', [
    threadId, x.at, x.question, x.answer, x.note ? 1 : 0, JSON.stringify(x.sources),
  ]);
}

export function currentThread(): number | null {
  const id = Number(getKv(CURRENT) ?? 0);
  return id && db.getFirstSync('SELECT 1 FROM chat_threads WHERE id = ?', [id]) ? id : null;
}

// Clears the screen for a new thread; the thread row is made with its first question.
export function startNewThread() {
  setKv(CURRENT, '');
}

export function openThread(id: number) {
  setKv(CURRENT, String(id));
}

export function threads(): Thread[] {
  return db.getAllSync<Thread>(
    `SELECT t.id, t.title, t.updated_at, COUNT(m.id) AS n FROM chat_threads t LEFT JOIN chat_messages m ON m.thread_id = t.id
     GROUP BY t.id ORDER BY t.updated_at DESC`,
  );
}

export function deleteThread(id: number) {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM chat_messages WHERE thread_id = ?', [id]);
    db.runSync('DELETE FROM chat_threads WHERE id = ?', [id]);
  });
  if (getKv(CURRENT) === String(id)) setKv(CURRENT, '');
  notify();
}

// Oldest first.
export function messages(threadId: number | null): Exchange[] {
  if (!threadId) return [];
  return db
    .getAllSync<{ at: number; question: string; answer: string; note: number; sources: string }>(
      'SELECT at, question, answer, note, sources FROM chat_messages WHERE thread_id = ? ORDER BY at',
      [threadId],
    )
    .map((r) => ({ at: r.at, question: r.question, answer: r.answer, note: !!r.note, sources: JSON.parse(r.sources) }));
}

// Adds an exchange to the open thread, starting one if needed.
export function remember(x: Exchange) {
  let id = currentThread();
  if (!id) {
    id = db.runSync('INSERT INTO chat_threads (title, created_at, updated_at) VALUES (?, ?, ?)', [titleOf(x.question), x.at, x.at]).lastInsertRowId;
    setKv(CURRENT, String(id));
  }
  insert(id, x);
  db.runSync('UPDATE chat_threads SET updated_at = ? WHERE id = ?', [x.at, id]);
  notify();
}

migrateOldHistory();
