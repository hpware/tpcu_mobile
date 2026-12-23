import type { QueryClient } from '@tanstack/react-query';

import type { ScheduleEntry, SelectOption } from './parsers';
import { scheduleEntries } from './schedule';

export const scheduleSemestersKey = ['legacy', 'schedule-semesters'] as const;
export const scheduleKey = (yms: string | undefined) => ['legacy', 'schedule', yms] as const;

export function currentScheduleTerm(terms?: SelectOption[]) {
  return terms?.find((term) => term.selected) ?? terms?.[0];
}

/** Follow the portal's current semester without keeping a screen active or triggering fetches. */
export function watchCurrentSchedule(client: QueryClient, publish: (entries: ScheduleEntry[]) => void) {
  const currentYms = () => currentScheduleTerm(client.getQueryData<SelectOption[]>(scheduleSemestersKey))?.value;
  let yms = currentYms();

  function publishCached() {
    if (!yms) return;
    const data = client.getQueryData(scheduleKey(yms));
    if (data !== undefined) publish(scheduleEntries(data));
  }

  publishCached();
  return client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return;
    const [source, kind, term] = event.query.queryKey;
    if (source !== 'legacy') return;
    if (kind === 'schedule-semesters') {
      const next = currentYms();
      if (next === yms) return;
      yms = next;
      publishCached();
    } else if (kind === 'schedule' && yms && term === yms) {
      publish(scheduleEntries(event.query.state.data));
    }
  });
}
