// Horizontal count bars used by the faults-of-the-tongue report.
import { StyleSheet, Text, View } from 'react-native';
import { Row } from './ui';
import { colors, fonts } from '../theme';

export function Bars({ rows }: { rows: { label: string; n: number; color?: string | null }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <View style={{ gap: 10 }}>
      {rows.map((r) => (
        <Row key={r.label} gap={10}>
          <Text style={s.barLabel} numberOfLines={1}>{r.label}</Text>
          <View style={s.barTrack}>
            <View style={{ width: `${(100 * r.n) / max}%`, height: 10, borderRadius: 5, backgroundColor: r.color ?? colors.coral }} />
          </View>
          <Text style={s.barN}>{r.n}</Text>
        </Row>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  barLabel: { width: 110, color: colors.text2, fontFamily: fonts.medium, fontSize: 13 },
  barTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.raised },
  barN: { width: 28, textAlign: 'right', color: colors.text2, fontFamily: fonts.semi, fontSize: 13 },
});
