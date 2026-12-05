import type { QueryClient } from '@tanstack/react-query';

import { formatRoc, getLeaves, semesterRange, todayRoc, type LeaveEntry } from '@/lib/old/api';
import { leaveGroup } from '@/lib/old/leave-status';

export { LEAVE_GROUPS, leaveGroup, reviewTone, type LeaveGroup } from '@/lib/old/leave-status';

// The website defaults to a single day; show this semester-ish window instead.
export function leaveRange() {
  return { start: todayRoc(-180), end: todayRoc(60) };
}

/** Shared by 請假, the leave sheet and 缺曠紀錄 so they read one cache. Recomputed so the window follows the day. */
export function leavesQuery() {
  const range = leaveRange();
  return {
    queryKey: ['legacy', 'leaves', range.start, range.end],
    queryFn: () => getLeaves(range.start, range.end),
  };
}

/** A whole semester's leaves, shared by 課表 and 缺曠紀錄. */
export function semesterLeavesQuery(yms: string | undefined) {
  return {
    queryKey: ['legacy', 'leaves-semester', yms],
    queryFn: () => getLeaves(...semesterRange(yms!)),
    enabled: !!yms,
  };
}

export function leaveDates(l: LeaveEntry) {
  return l.startDate === l.endDate ? formatRoc(l.startDate) : `${formatRoc(l.startDate)}–${formatRoc(l.endDate)}`;
}

export function leaveStatus(l: LeaveEntry) {
  const group = leaveGroup(l);
  const s = l.officerStatus || l.teacherStatus;
  if (group === 'void') return { text: '已作廢', tone: 'secondary' as const };
  if (group === 'approved') return { text: s, tone: 'success' as const };
  if (group === 'rejected') return { text: s, tone: 'destructive' as const };
  // Blank until a reviewer picks it up (siw shows "/").
  return { text: s || '待核准', tone: 'secondary' as const };
}

/** Everything that shows leaves: 請假, the leave sheet, 缺曠紀錄 and the 課表 tab's marks. */
export function invalidateLeaves(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['legacy', 'leaves'] }),
    queryClient.invalidateQueries({ queryKey: ['legacy', 'leaves-semester'] }),
  ]);
}
