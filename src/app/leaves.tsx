import { useQuery } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';

import { Loading, NavRow, Screen, Section, Status, TextRow } from '@/components/native';
import { formatRoc } from '@/lib/old/api';
import { leaveDates, leaveRange, leaveStatus, leavesQuery } from '@/lib/old/leaves';

/** 請假紀錄 from the legacy system (ck001_view.jsp). Tapping a leave opens its sheet. */
export default function LeavesScreen() {
  const leaves = useQuery(leavesQuery());
  const range = leaveRange();

  const toolbar = (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button icon="plus" accessibilityLabel="新增假單" onPress={() => router.push('/leave-new')} />
    </Stack.Toolbar>
  );

  if (leaves.isPending) {
    return (
      <>
        {toolbar}
        <Loading />
      </>
    );
  }
  if (leaves.error) {
    return (
      <>
        {toolbar}
        <Status title="無法載入假單" message={leaves.error.message} actionTitle="重試" onAction={() => leaves.refetch()} />
      </>
    );
  }

  const items = [...leaves.data].reverse();

  return (
    <>
      {toolbar}
      <Screen onRefresh={() => leaves.refetch()}>
        <Section title={`${formatRoc(range.start)} – ${formatRoc(range.end)}`}>
          {items.length === 0 ? (
            <TextRow body="這段期間沒有假單。" tone="secondary" />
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
