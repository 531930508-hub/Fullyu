import { BadRequestException, Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'
import { EMPLOYEE_REIMBURSEMENT_WHERE, advanceNameOf, advanceNameWhere } from './reimbursement-scope'

const EPSILON = 0.005
const SETTLEABLE_STATUSES = ['UNPAID', 'TO_CONFIRM']

export interface SettleInput {
  date: string
  payerCode: string
  payeeName: string
  payeeUserId?: string
  reimbursementIds: string[]
  amount: number
  bankSerialNo?: string
  remark?: string
}

@Injectable()
export class ReimbursementSettlementService {
  constructor(private readonly prisma: PrismaService) {}

  async employeeSummary() {
    const rows = await this.prisma.fgReimbursement.findMany({
      where: {
        AND: [
          EMPLOYEE_REIMBURSEMENT_WHERE,
          { paymentStatus: { in: SETTLEABLE_STATUSES as any } },
        ],
      },
      orderBy: { date: 'asc' },
    })
    const settledIds = await this.settledIds(rows.map((row) => row.id))

    const groups = new Map<
      string,
      {
        name: string
        count: number
        amount: number
        missingInvoice: number
        payerCodes: Set<string>
        payerNames: Set<string>
        oldestDate: Date | null
        latestDate: Date | null
      }
    >()
    for (const row of rows) {
      if (settledIds.has(row.id)) continue
      const name = advanceNameOf(row)
      if (!name) continue
      let group = groups.get(name)
      if (!group) {
        group = {
          name,
          count: 0,
          amount: 0,
          missingInvoice: 0,
          payerCodes: new Set(),
          payerNames: new Set(),
          oldestDate: null,
          latestDate: null,
        }
        groups.set(name, group)
      }
      const amount = Number(row.amountAbs)
      group.count += 1
      group.amount = this.round2(group.amount + amount)
      if (row.invoiceStatus === 'MISSING') group.missingInvoice += 1
      if (row.payerCode) group.payerCodes.add(row.payerCode)
      if (row.payerName) group.payerNames.add(row.payerName)
      const date = new Date(row.date)
      if (!group.oldestDate || date < group.oldestDate) group.oldestDate = date
      if (!group.latestDate || date > group.latestDate) group.latestDate = date
    }

    const employees = [...groups.values()]
      .map((group) => ({
        name: group.name,
        count: group.count,
        amount: this.round2(group.amount),
        missingInvoice: group.missingInvoice,
        payerCodes: [...group.payerCodes].sort(),
        payerNames: [...group.payerNames],
        oldestDate: group.oldestDate,
        latestDate: group.latestDate,
      }))
      .sort((a, b) => b.amount - a.amount)

    return {
      totalCount: employees.reduce((sum, item) => sum + item.count, 0),
      totalAmount: this.round2(employees.reduce((sum, item) => sum + item.amount, 0)),
      missingInvoice: employees.reduce((sum, item) => sum + item.missingInvoice, 0),
      employeeCount: employees.length,
      employees,
    }
  }

  async settleCandidates(params: { payeeName: string; payerCode?: string; month?: string }) {
    const payeeName = (params.payeeName || '').trim()
    if (!payeeName) throw new BadRequestException('请选择垫资人')
    const conditions: Prisma.FgReimbursementWhereInput[] = [
      EMPLOYEE_REIMBURSEMENT_WHERE,
      { paymentStatus: { in: SETTLEABLE_STATUSES as any } },
      advanceNameWhere(payeeName),
    ]
    if (params.payerCode) conditions.push({ payerCode: params.payerCode })
    if (params.month) conditions.push({ month: params.month })
    const rows = await this.prisma.fgReimbursement.findMany({
      where: { AND: conditions },
      orderBy: { date: 'asc' },
      take: 500,
    })
    const settledIds = await this.settledIds(rows.map((row) => row.id))
    const items = rows
      .filter((row) => !settledIds.has(row.id))
      .map((row) => ({
        id: row.id,
        sourceTable: row.sourceTable,
        sourceNo: row.sourceNo,
        date: row.date,
        month: row.month,
        item: row.item,
        advanceName: advanceNameOf(row),
        attributionEntityCode: row.attributionEntityCode,
        payerCode: row.payerCode,
        payerName: row.payerName,
        amountAbs: Number(row.amountAbs),
        paymentStatus: row.paymentStatus,
        invoiceStatus: row.invoiceStatus,
        invoiceNo: row.invoiceNo,
      }))
    return {
      payeeName,
      count: items.length,
      totalAmount: this.round2(items.reduce((sum, item) => sum + item.amountAbs, 0)),
      items,
    }
  }

  async settle(input: SettleInput, operator: { adminId: string; username: string }) {
    const payeeName = (input.payeeName || '').trim()
    if (!payeeName) throw new BadRequestException('请选择垫资人')
    const payerCode = (input.payerCode || '').trim()
    if (!payerCode) throw new BadRequestException('请选择付款主体')
    const date = this.parseBizDate(input.date)
    if (!date) throw new BadRequestException('请填写真实的银行支付日期')
    const ids = [...new Set((input.reimbursementIds || []).map((id) => String(id || '').trim()).filter(Boolean))]
    if (!ids.length) throw new BadRequestException('请选择至少一笔报销')
    if (ids.length > 500) throw new BadRequestException('单批结算不能超过 500 笔')
    const amount = this.round2(Number(input.amount))
    if (!(amount > 0)) throw new BadRequestException('结算金额必须大于 0')

    const rows = await this.prisma.fgReimbursement.findMany({ where: { id: { in: ids } } })
    if (rows.length !== ids.length) throw new BadRequestException('部分报销记录不存在，请刷新后重试')
    const settledIds = await this.settledIds(ids)
    for (const row of rows) {
      if (advanceNameOf(row) !== payeeName) {
        throw new BadRequestException(`报销「${row.item}」不属于垫资人「${payeeName}」`)
      }
      if ((row.payerCode || '') !== payerCode) {
        throw new BadRequestException(`报销「${row.item}」不属于付款主体 ${payerCode}`)
      }
      if (row.direction !== 'EXPENSE') throw new BadRequestException(`报销「${row.item}」不是支出`)
      if (row.paymentStatus === 'PAID') throw new BadRequestException(`报销「${row.item}」已支付，不能重复结算`)
      if (!SETTLEABLE_STATUSES.includes(row.paymentStatus as any)) {
        throw new BadRequestException(`报销「${row.item}」当前状态不可结算`)
      }
      if (settledIds.has(row.id)) throw new BadRequestException(`报销「${row.item}」已结算，不能重复结算`)
    }
    const total = this.round2(rows.reduce((sum, row) => sum + Number(row.amountAbs), 0))
    if (Math.abs(total - amount) > EPSILON) {
      throw new BadRequestException(
        `实付金额 ${amount.toFixed(2)} 与所选报销合计 ${total.toFixed(2)} 不一致`,
      )
    }
    if (input.payeeUserId) {
      const user = await this.prisma.adminUser.findFirst({
        where: { id: input.payeeUserId, isActive: true },
        select: { id: true },
      })
      if (!user) throw new BadRequestException('垫资员工不存在或已停用')
    }

    const month = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
    const payerName = rows.find((row) => row.payerName)?.payerName || null
    const bankSerialNo = (input.bankSerialNo || '').trim() || null

    const settlement = await this.prisma.$transaction(async (tx) => {
      const created = await tx.fgReimbursementSettlement.create({
        data: {
          date,
          month,
          payerCode,
          payerName,
          payeeUserId: input.payeeUserId || null,
          payeeName,
          amount: new Prisma.Decimal(amount.toFixed(2)),
          bankSerialNo,
          remark: (input.remark || '').trim() || null,
          createdBy: operator.username,
        },
      })
      await tx.fgReimbursementSettlementItem.createMany({
        data: rows.map((row) => ({
          settlementId: created.id,
          reimbursementId: row.id,
          amount: new Prisma.Decimal(Number(row.amountAbs).toFixed(2)),
          prevSnapshot: {
            paymentStatus: row.paymentStatus,
            bankAmount: row.bankAmount == null ? null : Number(row.bankAmount),
            bankTime: row.bankTime ? new Date(row.bankTime).toISOString() : null,
            bankCounterparty: row.bankCounterparty,
            payeeType: row.payeeType,
            payeeName: row.payeeName,
            payeeUserId: row.payeeUserId,
          } as Prisma.InputJsonValue,
        })),
      })
      for (const row of rows) {
        const data: Prisma.FgReimbursementUpdateInput = {
          paymentStatus: 'PAID',
          bankAmount: new Prisma.Decimal(Number(row.amountAbs).toFixed(2)),
          bankTime: date,
          bankCounterparty: payeeName,
        }
        if (row.payeeType === 'UNKNOWN') {
          data.payeeType = 'EMPLOYEE'
          data.payeeName = payeeName
          if (input.payeeUserId) data.payeeUserId = input.payeeUserId
        }
        await tx.fgReimbursement.update({ where: { id: row.id }, data })
      }
      await tx.fgAuditLog.create({
        data: {
          action: 'REIMB_SETTLEMENT_CREATE',
          objectType: 'REIMBURSEMENT_SETTLEMENT',
          objectId: created.id,
          beforeJson: Prisma.JsonNull,
          afterJson: {
            payeeName,
            payerCode,
            date: input.date,
            amount,
            bankSerialNo,
            reimbursementIds: ids,
          } as Prisma.InputJsonValue,
          operatorId: operator.adminId,
          operatorName: operator.username,
        },
      })
      return created
    }).catch((error) => {
      // 并发的第二笔结算会撞结算明细的 reimbursement_id 唯一键
      if ((error as { code?: string })?.code === 'P2002') {
        throw new BadRequestException('部分报销已被结算，请刷新后重试')
      }
      throw error
    })

    return {
      id: settlement.id,
      date,
      month,
      payerCode,
      payerName,
      payeeName,
      amount,
      count: rows.length,
      bankSerialNo,
    }
  }

  async settlements(params: { month?: string; payeeName?: string; page?: number; pageSize?: number }) {
    const page = Math.max(1, Number(params.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 20))
    const where: Prisma.FgReimbursementSettlementWhereInput = {}
    if (params.month) where.month = params.month
    if (params.payeeName) where.payeeName = params.payeeName
    const [total, rows] = await Promise.all([
      this.prisma.fgReimbursementSettlement.count({ where }),
      this.prisma.fgReimbursementSettlement.findMany({
        where,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ])
    const items = rows.length
      ? await this.prisma.fgReimbursementSettlementItem.findMany({
          where: { settlementId: { in: rows.map((row) => row.id) } },
        })
      : []
    const reimbIds = items.map((item) => item.reimbursementId)
    const reimbursements = reimbIds.length
      ? await this.prisma.fgReimbursement.findMany({
          where: { id: { in: reimbIds } },
          select: {
            id: true,
            sourceTable: true,
            sourceNo: true,
            date: true,
            month: true,
            item: true,
            amountAbs: true,
            invoiceStatus: true,
          },
        })
      : []
    const reimbMap = new Map(reimbursements.map((row) => [row.id, row]))
    return {
      total,
      page,
      pageSize,
      items: rows.map((row) => ({
        id: row.id,
        date: row.date,
        month: row.month,
        payerCode: row.payerCode,
        payerName: row.payerName,
        payeeUserId: row.payeeUserId,
        payeeName: row.payeeName,
        amount: Number(row.amount),
        bankSerialNo: row.bankSerialNo,
        remark: row.remark,
        createdBy: row.createdBy,
        createdAt: row.createdAt,
        items: items
          .filter((item) => item.settlementId === row.id)
          .map((item) => ({
            id: item.id,
            reimbursementId: item.reimbursementId,
            amount: Number(item.amount),
            reimbursement: reimbMap.get(item.reimbursementId) || null,
          })),
      })),
    }
  }

  async voidSettlement(id: string, operator: { adminId: string; username: string }) {
    const settlement = await this.prisma.fgReimbursementSettlement.findUnique({ where: { id } })
    if (!settlement) throw new BadRequestException('结算批次不存在')
    const items = await this.prisma.fgReimbursementSettlementItem.findMany({
      where: { settlementId: id },
    })
    await this.prisma.$transaction(async (tx) => {
      for (const item of items) {
        const snapshot = (item.prevSnapshot || {}) as Record<string, any>
        await tx.fgReimbursement.update({
          where: { id: item.reimbursementId },
          data: {
            paymentStatus: (snapshot.paymentStatus || 'UNPAID') as any,
            bankAmount:
              snapshot.bankAmount == null
                ? null
                : new Prisma.Decimal(Number(snapshot.bankAmount).toFixed(2)),
            bankTime: snapshot.bankTime ? new Date(snapshot.bankTime) : null,
            bankCounterparty: snapshot.bankCounterparty ?? null,
            payeeType: (snapshot.payeeType || 'UNKNOWN') as any,
            payeeName: snapshot.payeeName ?? null,
            payeeUserId: snapshot.payeeUserId ?? null,
          },
        })
      }
      await tx.fgReimbursementSettlementItem.deleteMany({ where: { settlementId: id } })
      await tx.fgReimbursementSettlement.delete({ where: { id } })
      await tx.fgAuditLog.create({
        data: {
          action: 'REIMB_SETTLEMENT_VOID',
          objectType: 'REIMBURSEMENT_SETTLEMENT',
          objectId: id,
          beforeJson: {
            payeeName: settlement.payeeName,
            payerCode: settlement.payerCode,
            amount: Number(settlement.amount),
            date: settlement.date,
            reimbursementIds: items.map((item) => item.reimbursementId),
          } as Prisma.InputJsonValue,
          afterJson: Prisma.JsonNull,
          operatorId: operator.adminId,
          operatorName: operator.username,
        },
      })
    })
    return { ok: true }
  }

  private async settledIds(reimbursementIds: string[]): Promise<Set<string>> {
    if (!reimbursementIds.length) return new Set()
    const items = await this.prisma.fgReimbursementSettlementItem.findMany({
      where: { reimbursementId: { in: reimbursementIds } },
      select: { reimbursementId: true },
    })
    return new Set(items.map((item) => item.reimbursementId))
  }

  private parseBizDate(value: string): Date | null {
    const match = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (!match) return null
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    return Number.isNaN(date.getTime()) ? null : date
  }

  private round2(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100
  }
}