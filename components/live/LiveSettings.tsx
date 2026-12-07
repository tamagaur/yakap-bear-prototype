import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';

import { BearFace } from '@/components/bear/BearMascot';
import { AppText } from '@/components/ui/AppText';
import { Divider, ListRow, Notice, StatusChip } from '@/components/ui/Bits';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { colors, radii, spacing } from '@/constants/theme';
import { useFeedback } from '@/contexts/FeedbackContext';
import { useLivePatient } from '@/hooks/useLive';
import { useLiveStore } from '@/stores/liveStore';
import { useSessionStore } from '@/stores/sessionStore';

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <AppText variant="eyebrow" color={colors.textMuted} accessibilityRole="header" style={styles.groupTitle}>
        {title}
      </AppText>
      <Card style={styles.groupCard}>{children}</Card>
    </View>
  );
}

const initialsOf = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

export function LiveSettings() {
  const user = useLiveStore((state) => state.user);
  const patient = useLivePatient();
  const patients = useLiveStore((state) => state.patients);
  const contacts = useLiveStore((state) => state.contacts);
  const schedules = useLiveStore((state) => state.schedules);
  const away = useLiveStore((state) => state.away);
  const consents = useLiveStore((state) => state.consents);
  const ensureFresh = useLiveStore((state) => state.ensureFresh);
  const selectPatient = useLiveStore((state) => state.selectPatient);
  const signOut = useSessionStore((state) => state.signOut);
  const { confirm } = useFeedback();

  useFocusEffect(
    useCallback(() => {
      ensureFresh('contacts', 60_000);
      ensureFresh('consents', 60_000);
      ensureFresh('away', 60_000);
    }, [ensureFresh]),
  );

  const go = (href: Href) => () => router.push(href);
  const name = patient?.nickname ?? 'your loved one';
  const activeConsent = consents.find((consent) => consent.active);
  const activeAway = away.find((period) => period.state === 'ACTIVE');
  const upcomingAway = away.find((period) => period.state === 'UPCOMING');
  const device = patient?.device ?? null;

  const handleSignOut = async () => {
    const approved = await confirm({
      title: 'Sign out?',
      message: 'You can sign back in anytime. Your family data stays safe on the Yakap server.',
      confirmLabel: 'Sign out',
    });
    if (!approved) return;
    await signOut();
    router.replace('/welcome');
  };

  return (
    <Screen tabbed header={<ScreenHeader large title="Settings" />}>
      <PressableScale accessibilityLabel="Edit profile" onPress={go('/settings/profile')} pressedScale={0.985} style={styles.profile}>
        <View style={styles.avatar}>
          <AppText variant="title" color={colors.textOnPrimary}>
            {initialsOf(user?.name ?? 'YB')}
          </AppText>
        </View>
        <View style={styles.profileText}>
          <AppText variant="title">{user?.name ?? 'Your profile'}</AppText>
          <AppText variant="small" color={colors.textMuted}>
            {patient?.relationship ? `${patient.relationship} of ${name}` : `Caring for ${name}`}
          </AppText>
          <StatusChip label="Signed in to the Yakap server" tone="teal" icon="cloud" />
        </View>
        <Icon name="edit-2" size={20} color={colors.primaryDark} />
      </PressableScale>

      {patients.length > 1 ? (
        <Group title="Caring for">
          {patients.map((item, index) => (
            <View key={item.id}>
              {index > 0 ? <Divider /> : null}
              <ListRow
                icon={item.id === patient?.id ? 'check-circle' : 'user'}
                title={item.nickname}
                subtitle={item.fullName}
                onPress={item.id === patient?.id ? undefined : () => void selectPatient(item.id)}
              />
            </View>
          ))}
        </Group>
      ) : null}

      <Group title="Care">
        <ListRow
          icon="users"
          title="Care circle"
          subtitle={`${contacts.length} contact${contacts.length === 1 ? '' : 's'}`}
          onPress={go('/settings/care-circle')}
        />
        <Divider />
        <ListRow
          icon="file-text"
          title="Sharing & consent"
          subtitle={activeConsent ? `Shared with ${activeConsent.clinician.name}` : 'Not shared with a clinician'}
          onPress={go('/settings/consent')}
        />
        <Divider />
        <ListRow
          icon="map-pin"
          iconTone="brown"
          title="Away mode"
          subtitle={
            activeAway
              ? `On until ${activeAway.endDate}`
              : upcomingAway
                ? `Starts ${upcomingAway.startDate}`
                : 'Off'
          }
          onPress={go('/settings/away')}
        />
      </Group>

      <Group title="Bear & plan">
        <ListRow
          leading={<BearFace size={40} />}
          title={device ? `Bear ${device.online ? 'online' : 'offline'}` : 'No bear linked'}
          subtitle={device ? `${device.batteryPct}% battery` : 'Ask your clinic or team to link one'}
          onPress={go('/settings/bear')}
        />
        <Divider />
        <ListRow
          icon="clipboard"
          title="Dose times"
          subtitle={`${schedules.length} active`}
          onPress={go('/settings/plan')}
        />
        <Divider />
        <ListRow icon="bell" title="Reminders on this phone" subtitle="Backup notifications" onPress={go('/settings/reminders')} />
      </Group>

      <Group title="Help">
        <ListRow icon="help-circle" title="Support" onPress={go('/settings/support')} />
        <Divider />
        <ListRow icon="phone" iconTone="coral" title="Urgent help" onPress={go('/settings/urgent')} />
        <Divider />
        <ListRow icon="info" title="About" onPress={go('/settings/about')} />
      </Group>

      {patient?.plan.status === 'EXPIRED' ? (
        <Notice icon="alert-triangle" tone="honey" message="The included plan for this bear has ended. Please contact your clinic." />
      ) : null}

      <Button label="Sign out" variant="secondary" icon="log-out" onPress={() => void handleSignOut()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.brownSoft,
  },
  profileText: { flex: 1, gap: 2 },
  avatar: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  group: { gap: spacing.xs },
  groupTitle: { marginLeft: spacing.xxs },
  groupCard: { paddingVertical: spacing.xxs },
});
