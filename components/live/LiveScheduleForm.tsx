import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Notice } from '@/components/ui/Bits';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Fields';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { TimeField } from '@/components/ui/TimeField';
import { spacing } from '@/constants/theme';
import { useFeedback } from '@/contexts/FeedbackContext';
import { useLivePatient } from '@/hooks/useLive';
import { ApiError, errorMessage } from '@/lib/api/client';
import { LATE_OPTIONS, WINDOW_OPTIONS } from '@/lib/api/types';
import { useLiveStore } from '@/stores/liveStore';

const NO_VOICE = 'none';
type Field = 'label' | 'timeOfDay' | 'pillNote' | 'form';

/** Adds or edits one dose time on the Yakap server. The bear and clinic see the change too. */
export function LiveScheduleForm({ scheduleId }: { scheduleId?: string }) {
  const existing = useLiveStore((state) => state.schedules.find((schedule) => schedule.id === scheduleId));
  const voices = useLiveStore((state) => state.voices);
  const saveSchedule = useLiveStore((state) => state.saveSchedule);
  const deleteSchedule = useLiveStore((state) => state.deleteSchedule);
  const patient = useLivePatient();
  const { confirm, toast } = useFeedback();

  const [label, setLabel] = useState(existing?.label ?? '');
  const [time, setTime] = useState(existing?.timeOfDay ?? '08:00');
  const [pillNote, setPillNote] = useState(existing?.pillNote ?? '');
  const [windowMinutes, setWindowMinutes] = useState(String(existing?.windowMinutes ?? 30));
  const [lateMinutes, setLateMinutes] = useState(String(existing?.lateMinutes ?? 60));
  const [voiceId, setVoiceId] = useState(existing?.voiceMessageId ?? NO_VOICE);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [busy, setBusy] = useState(false);

  const name = patient?.nickname ?? 'your loved one';
  const clear = (field: Field) => setErrors((current) => ({ ...current, [field]: undefined, form: undefined }));

  const save = async () => {
    if (!label.trim()) return setErrors({ label: 'Give this dose a name, like "Morning".' });
    setBusy(true);
    setErrors({});
    try {
      await saveSchedule(
        {
          label: label.trim(),
          timeOfDay: time,
          windowMinutes: Number(windowMinutes),
          lateMinutes: Number(lateMinutes),
          pillNote: pillNote.trim() || null,
          voiceMessageId: voiceId === NO_VOICE ? null : voiceId,
        },
        scheduleId,
      );
      toast(scheduleId ? 'Dose time updated.' : 'Dose time added.');
      router.back();
    } catch (error) {
      if (error instanceof ApiError && error.details) {
        setErrors({
          label: error.fieldError('label'),
          timeOfDay: error.fieldError('timeOfDay'),
          pillNote: error.fieldError('pillNote'),
          form: error.fieldError('label') || error.fieldError('timeOfDay') || error.fieldError('pillNote') ? undefined : error.message,
        });
      } else {
        setErrors({ form: errorMessage(error) });
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!scheduleId) return;
    const approved = await confirm({
      title: `Delete ${existing?.label ?? 'this dose time'}?`,
      message: 'The bear stops reminding at this time. Past logs stay in History.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!approved) return;
    try {
      await deleteSchedule(scheduleId);
      toast('Dose time deleted.');
      router.back();
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  };

  return (
    <Screen header={<ScreenHeader backIcon="x" title={scheduleId ? 'Edit dose time' : 'Add dose time'} />}>
      <View style={styles.form}>
        <TextField
          label="Dose name"
          value={label}
          onChangeText={(value) => {
            setLabel(value);
            clear('label');
          }}
          error={errors.label}
          placeholder="For example, Morning"
          maxLength={40}
          autoCapitalize="sentences"
        />
        <View style={styles.field}>
          <TimeField label="Dose time" value={time} onChange={(value) => {
            setTime(value);
            clear('timeOfDay');
          }} />
          {errors.timeOfDay ? <Notice icon="alert-circle" tone="coral" message={errors.timeOfDay} /> : null}
        </View>
        <TextField
          label="Pill note (optional)"
          value={pillNote}
          onChangeText={(value) => {
            setPillNote(value);
            clear('pillNote');
          }}
          error={errors.pillNote}
          hint="Enter exactly what was prescribed. Yakap Bear never suggests doses."
          placeholder="For example, 2 tablets"
          maxLength={60}
        />
        <SelectField
          label="On time within"
          value={windowMinutes}
          onChange={setWindowMinutes}
          options={WINDOW_OPTIONS.map((value) => ({ value: String(value), label: `${value} minutes either side` }))}
        />
        <SelectField
          label="Counts as late for"
          value={lateMinutes}
          onChange={setLateMinutes}
          options={LATE_OPTIONS.map((value) => ({ value: String(value), label: `${value} more minutes` }))}
          hint="After this, the dose is marked missed and your care circle is alerted."
        />
        <SelectField
          label="Voice message"
          value={voiceId}
          onChange={setVoiceId}
          options={[
            { value: NO_VOICE, label: 'No voice message' },
            ...voices.map((voice) => ({ value: voice.id, label: voice.isSample ? `${voice.title} (sample)` : voice.title })),
          ]}
          hint={voices.length === 0 ? 'Record a message in the Voice tab to use it here.' : `The bear plays it for ${name} at this time.`}
        />
        {errors.form ? <Notice icon="alert-circle" tone="coral" message={errors.form} /> : null}
        <Notice icon="shield" tone="honey" message="Dose times should follow the instructions from the prescriber or pharmacist." />
        <Button label={scheduleId ? 'Save changes' : 'Add dose time'} onPress={() => void save()} loading={busy} />
        {scheduleId ? <Button label="Delete dose time" variant="danger" icon="trash-2" onPress={() => void remove()} /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  field: { gap: spacing.xs },
});
