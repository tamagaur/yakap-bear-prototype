import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LiveError, LiveLoading, StaleNotice } from '@/components/live/LiveBits';
import { DoseAssignList } from '@/components/voice/DoseAssignList';
import { VoiceRecorderCard } from '@/components/voice/VoiceRecorderCard';
import { Waveform, seededBars } from '@/components/voice/Waveform';
import { AppText } from '@/components/ui/AppText';
import { Divider, EmptyState, Notice, SectionHeader, Tag } from '@/components/ui/Bits';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TextField } from '@/components/ui/Fields';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { IconButton, Screen, ScreenHeader } from '@/components/ui/Screen';
import { colors, radii, spacing, TOUCH_TARGET } from '@/constants/theme';
import { afterSheetClose, useFeedback } from '@/contexts/FeedbackContext';
import type { DoseOption } from '@/hooks/useCareData';
import { useLivePatient } from '@/hooks/useLive';
import { usePlayback } from '@/hooks/useServices';
import { errorMessage } from '@/lib/api/client';
import type { ApiVoice } from '@/lib/api/types';
import { toggleLiveVoice } from '@/services/live/playVoice';
import { useLiveStore } from '@/stores/liveStore';
import { formatDuration } from '@/utils/doseText';
import { formatTime } from '@/utils/schedule';

function VoiceRow({ voice, onMenu }: { voice: ApiVoice; onMenu: () => void }) {
  const playback = usePlayback();
  const bars = useMemo(() => seededBars(voice.id, 26), [voice.id]);
  const isCurrent = playback.recordingId === voice.id;
  const isPlaying = isCurrent && playback.status === 'playing';
  const isLoading = isCurrent && playback.status === 'loading';
  const progress = isCurrent && playback.durationMs > 0 ? playback.positionMs / playback.durationMs : 0;
  const assigned = voice.assignedTo.map((item) => item.label).join(', ');

  return (
    <View style={styles.rowWrap}>
      <View style={styles.row}>
        <PressableScale
          accessibilityLabel={`${isPlaying ? 'Pause' : 'Play'} ${voice.title}`}
          onPress={() => void toggleLiveVoice(voice)}
          style={styles.play}
        >
          <Icon name={isPlaying ? 'pause' : isLoading ? 'loader' : 'play'} size={21} color={colors.textOnPrimary} />
        </PressableScale>
        <View style={styles.flex}>
          <AppText variant="title" numberOfLines={1}>
            {voice.title}
          </AppText>
          <AppText variant="small" color={colors.textMuted} numberOfLines={1}>
            {voice.durationSec !== null ? `${formatDuration(voice.durationSec * 1000)} · ` : ''}
            {assigned ? `Plays at ${assigned}` : 'Not assigned'}
          </AppText>
          <View style={styles.tags}>
            {voice.isSample ? <Tag label="Sample" tone="honey" /> : null}
            {voice.recordedByName ? <Tag label={`By ${voice.recordedByName}`} /> : null}
          </View>
        </View>
        <PressableScale accessibilityLabel={`Options for ${voice.title}`} onPress={onMenu} style={styles.more}>
          <Icon name="more-horizontal" size={22} />
        </PressableScale>
      </View>
      {isCurrent && playback.status !== 'error' ? <Waveform levels={bars} progress={progress} /> : null}
      {isCurrent && playback.status === 'error' ? (
        <Notice icon="alert-circle" tone="coral" message={playback.errorMessage ?? 'This recording could not be played.'} />
      ) : null}
    </View>
  );
}

export function LiveVoice() {
  const patient = useLivePatient();
  const voices = useLiveStore((state) => state.voices);
  const schedules = useLiveStore((state) => state.schedules);
  const voiceError = useLiveStore((state) => state.errors.voices);
  const voicesFetched = useLiveStore((state) => state.fetchedAt.voices);
  const refresh = useLiveStore((state) => state.refresh);
  const ensureFresh = useLiveStore((state) => state.ensureFresh);
  const uploadVoice = useLiveStore((state) => state.uploadVoice);
  const renameVoice = useLiveStore((state) => state.renameVoice);
  const assignVoice = useLiveStore((state) => state.assignVoice);
  const deleteVoice = useLiveStore((state) => state.deleteVoice);
  const { confirm, toast } = useFeedback();

  const [infoOpen, setInfoOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<ApiVoice | null>(null);
  const [renaming, setRenaming] = useState<ApiVoice | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [nameError, setNameError] = useState<string>();
  const [assigning, setAssigning] = useState<ApiVoice | null>(null);
  const [assignDraft, setAssignDraft] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const name = patient?.nickname ?? 'your loved one';

  useFocusEffect(
    useCallback(() => {
      ensureFresh('voices', 30_000);
      ensureFresh('schedules', 30_000);
    }, [ensureFresh]),
  );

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

  const saveRename = async () => {
    if (!renaming) return;
    if (!nameDraft.trim()) return setNameError('Please add a name.');
    setBusy(true);
    try {
      await renameVoice(renaming.id, nameDraft);
      setRenaming(null);
      toast('Renamed.');
    } catch (error) {
      setNameError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const saveAssignment = async () => {
    if (!assigning) return;
    setBusy(true);
    try {
      await assignVoice(assigning.id, assignDraft);
      setAssigning(null);
      toast('Saved.');
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = (voice: ApiVoice) => {
    setMenuFor(null);
    afterSheetClose(async () => {
      const approved = await confirm({
        title: `Delete "${voice.title}"?`,
        message: 'It is removed from the server, so the bear will stop playing it.',
        confirmLabel: 'Delete',
        destructive: true,
      });
      if (!approved) return;
      try {
        await deleteVoice(voice.id);
        toast('Deleted.');
      } catch (error) {
        toast(errorMessage(error), 'error');
      }
    });
  };

  return (
    <Screen
      tabbed
      header={
        <ScreenHeader
          large
          title="Voice"
          right={<IconButton icon="info" tone="card" label="About voice messages" onPress={() => setInfoOpen(true)} />}
        />
      }
    >
      <VoiceRecorderCard
        doseOptions={doseOptions}
        maxReached={false}
        saveTake={async (take) => {
          await uploadVoice({ uri: take.uri, durationMs: take.durationMs, title: take.name, scheduleIds: take.scheduleIds });
        }}
      />

      <View style={styles.savedHeader}>
        <View style={styles.flex}>
          <SectionHeader title="Saved messages" />
        </View>
        <Tag label={`${voices.length}`} />
      </View>

      {!voicesFetched && !voiceError ? <LiveLoading label="Loading messages…" /> : null}
      {!voicesFetched && voiceError ? <LiveError message={voiceError} onRetry={() => void refresh('voices')} /> : null}
      {voicesFetched && voiceError ? <StaleNotice message={voiceError} onRetry={() => void refresh('voices')} /> : null}

      {voicesFetched && voices.length === 0 ? (
        <EmptyState title="No messages yet" message={`Record a message above. The bear plays it for ${name} at dose time.`} />
      ) : null}
      {voices.length > 0 ? (
        <Card style={styles.list}>
          {voices.map((voice, index) => (
            <View key={voice.id}>
              {index > 0 ? <Divider /> : null}
              <VoiceRow voice={voice} onMenu={() => setMenuFor(voice)} />
            </View>
          ))}
        </Card>
      ) : null}

      <BottomSheet visible={infoOpen} onClose={() => setInfoOpen(false)} title="About voice messages">
        <AppText color={colors.textMuted}>
          Messages are saved on the Yakap server and synced to {name}'s bear, which plays the assigned message at dose time.
        </AppText>
        <Notice icon="info" message="Keep each message under 30 seconds. The bear has no microphone; it only plays saved messages." />
      </BottomSheet>

      <BottomSheet visible={Boolean(menuFor)} onClose={() => setMenuFor(null)} title={menuFor?.title}>
        <Button
          label="Rename"
          variant="secondary"
          icon="edit-2"
          onPress={() => {
            const voice = menuFor;
            setMenuFor(null);
            if (voice)
              afterSheetClose(() => {
                setNameDraft(voice.title);
                setNameError(undefined);
                setRenaming(voice);
              });
          }}
        />
        <Button
          label="Assign to dose times"
          variant="secondary"
          icon="calendar"
          onPress={() => {
            const voice = menuFor;
            setMenuFor(null);
            if (voice)
              afterSheetClose(() => {
                setAssignDraft(voice.assignedTo.map((item) => item.scheduleId));
                setAssigning(voice);
              });
          }}
        />
        <Button label="Delete" variant="danger" icon="trash-2" onPress={() => menuFor && remove(menuFor)} />
      </BottomSheet>

      <BottomSheet
        visible={Boolean(renaming)}
        onClose={() => setRenaming(null)}
        title="Rename"
        footer={<Button label="Save" onPress={() => void saveRename()} loading={busy} />}
      >
        <TextField
          label="Name"
          value={nameDraft}
          onChangeText={(value) => {
            setNameDraft(value);
            setNameError(undefined);
          }}
          error={nameError}
          maxLength={60}
        />
      </BottomSheet>

      <BottomSheet
        visible={Boolean(assigning)}
        onClose={() => setAssigning(null)}
        title="Assign to dose times"
        subtitle={assigning?.title}
        footer={<Button label="Save" onPress={() => void saveAssignment()} loading={busy} />}
      >
        <DoseAssignList options={doseOptions} selected={assignDraft} onChange={setAssignDraft} />
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  savedHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  list: { paddingVertical: spacing.xxs },
  rowWrap: { paddingVertical: spacing.xs, gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  play: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  more: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  tags: { flexDirection: 'row', gap: 4, flexWrap: 'wrap', marginTop: 2 },
});
