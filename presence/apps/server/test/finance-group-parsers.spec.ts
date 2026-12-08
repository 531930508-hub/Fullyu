import * as path from 'path'
import ExcelJS from 'exceljs'
import { parseBankWorkbook } from '../src/modules/finance-group/parsers/bank.parser'
import { parseMonthlyDetailWorkbook } from '../src/modules/finance-group/parsers/monthly-detail.parser'
import { parseCoaWorkbook } from '../src/modules/finance-group/parsers/coa.parser'
import { parseInternalTransferWorkbook } from '../src/modules/finance-group/parsers/internal-transfer.parser'
import { parseInvoiceWorkbook } from '../src/modules/finance-group/parsers/invoice.parser'
import { parseR09VoucherWorkbook } from '../src/modules/finance-group/parsers/r09-voucher.parser'
import {
  parseMainLedgerWorkbook,
  parseReimbursementPaymentWorkbook,
  parseReimbursementWorkbook,
} from '../src/modules/finance-group/parsers/reimbursement.parser'
import { invoiceDedupeKey } from '../src/modules/finance-group/parsers/types'
import { loadWorkbookFromFile } from '../src/modules/finance-group/parsers/workbook'

const DATA_DIR = process.env.FINANCE_DATA_DIR || '/Users/th/Desktop/Fullyu-Finance'
const BANK_FILE = path.join(DATA_DIR, '03-数据源与历史账/清洗结果/银行流水/FY-FU-SJ_银行流水_202504-202611_v2.xlsx')
const RAW_BANK_DIR = path.join(DATA_DIR, '03-数据源与历史账/原始数据/银行流水')
const RAW_BANK_FILES = [
  '世纪福愈2025-11-24至2026-11-24收支记录汇总.xlsx',
  '富愈2025-02-01至2025-12-31收支记录.xlsx',
  '富愈2026-01-01至2026-11-24收支记录.xlsx',
  '馥愈2025-01-01至2025-12-31收支记录汇总.xlsx',
  '馥愈2026-01-01至2026-11-24收支记录汇总.xlsx',
]
const REIMB_FILE = path.join(DATA_DIR, '03-数据源与历史账/清洗结果/202611/FY_发票与报销_202504-202611_v1.xlsx')
const INVOICE_FILE = path.join(DATA_DIR, '03-数据源与历史账/清洗结果/202611/FY_发票全量_进销项_202504-202610_v2.xlsx')
const COA_FILE = path.join(DATA_DIR, '01-基础架构/02-COA集团统一科目表-v2-对齐金蝶.xlsx')
const R09_FILE = path.join(DATA_DIR, '05-月度账务/历史凭证/FY_美团平台凭证_202507-202610_v1.xlsx')

describe('finance group Excel parsers', () => {
  it('parses 3059 bank rows with unique serial numbers', async () => {
    const wb = await loadWorkbookFromFile(BANK_FILE)
    const result = parseBankWorkbook(wb, path.basename(BANK_FILE))
    expect(result.errors).toEqual([])
    expect(result.rows).toHaveLength(3059)
    expect(result.rows[0].data.entityCode).toBe('FY')
    expect(result.rows[0].data.direction).toBe('IN')
    expect(new Set(result.rows.map((r) => r.data.serialNo)).size).toBe(3059)
  })

  it('parses the raw CMB export on any worksheet name', () => {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('2025-02-01至2025-12-31收支记录汇总')
    ws.addRow(['2025-02-01至2025-12-31收支记录汇总'])
    ws.addRow([
      '付方账户', '付方名称', '付方开户行', '付方账户币种', '收方账户', '收方名称', '收方开户银行', '收方账户币种',
      '交易金额', '余额', '交易时间', '交易流水号', '交易类型', '摘要',
    ])
    ws.addRow([
      '121984490410001', '上海富愈健康管理有限公司', '上海分行', '人民币', '121982621510001', '上海馥愈企业发展有限公司', '招商银行', '人民币',
      '-28000.00', '799.22', '2025-12-31 20:53:52', 'C0147BS002BDGHZ', '对公转账正常提出', '',
    ])
    ws.addRow([
      '215500687', '上海汇付支付有限公司', '上海汇付支付有限公司-备付金账户', '人民币', '121984490410001', '上海富愈健康管理有限公司', '上海分行', '人民币',
      '2671.15', '3470.37', '2026-11-24 10:04:41', 'C6347KW0003IBTZ', '银联TOKEN贷记对公户入账', '门店收款',
    ])

    const result = parseBankWorkbook(wb, '随便什么名字.xlsx')
    expect(result.errors).toEqual([])
    expect(result.rows).toHaveLength(2)

    const [outRow, inRow] = result.rows.map((r) => r.data)
    expect(outRow.entityCode).toBe('FU')
    expect(outRow.direction).toBe('OUT')
    expect(outRow.amount).toBe(28000)
    expect(outRow.accountNo).toBe('121984490410001')
    expect(outRow.counterpartyName).toBe('上海馥愈企业发展有限公司')
    expect(outRow.counterpartyAccount).toBe('121982621510001')
    expect(outRow.txnTime).toBe('20:53:52')

    expect(inRow.entityCode).toBe('FU')
    expect(inRow.direction).toBe('IN')
    expect(inRow.amount).toBe(2671.15)
    expect(inRow.counterpartyName).toBe('上海汇付支付有限公司')
    expect(inRow.memo).toBe('门店收款')
  })

  it('parses the cleaned bank format on a renamed worksheet with a title row', () => {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('银行流水')
    ws.addRow(['Full愈集团 银行流水'])
    ws.addRow(['序号', '交易日期', '主体码', '主体名称', '收支方向', '交易金额（元）', '对方户名', '交易流水号'])
    ws.addRow([1, '2026-01-05', 'FY', '上海馥愈企业发展有限公司', '收', 100, '张三', 'CLEAN-001'])

    const result = parseBankWorkbook(wb, '清洗后改名.xlsx')
    expect(result.errors).toEqual([])
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0].data.entityCode).toBe('FY')
    expect(result.rows[0].data.direction).toBe('IN')
    expect(result.rows[0].data.amount).toBe(100)
  })

  it('parses all five raw CMB exports into 3059 unique rows with entity split', async () => {
    const all = []
    for (const file of RAW_BANK_FILES) {
      const wb = await loadWorkbookFromFile(path.join(RAW_BANK_DIR, file))
      const result = parseBankWorkbook(wb, file)
      expect(result.errors).toEqual([])
      all.push(...result.rows.map((r) => r.data))
    }
    expect(all).toHaveLength(3059)
    expect(new Set(all.map((row) => row.serialNo)).size).toBe(3059)
    const byEntity = all.reduce<Record<string, number>>((acc, row) => {
      acc[row.entityCode] = (acc[row.entityCode] || 0) + 1
      return acc
    }, {})
    expect(byEntity).toEqual({ SJ: 825, FU: 865, FY: 1369 })
    expect(all.every((row) => row.direction === 'IN' || row.direction === 'OUT')).toBe(true)
  })

  it('parses 1508 reimbursement rows', async () => {
    const wb = await loadWorkbookFromFile(REIMB_FILE)
    const result = parseReimbursementWorkbook(wb)
    expect(result.errors).toEqual([])
    expect(result.rows).toHaveLength(1508)
    expect(result.rows.filter((r) => r.data.direction === 'EXPENSE').length).toBeGreaterThan(1000)
  })

  it('parses 18 reimbursement payment rows', async () => {
    const wb = await loadWorkbookFromFile(REIMB_FILE)
    const result = parseReimbursementPaymentWorkbook(wb)
    expect(result.errors).toEqual([])
    expect(result.rows).toHaveLength(18)
  })

  it('parses 917 data rows from the 2025 main ledger', async () => {
    const wb = await loadWorkbookFromFile(REIMB_FILE)
    const result = parseMainLedgerWorkbook(wb)
    expect(result.errors).toEqual([])
    expect(result.rows).toHaveLength(917)
  })

  it('parses 2000 input and 154 output invoices', async () => {
    const wb = await loadWorkbookFromFile(INVOICE_FILE)
    const input = parseInvoiceWorkbook(wb, 'INPUT')
    const output = parseInvoiceWorkbook(wb, 'OUTPUT')
    expect(input.errors).toEqual([])
    expect(output.errors).toEqual([])
    expect(input.rows).toHaveLength(2000)
    expect(output.rows).toHaveLength(154)
    expect(input.rows[0].data.entityCode).toBe('FY')
    expect(input.rows[0].data.invoiceNo).toBeTruthy()
  })

  it('parses 329 accounts', async () => {
    const wb = await loadWorkbookFromFile(COA_FILE)
    const result = parseCoaWorkbook(wb)
    expect(result.errors).toEqual([])
    expect(result.rows).toHaveLength(329)
    expect(result.rows.find((r) => r.data.code === '1002')?.data.isDetail).toBe(true)
  })

  it('parses 164 internal transfers totaling 2,080,610.00', async () => {
    const wb = await loadWorkbookFromFile(BANK_FILE)
    const result = parseInternalTransferWorkbook(wb, path.basename(BANK_FILE))
    expect(result.errors).toEqual([])
    expect(result.rows).toHaveLength(164)
    const total = result.rows.reduce((sum, row) => sum + row.data.amount, 0)
    expect(Number(total.toFixed(2))).toBe(2080610)
    expect(result.rows.every((row) => row.data.fromEntityCode !== row.data.toEntityCode)).toBe(true)
    expect(result.rows[0].data.bothSides).toBe(true)
  })

  it('parses 42 balanced R-09 voucher batches with 368 lines', async () => {
    const wb = await loadWorkbookFromFile(R09_FILE)
    const result = parseR09VoucherWorkbook(wb)
    expect(result.errors).toEqual([])
    expect(result.rows).toHaveLength(368)
    const batches = new Map<string, { debit: number; credit: number }>()
    for (const row of result.rows) {
      const item = batches.get(row.data.batchNo) || { debit: 0, credit: 0 }
      item.debit += row.data.debit
      item.credit += row.data.credit
      batches.set(row.data.batchNo, item)
    }
    expect(batches.size).toBe(42)
    for (const item of batches.values()) {
      expect(Number(item.debit.toFixed(2))).toBe(Number(item.credit.toFixed(2)))
    }
    const total = [...batches.values()].reduce((sum, item) => sum + item.debit, 0)
    expect(Number(total.toFixed(2))).toBe(6457659.48)
    expect(result.rows.find((row) => row.data.accountCode === '6601.10')?.data.accountName).toBe('佣金及手续费')
  })

  it('builds a stable invoice dedupe key', () => {
    const date = new Date(Date.UTC(2026, 0, 1))
    expect(invoiceDedupeKey({ kind: 'INPUT', invoiceNo: 'A', entityCode: 'FY', total: 100, invoiceDate: date })).toBe(
      invoiceDedupeKey({ kind: 'INPUT', invoiceNo: 'A', entityCode: 'FY', total: 100, invoiceDate: date }),
    )
  })

  it('parses monthly detail rows, skips totals, and flags duplicates', () => {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('明细')
    ws.addRow(['美团打车 2026-11 账单'])
    ws.addRow(['日期', '订单号', '金额', '税额', '费用类型', '员工', '备注'])
    ws.addRow(['2026-11-01', 'MT-001', 36.5, 2.07, '打车', '田昊', '世纪汇'])
    ws.addRow(['2026-11-02', 'MT-001', 36.5, 2.07, '打车', '田昊', '重复行'])
    ws.addRow(['2026-11-03', '', 12, 0, '用餐', '', '缺单号'])
    ws.addRow(['合计', '', 48.5, 2.07, '', '', ''])
    ws.addRow([])

    const result = parseMonthlyDetailWorkbook(
      wb,
      { supplierId: 'sup-1', supplierName: '美团', period: '2026-11', businessLine: '美团打车', entityCode: 'FY' },
      '美团打车_2026-11.xlsx',
    )
    expect(result.rows).toHaveLength(2)
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0].message).toContain('重复')
    expect(result.rows[0].data.detailNo).toBe('MT-001')
    expect(result.rows[0].data.amount).toBe(36.5)
    expect(result.rows[1].data.detailNo).toBe('美团打车-5')
    expect(result.rows[1].warnings.some((w) => w.includes('缺少单号'))).toBe(true)
  })
})
