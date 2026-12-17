import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Query } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';

/**
 * The last data each screen showed, kept on the device so the app opens with it instead of a
 * spinner; it is refetched in the background as usual. Removed on sign-out. Kept in Caches, which
 * device backups skip (the OS may also clear it, which only costs a spinner).
 */

const fileFor = (key: string) => new File(Paths.cache, `${key}.json`);

/**
 * Builds before 0.13 kept this file in Documents. Nothing reads it any more, but it still holds the
 * previous student's grades and attendance, so it's deleted on the next restore (app launch) and on sign-out.
 */
function removeDocumentsCopy(key: string) {
  try {
    const old = new File(Paths.document, `${key}.json`);
    if (old.exists) old.delete();
  } catch {
    // ignore: best effort
  }
}

export const queryPersister = createAsyncStoragePersister({
  storage: {
    getItem: async (key) => {
      removeDocumentsCopy(key);
      const file = fileFor(key);
      return file.exists ? file.text() : null;
    },
    setItem: async (key, value) => {
      const file = fileFor(key);
      if (!file.exists) file.create();
      file.write(value);
    },
    removeItem: async (key) => {
      removeDocumentsCopy(key);
      const file = fileFor(key);
      if (file.exists) file.delete();
    },
  },
  throttleTime: 2000,
});

export const PERSIST_MAX_AGE = 7 * 24 * 3600_000;

// Sessions, captchas, forms about to be submitted, files and live status stay in memory only.
// Downloaded documents are file:// paths into a cache the OS may clear.
const VOLATILE = new Set([
  'session', 'captcha', 'pdf-base64', 'uptime', 'campus-network', 'leave-form', 'evaluation', 'tutor-survey',
  'bill', 'proof', 'scholarship-document',
]);

export const persistOptions = {
  persister: queryPersister,
  maxAge: PERSIST_MAX_AGE,
  // A new build may parse pages differently: start fresh.
  buster: `${Constants.expoConfig?.version}-${Platform.OS === 'ios' ? Constants.expoConfig?.ios?.buildNumber : Constants.expoConfig?.android?.versionCode}`,
  dehydrateOptions: {
    shouldDehydrateQuery: (q: Query) => q.state.status === 'success' && !q.queryKey.some((k) => typeof k === 'string' && VOLATILE.has(k)),
  },
};
