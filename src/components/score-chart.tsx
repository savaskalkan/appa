// Small grouped bar chart of daily scores (one bar per series per day), for the report and diction progress.
import { StyleSheet, Text, View } from 'react-native';
import { Muted, Row } from './ui';
import { colors, fonts } from '../theme';

const WEEKDAY = ['Pa', 'Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'];

export type Series = { label: string; color: string; max: number };

export function ScoreChart({ days, series }: { days: { day: number; values: (number | null)[] }[]; series: Series[] }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={s.chart}>
        {days.map((d) => (
          <View key={d.day} style={s.day}>
            <View style={s.bars}>
              {series.map((ser, i) => {
                const v = d.values[i];
                return (
                  <View
                    key={ser.label}
                    style={{ width: 6, borderRadius: 3, height: v ? 4 + (86 * v) / ser.max : 2, backgroundColor: v ? ser.color : colors.line }}
                  />
                );
              })}
            </View>
            <Text style={s.label}>{WEEKDAY[new Date(d.day).getDay()]}</Text>
          </View>
        ))}
      </View>
      <Row gap={14} style={{ flexWrap: 'wrap' }}>
        {series.map((ser) => (
          <Row key={ser.label} gap={6}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: ser.color }} />
            <Muted style={{ fontSize: 12 }}>{ser.label}</Muted>
          </Row>
        ))}
      </Row>
    </View>
  );
}

const s = StyleSheet.create({
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 112 },
  day: { flex: 1, alignItems: 'center', gap: 4 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 92 },
  label: { color: colors.text3, fontFamily: fonts.medium, fontSize: 10 },
});
