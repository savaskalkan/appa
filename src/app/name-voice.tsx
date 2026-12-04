import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Button, Empty, Icon, Muted, Tag, formatDuration, icons } from '../components/ui';
import { useQuery } from '../db/db';
import { allPeople } from '../db/queries';
import { voiceDetail } from '../db/queries-people';
import { createPerson, rebuildPhrases, setTrackMe, setTrackPerson } from '../db/store';
import { hasVoiceprint } from '../db/store-voice';
import { secret } from '../services/settings';
import { enrollFromTrack } from '../services/voiceid';
import { colors, fonts, radius } from '../theme';

export default function NameVoice() {
  const { trackId } = useLocalSearchParams<{ trackId: string }>();
  const voice = useQuery(() => (trackId ? voiceDetail(trackId) : null));
  const people = useQuery(() => allPeople());
  const voiceId = useQuery(() => {
    const t = voice?.track;
    const label = t?.is_me ? 'me' : t?.person_id ? `person:${t.person_id}` : null;
    return { key: !!secret('pyannote'), known: !!label && hasVoiceprint(label) };
  });
  const [name, setName] = useState('');
  const player = useAudioPlayer();
  const status = useAudioPlayerStatus(player);
  const [playing, setPlaying] = useState<{ id: number; end: number } | null>(null);

  // Stop at the end of the sample line instead of running on through the recording.
  useEffect(() => {
    if (playing && status.currentTime >= playing.end) {
      player.pause();
      setPlaying(null);
    }
  }, [status.currentTime, playing, player]);

  if (!voice) return <View style={s.sheet}><Empty title="Ses bulunamadı" body="Kayıt silinmiş ya da yeniden yazıya çevrilmiş olabilir." /></View>;
  const { track } = voice;

  const play = (u: (typeof voice.samples)[number]) => {
    if (playing?.id === u.id) {
      player.pause();
      return setPlaying(null);
    }
    player.replace(u.uri);
    player.seekTo(Math.max(0, (u.start_at - u.rec_start) / 1000));
    player.play();
    setPlaying({ id: u.id, end: (u.end_at - u.rec_start) / 1000 });
  };

  // First naming of a voice also makes its voiceprint, so later recordings recognize it on their own.
  const learnVoice = (label: string) => {
    if (!voiceId.key || hasVoiceprint(label)) return;
    enrollFromTrack(track.id, label).catch((e) => console.warn('Ses izi alınamadı:', e instanceof Error ? e.message : e));
  };

  const assign = (personId: number) => {
    setTrackPerson(track.id, personId);
    learnVoice(`person:${personId}`);
    if (track.is_me) rebuildPhrases(); // these lines no longer count as my phrases
    router.back();
  };
  const saveNew = () => {
    const clean = name.trim();
    const existing = people.find((p) => p.name.toLocaleLowerCase('tr-TR') === clean.toLocaleLowerCase('tr-TR'));
    assign(existing?.id ?? createPerson(clean));
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.surface }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <View>
        <Text style={s.title}>Bu ses kim?</Text>
        <Muted style={{ fontSize: 14, marginTop: 6 }}>
          {voice.conversations} konuşmada, toplam {formatDuration(track.talk_ms)} duyuldu.
        </Muted>
      </View>
      {track.is_me ? <Tag text="Şu an: Sen" tone="accent" /> : track.person_name ? <Tag text={`Şu an: ${track.person_name}`} /> : null}
      {voiceId.known ? <Muted>Ses izi kayıtlı: bundan sonra otomatik tanınır</Muted> : null}

      {voice.samples.map((u) => (
        <View key={u.id} style={s.sample}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playing?.id === u.id ? 'Durdur' : 'Örneği dinle'}
            onPress={() => play(u)}
            style={s.play}
          >
            <Icon d={playing?.id === u.id ? icons.pause : icons.play} fill={colors.onAccent} size={16} />
          </Pressable>
          <Text style={s.quote} numberOfLines={3}>"{u.text}"</Text>
        </View>
      ))}

      <Button label="Bu benim" kind="secondary" disabled={!!track.is_me} onPress={() => { setTrackMe(track.id); learnVoice('me'); router.back(); }} />

      {people.length ? (
        <View style={s.chips}>
          {people.map((p) => {
            const on = p.id === track.person_id;
            return (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Bu ses ${p.name}`}
                onPress={() => assign(p.id)}
                style={[s.chip, on && { backgroundColor: colors.accent, borderColor: colors.accent }]}
              >
                <View style={[s.dot, { backgroundColor: p.color }]} />
                <Text style={[s.chipText, on && { color: colors.onAccent }]}>{p.name}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        <Text style={s.label}>Yeni isim</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Örneğin Elif"
          placeholderTextColor={colors.text3}
          returnKeyType="done"
          onSubmitEditing={() => name.trim() && saveNew()}
          accessibilityLabel="Yeni isim"
          style={[s.input, name ? { borderColor: colors.accent } : null]}
        />
      </View>

      <Muted style={{ lineHeight: 19 }}>
        Konuşmacılar her kayıt dosyasında ayrı ayrı ayırt edilir. Kaydettiğinde bu kayıttaki sesin {voice.lines} satırı bu isimle etiketlenir;
        {voiceId.key ? ' sesin izi de alınır, sonraki kayıtlarda bu kişi otomatik tanınır.' : ' başka kayıtlarda aynı kişiyi yeniden adlandırman gerekebilir.'}
      </Muted>
      <Button label="Kaydet" disabled={!name.trim()} onPress={saveNew} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  sheet: { padding: 20, paddingTop: 24, gap: 16, backgroundColor: colors.surface },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 26 },
  sample: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.raised },
  play: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.lilac, alignItems: 'center', justifyContent: 'center' },
  quote: { flex: 1, color: colors.textSoft, fontFamily: fonts.body, fontSize: 14, lineHeight: 21 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong },
  dot: { width: 10, height: 10, borderRadius: 5 },
  chipText: { color: colors.text, fontFamily: fonts.medium, fontSize: 14 },
  label: { color: colors.text2, fontFamily: fonts.semi, fontSize: 13 },
  input: { minHeight: 52, borderRadius: 14, borderWidth: 2, borderColor: colors.lineStrong, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 14, fontFamily: fonts.medium, fontSize: 17 },
});
