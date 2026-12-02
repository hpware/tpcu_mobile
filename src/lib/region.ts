import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

/**
 * The school's systems refuse connections from outside Taiwan, so the app is blocked there too.
 * The country comes from Cloudflare's trace endpoint (no key, no account). If the lookup itself
 * fails (offline, slow network), the app stays usable: only a confirmed foreign IP blocks it.
 */

export type Region = 'checking' | 'allowed' | 'blocked';

async function lookupCountry(): Promise<string | null> {
  try {
    const res = await fetch('https://www.cloudflare.com/cdn-cgi/trace', { signal: AbortSignal.timeout(3000) });
    return (await res.text()).match(/^loc=(\w+)$/m)?.[1] ?? null;
  } catch {
    return null;
  }
}

export function useRegion() {
  const [region, setRegion] = useState<Region>('checking');
  const latest = useRef(0);

  // Only the newest lookup counts: a slow one from before a VPN change must not overwrite it.
  const check = useCallback(async () => {
    const id = ++latest.current;
    const country = await lookupCountry();
    if (id === latest.current) setRegion(country && country !== 'TW' ? 'blocked' : 'allowed');
  }, []);

  useEffect(() => {
    void check();
    // Travel or a VPN can change the IP while the app sleeps.
    const sub = AppState.addEventListener('change', (state) => state === 'active' && void check());
    return () => sub.remove();
  }, [check]);

  return { region, recheck: check };
}
