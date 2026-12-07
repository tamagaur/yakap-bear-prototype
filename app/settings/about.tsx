import Constants from 'expo-constants';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { BearMascot } from '@/components/bear/BearMascot';
import { AppText } from '@/components/ui/AppText';
import { Notice } from '@/components/ui/Bits';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { colors, spacing } from '@/constants/theme';
import { useFeedback } from '@/contexts/FeedbackContext';
import { API_URL } from '@/lib/api/client';
import { useCareStore } from '@/stores/careStore';
import { useSessionStore } from '@/stores/sessionStore';

const WORKS_LIVE = [
  'Shared account, dose times, history, and alerts with the Yakap server',
  'Voice messages uploaded to the server for the bear to play',
  'Dose confirmations from the bear, and corrections with an audit trail',
  'Clinician consent, access log, and Away mode',
  'Backup reminders through phone notifications',
];

const WORKS_DEMO = [
  'Medication schedules and adherence history',
  'Real voice recording and playback on this phone',
  'Local reminders through phone notifications',
  'Prepared texts through your messages app',
  'Offline storage on this phone',
];

const NEEDS_MORE_LIVE = [
  'Marking an upcoming dose as taken from the phone (the bear confirms doses)',
  'Resetting a password from the app',
  'Real text messages (the server simulates them for now)',
];

const NEEDS_MORE_DEMO = [
  'Physical bear connection (sign in to use the shared server)',
  'Automatic family alerts and push (needs the server)',
  'Clinic data sharing (needs the server)',
];

function FeatureList({ title, icon, color, items }: { title: string; icon: IconName; color: string; items: string[] }) {
  return (
    <Card style={styles.list}>
      <AppText variant="h3">{title}</AppText>
      {items.map((item) => (
        <View key={item} style={styles.row}>
          <Icon name={icon} size={18} color={color} />
          <AppText variant="small" style={styles.flex}>
            {item}
          </AppText>
        </View>
      ))}
    </Card>
  );
}

export default function AboutScreen() {
  const eraseAllData = useCareStore((state) => state.eraseAllData);
  const signOut = useSessionStore((state) => state.signOut);
  const session = useSessionStore((state) => state.session);
  const { confirm, toast } = useFeedback();

  const erase = async () => {
    const approved = await confirm({
      title: 'Erase all data on this phone?',
      message: 'Medications, history, contacts, and voice recordings will be permanently deleted.',
      confirmLabel: 'Erase everything',
      destructive: true,
    });
    if (!approved) return;
    await eraseAllData();
    await signOut();
    toast('All data was erased.');
    router.replace('/welcome');
  };

  return (
    <Screen header={<ScreenHeader title="App information" />}>
      <View style={styles.hero}>
        <BearMascot size={120} waving />
        <AppText variant="h2">Yakap Bear</AppText>
        <AppText color={colors.textMuted}>Care, in a familiar voice.</AppText>
        <AppText variant="caption" color={colors.textMuted}>
          Version {Constants.expoConfig?.version ?? '1.0.0'} · {session?.kind === 'live' ? 'Signed in to the Yakap server' : 'Offline demo'}
        </AppText>
        <AppText variant="caption" color={colors.textMuted} align="center">
          Server: {API_URL.replace(/^https?:\/\//, '')}
        </AppText>
      </View>

      <FeatureList
        title="Works in this version"
        icon="check-circle"
        color={colors.primary}
        items={session?.kind === 'live' ? WORKS_LIVE : WORKS_DEMO}
      />
      <FeatureList
        title="Not active yet"
        icon="clock"
        color={colors.honeyDark}
        items={session?.kind === 'live' ? NEEDS_MORE_LIVE : NEEDS_MORE_DEMO}
      />

      <Notice
        icon="shield"
        title="Privacy"
        message={
          session?.kind === 'live'
            ? 'Care data and recordings are stored on the Yakap server for your family, the bear, and clinicians you consent to. Downloaded recordings are cached privately on this phone.'
            : "Care data and recordings are kept in this app's private storage on your phone. Nothing is shared unless you choose to share it."
        }
      />
      <Notice
        icon="alert-triangle"
        tone="honey"
        title="Medical disclaimer"
        message="Yakap Bear is a reminder aid. It does not diagnose, give medical advice, monitor emergencies, or guarantee that medication was taken."
      />

      {session?.kind === 'live' ? null : (
        <Button label="Erase all data on this phone" variant="danger" icon="trash-2" onPress={() => void erase()} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { alignItems: 'center', gap: spacing.xxs },
  list: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
