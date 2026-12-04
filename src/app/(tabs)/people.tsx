import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Avatar, Empty, Icon, Muted, Screen, Tag, Title, formatDuration, icons } from '../../components/ui';
import { useQuery } from '../../db/db';
import { PersonRow, people, unnamedVoices } from '../../db/queries';
import { colors, fonts } from '../../theme';

function tag(p: PersonRow) {
  if (p.tense > 0 && p.tense / p.conversations >= 0.34) return <Tag text="Gerginlik var" tone="warn" />;
  if (p.tense === 0 && p.conversations >= 3) return <Tag text="Uyumlu" tone="good" />;
  return <Tag text="Nötr" />;
}

export default function People() {
  const list = useQuery(() => people());
  const voices = useQuery(() => unnamedVoices());

  return (
    <Screen bottom={false}>
      <View style={{ marginTop: 8 }}>
        <Muted style={{ fontSize: 14 }}>Bu hafta</Muted>
        <Title>Kişiler</Title>
      </View>

      {voices.length ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${voices.length} ses henüz adsız, dinle ve adlandır`}
          onPress={() => router.push({ pathname: '/name-voice', params: { trackId: voices[0].trackId } })}
          style={({ pressed }) => [s.voices, pressed && { opacity: 0.7 }]}
        >
          <View style={{ flexDirection: 'row' }}>
            {['#2A2A33', '#34343F', '#3E3E4A'].map((c, i) => (
              <View key={c} style={[s.ghost, { backgroundColor: c, marginLeft: i ? -10 : 0 }]} />
            ))}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{voices.length >= 30 ? '30+' : voices.length} ses henüz adsız</Text>
            <Muted style={{ marginTop: 2 }}>Dinle ve kim olduğunu söyle</Muted>
          </View>
          <Icon d={icons.chevron} color={colors.text2} size={18} />
        </Pressable>
      ) : null}

      {list.length === 0 ? (
        <Empty
          title="Henüz kimseyi adlandırmadın"
          body="Bir konuşmada konuşmacının simgesine dokunarak ya da buradaki adsız sesler kartından seslere isim verebilirsin. İsim verdiğin kişiler burada haftalık özetleriyle görünür."
        />
      ) : (
        list.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            onPress={() => router.push(`/person/${p.id}`)}
            style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}
          >
            <Avatar name={p.name} color={p.color} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.title, { fontSize: 16 }]} numberOfLines={1}>{p.name}</Text>
              <Muted style={{ marginTop: 2 }} numberOfLines={1}>
                {p.conversations ? `${formatDuration(p.talkMs)} · ${p.conversations} konuşma` : 'Bu hafta konuşma yok'}
              </Muted>
            </View>
            {tag(p)}
          </Pressable>
        ))
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  voices: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.raised },
  ghost: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.raised },
  title: { color: colors.text, fontFamily: fonts.semi, fontSize: 15 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
});
