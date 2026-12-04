import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Dot, Icon, Label, Muted, Row, Screen, Stat, formatDuration } from '../components/ui';
import { connectDevice, useRuntime } from '../services/runtime';
import { colors, fonts } from '../theme';

const INFO = 'M12 16v-4M12 8h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z';

function Pendant({ width }: { width: number }) {
  return (
    <View style={{ width, height: width * 1.3, alignItems: 'center' }} accessible={false}>
      <View style={s.loop} />
      <View style={[s.body, { width, height: width * 1.3 - 12, borderTopLeftRadius: width / 2, borderTopRightRadius: width / 2, borderBottomLeftRadius: width / 2 - 2, borderBottomRightRadius: width / 2 - 2 }]}>
        <Dot color={colors.onAccent} />
      </View>
    </View>
  );
}

export default function Pair() {
  const rt = useRuntime();
  const off = rt.status === 'bluetooth-off';

  if (rt.status === 'connected') {
    return (
      <Screen scroll={false}>
        <View style={{ flex: 1, paddingTop: 40 }}>
          <Label>ADIM 2 / 3</Label>
          <Text style={s.title}>Kolyen bağlandı</Text>
          <Text style={s.lead}>Telefon uzaklaşsa da kayıt kolyede devam eder; geri gelince aktarırım.</Text>
          <Card style={s.paired}>
            <Row gap={16}>
              <Pendant width={56} />
              <View style={{ flex: 1 }}>
                <Text style={s.name} numberOfLines={1}>{rt.deviceName ?? 'Omi'}</Text>
                <Row gap={6} style={{ marginTop: 4 }}>
                  <Dot color={colors.accent} />
                  <Text style={s.live}>Bağlı, dinliyor</Text>
                </Row>
              </View>
            </Row>
            <Row>
              <Stat value={rt.battery !== null ? `%${rt.battery}` : '-'} label="Pil" />
              <Stat value="Opus" label="16 kHz" />
              <Stat value={formatDuration(rt.sessionSeconds * 1000)} label="Kayıt" />
            </Row>
          </Card>
        </View>
        <View style={{ paddingBottom: 16 }}>
          <Button label="Devam" onPress={() => router.push({ pathname: '/settings/models', params: { onboarding: '1' } })} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen scroll={false}>
      <View style={{ paddingTop: 40 }}>
        <Label>ADIM 2 / 3</Label>
        <Text style={s.title}>{off ? 'Bluetooth kapalı' : rt.status === 'connecting' ? 'Bağlanıyor' : 'Kolyeni arıyorum'}</Text>
        <Text style={s.lead}>
          {off
            ? "Denetim Merkezi'nden ya da Ayarlar'dan Bluetooth'u aç. Açılınca aramaya kendiliğinden devam ederim."
            : "Kolyeyi telefona yaklaştır. Bulduğum ilk Omi'yi senin kolyen olarak kaydederim."}
        </Text>
      </View>

      <View style={s.rings} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[s.ring, { inset: 0, borderColor: '#1F1F27' }]} />
        <View style={[s.ring, { inset: 40, borderColor: colors.lineStrong }]} />
        <View style={[s.ring, { inset: 80, borderWidth: 2, borderColor: off ? colors.danger : colors.accent, opacity: 0.55 }]} />
        <Pendant width={64} />
      </View>

      {rt.detail && rt.status !== 'connecting' ? <Muted style={{ color: colors.coral }}>{rt.detail}</Muted> : null}

      <View style={{ marginTop: 'auto', gap: 14, paddingBottom: 16 }}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 18 }}>
          <Icon d={INFO} color={colors.text2} size={20} />
          <Muted style={{ flex: 1, color: colors.text2, lineHeight: 19 }}>
            Omi uygulaması açıksa kapat. Kolye aynı anda tek uygulamayla daha sağlıklı çalışır.
          </Muted>
        </Card>
        <Button label="Tekrar ara" kind="secondary" onPress={connectDevice} disabled={off} />
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  title: { marginTop: 10, color: colors.text, fontFamily: fonts.display, fontSize: 34, lineHeight: 37, letterSpacing: -0.6 },
  lead: { marginTop: 12, color: colors.text2, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  rings: { marginTop: 24, alignSelf: 'center', width: 300, height: 300, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 1, borderRadius: 999 },
  loop: { width: 14, height: 14, borderRadius: 7, borderWidth: 3, borderColor: colors.text, marginBottom: -2 },
  body: { backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  paired: { marginTop: 36, borderRadius: 24, padding: 22, gap: 20 },
  name: { color: colors.text, fontFamily: fonts.display, fontSize: 22 },
  live: { color: colors.accent, fontFamily: fonts.semi, fontSize: 14 },
});
