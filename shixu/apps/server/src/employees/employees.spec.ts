import { ACCOUNTS, createHarness, type Harness } from '../testing/harness';

/**
 * 员工管理：邀请 → 手机自助提交 → 审核 → 状态 → 绑定 → 名册明文与导出。
 * 口径（2026-12-08）：合作者管理只放给超管/总部运营；进入页面（hr:view）即看明文，
 * 证件照与审核仍要求 hr:sensitive；导出名册写操作日志且不落证件明文。
 */
describe('员工管理与入职审核', () => {
  let h: Harness;
  let superToken: string;
  let financeToken: string;
  let managerToken: string;
  let regionToken: string;
  let auditToken: string;

  const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]).toString('base64')}`;
  const ID_NUMBER = '310101199503121230';
  const BIRTHDAY = '1995-03-12';

  const onboardBody = (overrides: Record<string, unknown> = {}) => ({
    realName: '测试员工',
    nickname: '小测',
    nicknameEn: 'Test',
    phone: '13911112222',
    gender: 1,
    birthday: BIRTHDAY,
    idNumber: ID_NUMBER,
    bankAccount: '6222020202020202',
    uniformSize: 'M',
    shoeSize: '42',
    residenceType: 'self',
    address: '上海市徐汇区测试路 1 号',
    businessLine: 'teahour',
    idFront: { base64: JPEG, contentType: 'image/jpeg' },
    idBack: { base64: JPEG, contentType: 'image/jpeg' },
    consent: true,
    ...overrides
  });

  const createInvite = async (phone: string, storeIds: string[] = ['sh'], token = superToken) =>
    h.api('post', '/admin/employees/invites', token, { phone, storeIds });
  const submit = (token: string, body: Record<string, unknown>) => h.api('post', `/onboard/${token}`, null, body);

  beforeAll(async () => {
    h = await createHarness();
    superToken = await h.login(ACCOUNTS.super);
    financeToken = await h.login(ACCOUNTS.finance);
    managerToken = await h.login(ACCOUNTS.managerSh);
    regionToken = await h.login(ACCOUNTS.region);
    auditToken = await h.login(ACCOUNTS.audit);
  });

  afterAll(async () => {
    await h.close();
  });

  it('合作者管理只对 hr:view 开放；邀请列表手机号明文；同号重发会作废旧链接', async () => {
    for (const token of [managerToken, financeToken, regionToken]) {
      const denied = await h.api('get', '/admin/employees', token);
      expect(denied.status).toBe(403);
    }

    const deniedInvite = await createInvite('13911112222', ['bj'], regionToken);
    expect(deniedInvite.status).toBe(403);

    const created = await createInvite('13911112222');
    expect(created.status).toBe(201);
    expect(created.body.path).toBe(`/onboard/${created.body.token}`);
    expect(created.body.phone).toBe('13911112222');

    // 同一手机号重发：旧链接作废，只保留最新的待提交邀请。
    const duplicate = await createInvite('13911112222');
    expect(duplicate.status).toBe(201);
    expect(duplicate.body.phone).toBe('13911112222');
    const oldLink = await h.api('get', `/onboard/${created.body.token}`, null);
    expect(oldLink.status).toBe(410);

    const existing = await createInvite(ACCOUNTS.staffSh);
    expect(existing.status).toBe(409);

    const list = await h.api('get', '/admin/employees/invites', superToken);
    expect(list.status).toBe(200);
    const newest = list.body.rows.find((row: { phone: string }) => row.phone === '13911112222');
    expect(newest.phone).toBe('13911112222');
    expect(newest.status).toBe('pending');

    const managerDenied = await h.api('get', '/admin/employees/invites', managerToken);
    expect(managerDenied.status).toBe(403);
    const auditDenied = await h.api('get', '/admin/employees/invites', auditToken);
    expect(auditDenied.status).toBe(403);
  });

  it('邀请可由生成人作废；作废后链接 410', async () => {
    const created = await createInvite('13911113333');
    const revoke = await h.api('post', `/admin/employees/invites/${created.body.id}/revoke`, superToken);
    expect(revoke.status).toBe(201);
    const gone = await h.api('get', `/onboard/${created.body.token}`, null);
    expect(gone.status).toBe(410);
  });

  it('自助提交校验手机号、身份证生日、花名唯一与鞋码', async () => {
    const created = await createInvite('13911112222', ['sh'], superToken);
    // 上一条同号邀请被新邀请作废，这里用最新的 token
    const token = created.body.token as string;

    const missingShoe = await submit(token, onboardBody({ shoeSize: '' }));
    expect(missingShoe.status).toBe(400);
    expect(missingShoe.body.message).toContain('鞋码');
    const badShoe = await submit(token, onboardBody({ shoeSize: '48' }));
    expect(badShoe.status).toBe(400);
    expect(badShoe.body.message).toContain('鞋码');

    const wrongPhone = await submit(token, onboardBody({ phone: '13900000000' }));
    expect(wrongPhone.status).toBe(400);
    expect(wrongPhone.body.message).toContain('手机号');

    const wrongBirthday = await submit(token, onboardBody({ birthday: '1995-03-13' }));
    expect(wrongBirthday.status).toBe(400);
    expect(wrongBirthday.body.message).toContain('生日');

    const badId = await submit(token, onboardBody({ idNumber: '310101199503121231' }));
    expect(badId.status).toBe(400);

    const missingResidence = await submit(token, onboardBody({ residenceType: '' }));
    expect(missingResidence.status).toBe(400);
    expect(missingResidence.body.message).toContain('住宿方式');
    const missingAddress = await submit(token, onboardBody({ residenceType: 'self', address: '   ' }));
    expect(missingAddress.status).toBe(400);
    expect(missingAddress.body.message).toContain('常住地址');
    const missingBusiness = await submit(token, onboardBody({ businessLine: '' }));
    expect(missingBusiness.status).toBe(400);
    expect(missingBusiness.body.message).toContain('所属业务');

    const ok = await submit(token, onboardBody());
    expect(ok.status).toBe(201);
    expect(ok.body.employeeId).toMatch(/^EMP/);

    const usedAgain = await submit(token, onboardBody({ nickname: '小二' }));
    expect(usedAgain.status).toBe(410);

    const employee = await h.prisma.employee.findUniqueOrThrow({ where: { id: ok.body.employeeId } });
    expect(employee.status).toBe('review');
    expect(employee.nickname).toBe('小测');
    expect(employee.shoeSize).toBe('42');
    expect(employee.residenceType).toBe('self');
    expect(employee.address).toBe('上海市徐汇区测试路 1 号');
    expect(employee.businessLine).toBe('teahour');

    const stored = await h.prisma.employeePrivate.findUniqueOrThrow({ where: { employeeId: employee.id } });
    // 库里必须是密文，且能解回原文
    expect(stored.idNumberEnc).not.toContain(ID_NUMBER);
    expect(stored.bankAccountEnc).not.toContain('6222020202020202');
  });

  it('重名花名与重复身份证在提交时被拦下', async () => {
    const other = await createInvite('13911114444', ['sh-west']);
    const dupNickname = await submit(
      other.body.token,
      onboardBody({ phone: '13911114444', nickname: '小测' })
    );
    expect(dupNickname.status).toBe(409);
    expect(dupNickname.body.message).toContain('花名');

    const dupId = await submit(other.body.token, onboardBody({ phone: '13911114444', nickname: '阿贰' }));
    expect(dupId.status).toBe(409);
    expect(dupId.body.message).toContain('身份证');
  });

  it('待审核详情对 hr:view 直接返回证件明文；证件照仍限 hr:sensitive；审核后进入在职', async () => {
    const employee = await h.prisma.employee.findFirstOrThrow({ where: { nickname: '小测' } });

    const managerDenied = await h.api('get', `/admin/employees/${employee.id}`, managerToken);
    expect(managerDenied.status).toBe(403);
    const financeDenied = await h.api('get', `/admin/employees/${employee.id}`, financeToken);
    expect(financeDenied.status).toBe(403);

    const detail = await h.api('get', `/admin/employees/${employee.id}`, superToken);
    expect(detail.status).toBe(200);
    expect(detail.body.phone).toBe('13911112222');
    expect(detail.body.sensitive.canView).toBe(true);
    expect(detail.body.sensitive.idNumber).toBe(ID_NUMBER);
    expect(detail.body.sensitive.bankAccount).toBe('6222020202020202');
    expect(detail.body.residenceType).toBe('self');
    expect(detail.body.address).toBe('上海市徐汇区测试路 1 号');
    expect(detail.body.businessLine).toBe('teahour');

    // 证件照与审核仍要求 hr:sensitive：财务已没有该权限，超管可以。
    const financeDoc = await h.api('get', `/admin/employees/${employee.id}/documents/idFront`, financeToken);
    expect(financeDoc.status).toBe(403);
    const doc = await h.api('get', `/admin/employees/${employee.id}/documents/idFront`, superToken);
    expect(doc.status).toBe(200);
    expect(doc.headers['cache-control']).toContain('no-store');

    const managerApprove = await h.api('post', `/admin/employees/${employee.id}/approve`, managerToken, {
      storeIds: ['sh']
    });
    expect(managerApprove.status).toBe(403);

    const approved = await h.api('post', `/admin/employees/${employee.id}/approve`, superToken, {
      storeIds: ['sh'],
      hireDate: '2026-11-30'
    });
    expect(approved.status).toBe(201);
    expect(approved.body.status).toBe('active');
    expect(approved.body.hireDate).toBe('2026-11-30');
    expect(approved.body.stores.map((store: { id: string }) => store.id)).toEqual(['sh']);

    const scheduled = await h.api('get', '/attendance/shifts?storeId=sh', superToken);
    expect(scheduled.status).toBe(200);
    expect(scheduled.body.rows.some((row: { employeeId: string }) => row.employeeId === employee.id)).toBe(true);
  });

  it('可绑定登录账号；同一账号不能绑到两个员工', async () => {
    const employee = await h.prisma.employee.findFirstOrThrow({ where: { nickname: '小测' } });

    // 账号列表只给 hr:edit；财务已无该权限。
    const accountsAsFinance = await h.api('get', '/admin/employees/accounts', financeToken);
    expect(accountsAsFinance.status).toBe(403);

    const accounts = await h.api('get', '/admin/employees/accounts', superToken);
    expect(accounts.status).toBe(200);
    // 审计账号（u-xu）没有员工档案：用它验证绑定，避免占用后续用例还要用的财务/店长账号。
    const free = accounts.body.rows.find((row: { username: string }) => row.username === ACCOUNTS.audit);
    expect(free).toBeTruthy();

    const bound = await h.api('patch', `/admin/employees/${employee.id}/binding`, superToken, {
      userId: free.id
    });
    expect(bound.status).toBe(200);
    expect(bound.body.account.id).toBe(free.id);

    const otherEmployee = await h.prisma.employee.findFirstOrThrow({ where: { id: 'EMP-u-gu' } });
    const conflict = await h.api('patch', `/admin/employees/${otherEmployee.id}/binding`, superToken, {
      userId: free.id
    });
    expect(conflict.status).toBe(409);
  });

  it('店长无权改状态；暂挂需原因且不参与排班；恢复在职后回到班表', async () => {
    const employee = await h.prisma.employee.findFirstOrThrow({ where: { nickname: '小测' } });

    const managerDenied = await h.api('patch', `/admin/employees/${employee.id}/status`, managerToken, {
      status: 'suspended',
      reason: '长期病假'
    });
    expect(managerDenied.status).toBe(403);

    const noReason = await h.api('patch', `/admin/employees/${employee.id}/status`, superToken, {
      status: 'suspended'
    });
    expect(noReason.status).toBe(400);

    const suspended = await h.api('patch', `/admin/employees/${employee.id}/status`, superToken, {
      status: 'suspended',
      reason: '长期病假'
    });
    expect(suspended.status).toBe(200);
    expect(suspended.body.status).toBe('suspended');

    const shifts = await h.api('get', '/attendance/shifts?storeId=sh', superToken);
    expect(shifts.body.rows.some((row: { employeeId: string }) => row.employeeId === employee.id)).toBe(false);

    const resumed = await h.api('patch', `/admin/employees/${employee.id}/status`, superToken, {
      status: 'active'
    });
    expect(resumed.status).toBe(200);
    expect(resumed.body.status).toBe('active');
  });

  it('离职会停用账号、清未来班次，且状态不可恢复', async () => {
    const employee = await h.prisma.employee.findFirstOrThrow({ where: { nickname: '小测' } });
    const account = await h.prisma.user.findUniqueOrThrow({ where: { id: employee.userId! } });

    const future = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
    await h.prisma.plannedShift.create({
      data: {
        id: 'ps-leave-test',
        storeId: 'sh',
        employeeId: employee.id,
        userId: employee.userId,
        businessDate: future,
        startMin: 540,
        endMin: 1080,
        source: 'manual',
        createdBy: 'u-zhou'
      }
    });

    const left = await h.api('patch', `/admin/employees/${employee.id}/status`, superToken, {
      status: 'left',
      reason: '个人原因离职',
      clearFutureShifts: true
    });
    expect(left.status).toBe(200);
    expect(left.body.status).toBe('left');
    expect(left.body.leaveReason).toBe('个人原因离职');

    expect(await h.prisma.plannedShift.count({ where: { id: 'ps-leave-test' } })).toBe(0);
    const disabled = await h.prisma.user.findUniqueOrThrow({ where: { id: account.id } });
    expect(disabled.active).toBe(false);
    expect(disabled.tokenVersion).toBe(account.tokenVersion + 1);

    const restore = await h.api('patch', `/admin/employees/${employee.id}/status`, superToken, {
      status: 'active'
    });
    expect(restore.status).toBe(409);
  });

  it('待审核资料可驳回删除；已入职员工不能删除', async () => {
    const invite = await createInvite('13911115555', ['bj']);
    const submitted = await submit(
      invite.body.token,
      onboardBody({
        phone: '13911115555',
        realName: '北京待审',
        nickname: '北北',
        nicknameEn: 'Bei',
        idNumber: '110101199001011237',
        birthday: '1990-01-01'
      })
    );
    expect(submitted.status).toBe(201);
    const id = submitted.body.employeeId as string;

    const regionDenied = await h.api('get', `/admin/employees/${id}`, regionToken);
    expect(regionDenied.status).toBe(403);

    const removed = await h.api('delete', `/admin/employees/${id}`, superToken);
    expect(removed.status).toBe(200);
    expect(await h.prisma.employee.findUnique({ where: { id } })).toBeNull();

    const active = await h.prisma.employee.findFirstOrThrow({ where: { status: 'active', userId: { not: null } } });
    const denied = await h.api('delete', `/admin/employees/${active.id}`, superToken);
    expect(denied.status).toBe(409);
  });

  it('管理员可修改合作者资料与鞋码；身份证/银行卡需敏感权限；重复花名手机被拦下', async () => {
    const invite = await createInvite('13911116666');
    const submitted = await submit(
      invite.body.token,
      onboardBody({
        phone: '13911116666',
        realName: '测试改前',
        nickname: '阿修',
        nicknameEn: 'Xiu',
        idNumber: '310101199505201234',
        birthday: '1995-05-20',
        bankAccount: '6222020202020203'
      })
    );
    expect(submitted.status).toBe(201);
    const id = submitted.body.employeeId as string;
    const approved = await h.api('post', `/admin/employees/${id}/approve`, superToken, {
      hireDate: '2026-11-30',
      storeIds: ['sh']
    });
    expect(approved.status).toBe(201);

    // 店长已无 hr:edit：连基础资料也不能改。
    const managerDenied = await h.api('patch', `/admin/employees/${id}`, managerToken, {
      realName: '测试改后'
    });
    expect(managerDenied.status).toBe(403);

    const basic = await h.api('patch', `/admin/employees/${id}`, superToken, {
      realName: '测试改后',
      phone: '13911115556',
      uniformSize: 'L',
      shoeSize: '43'
    });
    expect(basic.status).toBe(200);
    expect(basic.body.realName).toBe('测试改后');
    expect(basic.body.phone).toBe('13911115556');
    expect(basic.body.uniformSize).toBe('L');
    expect(basic.body.shoeSize).toBe('43');

    const badShoe = await h.api('patch', `/admin/employees/${id}`, superToken, { shoeSize: '50' });
    expect(badShoe.status).toBe(400);
    expect(badShoe.body.message).toContain('鞋码');

    const dorm = await h.api('patch', `/admin/employees/${id}`, superToken, {
      residenceType: 'dorm',
      address: '住宿舍时地址应被清空'
    });
    expect(dorm.status).toBe(200);
    expect(dorm.body.residenceType).toBe('dorm');
    expect(dorm.body.address).toBe('');
    const missingSelfAddress = await h.api('patch', `/admin/employees/${id}`, superToken, {
      residenceType: 'self',
      address: ''
    });
    expect(missingSelfAddress.status).toBe(400);
    expect(missingSelfAddress.body.message).toContain('常住地址');
    const business = await h.api('patch', `/admin/employees/${id}`, superToken, { businessLine: 'qingliao' });
    expect(business.status).toBe(200);
    expect(business.body.businessLine).toBe('qingliao');
    const badBusiness = await h.api('patch', `/admin/employees/${id}`, superToken, { businessLine: 'unknown' });
    expect(badBusiness.status).toBe(400);

    // 生日与身份证不一致 → 400
    const mismatch = await h.api('patch', `/admin/employees/${id}`, superToken, {
      idNumber: '310101199505201234',
      birthday: '1995-05-21'
    });
    expect(mismatch.status).toBe(400);

    // 超管持 hr:edit + hr:sensitive：可改身份证与银行卡；财务（无 hr 权限）不能改资料。
    const financeEdit = await h.api('patch', `/admin/employees/${id}`, financeToken, { uniformSize: 'M' });
    expect(financeEdit.status).toBe(403);
    const sensitive = await h.api('patch', `/admin/employees/${id}`, superToken, {
      idNumber: '310101199505201234',
      birthday: '1995-05-20',
      bankAccount: '6222020202029999'
    });
    expect(sensitive.status).toBe(200);
    expect(sensitive.body.sensitive.bankAccount).toBe('6222020202029999');

    // reveal 接口已下线：明细直接给明文，不再有逐字段查看。
    const revealGone = await h.api('post', `/admin/employees/${id}/reveal`, superToken, { field: 'idNumber' });
    expect(revealGone.status).toBe(404);

    // 花名/手机号与别人重复 → 409
    const dupNick = await h.api('patch', `/admin/employees/${id}`, superToken, { nickname: '小测' });
    expect(dupNick.status).toBe(409);
    const dupPhone = await h.api('patch', `/admin/employees/${id}`, superToken, { phone: ACCOUNTS.staffSh });
    expect(dupPhone.status).toBe(409);

    // 门店可调整；改完详情与列表都读到新门店
    const stores = await h.api('patch', `/admin/employees/${id}`, superToken, { storeIds: ['sh', 'bj'] });
    expect(stores.status).toBe(200);
    expect(stores.body.stores.map((store: { id: string }) => store.id).sort()).toEqual(['bj', 'sh']);

    // 已结束合作不能改资料
    await h.api('patch', `/admin/employees/${id}/status`, superToken, { status: 'left', reason: '测试结束' });
    const leftEdit = await h.api('patch', `/admin/employees/${id}`, superToken, { realName: '再改' });
    expect(leftEdit.status).toBe(409);
  });

  it('名册导出：hr:view 可用、按筛选返回明文、写日志且日志不含证件号', async () => {
    const keyword = encodeURIComponent('小测');
    const exported = await h.api('get', `/admin/employees/export?keyword=${keyword}`, superToken);
    expect(exported.status).toBe(200);
    expect(exported.body.rows).toHaveLength(1);
    expect(exported.body.exportedAt).toBeGreaterThan(0);
    const row = exported.body.rows[0];
    expect(row.nickname).toBe('小测');
    expect(row.phone).toBe('13911112222');
    expect(row.shoeSize).toBe('42');
    expect(row.sensitive.idNumber).toBe(ID_NUMBER);
    expect(row.sensitive.bankAccount).toBe('6222020202020202');

    // 紧接第一次导出取最新日志，避免被后面的筛选导出覆盖。
    const log = await h.prisma.log.findFirst({
      where: { action: '导出合作者名册' },
      orderBy: { at: 'desc' }
    });
    expect(log).toBeTruthy();
    expect(log!.detail).toContain('共 1 人');
    expect(log!.detail).toContain('关键词=小测');
    expect(log!.detail).not.toContain(ID_NUMBER);

    const activeOnly = await h.api('get', `/admin/employees/export?keyword=${keyword}&status=active`, superToken);
    expect(activeOnly.body.rows).toHaveLength(0);

    const managerDenied = await h.api('get', '/admin/employees/export', managerToken);
    expect(managerDenied.status).toBe(403);
    const financeDenied = await h.api('get', '/admin/employees/export', financeToken);
    expect(financeDenied.status).toBe(403);
  });
});