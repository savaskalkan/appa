// Wraps raw Opus packets (as the pendant sends them) into an Ogg Opus stream (RFC 7845),
// so a recording plays in any player and uploads as-is to speech-to-text services.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
    table[i] = r >>> 0;
  }
  return table;
})();

function oggCrc(bytes: Uint8Array): number {
  let crc = 0;
  for (let i = 0; i < bytes.length; i++) crc = ((crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ bytes[i]) & 0xff]) >>> 0;
  return crc;
}

// Samples (at 48 kHz, the Ogg Opus granule clock) carried by one Opus packet, read from its TOC byte.
export function opusPacketSamples(packet: Uint8Array): number {
  if (packet.length === 0) return 0;
  const toc = packet[0];
  const config = toc >> 3;
  let frame: number;
  if (config < 12) frame = [480, 960, 1920, 2880][config & 3];
  else if (config < 16) frame = [480, 960][config & 1];
  else frame = [120, 240, 480, 960][config & 3];
  const code = toc & 3;
  const frames = code === 0 ? 1 : code === 3 ? (packet[1] ?? 0) & 0x3f : 2;
  return frame * frames;
}

const HEADER_BOS = 0x02;
const HEADER_EOS = 0x04;

export class OggOpusWriter {
  private serial = (Math.random() * 0xffffffff) >>> 0;
  private sequence = 0;
  private granule = 0;
  private pending: Uint8Array[] = [];

  constructor(private readonly inputSampleRate = 16000) {}

  // OpusHead and OpusTags pages; write these first.
  header(): Uint8Array {
    const head = new Uint8Array(19);
    head.set(ascii('OpusHead'), 0);
    const v = new DataView(head.buffer);
    v.setUint8(8, 1); // version
    v.setUint8(9, 1); // mono
    v.setUint16(10, 0, true); // pre-skip
    v.setUint32(12, this.inputSampleRate, true);
    v.setInt16(16, 0, true); // gain
    v.setUint8(18, 0); // mapping family
    const vendor = ascii('appa');
    const tags = new Uint8Array(8 + 4 + vendor.length + 4);
    tags.set(ascii('OpusTags'), 0);
    new DataView(tags.buffer).setUint32(8, vendor.length, true);
    tags.set(vendor, 12);
    return concat([this.page([head], 0, HEADER_BOS), this.page([tags], 0, 0)]);
  }

  // Queues a packet; returns page bytes to append once roughly a second of audio is buffered.
  push(packet: Uint8Array): Uint8Array | null {
    this.pending.push(packet);
    this.granule += opusPacketSamples(packet);
    return this.pending.length >= 50 ? this.flush() : null;
  }

  flush(final = false): Uint8Array | null {
    if (this.pending.length === 0 && !final) return null;
    const out = this.page(this.pending, this.granule, final ? HEADER_EOS : 0);
    this.pending = [];
    return out;
  }

  private page(packets: Uint8Array[], granule: number, headerType: number): Uint8Array {
    const lacing: number[] = [];
    for (const p of packets) {
      let n = p.length;
      while (n >= 255) {
        lacing.push(255);
        n -= 255;
      }
      lacing.push(n);
    }
    const bodyLength = packets.reduce((sum, p) => sum + p.length, 0);
    const page = new Uint8Array(27 + lacing.length + bodyLength);
    const v = new DataView(page.buffer);
    page.set(ascii('OggS'), 0);
    v.setUint8(4, 0);
    v.setUint8(5, headerType);
    v.setUint32(6, granule % 0x100000000, true);
    v.setUint32(10, Math.floor(granule / 0x100000000), true);
    v.setUint32(14, this.serial, true);
    v.setUint32(18, this.sequence++, true);
    v.setUint8(26, lacing.length);
    page.set(lacing, 27);
    let offset = 27 + lacing.length;
    for (const p of packets) {
      page.set(p, offset);
      offset += p.length;
    }
    v.setUint32(22, oggCrc(page), true);
    return page;
  }
}

function ascii(s: string): Uint8Array {
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}
