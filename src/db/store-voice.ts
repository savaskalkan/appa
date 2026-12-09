// Voiceprints (pyannoteAI) and which recordings have been checked against them.
// Labels: 'me' for the user, 'person:<id>' for a named person.
import { db, notify } from './db';
import { rebuildPhrases } from './store';

db.execSync(`
CREATE TABLE IF NOT EXISTS voiceprints (label TEXT PRIMARY KEY, voiceprint TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS recording_identity (recording_id TEXT PRIMARY KEY, done_at INTEGER NOT NULL, error TEXT);
`);

export function saveVoiceprint(label: string, voiceprint: string) {
  db.runSync('INSERT OR REPLACE INTO voiceprints (label, voiceprint, created_at) VALUES (?, ?, ?)', [label, voiceprint, Date.now()]);
  notify();
}

export const voiceprints = () =>
  db.getAllSync<{ label: string; voiceprint: string; created_at: number }>('SELECT * FROM voiceprints ORDER BY created_at');

export const hasVoiceprint = (label: string) => !!db.getFirstSync('SELECT label FROM voiceprints WHERE label = ?', [label]);

// Removes a person and their voiceprint. Their conversations stay; their lines become an unnamed speaker.
export function deletePerson(personId: number) {
  db.withTransactionSync(() => {
    db.runSync('UPDATE tracks SET person_id = NULL WHERE person_id = ?', [personId]);
    db.runSync('DELETE FROM voiceprints WHERE label = ?', [`person:${personId}`]);
    db.runSync('DELETE FROM people WHERE id = ?', [personId]);
  });
  notify();
}

export function markIdentified(recordingId: string, error: string | null) {
  db.runSync('INSERT OR REPLACE INTO recording_identity (recording_id, done_at, error) VALUES (?, ?, ?)', [recordingId, Date.now(), error]);
  notify();
}

// Transcribed recordings not yet checked against the voiceprints (none while no voiceprint exists).
export const recordingsToIdentify = () =>
  db.getAllSync<{ id: string; uri: string; started_at: number }>(
    `SELECT r.id, r.uri, r.started_at FROM recordings r
     WHERE r.status = 'done' AND EXISTS (SELECT 1 FROM voiceprints)
       AND NOT EXISTS (SELECT 1 FROM recording_identity i WHERE i.recording_id = r.id)
     ORDER BY r.started_at DESC LIMIT 5`,
  );

// Every line of a recording with its Deepgram speaker, in ms from the recording start.
export const recordingSpeech = (recordingId: string) =>
  db.getAllSync<{ speaker: number; startMs: number; endMs: number }>(
    `SELECT t.n AS speaker, u.start_at - r.started_at AS startMs, u.end_at - r.started_at AS endMs
     FROM utterances u JOIN tracks t ON t.id = u.track_id JOIN recordings r ON r.id = u.recording_id
     WHERE u.recording_id = ? ORDER BY u.start_at`,
    [recordingId],
  );

// One voice's lines, longest first, with the file they are in (for cutting an enrollment sample).
export const trackSpeech = (trackId: string) =>
  db.getAllSync<{ uri: string; fromMs: number; toMs: number }>(
    `SELECT r.uri, u.start_at - r.started_at AS fromMs, u.end_at - r.started_at AS toMs
     FROM utterances u JOIN recordings r ON r.id = u.recording_id
     WHERE u.track_id = ? ORDER BY u.end_at - u.start_at DESC`,
    [trackId],
  );

// Writes recognized voices onto one recording's speaker tracks (speaker n -> label).
export function applyIdentity(recordingId: string, map: Map<number, string>) {
  const meBefore = myTracks(recordingId);
  const tracks = db.getAllSync<{ id: string; n: number }>('SELECT id, n FROM tracks WHERE recording_id = ?', [recordingId]);
  db.withTransactionSync(() => {
    const me = [...map.entries()].find(([, label]) => label === 'me');
    if (me) db.runSync('UPDATE tracks SET is_me = (n = ?), person_id = CASE WHEN n = ? THEN NULL ELSE person_id END WHERE recording_id = ?', [me[0], me[0], recordingId]);
    // My voiceprint did not match anyone here: the "longest talker" guess was someone else.
    else if (hasVoiceprint('me')) db.runSync('UPDATE tracks SET is_me = 0 WHERE recording_id = ?', [recordingId]);
    for (const t of tracks) {
      const personId = Number(map.get(t.n)?.match(/^person:(\d+)$/)?.[1]);
      if (!personId || !db.getFirstSync('SELECT id FROM people WHERE id = ?', [personId])) continue;
      db.runSync('UPDATE tracks SET person_id = ?, is_me = 0 WHERE id = ?', [personId, t.id]);
    }
  });
  if (myTracks(recordingId) !== meBefore) {
    // Only my lines are checked for the faults of the tongue and counted as my phrases.
    db.runSync('DELETE FROM afat_runs WHERE conversation_id IN (SELECT DISTINCT conversation_id FROM utterances WHERE recording_id = ?)', [recordingId]);
    rebuildPhrases();
  }
  notify();
}

const myTracks = (recordingId: string) =>
  db.getAllSync<{ id: string }>('SELECT id FROM tracks WHERE recording_id = ? AND is_me = 1 ORDER BY id', [recordingId]).map((t) => t.id).join(',');
