import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';

import { getUptime, schoolSystemsStatus } from '@/lib/api/school-site';

/** Only the visible screen polls. Returning to it still shows the shared cached result. */
export function useUptime(interval = 60_000) {
  const focused = useIsFocused();
  return useQuery({ queryKey: ['uptime'], queryFn: getUptime, subscribed: focused, refetchInterval: interval });
}

export function useSchoolSystems() {
  const { data } = useUptime();
  return data ? schoolSystemsStatus(data) : null;
}
