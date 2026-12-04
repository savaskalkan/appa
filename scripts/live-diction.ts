// Manual check of the diction coach against the real Azure resource: Turkish speech (macOS "Yelda" voice)
// re-muxed by our own Ogg writer, then the app's exact calls. Run with APPA_AZURE set:
//   APPA_AZURE=... npx tsx --require ./scripts/sqlite-shim.cjs --require ./scripts/live-shim.cjs scripts/live-diction.ts
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readOggPackets } from '../src/audio/ogg-read';
import { OggOpusWriter } from '../src/audio/ogg-opus';
import { loadSecrets } from '../src/services/settings';
import { assessPronunciation, coachIntonation, verifyAzureKey } from '../src/services/diction';

// Same as runtime.ts oggFromFrames (that module needs Bluetooth, so it can't load under Node).
function oggFromFrames(frames: Uint8Array[]) {
  const writer = new OggOpusWriter(16000);
  const parts = [writer.header(), ...frames.map((f) => writer.push(f)).filter((p): p is Uint8Array => !!p), writer.flush(true)!];
  const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((off, p) => (bytes.set(p, off), off + p.length), 0);
  return bytes;
}

const TEXT = 'Bugün hava çok güzel, biraz yürüyüş yapalım.';

async function main() {
  execSync(`say -v Yelda -o /tmp/appa-tr.aiff "${TEXT}"`);
  execSync('ffmpeg -loglevel error -y -i /tmp/appa-tr.aiff -ar 16000 -ac 1 -c:a libopus -b:a 32k -frame_duration 20 /tmp/appa-tr.ogg');
  process.env.APPA_DECODE_SRC = '/tmp/appa-tr.ogg';
  // Same path as pendant audio: bare Opus frames → our Ogg writer.
  const ogg = oggFromFrames(readOggPackets(new Uint8Array(readFileSync('/tmp/appa-tr.ogg'))).map((p) => p.packet));
  await loadSecrets();
  console.log('key valid:', await verifyAzureKey(process.env.APPA_AZURE!));
  const p = await assessPronunciation(ogg, TEXT);
  console.log('pronunciation:', p.overall, p.accuracy, p.fluency, p.completeness, `${p.words.length} words`);
  const c = await coachIntonation(ogg, TEXT);
  console.log('coach:', c.intonation, c.stress, c.pace, c.summary);
  // Free speech, as the evening report uses it: no reference text, everyday-speech coach prompt.
  const f = await assessPronunciation(ogg);
  console.log('free speech:', f.accuracy, f.fluency, f.overall, f.recognized);
  const fc = await coachIntonation(ogg, TEXT, true);
  console.log('free coach:', fc.intonation, fc.stress, fc.pace, fc.summary);
}

main().catch((e) => {
  console.error('FAIL', e);
  process.exit(1);
});
