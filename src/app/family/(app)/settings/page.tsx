"use client";

import clsx from "clsx";
import {
  Check,
  CreditCard,
  Eye,
  HeartPulse,
  Phone,
  Plane,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { type FormEvent, useState } from "react";
import useSWR from "swr";
import { useFamilyContext } from "@/components/family/family-context";
import { SignaturePad } from "@/components/family/signature-pad";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { Notice } from "@/components/ui/notice";
import { Pill } from "@/components/ui/status-pill";
import { Switch } from "@/components/ui/switch";
import { useSimClock } from "@/hooks/use-sim-clock";
import { apiFetch, errorMessage, fetcher } from "@/lib/api-client";
import { AWAY_REASONS, type AwayDTO } from "@/lib/contracts/away";
import type { AccessLogEntryDTO, ClinicianDTO, ConsentDTO } from "@/lib/contracts/consents";
import type { ContactDTO } from "@/lib/contracts/patients";
import { addDaysToKey, formatDateTime, formatShortDate, manilaDateKey } from "@/lib/time";

type PaymentChannel = "gcash" | "maya" | "card";

const PAYMENT_CHANNELS: { id: PaymentChannel; label: string; badge: string; sampleAcct: string }[] = [
  { id: "gcash", label: "GCash", badge: "E-wallet", sampleAcct: "0917 ••• 4821 (Demo)" },
  { id: "maya", label: "Maya", badge: "E-wallet", sampleAcct: "0918 ••• 9104 (Demo)" },
  { id: "card", label: "Visa / Mastercard", badge: "Debit / Credit", sampleAcct: "•••• •••• •••• 4242 (Demo)" },
];

export default function FamilySettingsPage() {
  const { user, patient, refreshPatients } = useFamilyContext();
  const { now } = useSimClock(10_000);
  const todayKey = manilaDateKey(now ?? new Date());

  const { data: cliniciansData } = useSWR<{ clinicians: ClinicianDTO[] }>("/api/clinicians", fetcher);
  const { data: consentsData, mutate: mutateConsents } = useSWR<{ consents: ConsentDTO[] }>(
    `/api/patients/${patient.id}/consents`,
    fetcher,
  );
  const { data: awayData, mutate: mutateAway } = useSWR<{ periods: AwayDTO[] }>(
    `/api/patients/${patient.id}/away`,
    fetcher,
  );
  const { data: contactsData, mutate: mutateContacts } = useSWR<{ contacts: ContactDTO[] }>(
    `/api/patients/${patient.id}/contacts`,
    fetcher,
  );
  const { data: accessData, mutate: mutateAccess } = useSWR<{ entries: AccessLogEntryDTO[] }>(
    `/api/patients/${patient.id}/access-log`,
    fetcher,
  );

  // Consent form state
  const [clinicianId, setClinicianId] = useState("");
  const [signedName, setSignedName] = useState(user.name);
  const [agreed, setAgreed] = useState(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [consentBusy, setConsentBusy] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [consentSuccess, setConsentSuccess] = useState<string | null>(null);
  const [revokeId, setRevokeId] = useState<string | null>(null);

  // Away form state
  const [awayStart, setAwayStart] = useState<string | null>(null);
  const [awayEnd, setAwayEnd] = useState<string | null>(null);
  const [awayReason, setAwayReason] = useState<(typeof AWAY_REASONS)[number]>("Travel");
  const [awayNote, setAwayNote] = useState("");
  const [awayBusy, setAwayBusy] = useState(false);
  const [awayError, setAwayError] = useState<string | null>(null);

  // Contacts form state
  const [contactName, setContactName] = useState("");
  const [contactRel, setContactRel] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactBusy, setContactBusy] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  // Mock Family Plan payment UI state (demo-only, no backend billing)
  const [payChannel, setPayChannel] = useState<PaymentChannel>("gcash");
  const [autoRenewMock, setAutoRenewMock] = useState(false);
  const [mockSaved, setMockSaved] = useState<string | null>(null);

  const clinicians = cliniciansData?.clinicians ?? [];
  const consents = consentsData?.consents ?? [];
  const periods = awayData?.periods ?? [];
  const contacts = contactsData?.contacts ?? [];
  const accessEntries = accessData?.entries ?? [];

  const effectiveClinicianId = clinicianId || clinicians[0]?.id || "";
  const effectiveAwayStart = awayStart ?? todayKey;
  const effectiveAwayEnd = awayEnd ?? addDaysToKey(todayKey, 2);

  const grantConsent = async (e: FormEvent) => {
    e.preventDefault();
    setConsentBusy(true);
    setConsentError(null);
    setConsentSuccess(null);
    try {
      await apiFetch(`/api/patients/${patient.id}/consents`, {
        json: {
          clinicianId: effectiveClinicianId,
          agreed,
          signedName: signedName.trim(),
          signatureDataUrl: signatureDataUrl ?? "",
        },
      });
      setAgreed(false);
      setSignatureDataUrl(null);
      setConsentSuccess("Written consent recorded. The clinician can now view dose history on the Clinic dashboard.");
      await Promise.all([mutateConsents(), mutateAccess()]);
    } catch (err) {
      setConsentError(errorMessage(err));
    } finally {
      setConsentBusy(false);
    }
  };

  const revokeConsent = async (id: string) => {
    setRevokeId(id);
    setConsentError(null);
    setConsentSuccess(null);
    try {
      await apiFetch(`/api/consents/${id}/revoke`, { method: "POST" });
      setConsentSuccess("Consent revoked. The clinician's access ended immediately.");
      await Promise.all([mutateConsents(), mutateAccess()]);
    } catch (err) {
      setConsentError(errorMessage(err));
    } finally {
      setRevokeId(null);
    }
  };

  const createAway = async (e: FormEvent) => {
    e.preventDefault();
    setAwayBusy(true);
    setAwayError(null);
    try {
      await apiFetch(`/api/patients/${patient.id}/away`, {
        json: {
          startDate: effectiveAwayStart,
          endDate: effectiveAwayEnd,
          reason: awayReason,
          note: awayNote.trim() || null,
        },
      });
      setAwayNote("");
      await Promise.all([mutateAway(), refreshPatients()]);
    } catch (err) {
      setAwayError(errorMessage(err));
    } finally {
      setAwayBusy(false);
    }
  };

  const cancelAway = async (id: string) => {
    setAwayError(null);
    try {
      await apiFetch(`/api/away/${id}`, { method: "DELETE" });
      await Promise.all([mutateAway(), refreshPatients()]);
    } catch (err) {
      setAwayError(errorMessage(err));
    }
  };

  const addContact = async (e: FormEvent) => {
    e.preventDefault();
    setContactBusy(true);
    setContactError(null);
    try {
      await apiFetch(`/api/patients/${patient.id}/contacts`, {
        json: {
          name: contactName.trim(),
          relationship: contactRel.trim(),
          phone: contactPhone.trim(),
          receivesSms: true,
        },
      });
      setContactName("");
      setContactRel("");
      setContactPhone("");
      await mutateContacts();
    } catch (err) {
      setContactError(errorMessage(err));
    } finally {
      setContactBusy(false);
    }
  };

  const toggleContactSms = async (c: ContactDTO) => {
    setContactError(null);
    try {
      await apiFetch(`/api/contacts/${c.id}`, {
        method: "PATCH",
        json: { receivesSms: !c.receivesSms },
      });
      await mutateContacts();
    } catch (err) {
      setContactError(errorMessage(err));
    }
  };

  const removeContact = async (id: string) => {
    setContactError(null);
    try {
      await apiFetch(`/api/contacts/${id}`, { method: "DELETE" });
      await mutateContacts();
    } catch (err) {
      setContactError(errorMessage(err));
    }
  };

  const saveMockPayment = () => {
    const selected = PAYMENT_CHANNELS.find((c) => c.id === payChannel);
    setAutoRenewMock(true);
    setMockSaved(
      `Demo preview saved: ${selected?.label} (${selected?.sampleAcct}) set for optional ₱149/mo renewal after ${formatShortDate(patient.plan.includedUntil)}. No real payment or charge occurs.`,
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-black text-cocoa sm:text-3xl">Consent, away mode &amp; plan</h1>
        <p className="mt-1 text-sm text-muted">
          Control who can view {patient.nickname}&apos;s logs, pause alerts during travel, manage SMS caregivers, and
          preview the Family Plan.
        </p>
      </div>

      {/* 1. Written Clinician Consent */}
      <Card>
        <CardHeader
          icon={<ShieldCheck className="size-4" aria-hidden />}
          title="Written clinician consent"
          description="Clinicians cannot see any patient record unless a family caregiver signs written consent. Access stops immediately on revoke."
        />
        <div className="grid gap-6 p-5 lg:grid-cols-2">
          <div className="space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-wider text-muted">Current &amp; past consents</p>
            {consentError && <Notice tone="error">{consentError}</Notice>}
            {consentSuccess && <Notice tone="success">{consentSuccess}</Notice>}
            {consents.length === 0 ? (
              <p className="rounded-soft border border-line bg-cream/60 p-4 text-sm text-muted">
                No clinician has consent right now.
              </p>
            ) : (
              consents.map((c) => (
                <div key={c.id} className="rounded-soft border border-line bg-paper p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-black text-cocoa">{c.clinician.name}</p>
                        <Pill tone={c.active ? "consent" : "neutral"} compact>
                          {c.active ? "Active consent" : "Revoked"}
                        </Pill>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {[c.clinician.title, c.clinician.clinicName].filter(Boolean).join(" · ")}
                      </p>
                      <p className="mt-1 text-[11px] text-cocoa-700">
                        Signed by <strong>{c.signedName}</strong> ({formatShortDate(c.grantedAt)})
                        {c.revokedAt ? ` · Revoked ${formatShortDate(c.revokedAt)}` : ""}
                      </p>
                    </div>
                    {c.active && (
                      <Button
                        variant="danger"
                        size="sm"
                        loading={revokeId === c.id}
                        onClick={() => revokeConsent(c.id)}
                      >
                        Revoke
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={grantConsent} className="space-y-3 rounded-soft border border-line bg-cream/60 p-4">
            <p className="text-xs font-extrabold uppercase tracking-wider text-cocoa">Grant written consent</p>
            <Field label="Clinician" htmlFor="consent-clinician" required>
              <Select
                id="consent-clinician"
                value={effectiveClinicianId}
                onChange={(e) => setClinicianId(e.target.value)}
                required
              >
                {clinicians.map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    {cl.name}
                    {cl.clinicName ? ` — ${cl.clinicName}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Your full name" htmlFor="consent-name" required>
              <Input
                id="consent-name"
                value={signedName}
                onChange={(e) => setSignedName(e.target.value)}
                required
              />
            </Field>
            <Field label="Written signature" htmlFor="consent-sig" required>
              <SignaturePad onChange={setSignatureDataUrl} disabled={consentBusy} />
            </Field>
            <Checkbox
              id="consent-agree"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              label={
                <span className="text-xs leading-relaxed font-semibold text-cocoa-800">
                  I authorize this clinician to view {patient.nickname}&apos;s self-reported dose logs and export
                  check-up summaries until I revoke consent.
                </span>
              }
            />
            <Button
              type="submit"
              variant="teal"
              loading={consentBusy}
              disabled={!effectiveClinicianId || !agreed || !signatureDataUrl || signedName.trim().length < 2}
              className="w-full"
            >
              Sign &amp; grant consent
            </Button>
          </form>
        </div>
      </Card>

      {/* 2. Family Plan & Mock Payment Processing Preview */}
      <Card>
        <CardHeader
          icon={<Wallet className="size-4" aria-hidden />}
          title="Family Plan & subscription preview"
          description="Every Yakap Bear bundle (₱4,990) includes 6 months of SMS alerts & cloud history. Voice reminders never lock behind a paywall."
          action={
            <Pill tone={patient.plan.status === "INCLUDED" ? "taken" : "warning"}>
              {patient.plan.status === "INCLUDED"
                ? `Included · ${patient.plan.daysLeft}d left`
                : "6-month included period ended"}
            </Pill>
          }
        />
        <div className="grid gap-6 p-5 lg:grid-cols-[0.95fr_1.05fr]">
          <div className="space-y-3">
            <div className="rounded-soft border border-line bg-paper p-4">
              <p className="text-xs font-extrabold uppercase tracking-wider text-muted">Current coverage</p>
              <p className="mt-1 font-display text-2xl font-black text-cocoa tabular">
                {patient.plan.status === "INCLUDED" ? "Free (6-month starter included)" : "Optional ₱149 / month"}
              </p>
              <p className="mt-1 text-xs text-cocoa-700">
                Included SMS alerts &amp; cloud history until{" "}
                <strong>{formatShortDate(patient.plan.includedUntil)}</strong> ({patient.plan.daysLeft} days left).
              </p>
              <ul className="mt-3 space-y-1.5 text-xs font-semibold text-cocoa-700">
                <li className="flex items-center gap-2">
                  <Check className="size-3.5 text-taken" aria-hidden /> Offline &amp; Wi-Fi voice reminders on the bear:
                  Always free (no subscription needed)
                </li>
                <li className="flex items-center gap-2">
                  <Check className="size-3.5 text-taken" aria-hidden /> Optional ₱149/mo Family Plan after month 6:
                  Caregiver SMS alerts &amp; 12-month cloud log sync
                </li>
              </ul>
            </div>
          </div>

          <div className="rounded-soft border border-line bg-cream/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-cocoa">
                Payment method preview (Month 7+ renewal)
              </p>
              <Pill tone="warning" compact>
                Demo UI · No real charge
              </Pill>
            </div>
            <p className="mt-1 text-xs text-muted">
              Shows how families optionally renew SMS alerts via Philippine e-wallets or card at{" "}
              <strong className="text-cocoa">₱149 / month</strong> after the included 6 months.
            </p>

            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {PAYMENT_CHANNELS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setPayChannel(ch.id);
                    setMockSaved(null);
                  }}
                  className={clsx(
                    "rounded-xl border p-3 text-left transition-colors",
                    payChannel === ch.id
                      ? "border-teal bg-white ring-1 ring-teal"
                      : "border-line bg-paper hover:bg-white",
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-black text-cocoa">{ch.label}</span>
                    <CreditCard className="size-3.5 text-muted" aria-hidden />
                  </div>
                  <p className="mt-0.5 text-[11px] font-semibold text-muted">{ch.badge}</p>
                </button>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-3.5 py-2.5 text-xs">
              <div>
                <p className="font-bold text-cocoa">
                  {PAYMENT_CHANNELS.find((c) => c.id === payChannel)?.sampleAcct}
                </p>
                <p className="text-muted">
                  Next charge: ₱0 today · Optional ₱149/mo starts after {formatShortDate(patient.plan.includedUntil)}
                </p>
              </div>
              <Button type="button" size="sm" variant="teal" onClick={saveMockPayment}>
                {autoRenewMock ? "Auto-renew preview active" : "Preview ₱149/mo renewal"}
              </Button>
            </div>

            {mockSaved && (
              <Notice tone="info" className="mt-3">
                {mockSaved}
              </Notice>
            )}
          </div>
        </div>
      </Card>

      {/* 3. Away Mode + Caregiver SMS Contacts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            icon={<Plane className="size-4" aria-hidden />}
            title="Away mode"
            description="Pause reminders and missed-dose alerts during travel or hospital stays without lowering adherence."
          />
          <div className="space-y-4 p-5">
            {awayError && <Notice tone="error">{awayError}</Notice>}
            <form onSubmit={createAway} className="space-y-3 rounded-soft border border-line bg-cream/60 p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Start date" htmlFor="away-start" required>
                  <Input
                    id="away-start"
                    type="date"
                    value={effectiveAwayStart}
                    onChange={(e) => setAwayStart(e.target.value)}
                    required
                  />
                </Field>
                <Field label="End date" htmlFor="away-end" required>
                  <Input
                    id="away-end"
                    type="date"
                    value={effectiveAwayEnd}
                    onChange={(e) => setAwayEnd(e.target.value)}
                    required
                  />
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Reason" htmlFor="away-reason" required>
                  <Select
                    id="away-reason"
                    value={awayReason}
                    onChange={(e) => setAwayReason(e.target.value as (typeof AWAY_REASONS)[number])}
                  >
                    {AWAY_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Note (optional)" htmlFor="away-note">
                  <Input
                    id="away-note"
                    placeholder="e.g., Batangas weekend"
                    value={awayNote}
                    onChange={(e) => setAwayNote(e.target.value)}
                  />
                </Field>
              </div>
              <Button type="submit" size="sm" variant="secondary" loading={awayBusy}>
                Schedule away pause
              </Button>
            </form>

            {periods.length > 0 && (
              <div className="space-y-2">
                {periods.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-soft border border-line bg-paper px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-black text-cocoa">{p.reason}</span> · {p.startDate} → {p.endDate}{" "}
                      <Pill tone={p.state === "ACTIVE" ? "away" : p.state === "CANCELLED" ? "neutral" : "upcoming"} compact>
                        {p.state}
                      </Pill>
                      {p.note && <p className="mt-0.5 text-muted">{p.note}</p>}
                    </div>
                    {(p.state === "ACTIVE" || p.state === "UPCOMING") && (
                      <button
                        type="button"
                        onClick={() => cancelAway(p.id)}
                        className="font-bold text-missed-ink hover:underline"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            icon={<Users className="size-4" aria-hidden />}
            title="Caregiver SMS contacts"
            description="People who receive simulated SMS texts when a dose is missed or battery is low."
          />
          <div className="space-y-4 p-5">
            {contactError && <Notice tone="error">{contactError}</Notice>}
            <div className="space-y-2.5">
              {contacts.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-soft border border-line bg-paper p-3"
                >
                  <div>
                    <p className="text-sm font-black text-cocoa">
                      {c.name} <span className="text-xs font-semibold text-muted">· {c.relationship}</span>
                    </p>
                    <p className="text-xs text-muted tabular">{c.phone}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Switch
                      id={`sms-${c.id}`}
                      checked={c.receivesSms}
                      onChange={() => toggleContactSms(c)}
                      label="SMS"
                    />
                    {contacts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeContact(c.id)}
                        aria-label={`Remove ${c.name}`}
                        className="grid size-8 place-items-center rounded-lg text-muted hover:bg-missed-soft/40 hover:text-missed-ink"
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={addContact} className="space-y-3 rounded-soft border border-line bg-cream/60 p-4">
              <p className="text-xs font-extrabold uppercase tracking-wider text-cocoa">Add caregiver</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  placeholder="Full name"
                  aria-label="Caregiver name"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  required
                />
                <Input
                  placeholder="Relationship"
                  aria-label="Relationship"
                  value={contactRel}
                  onChange={(e) => setContactRel(e.target.value)}
                  required
                />
                <Input
                  placeholder="+63 917 555 0100"
                  aria-label="Mobile number"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  required
                />
              </div>
              <Button
                type="submit"
                size="sm"
                variant="secondary"
                icon={<Plus className="size-3.5" aria-hidden />}
                loading={contactBusy}
              >
                Add SMS contact
              </Button>
            </form>
          </div>
        </Card>
      </div>

      {/* 4. Access Transparency Log & Crisis Hotlines (M13) */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            icon={<Eye className="size-4" aria-hidden />}
            title="Privacy & clinician access log"
            description="Every clinic view, CSV/PDF export, consent change, and correction for this patient."
          />
          <div className="max-h-80 space-y-2.5 overflow-y-auto p-5">
            {accessEntries.length === 0 ? (
              <p className="text-sm text-muted">No clinic views or exports recorded yet.</p>
            ) : (
              accessEntries.map((entry) => (
                <div key={entry.id} className="rounded-xl border border-line bg-paper px-3.5 py-2.5 text-xs">
                  <p className="font-bold text-cocoa">
                    {entry.actorName}
                    {entry.clinicName ? ` (${entry.clinicName})` : ""}
                  </p>
                  <p className="mt-0.5 text-cocoa-700">{entry.summary}</p>
                  <p className="mt-0.5 text-[11px] text-muted">{formatDateTime(entry.simTime)}</p>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card variant="warm">
          <CardHeader
            icon={<HeartPulse className="size-4 text-missed-ink" aria-hidden />}
            title="Care safety notice & crisis hotlines"
            description="Important clinical boundary for families and caregivers."
          />
          <div className="space-y-3 p-5 text-xs text-cocoa-800">
            <div className="flex items-start gap-2 rounded-xl border border-missed/30 bg-white/80 p-3">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-missed-ink" aria-hidden />
              <p className="leading-relaxed font-semibold">
                <strong>Not a medical or crisis service:</strong> Yakap Bear is a supportive medication reminder and
                caregiver log. It does not dispense pills, diagnose conditions, replace psychiatric check-ups, or monitor
                emergencies.
              </p>
            </div>
            <div className="space-y-1.5 rounded-xl bg-white/80 p-3.5 font-semibold">
              <p className="text-xs font-black text-cocoa uppercase">Philippines Mental Health &amp; Crisis Support (24/7)</p>
              <p className="flex items-center gap-2">
                <Phone className="size-3.5 text-teal" aria-hidden /> NCMH Crisis Hotline: <strong>1553</strong> (Luzon
                landline) · <strong>0917-899-8727</strong>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="size-3.5 text-teal" aria-hidden /> Hopeline PH: <strong>2919</strong> (Globe/TM) ·{" "}
                <strong>(02) 8804-4673</strong>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="size-3.5 text-teal" aria-hidden /> In Touch Crisis Line: <strong>(02) 8893-7603</strong> ·
                Medical Emergency: <strong>911</strong>
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
