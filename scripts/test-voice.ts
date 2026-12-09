// Voiceprint storage and applying recognized voices to tracks, against in-memory SQLite (no network).
import { addRecording, createPerson, ingestTranscript, saveAfat } from '../src/db/store';
import { applyIdentity, deletePerson, hasVoiceprint, markIdentified, recordingSpeech, recordingsToIdentify, saveVoiceprint, trackSpeech, voiceprints } from '../src/db/store-voice';
import { rankedPhrases } from '../src/db/queries';
import { mapSpeakersToLabels } from '../src/services/matching';
import { db } from '../src/db/db';
import type { Utterance } from '../src/services/transcript';

const fail = (m: string, v?: unknown) => { console.error('FAIL', m, JSON.stringify(v)); process.exit(1); };
const u = (speaker: number, s: number, e: number, text: string): Utterance => ({ speaker, startMs: s * 1000, endMs: e * 1000, text, words: text.split(' ').length, pauseMs: 0, fillers: {}, confidence: 0.9, unclear: [] });
const track = (id: string) => db.getFirstSync<{ is_me: number; person_id: number | null }>('SELECT is_me, person_id FROM tracks WHERE id = ?', [id])!;

const T = new Date().setHours(10, 0, 0, 0);
// Speaker 0 talks most, so it is guessed as me; really speaker 1 is me and speaker 0 is Elif.
addRecording('v1', 'file:///v1.ogg', T, 900_000, 'live');
ingestTranscript('v1', T, [
  u(0, 0, 12, 'Toplantıyı yarına alalım mı acaba.'),
  u(1, 13, 18, 'Bir saniye, hemen bakıyorum.'),
  u(0, 19, 30, 'Toplantıyı yarına alalım mı acaba.'),
]);
addRecording('v2', 'file:///v2.ogg', T + 900_000, 900_000, 'live');
ingestTranscript('v2', T + 900_000, [u(0, 0, 5, 'Merhaba.')]);

if (recordingsToIdentify().length !== 0) fail('nothing to identify without voiceprints', recordingsToIdentify());
saveVoiceprint('me', 'vp-me');
const elif = createPerson('Elif');
saveVoiceprint(`person:${elif}`, 'vp-elif');
saveVoiceprint('me', 'vp-me-2'); // re-recording replaces
if (voiceprints().length !== 2 || !hasVoiceprint('me') || hasVoiceprint('person:999')) fail('voiceprints', voiceprints());
if (voiceprints().find((v) => v.label === 'me')?.voiceprint !== 'vp-me-2') fail('voiceprint replaced');

const queue = recordingsToIdentify().map((r) => r.id);
if (queue.join() !== 'v2,v1') fail('identify queue newest first', queue);

// Times relative to the recording start, speaker = Deepgram n.
const speech = recordingSpeech('v1');
if (speech.length !== 3 || speech[1].speaker !== 1 || speech[1].startMs !== 13_000 || speech[1].endMs !== 18_000) fail('recording speech', speech);
const sample = trackSpeech('v1:0');
if (sample.length !== 2 || sample[0].fromMs !== 0 || sample[0].toMs !== 12_000 || sample[0].uri !== 'file:///v1.ogg') fail('track speech longest first', sample);

// Identification output (pyannote seconds already in ms) mapped onto the Deepgram speakers.
const map = mapSpeakersToLabels(speech, [
  { startMs: 0, endMs: 12_500, label: `person:${elif}` },
  { startMs: 12_800, endMs: 18_000, label: 'me' },
  { startMs: 19_000, endMs: 30_000, label: `person:${elif}` },
]);
if (map.get(1) !== 'me' || map.get(0) !== `person:${elif}`) fail('speaker map', [...map]);

const conv = db.getFirstSync<{ id: number }>('SELECT conversation_id AS id FROM utterances WHERE recording_id = ?', ['v1'])!.id;
const afatRun = () => !!db.getFirstSync('SELECT 1 FROM afat_runs WHERE conversation_id = ?', [conv]);
const phraseCount = (norm: string) => db.getFirstSync<{ count: number }>("SELECT count FROM phrases WHERE kind = 'sentence' AND norm = ?", [norm])?.count ?? 0;
saveAfat(conv, []);
if (!afatRun()) fail('afat run should exist before identity');
if (rankedPhrases('sentence')[0]?.norm !== 'toplantıyı yarına alalım mı acaba') fail('guessed me phrases', rankedPhrases('sentence'));

applyIdentity('v1', map);
if (track('v1:1').is_me !== 1 || track('v1:1').person_id !== null) fail('speaker 1 is me', track('v1:1'));
if (track('v1:0').is_me !== 0 || track('v1:0').person_id !== elif) fail('speaker 0 is Elif', track('v1:0'));
if (phraseCount('toplantıyı yarına alalım mı acaba') !== 0 || phraseCount('bir saniye hemen bakıyorum') !== 1) fail('phrases not rebuilt', db.getAllSync('SELECT * FROM phrases'));
if (afatRun()) fail('afat run not cleared after me changed');

// Same result again: "me" unchanged, so afat runs stay.
saveAfat(conv, []);
applyIdentity('v1', map);
if (!afatRun()) fail('afat run cleared although me did not change');

// Unknown person ids are ignored; my voiceprint exists but did not match, so the guessed me is dropped.
applyIdentity('v2', new Map([[0, 'person:999']]));
if (track('v2:0').person_id !== null || track('v2:0').is_me !== 0) fail('unknown person ignored, guess dropped', track('v2:0'));

markIdentified('v1', null);
markIdentified('v2', 'pyannoteAI işi başarısız: x');
if (recordingsToIdentify().length !== 0) fail('identified recordings leave the queue', recordingsToIdentify());

// Deleting a person drops them and their voiceprint; their tracks stay as an unnamed speaker.
const tracksOf = (pid: number) => db.getAllSync('SELECT id FROM tracks WHERE person_id = ?', [pid]).length;
if (!tracksOf(elif)) fail('elif has tracks before delete');
deletePerson(elif);
if (tracksOf(elif) || hasVoiceprint(`person:${elif}`) || db.getFirstSync('SELECT id FROM people WHERE id = ?', [elif])) fail('person deleted');
if (!hasVoiceprint('me') || !db.getFirstSync("SELECT id FROM tracks WHERE id = 'v1:0'")) fail('other voiceprints and tracks kept');

console.log('voice ok');
