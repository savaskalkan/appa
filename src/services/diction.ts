// Diction coach calls on the user's Azure AI Services resource: Speech pronunciation assessment (tr-TR,
// takes our Ogg Opus directly, max 30 s) and gpt-audio for intonation (WAV only, decoded on the phone).
import { fetch } from 'expo/fetch';
import { oggToWav } from '../audio/wav';
import { askJson } from './claude';
import { COACH_FREE_SYSTEM, COACH_SYSTEM, Coach, Pronunciation, drillForDay, parseCoach, parsePronunciation } from './diction-core';
import { pref, secret } from './settings';

const KEY_REJECTED = "Azure anahtarı kabul edilmedi. Ayarlar > Diksiyon'dan yeniden gir.";

function azureKey() {
  const key = secret('azure');
  if (!key) throw new Error('Azure anahtarı yok. Ayarlar > Modeller ve anahtarlar.');
  return key;
}

// A token request is the cheapest call that tells a valid key (200) from a wrong key or region (401).
export async function verifyAzureKey(key: string): Promise<boolean> {
  const res = await fetch(`https://${pref.azureRegion()}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
    method: 'POST',
    headers: { 'Ocp-Apim-Subscription-Key': key, 'Content-Length': '0' },
  });
  if (res.status === 401 || res.status === 403) return false;
  if (!res.ok) throw new Error(`Azure ${res.status}`);
  return true;
}

function b64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// Without a reference text Azure scores free speech ("unscripted"): accuracy, fluency and per-word scores.
export async function assessPronunciation(ogg: Uint8Array<ArrayBuffer>, reference = ''): Promise<Pronunciation> {
  const config = { ReferenceText: reference, GradingSystem: 'HundredMark', Granularity: 'Phoneme', Dimension: 'Comprehensive', EnableMiscue: !!reference };
  const res = await fetch(
    `https://${pref.azureRegion()}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=tr-TR&format=detailed`,
    {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': azureKey(),
        'Content-Type': 'audio/ogg; codecs=opus',
        'Pronunciation-Assessment': b64(new TextEncoder().encode(JSON.stringify(config))),
        Accept: 'application/json',
      },
      body: ogg,
    },
  );
  if (res.status === 401) throw new Error(KEY_REJECTED);
  if (!res.ok) throw new Error(`Azure Speech ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return parsePronunciation(await res.json());
}

// `reference` is the read text, or with freeSpeech the transcript of an everyday moment.
export async function coachIntonation(ogg: Uint8Array, reference: string, freeSpeech = false): Promise<Coach> {
  if (!pref.azureEndpoint()) throw new Error("Azure kaynak adresi eksik: Ayarlar > Modeller > Diksiyon.");
  const wav = await oggToWav(ogg);
  const res = await fetch(`${pref.azureEndpoint().replace(/\/$/, '')}/openai/v1/chat/completions`, {
    method: 'POST',
    headers: { 'api-key': azureKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: pref.azureAudioModel(),
      modalities: ['text'],
      messages: [
        { role: 'system', content: freeSpeech ? COACH_FREE_SYSTEM : COACH_SYSTEM },
        { role: 'user', content: [{ type: 'text', text: `${freeSpeech ? 'Konuşmanın dökümü' : 'Okunan metin'}: ${reference}` }, { type: 'input_audio', input_audio: { data: b64(wav), format: 'wav' } }] },
      ],
    }),
  });
  if (res.status === 401) throw new Error(KEY_REJECTED);
  if (!res.ok) throw new Error(`Azure gpt-audio ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { choices: { message: { content: string } }[] };
  return parseCoach(json.choices[0].message.content);
}

// About 25 seconds of reading: a classic drill plus, when Claude is set up, a sentence built from my weak words.
export async function exerciseText(weakWords: string[]): Promise<string> {
  const drill = drillForDay(new Date());
  if (!weakWords.length || !secret('anthropic')) return drill;
  try {
    const r = await askJson<{ text: string }>(
      'Türkçe diksiyon alıştırması yaz. Verilen kelimelerin hepsini doğal geçen 2 kısa cümlede kullan. Toplam 20-30 kelime. Sadece metni döndür.',
      weakWords.slice(0, 6).join(', '),
      { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } },
    );
    return `${drill} ${r.text.trim()}`;
  } catch {
    return drill;
  }
}
