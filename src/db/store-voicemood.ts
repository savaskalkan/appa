// Voice-tone results (Behavioral Signals) per conversation: writes and the reads screens use.
import { db, notify } from './db';
import { DAY_MS, dayStart } from './queries';
import { EMOTIONS, EmotionShares } from '../services/voicemood-core';

db.execSync(`CREATE TABLE IF NOT EXISTS voice_mood (
  conversation_id INTEGER PRIMARY KEY, analyzed_at INTEGER NOT NULL, seconds REAL, emotions TEXT, energy REAL, raw TEXT, error TEXT
)`);

export type VoiceMood = { analyzedAt: number; seconds: number | null; emotions: EmotionShares | null; energy: number | null; error: string | null };

// An empty result (too little of my speech) still marks the conversation as done.
export function saveVoiceMood(
  conversationId: number,
  r: { seconds?: number | null; emotions?: EmotionShares | null; energy?: number | null; raw?: string | null; error?: string | null } = {},
) {
  db.runSync('INSERT OR REPLACE INTO voice_mood (conversation_id, analyzed_at, seconds, emotions, energy, raw, error) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    conversationId, Date.now(), r.seconds ?? null, r.emotions ? JSON.stringify(r.emotions) : null, r.energy ?? null, r.raw ?? null, r.error ?? null,
  ]);
  notify();
}

export function conversationsForVoiceMood() {
  return db.getAllSync<{ id: number }>(
    `SELECT c.id FROM conversations c LEFT JOIN voice_mood v ON v.conversation_id = c.id
     WHERE c.enriched_at IS NOT NULL AND v.conversation_id IS NULL ORDER BY c.ended_at DESC LIMIT 3`,
  );
}

// The recording that holds most of my talk in a conversation, with my lines as ms ranges from its start.
export function myVoiceClipPlan(conversationId: number) {
  const rec = db.getFirstSync<{ id: string; uri: string; started_at: number }>(
    `SELECT r.id, r.uri, r.started_at FROM utterances u JOIN tracks t ON t.id = u.track_id JOIN recordings r ON r.id = u.recording_id
     WHERE u.conversation_id = ? AND t.is_me = 1 GROUP BY r.id ORDER BY SUM(u.end_at - u.start_at) DESC LIMIT 1`,
    [conversationId],
  );
  if (!rec) return null;
  const ranges = db
    .getAllSync<{ start_at: number; end_at: number }>(
      `SELECT u.start_at, u.end_at FROM utterances u JOIN tracks t ON t.id = u.track_id
       WHERE u.conversation_id = ? AND u.recording_id = ? AND t.is_me = 1 ORDER BY u.start_at`,
      [conversationId, rec.id],
    )
    .map((u) => ({ fromMs: u.start_at - rec.started_at, toMs: u.end_at - rec.started_at }));
  return { uri: rec.uri, ranges, myMs: ranges.reduce((a, r) => a + r.toMs - r.fromMs, 0) };
}

type Row = { analyzed_at: number; seconds: number | null; emotions: string | null; energy: number | null; error: string | null };

export function voiceMoodFor(conversationId: number): VoiceMood | null {
  const r = db.getFirstSync<Row>('SELECT analyzed_at, seconds, emotions, energy, error FROM voice_mood WHERE conversation_id = ?', [conversationId]);
  if (!r) return null;
  return { analyzedAt: r.analyzed_at, seconds: r.seconds, emotions: r.emotions ? JSON.parse(r.emotions) : null, energy: r.energy, error: r.error };
}

// Emotion shares across conversations since `since`, weighted by how many seconds each one measured.
export function voiceMoodSplit(since = Date.now() - 7 * DAY_MS): { emotions: EmotionShares; seconds: number; conversations: number } | null {
  const rows = db.getAllSync<{ seconds: number; emotions: string }>(
    `SELECT v.seconds, v.emotions FROM voice_mood v JOIN conversations c ON c.id = v.conversation_id
     WHERE c.started_at >= ? AND v.emotions IS NOT NULL AND v.seconds > 0`,
    [since],
  );
  const total: EmotionShares = { happy: 0, neutral: 0, sad: 0, angry: 0 };
  let seconds = 0;
  for (const r of rows) {
    const e = JSON.parse(r.emotions) as EmotionShares;
    for (const k of EMOTIONS) total[k] += (e[k] ?? 0) * r.seconds;
    seconds += r.seconds;
  }
  if (!seconds) return null;
  for (const k of EMOTIONS) total[k] /= seconds;
  return { emotions: total, seconds, conversations: rows.length };
}

// Seconds-weighted average energy (0..1) per day for the last `days` days, oldest first; null without data.
export function energyByDay(days = 7): { label: string; energy: number | null }[] {
  const labels = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  return Array.from({ length: days }, (_, k) => {
    const from = dayStart() - (days - 1 - k) * DAY_MS;
    const r = db.getFirstSync<{ e: number | null }>(
      `SELECT SUM(v.energy * COALESCE(v.seconds, 1)) / SUM(COALESCE(v.seconds, 1)) AS e
       FROM voice_mood v JOIN conversations c ON c.id = v.conversation_id
       WHERE v.energy IS NOT NULL AND c.started_at >= ? AND c.started_at < ?`,
      [from, from + DAY_MS],
    );
    return { label: labels[new Date(from).getDay()], energy: r?.e ?? null };
  });
}
