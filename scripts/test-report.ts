// Checks the pure parts of the evening report: clip picking, averaging, day metrics, the transcript cut,
// the prompt and the answer clean-up.
import { DayLine, DayMetrics, countWordHabits, normalizeReport, pickClips, reportPrompt, speechMetrics, transcriptForReport, trendLines, weightedMean } from '../src/services/report-core';

const fail = (m: string, v?: unknown) => { console.error('FAIL', m, JSON.stringify(v)); process.exit(1); };

// 20 lines over the day; 3 too short, 1 too long for Azure.
const lines = Array.from({ length: 20 }, (_, i) => ({ id: i, at: i * 3600_000, durationMs: i < 3 ? 2000 : i === 10 ? 40_000 : 4000 + i * 500 }));
const clips = pickClips(lines, 6);
if (clips.length !== 6) fail('six clips', clips);
if (clips.some((c) => c.durationMs < 4000 || c.durationMs > 28_000)) fail('clip length limits', clips);
if (clips.some((c, i) => i && c.at <= clips[i - 1].at)) fail('clips in time order', clips);
if (pickClips(lines.slice(3, 6), 6).length !== 3) fail('few lines all kept');
if (pickClips(lines, 3, 12_000).some((c) => c.durationMs < 12_000)) fail('minimum length for tone clips');

if (weightedMean([{ value: 80, weight: 1 }, { value: 50, weight: 3 }, { value: null, weight: 9 }]) !== 58) fail('weighted mean');
if (weightedMean([]) !== null) fail('empty mean');

// A small day: a talk with Deniz (conversation 1) and a TV playing alone (conversation 2).
const T = new Date(2026, 11, 3, 12, 0).getTime();
const l = (s: number, e: number, isMe: boolean, who: string, text: string, conversationId = 1): DayLine => ({ at: T + s * 1000, endAt: T + e * 1000, isMe, who, text, conversationId });
const day: DayLine[] = [
  l(0, 60, false, 'Deniz', 'Hafta sonu için bir plan yaptın mı, ne diyorsun?'),
  l(61, 64, true, 'SEN', 'Sen nasıl dersen kanka.'),
  l(65, 70, false, 'Deniz', 'Sen bilirsin değil kardeşim, net ol.'),
  l(71, 80, true, 'SEN', 'Yani şey, bilemedim ya. Siktir et, yarın bakarız?'),
  l(81, 82, true, 'SEN', 'Tamam.'),
  l(100, 400, false, 'Diğer', 'Haberlerde bugün ekonomi gündemi vardı ve uzun uzun anlatıldı.', 2),
];
const m = speechMetrics(day);
if (m.myWords !== 13 || m.questions !== 1 || m.profanity !== 1) fail('words, questions, profanity', m);
if (m.shortLinePct !== 33 || m.medianLineWords !== 4) fail('line lengths', m);
if (!m.slang.some(([w]) => w === 'kanka') || !m.hedges.some(([w]) => w === 'bilemedim')) fail('slang and hedges', m);
if (m.partners.length !== 1 || m.partners[0][0] !== 'Deniz') fail('TV not counted as a partner', m.partners);
const tr = transcriptForReport(day);
if (tr.total !== 1 || tr.text.includes('Haberlerde') || !tr.text.includes('Deniz: Sen bilirsin değil kardeşim')) fail('transcript keeps my conversations only', tr);
if (transcriptForReport(day, 10).kept !== 0) fail('budget respected');

const prompt = reportPrompt({
  dayLabel: 'Perşembe 3 Aralık', metrics: m, wordsPerMinute: 157, avgPauseSec: 0.6, clarity: 88, interruptions: 3,
  afat: [{ name: 'Gıybet', text: 'Ahmet zaten hep geç kalır.', note: 'Orada olmayan biri hakkında' }],
  weakWords: ['şöyle'], tasks: [{ text: 'Yani demeden konuş', done: true }], taskRoom: 2, transcript: tr,
  diction: { clips: 4, seconds: 61, accuracy: 82, fluency: 76, overall: 79, lowWords: ['şöyle'], intonation: 6, stress: 7, pace: 5, coach: 'Hızlı.', errors: [],
    tone: [{ at: '20:18', emotion: 'kararlı', tension: 4, warmth: 5, energy: 6, note: 'Doğal ve coşkulu.' }] },
  trend: ['- Dolgu (100 kelimede): bugün 1,9 · bir önceki gün 2,6 · önceki 3 gün ort. 2,4 (düşük olması iyi)'],
});
for (const part of ['157 kelime/dk', 'doğruluk 82', 'Gıybet', 'Yani demeden konuş (tamamlandı işaretlendi)', 'YENİ GÖREV HAKKI: en fazla 2', '20:18 ses tonu: kararlı', 'küfür: 1', 'Deniz: Sen bilirsin', 'GİDİŞAT', 'bugün 1,9 · bir önceki gün 2,6']) {
  if (!prompt.includes(part)) fail(`prompt has "${part}"`, prompt);
}

const r = normalizeReport({
  summary: ' Özet ', followUp: '', progress: [' Dolgu 2,6 → 1,9: iyileşme ', '', '2', '3', '4', '5', '6', '7'],
  strengths: [{ trait: 'Meraklı', quote: 'Tülüşgil kim?' }, { trait: ' ', quote: '' }],
  areas: [{ key: 'communication', score: 14, verdict: 'Net değil', issues: [{ quote: 'Sen nasıl dersen kanka.', why: 'Karar vermiyor', better: 'Ben X derim çünkü…' }, { quote: '', why: '', better: '' }], advice: ['1', '2', '3', '4'] }],
  tasks: ['t1', 't2', 't3', 't4', 't5', 't6'],
});
if (r.areas.map((a) => a.key).join() !== 'style,richness,diction,communication,emotion,afat') fail('six areas in order', r.areas);
const c = r.areas[3];
if (c.score !== 10 || r.areas[0].score !== 0 || r.areas[0].verdict !== 'Veri yetersiz.') fail('scores clamped / missing area', r.areas);
if (c.issues.length !== 1 || c.advice.length !== 3) fail('issues and advice cleaned', c);
if (r.strengths?.length !== 1 || r.tasks.length !== 5 || r.summary !== 'Özet') fail('strengths, tasks, summary', r);
if (r.progress?.length !== 6 || r.progress[0] !== 'Dolgu 2,6 → 1,9: iyileşme') fail('progress cleaned', r.progress);

// Trend: the day against the last earlier day and the average; a metric no earlier day has is left out.
const dm = (day: number, fillersPer100: number, accuracy: number | null, words = 1000): DayMetrics => ({
  day, minutes: 60, words, variety: 0.6, wpm: 150, fillersPer100, slang: 20, profanity: 4, questions: 30, interruptions: 2,
  shortLinePct: 20, afat: 5, accuracy, fluency: null, intonation: null, scores: day === 3 ? { style: 6 } : {},
});
const tl = trendLines(dm(4, 1.9, 70), [dm(1, 2.4, null), dm(3, 2.6, null), dm(2, 2.2, null)]);
const filler = tl.find((l) => l.startsWith('- Dolgu'));
if (filler !== '- Dolgu (100 kelimede): bugün 1,9 · bir önceki gün 2,6 · önceki 3 gün ort. 2,4 (düşük olması iyi)') fail('filler trend line', tl);
if (tl.some((l) => l.includes('Azure doğruluk'))) fail('no earlier accuracy, no line', tl);
if (!tl.some((l) => l.startsWith('- Küfür (1000 kelimede): bugün 4 ·'))) fail('profanity per 1000 words', tl);
if (!tl.some((l) => l.includes('puanı (/10): bugün - · bir önceki gün 6 · önceki 1 gün ort. 6'))) fail('earlier area score shown', tl);
if (trendLines(dm(4, 1, null), []).length) fail('no earlier days, no trend');
const hc = countWordHabits(['Şey kanka, ya oğlum ya.', 'Siktir et şey.']);
if (hc.sey !== 2 || hc.kanka !== 1 || hc.ya !== 2 || hc.oglum !== 1 || hc.kufur !== 1 || hc.words !== 8) fail('habit counts', hc);

console.log('report ok:', clips.map((x) => x.id).join(','), `| ${m.myWords} words, partners ${m.partners.map(([w]) => w).join(',')}`);
