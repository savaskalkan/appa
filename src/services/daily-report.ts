// The evening report, made when I ask. Claude reads the whole day (my lines and the other side), the speech
// metrics, diction and tone measured on my own voice, and scores six areas; every shortcoming comes as my own
// sentence, why it is a problem and what I could have said instead. Plus strengths with quotes, and tasks
// that roll over until checked (at most five open), and a check of how the open tasks went.
import { useSyncExternalStore } from 'react';
import { File } from 'expo-file-system';
import { DAY_MS, lineAudio, speechStats } from '../db/queries';
import { afatOfDay, coachTasks, dayLinesForReport, missingReportDays, myInterruptions, myLinesOfDay, saveReport } from '../db/reports';
import { recordDictionWords, weakWords } from '../db/diction';
import { MAX_COACH_TASKS, addCoachTasks } from '../db/store';
import { clipOgg } from '../audio/ogg-read';
import { afetById } from './afat';
import { askJson } from './claude';
import { assessPronunciation, coachIntonation } from './diction';
import { LOW_WORD_SCORE, isContentWord } from './diction-core';
import { secret } from './settings';
import { DailyReport, DictionDay, REPORT_SCHEMA, REPORT_SYSTEM, Area, Strength, ToneMoment, normalizeReport, pickClips, reportPrompt, speechMetrics, transcriptForReport, weightedMean } from './report-core';

const time = (t: number) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

async function clipOf(lineId: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const ref = lineAudio(lineId);
  if (!ref) return null;
  const file = new File(ref.uri);
  if (!file.exists) return null;
  return clipOgg(await file.bytes(), [{ fromMs: ref.fromMs, toMs: ref.toMs }], 30_000) as Uint8Array<ArrayBuffer>;
}

// Azure on a few clips of my day, gpt-audio on the longest. Failures are kept as notes, not thrown.
async function measureDiction(day: number, onStep: (s: string) => void): Promise<DictionDay | null> {
  if (!secret('azure')) return null;
  const lines = myLinesOfDay(day);
  const clips = pickClips(lines, 6);
  const out: DictionDay = { clips: 0, seconds: 0, accuracy: null, fluency: null, overall: null, lowWords: [], intonation: null, stress: null, pace: null, coach: null, errors: [] };
  const scored: { accuracy: number; fluency: number; overall: number; weight: number }[] = [];
  const low = new Set<string>();
  for (const [i, c] of clips.entries()) {
    onStep(`Diksiyon ölçülüyor (${i + 1}/${clips.length})`);
    try {
      const ogg = await clipOf(c.id);
      if (!ogg) continue;
      const p = await assessPronunciation(ogg);
      scored.push({ accuracy: p.accuracy, fluency: p.fluency, overall: p.overall, weight: c.durationMs });
      recordDictionWords(p.words, c.at);
      for (const w of p.words) if (w.accuracy < LOW_WORD_SCORE && isContentWord(w.word)) low.add(w.word.toLocaleLowerCase('tr-TR'));
      out.seconds += c.durationMs / 1000;
    } catch (e) {
      out.errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  out.clips = scored.length;
  out.accuracy = weightedMean(scored.map((s) => ({ value: s.accuracy, weight: s.weight })));
  out.fluency = weightedMean(scored.map((s) => ({ value: s.fluency, weight: s.weight })));
  out.overall = weightedMean(scored.map((s) => ({ value: s.overall, weight: s.weight })));
  out.lowWords = [...low].slice(0, 15);

  // Tone and intonation at three moments spread over the day (morning, afternoon, evening when there are).
  const moments = pickClips(lines, 3, 8000);
  const tone: ToneMoment[] = [];
  const marks: { intonation: number; stress: number; pace: number }[] = [];
  const tips = new Set<string>();
  for (const [i, m] of moments.entries()) {
    onStep(`Ses tonu dinleniyor (${i + 1}/${moments.length})`);
    try {
      const ogg = await clipOf(m.id);
      if (!ogg) continue;
      const c = await coachIntonation(ogg, m.text, true);
      marks.push(c);
      c.tips.forEach((t) => tips.add(t));
      tone.push({ at: time(m.at), emotion: c.emotion ?? '', tension: c.tension ?? 0, warmth: c.warmth ?? 0, energy: c.energy ?? 0, note: c.summary });
    } catch (e) {
      out.errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  const avg = (k: 'intonation' | 'stress' | 'pace') => (marks.length ? Math.round(marks.reduce((a, x) => a + x[k], 0) / marks.length) : null);
  Object.assign(out, { intonation: avg('intonation'), stress: avg('stress'), pace: avg('pace'), coach: [...tips].slice(0, 3).join(' ') || null, tone });
  return out;
}

// The running report job lives outside the screen, so leaving and reopening the report keeps its progress.
export type ReportJob = { day: number; step: string | null; error: string | null };
let job: ReportJob | null = null;
const jobListeners = new Set<() => void>();
const setJob = (j: ReportJob | null) => {
  job = j;
  jobListeners.forEach((l) => l());
};

export function useReportJob(): ReportJob | null {
  return useSyncExternalStore(
    (l) => {
      jobListeners.add(l);
      return () => jobListeners.delete(l);
    },
    () => job,
  );
}

// Makes the report for `day`, and first for every earlier day I forgot (oldest first, so tasks roll in order).
// A forgotten day that can't be reported (no speech of mine) is skipped; the asked day's error is shown.
export async function startDailyReport(day: number) {
  if (job?.step) return;
  const days = [...missingReportDays(day), day];
  const label = (d: number) => new Date(d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  setJob({ day, step: 'Başlıyor', error: null });
  for (const [i, d] of days.entries()) {
    const prefix = days.length > 1 ? `${i + 1}/${days.length} · ${label(d)} · ` : '';
    try {
      await buildDailyReport(d, (step) => setJob({ day, step: prefix + step, error: null }));
    } catch (e) {
      if (d === day) return setJob({ day, step: null, error: e instanceof Error ? e.message : String(e) });
    }
  }
  setJob(null);
}

export async function buildDailyReport(day: number, onStep: (s: string) => void = () => {}): Promise<DailyReport> {
  if (!secret('anthropic')) throw new Error("Rapor için Ayarlar'a Claude anahtarını ekle.");
  const lines = myLinesOfDay(day);
  if (!lines.length) throw new Error('Bu gün senin sesinden yazıya çevrilmiş konuşma yok.');

  const diction = await measureDiction(day, onStep);
  onStep('Gün değerlendiriliyor');
  const stats = speechStats(day, day + DAY_MS);
  const all = dayLinesForReport(day);
  // Open tasks this same day's report added are replaced on a re-run (addCoachTasks), so they don't count.
  const tasks = coachTasks().filter((t) => !(t.done === 0 && t.due_at === day));
  const r = await askJson<{ summary: string; followUp: string; strengths: Strength[]; areas: Area[]; tasks: string[] }>(
    REPORT_SYSTEM,
    reportPrompt({
      dayLabel: new Date(day).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' }),
      metrics: speechMetrics(all),
      wordsPerMinute: stats.wordsPerMinute,
      avgPauseSec: stats.avgPauseSec,
      clarity: stats.clarity,
      interruptions: myInterruptions(day),
      afat: afatOfDay(day).map((a) => ({ name: afetById(a.afet)?.name ?? a.afet, text: a.text, note: a.note })),
      weakWords: weakWords(10).map((w) => w.word),
      tasks: tasks.map((t) => ({ text: t.text, done: !!t.done })),
      taskRoom: Math.max(0, MAX_COACH_TASKS - tasks.filter((t) => !t.done).length),
      transcript: transcriptForReport(all),
      diction,
    }),
    REPORT_SCHEMA,
    'high',
  );

  const report: DailyReport = { day, createdAt: Date.now(), diction, ...normalizeReport(r) };
  saveReport(report);
  addCoachTasks(day, report.tasks);
  return report;
}
