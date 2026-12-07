import { addDays, eachDayOfInterval, format, isSameDay, startOfDay, subDays } from 'date-fns';
import { useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { PressableScale } from '@/components/ui/PressableScale';
import { colors, radii, spacing } from '@/constants/theme';
import { toDateKey } from '@/utils/schedule';

const DAYS_BEFORE = 7;
const DAYS_AFTER = 21;
const DAY_WIDTH = 60;

/** A horizontal row of days around today, used to pick a day on the Schedule tab. */
export function DateStrip({ selected, now, onSelect }: { selected: Date; now: Date; onSelect: (date: Date) => void }) {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const days = useMemo(
    () => eachDayOfInterval({ start: subDays(startOfDay(now), DAYS_BEFORE), end: addDays(startOfDay(now), DAYS_AFTER) }),
    // Rebuilt once per day rather than on every clock tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toDateKey(now)],
  );

  const selectedIndex = days.findIndex((day) => isSameDay(day, selected));
  const firstScroll = useRef(true);

  // Keeps the chosen day in view, including when it was picked on the calendar.
  useEffect(() => {
    if (selectedIndex < 0) return;
    const animated = !firstScroll.current;
    firstScroll.current = false;
    const timer = setTimeout(
      () => scrollRef.current?.scrollTo({ x: Math.max(0, (selectedIndex - 1) * DAY_WIDTH), animated }),
      60,
    );
    return () => clearTimeout(timer);
  }, [selectedIndex]);

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.stripScroll}
      contentContainerStyle={styles.strip}
    >
      {days.map((day) => {
        const active = isSameDay(day, selected);
        const isToday = isSameDay(day, now);
        return (
          <PressableScale
            key={day.toISOString()}
            accessibilityLabel={format(day, 'EEEE, MMMM d')}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(day)}
            style={[styles.stripDay, active && styles.stripDayActive]}
          >
            <AppText variant="caption" color={active ? colors.textOnPrimary : colors.textMuted}>
              {format(day, 'EEE')}
            </AppText>
            <AppText variant="h3" color={active ? colors.textOnPrimary : colors.text}>
              {format(day, 'd')}
            </AppText>
            <View style={[styles.todayDot, isToday && { backgroundColor: active ? colors.honey : colors.primary }]} />
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // A ScrollView stretches to fill spare height on phones, which left a large empty gap here.
  stripScroll: { flexGrow: 0 },
  strip: { gap: spacing.xs, paddingVertical: 2 },
  stripDay: {
    width: DAY_WIDTH - spacing.xs,
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    borderRadius: radii.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stripDayActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  todayDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'transparent' },
});
