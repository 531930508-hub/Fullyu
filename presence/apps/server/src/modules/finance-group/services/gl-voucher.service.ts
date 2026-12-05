import { BadRequestException, Injectable } from '@nestjs/common'
import { FgVoucherSource, Prisma } from '@prisma/client'
import ExcelJS from 'exceljs'
import { PrismaService } from '../../../common/prisma.service'
import { KingdeeService } from './kingdee.service'
import { ReimbursementVoucherLinkService } from './reimbursement-voucher-link.service'
import { resolveTemplateByCode } from './exception-template.util'

export interface VoucherEntryInput {
  summary: string
  accountCode: string
  debit?: number
  credit?: number
  aux?: Record<string, unknown> | null
}

export interface VoucherInput {
  voucherDate: string
  entityCode: string
  bookCode?: string
  voucherWord?: string
  currency?: string
  exchangeRate?: number
  remark?: string
  entries: VoucherEntryInput[]
  sourceType?: 'MANUAL' | 'EXCEPTION'
  sourceId?: string | null
}

interface NormalizedEntry {
  summary: string
  accountCode: string
  accountName: string
  debit: number
  credit: number
  aux: Prisma.InputJsonValue | typeof Prisma.JsonNull | undefined
}

const VOUCHER_WORDS = ['记', '收', '付', '转']

@Injectable()
export class GlVoucherService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly kingdee: KingdeeService,
    private readonly reimbursementLinks: ReimbursementVoucherLinkService,
  ) {}

  async list(params: {
    page?: number
    pageSize?: number
    period?: string
    status?: string
    sourceType?: string
    entityCode?: string
    keyword?: string
  }) {
    const page = Math.max(1, Number(params.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 20))
    const where: Prisma.FgGlVoucherWhereInput = {}
    if (params.period) where.period = params.period
    if (params.status) where.status = params.status as any
    if (params.sourceType) where.sourceType = params.sourceType as any
    if (params.entityCode) where.entityCode = params.entityCode
    if (params.keyword) {
      where.OR = [
        { voucherNo: { contains: params.keyword } },
        { remark: { contains: params.keyword } },
        { kingdeeVoucherNo: { contains: params.keyword } },
      ]
    }
    const [total, rows] = await Promise.all([
      this.prisma.fgGlVoucher.count({ where }),
      this.prisma.fgGlVoucher.findMany({
        where,
        include: { entries: { orderBy: { lineNo: 'asc' } } },
        orderBy: [{ period: 'desc' }, { voucherNo: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ])
    return {
      items: rows.map((row) => this.toView(row)),
      total,
      page,
      pageSize,
    }
  }

  async detail(id: string) {
    const row = await this.prisma.fgGlVoucher.findUnique({
      where: { id },
      include: { entries: { orderBy: { lineNo: 'asc' } } },
    })
    if (!row) return null
    return this.toView(row)
  }

  async create(input: VoucherInput, operator: { adminId: string; username: string }) {
    const prepared = await this.prepareInput(input)
    const voucherNo = await this.nextVoucherNo(prepared.bookCode, prepared.period)
    const row = await this.prisma.fgGlVoucher.create({
      data: {
        voucherNo,
        voucherWord: prepared.voucherWord,
        bookCode: prepared.bookCode,
        entityCode: prepared.entityCode,
        period: prepared.period,
        voucherDate: prepared.voucherDate,
        currency: prepared.currency,
        exchangeRate: new Prisma.Decimal(prepared.exchangeRate.toFixed(6)),
        remark: prepared.remark,
        sourceType: (input.sourceType || 'MANUAL') as FgVoucherSource,
        sourceId: input.sourceId || null,
        totalDebit: new Prisma.Decimal(prepared.totalDebit.toFixed(2)),
        totalCredit: new Prisma.Decimal(prepared.totalCredit.toFixed(2)),
        createdBy: operator.username,
        entries: {
          create: prepared.entries.map((entry, index) => ({
            lineNo: index + 1,
            summary: entry.summary,
            accountCode: entry.accountCode,
            accountName: entry.accountName,
            debit: new Prisma.Decimal(entry.debit.toFixed(2)),
            credit: new Prisma.Decimal(entry.credit.toFixed(2)),
            auxJson: entry.aux,
          })),
        },
      },
      include: { entries: { orderBy: { lineNo: 'asc' } } },
    })
    await this.log(operator, 'VOUCHER_CREATE', row.id, null, {
      voucherNo: row.voucherNo,
      totalDebit: prepared.totalDebit,
    })
    return this.toView(row)
  }

  async update(id: string, input: VoucherInput, operator: { adminId: string; username: string }) {
    const before = await this.prisma.fgGlVoucher.findUnique({ where: { id } })
    if (!before) throw new BadRequestException('凭证不存在')
    if (before.status !== 'DRAFT') throw new BadRequestException('只有暂存凭证可编辑')
    const prepared = await this.prepareInput(input)
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.fgGlVoucherEntry.deleteMany({ where: { voucherId: id } })
      return tx.fgGlVoucher.update({
        where: { id },
        data: {
          voucherWord: prepared.voucherWord,
          bookCode: prepared.bookCode,
          entityCode: prepared.entityCode,
          period: prepared.period,
          voucherDate: prepared.voucherDate,
          currency: prepared.currency,
          exchangeRate: new Prisma.Decimal(prepared.exchangeRate.toFixed(6)),
          remark: prepared.remark,
          totalDebit: new Prisma.Decimal(prepared.totalDebit.toFixed(2)),
          totalCredit: new Prisma.Decimal(prepared.totalCredit.toFixed(2)),
          entries: {
            create: prepared.entries.map((entry, index) => ({
              lineNo: index + 1,
              summary: entry.summary,
              accountCode: entry.accountCode,
              accountName: entry.accountName,
              debit: new Prisma.Decimal(entry.debit.toFixed(2)),
              credit: new Prisma.Decimal(entry.credit.toFixed(2)),
              auxJson: entry.aux,
            })),
          },
        },
        include: { entries: { orderBy: { lineNo: 'asc' } } },
      })
    })
    await this.log(operator, 'VOUCHER_UPDATE', id, { voucherNo: before.voucherNo }, { voucherNo: row.voucherNo })
    return this.toView(row)
  }

  async remove(id: string, operator: { adminId: string; username: string }) {
    const before = await this.prisma.fgGlVoucher.findUnique({ where: { id } })
    if (!before) throw new BadRequestException('凭证不存在')
    if (before.status !== 'DRAFT') throw new BadRequestException('只有暂存凭证可删除')
    await this.prisma.$transaction(async (tx) => {
      await this.reimbursementLinks.onVoucherVoided(id, tx)
      await tx.fgGlVoucher.delete({ where: { id } })
    })
    await this.log(operator, 'VOUCHER_DELETE', id, { voucherNo: before.voucherNo }, null)
    return { ok: true }
  }

  async confirm(id: string, operator: { adminId: string; username: string }) {
    const before = await this.prisma.fgGlVoucher.findUnique({ where: { id } })
    if (!before) throw new BadRequestException('凭证不存在')
    if (before.status !== 'DRAFT') throw new BadRequestException('只有暂存凭证可确认')
    const balance = Number(before.totalDebit) - Number(before.totalCredit)
    if (Math.abs(balance) > 0.005) throw new BadRequestException('借贷不平衡，不能确认')
    const row = await this.prisma.fgGlVoucher.update({
      where: { id },
      data: { status: 'CONFIRMED', confirmedBy: operator.username, confirmedAt: new Date() },
      include: { entries: { orderBy: { lineNo: 'asc' } } },
    })
    await this.reimbursementLinks.onVoucherConfirmed(id)
    await this.log(operator, 'VOUCHER_CONFIRM', id, { status: before.status }, { status: row.status })
    return this.toView(row)
  }

  async exportToKingdee(id: string, operator: { adminId: string; username: string }) {
    const row = await this.prisma.fgGlVoucher.findUnique({
      where: { id },
      include: { entries: { orderBy: { lineNo: 'asc' } } },
    })
    if (!row) throw new BadRequestException('凭证不存在')
    if (row.status !== 'CONFIRMED' && row.status !== 'FAILED') {
      throw new BadRequestException('只有已确认或导出失败的凭证可推送金蝶')
    }
    const bookCode = this.kingdee.bookOfEntity(row.entityCode)
    if (!bookCode) throw new BadRequestException(`主体 ${row.entityCode} 尚未建立金蝶账簿，不能推送`)
    if (bookCode !== row.bookCode) throw new BadRequestException(`凭证账簿 ${row.bookCode} 与主体账簿 ${bookCode} 不一致`)

    const voucherDate = this.formatDate(row.voucherDate)
    const payload = {
      bookCode: row.bookCode,
      voucherWord: row.voucherWord,
      voucherDate,
      currency: row.currency,
      exchangeRate: Number(row.exchangeRate),
      remark: row.remark,
      entries: row.entries.map((entry) => ({
        summary: entry.summary,
        accountCode: entry.accountCode,
        debit: Number(entry.debit),
        credit: Number(entry.credit),
      })),
    }

    await this.prisma.fgKingdeeSnapshot.create({
      data: {
        period: row.period,
        bookCode: row.bookCode,
        payload: {
          voucherNo: row.voucherNo,
          action: 'gl_voucher/save',
          request: payload,
        } as unknown as Prisma.InputJsonValue,
        createdBy: operator.username,
      },
    })

    try {
      const result = await this.kingdee.saveVoucher(payload)
      const updated = await this.prisma.fgGlVoucher.update({
        where: { id },
        data: {
          status: 'EXPORTED',
          exportedAt: new Date(),
          exportError: null,
          kingdeeVoucherId: result.kingdeeVoucherId,
          kingdeeVoucherNo: result.kingdeeVoucherNo,
        },
        include: { entries: { orderBy: { lineNo: 'asc' } } },
      })
      await this.log(operator, 'VOUCHER_EXPORT', id, { status: row.status }, {
        status: 'EXPORTED',
        kingdeeVoucherNo: result.kingdeeVoucherNo,
      })
      return this.toView(updated)
    } catch (error) {
      const message = (error as Error).message.slice(0, 2000)
      await this.prisma.fgGlVoucher.update({
        where: { id },
        data: { status: 'FAILED', exportError: message },
      })
      await this.log(operator, 'VOUCHER_EXPORT_FAILED', id, { status: row.status }, { error: message })
      throw error
    }
  }

  async summary() {
    const [bySource, byStatus, total] = await Promise.all([
      this.prisma.fgGlVoucher.groupBy({ by: ['sourceType'], _count: { _all: true }, _sum: { totalDebit: true } }),
      this.prisma.fgGlVoucher.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.fgGlVoucher.aggregate({ _count: { _all: true }, _sum: { totalDebit: true } }),
    ])
    return {
      total: total._count._all,
      totalDebit: Number(total._sum.totalDebit ?? 0),
      bySource: Object.fromEntries(
        bySource.map((row) => [row.sourceType, { count: row._count._all, amount: Number(row._sum.totalDebit ?? 0) }]),
      ),
      byStatus: Object.fromEntries(byStatus.map((row) => [row.status, row._count._all])),
    }
  }

  async suggestions(params: { period?: string; entityCode?: string }) {
    const period = params.period && /^\d{4}-\d{2}$/.test(params.period)
      ? params.period
      : await this.latestReimbursementMonth()
    if (!period) {
      return { period: null, items: [], total: 0, amount: 0 }
    }
    const rows = await this.prisma.fgReimbursement.findMany({
      where: { direction: 'EXPENSE', month: period, voucherStatus: 'NONE' },
      select: {
        id: true,
        sourceNo: true,
        item: true,
        date: true,
        payerCode: true,
        attributionEntityCode: true,
        amountAbs: true,
        accountOverride: true,
        accountSuggested: true,
        accountSuggestedName: true,
        accountConfidence: true,
      },
    })
    const filtered = params.entityCode
      ? rows.filter((row) => (row.attributionEntityCode || row.payerCode) === params.entityCode)
      : rows

    const groups = new Map<
      string,
      {
        entityCode: string
        accountCode: string
        accountName: string
        count: number
        amount: number
        confidence: number
        samples: Array<{ id: string; sourceNo: string; item: string; date: Date; amount: number }>
      }
    >()
    for (const row of filtered) {
      const entityCode = row.attributionEntityCode || row.payerCode || 'UNALLOCATED'
      const accountCode = row.accountOverride || row.accountSuggested || ''
      const key = `${entityCode}|${accountCode}`
      const item = groups.get(key) || {
        entityCode,
        accountCode,
        accountName: row.accountSuggestedName || (accountCode ? '' : '待确认科目'),
        count: 0,
        amount: 0,
        confidence: 0,
        samples: [],
      }
      item.count += 1
      item.amount += Number(row.amountAbs)
      item.confidence += Number(row.accountConfidence ?? 0)
      if (item.samples.length < 5) {
        item.samples.push({
          id: row.id,
          sourceNo: row.sourceNo,
          item: row.item,
          date: row.date,
          amount: Number(row.amountAbs),
        })
      }
      groups.set(key, item)
    }

    const items = [...groups.values()]
      .map((item) => ({
        ...item,
        confidence: item.count ? Math.round((item.confidence / item.count) * 10000) / 10000 : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
    return {
      period,
      items,
      total: items.reduce((sum, item) => sum + item.count, 0),
      amount: items.reduce((sum, item) => sum + item.amount, 0),
      note: '建议凭证只做汇总参考，不自动生成正式凭证；确认科目与辅助核算后再去总账录入。',
    }
  }

  async exportExcel(params: {
    period?: string
    entityCode?: string
    sourceType?: string
    status?: string
  }) {
    const where: Prisma.FgGlVoucherWhereInput = {}
    if (params.period) where.period = params.period
    if (params.entityCode) where.entityCode = params.entityCode
    if (params.sourceType) where.sourceType = params.sourceType as any
    if (params.status) where.status = params.status as any
    const rows = await this.prisma.fgGlVoucher.findMany({
      where,
      include: { entries: { orderBy: { lineNo: 'asc' } } },
      orderBy: [{ period: 'asc' }, { voucherNo: 'asc' }],
      take: 5000,
    })

    const wb = new ExcelJS.Workbook()
    const list = wb.addWorksheet('凭证清单')
    list.columns = [
      { header: '凭证号', key: 'voucherNo', width: 26 },
      { header: '账簿', key: 'bookCode', width: 22 },
      { header: '主体', key: 'entityCode', width: 10 },
      { header: '期间', key: 'period', width: 10 },
      { header: '凭证日期', key: 'voucherDate', width: 12 },
      { header: '凭证字', key: 'voucherWord', width: 8 },
      { header: '币别', key: 'currency', width: 8 },
      { header: '汇率', key: 'exchangeRate', width: 10 },
      { header: '来源', key: 'sourceType', width: 10 },
      { header: '状态', key: 'status', width: 12 },
      { header: '摘要', key: 'remark', width: 40 },
      { header: '借方合计', key: 'totalDebit', width: 15 },
      { header: '贷方合计', key: 'totalCredit', width: 15 },
      { header: '金蝶凭证号', key: 'kingdeeVoucherNo', width: 18 },
    ]
    for (const row of rows) {
      list.addRow({
        voucherNo: row.voucherNo,
        bookCode: row.bookCode,
        entityCode: row.entityCode,
        period: row.period,
        voucherDate: this.formatDate(row.voucherDate),
        voucherWord: row.voucherWord,
        currency: row.currency,
        exchangeRate: Number(row.exchangeRate),
        sourceType: this.sourceText(row.sourceType),
        status: this.statusText(row.status),
        remark: row.remark,
        totalDebit: Number(row.totalDebit),
        totalCredit: Number(row.totalCredit),
        kingdeeVoucherNo: row.kingdeeVoucherNo,
      })
    }

    const detail = wb.addWorksheet('分录明细')
    detail.columns = [
      { header: '凭证号', key: 'voucherNo', width: 26 },
      { header: '凭证日期', key: 'voucherDate', width: 12 },
      { header: '主体', key: 'entityCode', width: 10 },
      { header: '行号', key: 'lineNo', width: 8 },
      { header: '摘要', key: 'summary', width: 40 },
      { header: '科目编码', key: 'accountCode', width: 14 },
      { header: '科目名称', key: 'accountName', width: 20 },
      { header: '借方', key: 'debit', width: 15 },
      { header: '贷方', key: 'credit', width: 15 },
      { header: '辅助核算', key: 'aux', width: 40 },
    ]
    for (const row of rows) {
      for (const entry of row.entries) {
        detail.addRow({
          voucherNo: row.voucherNo,
          voucherDate: this.formatDate(row.voucherDate),
          entityCode: row.entityCode,
          lineNo: entry.lineNo,
          summary: entry.summary,
          accountCode: entry.accountCode,
          accountName: entry.accountName,
          debit: Number(entry.debit),
          credit: Number(entry.credit),
          aux: this.auxText(entry.auxJson),
        })
      }
    }

    for (const sheet of [list, detail]) {
      sheet.getRow(1).font = { bold: true }
      sheet.views = [{ state: 'frozen', ySplit: 1 }]
    }

    const notes = wb.addWorksheet('导出说明')
    notes.columns = [{ header: '说明', key: 'text', width: 100 }]
    notes.addRow({ text: '本文件为凭证核对稿，不等于已写入金蝶。' })
    notes.addRow({ text: '金蝶写入必须逐次确认，并显式开启 KINGDEE_VOUCHER_EXPORT_ENABLED。' })
    notes.addRow({ text: 'R-09 批次账簿为 UNCONFIGURED-* 的，表示该主体金蝶账簿编码尚未配置，禁止推送。' })
    notes.addRow({ text: `导出范围：期间 ${params.period || '全部'} / 主体 ${params.entityCode || '全部'} / 来源 ${params.sourceType || '全部'} / 状态 ${params.status || '全部'}` })
    notes.addRow({ text: `导出凭证数：${rows.length}` })
    notes.getRow(1).font = { bold: true }

    const buffer = await wb.xlsx.writeBuffer()
    return {
      fileName: `集团凭证_${params.period || '全部'}_${new Date().toISOString().slice(0, 10)}.xlsx`,
      count: rows.length,
      base64: Buffer.from(buffer).toString('base64'),
    }
  }

  async createFromException(
    exceptionId: string,
    input: {
      entityCode: string
      period: string
      voucherDate?: string
      bookCode?: string
      voucherWord?: string
      remark?: string
      lines?: VoucherEntryInput[]
    },
    operator: { adminId: string; username: string },
  ) {
    const exception = await this.prisma.fgException.findUnique({ where: { id: exceptionId } })
    if (!exception) throw new BadRequestException('异常记录不存在')
    if (exception.status === 'CLOSED') throw new BadRequestException('异常已关闭，不能再生成凭证')
    if (exception.voucherId) {
      const existing = await this.prisma.fgGlVoucher.findUnique({ where: { id: exception.voucherId } })
      if (existing) throw new BadRequestException(`该异常已生成凭证 ${existing.voucherNo}`)
    }
    const templates = await this.prisma.fgExceptionTemplate.findMany()
    const template = resolveTemplateByCode(exception.code, templates)
    let entries = input.lines || []
    if (!entries.length) {
      const suggestion = template?.suggestionJson as
        | { lines?: { summary: string; accountCode: string; side: 'DEBIT' | 'CREDIT'; amountMode?: string }[] }
        | null
      const lines = suggestion?.lines || []
      if (!lines.length) {
        throw new BadRequestException('该异常码没有预设分录，请在总账模块手工录入凭证')
      }
      const amount = Math.abs(Number(exception.amount ?? 0))
      if (!amount) throw new BadRequestException('异常金额为空，不能按模板生成凭证')
      entries = lines.map((line) => ({
        summary: line.summary,
        accountCode: line.accountCode,
        debit: line.side === 'DEBIT' ? amount : 0,
        credit: line.side === 'CREDIT' ? amount : 0,
      }))
    }
    const voucherDate = input.voucherDate || `${input.period}-01`
    const voucher = await this.create(
      {
        voucherDate,
        entityCode: input.entityCode,
        bookCode: input.bookCode,
        voucherWord: input.voucherWord,
        remark: input.remark || `[${exception.code}] ${template?.title || exception.category}`,
        entries,
        sourceType: 'EXCEPTION',
        sourceId: exception.id,
      },
      operator,
    )
    await this.prisma.fgException.update({
      where: { id: exception.id },
      data: {
        handlingMethod: 'MANUAL_VOUCHER',
        voucherId: voucher.id,
        period: input.period,
        status: exception.status === 'OPEN' ? 'IN_PROGRESS' : exception.status,
      },
    })
    return voucher
  }

  private async prepareInput(input: VoucherInput) {
    const voucherDate = this.parseDate(input.voucherDate)
    if (!voucherDate) throw new BadRequestException('凭证日期格式应为 YYYY-MM-DD')
    const period = `${voucherDate.getUTCFullYear()}-${String(voucherDate.getUTCMonth() + 1).padStart(2, '0')}`
    const entityCode = (input.entityCode || '').trim()
    if (!entityCode) throw new BadRequestException('请选择主体')
    const entity = await this.prisma.fgEntity.findUnique({ where: { code: entityCode } })
    if (!entity || !entity.active) throw new BadRequestException(`主体不存在：${entityCode}`)
    const voucherWord = (input.voucherWord || '记').trim()
    if (!VOUCHER_WORDS.includes(voucherWord)) throw new BadRequestException(`凭证字无效：${voucherWord}`)
    const bookCode = (input.bookCode || this.kingdee.bookOfEntity(entityCode) || '').trim()
    if (!bookCode) {
      throw new BadRequestException(`主体 ${entityCode} 尚未配置默认金蝶账簿，请填写账簿编码`)
    }
    const exchangeRate = Number(input.exchangeRate ?? 1)
    if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
      throw new BadRequestException('汇率必须大于 0')
    }
    const entries = await this.normalizeEntries(input.entries)
    const totalDebit = entries.reduce((sum, entry) => sum + entry.debit, 0)
    const totalCredit = entries.reduce((sum, entry) => sum + entry.credit, 0)
    if (totalDebit <= 0 || totalCredit <= 0) throw new BadRequestException('凭证金额必须大于 0')
    if (Math.abs(totalDebit - totalCredit) > 0.005) {
      throw new BadRequestException(`借贷不平衡：借方 ${totalDebit.toFixed(2)}，贷方 ${totalCredit.toFixed(2)}`)
    }
    return {
      voucherDate,
      period,
      entityCode,
      voucherWord,
      bookCode,
      currency: (input.currency || 'CNY').trim().toUpperCase(),
      exchangeRate: Math.round(exchangeRate * 1_000_000) / 1_000_000,
      remark: input.remark?.trim() || null,
      entries,
      totalDebit,
      totalCredit,
    }
  }

  private async normalizeEntries(input: VoucherEntryInput[]): Promise<NormalizedEntry[]> {
    if (!Array.isArray(input) || input.length < 2) throw new BadRequestException('凭证至少需要两行分录')
    const codes = [...new Set(input.map((entry) => (entry.accountCode || '').trim()).filter(Boolean))]
    const accounts = await this.prisma.fgAccount.findMany({ where: { code: { in: codes } } })
    const accountMap = new Map(accounts.map((account) => [account.code, account]))
    return input.map((entry, index) => {
      const accountCode = (entry.accountCode || '').trim()
      const account = accountMap.get(accountCode)
      if (!account) throw new BadRequestException(`第 ${index + 1} 行科目不存在：${accountCode}`)
      const summary = (entry.summary || '').trim()
      if (!summary) throw new BadRequestException(`第 ${index + 1} 行摘要不能为空`)
      const debit = this.round2(Number(entry.debit || 0))
      const credit = this.round2(Number(entry.credit || 0))
      if (debit < 0 || credit < 0) throw new BadRequestException(`第 ${index + 1} 行金额不能为负`)
      if ((debit > 0 && credit > 0) || (debit === 0 && credit === 0)) {
        throw new BadRequestException(`第 ${index + 1} 行必须且只能填借方或贷方`)
      }
      return {
        summary,
        accountCode,
        accountName: account.name,
        debit,
        credit,
        aux: entry.aux === null ? Prisma.JsonNull : (entry.aux as Prisma.InputJsonValue | undefined),
      }
    })
  }

  private async nextVoucherNo(bookCode: string, period: string): Promise<string> {
    const count = await this.prisma.fgGlVoucher.count({ where: { bookCode, period } })
    const periodKey = period.replace('-', '')
    for (let attempt = 1; attempt <= 5; attempt++) {
      const voucherNo = `${bookCode}-${periodKey}-${String(count + attempt).padStart(3, '0')}`
      const exists = await this.prisma.fgGlVoucher.findUnique({ where: { voucherNo }, select: { id: true } })
      if (!exists) return voucherNo
    }
    throw new BadRequestException('凭证号生成失败，请重试')
  }

  private parseDate(value: string): Date | null {
    const match = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (!match) return null
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    return Number.isNaN(date.getTime()) ? null : date
  }

  private formatDate(date: Date): string {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
  }

  private round2(value: number): number {
    if (!Number.isFinite(value)) throw new BadRequestException('金额格式无效')
    return Math.round((value + Number.EPSILON) * 100) / 100
  }

  private async latestReimbursementMonth(): Promise<string | null> {
    const latest = await this.prisma.fgReimbursement.aggregate({ _max: { month: true } })
    return latest._max.month || null
  }

  private sourceText(sourceType: string): string {
    return sourceType === 'R09' ? 'R-09 平台凭证' : sourceType === 'EXCEPTION' ? '异常生成' : '手工'
  }

  private statusText(status: string): string {
    return status === 'CONFIRMED'
      ? '已确认'
      : status === 'EXPORTED'
        ? '已推送金蝶'
        : status === 'FAILED'
          ? '推送失败'
          : '暂存'
  }

  private auxText(value: any): string | null {
    if (!value || typeof value !== 'object') return null
    const record = value as Record<string, unknown>
    if (typeof record.text === 'string') return record.text
    const parts = Object.entries(record)
      .filter(([, v]) => v != null && v !== '')
      .map(([k, v]) => `${k}=${String(v)}`)
    return parts.length ? parts.join(' / ') : null
  }

  private toView(row: any) {
    return {
      ...row,
      totalDebit: Number(row.totalDebit),
      totalCredit: Number(row.totalCredit),
      exchangeRate: Number(row.exchangeRate),
      entries: row.entries?.map((entry: any) => ({
        ...entry,
        debit: Number(entry.debit),
        credit: Number(entry.credit),
      })),
    }
  }

  private async log(
    operator: { adminId: string; username: string },
    action: string,
    objectId: string,
    before: unknown,
    after: unknown,
  ) {
    await this.prisma.fgAuditLog.create({
      data: {
        action,
        objectType: 'GL_VOUCHER',
        objectId,
        beforeJson: (before ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        afterJson: (after ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        operatorId: operator.adminId,
        operatorName: operator.username,
      },
    })
  }
}