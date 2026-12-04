import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import { Back, Button, Card, Empty, Icon, Muted, Row, Screen, Stat, Title, icons } from '../components/ui';
import { useQuery } from '../db/db';
import { DAY_MS, PhraseRow, dayStart, myWords, mySpeakingDays, rankedPhrases } from '../db/queries';
import { setPhraseLearned } from '../db/store';
import { PhraseKind } from '../services/phrases';
import { runPipeline } from '../services/pipeline';
import { secret } from '../services/settings';
import { colors, fonts, radius } from '../theme';

type Item = PhraseRow & { rank: number; perDay: string };

// "günde 2,4" style rate over the days I spoke at all.
const rate = (count: number, days: number) => String(Math.round((10 * count) / Math.max(days, 1)) / 10).replace('.', ',');

function speak(english: string) {
  Speech.stop();
  Speech.speak(english, { language: 'en-US' });
}

function PhraseItem({ item }: { item: Item }) {
  return (
    <View style={[s.row, item.learned && { opacity: 0.45 }]}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <Text style={s.rank}>{item.rank}</Text>
        <View style={{ flex: 1, gap: 6 }}>
          <Row gap={10} style={{ alignItems: 'flex-start' }}>
            <Text style={s.tr}>"{item.text}"</Text>
            <View style={{ alignItems: 'flex-end', marginTop: 3 }}>
              <Text style={s.count}>{item.count} kez</Text>
              <Text style={s.perDay}>günde {item.perDay}</Text>
            </View>
          </Row>
          {item.english ? (
            <Text style={s.en}>"{item.english}"</Text>
          ) : (
            <Muted style={{ fontSize: 15 }}>Çevriliyor...</Muted>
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
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: item.learned }}
              accessibilityLabel="Öğrendim"
              onPress={() => setPhraseLearned(item.kind, item.norm, !item.learned)}
              style={({ pressed }) => [s.action, item.learned && s.actionOn, pressed && { opacity: 0.6 }]}
            >
              <Icon d={icons.check} color={item.learned ? colors.onAccent : colors.text2} size={18} />
              <Text style={[s.actionText, item.learned && { color: colors.onAccent }]}>Öğrendim</Text>
            </Pressable>
          </Row>
        </View>
      </Row>
    </View>
  );
}

export default function Phrases() {
  const [kind, setKind] = useState<PhraseKind>('sentence');
  const [hideLearned, setHideLearned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const rows = useQuery(() => rankedPhrases(kind));
  const hasKey = useQuery(() => !!secret('anthropic'));
  const days = useQuery(mySpeakingDays);
  const today = dayStart();
  const vocab = useQuery(() => ({ today: myWords(today, today + DAY_MS), yesterday: myWords(today - DAY_MS, today) }));

  const ranked: Item[] = rows.map((r, i) => ({ ...r, rank: i + 1, perDay: rate(r.count, days) }));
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
          En çok kurduğun {kind === 'sentence' ? 'cümleler' : 'kalıplar'}, en çoktan aza.{learned ? ` ${learned} tanesini öğrendin.` : ''}
        </Muted>
      </View>

      <Card>
        <Row>
          <Stat value={vocab.today.distinct.toLocaleString('tr-TR')} label="farklı kelime bugün" color={colors.accent} />
          <Stat value={vocab.today.total.toLocaleString('tr-TR')} label="kelime bugün" />
          <Stat value={vocab.yesterday.distinct.toLocaleString('tr-TR')} label="farklı kelime dün" />
        </Row>
      </Card>

      <View style={s.tabs} accessibilityRole="tablist">
        {(['sentence', 'expression'] as const).map((k) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: kind === k }} onPress={() => setKind(k)} style={[s.tab, kind === k && s.tabOn]}>
            <Text style={[s.tabText, kind === k && { color: colors.text }]}>{k === 'sentence' ? 'Cümleler' : 'Kalıplar'}</Text>
          </Pressable>
        ))}
      </View>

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
              ? `${pending} ifade çeviri bekliyor. Çeviri için Ayarlar'a Claude anahtarını eklemen gerekiyor.`
              : tried && !busy
                ? `${pending} ifade hâlâ çevrilmedi. İnternet bağlantını kontrol edip yeniden dene.`
                : `${pending} ifade çeviri bekliyor. Çeviriler arka planda gelir; beklemek istemezsen şimdi al.`}
          </Muted>
          {hasKey ? (
            <Button label={busy ? 'Çevriliyor...' : 'Çevirileri şimdi al'} disabled={busy} onPress={fetchTranslations} />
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
        keyExtractor={(r) => r.norm}
        renderItem={({ item }) => <PhraseItem item={item} />}
        ListHeaderComponent={header}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListEmptyComponent={
          rows.length ? (
            <Empty title="Öğrenmediğin ifade kalmadı" body="Öğrendiklerini yeniden görmek için filtreyi kapat." />
          ) : (
            <Empty
              title={kind === 'sentence' ? 'Henüz tekrar eden cümlen yok' : 'Henüz tekrar eden kalıbın yok'}
              body="Kendi sesin yazıya çevrildikçe kurduğun cümleler sayılır. Bir ifadeyi en az iki kez söylediğinde burada İngilizcesiyle birlikte görünür. Bir konuşmada hangi sesin sen olduğunu işaretlemek listeyi düzeltir."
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
