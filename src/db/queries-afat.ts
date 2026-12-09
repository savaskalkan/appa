// Reads for the "dilin âfetleri" report: counts, where they happen (with whom, when) and the instances.
import { db } from './db';
import { DAY_MS } from './queries';

export function conversationsForAfat() {
  return db.getAllSync<{ id: number }>(
    `SELECT c.id FROM conversations c LEFT JOIN afat_runs r ON r.conversation_id = c.id
     WHERE c.enriched_at IS NOT NULL AND (r.analyzed_at IS NULL OR r.analyzed_at < c.enriched_at)
     ORDER BY c.ended_at LIMIT 5`,
  );
}

export function utteranceIdsFor(conversationId: number) {
  return db.getAllSync<{ id: number; start_at: number }>('SELECT id, start_at FROM utterances WHERE conversation_id = ? ORDER BY start_at', [conversationId]);
}

// Count per âfet in [from, to) and in the same-length period before it.
export function afatCounts(from: number, to: number) {
  const prevFrom = from - (to - from);
  const rows = db.getAllSync<{ afet: string; now: number; before: number }>(
    `SELECT afet, SUM(at >= ?) AS now, SUM(at < ?) AS before FROM afat
     WHERE dismissed = 0 AND at >= ? AND at < ? GROUP BY afet`,
    [from, from, prevFrom, to],
  );
  return rows.filter((r) => r.now > 0 || r.before > 0).sort((a, b) => b.now - a.now || b.before - a.before);
}

// Who I was talking with when it happened (named people, otherwise "Tanımadığın ses", alone = "Yalnızken").
export function afatByPerson(from: number, to: number, afet?: string) {
  return db.getAllSync<{ who: string; color: string | null; n: number }>(
    `SELECT COALESCE(
        (SELECT p.name FROM utterances u2 JOIN tracks t ON t.id = u2.track_id JOIN people p ON p.id = t.person_id
          WHERE u2.conversation_id = a.conversation_id AND t.is_me = 0 GROUP BY p.id ORDER BY COUNT(*) DESC LIMIT 1),
        CASE WHEN EXISTS (SELECT 1 FROM utterances u3 JOIN tracks t3 ON t3.id = u3.track_id
          WHERE u3.conversation_id = a.conversation_id AND t3.is_me = 0) THEN 'Tanımadığın ses' ELSE 'Yalnızken' END) AS who,
       (SELECT p.color FROM utterances u2 JOIN tracks t ON t.id = u2.track_id JOIN people p ON p.id = t.person_id
          WHERE u2.conversation_id = a.conversation_id AND t.is_me = 0 GROUP BY p.id ORDER BY COUNT(*) DESC LIMIT 1) AS color,
       COUNT(*) AS n
     FROM afat a WHERE a.dismissed = 0 AND a.at >= ? AND a.at < ? ${afet ? 'AND a.afet = ?' : ''}
     GROUP BY who ORDER BY n DESC`,
    afet ? [from, to, afet] : [from, to],
  );
}

// Morning / afternoon / evening / night split.
export function afatByTimeOfDay(from: number, to: number, afet?: string) {
  const rows = db.getAllSync<{ at: number }>(
    `SELECT at FROM afat WHERE dismissed = 0 AND at >= ? AND at < ? ${afet ? 'AND afet = ?' : ''}`,
    afet ? [from, to, afet] : [from, to],
  );
  const parts = [
    { label: 'Sabah', from: 5, to: 12, n: 0 },
    { label: 'Öğleden sonra', from: 12, to: 17, n: 0 },
    { label: 'Akşam', from: 17, to: 22, n: 0 },
    { label: 'Gece', from: 22, to: 29, n: 0 },
  ];
  for (const r of rows) {
    const h = new Date(r.at).getHours();
    const hh = h < 5 ? h + 24 : h;
    const part = parts.find((p) => hh >= p.from && hh < p.to);
    if (part) part.n++;
  }
  return parts;
}

export type AfetInstance = {
  id: number; afet: string; note: string; better: string | null; at: number; dismissed: number; text: string; lineId: number; conversationId: number; title: string | null;
};

export function afatInstances(from: number, to: number, afet: string, includeDismissed = false): AfetInstance[] {
  return db.getAllSync<AfetInstance>(
    `SELECT a.id, a.afet, a.note, a.better, a.at, a.dismissed, u.text, a.utterance_id AS lineId, a.conversation_id AS conversationId, c.title
     FROM afat a JOIN utterances u ON u.id = a.utterance_id JOIN conversations c ON c.id = a.conversation_id
     WHERE a.afet = ? AND a.at >= ? AND a.at < ? ${includeDismissed ? '' : 'AND a.dismissed = 0'}
     ORDER BY a.at DESC LIMIT 100`,
    [afet, from, to],
  );
}

// utterance id → findings, for marking lines on the conversation screen.
export function conversationAfat(conversationId: number) {
  const rows = db.getAllSync<{ id: number; utterance_id: number; afet: string; note: string; better: string | null }>(
    'SELECT id, utterance_id, afet, note, better FROM afat WHERE conversation_id = ? AND dismissed = 0',
    [conversationId],
  );
  const map = new Map<number, typeof rows>();
  for (const r of rows) map.set(r.utterance_id, [...(map.get(r.utterance_id) ?? []), r]);
  return map;
}

// Open findings saved before the better wording was asked for, newest first.
export const afatWithoutBetter = (limit = 30) =>
  db.getAllSync<{ id: number; afet: string; note: string; text: string }>(
    `SELECT a.id, a.afet, a.note, u.text FROM afat a JOIN utterances u ON u.id = a.utterance_id
     WHERE a.dismissed = 0 AND a.better IS NULL ORDER BY a.at DESC LIMIT ?`,
    [limit],
  );

export function afatTotal(since = Date.now() - 7 * DAY_MS, until = Number.MAX_SAFE_INTEGER) {
  return db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM afat WHERE dismissed = 0 AND at >= ? AND at < ?', [since, until])?.n ?? 0;
}

// Findings per day for the last `days` days (oldest first), for the daily chart.
export function afatPerDay(days: number, endDay: number) {
  return Array.from({ length: days }, (_, k) => {
    const from = endDay - (days - 1 - k) * DAY_MS;
    const n = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM afat WHERE dismissed = 0 AND at >= ? AND at < ?', [from, from + DAY_MS])?.n ?? 0;
    return { from, n };
  });
}
