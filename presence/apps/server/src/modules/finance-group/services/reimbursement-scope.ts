import { Prisma } from '@prisma/client'

// 员工报销口径：报销主表导入行按经办人视为垫资人；手工/已分类行按支付对象=员工。
// 2025 主账与对公供应商行不进入员工报销视图，可在详情里改支付对象后归入。
export const EMPLOYEE_REIMBURSEMENT_WHERE: Prisma.FgReimbursementWhereInput = {
  direction: 'EXPENSE',
  OR: [
    { payeeType: 'EMPLOYEE' },
    { payeeType: 'UNKNOWN', sourceTable: '05-报销主表', handler: { not: null } },
  ],
}

// 与 advanceNameOf 一致：已分类员工按支付对象，未分类的报销表行按经办人。
export function advanceNameWhere(name: string): Prisma.FgReimbursementWhereInput {
  return {
    OR: [
      { payeeType: 'EMPLOYEE', payeeName: name },
      { payeeType: 'EMPLOYEE', payeeName: null, handler: name },
      { payeeType: 'UNKNOWN', sourceTable: '05-报销主表', handler: name },
    ],
  }
}

export function advanceNameOf(row: {
  payeeType?: string | null
  payeeName?: string | null
  handler?: string | null
}): string {
  const name = row.payeeType === 'EMPLOYEE' ? row.payeeName || row.handler : row.handler || row.payeeName
  return String(name || '').trim()
}