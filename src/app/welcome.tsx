import { Image, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Icon, Muted, Screen, icons } from '../components/ui';
import { colors, fonts } from '../theme';

const FEATURES = [
  { d: 'M4 6h16M4 12h16M4 18h10', color: colors.accent, title: 'Tam metin, özetsiz', body: 'Günün her cümlesi, söylendiği gibi.' },
  { d: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M17 11h5M19.5 8.5v5', color: colors.sky, title: 'Kim ne dedi', body: 'İnsanları sesinden tanır, raporunu çıkarır.' },
  { d: icons.mic, color: colors.coral, title: '"appa" de, sor', body: 'Ya da kolyeye dokun. Geçmişine sor, sesli cevap al.' },
];

export default function Welcome() {
  return (
    <Screen scroll={false}>
      <View style={s.top}>
        <Image source={require('../../assets/logo.png')} style={s.logo} accessibilityLabel="appa logosu" />
        <Text style={s.title}>Konuşmaların,{'\n'}hafızan olsun.</Text>
        <Text style={s.lead}>appa kolyendeki Omi ile gün boyu dinler, her şeyi kelimesi kelimesine yazar ve sadece sende saklar.</Text>
        <View style={s.list}>
          {FEATURES.map((f) => (
            <View key={f.title} style={s.item}>
              <View style={s.itemIcon}><Icon d={f.d} color={f.color} size={18} /></View>
              <View style={{ flex: 1 }}>
                <Text style={s.itemTitle}>{f.title}</Text>
                <Muted style={{ fontSize: 14, marginTop: 2 }}>{f.body}</Muted>
              </View>
            </View>
          ))}
        </View>
      </View>
      <View style={{ gap: 14, paddingBottom: 16 }}>
        <Button label="Başla" onPress={() => router.push('/permissions')} />
        <Muted style={{ textAlign: 'center' }}>Kayıtlar yalnızca telefonunda ve senin bulutunda durur.</Muted>
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  top: { flex: 1, paddingTop: 40 },
  logo: { width: 88, height: 88, borderRadius: 22 },
  title: { marginTop: 40, color: colors.text, fontFamily: fonts.display, fontSize: 44, lineHeight: 46, letterSpacing: -1.2 },
  lead: { marginTop: 16, color: colors.text2, fontFamily: fonts.body, fontSize: 16, lineHeight: 24 },
  list: { marginTop: 36, gap: 18 },
  item: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  itemIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { color: colors.text, fontFamily: fonts.semi, fontSize: 15 },
});
