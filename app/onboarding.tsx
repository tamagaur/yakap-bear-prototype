import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { type BearMood } from '@/components/bear/BearMascot';
import { LiveOnboarding } from '@/components/live/LiveOnboarding';
import { BearPairingPanel } from '@/components/onboarding/BearPairingPanel';
import { ReferralPanel } from '@/components/onboarding/ReferralPanel';
import { FinishView, StepBody, StepDots, StepHeading } from '@/components/onboarding/StepChrome';
import { ContactsStep, DosesStep, useWhoForm, VoiceStep } from '@/components/onboarding/steps';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { colors } from '@/constants/theme';
import { useFeedback } from '@/contexts/FeedbackContext';
import { useIsLive } from '@/hooks/useLive';
import { useCareStore } from '@/stores/careStore';

const TOTAL_STEPS = 6;

export default function OnboardingScreen() {
  const live = useIsLive();
  return live ? <LiveOnboarding /> : <DemoOnboarding />;
}

function DemoOnboarding() {
  const savedStep = useCareStore((state) => state.data.onboarding.step);
  const setOnboardingStep = useCareStore((state) => state.setOnboardingStep);
  const completeOnboarding = useCareStore((state) => state.completeOnboarding);
  const recipient = useCareStore((state) => state.data.recipient?.preferredName);
  const who = useWhoForm();

  const [step, setStep] = useState(Math.min(savedStep, TOTAL_STEPS - 1));
  const [finished, setFinished] = useState(false);
  const [hasUnsavedTake, setHasUnsavedTake] = useState(false);
  const { confirm } = useFeedback();
  const name = recipient ?? 'Your';

  const goTo = (next: number) => {
    setStep(next);
    setOnboardingStep(next);
  };

  const advance = async () => {
    if (step === 0 && !who.submit()) return;
    if (step === 4 && hasUnsavedTake) {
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
    goTo(step + 1);
  };

  if (finished) {
    return (
      <FinishView
        name={name}
        onDone={() => {
          completeOnboarding();
          router.replace('/home');
        }}
      />
    );
  }

  const possessive = name === 'Your' ? 'your' : `${name}'s`;
  const content: { mood?: BearMood; title: string; subtitle?: string; body: ReactNode }[] = [
    { mood: 'happy', title: 'Who are we caring for?', body: who.fields },
    { mood: 'idle', title: 'Got a clinic code?', subtitle: 'Optional', body: <ReferralPanel /> },
    { title: `Meet ${possessive} bear`, body: <BearPairingPanel /> },
    { mood: 'happy', title: 'Medication schedule', subtitle: 'Add each medicine as prescribed.', body: <DosesStep /> },
    { title: 'Record a loving message', body: <VoiceStep onUnsavedChange={setHasUnsavedTake} /> },
    { mood: 'excited', title: 'Family contacts', subtitle: 'Optional', body: <ContactsStep /> },
  ];
  const current = content[step];
  const isLast = step === TOTAL_STEPS - 1;

  return (
    <Screen
      header={
        <View>
          <ScreenHeader
            showBack={step > 0}
            onBack={() => goTo(step - 1)}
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
      footer={<Button label={isLast ? 'Finish' : 'Continue'} iconRight="chevron-right" onPress={() => void advance()} />}
    >
      <StepBody stepKey={step}>
        <StepHeading mood={current.mood} title={current.title} subtitle={current.subtitle} />
        {current.body}
      </StepBody>
    </Screen>
  );
}
