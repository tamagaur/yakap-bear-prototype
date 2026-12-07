import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { ApiError } from '@/lib/api/client';
import type { ApiUser } from '@/lib/api/types';
import { yakapApi } from '@/lib/api/yakap';
import { LocalCareRepository } from '@/repositories/LocalCareRepository';
import { setReminderSource } from '@/services/notifications';
import { useCareStore } from '@/stores/careStore';
import { setUnauthorizedHandler, useLiveStore } from '@/stores/liveStore';
import type { Session } from '@/types/models';

const DEMO_SESSION_KEY = 'yakap.session.demo.v1';
/** Remembers that this phone signed in to the server. The session itself lives in an httpOnly cookie. */
const LIVE_SESSION_KEY = 'yakap.session.live.v1';
const DEMO_NAMESPACE = 'demo';

/** "unreachable" means a saved sign-in exists but the server could not be reached to confirm it. */
type SessionStatus = 'loading' | 'signedOut' | 'signedIn' | 'unreachable';

interface SessionState {
  status: SessionStatus;
  session: Session | null;
  /** True when a live account has nobody to care for yet, so setup comes first. */
  needsLiveSetup: boolean;
  /** A message for the welcome screen, such as an expired session. */
  notice: string | null;
  bootstrap: () => Promise<void>;
  retry: () => Promise<void>;
  enterDemo: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  markLiveSetupDone: () => void;
  clearNotice: () => void;
}

export const useSessionStore = create<SessionState>((set, get) => {
  const activateLive = async (user: ApiUser) => {
    setReminderSource('live');
    // Local preferences such as reminder settings stay on the phone, kept separately per account.
    await useCareStore.getState().hydrate(new LocalCareRepository(`live.${user.id}`));
    const route = await useLiveStore.getState().start(user);
    await AsyncStorage.setItem(LIVE_SESSION_KEY, JSON.stringify({ userId: user.id })).catch(() => undefined);
    set({
      status: 'signedIn',
      notice: null,
      needsLiveSetup: route === 'onboarding',
      session: {
        kind: 'live',
        userId: user.id,
        email: user.email,
        displayName: user.name,
        startedAt: new Date().toISOString(),
      },
    });
  };

  const activateDemo = async (session: Session) => {
    setReminderSource('demo');
    await useCareStore.getState().hydrate(new LocalCareRepository(DEMO_NAMESPACE));
    set({ session, status: 'signedIn', needsLiveSetup: false, notice: null });
  };

  const endLiveSession = async (notice: string | null) => {
    await AsyncStorage.removeItem(LIVE_SESSION_KEY).catch(() => undefined);
    useLiveStore.getState().reset();
    set({ session: null, status: 'signedOut', needsLiveSetup: false, notice });
  };

  setUnauthorizedHandler(() => {
    if (get().session?.kind !== 'live') return;
    void endLiveSession('Your session has ended. Please sign in again.');
  });

  return {
    status: 'loading',
    session: null,
    needsLiveSetup: false,
    notice: null,

    bootstrap: async () => {
      if (get().status !== 'loading') return;
      try {
        if (await AsyncStorage.getItem(LIVE_SESSION_KEY)) {
          try {
            const { user } = await yakapApi.auth.me();
            if (user) return await activateLive(user);
            return await endLiveSession('Your session has ended. Please sign in again.');
          } catch (error) {
            if (error instanceof ApiError && error.isNetwork) {
              set({ status: 'unreachable' });
              return;
            }
            return await endLiveSession('We could not confirm your sign-in. Please sign in again.');
          }
        }
        const raw = await AsyncStorage.getItem(DEMO_SESSION_KEY);
        if (raw) return await activateDemo(JSON.parse(raw) as Session);
      } catch {
        await AsyncStorage.removeItem(DEMO_SESSION_KEY).catch(() => undefined);
      }
      set({ status: 'signedOut' });
    },

    retry: async () => {
      set({ status: 'loading' });
      await get().bootstrap();
    },

    enterDemo: async () => {
      await AsyncStorage.removeItem(LIVE_SESSION_KEY).catch(() => undefined);
      useLiveStore.getState().reset();
      const session: Session = { kind: 'demo', userId: 'demo', startedAt: new Date().toISOString() };
      await AsyncStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(session));
      await activateDemo(session);
    },

    signIn: async (email, password) => {
      const { user } = await yakapApi.auth.login(email, password);
      await AsyncStorage.removeItem(DEMO_SESSION_KEY).catch(() => undefined);
      await activateLive(user);
    },

    signUp: async (name, email, password) => {
      const { user } = await yakapApi.auth.signup(name, email, password);
      await AsyncStorage.removeItem(DEMO_SESSION_KEY).catch(() => undefined);
      await activateLive(user);
    },

    /** Demo data stays on the phone after leaving the demo, and returns when it is reopened. */
    signOut: async () => {
      if (get().session?.kind === 'live') {
        await yakapApi.auth.logout().catch(() => undefined);
        await endLiveSession(null);
        return;
      }
      await useCareStore.getState().flush();
      await AsyncStorage.removeItem(DEMO_SESSION_KEY);
      set({ session: null, status: 'signedOut', needsLiveSetup: false, notice: null });
    },

    markLiveSetupDone: () => set({ needsLiveSetup: false }),
    clearNotice: () => set({ notice: null }),
  };
});
