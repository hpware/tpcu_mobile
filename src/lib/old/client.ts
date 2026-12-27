import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

import { ApiError, encodeForm, USER_AGENT, type FormFields } from '@/lib/http';
import { buildMultipart, type MultipartPart } from '@/lib/multipart';
import { systemAnswered } from '@/lib/outage';
import { legacyOrigin, legacyOriginFailed, onLegacyOriginChange } from '@/lib/old/origin';

export { LegacyDownError, legacyOrigin, lastLegacyOrigin } from '@/lib/old/origin';

export type { MultipartPart } from '@/lib/multipart';

/**
 * Client for TPCU's legacy student system ("舊系統", siw), which still hosts 課表, 成績, 缺曠,
 * 獎懲, 請假 and ~50 other functions. Ported from the Agora-AI backend (`backend/src/client.py`).
 *
 * It uses the same student ID as the YB2K portal but has no captcha and, unlike the portal (sw),
 * no limit on failed logins: checking a password here is free, while every wrong one sent to sw
 * counts against the account. Some students have a
 * different password here, so once siw accepts a password it's saved in the iOS Keychain
 * (this device only, readable only while unlocked) and reused, so the app never asks again.
 * The native cookie store keeps its JSESSIONID (shared with the in-app browser for siw pages).
 */


let credentials: { uid: string; pwd: string } | null = null;
let loggedIn = false;
let pendingLogin: Promise<void> | null = null;

export class LegacyUnavailableError extends ApiError {}
/** siw rejected the student ID / password. */
export class LegacyPasswordError extends LegacyUnavailableError {}

export type LegacyAccount = { uid: string; pwd: string };

// --- Keychain -------------------------------------------------------------------------------

const KEYCHAIN_KEY = 'legacyAccount';
const keychainOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
/** The account last saved to the Keychain (only ever one that siw accepted). */
let saved: LegacyAccount | null = null;

async function readKeychain(): Promise<LegacyAccount | null> {
  try {
    const raw = await SecureStore.getItemAsync(KEYCHAIN_KEY, keychainOptions);
    return raw ? (JSON.parse(raw) as LegacyAccount) : null;
  } catch {
    return null;
  }
}

async function writeKeychain(account: LegacyAccount | null) {
  saved = account;
  try {
    if (account) await SecureStore.setItemAsync(KEYCHAIN_KEY, JSON.stringify(account), keychainOptions);
    else await SecureStore.deleteItemAsync(KEYCHAIN_KEY, keychainOptions);
  } catch {
    // Keychain unavailable: the account still works for this launch.
  }
}

// --- Account state (observable, for screens) ------------------------------------------------

/** `none`: no password yet; `connecting`: reading the saved account; `ready`: have one; `rejected`: siw refused the one we have. */
export type LegacyStatus = 'none' | 'connecting' | 'ready' | 'rejected';
let status: LegacyStatus = 'none';
const listeners = new Set<() => void>();

function setStatus(next: LegacyStatus) {
  if (status === next) return;
  status = next;
  listeners.forEach((l) => l());
}

export function useLegacyStatus() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
  );
}

export function hasLegacyAccount() {
  return status === 'ready';
}

/** Whose siw account is loaded. */
export function legacyUid() {
  return credentials?.uid ?? '';
}

/** Bumped whenever the account changes, so a login still in flight from before can't take effect. */
let generation = 0;

/** The account changed (sign-out, another student) while this request was out. */
class StaleAccountError extends ApiError {}

function assertCurrent(started: number) {
  if (started !== generation) throw new StaleAccountError('帳號已變更。');
}

function applyAccount(account: LegacyAccount | null, next: LegacyStatus = account ? 'ready' : 'none') {
  generation++;
  credentials = account;
  loggedIn = false;
  pendingLogin = null;
  setStatus(next);
  return generation;
}

// The session cookie belongs to one host: moving to another means logging in again there.
onLegacyOriginChange(() => {
  loggedIn = false;
});

/** On launch: pick up the siw password saved in the Keychain for this student. */
export async function restoreLegacyAccount(uid: string) {
  const started = generation;
  const stored = await readKeychain();
  if (generation !== started) return;
  saved = stored;
  if (stored && stored.uid === uid) applyAccount(stored);
}

/**
 * After the portal login: prefer the siw password already saved for this student; otherwise
 * try the portal password. Resolves to `false` when siw rejects it, i.e. the student must
 * enter their siw password once (see `/legacy-password`).
 */
export async function connectLegacyAccount(uid: string, portalPassword: string) {
  // Publish this before home mounts. A slow keychain read must not start a
  // fallback portal request or revive an account after sign-out.
  let stored = saved;
  if (stored?.uid !== uid) {
    const reading = applyAccount(null, 'connecting');
    stored = await readKeychain();
    if (generation !== reading) return true;
  }
  const account = stored?.uid === uid ? stored : { uid, pwd: portalPassword };
  const started = applyAccount(account);
  try {
    await ensureLegacySession();
    return true;
  } catch (e) {
    if (generation !== started || !(e instanceof LegacyPasswordError)) return true; // siw busy/offline: try again on first use
    if (stored?.uid === uid && stored.pwd !== portalPassword) {
      // The saved password stopped working (changed on siw?); maybe it's the portal one now.
      const retry = applyAccount({ uid, pwd: portalPassword });
      try {
        await ensureLegacySession();
        return true;
      } catch (error) {
        if (generation !== retry || !(error instanceof LegacyPasswordError)) return true;
      }
    }
    setStatus('rejected');
    return false;
  }
}

/** Checks a password against siw without changing the current account. */
export async function legacyAccepts(account: LegacyAccount) {
  const html = await perchk(account);
  return !html.includes('無此帳號或密碼');
}

/** Signs in to siw with an explicitly entered password; saves it to the Keychain if accepted. */
export async function signInLegacy(account: LegacyAccount) {
  const started = applyAccount(account);
  try {
    await ensureLegacySession();
  } catch (e) {
    if (generation === started && e instanceof LegacyPasswordError) setStatus('rejected');
    throw e;
  }
}

/** Saves an account siw has accepted (e.g. found while the portal rejected the same password). */
export function rememberLegacyAccount(account: LegacyAccount) {
  void writeKeychain(account);
}

/** After the portal session expires: forget the live siw session but keep the saved password. */
export function clearLegacySession() {
  applyAccount(null);
}

/** On logout: forget the session and the saved siw password. */
export function clearLegacyAccount() {
  applyAccount(null);
  void writeKeychain(null);
}

const EXPIRED_MARKERS = ['重新登入', 'Please Logon', 'Please Login'];
const TIMEOUT_MS = 30_000;

async function send(method: 'GET' | 'POST', path: string, body?: string | Uint8Array, contentType?: string) {
  const started = generation;
  const origin = await legacyOrigin();
  assertCurrent(started);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('連線逾時')), TIMEOUT_MS);
  try {
    const response = await fetch(`${origin}${path}`, {
      method,
      headers: {
        'User-Agent': USER_AGENT,
        'Accept-Language': 'zh-TW,zh;q=0.9',
        ...(contentType ? { 'Content-Type': contentType } : {}),
      },
      body: body as BodyInit | undefined,
      credentials: 'include',
      signal: controller.signal,
    }).catch(() => {
      legacyOriginFailed(origin);
      throw new HostFailedError(origin, '無法連線到舊系統。');
    });
    // The proxies answer 502/503 when the system behind them is down.
    if (response.status >= 500) {
      legacyOriginFailed(origin);
      throw new HostFailedError(origin, `舊系統暫時無法使用（${response.status}），請稍後再試。`);
    }
    systemAnswered('siw');
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

/** One host failed; another may still work (see `request`). */
class HostFailedError extends ApiError {
  constructor(readonly origin: string, message: string) {
    super(message);
  }
}

function perchk(account: LegacyAccount) {
  return send(
    'POST',
    '/tsint/perchk.jsp',
    encodeForm([
      ['hid_type', 'S'],
      ['uid', account.uid],
      ['pwd', account.pwd],
      ['err', 'N'],
      ['fncid', ''],
      ['ls_chochk', 'N'],
    ]),
    'application/x-www-form-urlencoded',
  );
}

async function login() {
  const account = credentials;
  if (!account || status === 'rejected') {
    throw new LegacyPasswordError('需要舊系統（siw）的密碼。');
  }
  const started = generation;
  const html = await perchk(account);
  assertCurrent(started);
  if (html.includes('無此帳號或密碼')) {
    setStatus('rejected');
    throw new LegacyPasswordError('舊系統（siw）不接受這組密碼。');
  }
  // siw keeps whoever first logged in on a JSESSIONID. Never show another student's data.
  const signedInAs = html.match(/id=std_id1[^>]*value="([^"]*)"/)?.[1];
  if (signedInAs && signedInAs !== account.uid) {
    throw new ApiError(`舊系統仍登入著另一個帳號（${signedInAs}）。請到「設定」登出後重新登入。`);
  }
  // The school sometimes answers with an unauthenticated page while busy; check a real page.
  // (POST like the website does: a plain GET of this page stalls for ~20 s and drops the session.)
  const check = await send('POST', '/tsint/ck_pro/ck001_00.jsp', 'fncid=CK001', 'application/x-www-form-urlencoded');
  assertCurrent(started);
  if (EXPIRED_MARKERS.some((m) => check.includes(m))) {
    throw new LegacyBusyError('舊系統目前忙碌或無法登入，請稍後再試。');
  }
  loggedIn = true;
  // After the caller's request goes out (listeners make requests of their own).
  setTimeout(() => {
    if (generation === started) loginListeners.forEach((l) => l(account.uid));
  }, 0);
  if (saved?.uid !== account.uid || saved.pwd !== account.pwd) void writeKeychain(account);
}

const loginListeners = new Set<(uid: string) => void>();

/** Called after each fresh siw login (first use, re-login, or a switch to another host). */
export function onLegacyLogin(listener: (uid: string) => void) {
  loginListeners.add(listener);
  return () => void loginListeners.delete(listener);
}

/** Makes sure there's a live siw session (e.g. before opening an siw page in the in-app browser). */
export function ensureLegacySession() {
  if (loggedIn) return Promise.resolve();
  if (!pendingLogin) {
    const attempt: Promise<void> = login().finally(() => {
      // A newer login (after an account change) may have taken its place.
      if (pendingLogin === attempt) pendingLogin = null;
    });
    pendingLogin = attempt;
  }
  return pendingLogin;
}


/** siw uses POST even for reads. Only reads may be replayed after sending. */
async function request(kind: 'read' | 'submit', path: string, body: string | Uint8Array, contentType: string): Promise<string> {
  const started = generation;
  let hostSwitched = false;
  for (let relogins = 0; ; ) {
    assertCurrent(started);
    let submitting = false;
    try {
      await ensureLegacySession();
      assertCurrent(started);
      submitting = kind === 'submit';
      const html = await send('POST', path, body, contentType);
      assertCurrent(started);
      if (!EXPIRED_MARKERS.some((m) => html.includes(m))) return html;
      loggedIn = false;
      throw new LoggedOutError('舊系統已登出。');
    } catch (e) {
      assertCurrent(started);
      if (submitting) throw new ApiError('無法確認送出結果，請先查詢紀錄，避免重複送出。');
      if (e instanceof HostFailedError && !hostSwitched) {
        hostSwitched = true;
        await legacyOrigin(e.origin);
        continue;
      }
      // Logged out, or siw busy while logging back in: try again. A wrong password won't fix itself.
      if (!(e instanceof LoggedOutError || e instanceof LegacyBusyError)) throw e;
      if (++relogins >= MAX_RELOGINS) throw new ApiError('舊系統登入失敗，請稍後再試。');
    }
  }
}

const MAX_RELOGINS = 5;

/** siw answered with its login page: the session is gone. */
class LoggedOutError extends ApiError {}
/** siw accepted the password but didn't keep the session (it does this while busy). */
class LegacyBusyError extends ApiError {}

export function legacyPost(path: string, fields: FormFields) {
  return request('read', path, encodeForm(fields), 'application/x-www-form-urlencoded');
}

export function legacySubmit(path: string, fields: FormFields) {
  return request('submit', path, encodeForm(fields), 'application/x-www-form-urlencoded');
}

/** Posts a hand-built multipart form (see `buildMultipart`). */
export function legacyPostMultipart(path: string, parts: MultipartPart[]) {
  const { body, contentType } = buildMultipart(parts);
  return request('submit', path, body, contentType);
}

/**
 * Opens an siw function the way its menu does: `fnc.jsp` answers with a self-submitting form
 * carrying the function's real URL and arguments. Returns that page's HTML.
 */
export async function openLegacyFunction(fncid: string, extra: FormFields = []) {
  const launcher = await legacyPost('/tsint/fnc.jsp', [['fncid', fncid]]);
  const action = launcher.match(/<form[^>]*action="([^"]+)"/i)?.[1];
  if (!action) throw new ApiError('舊系統沒有回應這個功能。');
  const fields: [string, string][] = [...launcher.matchAll(/<input[^>]*type="?hidden"?[^>]*>/gi)].flatMap((m) => {
    const name = m[0].match(/name="?([^"\s>]+)/i)?.[1];
    const value = m[0].match(/value="?([^">]*)/i)?.[1] ?? '';
    return name ? [[name, value] as [string, string]] : [];
  });
  const extraFields = Array.isArray(extra) ? extra : Object.entries(extra);
  return legacyPost(`/tsint/${action}`, [...fields, ...extraFields]);
}
