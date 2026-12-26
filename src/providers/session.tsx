import {
  focusManager,
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { persistQueryClientRestore } from '@tanstack/react-query-persist-client';
import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { logoutRemote, renewTimer } from '@/lib/api/auth';
import { clearPortalPassword } from '@/lib/credentials';
import { clearAllCookies, SchoolDownError, setApiUrl, SessionExpiredError } from '@/lib/http';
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
import { clearScheduleWidget, watchScheduleWidget } from '@/widgets/sync-schedule-widget';
import { PERSIST_MAX_AGE, resetForSignIn, watchQueryCache } from '@/lib/query-cache';
import { persistOptions, queryPersister } from '@/lib/query-persist';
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

const RENEW_KEY = ['session', 'renew'] as const;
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
  const [checkingSession, setCheckingSession] = useState(true);
  useEffect(() => {
    expire.current = () => {
      // Only the dedicated launch renewal can authorize automatic sign-in.
      // A screen can also report expiry on an unrelated portal error.
      if (status !== 'signedIn' || checkingSession || expiring.current) return;
      expiring.current = true;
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

  const cache = useRef<ReturnType<typeof watchQueryCache> | null>(null);
  const stopWidget = useRef<ReturnType<typeof watchScheduleWidget>>(undefined);
  useEffect(() => {
    if (status !== 'signedIn' || expiring.current) return;
    const watcher = watchQueryCache(queryClient, queryPersister, persistOptions.buster);
    cache.current = watcher;
    stopWidget.current = watchScheduleWidget(queryClient);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') watcher.flush();
    });
    return () => {
      stopWidget.current?.();
      stopWidget.current = undefined;
      sub.remove();
      void watcher.stop();
      cache.current = null;
    };
  }, [queryClient, status]);

  useEffect(() => {
    let active = true;
    void (async () => {
      setApiUrl(SCHOOL.apiUrl);
      // Restore the cache alongside both secure storage reads. Wait for it
      // before mounting screens so it can never overwrite a new sign-in.
      const restored = persistQueryClientRestore({ queryClient, ...persistOptions }).catch(() => {});
      const [storedId, signedInFlag] = await Promise.all([
        getItem(StorageKeys.studentId),
        getItem(StorageKeys.wasSignedIn),
      ]);
      if (!active) return;
      const id = storedId ?? '';
      // A fresh install or an explicit sign-out has no session to renew. Don't wait for
      // the portal before showing the login form, particularly when the network is down.
      if (!id || signedInFlag !== '1') {
        await restored;
        if (!active) return;
        // An ID left behind by a failed deletion is not permission to prefill.
        if (signedInFlag === 'expired' && id) {
          setStudentId(id);
          setLogoutNotice(EXPIRED_NOTICE);
        }
        setCheckingSession(false);
        setStatus('signedOut');
        return;
      }

      await Promise.all([restoreLegacyAccount(id), restored]);
      if (!active) return;
      setStudentId(id);
      setStatus('signedIn');
      const generation = sessionGeneration.current;
      try {
        // Show cached data immediately. A single successful launch check also satisfies
        // the keep-alive query, which otherwise sends the same POST as soon as it mounts.
        await renewTimer();
        if (active && generation === sessionGeneration.current) queryClient.setQueryData(RENEW_KEY, true);
      } catch (error) {
        if (!active || generation !== sessionGeneration.current) return;
        // A confirmed expiry at launch allows auto-login. An outage still leaves cached
        // screens usable and the keep-alive query can retry.
        if (error instanceof SessionExpiredError) await signOut({ expired: true });
      } finally {
        if (active && generation === sessionGeneration.current) setCheckingSession(false);
      }
    })();
    return () => { active = false; };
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
    // Let SessionKeepAlive verify the new cookies in parallel with opening home.
    resetForSignIn(queryClient);
    setCheckingSession(false);
    setStatus('signedIn');
  }

  async function signOut(options: { expired?: boolean } = {}) {
    sessionGeneration.current++;
    // Requests failing during sign-out must not start another one.
    expiring.current = true;
    // End lock-screen updates on both expiry and explicit logout before waiting for the network.
    stopWidget.current?.();
    stopWidget.current = undefined;
    await Promise.all([queryClient.cancelQueries(), clearScheduleWidget()]);
    // Best effort: still sign out locally when the school can't be reached.
    if (!options.expired) await Promise.race([logoutRemote().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    // Expiry only ends the portal session; keep the saved siw password for the next login.
    if (!options.expired) {
      clearLegacyAccount();
      clearProfilePhoto();
      // Overwrite the sign-in flag as well as deleting it below, in case deletion fails.
      await Promise.all([
        setItem(StorageKeys.wasSignedIn, '0'),
        clearPortalPassword(),
        removeItem(StorageKeys.studentId),
      ]);
      setLogoutNotice(null);
    } else {
      // Keep the saved siw password, but drop the live siw session: whoever signs in next
      // (maybe another student) must get a fresh one.
      clearLegacySession();
    }
    // The cached data goes first: if the app is killed midway, nothing is left to restore.
    await cache.current?.stop();
    queryClient.clear();
    await queryPersister.removeClient();
    // Drop both sessions' cookies, or siw keeps serving the previous student's data.
    await clearAllCookies();
    await Promise.all([
      removeItem(StorageKeys.userName),
      options.expired ? setItem(StorageKeys.wasSignedIn, 'expired') : removeItem(StorageKeys.wasSignedIn),
    ]);
    if (!options.expired) setStudentId('');
    setStatus('signedOut');
  }

  return (
    <SessionContext
      value={{ status, apiUrl, schoolName, studentId, signedIn, signOut, logoutNotice }}>
      <QueryClientProvider client={queryClient}>
        {status === 'signedIn' ? <SessionKeepAlive studentId={studentId} checkingSession={checkingSession} /> : null}
        {children}
      </QueryClientProvider>
    </SessionContext>
  );
}

/** The web sidebar pings ReUrlContent every 10 minutes to keep the portal session alive. */
function SessionKeepAlive({ studentId, checkingSession }: { studentId: string; checkingSession: boolean }) {
  // Log in to siw now, while cached data is on screen, instead of on the first siw page. Only
  // with this student's own siw account (sign-in sets it up itself otherwise).
  useEffect(() => {
    if (hasLegacyAccount() && legacyUid() === studentId) ensureLegacySession().catch(() => {});
  }, [studentId]);
  useQuery({
    queryKey: RENEW_KEY,
    enabled: !checkingSession,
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
