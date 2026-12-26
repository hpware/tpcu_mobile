import {
  focusManager,
  MutationCache,
  QueryCache,
  QueryClient,
  useQuery,
} from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { logoutRemote, renewTimer } from '@/lib/api/auth';
import { clearPortalPassword } from '@/lib/credentials';
import { clearAllCookies, SchoolDownError, setApiUrl, SessionExpiredError } from '@/lib/http';
import { reportUnreachable } from '@/lib/outage';
import { clearProfilePhoto } from '@/lib/old/profile-photo';
import {
  clearLegacyAccount,
  clearLegacySession,
  ensureLegacySession,
  hasLegacyAccount,
  legacyUid,
  LegacyDownError,
  restoreLegacyAccount,
} from '@/lib/old/client';
import { clearScheduleWidget } from '@/widgets/sync-schedule-widget';
import { PERSIST_MAX_AGE, persistOptions, queryPersister } from '@/lib/query-persist';
import { getItem, removeItem, SCHOOL, setItem, StorageKeys } from '@/lib/storage';
import { UnsupportedFormError } from '@/lib/old/unsupported-form';

type Status = 'booting' | 'signedOut' | 'signedIn';

type SessionContextValue = {
  status: Status;
  apiUrl: string;
  schoolName: string;
  studentId: string;
  signedIn: (studentId: string) => void;
  signOut: (options?: { expired?: boolean }) => Promise<void>;
  /** Why the user was logged out (shown on the login screen); null after a normal sign-out. */
  logoutNotice: string | null;
};

// React Native has no window focus: refetch stale data (and re-check the session) when the app comes back.
focusManager.setEventListener((setFocused) => {
  const sub = AppState.addEventListener('change', (state) => setFocused(state === 'active'));
  return () => sub.remove();
});

const EXPIRED_NOTICE = '你已被登出，可能是閒置太久，或在其他地方（例如電腦）登入或登出了校務系統。';

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('booting');
  const apiUrl: string = SCHOOL.apiUrl;
  const schoolName: string = SCHOOL.name;
  const [studentId, setStudentId] = useState('');
  const [logoutNotice, setLogoutNotice] = useState<string | null>(null);
  // Query/mutation caches are created once, so they reach the latest
  // session state through this ref.
  const expire = useRef(() => {});
  // Several requests usually fail together; show one alert.
  const expiring = useRef(false);
  // Bumped on every sign-in and sign-out, so a check that started before one can't act after it.
  const sessionGeneration = useRef(0);
  const statusRef = useRef(status);
  statusRef.current = status;
  useEffect(() => {
    expire.current = () => {
      if (status !== 'signedIn' || expiring.current) return;
      expiring.current = true;
      // No alert: the login screen explains it and has the password filled in (one tap back in).
      setLogoutNotice(EXPIRED_NOTICE);
      void signOut({ expired: true });
    };
  });


  const [queryClient] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          onError: (error) => {
            if (error instanceof SessionExpiredError) expire.current();
          },
        }),
        mutationCache: new MutationCache({
          onError: (error) => {
            if (error instanceof SessionExpiredError) expire.current();
          },
        }),
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            // Kept as long as the copy on disk, or restored data would be dropped right away.
            gcTime: PERSIST_MAX_AGE,
            retry: (count, error) =>
              !(error instanceof SessionExpiredError) &&
              !(error instanceof LegacyDownError) &&
              !(error instanceof SchoolDownError) &&
              !(error instanceof UnsupportedFormError) &&
              count < 2,
          },
        },
      }),
  );

  // The cached data must be loaded before launch decides anything, or a sign-out could be undone by it.
  const [restored] = useState(() => {
    let done = () => {};
    const promise = new Promise<void>((resolve) => (done = resolve));
    return { promise, done };
  });

  useEffect(() => {
    (async () => {
      setApiUrl(SCHOOL.apiUrl);
      await restored.promise;
      const [storedId, signedInFlag] = await Promise.all([getItem(StorageKeys.studentId), getItem(StorageKeys.wasSignedIn)]);
      const id = storedId ?? '';
      const wasSignedIn = signedInFlag === '1';
      setStudentId(id);
      if (id) await restoreLegacyAccount(id);
      // A returning student goes straight in (with the data cached from last time) while the
      // portal session is checked in the background; an expired one signs out with a notice.
      const returning = !!id && wasSignedIn;
      if (returning) setStatus('signedIn');
      const generation = sessionGeneration.current;
      try {
        // Not raced against a timeout when already in: a late "expired" must still sign out.
        const check = renewTimer();
        await (returning
          ? check
          : Promise.race([check, new Promise((_, reject) => setTimeout(() => reject(new SchoolDownError('timeout')), 8000))]));
        if (generation !== sessionGeneration.current) return;
        void setItem(StorageKeys.wasSignedIn, '1');
        setStatus('signedIn');
      } catch (e) {
        if (generation !== sessionGeneration.current) return;
        // No notice: the login screen signs back in with the saved password.
        if (e instanceof SessionExpiredError) {
          await signOut({ expired: true });
          return;
        }
        // Anything else (down, busy, an odd answer) can't tell; a later request will.
        if (!returning) {
          clearLegacySession();
          setStatus('signedOut');
        }
        // A timeout hasn't been explained yet (a failed request already reported itself).
        if (e instanceof SchoolDownError && e.message === 'timeout') void reportUnreachable('sw');
      }
    })();
    // Launch only; signOut reads nothing from render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function signedIn(id: string) {
    sessionGeneration.current++;
    expiring.current = false;
    setLogoutNotice(null);
    void setItem(StorageKeys.studentId, id);
    void setItem(StorageKeys.wasSignedIn, '1');
    setStudentId(id);
    queryClient.clear();
    setStatus('signedIn');
  }

  async function signOut(options: { expired?: boolean } = {}) {
    sessionGeneration.current++;
    // Requests failing during sign-out must not start another one.
    expiring.current = true;
    await queryClient.cancelQueries();
    // Best effort: still sign out locally when the school can't be reached.
    if (!options.expired) await Promise.race([logoutRemote().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    // Expiry only ends the portal session; keep the saved siw password for the next login.
    if (!options.expired) {
      clearLegacyAccount();
      clearProfilePhoto();
      void clearPortalPassword();
      void clearScheduleWidget();
      setLogoutNotice(null);
    } else {
      // Keep the saved siw password, but drop the live siw session: whoever signs in next
      // (maybe another student) must get a fresh one.
      clearLegacySession();
    }
    // The cached data goes first: if the app is killed midway, nothing is left to restore.
    queryClient.clear();
    await queryPersister.removeClient();
    // Drop both sessions' cookies, or siw keeps serving the previous student's data.
    await clearAllCookies();
    await removeItem(StorageKeys.userName);
    await removeItem(StorageKeys.wasSignedIn);
    setStatus('signedOut');
  }

  return (
    <SessionContext
      value={{ status, apiUrl, schoolName, studentId, signedIn, signOut, logoutNotice }}>
      <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions} onSuccess={restored.done} onError={restored.done}>
        {status === 'signedIn' ? <SessionKeepAlive studentId={studentId} /> : null}
        {children}
      </PersistQueryClientProvider>
    </SessionContext>
  );
}

/** The web sidebar pings ReUrlContent every 10 minutes to keep the portal session alive. */
function SessionKeepAlive({ studentId }: { studentId: string }) {
  // Log in to siw now, while cached data is on screen, instead of on the first siw page. Only
  // with this student's own siw account (sign-in sets it up itself otherwise).
  useEffect(() => {
    if (hasLegacyAccount() && legacyUid() === studentId) ensureLegacySession().catch(() => {});
  }, [studentId]);
  useQuery({
    queryKey: ['session', 'renew'],
    queryFn: renewTimer,
    refetchInterval: 10 * 60 * 1000,
    staleTime: 10 * 60 * 1000,
    retryDelay: 3000,
  });
  return null;
}

export function useSession() {
  const ctx = use(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
