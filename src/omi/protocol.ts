// Omi pendant GATT layout; see docs/omi-protocol.md.

const omi = (short: string) => `19b1${short}-e8f2-537e-4f6c-d104768a1214`;
const std = (short: string) => `0000${short}-0000-1000-8000-00805f9b34fb`;

export const AUDIO_SERVICE = omi('0000');
export const AUDIO_DATA = omi('0001');
export const AUDIO_CODEC = omi('0002');
export const CHARGING = omi('0013');
export const TIME_SERVICE = omi('0030');
export const TIME_SET = omi('0031');

export const BATTERY_SERVICE = std('180f');
export const BATTERY_LEVEL = std('2a19');

export const BUTTON_SERVICE = '23ba7924-0000-1000-7450-346eac492e92';
export const BUTTON_STATE = '23ba7925-0000-1000-7450-346eac492e92';

export const HAPTIC_SERVICE = 'cab1ab95-2ea5-4f4d-bb56-874b72cfc984';
export const HAPTIC = 'cab1ab96-2ea5-4f4d-bb56-874b72cfc984';

export const CODEC_OPUS_10MS = 20;
export const CODEC_OPUS_20MS = 21;

export function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

// Rebuilds Opus frames from audio notifications: [idx_lo, idx_hi, sub_index, data...].
// idx grows per notification (wrapping at 65535); sub_index restarts at 0 for every frame.
export class FrameAssembler {
  private lastIndex = -1;
  private lastSub = 0;
  private pending: number[] = [];
  lost = 0;

  constructor(private readonly onFrame: (frame: Uint8Array) => void) {}

  push(packet: Uint8Array) {
    if (packet.length < 4) return;
    const index = packet[0] | (packet[1] << 8);
    const sub = packet[2];
    const data = packet.subarray(3);

    if (this.lastIndex === -1) {
      if (sub !== 0) return;
      this.start(index, data);
      return;
    }
    const inOrder = index === ((this.lastIndex + 1) & 0xffff) && (sub === 0 || sub === this.lastSub + 1);
    if (!inOrder) {
      this.lost++;
      this.pending = [];
      this.lastIndex = -1;
      if (sub === 0) this.start(index, data);
      return;
    }
    if (sub === 0) {
      this.emit();
      this.pending = Array.from(data);
    } else {
      for (const b of data) this.pending.push(b);
    }
    this.lastIndex = index;
    this.lastSub = sub;
  }

  // Emits the last buffered frame (call when the stream stops).
  end() {
    this.emit();
    this.lastIndex = -1;
  }

  private start(index: number, data: Uint8Array) {
    this.lastIndex = index;
    this.lastSub = 0;
    this.pending = Array.from(data);
  }

  private emit() {
    if (this.pending.length > 0) this.onFrame(Uint8Array.from(this.pending));
    this.pending = [];
  }
}
