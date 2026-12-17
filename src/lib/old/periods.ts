// Period formatting shared by 缺曠紀錄 and the leave sheet. No React Native imports (unit-tested).
import { ABSENCE_PERIODS } from '@/lib/old/parsers';

/** `['2','3','4','6']` → `第 2–4、6 節`; non-numbered periods (朝會 …) by name. */
export function periodText(periods: string[]) {
  const sorted = [...new Set(periods)].sort((a, b) => ABSENCE_PERIODS.indexOf(a) - ABSENCE_PERIODS.indexOf(b));
  const before = sorted.filter((p) => ABSENCE_PERIODS.indexOf(p) < ABSENCE_PERIODS.indexOf('1'));
  const after = sorted.filter((p) => ABSENCE_PERIODS.indexOf(p) > ABSENCE_PERIODS.indexOf('9'));
  const nums = sorted.filter((p) => /^\d$/.test(p)).map(Number);
  const runs: string[] = [];
  for (let i = 0; i < nums.length; i++) {
    let j = i;
    while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
    runs.push(j > i ? `${nums[i]}–${nums[j]}` : String(nums[i]));
    i = j;
  }
  return [...before, ...(runs.length ? [`第 ${runs.join('、')} 節`] : []), ...after.map((p) => `第 ${p} 節`)].join('、');
}

/** 曠課, 遲到, 早退 count against you; leave (公假, 病假 …) doesn't. */
export const isBadAbsence = (type: string) => /曠|遲|早退/.test(type);

const WEEKDAYS = '日一二三四五六';

/**
 * Every day from `start` to `end` (YYYMMDD, ROC), capped so a malformed range can't run away.
 * `title` reads like 缺曠紀錄: 6月3日 週三.
 */
export function daysBetween(start: string, end: string, max = 62) {
  const toDate = (c: string) => new Date(Date.UTC(Number(c.slice(0, 3)) + 1911, Number(c.slice(3, 5)) - 1, Number(c.slice(5, 7))));
  const days: { date: string; title: string; weekend: boolean }[] = [];
  if (!/^\d{7}$/.test(start)) return days;
  const last = /^\d{7}$/.test(end) ? toDate(end) : toDate(start);
  for (let d = toDate(start); d <= last && days.length < max; d = new Date(d.getTime() + 86_400_000)) {
    const date = `${d.getUTCFullYear() - 1911}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
    const wd = d.getUTCDay();
    days.push({ date, title: `${d.getUTCMonth() + 1}月${d.getUTCDate()}日 週${WEEKDAYS[wd]}`, weekend: wd === 0 || wd === 6 });
  }
  return days;
}

/** The semester (`yms`, e.g. `115,1`) a YYYMMDD date belongs to: Aug–Jan first, Feb–Jul second. */
export function semesterOf(date: string) {
  const year = Number(date.slice(0, 3));
  const month = Number(date.slice(3, 5));
  if (month >= 8) return `${year},1`;
  return month === 1 ? `${year - 1},1` : `${year - 1},2`;
}
