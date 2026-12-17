import { useNativeState } from '@expo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useNavigation } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import {
  ActionRow,
  LoadingRow,
  NavRow,
  DateRow,
  PickerRow,
  Screen,
  Section,
  TextFieldRow,
  SelectRow,
  TextRow,
} from '@/components/native';
import { applyLeave, dateToRoc, formatRoc, getLeaveForm, getSchedule, getScheduleSemesters, type LeaveAttachment } from '@/lib/old/api';
import { invalidateLeaves } from '@/lib/old/leaves';
import type { LeaveDay, ScheduleEntry } from '@/lib/old/parsers';
import { formatTimeRange, scheduleEntries, taipeiDay } from '@/lib/old/schedule';
import { pickAttachment } from '@/lib/pick-file';

const PUBLIC_LEAVE = '23';

/** Days the form can be opened for: a week back (sick leave is filed afterwards) to two weeks ahead. */
function dayRange() {
  return { today: taipeiDay(0), min: taipeiDay(-7), max: taipeiDay(14) };
}

function periodLabel(p: string) {
  return /^\d$/.test(p) ? `第 ${p} 節` : p;
}

const PERIOD_NAMES = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

type ClassGroup = { title: string; subtitle: string; periods: string[] };

/** Back-to-back periods of the same course become one class, e.g. C語言與實習 · 第 2–4 節 · 09:20–12:10. */
function groupClasses(
  scheduled: string[],
  order: string[],
  entryFor: (p: string) => ScheduleEntry | undefined,
): ClassGroup[] {
  const groups: { course: string | undefined; periods: string[] }[] = [];
  for (const p of scheduled) {
    const course = entryFor(p)?.course;
    const last = groups.at(-1);
    const adjacent = last && order.indexOf(p) === order.indexOf(last.periods.at(-1)!) + 1;
    if (last && adjacent && course && last.course === course) last.periods.push(p);
    else groups.push({ course, periods: [p] });
  }
  return groups.map(({ course, periods }) => {
    const first = periods[0];
    const lastP = periods.at(-1)!;
    const range =
      periods.length > 1 && /^\d$/.test(first) ? `第 ${first}–${lastP} 節` : periodLabel(first);
    const start = formatTimeRange(entryFor(first)?.time ?? '').split('–')[0];
    const end = formatTimeRange(entryFor(lastP)?.time ?? '').split('–')[1];
    const room = entryFor(first)?.classroom;
    return {
      title: course ?? periodLabel(first),
      subtitle: [course ? range : '', start && end ? `${start}–${end}` : '', room].filter(Boolean).join(' · ') || '　',
      periods,
    };
  });
}

const WEEKDAY_NUMBERS: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7 };

/** 11/30（一） */
function dayLabel(day: LeaveDay) {
  return `${Number(day.date.slice(3, 5))}/${Number(day.date.slice(5))}（${day.weekday}）`;
}

const sameDay = (a: Date, b: Date) => dateToRoc(a) === dateToRoc(b);
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** 新增假單: the website's 學生網路請假作業 form, for one day or a range of days. */
export default function NewLeaveScreen() {
  const queryClient = useQueryClient();
  const navigation = useNavigation();
  const [range] = useState(dayRange);
  const [startDay, setStartDay] = useState(range.today);
  const [endDay, setEndDay] = useState(range.today);
  const start = dateToRoc(startDay);
  const end = dateToRoc(endDay);
  const [typeId, setTypeId] = useState('21');
  /** Picked periods on the first/last day, keyed by YYYMMDD. */
  const [periods, setPeriods] = useState<Record<string, string[]>>({});
  const reasonState = useNativeState('');
  const [reason, setReason] = useState('');
  const [publicReason, setPublicReason] = useState('');
  const [attachment, setAttachment] = useState<LeaveAttachment | null>(null);

  const form = useQuery({ queryKey: ['legacy', 'leave-form', start, end], queryFn: () => getLeaveForm(start, end), gcTime: 0 });
  // Course names for the period toggles (best effort; the form only marks which periods have class).
  const semesters = useQuery({ queryKey: ['legacy', 'schedule-semesters'], queryFn: getScheduleSemesters });
  const yms = semesters.data?.find((s) => s.selected)?.value;
  const schedule = useQuery({ queryKey: ['legacy', 'schedule', yms], queryFn: () => getSchedule(yms!), select: scheduleEntries, enabled: !!yms });
  const entryFor = (day: LeaveDay) => (period: string) => {
    const label = /^\d$/.test(period) ? `第${PERIOD_NAMES[Number(period)]}節` : '';
    return schedule.data?.find((e) => e.weekday === WEEKDAY_NUMBERS[day.weekday] && e.period === label);
  };

  const type = form.data?.leaveTypes.find((t) => t.id === typeId);
  const isPublic = typeId === PUBLIC_LEAVE;
  const finalReason = isPublic ? publicReason : reason;
  const days = form.data?.days ?? [];
  const multiDay = days.length > 1;
  const takenOn = (day: LeaveDay) => (day.editable ? (periods[day.date] ?? []) : day.scheduled);
  const pickedCount = days.filter((d) => d.editable).reduce((n, d) => n + takenOn(d).length, 0);
  const totalCount = days.reduce((n, d) => n + takenOn(d).length, 0);

  const submit = useMutation({
    mutationFn: () => applyLeave({ form: form.data!, type: type!, periods, reason: finalReason, attachment }),
  });

  const chooseStart = (picked: Date) => {
    if (sameDay(picked, startDay)) return;
    // A single day stays a single day; otherwise keep the end unless it's now before the start.
    if (sameDay(startDay, endDay) || picked > endDay) setEndDay(midnight(picked));
    setStartDay(midnight(picked));
    setPeriods({});
  };
  const chooseEnd = (picked: Date) => {
    if (sameDay(picked, endDay)) return;
    setEndDay(midnight(picked));
    setPeriods({});
  };

  const chooseAttachment = async () => {
    try {
      const file = await pickAttachment(isPublic ? '附加佐證文件' : '附加文件');
      if (file) setAttachment(file);
    } catch (e) {
      Alert.alert('無法讀取檔案', e instanceof Error ? e.message : String(e));
    }
  };

  const confirmAndSubmit = () => {
    if (!form.data || !type) return;
    const lines = days
      .filter((d) => takenOn(d).length)
      .map((d) => `${dayLabel(d)} ${d.editable ? takenOn(d).map(periodLabel).join('、') : `整天 ${d.scheduled.length} 節`}`);
    const when = multiDay ? `${formatRoc(start)}–${formatRoc(end)}` : formatRoc(start);
    const summary = `${when} ${type.name}\n${lines.join('\n')}\n原因：${finalReason || '（未填）'}`;
    Alert.alert('送出假單？', summary, [
      { text: '取消', style: 'cancel' },
      {
        text: '送出',
        onPress: async () => {
          try {
            const result = await submit.mutateAsync();
            if (result.success === false) {
              Alert.alert('學校系統拒絕了這張假單', result.message);
              return;
            }
            await invalidateLeaves(queryClient);
            Alert.alert(
              result.success ? '假單已送出' : '已送出',
              result.message || '請到假單列表確認是否成功。',
              [{ text: '好', onPress: () => navigation.isFocused() && router.back() }],
            );
          } catch (e) {
            Alert.alert('無法送出', e instanceof Error ? e.message : String(e));
          }
        },
      },
    ]);
  };

  return (
    <Screen>
      <Section>
        <DateRow label="開始日期" icon="calendar" value={startDay} min={range.min} max={range.max} onChange={chooseStart} />
        <DateRow label="結束日期" icon="calendar.badge.clock" value={endDay} min={startDay} max={range.max} onChange={chooseEnd} />
        {form.data && form.data.leaveTypes.length > 0 ? (
          <PickerRow
            label="假別"
            icon="tag"
            selection={typeId}
            options={form.data.leaveTypes.map((t) => ({ label: t.name, value: t.id }))}
            onChange={setTypeId}
          />
        ) : null}
      </Section>

      {form.isPending ? (
        <Section title="節次">
          <LoadingRow />
        </Section>
      ) : form.data === undefined ? (
        <Section title="節次">
          <ActionRow title={`無法載入：${form.error.message}（點此重試）`} onPress={() => form.refetch()} />
        </Section>
      ) : days.every((d) => d.scheduled.length === 0) ? (
        <Section title="節次">
          <TextRow body={multiDay ? '這段期間沒有課，不需要請假。' : '這天沒有課，不需要請假。'} tone="secondary" />
        </Section>
      ) : (
        days.map((day, i) => {
          if (!day.editable) {
            // Days in between are listed together, under the first of them.
            if (i !== 1) return null;
            return (
              <Section key="between" title="中間的日子" footer="連續請假時，中間的日子有課的節次會全部請假。">
                {days.slice(1, -1).map((d) => (
                  <TextRow key={d.date} title={dayLabel(d)} body={d.scheduled.length ? `整天 · ${d.scheduled.length} 節課` : '沒有課'} tone={d.scheduled.length ? undefined : 'secondary'} />
                ))}
              </Section>
            );
          }
          const isLast = multiDay && i === days.length - 1;
          return (
            <DayPeriods
              key={day.date}
              title={multiDay ? `${isLast ? '最後一天' : '第一天'} · ${dayLabel(day)}` : '節次'}
              day={day}
              order={form.data!.periodOrder}
              picked={periods[day.date] ?? []}
              onChange={(ps) => setPeriods((cur) => ({ ...cur, [day.date]: ps }))}
              entryFor={entryFor(day)}
              footer={isLast || !multiDay}
            />
          );
        })
      )}

      <Section title="原因" footer={isPublic ? '公假只能使用這四種事由，並且必須附上佐證文件。' : undefined}>
        {isPublic ? (
          <PickerRow
            label="事由"
            selection={publicReason}
            options={[
              { label: '請選擇', value: '' },
              ...(form.data?.publicLeaveReasons ?? []).map((r) => ({ label: r, value: r })),
            ]}
            onChange={setPublicReason}
          />
        ) : (
          <TextFieldRow
            state={reasonState}
            onChangeText={setReason}
            placeholder="請假原因"
            autoCapitalize
            maxLength={170}
          />
        )}
        <NavRow
          title={attachment ? attachment.name : isPublic ? '附加佐證文件（必填）' : '附加文件（選填）'}
          subtitle={attachment ? undefined : '拍照、從照片選擇，或 PDF 檔案'}
          icon="paperclip"
          detail={attachment ? '更換' : undefined}
          onPress={chooseAttachment}
        />
      </Section>

      <Section
        footer={
          multiDay && pickedCount === 0
            ? '連續請假時，第一天和最後一天至少要選一節。'
            : '送出後會直接交給學校的舊系統，由導師與教官審核。'
        }>
        <ActionRow
          title={totalCount ? `送出假單 · ${totalCount} 節` : '送出假單'}
          icon="paperplane"
          onPress={confirmAndSubmit}
          loading={submit.isPending}
          disabled={!form.data || !type || pickedCount === 0 || !finalReason.trim() || (isPublic && !attachment)}
        />
      </Section>
    </Screen>
  );
}

/** One day's classes as toggles: the whole day, each class, and (once picked) its periods. */
function DayPeriods({
  title,
  day,
  order,
  picked,
  onChange,
  entryFor,
  footer,
}: {
  title: string;
  day: LeaveDay;
  order: string[];
  picked: string[];
  onChange: (periods: string[]) => void;
  entryFor: (period: string) => ScheduleEntry | undefined;
  footer: boolean;
}) {
  const classes = groupClasses(day.scheduled, order, entryFor);
  const hasMorning = day.scheduled.some((p) => !/^\d$/.test(p));
  const setSelected = (ps: string[], on: boolean) => {
    const next = on ? [...picked, ...ps] : picked.filter((x) => !ps.includes(x));
    onChange(order.filter((x) => next.includes(x)));
  };
  const selectionOf = (ps: string[]) => {
    const n = ps.filter((p) => picked.includes(p)).length;
    return n === 0 ? false : n === ps.length ? true : ('mixed' as const);
  };
  const toggleAll = (ps: string[]) => setSelected(ps, selectionOf(ps) !== true);

  return (
    <Section
      title={picked.length ? `${title} · 已選 ${picked.length} 節` : title}
      footer={
        footer
          ? hasMorning
            ? '點課程選整堂課，再取消不需要請的節次。早自習或朝會不能單獨請假，要和第 1 節一起請。'
            : '點課程選整堂課，再取消不需要請的節次。'
          : undefined
      }>
      {day.scheduled.length === 0 ? (
        <TextRow body="這天沒有課。" tone="secondary" />
      ) : (
        <>
          {classes.length > 1 ? (
            <SelectRow title="整天" subtitle={`${day.scheduled.length} 節課`} selected={selectionOf(day.scheduled)} onPress={() => toggleAll(day.scheduled)} />
          ) : null}
          {classes.flatMap((c) => {
            const state = selectionOf(c.periods);
            const rows = [
              <SelectRow key={`${day.date}-${c.periods[0]}`} title={c.title} subtitle={c.subtitle} selected={state} onPress={() => toggleAll(c.periods)} />,
            ];
            // Picked a multi-period class: show its periods so one can be left out.
            if (state && c.periods.length > 1) {
              for (const p of c.periods) {
                rows.push(
                  <SelectRow
                    key={`${day.date}-${c.periods[0]}-${p}`}
                    nested
                    title={periodLabel(p)}
                    subtitle={formatTimeRange(entryFor(p)?.time ?? '') || undefined}
                    selected={picked.includes(p)}
                    onPress={() => setSelected([p], !picked.includes(p))}
                  />,
                );
              }
            }
            return rows;
          })}
        </>
      )}
    </Section>
  );
}
