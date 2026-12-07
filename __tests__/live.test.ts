import { ApiError, request } from '@/lib/api/client';
import type { ApiDose, ApiSchedule } from '@/lib/api/types';
import { dosesForDay, liveDayMarker, summarizeLive, toLiveDose, uiStatus } from '@/utils/liveDoses';
import {
  addDaysToKey,
  formatManilaTime,
  manilaDateKey,
  manilaInstant,
  manilaTimeOfDay,
  monthRange,
} from '@/utils/manila';

const dose = (patch: Partial<ApiDose>): ApiDose => ({
  id: 'ev_1',
  scheduleId: 'sch_am',
  label: 'Morning',
  pillNote: '2 tablets',
  scheduledFor: '2026-12-07T00:00:00.000Z',
  windowStart: '2026-12-06T23:30:00.000Z',
  onTimeEnd: '2026-12-07T00:30:00.000Z',
  lateEnd: '2026-12-07T01:30:00.000Z',
  status: 'UPCOMING',
  takenAt: null,
  holdMs: null,
  loggedBy: null,
  reminderCount: 0,
  corrected: false,
  originalStatus: null,
  corrections: [],
  ...patch,
});

const schedule = (patch: Partial<ApiSchedule>): ApiSchedule => ({
  id: 'sch_am',
  label: 'Morning',
  timeOfDay: '08:00',
  windowMinutes: 30,
  lateMinutes: 60,
  pillNote: '2 tablets',
  voiceMessageId: null,
  voiceTitle: null,
  ...patch,
});

describe('Manila time', () => {
  it('converts UTC timestamps to Manila wall-clock time (UTC+8, no daylight saving)', () => {
    expect(manilaDateKey('2026-12-07T00:00:00.000Z')).toBe('2026-12-07');
    expect(manilaDateKey('2026-12-06T16:00:00.000Z')).toBe('2026-12-07');
    expect(manilaDateKey('2026-12-06T15:59:00.000Z')).toBe('2026-12-06');
    expect(manilaTimeOfDay('2026-12-07T12:00:00.000Z')).toBe('20:00');
    expect(formatManilaTime('2026-12-07T12:00:00.000Z')).toBe('8:00 PM');
    expect(formatManilaTime('2026-12-06T16:05:00.000Z')).toBe('12:05 AM');
  });

  it('turns a Manila date and time back into the right instant', () => {
    expect(manilaInstant('2026-12-07', '08:00').toISOString()).toBe('2026-12-07T00:00:00.000Z');
    expect(manilaInstant('2026-12-07', '20:00').toISOString()).toBe('2026-12-07T12:00:00.000Z');
  });

  it('does date arithmetic across month and year ends', () => {
    expect(addDaysToKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
});

describe('server dose statuses', () => {
  const now = new Date('2026-12-07T00:10:00.000Z');

  it('maps every server status to the app labels', () => {
    const onTimeEnd = new Date('2026-12-07T00:30:00.000Z');
    expect(uiStatus('TAKEN', onTimeEnd, now)).toEqual({ status: 'taken', confirmedLate: false });
    expect(uiStatus('LATE', onTimeEnd, now)).toEqual({ status: 'taken', confirmedLate: true });
    expect(uiStatus('MISSED', onTimeEnd, now).status).toBe('missed');
    expect(uiStatus('AWAY', onTimeEnd, now).status).toBe('away');
    expect(uiStatus('REMINDED', onTimeEnd, now).status).toBe('upcoming');
    expect(uiStatus('REMINDED', onTimeEnd, new Date('2026-12-07T00:45:00.000Z')).status).toBe('late');
  });

  it('only allows corrections the server accepts', () => {
    expect(toLiveDose(dose({ status: 'MISSED' }), now).canCorrect).toBe(true);
    expect(toLiveDose(dose({ status: 'TAKEN' }), now).canCorrect).toBe(true);
    expect(toLiveDose(dose({ status: 'REMINDED' }), now).canCorrect).toBe(false);
    expect(toLiveDose(dose({ status: 'AWAY' }), now).canCorrect).toBe(false);
  });

  it('fills future days from the schedules, without duplicating recorded doses', () => {
    const schedules = [schedule({}), schedule({ id: 'sch_pm', label: 'Evening', timeOfDay: '20:00' })];
    const recorded = [dose({ status: 'TAKEN' })];

    const today = dosesForDay('2026-12-07', recorded, schedules, '2026-12-07', now);
    expect(today.map((item) => [item.label, item.planned])).toEqual([
      ['Morning', false],
      ['Evening', true],
    ]);

    const tomorrow = dosesForDay('2026-12-08', [], schedules, '2026-12-07', now);
    expect(tomorrow.map((item) => formatManilaTime(item.scheduledAt))).toEqual(['8:00 AM', '8:00 PM']);

    // Past days only show what the server recorded.
    expect(dosesForDay('2026-12-01', [], schedules, '2026-12-07', now)).toHaveLength(0);
  });

  it('summarizes and marks days from recorded statuses', () => {
    const doses = [dose({ status: 'TAKEN' }), dose({ id: 'ev_2', status: 'MISSED' })].map((item) => toLiveDose(item, now));
    expect(summarizeLive(doses)).toMatchObject({ due: 2, confirmed: 1, missed: 1, rate: 50 });
    expect(liveDayMarker(doses)).toBe('missed');
  });
});

describe('API client', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  const respond = (status: number, body: unknown) =>
    ({
      ok: status >= 200 && status < 300,
      status,
      text: async () => JSON.stringify(body),
      json: async () => body,
    }) as unknown as Response;

  it('always sends the session cookie and JSON bodies', async () => {
    const fetchMock = jest.fn(async () => respond(200, { user: { id: 'u1' } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    await request('/api/auth/login', { json: { email: 'a@b.co', password: 'x', area: 'family' } });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://yakap-api-a908.onrender.com/api/auth/login');
    expect(init.credentials).toBe('include');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ email: 'a@b.co', password: 'x', area: 'family' });
  });

  it('reads the API error format, including field errors', async () => {
    globalThis.fetch = jest.fn(async () =>
      respond(422, { error: { code: 'VALIDATION', message: 'Check the form', details: { takenAt: ['Too early'] } } }),
    ) as unknown as typeof fetch;
    const error = await request('/api/doses/x/correct', { json: {} }).catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(422);
    expect((error as ApiError).fieldError('takenAt')).toBe('Too early');
  });

  it('retries reads after a network failure, as when the server is waking up', async () => {
    jest.useFakeTimers();
    const fetchMock = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce(respond(200, { patients: [] }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const pending = request<{ patients: unknown[] }>('/api/patients');
    await jest.advanceTimersByTimeAsync(2_000);
    await expect(pending).resolves.toEqual({ patients: [] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });

  it('retries a write only once, and only after a connection failure', async () => {
    jest.useFakeTimers();
    const fetchMock = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const pending = request('/api/patients', { json: { fullName: 'A' } }).catch((failure: unknown) => failure);
    await jest.advanceTimersByTimeAsync(5_000);
    const error = await pending;
    expect((error as ApiError).code).toBe('NETWORK');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });

  it('never retries a write after a server error, so nothing is saved twice', async () => {
    const fetchMock = jest.fn(async () => respond(503, { error: { code: 'UNAVAILABLE', message: 'Busy' } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const error = await request('/api/patients', { json: { fullName: 'A' } }).catch((failure: unknown) => failure);
    expect((error as ApiError).status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
