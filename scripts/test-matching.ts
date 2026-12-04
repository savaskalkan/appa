// Wake-word spellings and speaker-to-voiceprint mapping.
import { detectWake, mapSpeakersToLabels } from '../src/services/matching';

const fail = (m: string, v?: unknown) => { console.error('FAIL', m, JSON.stringify(v)); process.exit(1); };
const cases: [string, boolean, string][] = [
  ['Appa, dün Elif ne demişti?', true, 'dün Elif ne demişti?'],
  ['apa not al yarın ara', true, 'not al yarın ara'],
  ['Abba.', true, ''],
  ['Apacığım bugün kiminle konuştum', true, 'bugün kiminle konuştum'],
  ['Yarın Ankara’ya gidiyorum', false, ''],
  ['kapak açık mı', false, ''],
];
for (const [text, wake, rest] of cases) {
  const r = detectWake(text);
  if (r.wake !== wake || (wake && r.rest !== rest)) fail(`wake: ${text}`, r);
}

const speakers = [
  { speaker: 0, startMs: 0, endMs: 10_000 }, { speaker: 1, startMs: 10_000, endMs: 14_000 }, { speaker: 0, startMs: 14_000, endMs: 20_000 },
  { speaker: 2, startMs: 20_000, endMs: 22_000 },
];
const identified = [
  { label: 'me', startMs: 0, endMs: 9_500 }, { label: 'person:3', startMs: 10_200, endMs: 14_000 }, { label: 'me', startMs: 14_000, endMs: 20_000 },
  { label: null, startMs: 20_000, endMs: 22_000 },
];
const m = mapSpeakersToLabels(speakers, identified);
if (m.get(0) !== 'me' || m.get(1) !== 'person:3' || m.has(2)) fail('mapping', [...m]);
// The same label is never given to two speakers.
const dup = mapSpeakersToLabels([{ speaker: 0, startMs: 0, endMs: 1000 }, { speaker: 1, startMs: 1000, endMs: 2000 }], [{ label: 'me', startMs: 0, endMs: 2000 }]);
if (dup.size !== 1) fail('duplicate label', [...dup]);
console.log('matching ok');
