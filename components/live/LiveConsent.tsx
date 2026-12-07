import { format, formatDistanceToNow } from 'date-fns';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { LiveError, LiveLoading } from '@/components/live/LiveBits';
import { SignaturePad, signaturePng, type SignatureSvg } from '@/components/SignaturePad';
import { AppText } from '@/components/ui/AppText';
import { Divider, IconBadge, Notice, Tag } from '@/components/ui/Bits';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox, SelectField, TextField } from '@/components/ui/Fields';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { colors, radii, spacing } from '@/constants/theme';
import { useFeedback } from '@/contexts/FeedbackContext';
import { useLivePatient } from '@/hooks/useLive';
import { ApiError, errorMessage } from '@/lib/api/client';
import { useLiveStore } from '@/stores/liveStore';

const SHARED = ['Dose times and whether each dose was taken', 'Bear connection and battery status', 'Corrections and the reasons given'];
const NEVER_SHARED = ['Your voice recordings', 'Your family text messages', 'Anything from a microphone (the bear has none)'];

function BulletList({ icon, title, items }: { icon: IconName; title: string; items: string[] }) {
  return (
    <View style={styles.bullets}>
      <View style={styles.bulletTitle}>
        <Icon name={icon} size={18} color={colors.primary} />
        <AppText variant="title">{title}</AppText>
      </View>
      {items.map((item) => (
        <AppText key={item} variant="small" color={colors.textMuted} style={styles.bulletItem}>
          {item}
        </AppText>
      ))}
    </View>
  );
}

export function LiveConsent() {
  const user = useLiveStore((state) => state.user);
  const patient = useLivePatient();
  const consents = useLiveStore((state) => state.consents);
  const clinicians = useLiveStore((state) => state.clinicians);
  const accessLog = useLiveStore((state) => state.accessLog);
  const fetched = useLiveStore((state) => state.fetchedAt.consents);
  const error = useLiveStore((state) => state.errors.consents);
  const refresh = useLiveStore((state) => state.refresh);
  const grantConsent = useLiveStore((state) => state.grantConsent);
  const revokeConsent = useLiveStore((state) => state.revokeConsent);
  const { confirm, toast } = useFeedback();
  const svgRef = useRef<SignatureSvg | null>(null);

  const [clinicianId, setClinicianId] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [signedName, setSignedName] = useState(user?.name ?? '');
  const [signature, setSignature] = useState('');
  const [drawing, setDrawing] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<'clinician' | 'agreed' | 'signedName' | 'signature' | 'form', string>>>({});
  const [busy, setBusy] = useState(false);

  const name = patient?.nickname ?? 'your loved one';
  const active = consents.filter((consent) => consent.active);
  const past = consents.filter((consent) => !consent.active);
  const available = clinicians.filter((clinician) => !active.some((consent) => consent.clinician.id === clinician.id));

  useFocusEffect(
    useCallback(() => {
      void refresh('consents');
    }, [refresh]),
  );

  const clear = (field: keyof typeof errors) => setErrors((current) => ({ ...current, [field]: undefined, form: undefined }));
  const updateSignature = useCallback((path: string) => {
    setSignature(path);
    setErrors((current) => ({ ...current, signature: undefined }));
  }, []);

  const submit = async () => {
    const next: typeof errors = {};
    if (!clinicianId) next.clinician = 'Choose a clinician.';
    if (!agreed) next.agreed = 'Please tick the consent box.';
    if (signedName.trim().length < 2) next.signedName = 'Type your full name.';
    if (!signature) next.signature = 'Please sign in the box.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setBusy(true);
    try {
      const signatureDataUrl = await signaturePng(svgRef);
      await grantConsent({ clinicianId, signedName: signedName.trim(), signatureDataUrl });
      setClinicianId('');
      setAgreed(false);
      setSignature('');
      toast('Consent given.');
    } catch (failure) {
      if (failure instanceof ApiError && failure.details) {
        setErrors({
          clinician: failure.fieldError('clinicianId'),
          agreed: failure.fieldError('agreed'),
          signedName: failure.fieldError('signedName'),
          signature: failure.fieldError('signatureDataUrl'),
        });
      } else {
        setErrors({ form: errorMessage(failure) });
      }
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (consentId: string, clinicianName: string) => {
    const approved = await confirm({
      title: `Stop sharing with ${clinicianName}?`,
      message: `They will no longer see ${name}'s dose activity.`,
      confirmLabel: 'Revoke',
      destructive: true,
    });
    if (!approved) return;
    try {
      await revokeConsent(consentId);
      toast('Access revoked.');
    } catch (failure) {
      toast(errorMessage(failure), 'error');
    }
  };

  return (
    <Screen header={<ScreenHeader title="Sharing & consent" />} scrollEnabled={!drawing}>
      <View style={styles.hero}>
        <IconBadge icon="heart" size={52} />
        <AppText variant="h2" align="center">
          You decide what the clinic sees
        </AppText>
        <AppText variant="small" color={colors.textMuted} align="center">
          A clinician sees {name}'s dose activity only after you sign consent here.
        </AppText>
      </View>

      <Card style={styles.block}>
        <BulletList icon="check" title="Shared" items={SHARED} />
        <Divider />
        <BulletList icon="shield" title="Never shared" items={NEVER_SHARED} />
      </Card>

      {!fetched && !error ? <LiveLoading label="Loading consent…" /> : null}
      {!fetched && error ? <LiveError message={error} onRetry={() => void refresh('consents')} /> : null}

      {active.map((consent) => (
        <Card key={consent.id} style={styles.block}>
          <View style={styles.clinicRow}>
            <IconBadge icon="stethoscope" tone="blue" size={42} />
            <View style={styles.flex}>
              <AppText variant="title">{consent.clinician.name}</AppText>
              <AppText variant="small" color={colors.textMuted}>
                {[consent.clinician.title, consent.clinician.clinicName].filter(Boolean).join(' · ')}
              </AppText>
            </View>
            <Tag label="Active" tone="teal" icon="check-circle" />
          </View>
          <AppText variant="caption" color={colors.textMuted}>
            Signed by {consent.signedName} on {format(new Date(consent.grantedAt), 'MMM d, yyyy')} (version {consent.consentVersion})
          </AppText>
          {consent.signatureDataUrl.startsWith('data:image') ? (
            <Image source={{ uri: consent.signatureDataUrl }} style={styles.signature} resizeMode="contain" accessibilityLabel="Signature" />
          ) : null}
          <Button compact variant="danger" label="Revoke access" onPress={() => void revoke(consent.id, consent.clinician.name)} />
        </Card>
      ))}

      {fetched ? (
        <Card style={styles.block}>
          <AppText variant="h3">{active.length > 0 ? 'Share with another clinician' : 'Give consent'}</AppText>
          {available.length === 0 ? (
            <AppText variant="small" color={colors.textMuted}>
              Every available clinician already has access.
            </AppText>
          ) : (
            <>
              <SelectField
                label="Clinician"
                value={clinicianId}
                onChange={(value) => {
                  setClinicianId(value);
                  clear('clinician');
                }}
                error={errors.clinician}
                options={available.map((clinician) => ({
                  value: clinician.id,
                  label: clinician.name,
                  description: [clinician.title, clinician.clinicName].filter(Boolean).join(' · '),
                }))}
              />
              <Checkbox
                label={`I authorize this clinician to view ${name}'s dose activity for care coordination.`}
                checked={agreed}
                onChange={(value) => {
                  setAgreed(value);
                  clear('agreed');
                }}
                error={errors.agreed}
              />
              <TextField
                label="Your full name"
                value={signedName}
                onChangeText={(value) => {
                  setSignedName(value);
                  clear('signedName');
                }}
                error={errors.signedName}
                autoCapitalize="words"
                maxLength={80}
              />
              <SignaturePad value={signature} onChange={updateSignature} onDrawingChange={setDrawing} svgRef={svgRef} />
              {errors.signature ? (
                <AppText variant="caption" color={colors.coralDeep}>
                  {errors.signature}
                </AppText>
              ) : null}
              {errors.form ? <Notice icon="alert-circle" tone="coral" message={errors.form} /> : null}
              <Button label="Give consent" onPress={() => void submit()} loading={busy} />
            </>
          )}
        </Card>
      ) : null}

      {fetched ? (
        <Card style={styles.block}>
          <AppText variant="h3">Who viewed the record</AppText>
          {accessLog.length === 0 ? (
            <AppText variant="small" color={colors.textMuted}>
              No clinician has viewed {name}'s record yet.
            </AppText>
          ) : (
            accessLog.slice(0, 20).map((entry, index) => (
              <View key={entry.id}>
                {index > 0 ? <Divider /> : null}
                <View style={styles.logRow}>
                  <Icon name="eye" size={15} color={colors.textMuted} />
                  <View style={styles.flex}>
                    <AppText variant="small">
                      {entry.actorName}
                      {entry.clinicName ? ` · ${entry.clinicName}` : ''}
                    </AppText>
                    <AppText variant="caption" color={colors.textMuted}>
                      {entry.summary} · {formatDistanceToNow(new Date(entry.simTime), { addSuffix: true })}
                    </AppText>
                  </View>
                </View>
              </View>
            ))
          )}
        </Card>
      ) : null}

      {past.length > 0 ? (
        <AppText variant="caption" color={colors.textMuted}>
          Past consents: {past.map((consent) => `${consent.clinician.name} (revoked ${consent.revokedAt ? format(new Date(consent.revokedAt), 'MMM d') : ''})`).join(', ')}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { alignItems: 'center', gap: spacing.xs },
  block: { gap: spacing.sm },
  bullets: { gap: 4 },
  bulletTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: 2 },
  bulletItem: { paddingLeft: 26 },
  clinicRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  signature: { width: '100%', height: 70, borderRadius: radii.sm, backgroundColor: colors.cream },
  logRow: { flexDirection: 'row', gap: spacing.xs, alignItems: 'flex-start', paddingVertical: spacing.xs },
});
