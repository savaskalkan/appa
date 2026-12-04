// Parses the real Azure responses saved in scripts/fixtures (pronunciation REST and gpt-audio coach).
import { readFileSync } from 'node:fs';
import { drillForDay, parseCoach, parsePronunciation, unclearWords } from '../src/services/diction-core';

const fail = (m: string, v?: unknown) => { console.error('FAIL', m, JSON.stringify(v)); process.exit(1); };
const pa = parsePronunciation(JSON.parse(readFileSync('scripts/fixtures/azure-pronunciation.json', 'utf8')));
if (pa.overall !== 94.2 || pa.accuracy !== 91 || pa.fluency !== 98 || pa.completeness !== 100) fail('scores', pa);
if (pa.words.length !== 14 || pa.words.find((w) => w.word === 'yürüyerek')?.accuracy !== 96) fail('words', pa.words.slice(0, 6));
const coachRes = JSON.parse(readFileSync('scripts/fixtures/azure-coach.json', 'utf8'));
const c = parseCoach(coachRes.choices[0].message.content);
if (c.intonation !== 7 || c.stress !== 6 || c.tips.length !== 3 || !c.summary) fail('coach', c);
const wrapped = parseCoach('İşte sonuç:\n```json\n{"tonlama": 12, "vurgu": "5", "tempo": 0, "ozet": "x", "oneriler": "yok"}\n```');
if (wrapped.intonation !== 10 || wrapped.stress !== 5 || wrapped.pace !== 1 || wrapped.tips.length !== 0) fail('coach clamp', wrapped);
try { parsePronunciation({ RecognitionStatus: 'NoMatch' }); fail('NoMatch should throw'); } catch {}
const uw = unclearWords([{ word: 'Geliyorum,', confidence: 0.4 }, { word: 've', confidence: 0.3 }, { word: 'tamam', confidence: 0.95 }], 0.85);
if (JSON.stringify(uw) !== '["geliyorum"]') fail('unclear words', uw);
if (unclearWords([{ word: 'geliyorum', confidence: 0.4 }], 0.5).length) fail('noisy line must be ignored');
if (!drillForDay(new Date(2026, 11, 2))) fail('drill');
console.log('diction ok: pron', pa.overall, 'intonation', c.intonation);
