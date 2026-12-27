import type { Query, QueryClient } from '@tanstack/react-query';
import { persistQueryClientSave, type Persister } from '@tanstack/react-query-persist-client';

export const PERSIST_MAX_AGE = 7 * 24 * 3600_000;

// Never save live status, sessions, forms in progress or paths to temporary files.
const VOLATILE = new Set([
  'session', 'captcha', 'pdf-base64', 'uptime', 'campus-network', 'leave-form', 'evaluation', 'tutor-survey',
  'bill', 'proof', 'scholarship-document',
]);

/** Login and home share this public status check. Never carry student data across accounts. */
export function resetForSignIn(client: QueryClient) {
  client.removeQueries({ predicate: ({ queryKey }) => queryKey.length !== 1 || queryKey[0] !== 'uptime' });
  client.getMutationCache().clear();
}

function durable(query: Query) {
  return !query.queryKey.some((key) => typeof key === 'string' && VOLATILE.has(key));
}

/**
 * Batch changes before dehydrating the cache. Polling, opening a screen and starting
 * a fetch shouldn't serialize every grade, course and timetable on the JS thread.
 */
export function watchQueryCache(queryClient: QueryClient, persister: Persister, buster: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing = Promise.resolve();
  function flush() {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    // A new snapshot timestamp must not extend the lifetime of old results.
    const cutoff = Date.now() - PERSIST_MAX_AGE;
    writing = writing
      .then(() => persistQueryClientSave({
        queryClient,
        persister,
        buster,
        dehydrateOptions: {
          shouldDehydrateQuery: (q) => q.state.status === 'success' && q.state.dataUpdatedAt > cutoff && durable(q),
          shouldDehydrateMutation: () => false,
        },
      }))
      .catch(() => {}); // Storage failures must not block sign-out.
  }

  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (timer !== undefined) return;
    const changed = event.type === 'updated' && (event.action.type === 'success' || event.action.type === 'invalidate');
    if ((changed || event.type === 'removed') && durable(event.query)) {
      timer = setTimeout(flush, 2000);
    }
  });

  return {
    flush,
    stop() {
      unsubscribe();
      clearTimeout(timer);
      timer = undefined;
      return writing;
    },
  };
}
