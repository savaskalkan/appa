import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import { Back, Button, Empty, Icon, Label, Muted, Row, Screen, Title, icons } from '../components/ui';
import { useQuery } from '../db/db';
import { CardRow, studyCardCounts, studyCards } from '../db/queries';
import { resetLearnedCards, setCardLearned } from '../db/store';
import { importCardsFile } from '../services/cards';
import { colors, fonts, radius } from '../theme';

// Swipe right: learned, the card leaves the deck. Swipe left: again, the card goes to the back.
type Dir = 1 | -1;
const SWIPE = 110;

function speak(english: string) {
  Speech.stop();
  Speech.speak(english, { language: 'en-US' });
}

function CardFace({ card, open }: { card: CardRow; open: boolean }) {
  return (
    <View style={{ gap: 14 }}>
      {card.count ? <Label>HAFTADA ~{card.count} KEZ</Label> : null}
      <Text style={s.tr}>{card.text}</Text>
      {open ? (
        <View style={{ gap: 8 }}>
          <View style={s.rule} />
          <Text style={s.en}>{card.english}</Text>
          {card.casual && card.casual !== card.english ? <Muted style={s.extra}>Ya da: "{card.casual}"</Muted> : null}
          {card.better ? <Text style={s.better}>Daha iyisi: {card.better}</Text> : null}
        </View>
      ) : (
        <Muted style={{ fontSize: 14 }}>İngilizcesi için dokun</Muted>
      )}
    </View>
  );
}

export default function Cards() {
  const { width } = useWindowDimensions();
  const rows = useQuery(studyCards);
  const counts = useQuery(studyCardCounts);
  // Cards sent back this session, in the order they were sent back.
  const [again, setAgain] = useState<number[]>([]);
  const [open, setOpen] = useState(false);
  // Counts finished swipes; the card is moved back to the centre only after the next card has rendered.
  const [turn, setTurn] = useState(0);
  const pos = useRef(new Animated.ValueXY()).current;

  useEffect(() => {
    importCardsFile();
  }, []);
  useEffect(() => pos.setValue({ x: 0, y: 0 }), [turn]);

  const deck = useMemo(() => {
    const back = again.map((id) => rows.find((r) => r.id === id)).filter((r): r is CardRow => !!r);
    return [...rows.filter((r) => !again.includes(r.id)), ...back];
  }, [rows, again]);
  const card = deck[0];
  const next = deck[1];

  const finish = (dir: Dir) => {
    if (!card) return;
    if (dir === 1) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setAgain((a) => a.filter((id) => id !== card.id));
      setCardLearned(card.id, true);
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setAgain((a) => [...a.filter((id) => id !== card.id), card.id]);
    }
    setOpen(false);
    setTurn((n) => n + 1);
  };
  // The responder is created once; it reads the current card through this ref.
  const fling = useRef((_: Dir, __?: number) => {});
  fling.current = (dir: Dir, dy = 0) => {
    Animated.timing(pos, { toValue: { x: dir * width * 1.3, y: dy }, duration: 220, useNativeDriver: false }).start(() => finish(dir));
  };

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderMove: Animated.event([null, { dx: pos.x, dy: pos.y }], { useNativeDriver: false }),
      onPanResponderRelease: (_, g) => {
        if (g.dx > SWIPE || g.vx > 0.9) fling.current(1, g.dy);
        else if (g.dx < -SWIPE || g.vx < -0.9) fling.current(-1, g.dy);
        else Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
      },
      onPanResponderTerminate: () => Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start(),
    }),
  ).current;

  const rotate = pos.x.interpolate({ inputRange: [-width, 0, width], outputRange: ['-12deg', '0deg', '12deg'] });
  const yes = pos.x.interpolate({ inputRange: [0, SWIPE], outputRange: [0, 1], extrapolate: 'clamp' });
  const no = pos.x.interpolate({ inputRange: [-SWIPE, 0], outputRange: [1, 0], extrapolate: 'clamp' });
  const behind = pos.x.interpolate({ inputRange: [-width, 0, width], outputRange: [1, 0.95, 1], extrapolate: 'clamp' });
  const progress = counts.total ? counts.learned / counts.total : 0;

  return (
    <Screen scroll={false}>
      <Back label="İçgörüler" />
      <View style={{ gap: 6, marginBottom: 16 }}>
        <Title style={{ fontSize: 30 }}>Cümle kartları</Title>
        <Muted style={{ fontSize: 14, lineHeight: 20 }}>Sağa at: öğrendim. Sola at: tekrar gelsin. Karta dokun: İngilizcesi.</Muted>
        {counts.total ? (
          <View style={{ gap: 6, marginTop: 8 }}>
            <View style={s.track}>
              <View style={[s.fill, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
            <Muted>
              {counts.learned} / {counts.total} öğrenildi{again.length ? ` · ${again.length} tekrar bekliyor` : ''}
            </Muted>
          </View>
        ) : null}
      </View>

      {card ? (
        <>
          <View style={{ flex: 1 }}>
            {next ? (
              <Animated.View style={[s.card, s.stack, { transform: [{ scale: behind }] }]} importantForAccessibility="no-hide-descendants">
                <CardFace card={next} open={false} />
              </Animated.View>
            ) : null}
            <Animated.View
              {...pan.panHandlers}
              style={[s.card, s.stack, { transform: [{ translateX: pos.x }, { translateY: pos.y }, { rotate }] }]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={open ? `${card.text}. ${card.english}` : `${card.text}. İngilizcesini göstermek için dokun`}
                onPress={() => setOpen(!open)}
                style={{ flex: 1, justifyContent: 'center' }}
              >
                <CardFace card={card} open={open} />
              </Pressable>
              <Animated.Text style={[s.stamp, s.stampYes, { opacity: yes }]}>ÖĞRENDİM</Animated.Text>
              <Animated.Text style={[s.stamp, s.stampNo, { opacity: no }]}>TEKRAR</Animated.Text>
            </Animated.View>
          </View>

          <Row gap={14} style={{ justifyContent: 'center', paddingVertical: 20 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Tekrar gelsin" onPress={() => fling.current(-1)} style={({ pressed }) => [s.round, pressed && { opacity: 0.6 }]}>
              <Icon d={icons.close} color={colors.coral} size={26} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`İngilizcesini dinle: ${card.english}`}
              onPress={() => {
                setOpen(true);
                speak(card.english);
              }}
              style={({ pressed }) => [s.round, s.small, pressed && { opacity: 0.6 }]}
            >
              <Icon d={icons.speaker} color={colors.text} size={22} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Öğrendim" onPress={() => fling.current(1)} style={({ pressed }) => [s.round, pressed && { opacity: 0.6 }]}>
              <Icon d={icons.check} color={colors.accent} size={26} />
            </Pressable>
          </Row>
        </>
      ) : counts.total ? (
        <View style={{ gap: 16 }}>
          <Empty title="Hepsini öğrendin" body="Bütün kartları sağa attın. İstersen baştan başlayıp hepsini tekrar et." />
          <Button label="Baştan başla" kind="secondary" onPress={() => { setAgain([]); resetLearnedCards(); }} />
        </View>
      ) : (
        <Empty title="Henüz kart yok" body="Kartlar, uygulamanın Documents klasörüne konan cards.json dosyasından gelir." />
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.raised, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.pill, backgroundColor: colors.accent },
  card: { padding: 24, borderRadius: radius.big, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.lineStrong },
  stack: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center' },
  tr: { color: colors.text, fontFamily: fonts.displaySemi, fontSize: 28, lineHeight: 34 },
  rule: { height: 1, backgroundColor: colors.line, marginVertical: 4 },
  en: { color: colors.accent, fontFamily: fonts.semi, fontSize: 22, lineHeight: 29 },
  extra: { fontSize: 15, lineHeight: 21 },
  better: { color: colors.mint, fontFamily: fonts.medium, fontSize: 15, lineHeight: 21 },
  stamp: { position: 'absolute', top: 24, fontFamily: fonts.bold, fontSize: 18, letterSpacing: 1.5, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 2, borderRadius: 8 },
  stampYes: { left: 24, color: colors.accent, borderColor: colors.accent, transform: [{ rotate: '-10deg' }] },
  stampNo: { right: 24, color: colors.coral, borderColor: colors.coral, transform: [{ rotate: '10deg' }] },
  round: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.lineStrong },
  small: { width: 52, height: 52, borderRadius: 26 },
});
