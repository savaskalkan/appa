// Manual check against the real Claude API (costs a few cents): seeds two days of conversations and asks
// a dated, person-specific question plus a follow-up. Run with APPA_ANTHROPIC set:
//   APPA_ANTHROPIC=... npx tsx --require ./scripts/sqlite-shim.cjs scripts/live-assistant.ts
import { addRecording, createPerson, ingestTranscript, setTrackPerson } from '../src/db/store';
import { loadSecrets } from '../src/services/settings';
import { ask } from '../src/services/assistant';
import type { Utterance } from '../src/services/transcript';

const u = (speaker: number, s: number, e: number, text: string): Utterance => ({ speaker, startMs: s * 1000, endMs: e * 1000, text, words: text.split(' ').length, pauseMs: 0, fillers: {}, confidence: 0.9, unclear: [] });
const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1); yesterday.setHours(14, 20, 0, 0);
const today = new Date(); today.setHours(9, 0, 0, 0);

async function main() {
  await loadSecrets();
  addRecording('y1', 'file:///y1.ogg', yesterday.getTime(), 900_000, 'live');
  ingestTranscript('y1', yesterday.getTime(), [
    u(1, 0, 6, 'Sunum cuma sabahı müşteriye gidiyor, grafikleri perşembeye bitirmemiz lazım.'),
    u(0, 7, 15, 'Tamam, ben tasarıma bakarım. Sen veriyi bugün çekebilir misin?'),
    u(1, 16, 22, 'Çekerim. Bir de bütçe tablosunu Ahmet’ten isteyelim.'),
    u(0, 23, 30, 'Perşembe öğleden sonra bir saat birlikte çalışalım, olur mu?'),
  ]);
  setTrackPerson('y1:1', createPerson('Elif'));
  addRecording('t1', 'file:///t1.ogg', today.getTime(), 900_000, 'live');
  ingestTranscript('t1', today.getTime(), [u(1, 0, 5, 'Bugün hava çok soğuk, montunu al.'), u(0, 6, 9, 'Tamam anne, aldım.')]);
  setTrackPerson('t1:1', createPerson('Annem'));

  const a = await ask('Dün Elif ile sunum hakkında ne konuştuk?');
  console.log('Q1:', a.answer, '\n   sources:', a.sources.map((s) => `${s.speaker}: ${s.text}`));
  const b = await ask('Peki ben ona ne söz verdim?');
  console.log('Q2:', b.answer, '\n   sources:', b.sources.map((s) => `${s.speaker}: ${s.text}`));
  if (!a.sources.length || !a.answer) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
