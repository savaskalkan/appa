// All reads used by screens. Synchronous, wrapped by useQuery() in components.
import { db } from './db';
import { colors } from '../theme';
import { PhraseKind, RankedPhrase, isRealSentence, pruneExpressions, rankSentences, wordStats } from '../services/phrases';

export const DAY_MS = 24 * 60 * 60 * 1000;

export function dayStart(t = Date.now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export type Speaker = { trackId: string; name: string; color: string; isMe: boolean; personId: number | null };

const SPEAKER_SQL = `
  t.id AS track_id, t.is_me, t.n, p.id AS person_id, p.name AS person_name, p.color AS person_color`;

type SpeakerRow = { track_id: string; is_me: number; n: number; person_id: number | null; person_name: string | null; person_color: string | null };

function speaker(r: SpeakerRow): Speaker {
  if (r.is_me) return { trackId: r.track_id, name: 'Sen', color: colors.accent, isMe: true, personId: null };
  if (r.person_id) return { trackId: r.track_id, name: r.person_name!, color: r.person_color!, isMe: false, personId: r.person_id };
  return { trackId: r.track_id, name: `Konuşmacı ${r.n + 1}`, color: colors.text3, isMe: false, personId: null };
}

// ---- Today ----

export type ConversationRow = {
  id: number; startedAt: number; endedAt: number; title: string; mood: string | null; people: string; color: string;
};

export function conversationsBetween(from: number, to: number): ConversationRow[] {
  const rows = db.getAllSync<{ id: number; started_at: number; ended_at: number; title: string | null; mood: string | null }>(
    'SELECT id, started_at, ended_at, title, mood FROM conversations WHERE started_at >= ? AND started_at < ? ORDER BY started_at DESC',
    [from, to],
  );
  return rows.map((c) => {
    const speakers = conversationSpeakers(c.id).filter((s) => !s.isMe);
    return {
      id: c.id,
      startedAt: c.started_at,
      endedAt: c.ended_at,
      title: c.title ?? 'Konuşma',
      mood: c.mood,
      people: speakers.length ? speakers.map((s) => s.name).join(', ') : 'Sadece sen',
      color: speakers[0]?.color ?? colors.accent,
    };
  });
}

export function conversationSpeakers(conversationId: number): Speaker[] {
  return db
    .getAllSync<SpeakerRow>(
      `SELECT DISTINCT ${SPEAKER_SQL} FROM utterances u JOIN tracks t ON t.id = u.track_id
       LEFT JOIN people p ON p.id = t.person_id WHERE u.conversation_id = ?`,
      [conversationId],
    )
    .map(speaker)
    .filter((s, i, all) => all.findIndex((o) => (s.personId ? o.personId === s.personId : o.trackId === s.trackId)) === i);
}

export function dayStats(from: number) {
  const to = from + DAY_MS;
  const talk = db.getFirstSync<{ ms: number | null }>('SELECT SUM(end_at - start_at) AS ms FROM utterances WHERE start_at >= ? AND start_at < ?', [from, to]);
  const people = db.getFirstSync<{ n: number }>(
    `SELECT COUNT(DISTINCT COALESCE('p' || t.person_id, t.id)) AS n FROM utterances u JOIN tracks t ON t.id = u.track_id
     WHERE u.start_at >= ? AND u.start_at < ? AND t.is_me = 0`,
    [from, to],
  );
  const conversations = conversationsBetween(from, to);
  return { talkMs: talk?.ms ?? 0, people: people?.n ?? 0, conversations };
}

// 07:00-22:00 split into 30 slots; each slot is colored by who talked most in it.
export function dayTimeline(from: number): string[] {
  const start = from + 7 * 3600_000;
  const slot = 30 * 60_000;
  const rows = db.getAllSync<SpeakerRow & { start_at: number; end_at: number }>(
    `SELECT u.start_at, u.end_at, ${SPEAKER_SQL} FROM utterances u JOIN tracks t ON t.id = u.track_id
     LEFT JOIN people p ON p.id = t.person_id WHERE u.start_at >= ? AND u.start_at < ?`,
    [start, start + 30 * slot],
  );
  const slots: Map<string, number>[] = Array.from({ length: 30 }, () => new Map());
  for (const r of rows) {
    const i = Math.floor((r.start_at - start) / slot);
    const color = speaker(r).isMe ? colors.accent : speaker(r).color;
    slots[i].set(color, (slots[i].get(color) ?? 0) + r.end_at - r.start_at);
  }
  return slots.map((m) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? colors.raised);
}

// ---- Conversation / transcript ----

export type Line = { id: number; at: number; text: string; speaker: Speaker; conversationId: number };

export function conversation(id: number) {
  return db.getFirstSync<{ id: number; started_at: number; ended_at: number; title: string | null; summary: string | null; mood: string | null }>(
    'SELECT * FROM conversations WHERE id = ?',
    [id],
  );
}

function lines(where: string, params: (string | number)[]): Line[] {
  return db
    .getAllSync<SpeakerRow & { id: number; start_at: number; text: string; conversation_id: number }>(
      `SELECT u.id, u.start_at, u.text, u.conversation_id, ${SPEAKER_SQL} FROM utterances u JOIN tracks t ON t.id = u.track_id
       LEFT JOIN people p ON p.id = t.person_id WHERE ${where} ORDER BY u.start_at`,
      params,
    )
    .map((r) => ({ id: r.id, at: r.start_at, text: r.text, speaker: speaker(r), conversationId: r.conversation_id }));
}

export const conversationLines = (id: number) => lines('u.conversation_id = ?', [id]);
export const dayLines = (from: number) => lines('u.start_at >= ? AND u.start_at < ?', [from, from + DAY_MS]);

export function conversationRecordings(id: number) {
  return db.getAllSync<{ id: string; uri: string; started_at: number }>(
    `SELECT DISTINCT r.id, r.uri, r.started_at FROM recordings r JOIN utterances u ON u.recording_id = r.id
     WHERE u.conversation_id = ? ORDER BY r.started_at`,
    [id],
  );
}

export function conversationsToEnrich(now = Date.now()) {
  return db.getAllSync<{ id: number }>(
    'SELECT id FROM conversations WHERE enriched_at IS NULL AND ended_at < ? ORDER BY ended_at LIMIT 5',
    [now - 5 * 60_000],
  );
}

// ---- Recordings ----

export type RecordingRow = { id: string; uri: string; started_at: number; duration_ms: number; source: string; status: string; error: string | null; backed_up: number };

export const recordings = (limit = 200) =>
  db.getAllSync<RecordingRow>('SELECT * FROM recordings ORDER BY started_at DESC LIMIT ?', [limit]);

export const recordingTotals = () =>
  db.getFirstSync<{ files: number; ms: number }>('SELECT COUNT(*) AS files, COALESCE(SUM(duration_ms), 0) AS ms FROM recordings') ?? { files: 0, ms: 0 };

export const pendingRecordings = () =>
  db.getAllSync<RecordingRow>("SELECT * FROM recordings WHERE status = 'pending' ORDER BY started_at LIMIT 20");

export const recordingsToBackup = () =>
  db.getAllSync<RecordingRow>("SELECT * FROM recordings WHERE status = 'done' AND backed_up = 0 ORDER BY started_at LIMIT 20");

// ---- People ----

export type PersonRow = { id: number; name: string; color: string; talkMs: number; conversations: number; tense: number };

export function people(since = Date.now() - 7 * DAY_MS): PersonRow[] {
  return db
    .getAllSync<{ id: number; name: string; color: string; talk: number | null; convs: number; tense: number }>(
      `SELECT p.id, p.name, p.color, SUM(u.end_at - u.start_at) AS talk, COUNT(DISTINCT u.conversation_id) AS convs,
         COUNT(DISTINCT CASE WHEN c.mood = 'gergin' THEN c.id END) AS tense
       FROM people p LEFT JOIN tracks t ON t.person_id = p.id
       LEFT JOIN utterances u ON u.track_id = t.id AND u.start_at >= ?
       LEFT JOIN conversations c ON c.id = u.conversation_id
       GROUP BY p.id ORDER BY talk DESC`,
      [since],
    )
    .map((r) => ({ id: r.id, name: r.name, color: r.color, talkMs: r.talk ?? 0, conversations: r.convs, tense: r.tense }));
}

export type UnnamedVoice = { trackId: string; recordingId: string; talkMs: number; sample: string; at: number };

export function unnamedVoices(): UnnamedVoice[] {
  return db.getAllSync<UnnamedVoice>(
    `SELECT t.id AS trackId, t.recording_id AS recordingId, t.talk_ms AS talkMs,
       (SELECT text FROM utterances WHERE track_id = t.id ORDER BY LENGTH(text) DESC LIMIT 1) AS sample,
       (SELECT MIN(start_at) FROM utterances WHERE track_id = t.id) AS at
     FROM tracks t WHERE t.person_id IS NULL AND t.is_me = 0 AND t.talk_ms > 5000 ORDER BY at DESC LIMIT 30`,
  );
}

export const allPeople = () => db.getAllSync<{ id: number; name: string; color: string }>('SELECT id, name, color FROM people ORDER BY name');

// Talk share, interruptions and weekly tension for one person.
export function personReport(personId: number) {
  const person = db.getFirstSync<{ id: number; name: string; color: string; created_at: number }>('SELECT * FROM people WHERE id = ?', [personId]);
  const convIds = db
    .getAllSync<{ id: number }>(
      'SELECT DISTINCT u.conversation_id AS id FROM utterances u JOIN tracks t ON t.id = u.track_id WHERE t.person_id = ?',
      [personId],
    )
    .map((r) => r.id);
  let mine = 0;
  let theirs = 0;
  let interruptions = 0;
  for (const id of convIds) {
    const ls = db.getAllSync<{ start_at: number; end_at: number; is_me: number; person_id: number | null }>(
      `SELECT u.start_at, u.end_at, t.is_me, t.person_id FROM utterances u JOIN tracks t ON t.id = u.track_id
       WHERE u.conversation_id = ? ORDER BY u.start_at`,
      [id],
    );
    ls.forEach((l, i) => {
      if (l.is_me) mine += l.end_at - l.start_at;
      if (l.person_id === personId) {
        theirs += l.end_at - l.start_at;
        const prev = ls[i - 1];
        if (prev?.is_me && l.start_at < prev.end_at) interruptions++;
      }
    });
  }
  const weeks = Array.from({ length: 6 }, (_, k) => {
    const to = Date.now() - k * 7 * DAY_MS;
    const r = db.getFirstSync<{ total: number; tense: number }>(
      `SELECT COUNT(DISTINCT c.id) AS total, COUNT(DISTINCT CASE WHEN c.mood = 'gergin' THEN c.id END) AS tense
       FROM conversations c JOIN utterances u ON u.conversation_id = c.id JOIN tracks t ON t.id = u.track_id
       WHERE t.person_id = ? AND c.started_at >= ? AND c.started_at < ?`,
      [personId, to - 7 * DAY_MS, to],
    );
    return r && r.total ? r.tense / r.total : 0;
  }).reverse();
  return { person, conversations: convIds.length, mineMs: mine, theirsMs: theirs, interruptions, weeks };
}

// ---- Me: speech style and mood ----

export function speechStats(since = Date.now() - 7 * DAY_MS, until = Number.MAX_SAFE_INTEGER) {
  const rows = db.getAllSync<{ words: number; start_at: number; end_at: number; pause_ms: number; fillers: string; confidence: number | null }>(
    'SELECT u.words, u.start_at, u.end_at, u.pause_ms, u.fillers, u.confidence FROM utterances u JOIN tracks t ON t.id = u.track_id WHERE t.is_me = 1 AND u.start_at >= ? AND u.start_at < ?',
    [since, until],
  );
  let words = 0;
  let speakMs = 0;
  let pauseMs = 0;
  let confWords = 0;
  let confSum = 0;
  const fillers: Record<string, number> = {};
  for (const r of rows) {
    words += r.words;
    if (r.confidence !== null) {
      confSum += r.confidence * r.words;
      confWords += r.words;
    }
    speakMs += r.end_at - r.start_at;
    pauseMs += r.pause_ms;
    for (const [w, n] of Object.entries(JSON.parse(r.fillers) as Record<string, number>)) fillers[w] = (fillers[w] ?? 0) + n;
  }
  const minutes = (speakMs - pauseMs) / 60_000;
  return {
    wordsPerMinute: minutes > 0 ? Math.round(words / minutes) : 0,
    avgPauseSec: rows.length ? pauseMs / rows.length / 1000 : 0,
    fillers: Object.entries(fillers).sort((a, b) => b[1] - a[1]),
    words,
    clarity: confWords ? Math.round((100 * confSum) / confWords) : null,
  };
}

export function moodSplit(since = Date.now() - 7 * DAY_MS) {
  return db.getAllSync<{ mood: string; n: number }>(
    'SELECT mood, COUNT(*) AS n FROM conversations WHERE started_at >= ? AND mood IS NOT NULL GROUP BY mood ORDER BY n DESC',
    [since],
  );
}

// Minutes I talked per day for the last 7 days (oldest first).
export function myTalkByDay(): { label: string; minutes: number }[] {
  const labels = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  return Array.from({ length: 7 }, (_, k) => {
    const from = dayStart() - (6 - k) * DAY_MS;
    const r = db.getFirstSync<{ ms: number | null }>(
      'SELECT SUM(u.end_at - u.start_at) AS ms FROM utterances u JOIN tracks t ON t.id = u.track_id WHERE t.is_me = 1 AND u.start_at >= ? AND u.start_at < ?',
      [from, from + DAY_MS],
    );
    return { label: labels[new Date(from).getDay()], minutes: Math.round((r?.ms ?? 0) / 60_000) };
  });
}

// ---- Phrases ----

export type PhraseRow = RankedPhrase & { english: string | null; casual: string | null; learned: boolean };

export function rankedPhrases(kind: PhraseKind, limit = 100): PhraseRow[] {
  const rows = db.getAllSync<{ kind: PhraseKind; norm: string; text: string; count: number; english: string | null; english_casual: string | null; learned: number }>(
    'SELECT * FROM phrases WHERE kind = ? AND count >= 2 ORDER BY count DESC, last_at DESC LIMIT ?',
    [kind, limit * 3],
  );
  const ranked = rows.map((r) => ({ ...r, casual: r.english_casual, learned: !!r.learned }));
  return (kind === 'expression' ? (pruneExpressions(ranked) as typeof ranked) : ranked.filter((r) => isRealSentence(r.norm))).slice(0, limit);
}

// ---- My sentences, corrected and grouped by meaning ----

// One row of "Kendi cümlelerim": a group (corrected text, English) or a sentence not grouped yet (groupId null).
// count: times in the period shown; total: all time; said: how I actually said it, most used first.
export type SentenceItem = {
  key: string; groupId: number | null; text: string; said: string[]; variants: number;
  english: string | null; casual: string | null; learned: boolean; count: number; total: number;
};

type GroupRow = { id: number; text: string; english: string | null; english_casual: string | null; learned: number; total: number; variants: number };

const GROUP_SQL = `SELECT g.id, g.text, g.english, g.english_casual, g.learned, SUM(p.count) AS total, COUNT(*) AS variants, MAX(p.last_at) AS last
  FROM sentence_groups g JOIN sentence_map m ON m.group_id = g.id JOIN phrases p ON p.kind = 'sentence' AND p.norm = m.norm
  WHERE p.count > 0`;

const saidIn = (groupId: number) =>
  db
    .getAllSync<{ text: string }>(
      "SELECT p.text FROM sentence_map m JOIN phrases p ON p.kind = 'sentence' AND p.norm = m.norm WHERE m.group_id = ? AND p.count > 0 ORDER BY p.count DESC LIMIT 3",
      [groupId],
    )
    .map((r) => r.text);

const fromGroup = (g: GroupRow, count: number, said: string[]): SentenceItem => ({
  key: `g${g.id}`, groupId: g.id, text: g.text, said, variants: g.variants, english: g.english, casual: g.english_casual,
  learned: !!g.learned, count, total: g.total,
});

const pendingItem = (norm: string, text: string, count: number, total: number): SentenceItem => ({
  key: norm, groupId: null, text, said: [], variants: 1, english: null, casual: null, learned: false, count, total,
});

// All days: groups said at least twice in total, plus sentences said twice that are not grouped yet.
export function groupedSentences(limit = 200): SentenceItem[] {
  const groups = db.getAllSync<GroupRow>(`${GROUP_SQL} GROUP BY g.id HAVING total >= 2 ORDER BY total DESC, last DESC LIMIT ?`, [limit]);
  const pending = db
    .getAllSync<{ norm: string; text: string; count: number }>(
      `SELECT p.norm, p.text, p.count FROM phrases p LEFT JOIN sentence_map m ON m.norm = p.norm
       WHERE p.kind = 'sentence' AND p.count >= 2 AND m.norm IS NULL ORDER BY p.count DESC LIMIT ?`,
      [limit],
    )
    .filter((p) => isRealSentence(p.norm));
  return [...groups.map((g) => fromGroup(g, g.total, saidIn(g.id))), ...pending.map((p) => pendingItem(p.norm, p.text, p.count, p.count))]
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

// One day: my real sentences that day, the ones meaning the same thing counted together, most said first.
export function sentencesOfDay(from: number, limit = 100): SentenceItem[] {
  const mine = db.getAllSync<{ text: string }>(
    'SELECT u.text FROM utterances u JOIN tracks t ON t.id = u.track_id WHERE t.is_me = 1 AND u.start_at >= ? AND u.start_at < ? ORDER BY u.start_at',
    [from, from + DAY_MS],
  );
  const byKey = new Map<string, SentenceItem>();
  for (const s of rankSentences(mine.map((m) => m.text))) {
    const groupId = db.getFirstSync<{ group_id: number }>('SELECT group_id FROM sentence_map WHERE norm = ?', [s.norm])?.group_id;
    const g = groupId ? db.getFirstSync<GroupRow>(`${GROUP_SQL} AND g.id = ? GROUP BY g.id`, [groupId]) : null;
    if (!g) {
      const total = db.getFirstSync<{ count: number }>("SELECT count FROM phrases WHERE kind = 'sentence' AND norm = ?", [s.norm])?.count;
      byKey.set(s.norm, pendingItem(s.norm, s.text, s.count, total ?? s.count));
      continue;
    }
    const cur = byKey.get(`g${g.id}`) ?? fromGroup(g, 0, []);
    cur.count += s.count;
    cur.said.push(s.text);
    byKey.set(cur.key, cur);
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count || b.total - a.total).slice(0, limit);
}

// Days on which I said anything: the denominator of a phrase's per-day rate.
export function mySpeakingDays(): number {
  return (
    db.getFirstSync<{ n: number }>(
      `SELECT COUNT(DISTINCT date(u.start_at / 1000, 'unixepoch', 'localtime')) AS n
       FROM utterances u JOIN tracks t ON t.id = u.track_id WHERE t.is_me = 1`,
    )?.n ?? 0
  );
}

// My word count and vocabulary (different words) between two times.
export function myWords(from: number, to: number) {
  const rows = db.getAllSync<{ text: string }>(
    'SELECT u.text FROM utterances u JOIN tracks t ON t.id = u.track_id WHERE t.is_me = 1 AND u.start_at >= ? AND u.start_at < ?',
    [from, to],
  );
  return wordStats(rows.map((r) => r.text));
}

// Real sentences I said that are not corrected and grouped yet, most said first. (Three spaces = four words.)
export const sentencesToGroup = (limit = 40) =>
  db
    .getAllSync<{ norm: string; text: string }>(
      `SELECT p.norm, p.text FROM phrases p LEFT JOIN sentence_map m ON m.norm = p.norm
       WHERE p.kind = 'sentence' AND p.count > 0 AND m.norm IS NULL AND length(p.norm) - length(replace(p.norm, ' ', '')) >= 3
       ORDER BY p.count DESC, p.last_at DESC LIMIT ?`,
      [limit * 3],
    )
    .filter((p) => isRealSentence(p.norm))
    .slice(0, limit);

export const sentenceGroups = () => db.getAllSync<{ id: number; text: string }>('SELECT id, text FROM sentence_groups');

// Swipe deck: cards not learned yet, most said first.
export type CardRow = { id: number; text: string; english: string; casual: string | null; better: string | null; count: number };
export const studyCards = () =>
  db.getAllSync<CardRow>('SELECT id, text, english, casual, better, count FROM study_cards WHERE learned = 0 ORDER BY count DESC, id');
export const studyCardCounts = () =>
  db.getFirstSync<{ total: number; learned: number }>('SELECT COUNT(*) AS total, COALESCE(SUM(learned), 0) AS learned FROM study_cards') ?? { total: 0, learned: 0 };

// ---- Notes and search ----

export type NoteRow = { id: number; text: string; created_at: number; done: number; source: string; due_at: number | null };

export const notes = () => db.getAllSync<NoteRow>('SELECT * FROM notes WHERE todo = 0 ORDER BY created_at DESC LIMIT 200');

// Open to-dos first (soonest due first), then the ones done in the last week. Report tasks live on the report.
export const todos = () =>
  db.getAllSync<NoteRow>(
    `SELECT * FROM notes WHERE todo = 1 AND source <> 'coach' AND (done = 0 OR created_at > ?)
     ORDER BY done, COALESCE(due_at, created_at), id LIMIT 200`,
    [Date.now() - 7 * DAY_MS],
  );

export function searchLines(words: string[], limit = 60): Line[] {
  if (!words.length) return [];
  const where = words.map(() => 'u.text LIKE ?').join(' OR ');
  return lines(`(${where})`, words.map((w) => `%${w}%`)).slice(-limit);
}

export function recentSummaries(days = 14) {
  return db.getAllSync<{ id: number; started_at: number; title: string; summary: string }>(
    'SELECT id, started_at, title, summary FROM conversations WHERE summary IS NOT NULL AND started_at >= ? ORDER BY started_at',
    [Date.now() - days * DAY_MS],
  );
}

// ---- Assistant retrieval ----

export type AudioRef = { uri: string; fromMs: number; toMs: number };

// Where a line's sound is: its recording file and the offsets inside it (with a little lead-in).
export function lineAudio(lineId: number): AudioRef | null {
  const r = db.getFirstSync<{ uri: string; started_at: number; start_at: number; end_at: number }>(
    'SELECT r.uri, r.started_at, u.start_at, u.end_at FROM utterances u JOIN recordings r ON r.id = u.recording_id WHERE u.id = ?',
    [lineId],
  );
  return r ? { uri: r.uri, fromMs: Math.max(0, r.start_at - r.started_at - 700), toMs: r.end_at - r.started_at + 500 } : null;
}

// Candidate lines for a question: within the date range, matching any keyword (case-insensitive for Turkish)
// and/or spoken in a conversation with the named person. Newest first, capped.
export function linesForQuestion(from: number, to: number, keywords: string[], person: string | null, limit = 120): Line[] {
  const conds = ['u.start_at >= ?', 'u.start_at < ?'];
  const params: (string | number)[] = [from, to];
  if (person) {
    conds.push(`u.conversation_id IN (SELECT u2.conversation_id FROM utterances u2 JOIN tracks t2 ON t2.id = u2.track_id
      JOIN people p2 ON p2.id = t2.person_id WHERE p2.name LIKE ?)`);
    params.push(`%${person}%`);
  }
  const all = lines(conds.join(' AND '), params);
  const lower = (s: string) => s.toLocaleLowerCase('tr-TR');
  const keys = keywords.map(lower).filter(Boolean);
  const hit = keys.length ? all.filter((l) => keys.some((k) => lower(l.text).includes(k))) : all;
  return hit.slice(-limit);
}

export function summariesBetween(from: number, to: number, limit = 40) {
  return db.getAllSync<{ id: number; started_at: number; title: string; summary: string }>(
    'SELECT id, started_at, title, summary FROM conversations WHERE summary IS NOT NULL AND started_at >= ? AND started_at < ? ORDER BY started_at DESC LIMIT ?',
    [from, to, limit],
  );
}

export function lineById(id: number): Line | null {
  return lines('u.id = ?', [id])[0] ?? null;
}

// ---- Processing status (Today screen) ----

// Rough per-item times observed for Deepgram (15-min file) and a Claude summary.
const SECONDS_PER_FILE = 20;
const SECONDS_PER_SUMMARY = 8;

export function processingStatus() {
  const rec = db.getFirstSync<{ files: number; ms: number | null; failed: number }>(
    `SELECT SUM(status IN ('pending', 'transcribing')) AS files,
            SUM(CASE WHEN status IN ('pending', 'transcribing') THEN duration_ms ELSE 0 END) AS ms,
            SUM(status = 'error') AS failed
     FROM recordings`,
  );
  const summaries = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM conversations WHERE enriched_at IS NULL')?.n ?? 0;
  const files = rec?.files ?? 0;
  return {
    files,
    audioMs: rec?.ms ?? 0,
    failed: rec?.failed ?? 0,
    summaries,
    etaMinutes: Math.ceil((files * SECONDS_PER_FILE + summaries * SECONDS_PER_SUMMARY) / 60),
  };
}
