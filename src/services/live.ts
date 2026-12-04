// Live transcript and the "appa" wake word: while someone is speaking, pendant audio is streamed to
// Deepgram's live API (one WebSocket per burst of speech, so silence is never sent or billed).
import { OggOpusWriter } from '../audio/ogg-opus';
import { SpeechGate } from './gate';
import { detectWake } from './matching';

const URL =
  'wss://api.deepgram.com/v1/listen?model=nova-3&language=tr&interim_results=true&utterance_end_ms=1000&smart_format=true&punctuate=true';
const PREROLL = 25; // frames (0.5 s) kept from before the gate opened
const QUESTION_TIMEOUT_MS = 8000;

type Events = {
  onText: (final: string | null, interim: string | null) => void;
  onWake: (question: string) => void;
  canWake: () => boolean;
};

type DgLive = {
  type: string;
  is_final?: boolean;
  speech_final?: boolean;
  channel?: { alternatives?: { transcript?: string }[] };
};

export class LiveListener {
  private gate = new SpeechGate();
  private preroll: Uint8Array[] = [];
  private ws: WebSocket | null = null;
  private writer: OggOpusWriter | null = null;
  private queue: ArrayBuffer[] = [];
  private question: { text: string; timer: ReturnType<typeof setTimeout> } | null = null;

  constructor(private readonly key: () => string | null, private readonly events: Events) {}

  push(frame: Uint8Array) {
    const change = this.gate.push(frame.length, Date.now());
    if (!this.ws) {
      this.preroll.push(frame);
      if (this.preroll.length > PREROLL) this.preroll.shift();
      if (change === 'start') this.openStream();
      return;
    }
    this.sendFrame(frame);
    if (change === 'stop') this.closeStream();
  }

  stop() {
    this.closeStream();
    this.preroll = [];
  }

  private openStream() {
    const key = this.key();
    if (!key) return;
    const ws = new WebSocket(URL, ['token', key]);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.writer = new OggOpusWriter(16000);
    this.queue = [];
    this.send(this.writer.header());
    for (const f of this.preroll) this.sendFrame(f);
    this.preroll = [];
    let keepAlive: ReturnType<typeof setInterval> | null = null;
    ws.onopen = () => {
      for (const b of this.queue) ws.send(b);
      this.queue = [];
      keepAlive = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ type: 'KeepAlive' })), 4000);
    };
    ws.onmessage = (e) => this.handle(JSON.parse(String(e.data)) as DgLive);
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      if (keepAlive) clearInterval(keepAlive);
    };
    ws.onerror = () => ws.close();
  }

  private closeStream() {
    const ws = this.ws;
    if (!ws) return;
    const last = this.writer?.flush(true);
    if (last) this.send(last);
    this.writer = null;
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'CloseStream' }));
    else ws.close();
    this.ws = null; // a new burst opens a fresh stream; this one finishes in the background
  }

  private sendFrame(frame: Uint8Array) {
    const page = this.writer?.push(frame);
    if (page) this.send(page);
  }

  private send(bytes: Uint8Array) {
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(buf);
    else this.queue.push(buf);
  }

  private handle(msg: DgLive) {
    if (msg.type === 'UtteranceEnd') return this.finishQuestion();
    if (msg.type !== 'Results') return;
    const text = msg.channel?.alternatives?.[0]?.transcript?.trim() ?? '';
    if (!text) return;
    if (!msg.is_final) return this.events.onText(null, text);
    this.events.onText(text, null);
    if (this.question) {
      this.question.text = `${this.question.text} ${text}`.trim();
    } else if (this.events.canWake()) {
      const wake = detectWake(text);
      if (!wake.wake) return;
      this.question = { text: wake.rest, timer: setTimeout(() => this.finishQuestion(), QUESTION_TIMEOUT_MS) };
    }
    if (msg.speech_final && this.question?.text) this.finishQuestion();
  }

  private finishQuestion() {
    const q = this.question;
    if (!q) return;
    clearTimeout(q.timer);
    this.question = null;
    if (q.text.split(/\s+/).length >= 2) this.events.onWake(q.text);
  }
}
