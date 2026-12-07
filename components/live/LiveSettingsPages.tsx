import { format, formatDistanceToNow } from 'date-fns';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { BearMascot } from '@/components/bear/BearMascot';
import { LiveError, LiveLoading } from '@/components/live/LiveBits';
import { AppText } from '@/components/ui/AppText';
import { Divider, EmptyState, IconBadge, Notice, Tag } from '@/components/ui/Bits';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PhoneField, SelectField, TextField, ToggleRow } from '@/components/ui/Fields';
import { Icon } from '@/components/ui/Icon';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { CONTACT_RELATIONSHIP_OPTIONS } from '@/constants/defaults';
import { colors, spacing } from '@/constants/theme';
import { useFeedback } from '@/contexts/FeedbackContext';
import { useLivePatient } from '@/hooks/useLive';
import { ApiError, errorMessage } from '@/lib/api/client';
import type { ApiContact } from '@/lib/api/types';
import { openSmsComposer } from '@/services/sms';
import { useLiveStore } from '@/stores/liveStore';
import { dateKeyToLocal } from '@/utils/manila';
import { displayPhone } from '@/utils/phone';
import { formatTime } from '@/utils/schedule';

// ---- Profile -------------------------------------------------------------------------------

export function LiveProfile() {
  const user = useLiveStore((state) => state.user);
  const patient = useLivePatient();
  const updatePatient = useLiveStore((state) => state.updatePatient);
  const { toast } = useFeedback();
  const [fullName, setFullName] = useState(patient?.fullName ?? '');
  const [nickname, setNickname] = useState(patient?.nickname ?? '');
  const [birthYear, setBirthYear] = useState(patient?.birthYear ? String(patient.birthYear) : '');
  const [notes, setNotes] = useState(patient?.notes ?? '');
  const [errors, setErrors] = useState<Partial<Record<'fullName' | 'nickname' | 'birthYear' | 'notes' | 'form', string>>>({});
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const year = birthYear.trim() ? Number(birthYear) : null;
    const next: typeof errors = {};
    if (fullName.trim().length < 2) next.fullName = 'Please enter their full name.';
    if (!nickname.trim()) next.nickname = 'Please enter what the bear should call them.';
    if (year !== null && (!Number.isInteger(year) || year < 1900 || year > 2010)) next.birthYear = 'Enter a year between 1900 and 2010.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setBusy(true);
    try {
      await updatePatient({ fullName: fullName.trim(), nickname: nickname.trim(), birthYear: year, notes: notes.trim() || null });
      toast('Saved.');
      router.back();
    } catch (error) {
      if (error instanceof ApiError && error.details) {
        setErrors({
          fullName: error.fieldError('fullName'),
          nickname: error.fieldError('nickname'),
          birthYear: error.fieldError('birthYear'),
          notes: error.fieldError('notes'),
        });
      } else {
        setErrors({ form: errorMessage(error) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<ScreenHeader title="Profile" />} footer={<Button label="Save" onPress={() => void save()} loading={busy} />}>
      <AppText variant="h3">You</AppText>
      <Card style={styles.block}>
        <AppText variant="title">{user?.name}</AppText>
        <AppText variant="small" color={colors.textMuted}>
          {user?.email}
        </AppText>
        <AppText variant="caption" color={colors.textMuted}>
          Your name and email are managed by your Yakap Bear account.
        </AppText>
      </Card>

      <AppText variant="h3">The person you care for</AppText>
      <TextField label="Full name" value={fullName} onChangeText={setFullName} error={errors.fullName} autoCapitalize="words" maxLength={80} />
      <TextField
        label="What the bear calls them"
        value={nickname}
        onChangeText={setNickname}
        error={errors.nickname}
        hint="For example, Lola Rosa"
        autoCapitalize="words"
        maxLength={40}
      />
      <TextField label="Birth year (optional)" value={birthYear} onChangeText={setBirthYear} error={errors.birthYear} keyboardType="number-pad" maxLength={4} />
      <TextField label="Notes (optional)" value={notes} onChangeText={setNotes} error={errors.notes} multiline maxLength={500} />
      {patient?.relationship ? (
        <AppText variant="caption" color={colors.textMuted}>
          You are listed as their {patient.relationship.toLowerCase()}.
        </AppText>
      ) : null}
      {errors.form ? <Notice icon="alert-circle" tone="coral" message={errors.form} /> : null}
    </Screen>
  );
}

// ---- Care circle ---------------------------------------------------------------------------

export function ContactSheet({ visible, contact, onClose }: { visible: boolean; contact: ApiContact | null; onClose: () => void }) {
  const saveContact = useLiveStore((state) => state.saveContact);
  const { toast } = useFeedback();
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [phone, setPhone] = useState('');
  const [receivesSms, setReceivesSms] = useState(true);
  const [errors, setErrors] = useState<Partial<Record<'name' | 'relationship' | 'phone' | 'form', string>>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(contact?.name ?? '');
    setRelationship(contact?.relationship ?? '');
    setPhone(contact?.phone ?? '');
    setReceivesSms(contact?.receivesSms ?? true);
    setErrors({});
  }, [contact, visible]);

  const submit = async () => {
    const next: typeof errors = {};
    if (name.trim().length < 2) next.name = 'Please enter a name.';
    if (relationship.trim().length < 2) next.relationship = 'Please choose a relationship.';
    if (phone.replace(/\D/g, '').length < 9) next.phone = 'Please enter a full phone number.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setBusy(true);
    try {
      await saveContact({ name: name.trim(), relationship, phone: phone.trim(), receivesSms }, contact?.id);
      toast(contact ? 'Contact saved.' : 'Contact added.');
      onClose();
    } catch (error) {
      if (error instanceof ApiError && error.details) {
        setErrors({ name: error.fieldError('name'), relationship: error.fieldError('relationship'), phone: error.fieldError('phone') });
      } else {
        setErrors({ form: errorMessage(error) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={contact ? 'Edit contact' : 'Add contact'}
      footer={<Button label={contact ? 'Save' : 'Add contact'} onPress={() => void submit()} loading={busy} />}
    >
      <TextField label="Name" value={name} onChangeText={setName} error={errors.name} autoCapitalize="words" maxLength={80} />
      <SelectField
        label="Relationship"
        value={relationship}
        options={CONTACT_RELATIONSHIP_OPTIONS}
        onChange={setRelationship}
        error={errors.relationship}
      />
      <PhoneField label="Phone number" value={phone} onChangeText={setPhone} error={errors.phone} />
      <ToggleRow
        label="Text alerts"
        description="The Yakap server texts this person when a dose is missed."
        value={receivesSms}
        onChange={setReceivesSms}
      />
      <Notice icon="shield" message="Only add people who have agreed to receive care texts about your loved one." />
      {errors.form ? <Notice icon="alert-circle" tone="coral" message={errors.form} /> : null}
    </BottomSheet>
  );
}

export function LiveCareCircle() {
  const patient = useLivePatient();
  const contacts = useLiveStore((state) => state.contacts);
  const fetched = useLiveStore((state) => state.fetchedAt.contacts);
  const error = useLiveStore((state) => state.errors.contacts);
  const refresh = useLiveStore((state) => state.refresh);
  const deleteContact = useLiveStore((state) => state.deleteContact);
  const { confirm, toast } = useFeedback();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<ApiContact | null>(null);
  const name = patient?.nickname ?? 'your loved one';

  useFocusEffect(
    useCallback(() => {
      void refresh('contacts');
    }, [refresh]),
  );

  const remove = async (contact: ApiContact) => {
    const approved = await confirm({
      title: `Remove ${contact.name}?`,
      message: 'They will stop receiving care texts.',
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!approved) return;
    try {
      await deleteContact(contact.id);
      toast('Removed.');
    } catch (failure) {
      toast(errorMessage(failure), 'error');
    }
  };

  const openForm = (contact: ApiContact | null) => {
    setEditing(contact);
    setSheetOpen(true);
  };

  return (
    <Screen header={<ScreenHeader title="Care circle" />}>
      <Notice icon="shield" message={`These people help look after ${name}. Contacts with text alerts on get a text from the Yakap server when a dose is missed.`} />
      {!fetched && !error ? <LiveLoading label="Loading contacts…" /> : null}
      {!fetched && error ? <LiveError message={error} onRetry={() => void refresh('contacts')} /> : null}
      {fetched && contacts.length === 0 ? (
        <EmptyState title="No contacts yet" message={`Add someone you trust to help look after ${name}.`} actionLabel="Add contact" onAction={() => openForm(null)} />
      ) : null}
      {contacts.map((contact) => (
        <Card key={contact.id} style={styles.block}>
          <View style={styles.top}>
            <IconBadge icon="user" size={42} />
            <View style={styles.flex}>
              <AppText variant="title">{contact.name}</AppText>
              <AppText variant="small" color={colors.textMuted}>
                {contact.relationship} · {displayPhone(contact.phone)}
              </AppText>
              <View style={styles.tags}>
                {contact.receivesSms ? <Tag label="Text alerts on" tone="teal" icon="message-square" /> : <Tag label="Text alerts off" />}
              </View>
            </View>
          </View>
          <View style={styles.actions}>
            <Button compact variant="secondary" icon="phone" label="Call" containerStyle={styles.flex} onPress={() => void Linking.openURL(`tel:${contact.phone.replace(/\s/g, '')}`)} />
            <Button
              compact
              variant="secondary"
              icon="message-circle"
              label="Text"
              containerStyle={styles.flex}
              onPress={() => void openSmsComposer([contact.phone], `Hi ${contact.name}, this is about ${name}'s care.`)}
            />
          </View>
          <View style={styles.actions}>
            <Button compact variant="ghost" icon="edit-2" label="Edit" containerStyle={styles.flex} onPress={() => openForm(contact)} />
            <Button compact variant="ghost" icon="trash-2" label="Remove" containerStyle={styles.flex} onPress={() => void remove(contact)} />
          </View>
        </Card>
      ))}
      {contacts.length > 0 ? <Button label="Add contact" icon="plus" onPress={() => openForm(null)} /> : null}
      <ContactSheet visible={sheetOpen} contact={editing} onClose={() => setSheetOpen(false)} />
    </Screen>
  );
}

// ---- Bear ----------------------------------------------------------------------------------

export function LiveBear() {
  const patient = useLivePatient();
  const refreshAll = useLiveStore((state) => state.refreshAll);
  const device = patient?.device ?? null;
  const name = patient?.nickname ?? 'your loved one';

  return (
    <Screen header={<ScreenHeader title={`${name}'s bear`} />} onRefresh={() => void refreshAll()}>
      <Card style={styles.hero}>
        <BearMascot size={160} mood={device?.online ? 'happy' : 'sleepy'} floating={Boolean(device?.online)} />
        <AppText variant="h2">{device ? (device.online ? 'Online' : 'Offline') : 'No bear linked'}</AppText>
        {device ? <Tag label={`ID ${device.id}`} /> : null}
      </Card>
      {device ? (
        <Card style={styles.block}>
          <View style={styles.infoRow}>
            <AppText variant="small" color={colors.textMuted}>
              Battery
            </AppText>
            <AppText variant="smallBold" color={device.lowBattery ? colors.coralDeep : colors.text}>
              {device.batteryPct}%{device.lowBattery ? ' · low' : ''}
            </AppText>
          </View>
          <Divider />
          <View style={styles.infoRow}>
            <AppText variant="small" color={colors.textMuted}>
              Last seen
            </AppText>
            <AppText variant="smallBold">
              {device.lastSeenAt ? formatDistanceToNow(new Date(device.lastSeenAt), { addSuffix: true }) : 'Not yet'}
            </AppText>
          </View>
          <Divider />
          <View style={styles.infoRow}>
            <AppText variant="small" color={colors.textMuted}>
              Plan
            </AppText>
            <AppText variant="smallBold">
              {patient?.plan.status === 'INCLUDED' ? `Included, ${patient.plan.daysLeft} days left` : 'Expired'}
            </AppText>
          </View>
        </Card>
      ) : (
        <Notice icon="info" message="Your clinic or the Yakap team links a bear to this account. Once linked, its status appears here." />
      )}
      {device?.lowBattery ? <Notice icon="battery" tone="coral" message={`Please charge ${name}'s bear soon.`} /> : null}
      <Notice icon="info" message="This status is reported by the bear to the Yakap server. Pull down to refresh." />
    </Screen>
  );
}

// ---- Dose times ----------------------------------------------------------------------------

export function LivePlan() {
  const patient = useLivePatient();
  const schedules = useLiveStore((state) => state.schedules);
  const fetched = useLiveStore((state) => state.fetchedAt.schedules);
  const error = useLiveStore((state) => state.errors.schedules);
  const refresh = useLiveStore((state) => state.refresh);
  const name = patient?.nickname ?? 'your loved one';

  return (
    <Screen header={<ScreenHeader title="Dose times" />}>
      {!fetched && !error ? <LiveLoading label="Loading dose times…" /> : null}
      {!fetched && error ? <LiveError message={error} onRetry={() => void refresh('schedules')} /> : null}
      {fetched && schedules.length === 0 ? (
        <EmptyState title="No dose times yet" message={`Add ${name}'s first dose time.`} actionLabel="Add dose time" onAction={() => router.push('/medication/edit')} />
      ) : null}
      {schedules.map((schedule) => (
        <Card
          key={schedule.id}
          onPress={() => router.push({ pathname: '/medication/edit', params: { id: schedule.id } })}
          accessibilityLabel={`Edit ${schedule.label}`}
          style={styles.row}
        >
          <IconBadge icon="clock" size={42} />
          <View style={styles.flex}>
            <AppText variant="title">{schedule.label}</AppText>
            <AppText variant="small" color={colors.textMuted}>
              {formatTime(schedule.timeOfDay)} every day{schedule.pillNote ? ` · ${schedule.pillNote}` : ''}
            </AppText>
            <AppText variant="caption" color={colors.textMuted}>
              {schedule.voiceTitle ? `Voice: ${schedule.voiceTitle}` : 'No voice message'}
            </AppText>
          </View>
          <Icon name="chevron-right" size={20} color={colors.textMuted} />
        </Card>
      ))}
      {schedules.length > 0 ? <Button label="Add dose time" icon="plus" onPress={() => router.push('/medication/edit')} /> : null}
      <Notice icon="shield" tone="honey" message="Dose times should follow professional instructions. Yakap Bear never recommends or adjusts doses." />
    </Screen>
  );
}

export const formatDateKey = (key: string, pattern = 'EEE, MMM d') => format(dateKeyToLocal(key), pattern);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: spacing.xs },
  hero: { alignItems: 'center', gap: spacing.xs },
  top: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  actions: { flexDirection: 'row', gap: spacing.xs },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm, flexWrap: 'wrap' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
