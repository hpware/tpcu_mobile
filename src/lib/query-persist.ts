import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';

import { PERSIST_MAX_AGE } from './query-cache';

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
      await file.write(value);
    },
    removeItem: async (key) => {
      removeDocumentsCopy(key);
      try {
        const file = fileFor(key);
        if (file.exists) file.delete();
      } catch {
        // Sign-out must still finish. The account-specific buster rejects a leftover snapshot.
      }
    },
  },
  throttleTime: 0, // watchQueryCache batches changes before serialization.
});

export const persistOptions = (studentId: string) => ({
  persister: queryPersister,
  maxAge: PERSIST_MAX_AGE,
  buster: `${Constants.expoConfig?.version}-${Platform.OS === 'ios' ? Constants.expoConfig?.ios?.buildNumber : Constants.expoConfig?.android?.versionCode}-${studentId}`,
});
