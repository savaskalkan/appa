// Pure parts of the voice-tone analysis (no Expo imports) so they run under Node tests.

export const EMOTIONS = ['happy', 'neutral', 'sad', 'angry'] as const;
export type Emotion = (typeof EMOTIONS)[number];
export type EmotionShares = Record<Emotion, number>;

export const EMOTION_LABEL: Record<Emotion, string> = { happy: 'Mutlu', neutral: 'Sakin/nötr', sad: 'Üzgün', angry: 'Öfkeli' };

// One row of GET /processes/{pid}/results. Times and posteriors arrive as strings.
export type BsResult = {
  id?: string | number;
  startTime: string | number;
  endTime: string | number;
  task: string;
  prediction?: { label: string; posterior: string | number }[];
  finalLabel?: string;
  level?: string;
};

export type VoiceSummary = { emotions: EmotionShares; energy: number | null; seconds: number };

// Tasks whose labels say how much energy the voice carries.
const ENERGY_TASKS = ['strength', 'intensity', 'engagement', 'arousal', 'speaking_rate'];

const num = (v: string | number | undefined) => {
  const n = typeof v === 'number' ? v : parseFloat(v ?? '');
  return Number.isFinite(n) ? n : 0;
};

const duration = (r: BsResult) => Math.max(0, num(r.endTime) - num(r.startTime));

// Label sets for non-emotion tasks are not documented, so the mapping only looks for telling words.
export function energyScore(label: string): number {
  const l = label.toLowerCase();
  if (/\b(not|no|non)\b|disengag|low|weak|slow|soft|quiet/.test(l)) return 0;
  if (/high|strong|engaged|fast|loud/.test(l)) return 1;
  return 0.5;
}

// Posterior-weighted mix of a row's labels; falls back to finalLabel alone.
function weighted(r: BsResult, score: (label: string) => number | null): number | null {
  let sum = 0;
  let weight = 0;
  for (const p of r.prediction ?? []) {
    const s = score(p.label);
    if (s === null) continue;
    sum += s * num(p.posterior);
    weight += num(p.posterior);
  }
  if (weight > 0) return sum / weight;
  const s = r.finalLabel ? score(r.finalLabel) : null;
  return s;
}

// Prefers utterance-level rows when present so file-level aggregates are not counted twice.
function rowsFor(results: BsResult[], task: string) {
  const all = results.filter((r) => r.task === task && duration(r) > 0);
  const utterances = all.filter((r) => r.level === 'utterance');
  return utterances.length ? utterances : all;
}

export function summarizeResults(results: BsResult[]): VoiceSummary {
  const emotions: EmotionShares = { happy: 0, neutral: 0, sad: 0, angry: 0 };
  let seconds = 0;
  for (const r of rowsFor(results, 'emotion')) {
    const shares = EMOTIONS.map((e) => weighted(r, (label) => (label.toLowerCase() === e ? 1 : 0)) ?? 0);
    const total = shares.reduce((a, b) => a + b, 0);
    if (!total) continue;
    const d = duration(r);
    EMOTIONS.forEach((e, i) => (emotions[e] += (d * shares[i]) / total));
    seconds += d;
  }
  if (seconds) EMOTIONS.forEach((e) => (emotions[e] /= seconds));

  let energySum = 0;
  let energyWeight = 0;
  for (const task of ENERGY_TASKS) {
    for (const r of rowsFor(results, task)) {
      const v = weighted(r, energyScore);
      if (v === null) continue;
      energySum += v * duration(r);
      energyWeight += duration(r);
    }
  }
  return { emotions, energy: energyWeight ? energySum / energyWeight : null, seconds };
}

export function topEmotion(e: EmotionShares): { emotion: Emotion; share: number } {
  const emotion = EMOTIONS.reduce((best, k) => (e[k] > e[best] ? k : best), EMOTIONS[0]);
  return { emotion, share: e[emotion] };
}

// multipart/form-data body built by hand so expo/fetch can send it as plain bytes.
export function multipartBody(
  boundary: string,
  fields: Record<string, string>,
  file: { field: string; filename: string; type: string; bytes: Uint8Array },
): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  parts.push(enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${file.field}"; filename="${file.filename}"\r\nContent-Type: ${file.type}\r\n\r\n`));
  parts.push(file.bytes);
  parts.push(enc.encode(`\r\n--${boundary}--\r\n`));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((o, p) => (out.set(p, o), o + p.length), 0);
  return out;
}
