import * as path from 'path'
import { parseBankWorkbook } from '../src/modules/finance-group/parsers/bank.parser'
import { parseCoaWorkbook } from '../src/modules/finance-group/parsers/coa.parser'
import { parseInvoiceWorkbook } from '../src/modules/finance-group/parsers/invoice.parser'
import {
  parseMainLedgerWorkbook,
  parseReimbursementPaymentWorkbook,
  parseReimbursementWorkbook,
} from '../src/modules/finance-group/parsers/reimbursement.parser'
import { invoiceDedupeKey } from '../src/modules/finance-group/parsers/types'
import { loadWorkbookFromFile } from '../src/modules/finance-group/parsers/workbook'

const DATA_DIR = process.env.FINANCE_DATA_DIR || '/Users/th/Desktop/Fullyu-Finance'
const BANK_FILE = path.join(DATA_DIR, '03-数据源与历史账/清洗结果/银行流水/FY-FU-SJ_银行流水_202504-202611_v2.xlsx')
const REIMB_FILE = path.join(DATA_DIR, '03-数据源与历史账/清洗结果/202611/FY_发票与报销_202504-202611_v1.xlsx')
const INVOICE_FILE = path.join(DATA_DIR, '03-数据源与历史账/清洗结果/202611/FY_发票全量_进销项_202504-202610_v2.xlsx')
const COA_FILE = path.join(DATA_DIR, '01-基础架构/02-COA集团统一科目表-v2-对齐金蝶.xlsx')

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

  it('parses 327 accounts', async () => {
    const wb = await loadWorkbookFromFile(COA_FILE)
    const result = parseCoaWorkbook(wb)
    expect(result.errors).toEqual([])
    expect(result.rows).toHaveLength(327)
    expect(result.rows.find((r) => r.data.code === '1002')?.data.isDetail).toBe(true)
  })

  it('builds a stable invoice dedupe key', () => {
    const date = new Date(Date.UTC(2026, 0, 1))
    expect(invoiceDedupeKey({ kind: 'INPUT', invoiceNo: 'A', entityCode: 'FY', total: 100, invoiceDate: date })).toBe(
      invoiceDedupeKey({ kind: 'INPUT', invoiceNo: 'A', entityCode: 'FY', total: 100, invoiceDate: date }),
    )
  })
})
