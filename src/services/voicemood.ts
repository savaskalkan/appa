// Measures the emotion and energy of MY voice with the user's own Behavioral Signals key.
// Only my lines are sent (one recording per conversation, at most 60 s) because the API bills per minute.
import { File } from 'expo-file-system';
import { fetch } from 'expo/fetch';
import { getNetworkStateAsync } from 'expo-network';
import { clipOgg } from '../audio/ogg-read';
import { conversationsForVoiceMood, myVoiceClipPlan, saveVoiceMood } from '../db/store-voicemood';
import { BsResult, multipartBody, summarizeResults } from './voicemood-core';
import { pref, secret } from './settings';

export { summarizeResults, topEmotion, EMOTION_LABEL, EMOTIONS } from './voicemood-core';
export type { BsResult, Emotion, EmotionShares, VoiceSummary } from './voicemood-core';

const BASE = 'https://api.behavioralsignals.com/v5/clients';
const MAX_MS = 60_000;
const MIN_MS = 8_000;
const POLL_MS = 4_000;
const TIMEOUT_MS = 5 * 60_000;

// Problems that are not about one conversation (no network, bad key, no credits): the caller reports them.
class StopError extends Error {}

type Process = { pid: number; status: number; statusmsg?: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call(cid: string, token: string, path: string, init: { method?: string; headers?: Record<string, string>; body?: Uint8Array<ArrayBuffer> } = {}) {
  let res: Awaited<ReturnType<typeof fetch>>;
  try {
    res = await fetch(`${BASE}/${encodeURIComponent(cid)}${path}`, {
      method: init.method ?? 'GET',
      headers: { 'X-Auth-Token': token, Accept: 'application/json', ...init.headers },
      body: init.body,
    });
  } catch (e) {
    throw new StopError(`Behavioral Signals'e ulaşılamadı: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (res.status === 401 || res.status === 403) throw new StopError(`Behavioral Signals anahtarı geçersiz (${res.status}). Ayarlar > Modeller ve anahtarlar.`);
  if (res.status === 402) throw new StopError('Behavioral Signals kredisi bitti');
  if (!res.ok) throw new Error(`Behavioral Signals ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

async function submit(cid: string, token: string, conversationId: number, audio: Uint8Array): Promise<Process> {
  const boundary = `appa${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  const body = multipartBody(
    boundary,
    { name: `appa-konusma-${conversationId}`, embeddings: 'false', skipDiarization: 'true' },
    { field: 'file', filename: `konusma-${conversationId}.ogg`, type: 'audio/ogg', bytes: audio },
  );
  return call(cid, token, '/processes/audio', { method: 'POST', headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` }, body });
}

async function waitForResults(cid: string, token: string, process: Process): Promise<BsResult[]> {
  const deadline = Date.now() + TIMEOUT_MS;
  let p = process;
  while (p.status === 0 || p.status === 1) {
    if (Date.now() > deadline) throw new Error('Behavioral Signals zamanında sonuç vermedi.');
    await sleep(POLL_MS);
    p = await call(cid, token, `/processes/${p.pid}`);
  }
  if (p.status === -2) throw new StopError('Behavioral Signals kredisi bitti');
  if (p.status !== 2) {
    throw new Error(`Behavioral Signals sesi işleyemedi (${p.statusmsg ?? p.status}). Ogg Opus biçimi desteklenmiyor olabilir.`);
  }
  const r = await call(cid, token, `/processes/${p.pid}/results`);
  return (r?.results ?? []) as BsResult[];
}

async function analyzeConversation(cid: string, token: string, conversationId: number) {
  const plan = myVoiceClipPlan(conversationId);
  if (!plan || plan.myMs < MIN_MS) return saveVoiceMood(conversationId); // too little of my speech: skip quietly
  const clip = clipOgg(await new File(plan.uri).bytes(), plan.ranges, MAX_MS);
  const results = await waitForResults(cid, token, await submit(cid, token, conversationId, clip));
  const summary = summarizeResults(results);
  saveVoiceMood(conversationId, {
    seconds: summary.seconds || Math.min(plan.myMs, MAX_MS) / 1000,
    emotions: summary.seconds ? summary.emotions : null,
    energy: summary.energy,
    raw: JSON.stringify(results),
    error: summary.seconds || summary.energy !== null ? null : 'Behavioral Signals bu ses için sonuç döndürmedi.',
  });
}

// Analyzes up to 3 summarized conversations. Throws only for problems that are not about one conversation
// (no network, invalid key, no credits) so the caller can report them; those conversations stay queued.
export async function analyzePendingVoiceMood(): Promise<void> {
  const cid = secret('bsCid');
  const token = secret('bsToken');
  if (!cid || !token || !pref.voiceMood()) return;
  const queue = conversationsForVoiceMood();
  if (!queue.length) return;
  const net = await getNetworkStateAsync();
  if (net.isConnected === false || net.isInternetReachable === false) throw new Error('İnternet bağlantısı yok');
  for (const { id } of queue) {
    try {
      await analyzeConversation(cid, token, id);
    } catch (e) {
      if (e instanceof StopError) throw e;
      saveVoiceMood(id, { error: e instanceof Error ? e.message : String(e) });
    }
  }
}
