// Speaker recognition with the user's own pyannoteAI key: voiceprints for me and named people,
// then each new recording is checked against them so its Deepgram speakers get names automatically.
import { File } from 'expo-file-system';
import { fetch } from 'expo/fetch';
import { clipOgg } from '../audio/ogg-read';
import { applyIdentity, markIdentified, recordingSpeech, recordingsToIdentify, saveVoiceprint, trackSpeech, voiceprints } from '../db/store-voice';
import { mapSpeakersToLabels } from './matching';
import type { Turn } from './transcript';
import { secret } from './settings';

const API = 'https://api.pyannote.ai/v1';
const MODEL = 'precision-2';
const MIN_SAMPLE_MS = 6_000;
const MAX_SAMPLE_MS = 30_000;
// pyannoteAI match confidence (0-100). At 50 other voices slipped in as me at 54-57; my own voice scores 65-90.
const MATCH_THRESHOLD = 60;

// A failure that belongs to one recording (bad audio, failed job), not to the key or the network.
class JobError extends Error {}

function apiKey() {
  const key = secret('pyannote');
  if (!key) throw new Error('pyannoteAI anahtarı yok. Ayarlar > Modeller ve anahtarlar.');
  return key;
}

async function call<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.ok) return res.json();
  const message = `pyannoteAI ${res.status}: ${(await res.text()).slice(0, 200)}`;
  // Key, credit, rate and server problems are retried later; other 4xx are about this request.
  throw [401, 402, 403, 429].includes(res.status) || res.status >= 500 ? new Error(message) : new JobError(message);
}

// Uploads audio to pyannoteAI's temporary storage (kept ~1-2 days) and returns its media:// url.
async function upload(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const media = `media://appa/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.ogg`;
  const { url } = await call<{ url: string }>('/media/input', { url: media });
  const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes });
  if (!res.ok) throw new Error(`pyannoteAI yükleme ${res.status}`);
  return media;
}

type Job<T> = { status: string; output?: T & { error?: string }; error?: string };

// Starts a job and polls it every 3 s for at most 5 minutes.
async function runJob<T>(path: string, body: object): Promise<T> {
  const { jobId } = await call<{ jobId: string }>(path, body);
  for (const until = Date.now() + 5 * 60_000; Date.now() < until; ) {
    await new Promise((r) => setTimeout(r, 3000));
    const job = await call<Job<T>>(`/jobs/${jobId}`);
    if (job.status === 'succeeded' && job.output) return job.output;
    if (job.status === 'failed' || job.status === 'canceled') throw new JobError(jobMessage(job.output?.error ?? job.error ?? job.status));
  }
  throw new JobError('pyannoteAI 5 dakikada sonuç vermedi.');
}

function jobMessage(detail: string) {
  if (/format|codec|decod|unsupported|invalid (audio|file|media)/i.test(detail)) {
    return `pyannoteAI bu ses dosyasının biçimini (Ogg Opus) okuyamadı: ${detail.slice(0, 160)}`;
  }
  return `pyannoteAI işi başarısız: ${detail.slice(0, 160)}`;
}

async function enroll(bytes: Uint8Array<ArrayBuffer>, label: string) {
  const url = await upload(bytes);
  const { voiceprint } = await runJob<{ voiceprint: string }>('/voiceprint', { url, model: MODEL });
  saveVoiceprint(label, voiceprint);
}

// The 25 s reading recorded from the pendant on the voice profile screen.
export async function enrollMe(ogg: Uint8Array<ArrayBuffer>): Promise<void> {
  await enroll(ogg, 'me');
}

// Builds a voiceprint from one diarized voice: its longest lines, cut out of the recording, up to 30 s.
export async function enrollFromTrack(trackId: string, label: string): Promise<void> {
  const lines = trackSpeech(trackId);
  const ranges: { fromMs: number; toMs: number }[] = [];
  let total = 0;
  for (const l of lines) {
    if (total >= MAX_SAMPLE_MS) break;
    ranges.push(l);
    total += l.toMs - l.fromMs;
  }
  if (total < MIN_SAMPLE_MS) throw new Error('Bu ses bu kayıtta çok az konuştu; ses izi için en az 6 saniye konuşma gerekiyor.');
  const bytes = await new File(lines[0].uri).bytes();
  await enroll(clipOgg(bytes, ranges, MAX_SAMPLE_MS), label);
}

// Who spoke when in one recording, by voiceprint: matched turns carry 'me' / 'person:<id>', the rest their
// diarization speaker. Used to split Deepgram's words by speaker (transcript.ts splitByTurns).
export async function identifyTurns(bytes: Uint8Array<ArrayBuffer>): Promise<Turn[]> {
  apiKey();
  const prints = voiceprints().slice(0, 50).map((v) => ({ label: v.label, voiceprint: v.voiceprint }));
  const url = await upload(bytes);
  const out = await runJob<{ identification: { start: number; end: number; match: string | null; diarizationSpeaker?: string }[] }>('/identify', {
    url, voiceprints: prints, matching: { threshold: MATCH_THRESHOLD, exclusive: true }, model: MODEL,
  });
  return out.identification.map((s) => ({ start: s.start, end: s.end, label: s.match ?? s.diarizationSpeaker ?? 'unknown' }));
}

export { JobError };

// Checks new recordings against all voiceprints and names their speakers. A recording that fails is
// marked with its error and skipped; a missing key or network failure throws for the caller to report.
export async function identifyPending(): Promise<void> {
  const pending = recordingsToIdentify();
  if (!pending.length) return;
  apiKey();
  const prints = voiceprints().slice(0, 50).map((v) => ({ label: v.label, voiceprint: v.voiceprint }));
  for (const rec of pending) {
    const speech = recordingSpeech(rec.id);
    const file = new File(rec.uri);
    if (!speech.length || !file.exists) {
      markIdentified(rec.id, speech.length ? 'Ses dosyası bulunamadı.' : null);
      continue;
    }
    try {
      const url = await upload(await file.bytes());
      const out = await runJob<{ identification: { start: number; end: number; match: string | null }[] }>('/identify', {
        url, voiceprints: prints, matching: { threshold: MATCH_THRESHOLD, exclusive: true }, model: MODEL,
      });
      const identified = out.identification.map((s) => ({ startMs: s.start * 1000, endMs: s.end * 1000, label: s.match }));
      applyIdentity(rec.id, mapSpeakersToLabels(speech, identified));
      markIdentified(rec.id, null);
    } catch (e) {
      if (!(e instanceof JobError)) throw e;
      markIdentified(rec.id, e.message);
    }
  }
}
