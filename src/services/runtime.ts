// One app-wide runtime: pendant connection, live recording, pendant storage sync, button assistant
// and the background pipeline. Screens read it with useRuntime().
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import * as Speech from 'expo-speech';
import { OmiDevice, DeviceStatus } from '../omi/device';
import { RingSync } from '../omi/ring';
import { Recorder, recordingsDir, writeOggFile } from '../audio/recorder';
import { OggOpusWriter } from '../audio/ogg-opus';
import { addRecording, relinkRecordings, retryFailedRecordings } from '../db/store';
import { runPipeline, setActiveFile } from './pipeline';
import { transcribeOgg } from './deepgram';
import { parseDeepgram } from './transcript';
import { ask, Exchange } from './assistant';
import { loadSecrets, pref, secret } from './settings';
import { LiveListener } from './live';
import { initAlerts, pendantBattery, pendantHeartbeat } from './alerts';

export type AssistantState = 'idle' | 'listening' | 'thinking' | 'speaking';

export type RuntimeState = {
  status: DeviceStatus;
  detail?: string;
  deviceName: string | null;
  battery: number | null;
  sessionSeconds: number;
  lost: number;
  levels: number[];
  assistant: AssistantState;
  heard: string | null;
  lastExchange: Exchange | null;
  sync: { done: number; total: number; startedAt: number } | null;
  syncError: string | null;
  liveLines: { at: number; text: string }[];
  liveInterim: string | null;
};

let state: RuntimeState = {
  status: 'idle', deviceName: null, battery: null, sessionSeconds: 0, lost: 0, levels: [],
  assistant: 'idle', heard: null, lastExchange: null, sync: null, syncError: null, liveLines: [], liveInterim: null,
};
const listeners = new Set<() => void>();

function set(patch: Partial<RuntimeState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useRuntime(): RuntimeState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

const recorder = new Recorder((file) => {
  addRecording(file.id, file.uri, file.startedAt, file.durationMs, 'live');
  setActiveFile(recorder.activeId);
  runPipeline();
});

let question: { frames: Uint8Array[]; timer: ReturnType<typeof setTimeout> } | null = null;
let capture: { frames: Uint8Array[]; done: (bytes: Uint8Array<ArrayBuffer>) => void } | null = null;

export function oggFromFrames(frames: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const writer = new OggOpusWriter(16000);
  const parts = [writer.header(), ...frames.map((f) => writer.push(f)).filter((p): p is Uint8Array => !!p), writer.flush(true)!];
  const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((off, p) => (bytes.set(p, off), off + p.length), 0);
  return bytes;
}

// Open-ended pendant recording for the diction coach: start, read, stop. Capped at 30 s (Azure's limit).
let manual: Uint8Array[] | null = null;

export function startCapture(): boolean {
  if (state.status !== 'connected') return false;
  manual = [];
  return true;
}

export function stopCapture(): Uint8Array<ArrayBuffer> | null {
  const frames = manual;
  manual = null;
  return frames?.length ? oggFromFrames(frames) : null;
}

export const captureSeconds = () => (manual ? manual.length * 0.02 : 0);

// Records `ms` of pendant audio into an Ogg Opus buffer (used for the voice profile). Needs a connected pendant.
export function captureAudio(ms: number): Promise<Uint8Array<ArrayBuffer>> {
  if (state.status !== 'connected') return Promise.reject(new Error('Kolye bağlı değil.'));
  return new Promise((resolve) => {
    const frames: Uint8Array[] = [];
    capture = { frames, done: resolve };
    setTimeout(() => {
      capture = null;
      resolve(oggFromFrames(frames));
    }, ms);
  });
}

// Streams speech bursts to Deepgram live for the live view and the "appa" wake word.
const live = new LiveListener(() => secret('deepgram'), {
  onText: (final, interim) => {
    if (final) set({ liveLines: [...state.liveLines, { at: Date.now(), text: final }].slice(-30), liveInterim: null });
    else set({ liveInterim: interim });
  },
  onWake: (q) => askQuestion(q),
  canWake: () => state.assistant === 'idle',
});

const device = new OmiDevice({
  onStatus: (status, detail) => set({ status, detail, deviceName: device.name }),
  onBattery: (battery) => {
    set({ battery });
    pendantBattery(battery);
  },
  onFrame: (frame) => {
    recorder.write(frame);
    pendantHeartbeat();
    setActiveFile(recorder.activeId);
    question?.frames.push(frame);
    capture?.frames.push(frame);
    if (manual && manual.length < 1500) manual.push(frame); // 1500 frames = 30 s
    if (pref.live()) live.push(frame);
  },
  onStreamEnd: () => {
    recorder.close();
    live.stop();
  },
  onButton: (event) => {
    if (event === 1) toggleListening();
  },
  onConnected: () => setTimeout(syncPendant, 3000),
});

let started = false;

export async function startRuntime() {
  if (started) return;
  started = true;
  relinkRecordings(recordingsDir.uri);
  await loadSecrets();
  await initAlerts();
  retryFailedRecordings();
  device.start();
  setInterval(() => {
    set({ sessionSeconds: Math.round(recorder.sessionFrames * 0.02), lost: device.lostPackets, levels: [...recorder.levels] });
  }, 500);
  setInterval(runPipeline, 60_000);
  // iOS pauses timers in the background; catch up whenever the app comes back.
  AppState.addEventListener('change', (s) => {
    if (s === 'active') runPipeline();
  });
  runPipeline();
}

export const connectDevice = () => device.start();
export const forgetDevice = () => device.forget();

// Ends the current 15-minute file now so it gets transcribed right away.
export function flushRecording() {
  recorder.close();
  setActiveFile(null);
  runPipeline();
}

export async function syncPendant() {
  const ble = device.connected;
  if (!ble || state.sync) return;
  const startedAt = Date.now();
  let shownAt = 0;
  set({ sync: { done: 0, total: 0, startedAt }, syncError: null });
  try {
    // Progress arrives with every BLE packet; re-rendering the screens that often slows the transfer itself.
    const progress = (done: number, total: number) => {
      const now = Date.now();
      if (now - shownAt < 1000 && done > 0 && done < total) return;
      shownAt = now;
      set({ sync: { done, total, startedAt } });
    };
    await new RingSync(ble, progress).run(async (segments) => {
      for (const seg of segments) {
        if (!seg.frames.length) continue;
        const file = writeOggFile(seg.startedAtMs, seg.frames, 'kolye_');
        addRecording(file.id, file.uri, file.startedAt, file.durationMs, 'device');
      }
    });
    runPipeline();
  } catch (e) {
    set({ syncError: e instanceof Error ? e.message : String(e) });
  } finally {
    set({ sync: null });
  }
}

// Minutes left in a pendant transfer, from the speed so far; null until there is enough to measure.
export function syncMinutesLeft(sync: RuntimeState['sync']): number | null {
  if (!sync?.total || !sync.done) return null;
  const elapsed = Date.now() - sync.startedAt;
  if (elapsed < 10_000) return null;
  return Math.max(1, Math.ceil(((sync.total - sync.done) * elapsed) / sync.done / 60_000));
}

// ---- Assistant: tap the pendant (or the mic button), speak, tap again ----

export function toggleListening() {
  if (state.assistant === 'listening') finishListening();
  else if (state.assistant === 'idle' || state.assistant === 'speaking') startListening();
}

function startListening() {
  Speech.stop();
  if (state.status !== 'connected') return;
  device.buzz(1);
  question = { frames: [], timer: setTimeout(finishListening, 20_000) };
  set({ assistant: 'listening', heard: null });
}

async function finishListening() {
  if (!question) return;
  clearTimeout(question.timer);
  const frames = question.frames;
  question = null;
  device.buzz(1);
  set({ assistant: 'thinking' });
  try {
    const text = parseDeepgram(await transcribeOgg(oggFromFrames(frames))).map((u) => u.text).join(' ').trim();
    if (!text) {
      set({ assistant: 'idle', heard: 'Bir şey duyamadım.' });
      return;
    }
    await askQuestion(text);
  } catch (e) {
    set({ assistant: 'idle', heard: e instanceof Error ? e.message : String(e) });
  }
}

export async function askQuestion(text: string, speak = true) {
  set({ assistant: 'thinking', heard: text });
  try {
    const exchange = await ask(text);
    set({ lastExchange: exchange, assistant: speak ? 'speaking' : 'idle' });
    if (speak) {
      Speech.speak(exchange.answer, {
        language: 'tr-TR',
        onDone: () => set({ assistant: 'idle' }),
        onStopped: () => set({ assistant: 'idle' }),
        onError: () => set({ assistant: 'idle' }),
      });
    }
    return exchange;
  } catch (e) {
    set({ assistant: 'idle', heard: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

export function stopSpeaking() {
  Speech.stop();
  set({ assistant: 'idle' });
}
