import { request } from '@/lib/api/client';
import type {
  ApiAccessLogEntry,
  ApiAlert,
  ApiAway,
  ApiClinician,
  ApiConsent,
  ApiContact,
  ApiContactInput,
  ApiDose,
  ApiDoseHistory,
  ApiDoseStatus,
  ApiPatient,
  ApiSchedule,
  ApiScheduleInput,
  ApiSms,
  ApiToday,
  ApiUser,
  ApiVoice,
  AwayReason,
} from '@/lib/api/types';

const enc = encodeURIComponent;

/** Every endpoint the family app uses. All of them rely on the family session cookie. */
export const yakapApi = {
  auth: {
    login: (email: string, password: string) =>
      request<{ user: ApiUser }>('/api/auth/login', {
        json: { email: email.trim().toLowerCase(), password, area: 'family' },
        retry: true,
      }),
    signup: (name: string, email: string, password: string) =>
      request<{ user: ApiUser }>('/api/auth/signup', {
        json: { name: name.trim(), email: email.trim().toLowerCase(), password },
      }),
    logout: () => request<{ ok: true }>('/api/auth/logout', { method: 'POST', query: { area: 'family' }, retry: true }),
    me: () => request<{ user: ApiUser | null }>('/api/auth/me', { query: { area: 'family' } }),
  },

  patients: {
    list: () => request<{ patients: ApiPatient[] }>('/api/patients'),
    get: (id: string) => request<{ patient: ApiPatient }>(`/api/patients/${enc(id)}`),
    create: (input: {
      fullName: string;
      nickname: string;
      birthYear?: number | null;
      relationship: string;
      contacts?: ApiContactInput[];
    }) => request<{ patient: ApiPatient }>('/api/patients', { json: input }),
    update: (id: string, patch: { fullName?: string; nickname?: string; birthYear?: number | null; notes?: string | null }) =>
      request<{ patient: ApiPatient }>(`/api/patients/${enc(id)}`, { method: 'PATCH', json: patch }),
  },

  contacts: {
    list: (patientId: string) => request<{ contacts: ApiContact[] }>(`/api/patients/${enc(patientId)}/contacts`),
    create: (patientId: string, input: ApiContactInput) =>
      request<{ contact: ApiContact }>(`/api/patients/${enc(patientId)}/contacts`, { json: input }),
    update: (id: string, patch: Partial<ApiContactInput>) =>
      request<{ contact: ApiContact }>(`/api/contacts/${enc(id)}`, { method: 'PATCH', json: patch }),
    remove: (id: string) => request<{ ok: true }>(`/api/contacts/${enc(id)}`, { method: 'DELETE' }),
  },

  doses: {
    today: (patientId: string) => request<ApiToday>(`/api/patients/${enc(patientId)}/today`),
    history: (patientId: string, from: string, to: string, statuses?: ApiDoseStatus[]) =>
      request<ApiDoseHistory>(`/api/patients/${enc(patientId)}/doses`, {
        query: { from, to, status: statuses?.join(',') },
      }),
    correct: (doseId: string, input: { toStatus: 'TAKEN' | 'LATE' | 'MISSED'; takenAt?: string | null; reason: string }) =>
      request<{ dose: ApiDose }>(`/api/doses/${enc(doseId)}/correct`, { json: input }),
  },

  schedules: {
    list: (patientId: string) => request<{ schedules: ApiSchedule[] }>(`/api/patients/${enc(patientId)}/schedules`),
    create: (patientId: string, input: ApiScheduleInput) =>
      request<{ schedule: ApiSchedule }>(`/api/patients/${enc(patientId)}/schedules`, { json: input }),
    update: (id: string, patch: Partial<ApiScheduleInput>) =>
      request<{ schedule: ApiSchedule }>(`/api/schedules/${enc(id)}`, { method: 'PATCH', json: patch }),
    remove: (id: string) => request<{ ok: true }>(`/api/schedules/${enc(id)}`, { method: 'DELETE' }),
  },

  voice: {
    list: (patientId: string) => request<{ voices: ApiVoice[] }>(`/api/patients/${enc(patientId)}/voice`),
    upload: (patientId: string, form: FormData) =>
      request<{ voice: ApiVoice }>(`/api/patients/${enc(patientId)}/voice`, { form }),
    update: (id: string, form: FormData) => request<{ voice: ApiVoice }>(`/api/voice/${enc(id)}`, { method: 'PATCH', form }),
    remove: (id: string) => request<{ ok: true }>(`/api/voice/${enc(id)}`, { method: 'DELETE' }),
  },

  alerts: {
    list: (patientId: string) =>
      request<{ alerts: ApiAlert[]; unacknowledged: number }>(`/api/patients/${enc(patientId)}/alerts`),
    acknowledge: (id: string) => request<{ alert: ApiAlert }>(`/api/alerts/${enc(id)}/ack`, { method: 'POST' }),
    sms: (patientId: string) => request<{ messages: ApiSms[] }>(`/api/patients/${enc(patientId)}/sms`),
  },

  consents: {
    clinicians: () => request<{ clinicians: ApiClinician[] }>('/api/clinicians'),
    list: (patientId: string) => request<{ consents: ApiConsent[] }>(`/api/patients/${enc(patientId)}/consents`),
    grant: (patientId: string, input: { clinicianId: string; signedName: string; signatureDataUrl: string }) =>
      request<{ consent: ApiConsent }>(`/api/patients/${enc(patientId)}/consents`, {
        json: { ...input, agreed: true },
      }),
    revoke: (id: string) => request<{ consent: ApiConsent }>(`/api/consents/${enc(id)}/revoke`, { method: 'POST' }),
    accessLog: (patientId: string) =>
      request<{ entries: ApiAccessLogEntry[] }>(`/api/patients/${enc(patientId)}/access-log`),
  },

  away: {
    list: (patientId: string) => request<{ periods: ApiAway[] }>(`/api/patients/${enc(patientId)}/away`),
    create: (patientId: string, input: { startDate: string; endDate: string; reason: AwayReason; note?: string | null }) =>
      request<{ period: ApiAway }>(`/api/patients/${enc(patientId)}/away`, { json: input }),
    cancel: (id: string) => request<{ ok: true } | { period: ApiAway }>(`/api/away/${enc(id)}`, { method: 'DELETE' }),
  },
};
