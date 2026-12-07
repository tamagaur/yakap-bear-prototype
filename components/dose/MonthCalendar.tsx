import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { STATUS_META } from '@/components/ui/Bits';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { colors, radii, spacing, TOUCH_TARGET } from '@/constants/theme';
import { useCareData } from '@/hooks/useCareData';
import { haptics } from '@/services/haptics';
import type { DoseStatus } from '@/types/models';
import { getDayMarker, getOccurrencesForDate, toDateKey, type DayMarker } from '@/utils/schedule';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const LEGEND: DoseStatus[] = ['taken', 'late', 'missed', 'skipped', 'away'];
const RING_GAP = 8;

/** The status color a day's circle is filled with, or null for days still to come or with no doses. */
function fillFor(marker: DayMarker): string | null {
  return marker !== 'none' && LEGEND.includes(marker) ? STATUS_META[marker].color : null;
}

/** How many doses fall on a day, for planning ahead. */
function CountBadge({ count, past }: { count: number; past: boolean }) {
  return (
    <View style={styles.markerSpace}>
      {count > 0 ? (
        <View style={[styles.countBadge, past && styles.countBadgePast]}>
          <AppText variant="caption" color={past ? colors.textMuted : colors.primaryDark} style={styles.countText}>
            {count}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

function Marker({ marker }: { marker: DayMarker }) {
  return (
    <View style={styles.markerSpace}>
      {marker === 'none' ? null : <View style={[styles.markerDot, { backgroundColor: STATUS_META[marker].color }]} />}
    </View>
  );
}

/** A date whose circle is filled with its status color, ringed when selected or today. */
function PlannerDay({
  label,
  marker,
  isSelected,
  isToday,
  size,
}: {
  label: string;
  marker: DayMarker;
  isSelected: boolean;
  isToday: boolean;
  size: number;
}) {
  const fill = fillFor(marker);
  const ring = size + RING_GAP;
  const ringColor = isSelected ? colors.text : isToday ? colors.honey : 'transparent';
  return (
    <View style={[styles.ring, { width: ring, height: ring, borderRadius: ring / 2, borderColor: ringColor }]}>
      <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }, fill ? { backgroundColor: fill } : null]}>
        <AppText variant="smallBold" color={fill ? colors.textOnPrimary : isToday ? colors.primaryDark : colors.text}>
          {label}
        </AppText>
      </View>
    </View>
  );
}

interface MonthCalendarProps {
  month: Date;
  selected: Date;
  now: Date;
  onSelect: (date: Date) => void;
  onMonthChange: (date: Date) => void;
  monthRate: number | null;
  /**
   * "status" puts a small colored dot under each day (History).
   * "planner" fills each day's circle with its status color and shows how many doses it has (Schedule).
   */
  variant?: 'status' | 'planner';
  /** When given, shows a Today button whenever today is not the selected day. */
  onToday?: () => void;
  /**
   * Day markers keyed "YYYY-MM-DD", for data that comes from the Yakap server.
   * When left out, markers come from the offline demo's care plan.
   */
  markers?: Record<string, { marker: DayMarker; count: number }>;
}

export function MonthCalendar({
  month,
  selected,
  now,
  onSelect,
  onMonthChange,
  monthRate,
  variant = 'status',
  onToday,
  markers,
}: MonthCalendarProps) {
  const data = useCareData();
  const [gridWidth, setGridWidth] = useState(0);
  const isPlanner = variant === 'planner';
  // Circles shrink on narrow phones so a ring never spills into the next day.
  const circleSize = gridWidth > 0 ? Math.max(24, Math.min(34, Math.floor(gridWidth / 7) - 12)) : 32;

  const days = useMemo(() => {
    const interval = { start: startOfWeek(startOfMonth(month)), end: endOfWeek(endOfMonth(month)) };
    return eachDayOfInterval(interval).map((date) => {
      if (markers) {
        const entry = isSameMonth(date, month) ? markers[toDateKey(date)] : undefined;
        return { date, count: entry?.count ?? 0, marker: entry?.marker ?? ('none' as DayMarker) };
      }
      const occurrences = isSameMonth(date, month) ? getOccurrencesForDate(data, toDateKey(date), now) : [];
      return {
        date,
        count: occurrences.length,
        marker: occurrences.length > 0 ? getDayMarker(occurrences) : ('none' as DayMarker),
      };
    });
  }, [data, markers, month, now]);

  const today = startOfDay(now);
  const showToday = Boolean(onToday) && !isSameDay(selected, now);

  const describe = (date: Date, marker: DayMarker, count: number) => {
    const day = format(date, 'MMMM d');
    const status = marker === 'none' ? '' : `, ${STATUS_META[marker].label}`;
    if (!isPlanner) return `${day}${status}`;
    return `${day}${status}, ${count === 0 ? 'no doses' : `${count} dose${count === 1 ? '' : 's'}`}`;
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <PressableScale accessibilityLabel="Previous month" onPress={() => onMonthChange(addMonths(month, -1))} style={styles.nav}>
          <Icon name="chevron-left" size={20} />
        </PressableScale>
        <View style={styles.title}>
          <AppText variant="h3" align="center" accessibilityRole="header">
            {format(month, 'MMMM yyyy')}
          </AppText>
          {monthRate !== null ? (
            <AppText variant="caption" color={colors.primaryDark} align="center">
              {monthRate}% taken
            </AppText>
          ) : null}
          {showToday ? (
            <PressableScale accessibilityLabel="Go to today" onPress={onToday} hitSlop={8} style={styles.todayChip}>
              <AppText variant="caption" color={colors.primaryDark}>
                Today
              </AppText>
            </PressableScale>
          ) : null}
        </View>
        <PressableScale accessibilityLabel="Next month" onPress={() => onMonthChange(addMonths(month, 1))} style={styles.nav}>
          <Icon name="chevron-right" size={20} />
        </PressableScale>
      </View>

      <View style={styles.grid} onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}>
        {WEEKDAYS.map((day, index) => (
          <View key={`${day}-${index}`} style={styles.cell}>
            <AppText variant="caption" color={colors.textMuted}>
              {day}
            </AppText>
          </View>
        ))}
        {days.map(({ date, marker, count }) => {
          const inMonth = isSameMonth(date, month);
          const isSelected = isSameDay(date, selected);
          const isToday = isSameDay(date, now);
          return (
            <View key={date.toISOString()} style={styles.cell}>
              {inMonth ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={describe(date, marker, count)}
                  onPress={() => {
                    haptics.tap();
                    onSelect(date);
                  }}
                  style={styles.dayPress}
                >
                  {isPlanner ? (
                    <>
                      <PlannerDay
                        label={format(date, 'd')}
                        marker={marker}
                        isSelected={isSelected}
                        isToday={isToday}
                        size={circleSize}
                      />
                      <CountBadge count={count} past={date.getTime() < today.getTime()} />
                    </>
                  ) : (
                    <>
                      <View style={[styles.day, isToday && styles.today, isSelected && styles.selected]}>
                        <AppText
                          variant="smallBold"
                          color={isSelected ? colors.textOnPrimary : isToday ? colors.primaryDark : colors.text}
                        >
                          {format(date, 'd')}
                        </AppText>
                      </View>
                      <Marker marker={marker} />
                    </>
                  )}
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>

      <View style={styles.legend}>
        {LEGEND.map((status) => (
          <View key={status} style={styles.legendItem}>
            <View
              style={[
                isPlanner ? styles.legendSwatch : styles.legendDot,
                { backgroundColor: STATUS_META[status].color },
              ]}
            />
            <AppText variant="caption" color={colors.textMuted}>
              {STATUS_META[status].label}
            </AppText>
          </View>
        ))}
      </View>
      {isPlanner ? (
        <AppText variant="caption" color={colors.textMuted} align="center">
          Numbers show how many doses are planned each day.
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  header: { flexDirection: 'row', alignItems: 'center' },
  nav: {
    width: TOUCH_TARGET - 8,
    height: TOUCH_TARGET - 8,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.cream,
  },
  title: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', justifyContent: 'center', minHeight: 28 },
  dayPress: { alignItems: 'center', justifyContent: 'center', minHeight: 50, width: '100%', paddingTop: 2 },
  day: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  today: { borderWidth: 2, borderColor: colors.primary },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  ring: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  circle: { alignItems: 'center', justifyContent: 'center' },
  markerSpace: { height: 18, alignItems: 'center', justifyContent: 'center' },
  markerDot: { width: 6, height: 6, borderRadius: 3 },
  countBadge: {
    minWidth: 18,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  countBadgePast: { backgroundColor: colors.creamDeep },
  countText: { fontSize: 11, lineHeight: 14 },
  todayChip: {
    alignSelf: 'center',
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: colors.primarySoft,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: spacing.sm,
    rowGap: 4,
    marginTop: spacing.xxs,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendSwatch: { width: 14, height: 14, borderRadius: 7 },
});
