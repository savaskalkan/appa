import { ReactNode, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Back, Button, Card, Muted, Row, Screen, Title } from '../../components/ui';
import { useQuery } from '../../db/db';
import { verifyAnthropicKey } from '../../services/claude';
import { verifyDeepgramKey } from '../../services/deepgram';
import { verifyAzureKey } from '../../services/diction';
import { runPipeline } from '../../services/pipeline';
import { MODELS, SecretName, pref, secret, setPref, setSecret } from '../../services/settings';
import { colors, fonts, radius } from '../../theme';

const mask = (key: string) => `${key.slice(0, 3)}••••${key.slice(-4)}`;
// These services have no cheap key check; a wrong key shows up as an error on the first analysis.
const noCheck = async () => true;

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <Text style={s.sectionTitle}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.accent, false: colors.lineStrong }} thumbColor={colors.bg} />
    </Row>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      hitSlop={4}
      style={[s.chip, on && { backgroundColor: colors.accent, borderColor: colors.accent }]}
    >
      <Text style={[s.chipText, on && { color: colors.onAccent }]}>{label}</Text>
    </Pressable>
  );
}

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <Card style={{ gap: 10, paddingVertical: 14 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={s.sectionTitle}>{title}</Text>
        <Muted style={{ fontSize: 12 }}>{hint}</Muted>
      </Row>
      {children}
    </Card>
  );
}

// A plain (not secret) setting typed as text, saved when editing ends.
function PrefField({ name, placeholder, label }: { name: 'azureEndpoint' | 'azureRegion'; placeholder: string; label: string }) {
  const saved = useQuery(() => pref[name]());
  const [text, setText] = useState(saved);
  return (
    <View style={s.keyRow}>
      <TextInput
        value={text}
        onChangeText={setText}
        onEndEditing={() => setPref(name, text.trim())}
        placeholder={placeholder}
        placeholderTextColor={colors.text3}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        accessibilityLabel={label}
        style={s.input}
      />
    </View>
  );
}

function KeyField({ name, verify, placeholder, recheck = false }: { name: SecretName; verify: (key: string) => Promise<boolean>; placeholder: string; recheck?: boolean }) {
  const saved = useQuery(() => secret(name));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);

  // Re-check a saved key when the screen opens, so a key saved before checks existed can't look valid.
  useEffect(() => {
    if (!saved || !recheck) return;
    verify(saved).then((ok) => setInvalid(!ok)).catch(() => {});
  }, [saved, verify, recheck]);

  const save = async () => {
    const key = text.trim();
    setBusy(true);
    try {
      if (await verify(key)) {
        await setSecret(name, key);
        setText('');
        setInvalid(false);
      } else setInvalid(true);
    } catch {
      Alert.alert('Doğrulanamadı', 'İnternet bağlantını kontrol edip tekrar dene.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={s.keyRow}>
        <TextInput
          value={text}
          onChangeText={(v) => {
            setText(v);
            setInvalid(false);
          }}
          placeholder={saved ? mask(saved) : placeholder}
          placeholderTextColor={saved ? colors.text2 : colors.text3}
          secureTextEntry
          textContentType="none"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={`${placeholder} anahtarı`}
          style={s.input}
        />
        {invalid ? (
          <Text style={[s.status, { color: colors.coral }]}>Geçersiz</Text>
        ) : saved ? (
          <Text style={[s.status, { color: colors.mint }]}>Doğrulandı</Text>
        ) : null}
      </View>
      {text.trim() ? <Button label={busy ? 'Doğrulanıyor' : 'Kaydet'} onPress={save} disabled={busy} /> : null}
    </View>
  );
}

export default function Models() {
  const onboarding = useLocalSearchParams<{ onboarding?: string }>().onboarding === '1';
  const model = useQuery(() => pref.model());
  const hasDeepgram = useQuery(() => !!secret('deepgram'));
  const live = useQuery(() => pref.live());
  const voiceMood = useQuery(() => pref.voiceMood());

  const finish = () => {
    setPref('onboarded', '1');
    runPipeline();
    router.replace('/');
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
      <Screen>
        {onboarding ? <Muted style={s.step}>ADIM 3 / 3</Muted> : <Back label="Ayarlar" />}
        <View>
          <Title style={{ fontSize: 30 }}>Modeller ve anahtarlar</Title>
          <Muted style={{ fontSize: 14, marginTop: 6 }}>Anahtarlar yalnızca bu telefonun kasasında (Keychain) durur.</Muted>
        </View>

        <Section title="Yazıya çevirme" hint="Türkçe, konuşmacı ayrımı dahil">
          <Row gap={6}><Chip label="Deepgram nova-3" on /></Row>
          <KeyField name="deepgram" verify={verifyDeepgramKey} placeholder="Deepgram" />
        </Section>

        <Section title="Yapay zeka" hint="özet, rapor, asistan">
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {MODELS.map((m) => <Chip key={m.id} label={m.label} on={model === m.id} onPress={() => setPref('model', m.id)} />)}
          </Row>
          <Muted>Varsayılan Claude Opus 5; daha ucuz istersen Haiku.</Muted>
          <KeyField name="anthropic" verify={verifyAnthropicKey} placeholder="Anthropic" />
        </Section>

        <Section title="Sesli cevap" hint="asistanın sesi">
          <Row gap={6}><Chip label="iPhone sesi (ücretsiz)" on /></Row>
          <View style={s.keyRow}>
            <Text style={[s.input, { paddingVertical: 0 }]}>Anahtar gerekmiyor</Text>
          </View>
        </Section>

        <Section title="Canlı dinleme ve appa" hint="Deepgram anahtarıyla">
          <Toggle label='Anlık metin ve "appa" ile çağırma' value={live} onChange={(v) => setPref('live', v ? '1' : '0')} />
          <Muted style={{ lineHeight: 19 }}>
            Sadece biri konuşurken ses Deepgram'ın canlı servisine akar, sessizlik gönderilmez. Dakikası yaklaşık 0,005 $; yazıya çevirme ücretine ek gelir.
          </Muted>
        </Section>

        <Section title="Diksiyon" hint="Azure: telaffuz puanı + gpt-audio tonlama">
          <PrefField name="azureEndpoint" placeholder="https://kaynak-adi.openai.azure.com" label="Azure kaynak adresi" />
          <PrefField name="azureRegion" placeholder="Bölge, örn. swedencentral" label="Azure bölgesi" />
          <KeyField name="azure" verify={verifyAzureKey} recheck placeholder="Azure AI kaynak anahtarı" />
          <Muted style={{ lineHeight: 19 }}>
            Azure'da bir AI Services kaynağı aç ve gpt-audio-1.5 modelini dağıt. Kaynağın adresini ve bölgesini yaz, Keys and Endpoint sayfasındaki KEY 1'i yapıştır.
          </Muted>
        </Section>

        <Section title="Ses izi" hint="pyannoteAI, kişileri sesinden tanır">
          <KeyField name="pyannote" verify={noCheck} placeholder="pyannoteAI" />
          <Muted style={{ lineHeight: 19 }}>
            Sesini tanıttığında ve bir sesi adlandırdığında ses izi çıkarılır; sonraki kayıtlarda sen ve tanıdığın kişiler otomatik etiketlenir.
          </Muted>
          <Button label="Sesini tanıt" kind="secondary" onPress={() => router.push('/voice-profile')} />
        </Section>

        <Section title="Ses tonu" hint="Behavioral Signals, duygu ve enerji">
          <KeyField name="bsCid" verify={noCheck} placeholder="Müşteri kimliği (cid)" />
          <KeyField name="bsToken" verify={noCheck} placeholder="Behavioral Signals" />
          <Toggle label="Sesimden duygu ve enerji ölç" value={voiceMood} onChange={(v) => setPref('voiceMood', v ? '1' : '0')} />
          <Muted style={{ lineHeight: 19 }}>
            Her konuşmadan sadece senin sesinden en fazla 60 saniyelik örnek gönderilir. Dakikası 0,10 $, yani konuşma başına en fazla yaklaşık 0,10 $.
          </Muted>
        </Section>

        {onboarding ? (
          <View style={{ gap: 10, marginTop: 8 }}>
            <Muted style={{ lineHeight: 19 }}>
              Deepgram anahtarı şart. Claude anahtarı isteğe bağlı; eklemezsen konuşmalar yine yazıya çevrilir ama özet ve asistan çalışmaz. İstediğin zaman Ayarlar'dan ekleyebilirsin.
            </Muted>
            <Button label="Bitir" onPress={finish} disabled={!hasDeepgram} />
          </View>
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  step: { marginTop: 8, fontFamily: fonts.semi, letterSpacing: 0.8 },
  sectionTitle: { color: colors.text, fontFamily: fonts.semi, fontSize: 15 },
  chip: { minHeight: 36, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong, paddingHorizontal: 12 },
  chipText: { color: colors.text, fontFamily: fonts.semi, fontSize: 13 },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  input: { flex: 1, color: colors.text2, fontFamily: 'Menlo', fontSize: 14, paddingVertical: 10 },
  status: { fontFamily: fonts.bold, fontSize: 12 },
});
