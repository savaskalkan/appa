// Checks ring record parsing, segment grouping, command bytes and the RingSync flow against a fake pendant.
import type { Device, Subscription } from 'react-native-ble-plx';
import { buildCommand, groupSegments, parseRecords, RingSync } from '../src/omi/ring';
import { fromBase64, toBase64 } from '../src/omi/protocol';

const eq = (x: unknown, y: unknown, msg: string) => { if (JSON.stringify(x) !== JSON.stringify(y)) { console.error('FAIL', msg, JSON.stringify(x), '!=', JSON.stringify(y)); process.exit(1); } };
const arr = (frames: Uint8Array[]) => frames.map((f) => Array.from(f));

// 444-byte record: [u32 BE timestamp][440 bytes of [len][frame]... zero padded]
const record = (ts: number, frames: number[][]) => {
  const r = new Uint8Array(444);
  new DataView(r.buffer).setUint32(0, ts);
  let o = 4;
  for (const f of frames) { r[o++] = f.length; r.set(f, o); o += f.length; }
  return r;
};
const concat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

const T = 1_750_000_000;
const stale = record(T + 101, [[9]]); stale[4 + 438] = 5; // zero padding, then a size byte whose frame would reach the record end (stale)
const bytes = concat(
  record(T, [[1, 2, 3], [4, 5]]),
  record(T + 1, [[6]]),
  record(0x80000000 | 42, [[7, 7]]),
  record(T + 100, [[8]]),
  stale,
  new Uint8Array(100).fill(0xaa), // trailing partial record
);
const recs = parseRecords(bytes);
eq(recs.length, 5, 'record count ignores trailing partial');
eq(recs.map((r) => [r.timestamp, r.uptimeSec]), [[T, null], [T + 1, null], [null, 42], [T + 100, null], [T + 101, null]], 'timestamps');
eq(recs.map((r) => arr(r.frames)), [[[1, 2, 3], [4, 5]], [[6]], [[7, 7]], [[8]], [[9]]], 'frames');
const big = (n: number) => new Array(n).fill(1);
eq(parseRecords(record(T, [big(255), big(182)]))[0].frames.map((f) => f.length), [255, 182], 'frame ending one byte before record end');
eq(parseRecords(record(T, [big(255), big(183)]))[0].frames.map((f) => f.length), [255], 'frame reaching record end dropped');

const segs = groupSegments(recs);
eq(segs.map((s) => [s.startedAtMs, arr(s.frames)]), [[T * 1000, [[1, 2, 3], [4, 5], [6], [7, 7]]], [(T + 100) * 1000, [[8], [9]]]], 'segments');
const before = Date.now();
const untimedFirst = groupSegments(parseRecords(concat(record(0x80000005, [[1]]), record(0x80000006, [[2]]), record(T, [[3]]))));
eq(untimedFirst.length, 2, 'untimed then timed splits');
eq(untimedFirst[0].startedAtMs >= before && untimedFirst[0].startedAtMs <= Date.now(), true, 'untimed segment dated now');
eq(arr(untimedFirst[0].frames), [[1], [2]], 'untimed records join');
eq(groupSegments(parseRecords(concat(record(T + 10, [[1]]), record(T, [[2]])))).length, 2, 'clock step back splits');
eq(groupSegments(parseRecords(concat(record(T, [[1]]), record(T + 5, [[2]])))).length, 1, 'gap of exactly 5 s joins');

eq(Array.from(buildCommand(0x10)), [0x10], 'INFO');
eq(Array.from(buildCommand(0x11, 258)), [0x11, 0, 0, 0, 0, 0, 0, 1, 2], 'READ');
eq(Array.from(buildCommand(0x12, 2 ** 40 + 5)), [0x12, 0, 0, 1, 0, 0, 0, 0, 5], 'ADVANCE');
eq(Array.from(buildCommand(0x15, 1, 2)), [0x15, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 2], 'two u64s');

// Fake pendant: answers INFO/READ/ADVANCE over notifications, sending DATA in unaligned chunks.
// `events` logs commands and handed-over segments in order, to check ADVANCE comes after the hand-over.
function fakeDevice(readSeq: number, data: Uint8Array, opts: { readAck?: number } = {}) {
  const events: string[] = [];
  let listener: ((e: Error | null, c: { value: string } | null) => void) | null = null;
  const notify = (b: number[] | Uint8Array) => setTimeout(() => listener?.(null, { value: toBase64(Uint8Array.from(b)) }), 0);
  const u64 = (n: number) => Array.from(buildCommand(0, n).subarray(1));
  const count = data.length / 444;
  const device = {
    monitorCharacteristicForService: (_s: string, _c: string, l: typeof listener): Subscription => { listener = l; return { remove: () => { listener = null; } }; },
    writeCharacteristicWithResponseForService: async (_s: string, _c: string, value: string) => {
      const cmd = fromBase64(value);
      const view = new DataView(cmd.buffer);
      if (cmd[0] === 0x10) {
        events.push('INFO');
        notify([0x02, ...u64(readSeq), ...u64(readSeq + count), 0, 0, 0, 1, ...u64(0), 0x01, 0xbc, 0x0f, 1, ...u64(7)]);
      }
      if (cmd[0] === 0x11) {
        const start = Number(view.getBigUint64(1));
        const n = cmd.length === 13 ? view.getUint32(9) : count;
        events.push(`READ ${start} ${n}`);
        if (opts.readAck) return notify([0x01, opts.readAck]);
        const slice = data.subarray((start - readSeq) * 444, (start - readSeq + n) * 444);
        notify([0x05, ...u64(start), ...Array.from(buildCommand(0, n).subarray(5))]);
        for (let o = 0; o < slice.length; o += 180) notify([0x03, ...slice.subarray(o, o + 180)]);
        notify([0x04, 0, ...u64(start + slice.length / 444)]);
      }
      if (cmd[0] === 0x12) {
        events.push(`ADVANCE ${Number(view.getBigUint64(1))}`);
        notify([0x01, 0]);
      }
    },
  };
  return { device: device as unknown as Device, events, hasListener: () => listener !== null };
}

(async () => {
  const progress: number[][] = [];
  const ok = fakeDevice(1000, bytes.subarray(0, 444 * 5));
  const got: [number, number][] = [];
  const read = await new RingSync(ok.device, (d, t) => progress.push([d, t])).run(async (segs) => {
    got.push(...segs.map((s): [number, number] => [s.startedAtMs, s.frames.length]));
    ok.events.push(`segments ${segs.length}`);
  });
  eq(read, 5, 'records read');
  eq(got, [[T * 1000, 4], [(T + 100) * 1000, 2]], 'run segments');
  eq(ok.events, ['INFO', 'READ 1000 5', 'segments 2', 'ADVANCE 1005'], 'run commands');
  eq(progress[0], [0, 5], 'progress start'); eq(progress[progress.length - 1], [5, 5], 'progress end');
  eq(ok.hasListener(), false, 'monitor removed');

  // 5403 records of continuous audio: windows of 2700, 2700 and 3, each handed over before its ADVANCE.
  const many = concat(...Array.from({ length: 5403 }, (_, i) => record(T + Math.floor(i / 10), [[i & 0xff]])));
  const multi = fakeDevice(50, many);
  const frames: number[] = [];
  const multiProgress: number[][] = [];
  const multiRead = await new RingSync(multi.device, (d, t) => multiProgress.push([d, t])).run(async (segs) => {
    for (const s of segs) frames.push(s.frames.length);
    multi.events.push(`segments ${segs.length}`);
  });
  eq(multiRead, 5403, 'multi-window records read');
  eq(multi.events, ['INFO', 'READ 50 2700', 'segments 1', 'ADVANCE 2750', 'READ 2750 2700', 'segments 1', 'ADVANCE 5450', 'READ 5450 3', 'segments 1', 'ADVANCE 5453'], 'multi-window commands');
  eq(frames, [2700, 2700, 3], 'multi-window frames');
  eq(multiProgress.every((p, i) => p[1] === 5403 && (i === 0 || p[0] >= multiProgress[i - 1][0])), true, 'progress grows across windows');
  eq(multiProgress[multiProgress.length - 1], [5403, 5403], 'multi-window progress end');

  const empty = fakeDevice(7, new Uint8Array(0));
  eq(await new RingSync(empty.device).run(async () => { throw new Error('unexpected'); }), 0, 'nothing unread');
  eq(empty.events, ['INFO'], 'no READ when empty');

  const failing = fakeDevice(3, bytes.subarray(0, 444 * 2), { readAck: 10 });
  const error = await new RingSync(failing.device).run(async () => {}).then(() => null, (e: Error) => e.message);
  eq(error, 'Kolye kayıtları okunamadı (hata 10)', 'error ACK throws');
  eq(failing.events.some((e) => e.startsWith('ADVANCE')), false, 'no ADVANCE after error');
  eq(failing.hasListener(), false, 'monitor removed after error');

  const refusing = fakeDevice(3, bytes.subarray(0, 444 * 2));
  const handOver = await new RingSync(refusing.device).run(async () => { throw new Error('disk full'); }).then(() => null, (e: Error) => e.message);
  eq(handOver, 'disk full', 'hand-over failure propagates');
  eq(refusing.events.some((e) => e.startsWith('ADVANCE')), false, 'no ADVANCE when hand-over fails');
  console.log('ring ok');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
