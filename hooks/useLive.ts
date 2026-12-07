import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { isServerSlow, subscribeToSlowRequests } from '@/lib/api/client';
import type { ApiPatient } from '@/lib/api/types';
import { useLiveStore } from '@/stores/liveStore';
import { useSessionStore } from '@/stores/sessionStore';

/** True when the caregiver is signed in to the shared Yakap server rather than the offline demo. */
export const useIsLive = () => useSessionStore((state) => state.session?.kind === 'live');

export function useLivePatient(): ApiPatient | null {
  return useLiveStore((state) => state.patients.find((patient) => patient.id === state.patientId) ?? null);
}

/** "Now" on the server's demo clock, which can differ from this phone's clock. */
export function useServerNow(intervalMs = 30_000): Date {
  const offsetMs = useLiveStore((state) => state.offsetMs);
  const [tick, setTick] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), intervalMs);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setTick(Date.now());
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [intervalMs]);

  return useMemo(() => new Date(tick + offsetMs), [tick, offsetMs]);
}

/** True while a request has been waiting a few seconds, usually because the server is waking up. */
export const useServerSlow = () => useSyncExternalStore(subscribeToSlowRequests, isServerSlow, isServerSlow);
