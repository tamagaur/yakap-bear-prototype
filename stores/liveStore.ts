import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { ApiError, errorMessage } from '@/lib/api/client';
import type {
  ApiAccessLogEntry,
  ApiAlert,
  ApiAway,
  ApiClinician,
  ApiConsent,
  ApiContact,
  ApiContactInput,
  ApiDose,
  ApiPatient,
  ApiSchedule,
  ApiScheduleInput,
  ApiSms,
  ApiToday,
  ApiUser,
  ApiVoice,
  AwayReason,
} from '@/lib/api/types';
import { yakapApi } from '@/lib/api/yakap';
import { clearVoiceCache } from '@/services/live/voiceCache';
import { buildVoiceForm } from '@/services/live/voiceUpload';
import { syncLiveReminders } from '@/services/notifications';
import { useCareStore } from '@/stores/careStore';
import { manilaDateKey, monthKeyOf, monthRange } from '@/utils/manila';

export type LiveResource =
  | 'patients'
  | 'today'
  | 'schedules'
  | 'voices'
  | 'contacts'
  | 'alerts'
  | 'consents'
  | 'away'
  | `month:${string}`;

const patientKey = (userId: string) => `yakap.live.patient.${userId}`;

let unauthorizedHandler: (() => void) | null = null;

/** Called once by the session store so an expired session signs the caregiver out everywhere. */
export function setUnauthorizedHandler(handler: () => void) {
  unauthorizedHandler = handler;
}

function noteFailure(error: unknown) {
  if (error instanceof ApiError && error.isUnauthorized) unauthorizedHandler?.();
}

interface LiveState {
  user: ApiUser | null;
  patients: ApiPatient[];
  patientId: string | null;
  today: ApiToday | null;
  schedules: ApiSchedule[];
  voices: ApiVoice[];
  contacts: ApiContact[];
  alerts: ApiAlert[];
  unacknowledged: number;
  sms: ApiSms[];
  consents: ApiConsent[];
  clinicians: ApiClinician[];
  accessLog: ApiAccessLogEntry[];
  away: ApiAway[];
  /** Dose records by month, keyed "YYYY-MM". */
  months: Record<string, ApiDose[]>;
  /** Server demo clock minus this phone's clock. */
  offsetMs: number;
  loading: Partial<Record<LiveResource, boolean>>;
  errors: Partial<Record<LiveResource, string | null>>;
  fetchedAt: Partial<Record<LiveResource, number>>;

  start: (user: ApiUser) => Promise<'onboarding' | 'ready'>;
  reset: () => void;
  selectPatient: (patientId: string) => Promise<void>;
  refresh: (resource: LiveResource) => Promise<void>;
  refreshAll: () => Promise<void>;
  /** Refreshes when the data is older than `maxAgeMs`, for example when a tab comes into view. */
  ensureFresh: (resource: LiveResource, maxAgeMs?: number) => void;
  loadMonth: (monthKey: string, force?: boolean) => Promise<void>;

  createPatient: (input: {
    fullName: string;
    nickname: string;
    birthYear?: number | null;
    relationship: string;
  }) => Promise<ApiPatient>;
  updatePatient: (patch: { fullName?: string; nickname?: string; birthYear?: number | null; notes?: string | null }) => Promise<void>;
  saveContact: (input: ApiContactInput, contactId?: string) => Promise<void>;
  deleteContact: (contactId: string) => Promise<void>;
  saveSchedule: (input: ApiScheduleInput, scheduleId?: string) => Promise<void>;
  deleteSchedule: (scheduleId: string) => Promise<void>;
  correctDose: (dose: { id: string; dateKey: string }, input: { toStatus: 'TAKEN' | 'LATE' | 'MISSED'; takenAt?: string | null; reason: string }) => Promise<void>;
  uploadVoice: (input: { uri: string; durationMs: number; title: string; scheduleIds: string[] }) => Promise<ApiVoice>;
  renameVoice: (voiceId: string, title: string) => Promise<void>;
  assignVoice: (voiceId: string, scheduleIds: string[]) => Promise<void>;
  deleteVoice: (voiceId: string) => Promise<void>;
  acknowledgeAlert: (alertId: string) => Promise<void>;
  grantConsent: (input: { clinicianId: string; signedName: string; signatureDataUrl: string }) => Promise<void>;
  revokeConsent: (consentId: string) => Promise<void>;
  createAway: (input: { startDate: string; endDate: string; reason: AwayReason; note?: string | null }) => Promise<void>;
  cancelAway: (awayId: string) => Promise<void>;
}

const EMPTY = {
  user: null,
  patients: [],
  patientId: null,
  today: null,
  schedules: [],
  voices: [],
  contacts: [],
  alerts: [],
  unacknowledged: 0,
  sms: [],
  consents: [],
  clinicians: [],
  accessLog: [],
  away: [],
  months: {},
  offsetMs: 0,
  loading: {},
  errors: {},
  fetchedAt: {},
};

export const useLiveStore = create<LiveState>((set, get) => {
  const patientIdOrThrow = () => {
    const id = get().patientId;
    if (!id) throw new ApiError(0, 'NO_PATIENT', 'Add the person you care for first.');
    return id;
  };

  /** Runs one read, recording loading, errors and freshness for that resource. */
  const track = async (resource: LiveResource, load: () => Promise<void>) => {
    set((state) => ({ loading: { ...state.loading, [resource]: true } }));
    try {
      await load();
      set((state) => ({
        errors: { ...state.errors, [resource]: null },
        fetchedAt: { ...state.fetchedAt, [resource]: Date.now() },
      }));
    } catch (error) {
      noteFailure(error);
      set((state) => ({ errors: { ...state.errors, [resource]: errorMessage(error) } }));
    } finally {
      set((state) => ({ loading: { ...state.loading, [resource]: false } }));
    }
  };

  /** Runs one write. Errors go back to the screen so it can show them next to the right field. */
  const mutate = async <T>(write: () => Promise<T>): Promise<T> => {
    try {
      return await write();
    } catch (error) {
      noteFailure(error);
      throw error;
    }
  };

  const syncReminders = () => {
    const { schedules, patients, patientId, today } = get();
    const patient = patients.find((item) => item.id === patientId);
    syncLiveReminders({
      schedules,
      patientName: patient?.nickname ?? 'your loved one',
      away: today?.awayNow ?? patient?.awayNow ?? false,
      settings: useCareStore.getState().data.settings,
    }).catch(() => undefined);
  };

  const loaders: Record<Exclude<LiveResource, `month:${string}`>, () => Promise<void>> = {
    patients: async () => {
      const { patients } = await yakapApi.patients.list();
      set({ patients });
    },
    today: async () => {
      const today = await yakapApi.doses.today(patientIdOrThrow());
      const offsetMs = Date.parse(today.now) - Date.now();
      set((state) => ({
        today,
        offsetMs: Number.isFinite(offsetMs) ? offsetMs : state.offsetMs,
        patients: state.patients.map((patient) =>
          patient.id === state.patientId ? { ...patient, awayNow: today.awayNow } : patient,
        ),
      }));
    },
    schedules: async () => {
      const { schedules } = await yakapApi.schedules.list(patientIdOrThrow());
      set({ schedules: [...schedules].sort((a, b) => a.timeOfDay.localeCompare(b.timeOfDay)) });
      syncReminders();
    },
    voices: async () => {
      const { voices } = await yakapApi.voice.list(patientIdOrThrow());
      set({ voices });
    },
    contacts: async () => {
      const { contacts } = await yakapApi.contacts.list(patientIdOrThrow());
      set({ contacts });
    },
    alerts: async () => {
      const id = patientIdOrThrow();
      const [alertList, smsList] = await Promise.all([yakapApi.alerts.list(id), yakapApi.alerts.sms(id)]);
      set({ alerts: alertList.alerts, unacknowledged: alertList.unacknowledged, sms: smsList.messages });
    },
    consents: async () => {
      const id = patientIdOrThrow();
      const [consentList, clinicianList, log] = await Promise.all([
        yakapApi.consents.list(id),
        yakapApi.consents.clinicians(),
        yakapApi.consents.accessLog(id),
      ]);
      set({ consents: consentList.consents, clinicians: clinicianList.clinicians, accessLog: log.entries });
    },
    away: async () => {
      const { periods } = await yakapApi.away.list(patientIdOrThrow());
      set({ away: periods });
    },
  };

  const refreshPatient = async () => {
    const id = get().patientId;
    if (!id) return;
    try {
      const { patient } = await yakapApi.patients.get(id);
      set((state) => ({ patients: state.patients.map((item) => (item.id === id ? patient : item)) }));
    } catch (error) {
      noteFailure(error);
    }
  };

  const monthOf = (dateKey: string) => monthKeyOf(dateKey);

  return {
    ...EMPTY,

    start: async (user) => {
      set({ ...EMPTY, user });
      const { patients } = await mutate(() => yakapApi.patients.list());
      const stored = await AsyncStorage.getItem(patientKey(user.id)).catch(() => null);
      const chosen = patients.find((patient) => patient.id === stored) ?? patients[0];
      set({ patients, patientId: chosen?.id ?? null, fetchedAt: { patients: Date.now() } });
      if (!chosen) return 'onboarding';
      void get().refreshAll();
      return 'ready';
    },

    reset: () => {
      clearVoiceCache();
      set({ ...EMPTY });
    },

    selectPatient: async (patientId) => {
      const user = get().user;
      if (user) await AsyncStorage.setItem(patientKey(user.id), patientId).catch(() => undefined);
      set({
        patientId,
        today: null,
        schedules: [],
        voices: [],
        contacts: [],
        alerts: [],
        sms: [],
        consents: [],
        accessLog: [],
        away: [],
        months: {},
        fetchedAt: {},
        errors: {},
      });
      await get().refreshAll();
    },

    refresh: async (resource) => {
      if (resource.startsWith('month:')) return get().loadMonth(resource.slice(6), true);
      await track(resource, loaders[resource as Exclude<LiveResource, `month:${string}`>]);
    },

    refreshAll: async () => {
      if (!get().patientId) return;
      await Promise.all([
        get().refresh('today'),
        get().refresh('schedules'),
        get().refresh('voices'),
        get().refresh('alerts'),
        get().refresh('contacts'),
        refreshPatient(),
      ]);
    },

    ensureFresh: (resource, maxAgeMs = 20_000) => {
      const { fetchedAt, loading } = get();
      if (loading[resource]) return;
      if (Date.now() - (fetchedAt[resource] ?? 0) < maxAgeMs) return;
      void get().refresh(resource);
    },

    loadMonth: async (monthKey, force = false) => {
      const resource = `month:${monthKey}` as const;
      if (!force && get().months[monthKey] && Date.now() - (get().fetchedAt[resource] ?? 0) < 20_000) return;
      await track(resource, async () => {
        const { from, to } = monthRange(monthKey);
        const { doses, now } = await yakapApi.doses.history(patientIdOrThrow(), from, to);
        const offsetMs = Date.parse(now) - Date.now();
        set((state) => ({
          months: { ...state.months, [monthKey]: doses },
          offsetMs: Number.isFinite(offsetMs) ? offsetMs : state.offsetMs,
        }));
      });
    },

    createPatient: (input) =>
      mutate(async () => {
        const { patient } = await yakapApi.patients.create({ ...input, contacts: [] });
        const user = get().user;
        if (user) await AsyncStorage.setItem(patientKey(user.id), patient.id).catch(() => undefined);
        set((state) => ({ patients: [...state.patients, patient], patientId: patient.id }));
        void get().refreshAll();
        return patient;
      }),

    updatePatient: (patch) =>
      mutate(async () => {
        const { patient } = await yakapApi.patients.update(patientIdOrThrow(), patch);
        set((state) => ({ patients: state.patients.map((item) => (item.id === patient.id ? patient : item)) }));
      }),

    saveContact: (input, contactId) =>
      mutate(async () => {
        if (contactId) await yakapApi.contacts.update(contactId, input);
        else await yakapApi.contacts.create(patientIdOrThrow(), input);
        await get().refresh('contacts');
      }),

    deleteContact: (contactId) =>
      mutate(async () => {
        await yakapApi.contacts.remove(contactId);
        await get().refresh('contacts');
      }),

    saveSchedule: (input, scheduleId) =>
      mutate(async () => {
        if (scheduleId) await yakapApi.schedules.update(scheduleId, input);
        else await yakapApi.schedules.create(patientIdOrThrow(), input);
        set({ months: {} });
        await Promise.all([get().refresh('schedules'), get().refresh('today'), get().refresh('voices')]);
      }),

    deleteSchedule: (scheduleId) =>
      mutate(async () => {
        await yakapApi.schedules.remove(scheduleId);
        set({ months: {} });
        await Promise.all([get().refresh('schedules'), get().refresh('today'), get().refresh('voices')]);
      }),

    correctDose: (dose, input) =>
      mutate(async () => {
        await yakapApi.doses.correct(dose.id, input);
        await Promise.all([
          get().loadMonth(monthOf(dose.dateKey), true),
          get().refresh('today'),
          get().refresh('alerts'),
        ]);
      }),

    uploadVoice: ({ uri, durationMs, title, scheduleIds }) =>
      mutate(async () => {
        const [first, ...rest] = scheduleIds;
        const form = await buildVoiceForm({ uri, durationMs, title, scheduleId: first });
        const { voice } = await yakapApi.voice.upload(patientIdOrThrow(), form);
        // The upload can assign one dose time. Any others are assigned on their schedules.
        for (const scheduleId of rest) await yakapApi.schedules.update(scheduleId, { voiceMessageId: voice.id });
        await Promise.all([get().refresh('voices'), get().refresh('schedules')]);
        return voice;
      }),

    renameVoice: (voiceId, title) =>
      mutate(async () => {
        await yakapApi.voice.update(voiceId, await buildVoiceForm({ title }));
        await Promise.all([get().refresh('voices'), get().refresh('schedules')]);
      }),

    assignVoice: (voiceId, scheduleIds) =>
      mutate(async () => {
        for (const schedule of get().schedules) {
          const wanted = scheduleIds.includes(schedule.id);
          if (wanted && schedule.voiceMessageId !== voiceId) {
            await yakapApi.schedules.update(schedule.id, { voiceMessageId: voiceId });
          } else if (!wanted && schedule.voiceMessageId === voiceId) {
            await yakapApi.schedules.update(schedule.id, { voiceMessageId: null });
          }
        }
        await Promise.all([get().refresh('voices'), get().refresh('schedules')]);
      }),

    deleteVoice: (voiceId) =>
      mutate(async () => {
        await yakapApi.voice.remove(voiceId);
        await Promise.all([get().refresh('voices'), get().refresh('schedules')]);
      }),

    acknowledgeAlert: (alertId) =>
      mutate(async () => {
        await yakapApi.alerts.acknowledge(alertId);
        await Promise.all([get().refresh('alerts'), get().refresh('today')]);
      }),

    grantConsent: (input) =>
      mutate(async () => {
        await yakapApi.consents.grant(patientIdOrThrow(), input);
        await get().refresh('consents');
      }),

    revokeConsent: (consentId) =>
      mutate(async () => {
        await yakapApi.consents.revoke(consentId);
        await get().refresh('consents');
      }),

    createAway: (input) =>
      mutate(async () => {
        await yakapApi.away.create(patientIdOrThrow(), input);
        await Promise.all([get().refresh('away'), get().refresh('today'), refreshPatient()]);
        syncReminders();
      }),

    cancelAway: (awayId) =>
      mutate(async () => {
        await yakapApi.away.cancel(awayId);
        await Promise.all([get().refresh('away'), get().refresh('today'), refreshPatient()]);
        syncReminders();
      }),
  };
});

/** Today's Manila date on the server's demo clock. */
export function serverTodayKey(offsetMs: number): string {
  return manilaDateKey(new Date(Date.now() + offsetMs));
}
