import {
  Button,
  Column,
  Host,
  Icon,
  Row,
  ListItem,
  RNHostView,
  Switch,
  Text,
  TextInput,
} from '@expo/ui';
import {
  Button as ComposeButton,
  Column as ComposeColumn,
  DropdownMenu,
  DropdownMenuItem,
  LazyColumn,
  PullToRefreshBox,
  SegmentedButton,
  SingleChoiceSegmentedButtonRow,
  Text as ComposeText,
  useMaterialColors,
} from '@expo/ui/jetpack-compose';
import { background, clip, fillMaxSize, fillMaxWidth, padding, Shapes } from '@expo/ui/jetpack-compose/modifiers';
import { Stack } from 'expo-router';
import { Children, Fragment, isValidElement, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { ActivityIndicator, Image as RNImage, Text as RNText, useColorScheme, View } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import { ANDROID_ICONS } from './icons';
import { taipeiDay } from '@/lib/old/schedule';

import type {
  ActionRowProps,
  HeroRowProps,
  NavRowProps,
  PrimaryButtonRowProps,
  ClassRowProps,
  ChartRowProps,
  SelectRowProps,
  StatsRowProps,
  ProfileRowProps,
  PickerRowProps,
  SegmentedControlProps,
  ScaleRowProps,
  ScreenProps,
  SectionProps,
  StatusProps,
  TextFieldRowProps,
  TextRowProps,
  ToggleRowProps,
  DateRowProps,
  Tone,
  ValueRowProps,
} from './native-types';

export type * from './native-types';

/**
 * Android (and fallback) implementation of the native building blocks, rendered with Jetpack
 * Compose through `@expo/ui`'s universal components. iOS uses `native.ios.tsx` (SwiftUI).
 */

function useToneColor() {
  const dark = useColorScheme() === 'dark';
  const { onSurface } = useMaterialColors();
  return (tone: Tone | undefined): string => {
    switch (tone) {
      case 'secondary':
        return dark ? '#C4C7C5' : '#444746';
      case 'destructive':
        return dark ? '#F2B8B5' : '#B3261E';
      case 'success':
        return dark ? '#7DD99A' : '#146C2E';
      default:
        // Explicit, since Compose's default text color follows the system theme, not 外觀.
        return onSurface;
    }
  };
}

function useAccent() {
  return useColorScheme() === 'dark' ? '#9EC1FF' : '#1F57C3';
}

/** Leading Material Symbol for an SF Symbol name (nothing when there's no mapping). */
function RowIcon({ name, color }: { name?: SFSymbol; color?: string }) {
  const accent = useAccent();
  const source = name ? ANDROID_ICONS[name] : undefined;
  return source ? <Icon name={source} size={24} color={color ?? accent} /> : null;
}

function Trailing({ name }: { name: SFSymbol }) {
  const dark = useColorScheme() === 'dark';
  return <RowIcon name={name} color={dark ? '#8E8E96' : '#76767E'} />;
}

/**
 * The screen and section layout is built here rather than with `FieldGroup`: it only recognizes its
 * own `FieldGroup.Section`/`ListItem` elements, so our wrapper components came out as one big
 * implicit row each (sections boxed inside a gray card, rows inset twice).
 */
const HEADER_TYPES = new Set<unknown>([Stack.Screen, Stack.SearchBar, Stack.Toolbar]);

export function Screen({ children, onRefresh }: ScreenProps) {
  // Header items (search bar, toolbar, screen options) configure the app bar and draw nothing here;
  // everything else — sections, and components that render one — goes in the list.
  const all = Children.toArray(children);
  const isHeader = (c: ReactNode) => isValidElement(c) && HEADER_TYPES.has(c.type);
  const sections = all.filter((c) => !isHeader(c));
  const rest = all.filter(isHeader);
  return (
    <>
      {rest}
      <AppHost style={{ flex: 1 }}>
        {onRefresh ? <RefreshableList onRefresh={onRefresh}>{sections}</RefreshableList> : <SectionList>{sections}</SectionList>}
      </AppHost>
    </>
  );
}

function SectionList({ children }: { children: ReactNode }) {
  const colors = useMaterialColors();
  return (
    <LazyColumn
      verticalArrangement={{ spacedBy: 24 }}
      contentPadding={{ start: 16, end: 16, top: 16, bottom: 24 }}
      modifiers={[fillMaxSize(), background(colors.surface)]}>
      {children}
    </LazyColumn>
  );
}

function RefreshableList({ children, onRefresh }: { children: ReactNode; onRefresh: () => Promise<unknown> }) {
  const [refreshing, setRefreshing] = useState(false);
  const refresh = () => {
    setRefreshing(true);
    void onRefresh().finally(() => setRefreshing(false));
  };
  // The indicator is a child of the same Box as the list, so the Box's alignment centers it (an
  // `align` modifier on the indicator is ignored: it isn't applied in the Box's scope).
  return (
    <PullToRefreshBox isRefreshing={refreshing} onRefresh={refresh} contentAlignment="topCenter" modifiers={[fillMaxSize()]}>
      <SectionList>{children}</SectionList>
    </PullToRefreshBox>
  );
}

const FULL = 20;
const SMALL = 4;

/** Material 3 connected list: rounded at the group's ends, slightly between rows, 2dp apart. */
function corners(index: number, count: number) {
  const top = index === 0 ? FULL : SMALL;
  const bottom = index === count - 1 ? FULL : SMALL;
  return { topStart: top, topEnd: top, bottomStart: bottom, bottomEnd: bottom };
}

/** Compose follows the system theme unless told otherwise; this passes the in-app 外觀 choice down. */
function AppHost(props: ComponentProps<typeof Host>) {
  const scheme = useColorScheme();
  return <Host colorScheme={scheme ?? undefined} {...props} />;
}

/** Rows that are a `ListItem` themselves; anything else gets the list item's padding. */
const LIST_ROWS = new Set<unknown>();
/** Rows drawn straight on the page, without the list item's surface. */
const BARE_ROWS = new Set<unknown>();

/** The section's rows, with fragments (`cond ? <>…</> : …`) opened up so each row gets its own surface. */
function flatten(children: ReactNode): ReactElement[] {
  return Children.toArray(children).flatMap((c) => {
    if (!isValidElement(c)) return [];
    if (c.type === Fragment) return flatten((c.props as { children?: ReactNode }).children);
    return [c];
  });
}

export function Section({ title, footer, children }: SectionProps) {
  const colors = useMaterialColors();
  // ChartRow draws nothing on Android: don't leave an empty rounded row for it.
  const rows = flatten(children).filter((c) => c.type !== ChartRow);
  if (rows.length === 0 && !title && !footer) return null;
  return (
    <ComposeColumn verticalArrangement={{ spacedBy: 4 }} modifiers={[fillMaxWidth()]}>
      {title ? (
        <ComposeColumn modifiers={[padding(16, 0, 16, 8)]}>
          <ComposeText color={colors.onSurfaceVariant} style={{ typography: 'titleMedium' }}>
            {title}
          </ComposeText>
        </ComposeColumn>
      ) : null}
      {rows.length > 0 ? (
        <ComposeColumn verticalArrangement={{ spacedBy: 2 }} modifiers={[fillMaxWidth()]}>
          {rows.map((row, i) => (
            <ComposeColumn
              key={row.key ?? i}
              modifiers={
                BARE_ROWS.has(row.type)
                  ? [fillMaxWidth()]
                  : [
                      fillMaxWidth(),
                      clip(Shapes.RoundedCorner(corners(i, rows.length))),
                      background(colors.surfaceContainer),
                      ...(LIST_ROWS.has(row.type) ? [] : [padding(16, 12, 16, 12)]),
                    ]
              }>
              {row}
            </ComposeColumn>
          ))}
        </ComposeColumn>
      ) : null}
      {footer ? (
        <ComposeColumn modifiers={[padding(16, 4, 16, 0)]}>
          <ComposeText color={colors.onSurfaceVariant} style={{ typography: 'bodySmall' }}>
            {footer}
          </ComposeText>
        </ComposeColumn>
      ) : null}
    </ComposeColumn>
  );
}

/**
 * Rows sit on the section's surface, so their own background is clear. The headline color is set
 * here because Compose's default follows the system theme, not the in-app 外觀 choice.
 */
function Item(props: ComponentProps<typeof ListItem>) {
  const colors = useMaterialColors();
  return <ListItem {...props} colors={{ containerColor: 'transparent', contentColor: colors.onSurface }} />;
}

export function ValueRow({ label, subtitle, value, icon, tone }: ValueRowProps) {
  const color = useToneColor();
  const text = value === null || value === undefined || value === '' ? '—' : String(value);
  return (
    <Item
      leading={icon ? <RowIcon name={icon} /> : undefined}
      supportingText={subtitle}
      trailing={<Text textStyle={{ color: color(tone ?? 'secondary') }}>{text}</Text>}>
      <Text>{label}</Text>
    </Item>
  );
}

export function NavRow({ title, subtitle, detail, detailTone = 'secondary', icon, onPress, disabled, external }: NavRowProps) {
  const color = useToneColor();
  return (
    <Item
      onPress={disabled ? undefined : onPress}
      leading={icon ? <RowIcon name={icon} /> : undefined}
      supportingText={subtitle}
      trailing={
        <Row spacing={8} alignment="center">
          {detail ? <Text textStyle={{ color: color(detailTone) }}>{detail}</Text> : null}
          <Trailing name={external ? 'arrow.up.right' : 'chevron.right'} />
        </Row>
      }>
      <Text>{title}</Text>
    </Item>
  );
}

export function ActionRow({ title, icon, onPress, destructive, disabled, loading }: ActionRowProps) {
  const color = useToneColor();
  const accent = useAccent();
  return (
    <Item
      onPress={disabled || loading ? undefined : onPress}
      leading={icon ? <RowIcon name={icon} color={destructive ? color('destructive') : undefined} /> : undefined}
      trailing={loading ? <ActivityIndicator /> : undefined}>
      <Text textStyle={{ color: destructive ? color('destructive') : accent, fontWeight: '500' }}>
        {title}
      </Text>
    </Item>
  );
}

const autoCompleteMap = {
  username: 'username',
  password: 'current-password',
  newPassword: 'new-password',
  oneTimeCode: 'one-time-code',
  emailAddress: 'email',
  telephoneNumber: 'tel',
  URL: 'url',
} as const;

export function TextFieldRow({
  state,
  onChangeText,
  placeholder,
  label,
  secure,
  keyboard = 'default',
  contentType,
  autoCapitalize = false,
  multiline,
  maxLength,
  submitLabel,
  onSubmit,
}: TextFieldRowProps) {
  const color = useToneColor();
  const accent = useAccent();
  return (
    <TextInput
      value={state}
      textStyle={{ color: color(undefined), fontSize: 16 }}
      placeholderTextColor={color('secondary')}
      cursorColor={accent}
      onChangeText={onChangeText}
      placeholder={label ? `${label}：${placeholder}` : placeholder}
      secureTextEntry={secure}
      keyboardType={keyboard}
      autoComplete={contentType ? autoCompleteMap[contentType] : undefined}
      autoCapitalize={autoCapitalize ? 'sentences' : 'none'}
      autoCorrect={autoCapitalize}
      multiline={multiline}
      maxLength={maxLength}
      returnKeyType={submitLabel}
      onSubmitEditing={onSubmit ? () => onSubmit() : undefined}
    />
  );
}

export function PickerRow<T extends string>({ label, icon, selection, options, onChange }: PickerRowProps<T>) {
  // The universal Picker draws a full Material text field, which crowds the label off the row.
  // A plain row with the current value matches the system settings app; the menu is anchored to
  // that value so it opens at the right edge, next to what it changes.
  const color = useToneColor();
  const accent = useAccent();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === selection)?.label ?? '';
  return (
    <Item
      onPress={() => setOpen(true)}
      leading={icon ? <RowIcon name={icon} /> : undefined}
      trailing={
        <DropdownMenu expanded={open} onDismissRequest={() => setOpen(false)}>
          <DropdownMenu.Trigger>
            <Row spacing={4} alignment="center">
              <Text textStyle={{ color: color('secondary') }}>{current}</Text>
              <Trailing name="chevron.up.chevron.down" />
            </Row>
          </DropdownMenu.Trigger>
          <DropdownMenu.Items>
            {open && options.map((o) => (
              <DropdownMenuItem
                key={o.value}
                onClick={() => {
                  setOpen(false);
                  onChange(o.value);
                }}>
                <DropdownMenuItem.Text>
                  <ComposeText color={o.value === selection ? accent : color(undefined)}>{o.label}</ComposeText>
                </DropdownMenuItem.Text>
                {o.value === selection ? (
                  <DropdownMenuItem.TrailingIcon>
                    <RowIcon name="checkmark" />
                  </DropdownMenuItem.TrailingIcon>
                ) : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenu.Items>
        </DropdownMenu>
      }>
      <Text>{label}</Text>
    </Item>
  );
}

/** Material 3 segmented buttons. */
export function SegmentedControl<T extends string>({ selection, options, onChange }: SegmentedControlProps<T>) {
  return (
    <AppHost matchContents={{ vertical: true }} style={{ width: '100%' }}>
      <SingleChoiceSegmentedButtonRow modifiers={[fillMaxWidth()]}>
        {options.map((o) => (
          <SegmentedButton key={o.value} selected={o.value === selection} onClick={() => onChange(o.value)}>
            <SegmentedButton.Label>
              <Text>{o.label}</Text>
            </SegmentedButton.Label>
          </SegmentedButton>
        ))}
      </SingleChoiceSegmentedButtonRow>
    </AppHost>
  );
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export function DateRow({ label, icon, value, min, max, onChange }: DateRowProps) {
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  const days: Date[] = [];
  for (let d = new Date(min.getFullYear(), min.getMonth(), min.getDate()); d <= max; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    days.push(d);
  }
  const today = key(taipeiDay());
  return (
    <PickerRow
      label={label}
      icon={icon}
      selection={key(value)}
      options={days.map((d) => ({
        label: `${d.getMonth() + 1}/${d.getDate()}（${WEEKDAYS[d.getDay()]}）${key(d) === today ? ' 今天' : ''}`,
        value: key(d),
      }))}
      onChange={(k) => onChange(days.find((d) => key(d) === k) ?? value)}
    />
  );
}

export function ScaleRow<T extends string>({ title, selection, options, onChange }: ScaleRowProps<T>) {
  return (
    <PickerRow
      label={title}
      selection={(selection ?? '') as T}
      options={[{ label: '請選擇', value: '' as T }, ...options]}
      onChange={(v) => v && onChange(v)}
    />
  );
}

export function ToggleRow({ label, value, onChange }: ToggleRowProps) {
  return (
    <Item trailing={<Switch value={value} onValueChange={onChange} />}>
      <Text>{label}</Text>
    </Item>
  );
}

export function TextRow({ title, meta, body, tone }: TextRowProps) {
  const color = useToneColor();
  return (
    <Column spacing={4}>
      {title ? <Text textStyle={{ fontWeight: '600', color: color(tone) }}>{title}</Text> : null}
      {meta ? <Text textStyle={{ fontSize: 13, color: color('secondary') }}>{meta}</Text> : null}
      {body ? <Text textStyle={{ color: color(title ? undefined : tone) }}>{body}</Text> : null}
    </Column>
  );
}

export function LoadingRow({ text = '載入中…' }: { text?: string }) {
  return (
    <Item leading={<ActivityIndicator />}>
      <Text>{text}</Text>
    </Item>
  );
}

export function WideRow({ children }: { children: ReactElement }) {
  return <RNHostView matchContents={{ vertical: true }}>{children}</RNHostView>;
}

export function CustomRow({ children }: { children: ReactElement }) {
  return <RNHostView matchContents>{children}</RNHostView>;
}

export function Status({ title, message, icon = 'exclamationmark.triangle', actionTitle, onAction }: StatusProps) {
  const dark = useColorScheme() === 'dark';
  const color = useToneColor();
  const { surface } = useMaterialColors();
  const source = ANDROID_ICONS[icon];
  return (
    <AppHost style={{ flex: 1, backgroundColor: surface }}>
      <Column spacing={12} alignment="center" style={{ padding: 32 }}>
        {source ? <Icon name={source} size={48} color={dark ? '#8E8E96' : '#76767E'} /> : null}
        <Text textStyle={{ fontSize: 20, fontWeight: '600', textAlign: 'center', color: color(undefined) }}>{title}</Text>
        {message ? <Text textStyle={{ textAlign: 'center', color: color('secondary') }}>{message}</Text> : null}
        {actionTitle && onAction ? <Button label={actionTitle} onPress={onAction} /> : null}
      </Column>
    </AppHost>
  );
}

export function Loading({ text }: { text?: string }) {
  const dark = useColorScheme() === 'dark';
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <ActivityIndicator size="large" />
      {text ? <RNText style={{ color: dark ? '#C4C7C5' : '#444746', fontSize: 15 }}>{text}</RNText> : null}
    </View>
  );
}

/** Header block: large title and subtitle. */
export function HeroRow({ subtitle }: HeroRowProps) {
  // On Android these screens are pages whose app bar already carries the title and icon's meaning,
  // so only the explanation stays, as the page's intro.
  const colors = useMaterialColors();
  if (!subtitle) return null;
  return (
    <ComposeColumn modifiers={[padding(16, 0, 16, 0)]}>
      <ComposeText color={colors.onSurfaceVariant} style={{ typography: 'bodyLarge' }}>
        {subtitle}
      </ComposeText>
    </ComposeColumn>
  );
}

/** Main action button, full width under the form. */
export function PrimaryButtonRow({ title, onPress, disabled, loading }: PrimaryButtonRowProps) {
  return (
    <ComposeButton onClick={onPress} enabled={!(disabled || loading)} modifiers={[fillMaxWidth()]}>
      <ComposeText style={{ typography: 'labelLarge' }}>{loading ? `${title}…` : title}</ComposeText>
    </ComposeButton>
  );
}

export function ProfileRow({ name, subtitle, photo }: ProfileRowProps) {
  const accent = useAccent();
  return (
    <Item
      leading={
        photo ? (
          <RNHostView matchContents>
            <RNImage source={{ uri: photo }} style={{ width: 56, height: 56, borderRadius: 28 }} />
          </RNHostView>
        ) : ANDROID_ICONS['person.crop.circle.fill'] ? (
          <Icon name={ANDROID_ICONS['person.crop.circle.fill']} size={56} color={accent} />
        ) : undefined
      }
      supportingText={subtitle}>
      <Text textStyle={{ fontSize: 22, fontWeight: '600' }}>{name}</Text>
    </Item>
  );
}

/** Row with a selection mark. */
export function SelectRow({ title, subtitle, selected, onPress, nested }: SelectRowProps) {
  const accent = useAccent();
  return (
    <Item
      onPress={onPress}
      supportingText={subtitle}
      trailing={<Text textStyle={{ color: accent, fontWeight: '700' }}>{selected === 'mixed' ? '－' : selected ? '✓' : ''}</Text>}>
      <Text>{nested ? `　${title}` : title}</Text>
    </Item>
  );
}

/** Key figures side by side. */
export function StatsRow({ stats }: StatsRowProps) {
  const color = useToneColor();
  return (
    <Row style={{ paddingVertical: 16 }}>
      {stats.map((s) => (
        <Column key={s.label} spacing={2} alignment="center" style={{ width: `${100 / stats.length}%` }}>
          <Text textStyle={{ fontSize: 22, fontWeight: '700', color: color(s.tone) }}>{s.value}</Text>
          <Text textStyle={{ fontSize: 13, color: color('secondary') }}>{s.label}</Text>
        </Column>
      ))}
    </Row>
  );
}

/** A class in a day's list. */
export function ClassRow({ course, detail, color: courseColor, status, live, dimmed, onPress }: ClassRowProps) {
  const color = useToneColor();
  return (
    <Item
      onPress={onPress}
      leading={<Column style={{ width: 4, height: 40, borderRadius: 2, backgroundColor: courseColor, opacity: dimmed ? 0.4 : 1 }} />}
      supportingText={detail}
      trailing={
        status ? (
          <Text textStyle={{ color: live ? courseColor : color('secondary'), fontWeight: live ? '600' : '400' }}>{status}</Text>
        ) : undefined
      }>
      <Text textStyle={{ fontWeight: '600', color: color(dimmed ? 'secondary' : undefined) }}>{course}</Text>
    </Item>
  );
}

/** Charts are iOS-only (Swift Charts); other platforms skip them. */
export function ChartRow(_props: ChartRowProps) {
  return null;
}

for (const row of [ValueRow, NavRow, ActionRow, PickerRow, DateRow, ScaleRow, ToggleRow, LoadingRow, ProfileRow, SelectRow, ClassRow]) LIST_ROWS.add(row);
for (const row of [HeroRow, PrimaryButtonRow]) BARE_ROWS.add(row);
