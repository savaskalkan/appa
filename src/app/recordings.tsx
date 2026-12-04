import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { wavClip } from '../services/playback';
import * as Sharing from 'expo-sharing';
import { Back, Button, Card, Dot, Empty, Icon, Muted, Row, Screen, Tag, Title, formatDuration, icons, time } from '../components/ui';
import { useQuery } from '../db/db';
import { RecordingRow, dayStart, recordingTotals, recordings } from '../db/queries';
import { reprocessAllRecordings, retryFailedRecordings } from '../db/store';
import { runPipeline } from '../services/pipeline';
import { flushRecording, useRuntime } from '../services/runtime';
import { colors, fonts } from '../theme';

const STATUS: Record<string, { text: string; tone: 'muted' | 'warn' }> = {
  pending: { text: 'Sırada', tone: 'muted' },
  transcribing: { text: 'Yazıya çevriliyor', tone: 'muted' },
  error: { text: 'Hata', tone: 'warn' },
};

const label = (t: number) =>
  t >= dayStart() ? time(t) : `${new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} ${time(t)}`;

export default function Recordings() {
  const rows = useQuery(() => recordings());
  const rt = useRuntime();
  const player = useAudioPlayer();
  const status = useAudioPlayerStatus(player);
  const [current, setCurrent] = useState<string | null>(null);
  const today = rows.filter((r) => r.started_at >= dayStart()).length;
  const failed = rows.some((r) => r.status === 'error');

  const toggle = async (r: RecordingRow) => {
    if (current === r.id) {
      if (status.playing) player.pause();
      else {
        if (status.didJustFinish || (status.duration && status.currentTime >= status.duration)) player.seekTo(0);
        player.play();
      }
      return;
    }
    setCurrent(r.id);
    // iOS may not play Ogg Opus; decode the whole file to WAV first (cached).
    player.replace(await wavClip(r.uri, 0, r.duration_ms + 1000));
    player.play();
  };

  const reprocess = () => {
    const all = recordingTotals();
    Alert.alert(
      'Tüm kayıtlar yeniden yazıya çevrilsin mi?',
      `${all.files} dosya, yaklaşık ${Math.round(all.ms / 60_000)} dakika ses. Deepgram bu sesi yeniden faturalar ve ses izi her kelimeyi doğru kişiye bağlar. ` +
        'Konuşmalar, özetler ve tespitler baştan oluşur; uygulama açıkken birkaç saat sürebilir. Sohbetlerin, notların ve raporların kalır.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Yeniden işle', onPress: () => (reprocessAllRecordings(), runPipeline()) },
      ],
    );
  };

  const retry = () => {
    retryFailedRecordings();
    runPipeline();
  };

  const renderItem = ({ item: r }: { item: RecordingRow }) => {
    const playing = current === r.id && status.playing;
    const st = STATUS[r.status];
    return (
      <View style={s.row}>
        <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Duraklat' : `${label(r.started_at)} kaydını dinle`} onPress={() => toggle(r)} style={[s.play, playing && { backgroundColor: colors.accent }]}>
          <Icon d={playing ? icons.pause : icons.play} fill={playing ? colors.onAccent : colors.text} size={14} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Row gap={8}>
            <Text style={s.name}>{label(r.started_at)}</Text>
            {st ? <Tag text={st.text} tone={st.tone} /> : null}
          </Row>
          <Muted>{formatDuration(r.duration_ms)} · {r.source === 'device' ? 'Kolyeden' : 'Canlı'}</Muted>
          {r.status === 'error' && r.error ? <Muted style={{ color: colors.coral }} numberOfLines={2}>{r.error}</Muted> : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Paylaş" onPress={() => Sharing.shareAsync(r.uri)} style={s.share}>
          <Icon d={icons.share} color={colors.text2} size={18} />
        </Pressable>
      </View>
    );
  };

  return (
    <Screen scroll={false} bottom={false}>
      <Back label="Geri" />
      <View>
        <Title style={{ fontSize: 30 }}>Ham kayıtlar</Title>
        <Muted style={{ fontSize: 14, marginTop: 6 }}>15 dakikalık ses parçaları (.ogg) · bugün {today} dosya</Muted>
      </View>

      {rt.status === 'connected' ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', padding: 14 }}>
          <Dot color={colors.accent} size={10} />
          <View style={{ flex: 1 }}>
            <Text style={s.name}>Şu an yazılıyor</Text>
            <Muted style={{ marginTop: 2 }}>Kolyeden canlı kayıt</Muted>
          </View>
          <Pressable accessibilityRole="button" onPress={flushRecording} style={s.small}>
            <Text style={s.smallText}>Dosyayı kapat</Text>
          </Pressable>
        </Card>
      ) : null}

      {failed ? <Button label="Hatalıları tekrar dene" kind="secondary" onPress={retry} /> : null}
      {rows.length ? <Button label="Tümünü yeniden yazıya çevir" kind="ghost" onPress={reprocess} /> : null}

      <FlatList
        style={{ flex: 1, marginHorizontal: -20 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }}
        data={rows}
        keyExtractor={(r) => r.id}
        renderItem={renderItem}
        extraData={[current, status.playing]}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={<Empty title="Henüz kayıt yok" body="Kolye bağlıyken canlı kayıt 15 dakikalık dosyalara bölünür ve burada görünür." />}
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#1F1F27' },
  play: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  name: { color: colors.text, fontFamily: fonts.semi, fontSize: 15, fontVariant: ['tabular-nums'] },
  share: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  small: { minHeight: 44, borderRadius: 12, backgroundColor: colors.lineStrong, paddingHorizontal: 12, justifyContent: 'center' },
  smallText: { color: colors.text, fontFamily: fonts.semi, fontSize: 13 },
});
