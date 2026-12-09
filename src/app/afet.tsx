import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Back, Body, Card, Empty, Label, Muted, Row, Screen, Title } from '../components/ui';
import { Bars } from '../components/bars';
import { PlayButton, useClipPlayer } from '../components/clip-player';
import { useQuery } from '../db/db';
import { DAY_MS, dayStart } from '../db/queries';
import { afatByPerson, afatByTimeOfDay, afatInstances } from '../db/queries-afat';
import { dismissAfat } from '../db/store';
import { afetById } from '../services/afat';
import { colors, fonts } from '../theme';

function periodLabel(from: number, to: number) {
  const days = Math.round((to - from) / DAY_MS);
  if (days <= 1) return from === dayStart() ? 'bugün' : new Date(from).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  return `son ${days} günde`;
}

export default function Afet() {
  const params = useLocalSearchParams<{ id: string; from?: string; to?: string }>();
  const afet = afetById(params.id);
  const [showDismissed, setShowDismissed] = useState(false);
  const to = Number(params.to ?? Date.now());
  const from = Number(params.from ?? to - 30 * DAY_MS);
  const period = periodLabel(from, to);
  const items = useQuery(() => afatInstances(from, to, params.id, showDismissed));
  const people = useQuery(() => afatByPerson(from, to, params.id));
  const times = useQuery(() => afatByTimeOfDay(from, to, params.id));
  const active = items.filter((i) => !i.dismissed).length;
  const player = useClipPlayer();

  if (!afet) return <Screen><Back label="Geri" /><Empty title="Bulunamadı" body="Bu âfet tanımlı değil." /></Screen>;

  return (
    <Screen>
      <Back label="Dilin âfetleri" />
      <View>
        <Title style={{ fontSize: 30 }}>{afet.name}</Title>
        <Muted style={{ fontSize: 14, marginTop: 6 }}>{afet.short} · {period} {active} kez</Muted>
      </View>

      <Card tone="raised">
        <Label>GAZÂLÎ’YE GÖRE</Label>
        <Body>{afet.desc}</Body>
      </Card>

      {active ? (
        <Card>
          <Label>KİMİNLE</Label>
          <Bars rows={people.slice(0, 4).map((p) => ({ label: p.who, n: p.n, color: p.color }))} />
        </Card>
      ) : null}
      {active ? (
        <Card>
          <Label>NE ZAMAN</Label>
          <Bars rows={times.map((t) => ({ label: t.label, n: t.n, color: colors.lilac }))} />
        </Card>
      ) : null}

      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={s.h}>Ne dedin</Text>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: showDismissed }} onPress={() => setShowDismissed(!showDismissed)} hitSlop={8}>
          <Text style={s.link}>{showDismissed ? 'Kaldırılanları gizle' : 'Kaldırılanları göster'}</Text>
        </Pressable>
      </Row>

      {player.error ? <Muted style={{ color: colors.coral }}>{player.error}</Muted> : null}

      {items.length === 0 ? (
        <Empty title="Bu dönemde yok" body="Bu âfete giren bir cümlen tespit edilmedi." />
      ) : (
        items.map((i) => (
          <Card key={i.id} style={i.dismissed ? { opacity: 0.5 } : undefined}>
            <Row gap={12} style={{ alignItems: 'flex-start' }}>
              <Text style={[s.quote, { flex: 1 }]}>"{i.text}"</Text>
              <PlayButton player={player} lineId={i.lineId} />
            </Row>
            <Muted style={{ lineHeight: 19, color: colors.text2 }}>{i.note}</Muted>
            {i.better ? (
              <View style={s.better}>
                <Text style={s.betterLabel}>BÖYLE DESEYDİN</Text>
                <Text style={s.betterText}>{i.better}</Text>
              </View>
            ) : null}
            <Row style={{ justifyContent: 'space-between' }}>
              <Pressable accessibilityRole="link" onPress={() => router.push(`/conversation/${i.conversationId}`)} style={{ flex: 1 }} hitSlop={6}>
                <Muted numberOfLines={1}>
                  {new Date(i.at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {i.title ?? 'Konuşma'}
                </Muted>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => dismissAfat(i.id, !i.dismissed)} style={s.dismiss}>
                <Text style={s.dismissText}>{i.dismissed ? 'Geri al' : 'Yanlış tespit'}</Text>
              </Pressable>
            </Row>
          </Card>
        ))
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  h: { color: colors.text, fontFamily: fonts.semi, fontSize: 17 },
  link: { color: colors.accent, fontFamily: fonts.semi, fontSize: 14 },
  quote: { color: colors.text, fontFamily: fonts.displaySemi, fontSize: 17, lineHeight: 23 },
  better: { gap: 4, padding: 12, borderRadius: 14, backgroundColor: colors.raised, borderLeftWidth: 3, borderLeftColor: colors.mint },
  betterLabel: { color: colors.mint, fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.8 },
  betterText: { color: colors.text, fontFamily: fonts.medium, fontSize: 15, lineHeight: 21 },
  dismiss: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.raised },
  dismissText: { color: colors.text2, fontFamily: fonts.semi, fontSize: 13 },
});
