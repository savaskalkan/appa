import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Icon, Label, Muted, Row, Title, icons } from '../../components/ui';
import { SourceCard, useClipPlayer } from '../../components/clip-player';
import { useQuery } from '../../db/db';
import { currentThread, deleteThread, messages, openThread, startNewThread, threads } from '../../db/chat';
import { NoteRow, dayStart, DAY_MS, notes, todos } from '../../db/queries';
import { deleteNotes, notesToTodos, toggleNote } from '../../db/store';
import { askQuestion, useRuntime } from '../../services/runtime';
import { colors, fonts } from '../../theme';

type Tab = 'chat' | 'notes' | 'todos';
const TABS: { key: Tab; label: string }[] = [
  { key: 'chat', label: 'Sohbet' },
  { key: 'notes', label: 'Notlar' },
  { key: 'todos', label: 'Yapılacaklar' },
];

const SUGGESTIONS = ['Bu hafta neye söz verdim?', 'Bugün kiminle ne konuştum?', 'Dün Elif ne demişti?'];

const SOURCE: Record<string, string> = { assistant: 'asistan', conversation: 'konuşmadan', manual: 'elle', coach: 'günlük rapordan' };
const shortDate = (t: number) => new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });

function dueLabel(due: number | null) {
  if (!due) return null;
  const today = dayStart();
  if (due === today) return 'bugün';
  if (due === today + DAY_MS) return 'yarın';
  return due < today ? `${shortDate(due)} (geçti)` : shortDate(due);
}

function Check({ on, accent = false }: { on: boolean; accent?: boolean }) {
  return (
    <View style={[s.box, on ? (accent ? { backgroundColor: colors.accent } : s.boxDone) : null]}>
      {on ? <Icon d={icons.check} color={colors.onAccent} size={14} stroke={3} /> : null}
    </View>
  );
}

function Notes() {
  const list = useQuery(notes);
  const [selected, setSelected] = useState<Set<number> | null>(null);
  const toggle = (id: number) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };
  const ids = [...(selected ?? [])];
  const remove = () =>
    Alert.alert(`${ids.length} not silinsin mi?`, 'Bu geri alınamaz.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: () => (deleteNotes(ids), setSelected(null)) },
    ]);

  if (!list.length) {
    return <Muted style={{ lineHeight: 20 }}>"appa, not al: ..." dediğinde ya da bir konuşmada söz verdiğinde burada görünür.</Muted>;
  }
  return (
    <>
      <Row style={{ justifyContent: 'space-between' }}>
        <Muted>{selected ? `${ids.length} seçili` : `${list.length} not`}</Muted>
        <Pressable accessibilityRole="button" onPress={() => setSelected(selected ? null : new Set())} hitSlop={8}>
          <Text style={s.link}>{selected ? 'Vazgeç' : 'Seç'}</Text>
        </Pressable>
      </Row>
      {list.map((n) => (
        <Pressable
          key={n.id}
          accessibilityRole={selected ? 'checkbox' : undefined}
          accessibilityState={selected ? { checked: selected.has(n.id) } : undefined}
          onPress={selected ? () => toggle(n.id) : undefined}
          onLongPress={selected ? undefined : () => setSelected(new Set([n.id]))}
          style={[s.note, selected?.has(n.id) && { borderColor: colors.accent }]}
        >
          {selected ? <Check on={selected.has(n.id)} accent /> : null}
          <View style={{ flex: 1 }}>
            <Body>{n.text}</Body>
            <Label style={{ marginTop: 3, letterSpacing: 0, fontFamily: fonts.body }}>
              {shortDate(n.created_at)} · {SOURCE[n.source] ?? n.source}
            </Label>
          </View>
        </Pressable>
      ))}
      {selected ? (
        <View style={{ gap: 10 }}>
          <Button label={`Yapılacaklara ekle (${ids.length})`} onPress={() => (notesToTodos(ids), setSelected(null))} disabled={!ids.length} />
          <Button label={`Sil (${ids.length})`} kind="danger" onPress={remove} disabled={!ids.length} />
        </View>
      ) : (
        <Muted style={{ lineHeight: 19 }}>Yapılacaklara taşımak ya da silmek için "Seç"e bas veya bir nota basılı tut.</Muted>
      )}
    </>
  );
}

function Todos() {
  const list = useQuery(todos);
  const remove = (n: NoteRow) =>
    Alert.alert('Silinsin mi?', n.text, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: () => deleteNotes([n.id]) },
    ]);
  if (!list.length) {
    return (
      <Muted style={{ lineHeight: 20 }}>
        Notlardan seçtiklerin burada toplanır. Günlük raporun görevleri raporun kendi sayfasında.
      </Muted>
    );
  }
  return (
    <>
      {list.map((n) => (
        <Pressable
          key={n.id}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: !!n.done }}
          onPress={() => toggleNote(n.id)}
          onLongPress={() => remove(n)}
          style={s.note}
        >
          <Check on={!!n.done} />
          <View style={{ flex: 1 }}>
            <Body style={{ color: n.done ? colors.text3 : colors.text, textDecorationLine: n.done ? 'line-through' : 'none' }}>{n.text}</Body>
            <Label style={{ marginTop: 3, letterSpacing: 0, fontFamily: fonts.body }}>
              {[dueLabel(n.due_at), SOURCE[n.source] ?? n.source].filter(Boolean).join(' · ')}
            </Label>
          </View>
        </Pressable>
      ))}
      <Muted style={{ lineHeight: 19 }}>Silmek için basılı tut.</Muted>
    </>
  );
}

function Threads({ onPick }: { onPick: () => void }) {
  const list = useQuery(threads);
  const current = useQuery(currentThread);
  const remove = (id: number, title: string) =>
    Alert.alert('Sohbet silinsin mi?', title, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: () => deleteThread(id) },
    ]);
  if (!list.length) return <Muted>Henüz kayıtlı sohbet yok.</Muted>;
  return (
    <>
      {list.map((t) => (
        <Pressable
          key={t.id}
          accessibilityRole="button"
          onPress={() => (openThread(t.id), onPick())}
          onLongPress={() => remove(t.id, t.title)}
          style={[s.note, t.id === current && { borderColor: colors.accent }]}
        >
          <View style={{ flex: 1 }}>
            <Body numberOfLines={2}>{t.title}</Body>
            <Label style={{ marginTop: 3, letterSpacing: 0, fontFamily: fonts.body }}>
              {shortDate(t.updated_at)} · {t.n} soru
            </Label>
          </View>
          <Icon d={icons.chevron} color={colors.text3} size={16} />
        </Pressable>
      ))}
      <Muted style={{ lineHeight: 19 }}>Silmek için basılı tut.</Muted>
    </>
  );
}

export default function Ask() {
  const rt = useRuntime();
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'chat');
  const [showThreads, setShowThreads] = useState(false);
  const [text, setText] = useState('');
  const thread = useQuery(() => messages(currentThread()));
  const player = useClipPlayer();
  const scroll = useRef<ScrollViewInstance>(null);
  const busy = rt.assistant === 'thinking';

  useEffect(() => {
    if (params.tab) setTab(params.tab);
  }, [params.tab]);

  const send = (q: string) => {
    if (!q.trim() || busy) return;
    setText('');
    setShowThreads(false);
    askQuestion(q, false);
  };

  const chatList = tab === 'chat' && showThreads;

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={84}>
        <View style={s.header}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Title>Sor</Title>
            {tab === 'chat' ? (
              <Row gap={16}>
                <Pressable accessibilityRole="button" onPress={() => setShowThreads(!showThreads)} hitSlop={8}>
                  <Text style={s.link}>{showThreads ? 'Kapat' : 'Sohbetler'}</Text>
                </Pressable>
                {thread.length ? (
                  <Pressable accessibilityRole="button" onPress={() => (startNewThread(), setShowThreads(false))} hitSlop={8}>
                    <Text style={s.link}>Yeni sohbet</Text>
                  </Pressable>
                ) : null}
              </Row>
            ) : null}
          </Row>
          <View style={s.tabs} accessibilityRole="tablist">
            {TABS.map((t) => (
              <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: tab === t.key }} onPress={() => setTab(t.key)} style={[s.tab, tab === t.key && s.tabOn]}>
                <Text style={[s.tabText, tab === t.key && { color: colors.text }]}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <ScrollView
          ref={scroll}
          contentContainerStyle={s.body}
          onContentSizeChange={() => tab === 'chat' && !showThreads && scroll.current?.scrollToEnd({ animated: true })}
          keyboardShouldPersistTaps="handled"
        >
          {tab === 'notes' ? (
            <Notes />
          ) : tab === 'todos' ? (
            <Todos />
          ) : chatList ? (
            <Threads onPick={() => setShowThreads(false)} />
          ) : (
            <>
              {!thread.length && !busy ? (
                <View style={{ gap: 10 }}>
                  <Muted style={{ lineHeight: 20 }}>Konuşmaların hakkında sor. Cevabın altında dayandığı anlar çıkar, dokununca o anı dinlersin.</Muted>
                  {SUGGESTIONS.map((q) => (
                    <Pressable key={q} accessibilityRole="button" onPress={() => send(q)} style={s.chip}>
                      <Text style={s.chipText}>{q}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {thread.map((x) => (
                <View key={x.at} style={{ gap: 8 }}>
                  <View style={s.me}>
                    <Body>{x.question}</Body>
                  </View>
                  <View style={s.bot}>
                    <Body style={{ fontSize: 16, lineHeight: 24 }}>{x.answer}</Body>
                    {x.sources.map((src) => <SourceCard key={src.lineId} source={src} player={player} />)}
                  </View>
                </View>
              ))}
              {busy ? (
                <View style={[s.bot, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
                  <ActivityIndicator color={colors.accent} />
                  <Muted>{rt.heard ? `"${rt.heard}" için konuşmalarına bakıyorum` : 'Düşünüyorum'}</Muted>
                </View>
              ) : null}
              {player.error ? <Muted style={{ color: colors.coral }}>{player.error}</Muted> : null}
            </>
          )}
        </ScrollView>

        {tab === 'chat' && !chatList ? (
          <Row style={s.inputBar}>
            <TextInput
              value={text}
              onChangeText={setText}
              onSubmitEditing={() => send(text)}
              placeholder="Konuşmaların hakkında sor"
              placeholderTextColor={colors.text3}
              returnKeyType="send"
              style={s.input}
              multiline
              blurOnSubmit
            />
            {text.trim() ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Gönder" onPress={() => send(text)} style={s.send}>
                <Icon d="M5 12h14M13 6l6 6-6 6" color={colors.onAccent} size={20} stroke={2.4} />
              </Pressable>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel="Sesle sor" onPress={() => router.push('/assistant')} style={s.send}>
                <Icon d={icons.mic} color={colors.onAccent} size={20} stroke={2.2} />
              </Pressable>
            )}
          </Row>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingTop: 16, gap: 12 },
  body: { padding: 20, gap: 16, paddingBottom: 24 },
  link: { color: colors.accent, fontFamily: fonts.semi, fontSize: 14 },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 14, backgroundColor: colors.surface },
  tab: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.lineStrong },
  tabText: { color: colors.text3, fontFamily: fonts.semi, fontSize: 14 },
  chip: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: colors.lineStrong, paddingHorizontal: 14 },
  chipText: { color: colors.text, fontFamily: fonts.medium, fontSize: 14 },
  me: { alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: colors.raised, borderRadius: 18, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  bot: { alignSelf: 'stretch', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, borderBottomLeftRadius: 6, padding: 14, gap: 10 },
  inputBar: { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg, alignItems: 'flex-end' },
  input: { flex: 1, maxHeight: 120, minHeight: 44, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.lineStrong, color: colors.text, fontFamily: fonts.body, fontSize: 15, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  box: { marginTop: 2, width: 22, height: 22, borderRadius: 7, borderWidth: 2, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  boxDone: { backgroundColor: colors.lineStrong, borderColor: colors.lineStrong },
});
