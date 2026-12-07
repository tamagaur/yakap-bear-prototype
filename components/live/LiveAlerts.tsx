import { formatDistanceToNow } from 'date-fns';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LiveError, LiveLoading, StaleNotice } from '@/components/live/LiveBits';
import { AppText } from '@/components/ui/AppText';
import { Divider, EmptyState, IconBadge, Notice, Tag } from '@/components/ui/Bits';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { colors, spacing } from '@/constants/theme';
import { afterSheetClose, useFeedback } from '@/contexts/FeedbackContext';
import { useLivePatient } from '@/hooks/useLive';
import { errorMessage } from '@/lib/api/client';
import type { ApiAlert, ApiContact } from '@/lib/api/types';
import { openSmsComposer } from '@/services/sms';
import { useLiveStore } from '@/stores/liveStore';
import { formatManilaTime, manilaDateKey } from '@/utils/manila';

const ago = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true });

export function LiveAlerts() {
  const patient = useLivePatient();
  const alerts = useLiveStore((state) => state.alerts);
  const sms = useLiveStore((state) => state.sms);
  const contacts = useLiveStore((state) => state.contacts);
  const fetched = useLiveStore((state) => state.fetchedAt.alerts);
  const error = useLiveStore((state) => state.errors.alerts);
  const refresh = useLiveStore((state) => state.refresh);
  const acknowledgeAlert = useLiveStore((state) => state.acknowledgeAlert);
  const { toast } = useFeedback();
  const [view, setView] = useState<'alerts' | 'texts'>('alerts');
  const [texting, setTexting] = useState<ApiAlert | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pulling, setPulling] = useState(false);

  const name = patient?.nickname ?? 'your loved one';
  const open = alerts.filter((alert) => !alert.acknowledgedAt && !alert.resolvedAt);
  const closed = alerts.filter((alert) => alert.acknowledgedAt || alert.resolvedAt);
  const reachable = contacts.filter((contact) => contact.receivesSms);

  useEffect(() => {
    void refresh('alerts');
    void refresh('contacts');
  }, [refresh]);

  const acknowledge = async (alert: ApiAlert) => {
    setBusyId(alert.id);
    try {
      await acknowledgeAlert(alert.id);
      toast('Alert acknowledged.');
    } catch (failure) {
      toast(errorMessage(failure), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const text = (alert: ApiAlert, contact: ApiContact) => {
    setTexting(null);
    afterSheetClose(async () => {
      const result = await openSmsComposer([contact.phone], `Hi ${contact.name}. ${alert.message} Could you please check in with ${name}?`);
      if (result === 'unavailable') toast('This device cannot open a text message.', 'error');
    });
  };

  const pullToRefresh = async () => {
    setPulling(true);
    await refresh('alerts');
    setPulling(false);
  };

  const renderAlert = (alert: ApiAlert, isOpen: boolean) => (
    <Card key={alert.id} style={styles.card}>
      <View style={styles.top}>
        <IconBadge icon={alert.type === 'LOW_BATTERY' ? 'battery' : 'bell'} tone={isOpen ? 'coral' : 'neutral'} size={40} />
        <View style={styles.flex}>
          <AppText variant="title">{alert.title}</AppText>
          <AppText variant="small" color={colors.textMuted}>
            {alert.message}
          </AppText>
          <AppText variant="caption" color={colors.textMuted}>
            {manilaDateKey(alert.createdAt)} {formatManilaTime(alert.createdAt)} · {ago(alert.createdAt)}
          </AppText>
          <View style={styles.tags}>
            {alert.smsCount > 0 ? <Tag label={`${alert.smsCount} text${alert.smsCount === 1 ? '' : 's'} sent`} tone="blue" icon="message-square" /> : null}
            {alert.acknowledgedAt ? <Tag label={`Seen by ${alert.acknowledgedByName ?? 'family'}`} tone="teal" icon="check" /> : null}
            {alert.resolvedAt ? <Tag label="Resolved" tone="teal" icon="check-circle" /> : null}
          </View>
          {alert.resolution ? (
            <AppText variant="caption" color={colors.textMuted}>
              {alert.resolution}
            </AppText>
          ) : null}
        </View>
      </View>
      {isOpen ? (
        <>
          <Button compact variant="teal" icon="check" label="Acknowledge" loading={busyId === alert.id} onPress={() => void acknowledge(alert)} />
          {alert.doseEventId ? (
            <Button compact variant="secondary" icon="edit-2" label="Review in History" onPress={() => router.push('/history')} />
          ) : null}
          <Button compact variant="ghost" icon="message-circle" label="Text family yourself" onPress={() => setTexting(alert)} />
        </>
      ) : null}
    </Card>
  );

  return (
    <Screen onRefresh={() => void pullToRefresh()} refreshing={pulling} header={<ScreenHeader title="Care alerts" />}>
      <Segmented
        label="Alerts or texts"
        value={view}
        onChange={setView}
        options={[
          { value: 'alerts', label: `Alerts${open.length ? ` (${open.length})` : ''}` },
          { value: 'texts', label: 'Texts sent' },
        ]}
      />

      {!fetched && !error ? <LiveLoading label="Loading alerts…" /> : null}
      {!fetched && error ? <LiveError message={error} onRetry={() => void refresh('alerts')} /> : null}
      {fetched && error ? <StaleNotice message={error} onRetry={() => void refresh('alerts')} /> : null}

      {fetched && view === 'alerts' ? (
        <>
          {open.length === 0 ? <EmptyState title="All is calm" message="There are no open alerts right now." /> : open.map((alert) => renderAlert(alert, true))}
          {closed.length > 0 ? (
            <>
              <AppText variant="eyebrow" color={colors.textMuted}>
                Earlier
              </AppText>
              {closed.slice(0, 15).map((alert) => renderAlert(alert, false))}
            </>
          ) : null}
        </>
      ) : null}

      {fetched && view === 'texts' ? (
        <>
          <Notice
            icon="message-square"
            tone="honey"
            message="These are the alert texts the Yakap server sends to your care circle. In this prototype they are simulated, so no real SMS is delivered."
          />
          {sms.length === 0 ? (
            <EmptyState title="No texts yet" message="Texts appear here when a dose is missed." />
          ) : (
            <Card style={styles.list}>
              {sms.slice(0, 40).map((message, index) => (
                <View key={message.id}>
                  {index > 0 ? <Divider /> : null}
                  <View style={styles.sms}>
                    <AppText variant="smallBold">
                      To {message.toName} · {message.toPhone}
                    </AppText>
                    <AppText variant="small" color={colors.textMuted}>
                      {message.body}
                    </AppText>
                    <AppText variant="caption" color={colors.textMuted}>
                      {ago(message.sentAt)}
                    </AppText>
                  </View>
                </View>
              ))}
            </Card>
          )}
        </>
      ) : null}

      <BottomSheet
        visible={Boolean(texting)}
        onClose={() => setTexting(null)}
        title="Who should get a text?"
        subtitle="Your messages app opens with a prepared note for you to review and send."
      >
        {reachable.length === 0 ? (
          <>
            <AppText color={colors.textMuted}>Add a contact who agreed to receive texts, then try again.</AppText>
            <Button
              label="Open care circle"
              onPress={() => {
                setTexting(null);
                afterSheetClose(() => router.push('/settings/care-circle'));
              }}
            />
          </>
        ) : (
          reachable.map((contact) => (
            <Button
              key={contact.id}
              variant="secondary"
              icon="message-circle"
              label={`${contact.name} · ${contact.relationship}`}
              onPress={() => texting && text(texting, contact)}
            />
          ))
        )}
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: spacing.xs },
  top: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', marginBottom: spacing.xxs },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  list: { paddingVertical: spacing.xxs },
  sms: { paddingVertical: spacing.sm, gap: 2 },
});
