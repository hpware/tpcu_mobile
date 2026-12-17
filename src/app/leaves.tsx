import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { router, Stack } from 'expo-router';

import { Loading, NavRow, PickerRow, Screen, Section, Status, TextRow } from '@/components/native';
import { useSearch } from '@/components/search';
import { formatRoc } from '@/lib/old/api';
import { LEAVE_GROUPS, leaveDates, leaveGroup, leaveRange, leaveStatus, leavesQuery, type LeaveGroup } from '@/lib/old/leaves';

/** 請假紀錄 from the legacy system (ck001_view.jsp). Tapping a leave opens its sheet. */
export default function LeavesScreen() {
  const leaves = useQuery(leavesQuery());
  const range = leaveRange();
  const [filter, setFilter] = useState<LeaveGroup | 'all'>('all');
  const search = useSearch('假別或日期');

  const toolbar = (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button icon="plus" accessibilityLabel="新增假單" onPress={() => router.push('/leave-new')} />
    </Stack.Toolbar>
  );

  if (leaves.isPending) {
    return (
      <>
        {toolbar}
        {search.bar}
        <Loading />
      </>
    );
  }
  if (!leaves.data) {
    return (
      <>
        {toolbar}
        {search.bar}
        <Status title="無法載入假單" message={leaves.error.message} actionTitle="重試" onAction={() => leaves.refetch()} />
      </>
    );
  }

  const all = [...leaves.data].reverse();
  const count = (g: LeaveGroup) => all.filter((l) => leaveGroup(l) === g).length;
  const filters = [
    { value: 'all' as const, label: `全部（${all.length}）` },
    // Only states that occur, so the menu never offers an empty list.
    ...LEAVE_GROUPS.filter((g) => count(g.value) > 0).map((g) => ({ value: g.value, label: `${g.label}（${count(g.value)}）` })),
  ];
  // e.g. the last pending leave was just deleted: fall back to everything.
  const active = filters.some((f) => f.value === filter) ? filter : 'all';
  if (active !== filter) setFilter('all');
  const items = (active === 'all' ? all : all.filter((l) => leaveGroup(l) === active)).filter((l) =>
    search.matches(l.reason, leaveDates(l), l.barcode),
  );

  return (
    <>
      {toolbar}
      {search.bar}
      <Screen onRefresh={() => leaves.refetch()}>
        {all.length > 0 ? (
          <Section>
            <PickerRow label="顯示" icon="line.3.horizontal.decrease" selection={active} options={filters} onChange={setFilter} />
          </Section>
        ) : null}
        <Section title={`${formatRoc(range.start)} – ${formatRoc(range.end)}`}>
          {items.length === 0 ? (
            <TextRow body={active === 'all' && !search.active ? '這段期間沒有假單。' : '沒有符合的假單。'} tone="secondary" />
          ) : (
            items.map((l) => (
              <NavRow
                key={l.barcode}
                title={l.reason}
                subtitle={leaveDates(l)}
                detail={leaveStatus(l).text}
                detailTone={leaveStatus(l).tone}
                onPress={() => router.push({ pathname: '/leave', params: { barcode: l.barcode } })}
              />
            ))
          )}
        </Section>
      </Screen>
    </>
  );
}
