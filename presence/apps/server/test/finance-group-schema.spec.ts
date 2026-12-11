import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

afterAll(async () => {
  await prisma.$disconnect()
})

describe('finance group schema', () => {
  it.each([
    'fg_import_batch',
    'fg_bank_txn',
    'fg_reimbursement',
    'fg_reimbursement_payment',
    'fg_reimbursement_settlement',
    'fg_reimbursement_settlement_item',
    'fg_invoice',
    'fg_supplier',
    'fg_match_batch',
    'fg_match_item',
    'fg_account_rule',
    'fg_audit_log',
    'fg_exception',
    'fg_monthly_detail',
    'fg_exception_template',
    'fg_gl_voucher',
    'fg_gl_voucher_entry',
    'fg_kingdee_snapshot',
    'fg_internal_transfer',
  ])('has table %s', async (table) => {
    const rows = await prisma.$queryRawUnsafe<{ c: bigint }[]>(
      'SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?',
      table,
    )
    expect(Number(rows[0].c)).toBe(1)
  })
})
