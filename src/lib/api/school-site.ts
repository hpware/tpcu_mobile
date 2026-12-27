import { parse } from '../html';

/** The school's public website, fetched directly (no login, no sw/siw). */
export const SCHOOL_SITE = 'https://www.tpcu.edu.tw';
export const SCHOOL_NEWS_URL = `${SCHOOL_SITE}/p/422-1000-1000.php?Lang=zh-tw`;
const HOME_NEWS_LIMIT = 8; // Matches the home screen cap for older cached lists.
export const UPTIME_SITE = 'https://tpcu-uptime.yhw.tw';

// UI queries and direct outage checks can overlap. Stop joining a slow request after one second.
const UPTIME_BURST_MS = 1000;
let pendingUptime: { startedAt: number; promise: Promise<RawFeed> } | undefined;

async function fetchUptimeFeed(): Promise<RawFeed> {
  const res = await fetch(`${UPTIME_SITE}/feed/json`);
  if (!res.ok) throw new Error(`狀態頁回應 ${res.status}`);
  return res.json();
}

function getUptimeFeed() {
  const startedAt = performance.now();
  if (pendingUptime && startedAt - pendingUptime.startedAt < UPTIME_BURST_MS) return pendingUptime.promise;

  const promise = fetchUptimeFeed().finally(() => {
    if (pendingUptime?.promise === promise) pendingUptime = undefined;
  });
  pendingUptime = { startedAt, promise };
  return promise;
}

export type SchoolNews = {
  date: string;
  title: string;
  url: string;
  unit: string;
};

/** Sub-site host → office. Anything unknown just shows no unit. */
const UNITS: Record<string, string> = {
  aao: '教務處',
  sao: '學務處',
  gao: '總務處',
  cc: '圖資處',
  rdo: '研發處',
  ieec: '國際處',
  pc: '人事室',
  ac: '會計室',
  sec: '秘書室',
  lis: '圖書館',
  join: '招生',
  dcee: '推廣教育',
};

/** Home headlines only. 更多消息 opens the full list on the school website. */
export async function getSchoolNews(): Promise<SchoolNews[]> {
  const res = await fetch(SCHOOL_NEWS_URL);
  if (!res.ok) throw new Error(`學校網站回應 ${res.status}`);
  const root = parse(await res.text());
  const news: SchoolNews[] = [];
  for (const el of root.querySelectorAll('#pageptlist .mtitle')) {
    const a = el.querySelector('a');
    if (!a) continue;
    const url = a.getAttribute('href') ?? '';
    const host = url.match(/^https?:\/\/([^./]+)\./)?.[1] ?? '';
    news.push({
      date: el.querySelector('.mdate')?.text.trim() ?? '',
      title: (a.getAttribute('title') ?? a.text).replace(/\(另開新視窗\)$/, '').trim(),
      url: url.startsWith('http') ? url : `${SCHOOL_SITE}${url}`,
      unit: UNITS[host] ?? '',
    });
    if (news.length === HOME_NEWS_LIMIT) break;
  }
  return news;
}

// The compatibility feed preserves monitor IDs. Component IDs differ, and descriptions
// change from a host name to an error message as soon as a check fails.
const SW = 7;
const SIW_HOSTS = [4, 5, 1]; // siw, tnd, 71 in the app's failover order

const labels = {
  error: '連線異常',
  degraded: '憑證異常',
  unknown: '狀態未知',
  blocked: '公告封鎖',
  shutdown: '公告停機',
  maintenance: '維護中',
  success: '正常',
};
export type MonitorStatus = keyof typeof labels;

type Report = { title: string; status: string; updatedAt: string; monitors?: number[] };
type RawFeed = {
  updatedAt: string;
  monitors: { id: number; status: string }[];
  pageComponents: {
    name: string;
    description: string;
    monitorId: number | null;
    order: number;
    groupId: number | null;
    groupOrder: number;
  }[];
  pageComponentGroups?: { id: number; name: string }[];
  statusReports?: Report[];
};

type Component = { monitorId: number | null; name: string; description: string; status: MonitorStatus };
type Group = { name: string; order: number; components: Component[] };

export async function getUptime() {
  return parseUptime(await getUptimeFeed());
}

export function parseUptime(raw: RawFeed) {
  const reports = (raw.statusReports ?? []).filter((r) => r.status !== 'resolved');
  const statusOf = new Map(raw.monitors.map((m) => [m.id, m.status]));
  const groupName = new Map((raw.pageComponentGroups ?? []).map((g) => [g.id, g.name]));
  const groups = new Map<number, Group>();
  const counts = new Map<MonitorStatus, number>();

  function classify({ monitorId, name, description }: RawFeed['pageComponents'][number]): MonitorStatus {
    if (monitorId === null) return 'unknown';
    const state = statusOf.get(monitorId);
    if (state === 'success' || state === 'degraded' || state === 'maintenance') return state;
    if (state !== 'error') return 'unknown';
    // Pinned overrides repeat the reason in the title. Separate school notices
    // can mention this same monitor without overriding its measured state.
    const pinned = reports.some((r) => r.monitors?.includes(monitorId) && r.title === `${name} · ${description}`);
    if (!pinned) return 'error';
    return description.startsWith('公告封鎖 · ') ? 'blocked' : 'shutdown';
  }

  for (const c of [...raw.pageComponents].sort((a, b) => a.order - b.order)) {
    const id = c.groupId ?? 0;
    const group: Group = groups.get(id) ?? { name: groupName.get(id) ?? '其他', order: c.groupOrder, components: [] };
    const status = classify(c);
    counts.set(status, (counts.get(status) ?? 0) + 1);
    group.components.push({ monitorId: c.monitorId, name: c.name, description: c.description, status });
    groups.set(id, group);
  }

  const summary = (Object.keys(labels) as MonitorStatus[])
    .filter((s) => counts.has(s))
    .map((status) => ({ status, count: counts.get(status)! }));
  const issue = summary.find(({ status }) =>
    status === 'error' || status === 'degraded' || status === 'unknown' || status === 'maintenance',
  );
  const describe = ({ count, status }: (typeof summary)[number]) => `${count} 項${labels[status]}`;
  // If every service has a pinned announcement, there are no live checks to summarize.
  const detail = issue ? describe(issue)
    : counts.has('success') ? '監測正常'
    : summary.length ? summary.map(describe).join('、') : '尚無監測資料';
  return {
    updatedAt: raw.updatedAt,
    groups: [...groups.values()].sort((a, b) => a.order - b.order),
    reports,
    summary,
    detail,
  };
}

export type UptimeFeed = ReturnType<typeof parseUptime>;

export function statusLabel(status: MonitorStatus, description?: string) {
  if (status === 'degraded' && description === 'TLS 憑證已過期') return '憑證過期';
  return labels[status];
}

export function schoolSystemsStatus(feed: UptimeFeed) {
  const statuses = new Map(feed.groups.flatMap((g) => g.components.map((c) => [c.monitorId, c.status] as const)));
  // Only declare an outage if all three routes are known to be down.
  const routes = SIW_HOSTS.map((id) => statuses.get(id) ?? 'unknown');
  const siw = routes.includes('success') ? 'success'
    : routes.includes('degraded') ? 'degraded'
    : routes.includes('unknown') ? 'unknown'
    : routes.every((state) => state === routes[0]) ? routes[0] : 'error';
  return { sw: statuses.get(SW) ?? 'unknown', siw };
}

export function isDownStatus(status: MonitorStatus | undefined) {
  return status === 'error' || status === 'maintenance' || status === 'shutdown' || status === 'blocked';
}
