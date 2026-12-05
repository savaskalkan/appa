// Pure parts of the diction coach: parsing Azure's pronunciation result and the gpt-audio coach reply,
// and the built-in reading texts. No Expo imports, so tests run under Node.

export type WordScore = { word: string; accuracy: number; error: string };
export type Pronunciation = { accuracy: number; fluency: number; completeness: number; overall: number; words: WordScore[]; recognized: string };
export type Coach = {
  intonation: number; stress: number; pace: number; summary: string; tips: string[]; unclear: string[];
  // Only from everyday speech (COACH_FREE_SYSTEM): how the voice sounded.
  emotion?: string; tension?: number; warmth?: number; energy?: number;
};

type AzureWord = { Word: string; AccuracyScore?: number; ErrorType?: string; PronunciationAssessment?: { AccuracyScore?: number; ErrorType?: string } };
type AzureBest = {
  Display?: string;
  AccuracyScore?: number; FluencyScore?: number; CompletenessScore?: number; PronScore?: number;
  PronunciationAssessment?: { AccuracyScore?: number; FluencyScore?: number; CompletenessScore?: number; PronScore?: number };
  Words?: AzureWord[];
};

// Azure returns scores either flat on NBest[0] (REST, format=detailed) or nested under PronunciationAssessment.
export function parsePronunciation(res: { RecognitionStatus?: string; NBest?: AzureBest[] }): Pronunciation {
  if (res.RecognitionStatus && res.RecognitionStatus !== 'Success') throw new Error(`Azure sesi tanıyamadı (${res.RecognitionStatus}).`);
  const best = res.NBest?.[0];
  if (!best) throw new Error('Azure sonuç döndürmedi.');
  const pa = best.PronunciationAssessment ?? best;
  return {
    accuracy: pa.AccuracyScore ?? 0,
    fluency: pa.FluencyScore ?? 0,
    completeness: pa.CompletenessScore ?? 0,
    overall: pa.PronScore ?? 0,
    recognized: best.Display ?? '',
    words: (best.Words ?? []).map((w) => ({
      word: w.Word,
      accuracy: w.PronunciationAssessment?.AccuracyScore ?? w.AccuracyScore ?? 0,
      error: w.PronunciationAssessment?.ErrorType ?? w.ErrorType ?? 'None',
    })),
  };
}

const clamp = (n: unknown) => Math.max(1, Math.min(10, Math.round(Number(n) || 0)));

export function parseCoach(text: string): Coach {
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  const r = JSON.parse(json) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);
  return {
    intonation: clamp(r.tonlama),
    stress: clamp(r.vurgu),
    pace: clamp(r.tempo),
    summary: String(r.ozet ?? ''),
    tips: list(r.oneriler).slice(0, 3),
    unclear: list(r.belirsizKelimeler),
    ...(r.duygu !== undefined
      ? { emotion: String(r.duygu), tension: clamp(r.gerginlik), warmth: clamp(r.sicaklik), energy: clamp(r.enerji) }
      : {}),
  };
}

export const COACH_SYSTEM =
  'Sen Türkçe diksiyon koçusun. Kullanıcı verilen metni sesli okuyor. Sesi dinleyip tonlama, vurgu, tempo ve telaffuzu değerlendir. ' +
  'Sadece şu JSON\'u döndür, başka hiçbir şey yazma: ' +
  '{"tonlama": 1-10, "vurgu": 1-10, "tempo": 1-10, "ozet": "tek cümle", "oneriler": ["somut öneri", "..."], "belirsizKelimeler": ["kelime", "..."]}. ' +
  'Öneriler en fazla 3, kısa ve uygulanabilir olsun. Emin olmadığın kelimeyi yazma.';

export const COACH_FREE_SYSTEM =
  'Sen Türkçe diksiyon ve ses koçusun. Ses, kullanıcının gün içindeki gerçek bir konuşmasından kısa bir kesit (okuma değil). ' +
  'Sadece kullanıcının sesini dinle; tonlama, vurgu, tempo, telaffuz ve sesindeki duyguyu günlük konuşma ölçüsünde değerlendir. ' +
  'Sadece şu JSON\'u döndür, başka hiçbir şey yazma: ' +
  '{"tonlama": 1-10, "vurgu": 1-10, "tempo": 1-10, "duygu": "tek kelime", "gerginlik": 1-10, "sicaklik": 1-10, "enerji": 1-10, ' +
  '"ozet": "sesin ve konuşmanın nasıl olduğu, iki somut cümle", "oneriler": ["somut öneri", "..."], "belirsizKelimeler": ["yutulan ya da net çıkmayan kelime", "..."]}. ' +
  'Öneriler en fazla 3, kısa ve uygulanabilir olsun. Emin olmadığın kelimeyi yazma.';

// Azure word score below this counts as a poorly pronounced word.
export const LOW_WORD_SCORE = 70;
const FUNCTION_WORDS = new Set([
  'ama', 'için', 'gibi', 'daha', 'kadar', 'sonra', 'şimdi', 'zaten', 'bunu', 'şunu', 'onun', 'bunlar', 'şöyle', 'böyle', 'öyle',
  'yani', 'işte', 'hani', 'falan', 'filan', 'tamam', 'evet', 'hayır', 'kanka', 'oğlum', 'aynen', 'vallahi', 'değil', 'bende', 'sende',
]);

// A word worth practising: a real content word, not a short function word that gets swallowed in fast speech.
export function isContentWord(word: string): boolean {
  const w = word.toLocaleLowerCase('tr-TR').replace(/[^\p{L}]/gu, '');
  return w.length >= 4 && !FUNCTION_WORDS.has(w);
}

// Classic Turkish diction drills, used when there are no weak words yet or no Claude key.
export const DRILLS = [
  'Şu köşe yaz köşesi, şu köşe kış köşesi, ortada su şişesi.',
  'Bir berber bir berbere bre berber gel beraber bir berber dükkânı açalım demiş.',
  'Kartal kalkar dal sarkar, dal sarkar kartal kalkar.',
  'Dal sarkar kartal kalkar, kartal kalkar dal sarkar. Çekoslovakyalılaştıramadıklarımızdan mısınız?',
  'Al şu takatukaları takatukacıya takatukacılık yapmasın, Şaban şaşı Şaban şaşı şeyini şaşırdı.',
  'Bu yoğurdu sarımsaklasak da mı saklasak, sarımsaklamasak da mı saklasak?',
  'Kırk küp, kırkının da kulpu kırık küp. Kırk kişi kırk kırık kulplu küpü kırdı.',
];

export function drillForDay(day: Date): string {
  const n = Math.floor(day.getTime() / 86_400_000);
  return DRILLS[n % DRILLS.length];
}

// Words the speech recognizer kept hearing unclearly; Deepgram confidence < 0.6 in otherwise clear lines.
export function unclearWords(words: { word: string; confidence?: number }[], lineConfidence: number): string[] {
  if (lineConfidence < 0.75) return []; // the whole line was noisy; it says nothing about diction
  return words
    .filter((w) => (w.confidence ?? 1) < 0.6)
    .map((w) => w.word.toLocaleLowerCase('tr-TR').replace(/[^\p{L}]/gu, ''))
    .filter((w) => w.length >= 3);
}
