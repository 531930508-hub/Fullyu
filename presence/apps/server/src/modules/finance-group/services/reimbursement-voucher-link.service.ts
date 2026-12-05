import { BadRequestException, Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'

export type ReimbursementLinkStatus = 'NONE' | 'PARTIAL' | 'LINKED'

type LinkDb = Pick<
  Prisma.TransactionClient,
  'fgReimbursement' | 'fgReimbursementVoucherLink' | 'fgGlVoucher'
>

const EPSILON = 0.005
const COUNTED_VOUCHER_STATUSES = ['CONFIRMED', 'EXPORTED']

@Injectable()
export class ReimbursementVoucherLinkService {
  constructor(private readonly prisma: PrismaService) {}

  async link(input: {
    reimbursementId: string
    voucherId: string
    amount: number
    operator: string
  }): Promise<{ status: ReimbursementLinkStatus; linkedAmount: number; amountAbs: number }> {
    const amount = this.round2(input.amount)
    if (!(amount > 0)) throw new BadRequestException('关联金额必须大于 0')

    return this.prisma.$transaction(async (tx) => {
      const reimbursement = await tx.fgReimbursement.findUnique({
        where: { id: input.reimbursementId },
        select: { id: true },
      })
      if (!reimbursement) throw new BadRequestException('报销记录不存在')
      const voucher = await tx.fgGlVoucher.findUnique({
        where: { id: input.voucherId },
        select: { id: true, status: true },
      })
      if (!voucher) throw new BadRequestException('凭证不存在')
      if (!COUNTED_VOUCHER_STATUSES.includes(voucher.status)) {
        throw new BadRequestException('只有已确认或已导出的凭证才能关联报销')
      }

      await tx.fgReimbursementVoucherLink.create({
        data: {
          reimbursementId: input.reimbursementId,
          voucherId: input.voucherId,
          amount: new Prisma.Decimal(amount.toFixed(2)),
          linkType: 'PARTIAL',
          createdBy: input.operator,
        },
      })
      return this.recalculate(input.reimbursementId, tx)
    })
  }

  async recalculate(
    reimbursementId: string,
    db: LinkDb = this.prisma,
  ): Promise<{ status: ReimbursementLinkStatus; linkedAmount: number; amountAbs: number }> {
    const reimbursement = await db.fgReimbursement.findUnique({
      where: { id: reimbursementId },
      select: { amountAbs: true },
    })
    if (!reimbursement) throw new BadRequestException('报销记录不存在')

    const links = await db.fgReimbursementVoucherLink.findMany({
      where: { reimbursementId },
      select: { amount: true },
    })
    const linkedAmount = this.round2(links.reduce((sum, item) => sum + Number(item.amount), 0))
    const amountAbs = Number(reimbursement.amountAbs)

    let status: ReimbursementLinkStatus = 'NONE'
    if (links.length) {
      if (linkedAmount > amountAbs + EPSILON) {
        throw new BadRequestException(
          `关联金额 ${linkedAmount.toFixed(2)} 超过报销金额 ${amountAbs.toFixed(2)}`,
        )
      }
      status = Math.abs(linkedAmount - amountAbs) <= EPSILON ? 'LINKED' : 'PARTIAL'
    }

    await db.fgReimbursement.update({
      where: { id: reimbursementId },
      data: { voucherStatus: status },
    })
    return { status, linkedAmount, amountAbs }
  }

  async onVoucherConfirmed(voucherId: string): Promise<number> {
    const links = await this.prisma.fgReimbursementVoucherLink.findMany({
      where: { voucherId },
      select: { reimbursementId: true },
    })
    const ids = [...new Set(links.map((link) => link.reimbursementId))]
    for (const id of ids) await this.recalculate(id)
    return ids.length
  }

  async onVoucherVoided(voucherId: string, db: LinkDb = this.prisma): Promise<number> {
    const links = await db.fgReimbursementVoucherLink.findMany({
      where: { voucherId },
      select: { reimbursementId: true },
    })
    if (!links.length) return 0
    await db.fgReimbursementVoucherLink.deleteMany({ where: { voucherId } })
    const ids = [...new Set(links.map((link) => link.reimbursementId))]
    for (const id of ids) await this.recalculate(id, db)
    return ids.length
  }

  private round2(value: number): number {
    if (!Number.isFinite(value)) throw new BadRequestException('关联金额格式无效')
    return Math.round((value + Number.EPSILON) * 100) / 100
  }
}