import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BearMascot } from '@/components/bear/BearMascot';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { FadeIn } from '@/components/ui/Card';
import { colors, spacing } from '@/constants/theme';
import { useServerSlow } from '@/hooks/useLive';
import { useCareStore } from '@/stores/careStore';
import { useSessionStore } from '@/stores/sessionStore';

const SPLASH_MS = 1300;

/** Animated splash, then routes to the right place for this session. */
export default function SplashGate() {
  const status = useSessionStore((state) => state.status);
  const session = useSessionStore((state) => state.session);
  const needsLiveSetup = useSessionStore((state) => state.needsLiveSetup);
  const retry = useSessionStore((state) => state.retry);
  const enterDemo = useSessionStore((state) => state.enterDemo);
  const onboarded = useCareStore((state) => state.data.onboarding.completed);
  const slow = useServerSlow();
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSplashDone(true), SPLASH_MS);
    return () => clearTimeout(timer);
  }, []);

  if (splashDone && status === 'signedOut') return <Redirect href="/welcome" />;
  if (splashDone && status === 'signedIn') {
    const setUp = session?.kind === 'live' ? !needsLiveSetup : onboarded;
    return <Redirect href={setUp ? '/home' : '/onboarding'} />;
  }

  if (splashDone && status === 'unreachable') {
    return (
      <View style={styles.root}>
        <FadeIn style={styles.center}>
          <BearMascot size={150} mood="sleepy" />
          <AppText variant="h2" align="center">
            Can't reach the Yakap server
          </AppText>
          <AppText color={colors.textMuted} align="center">
            Check your internet connection and try again. Your sign-in is still saved.
          </AppText>
          <View style={styles.actions}>
            <Button label="Try again" icon="refresh-cw" onPress={() => void retry()} />
            <Button label="Use the offline demo instead" variant="secondary" onPress={() => void enterDemo()} />
          </View>
        </FadeIn>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <FadeIn style={styles.center}>
        <BearMascot size={170} mood="happy" />
        <AppText variant="display" color={colors.primaryDark}>
          Yakap Bear
        </AppText>
        <AppText color={colors.textMuted}>Care, in a familiar voice.</AppText>
        {splashDone && slow ? (
          <AppText variant="small" color={colors.textMuted} align="center" style={styles.wake}>
            Waking up the Yakap server. This can take up to a minute.
          </AppText>
        ) : null}
      </FadeIn>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cream, padding: spacing.xl },
  center: { alignItems: 'center', gap: spacing.xs, alignSelf: 'stretch' },
  actions: { alignSelf: 'stretch', gap: spacing.xs, marginTop: spacing.md },
  wake: { marginTop: spacing.md },
});
