import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { Avatar, Back, Body, Card, Empty, Icon, Label, Muted, Row, Screen, Title, formatDuration, icons, time } from '../../components/ui';
import { useQuery } from '../../db/db';
import { conversation, conversationLines, conversationRecordings } from '../../db/queries';
import { conversationAfat } from '../../db/queries-afat';
import { afetById } from '../../services/afat';
import { PlayButton, useClipPlayer } from '../../components/clip-player';
import { voiceMoodFor } from '../../db/store-voicemood';
import { EMOTION_LABEL, topEmotion } from '../../services/voicemood-core';
import { colors, fonts } from '../../theme';

const MOOD_LABEL: Record<string, string> = { sakin: 'Sakin', neşeli: 'Neşeli', gergin: 'Gergin', yorgun: 'Yorgun', nötr: 'Nötr' };

export default function Conversation() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const conv = useQuery(() => conversation(id));
  const lines = useQuery(() => conversationLines(id));
  const files = useQuery(() => conversationRecordings(id));
  const afat = useQuery(() => conversationAfat(id));
  const voice = useQuery(() => voiceMoodFor(id));
  const [tab, setTab] = useState<'text' | 'summary'>('text');
  const player = useClipPlayer();

  if (!conv) return <Screen><Back label="Bugün" /><Empty title="Konuşma bulunamadı" body="Silinmiş olabilir." /></Screen>;

  const speakers = [...new Map(lines.map((l) => [l.speaker.personId ?? l.speaker.trackId, l.speaker])).values()];


  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Back label="Geri" />
        {files.length ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Ses dosyasını paylaş" onPress={() => Sharing.shareAsync(files[0].uri)} style={s.iconBtn}>
            <Icon d={icons.share} size={20} />
          </Pressable>
        ) : null}
      </Row>

      <View>
        <Title style={{ fontSize: 30 }}>{conv.title ?? 'Konuşma'}</Title>
        <Muted style={{ fontSize: 14, marginTop: 6 }}>
          {time(conv.started_at)} – {time(conv.ended_at)} · {formatDuration(conv.ended_at - conv.started_at)} · {speakers.map((sp) => sp.name).join(', ')}
        </Muted>
      </View>

      {files.length ? <Muted>Bir satırın yanındaki düğmeye dokununca o an çalar.</Muted> : null}
      {player.error ? <Muted style={{ color: colors.coral }}>{player.error}</Muted> : null}

      <View style={s.tabs} accessibilityRole="tablist">
        {(['text', 'summary'] as const).map((t) => (
          <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} onPress={() => setTab(t)} style={[s.tab, tab === t && s.tabOn]}>
            <Text style={[s.tabText, tab === t && { color: colors.text }]}>{t === 'text' ? 'Tam metin' : 'Özet'}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'summary' ? (
        <Card>
          <Label>ÖZET</Label>
          <Body>{conv.summary ?? 'Özet, konuşma bittikten birkaç dakika sonra Claude ile çıkarılır.'}</Body>
          {conv.mood ? <Muted>Ruh hali: {MOOD_LABEL[conv.mood] ?? conv.mood}</Muted> : null}
          {voice?.emotions ? (
            <Muted style={{ color: colors.text2 }}>
              Ses tonu: {EMOTION_LABEL[topEmotion(voice.emotions).emotion]} %{Math.round(100 * topEmotion(voice.emotions).share)}
            </Muted>
          ) : null}
          {voice && voice.energy !== null ? <Muted style={{ color: colors.text2 }}>Enerji: %{Math.round(100 * voice.energy)}</Muted> : null}
          {voice?.error ? <Muted>Ses tonu ölçülemedi: {voice.error}</Muted> : null}
        </Card>
      ) : (
        lines.map((l) => (
          <View key={l.id} style={{ flexDirection: 'row', gap: 12 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${l.speaker.name}, sesi düzenle`}
              onPress={() => router.push({ pathname: '/name-voice', params: { trackId: l.speaker.trackId } })}
            >
              <Avatar name={l.speaker.name} color={l.speaker.color} size={32} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Row gap={8}>
                <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 14 }}>{l.speaker.name}</Text>
                <Muted style={{ fontSize: 12, flex: 1 }}>{time(l.at)}</Muted>
                <PlayButton player={player} lineId={l.id} size={30} />
              </Row>
              <Body style={{ color: colors.textSoft, marginTop: 4, lineHeight: 23 }}>{l.text}</Body>
              {(afat.get(l.id) ?? []).map((f) => (
                <Pressable
                  key={f.id}
                  accessibilityRole="link"
                  onPress={() => router.push({ pathname: '/afet', params: { id: f.afet } })}
                  style={s.afet}
                >
                  <Text style={s.afetName}>{afetById(f.afet)?.name}</Text>
                  <Text style={s.afetNote} numberOfLines={2}>{f.note}</Text>
                  {f.better ? <Text style={s.afetBetter}>Böyle deseydin: {f.better}</Text> : null}
                </Pressable>
              ))}
            </View>
          </View>
        ))
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  iconBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 14, backgroundColor: colors.surface },
  tab: { flex: 1, minHeight: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.lineStrong },
  tabText: { color: colors.text3, fontFamily: fonts.semi, fontSize: 14 },
  afet: { marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: '#2A1C18', borderWidth: 1, borderColor: '#3A2620', gap: 2 },
  afetName: { color: colors.coral, fontFamily: fonts.bold, fontSize: 12 },
  afetNote: { color: colors.text2, fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  afetBetter: { color: colors.mint, fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, marginTop: 4 },
});
