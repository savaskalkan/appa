import { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Avatar, Back, Body, Button, Card, Empty, H2, Label, ListLink, Muted, Row, Screen, Stat, Title, formatDuration, time } from '../../components/ui';
import { useQuery } from '../../db/db';
import { personReport } from '../../db/queries';
import { personConversations, personFirstHeard } from '../../db/queries-people';
import { renamePerson } from '../../db/store';
import { deletePerson } from '../../db/store-voice';
import { colors, fonts } from '../../theme';

const TENSE = 0.34;
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const shortDate = (t: number) => new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });

// A short, local reading of the numbers. Worded as a signal to notice, never as a verdict.
function note(name: string, r: ReturnType<typeof personReport>, rising: boolean) {
  if (!r.conversations) return 'Bu kişiyle henüz kayıtlı bir konuşma yok. Sesini konuşmalarda adlandırdıkça burada bir tablo oluşur.';
  const parts: string[] = [];
  if (rising) parts.push(`Son iki haftada ${name} ile konuşmalarında gerginlik daha sık görünüyor.`);
  const perConv = r.interruptions / r.conversations;
  if (r.interruptions >= 3 && perConv >= 1) {
    parts.push(`${name} ile konuşurken sözün sık kesiliyor, konuşma başına ortalama ${perConv.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} kez.`);
  }
  const total = r.mineMs + r.theirsMs;
  if (total > 60_000 && r.mineMs / total > 0.7) parts.push(`Konuşmaların çoğunda sen konuşuyorsun. ${name} için daha çok alan açmayı deneyebilirsin.`);
  if (total > 60_000 && r.mineMs / total < 0.3) parts.push(`Konuşmalarınızda ${name} daha çok konuşuyor, sen daha çok dinliyorsun.`);
  if (!parts.length) return 'Konuşmalarınız dengeli görünüyor ve belirgin bir gerginlik işareti yok.';
  return `${parts.join(' ')} Bu bir yargı değil, dikkat etmen için bir sinyal.`;
}

export default function Person() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const r = useQuery(() => personReport(id));
  const convs = useQuery(() => personConversations(id));
  const firstHeard = useQuery(() => personFirstHeard(id));
  const [editing, setEditing] = useState<string | null>(null);

  const p = r.person;
  if (!p) return <Screen><Back label="Kişiler" /><Empty title="Kişi bulunamadı" body="Silinmiş olabilir." /></Screen>;

  const rename = () => {
    if (Platform.OS === 'ios') {
      Alert.prompt('İsmi değiştir', undefined, (name) => name.trim() && renamePerson(id, name), 'plain-text', p.name);
    } else {
      setEditing(p.name);
    }
  };
  const remove = () =>
    Alert.alert(`${p.name} silinsin mi?`, 'Kişi ve ses izi silinir. Konuşmaların kalır; onun satırları isimsiz konuşmacı olarak görünür.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: () => {
          router.back();
          deletePerson(id);
        },
      },
    ]);
  const saveEdit = () => {
    if (editing?.trim()) renamePerson(id, editing);
    setEditing(null);
  };

  const total = r.mineMs + r.theirsMs;
  const minePct = total ? Math.round((100 * r.mineMs) / total) : 0;
  const recent = avg(r.weeks.slice(4));
  const earlier = avg(r.weeks.slice(0, 4));
  const rising = recent > 0 && recent - earlier > 0.15;
  const trend = r.weeks.every((w) => w === 0)
    ? { text: 'Görülmedi', color: colors.text3 }
    : rising
      ? { text: 'Artıyor', color: colors.coral }
      : earlier - recent > 0.15
        ? { text: 'Azalıyor', color: colors.mint }
        : { text: 'Sabit', color: colors.text2 };

  return (
    <Screen>
      <Back label="Kişiler" />

      <Row gap={14}>
        <Avatar name={p.name} color={p.color} size={64} />
        <View style={{ flex: 1 }}>
          {editing !== null ? (
            <TextInput
              value={editing}
              onChangeText={setEditing}
              onSubmitEditing={saveEdit}
              onBlur={saveEdit}
              autoFocus
              returnKeyType="done"
              accessibilityLabel="İsim"
              style={s.input}
            />
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel={`${p.name}, ismi değiştir`} onPress={rename} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Title style={{ fontSize: 32 }} numberOfLines={1}>{p.name}</Title>
            </Pressable>
          )}
          <Muted style={{ fontSize: 14, marginTop: 2 }}>{firstHeard ? `İlk kez ${shortDate(firstHeard)} duyuldu` : 'Henüz duyulmadı'}</Muted>
        </View>
      </Row>

      <Row>
        <Stat value={formatDuration(r.theirsMs)} label="konuştu" />
        <Stat value={String(r.conversations)} label="konuşma" />
        <Stat value={String(r.interruptions)} label="sözünü kesti" color={r.interruptions ? colors.coral : undefined} />
      </Row>

      {total ? (
        <Card style={{ gap: 10 }}>
          <Text style={s.cardTitle}>Konuşma payı</Text>
          <View style={s.split}>
            <View style={{ flex: r.mineMs, backgroundColor: colors.accent }} />
            <View style={{ flex: r.theirsMs, backgroundColor: p.color }} />
          </View>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={[s.pct, { color: colors.accent }]}>Sen %{minePct}</Text>
            <Text style={[s.pct, { color: p.color }]}>{p.name} %{100 - minePct}</Text>
          </Row>
        </Card>
      ) : null}

      <Card>
        <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={s.cardTitle}>Gerginlik, son 6 hafta</Text>
          <Text style={[s.pct, { color: trend.color, fontFamily: fonts.bold }]}>{trend.text}</Text>
        </Row>
        <View
          style={s.bars}
          accessible
          accessibilityLabel={`Haftalık gerginlik: ${r.weeks.map((w) => `%${Math.round(w * 100)}`).join(', ')}`}
        >
          {r.weeks.map((w, i) => (
            <View key={i} style={{ flex: 1, height: Math.max(6, w * 72), borderRadius: 6, backgroundColor: w >= TENSE ? colors.coral : colors.lineStrong }} />
          ))}
        </View>
      </Card>

      <Card tone="raised" style={{ gap: 8 }}>
        <Label style={{ color: colors.accent }}>APPA'NIN NOTU</Label>
        <Body style={{ lineHeight: 23 }}>{note(p.name, r, rising)}</Body>
      </Card>

      {convs.length ? (
        <>
          <H2>Son konuşmalar</H2>
          {convs.map((c) => (
            <ListLink
              key={c.id}
              title={c.title ?? 'Konuşma'}
              subtitle={`${shortDate(c.started_at)} ${time(c.started_at)} · ${formatDuration(c.ended_at - c.started_at)}`}
              onPress={() => router.push(`/conversation/${c.id}`)}
            />
          ))}
        </>
      ) : null}

      <Button label="Kişiyi sil" kind="danger" onPress={remove} />
    </Screen>
  );
}

const s = StyleSheet.create({
  cardTitle: { color: colors.text2, fontFamily: fonts.semi, fontSize: 14 },
  split: { flexDirection: 'row', height: 12, gap: 2, borderRadius: 6, overflow: 'hidden' },
  pct: { fontFamily: fonts.semi, fontSize: 13 },
  bars: { height: 72, flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  input: { minHeight: 52, borderRadius: 14, borderWidth: 2, borderColor: colors.accent, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 14, fontFamily: fonts.display, fontSize: 26 },
});
