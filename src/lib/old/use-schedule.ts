import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';

import { getSchedule, getScheduleSemesters } from './api';
import { scheduleEntries } from './schedule';

/** 首頁 and 新增假單 use the current semester. 課表 follows the selected week. */
export function useSchedule(ready: boolean, viewedYms?: string) {
  const focused = useIsFocused();
  const semesters = useQuery({
    queryKey: ['legacy', 'schedule-semesters'],
    queryFn: getScheduleSemesters,
    enabled: ready,
    subscribed: focused,
    staleTime: 30 * 60_000,
  });
  const term = viewedYms
    ? semesters.data?.find((s) => s.value.replace(/\s/g, '') === viewedYms)
    : semesters.data?.find((s) => s.selected) ?? semesters.data?.[0];
  const yms = term?.value;
  const schedule = useQuery({
    queryKey: ['legacy', 'schedule', yms],
    queryFn: () => getSchedule(yms!),
    select: scheduleEntries,
    enabled: ready && !!yms,
    subscribed: focused,
    staleTime: 30 * 60_000,
  });

  // When the semester is unknown, resolving it enables the correct query automatically.
  // Manually refetching the disabled query would send an undefined semester.
  const refresh = () => Promise.all([semesters.refetch(), yms ? schedule.refetch() : null]);
  return { semesters, term, yms, schedule, refresh };
}
