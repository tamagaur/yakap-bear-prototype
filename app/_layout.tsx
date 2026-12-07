import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Nunito_800ExtraBold } from '@expo-google-fonts/nunito/800ExtraBold';
import { useFonts } from 'expo-font';
import { router, Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { AppState, LogBox, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { Notice } from '@/components/ui/Bits';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';
import { colors, radii, shadows, spacing } from '@/constants/theme';
import { FeedbackProvider } from '@/contexts/FeedbackContext';
import { useServerSlow } from '@/hooks/useLive';
import { configureNotifications, subscribeToDoseNotifications, syncDoseNotifications } from '@/services/notifications';
import { useCareStore } from '@/stores/careStore';
import { useLiveStore } from '@/stores/liveStore';
import { useSessionStore } from '@/stores/sessionStore';

// Expo Go always prints this notice. Only remote push is limited, and this app uses local reminders.
LogBox.ignoreLogs(['expo-notifications', '[expo-notifications]']);

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_700Bold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
  });
  const bootstrap = useSessionStore((state) => state.bootstrap);
  const ready = fontsLoaded || Boolean(fontError);

  useEffect(() => {
    void bootstrap();
    configureNotifications().catch(() => undefined);
  }, [bootstrap]);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncDoseNotifications(useCareStore.getState().data).catch(() => undefined);
        if (useSessionStore.getState().session?.kind === 'live') useLiveStore.getState().ensureFresh('today', 10_000);
      } else {
        void useCareStore.getState().flush();
      }
    });
    return () => subscription.remove();
  }, []);

  if (!ready) return <View style={styles.root} />;

  return (
    <FeedbackProvider>
      <StatusBar style="dark" />
      <NotificationRouter />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.cream },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="index" options={{ animation: 'fade' }} />
        <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
        <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="medication/edit" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="reminder/[key]" options={{ animation: 'slide_from_bottom' }} />
      </Stack>
      <StorageWarning />
      <ServerWakeBanner />
    </FeedbackProvider>
  );
}

/** Opens the reminder screen when a dose notification is tapped or arrives in the foreground. */
function NotificationRouter() {
  const status = useSessionStore((state) => state.status);
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  useEffect(() => {
    if (status !== 'signedIn') return;
    return subscribeToDoseNotifications({
      onOpened: ({ occurrenceKey }) => {
        // Live reminders open Home, where the server shows whether the bear has logged the dose.
        if (occurrenceKey.startsWith('live:')) router.push('/home');
        else router.push(`/reminder/${occurrenceKey}`);
      },
      onReceived: ({ kind, occurrenceKey }) => {
        if (occurrenceKey.startsWith('live:')) {
          useLiveStore.getState().ensureFresh('today', 0);
          return;
        }
        const { autoPlayVoice } = useCareStore.getState().data.settings;
        // Never interrupt someone who is recording a message.
        if (kind === 'dose' && autoPlayVoice && pathRef.current !== '/voice') {
          router.push(`/reminder/${occurrenceKey}`);
        }
      },
    });
  }, [status]);

  return null;
}

/** Shown while the free server tier wakes up, so a slow first request does not look broken. */
function ServerWakeBanner() {
  const slow = useServerSlow();
  const live = useSessionStore((state) => state.session?.kind === 'live');
  const insets = useSafeAreaInsets();
  if (!slow || !live) return null;
  return (
    <View pointerEvents="none" style={[styles.wake, { top: insets.top + spacing.xs }]} accessibilityLiveRegion="polite">
      <Icon name="loader" size={16} color={colors.honeyDark} />
      <AppText variant="caption" color={colors.text} style={styles.wakeText}>
        Waking up the Yakap server. This can take up to a minute.
      </AppText>
    </View>
  );
}

function StorageWarning() {
  const storageError = useCareStore((state) => state.storageError);
  const clearStorageError = useCareStore((state) => state.clearStorageError);
  if (!storageError) return null;
  return (
    <View style={styles.warning}>
      <Notice icon="alert-triangle" tone="coral" title="Storage problem" message={storageError}>
        <Button compact variant="secondary" label="Dismiss" onPress={clearStorageError} />
      </Notice>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.cream },
  warning: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.xxxl * 3 },
  wake: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.honeySoft,
    ...shadows.soft,
  },
  wakeText: { flex: 1 },
});
