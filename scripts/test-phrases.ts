// Checks Deepgram parsing, "me" guessing and phrase extraction on a small realistic sample.
import { parseDeepgram, guessMe, splitByTurns } from '../src/services/transcript';
import { candidateGroups, planGroups } from '../src/services/sentences-core';
import { extractPhrases, isRealSentence, normalize, pruneExpressions, rankSentences, RankedPhrase, wordStats } from '../src/services/phrases';

const fail = (m: string, v?: unknown) => { console.error('FAIL', m, JSON.stringify(v)); process.exit(1); };
const w = (word: string, start: number, end: number, speaker: number) => ({ word, start, end, speaker });

const res = { results: { utterances: [
  { start: 0, end: 3, speaker: 0, transcript: 'Bir saniye, hemen bakıyorum. Yani tamam.', words: [w('bir', 0, .2, 0), w('saniye', .2, .6, 0), w('hemen', 1.4, 1.7, 0), w('bakıyorum', 1.7, 2.2, 0), w('yani', 2.3, 2.5, 0), w('tamam', 2.6, 3, 0)] },
  { start: 3.5, end: 4.5, speaker: 1, transcript: 'Tamam.', words: [w('tamam', 3.5, 4.5, 1)] },
  { start: 5, end: 9, speaker: 0, transcript: 'Bir saniye, hemen bakıyorum!', words: [w('bir', 5, 5.2, 0), w('saniye', 5.2, 5.6, 0), w('hemen', 5.7, 6, 0), w('bakıyorum', 6, 9, 0)] },
] } };

const us = parseDeepgram(res);
if (us.length !== 3) fail('utterance count', us.length);
if (us[0].pauseMs !== 800) fail('pause', us[0].pauseMs);
if (us[0].fillers.yani !== 1) fail('filler', us[0].fillers);
if (guessMe(us) !== 0) fail('me', guessMe(us));
if (normalize('Bir saniye, hemen BAKIYORUM!') !== 'bir saniye hemen bakıyorum') fail('normalize', normalize('Bir saniye, hemen BAKIYORUM!'));
if (normalize('İyi ki geldin') !== 'iyi ki geldin') fail('turkish dotted I', normalize('İyi ki geldin'));

const counts = new Map<string, RankedPhrase>();
for (const u of us.filter((u) => u.speaker === 0)) {
  for (const h of extractPhrases(u.text)) {
    const key = `${h.kind}:${h.norm}`;
    const cur = counts.get(key) ?? { ...h, count: 0 };
    cur.count++;
    counts.set(key, cur);
  }
}
const ranked = pruneExpressions([...counts.values()].sort((a, b) => b.count - a.count));
const top = ranked[0];
if (top.kind !== 'sentence' || top.norm !== 'bir saniye hemen bakıyorum' || top.count !== 2) fail('top sentence', top);
if (ranked.some((p) => p.norm === 'yani tamam')) fail('stopword-only sentence kept', ranked);
if (ranked.some((p) => p.norm === 'saniye hemen bakıyorum')) fail('subsumed expression kept', ranked);
const ws = wordStats(['Iıı, Bir saniye! Bir saniye 3 dakika.', 'ee İyi']);
if (ws.total !== 6 || ws.distinct !== 4) fail('word stats skip sounds and numbers, fold case', ws);
// Deepgram merged two people into speaker 0; voiceprint turns split the line word by word.
const merged = { results: { utterances: [
  { start: 0, end: 4, speaker: 0, transcript: 'Sen iyisin değil mi? Ben iyiyim ya.', words: [w('sen', 0, .3, 0), w('iyisin', .3, .8, 0), w('değil', .8, 1.1, 0), w('mi?', 1.1, 1.4, 0), w('ben', 2, 2.3, 0), w('iyiyim', 2.3, 2.8, 0), w('ya.', 2.8, 3.1, 0)] },
] } };
const split = splitByTurns(merged, [{ start: 0, end: 1.5, label: 'me' }, { start: 1.9, end: 3.2, label: 'person:2' }]);
if (split.utterances.map((u) => u.text).join(' | ') !== 'sen iyisin değil mi? | ben iyiyim ya.') fail('split by turns', split.utterances.map((u) => u.text));
if (split.labels.get(split.utterances[0].speaker) !== 'me' || split.labels.get(split.utterances[1].speaker) !== 'person:2') fail('turn labels', [...split.labels]);
// Words outside every turn go to the nearest one (here all to me, one line).
const near = splitByTurns(merged, [{ start: 0, end: 1, label: 'me' }]);
if (near.utterances.length !== 1 || near.labels.get(0) !== 'me') fail('nearest turn', near.utterances);

// A turn edge that cuts a sentence ("…değil" | "mi? Ben…") is moved to the sentence end.
const edge = splitByTurns(
  { results: { utterances: [{ start: 0, end: 3, speaker: 0, transcript: '', words: [w('Sen', 0, .3, 0), w('iyisin', .3, .8, 0), w('değil', .8, 1.1, 0), w('mi?', 1.1, 1.4, 0), w('Ben', 1.5, 1.8, 0), w('iyiyim', 1.8, 2.3, 0), w('ya.', 2.3, 2.6, 0)] }] } },
  [{ start: 0, end: 1.15, label: 'me' }, { start: 1.15, end: 3, label: 'person:2' }],
);
if (edge.utterances.map((u) => u.text).join(' | ') !== 'Sen iyisin değil mi? | Ben iyiyim ya.') fail('sentence edge fixed', edge.utterances.map((u) => u.text));

// Only full, meaningful sentences are learnt.
if (isRealSentence('ya oğlum ya') || isRealSentence('tamam kanka aynen ya') || isRealSentence('bir saniye')) fail('fragments rejected');
if (!isRealSentence('bunu yarın bitiririz kanka') || !isRealSentence('bir saniye hemen bakıyorum')) fail('real sentences kept');
const rs = rankSentences(['Bir saniye, hemen bakıyorum. Ya oğlum ya.', 'Bir saniye hemen bakıyorum!', 'Bunu yarın bitiririz kanka.']);
if (rs.length !== 2 || rs[0].norm !== 'bir saniye hemen bakıyorum' || rs[0].count !== 2) fail('day sentences ranked', rs);

// Grouping answers: offered ids are reused, unknown ids and new keys become groups, bad rows are skipped.
const cands = candidateGroups([{ text: 'Toplantıyı yarına alalım' }], [{ id: 1, text: 'Toplantı yarın mı?' }, { id: 2, text: 'Kahve içelim' }]);
if (cands.length !== 1 || cands[0].id !== 1) fail('candidate groups by shared word stem', cands);
const g = (i: number, group: string, corrected = `c${i}`) => ({ i, group, corrected, english: `e${i}`, casual: '' });
const plan = planGroups(5, [g(0, 'g1'), g(1, 'n1'), g(2, 'n1'), g(3, 'g9'), g(4, 'n2', ' '), g(7, 'n3'), g(1, 'n4')], new Set([1]));
if (plan.created.map((c) => `${c.key}:${c.text}`).join() !== 'n1:c1,i3:c3') fail('groups created', plan.created);
if (plan.assign.map((a) => `${a.index}>${'id' in a.ref ? a.ref.id : a.ref.key}`).join() !== '0>1,1>n1,2>n1,3>i3') fail('groups assigned', plan.assign);

console.log('phrases ok:', ranked.slice(0, 4).map((p) => `${p.kind}:${p.norm}x${p.count}`).join(' | '));
