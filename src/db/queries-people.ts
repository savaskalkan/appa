// Reads for the people, voice naming and phrase screens. Synchronous, wrapped by useQuery() in components.
import { db } from './db';

// Newest conversations this person spoke in.
export function personConversations(personId: number, limit = 10) {
  return db.getAllSync<{ id: number; started_at: number; ended_at: number; title: string | null; mood: string | null }>(
    `SELECT DISTINCT c.id, c.started_at, c.ended_at, c.title, c.mood FROM conversations c
     JOIN utterances u ON u.conversation_id = c.id JOIN tracks t ON t.id = u.track_id
     WHERE t.person_id = ? ORDER BY c.started_at DESC LIMIT ?`,
    [personId, limit],
  );
}

// When this person was first heard (null if never).
export function personFirstHeard(personId: number): number | null {
  return (
    db.getFirstSync<{ at: number | null }>(
      'SELECT MIN(u.start_at) AS at FROM utterances u JOIN tracks t ON t.id = u.track_id WHERE t.person_id = ?',
      [personId],
    )?.at ?? null
  );
}

// One diarized voice (a speaker inside one recording): who it is now and its longest lines.
export function voiceDetail(trackId: string) {
  const track = db.getFirstSync<{ id: string; recording_id: string; n: number; is_me: number; talk_ms: number; person_id: number | null; person_name: string | null }>(
    `SELECT t.id, t.recording_id, t.n, t.is_me, t.talk_ms, t.person_id, p.name AS person_name
     FROM tracks t LEFT JOIN people p ON p.id = t.person_id WHERE t.id = ?`,
    [trackId],
  );
  if (!track) return null;
  const samples = db.getAllSync<{ id: number; text: string; start_at: number; end_at: number; uri: string; rec_start: number }>(
    `SELECT u.id, u.text, u.start_at, u.end_at, r.uri, r.started_at AS rec_start FROM utterances u
     JOIN recordings r ON r.id = u.recording_id WHERE u.track_id = ? ORDER BY LENGTH(u.text) DESC LIMIT 3`,
    [trackId],
  );
  const counts = db.getFirstSync<{ lines: number; convs: number }>(
    'SELECT COUNT(*) AS lines, COUNT(DISTINCT conversation_id) AS convs FROM utterances WHERE track_id = ?',
    [trackId],
  );
  return { track, samples, lines: counts?.lines ?? 0, conversations: counts?.convs ?? 0 };
}

export const translatedPhraseCount = () =>
  db.getFirstSync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM (SELECT s.id FROM my_sentences s JOIN my_sentence_days d ON d.sentence_id = s.id
     WHERE s.english IS NOT NULL GROUP BY s.id HAVING SUM(d.count) >= 2)`,
  )?.n ?? 0;
