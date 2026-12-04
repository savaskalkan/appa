import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Back, Body, Button, Card, Dot, Muted, Row, Screen, Stat, formatDuration } from '../components/ui';
import { useQuery } from '../db/db';
import { dayLines, dayStart } from '../db/queries';
import { flushRecording, useRuntime } from '../services/runtime';
import { pref } from '../services/settings';
import { colors, fonts } from '../theme';

export default function Live() {
  const rt = useRuntime();
  const recent = useQuery(() => dayLines(dayStart())).slice(-6);
  const connected = rt.status === 'connected';
  const bars = Array.from({ length: 56 }, (_, i) => rt.levels[rt.levels.length - 56 + i] ?? 0);

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Back label="Bugün" />
        <Row gap={8}>
          <Dot color={connected ? colors.accent : colors.text3} />
          <Text style={s.live}>{connected ? `CANLI · ${formatDuration(rt.sessionSeconds * 1000)}` : 'BAĞLI DEĞİL'}</Text>
        </Row>
      </Row>

      <View style={s.wave} accessibilityLabel="Ses seviyesi">
        {bars.map((l, i) => (
          <View key={i} style={{ width: 3, borderRadius: 2, height: Math.max(6, Math.min(96, l * 0.9)), backgroundColor: l ? colors.accent : colors.lineStrong }} />
        ))}
      </View>

      <Row>
        <Stat value={formatDuration(rt.sessionSeconds * 1000)} label="bu oturumda" />
        <Stat value={rt.battery === null ? '-' : `%${rt.battery}`} label="pil" />
        <Stat value={String(rt.lost)} label="kayıp paket" />
      </Row>

      {pref.live() ? (
        <Card>
          <Row gap={8}>
            <Dot color={rt.liveInterim ? colors.accent : colors.text3} />
            <Text style={[s.who, { color: colors.text3 }]}>ANLIK METİN</Text>
          </Row>
          {rt.liveLines.length || rt.liveInterim ? (
            <View style={{ gap: 10 }}>
              {rt.liveLines.slice(-6).map((l) => (
                <Body key={l.at} style={{ fontSize: 17, lineHeight: 25 }}>{l.text}</Body>
              ))}
              {rt.liveInterim ? <Body style={{ fontSize: 17, lineHeight: 25, color: colors.text3 }}>{rt.liveInterim}</Body> : null}
            </View>
          ) : (
            <Muted style={{ lineHeight: 20 }}>Biri konuşmaya başlayınca burada anlık belirir. "appa" diye başlayan cümleler soru olarak asistana gider.</Muted>
          )}
          <Muted style={{ fontSize: 12, lineHeight: 17 }}>Kişi adları ve kalıcı metin, 15 dakikalık dosya yazıya çevrilince gelir.</Muted>
        </Card>
      ) : null}

      <Card>
        <Muted style={{ lineHeight: 20 }}>
          Ses 15 dakikalık dosyalara yazılır, her dosya kapanınca yazıya çevrilir. Beklemek istemezsen şimdi kapatıp hemen çevirebilirsin.
        </Muted>
        <Button label="Şimdi yazıya çevir" onPress={flushRecording} disabled={!connected} />
      </Card>

      <Button label="Sesli soru sor" kind="secondary" onPress={() => router.push('/assistant')} />

      {recent.length ? <Muted style={{ marginTop: 4 }}>Son kaydedilenler</Muted> : null}
      {recent.map((l) => (
        <View key={l.id} style={{ gap: 4 }}>
          <Row gap={6}>
            <Dot color={l.speaker.color} size={6} />
            <Text style={[s.who, { color: l.speaker.color }]}>{l.speaker.name.toLocaleUpperCase('tr-TR')}</Text>
          </Row>
          <Body style={{ fontSize: 17, lineHeight: 25 }}>{l.text}</Body>
        </View>
      ))}
    </Screen>
  );
}

const s = StyleSheet.create({
  live: { color: colors.accent, fontFamily: fonts.bold, fontSize: 13, letterSpacing: 0.8 },
  wave: { height: 110, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  who: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.5 },
});
