export type DateSheetProps = {
  visible: boolean;
  value: Date;
  accent: string;
  onDismiss: () => void;
  onPick: (date: Date) => void;
};
