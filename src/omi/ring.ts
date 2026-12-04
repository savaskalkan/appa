// Downloads the audio the Omi pendant stored offline (ring protocol, see docs/omi-protocol.md).
import type { Device } from 'react-native-ble-plx';
import { fromBase64, toBase64 } from './protocol';

export const STORAGE_SERVICE = '30295780-4301-eabd-2904-2849adfeae43';
export const STORAGE_CONTROL = '30295781-4301-eabd-2904-2849adfeae43';
export const STORAGE_STATUS = '30295782-4301-eabd-2904-2849adfeae43';

const RECORD_SIZE = 444;
const CMD_INFO = 0x10;
const CMD_READ = 0x11;
const CMD_ADVANCE = 0x12;
const NOTIFY_ACK = 0x01;
const NOTIFY_INFO = 0x02;
const NOTIFY_DATA = 0x03;
const NOTIFY_DONE = 0x04;
const UPTIME_FLAG = 0x80000000;
const IDLE_TIMEOUT_MS = 15000;
const WINDOW_RECORDS = 2700; // ~1.2 MB per READ, as in the Omi app

export type RingRecord = { timestamp: number | null; uptimeSec: number | null; frames: Uint8Array[] };
export type RingSegment = { startedAtMs: number; frames: Uint8Array[] };

export function buildCommand(op: number, ...u64s: number[]): Uint8Array {
  const bytes = new Uint8Array(1 + 8 * u64s.length);
  const view = new DataView(bytes.buffer);
  bytes[0] = op;
  u64s.forEach((value, i) => view.setBigUint64(1 + 8 * i, BigInt(value)));
  return bytes;
}

// Payload is [len][frame]...; zero bytes are padding. The firmware keeps the last byte zero,
// so a frame that would reach the record end is stale and dropped (same rule as the Omi app).
function parseFrames(payload: Uint8Array): Uint8Array[] {
  const frames: Uint8Array[] = [];
  let offset = 0;
  while (offset < payload.length - 1) {
    const size = payload[offset];
    if (size === 0) {
      offset++;
      continue;
    }
    if (offset + 1 + size >= payload.length) break;
    frames.push(payload.slice(offset + 1, offset + 1 + size));
    offset += 1 + size;
  }
  return frames;
}

export function parseRecords(bytes: Uint8Array): RingRecord[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const records: RingRecord[] = [];
  for (let start = 0; start + RECORD_SIZE <= bytes.length; start += RECORD_SIZE) {
    const raw = view.getUint32(start);
    const rtcInvalid = raw >= UPTIME_FLAG;
    records.push({
      timestamp: rtcInvalid ? null : raw,
      uptimeSec: rtcInvalid ? raw - UPTIME_FLAG : null,
      frames: parseFrames(bytes.subarray(start + 4, start + RECORD_SIZE)),
    });
  }
  return records;
}

// One record holds ~5 Opus frames of 20 ms (~0.1 s at 32 kbps); its timestamp is the second it was written.
export function groupSegments(records: RingRecord[], gapSec = 5): RingSegment[] {
  const segments: RingSegment[] = [];
  let current: RingSegment | null = null;
  let lastTs: number | null = null;
  for (const record of records) {
    if (record.timestamp === null) {
      // No wall clock on the pendant: keep it with the audio before it, or date it at sync time.
      if (!current) segments.push((current = { startedAtMs: Date.now(), frames: [] }));
    } else {
      const step = lastTs === null ? -1 : record.timestamp - lastTs;
      if (!current || step < 0 || step > gapSec) {
        segments.push((current = { startedAtMs: record.timestamp * 1000, frames: [] }));
      }
    }
    lastTs = record.timestamp;
    current.frames.push(...record.frames);
  }
  return segments;
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const ackError = (status: number) => new Error(`Kolye kayıtları okunamadı (hata ${status})`);

export class RingSync {
  private pending: Uint8Array[] = [];
  private failure: Error | null = null;
  private wake: (() => void) | null = null;

  constructor(
    private readonly device: Device,
    private readonly onProgress?: (doneRecords: number, totalRecords: number) => void,
  ) {}

  // Reads in windows; each window's segments are handed over before ADVANCE frees them on the pendant.
  async run(onSegments: (segments: RingSegment[]) => Promise<void>): Promise<number> {
    this.pending = [];
    this.failure = null;
    const subscription = this.device.monitorCharacteristicForService(STORAGE_SERVICE, STORAGE_CONTROL, (error, c) => {
      if (error) this.failure ??= error;
      else if (c?.value) this.pending.push(fromBase64(c.value));
      this.wake?.();
    });
    try {
      await this.send(buildCommand(CMD_INFO));
      const info = viewOf(await this.until(NOTIFY_INFO));
      let readSeq = Number(info.getBigUint64(1));
      const writeSeq = Number(info.getBigUint64(9));
      const recordSize = info.getUint16(29);
      if (recordSize !== RECORD_SIZE) throw new Error(`Beklenmeyen kayıt boyutu: ${recordSize}`);
      const total = writeSeq - readSeq;
      if (total <= 0) return 0;
      this.onProgress?.(0, total);

      let done = 0;
      while (readSeq < writeSeq) {
        const { records, nextSeq } = await this.readWindow(readSeq, Math.min(WINDOW_RECORDS, writeSeq - readSeq), done, total);
        await onSegments(groupSegments(records));
        await this.send(buildCommand(CMD_ADVANCE, nextSeq));
        await this.until(NOTIFY_ACK);
        done += records.length;
        readSeq = nextSeq;
      }
      return done;
    } finally {
      subscription.remove();
      this.wake = null;
    }
  }

  private async readWindow(readSeq: number, count: number, done: number, total: number) {
    const command = new Uint8Array(13);
    command.set(buildCommand(CMD_READ, readSeq));
    new DataView(command.buffer).setUint32(9, count);
    await this.send(command);

    const chunks: Uint8Array[] = [];
    let received = 0;
    let nextSeq = readSeq;
    for (;;) {
      const n = await this.next();
      if (n[0] === NOTIFY_ACK && n[1] !== 0) throw ackError(n[1]);
      if (n[0] === NOTIFY_DATA) {
        chunks.push(n.subarray(1));
        received += n.length - 1;
        this.onProgress?.(done + Math.floor(received / RECORD_SIZE), total);
      } else if (n[0] === NOTIFY_DONE) {
        if (n[1] !== 0) throw ackError(n[1]);
        nextSeq = Number(viewOf(n).getBigUint64(2));
        break;
      }
    }

    const bytes = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    const records = parseRecords(bytes);
    if (records.length === 0 || records.length !== nextSeq - readSeq) {
      throw new Error(`Kayıtlar eksik geldi: ${records.length}/${nextSeq - readSeq}`);
    }
    return { records, nextSeq };
  }

  private send(command: Uint8Array) {
    return this.device.writeCharacteristicWithResponseForService(STORAGE_SERVICE, STORAGE_CONTROL, toBase64(command));
  }

  // Next notification; throws if the link failed or the pendant stays silent for 15 s.
  private async next(): Promise<Uint8Array> {
    while (this.pending.length === 0) {
      if (this.failure) throw this.failure;
      const timedOut = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(true), IDLE_TIMEOUT_MS);
        this.wake = () => {
          clearTimeout(timer);
          resolve(false);
        };
      });
      this.wake = null;
      if (timedOut) throw new Error('Kolye 15 saniyedir yanıt vermiyor');
    }
    return this.pending.shift()!;
  }

  // Skips notifications until `opcode` arrives; an error ACK throws.
  private async until(opcode: number): Promise<Uint8Array> {
    for (;;) {
      const n = await this.next();
      if (n[0] === NOTIFY_ACK && n[1] !== 0) throw ackError(n[1]);
      if (n[0] === opcode) return n;
    }
  }
}
