// Round-trip check: split an ffmpeg-made Ogg Opus file into packets, re-mux with OggOpusWriter.
import { readFileSync, writeFileSync } from 'node:fs';
import { OggOpusWriter, opusPacketSamples } from '../src/audio/ogg-opus';

const src = readFileSync(process.argv[2]);
const packets: Uint8Array[] = [];
let pos = 0, carry: number[] = [], pageNo = 0;
while (pos < src.length) {
  const segs = src[pos + 26];
  const lacing = src.subarray(pos + 27, pos + 27 + segs);
  let off = pos + 27 + segs;
  for (const l of lacing) {
    carry.push(...src.subarray(off, off + l)); off += l;
    if (l < 255) { if (pageNo >= 2) packets.push(Uint8Array.from(carry)); carry = []; }
  }
  pos = off; pageNo++;
}
const w = new OggOpusWriter(16000);
const parts: Uint8Array[] = [w.header()];
let samples = 0;
for (const p of packets) { samples += opusPacketSamples(p); const page = w.push(p); if (page) parts.push(page); }
parts.push(w.flush(true)!);
writeFileSync(process.argv[3], Buffer.concat(parts));
console.log(`packets=${packets.length} seconds=${samples / 48000} sizes=${packets.slice(0,3).map(p=>p.length)}`);
