// Writes incoming Opus frames to .ogg files under Documents/recordings, one file per 15 minutes.
import { Directory, File, FileHandle, FileMode, Paths } from 'expo-file-system';
import { OggOpusWriter } from './ogg-opus';

const ROTATE_MS = 15 * 60 * 1000;
const FRAME_MS = 20;

export const recordingsDir = new Directory(Paths.document, 'recordings');

export type ClosedFile = { id: string; uri: string; startedAt: number; durationMs: number };

export function fileName(date: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}.ogg`;
}

// Writes a whole set of frames (e.g. pulled from the pendant's storage) to one finished file.
export function writeOggFile(startedAt: number, frames: Uint8Array[], prefix = ''): ClosedFile {
  recordingsDir.create({ intermediates: true, idempotent: true });
  const id = prefix + fileName(new Date(startedAt));
  const file = new File(recordingsDir, id);
  file.create({ overwrite: true });
  const writer = new OggOpusWriter(16000);
  const handle = file.open(FileMode.Append);
  handle.writeBytesSync(writer.header());
  for (const f of frames) {
    const page = writer.push(f);
    if (page) handle.writeBytesSync(page);
  }
  handle.writeBytesSync(writer.flush(true)!);
  handle.close();
  return { id, uri: file.uri, startedAt, durationMs: frames.length * FRAME_MS };
}

export class Recorder {
  private writer: OggOpusWriter | null = null;
  private handle: FileHandle | null = null;
  private current: { id: string; uri: string; startedAt: number; frames: number } | null = null;
  sessionFrames = 0;
  levels: number[] = []; // recent frame sizes, a rough loudness signal for the live view

  constructor(private readonly onClose: (file: ClosedFile) => void) {}

  get activeId() {
    return this.current?.id ?? null;
  }

  write(frame: Uint8Array) {
    if (!this.handle || Date.now() - this.current!.startedAt > ROTATE_MS) this.open();
    this.sessionFrames++;
    this.current!.frames++;
    this.levels.push(frame.length);
    if (this.levels.length > 60) this.levels.shift();
    const page = this.writer!.push(frame);
    if (page) this.handle!.writeBytesSync(page);
  }

  close() {
    if (!this.handle || !this.current) return;
    const page = this.writer!.flush(true);
    if (page) this.handle.writeBytesSync(page);
    this.handle.close();
    const { id, uri, startedAt, frames } = this.current;
    this.handle = null;
    this.writer = null;
    this.current = null;
    if (frames > 0) this.onClose({ id, uri, startedAt, durationMs: frames * FRAME_MS });
  }

  private open() {
    this.close();
    recordingsDir.create({ intermediates: true, idempotent: true });
    const startedAt = Date.now();
    const id = fileName(new Date(startedAt));
    const file = new File(recordingsDir, id);
    file.create({ overwrite: true });
    this.handle = file.open(FileMode.Append);
    this.writer = new OggOpusWriter(16000);
    this.handle.writeBytesSync(this.writer.header());
    this.current = { id, uri: file.uri, startedAt, frames: 0 };
  }
}
