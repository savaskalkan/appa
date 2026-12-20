// Runs the real DB writes and reads against an in-memory SQLite (see sqlite-shim.cjs).
import { addCoachTasks, reprocessAllRecordings, addNote, deleteNotes, notesToTodos, toggleNote } from '../src/db/store';
import { setKv } from '../src/db/db';
import { coachTasks, computeDayMetrics, dayMetrics, habitTrend, metricsBefore, myInterruptions, reportScores, saveReport } from '../src/db/reports';
import { addRecording, relinkRecordings, ingestTranscript, setTrackMe, createPerson, setTrackPerson, saveEnrichment, saveAfat, dismissAfat, saveDaySentences, setSentenceLearned, importStudyCards, setCardLearned, resetLearnedCards } from '../src/db/store';
import { afatByPerson, afatByTimeOfDay, afatCounts, afatInstances, afatPerDay, afatTotal, conversationAfat, conversationsForAfat } from '../src/db/queries-afat';
import { conversationsBetween, conversationLines, dayStats, dayTimeline, personReport, rankedPhrases, speechStats, notes } from '../src/db/queries';
import type { Utterance } from '../src/services/transcript';
import { recordDictionWords, weakWords } from '../src/db/diction';
import { dayStart, groupedSentences, lineAudio, linesForQuestion, myWords, mySpeakingDays, processingStatus, countedSentenceDays, knownSentences, sentenceDayCounted, sentencesOfDay, studyCardCounts, studyCards, todos } from '../src/db/queries';

const fail = (m: string, v?: unknown) => { console.error('FAIL', m, JSON.stringify(v)); process.exit(1); };
const u = (speaker: number, s: number, e: number, text: string): Utterance => ({ speaker, startMs: s * 1000, endMs: e * 1000, text, words: text.split(' ').length, pauseMs: 0, fillers: {}, confidence: 0.9, unclear: text.includes('Bunu') ? ['bitiririz'] : [] });

const t0 = new Date(); t0.setHours(10, 0, 0, 0);
const T = t0.getTime();

// File 1: I talk most (speaker 0); speaker 1 interrupts me once (starts at 9s while I talk until 10s).
addRecording('r1', 'file:///r1.ogg', T, 900_000, 'live');
ingestTranscript('r1', T, [
  u(0, 0, 10, 'Bir saniye, hemen bakıyorum. Bunu yarın bitiririz.'),
  u(1, 9, 12, 'Tamam, haber ver.'),
  u(0, 13, 20, 'Bir saniye, hemen bakıyorum.'),
]);
// File 2 starts 15 min later; its first line comes 60 s after file 1's last line ended? No: 15 min gap > 2 min, so new conversation.
addRecording('r2', 'file:///r2.ogg', T + 900_000, 900_000, 'live');
ingestTranscript('r2', T + 900_000, [u(1, 0, 5, 'Toplantı başlıyor mu?'), u(0, 6, 14, 'Bir saniye, hemen bakıyorum.')]);
// File 3 continues file 2's conversation (starts 30 s after it).
addRecording('r3', 'file:///r3.ogg', T + 900_000 + 44_000, 600_000, 'live');
ingestTranscript('r3', T + 900_000 + 44_000, [u(0, 0, 4, 'Bunu yarın bitiririz.')]);

const convs = conversationsBetween(T - 3600_000, T + 24 * 3600_000);
if (convs.length !== 2) fail('conversation grouping', convs);
const lines = conversationLines(convs[0].id);
if (lines.length !== 3) fail('second conversation lines', lines.map((l) => l.text));
if (lines[0].speaker.name !== 'Konuşmacı 2') fail('other speaker label', lines[0].speaker);

const top = rankedPhrases('sentence');
if (top[0]?.norm !== 'bir saniye hemen bakıyorum' || top[0].count !== 3) fail('top sentence', top);
if (top.some((p) => p.norm === 'bunu yarın bitiririz')) fail('3-word fragment not listed', top);

// Correct "me" in r2: speaker 1 was actually me → phrases recount.
setTrackMe('r2:1');
const after = rankedPhrases('sentence');
if (after[0]?.count !== 2) fail('rebuild after setTrackMe', after);
setTrackMe('r2:0');

const mert = createPerson('Mert');
setTrackPerson('r1:1', mert);
const rep = personReport(mert);
if (rep.interruptions !== 1) fail('interruptions', rep);
if (rep.theirsMs !== 3000 || rep.mineMs !== 17000) fail('talk share', rep);

saveEnrichment(convs[1].id, 'Sabah', 'Özet', 'gergin', ['Raporu yarın bitir']);
saveEnrichment(convs[1].id, 'Sabah', 'Özet', 'gergin', ['Raporu yarın bitir']);
if (notes().length !== 1) fail('re-enrichment duplicates notes', notes());

const st = speechStats(T - 1000);
if (st.words !== 18 || st.wordsPerMinute !== 37 || st.clarity !== 90) fail('speech stats', st);
const vocab = myWords(new Date(T).setHours(0, 0, 0, 0), new Date(T).setHours(24, 0, 0, 0));
if (vocab.total !== 18 || vocab.distinct !== 7) fail('my vocabulary today', vocab);
if (mySpeakingDays() !== 1) fail('speaking days', mySpeakingDays());
relinkRecordings('file:///new-container/Documents/recordings');
if (lineAudio(lines[0].id)?.uri !== 'file:///new-container/Documents/recordings/r2') fail('relink after container move', lineAudio(lines[0].id));
const ds = dayStats(new Date(T).setHours(0, 0, 0, 0));
if (ds.people !== 2) fail('people count (Mert + unnamed in r2)', ds);
if (dayTimeline(new Date(T).setHours(0, 0, 0, 0)).length !== 30) fail('timeline');
// ---- Faults of the tongue ----
const conv1 = convs[1].id; // the 10:00 conversation with Mert
const myLine = conversationLines(conv1).find((l) => l.speaker.isMe)!;
if (!conversationsForAfat().some((c) => c.id === conv1)) fail('enriched conversation should be queued for afat');
saveAfat(conv1, [
  { utteranceId: myLine.id, afet: 'gibet', note: 'Orada olmayan biri olumsuz anıldı.', at: myLine.at },
  { utteranceId: myLine.id, afet: 'mira', note: 'Haklı çıkmak için tartıştı.', at: myLine.at },
]);
if (conversationsForAfat().some((c) => c.id === conv1)) fail('analyzed conversation queued again');
const week = [T - 7 * 86400_000, T + 86400_000] as const;
let counts = afatCounts(...week);
if (counts.length !== 2 || counts.some((c) => c.now !== 1)) fail('afat counts', counts);
const gibet = afatInstances(...week, 'gibet')[0];
dismissAfat(gibet.id);
saveAfat(conv1, [{ utteranceId: myLine.id, afet: 'gibet', note: 'tekrar', at: myLine.at }]); // re-analysis must not revive it
counts = afatCounts(...week);
if (counts.some((c) => c.afet === 'gibet' && c.now > 0)) fail('dismissed finding came back', counts);
if (afatInstances(...week, 'gibet', true).length !== 1) fail('dismissed kept once', afatInstances(...week, 'gibet', true));
saveAfat(conv1, [{ utteranceId: myLine.id, afet: 'mira', note: 'x', at: myLine.at }]);
const who = afatByPerson(...week);
if (who[0]?.who !== 'Mert' || who[0].n !== 1) fail('afat by person', who);
if (afatByTimeOfDay(...week).find((p) => p.label === 'Sabah')?.n !== 1) fail('afat by time', afatByTimeOfDay(...week));
if ((conversationAfat(conv1).get(myLine.id) ?? []).length !== 1) fail('conversation markers', [...conversationAfat(conv1)]);
const day0 = new Date(T).setHours(0, 0, 0, 0);
const perDay = afatPerDay(14, day0);
if (perDay.length !== 14 || perDay[13].from !== day0 || perDay[13].n !== 1 || perDay[12].n !== 0) fail('afat per day', perDay.slice(-3));
if (afatTotal(day0, day0 + 86400_000) !== 1 || afatTotal(day0 - 86400_000, day0) !== 0) fail('afat day total');
const dayCounts = afatCounts(day0, day0 + 86400_000);
if (dayCounts[0]?.now !== 1 || dayCounts[0].before !== 0) fail('day vs previous day', dayCounts);
setTrackMe('r1:0');
if (!conversationsForAfat().some((c) => c.id === conv1)) fail('setTrackMe should queue re-analysis');

// Weak words: content words Azure scored low at least twice and in at least half of their appearances.
const sw = (word: string, accuracy: number) => ({ word, accuracy, error: 'None' });
recordDictionWords([sw('bitiririz', 55), sw('bir', 20), sw('ama', 30), sw('kalecimiz', 60), sw('toplantı', 95)], T);
recordDictionWords([sw('bitiririz', 62), sw('bir', 25), sw('kalecimiz', 90), sw('toplantı', 50)], T);
recordDictionWords([sw('kalecimiz', 92)], T);
const weak = weakWords();
if (weak.length !== 1 || weak[0].word !== 'bitiririz' || weak[0].n !== 2) fail('weak words: repeated, content words only', weak);
if (weak.some((w) => w.word === 'bir' || w.word === 'kalecimiz')) fail('function words and mostly-fine words left out', weak);

// ---- Assistant retrieval ----
const range = [T - 3600_000, T + 86400_000] as const;
const kw = linesForQuestion(...range, ['bitir'], null);
if (kw.length !== 2 || !kw.every((l) => l.text.toLocaleLowerCase('tr-TR').includes('bitir'))) fail('keyword retrieval', kw.map((l) => l.text));
const withMert = linesForQuestion(...range, [], 'mer');
if (withMert.length !== 3 || withMert.some((l) => l.conversationId !== conv1)) fail('person retrieval', withMert.map((l) => l.text));
if (linesForQuestion(T + 86400_000, T + 2 * 86400_000, [], null).length !== 0) fail('date range retrieval');
const audio = lineAudio(withMert[1].id); // Mert's line in r1 starts at 9 s, ends at 12 s
if (!audio || audio.uri !== 'file:///new-container/Documents/recordings/r1' || audio.fromMs !== 8300 || audio.toMs !== 12500) fail('line audio offsets', audio);

// ---- Processing status ----
addRecording('p1', 'file:///p1.ogg', T + 7200_000, 900_000, 'device');
addRecording('p2', 'file:///p2.ogg', T + 8100_000, 600_000, 'live');
const ps = processingStatus();
if (ps.files !== 2 || ps.audioMs !== 1_500_000 || ps.failed !== 0) fail('processing status', ps);

// ---- Chat threads (old single history is moved into a thread on first load) ----
setKv('assistant.history', JSON.stringify([{ at: 2, question: 'İkinci', answer: 'b', note: false, sources: [] }, { at: 1, question: 'İlk soru', answer: 'a', note: false, sources: [] }]));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const chat = require('../src/db/chat') as typeof import('../src/db/chat');
const migrated = chat.currentThread();
if (!migrated || chat.messages(migrated).map((m) => m.question).join() !== 'İlk soru,İkinci') fail('old history migrated in order', chat.messages(migrated));
chat.startNewThread();
if (chat.messages(chat.currentThread()).length !== 0) fail('new thread starts empty');
chat.remember({ at: 3, question: 'Yeni konu', answer: 'c', note: false, sources: [] });
if (chat.threads().length !== 2 || chat.threads()[0].title !== 'Yeni konu') fail('two threads, newest first', chat.threads());
chat.openThread(migrated);
if (chat.messages(chat.currentThread()).length !== 2) fail('switch back to old thread');
chat.deleteThread(migrated);
if (chat.threads().length !== 1 || chat.currentThread() !== null) fail('delete thread', chat.threads());

// ---- Notes → to-dos, delete, coach tasks ----
addNote('Ahmet’i ara', 'manual');
addNote('Kitabı iade et', 'manual');
const [n1, n2] = notes().filter((n) => n.source === 'manual');
notesToTodos([n1.id]);
if (todos().length !== 1 || notes().some((n) => n.id === n1.id)) fail('note moved to to-dos', todos());
deleteNotes([n2.id]);
if (notes().some((n) => n.id === n2.id)) fail('note deleted');
// Report tasks: a re-run replaces that day's tasks, open ones roll over, never more than 5 open, not in chat to-dos.
const d1 = dayStart(T);
addCoachTasks(d1, ['Yani demeden konuş', 'Cümleyi bitir']);
addCoachTasks(d1, ['Yani demeden konuş', 'Cümleyi bitir', 'Yavaş konuş']);
const open = () => coachTasks().filter((t) => !t.done);
if (open().length !== 3) fail('re-run replaces, not doubles', coachTasks());
toggleNote(open()[0].id);
addCoachTasks(d1 + 86400_000, ['Cümleyi bitir', 'Soru sor', 'Dinle', 'Gülümse', 'Nefes al']);
if (open().length !== 5 || open().filter((t) => t.text === 'Cümleyi bitir').length !== 1) fail('roll over, cap 5, no duplicates', open());
if (coachTasks().length !== 6 || !coachTasks().some((t) => t.done)) fail('checked task still shown', coachTasks());
if (todos().length !== 1) fail('report tasks stay out of chat to-dos', todos());

// ---- Reports ----
if (myInterruptions(dayStart(T)) !== 0) fail('my interruptions', myInterruptions(dayStart(T)));
saveReport({ day: dayStart(T), createdAt: T, summary: 's', followUp: '', tasks: [], diction: null,
  areas: [{ key: 'style', score: 6, verdict: '', wrong: [], missing: [], advice: [] }, { key: 'diction', score: 7, verdict: '', wrong: [], missing: [], advice: [] }, { key: 'afat', score: 8, verdict: '', wrong: [], missing: [], advice: [] }] });
const sc = reportScores(3, dayStart(T));
if (sc.length !== 3 || sc[2].diction !== 7 || sc[0].style !== null) fail('report scores', sc);

// Habits per day (same words as my vocabulary count) and forgotten report days.
const ht = habitTrend(3, dayStart(T));
const todayWords = myWords(dayStart(T), dayStart(T) + 86400_000).total;
if (ht.length !== 3 || ht[2].counts.words !== todayWords || ht[0].counts.words !== 0) fail('habit trend per day', [ht, todayWords]);
// Day metrics: measured from local data (with the report's scores), stored for earlier days when asked.
const dmToday = computeDayMetrics(dayStart(T));
if (!dmToday || dmToday.words !== todayWords || dmToday.scores.diction !== 7 || computeDayMetrics(dayStart(T) - 86400_000)) fail('day metrics', dmToday);
const before = metricsBefore(dayStart(T) + 86400_000);
// A finished day is stored once measured; today is measured every time, since it is still going on.
if (before.length !== 1 || before[0].day !== dayStart(T) || !!dayMetrics(dayStart(T)) !== dayStart(T) < dayStart()) fail('earlier days measured, finished ones stored', before);

// ---- Voiceprint labels: only a matched voice is me; a matched person is named; reprocess starts over ----
const kamil = createPerson('Elif');
addRecording('v1', 'file:///v1.ogg', T + 10_800_000, 60_000, 'device');
ingestTranscript('v1', T + 10_800_000, [u(0, 0, 30, 'Uzun konuşan arkadaşım.'), u(1, 31, 33, 'Kısa ben.')], new Map([[0, `person:${kamil}`], [1, 'me']]));
const v1 = conversationLines(conversationsBetween(T + 10_700_000, T + 10_900_000)[0].id);
if (v1[0].speaker.name !== 'Elif' || !v1[1].speaker.isMe) fail('labels set me and person', v1.map((l) => l.speaker));
addRecording('v2', 'file:///v2.ogg', T + 14_400_000, 60_000, 'device');
ingestTranscript('v2', T + 14_400_000, [u(0, 0, 30, 'Sadece başkası konuşuyor.')], new Map([[0, 'SPEAKER_01']]));
if (conversationLines(conversationsBetween(T + 14_300_000, T + 14_500_000)[0].id)[0].speaker.isMe) fail('unmatched single voice is not me');
// Sentences: one day's answer replaces that day; a known sentence keeps its row and adds up over days.
const D1 = dayStart(T), D2 = dayStart(T) + 86400_000;
saveDaySentences(D1, [{ id: null, text: 'Dur, bir bakayım.', english: 'Hold on, let me check.', casual: 'One sec.', count: 4, said: ['bir bakayım hemen', 'dur bakıyorum'] }]);
const known = knownSentences();
if (known.length !== 1 || !sentenceDayCounted(D1) || sentenceDayCounted(D2)) fail('day counted, sentence known', known);
saveDaySentences(D2, [{ id: known[0].id, text: 'x', english: 'ignored', casual: '', count: 3, said: ['hemen kontrol ediyorum'] }, { id: null, text: 'Hadi gidelim.', english: "Let's go.", casual: '', count: 1, said: [] }]);
const all = groupedSentences();
if (all.length !== 1 || all[0].total !== 7 || all[0].variants !== 3 || all[0].english !== 'Hold on, let me check.' || all[0].text !== 'Dur, bir bakayım.') fail('sentence summed over days', all);
const day2 = sentencesOfDay(D2);
if (day2.length !== 2 || day2[0].count !== 3 || day2[0].total !== 7 || day2[0].said.join() !== 'hemen kontrol ediyorum') fail('one day', day2);
saveDaySentences(D2, [{ id: known[0].id, text: 'x', english: '', casual: '', count: 2, said: [] }]);
if (sentencesOfDay(D2).length !== 1 || groupedSentences()[0].total !== 6 || countedSentenceDays() !== 2) fail('re-count replaces the day');
setSentenceLearned(known[0].id, true);
if (!groupedSentences()[0].learned) fail('sentence learned');

// Swipe deck: most said first; a re-import updates the English and keeps what I learned.
importStudyCards([{ text: 'Bir bakayım.', english: 'Let me check.', count: 5 }, { text: 'Aynen öyle.', english: 'Exactly.', count: 9 }]);
importStudyCards([{ text: 'Bir bakayım.', english: 'Hold on, let me check.', count: 6 }]);
const deck = studyCards();
if (deck.map((c) => c.text).join('|') !== 'Aynen öyle.|Bir bakayım.' || deck[1].english !== 'Hold on, let me check.') fail('deck order and update', deck);
setCardLearned(deck[0].id, true);
importStudyCards([{ text: 'Aynen öyle.', english: 'Exactly.', count: 9 }]);
if (studyCards().length !== 1 || studyCardCounts().learned !== 1) fail('learned survives re-import', studyCardCounts());
resetLearnedCards();
if (studyCards().length !== 2) fail('reset learned');

reprocessAllRecordings();
if (conversationsBetween(0, Number.MAX_SAFE_INTEGER).length || processingStatus().files !== 7) fail('reprocess clears and queues all', processingStatus());

console.log('store ok:', convs.length, 'conversations,', top.length, 'sentences, interruptions', rep.interruptions);
