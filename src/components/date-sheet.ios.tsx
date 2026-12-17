import { BottomSheet, DatePicker, Host, VStack } from '@expo/ui/swift-ui';
import { datePickerStyle, environment, padding, tint } from '@expo/ui/swift-ui/modifiers';

import type { DateSheetProps } from './date-sheet-types';

/** A graphical calendar in a bottom sheet (SwiftUI). */
export function DateSheet({ visible, value, accent, onDismiss, onPick }: DateSheetProps) {
  return (
    <Host style={{ position: 'absolute', width: 1, height: 1 }}>
      <BottomSheet isPresented={visible} onIsPresentedChange={(shown) => !shown && onDismiss()} fitToContents>
        <VStack modifiers={[padding({ horizontal: 16, top: 24, bottom: 32 })]}>
          <DatePicker
            selection={value}
            displayedComponents={['date']}
            modifiers={[datePickerStyle('graphical'), tint(accent), environment('locale', 'zh_Hant_TW')]}
            onDateChange={(d) => {
              onDismiss();
              onPick(d);
            }}
          />
        </VStack>
      </BottomSheet>
    </Host>
  );
}
