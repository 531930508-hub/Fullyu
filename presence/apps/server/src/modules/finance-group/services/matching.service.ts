import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { FgMatchType, Prisma } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'
import { isInternalCounterparty } from './supplier.service'

const DAY = 86_400_000
const EPS = 0.01

const TYPE_PAIRS: Record<FgMatchType, Array<[string, string]>> = {
  REIMB_BANK: [['REIMBURSEMENT', 'BANK'], ['BANK', 'REIMBURSEMENT']],
  INVOICE_REIMB: [['INVOICE', 'REIMBURSEMENT'], ['REIMBURSEMENT', 'INVOICE']],
  INVOICE_BANK: [['INVOICE', 'BANK'], ['BANK', 'INVOICE']],
  SUPPLIER_INVOICE: [['SUPPLIER', 'INVOICE'], ['INVOICE', 'SUPPLIER']],
  INTERNAL: [['BANK', 'BANK']],
}

export interface MatchObject {
  type: string
  id: string
  date: string | null
  amount: number
  remaining: number
  title: string
  subtitle: string
  meta: Record<string, any>
}

type MatchItemInput = {
  leftType: string
  leftId: string
  rightType: string
  rightId: string
  amount: number
  note?: string
}

@Injectable()
export class MatchingService {
  constructor(private readonly prisma: PrismaService) {}

  async list(params: {
    type?: FgMatchType
    status?: string
    page?: number
    pageSize?: number
    leftType?: string
    leftId?: string
    rightType?: string
    rightId?: string
    rule?: string
    keyword?: string
    confidenceMin?: number
    createdBy?: string
  }) {
    const page = Math.max(1, Number(params.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 20))
    const where: Prisma.FgMatchBatchWhereInput = {}
    if (params.type) where.type = params.type
    if (params.status) where.status = params.status as any
    if (params.rule) where.note = { contains: params.rule }
    if (params.createdBy) where.createdBy = params.createdBy
    if (params.confidenceMin != null && Number.isFinite(Number(params.confidenceMin))) {
      where.confidence = { gte: Number(params.confidenceMin) }
    }
    if (params.keyword) {
      where.OR = [
        { note: { contains: params.keyword } },
        { createdBy: { contains: params.keyword } },
        { confirmedBy: { contains: params.keyword } },
      ]
    }

    if (params.leftId || params.rightId) {
      const conditions: Prisma.FgMatchItemWhereInput[] = []
      if (params.leftId) conditions.push({ leftType: params.leftType || undefined, leftId: params.leftId })
      if (params.rightId) conditions.push({ rightType: params.rightType || undefined, rightId: params.rightId })
      const itemRows = await this.prisma.fgMatchItem.findMany({
        where: { AND: conditions },
        select: { batchId: true },
      })
      const ids = [...new Set(itemRows.map((i) => i.batchId))]
      if (!ids.length) {
        return { items: [], total: 0, page, pageSize, summary: await this.summary() }
      }
      where.id = { in: ids }
    }

    const [total, batches] = await Promise.all([
      this.prisma.fgMatchBatch.count({ where }),
      this.prisma.fgMatchBatch.findMany({
        where,
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ])
    const items = await this.enrichBatches(batches)
    return { items, total, page, pageSize, summary: await this.summary() }
  }

  async get(id: string) {
    const batch = await this.prisma.fgMatchBatch.findUnique({ where: { id } })
    if (!batch) return null
    const [item] = await this.enrichBatches([batch])
    return item
  }

  async summary() {
    const rows = await this.prisma.fgMatchBatch.groupBy({
      by: ['type', 'status'],
      _count: { _all: true },
    })
    return rows.map((r) => ({ type: r.type, status: r.status, count: r._count._all }))
  }

  async candidates(params: {
    type: FgMatchType
    leftType: string
    leftId: string
    rightType?: string
    days?: number
    keyword?: string
    amountMin?: number
    amountMax?: number
  }) {
    if (!TYPE_PAIRS[params.type]) throw new BadRequestException(`不支持的勾稽类型：${params.type}`)
    const anchor = await this.loadOne(params.leftType, params.leftId)
    if (!anchor) throw new NotFoundException('勾稽对象不存在')
    const rightType = params.rightType || this.oppositeType(params.type, params.leftType)
    const items = await this.findCandidates(params.type, anchor, rightType, params)
    return { anchor, rightType, items }
  }

  async create(
    dto: { type: FgMatchType; items: MatchItemInput[]; note?: string },
    operator: { adminId: string; username: string },
  ) {
    if (!TYPE_PAIRS[dto.type]) throw new BadRequestException(`不支持的勾稽类型：${dto.type}`)
    if (!dto.items?.length) throw new BadRequestException('至少需要一条勾稽明细')
    const items = dto.items.map((i) => ({
      leftType: String(i.leftType || ''),
      leftId: String(i.leftId || ''),
      rightType: String(i.rightType || ''),
      rightId: String(i.rightId || ''),
      amount: Number(i.amount),
      note: i.note || null,
    }))
    for (const item of items) {
      if (!item.leftId || !item.rightId) throw new BadRequestException('勾稽对象不能为空')
      if (!TYPE_PAIRS[dto.type].some(([l, r]) => l === item.leftType && r === item.rightType)) {
        throw new BadRequestException(`勾稽方向不匹配：${item.leftType} → ${item.rightType}`)
      }
      if (!Number.isFinite(item.amount) || item.amount <= 0) {
        throw new BadRequestException('勾稽金额必须大于 0')
      }
    }
    const keys = new Set<string>()
    for (const item of items) {
      const key = `${item.leftType}:${item.leftId}:${item.rightType}:${item.rightId}`
      if (keys.has(key)) throw new BadRequestException('同一组对象存在重复勾稽明细')
      keys.add(key)
    }

    const totals = new Map<string, number>()
    const used = new Map<string, number>()
    for (const item of items) {
      for (const [type, id] of [[item.leftType, item.leftId], [item.rightType, item.rightId]] as const) {
        const key = `${type}:${id}`
        if (!totals.has(key)) {
          const obj = await this.loadOne(type, id)
          if (!obj) throw new BadRequestException(`勾稽对象不存在：${type} ${id}`)
          totals.set(key, obj.amount)
        }
        used.set(key, (used.get(key) || 0) + item.amount)
      }
    }
    for (const [key, sum] of used) {
      const total = totals.get(key) ?? 0
      if (total > 0 && sum > total + EPS) {
        throw new BadRequestException(`勾稽金额超过对象金额：${key}（${sum.toFixed(2)} > ${total.toFixed(2)}）`)
      }
    }

    const batch = await this.prisma.$transaction(async (tx) => {
      const created = await tx.fgMatchBatch.create({
        data: {
          type: dto.type,
          status: 'SUGGESTED',
          note: dto.note || null,
          createdBy: operator.username,
        },
      })
      for (const item of items) {
        await tx.fgMatchItem.create({
          data: {
            batchId: created.id,
            leftType: item.leftType,
            leftId: item.leftId,
            rightType: item.rightType,
            rightId: item.rightId,
            amount: new Prisma.Decimal(item.amount),
            note: item.note,
          },
        })
      }
      await tx.fgAuditLog.create({
        data: {
          action: 'MATCH_SUGGEST',
          objectType: 'MATCH_BATCH',
          objectId: created.id,
          afterJson: { type: dto.type, items: items.length } as Prisma.InputJsonValue,
          operatorId: operator.adminId,
          operatorName: operator.username,
        },
      })
      return created
    })
    return this.get(batch.id)
  }

  async confirm(id: string, operator: { adminId: string; username: string }) {
    const batch = await this.prisma.fgMatchBatch.findUnique({ where: { id } })
    if (!batch) throw new NotFoundException('勾稽批次不存在')
    if (batch.status === 'CONFIRMED') return this.get(id)
    const items = await this.prisma.fgMatchItem.findMany({ where: { batchId: id } })
    await this.prisma.$transaction([
      this.prisma.fgMatchBatch.update({
        where: { id },
        data: { status: 'CONFIRMED', confirmedBy: operator.username, confirmedAt: new Date() },
      }),
      this.prisma.fgAuditLog.create({
        data: {
          action: 'MATCH_CONFIRM',
          objectType: 'MATCH_BATCH',
          objectId: id,
          beforeJson: { status: batch.status } as Prisma.InputJsonValue,
          afterJson: { status: 'CONFIRMED', items: items.length } as Prisma.InputJsonValue,
          operatorId: operator.adminId,
          operatorName: operator.username,
        },
      }),
    ])
    await this.recompute(items)
    return this.get(id)
  }

  async reject(id: string, operator: { adminId: string; username: string }) {
    const batch = await this.prisma.fgMatchBatch.findUnique({ where: { id } })
    if (!batch) throw new NotFoundException('勾稽批次不存在')
    const items = await this.prisma.fgMatchItem.findMany({ where: { batchId: id } })
    await this.prisma.$transaction([
      this.prisma.fgMatchBatch.update({
        where: { id },
        data: { status: 'REJECTED', confirmedBy: operator.username, confirmedAt: new Date() },
      }),
      this.prisma.fgAuditLog.create({
        data: {
          action: 'MATCH_REJECT',
          objectType: 'MATCH_BATCH',
          objectId: id,
          beforeJson: { status: batch.status } as Prisma.InputJsonValue,
          afterJson: { status: 'REJECTED' } as Prisma.InputJsonValue,
          operatorId: operator.adminId,
          operatorName: operator.username,
        },
      }),
    ])
    await this.recompute(items)
    return this.get(id)
  }

  async remove(id: string, operator: { adminId: string; username: string }) {
    const batch = await this.prisma.fgMatchBatch.findUnique({ where: { id } })
    if (!batch) throw new NotFoundException('勾稽批次不存在')
    if (batch.status === 'CONFIRMED') throw new BadRequestException('已确认的勾稽不能直接删除，请撤销后处理')
    const items = await this.prisma.fgMatchItem.findMany({ where: { batchId: id } })
    await this.prisma.$transaction([
      this.prisma.fgMatchItem.deleteMany({ where: { batchId: id } }),
      this.prisma.fgMatchBatch.delete({ where: { id } }),
      this.prisma.fgAuditLog.create({
        data: {
          action: 'MATCH_DELETE',
          objectType: 'MATCH_BATCH',
          objectId: id,
          beforeJson: { type: batch.type, status: batch.status } as Prisma.InputJsonValue,
          operatorId: operator.adminId,
          operatorName: operator.username,
        },
      }),
    ])
    await this.recompute(items)
    return { ok: true }
  }

  async undo(id: string, operator: { adminId: string; username: string }, reason?: string) {
    const batch = await this.prisma.fgMatchBatch.findUnique({ where: { id } })
    if (!batch) throw new NotFoundException('勾稽批次不存在')
    if (batch.status !== 'CONFIRMED') throw new BadRequestException('只有已确认的勾稽可以撤销')
    const items = await this.prisma.fgMatchItem.findMany({ where: { batchId: id } })
    const suffix = `\n[撤销] ${operator.username}${reason ? `：${reason}` : ''}`
    await this.prisma.$transaction([
      this.prisma.fgMatchBatch.update({
        where: { id },
        data: {
          status: 'REJECTED',
          note: `${batch.note || ''}${suffix}`.trim(),
          confirmedBy: operator.username,
          confirmedAt: new Date(),
        },
      }),
      this.prisma.fgAuditLog.create({
        data: {
          action: 'MATCH_UNDO',
          objectType: 'MATCH_BATCH',
          objectId: id,
          beforeJson: { status: batch.status, note: batch.note } as Prisma.InputJsonValue,
          afterJson: { status: 'REJECTED', reason: reason || '' } as Prisma.InputJsonValue,
          operatorId: operator.adminId,
          operatorName: operator.username,
        },
      }),
    ])
    await this.recompute(items)
    return this.get(id)
  }

  async bulkConfirm(ids: string[], operator: { adminId: string; username: string }) {
    const uniqueIds = [...new Set((ids || []).filter(Boolean))]
    if (!uniqueIds.length) throw new BadRequestException('请选择要确认的勾稽建议')
    const batches = await this.prisma.fgMatchBatch.findMany({
      where: { id: { in: uniqueIds }, status: 'SUGGESTED' },
      select: { id: true, type: true },
    })
    if (!batches.length) return { confirmed: 0 }
    const batchIds = batches.map((batch) => batch.id)
    const items = await this.prisma.fgMatchItem.findMany({ where: { batchId: { in: batchIds } } })
    const now = new Date()
    await this.prisma.$transaction([
      this.prisma.fgMatchBatch.updateMany({
        where: { id: { in: batchIds }, status: 'SUGGESTED' },
        data: { status: 'CONFIRMED', confirmedBy: operator.username, confirmedAt: now },
      }),
      this.prisma.fgAuditLog.create({
        data: {
          action: 'MATCH_BULK_CONFIRM',
          objectType: 'MATCH_BATCH',
          objectId: 'bulk',
          afterJson: { count: batchIds.length, ids: batchIds } as Prisma.InputJsonValue,
          operatorId: operator.adminId,
          operatorName: operator.username,
        },
      }),
    ])
    await this.recompute(items)
    return { confirmed: batchIds.length }
  }

  async autoSuggest(params: { type?: FgMatchType; limit?: number }) {
    const types = params.type ? [params.type] : (['REIMB_BANK', 'INVOICE_REIMB', 'INTERNAL'] as FgMatchType[])
    const limit = Math.min(500, Math.max(1, Number(params.limit) || 300))
    const results = []
    for (const type of types) {
      if (type === 'REIMB_BANK') results.push(await this.suggestReimbBank(limit))
      else if (type === 'INVOICE_REIMB') results.push(await this.suggestInvoiceReimb(limit))
      else if (type === 'INTERNAL') results.push(await this.suggestInternal(limit))
      else results.push({ type, created: 0, skipped: 0, samples: [], note: '该类型暂只支持手动勾稽' })
    }
    return results
  }

  // ===== 候选与自动建议 =====

  private oppositeType(type: FgMatchType, leftType: string): string {
    if (type === 'INTERNAL') return 'BANK'
    const pair = TYPE_PAIRS[type].find(([l]) => l === leftType)
    return pair ? pair[1] : TYPE_PAIRS[type][0][1]
  }

  private async findCandidates(
    type: FgMatchType,
    anchor: MatchObject,
    rightType: string,
    opts: { days?: number; keyword?: string; amountMin?: number; amountMax?: number },
  ): Promise<Array<MatchObject & { score: number; reasons: string[]; suggestedAmount: number }>> {
    const days = Math.min(180, Math.max(1, Number(opts.days) || (type === 'INTERNAL' ? 7 : 30)))
    const center = anchor.date ? new Date(anchor.date).getTime() : Date.now()
    const from = new Date(center - days * DAY)
    const to = new Date(center + days * DAY)
    let pool: MatchObject[] = []

    if (type === 'REIMB_BANK') {
      if (rightType === 'BANK') {
        pool = await this.bankObjects({
          direction: 'OUT',
          txnDate: { gte: from, lte: to },
        })
      } else {
        pool = await this.reimbObjects({
          direction: { in: ['EXPENSE', 'PAYMENT'] },
          date: { gte: from, lte: to },
        })
      }
    } else if (type === 'INVOICE_REIMB') {
      if (rightType === 'INVOICE') {
        pool = await this.invoiceObjects({ kind: 'INPUT', invoiceDate: { gte: from, lte: to } })
      } else {
        pool = await this.reimbObjects({
          direction: { in: ['EXPENSE', 'PAYMENT'] },
          date: { gte: from, lte: to },
        })
      }
    } else if (type === 'INVOICE_BANK') {
      if (rightType === 'INVOICE') {
        const kind = anchor.meta.direction === 'IN' ? 'OUTPUT' : 'INPUT'
        pool = await this.invoiceObjects({ kind, invoiceDate: { gte: from, lte: to } })
      } else {
        const direction = anchor.meta.kind === 'OUTPUT' ? 'IN' : 'OUT'
        pool = await this.bankObjects({ direction, txnDate: { gte: from, lte: to } })
      }
    } else if (type === 'INTERNAL') {
      pool = await this.bankObjects({
        direction: anchor.meta.direction === 'IN' ? 'OUT' : 'IN',
        txnDate: { gte: from, lte: to },
        NOT: { entityCode: anchor.meta.entityCode },
      } as Prisma.FgBankTxnWhereInput)
    } else if (type === 'SUPPLIER_INVOICE') {
      if (rightType === 'INVOICE') {
        pool = await this.invoiceObjects({
          kind: 'INPUT',
          sellerName: { contains: anchor.meta.name },
        })
      } else {
        const names = await this.prisma.fgSupplier.findMany({
          where: { name: { contains: anchor.meta.sellerName || '' } },
          take: 50,
        })
        pool = names.map((s) => ({
          type: 'SUPPLIER',
          id: s.id,
          date: null,
          amount: 0,
          remaining: 0,
          title: s.name,
          subtitle: s.type,
          meta: { name: s.name, type: s.type },
        }))
      }
    }

    const keyword = (opts.keyword || '').trim()
    const items = pool
      .filter((o) => o.remaining > 0.005)
      .filter((o) => (opts.amountMin == null ? true : o.amount >= opts.amountMin))
      .filter((o) => (opts.amountMax == null ? true : o.amount <= opts.amountMax))
      .filter((o) => {
        if (!keyword) return true
        const text = `${o.title} ${o.subtitle} ${JSON.stringify(o.meta)}`
        return text.includes(keyword)
      })
      .map((o) => {
        const { score, reasons } = this.score(type, anchor, o)
        return {
          ...o,
          score,
          reasons,
          suggestedAmount: Math.min(anchor.remaining, o.remaining),
        }
      })
      .sort((a, b) => b.score - a.score || b.amount - a.amount)

    return items.slice(0, 100)
  }

  private score(type: FgMatchType, a: MatchObject, b: MatchObject): { score: number; reasons: string[] } {
    let score = 0
    const reasons: string[] = []
    const diff = Math.abs(a.amount - b.amount)
    if (diff <= EPS) {
      score += 50
      reasons.push('金额一致')
    } else {
      const ratio = Math.min(a.amount, b.amount) / Math.max(a.amount, b.amount)
      if (ratio >= 0.95) {
        score += 20
        reasons.push('金额接近')
      }
    }
    if (a.date && b.date) {
      const days = Math.abs(new Date(a.date).getTime() - new Date(b.date).getTime()) / DAY
      if (days < 1) {
        score += 20
        reasons.push('同日')
      } else if (days <= 1) {
        score += 15
        reasons.push('相邻日')
      } else if (days <= 3) {
        score += 10
      } else if (days <= 7) {
        score += 5
      }
    }

    if (type === 'REIMB_BANK') {
      const reimb = a.type === 'REIMBURSEMENT' ? a : b
      const bank = a.type === 'BANK' ? a : b
      const handler = String(reimb.meta.handler || '')
      const text = `${bank.meta.counterparty || ''} ${bank.meta.memo || ''}`
      if (handler && text.includes(handler)) {
        score += 30
        reasons.push('银行对方/摘要含经手人')
      }
    }
    if (type === 'INVOICE_REIMB') {
      const inv = a.type === 'INVOICE' ? a : b
      const reimb = a.type === 'REIMBURSEMENT' ? a : b
      if (inv.meta.invoiceNo && reimb.meta.invoiceNo && inv.meta.invoiceNo === reimb.meta.invoiceNo) {
        score += 60
        reasons.push('发票号一致')
      } else if (
        inv.meta.sellerName
        && reimb.meta.sellerName
        && (inv.meta.sellerName.includes(reimb.meta.sellerName) || reimb.meta.sellerName.includes(inv.meta.sellerName))
      ) {
        score += 20
        reasons.push('销方一致')
      }
    }
    if (type === 'INVOICE_BANK') {
      const inv = a.type === 'INVOICE' ? a : b
      const bank = a.type === 'BANK' ? a : b
      const seller = String(inv.meta.sellerName || '')
      const counterparty = String(bank.meta.counterparty || '')
      if (seller && counterparty && (seller.includes(counterparty) || counterparty.includes(seller))) {
        score += 25
        reasons.push('对方名称相近')
      }
    }
    if (type === 'INTERNAL') {
      if (a.meta.entityCode && b.meta.entityCode && a.meta.entityCode !== b.meta.entityCode) {
        score += 10
        reasons.push('不同主体')
      }
      const counterparty = a.meta.counterparty || b.meta.counterparty || ''
      const entityName = a.meta.entityName || b.meta.entityName || ''
      if (counterparty && entityName && counterparty.includes(entityName)) {
        score += 25
        reasons.push('对方为本集团主体')
      }
    }
    return { score, reasons }
  }

  private async suggestReimbBank(limit: number) {
    const rows = await this.prisma.fgReimbursement.findMany({
      where: { direction: { in: ['EXPENSE', 'PAYMENT'] } },
      orderBy: { date: 'asc' },
      take: 3000,
    })
    const pending = await this.pendingIds('REIMB_BANK', 'REIMBURSEMENT')
    let created = 0
    let skipped = 0
    const samples: any[] = []
    for (const row of rows) {
      if (created >= limit) break
      const remaining = Number(row.amountAbs) - Number(row.matchedAmount)
      if (remaining <= EPS) continue
      if (pending.has(row.id)) {
        skipped++
        continue
      }
      const anchor = this.toReimbObject(row)
      const candidates = await this.findCandidates('REIMB_BANK', anchor, 'BANK', { days: 15 })
      const picked: Array<{ obj: MatchObject; amount: number }> = []
      let left = remaining
      for (const cand of candidates) {
        if (left <= EPS) break
        if (cand.score < 30) continue
        const amount = Math.min(left, cand.remaining)
        if (amount <= EPS) continue
        picked.push({ obj: cand, amount })
        left -= amount
      }
      if (!picked.length) {
        skipped++
        continue
      }
      const sum = picked.reduce((s, p) => s + p.amount, 0)
      await this.create(
        {
          type: 'REIMB_BANK',
          note: '系统建议：按金额/日期/经手人匹配',
          items: picked.map((p) => ({
            leftType: 'REIMBURSEMENT',
            leftId: row.id,
            rightType: 'BANK',
            rightId: p.obj.id,
            amount: Number(p.amount.toFixed(2)),
          })),
        },
        { adminId: 'system', username: '系统建议' },
      )
      created++
      if (samples.length < 5) {
        samples.push({
          reimb: `${row.sourceNo} ${row.item}`,
          amount: Number(sum.toFixed(2)),
          banks: picked.length,
        })
      }
    }
    return { type: 'REIMB_BANK', created, skipped, samples }
  }

  private async suggestInvoiceReimb(limit: number) {
    const rows = await this.prisma.fgReimbursement.findMany({
      where: { direction: { in: ['EXPENSE', 'PAYMENT'] } },
      orderBy: { date: 'asc' },
      take: 3000,
    })
    const pending = await this.pendingIds('INVOICE_REIMB', 'REIMBURSEMENT')
    let created = 0
    let skipped = 0
    const samples: any[] = []
    for (const row of rows) {
      if (created >= limit) break
      if (!row.invoiceNo && !row.sellerName) continue
      const remaining = Number(row.amountAbs) - Number(row.matchedAmount)
      if (remaining <= EPS) continue
      if (pending.has(row.id)) {
        skipped++
        continue
      }
      const anchor = this.toReimbObject(row)
      const candidates = await this.findCandidates('INVOICE_REIMB', anchor, 'INVOICE', { days: 60 })
      const exact = row.invoiceNo ? candidates.find((c) => c.meta.invoiceNo === row.invoiceNo) : null
      const best = exact || candidates.find((c) => c.score >= 60)
      if (!best) {
        skipped++
        continue
      }
      await this.create(
        {
          type: 'INVOICE_REIMB',
          note: exact ? '系统建议：发票号一致' : '系统建议：销方与金额匹配',
          items: [{
            leftType: 'REIMBURSEMENT',
            leftId: row.id,
            rightType: 'INVOICE',
            rightId: best.id,
            amount: Number(Math.min(remaining, best.remaining).toFixed(2)),
          }],
        },
        { adminId: 'system', username: '系统建议' },
      )
      created++
      if (samples.length < 5) {
        samples.push({ reimb: row.sourceNo, invoiceNo: row.invoiceNo, amount: Number(remaining.toFixed(2)) })
      }
    }
    return { type: 'INVOICE_REIMB', created, skipped, samples }
  }

  private async suggestInternal(limit: number) {
    const rows = await this.prisma.fgBankTxn.findMany({
      where: { direction: 'OUT' },
      orderBy: { txnDate: 'asc' },
      take: 3000,
    })
    const pending = await this.pendingIds('INTERNAL', 'BANK')
    let created = 0
    let skipped = 0
    const samples: any[] = []
    for (const row of rows) {
      if (created >= limit) break
      if (!isInternalCounterparty(row.counterpartyName)) continue
      const remaining = Number(row.amount) - Number(row.matchedAmount)
      if (remaining <= EPS) continue
      if (pending.has(row.id)) {
        skipped++
        continue
      }
      const anchor = this.toBankObject(row)
      const candidates = await this.findCandidates('INTERNAL', anchor, 'BANK', { days: 7 })
      const match = candidates.find((c) => c.meta.entityCode !== row.entityCode && Math.abs(c.amount - Number(row.amount)) <= EPS && c.remaining > 0)
      if (!match) {
        skipped++
        continue
      }
      await this.create(
        {
          type: 'INTERNAL',
          note: '系统建议：内部往来同额收支',
          items: [{
            leftType: 'BANK',
            leftId: row.id,
            rightType: 'BANK',
            rightId: match.id,
            amount: Number(Math.min(remaining, match.remaining).toFixed(2)),
          }],
        },
        { adminId: 'system', username: '系统建议' },
      )
      created++
      if (samples.length < 5) {
        samples.push({ out: row.counterpartyName, amount: Number(row.amount), entity: row.entityCode })
      }
    }
    return { type: 'INTERNAL', created, skipped, samples }
  }

  private async pendingIds(type: FgMatchType, leftType: string): Promise<Set<string>> {
    const batches = await this.prisma.fgMatchBatch.findMany({
      where: { type, status: 'SUGGESTED' },
      select: { id: true },
    })
    if (!batches.length) return new Set()
    const items = await this.prisma.fgMatchItem.findMany({
      where: { batchId: { in: batches.map((b) => b.id) }, leftType },
      select: { leftId: true },
    })
    return new Set(items.map((i) => i.leftId))
  }

  // ===== 对象加载 =====

  private async enrichBatches(batches: any[]) {
    if (!batches.length) return []
    const items = await this.prisma.fgMatchItem.findMany({
      where: { batchId: { in: batches.map((b) => b.id) } },
      orderBy: { createdAt: 'asc' },
    })
    const idsByType = new Map<string, Set<string>>()
    for (const item of items) {
      for (const [type, id] of [[item.leftType, item.leftId], [item.rightType, item.rightId]] as const) {
        if (!idsByType.has(type)) idsByType.set(type, new Set())
        idsByType.get(type)!.add(id)
      }
    }
    const maps = new Map<string, Map<string, MatchObject>>()
    for (const [type, ids] of idsByType) {
      maps.set(type, await this.loadMap(type, [...ids]))
    }
    return batches.map((batch) => ({
      ...batch,
      items: items
        .filter((i) => i.batchId === batch.id)
        .map((i) => ({
          ...i,
          amount: Number(i.amount),
          left: maps.get(i.leftType)?.get(i.leftId) ?? null,
          right: maps.get(i.rightType)?.get(i.rightId) ?? null,
        })),
    }))
  }

  private async loadOne(type: string, id: string): Promise<MatchObject | null> {
    const map = await this.loadMap(type, [id])
    return map.get(id) ?? null
  }

  private async loadMap(type: string, ids: string[]): Promise<Map<string, MatchObject>> {
    const map = new Map<string, MatchObject>()
    if (!ids.length) return map
    if (type === 'BANK') {
      const rows = await this.prisma.fgBankTxn.findMany({ where: { id: { in: ids } } })
      rows.forEach((r) => map.set(r.id, this.toBankObject(r)))
    } else if (type === 'REIMBURSEMENT') {
      const rows = await this.prisma.fgReimbursement.findMany({ where: { id: { in: ids } } })
      rows.forEach((r) => map.set(r.id, this.toReimbObject(r)))
    } else if (type === 'INVOICE') {
      const rows = await this.prisma.fgInvoice.findMany({ where: { id: { in: ids } } })
      rows.forEach((r) => map.set(r.id, this.toInvoiceObject(r)))
    } else if (type === 'REIMB_PAYMENT') {
      const rows = await this.prisma.fgReimbursementPayment.findMany({ where: { id: { in: ids } } })
      rows.forEach((r) => map.set(r.id, {
        type: 'REIMB_PAYMENT',
        id: r.id,
        date: r.date.toISOString(),
        amount: Number(r.amount),
        remaining: Number(r.amount) - Number(r.matchedAmount),
        title: r.payerName || r.sourceNo,
        subtitle: r.remark || r.sourceTable,
        meta: { sourceNo: r.sourceNo, payerCode: r.payerCode, bankTime: r.bankTime, bankCounterparty: r.bankCounterparty },
      }))
    } else if (type === 'SUPPLIER') {
      const rows = await this.prisma.fgSupplier.findMany({ where: { id: { in: ids } } })
      rows.forEach((r) => map.set(r.id, {
        type: 'SUPPLIER',
        id: r.id,
        date: null,
        amount: 0,
        remaining: 0,
        title: r.name,
        subtitle: r.type,
        meta: { name: r.name, type: r.type, relatedParty: r.isRelatedParty },
      }))
    }
    return map
  }

  private toBankObject(r: any): MatchObject {
    return {
      type: 'BANK',
      id: r.id,
      date: r.txnDate?.toISOString() ?? null,
      amount: Number(r.amount),
      remaining: Number(r.amount) - Number(r.matchedAmount),
      title: r.counterpartyName,
      subtitle: `${r.entityName}${r.storeName ? ` · ${r.storeName}` : ''} · ${r.direction === 'IN' ? '收入' : '支出'}`,
      meta: {
        entityCode: r.entityCode,
        entityName: r.entityName,
        direction: r.direction,
        counterparty: r.counterpartyName,
        memo: r.memo,
        txnType: r.txnType,
        serialNo: r.serialNo,
      },
    }
  }

  private toReimbObject(r: any): MatchObject {
    return {
      type: 'REIMBURSEMENT',
      id: r.id,
      date: r.date?.toISOString() ?? null,
      amount: Number(r.amountAbs),
      remaining: Number(r.amountAbs) - Number(r.matchedAmount),
      title: r.item,
      subtitle: `${r.sourceNo} · ${r.handler || ''} · ${r.payerName || ''}`,
      meta: {
        sourceTable: r.sourceTable,
        sourceNo: r.sourceNo,
        handler: r.handler,
        direction: r.direction,
        invoiceNo: r.invoiceNo,
        sellerName: r.sellerName,
        payerCode: r.payerCode,
        payerName: r.payerName,
      },
    }
  }

  private toInvoiceObject(r: any): MatchObject {
    return {
      type: 'INVOICE',
      id: r.id,
      date: r.invoiceDate?.toISOString() ?? null,
      amount: Number(r.total),
      remaining: Number(r.total) - Number(r.matchedAmount),
      title: r.sellerName,
      subtitle: `${r.kind === 'INPUT' ? '进项' : '销项'} · ${r.invoiceNo} · ${r.entityName}`,
      meta: {
        kind: r.kind,
        invoiceNo: r.invoiceNo,
        sellerName: r.sellerName,
        buyerName: r.buyerName,
        entityCode: r.entityCode,
      },
    }
  }

  private bankObjects(where: Prisma.FgBankTxnWhereInput): Promise<MatchObject[]> {
    return this.prisma.fgBankTxn
      .findMany({ where, orderBy: [{ txnDate: 'desc' }, { id: 'desc' }], take: 500 })
      .then((rows) => rows.map((r) => this.toBankObject(r)))
  }

  private reimbObjects(where: Prisma.FgReimbursementWhereInput): Promise<MatchObject[]> {
    return this.prisma.fgReimbursement
      .findMany({ where, orderBy: [{ date: 'desc' }, { id: 'desc' }], take: 500 })
      .then((rows) => rows.map((r) => this.toReimbObject(r)))
  }

  private invoiceObjects(where: Prisma.FgInvoiceWhereInput): Promise<MatchObject[]> {
    return this.prisma.fgInvoice
      .findMany({ where, orderBy: [{ invoiceDate: 'desc' }, { id: 'desc' }], take: 500 })
      .then((rows) => rows.map((r) => this.toInvoiceObject(r)))
  }

  // ===== 确认/撤销后回写勾稽状态 =====

  private async recompute(items: Array<{ leftType: string; leftId: string; rightType: string; rightId: string }>) {
    const byType = new Map<string, Set<string>>()
    for (const item of items) {
      for (const [type, id] of [[item.leftType, item.leftId], [item.rightType, item.rightId]] as const) {
        if (!byType.has(type)) byType.set(type, new Set())
        byType.get(type)!.add(id)
      }
    }
    await this.refreshObjects(byType)
  }

  async refreshObjects(byType: Map<string, Set<string>>) {
    if (!byType.size) return

    const objectConditions: Prisma.FgMatchItemWhereInput[] = []
    for (const [type, ids] of byType) {
      objectConditions.push({ leftType: type, leftId: { in: [...ids] } })
      objectConditions.push({ rightType: type, rightId: { in: [...ids] } })
    }

    const confirmedBatches = await this.prisma.fgMatchBatch.findMany({
      where: { status: 'CONFIRMED' },
      select: { id: true },
    })
    const confirmedBatchIds = confirmedBatches.map((batch) => batch.id)
    const suggestedBatches = await this.prisma.fgMatchBatch.findMany({
      where: { status: 'SUGGESTED' },
      select: { id: true },
    })
    const suggestedBatchIds = suggestedBatches.map((batch) => batch.id)

    const [confirmedItems, suggestedItems] = await Promise.all([
      confirmedBatchIds.length
        ? this.prisma.fgMatchItem.findMany({
            where: { batchId: { in: confirmedBatchIds }, OR: objectConditions },
          })
        : Promise.resolve([]),
      suggestedBatchIds.length
        ? this.prisma.fgMatchItem.findMany({
            where: { batchId: { in: suggestedBatchIds }, OR: objectConditions },
          })
        : Promise.resolve([]),
    ])

    const confirmedSums = new Map<string, number>()
    for (const item of confirmedItems) {
      for (const [type, id] of [[item.leftType, item.leftId], [item.rightType, item.rightId]] as const) {
        const key = `${type}:${id}`
        confirmedSums.set(key, (confirmedSums.get(key) || 0) + Number(item.amount))
      }
    }
    const suggestedKeys = new Set<string>()
    for (const item of suggestedItems) {
      suggestedKeys.add(`${item.leftType}:${item.leftId}`)
      suggestedKeys.add(`${item.rightType}:${item.rightId}`)
    }

    for (const [type, ids] of byType) {
      await this.applyObjectStatus(type, [...ids], confirmedSums, suggestedKeys)
    }
  }

  private async applyObjectStatus(
    type: string,
    ids: string[],
    confirmedSums: Map<string, number>,
    suggestedKeys: Set<string>,
  ) {
    if (!ids.length) return
    let rows: Array<{ id: string; total: number }> = []
    if (type === 'BANK') {
      const data = await this.prisma.fgBankTxn.findMany({
        where: { id: { in: ids } },
        select: { id: true, amount: true },
      })
      rows = data.map((row) => ({ id: row.id, total: Number(row.amount) }))
    } else if (type === 'REIMBURSEMENT') {
      const data = await this.prisma.fgReimbursement.findMany({
        where: { id: { in: ids } },
        select: { id: true, amountAbs: true },
      })
      rows = data.map((row) => ({ id: row.id, total: Number(row.amountAbs) }))
    } else if (type === 'INVOICE') {
      const data = await this.prisma.fgInvoice.findMany({
        where: { id: { in: ids } },
        select: { id: true, total: true },
      })
      rows = data.map((row) => ({ id: row.id, total: Number(row.total) }))
    } else if (type === 'REIMB_PAYMENT') {
      const data = await this.prisma.fgReimbursementPayment.findMany({
        where: { id: { in: ids } },
        select: { id: true, amount: true },
      })
      rows = data.map((row) => ({ id: row.id, total: Number(row.amount) }))
    }
    if (!rows.length) return

    const full: string[] = []
    const partial: Array<{ id: string; sum: number }> = []
    const suggested: string[] = []
    const unmatched: string[] = []
    for (const row of rows) {
      const sum = confirmedSums.get(`${type}:${row.id}`) || 0
      if (sum > 0.005 && sum >= row.total - EPS) full.push(row.id)
      else if (sum > 0.005) partial.push({ id: row.id, sum: Math.min(row.total, sum) })
      else if (suggestedKeys.has(`${type}:${row.id}`)) suggested.push(row.id)
      else unmatched.push(row.id)
    }

    if (full.length) await this.setFullStatus(type, full)
    if (suggested.length) await this.setSimpleStatus(type, suggested, 'SUGGESTED')
    if (unmatched.length) await this.setSimpleStatus(type, unmatched, 'UNMATCHED')
    for (const row of partial) {
      const data = { matchStatus: 'CONFIRMED' as any, matchedAmount: new Prisma.Decimal(row.sum.toFixed(2)) }
      if (type === 'BANK') await this.prisma.fgBankTxn.update({ where: { id: row.id }, data })
      else if (type === 'REIMBURSEMENT') await this.prisma.fgReimbursement.update({ where: { id: row.id }, data })
      else if (type === 'INVOICE') await this.prisma.fgInvoice.update({ where: { id: row.id }, data })
      else if (type === 'REIMB_PAYMENT') await this.prisma.fgReimbursementPayment.update({ where: { id: row.id }, data })
    }
  }

  private async setFullStatus(type: string, ids: string[]) {
    for (let i = 0; i < ids.length; i += 400) {
      const chunk = ids.slice(i, i + 400)
      if (type === 'BANK') {
        await this.prisma.$executeRaw`UPDATE fg_bank_txn SET match_status = 'SETTLED', matched_amount = amount WHERE id IN (${Prisma.join(chunk)})`
      } else if (type === 'REIMBURSEMENT') {
        await this.prisma.$executeRaw`UPDATE fg_reimbursement SET match_status = 'SETTLED', matched_amount = amount_abs WHERE id IN (${Prisma.join(chunk)})`
      } else if (type === 'INVOICE') {
        await this.prisma.$executeRaw`UPDATE fg_invoice SET match_status = 'SETTLED', matched_amount = total WHERE id IN (${Prisma.join(chunk)})`
      } else if (type === 'REIMB_PAYMENT') {
        await this.prisma.$executeRaw`UPDATE fg_reimbursement_payment SET match_status = 'SETTLED', matched_amount = amount WHERE id IN (${Prisma.join(chunk)})`
      }
    }
  }

  private async setSimpleStatus(type: string, ids: string[], status: 'SUGGESTED' | 'UNMATCHED') {
    const data = { matchStatus: status as any, matchedAmount: new Prisma.Decimal(0) }
    if (type === 'BANK') await this.prisma.fgBankTxn.updateMany({ where: { id: { in: ids } }, data })
    else if (type === 'REIMBURSEMENT') await this.prisma.fgReimbursement.updateMany({ where: { id: { in: ids } }, data })
    else if (type === 'INVOICE') await this.prisma.fgInvoice.updateMany({ where: { id: { in: ids } }, data })
    else if (type === 'REIMB_PAYMENT') await this.prisma.fgReimbursementPayment.updateMany({ where: { id: { in: ids } }, data })
  }
}
