import { readFileSync } from 'fs'
import * as path from 'path'
import { FgDataset, PrismaClient } from '@prisma/client'
import { ImportService } from '../src/modules/finance-group/services/import.service'
import { AccountSuggestService } from '../src/modules/finance-group/services/account-suggest.service'
import { SupplierService } from '../src/modules/finance-group/services/supplier.service'
import { MatchingService } from '../src/modules/finance-group/services/matching.service'
import { KingdeeService } from '../src/modules/finance-group/services/kingdee.service'

const DATA_DIR = process.env.FINANCE_DATA_DIR || '/Users/th/Desktop/Fullyu-Finance'
const BANK_FILE = path.join(DATA_DIR, '03-数据源与历史账/清洗结果/银行流水/FY-FU-SJ_银行流水_202504-202611_v2.xlsx')
const REIMB_FILE = path.join(DATA_DIR, '03-数据源与历史账/清洗结果/202611/FY_发票与报销_202504-202611_v1.xlsx')
const INVOICE_FILE = path.join(DATA_DIR, '03-数据源与历史账/清洗结果/202611/FY_发票全量_进销项_202504-202610_v2.xlsx')
const COA_FILE = path.join(DATA_DIR, '01-基础架构/02-COA集团统一科目表-v2-对齐金蝶.xlsx')
const R09_FILE = path.join(DATA_DIR, '05-月度账务/历史凭证/FY_美团平台凭证_202507-202610_v1.xlsx')
const QINGLIAO_OPERATING_FILE = path.join(
  DATA_DIR,
  '03-数据源与历史账/清洗结果/轻疗/轻疗_经营数据_202510-202611_v1.xlsx',
)
const QINGLIAO_LABOR_FILE = path.join(
  DATA_DIR,
  '03-数据源与历史账/清洗结果/轻疗/轻疗_劳务服务费_202510-202610_v1.xlsx',
)

const FILES: Record<FgDataset, string> = {
  COA: COA_FILE,
  BANK: BANK_FILE,
  INVOICE_INPUT: INVOICE_FILE,
  INVOICE_OUTPUT: INVOICE_FILE,
  REIMBURSEMENT: REIMB_FILE,
  MAIN_LEDGER: REIMB_FILE,
  REIMB_PAYMENT: REIMB_FILE,
  EXCEPTION: REIMB_FILE,
  MONTHLY_DETAIL: '',
  INTERNAL_TRANSFER: BANK_FILE,
  R09_VOUCHER: R09_FILE,
  QINGLIAO_OPERATING: QINGLIAO_OPERATING_FILE,
  QINGLIAO_LABOR: QINGLIAO_LABOR_FILE,
}

const ORDER: FgDataset[] = [
  'COA',
  'BANK',
  'INVOICE_INPUT',
  'INVOICE_OUTPUT',
  'REIMBURSEMENT',
  'MAIN_LEDGER',
  'REIMB_PAYMENT',
  'EXCEPTION',
  'INTERNAL_TRANSFER',
  'R09_VOUCHER',
  'QINGLIAO_OPERATING',
  'QINGLIAO_LABOR',
]

async function main() {
  const arg = process.argv.find((a) => a.startsWith('--datasets='))
  const selected = arg
    ? arg.slice('--datasets='.length).split(',').map((s) => s.trim()).filter(Boolean) as FgDataset[]
    : ORDER
  const prisma = new PrismaClient()
  const accountSuggest = new AccountSuggestService(prisma as any)
  const supplierService = new SupplierService(prisma as any)
  const kingdeeService = new KingdeeService()
  const importService = new ImportService(prisma as any, accountSuggest, supplierService, kingdeeService)

  try {
    for (const dataset of selected) {
      const file = FILES[dataset]
      if (!file) throw new Error(`未知数据集：${dataset}`)
      const buffer = readFileSync(file)
      const result = await importService.import(
        dataset,
        path.basename(file),
        buffer.toString('base64'),
        'import-script',
      )
      console.log(JSON.stringify(result))
    }

    if (process.env.AUTO_SUGGEST === '1') {
      const matching = new MatchingService(prisma as any)
      const results = await matching.autoSuggest({ limit: Number(process.env.SUGGEST_LIMIT || 100) })
      for (const item of results) console.log('[suggest]', JSON.stringify(item))
    }
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
