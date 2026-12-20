// Checks Deepgram parsing, "me" guessing and phrase extraction on a small realistic sample.
import { parseDeepgram, guessMe, splitByTurns } from '../src/services/transcript';
import { linesForCounting, planDay } from '../src/services/sentences-core';
import { extractPhrases, isRealSentence, normalize, pruneExpressions, RankedPhrase, wordStats } from '../src/services/phrases';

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
// Counting by meaning: a repeated line goes once with its count; the answer reuses known sentences and sums repeats.
const lc = linesForCounting(['Bir bakayım hemen.', 'bir bakayım hemen', 'Tamam, geliyorum.', '  ', 'Bir bakayım hemen!']);
if (lc !== 'Bir bakayım hemen. ×3\nTamam, geliyorum.') fail('lines for counting', lc);
if (linesForCounting(['aaaa', 'bbbb', 'cccc'], 10) !== 'aaaa\nbbbb') fail('lines cut at the budget');
const a = (ref: string, text: string, count: number, said: string[] = []) => ({ ref, text, english: `en ${text}`, casual: '', count, said });
const day = planDay(
  [a('s5', 'Bunu bir tek ben biliyorum.', 2, ['x']), a('', 'Dur, bir bakayım.', 4, ['bir bakayım hemen', 'dur bakıyorum']), a('s99', 'Hadi gidelim.', 3), a('', 'dur bir bakayım', 1, ['hemen bakarım']), a('', ' ', 5), a('s5', 'Bunu bir ben biliyorum', 0)],
  [{ id: 5, text: 'Bunu bir tek ben biliyorum.' }, { id: 7, text: 'Hadi gidelim.' }],
);
if (day.map((d) => `${d.id}:${d.text}:${d.count}`).join('|') !== 'null:Dur, bir bakayım.:5|7:Hadi gidelim.:3|5:Bunu bir tek ben biliyorum.:2') fail('day sentences planned', day);
if (day[0].said.join('|') !== 'bir bakayım hemen|dur bakıyorum|hemen bakarım') fail('said merged and capped', day[0].said);

console.log('phrases ok:', ranked.slice(0, 4).map((p) => `${p.kind}:${p.norm}x${p.count}`).join(' | '));
