import assert from 'node:assert/strict';
import Module from 'node:module';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';

test('a late photo download cannot overwrite a new account and logout waits for a pending disk write', async (t) => {
  let login!: (uid: string) => void;
  let stored = '';
  let image = 0;
  const download = Promise.withResolvers<Response>();
  const writing = Promise.withResolvers<void>();
  class File {
    get exists() { return !!image; }
    create() {}
    delete() { image = 0; }
    async write(bytes: Uint8Array) {
      if (bytes[2] === 3) await writing.promise;
      image = bytes[2];
    }
  }
  for (const [name, exports] of Object.entries({
    'expo-file-system': { File, Paths: {} },
    'expo-secure-store': {
      getItemAsync: async () => stored,
      setItemAsync: async (_key: string, value: string) => { stored = value; },
      deleteItemAsync: async () => { stored = ''; },
    },
    '@/lib/http': { USER_AGENT: 'test' },
    '@/lib/old/client': {
      onLegacyLogin: (listener: typeof login) => { login = listener; },
      legacyPost: async () => '<img src="../stdpics/photo.jpg">',
    },
    '@/lib/old/origin': { lastLegacyOrigin: () => 'https://school.invalid' },
  })) {
    const path = require.resolve(name);
    const stub = new Module(path);
    stub.exports = exports;
    stub.loaded = true;
    require.cache[path] = stub;
  }
  const { clearProfilePhoto } = await import('./profile-photo');
  const jpeg = (n: number) => new Response(new Uint8Array([0xff, 0xd8, n]));
  let count = 0;
  t.mock.method(globalThis, 'fetch', async () => ++count === 1 ? download.promise : jpeg(count));
  login('10001');
  await setImmediate();
  await clearProfilePhoto();
  login('10002');
  await setImmediate();
  assert.equal(image, 2);
  download.resolve(jpeg(1));
  await setImmediate();
  assert.equal(image, 2);
  assert.equal(JSON.parse(stored).uid, '10002');
  await clearProfilePhoto();
  login('10003');
  await setImmediate();
  assert.equal(count, 3);
  const cleared = clearProfilePhoto();
  writing.resolve();
  await cleared;
  assert.equal(image, 0);
  assert.equal(stored, '');
});
