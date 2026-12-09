// API keys live in the iOS Keychain (expo-secure-store); plain preferences live in the kv table.
import * as SecureStore from 'expo-secure-store';
import { getKv, notify, setKv } from '../db/db';

export type SecretName = 'deepgram' | 'anthropic' | 'supabaseUrl' | 'supabaseKey' | 'pyannote' | 'bsCid' | 'bsToken' | 'azure';

const cache = new Map<SecretName, string | null>();

export async function loadSecrets() {
  for (const name of ['deepgram', 'anthropic', 'supabaseUrl', 'supabaseKey', 'pyannote', 'bsCid', 'bsToken', 'azure'] as SecretName[]) {
    cache.set(name, await SecureStore.getItemAsync(`appa.${name}`));
  }
  notify(); // screens that rendered before the Keychain answered
}

export function secret(name: SecretName): string | null {
  return cache.get(name) ?? null;
}

export async function setSecret(name: SecretName, value: string) {
  const trimmed = value.trim();
  if (trimmed) await SecureStore.setItemAsync(`appa.${name}`, trimmed);
  else await SecureStore.deleteItemAsync(`appa.${name}`);
  cache.set(name, trimmed || null);
  setKv(`secret.${name}.at`, String(Date.now())); // lets screens re-render
}

export const MODELS = [
  { id: 'claude-opus-5', label: 'Claude Opus 5' },
  { id: 'claude-sonnet-5', label: 'Claude Sonnet 5' },
  { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },
] as const;

export const pref = {
  model: () => getKv('pref.model') ?? 'claude-opus-5',
  voice: () => getKv('pref.voice') ?? 'device', // device = free iPhone voice
  onboarded: () => getKv('pref.onboarded') === '1',
  afat: () => getKv('pref.afat') !== '0',
  live: () => getKv('pref.live') !== '0', // live transcript + "appa" wake word
  voiceMood: () => getKv('pref.voiceMood') !== '0',
  // Azure AI Services resource used by the diction coach (Speech pronunciation + gpt-audio).
  azureRegion: () => getKv('pref.azureRegion') ?? 'swedencentral',
  azureEndpoint: () => getKv('pref.azureEndpoint') ?? process.env.EXPO_PUBLIC_AZURE_ENDPOINT ?? '', // https://<resource>.openai.azure.com, set in Settings or .env.local
  azureAudioModel: () => getKv('pref.azureAudioModel') ?? 'gpt-audio-1.5',
  backupText: () => getKv('pref.backupText') !== '0',
  backupAudio: () => getKv('pref.backupAudio') !== '0',
  backupWifiOnly: () => getKv('pref.backupWifiOnly') !== '0',
};

export function setPref(name: keyof typeof pref, value: string) {
  setKv(`pref.${name}`, value);
}
