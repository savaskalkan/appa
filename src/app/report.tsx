import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Back, Body, Button, Card, Icon, Label, Muted, Row, Screen, Stat, Title, icons } from '../components/ui';
import { ScoreChart } from '../components/score-chart';
import { useQuery } from '../db/db';
import { DAY_MS, dayStart, processingStatus } from '../db/queries';
import { coachTasks, habitTrend, lastReport, missingReportDays, report, reportScores } from '../db/reports';
import { MAX_COACH_TASKS, toggleNote } from '../db/store';
import { startDailyReport, useReportJob } from '../services/daily-report';
import { AREA_KEYS, AREA_TITLE, Area, AreaKey, DictionDay, HABITS, Strength } from '../services/report-core';
import { colors, fonts } from '../theme';

const AREA_COLOR: Record<AreaKey, string> = {
  style: colors.sky, richness: colors.lilac, diction: colors.accent, communication: colors.mint, emotion: '#FFC27A', afat: colors.coral,
};

function List({ title, items, color }: { title: string; items: string[]; color: string }) {
  if (!items.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text style={[s.listTitle, { color }]}>{title}</Text>
      {items.map((t, i) => (
        <Row key={i} gap={8} style={{ alignItems: 'flex-start' }}>
          <Text style={[s.bullet, { color }]}>•</Text>
          <Body style={{ flex: 1, lineHeight: 22 }}>{t}</Body>
        </Row>
      ))}
    </View>
  );
}

function DictionNumbers({ d }: { d: DictionDay }) {
  if (!d.clips) {
    return <Muted style={{ lineHeight: 18 }}>Ses ölçülemedi{d.errors[0] ? `: ${d.errors[0]}` : '.'}</Muted>;
  }
  return (
    <View style={{ gap: 6 }}>
      <Row>
        <Stat value={String(d.accuracy ?? '-')} label="doğruluk" color={colors.accent} />
        <Stat value={String(d.fluency ?? '-')} label="akıcılık" />
        <Stat value={d.intonation ? `${d.intonation}/10` : '-'} label="tonlama" />
      </Row>
      <Muted style={{ fontSize: 12 }}>
        Günün konuşmandan {d.clips} kesit, {Math.round(d.seconds)} sn{d.lowWords.length ? ` · zorlandığın: ${d.lowWords.slice(0, 6).join(', ')}` : ''}
      </Muted>
    </View>
  );
}

function Strengths({ items }: { items: Strength[] }) {
  if (!items.length) return null;
  return (
    <Card style={{ gap: 14 }}>
      <Label>GÜÇLÜ YANLARIN</Label>
      {items.map((t, i) => (
        <View key={i} style={{ gap: 4 }}>
          <Body style={{ fontFamily: fonts.semi, lineHeight: 22 }}>{t.trait}</Body>
          {t.quote ? <Text style={s.quote}>"{t.quote}"</Text> : null}
        </View>
      ))}
    </Card>
  );
}

function Tone({ d }: { d: DictionDay }) {
  if (!d.tone?.length) return null;
  return (
    <View style={{ gap: 8 }}>
      {d.tone.map((t, i) => (
        <View key={i} style={{ gap: 2 }}>
          <Text style={s.toneHead}>
            {t.at} · {t.emotion} · gerginlik {t.tension}/10 · sıcaklık {t.warmth}/10
          </Text>
          <Muted style={{ lineHeight: 18 }}>{t.note}</Muted>
        </View>
      ))}
    </View>
  );
}

// "You said … / why / instead": one shortcoming shown on my own sentence.
function IssueRow({ quote, why, better }: { quote: string; why: string; better: string }) {
  return (
    <View style={s.issue}>
      {quote ? <Text style={s.quote}>"{quote}"</Text> : null}
      {why ? <Body style={{ lineHeight: 21, color: colors.text2 }}>{why}</Body> : null}
      {better ? (
        <Body style={{ lineHeight: 21 }}>
          <Text style={{ color: colors.mint, fontFamily: fonts.semi }}>Yerine: </Text>"{better}"
        </Body>
      ) : null}
    </View>
  );
}

function AreaCard({ a, diction }: { a: Area; diction: DictionDay | null }) {
  const color = AREA_COLOR[a.key];
  return (
    <Card style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={s.areaTitle}>{AREA_TITLE[a.key]}</Text>
        <Text style={[s.score, { color }]}>{a.score ? `${a.score}/10` : '-'}</Text>
      </Row>
      <Body style={{ lineHeight: 22 }}>{a.verdict}</Body>
      {a.key === 'diction' && diction ? <DictionNumbers d={diction} /> : null}
      {a.key === 'emotion' && diction ? <Tone d={diction} /> : null}
      {a.issues?.length ? (
        <View style={{ gap: 10 }}>
          <Text style={[s.listTitle, { color: colors.coral }]}>Eksikler, kendi cümlelerinle</Text>
          {a.issues.map((x, i) => <IssueRow key={i} {...x} />)}
        </View>
      ) : null}
      <List title="Ne hatalıydı" items={a.wrong ?? []} color={colors.coral} />
      <List title="Ne eksikti" items={a.missing ?? []} color="#FFC27A" />
      <List title="Ne yapmalısın" items={a.advice} color={colors.mint} />
    </Card>
  );
}

// One small bar chart per habit: the day's count, the 14-day average, and the trend (the day itself last).
function Habits({ day }: { day: number }) {
  const trend = useQuery(() => habitTrend(14, day));
  if (!trend.some((d) => d.counts.words)) return null;
  const spoke = trend.filter((d) => d.counts.words);
  return (
    <Card style={{ gap: 14 }}>
      <Label>ALIŞKANLIKLAR · SON 14 GÜN</Label>
      {HABITS.map((h) => {
        const values = trend.map((d) => d.counts[h.key] ?? 0);
        const max = Math.max(1, ...values);
        const today = values[values.length - 1];
        const avg = spoke.reduce((a, d) => a + (d.counts[h.key] ?? 0), 0) / Math.max(1, spoke.length);
        return (
          <View key={h.key} style={{ gap: 6 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text style={s.habit}>{h.label}</Text>
              <Muted style={{ fontSize: 12 }}>
                <Text style={[s.habitN, today > avg * 1.2 && { color: colors.coral }, today < avg * 0.8 && { color: colors.mint }]}>{today}</Text> bu gün · ort. {avg.toFixed(1)}
              </Muted>
            </Row>
            <View style={s.bars}>
              {values.map((v, i) => (
                <View key={i} style={[s.bar, { height: v ? 4 + (28 * v) / max : 2, backgroundColor: i === values.length - 1 ? colors.accent : v ? colors.lineStrong : colors.line }]} />
              ))}
            </View>
          </View>
        );
      })}
      <Muted style={{ fontSize: 12, lineHeight: 17 }}>Sayılar senin sesinden; gıybet ve iğneleme Dilin âfetleri analizinden gelir. Yeşil ortalamanın altı, kırmızı üstü.</Muted>
    </Card>
  );
}

function Tasks() {
  const list = useQuery(coachTasks);
  const open = list.filter((t) => !t.done).length;
  if (!list.length) return null;
  return (
    <Card style={{ gap: 10 }}>
      <Label>GÖREVLER · {open}/{MAX_COACH_TASKS} AÇIK</Label>
      {list.map((t) => (
        <Pressable key={t.id} accessibilityRole="checkbox" accessibilityState={{ checked: !!t.done }} onPress={() => toggleNote(t.id)} style={s.task}>
          <View style={[s.box, t.done ? s.boxOn : null]}>{t.done ? <Icon d={icons.check} color={colors.onAccent} size={14} stroke={3} /> : null}</View>
          <Body style={{ flex: 1, lineHeight: 22, color: t.done ? colors.text3 : colors.text, textDecorationLine: t.done ? 'line-through' : 'none' }}>{t.text}</Body>
        </Pressable>
      ))}
      <Muted style={{ lineHeight: 18 }}>
        Başardıkça işaretle. Bitmeyenler sonraki güne kalır; en fazla {MAX_COACH_TASKS} açık görev olur, yeni rapor ancak boş yer kadar görev ekler.
      </Muted>
    </Card>
  );
}

export default function Report() {
  const today = dayStart();
  const param = useLocalSearchParams<{ day?: string }>().day;
  // Without a day, open on today's report or, before tonight's exists, the latest one.
  const day = useQuery(() => (param ? Number(param) : report(today) ? today : (lastReport()?.day ?? today)));
  const r = useQuery(() => report(day));
  const scores = useQuery(() => reportScores(10, day));
  const pending = useQuery(() => processingStatus().files);
  const missed = useQuery(() => missingReportDays(day).length);
  const job = useReportJob();
  const [trend, setTrend] = useState<AreaKey>('communication');
  const step = job?.day === day ? job.step : null;
  const error = job?.day === day ? job.error : null;
  const isToday = day >= today;

  const make = () => startDailyReport(day);

  const go = (delta: number) => router.setParams({ day: String(day + delta * DAY_MS) });

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Back label="Geri" />
        <Row>
          <Pressable accessibilityRole="button" accessibilityLabel="Önceki gün" onPress={() => go(-1)} style={s.nav}>
            <Text style={s.navText}>‹</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Sonraki gün" disabled={isToday} onPress={() => go(1)} style={s.nav}>
            <Text style={[s.navText, isToday && { color: '#4A4853' }]}>›</Text>
          </Pressable>
        </Row>
      </Row>

      <View>
        <Title style={{ fontSize: 30 }}>Günlük rapor</Title>
        <Muted style={{ fontSize: 14, marginTop: 6 }}>
          {new Date(day).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })} · konuşma tarzı, diksiyon, dilin âfetleri
        </Muted>
      </View>

      {step ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
          <ActivityIndicator color={colors.accent} />
          <Muted>{step}. Bu 1-2 dakika sürebilir.</Muted>
        </Card>
      ) : !r ? (
        <Card tone="raised" style={{ gap: 12 }}>
          <Body style={{ lineHeight: 22 }}>
            Günün sonunda bas: o günkü konuşmalarını okur, altı alanda puan verir, eksiklerini kendi cümlelerinle gösterip yerine ne diyebileceğini yazar ve görev verir.
          </Body>
          {isToday && pending ? <Muted style={{ lineHeight: 18 }}>{pending} kayıt hâlâ yazıya çevriliyor; bitince rapor daha doğru olur.</Muted> : null}
          {missed ? <Muted style={{ lineHeight: 18 }}>Raporu çıkmamış {missed} gün daha var; onlar da sırayla üretilecek.</Muted> : null}
          <Button label={`${isToday ? 'Bugünü' : 'Bu günü'} değerlendir${missed ? ` (+${missed} gün)` : ''}`} onPress={make} />
        </Card>
      ) : null}
      {error ? <Muted style={{ color: colors.coral, lineHeight: 19 }}>{error}</Muted> : null}
      {r && !isToday && !step && !param ? (
        <Button label="Bugünü değerlendir" onPress={() => router.setParams({ day: String(today) })} />
      ) : null}

      {r && !step ? (
        <>
          <Card tone="raised" style={{ gap: 8 }}>
            <Body style={{ lineHeight: 23 }}>{r.summary}</Body>
            {r.followUp ? (
              <>
                <Label>GÖREVLERİN NASIL GİTTİ</Label>
                <Body style={{ lineHeight: 22, color: colors.text2 }}>{r.followUp}</Body>
              </>
            ) : null}
          </Card>

          <Strengths items={r.strengths ?? []} />

          {r.areas.map((a) => <AreaCard key={a.key} a={a} diction={r.diction} />)}

          <Button label="Yeniden değerlendir" kind="ghost" onPress={make} />
        </>
      ) : null}

      {!step ? <Tasks /> : null}

      <Habits day={day} />

      <Card>
        <Label>İLERLEME · SON 10 GÜN</Label>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {AREA_KEYS.map((k) => (
            <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: k === trend }} onPress={() => setTrend(k)} style={[s.chip, k === trend && { backgroundColor: AREA_COLOR[k] }]}>
              <Text style={[s.chipText, k === trend && { color: colors.onAccent }]}>{AREA_TITLE[k]}</Text>
            </Pressable>
          ))}
        </Row>
        <ScoreChart days={scores.map((d) => ({ day: d.day, values: [d[trend]] }))} series={[{ label: AREA_TITLE[trend], color: AREA_COLOR[trend], max: 10 }]} />
      </Card>
    </Screen>
  );
}

const s = StyleSheet.create({
  nav: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  navText: { color: colors.text, fontSize: 22, fontFamily: fonts.semi },
  areaTitle: { color: colors.text, fontFamily: fonts.semi, fontSize: 18 },
  score: { fontFamily: fonts.display, fontSize: 24 },
  listTitle: { fontFamily: fonts.semi, fontSize: 13 },
  bullet: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22 },
  task: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 4 },
  box: { marginTop: 1, width: 22, height: 22, borderRadius: 7, borderWidth: 2, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.accent },
  quote: { color: colors.text, fontFamily: fonts.displaySemi, fontSize: 15, lineHeight: 21, fontStyle: 'italic' },
  issue: { gap: 4, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: colors.lineStrong },
  toneHead: { color: colors.text, fontFamily: fonts.semi, fontSize: 13 },
  habit: { color: colors.text, fontFamily: fonts.semi, fontSize: 14 },
  habitN: { color: colors.text, fontFamily: fonts.display, fontSize: 18 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 32 },
  bar: { flex: 1, borderRadius: 2 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.raised },
  chipText: { color: colors.text2, fontFamily: fonts.semi, fontSize: 12 },
});
