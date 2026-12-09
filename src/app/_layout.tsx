import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, BricolageGrotesque_600SemiBold, BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { colors } from '../theme';
import { startRuntime } from '../services/runtime';
import { pref } from '../services/settings';

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (pref.onboarded()) startRuntime();
  }, []);

  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}>
        <Stack.Screen name="name-voice" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.75] }} />
        <Stack.Screen name="assistant" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="cards" options={{ gestureEnabled: false }} />
      </Stack>
    </SafeAreaProvider>
  );
}
