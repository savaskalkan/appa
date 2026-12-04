import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Back, Body, Button, Card, Icon, Label, Screen, Title, icons, time } from '../../components/ui';
import { getKv, setKv, useQuery } from '../../db/db';
import { recordingCount } from '../../db/queries-settings';
import { retryFailedRecordings } from '../../db/store';
import { hasVoiceprint } from '../../db/store-voice';
import { backupConfigured } from '../../services/backup';
import { runPipeline } from '../../services/pipeline';
import { useRuntime } from '../../services/runtime';
import { alertsAllowed, requestAlertPermission } from '../../services/alerts';
import { useState } from 'react';
import { MODELS, pref, secret } from '../../services/settings';
import { colors, fonts } from '../../theme';

type SettingRow = { label: string; value: string; href: string };

export default function Settings() {
  const [alerts, setAlerts] = useState(alertsAllowed());
  const rt = useRuntime();
  const data = useQuery(() => ({
    error: getKv('pipeline.error'),
    lastBackup: getKv('backup.lastAt'),
    files: recordingCount(),
    deepgram: !!secret('deepgram'),
    anthropic: !!secret('anthropic'),
    azure: !!secret('azure'),
    pyannote: !!secret('pyannote'),
    model: MODELS.find((m) => m.id === pref.model())?.label ?? pref.model(),
    backup: backupConfigured(),
    voice: hasVoiceprint('me'),
  }));

  const groups: { title: string; rows: SettingRow[] }[] = [
    {
      title: 'MODELLER',
      rows: [
        { label: 'Yazıya çevirme', value: data.deepgram ? 'Deepgram · Türkçe' : 'Anahtar yok', href: '/settings/models' },
        { label: 'Yapay zeka', value: data.anthropic ? data.model : 'Anahtar yok', href: '/settings/models' },
        { label: 'Sesli cevap', value: 'iPhone sesi', href: '/settings/models' },
        { label: 'Diksiyon', value: data.azure ? 'Azure' : 'Anahtar yok', href: '/settings/models' },
        { label: 'Ses izi', value: data.pyannote ? 'pyannoteAI' : 'Anahtar yok', href: '/settings/models' },
        { label: 'Sesini tanıt', value: data.voice ? 'Kayıtlı' : 'Yok', href: '/voice-profile' },
      ],
    },
    {
      title: 'VERİ',
      rows: [
        { label: 'Bulut yedekleme', value: data.backup ? (data.lastBackup ? `Açık · ${time(Number(data.lastBackup))}` : 'Açık') : 'Kapalı', href: '/settings/backup' },
        { label: 'Ham kayıtlar', value: `${data.files} dosya`, href: '/recordings' },
      ],
    },
    { title: 'KOLYE', rows: [{ label: 'Kolye', value: rt.deviceName ?? 'Bağlı değil', href: '/device' }] },
  ];

  const retry = () => {
    setKv('pipeline.error', '');
    retryFailedRecordings();
    runPipeline();
  };

  return (
    <Screen>
      <Back label="Bugün" />
      <Title>Ayarlar</Title>
      {!alerts ? (
        <Card tone="raised">
          <Body>Bildirimler kapalı</Body>
          <Text style={{ color: colors.text2, fontFamily: fonts.body, fontSize: 13, lineHeight: 19 }}>
            Kolyenin pili azalınca ya da 3 saat bağlanmayınca haber veremiyorum. Kayıt kaybını önlemek için aç.
          </Text>
          <Button label="Bildirimlere izin ver" kind="secondary" onPress={async () => setAlerts(await requestAlertPermission())} />
        </Card>
      ) : null}

      {data.error ? (
        <Card style={{ borderColor: '#3A2620' }}>
          <Label style={{ color: colors.coral }}>SON HATA</Label>
          <Body style={{ color: colors.textSoft }}>{data.error}</Body>
          <Button label="Tekrar dene" kind="secondary" onPress={retry} />
        </Card>
      ) : null}

      {groups.map((g) => (
        <View key={g.title} style={{ gap: 6 }}>
          <Label style={{ marginLeft: 4 }}>{g.title}</Label>
          <View style={s.group}>
            {g.rows.map((r, i) => (
              <Pressable
                key={r.label}
                accessibilityRole="button"
                accessibilityLabel={`${r.label}, ${r.value}`}
                onPress={() => router.push(r.href)}
                style={({ pressed }) => [s.row, i > 0 && s.divider, pressed && { opacity: 0.7 }]}
              >
                <Text style={s.label}>{r.label}</Text>
                <Text style={s.value} numberOfLines={1}>{r.value}</Text>
                <Icon d={icons.chevron} color="#5E5B67" size={16} />
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </Screen>
  );
}

const s = StyleSheet.create({
  group: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  label: { flex: 1, color: colors.text, fontFamily: fonts.body, fontSize: 15 },
  value: { flexShrink: 1, color: colors.text3, fontFamily: fonts.body, fontSize: 14 },
});
