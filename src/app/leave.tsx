import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';

import { ActionRow, LoadingRow, Screen, Section, StatsRow, TextRow, ValueRow } from '@/components/native';
import { deleteLeave, formatRoc, getAbsence } from '@/lib/old/api';
import { invalidateLeaves, leaveDates, leaveGroup, leaveStatus, leavesQuery, reviewTone } from '@/lib/old/leaves';
import type { LeaveEntry } from '@/lib/old/parsers';
import { daysBetween, isBadAbsence, periodText, semesterOf } from '@/lib/old/periods';

/** What siw shows for a review step nobody has decided yet. */
function stepValue(status: string, reached: boolean) {
  if (status) return status;
  return reached ? '審核中' : '—';
}

/**
 * One day of the leave, read from 缺曠紀錄: siw's leave list only has dates and a period count,
 * the per-period record is where it says which classes the leave covers.
 */
function dayDetail(leave: LeaveEntry, records: { period: string; type: string }[] | undefined, weekend: boolean) {
  if (records === undefined) return { subtitle: undefined, value: '', tone: 'secondary' as const };
  if (records.length === 0) {
    const pending = leaveGroup(leave) === 'pending';
    return {
      subtitle: undefined,
      value: weekend ? '假日' : pending ? '尚無紀錄' : '沒有紀錄',
      tone: 'secondary' as const,
    };
  }
  const types = [...new Set(records.map((r) => r.type))];
  const bad = types.some(isBadAbsence);
  return {
    subtitle: `${periodText(records.map((r) => r.period))} · 共 ${records.length} 節`,
    value: types.join('、'),
    tone: bad ? ('destructive' as const) : ('success' as const),
  };
}

/** One leave from 請假, as a sheet: summary, the days and periods it covers, review steps, delete. */
export default function LeaveScreen() {
  const { barcode } = useLocalSearchParams<{ barcode: string }>();
  const queryClient = useQueryClient();
  const leaves = useQuery(leavesQuery());
  const leave = leaves.data?.find((l) => l.barcode === barcode);
  // Same key as 缺曠紀錄, 首頁 and 課表, so this is usually already cached.
  const yms = leave ? semesterOf(leave.startDate) : undefined;
  const absence = useQuery({
    queryKey: ['legacy', 'absence', yms, '00'],
    queryFn: () => getAbsence(yms!),
    enabled: !!yms,
  });
  const remove = useMutation({
    mutationFn: deleteLeave,
    onSettled: () => invalidateLeaves(queryClient),
  });

  if (!leave) {
    return (
      <Screen>
        <Section>{leaves.isPending ? <LoadingRow /> : <TextRow body="找不到這張假單。" tone="secondary" />}</Section>
      </Screen>
    );
  }

  const status = leaveStatus(leave);
  const group = leaveGroup(leave);
  const days = daysBetween(leave.startDate, leave.endDate || leave.startDate);
  const schoolDays = days.filter((d) => !d.weekend).length;

  const byDate = new Map<string, { period: string; type: string }[]>();
  for (const e of absence.data?.entries ?? []) {
    const key = e.date.replace(/\//g, '');
    byDate.set(key, [...(byDate.get(key) ?? []), e]);
  }
  const records = (date: string) => (absence.data ? (byDate.get(date) ?? []) : undefined);
  const anyBad = days.some((d) => records(d.date)?.some((r) => isBadAbsence(r.type)));

  // 導師 decides first; 教官 only sees it after (siw shows "/" for a step not reached or not needed).
  const teacherDone = !!leave.teacherStatus;
  const reviewing = group === 'pending';

  const confirmDelete = () =>
    Alert.alert('刪除這張假單？', `${leave.reason}（${leaveDates(leave)}）`, [
      { text: '取消', style: 'cancel' },
      {
        text: '刪除',
        style: 'destructive',
        onPress: async () => {
          try {
            const result = await remove.mutateAsync(leave.deleteArgs!);
            if (result.success === false) return Alert.alert('無法刪除', result.message || undefined);
            if (result.success === null) {
              return Alert.alert('無法確認是否已刪除', result.message || '請先查看假單列表，確認目前狀態。');
            }
            router.back();
          } catch (e) {
            Alert.alert('無法刪除', e instanceof Error ? e.message : String(e));
          }
        },
      },
    ]);

  const notes = [
    leave.teacherNote ? { who: '導師備註', text: leave.teacherNote } : null,
    leave.officerNote ? { who: '教官備註', text: leave.officerNote } : null,
  ].filter((n) => n !== null);

  return (
    <>
      <Stack.Screen options={{ title: leave.reason }} />
      <Screen onRefresh={() => Promise.all([leaves.refetch(), absence.refetch()])}>
        <Section>
          <StatsRow
            stats={[
              { label: '天數', value: `${schoolDays || days.length} 天` },
              { label: '節數', value: leave.periods ? `${leave.periods} 節` : '—' },
              { label: '狀態', value: status.text, tone: status.tone },
            ]}
          />
        </Section>

        <Section title="假單">
          <ValueRow label="假別" value={leave.reason} icon="tag" />
          <ValueRow label="期間" value={leaveDates(leave)} icon="calendar" />
          <ValueRow label="申請日" value={formatRoc(leave.applyDate)} icon="paperplane" />
          <ValueRow label="單號" value={leave.barcode} icon="number" />
          {leave.actionStatus && !leave.deleteArgs ? <ValueRow label="異動" value={leave.actionStatus} icon="lock" /> : null}
        </Section>

        <Section
          title="請假節次"
          footer={
            group === 'pending' && anyBad
              ? '核准前，這幾天在缺曠紀錄裡會先記為曠課，核准後才改成假別。'
              : '依缺曠紀錄列出每天的節次；同一天若有其他假單也會一起顯示。'
          }
        >
          {absence.isPending ? (
            <LoadingRow />
          ) : absence.isError ? (
            <TextRow body={`無法載入缺曠紀錄：${absence.error.message}`} tone="secondary" />
          ) : (
            days.map((d) => {
              const detail = dayDetail(leave, records(d.date), d.weekend);
              return <ValueRow key={d.date} label={d.title} subtitle={detail.subtitle} value={detail.value} tone={detail.tone} />;
            })
          )}
        </Section>

        <Section title="審核進度">
          <ValueRow label="送出申請" subtitle={formatRoc(leave.applyDate)} value="已送出" tone="success" icon="paperplane" />
          <ValueRow
            label="導師"
            value={stepValue(leave.teacherStatus, reviewing && !teacherDone)}
            tone={reviewTone(leave.teacherStatus)}
            icon="person"
          />
          <ValueRow
            label="教官"
            value={stepValue(leave.officerStatus, reviewing && teacherDone)}
            tone={reviewTone(leave.officerStatus)}
            icon="shield"
          />
        </Section>

        {notes.length > 0 ? (
          <Section title="備註">
            {notes.map((n) => (
              <TextRow key={n.who} title={n.who} body={n.text} />
            ))}
          </Section>
        ) : null}

        {leave.deleteArgs ? (
          <Section footer="還沒核准的假單才能刪除。">
            <ActionRow title="刪除假單" icon="trash" destructive loading={remove.isPending} onPress={confirmDelete} />
          </Section>
        ) : null}
      </Screen>
    </>
  );
}
