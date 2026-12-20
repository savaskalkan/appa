// My sentences as I meant them, counted by meaning: Claude reads all my lines of a day at once, writes each
// sentence I used as correct Turkish, and counts every way I said it (other words, broken or misheard) as one.
import { knownSentences } from '../db/queries';
import { myLinesOfDay } from '../db/reports';
import { saveDaySentences } from '../db/store';
import { askJson } from './claude';
import { SentenceAnswer, linesForCounting, planDay } from './sentences-core';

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
        required: ['ref', 'text', 'english', 'casual', 'count', 'said'],
        properties: {
          ref: { type: 'string' }, text: { type: 'string' }, english: { type: 'string' }, casual: { type: 'string' },
          count: { type: 'integer' }, said: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
};

const SYSTEM = [
  'Kullanıcının bir günde kendi sesinden otomatik yazıya dökülmüş konuşma satırları verilir; aynı satır birden çok kez geçtiyse sonunda ×n yazar. Yanlış duyulmuş kelimeler, bozuk, devrik ve yarım cümleler olabilir.',
  'Görev: kullanıcının o gün iletişimde kullandığı cümleleri anlamına göre birleştirip saymak.',
  '- Aynı şeyi söyleyen bütün söyleyişler TEK cümledir: kelimeler farklı, sırası bozuk, yarım ya da yanlış duyulmuş olsa bile. Örnek: "bir bakayım hemen", "dur bakıyorum", "hemen kontrol ediyorum" = "Dur, bir bakayım."',
  '- Sayı, isim, saat gibi değişen ayrıntı farklı olsa da cümlenin işlevi aynıysa yine tek cümledir; text içinde en sık geçen ayrıntıyı kullan.',
  '- text: kullanıcının kastettiği cümlenin düzgün ve doğal Türkçesi. Yanlış duyulmuş kelimeleri bağlama göre düzelt, dolgu sözlerini (yani, şey, ya, hani, işte) at, argo ve küfrü argosuz söyle. Anlamı değiştirme.',
  '- Gerçek ve tam bir cümle olsun: istek, soru, tepki, açıklama, onay, itiraz, plan gibi bir iletişim işlevi taşısın. Bir iki kelimelik anlamsız parçaları alma; kısa ama tam tepkiler olabilir ("Aynen öyle, katılıyorum.").',
  '- count: kullanıcının o gün bu anlamı kaç kez söylediği; bütün söyleyişlerin toplamı, ×n dahil.',
  '- said: kullanıcının bunu gerçekte nasıl söylediğinden en fazla 3 farklı örnek, satırlardan birebir.',
  '- ref: BİLİNEN CÜMLELER içinde aynı anlamda bir cümle varsa onun kodu (örn. s12); yoksa boş. Aynı anlamda bilinen bir cümle varken yenisini yazma.',
  '- english: text\'in doğal İngilizcesi (kelime kelime değil). casual: günlük konuşmada daha samimi söyleyişi; aynıysa aynısını yaz.',
  '- Televizyon, video ya da oyun spikeri gibi görünen, kullanıcının kurmadığı uzun anlatımları atla.',
  'O gün en az 2 kez söylenen cümlelerin hepsini, en çok söylenenden başlayarak döndür (en fazla 80).',
].join('\n');

// Counts one day's sentences and replaces that day's counts. Returns false when I didn't speak that day.
export async function countDaySentences(day: number): Promise<boolean> {
  const lines = myLinesOfDay(day).map((l) => l.text);
  if (!lines.length) return false;
  const known = knownSentences(300);
  const list = known.length ? known.map((k) => `s${k.id}: ${k.text}`).join('\n') : '(yok)';
  const r = await askJson<{ items: SentenceAnswer[] }>(
    SYSTEM,
    `BİLİNEN CÜMLELER:\n${list}\n\nGÜNÜN SATIRLARI:\n${linesForCounting(lines)}`,
    SCHEMA,
    'medium',
  );
  saveDaySentences(day, planDay(r.items, known));
  return true;
}
