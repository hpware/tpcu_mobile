import { formatRoc, getLeaves, todayRoc, type LeaveEntry } from '@/lib/old/api';

// The website defaults to a single day; show this semester-ish window instead.
export const LEAVE_RANGE = { start: todayRoc(-180), end: todayRoc(60) };

/** Shared by 請假 and the leave sheet so the sheet reads the list's cache. */
export const leavesQuery = {
  queryKey: ['legacy', 'leaves', LEAVE_RANGE],
  queryFn: () => getLeaves(LEAVE_RANGE.start, LEAVE_RANGE.end),
};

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
