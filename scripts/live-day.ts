// Manual batch: re-transcribes a folder of recordings with the app's path (Deepgram words + pyannoteAI turns,
// split word by word) and writes one JSON line per file. Voiceprints and start times come from a phone DB copy.
//   APPA_DEEPGRAM=... APPA_PYANNOTE=... npx tsx --require ./scripts/sqlite-shim.cjs --require ./scripts/live-shim.cjs \
//     scripts/live-day.ts <folder> <appa.db> <out.jsonl>
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { saveVoiceprint } from '../src/db/store-voice';
import { loadSecrets } from '../src/services/settings';
import { transcribeOgg } from '../src/services/deepgram';
import { identifyTurns } from '../src/services/voiceid';
import { parseDeepgram, splitByTurns } from '../src/services/transcript';

async function main() {
  const [dir, dbFile, out] = process.argv.slice(2);
  const phone = new DatabaseSync(dbFile, { readOnly: true });
  for (const v of phone.prepare('SELECT label, voiceprint FROM voiceprints').all() as { label: string; voiceprint: string }[]) saveVoiceprint(v.label, v.voiceprint);
  const startOf = phone.prepare('SELECT started_at FROM recordings WHERE id = ?');
  await loadSecrets();
  const files = readdirSync(dir).filter((f) => f.endsWith('.ogg')).sort();
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < files.length) {
      const id = files[next++];
      const bytes = new Uint8Array(readFileSync(`${dir}/${id}`));
      const startedAt = (startOf.get(id) as { started_at: number }).started_at;
      try {
        const dg = await transcribeOgg(bytes);
        let utterances = parseDeepgram(dg);
        let labels: [number, string][] = [];
        if (utterances.length) {
          const split = splitByTurns(dg, await identifyTurns(bytes));
          utterances = split.utterances;
          labels = [...split.labels];
        }
        appendFileSync(out, JSON.stringify({ id, startedAt, utterances, labels }) + '\n');
      } catch (e) {
        appendFileSync(out, JSON.stringify({ id, startedAt, error: e instanceof Error ? e.message : String(e) }) + '\n');
      }
      if (++done % 20 === 0) console.log(`${done}/${files.length}`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log('done', done);
}

main().catch((e) => {
  console.error('FAIL', e);
  process.exit(1);
});
