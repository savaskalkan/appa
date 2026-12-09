// The twenty faults of the tongue from al-Ghazali's Ihya, "Kitab Afat al-Lisan", and the Claude call
// that finds them in my own lines of a conversation.
import { askJson } from './claude';

export const AFAT = [
  { id: 'malayani', name: "Mâlâya'nî", short: 'Boş, faydasız söz', desc: 'Dinine de dünyana da faydası olmayan, söylenmese bir şey eksilmeyecek söz.' },
  { id: 'fuzul', name: 'Fuzûlü’l-kelâm', short: 'Söz fazlalığı', desc: 'Az sözle anlatılabilecek şeyi gereksiz uzatmak, lüzumundan fazla konuşmak.' },
  { id: 'batil', name: 'Bâtıla dalmak', short: 'Günah olanı anlatmak', desc: 'Günahları, haram eğlenceleri ve bâtıl işleri keyifle konuşmak, anlatmak.' },
  { id: 'mira', name: 'Mirâ ve cidâl', short: 'Münakaşa, laf yarıştırma', desc: 'Karşısındakinin sözünü çürütmek, kendini haklı çıkarmak için tartışmak.' },
  { id: 'husumet', name: 'Husûmet', short: 'Düşmanca çekişme', desc: 'Hakkını aramayı aşan, kırıcı ve inatçı kavga; sert ve ısrarcı çekişme.' },
  { id: 'tasannu', name: 'Tasannu’ ve tekellüf', short: 'Yapmacık, gösterişli söz', desc: 'Konuşmada zorlama süs, yapmacık üslup, kendini beğendirme çabası.' },
  { id: 'fuhs', name: 'Fuhuş ve sövme', short: 'Kötü, çirkin söz', desc: 'Küfür, sövgü, müstehcen ve çirkin ifadeler kullanmak.' },
  { id: 'lanet', name: 'La’net', short: 'Lanet ve beddua', desc: 'İnsana, hayvana ya da bir şeye lanet okumak, beddua etmek.' },
  { id: 'gina', name: 'Gınâ ve şiir', short: 'Kötü sözlü şarkı, şiir', desc: 'İçeriği kötü, günaha çağıran ya da başkasını kötüleyen şarkı ve şiir.' },
  { id: 'mizah', name: 'Mizah', short: 'Aşırı ve kırıcı şaka', desc: 'Ölçüyü aşan, sürekli hale gelen, vakar düşüren ya da kırıcı şaka.' },
  { id: 'suhriyye', name: 'Sührîyye ve istihzâ', short: 'Alay etmek', desc: 'Birini küçümseyerek alay etmek, kusurunu gülünecek şey yapmak.' },
  { id: 'sir', name: 'Sırrı ifşa', short: 'Sır vermek', desc: 'Kendisine güvenilerek söylenen bir sırrı başkasına açmak.' },
  { id: 'vaad', name: 'Yalan vaad', short: 'Tutulmayacak söz', desc: 'Yerine getirmeye niyeti olmadan söz vermek, verdiği sözü bile bile tutmamak.' },
  { id: 'yalan', name: 'Yalan ve yemin', short: 'Yalan söz ve yalan yemin', desc: 'Gerçeğe aykırı konuşmak, yalan yere yemin etmek, abartıyı yalana vardırmak.' },
  { id: 'gibet', name: 'Gıybet', short: 'Arkadan çekiştirmek', desc: 'Orada olmayan birini, duysa hoşlanmayacağı şekilde anmak.' },
  { id: 'nemime', name: 'Nemîme', short: 'Laf taşımak', desc: 'Aralarını bozmak için birinin sözünü diğerine taşımak.' },
  { id: 'ikidil', name: 'Zü’l-lisâneyn', short: 'İki dillilik', desc: 'Karşı karşıya gelen iki kişiye ayrı ayrı onların hoşuna gidecek şekilde konuşmak.' },
  { id: 'medh', name: 'Medih', short: 'Aşırı övgü, dalkavukluk', desc: 'Yüzüne karşı abartılı, gerçek dışı ya da şımartacak şekilde övmek.' },
  { id: 'gaflet', name: 'Sözdeki ince hatalar', short: 'Dikkatsiz ifadeler', desc: 'Özellikle dini konularda düşünmeden söylenen, anlamı yanlış ifadeler.' },
  { id: 'sual', name: 'Haddi aşan sorular', short: 'İlahi sıfatlar hakkında derin sorular', desc: 'Allah’ın sıfatları ve ilahi sırlar hakkında bilgisizce ve haddi aşan sorular sormak.' },
] as const;

export type AfetId = (typeof AFAT)[number]['id'];
export const afetById = (id: string) => AFAT.find((a) => a.id === id);

export type AfetFinding = { line: number; afet: AfetId; note: string; better: string };

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['findings'],
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['line', 'afet', 'note', 'better'],
        properties: {
          line: { type: 'integer' },
          afet: { type: 'string', enum: AFAT.map((a) => a.id) },
          note: { type: 'string' },
          better: { type: 'string' },
        },
      },
    },
  },
};

const BETTER_RULE =
  'better: aynı anda aynı amaçla bunun yerine söylenebilecek doğru söz, benim ağzımdan, doğal gündelik Türkçeyle, tek cümle. ' +
  'Söylememek en doğrusuysa ya da konuyu değiştirmekse onu söyle (örn. "Bunu söylemeyip konuyu işe getirmek: ...").';

const SYSTEM = [
  'Kullanıcı kendi konuşmalarını İmam Gazâlî’nin İhyâ’daki "Âfâtü’l-Lisân" (dilin âfetleri) ölçüsüyle muhasebe etmek istiyor.',
  'Sana numaralı satırlarla bir konuşma dökümü verilir. Yalnızca "Sen" satırlarını değerlendir; diğer konuşmacıları sadece bağlam için oku.',
  'Âfetler:',
  ...AFAT.map((a) => `- ${a.id}: ${a.name}, ${a.desc}`),
  'Yalnızca bağlamdan açıkça anlaşılan örnekleri bildir; emin değilsen bildirme. Gıybet için konuşulan kişinin orada olmadığı ve olumsuz anıldığı anlaşılmalı.',
  'Gündelik selamlaşma, iş konuşması ve zararsız sohbet mâlâya’nî sayılmaz; boş sözü yalnızca belirgin ve uzun olduğunda işaretle.',
  'note: Türkçe, tek cümle, neden bu âfete girdiğini somut söyle; vaaz verme, suçlama dili kullanma.',
  BETTER_RULE,
  'Hiç yoksa boş liste döndür.',
].join('\n');

// lines: the whole conversation in order; only lines with isMe can be flagged.
export async function findAfat(lines: { who: string; text: string; isMe: boolean }[]): Promise<AfetFinding[]> {
  if (!lines.some((l) => l.isMe)) return [];
  const transcript = lines.map((l, i) => `${i}. ${l.isMe ? 'Sen' : l.who}: ${l.text}`).join('\n');
  const r = await askJson<{ findings: AfetFinding[] }>(SYSTEM, transcript, SCHEMA, 'medium');
  return r.findings.filter((f) => lines[f.line]?.isMe && afetById(f.afet));
}

const BETTER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['i', 'better'], properties: { i: { type: 'integer' }, better: { type: 'string' } } },
    },
  },
};

// The better wording for findings saved before it was asked for.
export async function betterWordings(rows: { afet: string; text: string; note: string }[]): Promise<{ i: number; better: string }[]> {
  const r = await askJson<{ items: { i: number; better: string }[] }>(
    `Kullanıcının dilin âfetlerine giren cümleleri, her birinin âfeti ve nedeniyle verilir. Her biri için ${BETTER_RULE}`,
    rows.map((x, i) => `${i}. [${afetById(x.afet)?.name ?? x.afet}] "${x.text}" (${x.note})`).join('\n'),
    BETTER_SCHEMA,
  );
  return r.items.filter((t) => rows[t.i] && t.better.trim());
}
