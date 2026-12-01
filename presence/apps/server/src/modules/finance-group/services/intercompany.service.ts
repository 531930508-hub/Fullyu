import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'
import { entityCodeFromName } from '../parsers/types'

const PREFERRED = ['FY', 'FU', 'SJ', 'SX', 'YJ', 'XF', 'FM']

interface Flow {
  fromCode: string
  toCode: string
  amount: number
  count: number
}

interface DetailRow {
  id: string
  date: Date
  fromCode: string
  toCode: string
  amount: number
  refNo: string | null
  memo: string | null
  aux: string | null
  source: 'BANK' | 'R09' | 'INVOICE'
}

@Injectable()
export class IntercompanyService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(monthInput?: string) {
    const month = await this.resolveMonth(monthInput)

    const [entities, transfers, r09Vouchers, invoices, coverage] = await Promise.all([
      this.prisma.fgEntity.findMany({ where: { active: true } }),
      this.prisma.fgInternalTransfer.findMany({ where: { period: month }, orderBy: [{ txnDate: 'desc' }, { id: 'desc' }] }),
      this.prisma.fgGlVoucher.findMany({
        where: { sourceType: 'R09', period: month },
        select: {
          id: true,
          voucherNo: true,
          entityCode: true,
          voucherDate: true,
          entries: {
            where: { accountCode: { startsWith: '1221' } },
            select: { lineNo: true, summary: true, accountCode: true, debit: true, credit: true, auxJson: true },
          },
        },
      }),
      this.prisma.fgInvoice.findMany({
        where: { kind: 'OUTPUT', relatedParty: true, yearMonth: month },
        orderBy: { invoiceDate: 'desc' },
      }),
      this.coverage(),
    ])

    const ordered = this.orderEntities(entities)
    const bankFlows: Flow[] = transfers.map((row) => ({
      fromCode: row.fromEntityCode,
      toCode: row.toEntityCode,
      amount: Number(row.amount),
      count: 1,
    }))
    const bankDetails: DetailRow[] = transfers.map((row) => ({
      id: row.id,
      date: row.txnDate,
      fromCode: row.fromEntityCode,
      toCode: row.toEntityCode,
      amount: Number(row.amount),
      refNo: [row.payerSerialNo, row.payeeSerialNo].filter(Boolean).join(' / ') || null,
      memo: row.memo,
      aux: row.bothSides ? '双边流水齐备' : '双边流水未齐备',
      source: 'BANK',
    }))

    const r09Flows: Flow[] = []
    const r09Details: DetailRow[] = []
    for (const voucher of r09Vouchers) {
      for (const entry of voucher.entries) {
        if (Number(entry.debit) <= 0) continue
        const aux = this.auxText(entry.auxJson)
        if (!aux || !aux.includes('内部往来')) continue
        const toCode = this.counterpartyFromAux(aux, voucher.entityCode)
        if (!toCode) continue
        r09Flows.push({ fromCode: voucher.entityCode, toCode, amount: Number(entry.debit), count: 1 })
        r09Details.push({
          id: `${voucher.id}-${entry.lineNo}`,
          date: voucher.voucherDate,
          fromCode: voucher.entityCode,
          toCode,
          amount: Number(entry.debit),
          refNo: `${voucher.voucherNo} / 行 ${entry.lineNo}`,
          memo: entry.summary,
          aux,
          source: 'R09',
        })
      }
    }

    const invoiceFlows: Flow[] = []
    const invoiceDetails: DetailRow[] = []
    for (const invoice of invoices) {
      const toCode = entityCodeFromName(invoice.buyerName)
      if (!toCode || toCode === invoice.entityCode) continue
      const amount = Number(invoice.total)
      if (!amount) continue
      invoiceFlows.push({ fromCode: invoice.entityCode, toCode, amount, count: 1 })
      invoiceDetails.push({
        id: invoice.id,
        date: invoice.invoiceDate,
        fromCode: invoice.entityCode,
        toCode,
        amount,
        refNo: invoice.invoiceNo,
        memo: `${invoice.sellerName} → ${invoice.buyerName}`,
        aux: invoice.invoiceType,
        source: 'INVOICE',
      })
    }

    return {
      month,
      coverage,
      entities: ordered.map((entity) => ({ code: entity.code, name: entity.name })),
      summaries: {
        bank: this.summary(bankFlows, bankDetails.length),
        r09: this.summary(r09Flows, r09Details.length),
        invoice: this.summary(invoiceFlows, invoiceDetails.length),
      },
      matrices: {
        bank: this.matrix(ordered, bankFlows),
        r09: this.matrix(ordered, r09Flows),
        invoice: this.matrix(ordered, invoiceFlows),
      },
      details: {
        bank: bankDetails,
        r09: r09Details.sort((a, b) => b.date.getTime() - a.date.getTime()),
        invoice: invoiceDetails.sort((a, b) => b.date.getTime() - a.date.getTime()),
      },
      notes: [
        '银行内部往来以银行文件 sheet「内部往来」为准，164 笔双边流水。',
        '美团调平只取 R-09 中 1221 其他应收款借方，避免与 2241 贷方重复计数。',
        '关联方开票取销项发票，进项发票不重复计入矩阵。',
      ],
    }
  }

  private async resolveMonth(input?: string): Promise<string> {
    if (input && /^\d{4}-\d{2}$/.test(input)) return input
    const latest = await this.coverage()
    const candidates = [latest.bank, latest.r09, latest.invoice].filter((value): value is string => Boolean(value))
    return candidates.sort().at(-1) || new Date().toISOString().slice(0, 7)
  }

  private async coverage(): Promise<{ bank: string | null; r09: string | null; invoice: string | null }> {
    const [bank, r09, invoice] = await Promise.all([
      this.prisma.fgInternalTransfer.aggregate({ _max: { txnDate: true } }),
      this.prisma.fgGlVoucher.aggregate({ where: { sourceType: 'R09' }, _max: { period: true } }),
      this.prisma.fgInvoice.aggregate({ where: { kind: 'OUTPUT', relatedParty: true }, _max: { yearMonth: true } }),
    ])
    return {
      bank: bank._max.txnDate
        ? `${bank._max.txnDate.getUTCFullYear()}-${String(bank._max.txnDate.getUTCMonth() + 1).padStart(2, '0')}`
        : null,
      r09: r09._max.period ?? null,
      invoice: invoice._max.yearMonth ?? null,
    }
  }

  private orderEntities<T extends { code: string }>(entities: T[]): T[] {
    return entities
      .filter((entity) => entity.code !== 'BJ')
      .sort((a, b) => {
        const ai = PREFERRED.indexOf(a.code)
        const bi = PREFERRED.indexOf(b.code)
        if (ai >= 0 || bi >= 0) {
          if (ai < 0) return 1
          if (bi < 0) return -1
          return ai - bi
        }
        return a.code.localeCompare(b.code)
      })
  }

  private summary(flows: Flow[], detailCount: number) {
    return {
      count: flows.reduce((sum, flow) => sum + flow.count, 0),
      amount: flows.reduce((sum, flow) => sum + flow.amount, 0),
      pairs: new Set(flows.map((flow) => `${flow.fromCode}>${flow.toCode}`)).size,
      detailCount,
    }
  }

  private matrix(entities: { code: string; name: string }[], flows: Flow[]) {
    const pairs = new Map<string, { gross: number; net: number; count: number }>()
    const get = (from: string, to: string) => {
      const key = `${from}>${to}`
      const item = pairs.get(key) || { gross: 0, net: 0, count: 0 }
      pairs.set(key, item)
      return item
    }
    for (const flow of flows) {
      const direct = get(flow.fromCode, flow.toCode)
      direct.gross += flow.amount
      direct.net += flow.amount
      direct.count += flow.count
      const reverse = get(flow.toCode, flow.fromCode)
      reverse.net -= flow.amount
    }
    return {
      total: flows.reduce((sum, flow) => sum + flow.amount, 0),
      rows: entities.map((from) => ({
        fromCode: from.code,
        fromName: from.name,
        cells: entities.map((to) => {
          const pair = from.code === to.code ? null : pairs.get(`${from.code}>${to.code}`)
          return {
            toCode: to.code,
            toName: to.name,
            amount: pair?.gross ?? 0,
            net: pair?.net ?? 0,
            count: pair?.count ?? 0,
          }
        }),
      })),
    }
  }

  private auxText(value: any): string | null {
    if (!value || typeof value !== 'object') return null
    const text = (value as Record<string, unknown>).text
    return typeof text === 'string' ? text : null
  }

  private counterpartyFromAux(aux: string, entityCode: string): string | null {
    const code = aux.includes('馥愈')
      ? 'FY'
      : aux.includes('来福士')
        ? 'FU'
        : aux.includes('世纪汇')
          ? 'SJ'
          : null
    return code && code !== entityCode ? code : null
  }
}