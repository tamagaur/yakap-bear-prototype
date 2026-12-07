import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { BearMascot, type BearMood } from '@/components/bear/BearMascot';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { FadeIn } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { colors, motion, radii, spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { requestNotificationPermission } from '@/services/notifications';

/** Shared layout pieces for the setup steps, used by both the offline demo and live accounts. */
export function StepBody({ stepKey, children }: { stepKey: number; children: ReactNode }) {
  const progress = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: reducedMotion ? 0 : motion.slow, useNativeDriver: true }).start();
  }, [progress, reducedMotion, stepKey]);

  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [reducedMotion ? 0 : 24, 0] });
  return <Animated.View style={[styles.body, { opacity: progress, transform: [{ translateX }] }]}>{children}</Animated.View>;
}

export function StepDots({ step, total }: { step: number; total: number }) {
  return (
    <View
      pointerEvents="none"
      style={styles.dots}
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${step + 1} of ${total}`}
      accessibilityValue={{ min: 1, max: total, now: step + 1 }}
    >
      {Array.from({ length: total }, (_, index) => (
        <View
          key={index}
          style={[
            styles.dot,
            index < step && styles.dotDone,
            index === step && styles.dotActive,
          ]}
        />
      ))}
    </View>
  );
}

export function StepHeading({ mood, title, subtitle }: { mood?: BearMood; title: string; subtitle?: string }) {
  return (
    <View style={styles.heading}>
      <View style={styles.headingText}>
        <AppText variant="h1" accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? <AppText color={colors.textMuted}>{subtitle}</AppText> : null}
      </View>
      {mood ? <BearMascot size={78} mood={mood} /> : null}
    </View>
  );
}

export function FinishView({ name, onDone }: { name: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Screen contentStyle={styles.finish}>
      <FadeIn style={styles.finishInner}>
        <BearMascot size={220} mood="celebrating" />
        <AppText variant="display" align="center">
          {name === 'Your' ? 'All set!' : `${name}'s bear is ready!`}
        </AppText>
        <AppText color={colors.textMuted} align="center">
          Allow notifications so reminders reach you on time.
        </AppText>
      </FadeIn>
      <Button
        label="Let's go"
        iconRight="arrow-right"
        loading={busy}
        onPress={() => {
          setBusy(true);
          requestNotificationPermission()
            .catch(() => undefined)
            .finally(onDone);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  dots: {
    position: 'absolute',
    top: 0,
    left: 72,
    right: 72,
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dot: { width: 8, height: 8, borderRadius: radii.pill, backgroundColor: colors.borderStrong },
  dotDone: { backgroundColor: colors.primary, opacity: 0.45 },
  dotActive: { width: 26, backgroundColor: colors.primary },
  body: { gap: spacing.lg },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  headingText: { flex: 1, gap: spacing.xxs },
  finish: { justifyContent: 'space-between', paddingTop: spacing.xxxl },
  finishInner: { alignItems: 'center', gap: spacing.sm },
});
