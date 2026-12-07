/**
 * Response and request shapes of the Yakap Rust API, kept in step with the web app's
 * contracts (src/lib/contracts on the prototype-notfinal branch).
 * Dates are Asia/Manila: date keys are "YYYY-MM-DD", schedule times are "HH:mm" (24-hour),
 * and timestamps are ISO-8601 in UTC.
 */

export type ApiDoseStatus = 'UPCOMING' | 'REMINDED' | 'TAKEN' | 'LATE' | 'MISSED' | 'AWAY';
export type LoggedBy = 'BEAR' | 'OFFLINE_SYNC' | 'FAMILY';

export interface ApiUser {
  id: string;
  name: string;
  email: string;
  role: 'FAMILY' | 'CLINICIAN' | 'CLINIC_ADMIN';
  clinicName: string | null;
  title: string | null;
}

export interface ApiDevice {
  id: string;
  batteryPct: number;
  lowBattery: boolean;
  online: boolean;
  lastSeenAt: string | null;
}

export interface ApiPatient {
  id: string;
  fullName: string;
  nickname: string;
  birthYear: number | null;
  notes: string | null;
  relationship: string | null;
  device: ApiDevice | null;
  plan: { includedUntil: string; daysLeft: number; status: 'INCLUDED' | 'EXPIRED' };
  awayNow: boolean;
}

export interface ApiContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  receivesSms: boolean;
}

export interface ApiContactInput {
  name: string;
  relationship: string;
  phone: string;
  receivesSms: boolean;
}

export interface ApiCorrection {
  id: string;
  fromStatus: ApiDoseStatus;
  toStatus: ApiDoseStatus;
  fromTakenAt: string | null;
  toTakenAt: string | null;
  reason: string;
  correctedByName: string;
  correctedAt: string;
}

export interface ApiDose {
  id: string;
  scheduleId: string;
  label: string;
  pillNote: string | null;
  scheduledFor: string;
  windowStart: string;
  onTimeEnd: string;
  lateEnd: string;
  status: ApiDoseStatus;
  takenAt: string | null;
  holdMs: number | null;
  loggedBy: LoggedBy | null;
  reminderCount: number;
  corrected: boolean;
  originalStatus: ApiDoseStatus | null;
  corrections: ApiCorrection[];
}

export interface ApiToday {
  now: string;
  dateKey: string;
  doses: ApiDose[];
  nextDose: ApiDose | null;
  openAlerts: number;
  awayNow: boolean;
}

export interface ApiDoseHistory {
  from: string;
  to: string;
  now: string;
  doses: ApiDose[];
}

export interface ApiSchedule {
  id: string;
  label: string;
  timeOfDay: string;
  windowMinutes: number;
  lateMinutes: number;
  pillNote: string | null;
  voiceMessageId: string | null;
  voiceTitle: string | null;
}

export interface ApiScheduleInput {
  label: string;
  timeOfDay: string;
  windowMinutes: number;
  lateMinutes: number;
  pillNote?: string | null;
  voiceMessageId?: string | null;
}

export interface ApiVoice {
  id: string;
  title: string;
  mimeType: string;
  durationSec: number | null;
  sizeBytes: number;
  recordedByName: string | null;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
  audioUrl: string;
  assignedTo: { scheduleId: string; label: string; timeOfDay: string }[];
}

export interface ApiAlert {
  id: string;
  type: 'MISSED_DOSE' | 'LOW_BATTERY';
  title: string;
  message: string;
  createdAt: string;
  acknowledgedAt: string | null;
  acknowledgedByName: string | null;
  resolvedAt: string | null;
  resolution: string | null;
  doseEventId: string | null;
  smsCount: number;
}

export interface ApiSms {
  id: string;
  toName: string;
  toPhone: string;
  body: string;
  sentAt: string;
  alertId: string | null;
}

export interface ApiClinician {
  id: string;
  name: string;
  title: string | null;
  clinicName: string | null;
}

export interface ApiConsent {
  id: string;
  clinician: ApiClinician;
  grantedByName: string;
  signedName: string;
  signatureDataUrl: string;
  consentVersion: string;
  grantedAt: string;
  revokedAt: string | null;
  revokedByName: string | null;
  active: boolean;
}

export interface ApiAccessLogEntry {
  id: string;
  action: string;
  actorName: string;
  clinicName: string | null;
  simTime: string;
  summary: string;
}

export const AWAY_REASONS = ['Travel', 'Hospital stay', 'Staying with family', 'Other'] as const;
export type AwayReason = (typeof AWAY_REASONS)[number];

export interface ApiAway {
  id: string;
  startDate: string;
  endDate: string;
  reason: string;
  note: string | null;
  createdByName: string;
  state: 'ACTIVE' | 'UPCOMING' | 'ENDED' | 'CANCELLED';
}

export const WINDOW_OPTIONS = [15, 30, 45, 60] as const;
export const LATE_OPTIONS = [30, 60, 90, 120] as const;
export const VOICE_MAX_BYTES = 2 * 1024 * 1024;
