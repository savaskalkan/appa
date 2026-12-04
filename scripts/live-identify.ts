// Manual check of the transcription path against the real services: Deepgram writes the words, pyannoteAI
// says who spoke (with the phone's voiceprints, copied from a DB file), splitByTurns joins them.
//   APPA_DEEPGRAM=... APPA_PYANNOTE=... npx tsx --require ./scripts/sqlite-shim.cjs --require ./scripts/live-shim.cjs \
//     scripts/live-identify.ts <recording.ogg> <appa.db with voiceprints>
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { saveVoiceprint } from '../src/db/store-voice';
import { loadSecrets } from '../src/services/settings';
import { transcribeOgg } from '../src/services/deepgram';
import { identifyTurns } from '../src/services/voiceid';
import { parseDeepgram, splitByTurns } from '../src/services/transcript';

async function main() {
  const [file, dbFile] = process.argv.slice(2);
  const phone = new DatabaseSync(dbFile, { readOnly: true });
  for (const v of phone.prepare('SELECT label, voiceprint FROM voiceprints').all() as { label: string; voiceprint: string }[]) saveVoiceprint(v.label, v.voiceprint);
  await loadSecrets();
  const bytes = new Uint8Array(readFileSync(file));
  const dg = await transcribeOgg(bytes);
  const turns = await identifyTurns(bytes);
  const { utterances, labels } = splitByTurns(dg, turns);
  const words = (pick: (l: string) => boolean) => utterances.filter((u) => pick(labels.get(u.speaker) ?? '')).reduce((n, u) => n + u.words, 0);
  console.log(`lines ${parseDeepgram(dg).length} -> ${utterances.length}; my words ${words((l) => l === 'me')} of ${words(() => true)}; voices ${[...labels.values()].join(', ')}`);
  for (const u of utterances.filter((u) => u.startMs >= 55_000 && u.startMs <= 100_000)) {
    console.log(`${(u.startMs / 1000).toFixed(1).padStart(5)} ${labels.get(u.speaker)!.padStart(10)}: ${u.text}`);
  }
}

main().catch((e) => {
  console.error('FAIL', e);
  process.exit(1);
});
