import { format } from 'date-fns';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BearMascot } from '@/components/bear/BearMascot';
import { LiveError, LiveLoading } from '@/components/live/LiveBits';
import { AppText } from '@/components/ui/AppText';
import { Divider, Notice, Tag } from '@/components/ui/Bits';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SelectField, TextField } from '@/components/ui/Fields';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { colors, radii, spacing, TOUCH_TARGET } from '@/constants/theme';
import { useFeedback } from '@/contexts/FeedbackContext';
import { useLivePatient, useServerNow } from '@/hooks/useLive';
import { ApiError, errorMessage } from '@/lib/api/client';
import { AWAY_REASONS, type AwayReason } from '@/lib/api/types';
import { useLiveStore } from '@/stores/liveStore';
import { addDaysToKey, dateKeyToLocal, manilaDateKey } from '@/utils/manila';

const STATE_LABELS = { ACTIVE: 'Active now', UPCOMING: 'Upcoming', ENDED: 'Ended', CANCELLED: 'Cancelled' } as const;

function DateStepper({
  label,
  value,
  min,
  onChange,
  error,
}: {
  label: string;
  value: string;
  min: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const atMin = value <= min;
  return (
    <View style={styles.field}>
      <AppText variant="smallBold">{label}</AppText>
      <View style={styles.stepper}>
        <PressableScale
          accessibilityLabel={`${label}: one day earlier`}
          disabled={atMin}
          onPress={() => onChange(addDaysToKey(value, -1))}
          style={[styles.stepButton, atMin && styles.stepDisabled]}
        >
          <Icon name="chevron-left" size={22} color={colors.primaryDark} />
        </PressableScale>
        <AppText variant="title" align="center" style={styles.flex} accessibilityLiveRegion="polite">
          {format(dateKeyToLocal(value), 'EEE, MMM d, yyyy')}
        </AppText>
        <PressableScale accessibilityLabel={`${label}: one day later`} onPress={() => onChange(addDaysToKey(value, 1))} style={styles.stepButton}>
          <Icon name="chevron-right" size={22} color={colors.primaryDark} />
        </PressableScale>
      </View>
      {error ? (
        <AppText variant="caption" color={colors.coralDeep}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

export function LiveAway() {
  const patient = useLivePatient();
  const away = useLiveStore((state) => state.away);
  const today = useLiveStore((state) => state.today);
  const fetched = useLiveStore((state) => state.fetchedAt.away);
  const error = useLiveStore((state) => state.errors.away);
  const refresh = useLiveStore((state) => state.refresh);
  const createAway = useLiveStore((state) => state.createAway);
  const cancelAway = useLiveStore((state) => state.cancelAway);
  const { confirm, toast } = useFeedback();
  const now = useServerNow();
  const todayKey = today?.dateKey ?? manilaDateKey(now);

  const [startDate, setStartDate] = useState(todayKey);
  const [endDate, setEndDate] = useState(addDaysToKey(todayKey, 3));
  const [reason, setReason] = useState<AwayReason>('Travel');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'startDate' | 'endDate' | 'reason' | 'form', string>>>({});
  const [busy, setBusy] = useState(false);

  const name = patient?.nickname ?? 'your loved one';
  const current = away.filter((period) => period.state === 'ACTIVE' || period.state === 'UPCOMING');
  const pastPeriods = away.filter((period) => period.state === 'ENDED' || period.state === 'CANCELLED').slice(0, 5);

  useFocusEffect(
    useCallback(() => {
      void refresh('away');
    }, [refresh]),
  );

  const submit = async () => {
    if (endDate < startDate) return setErrors({ endDate: 'End date must be on or after the start date.' });
    const approved = await confirm({
      title: 'Turn on Away mode for these dates?',
      message: `Missed-dose texts pause while ${name} is away. The dose times themselves do not change.`,
      confirmLabel: 'Turn on',
    });
    if (!approved) return;
    setBusy(true);
    setErrors({});
    try {
      await createAway({ startDate, endDate, reason, note: note.trim() || null });
      setNote('');
      toast('Away mode scheduled.');
    } catch (failure) {
      if (failure instanceof ApiError && failure.details) {
        setErrors({
          startDate: failure.fieldError('startDate'),
          endDate: failure.fieldError('endDate'),
          reason: failure.fieldError('reason'),
          form: failure.fieldError('startDate') || failure.fieldError('endDate') || failure.fieldError('reason') ? undefined : failure.message,
        });
      } else {
        setErrors({ form: errorMessage(failure) });
      }
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (periodId: string) => {
    const approved = await confirm({
      title: 'End Away mode?',
      message: 'Missed-dose texts resume right away.',
      confirmLabel: 'End Away mode',
    });
    if (!approved) return;
    try {
      await cancelAway(periodId);
      toast('Away mode ended.');
    } catch (failure) {
      toast(errorMessage(failure), 'error');
    }
  };

  return (
    <Screen header={<ScreenHeader title="Away mode" />}>
      <View style={styles.hero}>
        <BearMascot size={120} mood={today?.awayNow ? 'sleepy' : 'idle'} />
        <Tag label={today?.awayNow ? 'Away mode is on' : 'Away mode is off'} tone={today?.awayNow ? 'brown' : 'teal'} icon={today?.awayNow ? 'map-pin' : 'check-circle'} />
      </View>
      <Notice icon="info" message={`Use this when ${name} is traveling, in hospital, or staying with family. Doses during these dates are marked Away instead of missed, and the dose times stay the same.`} />

      {!fetched && !error ? <LiveLoading label="Loading Away periods…" /> : null}
      {!fetched && error ? <LiveError message={error} onRetry={() => void refresh('away')} /> : null}

      {current.map((period) => (
        <Card key={period.id} style={styles.block}>
          <View style={styles.periodRow}>
            <Icon name="map-pin" size={20} color={colors.brownDark} />
            <View style={styles.flex}>
              <AppText variant="title">
                {format(dateKeyToLocal(period.startDate), 'MMM d')} – {format(dateKeyToLocal(period.endDate), 'MMM d, yyyy')}
              </AppText>
              <AppText variant="small" color={colors.textMuted}>
                {period.reason}
                {period.note ? ` · ${period.note}` : ''}
              </AppText>
            </View>
            <Tag label={STATE_LABELS[period.state]} tone={period.state === 'ACTIVE' ? 'brown' : 'blue'} />
          </View>
          <Button compact variant="secondary" label={period.state === 'ACTIVE' ? 'End now' : 'Cancel'} onPress={() => void cancel(period.id)} />
        </Card>
      ))}

      {fetched ? (
        <Card style={styles.block}>
          <AppText variant="h3">Plan an Away period</AppText>
          <DateStepper
            label="From"
            value={startDate}
            min={todayKey}
            onChange={(value) => {
              setStartDate(value);
              if (endDate < value) setEndDate(value);
              setErrors({});
            }}
            error={errors.startDate}
          />
          <DateStepper
            label="Until"
            value={endDate}
            min={startDate}
            onChange={(value) => {
              setEndDate(value);
              setErrors({});
            }}
            error={errors.endDate}
          />
          <SelectField
            label="Reason"
            value={reason}
            onChange={(value) => setReason(value as AwayReason)}
            options={AWAY_REASONS.map((value) => ({ value, label: value }))}
            error={errors.reason}
          />
          <TextField label="Note (optional)" value={note} onChangeText={setNote} maxLength={200} multiline />
          {errors.form ? <Notice icon="alert-circle" tone="coral" message={errors.form} /> : null}
          <Button label="Turn on Away mode" onPress={() => void submit()} loading={busy} />
        </Card>
      ) : null}

      {pastPeriods.length > 0 ? (
        <Card style={styles.block}>
          <AppText variant="title">Past periods</AppText>
          {pastPeriods.map((period, index) => (
            <View key={period.id}>
              {index > 0 ? <Divider /> : null}
              <AppText variant="small" color={colors.textMuted}>
                {period.startDate} to {period.endDate} · {period.reason} · {STATE_LABELS[period.state]}
              </AppText>
            </View>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { alignItems: 'center', gap: spacing.xs },
  block: { gap: spacing.sm },
  field: { gap: 6 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    padding: 4,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  stepButton: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET - 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
    backgroundColor: colors.primarySoft,
  },
  stepDisabled: { opacity: 0.4 },
  periodRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
