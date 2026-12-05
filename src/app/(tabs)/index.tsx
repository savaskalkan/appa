import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Body, Card, Dot, Empty, H2, Icon, Muted, Row, Screen, Stat, Title, formatDuration, icons, longDate, time } from '../../components/ui';
import { useQuery } from '../../db/db';
import { DAY_MS, dayStart, dayStats, dayTimeline, processingStatus } from '../../db/queries';
import { syncMinutesLeft, useRuntime } from '../../services/runtime';
import { afatTotal } from '../../db/queries-afat';
import { pref, secret } from '../../services/settings';
import { colors, fonts } from '../../theme';

const STATUS: Record<string, string> = {
  connected: 'Kolye', connecting: 'Bağlanıyor', reconnecting: 'Kolye uzakta', scanning: 'Aranıyor', 'bluetooth-off': 'Bluetooth kapalı', idle: 'Kolye yok',
};

const MOOD_LABEL: Record<string, string> = { sakin: 'Sakin', neşeli: 'Neşeli', gergin: 'Gergin', yorgun: 'Yorgun', nötr: 'Nötr' };

export default function Today() {
  const rt = useRuntime();
  const today = dayStart();
  const [from, setFrom] = useState(today);
  const isToday = from >= today;
  const stats = useQuery(() => dayStats(from));
  const timeline = useQuery(() => dayTimeline(from));
  const afat = useQuery(() => (pref.afat() ? afatTotal(from, from + DAY_MS) : null));
  const work = useQuery(processingStatus);
  const noKey = useQuery(() => !secret('deepgram'));
  const moods = stats.conversations.map((c) => c.mood).filter(Boolean) as string[];
  const topMood = moods.sort((a, b) => moods.filter((m) => m === b).length - moods.filter((m) => m === a).length)[0];
  const connected = rt.status === 'connected';

  return (
    <Screen bottom={false}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 8 }}>
        <View>
          <Muted style={{ fontSize: 14 }}>{longDate(from)}</Muted>
          <Row gap={6}>
            <Pressable accessibilityRole="button" accessibilityLabel="Önceki gün" onPress={() => setFrom(from - DAY_MS)} hitSlop={8} style={s.nav}>
              <Text style={s.navText}>‹</Text>
            </Pressable>
            <Title>{isToday ? 'Bugün' : from === today - DAY_MS ? 'Dün' : new Date(from).toLocaleDateString('tr-TR', { weekday: 'long' })}</Title>
            {!isToday ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Sonraki gün" onPress={() => setFrom(from + DAY_MS)} hitSlop={8} style={s.nav}>
                <Text style={s.navText}>›</Text>
              </Pressable>
            ) : null}
          </Row>
        </View>
        <Row>
          <Pressable accessibilityRole="button" onPress={() => router.push('/device')} style={s.chip}>
            <Dot color={connected ? colors.accent : rt.status === 'bluetooth-off' ? colors.danger : colors.text3} />
            <Text style={s.chipText}>{STATUS[rt.status]}{connected && rt.battery !== null ? ` · %${rt.battery}` : ''}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Ayarlar" onPress={() => router.push('/settings')} style={s.iconBtn}>
            <Icon d={icons.gear} color={colors.text2} size={20} />
          </Pressable>
        </Row>
      </Row>

      <Card style={{ borderRadius: 24 }}>
        <Row gap={8} style={{ alignItems: 'baseline' }}>
          <Text style={s.big}>{formatDuration(stats.talkMs)}</Text>
          <Muted style={{ fontSize: 14 }}>konuşma</Muted>
        </Row>
        <View style={s.timeline} accessibilityLabel="Günün zaman çizelgesi">
          {timeline.map((c, i) => <View key={i} style={{ flex: 1, backgroundColor: c }} />)}
        </View>
        <Row style={{ justifyContent: 'space-between' }}>
          {['07', '10', '13', '16', '19', '22'].map((h) => <Muted key={h} style={{ fontSize: 11 }}>{h}</Muted>)}
        </Row>
        <Row>
          <Stat value={String(stats.conversations.length)} label="konuşma" />
          <Stat value={String(stats.people)} label="kişi" />
          <Stat value={topMood ? MOOD_LABEL[topMood] ?? topMood : '-'} label="ruh hali" color={topMood ? colors.accent : undefined} />
        </Row>
      </Card>

      {isToday && (work.files || work.summaries || work.failed || rt.sync) ? (
        <Pressable accessibilityRole="button" onPress={() => router.push(rt.sync ? '/device' : '/recordings')} style={s.work}>
          {noKey && work.files ? null : <ActivityIndicator color={colors.accent} />}
          <View style={{ flex: 1, gap: 2 }}>
            <Body style={{ fontFamily: fonts.semi }}>
              {rt.sync
                ? `Kolyeden aktarılıyor${rt.sync.total ? ` · %${Math.round((100 * rt.sync.done) / rt.sync.total)}` : ''}`
                : work.files
                  ? `${formatDuration(work.audioMs)} kayıt ${noKey ? 'bekliyor' : 'yazıya çevriliyor'}`
                  : work.summaries
                    ? `${work.summaries} konuşmanın özeti hazırlanıyor`
                    : `${work.failed} kayıt yazıya çevrilemedi`}
            </Body>
            <Muted>
              {noKey && work.files
                ? "Deepgram anahtarı yok; Ayarlar'dan ekleyince başlar."
                : work.files || work.summaries
                  ? `Tahminen ${work.etaMinutes} dk. Uygulama açıkken daha hızlı ilerler.`
                  : rt.sync
                    ? `${syncMinutesLeft(rt.sync) ? `Tahminen ${syncMinutesLeft(rt.sync)} dk kaldı. ` : ''}Yarıda kalırsa kaldığı yerden devam eder.`
                    : 'Kayıtlar ekranından tekrar deneyebilirsin.'}
            </Muted>
          </View>
        </Pressable>
      ) : null}

      {afat !== null ? (
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/afat', params: { day: String(from) } })} style={s.row}>
          <Text style={[s.afatN, !afat && { color: colors.mint }]}>{afat}</Text>
          <View style={{ flex: 1 }}>
            <Body style={{ fontFamily: fonts.semi }}>Dilin âfetleri</Body>
            <Muted style={{ marginTop: 2 }}>{afat ? 'Bu günün tespitlerini gör' : 'Bu gün tespit yok'}</Muted>
          </View>
          <Icon d={icons.chevron} color={colors.text2} size={18} />
        </Pressable>
      ) : null}

      <Row style={{ justifyContent: 'space-between' }}>
        <H2>Konuşmalar</H2>
        <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/day', params: { from: String(from) } })} hitSlop={8}>
          <Text style={s.link}>Günün tam metni</Text>
        </Pressable>
      </Row>

      {connected && isToday ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/live')} style={s.live}>
          <Dot color={colors.onAccent} size={10} />
          <Text style={s.liveText}>Dinliyor</Text>
          <Text style={s.liveMeta}>{formatDuration(rt.sessionSeconds * 1000)} bu oturumda</Text>
        </Pressable>
      ) : null}

      {stats.conversations.length === 0 ? (
        <Empty
          title={isToday ? 'Henüz konuşma yok' : 'Bu gün konuşma yok'}
          body="Kolye kaydettikçe 15 dakikalık dosyalar yazıya çevrilir ve konuşmalar burada belirir. Deepgram anahtarını Ayarlar'dan eklemeyi unutma."
        />
      ) : (
        stats.conversations.map((c) => (
          <Pressable key={c.id} accessibilityRole="button" onPress={() => router.push(`/conversation/${c.id}`)} style={s.row}>
            <Text style={s.rowTime}>{time(c.startedAt)}</Text>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Body style={{ fontFamily: fonts.semi }} numberOfLines={1}>{c.title}</Body>
              <Row gap={6} style={{ marginTop: 3 }}>
                <Dot color={c.color} />
                <Muted numberOfLines={1}>{c.people}</Muted>
              </Row>
            </View>
            <Muted style={{ color: colors.text2 }}>{formatDuration(c.endedAt - c.startedAt)}</Muted>
          </Pressable>
        ))
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  nav: { width: 30, height: 36, alignItems: 'center', justifyContent: 'center' },
  navText: { color: colors.text2, fontSize: 28, fontFamily: fonts.semi },
  chip: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  chipText: { color: colors.text, fontFamily: fonts.semi, fontSize: 13 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  big: { color: colors.text, fontFamily: fonts.display, fontSize: 40, letterSpacing: -0.8 },
  timeline: { flexDirection: 'row', height: 28, gap: 2, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.raised },
  link: { color: colors.accent, fontFamily: fonts.semi, fontSize: 14 },
  live: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.accent },
  liveText: { flex: 1, color: colors.onAccent, fontFamily: fonts.bold, fontSize: 15 },
  liveMeta: { color: colors.onAccent, fontFamily: fonts.semi, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  work: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.raised },
  afatN: { width: 34, textAlign: 'center', color: colors.coral, fontFamily: fonts.display, fontSize: 24 },
  rowTime: { width: 44, color: colors.text3, fontFamily: fonts.body, fontSize: 13, fontVariant: ['tabular-nums'] },
});
