// Speech-to-text with the user's own Deepgram key: Turkish, speaker diarization, word timings.
import { File } from 'expo-file-system';
import { fetch } from 'expo/fetch';
import { DgResponse } from './transcript';
import { secret } from './settings';

const LISTEN_URL =
  'https://api.deepgram.com/v1/listen?model=nova-3&language=tr&diarize=true&utterances=true&smart_format=true&punctuate=true';

export async function transcribeFile(uri: string): Promise<DgResponse> {
  return transcribeOgg(await new File(uri).bytes());
}

export async function transcribeOgg(bytes: Uint8Array<ArrayBuffer>): Promise<DgResponse> {
  const key = secret('deepgram');
  if (!key) throw new Error('Deepgram anahtarı yok. Ayarlar > Modeller ve anahtarlar.');
  const res = await fetch(LISTEN_URL, {
    method: 'POST',
    headers: { Authorization: `Token ${key}`, 'Content-Type': 'audio/ogg' },
    body: bytes,
  });
  if (!res.ok) throw new Error(`Deepgram ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

// Checks a key without spending audio minutes.
export async function verifyDeepgramKey(key: string): Promise<boolean> {
  const res = await fetch('https://api.deepgram.com/v1/projects', { headers: { Authorization: `Token ${key}` } });
  return res.ok;
}
