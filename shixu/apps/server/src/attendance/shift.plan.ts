/**
 * 排班预排算法：给定营业时间、人员、休息配额与已定稿的格子，排出整月班次。
 *
 * 三条约束按这个顺序让位，全部显式反映在输出里，绝不静默补齐：
 *   1. 每个营业日早段/晚段各 1 人（最高：门店不能因为排不开就关门）
 *   2. 已定稿格子不动（不进候选、不被覆盖）
 *   3. 每人每周休息天数、连续上班上限（与 1 冲突时让位，但要在 warnings 里说出来）
 *
 * 这里不碰数据库、不读时钟：today 与日期都由调用方传进来，同样的输入必然得到同样的输出。
 * 结果本来就允许手改，所以用贪心而不是求解器；贪心排不出的地方直接报缺口。
 */
import { addDays, weekStartOf, weekdayOf } from './shift.dates';

export type Segment = { startMin: number; endMin: number };

export type Hours = { openMin: number; closeMin: number; closed: boolean };

export type Quota = { restDaysPerWeek: number; maxConsecutiveDays: number };

export type FixedShift = { userId: string; date: string; startMin: number; endMin: number };

export type PlanInput = {
  /** 已过滤：落在本月、>= 今天、未闭店，升序。实际要排的日期就是它。 */
  dates: string[];
  hours: (date: string) => Hours;
  /** 该店在岗员工 */
  people: string[];
  /** 缺省的按「每周休 1 天、连续不超过 6 天」处理 */
  quotas: Map<string, Quota>;
  /** 该月人工定稿的行：(人, 日) 视为已占用，且不参与分配 */
  fixed: FixedShift[];
  /** 月初之前最近 14 天内的班次，只用于跨月数「连续上了几天」 */
  recent: Array<{ userId: string; date: string }>;
};

export type Assignment = { userId: string; date: string; startMin: number; endMin: number };
export type Gap = { date: string; startMin: number; endMin: number; reason: string };
export type RestStat = { userId: string; weekStart: string; restDays: number; target: number };

export type PlanOutput = {
  assignments: Assignment[];
  gaps: Gap[];
  rests: RestStat[];
  /** 给店长看的原话提示，按出现顺序去重 */
  warnings: string[];
};

/** 一段班至少 8 小时；营业时长超过 16 小时不硬凑，让人先改营业时间。 */
export const MIN_SEGMENT_MINUTES = 480;
export const MAX_SPAN_MINUTES = 960;
/** 晚班的判定线：这一段跨过 21:00 就算晚班。 */
export const NIGHT_FROM_MIN = 1260;
/** 连续上班的回溯上限：规则最大给到 14 天，再往前的历史不影响结论。 */
const CONSECUTIVE_LOOKBACK_DAYS = 14;

export const DEFAULT_QUOTA: Quota = { restDaysPerWeek: 1, maxConsecutiveDays: 6 };

/** 分钟的「09:30」；1440 视作次日 00:00，班表按「到 24:00 结束」展示。日志与界面共用一套写法。 */
export function minuteText(minutes: number): string {
  const value = Math.max(0, Math.min(1440, Math.round(minutes)));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(value / 60))}:${pad(value % 60)}`;
}

/**
 * 营业时长 → 班段。
 *
 * ≤8h 只有一段（全天一个人在，中间由他自己歇）；
 * 8–16h 拆早晚两段，各 8 小时，中间留出重叠区做交接；
 * >16h 说明这家店其实是两班倒三班倒，本系统按「一天一段」的表结构不支持，直接拒绝。
 */
export function deriveSegments(openMin: number, closeMin: number): Segment[] {
  const span = closeMin - openMin;
  if (span <= 0) throw new Error('结束时间要晚于开始时间（跨零点请拆成两天）');
  if (span > MAX_SPAN_MINUTES) {
    throw new Error('营业时间超过 16 小时，请拆成两段营业时间，或调整为 16 小时以内');
  }
  if (span <= MIN_SEGMENT_MINUTES) return [{ startMin: openMin, endMin: closeMin }];
  return [
    { startMin: openMin, endMin: openMin + MIN_SEGMENT_MINUTES },
    { startMin: closeMin - MIN_SEGMENT_MINUTES, endMin: closeMin }
  ];
}

const quotaOf = (input: PlanInput, userId: string): Quota => input.quotas.get(userId) ?? DEFAULT_QUOTA;

const isNight = (segment: Segment): boolean => segment.endMin > NIGHT_FROM_MIN;

/**
 * 供需算术：规则设置页顶部那句话的实算版。
 *
 * 「需要」按每周全部营业日算，「可排」按每人每周能上的天数算。两者相减就是余量；
 * 余量为负说明人手不足，为负但覆盖得满说明「排得满但休不到」，这两种要在界面上分开说。
 */
export function assessFeasibility(input: {
  people: string[];
  restDays: (userId: string) => number;
  daysPerWeek: number;
  segmentsPerDay: number;
}): { need: number; capacity: number; surplus: number; restConflicts: string[] } {
  const need = input.daysPerWeek * input.segmentsPerDay;
  const workingDays = (userId: string) => Math.max(0, input.daysPerWeek - input.restDays(userId));
  const capacity = input.people.reduce((sum, userId) => sum + workingDays(userId), 0);
  const surplus = capacity - need;

  const restConflicts: string[] = [];
  if (surplus < 0) {
    const coveringOnly = input.people.reduce((sum, userId) => sum + input.daysPerWeek, 0);
    if (coveringOnly >= need) {
      // 每个人全周不休息才勉强够：覆盖排得满，代价是没人能轮休
      restConflicts.push(
        `每周需 ${need} 段、排得满要 ${coveringOnly} 段，${input.people.length} 人全部上满才够——无法轮休，建议增员`
      );
    } else {
      restConflicts.push(
        `每周需 ${need} 段，${input.people.length} 人即使全周不休息也只有 ${coveringOnly} 段——覆盖不满，会出现缺口`
      );
    }
  } else if (surplus >= input.people.length * 3) {
    restConflicts.push(`每周可排 ${capacity} 段、只需 ${need} 段，富余较多——每人休息天数会明显多于配置`);
  }
  return { need, capacity, surplus, restConflicts };
}

/**
 * 整月贪心排班。
 *
 * 逐日、逐段（早→晚）挑人，挑的顺序是：
 *   本周还剩多少可上班名额多的优先（先把容易休过头的人排上，避免周五发现没人可排）
 *   → 昨晚刚上过晚班的人排后面（不让同一个人连着熬）
 *   → 员工 id 升序（保证同样输入同样输出，便于对账）
 */
export function planMonth(input: PlanInput): PlanOutput {
  const assignments: Assignment[] = [];
  const gaps: Gap[] = [];
  const warnings: string[] = [];

  /** 已占用的 (人, 日)：人工定稿 + 本次已分配的 */
  const busy = new Set<string>();
  /** 记录每人每天是否上班，用于数连续天数与周休息 */
  const workedOn = new Map<string, Set<string>>();
  const nightOn = new Set<string>();

  const markWorked = (userId: string, date: string, night: boolean) => {
    const set = workedOn.get(userId) ?? new Set<string>();
    set.add(date);
    workedOn.set(userId, set);
    if (night) nightOn.add(`${userId}|${date}`);
  };

  for (const row of input.recent) {
    const set = workedOn.get(row.userId) ?? new Set<string>();
    set.add(row.date);
    workedOn.set(row.userId, set);
  }
  for (const row of input.fixed) {
    busy.add(`${row.userId}|${row.date}`);
    markWorked(row.userId, row.date, row.endMin > NIGHT_FROM_MIN);
  }

  const weeks = new Map<string, string[]>();
  for (const date of input.dates) {
    const key = weekStartOf(date);
    const list = weeks.get(key);
    if (list) list.push(date);
    else weeks.set(key, [date]);
  }

  /** 该周每人还能上几天：可排天数 - 应休天数，再扣掉已定稿占用的 */
  const remaining = new Map<string, number>();
  for (const [weekStart, days] of weeks) {
    for (const userId of input.people) {
      remaining.set(
        `${weekStart}|${userId}`,
        Math.max(0, days.length - quotaOf(input, userId).restDaysPerWeek)
      );
    }
  }
  for (const row of input.fixed) {
    const key = `${weekStartOf(row.date)}|${row.userId}`;
    if (remaining.has(key)) remaining.set(key, Math.max(0, remaining.get(key)! - 1));
  }

  /** 到 date 的前一天为止，这个人已经连着上了几天。 */
  const consecutiveBefore = (userId: string, date: string): number => {
    const worked = workedOn.get(userId);
    if (!worked) return 0;
    let run = 0;
    let cursor = addDays(date, -1);
    for (let step = 0; step < CONSECUTIVE_LOOKBACK_DAYS; step += 1) {
      if (!worked.has(cursor)) break;
      run += 1;
      cursor = addDays(cursor, -1);
    }
    return run;
  };

  const lastNightBefore = (userId: string, date: string): boolean =>
    nightOn.has(`${userId}|${addDays(date, -1)}`);

  const workedInWeek = (userId: string, weekStart: string): number => {
    const days = weeks.get(weekStart) ?? [];
    const worked = workedOn.get(userId);
    return days.filter((date) => worked?.has(date)).length;
  };

  /** 同一天已经在排的人直接排除；两轮排班都要守。 */
  const assignable = (userId: string, date: string): boolean => !busy.has(`${userId}|${date}`);

  const take = (userId: string, date: string, segment: Segment) => {
    assignments.push({ userId, date, startMin: segment.startMin, endMin: segment.endMin });
    busy.add(`${userId}|${date}`);
    const key = `${weekStartOf(date)}|${userId}`;
    if (remaining.has(key)) remaining.set(key, Math.max(0, remaining.get(key)! - 1));
    markWorked(userId, date, isNight(segment));
  };

  /**
   * 第一轮：严格按休息配额与连续上限排。
   * 排序意图：本周还能上很多天的人先上（避免拖到周日发现没人），昨晚刚上晚班的靠后。
   */
  const strictCandidates = (date: string, weekStart: string): string[] =>
    input.people
      .filter((userId) => assignable(userId, date))
      .filter((userId) => (remaining.get(`${weekStart}|${userId}`) ?? 0) > 0)
      .filter((userId) => consecutiveBefore(userId, date) < quotaOf(input, userId).maxConsecutiveDays)
      .sort((a, b) => {
        const left = remaining.get(`${weekStart}|${a}`) ?? 0;
        const right = remaining.get(`${weekStart}|${b}`) ?? 0;
        if (left !== right) return right - left;
        const nightLeft = lastNightBefore(a, date) ? 1 : 0;
        const nightRight = lastNightBefore(b, date) ? 1 : 0;
        if (nightLeft !== nightRight) return nightLeft - nightRight;
        return a < b ? -1 : a > b ? 1 : 0;
      });

  /**
   * 第二轮：只为填掉第一轮留下的缺口。
   * 覆盖优先于休息与连续上限——店不能因为「没人愿意连上七天」就关门，
   * 但代价必须写进 warnings，让店长自己决定是增员还是认了。
   */
  const relaxedCandidates = (date: string, weekStart: string): string[] =>
    input.people
      .filter((userId) => assignable(userId, date))
      .sort((a, b) => {
        const left = workedInWeek(a, weekStart);
        const right = workedInWeek(b, weekStart);
        if (left !== right) return left - right;
        const runLeft = consecutiveBefore(a, date);
        const runRight = consecutiveBefore(b, date);
        if (runLeft !== runRight) return runLeft - runRight;
        const nightLeft = lastNightBefore(a, date) ? 1 : 0;
        const nightRight = lastNightBefore(b, date) ? 1 : 0;
        if (nightLeft !== nightRight) return nightLeft - nightRight;
        return a < b ? -1 : a > b ? 1 : 0;
      });

  // 定稿那一班顶掉「它开始的那一段」：否则定稿了上午，重排还会派人去上午，一天冒出三个人。
  // 只按开始时间认段（容差 60 分钟）而不是按重叠——早晚两段本来就重叠 5 小时，
  // 按重叠判会把另一段也算成已覆盖，反而一个人都不派。开始时间对不上任何段的定稿视为额外人力，不占段。
  const fixedStarts = new Map<string, number[]>();
  for (const row of input.fixed) {
    const list = fixedStarts.get(row.date) ?? [];
    list.push(row.startMin);
    fixedStarts.set(row.date, list);
  }
  const coveredByFixed = (date: string, segment: Segment): boolean =>
    (fixedStarts.get(date) ?? []).some((start) => Math.abs(start - segment.startMin) <= 60);

  const pending: Array<{ date: string; segment: Segment }> = [];
  for (const date of input.dates) {
    const hours = input.hours(date);
    if (hours.closed) continue;
    const weekStart = weekStartOf(date);
    for (const segment of deriveSegments(hours.openMin, hours.closeMin)) {
      if (coveredByFixed(date, segment)) continue;
      const pick = strictCandidates(date, weekStart)[0];
      if (pick) take(pick, date, segment);
      else pending.push({ date, segment });
    }
  }

  for (const { date, segment } of pending) {
    const weekStart = weekStartOf(date);
    const pick = relaxedCandidates(date, weekStart)[0];
    if (pick) {
      take(pick, date, segment);
      continue;
    }
    gaps.push({
      date,
      startMin: segment.startMin,
      endMin: segment.endMin,
      reason:
        input.people.length === 0
          ? '这家店还没有可排班的合作者'
          : input.people.length === 1
            ? '店里只有 1 人，一天两段无法都由同一人承担'
            : '当天已经人人有班，仍缺这一段'
    });
  }

  const rests: RestStat[] = [];
  for (const [weekStart, days] of weeks) {
    // 只对完整的一周评休息：月初/月末截断的半周里「没休够」是假警报——
    // 那几天本来就是本周剩下的日子，会在上一次/下一次预排里被安排休息。
    if (days.length < 7) continue;
    for (const userId of input.people) {
      const worked = workedInWeek(userId, weekStart);
      rests.push({
        userId,
        weekStart,
        restDays: days.length - worked,
        target: quotaOf(input, userId).restDaysPerWeek
      });
    }
  }

  // 提示按「周」归并成两三句：一周一条会把界面刷成流水账，店长要的是「哪几周紧」。
  const zeroRestWeeks: string[] = [];
  const shortRestWeeks: string[] = [];
  const looseWeeks: string[] = [];
  for (const [weekStart, days] of weeks) {
    if (!days.length) continue;
    const stats = rests.filter((row) => row.weekStart === weekStart);
    // 半周没有 rest 记录：空数组的 every() 恒为 true，不挡住就会误报「人手富余」
    if (!stats.length) continue;
    if (stats.some((row) => row.restDays === 0)) zeroRestWeeks.push(weekStart);
    else if (stats.some((row) => row.restDays < row.target)) shortRestWeeks.push(weekStart);
    else if (stats.every((row) => row.restDays > row.target + 1)) looseWeeks.push(weekStart);
  }
  if (zeroRestWeeks.length) {
    warnings.push(
      `${zeroRestWeeks.length} 个周排满了、有人一天没休（从 ${zeroRestWeeks[0]} 起）：覆盖优先于休息，建议增员`
    );
  } else if (shortRestWeeks.length) {
    warnings.push(
      `${shortRestWeeks.length} 个周有人没休够配置的天数（从 ${shortRestWeeks[0]} 起），需要的话可以手工调开`
    );
  }
  if (looseWeeks.length) {
    warnings.push(`人手富余：${looseWeeks.length} 个周多数人休息会多于配置的天数`);
  }

  return { assignments, gaps, rests, warnings: [...new Set(warnings)] };
}

/** 日期是否在 [from, to] 内（字符串比较即可，格式固定为 YYYY-MM-DD）。 */
export function withinRange(date: string, from: string, to: string): boolean {
  return date >= from && date <= to;
}

/** 某天的段是否已被某条班次覆盖：任意重叠即视为这一段有人。 */
export function segmentFilled(
  segment: Segment,
  shifts: Array<{ startMin: number; endMin: number }>
): boolean {
  return shifts.some((row) => row.startMin < segment.endMin && row.endMin > segment.startMin);
}

/** 营业时间行 → 按周几取用的查表函数；缺的周几按闭店处理，宁可少排也不瞎猜。 */
export function hoursLookup(
  rows: Array<{ weekday: number; openMin: number; closeMin: number; closed: boolean }>
): (date: string) => Hours {
  const byWeekday = new Map(rows.map((row) => [row.weekday, row]));
  return (date: string) => {
    const row = byWeekday.get(weekdayOf(date));
    if (!row) return { openMin: 0, closeMin: 0, closed: true };
    return { openMin: row.openMin, closeMin: row.closeMin, closed: row.closed };
  };
}

const HOURS_RE = /(\d{1,2}):(\d{2})\s*[–\-~—至]\s*(\d{1,2}):(\d{2})/;

/**
 * 「10:00–21:00」→ 600/1260。解析不出（「暂未营业」这类）返回 null，不猜。
 * 门店页的营业时间文案是人工写的，只当作兜底默认值。
 */
export function parseHoursText(text: string): { openMin: number; closeMin: number } | null {
  const match = HOURS_RE.exec(String(text || ''));
  if (!match) return null;
  const openMin = Number(match[1]) * 60 + Number(match[2]);
  const closeMin = Number(match[3]) * 60 + Number(match[4]);
  if (openMin < 0 || closeMin > 1440 || closeMin <= openMin) return null;
  return { openMin, closeMin };
}

/**
 * 补齐 7 行营业时间：存过的用存值，没配的周几沿用门店页文案解析出的时间，
 * 解析不出就留空（openMin = closeMin = 0）等店长填——凭空编一个营业时间比留空更危险。
 */
export function fillBusinessHours(
  saved: Array<{ weekday: number; openMin: number; closeMin: number; closed: boolean }>,
  hoursText: string
): Array<{ weekday: number; openMin: number; closeMin: number; closed: boolean }> {
  const parsed = parseHoursText(hoursText);
  return Array.from({ length: 7 }, (_, index) => {
    const weekday = index + 1;
    const row = saved.find((item) => item.weekday === weekday);
    if (row) {
      return { weekday, openMin: row.openMin, closeMin: row.closeMin, closed: row.closed };
    }
    return { weekday, openMin: parsed?.openMin ?? 0, closeMin: parsed?.closeMin ?? 0, closed: false };
  });
}