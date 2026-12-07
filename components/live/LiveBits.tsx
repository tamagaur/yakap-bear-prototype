import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { BearMascot } from '@/components/bear/BearMascot';
import { AppText } from '@/components/ui/AppText';
import { Notice, StatusPill } from '@/components/ui/Bits';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TextField } from '@/components/ui/Fields';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Segmented } from '@/components/ui/Segmented';
import { TimeField } from '@/components/ui/TimeField';
import { colors, radii, spacing } from '@/constants/theme';
import { useFeedback } from '@/contexts/FeedbackContext';
import { useLivePatient, useServerSlow } from '@/hooks/useLive';
import { ApiError, errorMessage } from '@/lib/api/client';
import { useLiveStore } from '@/stores/liveStore';
import { describeCorrection, describeLog, type LiveDose } from '@/utils/liveDoses';
import { formatManilaTime, manilaInstant, manilaTimeOfDay } from '@/utils/manila';

/** First load of a live screen. Explains a slow wake-up instead of looking frozen. */
export function LiveLoading({ label = 'Loading your care plan…' }: { label?: string }) {
  const slow = useServerSlow();
  return (
    <Card style={styles.state}>
      <BearMascot size={90} />
      <View style={styles.loadingRow}>
        <ActivityIndicator color={colors.primary} />
        <AppText variant="title">{label}</AppText>
      </View>
      {slow ? (
        <AppText variant="small" color={colors.textMuted} align="center">
          The Yakap server is waking up. This can take up to a minute.
        </AppText>
      ) : null}
    </Card>
  );
}

export function LiveError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card style={styles.state}>
      <BearMascot size={90} mood="sleepy" />
      <AppText variant="h3" align="center">
        Couldn't load this
      </AppText>
      <AppText variant="small" color={colors.textMuted} align="center">
        {message}
      </AppText>
      <Button compact label="Try again" icon="refresh-cw" onPress={onRetry} />
    </Card>
  );
}

/** A small banner for a failed refresh when older data is still on screen. */
export function StaleNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Notice icon="wifi-off" tone="coral" message={`Showing saved information. ${message}`}>
      <Button compact variant="secondary" label="Try again" onPress={onRetry} />
    </Notice>
  );
}

export function LiveTimeChip({ dose }: { dose: LiveDose }) {
  const active = dose.status === 'upcoming' || dose.status === 'late';
  const [time, suffix] = formatManilaTime(dose.scheduledAt).split(' ');
  return (
    <View style={[styles.chip, active && styles.chipActive]}>
      <AppText variant="title" color={active ? colors.honeyDark : colors.primaryDark}>
        {time}
      </AppText>
      <AppText variant="caption" color={active ? colors.honeyDark : colors.primaryDark} style={styles.period}>
        {suffix}
      </AppText>
    </View>
  );
}

export function LiveDoseRow({ dose, onPress }: { dose: LiveDose; onPress?: () => void }) {
  return (
    <PressableScale
      disabled={!onPress}
      onPress={onPress}
      pressedScale={0.985}
      accessibilityLabel={`${dose.label}, ${formatManilaTime(dose.scheduledAt)}`}
      style={styles.row}
    >
      <LiveTimeChip dose={dose} />
      <View style={styles.text}>
        <AppText variant="title" numberOfLines={1}>
          {dose.label}
        </AppText>
        <AppText variant="small" color={colors.textMuted} numberOfLines={1}>
          {dose.pillNote ?? (dose.planned ? 'Planned' : 'Dose')}
        </AppText>
      </View>
      <StatusPill status={dose.status} confirmedLate={dose.confirmedLate} />
    </PressableScale>
  );
}

/** What a caregiver can do with a dose, given how the server works. */
export function DoseDetailsSheet({
  dose,
  onClose,
  onCorrect,
}: {
  dose: LiveDose | null;
  onClose: () => void;
  onCorrect: (dose: LiveDose) => void;
}) {
  const patient = useLivePatient();
  const name = patient?.nickname ?? 'your loved one';
  if (!dose) return null;
  const log = describeLog(dose);

  return (
    <BottomSheet visible onClose={onClose} title={dose.label} subtitle={`${formatManilaTime(dose.scheduledAt)}${dose.pillNote ? ` · ${dose.pillNote}` : ''}`}>
      <StatusPill status={dose.status} confirmedLate={dose.confirmedLate} />
      {log ? <AppText color={colors.textMuted}>{log}</AppText> : null}
      {dose.status === 'upcoming' || dose.status === 'late' ? (
        <Notice
          icon="info"
          message={`${name} confirms this dose by holding the bear's paw. If it is taken without the bear, you can correct the log once the dose window closes at ${formatManilaTime(dose.lateEnd)}.`}
        />
      ) : null}
      {dose.status === 'away' ? <Notice icon="map-pin" tone="brown" message="This dose fell during Away mode." /> : null}
      {dose.corrections.length > 0 ? (
        <View style={styles.audit}>
          <AppText variant="smallBold">Corrections</AppText>
          {dose.corrections.map((correction) => (
            <View key={correction.id} style={styles.auditRow}>
              <Icon name="edit-3" size={14} color={colors.textMuted} />
              <View style={styles.text}>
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
        <Button label="Correct this log" icon="edit-2" variant="secondary" onPress={() => onCorrect(dose)} />
      ) : null}
    </BottomSheet>
  );
}

type Choice = 'TAKEN' | 'LATE' | 'MISSED';

/** Corrects a logged dose. The server keeps the original entry and records who changed it and why. */
export function CorrectionSheet({ dose, onClose }: { dose: LiveDose | null; onClose: () => void }) {
  const correctDose = useLiveStore((state) => state.correctDose);
  const { toast } = useFeedback();
  const [choice, setChoice] = useState<Choice>('TAKEN');
  const [time, setTime] = useState('08:00');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ time?: string; reason?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!dose) return;
    const next: Choice = dose.serverStatus === 'MISSED' ? 'TAKEN' : 'MISSED';
    setChoice(next);
    setTime(manilaTimeOfDay(dose.takenAt ?? dose.scheduledAt));
    setReason('');
    setErrors({});
  }, [dose]);

  useEffect(() => {
    if (!dose) return;
    // Suggest a time that fits the chosen status.
    if (choice === 'TAKEN') setTime(manilaTimeOfDay(dose.scheduledAt));
    if (choice === 'LATE') setTime(manilaTimeOfDay(new Date(dose.onTimeEnd.getTime() + 15 * 60_000)));
  }, [choice, dose]);

  if (!dose) return null;

  const submit = async () => {
    if (reason.trim().length < 5) {
      setErrors({ reason: 'Please explain the correction (at least 5 characters).' });
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      await correctDose(dose, {
        toStatus: choice,
        takenAt: choice === 'MISSED' ? null : manilaInstant(dose.dateKey, time).toISOString(),
        reason: reason.trim(),
      });
      onClose();
      toast('Log corrected. The original entry was kept.');
    } catch (error) {
      if (error instanceof ApiError && (error.fieldError('takenAt') || error.fieldError('reason'))) {
        setErrors({ time: error.fieldError('takenAt'), reason: error.fieldError('reason') });
      } else {
        setErrors({ form: errorMessage(error) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      visible
      onClose={onClose}
      title="Correct this log"
      subtitle={`${dose.label} · ${formatManilaTime(dose.scheduledAt)}`}
      footer={<Button label="Save correction" onPress={() => void submit()} loading={busy} />}
    >
      <Segmented
        label="Corrected status"
        value={choice}
        onChange={setChoice}
        options={[
          { value: 'TAKEN', label: 'On time' },
          { value: 'LATE', label: 'Late' },
          { value: 'MISSED', label: 'Missed' },
        ]}
      />
      {choice !== 'MISSED' ? (
        <View style={styles.field}>
          <TimeField label="Time taken" value={time} onChange={setTime} />
          <AppText variant="caption" color={errors.time ? colors.coralDeep : colors.textMuted}>
            {errors.time ??
              (choice === 'TAKEN'
                ? `On time means between ${formatManilaTime(dose.windowStart)} and ${formatManilaTime(dose.onTimeEnd)}.`
                : `Late means after ${formatManilaTime(dose.onTimeEnd)}.`)}
          </AppText>
        </View>
      ) : null}
      <TextField
        label="Reason for correction"
        value={reason}
        onChangeText={(value) => {
          setReason(value);
          setErrors((current) => ({ ...current, reason: undefined, form: undefined }));
        }}
        error={errors.reason}
        placeholder="For example, confirmed with Lola by phone"
        multiline
        maxLength={300}
      />
      {errors.form ? <Notice icon="alert-circle" tone="coral" message={errors.form} /> : null}
      <Notice icon="file-text" message="The original entry is kept, and your clinic can see who corrected it and why." />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  state: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  chip: { width: 60, paddingVertical: 6, borderRadius: radii.md, alignItems: 'center', backgroundColor: colors.primarySoft },
  chipActive: { backgroundColor: colors.honeySoft },
  period: { fontSize: 11, lineHeight: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, minHeight: 64 },
  text: { flex: 1, gap: 2 },
  audit: { gap: 6, padding: spacing.sm, borderRadius: radii.md, backgroundColor: colors.cream },
  auditRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  field: { gap: 6 },
});
