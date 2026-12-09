import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Card, Dot, ListLink, Muted, Row, Screen, Title, formatDuration } from '../../components/ui';
import { useQuery } from '../../db/db';
import { moodSplit, myTalkByDay, speechStats, studyCardCounts } from '../../db/queries';
import { translatedPhraseCount } from '../../db/queries-people';
import { afatTotal } from '../../db/queries-afat';
import { energyByDay, voiceMoodSplit } from '../../db/store-voicemood';
import { EMOTIONS, EMOTION_LABEL, Emotion } from '../../services/voicemood-core';
import { colors, fonts } from '../../theme';

const MOODS: Record<string, { label: string; color: string }> = {
  sakin: { label: 'Sakin', color: colors.sky },
  neşeli: { label: 'Neşeli', color: colors.accent },
  gergin: { label: 'Gergin', color: colors.coral },
  yorgun: { label: 'Yorgun', color: colors.text3 },
  nötr: { label: 'Nötr', color: colors.lineStrong },
};
const mood = (m: string) => MOODS[m] ?? { label: m, color: colors.lineStrong };
const VOICE_COLOR: Record<Emotion, string> = { happy: colors.accent, neutral: colors.sky, sad: colors.lilac, angry: colors.coral };

export default function Insights() {
  const days = useQuery(() => myTalkByDay());
  const moods = useQuery(() => moodSplit());
  const speech = useQuery(() => speechStats());
  const translated = useQuery(() => translatedPhraseCount());
  const cards = useQuery(studyCardCounts);
  const afat = useQuery(() => afatTotal());
  const voice = useQuery(() => voiceMoodSplit());
  const energy = useQuery(() => energyByDay());

  const max = Math.max(...days.map((d) => d.minutes));
  const totalMin = days.reduce((a, d) => a + d.minutes, 0);
  const moodTotal = moods.reduce((a, m) => a + m.n, 0);
  const topFiller = speech.fillers[0]?.[0];

  return (
    <Screen bottom={false}>
      <View style={{ marginTop: 8 }}>
        <Muted style={{ fontSize: 14 }}>Son 7 gün</Muted>
        <Title>İçgörüler</Title>
      </View>

      <Card style={{ borderRadius: 22 }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={s.cardTitle}>Konuşma süren</Text>
          <Muted>{totalMin ? `toplam ${formatDuration(totalMin * 60_000)}` : 'henüz kayıt yok'}</Muted>
        </Row>
        <View style={s.chart} accessible accessibilityLabel={`Günlük konuşma süren: ${days.map((d) => `${d.label} ${d.minutes} dakika`).join(', ')}`}>
          {days.map((d, i) => (
            <View key={i} style={s.col}>
              <View style={{ width: '100%', height: max ? Math.max(4, (d.minutes / max) * 90) : 4, borderRadius: 8, backgroundColor: max && d.minutes === max ? colors.accent : '#2E3340' }} />
              <Muted style={{ fontSize: 11 }}>{d.label}</Muted>
            </View>
          ))}
        </View>
      </Card>

      <Card style={{ borderRadius: 22 }}>
        <Text style={s.cardTitle}>Duygu dağılımı</Text>
        {moodTotal ? (
          <>
            <View style={s.stack}>
              {moods.map((m) => <View key={m.mood} style={{ flex: m.n, backgroundColor: mood(m.mood).color }} />)}
            </View>
            <View style={s.legend}>
              {moods.map((m) => (
                <Row key={m.mood} gap={6} style={s.legendItem}>
                  <Dot color={mood(m.mood).color} />
                  <Text style={s.legendText}>{mood(m.mood).label} %{Math.round((100 * m.n) / moodTotal)}</Text>
                </Row>
              ))}
            </View>
          </>
        ) : (
          <Muted style={{ lineHeight: 19 }}>Konuşmaların özetlendikçe her birinin baskın duygusu burada toplanır.</Muted>
        )}
      </Card>

      {voice || energy.some((d) => d.energy !== null) ? (
        <Card style={{ borderRadius: 22 }}>
          <Text style={s.cardTitle}>Ses tonun</Text>
          <View style={s.chart} accessible accessibilityLabel={`Günlük ses enerjin: ${energy.map((d) => `${d.label} ${d.energy === null ? 'veri yok' : `yüzde ${Math.round(100 * d.energy)}`}`).join(', ')}`}>
            {energy.map((d, i) => (
              <View key={i} style={s.col}>
                {d.energy !== null ? <Muted style={{ fontSize: 11 }}>%{Math.round(100 * d.energy)}</Muted> : null}
                <View style={{ width: '100%', height: d.energy === null ? 4 : Math.max(4, d.energy * 70), borderRadius: 8, backgroundColor: d.energy === null ? colors.raised : colors.mint }} />
                <Muted style={{ fontSize: 11 }}>{d.label}</Muted>
              </View>
            ))}
          </View>
          <Muted style={{ fontSize: 12 }}>Günlük enerji</Muted>
          {voice ? (
            <>
              <View style={s.stack}>
                {EMOTIONS.map((e) => (voice.emotions[e] > 0 ? <View key={e} style={{ flex: voice.emotions[e], backgroundColor: VOICE_COLOR[e] }} /> : null))}
              </View>
              <View style={s.legend}>
                {EMOTIONS.map((e) => (
                  <Row key={e} gap={6} style={s.legendItem}>
                    <Dot color={VOICE_COLOR[e]} />
                    <Text style={s.legendText}>{EMOTION_LABEL[e]} %{Math.round(100 * voice.emotions[e])}</Text>
                  </Row>
                ))}
              </View>
            </>
          ) : null}
          <Muted style={{ lineHeight: 19 }}>Sesinin tonundan, konuşma başına en fazla 60 sn örnekle ölçülür.</Muted>
        </Card>
      ) : null}

      <ListLink title="Günlük rapor" subtitle="Akşam bugünü değerlendir, yarın için görev al" onPress={() => router.push('/report')} />
      <ListLink
        title="Konuşma tarzın"
        subtitle={speech.words ? `${speech.wordsPerMinute} kelime/dk${topFiller ? ` · en sık dolgu "${topFiller}"` : ''}` : 'Hız, dolgu kelimeleri ve duraklamalar'}
        onPress={() => router.push('/speech')}
      />
      <ListLink
        title="Kendi cümlelerinle İngilizce"
        subtitle={translated ? `${translated} ifade İngilizcesiyle hazır` : 'En çok kurduğun cümleler ve İngilizceleri'}
        onPress={() => router.push('/phrases')}
      />
      <ListLink
        title="Cümle kartları"
        subtitle={cards.total ? `${cards.total - cards.learned} kart kaldı · sağa öğrendim, sola tekrar` : 'Cümlelerini kaydırarak öğren'}
        onPress={() => router.push('/cards')}
      />
      <ListLink
        title="Diksiyon koçu"
        subtitle="Günlük konuşmandan telaffuz ve tonlama puanı"
        onPress={() => router.push('/diction')}
      />
      <ListLink
        title="Dilin âfetleri"
        subtitle={afat ? `Bu hafta ${afat} tespit · İmam Gazâlî ölçüsüyle` : 'İmam Gazâlî’nin 20 âfetine göre muhasebe'}
        onPress={() => router.push('/afat')}
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  cardTitle: { color: colors.text2, fontFamily: fonts.semi, fontSize: 14 },
  chart: { height: 110, flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  col: { flex: 1, alignItems: 'center', gap: 6 },
  stack: { flexDirection: 'row', height: 14, gap: 2, borderRadius: 7, overflow: 'hidden' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 },
  legendItem: { width: '50%' },
  legendText: { color: colors.text, fontFamily: fonts.body, fontSize: 13 },
});
