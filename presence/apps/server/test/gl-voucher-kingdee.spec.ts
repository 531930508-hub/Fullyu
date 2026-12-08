import { BadRequestException } from '@nestjs/common'
import { GlVoucherService } from '../src/modules/finance-group/services/gl-voucher.service'

function voucherRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'v1',
    voucherNo: 'FU-202612-001',
    voucherWord: '记',
    bookCode: 'fullyu@01',
    entityCode: 'FU',
    period: '2026-12',
    voucherDate: new Date('2026-12-01T00:00:00Z'),
    currency: 'CNY',
    exchangeRate: 1,
    status: 'CONFIRMED',
    remark: '[S-02] 美团结算',
    totalDebit: 533,
    totalCredit: 533,
    kingdeeVoucherId: null,
    kingdeeVoucherNo: null,
    exportedAt: null,
    exportError: null,
    entries: [
      { lineNo: 1, summary: '美团结算价进待结算', accountCode: '1012', debit: 533, credit: 0 },
      { lineNo: 2, summary: '美团团购确认收入', accountCode: '6001', debit: 0, credit: 533 },
    ],
    ...overrides,
  }
}

function makeService(row: ReturnType<typeof voucherRow> | null) {
  const findUnique = jest.fn().mockResolvedValue(row)
  const update = jest.fn().mockImplementation(({ data }: any) => ({ ...row, ...data }))
  const snapshotCreate = jest.fn().mockResolvedValue({ id: 'snap-1' })
  const auditCreate = jest.fn().mockResolvedValue({})
  const saveVoucher = jest.fn()
  const bookOfEntity = jest.fn().mockReturnValue('fullyu@01')
  const service = new GlVoucherService(
    {
      fgGlVoucher: { findUnique, update },
      fgKingdeeSnapshot: { create: snapshotCreate },
      fgAuditLog: { create: auditCreate },
    } as any,
    { bookOfEntity, saveVoucher } as any,
    {} as any,
  )
  return { service, findUnique, update, snapshotCreate, auditCreate, saveVoucher, bookOfEntity }
}

const OPERATOR = { adminId: 'admin-1', username: 'tester' }

describe('GlVoucherService Kingdee export', () => {
  it('refuses to push a voucher that is not confirmed', async () => {
    const { service, snapshotCreate, saveVoucher } = makeService(voucherRow({ status: 'DRAFT' }))
    await expect(service.exportToKingdee('v1', OPERATOR)).rejects.toThrow('只有已确认或导出失败的凭证可推送金蝶')
    expect(snapshotCreate).not.toHaveBeenCalled()
    expect(saveVoucher).not.toHaveBeenCalled()
  })

  it('refuses to push when the entity book is not mapped', async () => {
    const { service, snapshotCreate, saveVoucher, bookOfEntity } = makeService(voucherRow())
    bookOfEntity.mockReturnValue(null)
    await expect(service.exportToKingdee('v1', OPERATOR)).rejects.toThrow('尚未建立金蝶账簿')
    expect(snapshotCreate).not.toHaveBeenCalled()
    expect(saveVoucher).not.toHaveBeenCalled()
  })

  it('writes the request snapshot before calling Kingdee and marks EXPORTED on success', async () => {
    const { service, snapshotCreate, saveVoucher, update, auditCreate } = makeService(voucherRow())
    saveVoucher.mockResolvedValue({ kingdeeVoucherId: 'K1', kingdeeVoucherNo: '记-0001' })

    const view = await service.exportToKingdee('v1', OPERATOR)

    expect(snapshotCreate).toHaveBeenCalledTimes(1)
    const snapshot = snapshotCreate.mock.calls[0][0].data
    expect(snapshot.period).toBe('2026-12')
    expect(snapshot.bookCode).toBe('fullyu@01')
    expect(snapshot.createdBy).toBe('tester')
    expect(snapshot.payload).toMatchObject({
      voucherNo: 'FU-202612-001',
      action: 'gl_voucher/save',
      request: {
        bookCode: 'fullyu@01',
        voucherWord: '记',
        voucherDate: '2026-12-01',
        currency: 'CNY',
        entries: [
          { summary: '美团结算价进待结算', accountCode: '1012', debit: 533, credit: 0 },
          { summary: '美团团购确认收入', accountCode: '6001', debit: 0, credit: 533 },
        ],
      },
    })
    expect(snapshotCreate.mock.invocationCallOrder[0]).toBeLessThan(
      saveVoucher.mock.invocationCallOrder[0],
    )
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'v1' },
        data: expect.objectContaining({
          status: 'EXPORTED',
          kingdeeVoucherId: 'K1',
          kingdeeVoucherNo: '记-0001',
        }),
      }),
    )
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: 'VOUCHER_EXPORT' }) }),
    )
    expect(view.status).toBe('EXPORTED')
  })

  it('keeps the snapshot and marks FAILED when Kingdee rejects the push', async () => {
    const { service, snapshotCreate, saveVoucher, update, auditCreate } = makeService(voucherRow())
    saveVoucher.mockRejectedValue(new BadRequestException('金蝶接口连接失败：timeout'))

    await expect(service.exportToKingdee('v1', OPERATOR)).rejects.toThrow('金蝶接口连接失败')

    expect(snapshotCreate).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'v1' },
        data: expect.objectContaining({ status: 'FAILED' }),
      }),
    )
    const failedUpdate = update.mock.calls.find((call) => call[0]?.data?.status === 'FAILED')
    expect(failedUpdate?.[0].data.exportError).toContain('金蝶接口连接失败')
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'VOUCHER_EXPORT_FAILED' }),
      }),
    )
  })
})