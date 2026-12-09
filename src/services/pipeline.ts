// Background work, one step at a time: transcribe new recordings, enrich finished conversations,
// correct and group my sentences, back up to the cloud. Each step is skipped when its key is missing.
import { conversation, conversationLines, conversationsToEnrich, pendingRecordings, sentenceGroups, sentencesToGroup } from '../db/queries';
import { ingestTranscript, saveAfat, saveAfatBetter, saveEnrichment, saveSentenceGroups, setRecordingStatus } from '../db/store';
import { afatWithoutBetter, conversationsForAfat } from '../db/queries-afat';
import { betterWordings, findAfat } from './afat';
import { groupSentences } from './sentences';
import { candidateGroups, planGroups } from './sentences-core';
import { analyzePendingVoiceMood } from './voicemood';
import { JobError, identifyPending, identifyTurns } from './voiceid';
import { hasVoiceprint, markIdentified } from '../db/store-voice';
import { askJson } from './claude';
import { transcribeOgg } from './deepgram';
import { parseDeepgram, splitByTurns } from './transcript';
import { File } from 'expo-file-system';
import { backupConfigured, runBackup } from './backup';
import { pref, secret } from './settings';
import { getKv, setKv } from '../db/db';

function reportError(step: string, e: unknown) {
  setKv('pipeline.error', `${step}: ${e instanceof Error ? e.message : String(e)}`);
}

export const MOODS = ['sakin', 'neşeli', 'gergin', 'yorgun', 'nötr'] as const;

let running = false;
let again = false;
let activeFile: string | null = null;

// The recorder tells us which file is still being written so we never transcribe it half-done.
export function setActiveFile(id: string | null) {
  activeFile = id;
}

export async function runPipeline() {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    do {
      again = false;
      if (getKv('pipeline.error')) setKv('pipeline.error', ''); // a step that still fails sets it again
      await transcribe();
      // Before summaries, so titles, notes and the afat check use the recognized names and the right "me".
      if (secret('pyannote')) await identifyPending().catch((e) => reportError('Ses izi', e));
      await enrich();
      await analyzeAfat();
      await groupMySentences();
      if (backupConfigured()) await runBackup().catch((e) => reportError('Yedek', e));
    } while (again);
  } finally {
    running = false;
  }
  runVoiceMood();
}

// Voice-tone results can take minutes per conversation, so this runs beside the main loop instead of in it.
let moodRunning = false;
async function runVoiceMood() {
  if (moodRunning) return;
  moodRunning = true;
  try {
    await analyzePendingVoiceMood();
  } catch (e) {
    reportError('Ses tonu', e);
  } finally {
    moodRunning = false;
  }
}

async function transcribe() {
  if (!secret('deepgram')) return;
  for (const r of pendingRecordings()) {
    if (r.id === activeFile) continue;
    setRecordingStatus(r.id, 'transcribing');
    try {
      const bytes = await new File(r.uri).bytes();
      const dg = await transcribeOgg(bytes);
      if (parseDeepgram(dg).length && secret('pyannote') && hasVoiceprint('me')) {
        try {
          // Deepgram writes the words, the voiceprints say whose they are (word by word).
          const { utterances, labels } = splitByTurns(dg, await identifyTurns(bytes));
          ingestTranscript(r.id, r.started_at, utterances, labels);
          markIdentified(r.id, null);
          continue;
        } catch (e) {
          // This file can't be identified: keep Deepgram's speakers. Key, credit or network: retry later.
          if (e instanceof JobError) markIdentified(r.id, e.message);
          else reportError('Ses izi', e);
        }
      }
      ingestTranscript(r.id, r.started_at, parseDeepgram(dg));
    } catch (e) {
      setRecordingStatus(r.id, 'error', e instanceof Error ? e.message : String(e));
    }
  }
}

const ENRICH_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'summary', 'mood', 'todos'],
  properties: {
    title: { type: 'string' },
    summary: { type: 'string' },
    mood: { type: 'string', enum: [...MOODS] },
    todos: { type: 'array', items: { type: 'string' } },
  },
};

async function enrich() {
  if (!secret('anthropic')) return;
  for (const { id } of conversationsToEnrich()) {
    const lines = conversationLines(id);
    if (!lines.length || !conversation(id)) continue;
    const transcript = lines.map((l) => `${l.speaker.name}: ${l.text}`).join('\n');
    try {
      const r = await askJson<{ title: string; summary: string; mood: string; todos: string[] }>(
        'Kullanıcının ("Sen") gün içindeki bir konuşmasının dökümünü alırsın. Türkçe yaz. title: 2-5 kelimelik başlık. ' +
          "summary: 2-3 cümlelik özet. mood: kullanıcının bu konuşmadaki baskın duygusu. todos: kullanıcının verdiği sözler veya yapması gereken işler, yoksa boş liste.",
        transcript,
        ENRICH_SCHEMA,
      );
      saveEnrichment(id, r.title, r.summary, r.mood, r.todos);
    } catch (e) {
      reportError('Özet', e);
      return; // try again on the next run
    }
  }
}

// Looks for the faults of the tongue in my lines once a conversation has been summarized (again).
async function analyzeAfat() {
  if (!secret('anthropic') || !pref.afat()) return;
  for (const { id } of conversationsForAfat()) {
    const lines = conversationLines(id);
    try {
      const found = await findAfat(lines.map((l) => ({ who: l.speaker.name, text: l.text, isMe: l.speaker.isMe })));
      saveAfat(id, found.map((f) => ({ utteranceId: lines[f.line].id, afet: f.afet, note: f.note, better: f.better, at: lines[f.line].at })));
    } catch (e) {
      reportError('Dilin âfetleri', e);
      return;
    }
  }
  for (let batch = 0; batch < 5; batch++) {
    const rows = afatWithoutBetter();
    if (!rows.length) return;
    try {
      const done = await betterWordings(rows);
      if (!done.length) return;
      saveAfatBetter(done.map((d) => ({ id: rows[d.i].id, better: d.better })));
    } catch (e) {
      reportError('Dilin âfetleri', e);
      return;
    }
  }
}

// Corrects my new sentences and groups the ones that mean the same thing (with their English), in batches.
async function groupMySentences() {
  if (!secret('anthropic')) return;
  for (let batch = 0; batch < 10; batch++) {
    const rows = sentencesToGroup();
    if (!rows.length) return;
    try {
      const offered = candidateGroups(rows, sentenceGroups());
      const plan = planGroups(rows.length, await groupSentences(rows, offered), new Set(offered.map((g) => g.id)));
      if (!plan.assign.length) return;
      saveSentenceGroups(rows, plan);
    } catch (e) {
      reportError('Cümleler', e); // retried on the next run
      return;
    }
  }
}
