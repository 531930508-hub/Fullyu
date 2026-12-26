import { ACCOUNTS, createHarness, type Harness } from '../testing/harness';
import { shanghaiDate } from './attendance.time';
import { addDays, dayCount, monthEnd, planState, weekStartOf } from './shift.service';

type ShiftCell = {
  businessDate: string;
  shift: { id: string; startMin: number; endMin: number; note: string } | null;
  plannedMinutes: number;
  actualMinutes: number;
  state: string;
};

type ShiftMatrix = {
  storeId: string;
  from: string;
  to: string;
  days: string[];
  rows: Array<{ userId: string; name: string; cells: ShiftCell[]; plannedMinutes: number }>;
  summary: { people: number; plannedMinutes: number; absentDays: number };
};

describe('排班（轻班表）', () => {
  let h: Harness;
  let managerToken: string;
  let staffToken: string;
  let auditToken: string;

  const store = 'sh';
  const today = shanghaiDate();
  const weekStart = weekStartOf(today);
  const day1 = weekStart;
  const day2 = addDays(weekStart, 1);

  const saveShift = (token: string, body: Record<string, unknown>) =>
    h.api('put', '/attendance/shifts', token, body);
  const listShifts = (token: string, query = '') =>
    h.api('get', `/attendance/shifts${query}`, token);
  const deleteShift = (token: string, query: string) =>
    h.api('delete', `/attendance/shifts${query}`, token);

  const rowOf = (matrix: ShiftMatrix, userId = 'u-gu') => matrix.rows.find((row) => row.userId === userId);

  beforeAll(async () => {
    h = await createHarness();
    // 外店员工：审计账号没有门店，补一份挂在旧占位店的员工档案，用来验「跨店不能排」
    await h.prisma.employee.create({
      data: {
        id: 'EMP-u-xu',
        realName: '许知远',
        phone: '13800000006',
        status: 'active',
        stores: { create: { storeId: 'sh-west' } }
      }
    });
    // 非时叙（轻疗）在职人员：即使绑定了本店账号，也不能出现在时叙排班或休息规则里
    await h.prisma.user.create({
      data: { id: 'u-ql', name: '轻疗测试', username: '13800009999', passwordHash: 'x', active: true, allStores: false }
    });
    await h.prisma.userStore.create({ data: { userId: 'u-ql', storeId: 'sh' } });
    await h.prisma.employee.create({
      data: {
        id: 'EMP-ql-test',
        realName: '轻疗测试',
        nickname: '轻测',
        phone: '13800009999',
        status: 'active',
        businessLine: 'qingliao',
        userId: 'u-ql',
        stores: { create: { storeId: 'sh' } }
      }
    });
    managerToken = await h.login(ACCOUNTS.managerSh);
    staffToken = await h.login(ACCOUNTS.staffSh);
    auditToken = await h.login(ACCOUNTS.audit);
  });

  afterAll(async () => {
    await h.close();
  });

  it('日期工具：周一为周首，两周相差 14 天', () => {
    expect(weekStartOf('2026-11-11')).toBe('2026-11-09');
    // 周一自己仍是周首，不能减 7 天
    expect(weekStartOf('2026-11-09')).toBe('2026-11-09');
    // 周日属于前一个周一
    expect(weekStartOf('2026-11-15')).toBe('2026-11-09');
    expect(dayCount(weekStart, addDays(weekStart, 6))).toBe(7);
    expect(dayCount(weekStart, weekStart)).toBe(1);
  });

  it('计划 vs 实际：今天不下缺勤结论，往天按 30 分钟宽限判 done/short', () => {
    const base = { hasShift: true, plannedMinutes: 480 };
    expect(planState({ ...base, date: '2026-11-10', today: '2026-11-09', actualMinutes: 0 })).toBe('planned');
    expect(planState({ ...base, date: '2026-11-09', today: '2026-11-09', actualMinutes: 0 })).toBe('planned');
    expect(planState({ ...base, date: '2026-11-09', today: '2026-11-09', actualMinutes: 120 })).toBe('done');
    expect(planState({ ...base, date: '2026-11-08', today: '2026-11-09', actualMinutes: 0 })).toBe('absent');
    expect(planState({ ...base, date: '2026-11-08', today: '2026-11-09', actualMinutes: 460 })).toBe('done');
    expect(planState({ ...base, date: '2026-11-08', today: '2026-11-09', actualMinutes: 300 })).toBe('short');
    expect(planState({ ...base, hasShift: false, date: '2026-11-08', today: '2026-11-09', actualMinutes: 0 })).toBe('none');
  });

  it('只有 attendance:view 能读，attendance:manage 才能排；店员读不到', async () => {
    expect((await listShifts(staffToken)).status).toBe(403);
    const ok = await listShifts(managerToken);
    expect(ok.status).toBe(200);
    expect(ok.body.storeId).toBe(store);
    expect(ok.body.days.length).toBe(7);
    expect(ok.body.from).toBe(weekStart);

    expect((await listShifts(auditToken)).status).toBe(200);
    expect(
      (await saveShift(auditToken, { storeId: store, userId: 'u-gu', businessDate: day1, startMin: 540, endMin: 1080 }))
        .status
    ).toBe(403);
    expect(
      (await saveShift(managerToken, { storeId: store, userId: 'u-gu', businessDate: day1, startMin: 540, endMin: 1080 }))
        .status
    ).toBe(200);
  });

  it('非时叙业务人员不进入排班列表，也不能被排班或配置休息规则', async () => {
    const list = await listShifts(managerToken, `?storeId=${store}`);
    expect(list.status).toBe(200);
    const rows = (list.body as ShiftMatrix).rows;
    expect(rows.some((row) => row.name.includes('轻疗测试'))).toBe(false);
    expect(rows.some((row) => row.userId === 'u-ql')).toBe(false);
    expect(rows.some((row) => (row as unknown as { employeeId: string }).employeeId === 'EMP-ql-test')).toBe(false);

    const settings = await h.api('get', `/attendance/schedule-settings?storeId=${store}`, managerToken);
    expect(settings.status).toBe(200);
    expect(settings.body.restRules.some((row: { employeeId: string }) => row.employeeId === 'EMP-ql-test')).toBe(false);

    const deniedShift = await saveShift(managerToken, {
      storeId: store,
      employeeId: 'EMP-ql-test',
      businessDate: day1,
      startMin: 540,
      endMin: 1080
    });
    expect(deniedShift.status).toBe(400);
    expect(deniedShift.body.message).toContain('不属于时叙');

    const deniedRule = await h.api('put', '/attendance/rest-rules', managerToken, {
      storeId: store,
      rules: [{ employeeId: 'EMP-ql-test', restDaysPerWeek: 1, maxConsecutiveDays: 6 }]
    });
    expect(deniedRule.status).toBe(400);
  });

  it('矩阵里能读到刚排的班，同一格重复提交是覆盖而不是新增', async () => {
    const first = await listShifts(managerToken, `?storeId=${store}`);
    const cell = rowOf(first.body as ShiftMatrix)!.cells.find((item) => item.businessDate === day1)!;
    expect(cell.shift).toMatchObject({ startMin: 540, endMin: 1080 });
    expect(cell.plannedMinutes).toBe(540);

    const overwrite = await saveShift(managerToken, {
      storeId: store,
      userId: 'u-gu',
      businessDate: day1,
      startMin: 600,
      endMin: 1020,
      note: '上午盘点晚到'
    });
    expect(overwrite.status).toBe(200);
    expect(overwrite.body.plannedMinutes).toBe(420);

    const rows = await h.prisma.plannedShift.findMany({
      where: { storeId: store, userId: 'u-gu', businessDate: day1 }
    });
    expect(rows.length).toBe(1);
    expect(rows[0].note).toBe('上午盘点晚到');

    const second = await listShifts(managerToken, `?storeId=${store}`);
    const again = rowOf(second.body as ShiftMatrix)!.cells.find((item) => item.businessDate === day1)!;
    expect(again.shift).toMatchObject({ startMin: 600, endMin: 1020 });
  });

  it('非法班次一律 400：倒挂、越界、非本店员工、跨零点', async () => {
    const base = { storeId: store, userId: 'u-gu', businessDate: day2, startMin: 600, endMin: 1080 };
    expect((await saveShift(managerToken, { ...base, endMin: 600 })).status).toBe(400);
    expect((await saveShift(managerToken, { ...base, startMin: -1 })).status).toBe(400);
    expect((await saveShift(managerToken, { ...base, endMin: 1441 })).status).toBe(400);
    // 晚上 22 点排到次日 6 点：跨零点要拆两天，直接拒
    expect((await saveShift(managerToken, { ...base, startMin: 1320, endMin: 360 })).status).toBe(400);
    expect((await saveShift(managerToken, { ...base, businessDate: '2026/11/09' })).status).toBe(400);
    expect((await saveShift(managerToken, { ...base, businessDate: addDays(today, 93) })).status).toBe(400);
    expect((await saveShift(managerToken, { ...base, businessDate: addDays(today, -32) })).status).toBe(400);
    // 别的店的人不能排到本店（传员工 id，走员工归属校验）
    expect((await saveShift(managerToken, { ...base, userId: undefined, employeeId: 'EMP-u-xu' })).status).toBe(400);
  });

  it('一次最多看 42 天（月视图按整周对齐最多 6 周）', async () => {
    const from = addDays(today, -2);
    expect((await listShifts(managerToken, `?from=${from}&to=${addDays(from, 42)}`)).status).toBe(400);
    expect((await listShifts(managerToken, `?from=${from}&to=${addDays(from, 41)}`)).status).toBe(200);
    expect((await listShifts(managerToken, `?from=${from}&to=${from}`)).status).toBe(200);
  });

  it('清空某天的班：按业务键删，再删 404', async () => {
    expect((await deleteShift(managerToken, `?storeId=${store}&userId=u-gu&businessDate=${day1}`)).status).toBe(200);
    const matrix = await listShifts(managerToken, `?storeId=${store}`);
    const cell = rowOf(matrix.body as ShiftMatrix)!.cells.find((item) => item.businessDate === day1)!;
    expect(cell.shift).toBeNull();
    expect((await deleteShift(managerToken, `?storeId=${store}&userId=u-gu&businessDate=${day1}`)).status).toBe(404);
  });

  it('看板把「排了班却没打卡」的人带出来，且不计入工时', async () => {
    const past = addDays(today, -3);
    await saveShift(managerToken, { storeId: store, userId: 'u-gu', businessDate: past, startMin: 540, endMin: 1080 });

    const board = await h.api('get', `/attendance/board?storeId=${store}&date=${past}`, managerToken);
    expect(board.status).toBe(200);
    const row = (board.body.rows as Array<{ userId: string; plannedMinutes: number; minutes: number }>).find(
      (item) => item.userId === 'u-gu'
    )!;
    expect(row).toBeTruthy();
    expect(row.plannedMinutes).toBe(540);
    expect(row.minutes).toBe(0);
    expect(board.body.summary.plannedMinutes).toBe(540);
    expect((board.body.notClocked as Array<{ userId: string }>).some((item) => item.userId === 'u-gu')).toBe(true);

    // 那天补上一段真实工时后，就不再算「没来」
    const inAt = new Date(Date.parse(`${past}T10:00:00+08:00`));
    await h.prisma.workSession.create({
      data: {
        id: `ws-shift-${Math.random().toString(36).slice(2, 10)}`,
        storeId: store,
        userId: 'u-gu',
        businessDate: past,
        clockInAt: inAt,
        clockOutAt: new Date(inAt.getTime() + 300 * 60_000),
        inLat: 31.176,
        inLng: 121.459,
        inAccuracyM: 10,
        status: 'closed'
      }
    });
    const after = await h.api('get', `/attendance/board?storeId=${store}&date=${past}`, managerToken);
    expect((after.body.notClocked as Array<{ userId: string }>).some((item) => item.userId === 'u-gu')).toBe(false);
  });

  it('店员打卡页能看到今天的计划班次', async () => {
    await saveShift(managerToken, { storeId: store, userId: 'u-gu', businessDate: today, startMin: 600, endMin: 1140 });
    const mine = await h.api('get', `/attendance/mine?storeId=${store}`, staffToken);
    expect(mine.status).toBe(200);
    expect(mine.body.shift).toMatchObject({ storeId: store, startMin: 600, endMin: 1140 });
  });

  // ---------- 营业时间、休息规则、预排 ----------

  const month = today.slice(0, 7);
  const monthLast = monthEnd(month);
  const daysFromToday = dayCount(today, monthLast);

  const readSettings = (token: string) => h.api('get', `/attendance/schedule-settings?storeId=${store}`, token);
  const saveHours = (token: string, hours: Array<Record<string, unknown>>) =>
    h.api('put', '/attendance/business-hours', token, { storeId: store, hours });
  const openWeek = (openMin: number, closeMin: number) =>
    [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, openMin, closeMin, closed: false }));

  it('营业时间读得出 7 行：没配过时沿用门店页文案 10:00–21:00', async () => {
    const res = await readSettings(managerToken);
    expect(res.status).toBe(200);
    expect(res.body.businessHours.length).toBe(7);
    expect(res.body.businessHours[0]).toMatchObject({ weekday: 1, openMin: 600, closeMin: 1260, closed: false });
    // 门店页文案就是 10:00–21:00，两边算一致，不提示
    expect(res.body.hoursMismatch).toBe(false);
  });

  it('营业时间保存：周三闭店，读回来还在', async () => {
    const hours = openWeek(660, 1380).map((row) => (row.weekday === 3 ? { ...row, closed: true } : row));
    expect((await saveHours(managerToken, hours)).status).toBe(200);
    const res = await readSettings(managerToken);
    expect(res.body.businessHours.find((row: { weekday: number }) => row.weekday === 3)).toMatchObject({
      closed: true
    });
    expect(res.body.businessHours.find((row: { weekday: number }) => row.weekday === 1)).toMatchObject({
      openMin: 660,
      closeMin: 1380
    });
    // 门店页还是 10:00–21:00，和排班营业时间对不上：只提示，不回写
    expect(res.body.hoursMismatch).toBe(true);
  });

  it('营业时间超过 16 小时被拒，7 行不齐也拒', async () => {
    expect((await saveHours(managerToken, openWeek(600, 1620))).status).toBe(400);
    expect((await saveHours(managerToken, openWeek(600, 1260).slice(0, 6))).status).toBe(400);
    // 复原成 10:00–21:00，后面的预排用例按两段算
    expect((await saveHours(managerToken, openWeek(600, 1260))).status).toBe(200);
  });

  it('休息规则：每周只允许 1–2 天，非本店员工写不进去', async () => {
    const res = await h.api('put', '/attendance/rest-rules', managerToken, {
      storeId: store,
      rules: [{ employeeId: 'EMP-u-gu', restDaysPerWeek: 3, maxConsecutiveDays: 6 }]
    });
    expect(res.status).toBe(400);
    const outsider = await h.api('put', '/attendance/rest-rules', managerToken, {
      storeId: store,
      rules: [{ employeeId: 'EMP-u-xu', restDaysPerWeek: 1, maxConsecutiveDays: 6 }]
    });
    expect(outsider.status).toBe(400);
  });

  it('预排：dryRun 不写库，采用后写库且都是 auto', async () => {
    // 前面的用例留下的班次会干扰「排了多少段」的断言，先清干净
    await h.prisma.plannedShift.deleteMany({ where: { storeId: store } });

    const preview = await h.api('post', '/attendance/shifts/generate', managerToken, {
      storeId: store,
      month,
      dryRun: true
    });
    expect(preview.status).toBe(200);
    expect(preview.body.stats.businessDays).toBe(daysFromToday);
    // 两个人、每天早晚两段：排得满，缺口为 0
    expect(preview.body.stats.filledSegments).toBe(daysFromToday * 2);
    expect(preview.body.gaps.length).toBe(0);
    expect(await h.prisma.plannedShift.count({ where: { storeId: store } })).toBe(0);

    const applied = await h.api('post', '/attendance/shifts/generate', managerToken, {
      storeId: store,
      month,
      dryRun: false
    });
    expect(applied.status).toBe(200);
    const rows = await h.prisma.plannedShift.findMany({ where: { storeId: store } });
    expect(rows.length).toBe(daysFromToday * 2);
    expect(rows.every((row) => row.source === 'auto')).toBe(true);
  });

  it('预排不覆盖人工定稿：手改一格后再排，那一格时间与 source 都不变', async () => {
    const before = await h.prisma.plannedShift.findUnique({
      where: { storeId_userId_businessDate: { storeId: store, userId: 'u-gu', businessDate: today } }
    });
    expect(before?.source).toBe('auto');

    expect(
      (
        await saveShift(managerToken, {
          storeId: store,
          userId: 'u-gu',
          businessDate: today,
          startMin: 660,
          endMin: 1080,
          note: '本人要求早到'
        })
      ).status
    ).toBe(200);

    await h.api('post', '/attendance/shifts/generate', managerToken, { storeId: store, month, dryRun: false });

    const after = await h.prisma.plannedShift.findUnique({
      where: { storeId_userId_businessDate: { storeId: store, userId: 'u-gu', businessDate: today } }
    });
    expect(after).toMatchObject({ startMin: 660, endMin: 1080, source: 'manual', note: '本人要求早到' });

    // 同一天另一段仍由预排派人，不能让定稿的人一天两段
    const dayRows = await h.prisma.plannedShift.findMany({ where: { storeId: store, businessDate: today } });
    expect(dayRows.length).toBe(2);
    expect(new Set(dayRows.map((row) => row.userId)).size).toBe(2);
  });

  it('批量定稿：finalize 之后重排不再动这些格子', async () => {
    const res = await h.api('post', '/attendance/shifts/finalize', managerToken, {
      storeId: store,
      from: today,
      to: today
    });
    expect(res.status).toBe(200);
    expect(res.body.updated).toBeGreaterThanOrEqual(1);

    const manual = await h.prisma.plannedShift.findMany({
      where: { storeId: store, businessDate: today, source: 'manual' }
    });
    const beforeIds = new Set(manual.map((row) => row.id));

    await h.api('post', '/attendance/shifts/generate', managerToken, { storeId: store, month, dryRun: false });

    const stillThere = await h.prisma.plannedShift.findMany({
      where: { storeId: store, businessDate: today, id: { in: [...beforeIds] } }
    });
    expect(stillThere.length).toBe(beforeIds.size);
    expect(stillThere.every((row) => row.source === 'manual')).toBe(true);
  });

  it('规则与预排只有 attendance:manage 能改，店员连读都不行', async () => {
    expect((await readSettings(staffToken)).status).toBe(403);
    expect((await saveHours(staffToken, openWeek(600, 1260))).status).toBe(403);
    expect(
      (
        await h.api('post', '/attendance/shifts/generate', staffToken, {
          storeId: store,
          month,
          dryRun: true
        })
      ).status
    ).toBe(403);
    expect(
      (
        await h.api('post', '/attendance/shifts/finalize', staffToken, {
          storeId: store,
          from: today,
          to: today
        })
      ).status
    ).toBe(403);
  });
});
