// Voice-tone summary (pure) and its DB layer against in-memory SQLite. No network.
import { addRecording, ingestTranscript, saveEnrichment } from '../src/db/store';
import { conversationsBetween } from '../src/db/queries';
import { conversationsForVoiceMood, energyByDay, myVoiceClipPlan, saveVoiceMood, voiceMoodFor, voiceMoodSplit } from '../src/db/store-voicemood';
import { BsResult, energyScore, multipartBody, summarizeResults, topEmotion } from '../src/services/voicemood-core';
import type { Utterance } from '../src/services/transcript';

const fail = (m: string, v?: unknown) => { console.error('FAIL', m, JSON.stringify(v)); process.exit(1); };
const near = (a: number | null | undefined, b: number, eps = 1e-3) => a !== null && a !== undefined && Math.abs(a - b) < eps;

// ---- summarizeResults on an API-shaped sample ----
const p = (pairs: [string, string][]) => pairs.map(([label, posterior]) => ({ label, posterior }));
const sample: BsResult[] = [
  { id: '0', startTime: '0.209', endTime: '7.681', task: 'emotion', level: 'utterance', finalLabel: 'sad',
    prediction: p([['sad', '0.7969'], ['neutral', '0.1500'], ['happy', '0.0331'], ['angry', '0.0200']]) },
  { id: '1', startTime: '8.000', endTime: '10.000', task: 'emotion', level: 'utterance', finalLabel: 'happy',
    prediction: p([['happy', '1.0'], ['sad', '0'], ['neutral', '0'], ['angry', '0']]) },
  { id: '0', startTime: '0.209', endTime: '7.681', task: 'strength', level: 'utterance', finalLabel: 'weak',
    prediction: p([['weak', '0.8'], ['strong', '0.2']]) },
  { id: '1', startTime: '8.000', endTime: '10.000', task: 'strength', level: 'utterance', finalLabel: 'strong',
    prediction: p([['strong', '1.0']]) },
  { id: '0', startTime: '0.209', endTime: '7.681', task: 'engagement', level: 'utterance', finalLabel: 'disengaged',
    prediction: p([['engaged', '0.25'], ['disengaged', '0.75']]) },
  { id: '0', startTime: '0.209', endTime: '7.681', task: 'positivity', level: 'utterance', finalLabel: 'negative',
    prediction: p([['negative', '0.9'], ['positive', '0.1']]) },
];
const sum = summarizeResults(sample);
const d0 = 7.681 - 0.209;
if (!near(sum.seconds, d0 + 2)) fail('seconds', sum);
const shareSum = Object.values(sum.emotions).reduce((a, b) => a + b, 0);
if (!near(shareSum, 1)) fail('emotion shares sum to 1', sum.emotions);
if (!near(sum.emotions.sad, (d0 * 0.7969) / (d0 + 2))) fail('sad share is duration weighted', sum.emotions);
if (!near(sum.emotions.happy, (d0 * 0.0331 + 2) / (d0 + 2))) fail('happy share', sum.emotions);
if (topEmotion(sum.emotions).emotion !== 'sad') fail('top emotion', sum.emotions);
// strength: seg0 0.2, seg1 1.0; engagement: seg0 0.25. Positivity is not energy.
const expectEnergy = (0.2 * d0 + 1.0 * 2 + 0.25 * d0) / (d0 + 2 + d0);
if (!near(sum.energy, expectEnergy)) fail('energy', { got: sum.energy, expectEnergy });
if (energyScore('disengaged') !== 0 || energyScore('not engaged') !== 0 || energyScore('High') !== 1 || energyScore('medium') !== 0.5) fail('energy labels');
const empty = summarizeResults([]);
if (empty.seconds !== 0 || empty.energy !== null) fail('empty results', empty);

const body = new TextDecoder().decode(multipartBody('B', { name: 'x' }, { field: 'file', filename: 'a.ogg', type: 'audio/ogg', bytes: new Uint8Array([79, 103, 103, 83]) }));
if (!body.includes('name="name"\r\n\r\nx\r\n') || !body.includes('filename="a.ogg"\r\nContent-Type: audio/ogg\r\n\r\nOggS\r\n--B--')) fail('multipart', body);

// ---- DB ----
const u = (speaker: number, s: number, e: number, text: string): Utterance => ({ speaker, startMs: s * 1000, endMs: e * 1000, text, words: text.split(' ').length, pauseMs: 0, fillers: {}, confidence: 0.9, unclear: [] });
const t0 = new Date(); t0.setHours(0, 30, 0, 0);
const T = t0.getTime();

// Conversation A today: I (speaker 0) talk 15 s in r1.
addRecording('r1', 'file:///r1.ogg', T, 900_000, 'live');
ingestTranscript('r1', T, [u(0, 2, 10, 'Bugün çok işim var.'), u(1, 10, 12, 'Anladım.'), u(0, 13, 20, 'Akşam konuşuruz.')]);
// Conversation B an hour later: only 5 s of me.
addRecording('r2', 'file:///r2.ogg', T + 3600_000, 900_000, 'live');
ingestTranscript('r2', T + 3600_000, [u(0, 0, 5, 'Tamam.'), u(1, 6, 8, 'Peki.')]);

const convs = conversationsBetween(T - 1000, T + 86400_000);
if (convs.length !== 2) fail('two conversations', convs);
const [b, a] = convs; // newest first
if (conversationsForVoiceMood().length) fail('unsummarized conversations must wait');
saveEnrichment(a.id, 'A', 'Özet', 'sakin', []);
saveEnrichment(b.id, 'B', 'Özet', 'sakin', []);
const queue = conversationsForVoiceMood().map((c) => c.id);
if (queue.join() !== [b.id, a.id].join()) fail('queue newest first', queue);

const plan = myVoiceClipPlan(a.id);
if (!plan || plan.uri !== 'file:///r1.ogg' || plan.myMs !== 15_000 || plan.ranges[0].fromMs !== 2000 || plan.ranges[1].toMs !== 20_000) fail('clip plan', plan);
if ((myVoiceClipPlan(b.id)?.myMs ?? 0) >= 8000) fail('B has too little of me', myVoiceClipPlan(b.id));

if (voiceMoodSplit() !== null || energyByDay().some((d) => d.energy !== null)) fail('no data yet');
saveVoiceMood(b.id); // skipped quietly
saveVoiceMood(a.id, { seconds: sum.seconds, emotions: sum.emotions, energy: sum.energy, raw: JSON.stringify(sample) });
if (conversationsForVoiceMood().length) fail('analyzed conversations leave the queue');

const vm = voiceMoodFor(a.id);
if (!vm || !near(vm.energy, expectEnergy) || !near(vm.emotions?.sad, sum.emotions.sad) || vm.error) fail('voiceMoodFor', vm);
const skipped = voiceMoodFor(b.id);
if (!skipped || skipped.emotions || skipped.energy !== null || skipped.error) fail('skipped row', skipped);

// A second measured conversation the same day: all neutral over 10 s, energy 1.
addRecording('r3', 'file:///r3.ogg', T + 7200_000, 900_000, 'live');
ingestTranscript('r3', T + 7200_000, [u(0, 0, 12, 'Toplantı iyi geçti.')]);
const c = conversationsBetween(T + 7000_000, T + 86400_000)[0];
saveVoiceMood(c.id, { seconds: 10, emotions: { happy: 0, neutral: 1, sad: 0, angry: 0 }, energy: 1, raw: '[]' });
saveVoiceMood(9999, { error: 'Behavioral Signals sesi işleyemedi' });

const split = voiceMoodSplit();
const total = sum.seconds + 10;
if (!split || split.conversations !== 2 || !near(split.seconds, total)) fail('split totals', split);
if (!near(split!.emotions.neutral, (sum.emotions.neutral * sum.seconds + 10) / total)) fail('split weighting', split);
if (!near(Object.values(split!.emotions).reduce((x, y) => x + y, 0), 1)) fail('split sums to 1', split);

const days = energyByDay();
if (days.length !== 7) fail('7 days', days);
if (!near(days[6].energy, (expectEnergy * sum.seconds + 10) / total)) fail('today energy weighted', days[6]);
if (days.slice(0, 6).some((d) => d.energy !== null)) fail('earlier days empty', days);
const weekday = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'][new Date().getDay()];
if (days[6].label !== weekday) fail('weekday label', days[6]);

console.log('voicemood ok:', `top ${topEmotion(split!.emotions).emotion}, energy today ${Math.round(100 * days[6].energy!)}%`);
