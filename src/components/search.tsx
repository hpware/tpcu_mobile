import { Stack } from 'expo-router';
import { startTransition, useCallback, useState, type ComponentProps } from 'react';
import { useColorScheme } from 'react-native';

type OnChange = NonNullable<ComponentProps<typeof Stack.SearchBar>['onChangeText']>;

/** A header search bar plus a case-insensitive matcher for the screen's rows. */
export function useSearch(placeholder: string) {
  const [query, setQuery] = useState('');
  // Stable handlers: new ones would update the header's options on every keystroke.
  const onChangeText = useCallback<OnChange>((e) => {
    const text = e.nativeEvent.text;
    // Let further keystrokes interrupt rendering a long list of matches.
    startTransition(() => setQuery(text));
  }, []);
  const clear = useCallback(() => setQuery(''), []);
  const q = query.trim().toLowerCase();
  // Android's search bar takes the system theme's colors, not the in-app 外觀 choice (iOS ignores these).
  const dark = useColorScheme() === 'dark';
  const ink = dark ? '#E3E3E3' : '#1F1F1F';
  return {
    query: query.trim(),
    active: q !== '',
    matches: (...fields: (string | undefined)[]) => !q || fields.some((f) => f?.toLowerCase().includes(q)),
    bar: (
      <Stack.SearchBar
        placeholder={placeholder}
        onChangeText={onChangeText}
        onCancelButtonPress={clear}
        onClose={clear}
        headerIconColor={ink}
        textColor={ink}
        hintTextColor={dark ? '#C4C7C5' : '#444746'}
      />
    ),
  };
}
