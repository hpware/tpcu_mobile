import { formatRoc, getLeaves, todayRoc, type LeaveEntry } from '@/lib/old/api';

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

export function leaveDates(l: LeaveEntry) {
  return l.startDate === l.endDate ? formatRoc(l.startDate) : `${formatRoc(l.startDate)}–${formatRoc(l.endDate)}`;
}

export function leaveStatus(l: LeaveEntry) {
  if (l.actionStatus.includes('作廢')) return { text: '已作廢', tone: 'secondary' as const };
  const s = l.officerStatus || l.teacherStatus;
  if (s.includes('核准') && !s.includes('待')) return { text: s, tone: 'success' as const };
  if (s.includes('不')) return { text: s, tone: 'destructive' as const };
  return { text: s || '處理中', tone: 'secondary' as const };
}

/** A reviewer's status, or null when that step has not been reached. */
export function reviewTone(s: string) {
  if (s.includes('核准') && !s.includes('待')) return 'success' as const;
  if (s.includes('不')) return 'destructive' as const;
  return 'secondary' as const;
}
