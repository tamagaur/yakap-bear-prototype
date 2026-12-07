import type { DateKey, TimeOfDay } from '@/types/models';

/** Asia/Manila is UTC+8 all year, with no daylight saving time. */
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const pad = (value: number) => String(value).padStart(2, '0');

const toDate = (input: Date | string) => (typeof input === 'string' ? new Date(input) : input);

/** A Date shifted so its UTC fields read as Manila wall-clock time. */
function manilaFields(input: Date | string) {
  const shifted = new Date(toDate(input).getTime() + MANILA_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
  };
}

export function manilaDateKey(input: Date | string): DateKey {
  const { year, month, day } = manilaFields(input);
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function manilaTimeOfDay(input: Date | string): TimeOfDay {
  const { hours, minutes } = manilaFields(input);
  return `${pad(hours)}:${pad(minutes)}`;
}

/** "8:00 PM" in Manila time. */
export function formatManilaTime(input: Date | string): string {
  const { hours, minutes } = manilaFields(input);
  const suffix = hours >= 12 ? 'PM' : 'AM';
  return `${hours % 12 === 0 ? 12 : hours % 12}:${pad(minutes)} ${suffix}`;
}

/** The instant a Manila date and time refer to. */
export function manilaInstant(dateKey: DateKey, time: TimeOfDay): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(Date.UTC(year, month - 1, day, hours, minutes) - MANILA_OFFSET_MS);
}

export function addDaysToKey(dateKey: DateKey, days: number): DateKey {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export const monthKeyOf = (dateKey: DateKey) => dateKey.slice(0, 7);

export function monthRange(monthKey: string): { from: DateKey; to: DateKey } {
  const [year, month] = monthKey.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${monthKey}-01`, to: `${monthKey}-${pad(lastDay)}` };
}

/** A local calendar Date for a Manila date key, for date pickers and calendar grids. */
export function dateKeyToLocal(dateKey: DateKey): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function localToDateKey(date: Date): DateKey {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
