import { eachDayOfInterval, format } from 'date-fns';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DateStrip } from '@/components/dose/DateStrip';
import { MonthCalendar } from '@/components/dose/MonthCalendar';
import { CorrectionSheet, LiveError, LiveLoading, StaleNotice } from '@/components/live/LiveBits';
import { AppText } from '@/components/ui/AppText';
import { Divider, EmptyState, STATUS_META, StatusPill } from '@/components/ui/Bits';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Card, SwapIn } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { IconButton, Screen, ScreenHeader } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { colors, radii, spacing, TOUCH_TARGET } from '@/constants/theme';
import { afterSheetClose, useFeedback } from '@/contexts/FeedbackContext';
import { useLivePatient, useServerNow } from '@/hooks/useLive';
import { errorMessage } from '@/lib/api/client';
import type { ApiDose } from '@/lib/api/types';
import { useLiveStore } from '@/stores/liveStore';
import { dosesForDay, liveDayMarker, type LiveDose } from '@/utils/liveDoses';
import {
  dateKeyToLocal,
  formatManilaTime,
  localToDateKey,
  manilaDateKey,
  monthKeyOf,
  monthRange,
} from '@/utils/manila';
import { getWeekRange } from '@/utils/schedule';

function LiveDoseCard({
  dose,
  voiceTitle,
  onCorrect,
  onMenu,
}: {
  dose: LiveDose;
  voiceTitle: string | null;
  onCorrect: () => void;
  onMenu: () => void;
}) {
  const meta = STATUS_META[dose.status];
  const [time, suffix] = formatManilaTime(dose.scheduledAt).split(' ');
  const waiting = dose.status === 'upcoming' || dose.status === 'late';
  return (
    <Card style={styles.doseCard}>
      <View style={styles.doseTop}>
        <View style={[styles.doseTime, { backgroundColor: `${meta.color}1A` }]}>
          <AppText variant="h3" color={meta.color}>
            {time}
          </AppText>
          <AppText variant="caption" color={meta.color} style={styles.period}>
            {suffix}
          </AppText>
        </View>
        <View style={styles.doseInfo}>
          <AppText variant="title" numberOfLines={2}>
            {dose.label}
          </AppText>
          <AppText variant="small" color={colors.textMuted} numberOfLines={1}>
            {dose.pillNote ?? 'No pill note'}
          </AppText>
          <StatusPill status={dose.status} confirmedLate={dose.confirmedLate} />
        </View>
        <PressableScale accessibilityLabel={`Options for ${dose.label}`} onPress={onMenu} hitSlop={6} style={styles.menuButton}>
          <Icon name="more-horizontal" size={20} color={colors.textMuted} />
        </PressableScale>
      </View>
      <View style={styles.metaRow}>
        <View style={styles.metaItem}>
          <Icon name="clock" size={13} color={colors.textMuted} />
          <AppText variant="caption" color={colors.textMuted}>
            {formatManilaTime(dose.windowStart)}–{formatManilaTime(dose.onTimeEnd)}
          </AppText>
        </View>
        <View style={[styles.metaItem, styles.flex]}>
          <Icon name={voiceTitle ? 'volume-2' : 'volume-x'} size={13} color={colors.textMuted} />
          <AppText variant="caption" color={colors.textMuted} numberOfLines={1} style={styles.flex}>
            {voiceTitle ?? 'No voice'}
          </AppText>
        </View>
      </View>
      {waiting && !dose.planned ? (
        <AppText variant="caption" color={colors.textMuted}>
          Confirmed when the bear's paw is held.
        </AppText>
      ) : null}
      {dose.canCorrect ? <Button compact variant="secondary" icon="edit-2" label="Correct log" onPress={onCorrect} /> : null}
    </Card>
  );
}

export function LiveSchedule() {
  const patient = useLivePatient();
  const today = useLiveStore((state) => state.today);
  const schedules = useLiveStore((state) => state.schedules);
  const months = useLiveStore((state) => state.months);
  const scheduleError = useLiveStore((state) => state.errors.schedules);
  const scheduleFetched = useLiveStore((state) => state.fetchedAt.schedules);
  const loadMonth = useLiveStore((state) => state.loadMonth);
  const refresh = useLiveStore((state) => state.refresh);
  const ensureFresh = useLiveStore((state) => state.ensureFresh);
  const deleteSchedule = useLiveStore((state) => state.deleteSchedule);
  const { confirm, toast } = useFeedback();
  const now = useServerNow();
  const todayKey = today?.dateKey ?? manilaDateKey(now);

  const [view, setView] = useState<'day' | 'week'>('day');
  const [selectedKey, setSelectedKey] = useState(todayKey);
  const [monthKey, setMonthKey] = useState(monthKeyOf(todayKey));
  const [menuDose, setMenuDose] = useState<LiveDose | null>(null);
  const [correcting, setCorrecting] = useState<LiveDose | null>(null);
  const [pulling, setPulling] = useState(false);

  const name = patient?.nickname ?? 'your loved one';
  const selected = dateKeyToLocal(selectedKey);
  const todayLocal = dateKeyToLocal(todayKey);
  const weekKeys = useMemo(() => {
    const { start, end } = getWeekRange(selected);
    return eachDayOfInterval({ start, end }).map(localToDateKey);
    // Recomputed only when the chosen day changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  // Follow the chosen day into a new month, and load the months on screen.
  useEffect(() => {
    setMonthKey((current) => (current === monthKeyOf(selectedKey) ? current : monthKeyOf(selectedKey)));
  }, [selectedKey]);
  useEffect(() => {
    void loadMonth(monthKey);
  }, [loadMonth, monthKey]);
  useEffect(() => {
    const extra = new Set(weekKeys.map(monthKeyOf));
    extra.forEach((key) => void loadMonth(key));
  }, [loadMonth, weekKeys]);

  useFocusEffect(
    useCallback(() => {
      ensureFresh('schedules', 30_000);
      ensureFresh('today', 15_000);
      ensureFresh(`month:${monthKeyOf(selectedKey)}`, 30_000);
      // Only on focus.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ensureFresh]),
  );

  /** Server records for a day, using today's fresher list for today. */
  const recordedFor = useCallback(
    (dateKey: string): ApiDose[] => {
      if (today && dateKey === today.dateKey) return today.doses;
      return (months[monthKeyOf(dateKey)] ?? []).filter((dose) => manilaDateKey(dose.scheduledFor) === dateKey);
    },
    [months, today],
  );

  const dayDoses = useMemo(
    () => dosesForDay(selectedKey, recordedFor(selectedKey), schedules, todayKey, now),
    [now, recordedFor, schedules, selectedKey, todayKey],
  );

  const markers = useMemo(() => {
    const { from, to } = monthRange(monthKey);
    const result: Record<string, { marker: ReturnType<typeof liveDayMarker>; count: number }> = {};
    for (let day = dateKeyToLocal(from); localToDateKey(day) <= to; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
      const key = localToDateKey(day);
      const doses = dosesForDay(key, recordedFor(key), schedules, todayKey, now);
      result[key] = { marker: liveDayMarker(doses), count: doses.length };
    }
    return result;
  }, [monthKey, now, recordedFor, schedules, todayKey]);

  const voiceTitleFor = (scheduleId: string) => schedules.find((schedule) => schedule.id === scheduleId)?.voiceTitle ?? null;

  const handleDelete = (dose: LiveDose) => {
    setMenuDose(null);
    afterSheetClose(async () => {
      const approved = await confirm({
        title: `Delete ${dose.label}?`,
        message: 'This dose time is removed for the bear and the clinic. Past logs stay in History.',
        confirmLabel: 'Delete',
        destructive: true,
      });
      if (!approved) return;
      try {
        await deleteSchedule(dose.scheduleId);
        toast('Dose time deleted.');
      } catch (error) {
        toast(errorMessage(error), 'error');
      }
    });
  };

  const pullToRefresh = async () => {
    setPulling(true);
    await Promise.all([refresh('schedules'), refresh('today'), loadMonth(monthKey, true)]);
    setPulling(false);
  };

  const firstLoad = !scheduleFetched && !scheduleError;

  return (
    <Screen
      tabbed
      onRefresh={() => void pullToRefresh()}
      refreshing={pulling}
      header={
        <ScreenHeader
          large
          title="Schedule"
          right={<IconButton icon="plus" tone="card" label="Add dose time" onPress={() => router.push('/medication/edit')} />}
        />
      }
    >
      <Segmented
        label="Schedule view"
        value={view}
        onChange={setView}
        options={[
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
        ]}
      />
      <DateStrip selected={selected} now={todayLocal} onSelect={(date) => setSelectedKey(localToDateKey(date))} />

      {firstLoad ? <LiveLoading label="Loading dose times…" /> : null}
      {!scheduleFetched && scheduleError ? <LiveError message={scheduleError} onRetry={() => void refresh('schedules')} /> : null}
      {scheduleFetched && scheduleError ? <StaleNotice message={scheduleError} onRetry={() => void refresh('schedules')} /> : null}

      {scheduleFetched && schedules.length === 0 && dayDoses.length === 0 ? (
        <EmptyState
          title="No dose times yet"
          message={`Add ${name}'s dose times. The bear and your clinic will see them too.`}
          actionLabel="Add dose time"
          onAction={() => router.push('/medication/edit')}
        />
      ) : null}

      {scheduleFetched && view === 'day' ? (
        <>
          <Card>
            <MonthCalendar
              variant="planner"
              month={dateKeyToLocal(`${monthKey}-01`)}
              selected={selected}
              now={todayLocal}
              monthRate={null}
              markers={markers}
              onSelect={(date) => setSelectedKey(localToDateKey(date))}
              onMonthChange={(date) => setMonthKey(localToDateKey(date).slice(0, 7))}
              onToday={() => setSelectedKey(todayKey)}
            />
          </Card>
          <SwapIn swapKey={selectedKey} style={styles.list}>
            <View style={styles.dayTitle}>
              <AppText variant="h3">
                {selectedKey === todayKey ? 'Today' : format(selected, 'EEEE')}
              </AppText>
              <AppText variant="small" color={colors.textMuted}>
                {format(selected, 'EEE, MMM d')}
              </AppText>
            </View>
            {dayDoses.length === 0 ? (
              <EmptyState mood="sleepy" size={90} title={selectedKey < todayKey ? 'No doses recorded' : 'Nothing scheduled'} />
            ) : (
              dayDoses.map((dose) => (
                <LiveDoseCard
                  key={dose.id}
                  dose={dose}
                  voiceTitle={voiceTitleFor(dose.scheduleId)}
                  onCorrect={() => setCorrecting(dose)}
                  onMenu={() => setMenuDose(dose)}
                />
              ))
            )}
          </SwapIn>
        </>
      ) : null}

      {scheduleFetched && view === 'week' ? (
        <SwapIn swapKey={`week-${weekKeys[0]}`}>
          <Card style={styles.weekCard}>
            {weekKeys.map((key, index) => {
              const doses = dosesForDay(key, recordedFor(key), schedules, todayKey, now);
              const isToday = key === todayKey;
              const date = dateKeyToLocal(key);
              return (
                <View key={key}>
                  {index > 0 ? <Divider /> : null}
                  <PressableScale
                    accessibilityLabel={`Open ${format(date, 'EEEE, MMMM d')}`}
                    onPress={() => {
                      setSelectedKey(key);
                      setView('day');
                    }}
                    pressedScale={0.99}
                    style={styles.weekRow}
                  >
                    <View style={[styles.weekDay, isToday && styles.weekDayToday]}>
                      <AppText variant="caption" color={isToday ? colors.textOnPrimary : colors.textMuted}>
                        {format(date, 'EEE')}
                      </AppText>
                      <AppText variant="title" color={isToday ? colors.textOnPrimary : colors.text}>
                        {format(date, 'd')}
                      </AppText>
                    </View>
                    <View style={styles.weekDoses}>
                      {doses.length === 0 ? (
                        <AppText variant="small" color={colors.textMuted}>
                          No doses
                        </AppText>
                      ) : (
                        doses.map((dose) => (
                          <View key={dose.id} style={styles.weekDose}>
                            <View style={[styles.weekDot, { backgroundColor: STATUS_META[dose.status].color }]} />
                            <AppText variant="smallBold" style={styles.weekTime}>
                              {formatManilaTime(dose.scheduledAt)}
                            </AppText>
                            <AppText variant="small" color={colors.textMuted} numberOfLines={1} style={styles.flex}>
                              {dose.label}
                            </AppText>
                          </View>
                        ))
                      )}
                    </View>
                    <Icon name="chevron-right" size={18} color={colors.textMuted} />
                  </PressableScale>
                </View>
              );
            })}
          </Card>
        </SwapIn>
      ) : null}

      <AppText variant="caption" color={colors.textMuted} align="center">
        Follow your care team&apos;s dose instructions.
      </AppText>

      <CorrectionSheet dose={correcting} onClose={() => setCorrecting(null)} />

      <BottomSheet
        visible={Boolean(menuDose)}
        onClose={() => setMenuDose(null)}
        title={menuDose?.label}
        subtitle={menuDose ? `${menuDose.pillNote ?? 'Dose'} · ${formatManilaTime(menuDose.scheduledAt)}` : undefined}
      >
        <Button
          label="Edit dose time"
          variant="secondary"
          icon="edit-2"
          onPress={() => {
            const id = menuDose?.scheduleId;
            setMenuDose(null);
            if (id) afterSheetClose(() => router.push({ pathname: '/medication/edit', params: { id } }));
          }}
        />
        {menuDose?.canCorrect ? (
          <Button
            label="Correct this log"
            variant="secondary"
            icon="file-text"
            onPress={() => {
              const dose = menuDose;
              setMenuDose(null);
              afterSheetClose(() => setCorrecting(dose));
            }}
          />
        ) : null}
        <Button label="Delete dose time" variant="danger" icon="trash-2" onPress={() => menuDose && handleDelete(menuDose)} />
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { gap: spacing.sm },
  dayTitle: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs, marginTop: spacing.xxs },
  doseCard: { gap: spacing.sm },
  doseTop: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  doseTime: { width: 64, paddingVertical: spacing.xs, borderRadius: radii.md, alignItems: 'center' },
  period: { fontSize: 11, lineHeight: 14 },
  doseInfo: { flex: 1, gap: 3 },
  menuButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: colors.cream,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  weekCard: { paddingVertical: spacing.xxs },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, minHeight: TOUCH_TARGET + 8 },
  weekDay: { width: 46, paddingVertical: 4, borderRadius: radii.md, alignItems: 'center', backgroundColor: colors.cream },
  weekDayToday: { backgroundColor: colors.primary },
  weekDoses: { flex: 1, gap: 4 },
  weekDose: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  weekDot: { width: 8, height: 8, borderRadius: 4 },
  weekTime: { minWidth: 66 },
});
