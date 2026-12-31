const DAY_MS = 86_400_000;
const SHANGHAI = 'Asia/Shanghai';

export type DateRange = {
  from: number;
  to: number;
  fromDate: string;
  toDate: string;
};

const pad2 = (value: number): string => String(value).padStart(2, '0');

/** 上海时区的 YYYY-MM-DD。营业日/财务区间都按它算，不用服务器本地日期。 */
export function toDateString(value: number | Date = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SHANGHAI,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date(value));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** 上海时区某天零点。北京时间无夏令时，可以直接用固定 +08:00 构造。 */
function shanghaiMidnight(date: string): number {
  return Date.parse(`${date}T00:00:00+08:00`);
}

export function parseDateOnly(value: unknown): { date: string; ms: number } {
  const raw = String(value ?? '').trim();
  const match = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (!match) throw new Error(`日期“${raw}”应为 YYYY-MM-DD`);
  const date = `${match[1]}-${pad2(Number(match[2]))}-${pad2(Number(match[3]))}`;
  const ms = shanghaiMidnight(date);
  if (!Number.isFinite(ms) || toDateString(ms) !== date) {
    throw new Error(`日期“${raw}”不存在`);
  }
  return { date, ms };
}

export function startOfToday(now = Date.now()): number {
  return shanghaiMidnight(toDateString(now));
}

/** range 取值 'today' | 'yesterday' | '7' | '30' | 'custom'（不是 '7d'）；custom 区间翻转时取 min/max。 */
export function resolveRange(input: { range?: string; from?: string; to?: string; now?: number } = {}): DateRange {
  const now = input.now ?? Date.now();
  const today = startOfToday(now);
  const kind = input.range || 'today';
  let from = today;
  let to = today + DAY_MS;
  if (kind === 'yesterday') {
    from = today - DAY_MS;
    to = today;
  }
  if (kind === '7') from = today - 6 * DAY_MS;
  if (kind === '30') from = today - 29 * DAY_MS;
  if (kind === 'custom') {
    try {
      const f = input.from ? parseDateOnly(input.from).ms : today;
      const t = input.to ? parseDateOnly(input.to).ms : f;
      from = Math.min(f, t);
      to = Math.max(f, t) + DAY_MS;
    } catch {
      from = today;
      to = today + DAY_MS;
    }
  }
  return { from, to, fromDate: toDateString(from), toDate: toDateString(to - 1) };
}

export function monthRange(now = Date.now()): DateRange {
  const today = toDateString(now);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const from = shanghaiMidnight(`${year}-${pad2(month)}-01`);
  const to = shanghaiMidnight(`${nextYear}-${pad2(nextMonth)}-01`);
  return { from, to, fromDate: toDateString(from), toDate: toDateString(to - 1) };
}

export function addDays(date: string, days: number): string {
  const { ms } = parseDateOnly(date);
  return toDateString(ms + days * DAY_MS);
}