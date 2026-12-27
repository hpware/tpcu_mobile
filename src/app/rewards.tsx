import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { Loading, PickerRow, Screen, Section, Status, TextRow, ValueRow } from '@/components/native';
import { useEnrollment } from '@/lib/enrollment';
import { formatRoc, getRewards, getRewardSemesters } from '@/lib/old/api';

const MERIT = ['嘉獎', '小功', '大功'];

/** 獎懲 from siw (ak010.jsp). */
export default function RewardsScreen() {
  const semesters = useQuery({ queryKey: ['legacy', 'reward-semesters'], queryFn: getRewardSemesters });
  const enrollment = useEnrollment();
  const [picked, setPicked] = useState<string | null>(null);
  const terms = semesters.data;
  const yms = terms?.find((s) => s.value === picked)?.value ?? terms?.find((s) => s.selected)?.value ?? terms?.[0]?.value;
  const rewards = useQuery({ queryKey: ['legacy', 'rewards', yms], queryFn: () => getRewards(yms!), enabled: !!yms });
  const [kind, setKind] = useState<'all' | 'merit' | 'demerit'>('all');

  if (semesters.isPending) return <Loading />;
  if (!semesters.data) {
    return <Status title="無法載入獎懲" message={semesters.error.message} actionTitle="重試" onAction={() => semesters.refetch()} />;
  }
  if (!yms) {
    return <Status title="查無可選學期" icon="calendar" actionTitle="重新載入" onAction={() => semesters.refetch()} />;
  }

  const merits = rewards.data?.filter((r) => MERIT.includes(r.type)) ?? [];
  const demerits = rewards.data?.filter((r) => !MERIT.includes(r.type)) ?? [];
  // Only offered when both occur; otherwise everything is shown.
  const shown = !(merits.length && demerits.length) || kind === 'all' ? (rewards.data ?? []) : kind === 'merit' ? merits : demerits;

  return (
    <Screen onRefresh={() => rewards.refetch()}>
      <Section>
        <PickerRow
          label="學期"
          icon="calendar"
          selection={yms}
          options={enrollment.filterYms(semesters.data).map((s) => ({ label: s.label, value: s.value }))}
          onChange={setPicked}
        />
        {merits.length && demerits.length ? (
          <PickerRow
            label="顯示"
            icon="line.3.horizontal.decrease"
            selection={kind}
            options={[
              { label: `全部（${merits.length + demerits.length}）`, value: 'all' },
              { label: `獎勵（${merits.length}）`, value: 'merit' },
              { label: `懲處（${demerits.length}）`, value: 'demerit' },
            ]}
            onChange={setKind}
          />
        ) : null}
      </Section>
      <Section title="獎懲紀錄">
        {rewards.isPending ? (
          <TextRow body="載入中…" tone="secondary" />
        ) : rewards.data === undefined ? (
          <TextRow body={`無法載入：${rewards.error.message}`} tone="destructive" />
        ) : rewards.data.length === 0 ? (
          <TextRow body="這學期沒有獎懲紀錄。" tone="secondary" />
        ) : (
          shown.map((r, i) => (
            <ValueRow
              key={i}
              label={r.reason || r.type}
              subtitle={`${formatRoc(r.date)} · ${r.type}`}
              value={`${r.count} 支`}
              tone={MERIT.includes(r.type) ? 'success' : 'destructive'}
            />
          ))
        )}
      </Section>
    </Screen>
  );
}
