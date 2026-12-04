import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Back, Body, Card, Empty, Label, Muted, Row, ListLink, Screen, Title } from '../components/ui';
import { useQuery } from '../db/db';
import { speechStats } from '../db/queries';
import { colors, fonts } from '../theme';

// Range bar spans 60-220 words per minute; 110-160 is the comfortable band.
const MIN = 60;
const MAX = 220;
const pos = (wpm: number) => `${(100 * (Math.min(MAX, Math.max(MIN, wpm)) - MIN)) / (MAX - MIN)}%` as const;
const FILLER_COLORS = [colors.accent, '#C9D97A', '#8E9B63', '#5E6648', '#4A5040'];
const sec = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });

export default function Speech() {
  const st = useQuery(() => speechStats());
  const fillers = st.fillers.slice(0, 5);
  const top = fillers[0]?.[1] ?? 0;
  const wpm = st.wordsPerMinute;
  const pace = wpm < 110 ? 'yavaş tarafta' : wpm > 160 ? 'hızlı tarafta' : 'rahat aralıkta';

  return (
    <Screen>
      <Back label="İçgörüler" />
      <View>
        <Title style={{ fontSize: 32 }}>Konuşma tarzın</Title>
        <Muted style={{ fontSize: 14, marginTop: 6 }}>Son 7 günde senin konuşmaların</Muted>
      </View>
      <ListLink title="Günlük rapor" subtitle="Akşam bugünü değerlendir, yarın için görev al" onPress={() => router.push('/report')} />

      {!st.words ? (
        <Empty
          title="Henüz veri yok"
          body="Kendi sesin yazıya çevrildikçe konuşma hızın, dolgu kelimelerin ve duraklamaların burada görünür. Bir konuşmada hangi sesin sen olduğunu işaretlemek sonucu düzeltir."
        />
      ) : (
        <>
          <Row style={{ alignItems: 'stretch' }}>
            <Card style={s.half}>
              <Text style={s.small}>Hız</Text>
              <View>
                <Text style={s.big}>{wpm}</Text>
                <Muted style={{ fontSize: 12 }}>kelime / dakika</Muted>
              </View>
              <View style={s.range} accessible accessibilityLabel={`Dakikada ${wpm} kelime, ${pace}. Rahat aralık 110 ile 160 arası.`}>
                <View style={[s.band, { left: pos(110), width: `${(100 * 50) / (MAX - MIN)}%` }]} />
                <View style={[s.marker, { left: pos(wpm) }]} />
              </View>
              <Muted style={{ fontSize: 11 }}>{pace}</Muted>
            </Card>
            <Card style={s.half}>
              <Text style={s.small}>Netlik</Text>
              <View>
                <Text style={s.big}>
                  {st.clarity ?? '-'}
                  {st.clarity !== null ? <Text style={{ fontSize: 16, color: colors.text3 }}>/100</Text> : null}
                </Text>
                <Muted style={{ fontSize: 12 }}>{st.words.toLocaleString('tr-TR')} kelimeden</Muted>
              </View>
              <Muted style={{ fontSize: 11, lineHeight: 15 }}>Sözlerin ne kadar net anlaşıldı. Gürültüde düşer.</Muted>
            </Card>
          </Row>

          <Card>
            <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text style={s.small}>Dolgu kelimeleri</Text>
              <Muted>bu hafta</Muted>
            </Row>
            {fillers.length ? (
              fillers.map(([word, n], i) => (
                <View key={word} style={s.filler} accessible accessibilityLabel={`${word}, ${n} kez`}>
                  <Text style={s.word}>"{word}"</Text>
                  <View style={s.track}>
                    <View style={[s.fill, { width: `${(100 * n) / top}%`, backgroundColor: FILLER_COLORS[i] }]} />
                  </View>
                  <Text style={s.count}>{n}</Text>
                </View>
              ))
            ) : (
              <Muted>Bu hafta dolgu kelimesi duyulmadı.</Muted>
            )}
          </Card>

          <Card style={{ gap: 6 }}>
            <Text style={s.small}>Duraklamalar</Text>
            <Body>Her söz aldığında kelimeler arasında toplam ortalama {sec(st.avgPauseSec)} sn duruyorsun.</Body>
          </Card>

          <Card tone="raised" style={{ gap: 8 }}>
            <Label style={{ color: colors.accent }}>BU HAFTANIN DENEMESİ</Label>
            <Body>
              {fillers.length
                ? `"${fillers[0][0]}" demek yerine bir nefes dur. Bu hafta ${fillers[0][1]} kez söyledin; haftaya buradan karşılaştır.`
                : 'Dolgu kelimesi neredeyse hiç kullanmıyorsun. Bu hafta cümle sonlarında kısa bir duraklamayı dene.'}
            </Body>
          </Card>
        </>
      )}
      <ListLink title="Diksiyon koçu" subtitle="Okuma alıştırması ile telaffuz ve tonlama puanı" onPress={() => router.push('/diction')} />
    </Screen>
  );
}

const s = StyleSheet.create({
  half: { flex: 1, gap: 8, justifyContent: 'space-between' },
  small: { color: colors.text2, fontFamily: fonts.semi, fontSize: 13 },
  big: { color: colors.text, fontFamily: fonts.display, fontSize: 30 },
  range: { height: 6, borderRadius: 3, backgroundColor: colors.lineStrong, marginTop: 4 },
  band: { position: 'absolute', height: 6, backgroundColor: '#3A4A2A' },
  marker: { position: 'absolute', top: -3, width: 4, height: 12, marginLeft: -2, borderRadius: 2, backgroundColor: colors.accent },
  filler: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  word: { width: 64, color: colors.text, fontFamily: fonts.semi, fontSize: 15 },
  track: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.raised, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  count: { width: 36, textAlign: 'right', color: colors.text2, fontFamily: fonts.body, fontSize: 13, fontVariant: ['tabular-nums'] },
});
