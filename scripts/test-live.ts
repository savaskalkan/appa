// Speech gate and live wake-word flow against a fake Deepgram WebSocket.
import { SpeechGate } from '../src/services/gate';

const fail = (m: string, v?: unknown) => { console.error('FAIL', m, JSON.stringify(v)); process.exit(1); };

class FakeWS {
  static OPEN = 1;
  static last: FakeWS;
  readyState = 0;
  binaryType = '';
  sent: (ArrayBuffer | string)[] = [];
  onopen?: () => void; onmessage?: (e: { data: string }) => void; onclose?: () => void; onerror?: () => void;
  constructor(public url: string, public protocols: string[]) { FakeWS.last = this; }
  send(d: ArrayBuffer | string) { this.sent.push(d); }
  close() { this.readyState = 3; this.onclose?.(); }
  open() { this.readyState = 1; this.onopen?.(); }
  emit(m: object) { this.onmessage?.({ data: JSON.stringify(m) }); }
}
(globalThis as unknown as { WebSocket: typeof FakeWS }).WebSocket = FakeWS;

async function main() {
  const { LiveListener } = await import('../src/services/live');
  // Gate: quiet 20-byte frames, then 90-byte speech, then quiet again.
  const g = new SpeechGate();
  let t = 0; const events: string[] = [];
  const feed = (size: number, n: number) => { for (let i = 0; i < n; i++) { const e = g.push(size, (t += 20)); if (e) events.push(`${e}@${t}`); } };
  feed(20, 300); feed(90, 100); feed(20, 300);
  if (events.length !== 2 || !events[0].startsWith('start') || !events[1].startsWith('stop')) fail('gate events', events);

  const finals: string[] = []; const asked: string[] = [];
  const live = new LiveListener(() => 'KEY', { onText: (f) => f && finals.push(f), onWake: (q) => asked.push(q), canWake: () => true });
  const frame = (size: number) => new Uint8Array(size).fill(0x0b); // TOC 0x0b: SILK 20 ms, one frame
  for (let i = 0; i < 300; i++) live.push(frame(20));
  for (let i = 0; i < 60; i++) live.push(frame(90));
  const ws = FakeWS.last;
  if (!ws || ws.protocols[0] !== 'token' || ws.protocols[1] !== 'KEY' || !ws.url.includes('language=tr')) fail('socket', ws && { url: ws.url, p: ws.protocols });
  ws.open();
  const header = new Uint8Array(ws.sent[0] as ArrayBuffer);
  if (String.fromCharCode(...header.slice(0, 4)) !== 'OggS') fail('first bytes must be the Ogg header');
  ws.emit({ type: 'Results', is_final: false, channel: { alternatives: [{ transcript: 'appa dün' }] } });
  ws.emit({ type: 'Results', is_final: true, speech_final: false, channel: { alternatives: [{ transcript: 'Appa,' }] } });
  ws.emit({ type: 'Results', is_final: true, speech_final: true, channel: { alternatives: [{ transcript: 'dün Elif ne demişti?' }] } });
  if (asked[0] !== 'dün Elif ne demişti?') fail('wake question', asked);
  ws.emit({ type: 'Results', is_final: true, speech_final: true, channel: { alternatives: [{ transcript: 'Bugün hava güzel.' }] } });
  if (asked.length !== 1 || finals.length !== 3) fail('no wake without the word', { asked, finals });
  live.stop();
  if (!ws.sent.some((d) => typeof d === 'string' && d.includes('CloseStream'))) fail('CloseStream not sent');
  console.log('live ok');
  process.exit(0);
}
main();
