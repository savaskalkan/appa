// Records the user reading a paragraph through the pendant and turns it into the "me" voiceprint.
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Back, Body, Button, Card, Muted, Screen, Tag, Title } from '../components/ui';
import { useQuery } from '../db/db';
import { hasVoiceprint } from '../db/store-voice';
import { captureAudio, useRuntime } from '../services/runtime';
import { secret } from '../services/settings';
import { enrollMe } from '../services/voiceid';
import { colors, fonts } from '../theme';

const RECORD_MS = 25_000;
const PARAGRAPH =
  'Bugün hava güzel, işe yürüyerek gittim. Yolda kahve aldım ve bir arkadaşımla kısa bir sohbet ettim. ' +
  'Öğlen ekiple birlikte yemek yedik, akşam da biraz kitap okumayı düşünüyorum. ' +
  'Hafta sonu ailemi ziyaret edeceğim, belki birlikte denize gideriz. ' +
  'Sesimi tanıdıktan sonra konuşmalarım daha düzenli olacak.';
const WORDS = PARAGRAPH.split(' ');

type Phase = 'idle' | 'recording' | 'saving' | 'done' | 'error';

export default function VoiceProfile() {
  const rt = useRuntime();
  const data = useQuery(() => ({ key: !!secret('pyannote'), enrolled: hasVoiceprint('me') }));
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const connected = rt.status === 'connected';

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
  }, []);
  useEffect(() => {
    if (phase !== 'done') return;
    const t = setTimeout(() => router.back(), 1500);
    return () => clearTimeout(t);
  }, [phase]);

  const record = async () => {
    setError(null);
    setElapsed(0);
    setPhase('recording');
    const startedAt = Date.now();
    timer.current = setInterval(() => setElapsed(Math.min(RECORD_MS, Date.now() - startedAt)), 250);
    try {
      const ogg = await captureAudio(RECORD_MS);
      if (timer.current) clearInterval(timer.current);
      setPhase('saving');
      await enrollMe(ogg);
      setPhase('done');
    } catch (e) {
      if (timer.current) clearInterval(timer.current);
      setError(e instanceof Error ? e.message : String(e));
      setPhase('error');
    }
  };

  const busy = phase === 'recording' || phase === 'saving';
  const fraction = elapsed / RECORD_MS;
  const readWords = phase === 'recording' ? Math.round(fraction * WORDS.length) : WORDS.length;
  const bars = Array.from({ length: 40 }, (_, i) => rt.levels[rt.levels.length - 40 + i] ?? 0);
  const clock = (ms: number) => `0:${String(Math.round(ms / 1000)).padStart(2, '0')}`;

  return (
    <Screen>
      <Back label="Ayarlar" />
      <View>
        <Title style={{ lineHeight: 37 }}>Sesini tanıyayım</Title>
        <Body style={{ color: colors.text2, marginTop: 12 }}>
          Kolye 25 saniye dinlerken aşağıdaki metni normal sesinle, yanında kimse konuşmuyorken oku. Böylece senin cümlelerini
          diğerlerinden kendiliğinden ayırırım.
        </Body>
      </View>
      {data.enrolled ? <Tag text="Ses izin kayıtlı" tone="good" /> : null}

      {!data.key ? (
        <Card>
          <Body style={{ fontFamily: fonts.semi }}>pyannoteAI anahtarı gerekli</Body>
          <Muted style={{ lineHeight: 20 }}>Konuşmacı tanıma kendi pyannoteAI anahtarınla çalışır. Anahtarı ekleyince buraya dön.</Muted>
          <Button label="Anahtarı ekle" kind="secondary" onPress={() => router.push('/settings/models')} />
        </Card>
      ) : null}

      <View style={s.quote}>
        <Text style={s.quoteText}>
          {WORDS.slice(0, readWords).join(' ')}
          <Text style={{ color: colors.text3 }}>{readWords < WORDS.length ? ' ' + WORDS.slice(readWords).join(' ') : ''}</Text>
        </Text>
      </View>

      <View style={s.wave} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {bars.map((l, i) => (
          <View key={i} style={{ width: 4, borderRadius: 2, height: Math.max(8, Math.min(64, l * 0.6)), backgroundColor: phase === 'recording' && l ? colors.accent : colors.lineStrong }} />
        ))}
      </View>
      <Text style={s.clock}>{clock(elapsed)} / {clock(RECORD_MS)}</Text>

      {!connected && !busy ? <Muted style={s.center}>Kolye bağlı değil. Kaydetmek için kolyeyi bağla.</Muted> : null}
      {phase === 'saving' ? <Muted style={s.center}>Ses izin çıkarılıyor, bu bir dakika kadar sürebilir.</Muted> : null}
      {phase === 'done' ? <Body style={[s.center, { color: colors.mint, fontFamily: fonts.semi }]}>Sesin tanındı</Body> : null}
      {error ? <Body style={[s.center, { color: colors.coral }]}>{error}</Body> : null}

      <View style={s.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={busy ? 'Kaydediliyor' : data.enrolled ? 'Yeniden kaydet' : 'Kaydı başlat'}
          accessibilityState={{ disabled: busy || !connected || !data.key }}
          disabled={busy || !connected || !data.key || phase === 'done'}
          onPress={record}
          style={({ pressed }) => [s.record, (pressed || !connected || !data.key) && !busy && { opacity: 0.55 }]}
        >
          <View style={busy ? s.stop : s.dot} />
        </Pressable>
        <Muted>{busy ? (phase === 'recording' ? 'Okumaya devam et' : 'İşleniyor') : data.enrolled ? 'Yeniden kaydet' : 'Kaydı başlat'}</Muted>
        <Button label="Şimdilik atla" kind="ghost" onPress={() => router.back()} disabled={phase === 'saving'} />
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  quote: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 20, padding: 20 },
  quoteText: { color: colors.text, fontFamily: fonts.body, fontSize: 18, lineHeight: 28 },
  wave: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  clock: { textAlign: 'center', color: colors.text2, fontFamily: fonts.body, fontSize: 14, fontVariant: ['tabular-nums'] },
  center: { textAlign: 'center' },
  actions: { alignItems: 'center', gap: 10, marginTop: 8 },
  record: { width: 84, height: 84, borderRadius: 42, borderWidth: 6, borderColor: colors.lineStrong, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  stop: { width: 24, height: 24, borderRadius: 6, backgroundColor: colors.onAccent },
  dot: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.onAccent },
});
