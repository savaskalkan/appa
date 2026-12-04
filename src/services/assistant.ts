// The chat assistant over my conversations: plan the search (dates, person, keywords), pull the matching
// lines and summaries, answer with the line numbers it relied on, so every answer comes with playable sources.
import { allPeople, dayStart, DAY_MS, lineById, linesForQuestion, summariesBetween, Line } from '../db/queries';
import { addNote } from '../db/store';
import { currentThread, messages, remember } from '../db/chat';
import { askJson } from './claude';

export type Source = { lineId: number; conversationId: number; at: number; speaker: string; color: string; text: string };
export type Exchange = { at: number; question: string; answer: string; note: boolean; sources: Source[] };

const NOTE_PREFIX = /^(not al|not et|hatırlat|unutma)[:,\s]*/i;

const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['keywords', 'from', 'to', 'person'],
  properties: {
    keywords: { type: 'array', items: { type: 'string' } },
    from: { type: 'string' },
    to: { type: 'string' },
    person: { type: 'string' },
  },
};

const ANSWER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['answer', 'sources'],
  properties: { answer: { type: 'string' }, sources: { type: 'array', items: { type: 'integer' } } },
};

const fmtDay = (t: number) => new Date(t).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtAt = (t: number) => new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

function parseDay(s: string, fallback: number) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : fallback;
}

function recentTurns(n = 3) {
  return messages(currentThread())
    .slice(-n)
    .map((x) => `Soru: ${x.question}\nCevap: ${x.answer}`)
    .join('\n\n');
}

export async function ask(question: string): Promise<Exchange> {
  const q = question.trim();
  if (NOTE_PREFIX.test(q)) {
    const text = q.replace(NOTE_PREFIX, '');
    addNote(text, 'assistant');
    const x: Exchange = { at: Date.now(), question: q, answer: `Not aldım: ${text}`, note: true, sources: [] };
    remember(x);
    return x;
  }

  const today = dayStart();
  const turns = recentTurns();
  const plan = await askJson<{ keywords: string[]; from: string; to: string; person: string }>(
    `Bugün ${fmtDay(today)} (${isoDay(today)}). Kullanıcı kendi kaydedilmiş konuşmaları hakkında soru soruyor. ` +
      'Aramayı planla: keywords: konuşma dökümünde geçebilecek 1-6 kelime kökü (Türkçe ekleri at: "toplantıda" → "toplantı"); konu genelse boş bırak. ' +
      'from/to: YYYY-MM-DD tarih aralığı (to dahil); belirtilmemişse boş. person: soruda adı geçen kişi, yoksa boş. ' +
      `Bilinen kişiler: ${allPeople().map((p) => p.name).join(', ') || 'yok'}. Önceki sohbete göre "o", "peki" gibi ifadeleri çöz.`,
    `${turns ? `Önceki sohbet:\n${turns}\n\n` : ''}Yeni soru: ${q}`,
    PLAN_SCHEMA,
  );
  const from = parseDay(plan.from, today - 30 * DAY_MS);
  const to = parseDay(plan.to, today) + DAY_MS;
  let lines = linesForQuestion(from, to, plan.keywords, plan.person || null);
  if (lines.length < 5) lines = linesForQuestion(from, to, [], plan.person || null);
  const summaries = summariesBetween(from, to);

  const context = [
    'Konuşma özetleri:',
    ...summaries.map((s) => `- ${fmtAt(s.started_at)} ${s.title}: ${s.summary}`),
    '',
    'Numaralı döküm satırları:',
    ...lines.map((l, i) => `[${i}] ${fmtAt(l.at)} · ${l.speaker.name}: ${l.text}`),
  ].join('\n');

  const r = await askJson<{ answer: string; sources: number[] }>(
    `Sen appa'sın: kullanıcının gün boyu kaydedilen konuşmalarından hafıza asistanı. Bugün ${fmtDay(today)}. ` +
      '"Sen" kullanıcının kendisidir. Yalnızca verilen özet ve satırlara dayan; yoksa açıkça söyle, tahmin etme. ' +
      'answer: Türkçe, kısa, sesli okunabilecek düz metin; madde işareti, başlık, emoji yok. ' +
      'sources: cevabın dayandığı en önemli 1-4 satırın köşeli parantezdeki numaraları; dayanak yoksa boş.',
    `${turns ? `Önceki sohbet:\n${turns}\n\n` : ''}${context}\n\nSoru: ${q}`,
    ANSWER_SCHEMA,
    'medium',
  );

  const sources = [...new Set(r.sources)]
    .map((i) => lines[i])
    .filter((l): l is Line => !!l && !!lineById(l.id))
    .map((l) => ({ lineId: l.id, conversationId: l.conversationId, at: l.at, speaker: l.speaker.name, color: l.speaker.color, text: l.text }));
  const x: Exchange = { at: Date.now(), question: q, answer: r.answer, note: false, sources };
  remember(x);
  return x;
}
