import { createHash, createHmac } from 'node:crypto';
import request from 'supertest';
import { ACCOUNTS, createHarness, type Harness } from '../testing/harness';

/**
 * 三端品牌会员契约 v1（本地联调）。
 * 签名串：timestamp\nnonce\nMETHOD\n完整路径（含 /api 与查询串）\nsha256hex(rawBody)
 */
const SECRETS = {
  'ql-test': { business: 'ql', secret: 'ql-secret-for-jest-0001' },
  'sx-test': { business: 'sx', secret: 'sx-secret-for-jest-0002' },
  'zc-test': { business: 'zc', secret: 'zc-secret-for-jest-0003' }
} as const;

type KeyName = keyof typeof SECRETS;

process.env.CRM_EXT_KEYS = JSON.stringify(SECRETS);
process.env.CRM_GAME_URL = 'https://game.test/play';

const signFy = (
  secret: string,
  timestamp: string,
  nonce: string,
  method: string,
  url: string,
  rawBody: string
): string => {
  const bodyHash = createHash('sha256').update(rawBody, 'utf8').digest('hex');
  return createHmac('sha256', secret)
    .update(`${timestamp}\n${nonce}\n${method.toUpperCase()}\n${url}\n${bodyHash}`, 'utf8')
    .digest('hex');
};

const sha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');

describe('CRM 1C：品牌会员签名接口、卡期与愈行之旅', () => {
  let h: Harness;
  let admin: string;
  let cs: string;
  let finance: string;
  let nonceSeq = 0;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.login(ACCOUNTS.admin);
    cs = await h.login(ACCOUNTS.cs);
    finance = await h.login(ACCOUNTS.finance);
  });

  afterAll(async () => {
    await h.close();
  });

  const server = () => h.app.getHttpServer();
  const nonce = () => `n-${Date.now()}-${++nonceSeq}`;

  type SignedOptions = {
    body?: unknown;
    key?: KeyName | 'unknown';
    timestamp?: number;
    nonce?: string;
    signature?: string;
    headers?: Record<string, string>;
  };

  const signed = (
    method: 'get' | 'post' | 'patch',
    url: string,
    options: SignedOptions = {}
  ) => {
    const key = options.key || 'sx-test';
    const timestamp = String(options.timestamp ?? Math.floor(Date.now() / 1000));
    const nonceValue = options.nonce ?? nonce();
    const raw = options.body === undefined ? '' : JSON.stringify(options.body);
    const secret = key === 'unknown' ? 'unknown-secret-value' : SECRETS[key].secret;
    const signature =
      options.signature ?? signFy(secret, timestamp, nonceValue, method, `/api${url}`, raw);
    let req = request(server())
      [method](`/api${url}`)
      .set('x-fy-key', key)
      .set('x-fy-timestamp', timestamp)
      .set('x-fy-nonce', nonceValue)
      .set('x-fy-signature', signature);
    for (const [name, value] of Object.entries(options.headers || {})) req = req.set(name, value);
    if (options.body !== undefined) {
      req = req.set('Content-Type', 'application/json').send(options.body as object);
    }
    return req;
  };

  const me = (key: KeyName, business: string, localUserId: string) =>
    signed('get', `/v1/brand-member/me?business=${business}&localUserId=${localUserId}`, { key });

  it('签名缺失、错误、过期、未知密钥与 nonce 重放均拒绝', async () => {
    const missing = await request(server()).get(
      '/api/v1/brand-member/me?business=teahour&localUserId=local-m-lin'
    );
    expect(missing.status).toBe(401);
    expect(missing.body.error).toBe('INVALID_SIGNATURE');

    const wrong = await signed('get', '/v1/brand-member/me?business=teahour&localUserId=local-m-lin', {
      signature: 'deadbeef'
    });
    expect(wrong.status).toBe(401);

    const stale = await signed(
      'get',
      '/v1/brand-member/me?business=teahour&localUserId=local-m-lin',
      { timestamp: Math.floor(Date.now() / 1000) - 600 }
    );
    expect(stale.status).toBe(401);

    const unknown = await signed(
      'get',
      '/v1/brand-member/me?business=teahour&localUserId=local-m-lin',
      { key: 'unknown' }
    );
    expect(unknown.status).toBe(401);

    const reused = nonce();
    const first = await signed(
      'get',
      '/v1/brand-member/me?business=teahour&localUserId=local-m-lin',
      { nonce: reused }
    );
    expect(first.status).toBe(200);
    const replay = await signed(
      'get',
      '/v1/brand-member/me?business=teahour&localUserId=local-m-lin',
      { nonce: reused }
    );
    expect(replay.status).toBe(409);
    expect(replay.body.error).toBe('REPLAYED');
  });

  it('me 返回脱敏身份、年卡、积分、权益与一次性游戏票据', async () => {
    const res = await me('sx-test', 'teahour', 'local-m-lin');
    expect(res.status).toBe(200);
    expect(res.body.member.memberNo).toBe('FY-2602-008812');
    expect(res.body.member.name).toBe('林小满');
    expect(res.body.member.phoneMasked).toBe('138****6620');

    expect(res.body.card.state).toBe('ACTIVE');
    expect(res.body.card.productCode).toBe('FY_ANNUAL');
    expect(res.body.card.productName).toBe('Full愈大会员');
    expect(res.body.card.priceCents).toBe(36500);
    expect(res.body.card.soldBy).toBe('retreat');
    expect(res.body.card.soldByName).toBe('轻疗');
    expect(res.body.card.remainingDays).toBeGreaterThan(300);
    expect(res.body.card.validFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(res.body.card.validUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    expect(res.body.points.balance).toBe(500);
    expect(res.body.points.spend.retreat).toBe('1_point_1_yuan');
    expect(res.body.points.spend.teahour).toBe('display_only');
    expect(res.body.points.spend.presence).toBe('display_only');

    expect(res.body.dice).toMatchObject({ balance: 12, station: 8, monthlyEarned: 12 });
    // 种子累计 12000 分，距下一颗还差 ¥180，落在第二档 → 建议去在场上一节课。
    expect(res.body.dice.progress).toMatchObject({
      perDieCents: 30000,
      progressCents: 12000,
      remainingCents: 18000
    });
    expect(res.body.dice.progress.headline).toContain('180');
    expect(res.body.dice.progress.tip.business).toBe('zc');
    expect(res.body.prizes).toEqual({ pending: 0 });
    // 节省金额来自消费账本：6000 + 0 + 2000。
    expect(res.body.savedCents).toBe(8000);
    expect(res.body.renewal).toEqual({ show: false });
    expect(res.body.vouchers.map((v: { code: string }) => v.code)).toContain('FYG8K2QM');
    expect(res.body.perks.presence.prioritySeat).toBe(true);
    // 轻疗与时叙按各自字段下发，三端各取一段（时叙种子值为 0 = 暂不参与）
    expect(res.body.perks.lightcare.advancePercent).toBe(75.5);
    expect(res.body.perks.teahour.perCupCents).toBe(0);
    expect(res.body.benefits).toHaveLength(3);
    expect(res.body.benefits.map((b: { business: string }) => b.business).sort()).toEqual([
      'presence',
      'retreat',
      'teahour'
    ]);
    expect(res.body.game.enabled).toBe(true);
    expect(res.body.game.dice).toBe(12);
    expect(res.body.game.url).toContain('https://game.test/play');
    expect(res.body.game.url).toContain('host=teahour');
    expect(res.body.game.url).toContain('ticket=');
    expect(res.body.stale).toBe(false);
    expect(res.body.updatedAt).toMatch(/\+08:00$/);

    const ticket = new URL(res.body.game.url).searchParams.get('ticket') || '';
    expect(ticket.length).toBeGreaterThan(20);
    const stored = await h.prisma.gameTicket.findFirst({
      where: { tokenHash: sha256(ticket) }
    });
    expect(stored).not.toBeNull();
    expect(stored!.tokenHash).not.toBe(ticket);
  });

  it('会员权益、积分口径、特权与游戏开关随当前版本实时生效', async () => {
    const product = await h.prisma.brandCardProduct.findUniqueOrThrow({
      where: { code: 'FY_ANNUAL' }
    });
    const where = {
      productCode_version: { productCode: 'FY_ANNUAL', version: product.currentVersion! }
    };
    const original = await h.prisma.brandCardVersion.findUniqueOrThrow({ where });
    try {
      await h.prisma.brandCardVersion.update({
        where,
        data: {
          benefitsJson: JSON.stringify([
            { business: 'zc', title: '新版在场权益', desc: '后台刚保存的文案' }
          ]),
          pointsSpendJson: JSON.stringify({
            ql: 'display_only',
            sx: '1_point_1_yuan',
            zc: 'display_only'
          }),
          perksJson: JSON.stringify({
            presence: { prioritySeat: false, tierPrice: false, invitesPerQuarter: 2 },
            lightcare: { advancePercent: 88 },
            teahour: { perCupCents: 500 }
          }),
          gameEnabled: false
        }
      });

      const res = await me('sx-test', 'teahour', 'local-m-lin');
      expect(res.status).toBe(200);
      expect(res.body.benefits).toEqual([
        { business: 'presence', title: '新版在场权益', desc: '后台刚保存的文案' }
      ]);
      expect(res.body.points.spend).toEqual({
        retreat: 'display_only',
        teahour: '1_point_1_yuan',
        presence: 'display_only'
      });
      expect(res.body.perks).toMatchObject({
        presence: { prioritySeat: false, tierPrice: false, invitesPerQuarter: 2 },
        lightcare: { advancePercent: 88 },
        teahour: { perCupCents: 500 }
      });
      expect(res.body.game).toMatchObject({ enabled: false, url: null });

      const denied = await signed('post', '/v1/brand-member/game/ticket', {
        key: 'sx-test',
        body: { business: 'teahour', localUserId: 'local-m-lin' }
      });
      expect(denied.status).toBe(403);
      expect(denied.body.error).toBe('GAME_UNAVAILABLE');
    } finally {
      await h.prisma.brandCardVersion.update({
        where,
        data: {
          benefitsJson: original.benefitsJson,
          pointsSpendJson: original.pointsSpendJson,
          perksJson: original.perksJson,
          gameEnabled: original.gameEnabled
        }
      });
    }

    const restored = await me('sx-test', 'teahour', 'local-m-lin');
    expect(restored.body.benefits).toHaveLength(3);
    expect(restored.body.game.enabled).toBe(true);
  });

  it('PATCH profile 落资料并递增版本，版本冲突 409、非法字段 400', async () => {
    const created = await signed('patch', '/v1/brand-member/profile', {
      key: 'sx-test',
      body: {
        business: 'teahour',
        localUserId: 'local-m-lin',
        profileVersion: 0,
        nickname: '林小满Plus',
        avatarUrl: 'https://cdn.test/avatar.png',
        gender: 2,
        birthday: '1995-06-18'
      }
    });
    expect(created.status).toBe(200);
    expect(created.body.member.profileVersion).toBe(2);
    expect(created.body.member.profile).toMatchObject({
      nickname: '林小满Plus',
      avatarUrl: 'https://cdn.test/avatar.png',
      gender: 2,
      birthday: '1995-06-18'
    });

    // 拉取方向要能看到同一份资料（业务端 profile 页靠 me 校准版本号）
    const after = await me('sx-test', 'teahour', 'local-m-lin');
    expect(after.body.member.nickname).toBe('林小满Plus');
    expect(after.body.member.avatarUrl).toBe('https://cdn.test/avatar.png');
    expect(after.body.member.profileVersion).toBe(2);

    const stale = await signed('patch', '/v1/brand-member/profile', {
      key: 'sx-test',
      body: { business: 'teahour', localUserId: 'local-m-lin', profileVersion: 1, nickname: '旧版本' }
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe('PROFILE_CONFLICT');

    const badGender = await signed('patch', '/v1/brand-member/profile', {
      key: 'sx-test',
      body: { business: 'teahour', localUserId: 'local-m-lin', profileVersion: 0, gender: 3 }
    });
    expect(badGender.status).toBe(400);

    const nothing = await signed('patch', '/v1/brand-member/profile', {
      key: 'sx-test',
      body: { business: 'teahour', localUserId: 'local-m-lin', profileVersion: 0 }
    });
    expect(nothing.status).toBe(400);

    // 用最新版本号可以把昵称改回来，避免影响后续用例
    const restored = await signed('patch', '/v1/brand-member/profile', {
      key: 'sx-test',
      body: { business: 'teahour', localUserId: 'local-m-lin', profileVersion: 2, nickname: '林小满' }
    });
    expect(restored.status).toBe(200);
    expect(restored.body.member.nickname).toBe('林小满');
  });

  it('PATCH profile 推上来的默认昵称统一落成「会员+后四位」', async () => {
    const before = await me('sx-test', 'teahour', 'local-m-lin');
    const base = before.body.member.profileVersion as number;

    // 在场/时叙的默认昵称形状「用户+后四位」进库前归一
    const userTail = await signed('patch', '/v1/brand-member/profile', {
      key: 'sx-test',
      body: {
        business: 'teahour',
        localUserId: 'local-m-lin',
        profileVersion: base,
        nickname: '用户6620'
      }
    });
    expect(userTail.status).toBe(200);
    expect(userTail.body.member.profile.nickname).toBe('会员6620');

    // 老的「会员」占位名同样归一
    const bare = await signed('patch', '/v1/brand-member/profile', {
      key: 'sx-test',
      body: {
        business: 'teahour',
        localUserId: 'local-m-lin',
        profileVersion: userTail.body.member.profileVersion,
        nickname: '会员'
      }
    });
    expect(bare.status).toBe(200);
    expect(bare.body.member.profile.nickname).toBe('会员6620');

    // 真实昵称原样落库
    const real = await signed('patch', '/v1/brand-member/profile', {
      key: 'sx-test',
      body: {
        business: 'teahour',
        localUserId: 'local-m-lin',
        profileVersion: bare.body.member.profileVersion,
        nickname: '青竹6620'
      }
    });
    expect(real.status).toBe(200);
    expect(real.body.member.profile.nickname).toBe('青竹6620');
  });

  it('密钥与业务绑定：跨业务读取、跨业务本地用户均拒绝', async () => {
    const mismatch = await me('zc-test', 'teahour', 'local-m-su');
    expect(mismatch.status).toBe(403);
    expect(mismatch.body.error).toBe('BUSINESS_MISMATCH');

    const crossUser = await me('zc-test', 'presence', 'local-m-lin');
    expect(crossUser.status).toBe(404);
    expect(crossUser.body.error).toBe('MEMBER_NOT_FOUND');

    const badBusiness = await me('zc-test', 'nope', 'local-m-su');
    expect(badBusiness.status).toBe(400);
  });

  it('无品牌卡会员返回 NONE，不伪造权益与游戏资格', async () => {
    const res = await me('ql-test', 'retreat', 'local-m-tang');
    expect(res.status).toBe(200);
    expect(res.body.card).toEqual({ state: 'NONE' });
    expect(res.body.points.balance).toBe(0);
    expect(res.body.benefits).toEqual([]);
    expect(res.body.game.enabled).toBe(false);
    expect(res.body.game.url).toBeNull();
  });

  it('产品目录由 CRM 当前生效版本给出，不信任前端价格', async () => {
    const res = await signed('get', '/v1/brand-member/products', { key: 'zc-test' });
    expect(res.status).toBe(200);
    expect(res.body.products).toHaveLength(2);
    const annual = res.body.products.find((p: { code: string }) => p.code === 'FY_ANNUAL');
    expect(annual).toMatchObject({ name: 'Full愈大会员', priceCents: 36500, validDays: 365 });
    expect(annual.benefits).toHaveLength(3);
    expect(annual.pointsSpend.presence).toBe('display_only');
    expect(annual.gameEnabled).toBe(true);
    // 时叙 / 轻疗读取侧依赖 /products 下发 perks（此前被 perksOf 丢弃）
    expect(annual.perks.lightcare.advancePercent).toBe(75.5);
    expect(annual.perks.teahour.perCupCents).toBe(0);
  });

  it('联合权益专供卡不进零售目录，但报价/开卡链路仍可用', async () => {
    await h.prisma.brandCardProduct.create({
      data: { code: 'FY_JOINT90', name: 'Full愈联合会员90天', sort: 3, currentVersion: 1 }
    });
    await h.prisma.brandCardVersion.create({
      data: {
        id: 'bcv-fy_joint90-test',
        productCode: 'FY_JOINT90',
        version: 1,
        status: 'ACTIVE',
        priceCents: 49900,
        validDays: 90,
        createdBy: 'seed',
        createdByName: 'seed'
      }
    });
    const catalog = await signed('get', '/v1/brand-member/products', { key: 'zc-test' });
    expect(catalog.status).toBe(200);
    expect(catalog.body.products).toHaveLength(2);
    expect(catalog.body.products.map((p: { code: string }) => p.code)).not.toContain('FY_JOINT90');

    const quote = await signed('post', '/v1/brand-member/quote', {
      key: 'zc-test',
      body: { business: 'presence', localUserId: 'local-m-su', productCode: 'FY_JOINT90' }
    });
    expect(quote.status).toBe(201);
    expect(quote.body).toMatchObject({ productCode: 'FY_JOINT90', priceCents: 49900, validDays: 90 });
  });

  it('报价校验：未知会员、未知产品与非法业务均拒绝', async () => {
    const unknownMember = await signed('post', '/v1/brand-member/quote', {
      key: 'zc-test',
      body: { business: 'presence', localUserId: 'zc-nobody', productCode: 'FY_ANNUAL' }
    });
    expect(unknownMember.status).toBe(404);
    expect(unknownMember.body.error).toBe('MEMBER_NOT_FOUND');

    const unknownProduct = await signed('post', '/v1/brand-member/quote', {
      key: 'zc-test',
      body: { business: 'presence', localUserId: 'local-m-su', productCode: 'FY_FOREVER' }
    });
    expect(unknownProduct.status).toBe(404);
    expect(unknownProduct.body.error).toBe('PRODUCT_NOT_FOUND');

    const mismatch = await signed('post', '/v1/brand-member/quote', {
      key: 'zc-test',
      body: { business: 'teahour', localUserId: 'local-m-su', productCode: 'FY_ANNUAL' }
    });
    expect(mismatch.status).toBe(403);
    expect(mismatch.body.error).toBe('BUSINESS_MISMATCH');
  });

  it('开卡：金额不一致拒绝、成功后幂等重放、写卡期与审计', async () => {
    const quote = await signed('post', '/v1/brand-member/quote', {
      key: 'zc-test',
      body: { business: 'presence', localUserId: 'local-m-su', productCode: 'FY_ANNUAL' }
    });
    expect(quote.status).toBe(201);
    expect(quote.body.priceCents).toBe(36500);
    expect(quote.body.validDays).toBe(365);
    const expiresIn = new Date(quote.body.expiresAt).getTime() - Date.now();
    expect(expiresIn).toBeGreaterThan(25 * 60 * 1000);
    expect(expiresIn).toBeLessThanOrEqual(31 * 60 * 1000);

    const paidAt = '2026-11-08T10:42:00+08:00';
    const mismatch = await signed('post', '/v1/brand-member/issue', {
      key: 'zc-test',
      headers: { 'Idempotency-Key': 'idem-zc-1' },
      body: { quoteId: quote.body.quoteId, orderRef: 'presence:order:1', paidCents: 29000, paidAt }
    });
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.error).toBe('AMOUNT_MISMATCH');

    const body = {
      quoteId: quote.body.quoteId,
      orderRef: 'presence:order:1',
      paidCents: 36500,
      paidAt
    };
    const issued = await signed('post', '/v1/brand-member/issue', {
      key: 'zc-test',
      headers: { 'Idempotency-Key': 'idem-zc-1' },
      body
    });
    expect(issued.status).toBe(201);
    expect(issued.body.card.state).toBe('ACTIVE');
    expect(issued.body.card.productCode).toBe('FY_ANNUAL');
    expect(issued.body.card.soldBy).toBe('presence');
    expect(issued.body.card.soldByName).toBe('在场');
    expect(issued.body.card.validFrom).toBe('2026-11-08');
    expect(issued.body.card.validUntil).toBe('2027-11-07');
    // 剩余天数按真实时钟计算，卡期固定，断言只校验区间，避免测试随日期漂移。
    expect(issued.body.card.remainingDays).toBeGreaterThan(0);
    expect(issued.body.card.remainingDays).toBeLessThanOrEqual(365);

    const replay = await signed('post', '/v1/brand-member/issue', {
      key: 'zc-test',
      headers: { 'Idempotency-Key': 'idem-zc-1' },
      body
    });
    expect(replay.status).toBe(201);
    expect(replay.body.card.cardId).toBe(issued.body.card.cardId);
    expect(await h.prisma.memberBrandCard.count({ where: { memberId: 'm-su' } })).toBe(1);
    expect(await h.prisma.brandCardQuote.count({ where: { usedAt: { not: null } } })).toBe(1);

    const quoteAgain = await signed('post', '/v1/brand-member/issue', {
      key: 'zc-test',
      body: { ...body, orderRef: 'presence:order:2' }
    });
    expect(quoteAgain.status).toBe(409);
    expect(quoteAgain.body.error).toBe('QUOTE_EXPIRED');

    const after = await me('zc-test', 'presence', 'local-m-su');
    expect(after.body.card.state).toBe('ACTIVE');
    expect(after.body.benefits).toHaveLength(3);
    const audit = await h.api('get', '/audit?action=' + encodeURIComponent('外部开卡'), admin);
    expect(audit.body.logs.length).toBeGreaterThan(0);
  });

  it('续费进入 PENDING：新卡期接在旧卡结束次日，me 同时返回当前与待生效', async () => {
    const current = await h.prisma.memberBrandCard.findFirst({
      where: { memberId: 'm-lin', state: 'ACTIVE' }
    });
    expect(current).not.toBeNull();
    const quote = await signed('post', '/v1/brand-member/quote', {
      key: 'sx-test',
      body: { business: 'teahour', localUserId: 'local-m-lin', productCode: 'FY_MONTH' }
    });
    expect(quote.status).toBe(201);

    const issued = await signed('post', '/v1/brand-member/issue', {
      key: 'sx-test',
      body: {
        quoteId: quote.body.quoteId,
        orderRef: 'teahour:order:renew-1',
        paidCents: 9900,
        paidAt: '2026-11-08T10:30:00+08:00'
      }
    });
    expect(issued.status).toBe(201);
    expect(issued.body.card.state).toBe('PENDING');
    const oldEnd = new Date(current!.validUntil);
    const nextStart = new Date(oldEnd.getTime() + 86400000 + 8 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    expect(issued.body.card.validFrom).toBe(nextStart);

    const res = await me('sx-test', 'teahour', 'local-m-lin');
    expect(res.body.card.cardId).toBe(current!.id);
    expect(res.body.card.state).toBe('ACTIVE');
    expect(res.body.pendingCard.productCode).toBe('FY_MONTH');
    expect(res.body.pendingCard.state).toBe('PENDING');
  });

  it('报价过期后不可开卡', async () => {
    const quote = await signed('post', '/v1/brand-member/quote', {
      key: 'ql-test',
      body: { business: 'retreat', localUserId: 'local-m-tang', productCode: 'FY_MONTH' }
    });
    expect(quote.status).toBe(201);
    await h.prisma.brandCardQuote.update({
      where: { id: quote.body.quoteId },
      data: { expiresAt: new Date(Date.now() - 1000) }
    });
    const res = await signed('post', '/v1/brand-member/issue', {
      key: 'ql-test',
      body: {
        quoteId: quote.body.quoteId,
        orderRef: 'retreat:order:late',
        paidCents: 9900,
        paidAt: new Date().toISOString()
      }
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('QUOTE_EXPIRED');
  });

  it('退卡：7 天内全额、重复退款幂等、超额与跨业务拒绝，me 不再展示已退卡', async () => {
    const quote = await signed('post', '/v1/brand-member/quote', {
      key: 'ql-test',
      body: { business: 'retreat', localUserId: 'local-m-tang', productCode: 'FY_MONTH' }
    });
    expect(quote.status).toBe(201);
    const orderRef = 'retreat:order:refund-1';
    const paidAt = new Date().toISOString();
    const issued = await signed('post', '/v1/brand-member/issue', {
      key: 'ql-test',
      body: { quoteId: quote.body.quoteId, orderRef, paidCents: 9900, paidAt }
    });
    expect(issued.status).toBe(201);
    const cardId = issued.body.card.cardId as string;

    const over = await signed('post', '/v1/brand-member/refund', {
      key: 'ql-test',
      headers: { 'Idempotency-Key': 'idem-refund-over' },
      body: { orderRef, refundCents: 12000, refundType: 'WITHIN_7D', refundedAt: paidAt }
    });
    expect(over.status).toBe(400);

    const body = {
      orderRef,
      cardId,
      refundCents: 9900,
      refundType: 'WITHIN_7D',
      reason: '7 天内无理由退卡',
      refundedAt: paidAt
    };
    const refunded = await signed('post', '/v1/brand-member/refund', {
      key: 'ql-test',
      headers: { 'Idempotency-Key': 'idem-refund-1' },
      body
    });
    expect(refunded.status).toBe(201);
    expect(refunded.body.card.cardId).toBe(cardId);
    expect(refunded.body.card.state).toBe('REFUNDED');
    expect(refunded.body.refund).toMatchObject({
      refundType: 'WITHIN_7D',
      refundCents: 9900,
      reason: '7 天内无理由退卡'
    });
    expect(refunded.body.replayed).toBe(false);

    const replay = await signed('post', '/v1/brand-member/refund', {
      key: 'ql-test',
      headers: { 'Idempotency-Key': 'idem-refund-1' },
      body
    });
    expect(replay.status).toBe(201);
    expect(replay.body.card.cardId).toBe(cardId);
    expect(replay.body.card.state).toBe('REFUNDED');
    expect(await h.prisma.memberBrandCard.count({ where: { id: cardId, state: 'REFUNDED' } })).toBe(1);

    const crossBusiness = await signed('post', '/v1/brand-member/refund', {
      key: 'zc-test',
      body: { orderRef, refundCents: 9900, refundType: 'WITHIN_7D', refundedAt: paidAt }
    });
    expect(crossBusiness.status).toBe(404);

    const after = await me('ql-test', 'retreat', 'local-m-tang');
    expect(after.body.card.state).toBe('NONE');
    const audit = await h.api('get', '/audit?action=' + encodeURIComponent('外部退卡'), admin);
    expect(audit.body.logs.length).toBeGreaterThan(0);
    expect(
      await h.prisma.outboxEvent.count({ where: { topic: 'brand_card.refunded' } })
    ).toBeGreaterThan(0);
  });

  it('联合权益撤卡：只撤卡 0 退款、幂等重放、跨业务与未知订单拒绝', async () => {
    const quote = await signed('post', '/v1/brand-member/quote', {
      key: 'ql-test',
      body: { business: 'retreat', localUserId: 'local-m-tang', productCode: 'FY_MONTH' }
    });
    expect(quote.status).toBe(201);
    const orderRef = 'retreat:order:bundle-1';
    const issued = await signed('post', '/v1/brand-member/issue', {
      key: 'ql-test',
      body: {
        quoteId: quote.body.quoteId,
        orderRef,
        paidCents: 9900,
        paidAt: new Date().toISOString()
      }
    });
    expect(issued.status).toBe(201);
    const cardId = issued.body.card.cardId as string;

    const revoked = await signed('post', '/v1/brand-member/bundle-revoke', {
      key: 'ql-test',
      headers: { 'Idempotency-Key': 'idem-bundle-revoke-1' },
      body: { orderRef, reason: '联合权益整单退款' }
    });
    expect(revoked.status).toBe(201);
    expect(revoked.body.replayed).toBe(false);
    expect(revoked.body.card.state).toBe('REFUNDED');
    const row = await h.prisma.memberBrandCard.findUnique({ where: { id: cardId } });
    expect(row).toMatchObject({
      state: 'REFUNDED',
      refundType: 'BUNDLE_REVOKED',
      refundCents: 0
    });

    // 同一幂等键：返回首次结果
    const sameKey = await signed('post', '/v1/brand-member/bundle-revoke', {
      key: 'ql-test',
      headers: { 'Idempotency-Key': 'idem-bundle-revoke-1' },
      body: { orderRef, reason: '联合权益整单退款' }
    });
    expect(sameKey.status).toBe(201);
    expect(sameKey.body.card.cardId).toBe(cardId);

    // 不同幂等键：按卡状态重放
    const replay = await signed('post', '/v1/brand-member/bundle-revoke', {
      key: 'ql-test',
      headers: { 'Idempotency-Key': 'idem-bundle-revoke-2' },
      body: { orderRef, reason: '联合权益整单退款' }
    });
    expect(replay.status).toBe(201);
    expect(replay.body.replayed).toBe(true);
    expect(replay.body.card.cardId).toBe(cardId);

    const crossBusiness = await signed('post', '/v1/brand-member/bundle-revoke', {
      key: 'zc-test',
      body: { orderRef }
    });
    expect(crossBusiness.status).toBe(404);
    expect(crossBusiness.body.error).toBe('CARD_NOT_FOUND');

    const unknown = await signed('post', '/v1/brand-member/bundle-revoke', {
      key: 'ql-test',
      body: { orderRef: 'retreat:order:none' }
    });
    expect(unknown.status).toBe(404);

    const audit = await h.api('get', '/audit?action=' + encodeURIComponent('联合权益撤卡'), admin);
    expect(audit.body.logs.length).toBeGreaterThan(0);
  });

  it('退卡：超过 7 天按实付 − 已享优惠退，金额须与 CRM 报价一致；PRORATED 兼容为 AFTER_7D', async () => {
    const quote = await signed('post', '/v1/brand-member/quote', {
      key: 'zc-test',
      body: { business: 'presence', localUserId: 'local-m-su', productCode: 'FY_MONTH' }
    });
    expect(quote.status).toBe(201);
    const orderRef = 'presence:order:refund-prorated';
    const issued = await signed('post', '/v1/brand-member/issue', {
      key: 'zc-test',
      body: { quoteId: quote.body.quoteId, orderRef, paidCents: 9900, paidAt: new Date().toISOString() }
    });
    expect(issued.status).toBe(201);
    const cardId = issued.body.card.cardId as string;
    await h.prisma.memberBrandCard.update({
      where: { id: cardId },
      data: { paidAt: new Date(Date.now() - 10 * 86400000) }
    });
    await h.prisma.memberOrder.create({
      data: {
        id: 'mo-refund-after-7d',
        memberId: 'm-su',
        business: 'zc',
        orderRef: 'ZC-SAVED-1',
        paidCents: 9000,
        savedCents: 1000,
        cardId,
        occurredAt: new Date()
      }
    });

    const preview = await signed('get', `/v1/brand-member/refund-quote?orderRef=${orderRef}`, {
      key: 'zc-test'
    });
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({
      window: 'AFTER_7D',
      refundType: 'AFTER_7D',
      paidCents: 9900,
      savedCents: 1000,
      refundableCents: 8900,
      allowed: true
    });

    const now = new Date().toISOString();
    const fullAmount = await signed('post', '/v1/brand-member/refund', {
      key: 'zc-test',
      body: { orderRef, refundCents: 9900, refundType: 'WITHIN_7D', refundedAt: now }
    });
    expect(fullAmount.status).toBe(409);
    expect(fullAmount.body.error).toBe('REFUND_AMOUNT_MISMATCH');

    const refund = await signed('post', '/v1/brand-member/refund', {
      key: 'zc-test',
      headers: { 'Idempotency-Key': 'idem-refund-prorated' },
      body: { orderRef, refundCents: 8900, refundType: 'PRORATED', refundedAt: now }
    });
    expect(refund.status).toBe(201);
    expect(refund.body.card.state).toBe('REFUNDED');
    expect(refund.body.refund.refundCents).toBe(8900);
    expect(refund.body.refund.refundType).toBe('AFTER_7D');

    const differentAmount = await signed('post', '/v1/brand-member/refund', {
      key: 'zc-test',
      body: { orderRef, refundCents: 1000, refundType: 'AFTER_7D', refundedAt: now }
    });
    expect(differentAmount.status).toBe(409);
    expect(differentAmount.body.error).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('退卡：已享优惠超过实付时拒绝并给挽留文案；仅协商退款权限可在后台强制退款', async () => {
    const quote = await signed('post', '/v1/brand-member/quote', {
      key: 'ql-test',
      body: { business: 'retreat', localUserId: 'local-m-tang', productCode: 'FY_MONTH' }
    });
    const orderRef = 'retreat:order:refund-blocked';
    const issued = await signed('post', '/v1/brand-member/issue', {
      key: 'ql-test',
      body: { quoteId: quote.body.quoteId, orderRef, paidCents: 9900, paidAt: new Date().toISOString() }
    });
    expect(issued.status).toBe(201);
    const cardId = issued.body.card.cardId as string;
    await h.prisma.memberBrandCard.update({
      where: { id: cardId },
      data: { paidAt: new Date(Date.now() - 20 * 86400000) }
    });
    await h.prisma.memberOrder.create({
      data: {
        id: 'mo-refund-blocked',
        memberId: 'm-tang',
        business: 'ql',
        orderRef: 'QL-SAVED-1',
        paidCents: 39800,
        savedCents: 12000,
        cardId,
        occurredAt: new Date()
      }
    });

    const preview = await signed('get', `/v1/brand-member/refund-quote?orderRef=${orderRef}`, {
      key: 'ql-test'
    });
    expect(preview.body.allowed).toBe(false);
    expect(preview.body.reasonCode).toBe('REFUND_NOT_ALLOWED');
    expect(preview.body.message).toContain('享受的优惠已超出，不能退款');
    expect(preview.body.message).toContain('¥120');

    const blocked = await signed('post', '/v1/brand-member/refund', {
      key: 'ql-test',
      body: { orderRef, refundCents: 0, refundType: 'AFTER_7D', refundedAt: new Date().toISOString() }
    });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toBe('REFUND_NOT_ALLOWED');

    const adminQuote = await h.api('get', `/member-cards/${cardId}/refund-quote`, cs);
    expect(adminQuote.status).toBe(200);
    expect(adminQuote.body.allowed).toBe(false);

    const deniedForce = await h.api('post', `/member-cards/${cardId}/force-refund`, cs, {
      reason: '客诉协商一致',
      refundCents: 2000
    });
    expect(deniedForce.status).toBe(403);

    const tooShort = await h.api('post', `/member-cards/${cardId}/force-refund`, finance, {
      reason: '好',
      refundCents: 2000
    });
    expect(tooShort.status).toBe(400);

    const forced = await h.api('post', `/member-cards/${cardId}/force-refund`, finance, {
      reason: '客诉协商一致，退一半',
      refundCents: 2000
    });
    expect(forced.status).toBe(200);
    const card = await h.prisma.memberBrandCard.findUniqueOrThrow({ where: { id: cardId } });
    expect(card.state).toBe('REFUNDED');
    expect(card.refundType).toBe('NEGOTIATED');
    expect(card.refundCents).toBe(2000);

    const again = await h.api('post', `/member-cards/${cardId}/force-refund`, finance, {
      reason: '客诉协商一致，退一半',
      refundCents: 2000
    });
    expect(again.status).toBe(409);
    const audit = await h.api('get', '/audit?action=' + encodeURIComponent('协商退款'), admin);
    expect(audit.body.logs.length).toBeGreaterThan(0);
  });

  it('游戏票据：仅有效品牌卡可换，库里只存哈希；未开卡拒绝', async () => {
    const ticket = await signed('post', '/v1/brand-member/game/ticket', {
      key: 'zc-test',
      body: { business: 'presence', localUserId: 'local-m-su' }
    });
    expect(ticket.status).toBe(201);
    expect(ticket.body.ticket.length).toBeGreaterThan(20);
    expect(ticket.body.url).toContain('host=presence');
    const stored = await h.prisma.gameTicket.findFirst({
      where: { tokenHash: sha256(ticket.body.ticket) }
    });
    expect(stored).not.toBeNull();
    expect(new Date(ticket.body.expiresAt).getTime()).toBeGreaterThan(Date.now());

    const denied = await signed('post', '/v1/brand-member/game/ticket', {
      key: 'ql-test',
      body: { business: 'retreat', localUserId: 'local-m-tang' }
    });
    expect(denied.status).toBe(403);
    expect(denied.body.error).toBe('GAME_UNAVAILABLE');
  });

  it('票据 token 随机且不同请求不同', async () => {
    const a = await signed('post', '/v1/brand-member/game/ticket', {
      key: 'zc-test',
      body: { business: 'presence', localUserId: 'local-m-su' }
    });
    const b = await signed('post', '/v1/brand-member/game/ticket', {
      key: 'zc-test',
      body: { business: 'presence', localUserId: 'local-m-su' }
    });
    expect(a.body.ticket).not.toBe(b.body.ticket);
  });

  it('游戏票据换取短期会话：可读状态、掷骰扣骰并幂等重放，失效票据拒绝', async () => {
    const ticket = await signed('post', '/v1/brand-member/game/ticket', {
      key: 'sx-test',
      body: { business: 'teahour', localUserId: 'local-m-lin' }
    });
    expect(ticket.status).toBe(201);

    const exchanged = await request(server())
      .post('/api/v1/brand-member/game/exchange')
      .send({ ticket: ticket.body.ticket });
    expect(exchanged.status).toBe(201);
    expect(typeof exchanged.body.token).toBe('string');
    expect(exchanged.body.token.length).toBeGreaterThan(20);
    expect(exchanged.body.session.dice.station).toBe(8);
    const auth = { Authorization: `Bearer ${exchanged.body.token}` };

    const session = await request(server())
      .get('/api/v1/brand-member/game/session')
      .set(auth);
    expect(session.status).toBe(200);
    expect(session.body.dice.balance).toBe(12);
    expect(session.body.board.lapLength).toBe(12);

    const roll = await request(server())
      .post('/api/v1/brand-member/game/session/roll')
      .set(auth)
      .set('Idempotency-Key', 'live-roll-1')
      .send({});
    expect(roll.status).toBe(201);
    expect(roll.body.dice).toBeGreaterThanOrEqual(1);
    expect(roll.body.dice).toBeLessThanOrEqual(6);
    expect(roll.body.balance).toBe(11);

    const replay = await request(server())
      .post('/api/v1/brand-member/game/session/roll')
      .set(auth)
      .set('Idempotency-Key', 'live-roll-1')
      .send({});
    expect(replay.status).toBe(201);
    expect(replay.body.rollId).toBe(roll.body.rollId);
    expect(replay.body.balance).toBe(11);

    const expired = await request(server())
      .post('/api/v1/brand-member/game/exchange')
      .send({ ticket: 'not-a-real-ticket' });
    expect(expired.status).toBe(401);
    expect(expired.body.error).toBe('GAME_TICKET_INVALID');

    const noToken = await request(server()).get('/api/v1/brand-member/game/session');
    expect(noToken.status).toBe(401);
  });

  it('卡账本下发：keyset 分页不重不漏，退款卡照发，只含本业务会员', async () => {
    const at = (iso: string) => new Date(iso);
    const seedCard = (
      id: string,
      memberId: string,
      soldBy: string,
      updatedAt: string,
      extra: Record<string, unknown> = {}
    ) =>
      h.prisma.memberBrandCard.create({
        data: {
          id,
          memberId,
          productCode: 'FY_ANNUAL',
          version: 1,
          productName: 'Full愈大会员',
          priceCents: 36500,
          validDays: 365,
          validFrom: at('2026-10-30T00:00:00+08:00'),
          validUntil: at('2027-10-29T00:00:00+08:00'),
          soldBy,
          soldByName: '轻疗',
          orderRef: `SYNC-${id}`,
          paidCents: 36500,
          paidAt: at('2026-10-30T02:00:00+08:00'),
          updatedAt: at(updatedAt),
          ...extra
        }
      });

    // 轻疗会员三张卡，故意乱序插入，验证排序只看 updatedAt；
    // 时间取远期，免得和本文件其它用例现发的卡混在同一页。
    await seedCard('MBC-sync-2', 'm-tang', 'ql', '2030-01-02T10:00:00+08:00');
    await seedCard('MBC-sync-1', 'm-tang', 'ql', '2030-01-01T10:00:00+08:00');
    await seedCard('MBC-sync-3', 'm-tang', 'ql', '2030-01-03T10:00:00+08:00', {
      state: 'REFUNDED',
      refundType: 'WITHIN_7D',
      refundCents: 36500,
      refundedAt: at('2030-01-03T10:00:00+08:00')
    });
    // 时叙会员的卡：轻疗密钥不应看到
    await seedCard('MBC-sync-sx', 'm-lin', 'sx', '2029-12-31T10:00:00+08:00');

    const floor = encodeURIComponent('2030-01-01T00:00:00+08:00');
    const first = await signed(
      'get',
      `/v1/brand-member/cards?business=retreat&since=${floor}&limit=2`,
      { key: 'ql-test' }
    );
    expect(first.status).toBe(200);
    expect(first.body.business).toBe('retreat');
    expect(first.body.cards.map((c: { cardId: string }) => c.cardId)).toEqual([
      'MBC-sync-1',
      'MBC-sync-2'
    ]);
    expect(first.body.cards[0]).toMatchObject({
      localUserId: 'local-m-tang',
      memberNo: 'FY-2605-000927',
      soldBy: 'retreat',
      state: 'ACTIVE',
      productCode: 'FY_ANNUAL',
      validFrom: '2026-10-30',
      validUntil: '2027-10-29',
      paidCents: 36500,
      refund: null
    });
    expect(first.body.nextCursor).not.toBeNull();

    const cursor = encodeURIComponent(first.body.nextCursor as string);
    const second = await signed(
      'get',
      `/v1/brand-member/cards?business=retreat&limit=2&cursor=${cursor}`,
      { key: 'ql-test' }
    );
    expect(second.status).toBe(200);
    expect(second.body.cards).toHaveLength(1);
    expect(second.body.cards[0]).toMatchObject({
      cardId: 'MBC-sync-3',
      state: 'REFUNDED',
      refund: { type: 'WITHIN_7D', cents: 36500, reason: null }
    });
    expect(second.body.nextCursor).toBeNull();
    // 两页并集恰好是全部卡：不重不漏
    const seen = new Set([
      ...first.body.cards.map((c: { cardId: string }) => c.cardId),
      ...second.body.cards.map((c: { cardId: string }) => c.cardId)
    ]);
    expect([...seen].sort()).toEqual(['MBC-sync-1', 'MBC-sync-2', 'MBC-sync-3']);
  });

  it('卡账本下发：since 增量、跨业务 403、参数非法 400', async () => {
    const since = encodeURIComponent('2030-01-02T00:00:00+08:00');
    const res = await signed('get', `/v1/brand-member/cards?business=retreat&since=${since}`, {
      key: 'ql-test'
    });
    expect(res.status).toBe(200);
    expect(res.body.cards.map((c: { cardId: string }) => c.cardId)).toEqual([
      'MBC-sync-2',
      'MBC-sync-3'
    ]);

    const mismatch = await signed('get', '/v1/brand-member/cards?business=presence', {
      key: 'ql-test'
    });
    expect(mismatch.status).toBe(403);
    expect(mismatch.body.error).toBe('BUSINESS_MISMATCH');

    const badLimit = await signed('get', '/v1/brand-member/cards?business=retreat&limit=0', {
      key: 'ql-test'
    });
    expect(badLimit.status).toBe(400);

    const badCursor = await signed(
      'get',
      `/v1/brand-member/cards?business=retreat&cursor=${encodeURIComponent('not-a-cursor')}`,
      { key: 'ql-test' }
    );
    expect(badCursor.status).toBe(400);

    const badSince = await signed('get', '/v1/brand-member/cards?business=retreat&since=nope', {
      key: 'ql-test'
    });
    expect(badSince.status).toBe(400);
  });
});
