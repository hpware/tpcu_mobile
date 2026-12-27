import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Status } from '@/components/native';
import { useRegion } from '@/lib/region';
import { SessionProvider, useSession } from '@/providers/session';
import { ThemePreferenceProvider } from '@/providers/theme';

/** A form sheet on iOS. Android's sheets lay forms out poorly, so there it's a regular page. */
function sheet(title: string, detent: number) {
  return Platform.OS === 'ios'
    ? { title: '', presentation: 'formSheet' as const, sheetGrabberVisible: true, sheetAllowedDetents: [detent, 1] }
    : { title };
}

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemePreferenceProvider>
        <SessionProvider>
          <RootNavigator />
        </SessionProvider>
      </ThemePreferenceProvider>
    </SafeAreaProvider>
  );
}

/**
 * While blocked: close sheets and modals (they'd sit above the overlay), again after any
 * navigation such as a deep link, and swallow Android's back button.
 */
const SHEETS = new Set(['/change-password', '/course', '/leave', '/leave-new', '/legacy-password']);

function useBlockedNavigation(blocked: boolean) {
  const pathname = usePathname();
  // One sheet at a time, so pushed screens underneath stay put.
  useEffect(() => {
    if (blocked && SHEETS.has(pathname) && router.canGoBack()) router.back();
  }, [blocked, pathname]);
  useEffect(() => {
    if (!blocked) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [blocked]);
}

// Warm only the route modules. No screen mounts or student queries run here.
async function prepareHome() {
  try {
    await import('./(tabs)/_layout');
    await import('./(tabs)/(home)/index');
  } catch {
    // Let the router handle a load error when the student navigates there.
  }
}

function RootNavigator() {
  const { status } = useSession();
  const { region, recheck } = useRegion();
  useBlockedNavigation(region === 'blocked');
  const scheme = useColorScheme();
  const dark = scheme === 'dark';
  // iOS grouped-list background, so screen transitions match the native forms.
  const background = dark ? '#000000' : '#F2F2F7';
  const base = dark ? DarkTheme : DefaultTheme;
  const [fromLogin, setFromLogin] = useState(false);
  const openingHome = fromLogin && status === 'signedIn';

  useEffect(() => {
    if (status !== 'signedOut') return;
    const task = requestIdleCallback(prepareHome);
    return () => cancelIdleCallback(task);
  }, [status]);

  useEffect(() => {
    if (!openingHome) return;
    // Native screens can skip appearance events if navigation is interrupted.
    const fallback = setTimeout(() => setFromLogin(false), 5000);
    return () => clearTimeout(fallback);
  }, [openingHome]);

  useEffect(() => {
    if (status !== 'booting') SplashScreen.hideAsync();
  }, [status]);

  // The region check doesn't hold up launch: the block screen covers the app once it answers.
  if (status === 'booting') return null;
  const signedIn = status === 'signedIn';

  return (
    <ThemeProvider
      value={{
        ...base,
        colors: { ...base.colors, background },
      }}>
      <StatusBar style="auto" />
      <View style={{ flex: 1 }} importantForAccessibility={region === 'blocked' ? 'no-hide-descendants' : 'auto'}>
        <Stack
          screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}
          screenListeners={{
            transitionEnd: ({ data }) => {
              if (openingHome && !data.closing) setFromLogin(false);
            },
          }}>
          <Stack.Protected guard={signedIn}>
            {/* The tabs draw their own headers. The empty title also keeps the folder name "(tabs)" out of
                back buttons (VoiceOver reads it) and the long-press back menu; iOS says "Back" instead. */}
            <Stack.Screen name="(tabs)" options={{ headerShown: false, title: '', animation: 'none' }} />
            <Stack.Screen name="bill" options={{ title: '繳費單' }} />
            <Stack.Screen name="proof" options={{ title: '繳費證明' }} />
            <Stack.Screen name="discount" options={{ title: '抵免申請' }} />
            <Stack.Screen name="scholarship/[id]" options={{ title: '獎學金' }} />
            <Stack.Screen name="scholarship/document" options={{ title: '申請文件' }} />
            <Stack.Screen name="about" options={{ title: '關於' }} />
            <Stack.Screen name="licenses" options={{ title: '授權條款' }} />
            <Stack.Screen name="campus-map" options={{ title: '校園地圖' }} />
            <Stack.Screen name="license" options={{ title: '授權條款' }} />
            <Stack.Screen name="change-password" options={sheet('變更密碼', 0.75)} />
            <Stack.Screen name="tuition" options={{ title: '學費' }} />
            <Stack.Screen name="mail" options={{ title: '信件' }} />
            <Stack.Screen name="course-search" options={{ title: '開課查詢' }} />
            <Stack.Screen name="timetables" options={{ title: '課表查詢' }} />
            <Stack.Screen name="course" options={sheet('課程資訊', 0.5)} />
            <Stack.Screen name="grades" options={{ title: '成績' }} />
            <Stack.Screen name="curriculum" options={{ title: '課程規劃' }} />
            <Stack.Screen name="absence" options={{ title: '缺曠紀錄' }} />
            <Stack.Screen name="leaves" options={{ title: '請假' }} />
            <Stack.Screen name="leave" options={sheet('假單', 0.8)} />
            <Stack.Screen name="tutor-survey" options={{ title: '導師滿意度調查' }} />
            <Stack.Screen name="evaluations" options={{ title: '教學評量' }} />
            <Stack.Screen name="evaluation" options={{ title: '教學評量' }} />
            <Stack.Screen name="leave-new" options={{ title: '新增假單', presentation: 'modal' }} />
            <Stack.Screen name="rewards" options={{ title: '獎懲' }} />
            <Stack.Screen name="legacy-web" options={{ title: '舊系統' }} />
            <Stack.Screen name="legacy-password" options={sheet('連結舊系統', 0.75)} />
          </Stack.Protected>
          {/* Reachable signed out too: the login screen links here when the portal is down. */}
          <Stack.Screen name="status" options={{ title: '系統狀態' }} />
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen
              name="login"
              options={{ title: '登入', headerShown: false, animation: 'none' }}
              listeners={{ focus: () => setFromLogin(true) }}
            />
          </Stack.Protected>
        </Stack>
        {openingHome ? (
          <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: background, alignItems: 'center', justifyContent: 'center', gap: 12 }]}>
            <ActivityIndicator size="large" color={base.colors.primary} />
            <Text accessibilityLiveRegion="polite" style={{ color: base.colors.text }}>正在開啟首頁…</Text>
          </View>
        ) : null}
      </View>
      {/* Over the stack, so navigation state survives a recheck. Sheets and modals sit above the
          stack, so they're closed while blocked (see useBlockedNavigation). */}
      {region === 'blocked' ? (
        <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: background }]}>
          <Status
            title="僅限在臺灣使用"
            message="學校系統只接受臺灣的網路連線。請連上臺灣的網路，或關閉 VPN 後再試一次。"
            icon="globe.asia.australia"
            actionTitle="再試一次"
            onAction={recheck}
          />
        </View>
      ) : null}
    </ThemeProvider>
  );
}
