import { BadRequestException } from '@nestjs/common'
import { ReimbursementVoucherLinkService } from '../src/modules/finance-group/services/reimbursement-voucher-link.service'

function makeRepo(amountAbs = 100) {
  const links: Array<{ reimbursementId: string; voucherId: string; amount: number; linkType: string }> = []
  const repo: any = {
    links,
    fgReimbursement: {
      findUnique: jest.fn().mockResolvedValue({ amountAbs }),
      update: jest.fn().mockResolvedValue({}),
    },
    fgReimbursementVoucherLink: {
      findMany: jest.fn().mockImplementation(() => Promise.resolve(links)),
      create: jest
        .fn()
        .mockImplementation(({ data }) => {
          links.push(data)
          return Promise.resolve(data)
        }),
      deleteMany: jest.fn().mockImplementation(({ where }) => {
        for (let i = links.length - 1; i >= 0; i--) {
          if (links[i].voucherId === where.voucherId) links.splice(i, 1)
        }
        return Promise.resolve({ count: 1 })
      }),
    },
    fgGlVoucher: { findUnique: jest.fn() },
  }
  repo.$transaction = jest.fn((cb: (tx: any) => unknown) => cb(repo))
  return repo
}

describe('ReimbursementVoucherLinkService', () => {
  it('marks full and partial reimbursement links', async () => {
    const repo = makeRepo()
    const service = new ReimbursementVoucherLinkService(repo)
    repo.fgReimbursementVoucherLink.findMany.mockResolvedValue([{ amount: 40 }])
    await expect(service.recalculate('r1')).resolves.toMatchObject({ status: 'PARTIAL' })
    expect(repo.fgReimbursement.update).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: { voucherStatus: 'PARTIAL' },
    })

    repo.fgReimbursementVoucherLink.findMany.mockResolvedValue([{ amount: 100 }])
    await expect(service.recalculate('r1')).resolves.toMatchObject({ status: 'LINKED' })
  })

  it('marks unlinked reimbursements as NONE', async () => {
    const repo = makeRepo()
    const service = new ReimbursementVoucherLinkService(repo)
    repo.fgReimbursementVoucherLink.findMany.mockResolvedValue([])
    await expect(service.recalculate('r1')).resolves.toMatchObject({ status: 'NONE', linkedAmount: 0 })
  })

  it('rejects linked amounts above the reimbursement total', async () => {
    const repo = makeRepo(100)
    const service = new ReimbursementVoucherLinkService(repo)
    repo.fgReimbursementVoucherLink.findMany.mockResolvedValue([{ amount: 120 }])
    await expect(service.recalculate('r1')).rejects.toThrow(BadRequestException)
  })

  it('only links confirmed or exported vouchers', async () => {
    const repo = makeRepo()
    const service = new ReimbursementVoucherLinkService(repo)
    repo.fgGlVoucher.findUnique.mockResolvedValue({ id: 'v1', status: 'DRAFT' })
    await expect(
      service.link({ reimbursementId: 'r1', voucherId: 'v1', amount: 50, operator: 'tester' }),
    ).rejects.toThrow('只有已确认或已导出的凭证才能关联报销')
    expect(repo.fgReimbursementVoucherLink.create).not.toHaveBeenCalled()
  })

  it('creates a link for a confirmed voucher and recalculates status', async () => {
    const repo = makeRepo()
    const service = new ReimbursementVoucherLinkService(repo)
    repo.fgGlVoucher.findUnique.mockResolvedValue({ id: 'v1', status: 'CONFIRMED' })
    repo.fgReimbursementVoucherLink.findMany.mockImplementation(() => Promise.resolve(repo.links.slice()))
    await expect(
      service.link({ reimbursementId: 'r1', voucherId: 'v1', amount: 100, operator: 'tester' }),
    ).resolves.toMatchObject({ status: 'LINKED', linkedAmount: 100 })
    expect(repo.fgReimbursementVoucherLink.create).toHaveBeenCalled()
  })

  it('removes links when a voucher is voided and recalculates affected reimbursements', async () => {
    const repo = makeRepo()
    const service = new ReimbursementVoucherLinkService(repo)
    repo.links.push({ reimbursementId: 'r1', voucherId: 'v1', amount: 100, linkType: 'PARTIAL' })
    repo.fgReimbursementVoucherLink.findMany.mockResolvedValueOnce([{ reimbursementId: 'r1' }])
    await expect(service.onVoucherVoided('v1')).resolves.toBe(1)
    expect(repo.fgReimbursementVoucherLink.deleteMany).toHaveBeenCalledWith({ where: { voucherId: 'v1' } })
    expect(repo.fgReimbursement.update).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: { voucherStatus: 'NONE' },
    })
  })
})