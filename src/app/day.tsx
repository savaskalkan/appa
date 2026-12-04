import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Back, Body, Button, Empty, Icon, Muted, Row, Screen, Title, formatDuration, icons, longDate, time } from '../components/ui';
import { useQuery } from '../db/db';
import { DAY_MS, dayLines, dayStart, myWords } from '../db/queries';
import { dayFileName, dayTranscriptText } from '../services/backup';
import { colors, fonts } from '../theme';

export default function Day() {
  const from = Number(useLocalSearchParams<{ from?: string }>().from ?? dayStart());
  const all = useQuery(() => dayLines(from));
  const mine = useQuery(() => myWords(from, from + DAY_MS));
  const [search, setSearch] = useState('');
  const q = search.trim().toLocaleLowerCase('tr-TR');
  const lines = q ? all.filter((l) => l.text.toLocaleLowerCase('tr-TR').includes(q)) : all;
  const words = all.reduce((n, l) => n + l.text.split(/\s+/).length, 0);
  const talkMs = all.length ? all[all.length - 1].at - all[0].at : 0;
  const isToday = from >= dayStart();

  const exportText = async () => {
    const file = new File(Paths.cache, `appa-${dayFileName(from)}.txt`);
    file.create({ overwrite: true });
    await file.write(dayTranscriptText(from));
    await Sharing.shareAsync(file.uri, { mimeType: 'text/plain' });
  };

  const go = (delta: number) => router.setParams({ from: String(from + delta * DAY_MS) });

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Back label="Bugün" />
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
        <Title style={{ fontSize: 30 }}>Günün tam metni</Title>
        <Muted style={{ fontSize: 14, marginTop: 6 }}>
          {longDate(from)} · {words.toLocaleString('tr-TR')} kelime{talkMs ? ` · ${formatDuration(talkMs)} aralık` : ''}
        </Muted>
        {mine.total ? (
          <Muted style={{ fontSize: 14, marginTop: 4 }}>
            Sen: {mine.total.toLocaleString('tr-TR')} kelime, {mine.distinct.toLocaleString('tr-TR')} farklı kelime
          </Muted>
        ) : null}
      </View>

      <Button label="Dışa aktar (.txt)" onPress={exportText} disabled={!all.length} />

      <View style={s.search}>
        <Icon d={icons.search} color={colors.text3} size={18} />
        <TextInput value={search} onChangeText={setSearch} placeholder="Bu günün metninde ara" placeholderTextColor={colors.text3} style={s.searchText} />
      </View>

      {lines.length === 0 ? (
        <Empty title={q ? 'Bulunamadı' : 'Bu gün kayıt yok'} body={q ? 'Başka bir kelime dene.' : 'Kolye bu gün kayıt yapmamış ya da kayıtlar henüz yazıya çevrilmemiş.'} />
      ) : (
        lines.map((l, i) => (
          <View key={l.id} style={{ gap: 10 }}>
            {i === 0 || lines[i - 1].conversationId !== l.conversationId ? (
              <Pressable accessibilityRole="link" onPress={() => router.push(`/conversation/${l.conversationId}`)} style={s.sep}>
                <Text style={s.sepText}>{time(l.at)}</Text>
                <View style={s.sepLine} />
              </Pressable>
            ) : null}
            <Body style={{ color: colors.textSoft, lineHeight: 24 }}>
              <Text style={{ fontFamily: fonts.bold, color: l.speaker.color }}>{l.speaker.name}: </Text>
              {l.text}
            </Body>
          </View>
        ))
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  nav: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  navText: { color: colors.text, fontSize: 22, fontFamily: fonts.semi },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  searchText: { flex: 1, color: colors.text, fontFamily: fonts.body, fontSize: 15 },
  sep: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 28 },
  sepText: { color: colors.text3, fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6 },
  sepLine: { flex: 1, height: 1, backgroundColor: colors.line },
});
