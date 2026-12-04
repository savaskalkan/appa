import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Icon, Label, Muted, Screen, Tag } from '../components/ui';
import { startRuntime, useRuntime } from '../services/runtime';
import { requestAlertPermission } from '../services/alerts';
import { colors, fonts } from '../theme';

export default function Permissions() {
  const rt = useRuntime();
  const [alerts, setAlerts] = useState<boolean | null>(null);
  const next = () => {
    startRuntime();
    router.push('/pair');
  };

  return (
    <Screen scroll={false}>
      <View style={{ flex: 1, paddingTop: 40 }}>
        <Label>ADIM 1 / 3</Label>
        <Text style={s.title}>İki izin yeter</Text>
        <Text style={s.lead}>Mikrofon kolyede. Telefonun mikrofonuna hiç erişmiyoruz.</Text>

        <Card style={s.card}>
          <View style={s.icon}><Icon d="M7 7l10 10-5 5V2l5 5L7 17" color={colors.sky} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>Bluetooth</Text>
            <Muted style={{ marginTop: 3, lineHeight: 18 }}>
              Kolyeye bağlanmak ve arka planda kaydı sürdürmek için. Devam'a basınca iPhone izni bir kez soracak.
            </Muted>
          </View>
          {rt.status === 'bluetooth-off' ? <Tag text="Kapalı" tone="warn" /> : rt.status !== 'idle' ? <Tag text="Verildi" tone="accent" /> : null}
        </Card>

        <Card style={[s.card, { marginTop: 12 }]}>
          <View style={s.icon}><Icon d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" color={colors.coral} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>Bildirimler</Text>
            <Muted style={{ marginTop: 3, lineHeight: 18 }}>Kolyenin pili azalınca ya da 3 saat bağlanmayınca haber vermek için. Kayıt kaybını önler.</Muted>
          </View>
          {alerts === null ? (
            <Pressable accessibilityRole="button" onPress={async () => setAlerts(await requestAlertPermission())} style={s.allow}>
              <Text style={s.allowText}>İzin ver</Text>
            </Pressable>
          ) : (
            <Tag text={alerts ? 'Verildi' : 'Kapalı'} tone={alerts ? 'accent' : 'warn'} />
          )}
        </Card>
      </View>

      <View style={{ paddingBottom: 16 }}>
        <Button label="Devam" onPress={next} />
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  title: { marginTop: 10, color: colors.text, fontFamily: fonts.display, fontSize: 34, lineHeight: 37, letterSpacing: -0.6 },
  lead: { marginTop: 12, color: colors.text2, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  card: { marginTop: 32, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18 },
  icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { color: colors.text, fontFamily: fonts.semi, fontSize: 16 },
  allow: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.lineStrong },
  allowText: { color: colors.text, fontFamily: fonts.bold, fontSize: 12 },
});
