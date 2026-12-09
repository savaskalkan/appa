import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Directory, File, Paths } from 'expo-file-system';
import { Back, Body, Button, Card, Empty, Label, Muted, Row, Screen, Stat, Title } from '../components/ui';
import { ScoreChart } from '../components/score-chart';
import { getKv, useQuery } from '../db/db';
import { dayStart } from '../db/queries';
import { lastReport, reportScores } from '../db/reports';
import { Session, lastSession, saveSession, weakWords } from '../db/diction';
import { assessPronunciation, coachIntonation, exerciseText } from '../services/diction';
import { DRILLS } from '../services/diction-core';
import { captureSeconds, startCapture, stopCapture, useRuntime } from '../services/runtime';
import { secret } from '../services/settings';
import { colors, fonts } from '../theme';

type Phase = 'idle' | 'recording' | 'analyzing';

const wordColor = (accuracy: number, error: string) =>
  error === 'Omission' || accuracy < 70 ? colors.coral : accuracy < 85 ? '#FFC27A' : colors.text;

function Result({ s, keyChanged }: { s: Session; keyChanged: boolean }) {
  if (keyChanged && s.error) {
    return (
      <Card>
        <Label>ANAHTAR GÜNCELLENDİ</Label>
        <Muted style={{ lineHeight: 19 }}>Son denemenin hatası eski anahtardandı. Yeni anahtarla bir kez oku.</Muted>
      </Card>
    );
  }
  if (s.error && s.overall === null && s.intonation === null) {
    return (
      <Card>
        <Label>SONUÇ ALINAMADI</Label>
        <Muted style={{ lineHeight: 19 }}>{s.error}</Muted>
      </Card>
    );
  }
  return (
    <Card style={{ borderRadius: 24 }}>
      <Label>SON ALIŞTIRMA</Label>
      {s.overall !== null ? (
        <>
          <Row style={{ alignItems: 'baseline' }}>
            <Text style={st.big}>{Math.round(s.overall)}</Text>
            <Muted style={{ fontSize: 14 }}>telaffuz /100</Muted>
          </Row>
          <Row>
            <Stat value={String(Math.round(s.accuracy ?? 0))} label="doğruluk" />
            <Stat value={String(Math.round(s.fluency ?? 0))} label="akıcılık" />
            <Stat value={String(Math.round(s.completeness ?? 0))} label="tamlık" />
          </Row>
          <Text style={st.words}>
            {s.words.map((w, i) => (
              <Text key={i} style={{ color: wordColor(w.accuracy, w.error), textDecorationLine: w.error === 'Omission' ? 'line-through' : 'none' }}>
                {w.word}{' '}
              </Text>
            ))}
          </Text>
          <Muted style={{ fontSize: 12 }}>Turuncu: biraz belirsiz, kırmızı: net değil ya da atlandı.</Muted>
        </>
      ) : null}
      {s.intonation !== null ? (
        <>
          <Row>
            <Stat value={`${s.intonation}/10`} label="tonlama" color={colors.accent} />
            <Stat value={`${s.stress}/10`} label="vurgu" />
            <Stat value={`${s.pace}/10`} label="tempo" />
          </Row>
          {s.summary ? <Body>{s.summary}</Body> : null}
          {s.tips.map((t, i) => (
            <Row key={i} style={{ alignItems: 'flex-start' }}>
              <Text style={st.tipN}>{i + 1}</Text>
              <Body style={{ flex: 1 }}>{t}</Body>
            </Row>
          ))}
        </>
      ) : null}
      {s.error ? <Muted style={{ lineHeight: 18 }}>Bir kısmı alınamadı: {s.error}</Muted> : null}
    </Card>
  );
}

export default function Diction() {
  const rt = useRuntime();
  const hasKey = useQuery(() => !!secret('azure'));
  const last = useQuery(lastSession);
  const keyAt = useQuery(() => Number(getKv('secret.azure.at') ?? 0));
  const daily = useQuery(lastReport);
  const dictionArea = daily?.areas.find((a) => a.key === 'diction');
  const trend = useQuery(() => reportScores(10, dayStart()));
  const weak = useQuery(() => weakWords());
  const [text, setText] = useState(DRILLS[0]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [seconds, setSeconds] = useState(0);
  const connected = rt.status === 'connected';

  useEffect(() => {
    exerciseText(weakWords().map((w) => w.word)).then(setText);
  }, []);

  useEffect(() => {
    if (phase !== 'recording') return;
    const t = setInterval(() => setSeconds(captureSeconds()), 250);
    return () => clearInterval(t);
  }, [phase]);

  const start = () => {
    if (startCapture()) {
      setSeconds(0);
      setPhase('recording');
    }
  };

  const stop = async () => {
    const ogg = stopCapture();
    if (!ogg) return setPhase('idle');
    setPhase('analyzing');
    const dir = new Directory(Paths.document, 'diction');
    dir.create({ intermediates: true, idempotent: true });
    const file = new File(dir, `${Date.now()}.ogg`);
    file.create();
    await file.write(ogg);
    const [p, c] = await Promise.allSettled([assessPronunciation(ogg, text), coachIntonation(ogg, text)]);
    const errors = [p, c].filter((r): r is PromiseRejectedResult => r.status === 'rejected').map((r) => String(r.reason?.message ?? r.reason));
    saveSession(text, file.uri, p.status === 'fulfilled' ? p.value : null, c.status === 'fulfilled' ? c.value : null, errors.join(' · ') || null);
    setPhase('idle');
  };

  const nextText = () => setText(DRILLS[(DRILLS.indexOf(text) + 1 + DRILLS.length) % DRILLS.length]);

  return (
    <Screen>
      <Back label="Geri" />
      <View>
        <Title style={{ fontSize: 32 }}>Diksiyon koçu</Title>
        <Muted style={{ fontSize: 14, marginTop: 6, lineHeight: 20 }}>
          Puanın gün içindeki kendi konuşmandan çıkar: Azure telaffuzunu, gpt-audio tonlamanı ölçer, akşam raporu ne yapman gerektiğini söyler.
        </Muted>
      </View>

      {!hasKey ? (
        <Card tone="raised">
          <Body>Azure anahtarı gerekiyor.</Body>
          <Muted style={{ lineHeight: 19 }}>Ayarlar &gt; Diksiyon bölümüne Azure kaynağının anahtarını ekle.</Muted>
          <Button label="Ayarlar'ı aç" kind="secondary" onPress={() => router.push('/settings/models')} />
        </Card>
      ) : null}

      <Card style={{ borderRadius: 24, gap: 12 }}>
        <Label>GÜNLÜK KONUŞMANA GÖRE{daily ? ` · ${new Date(daily.day).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}` : ''}</Label>
        {daily && dictionArea ? (
          <>
            <Row style={{ alignItems: 'baseline' }}>
              <Text style={st.big}>{dictionArea.score || '-'}</Text>
              <Muted style={{ fontSize: 14 }}>/10</Muted>
            </Row>
            {daily.diction?.clips ? (
              <Row>
                <Stat value={String(daily.diction.accuracy ?? '-')} label="doğruluk" color={colors.accent} />
                <Stat value={String(daily.diction.fluency ?? '-')} label="akıcılık" />
                <Stat value={daily.diction.intonation ? `${daily.diction.intonation}/10` : '-'} label="tonlama" />
              </Row>
            ) : null}
            <Body style={{ lineHeight: 22 }}>{dictionArea.verdict}</Body>
            {dictionArea.advice.map((t, i) => (
              <Row key={i} style={{ alignItems: 'flex-start' }}>
                <Text style={st.tipN}>{i + 1}</Text>
                <Body style={{ flex: 1 }}>{t}</Body>
              </Row>
            ))}
          </>
        ) : (
          <Muted style={{ lineHeight: 19 }}>Akşam günlük raporu oluşturunca diksiyon puanın o günkü konuşmalarından hesaplanır ve burada görünür.</Muted>
        )}
        <Button label="Günlük rapor" kind="secondary" onPress={() => router.push('/report')} />
      </Card>

      <Card>
        <Label>İLERLEME · SON 10 GÜN</Label>
        <ScoreChart
          days={trend.map((d) => ({ day: d.day, values: [d.diction, d.accuracy] }))}
          series={[
            { label: 'Diksiyon puanı', color: colors.accent, max: 10 },
            { label: 'Azure doğruluk', color: colors.sky, max: 100 },
          ]}
        />
      </Card>

      <Card>
        <Label>ZORLANDIĞIN KELİMELER</Label>
        {weak.length ? (
          <Row style={{ flexWrap: 'wrap' }} gap={6}>
            {weak.map((w) => (
              <View key={w.word} style={st.chip}>
                <Text style={st.chipText}>{w.word}</Text>
                <Text style={st.chipN}>{w.n}</Text>
              </View>
            ))}
          </Row>
        ) : (
          <Muted style={{ lineHeight: 19 }}>Azure'un senin sesinde en az iki kez ve geçtiği yerlerin yarısında düşük puan verdiği kelimeler. Akşam raporlarıyla birikir, alıştırma metnine eklenir.</Muted>
        )}
      </Card>
      <View style={{ gap: 4, marginTop: 8 }}>
        <Label>ALIŞTIRMA</Label>
        <Muted style={{ lineHeight: 19 }}>İstersen metni kolyeye sesli oku; zorlandığın kelimeleri çalıştırır. Bu puan günlük skora katılmaz.</Muted>
      </View>

      <View style={st.sheet}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={st.sheetLabel}>BUGÜNÜN METNİ</Text>
          <Pressable accessibilityRole="button" onPress={nextText} disabled={phase !== 'idle'} hitSlop={8}>
            <Text style={st.sheetLink}>Başka metin</Text>
          </Pressable>
        </Row>
        <Text style={st.reading}>{text}</Text>
      </View>

      {phase === 'analyzing' ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
          <ActivityIndicator color={colors.accent} />
          <Muted>Telaffuz ve tonlama değerlendiriliyor</Muted>
        </Card>
      ) : (
        <View style={{ alignItems: 'center', gap: 10 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={phase === 'recording' ? 'Kaydı bitir' : 'Okumaya başla'}
            disabled={!connected || !hasKey}
            onPress={phase === 'recording' ? stop : start}
            style={[st.rec, (!connected || !hasKey) && { opacity: 0.4 }]}
          >
            {phase === 'recording' ? <View style={st.stopIcon} /> : <View style={st.recDot} />}
          </Pressable>
          <Muted>
            {!connected ? 'Kolye bağlı değil' : phase === 'recording' ? `${seconds.toFixed(0)} / 30 sn · bitince dokun` : 'Dokun ve oku'}
          </Muted>
        </View>
      )}

      {last ? <Result s={last} keyChanged={keyAt > last.at} /> : <Empty title="Henüz alıştırma yok" body="İlk okumandan sonra puanların ve önerilerin burada görünür." />}

    </Screen>
  );
}

const st = StyleSheet.create({
  big: { color: colors.text, fontFamily: fonts.display, fontSize: 44, letterSpacing: -0.8 },
  words: { color: colors.text, fontFamily: fonts.medium, fontSize: 17, lineHeight: 26 },
  tipN: { width: 22, color: colors.accent, fontFamily: fonts.bold, fontSize: 15, lineHeight: 22 },
  sheet: { backgroundColor: colors.raised, borderColor: colors.lineStrong, borderWidth: 1, borderRadius: 24, padding: 20, gap: 12 },
  sheetLabel: { color: colors.text3, fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.8 },
  sheetLink: { color: colors.accent, fontFamily: fonts.semi, fontSize: 13 },
  reading: { color: colors.textSoft, fontFamily: fonts.displaySemi, fontSize: 22, lineHeight: 30 },
  rec: { width: 84, height: 84, borderRadius: 42, borderWidth: 6, borderColor: colors.lineStrong, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  recDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.onAccent },
  stopIcon: { width: 24, height: 24, borderRadius: 6, backgroundColor: colors.onAccent },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.raised },
  chipText: { color: colors.text, fontFamily: fonts.medium, fontSize: 13 },
  chipN: { color: colors.coral, fontFamily: fonts.bold, fontSize: 12 },
});
