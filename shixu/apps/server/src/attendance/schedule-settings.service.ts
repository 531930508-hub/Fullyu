/**
 * 排班规则：门店营业时间（7 行）+ 每人每周休息天数。
 *
 * 营业时间是排班的事实源，和 Store.hours 分工明确：
 * - Store.hours 是门店页/小程序上的展示文案，现有数据里有「暂未营业」「12 月底开业」这类
 *   非时间表述，交给门店编辑手工维护，本服务绝不回写；
 * - StoreBusinessHour 只服务排班。两者不一致时只提示，不自动改写。
 */
import { Injectable } from '@nestjs/common';
import type { StaffContext } from '../common/auth.types';
import { assertStoreAccess } from '../common/auth.types';
import { badRequest, notFound } from '../common/errors';
import { newId } from '../common/ids';
import { logAction } from '../common/logs';
import { PrismaService } from '../common/prisma.service';
import {
  DEFAULT_QUOTA,
  assessFeasibility,
  deriveSegments,
  fillBusinessHours,
  minuteText,
  parseHoursText,
  type Quota
} from './shift.plan';

export { parseHoursText } from './shift.plan';

export type BusinessHourRow = { weekday: number; openMin: number; closeMin: number; closed: boolean };
export type RestRuleRow = { userId: string; name: string; restDaysPerWeek: number; maxConsecutiveDays: number };
export type Feasibility = ReturnType<typeof assessFeasibility>;

export type ScheduleSettings = {
  storeId: string;
  storeName: string;
  /** 门店页正在展示的那句话，原样回显 */
  hoursDisplay: string;
  /** 展示文案能解析出时间、但和排班营业时间对不上 */
  hoursMismatch: boolean;
  businessHours: BusinessHourRow[];
  restRules: RestRuleRow[];
  feasibility: Feasibility;
};

const WEEKDAY_TEXT = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

@Injectable()
export class ScheduleSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** 供预排调用：营业时间 7 行 + 在岗员工 + 每人休息配额，一次取齐。 */
  async planConfig(storeId: string): Promise<{
    hoursRows: BusinessHourRow[];
    people: string[];
    quotas: Map<string, Quota>;
  }> {
    const [store, saved, people, rules] = await Promise.all([
      this.prisma.store.findUnique({ where: { id: storeId } }),
      this.prisma.storeBusinessHour.findMany({ where: { storeId } }),
      this.prisma.user.findMany({
        where: { active: true, userStores: { some: { storeId } } },
        orderBy: { name: 'asc' }
      }),
      this.prisma.staffRestRule.findMany({ where: { storeId } })
    ]);
    const rows = fillBusinessHours(saved, store?.hours ?? '');
    const quotas = new Map<string, Quota>();
    for (const person of people) {
      const rule = rules.find((row) => row.userId === person.id);
      quotas.set(
        person.id,
        rule
          ? { restDaysPerWeek: rule.restDaysPerWeek, maxConsecutiveDays: rule.maxConsecutiveDays }
          : { ...DEFAULT_QUOTA }
      );
    }
    return { hoursRows: rows, people: people.map((person) => person.id), quotas };
  }

  async read(staff: StaffContext, storeId?: string): Promise<ScheduleSettings> {
    const store = await this.resolveStore(staff, storeId);
    const [saved, people, rules] = await Promise.all([
      this.prisma.storeBusinessHour.findMany({ where: { storeId: store.id }, orderBy: { weekday: 'asc' } }),
      this.prisma.user.findMany({
        where: { active: true, userStores: { some: { storeId: store.id } } },
        orderBy: { name: 'asc' }
      }),
      this.prisma.staffRestRule.findMany({ where: { storeId: store.id } })
    ]);

    const businessHours = fillBusinessHours(saved, store.hours);
    const restRules: RestRuleRow[] = people.map((person) => {
      const rule = rules.find((row) => row.userId === person.id);
      return {
        userId: person.id,
        name: person.name,
        restDaysPerWeek: rule?.restDaysPerWeek ?? DEFAULT_QUOTA.restDaysPerWeek,
        maxConsecutiveDays: rule?.maxConsecutiveDays ?? DEFAULT_QUOTA.maxConsecutiveDays
      };
    });

    return {
      storeId: store.id,
      storeName: store.name,
      hoursDisplay: store.hours,
      hoursMismatch: this.detectMismatch(businessHours, saved.length > 0, store.hours),
      businessHours,
      restRules,
      feasibility: this.feasibilityOf(businessHours, restRules)
    };
  }

  async saveHours(staff: StaffContext, input: { storeId: string; hours: BusinessHourRow[] }) {
    const store = await this.resolveStore(staff, input.storeId);
    const hours = this.normalizeHours(input.hours);
    const before = fillBusinessHours(
      await this.prisma.storeBusinessHour.findMany({ where: { storeId: store.id } }),
      store.hours
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.storeBusinessHour.deleteMany({ where: { storeId: store.id } });
      await tx.storeBusinessHour.createMany({
        data: hours.map((row) => ({
          id: newId('SBH'),
          storeId: store.id,
          weekday: row.weekday,
          openMin: row.openMin,
          closeMin: row.closeMin,
          closed: row.closed
        }))
      });
      await logAction(tx, {
        actorId: staff.id,
        actorName: staff.name,
        action: '修改营业时间',
        detail: `${store.name}｜${this.hoursSummary(before)} → ${this.hoursSummary(hours)}`,
        type: 'attendance',
        storeId: store.id
      });
    });

    const restRules = await this.restRulesOf(store.id);
    return {
      businessHours: hours,
      hoursMismatch: this.detectMismatch(hours, true, store.hours),
      feasibility: this.feasibilityOf(hours, restRules)
    };
  }

  async saveRestRules(
    staff: StaffContext,
    input: { storeId: string; rules: Array<{ userId: string; restDaysPerWeek: number; maxConsecutiveDays: number }> }
  ) {
    const store = await this.resolveStore(staff, input.storeId);
    const people = await this.prisma.user.findMany({
      where: { id: { in: input.rules.map((row) => row.userId) }, userStores: { some: { storeId: store.id } } },
      orderBy: { name: 'asc' }
    });
    const nameOf = new Map(people.map((person) => [person.id, person.name]));
    for (const row of input.rules) {
      if (!nameOf.has(row.userId)) throw badRequest('只能给这家店的员工配置休息规则');
    }

    const before = await this.restRulesOf(store.id);
    const changed: string[] = [];

    await this.prisma.$transaction(async (tx) => {
      for (const row of input.rules) {
        await tx.staffRestRule.upsert({
          where: { userId_storeId: { userId: row.userId, storeId: store.id } },
          create: {
            id: newId('SRR'),
            userId: row.userId,
            storeId: store.id,
            restDaysPerWeek: row.restDaysPerWeek,
            maxConsecutiveDays: row.maxConsecutiveDays
          },
          update: {
            restDaysPerWeek: row.restDaysPerWeek,
            maxConsecutiveDays: row.maxConsecutiveDays
          }
        });
        const old = before.find((item) => item.userId === row.userId);
        if (old?.restDaysPerWeek !== row.restDaysPerWeek || old?.maxConsecutiveDays !== row.maxConsecutiveDays) {
          changed.push(
            `${nameOf.get(row.userId)}：休 ${old?.restDaysPerWeek ?? DEFAULT_QUOTA.restDaysPerWeek} → ${
              row.restDaysPerWeek
            } 天`
          );
        }
      }
      if (changed.length) {
        await logAction(tx, {
          actorId: staff.id,
          actorName: staff.name,
          action: '修改休息规则',
          detail: `${store.name}｜${changed.join('；')}`,
          type: 'attendance',
          storeId: store.id
        });
      }
    });

    const restRules = await this.restRulesOf(store.id);
    const saved = await this.prisma.storeBusinessHour.findMany({ where: { storeId: store.id } });
    return {
      restRules,
      feasibility: this.feasibilityOf(fillBusinessHours(saved, store.hours), restRules)
    };
  }

  /** 在岗员工 + 配额；read 与 saveRestRules 共用，保证两处口径一致。 */
  private async restRulesOf(storeId: string): Promise<RestRuleRow[]> {
    const [people, rules] = await Promise.all([
      this.prisma.user.findMany({
        where: { active: true, userStores: { some: { storeId } } },
        orderBy: { name: 'asc' }
      }),
      this.prisma.staffRestRule.findMany({ where: { storeId } })
    ]);
    return people.map((person) => {
      const rule = rules.find((row) => row.userId === person.id);
      return {
        userId: person.id,
        name: person.name,
        restDaysPerWeek: rule?.restDaysPerWeek ?? DEFAULT_QUOTA.restDaysPerWeek,
        maxConsecutiveDays: rule?.maxConsecutiveDays ?? DEFAULT_QUOTA.maxConsecutiveDays
      };
    });
  }

  private normalizeHours(rows: BusinessHourRow[]): BusinessHourRow[] {
    if (!Array.isArray(rows) || rows.length !== 7) throw badRequest('营业时间要一次给 7 天');
    const seen = new Set<number>();
    for (const row of rows) {
      if (!Number.isInteger(row.weekday) || row.weekday < 1 || row.weekday > 7) {
        throw badRequest('星期几应为 1–7');
      }
      if (seen.has(row.weekday)) throw badRequest('同一星期几出现了两次');
      seen.add(row.weekday);
      if (row.closed) continue;
      if (!Number.isInteger(row.openMin) || !Number.isInteger(row.closeMin)) {
        throw badRequest('营业时间应为整分钟');
      }
      try {
        deriveSegments(row.openMin, row.closeMin);
      } catch (error) {
        throw badRequest(`${WEEKDAY_TEXT[row.weekday - 1]}：${(error as Error).message}`);
      }
    }
    return [...rows].sort((a, b) => a.weekday - b.weekday);
  }

  private detectMismatch(rows: BusinessHourRow[], hasSaved: boolean, hoursText: string): boolean {
    if (!hasSaved) return false;
    const parsed = parseHoursText(hoursText);
    if (!parsed) return false;
    const same = rows.some(
      (row) => !row.closed && row.openMin === parsed.openMin && row.closeMin === parsed.closeMin
    );
    return !same;
  }

  private hoursSummary(rows: BusinessHourRow[]): string {
    return rows
      .map((row) =>
        row.closed
          ? `${WEEKDAY_TEXT[row.weekday - 1]}休`
          : `${WEEKDAY_TEXT[row.weekday - 1]}${minuteText(row.openMin)}–${minuteText(row.closeMin)}`
      )
      .join('、');
  }

  /** 典型一周的供需：营业日数 × 每天段数，对比人手能上的天数。 */
  private feasibilityOf(rows: BusinessHourRow[], rules: RestRuleRow[]): Feasibility {
    const openDays = rows.filter((row) => !row.closed && row.closeMin > row.openMin);
    const daysPerWeek = openDays.length || 7;
    const segmentsPerDay = openDays.length
      ? deriveSegments(openDays[0].openMin, openDays[0].closeMin).length
      : 1;
    const restOf = new Map(rules.map((row) => [row.userId, row.restDaysPerWeek]));
    return assessFeasibility({
      people: rules.map((row) => row.userId),
      restDays: (userId) => restOf.get(userId) ?? DEFAULT_QUOTA.restDaysPerWeek,
      daysPerWeek,
      segmentsPerDay
    });
  }

  /** 可见门店；allStores 只取营业中的店，与班表口径一致。 */
  private async resolveStore(staff: StaffContext, storeId?: string) {
    const stores = staff.allStores
      ? await this.prisma.store.findMany({ where: { open: true }, orderBy: { name: 'asc' } })
      : await this.prisma.store.findMany({ where: { id: { in: staff.storeIds } }, orderBy: { name: 'asc' } });
    if (!stores.length) throw badRequest('没有可排班的门店');
    if (!storeId) return stores[0];
    const hit = stores.find((store) => store.id === storeId);
    if (hit) return hit;
    // 转成 403：拿别人的门店 id 来读规则，不能靠 404 猜是否存在
    assertStoreAccess(staff, storeId);
    throw notFound('门店不存在');
  }
}