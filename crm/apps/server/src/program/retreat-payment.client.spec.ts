import { ApiError } from '../common/errors';
import { RetreatPaymentClient } from './retreat-payment.client';

const jsonResponse = (status: number, body: unknown): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body)
  }) as Response;

const networkError = () => Object.assign(new Error('connect timeout'), { name: 'TimeoutError' });

/**
 * 退款请求超时/5xx 时结果未知：必须先回查轻疗订单，不能直接告诉操作员“未发生资金变动”。
 */
describe('CRM → 轻疗退款：未知结果先回查', () => {
  const originalFetch = globalThis.fetch;
  const keys = ['CRM_RETREAT_BASE_URL', 'CRM_RETREAT_KEY_ID', 'CRM_RETREAT_SECRET'] as const;
  const saved = keys.map((key) => process.env[key]);
  let client: RetreatPaymentClient;
  let fetchMock: jest.Mock;

  beforeAll(() => {
    process.env.CRM_RETREAT_BASE_URL = 'https://retreat.test/api';
    process.env.CRM_RETREAT_KEY_ID = 'test-key';
    process.env.CRM_RETREAT_SECRET = 'test-secret';
    client = new RetreatPaymentClient();
  });

  afterAll(() => {
    keys.forEach((key, index) => {
      if (saved[index] === undefined) delete process.env[key];
      else process.env[key] = saved[index];
    });
  });

  beforeEach(() => {
    fetchMock = jest.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  const refundInput = {
    orderSn: 'SN-UNKNOWN',
    refundCents: 9900,
    refundType: 'WITHIN_7D' as const
  };

  it('退款请求超时但回查已退款：按成功返回并标记 replayed', async () => {
    fetchMock
      .mockRejectedValueOnce(networkError())
      .mockResolvedValueOnce(
        jsonResponse(200, {
          orderSn: 'SN-UNKNOWN',
          state: 3,
          refundCents: 9900,
          refundType: 'WITHIN_7D'
        })
      );

    const result = await client.refund(refundInput);

    expect(result.replayed).toBe(true);
    expect(result.refundCents).toBe(9900);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain(
      '/crm-internal/member-card/order?orderSn=SN-UNKNOWN'
    );
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'GET' });
  });

  it('退款接口 5xx 但回查已退款：同样按成功返回', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(502, { message: '网关错误' }))
      .mockResolvedValueOnce(
        jsonResponse(200, { orderSn: 'SN-UNKNOWN', state: 3, refundCents: 9900 })
      );

    const result = await client.refund(refundInput);

    expect(result.replayed).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('结果未知且回查未退款：提示待确认，不再声称未发生资金变动', async () => {
    fetchMock
      .mockRejectedValueOnce(networkError())
      .mockResolvedValueOnce(
        jsonResponse(200, { orderSn: 'SN-UNKNOWN', state: 2, refundState: 'PROCESSING' })
      );

    const error = (await client.refund(refundInput).catch((e: unknown) => e)) as ApiError;

    expect(error).toBeInstanceOf(ApiError);
    expect(error.statusCode).toBe(503);
    expect(error.code).toBe('RETREAT_UNKNOWN');
    expect(error.message).toContain('待确认');
    expect(error.message).not.toContain('未发生任何资金变动');
  });

  it('退款请求与回查都不可用：返回待确认而不是失败', async () => {
    fetchMock.mockRejectedValue(networkError());

    const error = (await client.refund(refundInput).catch((e: unknown) => e)) as ApiError;

    expect(error).toBeInstanceOf(ApiError);
    expect(error.statusCode).toBe(503);
    expect(error.code).toBe('RETREAT_UNKNOWN');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('业务性 400 不回查，原样返回', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(400, { message: '订单不存在', error: 'NOT_FOUND' })
    );

    const error = (await client.refund(refundInput).catch((e: unknown) => e)) as ApiError;

    expect(error).toBeInstanceOf(ApiError);
    expect(error.statusCode).toBe(400);
    expect(error.message).toBe('订单不存在');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});