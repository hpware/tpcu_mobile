// How a leave's review status reads. No React Native imports, so it runs in unit tests.
import type { LeaveEntry } from '@/lib/old/parsers';

export type LeaveGroup = 'pending' | 'approved' | 'rejected' | 'void';

/** Rejections first: "不核准" and "未核准" contain "核准". */
function statusGroup(s: string): Exclude<LeaveGroup, 'void'> {
  if (/不|未核准|退/.test(s)) return 'rejected';
  if (s.includes('核准') && !s.includes('待')) return 'approved';
  return 'pending';
}

/**
 * The latest reviewer decides. siw shows "/" (parsed as blank) for a step the leave doesn't go
 * through: short leaves only need 導師 (its own submit message names who approves).
 */
export function leaveGroup(l: LeaveEntry): LeaveGroup {
  if (l.actionStatus.includes('作廢')) return 'void';
  return statusGroup(l.officerStatus || l.teacherStatus);
}

export const LEAVE_GROUPS: { value: LeaveGroup; label: string }[] = [
  { value: 'pending', label: '待核准' },
  { value: 'approved', label: '已核准' },
  { value: 'rejected', label: '不核准' },
  { value: 'void', label: '已作廢' },
];

/** Color of one reviewer's status, matching `leaveStatus`. */
export function reviewTone(s: string) {
  const group = statusGroup(s);
  return group === 'approved' ? ('success' as const) : group === 'rejected' ? ('destructive' as const) : ('secondary' as const);
}
