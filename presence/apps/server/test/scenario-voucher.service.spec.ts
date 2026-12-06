import { BadRequestException } from '@nestjs/common'
import { ScenarioVoucherService } from '../src/modules/finance-group/scenario/scenario-voucher.service'

const DIMS = {
  bankAccount: '9760',
  customer: 'MEITUAN',
  department: 'FU-STORE',
  businessLine: 'THERAPY',
  taxType: 'SIMPLIFIED_3',
}

function makeService(overrides: { create?: jest.Mock; findFirst?: jest.Mock } = {}) {
  const create = overrides.create || jest.fn().mockResolvedValue({ id: 'voucher-1', voucherNo: 'TEST-001' })
  const findFirst = overrides.findFirst || jest.fn().mockResolvedValue(null)
  const service = new ScenarioVoucherService(
    { fgGlVoucher: { findFirst } } as any,
    { create } as any,
  )
  return { service, create, findFirst }
}

describe('ScenarioVoucherService', () => {
  it('refuses to create a draft for an unconfirmed scenario', async () => {
    const { service, create } = makeService()
    await expect(
      service.createDraft(
        {
          templateCode: 'S01-STORE-SALE',
          voucherDate: '2026-12-01',
          entityCode: 'FU',
          amounts: { gross: 106, net: 100, vat: 6 },
          dimensions: DIMS,
        },
        { adminId: 'admin-1', username: 'tester' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(create).not.toHaveBeenCalled()
  })

  it('creates a MANUAL draft only after a READY preview', async () => {
    const { service, create } = makeService()
    const result = await service.createDraft(
      {
        templateCode: 'S02-PLATFORM-SETTLE',
        voucherDate: '2026-12-01',
        entityCode: 'FU',
        amounts: { settlement: 501.02, commission: 31.98, revenueNet: 527.72, vat: 5.28 },
        dimensions: DIMS,
        remark: '2026-11 美团结算',
      },
      { adminId: 'admin-1', username: 'tester' },
    )

    expect(result.preview.status).toBe('READY')
    expect(create).toHaveBeenCalledTimes(1)
    const payload = create.mock.calls[0][0]
    expect(payload.sourceType).toBe('MANUAL')
    expect(payload.entries).toHaveLength(4)
    expect(payload.remark).toContain('[S-02]')
    expect(payload.remark).toContain('2026-11 美团结算')
    expect(result.voucher.id).toBe('voucher-1')
  })

  it('blocks duplicate source documents before writing a voucher', async () => {
    const { service, create } = makeService({
      findFirst: jest.fn().mockResolvedValue({ id: 'existing', voucherNo: 'FU-202612-001' }),
    })
    await expect(
      service.createDraft(
        {
          templateCode: 'S02-PLATFORM-SETTLE',
          voucherDate: '2026-12-01',
          entityCode: 'FU',
          sourceId: 'meituan-batch-202611',
          amounts: { settlement: 501.02, commission: 31.98, revenueNet: 527.72, vat: 5.28 },
          dimensions: DIMS,
        },
        { adminId: 'admin-1', username: 'tester' },
      ),
    ).rejects.toThrow('已生成凭证 FU-202612-001')
    expect(create).not.toHaveBeenCalled()
  })

  it('does not write when preview is blocked', async () => {
    const { service, create } = makeService()
    await expect(
      service.createDraft(
        {
          templateCode: 'S02-PLATFORM-SETTLE',
          voucherDate: '2026-12-01',
          entityCode: 'FU',
          amounts: { settlement: 500, commission: 30, revenueNet: 527.72, vat: 5.28 },
          dimensions: DIMS,
        },
        { adminId: 'admin-1', username: 'tester' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(create).not.toHaveBeenCalled()
  })
})