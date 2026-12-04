// Reads Opus packets back out of an Ogg file and cuts time ranges into a new file (voice samples).
import { OggOpusWriter, opusPacketSamples } from './ogg-opus';

export type TimedPacket = { startMs: number; packet: Uint8Array };

export function readOggPackets(bytes: Uint8Array): TimedPacket[] {
  const out: TimedPacket[] = [];
  let pos = 0;
  let pageNo = 0;
  let carry: number[] = [];
  let samples = 0;
  while (pos + 27 <= bytes.length && bytes[pos] === 0x4f && bytes[pos + 1] === 0x67) {
    const segments = bytes[pos + 26];
    let off = pos + 27 + segments;
    for (let i = 0; i < segments; i++) {
      const len = bytes[pos + 27 + i];
      for (let j = 0; j < len; j++) carry.push(bytes[off + j]);
      off += len;
      if (len < 255) {
        if (pageNo >= 2) {
          const packet = Uint8Array.from(carry);
          out.push({ startMs: (samples / 48000) * 1000, packet });
          samples += opusPacketSamples(packet);
        }
        carry = [];
      }
    }
    pos = off;
    pageNo++; // pages 0 and 1 hold OpusHead and OpusTags
  }
  return out;
}

// Concatenates the given ranges (ms from file start) into one Ogg Opus file, capped at maxMs.
export function clipOgg(bytes: Uint8Array, ranges: { fromMs: number; toMs: number }[], maxMs = 30_000): Uint8Array<ArrayBuffer> {
  const packets = readOggPackets(bytes);
  const writer = new OggOpusWriter(16000);
  const parts: Uint8Array[] = [writer.header()];
  let kept = 0;
  for (const p of packets) {
    if (kept >= maxMs) break;
    if (!ranges.some((r) => p.startMs >= r.fromMs && p.startMs < r.toMs)) continue;
    const page = writer.push(p.packet);
    if (page) parts.push(page);
    kept += opusPacketSamples(p.packet) / 48;
  }
  parts.push(writer.flush(true)!);
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((o, p) => (out.set(p, o), o + p.length), 0);
  return out;
}
