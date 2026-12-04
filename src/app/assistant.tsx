import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Icon, Muted, icons } from '../components/ui';
import { stopSpeaking, toggleListening, useRuntime } from '../services/runtime';
import { colors, fonts } from '../theme';
import { SourceCard, useClipPlayer } from '../components/clip-player';

const LABEL = { idle: 'HAZIR', listening: 'DİNLİYORUM', thinking: 'DÜŞÜNÜYORUM', speaking: 'KONUŞUYORUM' } as const;

export default function Assistant() {
  const rt = useRuntime();
  const connected = rt.status === 'connected';
  const bars = rt.assistant === 'listening' ? rt.levels.slice(-7).map((l) => Math.min(64, 10 + l / 2.5)) : [14, 30, 46, 60, 42, 26, 12];
  const answer = rt.lastExchange && rt.assistant !== 'listening' && rt.assistant !== 'thinking' ? rt.lastExchange : null;
  const player = useClipPlayer();

  return (
    <SafeAreaView style={s.screen}>
      <Pressable accessibilityRole="button" accessibilityLabel="Kapat" onPress={() => router.back()} style={s.close}>
        <Icon d={icons.close} color={colors.text2} size={18} />
      </Pressable>

      <Pressable accessibilityRole="button" accessibilityLabel={rt.assistant === 'listening' ? 'Soruyu bitir' : 'Soru sormaya başla'} onPress={toggleListening} disabled={!connected} style={s.orbWrap}>
        <View style={[s.ring, { inset: 0, borderColor: '#1F2416' }]} />
        <View style={[s.ring, { inset: 28, borderColor: rt.assistant === 'listening' ? colors.accent : '#3A4A1E' }]} />
        <View style={[s.orb, !connected && { backgroundColor: colors.lineStrong }]}>
          {bars.map((h, i) => <View key={i} style={{ width: 6, height: h, borderRadius: 3, backgroundColor: colors.onAccent }} />)}
        </View>
      </Pressable>

      <Text style={s.state}>{connected ? LABEL[rt.assistant] : 'KOLYE BAĞLI DEĞİL'}</Text>
      {rt.heard ? <Text style={s.heard}>{rt.heard}</Text> : null}
      {answer ? (
        <View style={s.answer}>
          <Body style={{ fontSize: 17, lineHeight: 26 }}>{answer.answer}</Body>
          {answer.sources.slice(0, 2).map((src) => <SourceCard key={src.lineId} source={src} player={player} />)}
          {rt.assistant === 'speaking' ? (
            <Pressable accessibilityRole="button" onPress={stopSpeaking} style={s.stop}>
              <Text style={s.stopText}>Durdur</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <Muted style={s.hint}>
        {connected
          ? '"appa" diye başlayıp sorunu söyle, ya da kolyeye bir kez dokun, sor, tekrar dokun. "Not al: ..." diye başlarsan not olarak kaydederim.'
          : 'Soru, kolyenin mikrofonundan dinlenir. Önce kolyeyi bağla.'}
      </Muted>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgDeep, alignItems: 'center', paddingHorizontal: 24 },
  close: { alignSelf: 'flex-end', width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  orbWrap: { marginTop: 40, width: 240, height: 240 },
  ring: { position: 'absolute', borderRadius: 999, borderWidth: 1 },
  orb: { position: 'absolute', inset: 56, borderRadius: 999, backgroundColor: colors.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  state: { marginTop: 36, color: colors.accent, fontFamily: fonts.bold, fontSize: 13, letterSpacing: 1.3 },
  heard: { marginTop: 14, textAlign: 'center', color: colors.text, fontFamily: fonts.displaySemi, fontSize: 24, lineHeight: 30 },
  answer: { marginTop: 20, alignSelf: 'stretch', backgroundColor: colors.surface, borderRadius: 22, padding: 18, gap: 12, borderWidth: 1, borderColor: colors.line },
  stop: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.lineStrong },
  stopText: { color: colors.text, fontFamily: fonts.semi, fontSize: 13 },
  hint: { marginTop: 'auto', marginBottom: 16, textAlign: 'center', fontSize: 14, lineHeight: 21 },
});
