// Ogg Opus → WAV for services that only take WAV/MP3 (gpt-audio). Decoding runs natively (modules/opus-pcm).
import { readOggPackets } from './ogg-read';

export function packPackets(packets: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(packets.reduce((n, p) => n + 2 + p.length, 0));
  let o = 0;
  for (const p of packets) {
    out[o] = p.length >> 8;
    out[o + 1] = p.length & 0xff;
    out.set(p, o + 2);
    o += 2 + p.length;
  }
  return out;
}

export function pcmToWav(pcm: Uint8Array, sampleRate = 16000): Uint8Array<ArrayBuffer> {
  const wav = new Uint8Array(44 + pcm.length);
  const v = new DataView(wav.buffer);
  const ascii = (o: number, s: string) => [...s].forEach((c, i) => (wav[o + i] = c.charCodeAt(0)));
  ascii(0, 'RIFF');
  v.setUint32(4, 36 + pcm.length, true);
  ascii(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  ascii(36, 'data');
  v.setUint32(40, pcm.length, true);
  wav.set(pcm, 44);
  return wav;
}

export async function oggToWav(ogg: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const { default: OpusPcm } = await import('../../modules/opus-pcm/src/OpusPcmModule');
  const pcm = await OpusPcm.decode(packPackets(readOggPackets(ogg).map((p) => p.packet)), 16000);
  return pcmToWav(pcm);
}
