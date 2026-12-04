// Plays a moment of a recording (a transcript line or an assistant source) and reports which one is playing.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Icon, Muted, icons } from './ui';
import { AudioRef, lineAudio } from '../db/queries';
import { wavClip } from '../services/playback';
import type { Source } from '../services/assistant';
import { colors, fonts } from '../theme';

export function useClipPlayer() {
  const player = useAudioPlayer();
  const status = useAudioPlayerStatus(player);
  const [current, setCurrent] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status.didJustFinish) setCurrent(null);
  }, [status.didJustFinish]);

  const toggle = async (key: string, ref: AudioRef | null) => {
    if (current === key && status.playing) {
      player.pause();
      setCurrent(null);
      return;
    }
    if (!ref) return setError('Bu satırın ses dosyası yok.');
    setError(null);
    setLoading(key);
    try {
      player.replace(await wavClip(ref.uri, ref.fromMs, ref.toMs));
      player.play();
      setCurrent(key);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(null);
    }
  };

  return {
    playLine: (lineId: number) => toggle(`line:${lineId}`, lineAudio(lineId)),
    isPlaying: (lineId: number) => current === `line:${lineId}` && status.playing,
    isLoading: (lineId: number) => loading === `line:${lineId}`,
    error,
  };
}

export type ClipPlayer = ReturnType<typeof useClipPlayer>;

export function PlayButton({ player, lineId, size = 36 }: { player: ClipPlayer; lineId: number; size?: number }) {
  const playing = player.isPlaying(lineId);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={playing ? 'Durdur' : 'Bu anı dinle'}
      onPress={() => player.playLine(lineId)}
      hitSlop={6}
      style={[s.play, { width: size, height: size, borderRadius: size / 2 }, playing && { backgroundColor: colors.accent }]}
    >
      {player.isLoading(lineId) ? (
        <ActivityIndicator size="small" color={colors.accent} />
      ) : (
        <Icon d={playing ? icons.pause : icons.play} fill={playing ? colors.onAccent : colors.text} size={size * 0.4} />
      )}
    </Pressable>
  );
}

export function SourceCard({ source, player }: { source: Source; player: ClipPlayer }) {
  return (
    <View style={s.source}>
      <PlayButton player={player} lineId={source.lineId} />
      <Pressable accessibilityRole="link" onPress={() => router.push(`/conversation/${source.conversationId}`)} style={{ flex: 1, gap: 2 }}>
        <Text style={s.meta} numberOfLines={1}>
          <Text style={{ color: source.color }}>{source.speaker}</Text>
          {' · '}
          {new Date(source.at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
        </Text>
        <Muted numberOfLines={2} style={{ color: colors.text2, lineHeight: 18 }}>{source.text}</Muted>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  play: { backgroundColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  source: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, backgroundColor: colors.raised },
  meta: { color: colors.text3, fontFamily: fonts.semi, fontSize: 12 },
});
