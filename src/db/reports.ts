// Evening reports: one per day, plus the day's raw material the report is written from.
import { db, notify } from './db';
import { DAY_MS, dayStart, speechStats } from './queries';
import { AREA_KEYS, AreaKey, ClipCandidate, DailyReport, DayLine, DayMetrics, HABITS, countWordHabits, speechMetrics } from '../services/report-core';

export function saveReport(r: DailyReport) {
  db.runSync('INSERT OR REPLACE INTO daily_reports (day, created_at, report) VALUES (?, ?, ?)', [r.day, r.createdAt, JSON.stringify(r)]);
  notify();
}

export function report(day: number): DailyReport | null {
  const row = db.getFirstSync<{ report: string }>('SELECT report FROM daily_reports WHERE day = ?', [day]);
  return row ? (JSON.parse(row.report) as DailyReport) : null;
}

export const lastReport = (): DailyReport | null => {
  const row = db.getFirstSync<{ report: string }>('SELECT report FROM daily_reports ORDER BY day DESC LIMIT 1');
  return row ? (JSON.parse(row.report) as DailyReport) : null;
};

// Area scores for the last `days` days ending at `endDay` (oldest first); null where there is no report.
export function reportScores(days: number, endDay: number) {
  const rows = db.getAllSync<{ day: number; report: string }>('SELECT day, report FROM daily_reports WHERE day > ? AND day <= ?', [
    endDay - days * DAY_MS, endDay,
  ]);
  const byDay = new Map(rows.map((r) => [r.day, JSON.parse(r.report) as DailyReport]));
  return Array.from({ length: days }, (_, k) => {
    const day = endDay - (days - 1 - k) * DAY_MS;
    const r = byDay.get(day);
    const scores = Object.fromEntries(AREA_KEYS.map((key) => [key, r?.areas.find((a) => a.key === key)?.score || null])) as Record<AreaKey, number | null>;
    return { day, ...scores, accuracy: r?.diction?.accuracy ?? null };
  });
}

// Habit counts per day for the last `days` days ending at `endDay` (oldest first), for the report's charts.
export function habitTrend(days: number, endDay: number): { day: number; counts: Record<string, number> }[] {
  const from = endDay - (days - 1) * DAY_MS;
  const mine = db.getAllSync<{ at: number; text: string }>(
    `SELECT u.start_at AS at, u.text FROM utterances u JOIN tracks t ON t.id = u.track_id
     WHERE t.is_me = 1 AND u.start_at >= ? AND u.start_at < ?`,
    [from, endDay + DAY_MS],
  );
  const faults = db.getAllSync<{ at: number; afet: string }>('SELECT at, afet FROM afat WHERE dismissed = 0 AND at >= ? AND at < ?', [from, endDay + DAY_MS]);
  return Array.from({ length: days }, (_, k) => {
    const day = from + k * DAY_MS;
    const inDay = (at: number) => at >= day && at < day + DAY_MS;
    const counts = countWordHabits(mine.filter((l) => inDay(l.at)).map((l) => l.text));
    for (const h of HABITS) {
      if (h.afat) counts[h.key] = faults.filter((f) => inDay(f.at) && h.afat!.includes(f.afet)).length;
    }
    return { day, counts };
  });
}

// ---- The day's material ----

export function myLinesOfDay(from: number) {
  return db.getAllSync<ClipCandidate & { text: string }>(
    `SELECT u.id, u.start_at AS at, u.end_at - u.start_at AS durationMs, u.text FROM utterances u JOIN tracks t ON t.id = u.track_id
     WHERE t.is_me = 1 AND u.start_at >= ? AND u.start_at < ? ORDER BY u.start_at`,
    [from, from + DAY_MS],
  );
}

// Every line of the day, mine and the others', with who said it (for metrics and the report's transcript).
export function dayLinesForReport(from: number): DayLine[] {
  return db
    .getAllSync<{ at: number; endAt: number; isMe: number; who: string | null; text: string; conversationId: number }>(
      `SELECT u.start_at AS at, u.end_at AS endAt, t.is_me AS isMe, p.name AS who, u.text, u.conversation_id AS conversationId
       FROM utterances u JOIN tracks t ON t.id = u.track_id LEFT JOIN people p ON p.id = t.person_id
       WHERE u.start_at >= ? AND u.start_at < ? ORDER BY u.start_at`,
      [from, from + DAY_MS],
    )
    .map((r) => ({ ...r, isMe: !!r.isMe, who: r.who ?? 'Diğer' }));
}

// Times I started talking while someone else was still talking.
export function myInterruptions(from: number): number {
  const ls = db.getAllSync<{ conversation_id: number; start_at: number; end_at: number; is_me: number }>(
    `SELECT u.conversation_id, u.start_at, u.end_at, t.is_me FROM utterances u JOIN tracks t ON t.id = u.track_id
     WHERE u.start_at >= ? AND u.start_at < ? ORDER BY u.conversation_id, u.start_at`,
    [from, from + DAY_MS],
  );
  let n = 0;
  for (let i = 1; i < ls.length; i++) {
    const prev = ls[i - 1];
    const l = ls[i];
    if (l.conversation_id === prev.conversation_id && l.is_me && !prev.is_me && l.start_at < prev.end_at) n++;
  }
  return n;
}

export function afatOfDay(from: number) {
  return db.getAllSync<{ afet: string; text: string; note: string }>(
    `SELECT a.afet, u.text, a.note FROM afat a JOIN utterances u ON u.id = a.utterance_id
     WHERE a.dismissed = 0 AND a.at >= ? AND a.at < ? ORDER BY a.at LIMIT 40`,
    [from, from + DAY_MS],
  );
}

// The report's tasks: open ones, plus the ones checked in the last two days. Open first, oldest first.
export function coachTasks() {
  return db.getAllSync<{ id: number; text: string; done: number; due_at: number | null }>(
    "SELECT id, text, done, due_at FROM notes WHERE source = 'coach' AND (done = 0 OR done_at > ?) ORDER BY done, id",
    [Date.now() - 2 * DAY_MS],
  );
}

// ---- Day metrics ----

// The day's numbers from local data only (no AI): my speech, faults found, and the report's diction and scores
// when that day has a report. Null when I didn't speak that day.
export function computeDayMetrics(day: number): DayMetrics | null {
  const m = speechMetrics(dayLinesForReport(day));
  if (!m.myWords) return null;
  const r = report(day);
  const afat = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM afat WHERE dismissed = 0 AND at >= ? AND at < ?', [day, day + DAY_MS])?.n ?? 0;
  return {
    day, minutes: m.myMinutes, words: m.myWords, variety: m.varietyMe, wpm: speechStats(day, day + DAY_MS).wordsPerMinute,
    fillersPer100: m.fillersPer100, slang: m.slang.reduce((a, [, n]) => a + n, 0), profanity: m.profanity, questions: m.questions,
    interruptions: myInterruptions(day), shortLinePct: m.shortLinePct, afat,
    accuracy: r?.diction?.accuracy ?? null, fluency: r?.diction?.fluency ?? null, intonation: r?.diction?.intonation ?? null,
    scores: Object.fromEntries((r?.areas ?? []).filter((a) => a.score).map((a) => [a.key, a.score])),
  };
}

export function saveDayMetrics(m: DayMetrics) {
  db.runSync('INSERT OR REPLACE INTO daily_metrics (day, metrics, updated_at) VALUES (?, ?, ?)', [m.day, JSON.stringify(m), Date.now()]);
  notify();
}

export function dayMetrics(day: number): DayMetrics | null {
  const row = db.getFirstSync<{ metrics: string }>('SELECT metrics FROM daily_metrics WHERE day = ?', [day]);
  return row ? (JSON.parse(row.metrics) as DayMetrics) : null;
}

// A finished day's metrics: stored ones, or measured now and stored (without notify, so screens may call it).
// Today is measured every time, since it is still going on.
function metricsOf(day: number): DayMetrics | null {
  if (day >= dayStart()) return computeDayMetrics(day);
  const stored = dayMetrics(day);
  if (stored) return stored;
  const m = computeDayMetrics(day);
  if (m) db.runSync('INSERT OR REPLACE INTO daily_metrics (day, metrics, updated_at) VALUES (?, ?, ?)', [day, JSON.stringify(m), Date.now()]);
  return m;
}

// Up to `n` earlier days I spoke on (looking back two weeks), newest first.
export function metricsBefore(day: number, n = 7): DayMetrics[] {
  const out: DayMetrics[] = [];
  for (let k = 1; k <= 14 && out.length < n; k++) {
    const m = metricsOf(day - k * DAY_MS);
    if (m) out.push(m);
  }
  return out;
}

// The last `days` days ending at `endDay` (oldest first), for the report's chart; null where I didn't speak.
export function metricsSeries(endDay: number, days: number): { day: number; m: DayMetrics | null }[] {
  return Array.from({ length: days }, (_, k) => {
    const day = endDay - (days - 1 - k) * DAY_MS;
    return { day, m: metricsOf(day) };
  });
}
