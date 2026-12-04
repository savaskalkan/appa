import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Icon } from '../../components/ui';
import { colors, fonts } from '../../theme';
import { pref } from '../../services/settings';

const TABS: Record<string, { label: string; d: string }> = {
  index: { label: 'Bugün', d: 'M3 12h2M7 8v8M11 5v14M15 9v6M19 11v2' },
  people: { label: 'Kişiler', d: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6.5 6.5 0 0 1 3.5 5.5' },
  insights: { label: 'İçgörüler', d: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
  ask: { label: 'Sor', d: 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z' },
};

function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      {state.routes.map((route, i) => {
        const tab = TABS[route.name];
        if (!tab) return null;
        const active = state.index === i;
        const color = active ? colors.accent : colors.text3;
        return (
          <Pressable key={route.key} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => navigateToTab(route.key)} style={s.tab}>
            <Icon d={tab.d} color={color} size={24} />
            <Text style={[s.label, { color }]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  if (!pref.onboarded()) return <Redirect href="/welcome" />;
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="people" />
      <Tabs.Screen name="insights" />
      <Tabs.Screen name="ask" />
    </Tabs>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: '#22222A', paddingTop: 10 },
  tab: { flex: 1, alignItems: 'center', gap: 4, minHeight: 44 },
  label: { fontFamily: fonts.semi, fontSize: 11 },
});
