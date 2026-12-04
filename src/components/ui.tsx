// Shared building blocks that follow design/screens/*.dc.html.
import { ReactNode } from 'react';
import { Pressable, ScrollView, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts, radius } from '../theme';

type TextProps = { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number };

export const Title = ({ children, style }: TextProps) => <Text style={[s.title, style]}>{children}</Text>;
export const H2 = ({ children, style }: TextProps) => <Text style={[s.h2, style]}>{children}</Text>;
export const Body = ({ children, style, numberOfLines }: TextProps) => (
  <Text style={[s.body, style]} numberOfLines={numberOfLines}>{children}</Text>
);
export const Muted = ({ children, style, numberOfLines }: TextProps) => (
  <Text style={[s.muted, style]} numberOfLines={numberOfLines}>{children}</Text>
);
export const Label = ({ children, style }: TextProps) => <Text style={[s.label, style]}>{children}</Text>;

export function Screen({ children, scroll = true, padded = true, bottom = true }: { children: ReactNode; scroll?: boolean; padded?: boolean; bottom?: boolean }) {
  const inner = padded ? s.padded : undefined;
  return (
    <SafeAreaView style={s.screen} edges={bottom ? ['top', 'bottom'] : ['top']}>
      {scroll ? (
        <ScrollView contentContainerStyle={[inner, s.gap, { paddingBottom: 32 }]} showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner, s.gap]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Card({ children, style, tone = 'surface' }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: 'surface' | 'raised' }) {
  return <View style={[tone === 'surface' ? s.card : s.cardRaised, style]}>{children}</View>;
}

export function Button({ label, onPress, kind = 'primary', disabled, style }: { label: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'ghost' | 'danger'; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.button, s[`btn_${kind}`], (pressed || disabled) && { opacity: 0.55 }, style]}
    >
      <Text style={[s.buttonText, kind === 'primary' && { color: colors.onAccent, fontFamily: fonts.bold }, kind === 'danger' && { color: colors.coral }, kind === 'ghost' && { color: colors.text2 }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Back({ label }: { label: string }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={s.back} hitSlop={8}>
      <Icon d="M15 18l-6-6 6-6" color={colors.text2} size={20} />
      <Text style={s.backText}>{label}</Text>
    </Pressable>
  );
}

export function Icon({ d, color = colors.text, size = 22, stroke = 2, fill }: { d: string; color?: string; size?: number; stroke?: number; fill?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill ?? 'none'} stroke={fill ? 'none' : color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
      <Path d={d} />
    </Svg>
  );
}

export const icons = {
  chevron: 'M9 18l6-6-6-6',
  play: 'M7 4l13 8-13 8z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  share: 'M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3',
  check: 'M5 12l5 5L20 7',
  close: 'M6 6l12 12M18 6L6 18',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  speaker: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
};

export function Row({ children, style, gap = 8 }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

export function Avatar({ name, color, size = 44 }: { name: string; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: colors.onAccent, fontFamily: fonts.bold, fontSize: size * 0.4 }}>{name.slice(0, 1).toLocaleUpperCase('tr-TR')}</Text>
    </View>
  );
}

export function Stat({ value, label, color }: { value: string; label: string; color?: string }) {
  return (
    <View style={s.stat}>
      <Text style={[s.statValue, color ? { color } : null]}>{value}</Text>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
    </View>
  );
}

export function Tag({ text, tone = 'muted' }: { text: string; tone?: 'muted' | 'accent' | 'warn' | 'good' }) {
  const map = {
    muted: [colors.raised, colors.text2],
    accent: [colors.accent, colors.onAccent],
    warn: ['#3A2620', colors.coral],
    good: ['#203026', colors.mint],
  } as const;
  return (
    <View style={{ backgroundColor: map[tone][0], borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 5 }}>
      <Text style={{ color: map[tone][1], fontFamily: fonts.bold, fontSize: 12 }}>{text}</Text>
    </View>
  );
}

export function ListLink({ title, subtitle, right, onPress, left }: { title: string; subtitle?: string; right?: ReactNode; onPress: () => void; left?: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.listLink, pressed && { opacity: 0.7 }]}>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.listTitle} numberOfLines={1}>{title}</Text>
        {subtitle ? <Muted numberOfLines={1} style={{ marginTop: 2 }}>{subtitle}</Muted> : null}
      </View>
      {right ?? <Icon d={icons.chevron} color={colors.text2} size={18} />}
    </Pressable>
  );
}

export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <Card style={{ alignItems: 'flex-start', gap: 6 }}>
      <Body style={{ fontFamily: fonts.semi }}>{title}</Body>
      <Muted style={{ lineHeight: 20 }}>{body}</Muted>
    </Card>
  );
}

export function formatDuration(ms: number) {
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return `${h} sa ${String(m).padStart(2, '0')} dk`;
  if (totalMin > 0) return `${m} dk`;
  return `${Math.round(ms / 1000)} sn`;
}

export const time = (t: number) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
export const longDate = (t: number) => new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  padded: { paddingHorizontal: 20, paddingTop: 8 },
  gap: { gap: 16 },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 34, letterSpacing: -0.6 },
  h2: { color: colors.text, fontFamily: fonts.semi, fontSize: 17 },
  body: { color: colors.text, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  muted: { color: colors.text3, fontFamily: fonts.body, fontSize: 13 },
  label: { color: colors.text3, fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.8 },
  card: { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radius.card, padding: 16, gap: 12 },
  cardRaised: { backgroundColor: colors.raised, borderRadius: radius.card, padding: 16, gap: 10 },
  button: { minHeight: 52, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btn_primary: { backgroundColor: colors.accent },
  btn_secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.lineStrong },
  btn_ghost: { backgroundColor: 'transparent' },
  btn_danger: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#3A2620' },
  buttonText: { color: colors.text, fontFamily: fonts.semi, fontSize: 16 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' },
  backText: { color: colors.text2, fontFamily: fonts.body, fontSize: 15 },
  stat: { flex: 1, backgroundColor: colors.raised, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12 },
  statValue: { color: colors.text, fontFamily: fonts.semi, fontSize: 17 },
  listLink: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  listTitle: { color: colors.text, fontFamily: fonts.semi, fontSize: 15 },
});
