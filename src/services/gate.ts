// Speech gate from Opus frame sizes: VBR frames grow when someone talks, so a frame much larger than
// the recent background level counts as speech. Pure, so it can be tested without audio.
const WINDOW = 10; // frames (200 ms) used to decide that speech started
const HANGOVER_MS = 4000; // keep streaming this long after the last speech frame
const FLOOR_FRAMES = 250; // 5 s of history for the background level

export class SpeechGate {
  private recent: boolean[] = [];
  private history: number[] = [];
  private floor = 30;
  private lastSpeechAt = -Infinity;
  open = false;

  // Returns 'start' when speech begins, 'stop' after HANGOVER_MS of silence, otherwise null.
  push(size: number, now: number): 'start' | 'stop' | null {
    this.history.push(size);
    if (this.history.length > FLOOR_FRAMES) this.history.shift();
    if (this.history.length % 50 === 0) {
      const sorted = [...this.history].sort((a, b) => a - b);
      this.floor = sorted[Math.floor(sorted.length * 0.1)];
    }
    const loud = size > Math.max(35, this.floor * 1.6);
    this.recent.push(loud);
    if (this.recent.length > WINDOW) this.recent.shift();
    if (loud) this.lastSpeechAt = now;
    if (!this.open && this.recent.filter(Boolean).length >= WINDOW / 2) {
      this.open = true;
      return 'start';
    }
    if (this.open && now - this.lastSpeechAt > HANGOVER_MS) {
      this.open = false;
      this.recent = [];
      return 'stop';
    }
    return null;
  }
}
