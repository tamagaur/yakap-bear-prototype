import { format, formatDistanceToNow } from 'date-fns';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { BearFace, BearMascot } from '@/components/bear/BearMascot';
import { CorrectionSheet, DoseDetailsSheet, LiveDoseRow, LiveError, LiveLoading, StaleNotice } from '@/components/live/LiveBits';
import { AppText } from '@/components/ui/AppText';
import { Divider, EmptyState, IconBadge, Notice, ProgressBar, SectionHeader, StatusPill, Tag } from '@/components/ui/Bits';
import { Button } from '@/components/ui/Button';
import { Card, FadeIn } from '@/components/ui/Card';
import { Icon, type IconName } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { IconButton, Screen } from '@/components/ui/Screen';
import { colors, radii, shadows, spacing } from '@/constants/theme';
import { useLivePatient, useServerNow } from '@/hooks/useLive';
import { usePlayback } from '@/hooks/useServices';
import { toggleLiveVoice } from '@/services/live/playVoice';
import { useLiveStore } from '@/stores/liveStore';
import { summarizeLive, toLiveDose, type LiveDose } from '@/utils/liveDoses';
import { dateKeyToLocal, formatManilaTime, manilaDateKey, manilaTimeOfDay } from '@/utils/manila';
import { describeCountdown } from '@/utils/schedule';

function greetingFor(now: Date) {
  const hour = Number(manilaTimeOfDay(now).slice(0, 2));
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function QuickAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <PressableScale accessibilityLabel={label} onPress={onPress} containerStyle={styles.quickWrap} style={styles.quick}>
      <IconBadge icon={icon} size={40} />
      <AppText variant="caption" align="center">
        {label}
      </AppText>
    </PressableScale>
  );
}

export function LiveHome() {
  const user = useLiveStore((state) => state.user);
  const patient = useLivePatient();
  const today = useLiveStore((state) => state.today);
  const schedules = useLiveStore((state) => state.schedules);
  const voices = useLiveStore((state) => state.voices);
  const alerts = useLiveStore((state) => state.alerts);
  const unacknowledged = useLiveStore((state) => state.unacknowledged);
  const todayError = useLiveStore((state) => state.errors.today);
  const loadingToday = useLiveStore((state) => state.loading.today);
  const refreshAll = useLiveStore((state) => state.refreshAll);
  const refresh = useLiveStore((state) => state.refresh);
  const ensureFresh = useLiveStore((state) => state.ensureFresh);
  const playback = usePlayback();
  const now = useServerNow(20_000);
  const { width } = useWindowDimensions();
  const [details, setDetails] = useState<LiveDose | null>(null);
  const [correcting, setCorrecting] = useState<LiveDose | null>(null);
  const [pulling, setPulling] = useState(false);

  useFocusEffect(
    useCallback(() => {
      ensureFresh('today', 15_000);
      ensureFresh('alerts', 30_000);
    }, [ensureFresh]),
  );

  const doses = useMemo(() => (today ? today.doses.map((dose) => toLiveDose(dose, now)) : []), [now, today]);
  const next = useMemo(() => (today?.nextDose ? toLiveDose(today.nextDose, now) : null), [now, today]);
  // An overdue dose needs attention before the next upcoming one.
  const focus = doses.find((dose) => dose.status === 'late') ?? next;
  const summary = summarizeLive(doses);
  const totalToday = doses.length;
  const name = patient?.nickname ?? 'your loved one';
  const firstName = user?.name.split(' ')[0] ?? 'there';
  const focusSchedule = focus ? schedules.find((schedule) => schedule.id === focus.scheduleId) : undefined;
  const focusVoice = focusSchedule?.voiceMessageId ? voices.find((voice) => voice.id === focusSchedule.voiceMessageId) : undefined;
  const voicePlaying = focusVoice && playback.recordingId === focusVoice.id && playback.status === 'playing';
  const voiceLoading = focusVoice && playback.recordingId === focusVoice.id && playback.status === 'loading';
  const device = patient?.device ?? null;
  const recentAlerts = alerts.slice(0, 3);
  const isTodayFocus = focus ? manilaDateKey(focus.scheduledAt) === manilaDateKey(now) : false;

  const pullToRefresh = async () => {
    setPulling(true);
    await refreshAll();
    setPulling(false);
  };

  return (
    <Screen tabbed onRefresh={() => void pullToRefresh()} refreshing={pulling}>
      <FadeIn style={styles.header}>
        <View style={styles.flex}>
          <AppText variant="eyebrow" color={colors.primaryDark}>
            {format(dateKeyToLocal(manilaDateKey(now)), 'EEEE, MMMM d')}
          </AppText>
          <AppText variant="h1" accessibilityRole="header">
            {greetingFor(now)}, {firstName}!
          </AppText>
        </View>
        <IconButton icon="bell" label="Care alerts" tone="card" badge={unacknowledged} onPress={() => router.push('/alerts')} />
      </FadeIn>

      {today?.awayNow ? (
        <Notice icon="map-pin" tone="brown" title="Away mode is on" message={`Missed-dose texts are paused while ${name} is away.`} />
      ) : null}
      {unacknowledged > 0 ? (
        <Card onPress={() => router.push('/alerts')} accessibilityLabel="Open care alerts" style={styles.alertCard}>
          <Icon name="bell" size={20} color={colors.primaryDark} />
          <View style={styles.flex}>
            <AppText variant="smallBold">
              {unacknowledged} alert{unacknowledged === 1 ? '' : 's'} need{unacknowledged === 1 ? 's' : ''} your attention
            </AppText>
            {alerts[0] ? (
              <AppText variant="small" color={colors.textMuted} numberOfLines={1}>
                {alerts.find((alert) => !alert.acknowledgedAt)?.title ?? alerts[0].title}
              </AppText>
            ) : null}
          </View>
          <Icon name="arrow-right" size={20} color={colors.primaryDark} />
        </Card>
      ) : null}

      {!today && loadingToday !== false && !todayError ? <LiveLoading label={`Loading ${name}'s day…`} /> : null}
      {!today && todayError ? <LiveError message={todayError} onRetry={() => void refresh('today')} /> : null}
      {today && todayError ? <StaleNotice message={todayError} onRetry={() => void refresh('today')} /> : null}

      {today && schedules.length === 0 && doses.length === 0 ? (
        <EmptyState
          title="No dose times yet"
          message={`Add ${name}'s first dose time and the bear will take it from there.`}
          actionLabel="Add a dose time"
          onAction={() => router.push('/medication/edit')}
        />
      ) : null}

      {today && focus ? (
        <FadeIn delay={60}>
          <LinearGradient colors={[colors.card, '#F6E8D6']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
            <View style={styles.heroTop}>
              <View style={styles.flex}>
                <AppText variant="eyebrow" color={colors.primaryDark}>
                  {focus.status === 'late' ? 'Needs attention' : isTodayFocus ? 'Next dose' : 'Next dose · Tomorrow'}
                </AppText>
                <AppText variant="display" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {formatManilaTime(focus.scheduledAt)}
                </AppText>
                <AppText color={colors.textMuted}>
                  {focus.status === 'late' ? `Waiting for ${name}'s paw hold` : describeCountdown(focus.scheduledAt, now)}
                </AppText>
                <View style={styles.heroPill}>
                  <StatusPill status={focus.status} />
                </View>
              </View>
              <BearMascot size={width < 360 ? 84 : 118} floating />
            </View>
            <View style={styles.heroDetail}>
              <View style={styles.heroRow}>
                <AppText variant="title" style={styles.flex}>
                  {focus.label}
                </AppText>
                {focus.pillNote ? <AppText variant="h3">{focus.pillNote}</AppText> : null}
              </View>
              <View style={styles.heroVoice}>
                <Icon name="volume-2" size={16} color={colors.textMuted} />
                <AppText variant="small" color={colors.textMuted} style={styles.flex} numberOfLines={1}>
                  {focusVoice ? `Reminder: "${focusVoice.title}"` : 'No voice message assigned yet'}
                </AppText>
              </View>
            </View>
            {focusVoice ? (
              <Button
                label={voicePlaying ? 'Pause voice message' : voiceLoading ? 'Loading voice…' : 'Play voice message'}
                icon={voicePlaying ? 'pause' : 'play'}
                variant="teal"
                onPress={() => void toggleLiveVoice(focusVoice)}
              />
            ) : null}
            <AppText variant="caption" color={colors.textMuted} align="center">
              {name} confirms each dose by holding the bear's paw.
            </AppText>
          </LinearGradient>
        </FadeIn>
      ) : null}

      {today && !focus && doses.length > 0 ? (
        <Card style={styles.allDone}>
          <BearMascot size={110} mood="happy" />
          <AppText variant="h3" align="center">
            All caught up
          </AppText>
          <AppText variant="small" color={colors.textMuted} align="center">
            No more doses are scheduled for {name} today.
          </AppText>
        </Card>
      ) : null}

      {totalToday > 0 ? (
        <Card
          onPress={() => router.push({ pathname: '/history', params: { date: today?.dateKey } })}
          accessibilityLabel={`${summary.confirmed} of ${totalToday} confirmed today. View details`}
          style={styles.progressCard}
        >
          <View style={styles.progressTop}>
            <AppText variant="title" style={styles.flex}>
              {summary.confirmed} of {totalToday} {totalToday === 1 ? 'dose' : 'doses'} confirmed today
            </AppText>
            <Icon name="chevron-right" size={20} color={colors.textMuted} />
          </View>
          <ProgressBar value={summary.confirmed / totalToday} label="Doses confirmed today" />
        </Card>
      ) : null}

      {doses.length > 0 ? (
        <>
          <SectionHeader title="Today's doses" action="View schedule" onAction={() => router.push('/schedule')} />
          <Card style={styles.listCard}>
            {doses.map((dose, index) => (
              <View key={dose.id}>
                {index > 0 ? <Divider /> : null}
                <LiveDoseRow dose={dose} onPress={() => setDetails(dose)} />
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title={`${name}'s bear`} />
      <Card onPress={() => router.push('/settings/bear')} accessibilityLabel="Bear status" style={styles.bearCard}>
        <BearFace size={54} />
        <View style={styles.flex}>
          <AppText variant="title">{device ? `Bear ${device.online ? 'is online' : 'is offline'}` : 'No bear linked yet'}</AppText>
          {device ? (
            <View style={styles.statusLine}>
              <View style={[styles.statusDot, { backgroundColor: device.online ? colors.primary : colors.borderStrong }]} />
              <AppText variant="small" color={colors.textMuted}>
                {device.batteryPct}% battery
                {device.lastSeenAt ? ` · seen ${formatDistanceToNow(new Date(device.lastSeenAt), { addSuffix: true })}` : ''}
              </AppText>
            </View>
          ) : (
            <AppText variant="small" color={colors.textMuted}>
              Your clinic or team links the bear to this account.
            </AppText>
          )}
          {device?.lowBattery ? <Tag label="Low battery" tone="coral" icon="battery" /> : null}
        </View>
        <Icon name="chevron-right" size={20} color={colors.textMuted} />
      </Card>

      <SectionHeader title="Quick actions" />
      <View style={styles.quickRow}>
        <QuickAction icon="plus" label="Add dose" onPress={() => router.push('/medication/edit')} />
        <QuickAction icon="mic" label="Record voice" onPress={() => router.push('/voice')} />
        <QuickAction icon="users" label="Care circle" onPress={() => router.push('/settings/care-circle')} />
        <QuickAction icon="bell" label="Alerts" onPress={() => router.push('/alerts')} />
      </View>

      {recentAlerts.length > 0 ? (
        <>
          <SectionHeader title="Recent alerts" action="See all" onAction={() => router.push('/alerts')} />
          <Card style={styles.listCard}>
            {recentAlerts.map((alert, index) => (
              <View key={alert.id}>
                {index > 0 ? <Divider /> : null}
                <View style={styles.activityRow}>
                  <Icon name={alert.type === 'LOW_BATTERY' ? 'battery' : 'bell'} size={17} color={colors.coralDeep} />
                  <View style={styles.flex}>
                    <AppText variant="small">{alert.title}</AppText>
                    <AppText variant="caption" color={colors.textMuted}>
                      {formatDistanceToNow(new Date(alert.createdAt), { addSuffix: true })}
                      {alert.acknowledgedAt ? ' · acknowledged' : ''}
                    </AppText>
                  </View>
                </View>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <AppText variant="caption" color={colors.textMuted} align="center">
        Yakap Bear is a reminder aid and does not give medical advice. Follow your care team's instructions.
      </AppText>

      <DoseDetailsSheet
        dose={details}
        onClose={() => setDetails(null)}
        onCorrect={(dose) => {
          setDetails(null);
          setTimeout(() => setCorrecting(dose), 320);
        }}
      />
      <CorrectionSheet dose={correcting} onClose={() => setCorrecting(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  alertCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.primarySoft },
  hero: {
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.raised,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  heroPill: { marginTop: spacing.xs },
  heroDetail: { gap: spacing.xs, padding: spacing.sm, borderRadius: radii.md, backgroundColor: 'rgba(255, 252, 247, 0.8)' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  heroVoice: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  allDone: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xl },
  progressCard: { gap: spacing.sm },
  progressTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  listCard: { paddingVertical: spacing.xs },
  bearCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  statusDot: { width: 9, height: 9, borderRadius: 5 },
  quickRow: { flexDirection: 'row', gap: spacing.xs },
  quickWrap: { flex: 1 },
  quick: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: spacing.sm,
    paddingHorizontal: 4,
    borderRadius: radii.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  activityRow: { flexDirection: 'row', gap: spacing.xs, paddingVertical: spacing.sm, alignItems: 'flex-start' },
});
