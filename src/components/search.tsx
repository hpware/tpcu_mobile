import { Stack } from 'expo-router';
import { useState } from 'react';

/** A header search bar plus a case-insensitive matcher for the screen's rows. */
export function useSearch(placeholder: string) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  return {
    query: query.trim(),
    active: q !== '',
    matches: (...fields: (string | undefined)[]) => !q || fields.some((f) => f?.toLowerCase().includes(q)),
    bar: (
      <Stack.SearchBar placeholder={placeholder} onChangeText={(e) => setQuery(e.nativeEvent.text)} onCancelButtonPress={() => setQuery('')} />
    ),
  };
}
