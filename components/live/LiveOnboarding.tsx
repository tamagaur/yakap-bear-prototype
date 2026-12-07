import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { type BearMood } from '@/components/bear/BearMascot';
import { ContactSheet } from '@/components/live/LiveSettingsPages';
import { FinishView, StepBody, StepDots, StepHeading } from '@/components/onboarding/StepChrome';
import { AppText } from '@/components/ui/AppText';
import { Divider, ListRow, Notice } from '@/components/ui/Bits';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SelectField, TextField } from '@/components/ui/Fields';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { VoiceRecorderCard } from '@/components/voice/VoiceRecorderCard';
import { RELATIONSHIP_OPTIONS } from '@/constants/defaults';
import { colors, spacing } from '@/constants/theme';
import { useFeedback } from '@/contexts/FeedbackContext';
import type { DoseOption } from '@/hooks/useCareData';
import { useLivePatient } from '@/hooks/useLive';
import { ApiError, errorMessage } from '@/lib/api/client';
import type { ApiContact } from '@/lib/api/types';
import { useLiveStore } from '@/stores/liveStore';
import { useSessionStore } from '@/stores/sessionStore';
import { displayPhone } from '@/utils/phone';
import { formatTime } from '@/utils/schedule';

const TOTAL_STEPS = 5;
type WhoField = 'fullName' | 'nickname' | 'relationship' | 'birthYear' | 'form';

/** Setup for a live account with nobody to care for yet. Each step saves to the Yakap server. */
export function LiveOnboarding() {
  const patient = useLivePatient();
  const contacts = useLiveStore((state) => state.contacts);
  const schedules = useLiveStore((state) => state.schedules);
  const voices = useLiveStore((state) => state.voices);
  const createPatient = useLiveStore((state) => state.createPatient);
  const updatePatient = useLiveStore((state) => state.updatePatient);
  const uploadVoice = useLiveStore((state) => state.uploadVoice);
  const markLiveSetupDone = useSessionStore((state) => state.markLiveSetupDone);
  const { confirm } = useFeedback();

  const [step, setStep] = useState(patient ? 1 : 0);
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hasUnsavedTake, setHasUnsavedTake] = useState(false);
  const [fullName, setFullName] = useState(patient?.fullName ?? '');
  const [nickname, setNickname] = useState(patient?.nickname ?? '');
  const [relationship, setRelationship] = useState(patient?.relationship ?? '');
  const [birthYear, setBirthYear] = useState(patient?.birthYear ? String(patient.birthYear) : '');
  const [errors, setErrors] = useState<Partial<Record<WhoField, string>>>({});
  const [contactSheet, setContactSheet] = useState(false);
  const [editingContact, setEditingContact] = useState<ApiContact | null>(null);

  const name = patient?.nickname ?? (nickname.trim() || 'your loved one');
  const clear = (field: WhoField) => setErrors((current) => ({ ...current, [field]: undefined, form: undefined }));

  const doseOptions = useMemo<DoseOption[]>(
    () =>
      schedules.map((schedule) => ({
        scheduleId: schedule.id,
        title: `${schedule.label} · ${formatTime(schedule.timeOfDay)}`,
        subtitle: schedule.pillNote ?? '',
        voiceRecordingId: schedule.voiceMessageId ?? undefined,
      })),
    [schedules],
  );

  /** Creates the person on the server, or updates them when stepping back to this page. */
  const saveWho = async (): Promise<boolean> => {
    const year = birthYear.trim() ? Number(birthYear) : null;
    const next: Partial<Record<WhoField, string>> = {};
    if (fullName.trim().length < 2) next.fullName = "Please enter their full name.";
    if (!nickname.trim()) next.nickname = 'Please enter what the bear should call them.';
    if (relationship.trim().length < 2) next.relationship = 'Please choose your relationship.';
    if (year !== null && (!Number.isInteger(year) || year < 1900 || year > 2010)) next.birthYear = 'Enter a year between 1900 and 2010.';
    setErrors(next);
    if (Object.keys(next).length > 0) return false;

    setBusy(true);
    try {
      if (patient) await updatePatient({ fullName: fullName.trim(), nickname: nickname.trim(), birthYear: year });
      else await createPatient({ fullName: fullName.trim(), nickname: nickname.trim(), birthYear: year, relationship });
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.details) {
        setErrors({
          fullName: error.fieldError('fullName'),
          nickname: error.fieldError('nickname'),
          relationship: error.fieldError('relationship'),
          birthYear: error.fieldError('birthYear'),
        });
      } else {
        setErrors({ form: errorMessage(error) });
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const advance = async () => {
    if (step === 0 && !(await saveWho())) return;
    if (step === 3 && hasUnsavedTake) {
      const leave = await confirm({
        title: 'Leave without saving?',
        message: 'Your new recording has not been saved yet.',
        confirmLabel: 'Discard recording',
        cancelLabel: 'Keep editing',
        destructive: true,
      });
      if (!leave) return;
      setHasUnsavedTake(false);
    }
    if (step === TOTAL_STEPS - 1) {
      setFinished(true);
      return;
    }
    setStep(step + 1);
  };

  if (finished) {
    return (
      <FinishView
        name={patient?.nickname ?? 'Your'}
        onDone={() => {
          markLiveSetupDone();
          router.replace('/home');
        }}
      />
    );
  }

  const device = patient?.device ?? null;
  const content: { mood?: BearMood; title: string; subtitle?: string; body: ReactNode }[] = [
    {
      mood: 'happy',
      title: 'Who are we caring for?',
      subtitle: 'This is saved to your family account.',
      body: (
        <View style={styles.form}>
          <TextField label="Full name" value={fullName} onChangeText={(value) => { setFullName(value); clear('fullName'); }} error={errors.fullName} autoCapitalize="words" placeholder="Rosa Santos" maxLength={80} />
          <TextField
            label="What the bear calls them"
            value={nickname}
            onChangeText={(value) => {
              setNickname(value);
              clear('nickname');
            }}
            error={errors.nickname}
            autoCapitalize="words"
            placeholder="Lola Rosa"
            maxLength={40}
          />
          <SelectField
            label="Your relationship"
            value={relationship}
            options={RELATIONSHIP_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
            onChange={(value) => {
              setRelationship(value);
              clear('relationship');
            }}
            error={errors.relationship}
          />
          <TextField label="Birth year (optional)" value={birthYear} onChangeText={(value) => { setBirthYear(value); clear('birthYear'); }} error={errors.birthYear} keyboardType="number-pad" maxLength={4} />
          {errors.form ? <Notice icon="alert-circle" tone="coral" message={errors.form} /> : null}
        </View>
      ),
    },
    {
      mood: 'excited',
      title: 'Care circle',
      subtitle: 'Optional. These people get a text if a dose is missed.',
      body: (
        <View style={styles.form}>
          {contacts.length > 0 ? (
            <Card style={styles.list}>
              {contacts.map((contact, index) => (
                <View key={contact.id}>
                  {index > 0 ? <Divider /> : null}
                  <ListRow
                    icon="user"
                    title={contact.name}
                    subtitle={`${displayPhone(contact.phone)} · ${contact.relationship}`}
                    onPress={() => {
                      setEditingContact(contact);
                      setContactSheet(true);
                    }}
                  />
                </View>
              ))}
            </Card>
          ) : null}
          <Button
            label="Add a contact"
            variant="secondary"
            icon="plus"
            onPress={() => {
              setEditingContact(null);
              setContactSheet(true);
            }}
          />
        </View>
      ),
    },
    {
      mood: 'happy',
      title: 'Dose times',
      subtitle: 'Add each dose time exactly as prescribed.',
      body: (
        <View style={styles.form}>
          {schedules.length > 0 ? (
            <Card style={styles.list}>
              {schedules.map((schedule, index) => (
                <View key={schedule.id}>
                  {index > 0 ? <Divider /> : null}
                  <ListRow
                    icon="clock"
                    title={schedule.label}
                    subtitle={`${formatTime(schedule.timeOfDay)} every day${schedule.pillNote ? ` · ${schedule.pillNote}` : ''}`}
                    onPress={() => router.push({ pathname: '/medication/edit', params: { id: schedule.id } })}
                  />
                </View>
              ))}
            </Card>
          ) : (
            <Notice icon="clipboard" message="The bear reminds at each dose time, and your clinic can see them once you give consent." />
          )}
          <Button label="Add a dose time" variant="secondary" icon="plus" onPress={() => router.push('/medication/edit')} />
        </View>
      ),
    },
    {
      title: 'Record a loving message',
      subtitle: 'The bear plays it at dose time.',
      body: (
        <View style={styles.form}>
          <VoiceRecorderCard
            showMascot={false}
            doseOptions={doseOptions}
            maxReached={false}
            onUnsavedChange={setHasUnsavedTake}
            saveTake={async (take) => {
              await uploadVoice({ uri: take.uri, durationMs: take.durationMs, title: take.name, scheduleIds: take.scheduleIds });
            }}
          />
          {voices.filter((voice) => !voice.isSample).length > 0 ? (
            <AppText variant="small" color={colors.primaryDark}>
              Saved: {voices.filter((voice) => !voice.isSample).map((voice) => voice.title).join(', ')}
            </AppText>
          ) : null}
        </View>
      ),
    },
    {
      mood: device?.online ? 'happy' : 'idle',
      title: `${name}'s bear`,
      body: (
        <View style={styles.form}>
          <Card style={styles.list}>
            <ListRow
              icon={device ? 'check-circle' : 'link'}
              title={device ? `Bear linked · ${device.online ? 'online' : 'offline'}` : 'No bear linked yet'}
              subtitle={device ? `${device.batteryPct}% battery` : 'Your clinic or the Yakap team links the bear to this account.'}
            />
          </Card>
          <Notice icon="info" message="Once linked, the bear downloads your dose times and voice messages, and logs each dose when the paw is held." />
        </View>
      ),
    },
  ];
  const current = content[step];
  const isLast = step === TOTAL_STEPS - 1;

  return (
    <Screen
      header={
        <View>
          <ScreenHeader
            showBack={step > 0}
            onBack={() => setStep(Math.max(0, step - 1))}
            right={
              step > 0 ? (
                <PressableScale accessibilityLabel="Skip this step" onPress={() => void advance()} hitSlop={10}>
                  <AppText variant="smallBold" color={colors.primaryDark}>
                    Skip
                  </AppText>
                </PressableScale>
              ) : null
            }
          />
          <StepDots step={step} total={TOTAL_STEPS} />
        </View>
      }
      footer={<Button label={isLast ? 'Finish' : 'Continue'} iconRight="chevron-right" loading={busy} onPress={() => void advance()} />}
    >
      <StepBody stepKey={step}>
        <StepHeading mood={current.mood} title={current.title} subtitle={current.subtitle} />
        {current.body}
      </StepBody>
      <ContactSheet visible={contactSheet} contact={editingContact} onClose={() => setContactSheet(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  list: { paddingVertical: spacing.xxs },
});
