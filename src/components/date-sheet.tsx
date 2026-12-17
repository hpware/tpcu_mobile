import { DatePickerDialog, Host } from '@expo/ui/jetpack-compose';

import { useColorScheme } from 'react-native';

import type { DateSheetProps } from './date-sheet-types';

/**
 * Material 3 date picker dialog (Android). It works in UTC midnights, so the local day goes in
 * as a UTC date and comes back the same way.
 */
export function DateSheet({ visible, value, accent, onDismiss, onPick }: DateSheetProps) {
  const scheme = useColorScheme();
  if (!visible) return null;
  return (
    <Host matchContents colorScheme={scheme ?? undefined}>
      <DatePickerDialog
        initialDate={new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate())).toISOString()}
        color={accent}
        confirmButtonLabel="確定"
        dismissButtonLabel="取消"
        onDateSelected={(d) => {
          onDismiss();
          onPick(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
        }}
        onDismissRequest={onDismiss}
      />
    </Host>
  );
}
