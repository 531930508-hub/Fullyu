/**
 * 班表的日期工具：只有纯字符串运算，不碰时钟、不碰时区。
 *
 * 单独成一个文件，是为了让排班算法（shift.plan.ts）能在没有任何框架依赖的情况下被测试，
 * 同时又不和 shift.service.ts 里的同名逻辑各写一份——两边漂了就会出现「界面按周一算、
 * 服务端按周日算」这种最难查的错。
 */

const pad = (value: number): string => String(value).padStart(2, '0');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDateText(value: string): boolean {
  return DATE_RE.test(value);
}

/** 日期字符串按 UTC 运算：班表的日期是「哪一天」，不涉及时刻，不受服务器时区影响。 */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map((part) => Number(part));
  const next = new Date(Date.UTC(y, m - 1, d) + days * 86_400_000);
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

/** 周一为一周的第一天：门店按周排班，周日单独一天不算「下周」。 */
export function weekStartOf(date: string): string {
  const [y, m, d] = date.split('-').map((part) => Number(part));
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = 周日
  return addDays(date, -((dow + 6) % 7));
}

/** 含首尾的天数。 */
export function dayCount(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map((part) => Number(part));
  const [ty, tm, td] = to.split('-').map((part) => Number(part));
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000) + 1;
}

/** 'YYYY-MM-DD' → 1(周一) … 7(周日)。营业时间表与休息规则都用这个口径。 */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map((part) => Number(part));
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = 周日
  return dow === 0 ? 7 : dow;
}

/** 'YYYY-MM' 的最后一天。 */
export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map((part) => Number(part));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${pad(m)}-${pad(last)}`;
}