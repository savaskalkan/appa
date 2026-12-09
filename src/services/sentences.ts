// My sentences as I meant them: Claude corrects each transcribed sentence (misheard words, grammar) and puts the
// ones that say the same thing in different words into one group, so they are counted together.
import { askJson } from './claude';
import { GroupAnswer, SentenceGroup } from './sentences-core';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['i', 'group', 'corrected', 'english', 'casual'],
        properties: { i: { type: 'integer' }, group: { type: 'string' }, corrected: { type: 'string' }, english: { type: 'string' }, casual: { type: 'string' } },
      },
    },
  },
};

const SYSTEM = [
  'Kullanıcının kendi konuşmasından otomatik yazıya dökülmüş Türkçe cümleler verilir. Yanlış duyulmuş kelimeler ve dil bilgisi hataları olabilir.',
  'Her cümle için:',
  '- corrected: kullanıcının kastettiği cümle, düzgün ve doğal Türkçeyle. Yanlış duyulmuş kelimeleri bağlama göre düzelt, devrik ve bozuk yapıyı toparla, dolgu sözlerini (yani, şey, hani, ya) at. Anlamı değiştirme, bilgi ekleme.',
  '- group: aynı şeyi söyleyen cümleler tek grupta sayılır. "Mevcut gruplar" listesinde aynı anlamda bir grup varsa onun kodu (örn. g12).',
  '  Yoksa yeni grup kodu n1, n2...; bu listede aynı anlamdaki cümleler aynı n kodunu alır.',
  '  Aynı anlam: aynı istek, soru, bilgi ya da tepki, kelimeler farklı olsa bile ("Bir bakayım hemen" = "Hemen kontrol ediyorum").',
  '  Kişi, zaman, yer, sayı ya da nesne farklıysa ayrı grup ("Yarın gel" ≠ "Bugün gel").',
  '- english: corrected cümlenin doğal İngilizcesi (kelime kelime değil). casual: günlük konuşmada daha samimi alternatif.',
  'Her cümle için tam bir kayıt döndür.',
].join('\n');

export async function groupSentences(items: { text: string }[], offered: SentenceGroup[]): Promise<GroupAnswer[]> {
  const existing = offered.length ? offered.map((g) => `g${g.id}: ${g.text}`).join('\n') : '(yok)';
  const list = items.map((s, i) => `${i}. ${s.text}`).join('\n');
  const r = await askJson<{ items: GroupAnswer[] }>(SYSTEM, `Mevcut gruplar:\n${existing}\n\nCümleler:\n${list}`, SCHEMA);
  return r.items;
}
