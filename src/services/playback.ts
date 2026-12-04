// Turns a moment of a recording into a playable WAV file. iOS's player may not open Ogg Opus, so the
// wanted range is cut from the Ogg file and decoded natively (modules/opus-pcm), then cached.
import { Directory, File, Paths } from 'expo-file-system';
import { clipOgg } from '../audio/ogg-read';
import { oggToWav } from '../audio/wav';

const clips = new Directory(Paths.cache, 'clips');

export async function wavClip(oggUri: string, fromMs: number, toMs: number): Promise<string> {
  clips.create({ intermediates: true, idempotent: true });
  const name = `${oggUri.split('/').pop()?.replace('.ogg', '')}_${Math.round(fromMs)}_${Math.round(toMs)}.wav`;
  const out = new File(clips, name);
  if (out.exists) return out.uri;
  const ogg = await new File(oggUri).bytes();
  const wav = await oggToWav(clipOgg(ogg, [{ fromMs: Math.max(0, fromMs), toMs }], toMs - fromMs + 1000));
  out.create({ overwrite: true });
  await out.write(wav);
  return out.uri;
}
