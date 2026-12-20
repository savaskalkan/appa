// Pure parts of the evening report: the day's speech metrics, which moments of my speech go to Azure,
// the prompt and the answer's shape. No Expo imports, so tests run under Node.

export type AreaKey = 'style' | 'richness' | 'diction' | 'communication' | 'emotion' | 'afat';
export const AREA_KEYS: AreaKey[] = ['style', 'richness', 'diction', 'communication', 'emotion', 'afat'];
export const AREA_TITLE: Record<AreaKey, string> = {
  style: 'Konuşma becerisi',
  richness: 'Kelime zenginliği',
  diction: 'Diksiyon',
  communication: 'İletişim',
  emotion: 'Duygu durumu',
  afat: 'Dilin âfetleri',
};

// One shortcoming, shown on my own words: what I said, why it is a problem, what I could have said.
export type Issue = { quote: string; why: string; better: string };
// wrong / missing are from the first report version (plain lists); new reports use issues.
export type Area = { key: AreaKey; score: number; verdict: string; issues: Issue[]; advice: string[]; wrong?: string[]; missing?: string[] };
export type Strength = { trait: string; quote: string };

// How my voice sounded at a few moments of the day (gpt-audio on a clip).
export type ToneMoment = { at: string; emotion: string; tension: number; warmth: number; energy: number; note: string };

// Measured from the day's own speech: Azure pronunciation on sampled clips, gpt-audio on a few of them.
export type DictionDay = {
  clips: number;
  seconds: number;
  accuracy: number | null;
  fluency: number | null;
  overall: number | null;
  lowWords: string[];
  intonation: number | null;
  stress: number | null;
  pace: number | null;
  coach: string | null;
  errors: string[];
  tone?: ToneMoment[];
};

export type DailyReport = {
  day: number;
  createdAt: number;
  summary: string;
  followUp: string;
  strengths?: Strength[];
  areas: Area[];
  tasks: string[];
  progress?: string[];
  diction: DictionDay | null;
};

export type ClipCandidate = { id: number; at: number; durationMs: number };

// Up to `max` of my lines long enough to judge (4-28 s, Azure takes 30 s), spread over the day:
// the day's candidates are cut into `max` time slices and the longest line of each slice is taken.
export function pickClips<T extends ClipCandidate>(lines: T[], max = 6, minMs = 4000): T[] {
  const ok = lines.filter((l) => l.durationMs >= minMs && l.durationMs <= 28_000).sort((a, b) => a.at - b.at);
  if (ok.length <= max) return ok;
  const picked: T[] = [];
  for (let k = 0; k < max; k++) {
    const slice = ok.slice(Math.floor((k * ok.length) / max), Math.floor(((k + 1) * ok.length) / max));
    picked.push(slice.reduce((a, b) => (b.durationMs > a.durationMs ? b : a)));
  }
  return picked;
}

// Duration-weighted mean, ignoring clips without a score.
export function weightedMean(items: { value: number | null; weight: number }[]): number | null {
  const valid = items.filter((i) => i.value !== null && i.weight > 0);
  const w = valid.reduce((a, i) => a + i.weight, 0);
  return w ? Math.round(valid.reduce((a, i) => a + i.value! * i.weight, 0) / w) : null;
}

// ---- Metrics over the whole day's lines (mine and the people around me) ----

export type DayLine = { at: number; endAt: number; isMe: boolean; who: string; text: string; conversationId: number };

const words = (s: string) =>
  s
    .toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

// Vocabulary variety that doesn't drop just because I talked more: mean distinct share in 500-word windows.
export function mattr(ws: string[], win = 500): number {
  if (ws.length < win) return ws.length ? new Set(ws).size / ws.length : 0;
  let sum = 0;
  let n = 0;
  for (let i = 0; i + win <= ws.length; i += 50) {
    sum += new Set(ws.slice(i, i + win)).size / win;
    n++;
  }
  return sum / n;
}

const SLANG = ['ya', 'kanka', 'abi', 'lan', 'oğlum', 'aga', 'kardeşim', 'vallahi', 'aynen', 'bro'];
const HEDGES = ['galiba', 'herhalde', 'sanırım', 'bilmiyorum', 'bilemedim', 'belki', 'falan', 'filan'];
const FILLER_WORDS = ['şey', 'yani', 'işte', 'hani', 'falan', 'filan'];
// Word stems; matched at the start of a word only ("göt" would also hit "götürmek", so it is left out).
const PROFANITY = ['siktir', 'amına', 'amk', 'orospu', 'piç', 'puşt', 'yavşak', 'ibne', 'şerefsiz'];

// Habits counted every day and charted on the report. Word habits count my own words; fault habits count
// the day's findings from the faults of the tongue analysis (afat ids).
export type Habit = { key: string; label: string; words?: string[]; stems?: string[]; afat?: string[] };
export const HABITS: Habit[] = [
  { key: 'sey', label: '"şey"', words: ['şey'] },
  { key: 'yani', label: '"yani"', words: ['yani'] },
  { key: 'kanka', label: '"kanka"', words: ['kanka'] },
  { key: 'ya', label: '"ya"', words: ['ya'] },
  { key: 'abi', label: '"abi"', words: ['abi'] },
  { key: 'oglum', label: '"oğlum"', words: ['oğlum'] },
  { key: 'lan', label: '"lan"', words: ['lan'] },
  { key: 'kufur', label: 'Küfür', stems: PROFANITY },
  { key: 'gibet', label: 'Gıybet', afat: ['gibet'] },
  { key: 'igneleme', label: 'İğneleme, alay', afat: ['suhriyye', 'mizah'] },
];

// Word-habit counts in my lines of one day (fault habits come from the afat table).
export function countWordHabits(texts: string[]): Record<string, number> {
  const ws = texts.flatMap(words);
  const out: Record<string, number> = { words: ws.length };
  for (const h of HABITS) {
    if (h.words) out[h.key] = ws.filter((w) => h.words!.includes(w)).length;
    else if (h.stems) out[h.key] = ws.filter((w) => h.stems!.some((p) => w.startsWith(p))).length;
  }
  return out;
}

export type SpeechMetrics = {
  myMinutes: number;
  othersMinutes: number;
  myWords: number;
  distinctWords: number;
  varietyMe: number;
  varietyOthers: number;
  questions: number;
  medianLineWords: number;
  shortLinePct: number; // lines of 1-2 words
  longExplanations: number; // lines of 40+ words
  fillersPer100: number;
  fillerPeaks: { hour: number; per100: number }[];
  slang: [string, number][];
  hedges: [string, number][];
  profanity: number;
  partners: [string, number][]; // minutes others talked in my conversations
};

export function speechMetrics(lines: DayLine[]): SpeechMetrics {
  const mine = lines.filter((l) => l.isMe);
  const others = lines.filter((l) => !l.isMe);
  const mw = mine.flatMap((l) => words(l.text));
  const ow = others.flatMap((l) => words(l.text));
  const count = (list: string[]) => list.map((w) => [w, mw.filter((x) => x === w).length] as [string, number]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const lens = mine.map((l) => words(l.text).length).sort((a, b) => a - b);
  const fillers = mw.filter((w) => FILLER_WORDS.includes(w)).length;
  const byHour = new Map<number, { w: number; f: number }>();
  for (const l of mine) {
    const h = new Date(l.at).getHours();
    const ws = words(l.text);
    const cur = byHour.get(h) ?? { w: 0, f: 0 };
    cur.w += ws.length;
    cur.f += ws.filter((w) => FILLER_WORDS.includes(w)).length;
    byHour.set(h, cur);
  }
  const myConversations = new Set(mine.map((l) => l.conversationId));
  const partners = new Map<string, number>();
  for (const l of others) {
    if (!myConversations.has(l.conversationId)) continue;
    partners.set(l.who, (partners.get(l.who) ?? 0) + (l.endAt - l.at));
  }
  const minutes = (ls: DayLine[]) => Math.round(ls.reduce((a, l) => a + l.endAt - l.at, 0) / 60_000);
  return {
    myMinutes: minutes(mine),
    othersMinutes: minutes(others),
    myWords: mw.length,
    distinctWords: new Set(mw).size,
    varietyMe: Math.round(mattr(mw) * 1000) / 1000,
    varietyOthers: Math.round(mattr(ow) * 1000) / 1000,
    questions: mine.reduce((a, l) => a + (l.text.match(/\?/g)?.length ?? 0), 0),
    medianLineWords: lens.length ? lens[Math.floor(lens.length / 2)] : 0,
    shortLinePct: lens.length ? Math.round((100 * lens.filter((n) => n <= 2).length) / lens.length) : 0,
    longExplanations: lens.filter((n) => n >= 40).length,
    fillersPer100: mw.length ? Math.round((1000 * fillers) / mw.length) / 10 : 0,
    fillerPeaks: [...byHour]
      .filter(([, v]) => v.w >= 150)
      .map(([hour, v]) => ({ hour, per100: Math.round((1000 * v.f) / v.w) / 10 }))
      .sort((a, b) => b.per100 - a.per100),
    slang: count(SLANG).slice(0, 8),
    hedges: count(HEDGES),
    profanity: mw.filter((w) => PROFANITY.some((p) => w.startsWith(p))).length,
    partners: [...partners].map(([who, ms]) => [who, Math.round(ms / 60_000)] as [string, number]).filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]).slice(0, 6),
  };
}

const OTHER_LINE_CHARS = 220;
const cut = (t: string) => (t.length > OTHER_LINE_CHARS ? `${t.slice(0, OTHER_LINE_CHARS).trim()}…` : t);
// A long monologue by an unknown voice is nearly always a TV or a video in the room, not someone talking to me.
const keep = (l: DayLine) => l.isMe || l.who !== 'Diğer' || words(l.text).length <= 60;

// The day as conversations, but only the ones I took part in (a TV playing alone in the room drops out).
// Over the budget, the conversations with most of my words are kept, still in time order.
export function transcriptForReport(lines: DayLine[], budget = 120_000): { text: string; kept: number; total: number } {
  const blocks = new Map<number, DayLine[]>();
  for (const l of lines) blocks.set(l.conversationId, [...(blocks.get(l.conversationId) ?? []), l]);
  const time = (t: number) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const mine = [...blocks.values()].filter((b) => b.some((l) => l.isMe));
  const rendered = mine.map((b) => ({
    at: b[0].at,
    myWords: b.filter((l) => l.isMe).reduce((a, l) => a + words(l.text).length, 0),
    text: [`=== ${time(b[0].at)} ===`, ...b.filter(keep).map((l) => `${l.isMe ? 'SEN' : l.who}: ${l.isMe ? l.text : cut(l.text)}`)].join('\n'),
  }));
  const chosen = new Set<(typeof rendered)[number]>();
  let used = 0;
  for (const b of [...rendered].sort((a, b) => b.myWords - a.myWords)) {
    if (used + b.text.length > budget) continue;
    chosen.add(b);
    used += b.text.length + 1;
  }
  return { text: rendered.filter((b) => chosen.has(b)).map((b) => b.text).join('\n'), kept: chosen.size, total: rendered.length };
}

// ---- The model's answer ----

const STRING_LIST = { type: 'array', items: { type: 'string' } };

export const REPORT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'followUp', 'progress', 'strengths', 'areas', 'tasks'],
  properties: {
    summary: { type: 'string' },
    progress: STRING_LIST,
    followUp: { type: 'string' },
    strengths: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['trait', 'quote'], properties: { trait: { type: 'string' }, quote: { type: 'string' } } },
    },
    areas: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['key', 'score', 'verdict', 'issues', 'advice'],
        properties: {
          key: { type: 'string', enum: AREA_KEYS },
          score: { type: 'integer' },
          verdict: { type: 'string' },
          issues: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['quote', 'why', 'better'],
              properties: { quote: { type: 'string' }, why: { type: 'string' }, better: { type: 'string' } },
            },
          },
          advice: STRING_LIST,
        },
      },
    },
    tasks: STRING_LIST,
  },
};

export const REPORT_SYSTEM = [
  'Sen kullanıcının kişisel konuşma ve iletişim koçusun. Gün sonunda onun o günkü gerçek konuşmalarını okuyup dürüst, somut ve nazik bir değerlendirme yazıyorsun.',
  'Dökümde "SEN" kullanıcının kendisi; diğer adlar karşısındakiler. "Diğer" bazen odada açık televizyon ya da video sesidir: kullanıcıyla konuşmayan uzun anlatımları değerlendirme dışı tut. Ses tanıma bazı kelimeleri yanlış yazmış olabilir; anlamı bozuk tek kelimeye takılma.',
  'Altı alan: style = konuşma becerisi (hız, cümleyi toparlama, yarım bırakma, dolgu kelimeler, açıklama yapabilme); richness = kelime zenginliği (çeşitlilik, tekrar eden kelimeler, argo ve küfür, durum ve kişiye göre üslup değiştirme); diction = diksiyon (Azure telaffuz ve akıcılık, tonlama, vurgu, yutulan kelimeler); communication = iletişim (dinleme, soru sorma, karar ve fikir söyleme, takdir etme, şaka dozu, söz kesme, karşısındakinin tepkileri); emotion = duygu durumu (gün içindeki ruh hali, gerginlik, enerji, neye bağlı değiştiği; ses tonu ölçümleri ve cümlelerden); afat = İmam Gazâlî\'nin Âfâtü\'l-lisân\'ı (gıybet, alay, sövme, boş söz, mira, yalan, kibir; verilen tespitlere ve dökümdeki cümlelere dayan).',
  'Her alan: score 1-10 (1 çok zayıf, 5 idare eder, 8 iyi, 10 örnek; o alan için veri yoksa 0), verdict 1-2 cümle ve ölçümlerden en az bir sayı içersin.',
  'issues: o alandaki en öğretici en fazla 4 eksik. quote: kullanıcının o günkü kendi cümlesi, birebir (uzunsa "…" ile kısalt). why: neden sorun; karşısındaki tepki verdiyse onu da kısa alıntıla. better: aynı durumda söyleyebileceği somut, doğal bir cümle. Tek seferlik değil, tekrar eden kalıpları seç.',
  'advice: o alan için uygulanabilir en fazla 3 kural (kısa).',
  'strengths: 4-6 güçlü özellik; trait kısa bir ad ve bir cümlelik açıklama, quote onu gösteren birebir cümlesi.',
  'tasks: yalnızca YENİ görevler; sayısı "YENİ GÖREV HAKKI"nı geçmesin (hak 0 ise boş liste). Açık görevleri tekrar yazma. Her görev ölçülebilir olsun ve sonraki günlerin kayıtlarından kontrol edilebilsin.',
  'followUp: mevcut görevlere bugün ne kadar uyduğunu 1-3 cümleyle, mümkünse örnek cümleyle değerlendir; görev yoksa boş.',
  'GİDİŞAT bölümü bugünün ölçümlerini önceki günlerle karşılaştırır. Bugünü bu sayılara göre yorumla: ilerleme ve gerilemeyi summary\'de ve ilgili alanların verdict\'inde sayıyla belirt. progress: en önemli 3-6 değişim, her biri tek satır, önceki ve bugünkü sayıyla ve iyi mi kötü mü olduğuyla (örnek: "Dolgu 100 kelimede 2,6 → 1,9: iyileşme"). Konuşma süresi çok farklıysa sayıların buna bağlı olabileceğini hesaba kat. GİDİŞAT boşsa progress boş liste.',
  'summary: günün 2-3 cümlelik özeti. "Sen" diye, Türkçe, açık yaz; emoji, terapi jargonu ve uydurma yok. Altı alanın altısını da areas içinde ver.',
].join(' ');

export type ReportInputs = {
  dayLabel: string;
  metrics: SpeechMetrics;
  wordsPerMinute: number;
  avgPauseSec: number;
  clarity: number | null;
  interruptions: number;
  afat: { name: string; text: string; note: string }[];
  weakWords: string[];
  tasks: { text: string; done: boolean }[];
  taskRoom: number; // how many new tasks fit under the open-task limit
  transcript: { text: string; kept: number; total: number };
  diction: DictionDay | null;
  trend: string[]; // the day's metrics against the days before (trendLines)
};

const list = (xs: [string, number][]) => (xs.length ? xs.map(([w, n]) => `${w} ${n}`).join(', ') : 'yok');

export function reportPrompt(i: ReportInputs): string {
  const m = i.metrics;
  const d = i.diction;
  return [
    `Gün: ${i.dayLabel}`,
    '',
    'ÖLÇÜMLER (sadece kullanıcının kendi sesi):',
    `- Konuşma: ${m.myMinutes} dk (çevresindekiler ${m.othersMinutes} dk), ${m.myWords} kelime, ${m.distinctWords} farklı kelime`,
    `- Kelime çeşitliliği (500 kelimelik pencerede farklı kelime oranı): kullanıcı ${m.varietyMe}, çevresindekiler ${m.varietyOthers}`,
    `- Hız: ${i.wordsPerMinute} kelime/dk (günlük Türkçede 120-140 rahat), ortalama duraklama ${i.avgPauseSec.toFixed(1)} sn`,
    `- Satır uzunluğu: ortanca ${m.medianLineWords} kelime, 1-2 kelimelik satır %${m.shortLinePct}, 40+ kelimelik açıklama ${m.longExplanations}`,
    `- Dolgu: 100 kelimede ${m.fillersPer100}; en yüksek saatler: ${m.fillerPeaks.slice(0, 3).map((p) => `${p.hour}:00 (${p.per100})`).join(', ') || 'yok'}`,
    `- Sık hitap/argo: ${list(m.slang)}; çekingen ifadeler: ${list(m.hedges)}; küfür: ${m.profanity}`,
    `- Sorduğu soru: ${m.questions}; başkası konuşurken söze girme: ${i.interruptions}`,
    `- Kimle konuştu (karşısındakinin konuşma dakikası): ${m.partners.map(([w, n]) => `${w} ${n}`).join(', ') || 'yok'}`,
    `- Tanıma netliği: ${i.clarity ?? 'bilinmiyor'}`,
    '',
    'DİKSİYON VE SES TONU (günün kendi konuşmasından kesitler):',
    d && d.clips
      ? [
          `- Azure ${d.clips} kesit, ${Math.round(d.seconds)} sn: doğruluk ${d.accuracy ?? '-'}, akıcılık ${d.fluency ?? '-'}, genel ${d.overall ?? '-'} (100 üzerinden; dış mekân gürültüsü puanı düşürür)`,
          `- Azure'un düşük puan verdiği kelimeler: ${d.lowWords.join(', ') || 'yok'}`,
          `- Tonlama ${d.intonation ?? '-'}/10, vurgu ${d.stress ?? '-'}/10, tempo ${d.pace ?? '-'}/10${d.coach ? `; ses koçu: ${d.coach}` : ''}`,
          ...(d.tone ?? []).map((t) => `- ${t.at} ses tonu: ${t.emotion}, gerginlik ${t.tension}/10, sıcaklık ${t.warmth}/10, enerji ${t.energy}/10. ${t.note}`),
        ].join('\n')
      : '- Ses ölçümü yok' + (d?.errors.length ? ` (${d.errors[0]})` : ''),
    `- Sürekli zorlandığı kelimeler: ${i.weakWords.join(', ') || 'yok'}`,
    '',
    'GİDİŞAT (bugün ile önceki günler; sadece konuştuğu günler):',
    ...(i.trend.length ? i.trend : ['- Önceki gün verisi yok']),
    '',
    'DİLİN ÂFETLERİ TESPİTLERİ:',
    ...(i.afat.length ? i.afat.map((a) => `- ${a.name}: "${a.text}" (${a.note})`) : ['- Tespit yok']),
    '',
    'MEVCUT GÖREVLER:',
    ...(i.tasks.length ? i.tasks.map((t) => `- ${t.text} (${t.done ? 'tamamlandı işaretlendi' : 'açık, devam ediyor'})`) : ['- Yok']),
    `YENİ GÖREV HAKKI: en fazla ${i.taskRoom}`,
    '',
    `GÜNÜN DÖKÜMÜ (kullanıcının katıldığı ${i.transcript.total} konuşmadan ${i.transcript.kept} tanesi):`,
    i.transcript.text,
  ].join('\n');
}

const clean = (v: unknown) => (Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean) : []);

type RawReport = { summary: string; followUp: string; progress?: string[]; strengths?: Strength[]; areas: Area[]; tasks: string[] };

// Keeps the six areas in a fixed order and scores within 0-10, whatever the model returned.
export function normalizeReport(r: RawReport): Pick<DailyReport, 'summary' | 'followUp' | 'progress' | 'strengths' | 'areas' | 'tasks'> {
  return {
    summary: r.summary.trim(),
    followUp: r.followUp.trim(),
    progress: clean(r.progress).slice(0, 6),
    strengths: (r.strengths ?? []).filter((s) => s.trait?.trim()).slice(0, 6).map((s) => ({ trait: s.trait.trim(), quote: (s.quote ?? '').trim() })),
    areas: AREA_KEYS.map((key) => {
      const a = r.areas.find((x) => x.key === key);
      return {
        key,
        score: Math.max(0, Math.min(10, Math.round(a?.score ?? 0))),
        verdict: a?.verdict?.trim() || 'Veri yetersiz.',
        issues: (a?.issues ?? [])
          .filter((x) => x.quote?.trim() || x.why?.trim())
          .slice(0, 4)
          .map((x) => ({ quote: (x.quote ?? '').trim(), why: (x.why ?? '').trim(), better: (x.better ?? '').trim() })),
        advice: clean(a?.advice).slice(0, 3),
      };
    }),
    tasks: clean(r.tasks).slice(0, 5),
  };
}

// ---- Day metrics: kept for every day I spoke, compared with the days before in the report ----

export type DayMetrics = {
  day: number; minutes: number; words: number; variety: number; wpm: number; fillersPer100: number;
  slang: number; profanity: number; questions: number; interruptions: number; shortLinePct: number; afat: number;
  accuracy: number | null; fluency: number | null; intonation: number | null; scores: Partial<Record<AreaKey, number>>;
};

const per1000 = (n: number, m: DayMetrics) => (m.words ? (1000 * n) / m.words : 0);

// The daily metrics, in the order the report's text and chart show them. short: the chart's chip.
export type Metric = { key: string; label: string; short: string; value: (m: DayMetrics) => number | null | undefined; lowerIsBetter?: boolean };
export const METRICS: Metric[] = [
  { key: 'minutes', label: 'Konuşma süresi (dk)', short: 'Süre', value: (m) => m.minutes },
  { key: 'words', label: 'Kelime', short: 'Kelime', value: (m) => m.words },
  { key: 'variety', label: 'Kelime çeşitliliği', short: 'Çeşitlilik', value: (m) => m.variety },
  { key: 'wpm', label: 'Hız (kelime/dk)', short: 'Hız', value: (m) => m.wpm },
  { key: 'fillers', label: 'Dolgu (100 kelimede)', short: 'Dolgu', value: (m) => m.fillersPer100, lowerIsBetter: true },
  { key: 'slang', label: 'Hitap ve argo (1000 kelimede)', short: 'Argo', value: (m) => per1000(m.slang, m), lowerIsBetter: true },
  { key: 'profanity', label: 'Küfür (1000 kelimede)', short: 'Küfür', value: (m) => per1000(m.profanity, m), lowerIsBetter: true },
  { key: 'questions', label: 'Soru (1000 kelimede)', short: 'Soru', value: (m) => per1000(m.questions, m) },
  { key: 'interruptions', label: 'Söz kesme', short: 'Söz kesme', value: (m) => m.interruptions, lowerIsBetter: true },
  { key: 'short', label: '1-2 kelimelik satır (%)', short: 'Kısa satır', value: (m) => m.shortLinePct, lowerIsBetter: true },
  { key: 'afat', label: 'Dilin âfetleri tespiti', short: 'Âfetler', value: (m) => m.afat, lowerIsBetter: true },
  { key: 'accuracy', label: 'Azure doğruluk', short: 'Doğruluk', value: (m) => m.accuracy },
  { key: 'fluency', label: 'Azure akıcılık', short: 'Akıcılık', value: (m) => m.fluency },
  { key: 'intonation', label: 'Tonlama (/10)', short: 'Tonlama', value: (m) => m.intonation },
  ...AREA_KEYS.map((k) => ({ key: `score:${k}`, label: `${AREA_TITLE[k]} puanı (/10)`, short: AREA_TITLE[k], value: (m: DayMetrics) => m.scores[k] })),
];

export const fmt = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

// One line per metric: the day, the last earlier day that has it, and the average of the earlier days.
export function trendLines(today: DayMetrics, before: DayMetrics[]): string[] {
  const past = [...before].sort((a, b) => b.day - a.day);
  const out: string[] = [];
  for (const r of METRICS) {
    const values = past.map(r.value).filter((v): v is number => typeof v === 'number');
    if (!values.length) continue;
    const t = r.value(today);
    const avg = values.reduce((a, v) => a + v, 0) / values.length;
    out.push(
      `- ${r.label}: bugün ${typeof t === 'number' ? fmt(t) : '-'} · bir önceki gün ${fmt(values[0])} · önceki ${values.length} gün ort. ${fmt(avg)}${r.lowerIsBetter ? ' (düşük olması iyi)' : ''}`,
    );
  }
  return out;
}
