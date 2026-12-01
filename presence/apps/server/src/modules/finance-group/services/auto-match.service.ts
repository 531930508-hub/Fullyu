import { BadRequestException, Injectable, Logger } from '@nestjs/common'
import { FgMatchType } from '@prisma/client'
import { randomBytes } from 'node:crypto'
import { PrismaService } from '../../../common/prisma.service'
import { MatchingService } from './matching.service'
import { normalizeSupplierName } from './supplier.service'
import {
  MATCH_EPS,
  dateKey,
  daysBetween,
  findExactCombinations,
  groupBy,
  monthKey,
  nameSimilar,
  normalizeName,
  round2,
  sameMoney,
  sumAmount,
  textContainsName,
} from './auto-match.util'

const DAY = 86_400_000
const SYSTEM_CREATORS = new Set(['system', '系统建议', '系统自动'])
const MAX_SUGGESTIONS = 900
const TAibai_RE = /泰柏/

type PlainBank = {
  id: string
  entityCode: string
  entityName: string
  txnDate: Date
  dateKey: string
  direction: 'IN' | 'OUT'
  amount: number
  counterpartyName: string
  memo: string | null
  serialNo: string
}

type PlainReimb = {
  id: string
  sourceTable: string
  sourceNo: string
  date: Date
  dateKey: string
  month: string
  item: string
  handler: string | null
  payerName: string | null
  payerCode: string | null
  expenseEntityCode: string | null
  attributionEntityCode: string | null
  amountAbs: number
  direction: string
  invoiceNo: string | null
  sellerName: string | null
  bankTime: Date | null
  bankTimeKey: string | null
  bankCounterparty: string | null
  remark: string | null
  payeeName: string | null
}

type PlainInvoice = {
  id: string
  kind: 'INPUT' | 'OUTPUT'
  entityCode: string
  entityName: string
  invoiceDate: Date
  dateKey: string
  invoiceNo: string
  sellerName: string
  buyerName: string
  total: number
  isPositive: boolean
}

type PlainSupplier = {
  id: string
  name: string
  normalizedName: string
  type: string
}

type PlainInternal = {
  id: string
  txnDate: Date
  fromEntityCode: string
  toEntityCode: string
  amount: number
  payerSerialNo: string | null
  payeeSerialNo: string | null
  bothSides: boolean
  memo: string | null
}

type BatchRow = {
  id: string
  type: FgMatchType
  status: string
  createdBy: string
  note: string | null
}

type ItemRow = {
  batchId: string
  leftType: string
  leftId: string
  rightType: string
  rightId: string
  amount: number
}

type PlanItem = {
  leftType: string
  leftId: string
  rightType: string
  rightId: string
  amount: number
  note?: string | null
}

type Plan = {
  id: string
  code: string
  type: FgMatchType
  status: 'CONFIRMED' | 'SUGGESTED'
  note: string
  confidence: number
  items: PlanItem[]
  signature: string
}

type RuleStat = {
  code: string
  name: string
  auto: number
  suggested: number
  autoItems: number
  suggestedItems: number
  skipped: number
  samples: Array<Record<string, any>>
}

function newId(): string {
  return `${Date.now().toString(36)}${randomBytes(10).toString('hex')}`.slice(0, 30)
}

function batchSignature(type: string, items: PlanItem[]): string {
  const keys = items
    .map((item) => {
      const a = `${item.leftType}:${item.leftId}`
      const b = `${item.rightType}:${item.rightId}`
      return a < b ? `${a}=${b}` : `${b}=${a}`
    })
    .sort()
  return `${type}|${keys.join(';')}`
}

function isSystemBatch(batch: BatchRow): boolean {
  return SYSTEM_CREATORS.has(batch.createdBy) || /\[M-\d{2}\]/.test(batch.note || '')
}

class AutoMatchRun {
  banks: PlainBank[] = []
  banksById = new Map<string, PlainBank>()
  banksBySerial = new Map<string, PlainBank>()
  reimbs: PlainReimb[] = []
  reimb05: PlainReimb[] = []
  reimb07: PlainReimb[] = []
  invoices: PlainInvoice[] = []
  invoicesById = new Map<string, PlainInvoice>()
  suppliers: PlainSupplier[] = []
  internals: PlainInternal[] = []
  plans: Plan[] = []
  stats = new Map<string, RuleStat>()
  blockSignatures = new Set<string>()
  manualSuggestionSignatures = new Set<string>()
  systemSuggestionBatches: BatchRow[] = []
  systemSuggestionItems: ItemRow[] = []
  blockedBank = new Set<string>()
  blockedInvoice = new Set<string>()
  blockedReimbInvoice = new Set<string>()
  blockedReimbBank = new Set<string>()
  supplierInvoicePairs = new Set<string>()
  claimedBank = new Set<string>()
  claimedInvoice = new Set<string>()
  claimedReimbInvoice = new Set<string>()
  claimedReimbBank = new Set<string>()
  suggestedBank = new Set<string>()
  suggestedInvoice = new Set<string>()
  suggestedReimbInvoice = new Set<string>()
  suggestedReimbBank = new Set<string>()
  taibaiInvoicePayments = new Map<string, { invoice: PlainInvoice; bankIds: string[]; bankDates: string[]; sum: number }>()
  taibaiClaimsUsedInvoice = new Set<string>()
  plannedSignatures = new Set<string>()
  cleanupAffected = new Map<string, Set<string>>()
  replaceSuggestions = true
  trackSkips = true

  stat(code: string, name: string): RuleStat {
    if (!this.stats.has(code)) {
      this.stats.set(code, { code, name, auto: 0, suggested: 0, autoItems: 0, suggestedItems: 0, skipped: 0, samples: [] })
    }
    return this.stats.get(code)!
  }

  skip(code: string, name: string) {
    if (!this.trackSkips) return
    this.stat(code, name).skipped++
  }

  add(
    code: string,
    name: string,
    type: FgMatchType,
    status: 'CONFIRMED' | 'SUGGESTED',
    note: string,
    items: PlanItem[],
    confidence = 100,
    sample?: Record<string, any>,
  ): boolean {
    if (!items.length) return false
    const sig = batchSignature(type, items)
    if (this.blockSignatures.has(sig) || this.plannedSignatures.has(sig) || this.manualSuggestionSignatures.has(sig)) {
      this.skip(code, name)
      return false
    }
    this.plannedSignatures.add(sig)
    this.plans.push({ id: newId(), code, type, status, note, confidence, items, signature: sig })
    const stat = this.stat(code, name)
    if (status === 'CONFIRMED') {
      stat.auto++
      stat.autoItems += items.length
    } else {
      stat.suggested++
      stat.suggestedItems += items.length
    }
    if (stat.samples.length < 3) {
      stat.samples.push(sample || {
        note,
        amount: round2(items.reduce((sum, item) => sum + Number(item.amount || 0), 0)),
        items: items.length,
      })
    }
    return true
  }

  availableBank(row: PlainBank): boolean {
    return !this.blockedBank.has(row.id) && !this.claimedBank.has(row.id)
  }

  availableInvoice(row: PlainInvoice): boolean {
    return !this.blockedInvoice.has(row.id) && !this.claimedInvoice.has(row.id)
  }

  availableReimbInvoice(row: PlainReimb): boolean {
    return !this.blockedReimbInvoice.has(row.id) && !this.claimedReimbInvoice.has(row.id)
  }

  availableReimbBank(row: PlainReimb): boolean {
    return !this.blockedReimbBank.has(row.id) && !this.claimedReimbBank.has(row.id)
  }

  claimBank(ids: string[]) {
    ids.forEach((id) => this.claimedBank.add(id))
  }

  claimInvoice(ids: string[]) {
    ids.forEach((id) => this.claimedInvoice.add(id))
  }

  claimReimbInvoice(ids: string[]) {
    ids.forEach((id) => this.claimedReimbInvoice.add(id))
  }

  claimReimbBank(ids: string[]) {
    ids.forEach((id) => this.claimedReimbBank.add(id))
  }
}

@Injectable()
export class AutoMatchService {
  private readonly logger = new Logger(AutoMatchService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly matching: MatchingService,
  ) {}

  async run(params: { dryRun?: boolean; replaceSuggestions?: boolean; mode?: string } = {}) {
    if (params.mode && params.mode !== 'ALL') {
      throw new BadRequestException('当前只支持全量自动勾稽（mode=ALL）')
    }
    const started = Date.now()
    const dryRun = params.dryRun === true
    const run = await this.loadRun(params.replaceSuggestions !== false)

    this.ruleInternal(run)
    this.ruleReimbInvoice(run)
    this.ruleTaibaiInvoiceBank(run)
    for (let pass = 0; pass < 4; pass++) {
      const before = run.plans.length
      run.trackSkips = pass === 0
      this.ruleReimbBankBatch(run)
      this.ruleBankInputInvoice(run)
      this.ruleBankOutputInvoice(run)
      this.ruleReimbBankSingle(run)
      if (run.plans.length === before) break
    }
    run.trackSkips = true
    this.ruleInvoiceCombination(run)
    this.ruleSupplierMonthly(run)
    this.ruleReimbCombination(run)
    this.ruleReimbInvoiceDiff(run)
    this.ruleTaibaiClaims(run)
    this.ruleMainLedger(run)
    this.ruleSupplierAttribution(run)

    let cleaned = 0
    if (!dryRun) {
      cleaned = await this.persist(run)
    }

    const rules = [...run.stats.values()].sort((a, b) => a.code.localeCompare(b.code))
    const totals = rules.reduce(
      (acc, rule) => {
        acc.autoBatches += rule.auto
        acc.autoItems += rule.autoItems
        acc.suggestedBatches += rule.suggested
        acc.suggestedItems += rule.suggestedItems
        acc.skipped += rule.skipped
        return acc
      },
      { autoBatches: 0, autoItems: 0, suggestedBatches: 0, suggestedItems: 0, skipped: 0 },
    )

    return {
      dryRun,
      durationMs: Date.now() - started,
      cleanedSuggestions: cleaned,
      totals,
      rules,
      notes: [
        '自动确认只做硬键和唯一强规则；组合、差额、弱提示只生成建议。',
        '同一张发票不会同时自动确认到报销和银行付款；泰柏汇总票的报销关系只做建议。',
        '自动勾稽不改原始金额、不生成凭证、不写金蝶；撤销后重新计算状态。',
      ],
    }
  }

  private async loadRun(replaceSuggestions: boolean): Promise<AutoMatchRun> {
    const [bankRaw, reimbRaw, invoiceRaw, supplierRaw, internalRaw, batchRaw, itemRaw] = await Promise.all([
      this.prisma.fgBankTxn.findMany({
        select: {
          id: true, entityCode: true, entityName: true, txnDate: true, direction: true, amount: true,
          counterpartyName: true, memo: true, serialNo: true,
        },
      }),
      this.prisma.fgReimbursement.findMany({
        select: {
          id: true, sourceTable: true, sourceNo: true, date: true, month: true, item: true, handler: true,
          payerName: true, payerCode: true, expenseEntityCode: true, attributionEntityCode: true,
          amountAbs: true, direction: true, invoiceNo: true, sellerName: true, bankTime: true,
          bankCounterparty: true, remark: true, payeeName: true,
        },
      }),
      this.prisma.fgInvoice.findMany({
        select: {
          id: true, kind: true, entityCode: true, entityName: true, invoiceDate: true, invoiceNo: true,
          sellerName: true, buyerName: true, total: true, isPositive: true,
        },
      }),
      this.prisma.fgSupplier.findMany({ select: { id: true, name: true, normalizedName: true, type: true } }),
      this.prisma.fgInternalTransfer.findMany({
        where: { bothSides: true },
        select: {
          id: true, txnDate: true, fromEntityCode: true, toEntityCode: true, amount: true,
          payerSerialNo: true, payeeSerialNo: true, bothSides: true, memo: true,
        },
      }),
      this.prisma.fgMatchBatch.findMany({
        select: { id: true, type: true, status: true, createdBy: true, note: true },
      }),
      this.prisma.fgMatchItem.findMany({
        select: { batchId: true, leftType: true, leftId: true, rightType: true, rightId: true, amount: true },
      }),
    ])

    const run = new AutoMatchRun()
    run.replaceSuggestions = replaceSuggestions
    run.banks = bankRaw.map((row) => ({
      ...row,
      amount: Number(row.amount),
      dateKey: dateKey(row.txnDate)!,
    }))
    run.banksById = new Map(run.banks.map((row) => [row.id, row]))
    run.banksBySerial = new Map(run.banks.map((row) => [row.serialNo, row]))
    run.reimbs = reimbRaw.map((row) => ({
      ...row,
      amountAbs: Number(row.amountAbs),
      dateKey: dateKey(row.date)!,
      bankTimeKey: dateKey(row.bankTime),
    }))
    run.reimb05 = run.reimbs.filter((row) => row.sourceTable === '05-报销主表')
    run.reimb07 = run.reimbs.filter((row) => row.sourceTable === '07-2025馥愈主账')
    run.invoices = invoiceRaw.map((row) => ({
      ...row,
      total: Number(row.total),
      dateKey: dateKey(row.invoiceDate)!,
    }))
    run.invoicesById = new Map(run.invoices.map((row) => [row.id, row]))
    run.suppliers = supplierRaw
    run.internals = internalRaw.map((row) => ({ ...row, amount: Number(row.amount) }))

    const batchById = new Map(batchRaw.map((batch) => [batch.id, batch as BatchRow]))
    const itemsByBatch = groupBy(
      itemRaw.map((item) => ({ ...item, amount: Number(item.amount) })) as ItemRow[],
      (item) => item.batchId,
    )

    for (const batch of batchRaw as BatchRow[]) {
      const items = itemsByBatch.get(batch.id) || []
      const sig = batchSignature(batch.type, items)
      if (batch.status === 'CONFIRMED' || batch.status === 'REJECTED') {
        run.blockSignatures.add(sig)
      }
      const system = isSystemBatch(batch)
      if (batch.status === 'SUGGESTED' && system && replaceSuggestions) {
        run.systemSuggestionBatches.push(batch)
        run.systemSuggestionItems.push(...items)
        for (const item of items) {
          for (const [type, id] of [[item.leftType, item.leftId], [item.rightType, item.rightId]] as const) {
            if (!run.cleanupAffected.has(type)) run.cleanupAffected.set(type, new Set())
            run.cleanupAffected.get(type)!.add(id)
          }
        }
      } else if (batch.status === 'SUGGESTED' && (!system || !replaceSuggestions)) {
        run.manualSuggestionSignatures.add(sig)
      }

      if (batch.status !== 'CONFIRMED') continue
      if (batch.type === 'INVOICE_BANK') {
        const invoiceIds = [...new Set(items.flatMap((item) => [
          item.leftType === 'INVOICE' ? item.leftId : null,
          item.rightType === 'INVOICE' ? item.rightId : null,
        ]).filter((id): id is string => Boolean(id)))]
        const banks = [...new Set(items.flatMap((item) => [
          item.leftType === 'BANK' ? item.leftId : null,
          item.rightType === 'BANK' ? item.rightId : null,
        ]).filter((id): id is string => Boolean(id)))]
          .map((id) => run.banksById.get(id))
          .filter((bank): bank is PlainBank => Boolean(bank))
        for (const invoiceId of invoiceIds) {
          const invoice = run.invoicesById.get(invoiceId)
          if (!invoice || !this.isTaibai(invoice.sellerName) || !banks.length) continue
          if (!banks.every((bank) => this.isTaibai(bank.counterpartyName))) continue
          run.taibaiInvoicePayments.set(invoice.id, {
            invoice,
            bankIds: banks.map((bank) => bank.id),
            bankDates: banks.map((bank) => bank.dateKey),
            sum: sumAmount(banks.map((bank) => ({ amount: bank.amount }))),
          })
        }
      }
      if (batch.type === 'SUPPLIER_INVOICE') {
        for (const item of items) {
          const supplierId = item.leftType === 'SUPPLIER' ? item.leftId : item.rightType === 'SUPPLIER' ? item.rightId : null
          const invoiceId = item.leftType === 'INVOICE' ? item.leftId : item.rightType === 'INVOICE' ? item.rightId : null
          if (supplierId && invoiceId) run.supplierInvoicePairs.add(`${supplierId}|${invoiceId}`)
        }
        continue
      }
      for (const item of items) {
        if (item.leftType === 'BANK') run.blockedBank.add(item.leftId)
        if (item.rightType === 'BANK') run.blockedBank.add(item.rightId)
        if (batch.type === 'INVOICE_REIMB' || batch.type === 'INVOICE_BANK') {
          if (item.leftType === 'INVOICE') run.blockedInvoice.add(item.leftId)
          if (item.rightType === 'INVOICE') run.blockedInvoice.add(item.rightId)
        }
        if (batch.type === 'INVOICE_REIMB') {
          if (item.leftType === 'REIMBURSEMENT') run.blockedReimbInvoice.add(item.leftId)
          if (item.rightType === 'REIMBURSEMENT') run.blockedReimbInvoice.add(item.rightId)
        }
        if (batch.type === 'REIMB_BANK') {
          if (item.leftType === 'REIMBURSEMENT') run.blockedReimbBank.add(item.leftId)
          if (item.rightType === 'REIMBURSEMENT') run.blockedReimbBank.add(item.rightId)
        }
      }
    }

    return run
  }

  private reimbEntity(row: PlainReimb): string | null {
    return row.attributionEntityCode || row.expenseEntityCode || null
  }

  private reimbNameHit(bank: PlainBank, row: PlainReimb): boolean {
    return nameSimilar(bank.counterpartyName, row.bankCounterparty)
      || textContainsName(bank.counterpartyName, row.handler)
      || textContainsName(bank.counterpartyName, row.payeeName)
      || textContainsName(bank.memo, row.bankCounterparty)
      || textContainsName(bank.memo, row.handler)
  }

  private isTaibai(text: string | null | undefined): boolean {
    return TAibai_RE.test(text || '')
  }

  private pickNearestByDate<T>(
    candidates: T[],
    getDate: (row: T) => Date | string | null,
    target: Date | string | null,
  ): T | null {
    if (candidates.length === 1) return candidates[0]
    const scored = candidates
      .map((candidate) => ({ candidate, days: daysBetween(getDate(candidate), target) }))
      .filter((row): row is { candidate: T; days: number } => row.days != null)
      .sort((a, b) => a.days - b.days)
    if (!scored.length) return null
    if (scored.length > 1 && Math.abs(scored[0].days - scored[1].days) < 0.001) return null
    return scored[0].candidate
  }

  private invoiceKey(entityCode: string, invoiceNo: string): string {
    return `${entityCode}|${(invoiceNo || '').trim()}`
  }

  private ruleInternal(run: AutoMatchRun) {
    const code = 'M-01'
    const name = '内部往来双边勾稽'
    for (const transfer of run.internals) {
      const out = transfer.payerSerialNo ? run.banksBySerial.get(transfer.payerSerialNo) : undefined
      const income = transfer.payeeSerialNo ? run.banksBySerial.get(transfer.payeeSerialNo) : undefined
      if (!out || !income || out.direction !== 'OUT' || income.direction !== 'IN') {
        run.skip(code, name)
        continue
      }
      if (!sameMoney(out.amount, transfer.amount) || !sameMoney(income.amount, transfer.amount)) {
        run.skip(code, name)
        continue
      }
      if (out.entityCode !== transfer.fromEntityCode || income.entityCode !== transfer.toEntityCode) {
        run.skip(code, name)
        continue
      }
      if (!run.availableBank(out) || !run.availableBank(income)) {
        run.skip(code, name)
        continue
      }
      const items: PlanItem[] = [
        { leftType: 'BANK', leftId: out.id, rightType: 'BANK', rightId: income.id, amount: transfer.amount },
      ]
      const ok = run.add(code, name, 'INTERNAL', 'CONFIRMED', `[M-01] 内部往来 ${transfer.fromEntityCode}→${transfer.toEntityCode} · 流水 ${out.serialNo}/${income.serialNo}`, items, 100, {
        amount: transfer.amount,
        out: out.counterpartyName,
        income: income.counterpartyName,
      })
      if (ok) run.claimBank([out.id, income.id])
    }
  }

  private ruleReimbInvoice(run: AutoMatchRun) {
    const code = 'M-02'
    const name = '报销→发票（发票号+金额+主体）'
    const index = new Map<string, PlainInvoice[]>()
    for (const invoice of run.invoices) {
      if (invoice.kind !== 'INPUT' || !invoice.isPositive) continue
      const key = this.invoiceKey(invoice.entityCode, invoice.invoiceNo)
      if (!index.has(key)) index.set(key, [])
      index.get(key)!.push(invoice)
    }

    for (const reimb of run.reimb05) {
      if (reimb.direction !== 'EXPENSE' || !reimb.invoiceNo || reimb.amountAbs <= 0) continue
      if (!run.availableReimbInvoice(reimb)) continue
      const entity = this.reimbEntity(reimb)
      if (!entity) {
        run.skip(code, name)
        continue
      }
      const candidates = (index.get(this.invoiceKey(entity, reimb.invoiceNo)) || [])
        .filter((invoice) => run.availableInvoice(invoice) && sameMoney(invoice.total, reimb.amountAbs))
      if (candidates.length !== 1) {
        run.skip(code, name)
        continue
      }
      const invoice = candidates[0]
      const items: PlanItem[] = [
        { leftType: 'REIMBURSEMENT', leftId: reimb.id, rightType: 'INVOICE', rightId: invoice.id, amount: reimb.amountAbs },
      ]
      const ok = run.add(code, name, 'INVOICE_REIMB', 'CONFIRMED', `[M-02] 发票号 ${reimb.invoiceNo} · 金额一致 · ${entity}`, items, 100, {
        reimb: reimb.sourceNo,
        invoiceNo: reimb.invoiceNo,
        amount: reimb.amountAbs,
      })
      if (ok) {
        run.claimReimbInvoice([reimb.id])
        run.claimInvoice([invoice.id])
      }
    }
  }

  private ruleTaibaiInvoiceBank(run: AutoMatchRun) {
    const code = 'M-14'
    const name = '泰柏汇总票↔银行付款'
    const taibaiBanks = run.banks.filter((bank) => bank.direction === 'OUT' && this.isTaibai(bank.counterpartyName))
    const taibaiInvoices = run.invoices
      .filter((invoice) => invoice.kind === 'INPUT' && invoice.isPositive && this.isTaibai(invoice.sellerName))
      .sort((a, b) => a.invoiceDate.getTime() - b.invoiceDate.getTime())

    for (const invoice of taibaiInvoices) {
      if (!run.availableInvoice(invoice)) {
        run.skip(code, name)
        continue
      }
      const candidates = taibaiBanks.filter((bank) => {
        if (!run.availableBank(bank)) return false
        if (bank.entityCode !== invoice.entityCode) return false
        const days = daysBetween(bank.txnDate, invoice.invoiceDate)
        return days != null && days <= 75
      })
      if (!candidates.length) {
        run.skip(code, name)
        continue
      }
      let combos = findExactCombinations(
        candidates.map((bank) => ({ id: bank.id, amount: bank.amount })),
        invoice.total,
        1,
        4,
        10,
      )
      if (combos.length !== 1) {
        // 同额多笔付款时，用付款日与发票日的距离做唯一判定；距离相同或过多候选则不猜。
        const scored = combos
          .map((combo) => ({
            combo,
            score: combo.reduce((sum, item) => {
              const bank = run.banksById.get(item.id)
              return sum + (bank ? daysBetween(bank.txnDate, invoice.invoiceDate) ?? 999 : 999)
            }, 0),
          }))
          .sort((a, b) => a.score - b.score)
        const nearest = scored[0]
        const tied = scored.filter((row) => nearest && Math.abs(row.score - nearest.score) < 0.001)
        if (!nearest || tied.length !== 1 || nearest.score > 30) {
          run.skip(code, name)
          continue
        }
        combos = [nearest.combo]
      }
      const combo = combos[0]
      const picked = combo.map((item) => run.banksById.get(item.id)!).filter(Boolean)
      const sum = sumAmount(picked.map((bank) => ({ amount: bank.amount })))
      const items: PlanItem[] = picked.map((bank) => ({
        leftType: 'INVOICE',
        leftId: invoice.id,
        rightType: 'BANK',
        rightId: bank.id,
        amount: bank.amount,
      }))
      const ok = run.add(
        code,
        name,
        'INVOICE_BANK',
        'CONFIRMED',
        `[M-14] 泰柏汇总票 ${invoice.invoiceNo} · ${picked.length}笔付款 · 发票 ${invoice.total.toFixed(2)} / 付款 ${sum.toFixed(2)}`,
        items,
        100,
        {
          invoiceNo: invoice.invoiceNo,
          amount: invoice.total,
          payments: picked.length,
        },
      )
      if (!ok) continue
      run.claimInvoice([invoice.id])
      run.claimBank(picked.map((bank) => bank.id))
      run.taibaiInvoicePayments.set(invoice.id, {
        invoice,
        bankIds: picked.map((bank) => bank.id),
        bankDates: picked.map((bank) => bank.dateKey),
        sum,
      })
    }
  }

  private ruleReimbBankBatch(run: AutoMatchRun) {
    const code = 'M-03'
    const name = '报销→银行付款批次'
    const groups = groupBy(
      run.reimb05.filter((row) => row.direction === 'EXPENSE' && row.bankTimeKey && row.amountAbs > 0 && run.availableReimbBank(row)),
      (row) => {
        const counterparty = normalizeName(row.bankCounterparty)
        const taibai = this.isTaibai(row.bankCounterparty) ? 'TAIBAI' : normalizeName(row.handler)
        return `${row.bankTimeKey}|${counterparty}|${taibai}`
      },
    )

    for (const rows of groups.values()) {
      const total = sumAmount(rows.map((row) => ({ amount: row.amountAbs })))
      const entities = [...new Set(rows.map((row) => this.reimbEntity(row)).filter(Boolean))] as string[]
      if (entities.length > 1) {
        run.skip(code, name)
        continue
      }
      const entity = entities[0] || null
      const first = rows[0]
      const bankTime = first.bankTime!
      const candidates = run.banks.filter((bank) => {
        if (bank.direction !== 'OUT' || !run.availableBank(bank)) return false
        if (!sameMoney(bank.amount, total)) return false
        if (entity && bank.entityCode !== entity) return false
        const days = daysBetween(bank.txnDate, bankTime)
        if (days == null || days > 7) return false
        return this.reimbNameHit(bank, first)
      })
      const bank = this.pickNearestByDate(candidates, (row) => row.txnDate, bankTime)
      if (!bank) {
        run.skip(code, name)
        continue
      }
      const items: PlanItem[] = rows.map((row) => ({
        leftType: 'REIMBURSEMENT',
        leftId: row.id,
        rightType: 'BANK',
        rightId: bank.id,
        amount: row.amountAbs,
      }))
      const taiNote = this.isTaibai(first.bankCounterparty) ? ' · 经泰柏代付（D-25）' : ''
      const ok = run.add(
        code,
        name,
        'REIMB_BANK',
        'CONFIRMED',
        `[M-03] 报销批次付款 · ${rows.length}笔 · ${dateKey(bankTime)}${taiNote}`,
        items,
        100,
        { count: rows.length, amount: total, bank: bank.counterpartyName, bankDate: bank.dateKey },
      )
      if (ok) {
        run.claimReimbBank(rows.map((row) => row.id))
        run.claimBank([bank.id])
      }
    }
  }

  private ruleBankInputInvoice(run: AutoMatchRun) {
    const code = 'M-04'
    const name = '银行支出→进项发票（唯一同额+名称）'
    const index = new Map<string, PlainInvoice[]>()
    for (const invoice of run.invoices) {
      if (invoice.kind !== 'INPUT' || !invoice.isPositive || !run.availableInvoice(invoice)) continue
      const key = `${invoice.entityCode}|${round2(invoice.total)}`
      if (!index.has(key)) index.set(key, [])
      index.get(key)!.push(invoice)
    }

    for (const bank of run.banks) {
      if (bank.direction !== 'OUT' || !run.availableBank(bank) || this.isTaibai(bank.counterpartyName)) continue
      const candidates = (index.get(`${bank.entityCode}|${round2(bank.amount)}`) || []).filter((invoice) => {
        if (!run.availableInvoice(invoice)) return false
        const days = daysBetween(invoice.invoiceDate, bank.txnDate)
        if (days == null || days > 30) return false
        return nameSimilar(invoice.sellerName, bank.counterpartyName)
      })
      const invoice = this.pickNearestByDate(candidates, (row) => row.invoiceDate, bank.txnDate)
      if (!invoice) {
        if (candidates.length > 1) run.skip(code, name)
        continue
      }
      const items: PlanItem[] = [
        { leftType: 'INVOICE', leftId: invoice.id, rightType: 'BANK', rightId: bank.id, amount: bank.amount },
      ]
      const ok = run.add(code, name, 'INVOICE_BANK', 'CONFIRMED', `[M-04] 付款=发票 · ${invoice.sellerName} · ${invoice.invoiceNo}`, items, 100, {
        bank: bank.counterpartyName,
        amount: bank.amount,
        invoiceNo: invoice.invoiceNo,
      })
      if (ok) {
        run.claimBank([bank.id])
        run.claimInvoice([invoice.id])
      }
    }
  }

  private ruleBankOutputInvoice(run: AutoMatchRun) {
    const code = 'M-05'
    const name = '银行收入→销项发票（唯一同额）'
    const index = new Map<string, PlainInvoice[]>()
    for (const invoice of run.invoices) {
      if (invoice.kind !== 'OUTPUT' || !invoice.isPositive || !run.availableInvoice(invoice)) continue
      const key = `${invoice.entityCode}|${round2(invoice.total)}`
      if (!index.has(key)) index.set(key, [])
      index.get(key)!.push(invoice)
    }

    for (const bank of run.banks) {
      if (bank.direction !== 'IN' || !run.availableBank(bank)) continue
      const candidates = (index.get(`${bank.entityCode}|${round2(bank.amount)}`) || []).filter((invoice) => {
        if (!run.availableInvoice(invoice)) return false
        const days = daysBetween(invoice.invoiceDate, bank.txnDate)
        return days != null && days <= 60
      })
      const invoice = this.pickNearestByDate(candidates, (row) => row.invoiceDate, bank.txnDate)
      if (!invoice) {
        if (candidates.length > 1) run.skip(code, name)
        continue
      }
      const items: PlanItem[] = [
        { leftType: 'INVOICE', leftId: invoice.id, rightType: 'BANK', rightId: bank.id, amount: bank.amount },
      ]
      const ok = run.add(code, name, 'INVOICE_BANK', 'CONFIRMED', `[M-05] 回款=销项票 · ${invoice.invoiceNo}`, items, 100, {
        bank: bank.counterpartyName,
        amount: bank.amount,
      })
      if (ok) {
        run.claimBank([bank.id])
        run.claimInvoice([invoice.id])
      }
    }
  }

  private ruleReimbBankSingle(run: AutoMatchRun) {
    const code = 'M-06'
    const name = '单笔报销→银行付款（兜底）'
    for (const reimb of run.reimb05) {
      if (reimb.direction !== 'EXPENSE' || reimb.amountAbs <= 0 || !run.availableReimbBank(reimb)) continue
      const anchor = reimb.bankTime || reimb.date
      const entity = this.reimbEntity(reimb)
      const candidates = run.banks.filter((bank) => {
        if (bank.direction !== 'OUT' || !run.availableBank(bank)) return false
        if (this.isTaibai(bank.counterpartyName)) return false
        if (!sameMoney(bank.amount, reimb.amountAbs)) return false
        if (entity && bank.entityCode !== entity) return false
        const days = daysBetween(bank.txnDate, anchor)
        if (days == null || days > 30) return false
        return this.reimbNameHit(bank, reimb)
      })
      const bank = this.pickNearestByDate(candidates, (row) => row.txnDate, anchor)
      if (!bank) {
        if (candidates.length > 1) run.skip(code, name)
        continue
      }
      const items: PlanItem[] = [
        { leftType: 'REIMBURSEMENT', leftId: reimb.id, rightType: 'BANK', rightId: bank.id, amount: reimb.amountAbs },
      ]
      const ok = run.add(code, name, 'REIMB_BANK', 'CONFIRMED', `[M-06] 单笔报销付款 · ${reimb.sourceNo}`, items, 100, {
        reimb: reimb.sourceNo,
        amount: reimb.amountAbs,
        bank: bank.counterpartyName,
      })
      if (ok) {
        run.claimReimbBank([reimb.id])
        run.claimBank([bank.id])
      }
    }
  }

  private ruleInvoiceCombination(run: AutoMatchRun) {
    const code = 'M-07'
    const name = '一笔付款=2–4张发票合计'
    const invoiceGroups = new Map<string, PlainInvoice[]>()
    for (const invoice of run.invoices) {
      if (invoice.kind !== 'INPUT' || !invoice.isPositive || !run.availableInvoice(invoice)) continue
      const key = `${invoice.entityCode}|${normalizeName(invoice.sellerName)}`
      if (!invoiceGroups.has(key)) invoiceGroups.set(key, [])
      invoiceGroups.get(key)!.push(invoice)
    }

    for (const bank of run.banks) {
      if (bank.direction !== 'OUT' || !run.availableBank(bank) || run.suggestedBank.has(bank.id)) continue
      if (run.stat(code, name).suggested >= MAX_SUGGESTIONS) break
      for (const [key, invoices] of invoiceGroups) {
        if (!key.startsWith(`${bank.entityCode}|`)) continue
        const seller = invoices[0]?.sellerName
        if (!nameSimilar(seller, bank.counterpartyName)) continue
        const candidates = invoices
          .filter((invoice) => run.availableInvoice(invoice) && !run.suggestedInvoice.has(invoice.id))
          .filter((invoice) => {
            const days = daysBetween(invoice.invoiceDate, bank.txnDate)
            return days != null && days <= 90 && new Date(invoice.invoiceDate).getTime() <= new Date(bank.txnDate).getTime() + 7 * DAY
          })
          .slice(0, 40)
        if (candidates.length < 2) continue
        const combos = findExactCombinations(
          candidates.map((invoice) => ({ id: invoice.id, amount: invoice.total })),
          bank.amount,
          2,
          4,
          2,
        )
        if (combos.length !== 1) continue
        const picked = combos[0].map((item) => run.invoicesById.get(item.id)!).filter(Boolean)
        if (picked.length < 2) continue
        const items: PlanItem[] = [
          { leftType: 'INVOICE', leftId: picked[0].id, rightType: 'BANK', rightId: bank.id, amount: picked[0].total },
          ...picked.slice(1).map((invoice) => ({
            leftType: 'INVOICE' as const,
            leftId: invoice.id,
            rightType: 'BANK' as const,
            rightId: bank.id,
            amount: invoice.total,
          })),
        ]
        const confidence = picked.length === 2 ? 85 : picked.length === 3 ? 80 : 75
        const ok = run.add(
          code,
          name,
          'INVOICE_BANK',
          'SUGGESTED',
          `[M-07] 一笔付款=多张发票 · ${picked.length}张 · ${seller || ''} · 合计 ${round2(bank.amount)}`,
          items,
          confidence,
          { bank: bank.counterpartyName, amount: bank.amount, invoices: picked.length },
        )
        if (ok) {
          run.suggestedBank.add(bank.id)
          picked.forEach((invoice) => run.suggestedInvoice.add(invoice.id))
          break
        }
      }
    }
  }

  private ruleSupplierMonthly(run: AutoMatchRun) {
    const code = 'M-08'
    const name = '供应商月度合计'
    const groups = new Map<string, PlainInvoice[]>()
    for (const invoice of run.invoices) {
      if (invoice.kind !== 'INPUT' || !invoice.isPositive || !run.availableInvoice(invoice)) continue
      const key = `${invoice.entityCode}|${normalizeName(invoice.sellerName)}|${monthKey(invoice.invoiceDate)}`
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(invoice)
    }

    for (const bank of run.banks) {
      if (bank.direction !== 'OUT' || !run.availableBank(bank) || run.suggestedBank.has(bank.id)) continue
      if (run.stat(code, name).suggested >= 60) break
      for (const [key, invoices] of groups) {
        if (!key.startsWith(`${bank.entityCode}|`)) continue
        if (invoices.length < 2 || invoices.length > 12) continue
        const seller = invoices[0]?.sellerName
        if (!nameSimilar(seller, bank.counterpartyName)) continue
        const candidates = invoices.filter((invoice) => {
          if (!run.availableInvoice(invoice) || run.suggestedInvoice.has(invoice.id)) return false
          const days = daysBetween(invoice.invoiceDate, bank.txnDate)
          return days != null && days <= 75
        })
        if (candidates.length < 2) continue
        const combos = findExactCombinations(
          candidates.map((invoice) => ({ id: invoice.id, amount: invoice.total })),
          bank.amount,
          2,
          8,
          2,
        )
        if (combos.length !== 1) continue
        const picked = combos[0].map((item) => run.invoicesById.get(item.id)!).filter(Boolean)
        const items: PlanItem[] = picked.map((invoice) => ({
          leftType: 'INVOICE' as const,
          leftId: invoice.id,
          rightType: 'BANK' as const,
          rightId: bank.id,
          amount: invoice.total,
        }))
        const ok = run.add(
          code,
          name,
          'INVOICE_BANK',
          'SUGGESTED',
          `[M-08] 供应商月结合计 · ${picked[0]?.invoiceDate ? monthKey(picked[0].invoiceDate) : ''} · ${picked.length}张`,
          items,
          75,
          { bank: bank.counterpartyName, amount: bank.amount, invoices: picked.length },
        )
        if (ok) {
          run.suggestedBank.add(bank.id)
          picked.forEach((invoice) => run.suggestedInvoice.add(invoice.id))
          break
        }
      }
    }
  }

  private ruleReimbCombination(run: AutoMatchRun) {
    const code = 'M-09'
    const name = '一笔付款=2–3笔同经办人报销'
    const reimbs = run.reimb05.filter((row) => row.direction === 'EXPENSE' && row.amountAbs > 0 && run.availableReimbBank(row))
    for (const bank of run.banks) {
      if (bank.direction !== 'OUT' || !run.availableBank(bank) || run.suggestedBank.has(bank.id)) continue
      if (run.stat(code, name).suggested >= 200) break
      const candidates = reimbs.filter((row) => {
        if (!run.availableReimbBank(row) || run.suggestedReimbBank.has(row.id)) return false
        const entity = this.reimbEntity(row)
        if (entity && bank.entityCode !== entity) return false
        const days = daysBetween(row.bankTime || row.date, bank.txnDate)
        if (days == null || days > 15) return false
        return this.reimbNameHit(bank, row)
      })
      if (candidates.length < 2 || candidates.length > 40) continue
      const combos = findExactCombinations(
        candidates.map((row) => ({ id: row.id, amount: row.amountAbs })),
        bank.amount,
        2,
        3,
        2,
      )
      if (combos.length !== 1) continue
      const picked = combos[0].map((item) => run.reimbs.find((row) => row.id === item.id)!).filter(Boolean)
      const items: PlanItem[] = picked.map((row) => ({
        leftType: 'REIMBURSEMENT' as const,
        leftId: row.id,
        rightType: 'BANK' as const,
        rightId: bank.id,
        amount: row.amountAbs,
      }))
      const ok = run.add(
        code,
        name,
        'REIMB_BANK',
        'SUGGESTED',
        `[M-09] 付款=多笔报销 · ${picked.length}笔 · ${picked[0]?.handler || ''}`,
        items,
        65,
        { bank: bank.counterpartyName, amount: bank.amount, claims: picked.length },
      )
      if (ok) {
        run.suggestedBank.add(bank.id)
        picked.forEach((row) => run.suggestedReimbBank.add(row.id))
      }
    }
  }

  private ruleReimbInvoiceDiff(run: AutoMatchRun) {
    const code = 'M-10'
    const name = '报销↔发票（同号不同额）'
    const index = new Map<string, PlainInvoice[]>()
    for (const invoice of run.invoices) {
      if (invoice.kind !== 'INPUT' || !invoice.isPositive || !run.availableInvoice(invoice)) continue
      const key = this.invoiceKey(invoice.entityCode, invoice.invoiceNo)
      if (!index.has(key)) index.set(key, [])
      index.get(key)!.push(invoice)
    }

    for (const reimb of run.reimb05) {
      if (reimb.direction !== 'EXPENSE' || !reimb.invoiceNo || reimb.amountAbs <= 0) continue
      if (!run.availableReimbInvoice(reimb) || run.suggestedReimbInvoice.has(reimb.id)) continue
      const entity = this.reimbEntity(reimb)
      if (!entity) continue
      const candidates = (index.get(this.invoiceKey(entity, reimb.invoiceNo)) || [])
        .filter((invoice) => run.availableInvoice(invoice) && !run.suggestedInvoice.has(invoice.id))
        .filter((invoice) => !sameMoney(invoice.total, reimb.amountAbs))
      if (candidates.length !== 1) continue
      const invoice = candidates[0]
      const amount = round2(Math.min(reimb.amountAbs, invoice.total))
      const diff = round2(Math.abs(reimb.amountAbs - invoice.total))
      const items: PlanItem[] = [
        { leftType: 'REIMBURSEMENT', leftId: reimb.id, rightType: 'INVOICE', rightId: invoice.id, amount },
      ]
      const ok = run.add(
        code,
        name,
        'INVOICE_REIMB',
        'SUGGESTED',
        `[M-10] 发票号 ${reimb.invoiceNo} · 金额差 ${diff.toFixed(2)}`,
        items,
        60,
        { reimb: reimb.sourceNo, invoiceNo: reimb.invoiceNo, diff },
      )
      if (ok) {
        run.suggestedReimbInvoice.add(reimb.id)
        run.suggestedInvoice.add(invoice.id)
      }
    }
  }

  private ruleTaibaiClaims(run: AutoMatchRun) {
    const code = 'M-15'
    const name = '泰柏无票报销↔汇总票（建议）'
    const taibaiInvoices = run.invoices
      .filter((invoice) => (
        invoice.kind === 'INPUT'
        && invoice.isPositive
        && this.isTaibai(invoice.sellerName)
        && run.taibaiInvoicePayments.has(invoice.id)
      ))
    if (!taibaiInvoices.length) return
    const groups = groupBy(
      run.reimb05.filter((row) => (
        row.direction === 'EXPENSE'
        && !row.invoiceNo
        && row.bankTimeKey
        && this.isTaibai(row.bankCounterparty)
        && row.amountAbs > 0
        && run.availableReimbInvoice(row)
        && !run.suggestedReimbInvoice.has(row.id)
      )),
      (row) => row.bankTimeKey,
    )

    for (const [groupDate, rows] of groups) {
      const total = sumAmount(rows.map((row) => ({ amount: row.amountAbs })))
      const candidates = taibaiInvoices.filter((invoice) => {
        if (run.taibaiClaimsUsedInvoice.has(invoice.id)) return false
        if (invoice.total + MATCH_EPS < total) return false
        const info = run.taibaiInvoicePayments.get(invoice.id)
        if (!info) return false
        return info.bankDates.some((bankDate) => {
          const days = daysBetween(bankDate, groupDate)
          return days != null && days <= 7
        })
      })
      if (candidates.length !== 1) continue
      const invoice = candidates[0]
      const diff = round2(invoice.total - total)
      const items: PlanItem[] = rows.map((row) => ({
        leftType: 'REIMBURSEMENT' as const,
        leftId: row.id,
        rightType: 'INVOICE' as const,
        rightId: invoice.id,
        amount: row.amountAbs,
      }))
      const ok = run.add(
        code,
        name,
        'INVOICE_REIMB',
        'SUGGESTED',
        `[M-15] 泰柏汇总票 ${invoice.invoiceNo} · 报销${rows.length}笔 ${total.toFixed(2)} · 发票 ${invoice.total.toFixed(2)} · 差额 ${diff.toFixed(2)} 待月结单`,
        items,
        70,
        { groupDate, claims: rows.length, amount: total, invoiceNo: invoice.invoiceNo, diff },
      )
      if (ok) {
        run.taibaiClaimsUsedInvoice.add(invoice.id)
        rows.forEach((row) => run.suggestedReimbInvoice.add(row.id))
      }
    }
  }

  private ruleMainLedger(run: AutoMatchRun) {
    const code = 'M-11'
    const name = '07 主账费用→银行（弱提示）'
    for (const reimb of run.reimb07) {
      if (reimb.direction !== 'EXPENSE' || reimb.amountAbs <= 0 || !run.availableReimbBank(reimb) || run.suggestedReimbBank.has(reimb.id)) continue
      const candidates = run.banks.filter((bank) => {
        if (bank.direction !== 'OUT' || !run.availableBank(bank) || run.suggestedBank.has(bank.id)) return false
        if (!sameMoney(bank.amount, reimb.amountAbs)) return false
        const days = daysBetween(bank.txnDate, reimb.date)
        if (days == null || days > 7) return false
        return this.reimbNameHit(bank, reimb)
      })
      if (candidates.length !== 1) continue
      const bank = candidates[0]
      const items: PlanItem[] = [
        { leftType: 'REIMBURSEMENT', leftId: reimb.id, rightType: 'BANK', rightId: bank.id, amount: reimb.amountAbs },
      ]
      const ok = run.add(code, name, 'REIMB_BANK', 'SUGGESTED', `[M-11] 07主账弱提示 · ${reimb.sourceNo}`, items, 55, {
        reimb: reimb.sourceNo,
        amount: reimb.amountAbs,
        bank: bank.counterpartyName,
      })
      if (ok) {
        run.suggestedReimbBank.add(reimb.id)
        run.suggestedBank.add(bank.id)
      }
    }
  }

  private ruleSupplierAttribution(run: AutoMatchRun) {
    const code = 'M-12'
    const name = '供应商↔发票（名称精确归属）'
    const bySupplier = new Map<string, PlainInvoice[]>()
    for (const invoice of run.invoices) {
      if (invoice.kind !== 'INPUT' || !invoice.isPositive) continue
      const normalized = normalizeSupplierName(invoice.sellerName)
      if (!bySupplier.has(normalized)) bySupplier.set(normalized, [])
      bySupplier.get(normalized)!.push(invoice)
    }

    for (const supplier of run.suppliers) {
      const normalized = normalizeSupplierName(supplier.name || supplier.normalizedName)
      const invoices = (bySupplier.get(normalized) || [])
        .filter((invoice) => !run.supplierInvoicePairs.has(`${supplier.id}|${invoice.id}`))
      if (!invoices.length) continue
      const items: PlanItem[] = invoices.map((invoice) => ({
        leftType: 'SUPPLIER',
        leftId: supplier.id,
        rightType: 'INVOICE',
        rightId: invoice.id,
        amount: 0,
      }))
      const ok = run.add(
        code,
        name,
        'SUPPLIER_INVOICE',
        'CONFIRMED',
        `[M-12] 供应商归属 · ${supplier.name} · ${invoices.length}张发票 · 不占金额`,
        items,
        100,
        { supplier: supplier.name, invoices: invoices.length },
      )
      if (ok) {
        invoices.forEach((invoice) => run.supplierInvoicePairs.add(`${supplier.id}|${invoice.id}`))
      }
    }
  }

  private async persist(run: AutoMatchRun): Promise<number> {
    let cleaned = 0
    await this.prisma.$transaction(
      async (tx) => {
        if (run.systemSuggestionBatches.length) {
          const ids = run.systemSuggestionBatches.map((batch) => batch.id)
          await tx.fgMatchItem.deleteMany({ where: { batchId: { in: ids } } })
          const result = await tx.fgMatchBatch.deleteMany({ where: { id: { in: ids } } })
          cleaned = result.count
          await tx.fgAuditLog.create({
            data: {
              action: 'MATCH_AUTORUN_CLEANUP',
              objectType: 'MATCH_BATCH',
              objectId: newId(),
              afterJson: { cleaned, batches: ids.length } as any,
              operatorId: 'system',
              operatorName: 'system',
            },
          })
        }

        const now = new Date()
        const batchRows = run.plans.map((plan) => ({
          id: plan.id,
          type: plan.type,
          status: plan.status,
          confidence: plan.confidence,
          note: plan.note,
          createdBy: 'system',
          confirmedBy: plan.status === 'CONFIRMED' ? 'system' : null,
          confirmedAt: plan.status === 'CONFIRMED' ? now : null,
        }))
        for (let i = 0; i < batchRows.length; i += 400) {
          await tx.fgMatchBatch.createMany({ data: batchRows.slice(i, i + 400) })
        }

        const itemRows = run.plans.flatMap((plan) => plan.items.map((item) => ({
          id: newId(),
          batchId: plan.id,
          leftType: item.leftType,
          leftId: item.leftId,
          rightType: item.rightType,
          rightId: item.rightId,
          amount: item.amount,
          note: item.note || null,
        })))
        for (let i = 0; i < itemRows.length; i += 800) {
          await tx.fgMatchItem.createMany({ data: itemRows.slice(i, i + 800) })
        }

        await tx.fgAuditLog.create({
          data: {
            action: 'MATCH_AUTORUN',
            objectType: 'MATCH_BATCH',
            objectId: newId(),
            afterJson: {
              dryRun: false,
              cleaned,
              plans: run.plans.length,
              auto: run.plans.filter((plan) => plan.status === 'CONFIRMED').length,
              suggested: run.plans.filter((plan) => plan.status === 'SUGGESTED').length,
              items: itemRows.length,
            } as any,
            operatorId: 'system',
            operatorName: 'system',
          },
        })
      },
      { timeout: 180_000, maxWait: 20_000 },
    )

    const affected = new Map<string, Set<string>>()
    const addAffected = (type: string, id: string) => {
      if (!affected.has(type)) affected.set(type, new Set())
      affected.get(type)!.add(id)
    }
    for (const plan of run.plans) {
      for (const item of plan.items) {
        addAffected(item.leftType, item.leftId)
        addAffected(item.rightType, item.rightId)
      }
    }
    for (const [type, ids] of run.cleanupAffected) {
      for (const id of ids) addAffected(type, id)
    }
    if (affected.size) await this.matching.refreshObjects(affected)
    this.logger.log(`auto match done: ${run.plans.length} plans, ${cleaned} suggestions cleaned`)
    return cleaned
  }
}