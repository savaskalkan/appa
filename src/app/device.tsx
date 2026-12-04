import { Alert, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Back, Body, Button, Card, Dot, Icon, ListLink, Muted, Row, Screen, icons } from '../components/ui';
import { DeviceStatus } from '../omi/device';
import { connectDevice, flushRecording, forgetDevice, syncMinutesLeft, syncPendant, useRuntime } from '../services/runtime';
import { colors, fonts } from '../theme';

const STATE: Record<DeviceStatus, { text: string; color: string }> = {
  connected: { text: 'Bağlı, canlı aktarım', color: colors.accent },
  connecting: { text: 'Bağlanıyor', color: colors.text2 },
  reconnecting: { text: 'Kolye uzakta, yeniden bağlanıyor', color: colors.coral },
  scanning: { text: 'Aranıyor', color: colors.text2 },
  'bluetooth-off': { text: 'Bluetooth kapalı', color: colors.danger },
  idle: { text: 'Bağlı değil', color: colors.text3 },
};

export default function Device() {
  const rt = useRuntime();
  const connected = rt.status === 'connected';
  const state = STATE[rt.status];
  const syncPct = rt.sync && rt.sync.total ? Math.round((100 * rt.sync.done) / rt.sync.total) : 0;

  const forget = () =>
    Alert.alert('Cihazı unut', 'Bu kolyeyle bağlantı silinir. Sonra yeniden eşleştirmen gerekir.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Unut', style: 'destructive', onPress: () => forgetDevice() },
    ]);

  return (
    <Screen>
      <Back label="Geri" />

      <Card style={s.hero}>
        <View style={{ width: 64, height: 84, alignItems: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={s.loop} />
          <View style={s.body}><Dot color={connected ? '#9BC23A' : colors.text3} /></View>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.name} numberOfLines={1}>{rt.deviceName ?? 'Kolye'}</Text>
          <Row gap={6} style={{ marginTop: 4 }}>
            <Dot color={state.color} />
            <Text style={[s.state, { color: state.color }]}>{state.text}</Text>
          </Row>
          {rt.battery !== null ? (
            <Row style={{ marginTop: 12 }} gap={8}>
              <View style={[s.bar, { flex: 1 }]} accessibilityLabel={`Pil yüzde ${rt.battery}`}>
                <View style={[s.barFill, { width: `${rt.battery}%`, backgroundColor: rt.battery < 20 ? colors.coral : colors.accent }]} />
              </View>
              <Text style={s.pct}>%{rt.battery}</Text>
            </Row>
          ) : null}
          {rt.detail && !connected ? <Muted style={{ marginTop: 6 }} numberOfLines={2}>{rt.detail}</Muted> : null}
        </View>
      </Card>

      {rt.status === 'idle' ? <Button label="Kolyeyi ara" kind="secondary" onPress={connectDevice} /> : null}

      <Card tone="raised" style={{ borderRadius: 20 }}>
        <Row gap={12}>
          <View style={s.syncIcon}><Icon d={icons.download} color={colors.accent} size={20} /></View>
          <View style={{ flex: 1 }}>
            <Body style={{ fontFamily: fonts.semi }}>Kolyenin hafızası</Body>
            <Muted style={{ marginTop: 2 }}>Telefon uzaktayken kolyede biriken kayıtları alır.</Muted>
          </View>
        </Row>
        {rt.sync ? (
          <View style={{ gap: 6 }}>
            <View style={s.bar}><View style={[s.barFill, { width: `${syncPct}%` }]} /></View>
            <Muted>
              {rt.sync.total
                ? `Aktarılıyor: %${syncPct}${syncMinutesLeft(rt.sync) ? ` · tahminen ${syncMinutesLeft(rt.sync)} dk kaldı` : ''}`
                : 'Kolyedeki kayıtlar sayılıyor'}
            </Muted>
            <Muted>Uygulamayı yukarı kaydırıp kapatırsan durur; açınca kaldığı yerden devam eder.</Muted>
          </View>
        ) : null}
        {rt.syncError ? <Muted style={{ color: colors.coral }}>{rt.syncError}</Muted> : null}
        <Button label={rt.sync ? 'Aktarılıyor' : 'Kolyeden aktar'} onPress={syncPendant} disabled={!connected || !!rt.sync} />
      </Card>

      <Card>
        <Body style={{ fontFamily: fonts.semi }}>Şu anki dosya</Body>
        <Muted style={{ lineHeight: 19 }}>
          Canlı kayıt 15 dakikalık dosyalara bölünür. Kapatırsan şu anki dosya beklemeden hemen yazıya çevrilir.
        </Muted>
        <Button label="Dosyayı şimdi kapat" kind="secondary" onPress={flushRecording} disabled={!connected} />
      </Card>

      <ListLink title="Ham kayıtlar" subtitle="15 dakikalık ses dosyaları" onPress={() => router.push('/recordings')} />

      <Muted style={{ lineHeight: 19, paddingHorizontal: 4 }}>Kolye yazılımı güncellemesi için ara sıra Omi uygulamasını kullan.</Muted>

      {rt.deviceName ? <Button label="Cihazı unut" kind="danger" onPress={forget} /> : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 18, padding: 20, borderRadius: 26 },
  loop: { width: 14, height: 14, borderRadius: 7, borderWidth: 3, borderColor: colors.text, marginBottom: -2 },
  body: { width: 64, height: 72, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderBottomLeftRadius: 30, borderBottomRightRadius: 30, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  name: { color: colors.text, fontFamily: fonts.display, fontSize: 26 },
  state: { fontFamily: fonts.semi, fontSize: 14, flexShrink: 1 },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.lineStrong, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  pct: { color: colors.text, fontFamily: fonts.semi, fontSize: 14 },
  syncIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
});
