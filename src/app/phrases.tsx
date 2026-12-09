import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import { Back, Button, Card, Empty, Icon, Muted, Row, Screen, Stat, Title, icons } from '../components/ui';
import { useQuery } from '../db/db';
import { DAY_MS, SentenceItem, dayStart, groupedSentences, myWords, mySpeakingDays, sentencesOfDay } from '../db/queries';
import { setSentenceLearned } from '../db/store';
import { normalize } from '../services/phrases';
import { runPipeline } from '../services/pipeline';
import { secret } from '../services/settings';
import { colors, fonts, radius } from '../theme';

type Item = SentenceItem & { rank: number; countLabel: string; sub: string };

// "günde 2,4" style rate over the days I spoke at all.
const rate = (count: number, days: number) => String(Math.round((10 * count) / Math.max(days, 1)) / 10).replace('.', ',');

function speak(english: string) {
  Speech.stop();
  Speech.speak(english, { language: 'en-US' });
}

function PhraseItem({ item }: { item: Item }) {
  // How I actually said it, when that differs from the corrected sentence.
  const said = item.said.filter((t) => normalize(t) !== normalize(item.text));
  return (
    <View style={[s.row, item.learned && { opacity: 0.45 }]}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <Text style={s.rank}>{item.rank}</Text>
        <View style={{ flex: 1, gap: 6 }}>
          <Row gap={10} style={{ alignItems: 'flex-start' }}>
            <Text style={s.tr}>"{item.text}"</Text>
            <View style={{ alignItems: 'flex-end', marginTop: 3 }}>
              <Text style={s.count}>{item.countLabel}</Text>
              <Text style={s.perDay}>{item.sub}</Text>
            </View>
          </Row>
          {said.length ? (
            <Muted style={{ lineHeight: 18 }}>
              Sen: {said.map((t) => `"${t}"`).join(' · ')}
              {item.variants > item.said.length ? ` · +${item.variants - item.said.length} farklı söyleyiş` : ''}
            </Muted>
          ) : null}
          {item.english ? (
            <Text style={s.en}>"{item.english}"</Text>
          ) : (
            <Muted style={{ fontSize: 15 }}>Düzeltiliyor ve çevriliyor...</Muted>
          )}
          {item.casual && item.casual !== item.english ? <Muted style={{ lineHeight: 18 }}>Daha samimi: "{item.casual}"</Muted> : null}
          <Row style={{ marginTop: 4 }}>
            {item.english ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`İngilizcesini dinle: ${item.english}`}
                onPress={() => speak(item.english!)}
                style={({ pressed }) => [s.action, pressed && { opacity: 0.6 }]}
              >
                <Icon d={icons.speaker} color={colors.accent} size={18} />
                <Text style={s.actionText}>Dinle</Text>
              </Pressable>
            ) : null}
            {item.groupId ? (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: item.learned }}
                accessibilityLabel="Öğrendim"
                onPress={() => setSentenceLearned(item.groupId!, !item.learned)}
                style={({ pressed }) => [s.action, item.learned && s.actionOn, pressed && { opacity: 0.6 }]}
              >
                <Icon d={icons.check} color={item.learned ? colors.onAccent : colors.text2} size={18} />
                <Text style={[s.actionText, item.learned && { color: colors.onAccent }]}>Öğrendim</Text>
              </Pressable>
            ) : null}
          </Row>
        </View>
      </Row>
    </View>
  );
}

export default function Phrases() {
  const [mode, setMode] = useState<'day' | 'all'>('day');
  const [from, setFrom] = useState(dayStart());
  const [hideLearned, setHideLearned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const hasKey = useQuery(() => !!secret('anthropic'));
  const days = useQuery(mySpeakingDays);
  const today = dayStart();
  const vocab = useQuery(() => ({ day: myWords(from, from + DAY_MS), before: myWords(from - DAY_MS, from) }));
  // "That day": the day's sentences, most said that day first. "All days": cumulative, with a per-day rate.
  // Sentences meaning the same thing are one row; the count covers every way I said it.
  const ranked: Item[] = useQuery(() =>
    mode === 'day'
      ? sentencesOfDay(from).map((r, i) => ({ ...r, rank: i + 1, countLabel: `${r.count} kez`, sub: `toplam ${r.total} · günde ${rate(r.total, days)}` }))
      : groupedSentences(200).map((r, i) => ({
          ...r, rank: i + 1, countLabel: `${r.count} kez`,
          sub: r.variants > 1 ? `${r.variants} söyleyiş · günde ${rate(r.count, days)}` : `günde ${rate(r.count, days)}`,
        })),
  );
  const rows = ranked;
  const isToday = from >= today;
  const dayName = isToday ? 'bugün' : from === today - DAY_MS ? 'dün' : new Date(from).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  const data = hideLearned ? ranked.filter((r) => !r.learned) : ranked;
  const pending = rows.filter((r) => !r.english).length;
  const learned = rows.filter((r) => r.learned).length;

  const fetchTranslations = async () => {
    setBusy(true);
    try {
      await runPipeline();
    } finally {
      setBusy(false);
      setTried(true);
    }
  };

  const header = (
    <View style={{ gap: 16, marginBottom: 16 }}>
      <View>
        <Title style={{ fontSize: 30 }}>Kendi cümlelerinle İngilizce</Title>
        <Muted style={{ fontSize: 14, marginTop: 8, lineHeight: 20 }}>
          Kurduğun tam cümlelerin düzeltilmiş hâli, en çoktan aza. Aynı şeyi farklı sözlerle söylediğin cümleler tek sayılır.{learned ? ` ${learned} tanesini öğrendin.` : ''}
        </Muted>
      </View>

      <Card>
        <Row>
          <Stat value={vocab.day.distinct.toLocaleString('tr-TR')} label={`farklı kelime ${dayName}`} color={colors.accent} />
          <Stat value={vocab.day.total.toLocaleString('tr-TR')} label={`kelime ${dayName}`} />
          <Stat value={vocab.before.distinct.toLocaleString('tr-TR')} label="bir önceki gün" />
        </Row>
      </Card>

      <View style={s.tabs} accessibilityRole="tablist">
        {(['day', 'all'] as const).map((k) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: mode === k }} onPress={() => setMode(k)} style={[s.tab, mode === k && s.tabOn]}>
            <Text style={[s.tabText, mode === k && { color: colors.text }]}>{k === 'day' ? 'O gün' : 'Tüm günler'}</Text>
          </Pressable>
        ))}
      </View>

      {mode === 'day' ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Önceki gün" onPress={() => setFrom(from - DAY_MS)} style={s.nav}>
            <Text style={s.navText}>‹</Text>
          </Pressable>
          <Text style={s.dayLabel}>{new Date(from).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Sonraki gün" disabled={isToday} onPress={() => setFrom(from + DAY_MS)} style={s.nav}>
            <Text style={[s.navText, isToday && { color: colors.lineStrong }]}>›</Text>
          </Pressable>
        </Row>
      ) : null}

      {rows.length ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: hideLearned }}
          onPress={() => setHideLearned(!hideLearned)}
          style={[s.filter, hideLearned && s.actionOn]}
        >
          <Icon d={icons.check} color={hideLearned ? colors.onAccent : colors.text3} size={16} />
          <Text style={[s.actionText, { color: hideLearned ? colors.onAccent : colors.text2 }]}>Öğrendiklerimi gizle</Text>
        </Pressable>
      ) : null}

      {pending ? (
        <Card tone="raised">
          <Muted style={{ color: colors.text2, lineHeight: 19 }}>
            {!hasKey
              ? `${pending} cümle düzeltme bekliyor. Bunun için Ayarlar'a Claude anahtarını eklemen gerekiyor.`
              : tried && !busy
                ? `${pending} cümle hâlâ düzeltilmedi. İnternet bağlantını kontrol edip yeniden dene.`
                : `${pending} cümle düzeltme bekliyor. Arka planda gelir; beklemek istemezsen şimdi al.`}
          </Muted>
          {hasKey ? (
            <Button label={busy ? 'Düzeltiliyor...' : 'Şimdi düzelt'} disabled={busy} onPress={fetchTranslations} />
          ) : (
            <Button label="Ayarlar'ı aç" kind="secondary" onPress={() => router.push('/settings')} />
          )}
        </Card>
      ) : null}
    </View>
  );

  return (
    <Screen scroll={false}>
      <Back label="İçgörüler" />
      <FlatList
        style={{ flex: 1 }}
        data={data}
        keyExtractor={(r) => r.key}
        renderItem={({ item }) => <PhraseItem item={item} />}
        ListHeaderComponent={header}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListEmptyComponent={
          rows.length ? (
            <Empty title="Öğrenmediğin ifade kalmadı" body="Öğrendiklerini yeniden görmek için filtreyi kapat." />
          ) : (
            <Empty
              title={mode === 'day' ? 'Bu gün cümle yok' : 'Henüz cümlen yok'}
              body="Kendi sesin yazıya çevrildikçe kurduğun tam cümleler burada İngilizcesiyle birlikte sıralanır."
            />
          )
        }
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        initialNumToRender={8}
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  nav: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  navText: { color: colors.text, fontSize: 22, fontFamily: fonts.semi },
  dayLabel: { color: colors.text, fontFamily: fonts.semi, fontSize: 15 },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 14, backgroundColor: colors.surface },
  tab: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.lineStrong },
  tabText: { color: colors.text3, fontFamily: fonts.semi, fontSize: 14 },
  filter: { alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong },
  row: { padding: 16, borderRadius: radius.card, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  rank: { width: 30, color: colors.text3, fontFamily: fonts.display, fontSize: 17, fontVariant: ['tabular-nums'] },
  tr: { flex: 1, color: colors.text, fontFamily: fonts.displaySemi, fontSize: 17, lineHeight: 22 },
  count: { color: colors.text2, fontFamily: fonts.semi, fontSize: 12 },
  perDay: { color: colors.text3, fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
  en: { color: colors.accent, fontFamily: fonts.semi, fontSize: 17, lineHeight: 23 },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.raised },
  actionOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  actionText: { color: colors.text2, fontFamily: fonts.semi, fontSize: 14 },
});
