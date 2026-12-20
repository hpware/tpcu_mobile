import { useQuery } from '@tanstack/react-query';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { useColorScheme } from 'react-native';

import {
  ActionRow,
  ClassRow,
  LoadingRow,
  NavRow,
  Screen,
  Section,
  TextRow,
  ValueRow,
} from '@/components/native';
import { SystemStatusSection } from '@/components/system-status';
import { openInApp } from '@/lib/browser';
import { getHomeData } from '@/lib/api/home';
import { getSchoolNews, SCHOOL_NEWS_URL } from '@/lib/api/school-site';
import { getAbsence, getMail, type ScheduleEntry } from '@/lib/old/api';
import { classStatus, courseColor, dayLabel, todayWeekday, upcomingDay, WEEKDAY_NAMES, weekBlocks } from '@/lib/old/schedule';
import { syncScheduleWidget } from '@/widgets/sync-schedule-widget';
import { useSchedule } from '@/lib/old/use-schedule';
import { useLegacyStatus } from '@/lib/old/client';
import { getSemesterFromDate } from '@/lib/semester';
import { useScheduleClock } from '@/lib/use-schedule-clock';

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function HomeScreen() {
  const focused = useIsFocused();
  const semester = getSemesterFromDate();

  // 缺曠/請假 live in the legacy system (舊系統); the new portal's counters are always 0 there.
  const legacy = useLegacyStatus() === 'ready';
  // Parcels waiting at the mailroom: worth a line at the top of 首頁.
  const mail = useQuery({ queryKey: ['legacy', 'mail', 'waiting'], queryFn: () => getMail('waiting'), enabled: legacy, subscribed: focused });
  const absence = useQuery({
    queryKey: ['legacy', 'absence', `${semester.year},${semester.sem}`, '00'],
    queryFn: () => getAbsence(`${semester.year},${semester.sem}`),
    enabled: legacy,
    subscribed: focused,
  });
  const home = useQuery({
    queryKey: ['home', 'data', semester.year, semester.sem],
    queryFn: () => getHomeData(semester.year, semester.sem),
    enabled: !legacy,
    subscribed: focused,
  });
  const timetable = useSchedule(legacy);
  const news = useQuery({ subscribed: focused, queryKey: ['school-site', 'news'], queryFn: getSchoolNews, staleTime: 10 * 60 * 1000 });

  const leaves = home.data?.leaves ?? [];
  const conduct = leaves.find((l) => l.type === '操行分數')?.data;
  const leaveRows = leaves.filter((l) => l.type !== '操行分數');

  // Periods per type (缺曠, 事假, 病假, 遲到 …) from the legacy absence records.
  const counts = new Map<string, number>();
  for (const e of absence.data?.entries ?? []) counts.set(e.type, (counts.get(e.type) ?? 0) + 1);

  return (
    <Screen
      onRefresh={() =>
        Promise.all([legacy ? absence.refetch() : home.refetch(), legacy ? timetable.refresh() : null, legacy ? mail.refetch() : null, news.refetch()])
      }>
      <SystemStatusSection />

      {mail.data && mail.data.length > 0 ? (
        <Section>
          <NavRow
            title={`${mail.data.length} 件信件待領取`}
            subtitle={mail.data.map((m) => m.sender).filter(Boolean).join('、') || undefined}
            icon="envelope.badge"
            onPress={() => router.push('/mail')}
          />
        </Section>
      ) : null}

      {legacy ? (
        <HomeSchedule timetable={timetable} />
      ) : (
        <Section title="課表">
          <NavRow title="連結舊系統以顯示課表" icon="key" onPress={() => router.push('/legacy-password')} />
        </Section>
      )}

      <Section title="快速存取">
        <NavRow title="獎學金" icon="gift" onPress={() => router.navigate('/scholarships')} />
        <NavRow title="學費" icon="dollarsign.circle" onPress={() => router.navigate('/tuition')} />
        <NavRow title="繳費單" icon="doc.text" onPress={() => router.push('/bill')} />
      </Section>

      {legacy ? (
        <Section title={`${semester.year}-${semester.sem} 學期缺曠與請假`} footer="單位為節數，資料來自舊系統。">
          {absence.isPending ? (
            <LoadingRow />
          ) : absence.data === undefined ? (
            <ActionRow title={`無法載入：${errorText(absence.error)}（點此重試）`} onPress={() => absence.refetch()} />
          ) : counts.size === 0 ? (
            <TextRow body="這學期沒有缺曠或請假紀錄。" tone="secondary" />
          ) : (
            [...counts.entries()].map(([type, n]) => <ValueRow key={type} label={type} value={`${n} 節`} />)
          )}
          <NavRow title="缺曠紀錄" icon="calendar.badge.exclamationmark" onPress={() => router.push('/absence')} />
          <NavRow title="請假" icon="figure.walk.departure" onPress={() => router.push('/leaves')} />
        </Section>
      ) : (
        <>
          <Section title={`${semester.year}-${semester.sem} 學期`}>
            {home.isPending ? (
              <LoadingRow />
            ) : home.data === undefined ? (
              <ActionRow title={`無法載入：${errorText(home.error)}（點此重試）`} onPress={() => home.refetch()} />
            ) : (
              <>
                <ValueRow label="缺曠紀錄" value={home.data.absent.length} icon="calendar.badge.exclamationmark" />
                <ValueRow label="操行分數" value={conduct} icon="star" />
              </>
            )}
          </Section>
          {leaveRows.length > 0 ? (
            <Section title="請假天數">
              {leaveRows.map((l) => (
                <ValueRow key={l.type} label={l.type} value={Number(l.data) || 0} />
              ))}
            </Section>
          ) : null}
        </>
      )}

      <Section title="學校最新消息" footer="資料來自學校網站（www.tpcu.edu.tw）。">
        {news.isPending ? (
          <LoadingRow />
        ) : news.data === undefined ? (
          <ActionRow title={`無法載入消息：${errorText(news.error)}（點此重試）`} onPress={() => news.refetch()} />
        ) : news.data.length === 0 ? (
          <TextRow body="目前沒有消息。" tone="secondary" />
        ) : (
          news.data.slice(0, 8).map((item) => (
            <NavRow
              key={item.url}
              title={item.title}
              subtitle={[item.date, item.unit].filter(Boolean).join(' · ')}
              external
              onPress={() => openInApp(item.url)}
            />
          ))
        )}
        <NavRow title="更多消息" icon="newspaper" external onPress={() => openInApp(SCHOOL_NEWS_URL)} />
      </Section>
    </Screen>
  );
}

function HomeSchedule({ timetable }: { timetable: ReturnType<typeof useSchedule> }) {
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
          <ActionRow title={`無法載入課表：${errorText(scheduleError)}（點此重試）`} onPress={() => void refreshSchedule()} />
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
