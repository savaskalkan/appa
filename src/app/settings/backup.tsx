import { useState } from 'react';
import { Alert, KeyboardAvoidingView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Back, Button, Card, Icon, Label, Muted, Row, Screen, Stat, Tag, Title, time } from '../../components/ui';
import { getKv, useQuery } from '../../db/db';
import { backupPendingCount } from '../../db/queries-settings';
import { backupConfigured, runBackup } from '../../services/backup';
import { pref, secret, setPref, setSecret } from '../../services/settings';
import { colors, fonts } from '../../theme';

const CLOUD = 'M17.5 19a4.5 4.5 0 1 0-1.4-8.8A6 6 0 0 0 4.5 12.5 3.5 3.5 0 0 0 6 19z';

const TOGGLES = [
  { name: 'backupText', label: 'Tam metinler', hint: 'Her günün metni, transcripts/ klasörüne' },
  { name: 'backupAudio', label: 'Ses kayıtları (.ogg)', hint: 'Ham ses, 15 dk parçalar, audio/ klasörüne' },
  { name: 'backupWifiOnly', label: 'Sadece Wi-Fi ile', hint: 'Mobil veriyi harcamaz' },
] as const;

const host = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

export default function Backup() {
  const data = useQuery(() => ({
    url: secret('supabaseUrl'),
    key: secret('supabaseKey'),
    configured: backupConfigured(),
    lastAt: getKv('backup.lastAt'),
    pending: backupPendingCount(),
    prefs: { backupText: pref.backupText(), backupAudio: pref.backupAudio(), backupWifiOnly: pref.backupWifiOnly() },
  }));
  const [url, setUrl] = useState(data.url ?? '');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = url.trim() !== (data.url ?? '') || !!key.trim();

  const save = async () => {
    await setSecret('supabaseUrl', url);
    if (key.trim()) await setSecret('supabaseKey', key);
    setKey('');
  };

  const backupNow = async () => {
    setBusy(true);
    try {
      await runBackup(true);
    } catch (e) {
      Alert.alert('Yedek alınamadı', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
      <Screen>
        <Back label="Ayarlar" />
        <Title style={{ fontSize: 30 }}>Bulut yedekleme</Title>

        <Card style={{ padding: 18, gap: 14, borderRadius: 22 }}>
          <Row gap={12}>
            <View style={s.icon}><Icon d={CLOUD} color={colors.mint} /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.title}>Senin Supabase projen</Text>
              <Muted numberOfLines={1} style={{ marginTop: 2 }}>{data.url ? host(data.url) : 'Henüz bağlanmadı'}</Muted>
            </View>
            {data.configured ? <Tag text="Bağlı" tone="good" /> : null}
          </Row>
          <Row>
            <Stat value={data.lastAt ? time(Number(data.lastAt)) : '-'} label="son yedek" />
            <Stat value={String(data.pending)} label="bekleyen" />
          </Row>
        </Card>

        <Card>
          <Muted style={{ lineHeight: 19 }}>
            Dosyalar projendeki gizli "appa" kovasına gider: ses kayıtları audio/, günlük metinler transcripts/ klasörüne. Kova yoksa ilk yedekte oluşturulur.
          </Muted>
          <Label>PROJE ADRESİ</Label>
          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder="https://xxxx.supabase.co"
            placeholderTextColor={colors.text3}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel="Supabase proje adresi"
            style={s.input}
          />
          <Label>SERVICE ROLE / SECRET ANAHTAR</Label>
          <TextInput
            value={key}
            onChangeText={setKey}
            placeholder={data.key ? `${data.key.slice(0, 3)}••••${data.key.slice(-4)}` : 'sb_secret_...'}
            placeholderTextColor={data.key ? colors.text2 : colors.text3}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Supabase gizli anahtar"
            style={s.input}
          />
          {dirty ? <Button label="Kaydet" kind="secondary" onPress={save} /> : null}
        </Card>

        <View style={s.group}>
          {TOGGLES.map((t, i) => (
            <View key={t.name} style={[s.toggle, i > 0 && s.divider]}>
              <View style={{ flex: 1 }}>
                <Text style={s.toggleLabel}>{t.label}</Text>
                <Muted style={{ fontSize: 12, marginTop: 2 }}>{t.hint}</Muted>
              </View>
              <Switch
                value={data.prefs[t.name]}
                onValueChange={(v) => setPref(t.name, v ? '1' : '0')}
                trackColor={{ true: colors.accent, false: colors.lineStrong }}
                thumbColor={colors.text}
                accessibilityLabel={t.label}
              />
            </View>
          ))}
        </View>

        <Button label={busy ? 'Yedekleniyor' : 'Şimdi yedekle'} onPress={backupNow} disabled={busy || !data.configured} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontFamily: fonts.semi, fontSize: 16 },
  input: { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line, color: colors.text, fontFamily: fonts.body, fontSize: 14 },
  group: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 20, overflow: 'hidden' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 8 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  toggleLabel: { color: colors.text, fontFamily: fonts.body, fontSize: 15 },
});
