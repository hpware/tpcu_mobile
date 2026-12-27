import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { Loading, LoadingRow, PickerRow, Screen, Section, StatsRow, Status, TextRow, ValueRow } from '@/components/native';
import { useEnrollment } from '@/lib/enrollment';
import { getAbsence, getAbsenceOptions, type AbsenceEntry } from '@/lib/old/api';
import { leaveGroup, semesterLeavesQuery } from '@/lib/old/leaves';
import type { LeaveEntry } from '@/lib/old/parsers';
import { isBadAbsence, periodText } from '@/lib/old/periods';

const toneOf = (type: string) => (isBadAbsence(type) ? 'destructive' : 'secondary');

/** Days (YYYMMDD) covered by a leave still waiting for approval: siw keeps them as 曠課 until then. */
function pendingDays(leaves: LeaveEntry[]) {
  const pending = leaves.filter((l) => leaveGroup(l) === 'pending');
  const compact = (d: string) => d.replace(/\//g, '');
  return (date: string) => pending.some((l) => compact(l.startDate) <= date && date <= compact(l.endDate || l.startDate));
}

type DayRow = { key: string; month: string; title: string; type: string; periods: string[] };

/** One row per day and type, grouped by month. `115/09/17` → 9月17日 週四. */
function groupByMonth(entries: AbsenceEntry[]) {
  const rows = new Map<string, DayRow>();
  for (const e of entries) {
    const [, m, d] = e.date.split('/').map(Number);
    const key = `${e.date}|${e.type}`;
    const row = rows.get(key) ?? { key, month: `${m} 月`, title: `${m}月${d}日 週${e.weekday}`, type: e.type, periods: [] };
    row.periods.push(e.period);
    rows.set(key, row);
  }
  const months = new Map<string, DayRow[]>();
  for (const r of rows.values()) months.set(r.month, [...(months.get(r.month) ?? []), r]);
  return months;
}

/** 缺曠紀錄 from the legacy system (ak002). */
export default function AbsenceScreen() {
  const options = useQuery({ queryKey: ['legacy', 'absence-options'], queryFn: getAbsenceOptions });
  const enrollment = useEnrollment();
  const [semester, setSemester] = useState<string | null>(null);
  const [type, setType] = useState('00');
  // The newest semester is listed last in this form.
  const terms = options.data?.semesters;
  const yms = terms?.find((s) => s.value === semester)?.value ?? terms?.find((s) => s.selected)?.value ?? terms?.at(-1)?.value;
  const absence = useQuery({
    queryKey: ['legacy', 'absence', yms, type],
    queryFn: () => getAbsence(yms!, type),
    enabled: !!yms,
  });
  const leaves = useQuery({
    ...semesterLeavesQuery(yms),
    // Fetch in parallel unless cached attendance rules out every pending-leave label.
    enabled: !!yms && (!absence.isSuccess || absence.isFetching || absence.data.entries.some((e) => isBadAbsence(e.type))),
  });
  const isPending = pendingDays(leaves.data ?? []);

  if (options.isPending) return <Loading />;
  if (!options.data) {
    return <Status title="無法載入" message={options.error.message} actionTitle="重試" onAction={() => options.refetch()} />;
  }
  if (!yms) {
    return <Status title="查無可選學期" icon="calendar" actionTitle="重新載入" onAction={() => options.refetch()} />;
  }

  const entries = absence.data?.entries ?? [];
  const totals = new Map<string, number>();
  for (const e of entries) totals.set(e.type, (totals.get(e.type) ?? 0) + 1);
  const months = groupByMonth(entries);

  return (
    <Screen onRefresh={yms ? () => Promise.all([leaves.refetch(), absence.refetch()]) : undefined}>
      <Section>
        <PickerRow
          label="學期"
          icon="calendar"
          selection={yms}
          options={enrollment.filterYms([...options.data.semesters].reverse()).map((s) => ({ label: s.label, value: s.value }))}
          onChange={setSemester}
        />
        {options.data.types.length > 0 ? (
          <PickerRow
            label="類別"
            icon="line.3.horizontal.decrease"
            selection={type}
            options={options.data.types.map((t) => ({ label: t.label, value: t.value }))}
            onChange={setType}
          />
        ) : null}
      </Section>

      {absence.isPending ? (
        <Section>
          <LoadingRow />
        </Section>
      ) : absence.data === undefined ? (
        <Section>
          <TextRow body={`無法載入：${absence.error.message}`} tone="destructive" />
        </Section>
      ) : entries.length === 0 ? (
        <Section>
          <TextRow body={absence.data.emptyMessage || '這學期沒有缺曠紀錄。'} tone="secondary" />
        </Section>
      ) : (
        <>
          <Section title="總計">
            {totals.size <= 4 ? (
              <StatsRow
                stats={[...totals.entries()].map(([t, n]) => ({ label: t, value: `${n} 節`, tone: isBadAbsence(t) ? 'destructive' : undefined }))}
              />
            ) : (
              [...totals.entries()].map(([t, n]) => <ValueRow key={t} label={t} value={`${n} 節`} tone={toneOf(t)} />)
            )}
          </Section>
          {[...months.entries()].map(([month, rows]) => (
            <Section key={month} title={month}>
              {rows.map((r) => {
                // A leave only lists its dates, not periods, so it can't clear a record: just say one is pending.
                const waiting = isBadAbsence(r.type) && isPending(r.key.split('|')[0].replace(/\//g, ''));
                return (
                  <ValueRow
                    key={r.key}
                    label={r.title}
                    subtitle={`${periodText(r.periods)} · 共 ${r.periods.length} 節${waiting ? ' · 當天有假單審核中' : ''}`}
                    value={r.type}
                    tone={toneOf(r.type)}
                  />
                );
              })}
            </Section>
          ))}
        </>
      )}
    </Screen>
  );
}
