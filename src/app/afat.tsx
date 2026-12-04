import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Back, Body, Card, Dot, Empty, Icon, Label, ListLink, Muted, Row, Screen, Title, icons, longDate } from '../components/ui';
import { useQuery } from '../db/db';
import { DAY_MS, dayStart } from '../db/queries';
import { afatByPerson, afatByTimeOfDay, afatCounts, afatPerDay } from '../db/queries-afat';
import { AFAT, afetById } from '../services/afat';
import { pref, setPref } from '../services/settings';
import { runPipeline } from '../services/pipeline';
import { colors, fonts } from '../theme';
import { Bars } from '../components/bars';

function trend(now: number, before: number) {
  if (!before) return now ? 'yeni' : '';
  const d = now - before;
  return d === 0 ? 'aynı' : d > 0 ? `+${d}` : `${d}`;
}

type Mode = 'day' | 7 | 30;
const MODES: { mode: Mode; label: string }[] = [{ mode: 'day', label: 'Gün' }, { mode: 7, label: '7 gün' }, { mode: 30, label: '30 gün' }];
const WEEKDAY = ['Pz', 'Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'];

export default function Afat() {
  const params = useLocalSearchParams<{ day?: string }>();
  const [mode, setMode] = useState<Mode>(params.day ? 'day' : 7);
  const [day, setDay] = useState(params.day ? Number(params.day) : dayStart());
  const today = dayStart();
  const from = mode === 'day' ? day : Date.now() - mode * DAY_MS;
  const to = mode === 'day' ? dayStart(day + 36 * 3600_000) : Date.now();
  const daily = useQuery(() => afatPerDay(14, today));
  const dailyMax = Math.max(1, ...daily.map((d) => d.n));
  const previous = mode === 'day' ? (day === today ? 'Dün' : 'Önceki gün') : `Önceki ${mode} günde`;
  const counts = useQuery(() => afatCounts(from, to));
  const people = useQuery(() => afatByPerson(from, to));
  const times = useQuery(() => afatByTimeOfDay(from, to));
  const enabled = useQuery(() => pref.afat());
  const total = counts.reduce((n, c) => n + c.now, 0);
  const before = counts.reduce((n, c) => n + c.before, 0);
  const seen = new Set(counts.filter((c) => c.now > 0).map((c) => c.afet));
  const clean = AFAT.filter((a) => !seen.has(a.id));

  return (
    <Screen>
      <Back label="İçgörüler" />
      <View>
        <Title style={{ fontSize: 32 }}>Dilin âfetleri</Title>
        <Muted style={{ fontSize: 14, marginTop: 6, lineHeight: 20 }}>İmam Gazâlî, İhyâ: Âfâtü’l-Lisân. Sadece senin cümlelerin değerlendirilir.</Muted>
      </View>
      <ListLink title="Günlük rapor" subtitle="Akşam bugünü değerlendir, yarın için görev al" onPress={() => router.push('/report')} />

      <View style={s.tabs} accessibilityRole="tablist">
        {MODES.map((m) => (
          <Pressable key={m.label} accessibilityRole="tab" accessibilityState={{ selected: mode === m.mode }} onPress={() => setMode(m.mode)} style={[s.tab, mode === m.mode && s.tabOn]}>
            <Text style={[s.tabText, mode === m.mode && { color: colors.text }]}>{m.label}</Text>
          </Pressable>
        ))}
      </View>

      {mode === 'day' ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Önceki gün" onPress={() => setDay(dayStart(day - 1))} style={s.nav}>
            <Text style={s.navText}>‹</Text>
          </Pressable>
          <Text style={s.dayLabel}>{day === today ? 'Bugün' : longDate(day)}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Sonraki gün" disabled={day >= today} onPress={() => setDay(dayStart(day + 36 * 3600_000))} style={s.nav}>
            <Text style={[s.navText, day >= today && { color: '#4A4853' }]}>›</Text>
          </Pressable>
        </Row>
      ) : null}

      <Card>
        <Label>SON 14 GÜN</Label>
        <View style={s.chart} accessibilityLabel="Günlük tespit grafiği">
          {daily.map((d) => {
            const selected = mode === 'day' && d.from === day;
            return (
              <Pressable
                key={d.from}
                accessibilityRole="button"
                accessibilityLabel={`${longDate(d.from)}, ${d.n} tespit`}
                onPress={() => {
                  setDay(d.from);
                  setMode('day');
                }}
                style={s.chartCol}
              >
                <Text style={s.chartN}>{d.n || ''}</Text>
                <View style={[s.chartBar, { height: 6 + (64 * d.n) / dailyMax, backgroundColor: selected ? colors.accent : d.n ? colors.coral : colors.raised }]} />
                <Text style={[s.chartDay, selected && { color: colors.text }]}>{WEEKDAY[new Date(d.from).getDay()]}</Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Card style={{ borderRadius: 24 }}>
        <Row style={{ alignItems: 'baseline' }}>
          <Text style={s.big}>{total}</Text>
          <Muted style={{ fontSize: 14 }}>tespit</Muted>
        </Row>
        <Muted style={{ fontSize: 14 }}>
          {before ? `${previous} ${before}. ${total < before ? 'Azalıyor.' : total > before ? 'Artıyor.' : 'Aynı seviyede.'}` : 'Karşılaştırma için önceki dönemde veri yok.'}
        </Muted>
      </Card>

      {counts.length === 0 ? (
        <Empty
          title={enabled ? 'Bu dönemde tespit yok' : 'Analiz kapalı'}
          body={
            enabled
              ? 'Konuşmaların özetlendikten sonra Claude onları bu 20 âfete göre okur. Yeni konuşmalar geldikçe burada görünür.'
              : 'Aşağıdan açtığında özetlenen her konuşma bir kez daha okunur.'
          }
        />
      ) : (
        <View style={{ gap: 8 }}>
          {counts.map((c) => {
            const a = afetById(c.afet)!;
            const t = trend(c.now, c.before);
            return (
              <Pressable key={c.afet} accessibilityRole="button" onPress={() => router.push({ pathname: '/afet', params: { id: c.afet, from: String(from), to: String(to) } })} style={s.row}>
                <Text style={[s.count, !c.now && { color: colors.text3 }]}>{c.now}</Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Body style={{ fontFamily: fonts.semi }} numberOfLines={1}>{a.name}</Body>
                  <Muted numberOfLines={1} style={{ marginTop: 2 }}>{a.short}</Muted>
                </View>
                {t ? <Text style={[s.trend, { color: t.startsWith('+') || t === 'yeni' ? colors.coral : t === 'aynı' ? colors.text3 : colors.mint }]}>{t}</Text> : null}
                <Icon d={icons.chevron} color={colors.text2} size={18} />
              </Pressable>
            );
          })}
        </View>
      )}

      {total ? (
        <>
          <Card>
            <Label>KİMİNLE KONUŞURKEN</Label>
            <Bars rows={people.map((p) => ({ label: p.who, n: p.n, color: p.color }))} />
          </Card>
          <Card>
            <Label>GÜNÜN HANGİ SAATİNDE</Label>
            <Bars rows={times.map((t) => ({ label: t.label, n: t.n, color: colors.lilac }))} />
          </Card>
        </>
      ) : null}

      {clean.length && counts.length ? (
        <Card tone="raised">
          <Label>BU DÖNEMDE GÖRÜLMEYENLER</Label>
          <Row style={{ flexWrap: 'wrap' }} gap={6}>
            {clean.map((a) => (
              <View key={a.id} style={s.chip}>
                <Dot color={colors.mint} size={6} />
                <Text style={s.chipText}>{a.name}</Text>
              </View>
            ))}
          </Row>
        </Card>
      ) : null}

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Body style={{ fontFamily: fonts.semi }}>Konuşmaları âfetlere göre oku</Body>
          <Switch
            value={enabled}
            onValueChange={(v) => {
              setPref('afat', v ? '1' : '0');
              if (v) runPipeline();
            }}
            trackColor={{ true: colors.accent, false: colors.lineStrong }}
            thumbColor={colors.bg}
          />
        </Row>
        <Muted style={{ lineHeight: 19 }}>
          Her konuşma için Claude’a bir istek daha gider. Tespitler bir tahmindir; yanlış olanı ayrıntı ekranında kaldırabilirsin, sayıma girmez.
        </Muted>
      </Card>
    </Screen>
  );
}

const s = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 14, backgroundColor: colors.surface },
  tab: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.lineStrong },
  tabText: { color: colors.text3, fontFamily: fonts.semi, fontSize: 14 },
  nav: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  navText: { color: colors.text, fontSize: 22, fontFamily: fonts.semi },
  dayLabel: { color: colors.text, fontFamily: fonts.semi, fontSize: 16 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 110 },
  chartCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 4, minHeight: 44 },
  chartBar: { width: '100%', borderRadius: 5 },
  chartN: { color: colors.text2, fontFamily: fonts.semi, fontSize: 11 },
  chartDay: { color: colors.text3, fontFamily: fonts.medium, fontSize: 10 },
  big: { color: colors.text, fontFamily: fonts.display, fontSize: 44, letterSpacing: -0.8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  count: { width: 34, color: colors.coral, fontFamily: fonts.display, fontSize: 24, textAlign: 'center' },
  trend: { fontFamily: fonts.bold, fontSize: 13 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.surface },
  chipText: { color: colors.text2, fontFamily: fonts.medium, fontSize: 12 },
});
