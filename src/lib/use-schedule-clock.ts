import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

/** Keep the visible schedule current, including after sleep or returning from another tab. */
export function useScheduleClock(enabled: boolean) {
  // Include the date so waking up exactly a day later still advances the schedule.
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60_000));
  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function tick() {
      const now = Date.now();
      setMinute(Math.floor(now / 60_000));
      timer = setTimeout(tick, 60_000 - (now % 60_000));
    }
    if (AppState.currentState !== 'background') tick();
    const sub = AppState.addEventListener('change', (state) => {
      clearTimeout(timer);
      if (state === 'active') tick();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [enabled]));
  return (minute + 8 * 60) % (24 * 60);
}
