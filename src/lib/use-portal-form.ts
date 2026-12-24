import { useQuery } from '@tanstack/react-query';

import { getCaptcha } from '@/lib/api/auth';
import { readCaptcha } from '@/lib/captcha-ocr';
import { clearAllCookies } from '@/lib/http';

export function usePortalForm(apiUrl: string) {
  return useQuery({
    queryKey: ['captcha', apiUrl],
    queryFn: async () => {
      // Nobody is signed in on this screen: start from an empty cookie store so neither sw nor
      // siw can hand back a previous student's session.
      await clearAllCookies();
      const result = await getCaptcha();
      return { ...result, code: readCaptcha(result.image) };
    },
    // The image, form token and cookies belong together. A focus event during
    // sign-in must never start a second request that clears those cookies.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    gcTime: 0,
  });
}
