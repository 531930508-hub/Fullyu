import { BadRequestException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { ReimbursementSettlementService } from '../src/modules/finance-group/services/reimbursement-settlement.service'

type Row = {
  id: string
  sourceTable: string
  sourceNo: string
  date: Date
  month: string
  item: string
  handler: string | null
  payerName: string | null
  payerCode: string | null
  attributionEntityCode: string | null
  amountAbs: number
  direction: string
  invoiceNo: string | null
  invoiceDate: Date | null
  bankAmount: number | null
  bankTime: Date | null
  bankCounterparty: string | null
  paymentStatus: string
  invoiceStatus: string
  payeeType: string
  payeeUserId: string | null
  payeeName: string | null
}

function makeRow(partial: Partial<Row>): Row {
  return {
    id: 'r1',
    sourceTable: '05-报销主表',
    sourceNo: '1',
    date: new Date(Date.UTC(2026, 10, 1)),
    month: '2026-11',
    item: '门店物料',
    handler: '张三',
    payerName: '上海馥愈企业发展有限公司',
    payerCode: 'FY',
    attributionEntityCode: 'FY',
    amountAbs: 100,
    direction: 'EXPENSE',
    invoiceNo: null,
    invoiceDate: null,
    bankAmount: null,
    bankTime: null,
    bankCounterparty: null,
    paymentStatus: 'UNPAID',
    invoiceStatus: 'MISSING',
    payeeType: 'UNKNOWN',
    payeeUserId: null,
    payeeName: null,
    ...partial,
  }
}

function makePrisma(rows: Row[], items: any[] = []) {
  const state = {
    rows: rows.map((row) => ({ ...row })),
    items: [...items],
    settlements: [] as any[],
    audits: [] as any[],
  }
  const prisma: any = {
    fgReimbursement: {
      findMany: jest.fn(async ({ where }: any) => {
        const matchesSub = (row: Row, sub: any): boolean => {
          if (sub.payeeType && row.payeeType !== sub.payeeType) return false
          if (sub.sourceTable && row.sourceTable !== sub.sourceTable) return false
          if (sub.payeeName && row.payeeName !== sub.payeeName) return false
          if (sub.payeeName === null && row.payeeName != null) return false
          if (typeof sub.handler === 'string' && row.handler !== sub.handler) return false
          if (sub.handler && typeof sub.handler === 'object' && sub.handler.not === null && row.handler == null) return false
          return true
        }
        const matchesCondition = (row: Row, condition: any): boolean => {
          if (condition.paymentStatus?.in && !condition.paymentStatus.in.includes(row.paymentStatus)) return false
          if (condition.payerCode && row.payerCode !== condition.payerCode) return false
          if (condition.direction && row.direction !== condition.direction) return false
          if (Array.isArray(condition.OR) && !condition.OR.some((sub: any) => matchesSub(row, sub))) return false
          return true
        }
        let rows = state.rows
        const ids = where?.id?.in
        if (ids) rows = rows.filter((row) => ids.includes(row.id))
        const conditions = Array.isArray(where?.AND) ? where.AND : []
        for (const condition of conditions) {
          rows = rows.filter((row) => matchesCondition(row, condition))
        }
        if (where?.paymentStatus?.in) {
          rows = rows.filter((row) => where.paymentStatus.in.includes(row.paymentStatus))
        }
        return rows
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const row = state.rows.find((item) => item.id === where.id)
        if (!row) throw new Error('row not found')
        Object.assign(row, data)
        return row
      }),
    },
    fgReimbursementSettlementItem: {
      findMany: jest.fn(async ({ where }: any) => {
        const ids = where?.reimbursementId?.in
        const settlementIds = where?.settlementId?.in
        return state.items.filter((item) => {
          if (ids && !ids.includes(item.reimbursementId)) return false
          if (settlementIds && !settlementIds.includes(item.settlementId)) return false
          return true
        })
      }),
      createMany: jest.fn(async ({ data }: any) => {
        state.items.push(...data)
        return { count: data.length }
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        const before = state.items.length
        state.items = state.items.filter((item) => item.settlementId !== where.settlementId)
        return { count: before - state.items.length }
      }),
    },
    fgReimbursementSettlement: {
      create: jest.fn(async ({ data }: any) => {
        const settlement = { id: `s${state.settlements.length + 1}`, ...data }
        state.settlements.push(settlement)
        return settlement
      }),
      count: jest.fn(async () => state.settlements.length),
      findMany: jest.fn(async () => state.settlements),
      findUnique: jest.fn(async ({ where }: any) => {
        const settlement = state.settlements.find((item) => item.id === where.id)
        if (!settlement) return null
        return { ...settlement, items: state.items.filter((item) => item.settlementId === settlement.id) }
      }),
      delete: jest.fn(async ({ where }: any) => {
        state.settlements = state.settlements.filter((item) => item.id !== where.id)
        return {}
      }),
    },
    fgAuditLog: {
      create: jest.fn(async ({ data }: any) => {
        state.audits.push(data)
        return data
      }),
    },
    adminUser: {
      findFirst: jest.fn(async () => ({ id: 'u1', name: '张三' })),
    },
  }
  prisma.$transaction = jest.fn((cb: (tx: any) => unknown) => cb(prisma))
  return { prisma, state }
}

const operator = { adminId: 'admin-1', username: '田昊' }

describe('ReimbursementSettlementService', () => {
  it('aggregates unpaid employee rows by advance payer', async () => {
    const { prisma } = makePrisma([
      makeRow({ id: 'r1', handler: '张三', amountAbs: 100, invoiceStatus: 'MISSING' }),
      makeRow({ id: 'r2', handler: '张三', amountAbs: 50.5, invoiceStatus: 'PENDING', date: new Date(Date.UTC(2026, 10, 10)) }),
      makeRow({ id: 'r3', handler: '李四', payerCode: 'SJ', payerName: '上海世纪福愈', amountAbs: 30, date: new Date(Date.UTC(2026, 9, 1)) }),
      makeRow({ id: 'r4', handler: '张三', amountAbs: 999, paymentStatus: 'PAID' }),
    ])
    const service = new ReimbursementSettlementService(prisma)
    const summary = await service.employeeSummary()
    expect(summary).toMatchObject({ totalCount: 3, totalAmount: 180.5, missingInvoice: 2, employeeCount: 2 })
    expect(summary.employees[0]).toMatchObject({
      name: '张三',
      count: 2,
      amount: 150.5,
      missingInvoice: 1,
      payerCodes: ['FY'],
    })
    expect(summary.employees[1]).toMatchObject({ name: '李四', count: 1, amount: 30, payerCodes: ['SJ'] })
  })

  it('excludes rows already covered by a settlement batch from the summary', async () => {
    const { prisma } = makePrisma(
      [makeRow({ id: 'r1' }), makeRow({ id: 'r2', amountAbs: 20 })],
      [{ reimbursementId: 'r1', settlementId: 's0', amount: 100 }],
    )
    const service = new ReimbursementSettlementService(prisma)
    const summary = await service.employeeSummary()
    expect(summary.totalCount).toBe(1)
    expect(summary.totalAmount).toBe(20)
  })

  it('settles a batch, marks rows paid with the real bank date and writes an audit log', async () => {
    const { prisma, state } = makePrisma([
      makeRow({ id: 'r1', amountAbs: 100 }),
      makeRow({ id: 'r2', amountAbs: 50.5 }),
    ])
    const service = new ReimbursementSettlementService(prisma)
    const result = await service.settle(
      {
        date: '2026-12-15',
        payerCode: 'FY',
        payeeName: '张三',
        reimbursementIds: ['r1', 'r2'],
        amount: 150.5,
        bankSerialNo: 'BANK-001',
        remark: '11月报销批量结算',
      },
      operator,
    )
    expect(result).toMatchObject({ count: 2, amount: 150.5, payeeName: '张三', payerCode: 'FY' })
    expect(state.rows.every((row) => row.paymentStatus === 'PAID')).toBe(true)
    expect(new Date(state.rows[0].bankTime).toISOString().slice(0, 10)).toBe('2026-12-15')
    expect(state.rows[0].bankCounterparty).toBe('张三')
    expect(Number(state.rows[0].bankAmount)).toBe(100)
    expect(state.rows[0].payeeType).toBe('EMPLOYEE')
    expect(state.rows[0].payeeName).toBe('张三')
    expect(state.items).toHaveLength(2)
    expect(state.audits[0]).toMatchObject({ action: 'REIMB_SETTLEMENT_CREATE', objectId: 's1' })
  })

  it('rejects a batch that mixes different advance payers', async () => {
    const { prisma } = makePrisma([makeRow({ id: 'r1' }), makeRow({ id: 'r2', handler: '李四' })])
    const service = new ReimbursementSettlementService(prisma)
    await expect(
      service.settle(
        { date: '2026-12-15', payerCode: 'FY', payeeName: '张三', reimbursementIds: ['r1', 'r2'], amount: 200 },
        operator,
      ),
    ).rejects.toThrow(BadRequestException)
  })

  it('rejects a batch whose entered amount does not equal the selected total', async () => {
    const { prisma } = makePrisma([makeRow({ id: 'r1', amountAbs: 100 })])
    const service = new ReimbursementSettlementService(prisma)
    await expect(
      service.settle(
        { date: '2026-12-15', payerCode: 'FY', payeeName: '张三', reimbursementIds: ['r1'], amount: 99.99 },
        operator,
      ),
    ).rejects.toThrow('实付金额')
  })

  it('rejects a batch containing a paid or already settled row', async () => {
    const paid = makeRow({ id: 'r1', paymentStatus: 'PAID' })
    const { prisma } = makePrisma([paid])
    const service = new ReimbursementSettlementService(prisma)
    await expect(
      service.settle(
        { date: '2026-12-15', payerCode: 'FY', payeeName: '张三', reimbursementIds: ['r1'], amount: 100 },
        operator,
      ),
    ).rejects.toThrow('已支付')

    const settled = makePrisma(
      [makeRow({ id: 'r1' })],
      [{ reimbursementId: 'r1', settlementId: 's0', amount: 100 }],
    )
    const settledService = new ReimbursementSettlementService(settled.prisma)
    await expect(
      settledService.settle(
        { date: '2026-12-15', payerCode: 'FY', payeeName: '张三', reimbursementIds: ['r1'], amount: 100 },
        operator,
      ),
    ).rejects.toThrow('已结算')
  })

  it('turns a concurrent unique conflict into a friendly retry message', async () => {
    const { prisma } = makePrisma([makeRow({ id: 'r1' })])
    prisma.$transaction = jest.fn(async () => {
      throw new Prisma.PrismaClientKnownRequestError('unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
      })
    })
    const service = new ReimbursementSettlementService(prisma)
    await expect(
      service.settle(
        { date: '2026-12-15', payerCode: 'FY', payeeName: '张三', reimbursementIds: ['r1'], amount: 100 },
        operator,
      ),
    ).rejects.toThrow('已被结算')
  })

  it('rejects rows that belong to another payer entity', async () => {
    const { prisma } = makePrisma([makeRow({ id: 'r1', payerCode: 'SJ', payerName: '上海世纪福愈' })])
    const service = new ReimbursementSettlementService(prisma)
    await expect(
      service.settle(
        { date: '2026-12-15', payerCode: 'FY', payeeName: '张三', reimbursementIds: ['r1'], amount: 100 },
        operator,
      ),
    ).rejects.toThrow('付款主体')
  })

  it('voids a settlement and restores the previous payment facts', async () => {
    const { prisma, state } = makePrisma([makeRow({ id: 'r1', amountAbs: 100, paymentStatus: 'TO_CONFIRM' })])
    const service = new ReimbursementSettlementService(prisma)
    await service.settle(
      { date: '2026-12-15', payerCode: 'FY', payeeName: '张三', reimbursementIds: ['r1'], amount: 100 },
      operator,
    )
    expect(state.rows[0].paymentStatus).toBe('PAID')
    await service.voidSettlement('s1', operator)
    expect(state.rows[0].paymentStatus).toBe('TO_CONFIRM')
    expect(state.rows[0].bankTime).toBeNull()
    expect(state.rows[0].bankAmount).toBeNull()
    expect(state.settlements).toHaveLength(0)
    expect(state.audits.some((audit) => audit.action === 'REIMB_SETTLEMENT_VOID')).toBe(true)
  })

  it('matches candidates by advance payer instead of the handler when a payee is assigned', async () => {
    const { prisma } = makePrisma([
      makeRow({ id: 'r1', payeeType: 'EMPLOYEE', payeeName: '张三', handler: '李四', amountAbs: 100 }),
      makeRow({ id: 'r2', payeeType: 'UNKNOWN', sourceTable: '05-报销主表', handler: '李四', amountAbs: 50 }),
    ])
    const service = new ReimbursementSettlementService(prisma)
    const zhang = await service.settleCandidates({ payeeName: '张三', payerCode: 'FY' })
    expect(zhang.count).toBe(1)
    expect(zhang.items[0]).toMatchObject({ id: 'r1', advanceName: '张三' })
    const li = await service.settleCandidates({ payeeName: '李四', payerCode: 'FY' })
    expect(li.count).toBe(1)
    expect(li.items[0]).toMatchObject({ id: 'r2', advanceName: '李四' })
  })

  it('returns settle candidates for one advance payer and payer entity', async () => {
    const { prisma } = makePrisma(
      [
        makeRow({ id: 'r1', amountAbs: 100 }),
        makeRow({ id: 'r2', amountAbs: 50.5, date: new Date(Date.UTC(2026, 10, 10)) }),
        makeRow({ id: 'r3', handler: '李四', amountAbs: 30 }),
        makeRow({ id: 'r4', payerCode: 'SJ', payerName: '上海世纪福愈', amountAbs: 20 }),
      ],
      [{ reimbursementId: 'r2', settlementId: 's0', amount: 50.5 }],
    )
    const service = new ReimbursementSettlementService(prisma)
    const result = await service.settleCandidates({ payeeName: '张三', payerCode: 'FY' })
    expect(result).toMatchObject({ count: 1, totalAmount: 100, payeeName: '张三' })
    expect(result.items[0]).toMatchObject({ id: 'r1', advanceName: '张三', payerCode: 'FY' })
  })

  it('lists settlement batches with the reimbursements they cover', async () => {
    const { prisma } = makePrisma([
      makeRow({ id: 'r1', amountAbs: 100 }),
      makeRow({ id: 'r2', amountAbs: 50.5 }),
    ])
    const service = new ReimbursementSettlementService(prisma)
    await service.settle(
      { date: '2026-12-15', payerCode: 'FY', payeeName: '张三', reimbursementIds: ['r1', 'r2'], amount: 150.5 },
      operator,
    )
    const result = await service.settlements({})
    expect(result.total).toBe(1)
    expect(result.items[0]).toMatchObject({
      payeeName: '张三',
      payerCode: 'FY',
      amount: 150.5,
      bankSerialNo: null,
    })
    expect(result.items[0].items).toHaveLength(2)
    expect(result.items[0].items[0].reimbursement).toMatchObject({ id: 'r1', item: '门店物料' })
  })
})