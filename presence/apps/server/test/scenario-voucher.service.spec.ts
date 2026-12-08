import { BadRequestException } from '@nestjs/common'
import { ScenarioVoucherService } from '../src/modules/finance-group/scenario/scenario-voucher.service'

const DIMS = {
  bankAccount: '9760',
  customer: 'MEITUAN',
  department: 'FU-STORE',
  businessLine: 'THERAPY',
  taxType: 'SIMPLIFIED_3',
}

const DEFAULT_ACCOUNTS = [
  { code: '1012', name: '其他货币资金', isDetail: true },
  { code: '6601.10', name: '佣金及手续费', isDetail: true },
  { code: '6001', name: '主营业务收入', isDetail: true },
  { code: '2221.02', name: '简易计税', isDetail: true },
  { code: '1002', name: '银行存款', isDetail: true },
]

function makeService(
  overrides: {
    create?: jest.Mock
    findFirst?: jest.Mock
    accounts?: jest.Mock
    entity?: jest.Mock
  } = {},
) {
  const create = overrides.create || jest.fn().mockResolvedValue({ id: 'voucher-1', voucherNo: 'TEST-001' })
  const findFirst = overrides.findFirst || jest.fn().mockResolvedValue(null)
  const accounts = overrides.accounts || jest.fn().mockResolvedValue(DEFAULT_ACCOUNTS)
  const entity = overrides.entity || jest.fn().mockResolvedValue({ code: 'FU', active: true })
  const service = new ScenarioVoucherService(
    {
      fgGlVoucher: { findFirst },
      fgAccount: { findMany: accounts },
      fgEntity: { findUnique: entity },
    } as any,
    { create } as any,
  )
  return { service, create, findFirst, accounts, entity }
}

const S02_DRAFT = {
  templateCode: 'S02-PLATFORM-SETTLE',
  voucherDate: '2026-12-01',
  entityCode: 'FU',
  amounts: { settlement: 501.02, commission: 31.98, revenueNet: 527.72, vat: 5.28 },
  dimensions: DIMS,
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
      { ...S02_DRAFT, remark: '2026-11 美团结算' },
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
    const error = await service
      .createDraft(
        { ...S02_DRAFT, sourceId: 'meituan-batch-202611' },
        { adminId: 'admin-1', username: 'tester' },
      )
      .catch((err) => err as BadRequestException)
    expect(error).toBeInstanceOf(BadRequestException)
    const response = error.getResponse() as { code: string; gates: Array<{ code: string; message: string }> }
    expect(response.code).toBe('PREVIEW_BLOCKED')
    expect(response.gates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'SOURCE_DUPLICATED', message: expect.stringContaining('已生成凭证 FU-202612-001') }),
      ]),
    )
    expect(create).not.toHaveBeenCalled()
  })

  it('does not write when preview is blocked', async () => {
    const { service, create } = makeService()
    await expect(
      service.createDraft(
        {
          ...S02_DRAFT,
          amounts: { settlement: 500, commission: 30, revenueNet: 527.72, vat: 5.28 },
        },
        { adminId: 'admin-1', username: 'tester' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(create).not.toHaveBeenCalled()
  })

  it('blocks preview when an account is missing from the chart', async () => {
    const { service, create } = makeService({
      accounts: jest.fn().mockResolvedValue(DEFAULT_ACCOUNTS.filter((account) => account.code !== '6001')),
    })
    const preview = await service.preview(S02_DRAFT)
    expect(preview.status).toBe('BLOCKED')
    expect(preview.gates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'ACCOUNT_NOT_FOUND', lineKey: 'revenue' }),
      ]),
    )
    await expect(
      service.createDraft(S02_DRAFT, { adminId: 'admin-1', username: 'tester' }),
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(create).not.toHaveBeenCalled()
  })

  it('blocks posting to a non-detail account', async () => {
    const { service } = makeService({
      accounts: jest.fn().mockResolvedValue(
        DEFAULT_ACCOUNTS.map((account) =>
          account.code === '6601.10' ? { ...account, isDetail: false } : account,
        ),
      ),
    })
    const preview = await service.preview(S02_DRAFT)
    expect(preview.status).toBe('BLOCKED')
    expect(preview.gates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'ACCOUNT_NOT_DETAIL', lineKey: 'commission' }),
      ]),
    )
  })

  it('blocks preview for an unknown or inactive entity', async () => {
    const missing = makeService({ entity: jest.fn().mockResolvedValue(null) })
    const missingPreview = await missing.service.preview(S02_DRAFT)
    expect(missingPreview.gates).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'ENTITY_NOT_FOUND' })]),
    )

    const inactive = makeService({ entity: jest.fn().mockResolvedValue({ code: 'FU', active: false }) })
    const inactivePreview = await inactive.service.preview(S02_DRAFT)
    expect(inactivePreview.gates).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'ENTITY_INACTIVE' })]),
    )
  })

  it('keeps SUGGESTED status when only warnings are present', async () => {
    const { service } = makeService()
    const preview = await service.preview({
      templateCode: 'S01-STORE-SALE',
      entityCode: 'FU',
      amounts: { gross: 106, net: 100, vat: 6 },
      dimensions: DIMS,
    })
    expect(preview.status).toBe('SUGGESTED')
    expect(preview.gates.every((gate) => gate.severity === 'WARN')).toBe(true)
  })
})