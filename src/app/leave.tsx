import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';

import { ActionRow, LoadingRow, Screen, Section, TextRow, ValueRow } from '@/components/native';
import { deleteLeave, formatRoc } from '@/lib/old/api';
import { leaveDates, leaveStatus, leavesQuery, reviewTone } from '@/lib/old/leaves';

/** One leave from 請假, as a sheet: details first, delete only from here. */
export default function LeaveScreen() {
  const { barcode } = useLocalSearchParams<{ barcode: string }>();
  const queryClient = useQueryClient();
  const leaves = useQuery(leavesQuery());
  const leave = leaves.data?.find((l) => l.barcode === barcode);
  const remove = useMutation({
    mutationFn: deleteLeave,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['legacy', 'leaves'] }),
  });

  if (!leave) {
    return (
      <Screen>
        <Section>{leaves.isPending ? <LoadingRow /> : <TextRow body="找不到這張假單。" tone="secondary" />}</Section>
      </Screen>
    );
  }

  const status = leaveStatus(leave);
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
            router.back();
          } catch (e) {
            Alert.alert('無法刪除', e instanceof Error ? e.message : String(e));
          }
        },
      },
    ]);

  return (
    <>
      <Stack.Screen options={{ title: leave.reason }} />
      <Screen>
        <Section>
          <ValueRow label="日期" value={leaveDates(leave)} icon="calendar" />
          <ValueRow label="狀態" value={status.text} tone={status.tone} icon="checkmark.seal" />
          <ValueRow label="申請日" value={formatRoc(leave.applyDate)} icon="paperplane" />
          <ValueRow label="單號" value={leave.barcode} icon="number" />
        </Section>
        <Section title="審核">
          <ValueRow label="導師" subtitle={leave.teacherNote || undefined} value={leave.teacherStatus || '—'} tone={reviewTone(leave.teacherStatus)} />
          <ValueRow label="教官" subtitle={leave.officerNote || undefined} value={leave.officerStatus || '—'} tone={reviewTone(leave.officerStatus)} />
        </Section>
        {leave.deleteArgs ? (
          <Section footer="還沒核准的假單才能刪除。">
            <ActionRow title="刪除假單" icon="trash" destructive loading={remove.isPending} onPress={confirmDelete} />
          </Section>
        ) : null}
      </Screen>
    </>
  );
}
