// Copies recordings and day transcripts into the user's own Supabase Storage bucket "appa".
import { File } from 'expo-file-system';
import { fetch } from 'expo/fetch';
import { NetworkStateType, getNetworkStateAsync } from 'expo-network';
import { dayLines, dayStart, recordingsToBackup } from '../db/queries';
import { markBackedUp } from '../db/store';
import { setKv } from '../db/db';
import { pref, secret } from './settings';

const BUCKET = 'appa';

function headers(key: string, contentType?: string): Record<string, string> {
  return { Authorization: `Bearer ${key}`, apikey: key, ...(contentType ? { 'Content-Type': contentType, 'x-upsert': 'true' } : {}) };
}

async function put(url: string, key: string, path: string, body: Uint8Array<ArrayBuffer> | string, contentType: string) {
  const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${path}`, { method: 'POST', headers: headers(key, contentType), body });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

export function dayFileName(from: number) {
  const d = new Date(from);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function dayTranscriptText(from: number): string {
  let lastConversation = -1;
  const out: string[] = [];
  for (const l of dayLines(from)) {
    if (l.conversationId !== lastConversation) {
      out.push('', `--- ${new Date(l.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} ---`);
      lastConversation = l.conversationId;
    }
    out.push(`${l.speaker.name}: ${l.text}`);
  }
  return out.join('\n').trim() + '\n';
}

export function backupConfigured() {
  return !!secret('supabaseUrl') && !!secret('supabaseKey');
}

export async function runBackup(force = false) {
  const url = secret('supabaseUrl')?.replace(/\/$/, '');
  const key = secret('supabaseKey');
  if (!url || !key) return;
  if (!force && pref.backupWifiOnly()) {
    const net = await getNetworkStateAsync();
    if (net.type !== NetworkStateType.WIFI) return;
  }
  // Creating an existing bucket fails harmlessly.
  await fetch(`${url}/storage/v1/bucket`, {
    method: 'POST',
    headers: { ...headers(key), 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
  }).catch(() => {});
  const days = new Set<number>();
  for (const r of recordingsToBackup()) {
    if (pref.backupAudio()) await put(url, key, `audio/${r.id}`, await new File(r.uri).bytes(), 'audio/ogg');
    days.add(dayStart(r.started_at));
    markBackedUp(r.id);
  }
  if (pref.backupText()) {
    for (const d of days) await put(url, key, `transcripts/${dayFileName(d)}.txt`, dayTranscriptText(d), 'text/plain; charset=utf-8');
  }
  if (days.size) setKv('backup.lastAt', String(Date.now()));
}
