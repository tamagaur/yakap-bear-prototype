import { eachDayOfInterval, format } from 'date-fns';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MonthCalendar } from '@/components/dose/MonthCalendar';
import { CorrectionSheet, LiveError, LiveLoading, StaleNotice } from '@/components/live/LiveBits';
import { AppText } from '@/components/ui/AppText';
import { Divider, EmptyState, IconBadge, STATUS_META, StatusPill } from '@/components/ui/Bits';
import { Button } from '@/components/ui/Button';
import { Card, SwapIn } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { colors, radii, spacing } from '@/constants/theme';
import { useServerNow } from '@/hooks/useLive';
import type { ApiDose } from '@/lib/api/types';
import { useLiveStore } from '@/stores/liveStore';
import { describeCorrection, describeLog, liveDayMarker, summarizeLive, toLiveDose, type LiveDose } from '@/utils/liveDoses';
import { dateKeyToLocal, formatManilaTime, localToDateKey, manilaDateKey, monthKeyOf, monthRange } from '@/utils/manila';
import { getWeekRange } from '@/utils/schedule';

function TimelineItem({ dose, onCorrect }: { dose: LiveDose; onCorrect: () => void }) {
  const meta = STATUS_META[dose.status];
  const log = describeLog(dose);
  return (
    <View style={styles.item}>
      <View style={styles.itemTop}>
        <IconBadge icon={meta.icon} tone={meta.tone} size={38} />
        <View style={styles.flex}>
          <AppText variant="title">{dose.label}</AppText>
          <AppText variant="small" color={colors.textMuted}>
            {formatManilaTime(dose.scheduledAt)}
            {dose.pillNote ? ` · ${dose.pillNote}` : ''}
          </AppText>
          <StatusPill status={dose.status} confirmedLate={dose.confirmedLate} />
        </View>
      </View>
      {log || dose.corrections.length > 0 || dose.status === 'missed' ? (
        <View style={styles.audit}>
          {log ? (
            <View style={styles.auditRow}>
              <Icon name="check" size={14} color={colors.textMuted} />
              <AppText variant="small" color={colors.textMuted} style={styles.flex}>
                {log}
              </AppText>
            </View>
          ) : null}
          {dose.status === 'missed' && !log ? (
            <AppText variant="small" color={colors.textMuted}>
              No paw hold was recorded for this dose.
            </AppText>
          ) : null}
          {dose.corrections.map((correction) => (
            <View key={correction.id} style={styles.auditRow}>
              <Icon name="edit-3" size={14} color={colors.textMuted} />
              <View style={styles.flex}>
                <AppText variant="small" color={colors.textMuted}>
                  {describeCorrection(correction)}
                </AppText>
                <AppText variant="caption" color={colors.textMuted}>
                  Reason: {correction.reason}
                </AppText>
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {dose.canCorrect ? (
        <Button compact variant="ghost" icon="edit-2" label="Correct this log" onPress={onCorrect} containerStyle={styles.correct} />
      ) : null}
    </View>
  );
}

export function LiveHistory() {
  const params = useLocalSearchParams<{ date?: string }>();
  const today = useLiveStore((state) => state.today);
  const months = useLiveStore((state) => state.months);
  const loading = useLiveStore((state) => state.loading);
  const errors = useLiveStore((state) => state.errors);
  const loadMonth = useLiveStore((state) => state.loadMonth);
  const now = useServerNow();
  const todayKey = today?.dateKey ?? manilaDateKey(now);

  const [selectedKey, setSelectedKey] = useState(todayKey);
  const [monthKey, setMonthKey] = useState(monthKeyOf(todayKey));
  const [correcting, setCorrecting] = useState<LiveDose | null>(null);
  const [pulling, setPulling] = useState(false);

  useEffect(() => {
    if (!params.date) return;
    setSelectedKey(params.date);
    setMonthKey(monthKeyOf(params.date));
  }, [params.date]);

  const weekKeys = useMemo(() => {
    const { start, end } = getWeekRange(dateKeyToLocal(todayKey));
    return eachDayOfInterval({ start, end }).map(localToDateKey).filter((key) => key <= todayKey);
  }, [todayKey]);

  useEffect(() => {
    void loadMonth(monthKey);
  }, [loadMonth, monthKey]);
  useEffect(() => {
    new Set(weekKeys.map(monthKeyOf)).forEach((key) => void loadMonth(key));
  }, [loadMonth, weekKeys]);

  useFocusEffect(
    useCallback(() => {
      void loadMonth(monthKey);
      // Only on focus.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loadMonth]),
  );

  const recordedFor = useCallback(
    (dateKey: string): ApiDose[] => {
      if (today && dateKey === today.dateKey) return today.doses;
      return (months[monthKeyOf(dateKey)] ?? []).filter((dose) => manilaDateKey(dose.scheduledFor) === dateKey);
    },
    [months, today],
  );

  const dayDoses = useMemo(
    () =>
      recordedFor(selectedKey)
        .map((dose) => toLiveDose(dose, now))
        .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime()),
    [now, recordedFor, selectedKey],
  );

  const week = useMemo(
    () => summarizeLive(weekKeys.flatMap((key) => recordedFor(key).map((dose) => toLiveDose(dose, now)))),
    [now, recordedFor, weekKeys],
  );

  const { markers, monthRate } = useMemo(() => {
    const { from, to } = monthRange(monthKey);
    const result: Record<string, { marker: ReturnType<typeof liveDayMarker>; count: number }> = {};
    const all: LiveDose[] = [];
    for (let day = dateKeyToLocal(from); localToDateKey(day) <= to; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
      const key = localToDateKey(day);
      const doses = recordedFor(key).map((dose) => toLiveDose(dose, now));
      all.push(...doses);
      result[key] = { marker: liveDayMarker(doses), count: doses.length };
    }
    return { markers: result, monthRate: summarizeLive(all).rate };
  }, [monthKey, now, recordedFor]);

  const monthResource = `month:${monthKey}` as const;
  const monthLoaded = Boolean(months[monthKey]);

  const pullToRefresh = async () => {
    setPulling(true);
    await loadMonth(monthKey, true);
    setPulling(false);
  };

  return (
    <Screen tabbed onRefresh={() => void pullToRefresh()} refreshing={pulling} header={<ScreenHeader large title="History" />}>
      <Card style={styles.summary}>
        <IconBadge icon="heart" tone="coral" />
        <View style={styles.flex}>
          <AppText variant="title">
            {week.due === 0
              ? 'No doses have come due this week yet.'
              : `${week.confirmed} out of ${week.due} ${week.due === 1 ? 'dose' : 'doses'} confirmed this week.`}
          </AppText>
          {week.away > 0 ? (
            <AppText variant="small" color={colors.textMuted}>
              {week.away} during Away mode, not counted.
            </AppText>
          ) : null}
        </View>
      </Card>

      {!monthLoaded && loading[monthResource] !== false && !errors[monthResource] ? <LiveLoading label="Loading history…" /> : null}
      {!monthLoaded && errors[monthResource] ? (
        <LiveError message={errors[monthResource] ?? ''} onRetry={() => void loadMonth(monthKey, true)} />
      ) : null}
      {monthLoaded && errors[monthResource] ? (
        <StaleNotice message={errors[monthResource] ?? ''} onRetry={() => void loadMonth(monthKey, true)} />
      ) : null}

      <Card>
        <MonthCalendar
          month={dateKeyToLocal(`${monthKey}-01`)}
          selected={dateKeyToLocal(selectedKey)}
          now={dateKeyToLocal(todayKey)}
          monthRate={monthRate}
          markers={markers}
          onSelect={(date) => setSelectedKey(localToDateKey(date))}
          onMonthChange={(date) => setMonthKey(localToDateKey(date).slice(0, 7))}
        />
      </Card>

      <SwapIn swapKey={selectedKey} style={styles.dayBlock}>
        <View style={styles.dayTitle}>
          <AppText variant="h3">{selectedKey === todayKey ? 'Today' : format(dateKeyToLocal(selectedKey), 'EEEE')}</AppText>
          <AppText variant="small" color={colors.textMuted}>
            {format(dateKeyToLocal(selectedKey), 'MMM d, yyyy')}
          </AppText>
        </View>
        {dayDoses.length === 0 ? (
          <EmptyState mood="sleepy" size={90} title={selectedKey > todayKey ? 'Not here yet' : 'No doses recorded'} />
        ) : (
          <Card style={styles.timeline}>
            {dayDoses.map((dose, index) => (
              <View key={dose.id}>
                {index > 0 ? <Divider /> : null}
                <TimelineItem dose={dose} onCorrect={() => setCorrecting(dose)} />
              </View>
            ))}
          </Card>
        )}
      </SwapIn>

      <CorrectionSheet dose={correcting} onClose={() => setCorrecting(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dayBlock: { gap: spacing.sm },
  dayTitle: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  timeline: { paddingVertical: spacing.xxs },
  item: { paddingVertical: spacing.sm, gap: spacing.xs },
  itemTop: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  audit: { gap: 6, padding: spacing.xs, borderRadius: radii.sm, backgroundColor: colors.cream },
  auditRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  correct: { alignSelf: 'flex-start' },
});
