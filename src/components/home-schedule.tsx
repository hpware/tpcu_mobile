import { router } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { ActionRow, ClassRow, LoadingRow, Section, TextRow } from '@/components/native';
import type { ScheduleEntry } from '@/lib/old/api';
import { classStatus, courseColor, dayLabel, todayWeekday, upcomingDay, WEEKDAY_NAMES, weekBlocks } from '@/lib/old/schedule';
import type { useSchedule } from '@/lib/old/use-schedule';
import { useScheduleClock } from '@/lib/use-schedule-clock';
import { syncScheduleWidget } from '@/widgets/sync-schedule-widget';

export function HomeSchedule({ timetable }: { timetable: ReturnType<typeof useSchedule> }) {
  const { semesters: scheduleSemesters, schedule, yms, refresh: refreshSchedule } = timetable;
  // Keep the 課表 widget (home + lock screen) in sync with the current semester's classes.
  useEffect(() => {
    if (schedule.data) void syncScheduleWidget(schedule.data);
  }, [schedule.data]);
  const scheduleError = scheduleSemesters.error ?? schedule.error;
  if (!schedule.data || !yms) {
    return (
      <Section title="課表">
        {scheduleError ? (
          <ActionRow title={`無法載入課表：${scheduleError.message}（點此重試）`} onPress={() => void refreshSchedule()} />
        ) : scheduleSemesters.data && !yms ? (
          <TextRow body="這學期沒有排課。" tone="secondary" />
        ) : (
          <LoadingRow />
        )}
      </Section>
    );
  }

  return <UpcomingClasses entries={schedule.data} yms={yms} stale={!!scheduleError} />;
}

/** Only this section ticks each minute. */
function UpcomingClasses({ entries, yms, stale }: { entries: ScheduleEntry[]; yms: string; stale: boolean }) {
  const blocks = useMemo(() => weekBlocks(entries), [entries]);
  const now = useScheduleClock(blocks.length > 0);
  const upcoming = upcomingDay(blocks, todayWeekday(), now);
  const next = upcoming?.classes.find((c) => c.startMin > now);
  const dark = useColorScheme() === 'dark';

  return (
    <Section
      title={upcoming ? `${upcoming.daysAhead > 1 ? '下一堂課' : dayLabel(upcoming)} · ${WEEKDAY_NAMES[upcoming.weekday]}` : '課表'}
      footer={stale ? '更新失敗，顯示上次的課表。' : upcoming && upcoming.daysAhead > 0 ? '今天沒有課了。' : undefined}>
      {!upcoming ? (
        <TextRow body="這學期沒有排課。" tone="secondary" />
      ) : (
        upcoming.classes.map((b) => (
          <ClassRow
            key={[b.weekday, b.start, b.course, b.classroom].join('|')}
            course={b.course}
            detail={[`${b.start}–${b.end}`, b.classroom].filter(Boolean).join(' · ')}
            color={courseColor(b.course, dark).ink}
            {...classStatus(b, upcoming.daysAhead === 0 ? now : null, b === next)}
            onPress={() =>
              router.push({ pathname: '/course', params: { course: b.course, yms, weekday: String(b.weekday), start: b.start } })
            }
          />
        ))
      )}
    </Section>
  );
}
