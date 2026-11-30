import { assessFeasibility, deriveSegments, hoursLookup, planMonth, type PlanInput } from './shift.plan';
import { addDays } from './shift.dates';

const twoSegments = () => ({ openMin: 600, closeMin: 1260, closed: false });
const oneSegment = () => ({ openMin: 600, closeMin: 960, closed: false });

const monthDates = (start: string, days = 31): string[] =>
  Array.from({ length: days }, (_, index) => addDays(start, index));

function input(people: string[], overrides: Partial<PlanInput> = {}): PlanInput {
  return {
    dates: monthDates('2026-12-01'),
    hours: twoSegments,
    people,
    quotas: new Map(people.map((userId) => [userId, { restDaysPerWeek: 1, maxConsecutiveDays: 6 }])),
    fixed: [],
    recent: [],
    ...overrides
  };
}

/** 连续上班的最长天数。 */
function longestRun(dates: string[]): number {
  const sorted = [...dates].sort();
  let best = 0;
  let run = 0;
  for (let index = 0; index < sorted.length; index += 1) {
    run = index > 0 && addDays(sorted[index - 1], 1) === sorted[index] ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

describe('预排算法', () => {
  it('段推算：10:00–21:00 拆早晚两段，各 8 小时', () => {
    expect(deriveSegments(600, 1260)).toEqual([
      { startMin: 600, endMin: 1080 },
      { startMin: 780, endMin: 1260 }
    ]);
  });

  it('段推算：不足 8 小时只排一段', () => {
    expect(deriveSegments(600, 960)).toEqual([{ startMin: 600, endMin: 960 }]);
  });

  it('段推算：超过 16 小时不硬凑，抛错交给上层转 400', () => {
    expect(() => deriveSegments(600, 1620)).toThrow('16 小时');
  });

  it('闭店日不排：周三闭店就少一天', () => {
    const dates = ['2026-12-01', '2026-12-02', '2026-12-03'];
    const out = planMonth(
      input(['u1', 'u2', 'u3'], {
        dates,
        hours: (date) => (date === '2026-12-02' ? { openMin: 0, closeMin: 0, closed: true } : twoSegments())
      })
    );
    expect(out.assignments.some((row) => row.date === '2026-12-02')).toBe(false);
    expect(out.assignments.length).toBe(4);
  });

  it('3 人店：每个营业日早晚各 1 人，同一个人一天只排一段，排完没有缺口', () => {
    const plan = input(['u1', 'u2', 'u3']);
    const out = planMonth(plan);
    expect(out.gaps).toEqual([]);
    expect(out.assignments.length).toBe(plan.dates.length * 2);
    for (const date of plan.dates) {
      const users = out.assignments.filter((row) => row.date === date).map((row) => row.userId);
      expect(users.length).toBe(2);
      expect(new Set(users).size).toBe(2);
    }
  });

  it('定稿优先：定稿那格不被覆盖，当天也不会再派同一个人', () => {
    const plan = input(['u1', 'u2'], {
      fixed: [{ userId: 'u1', date: '2026-12-01', startMin: 600, endMin: 1080 }]
    });
    const out = planMonth(plan);
    expect(out.assignments.some((row) => row.userId === 'u1' && row.date === '2026-12-01')).toBe(false);
    expect(out.assignments.filter((row) => row.date === '2026-12-01').length).toBe(1);
    // 当天另一段没人（u1 已被定稿占住，u2 只能顶一段）
    expect(out.gaps.map((row) => row.date)).toContain('2026-12-01');
  });

  it('连续上班不超过配置的上限（能排开时严格守）', () => {
    const out = planMonth(
      input(['u1', 'u2'], {
        hours: oneSegment,
        quotas: new Map([
          ['u1', { restDaysPerWeek: 1, maxConsecutiveDays: 3 }],
          ['u2', { restDaysPerWeek: 1, maxConsecutiveDays: 3 }]
        ])
      })
    );
    expect(out.gaps).toEqual([]);
    for (const userId of ['u1', 'u2']) {
      const dates = out.assignments.filter((row) => row.userId === userId).map((row) => row.date);
      expect(longestRun(dates)).toBeLessThanOrEqual(3);
    }
  });

  it('2 人店：覆盖优先于休息，排得满但会明确提示无人休息', () => {
    const plan = input(['u1', 'u2']);
    const out = planMonth(plan);
    expect(out.gaps).toEqual([]);
    expect(out.assignments.length).toBe(plan.dates.length * 2);
    expect(out.warnings.join('')).toMatch(/没人能休息|排满了/);
  });

  it('定稿占住上午后只补下午，不会同一天派出三个人', () => {
    const out = planMonth(
      input(['u1', 'u2', 'u3'], {
        dates: ['2026-12-07'],
        fixed: [{ userId: 'u1', date: '2026-12-07', startMin: 600, endMin: 1080 }]
      })
    );
    expect(out.assignments).toEqual([{ userId: 'u2', date: '2026-12-07', startMin: 780, endMin: 1260 }]);
    expect(out.gaps).toEqual([]);
  });

  it('两段都被定稿占住时，一个人都不再派', () => {
    const out = planMonth(
      input(['u1', 'u2', 'u3'], {
        dates: ['2026-12-07'],
        fixed: [
          { userId: 'u1', date: '2026-12-07', startMin: 600, endMin: 1080 },
          { userId: 'u2', date: '2026-12-07', startMin: 780, endMin: 1260 }
        ]
      })
    );
    expect(out.assignments).toEqual([]);
    expect(out.gaps).toEqual([]);
  });

  it('1 人店：一天两段只派得出一段，缺口逐日列出，绝不让一人一天两段', () => {
    const plan = input(['u1']);
    const out = planMonth(plan);
    expect(out.assignments.length).toBe(plan.dates.length);
    expect(out.gaps.length).toBe(plan.dates.length);
    for (const date of plan.dates) {
      expect(out.assignments.filter((row) => row.date === date).length).toBe(1);
    }
    expect(out.gaps[0].reason).toContain('1 人');
  });

  it('无人可排时不崩，缺口原因说人话', () => {
    const out = planMonth(input([]));
    expect(out.assignments).toEqual([]);
    expect(out.gaps[0].reason).toContain('还没有可排班的合作者');
  });

  it('供需评估：3 人够用、2 人排得满但无法轮休、1 人覆盖不满', () => {
    const rest = () => 1;
    const three = assessFeasibility({ people: ['a', 'b', 'c'], restDays: rest, daysPerWeek: 7, segmentsPerDay: 2 });
    expect(three.surplus).toBe(4);
    expect(three.restConflicts).toEqual([]);

    const two = assessFeasibility({ people: ['a', 'b'], restDays: rest, daysPerWeek: 7, segmentsPerDay: 2 });
    expect(two.surplus).toBe(-2);
    expect(two.restConflicts[0]).toContain('无法轮休');

    const one = assessFeasibility({ people: ['a'], restDays: rest, daysPerWeek: 7, segmentsPerDay: 2 });
    expect(one.surplus).toBe(-8);
    expect(one.restConflicts[0]).toContain('覆盖不满');
  });

  it('营业时间查表：没配的周几按闭店处理，不瞎猜', () => {
    const lookup = hoursLookup([{ weekday: 2, openMin: 600, closeMin: 1260, closed: false }]);
    expect(lookup('2026-12-01')).toEqual({ openMin: 600, closeMin: 1260, closed: false }); // 周二
    expect(lookup('2026-12-02')).toEqual({ openMin: 0, closeMin: 0, closed: true }); // 周三没配
  });
});