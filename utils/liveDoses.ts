import type { ApiCorrection, ApiDose, ApiDoseStatus, ApiSchedule, LoggedBy } from '@/lib/api/types';
import type { DateKey, DoseStatus } from '@/types/models';
import { formatManilaTime, manilaDateKey, manilaInstant, manilaTimeOfDay } from '@/utils/manila';
import type { DayMarker } from '@/utils/schedule';

/** A dose as the screens show it, built from the server's record or from a schedule for a future day. */
export interface LiveDose {
  /** The server's dose id, or "plan:<scheduleId>:<date>" for a dose the server has not created yet. */
  id: string;
  scheduleId: string;
  label: string;
  pillNote: string | null;
  dateKey: DateKey;
  scheduledAt: Date;
  windowStart: Date;
  onTimeEnd: Date;
  lateEnd: Date;
  serverStatus: ApiDoseStatus | null;
  status: DoseStatus;
  confirmedLate: boolean;
  takenAt: Date | null;
  loggedBy: LoggedBy | null;
  holdMs: number | null;
  corrected: boolean;
  corrections: ApiCorrection[];
  /** The server only lets families correct doses already logged as taken, late or missed. */
  canCorrect: boolean;
  /** True for a future dose drawn from the schedule, before the server has a record for it. */
  planned: boolean;
}

/**
 * Maps the server's status to the app's labels. The server's LATE means "taken late",
 * while the app's "late" means overdue and not yet confirmed.
 */
export function uiStatus(status: ApiDoseStatus, onTimeEnd: Date, now: Date): { status: DoseStatus; confirmedLate: boolean } {
  switch (status) {
    case 'TAKEN':
      return { status: 'taken', confirmedLate: false };
    case 'LATE':
      return { status: 'taken', confirmedLate: true };
    case 'MISSED':
      return { status: 'missed', confirmedLate: false };
    case 'AWAY':
      return { status: 'away', confirmedLate: false };
    default:
      return { status: now.getTime() > onTimeEnd.getTime() ? 'late' : 'upcoming', confirmedLate: false };
  }
}

export function toLiveDose(dose: ApiDose, now: Date): LiveDose {
  const scheduledAt = new Date(dose.scheduledFor);
  const onTimeEnd = new Date(dose.onTimeEnd);
  const { status, confirmedLate } = uiStatus(dose.status, onTimeEnd, now);
  return {
    id: dose.id,
    scheduleId: dose.scheduleId,
    label: dose.label,
    pillNote: dose.pillNote,
    dateKey: manilaDateKey(scheduledAt),
    scheduledAt,
    windowStart: new Date(dose.windowStart),
    onTimeEnd,
    lateEnd: new Date(dose.lateEnd),
    serverStatus: dose.status,
    status,
    confirmedLate,
    takenAt: dose.takenAt ? new Date(dose.takenAt) : null,
    loggedBy: dose.loggedBy,
    holdMs: dose.holdMs,
    corrected: dose.corrected,
    corrections: dose.corrections,
    canCorrect: dose.status === 'TAKEN' || dose.status === 'LATE' || dose.status === 'MISSED',
    planned: false,
  };
}

export function plannedDose(schedule: ApiSchedule, dateKey: DateKey): LiveDose {
  const scheduledAt = manilaInstant(dateKey, schedule.timeOfDay);
  return {
    id: `plan:${schedule.id}:${dateKey}`,
    scheduleId: schedule.id,
    label: schedule.label,
    pillNote: schedule.pillNote,
    dateKey,
    scheduledAt,
    windowStart: new Date(scheduledAt.getTime() - schedule.windowMinutes * 60_000),
    onTimeEnd: new Date(scheduledAt.getTime() + schedule.windowMinutes * 60_000),
    lateEnd: new Date(scheduledAt.getTime() + (schedule.windowMinutes + schedule.lateMinutes) * 60_000),
    serverStatus: null,
    status: 'upcoming',
    confirmedLate: false,
    takenAt: null,
    loggedBy: null,
    holdMs: null,
    corrected: false,
    corrections: [],
    canCorrect: false,
    planned: true,
  };
}

/**
 * Doses for one day. Recorded doses come from the server. For today and future days,
 * any schedule without a record yet is shown as planned, because the server creates
 * dose records shortly before they are due.
 */
export function dosesForDay(
  dateKey: DateKey,
  recorded: ApiDose[],
  schedules: ApiSchedule[],
  todayKey: DateKey,
  now: Date,
): LiveDose[] {
  const items = recorded.filter((dose) => manilaDateKey(dose.scheduledFor) === dateKey).map((dose) => toLiveDose(dose, now));
  if (dateKey >= todayKey) {
    const covered = new Set(items.map((dose) => dose.scheduleId));
    for (const schedule of schedules) {
      if (covered.has(schedule.id)) continue;
      const planned = plannedDose(schedule, dateKey);
      // A schedule added today after its time has passed only starts tomorrow.
      if (dateKey === todayKey && planned.onTimeEnd.getTime() < now.getTime()) continue;
      items.push(planned);
    }
  }
  return items.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
}

/** The marker that most needs a caregiver's attention, in the same order History uses. */
export function liveDayMarker(doses: Pick<LiveDose, 'status'>[]): DayMarker {
  if (doses.length === 0) return 'none';
  const order: DoseStatus[] = ['missed', 'late', 'skipped', 'away', 'upcoming', 'taken'];
  return order.find((status) => doses.some((dose) => dose.status === status)) ?? 'none';
}

export interface LiveSummary {
  due: number;
  confirmed: number;
  missed: number;
  away: number;
  upcoming: number;
  rate: number | null;
}

export function summarizeLive(doses: Pick<LiveDose, 'status'>[]): LiveSummary {
  const count = (status: DoseStatus) => doses.filter((dose) => dose.status === status).length;
  const confirmed = count('taken');
  const missed = count('missed');
  const overdue = count('late');
  const due = confirmed + missed + overdue;
  return {
    due,
    confirmed,
    missed,
    away: count('away'),
    upcoming: count('upcoming'),
    rate: due === 0 ? null : Math.round((confirmed / due) * 100),
  };
}

/** Who logged a dose and how, for the dose details and History. */
export function describeLog(dose: LiveDose): string | null {
  if (!dose.takenAt) return null;
  const time = formatManilaTime(dose.takenAt);
  switch (dose.loggedBy) {
    case 'BEAR':
      return dose.holdMs ? `Paw held for ${(dose.holdMs / 1000).toFixed(1)} s at ${time}` : `Logged by the bear at ${time}`;
    case 'OFFLINE_SYNC':
      return `Logged by the bear at ${time}, synced later`;
    case 'FAMILY':
      return `Logged by family at ${time}`;
    default:
      return `Taken at ${time}`;
  }
}

export const STATUS_WORDS: Record<ApiDoseStatus, string> = {
  UPCOMING: 'upcoming',
  REMINDED: 'reminded',
  TAKEN: 'taken',
  LATE: 'taken late',
  MISSED: 'missed',
  AWAY: 'away',
};

export function describeCorrection(correction: ApiCorrection): string {
  const when = new Date(correction.correctedAt);
  const taken = correction.toTakenAt ? ` at ${formatManilaTime(correction.toTakenAt)}` : '';
  return `Changed from ${STATUS_WORDS[correction.fromStatus]} to ${STATUS_WORDS[correction.toStatus]}${taken} by ${
    correction.correctedByName
  } (${manilaDateKey(when)} ${formatManilaTime(when)})`;
}

export const timeOfDayLabel = (dose: Pick<LiveDose, 'scheduledAt'>) => manilaTimeOfDay(dose.scheduledAt);
