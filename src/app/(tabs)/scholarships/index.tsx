import { useQuery } from '@tanstack/react-query';
import { router, useIsFocused } from 'expo-router';

import { ActionRow, LoadingRow, NavRow, Screen, Section, TextRow } from '@/components/native';
import { useSearch } from '@/components/search';
import { listScholarships } from '@/lib/api/scholarship';

export default function ScholarshipsScreen() {
  const focused = useIsFocused();
  const list = useQuery({ subscribed: focused, queryKey: ['scholarships'], queryFn: listScholarships });
  const search = useSearch('搜尋獎學金');
  const rows = list.data?.filter((r) => search.matches(r.Title)) ?? [];

  return (
    <Screen onRefresh={() => list.refetch()}>
      {search.bar}
      <Section title="開放申請中">
        {list.isPending ? (
          <LoadingRow />
        ) : list.data === undefined ? (
          <ActionRow
            title={`無法載入：${list.error.message}（點此重試）`}
            onPress={() => list.refetch()}
          />
        ) : rows.length === 0 ? (
          <TextRow body={search.active ? `找不到「${search.query}」。` : '目前沒有可申請的獎學金。'} tone="secondary" />
        ) : (
          rows.map((row) => (
            <NavRow
              key={row.objid}
              title={row.Title}
              subtitle={`截止 ${row.EndDate} · 名額 ${row.Quota}`}
              onPress={() =>
                router.push({ pathname: '/scholarship/[id]', params: { id: row.objid, url: row.URL } })
              }
            />
          ))
        )}
      </Section>
    </Screen>
  );
}
