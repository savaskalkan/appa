// Checks FrameAssembler on whole, fragmented, wrapping and lossy notification streams.
import { FrameAssembler } from '../src/omi/protocol';

const frames: number[][] = [];
const a = new FrameAssembler((f) => frames.push(Array.from(f)));
const n = (idx: number, sub: number, ...data: number[]) => Uint8Array.from([idx & 0xff, (idx >> 8) & 0xff, sub, ...data]);
const eq = (x: unknown, y: unknown, msg: string) => { if (JSON.stringify(x) !== JSON.stringify(y)) { console.error('FAIL', msg, JSON.stringify(x)); process.exit(1); } };

// whole frames, index wraps 65534 -> 65535 -> 0
a.push(n(65534, 0, 1, 1)); a.push(n(65535, 0, 2, 2)); a.push(n(0, 0, 3, 3)); a.end();
eq(frames, [[1, 1], [2, 2], [3, 3]], 'wrap');

// fragmented frame: idx grows per notification, sub counts fragments
frames.length = 0;
a.push(n(10, 0, 9)); a.push(n(11, 1, 8)); a.push(n(12, 2, 7)); a.push(n(13, 0, 6)); a.end();
eq(frames, [[9, 8, 7], [6]], 'fragments');

// loss: idx 21 missing -> partial frame dropped, next sub==0 resumes
frames.length = 0; a.lost = 0;
a.push(n(20, 0, 5)); a.push(n(22, 1, 4)); a.push(n(23, 0, 3)); a.push(n(24, 0, 2)); a.end();
eq(frames, [[3], [2]], 'loss'); eq(a.lost, 1, 'lost count');
console.log('frames ok');
