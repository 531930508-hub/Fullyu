import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'

@Injectable()
export class ExceptionService {
  constructor(private readonly prisma: PrismaService) {}

  async list(params: {
    page?: number
    pageSize?: number
    status?: string
    category?: string
    owner?: string
    keyword?: string
  }) {
    const page = Math.max(1, Number(params.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 20))
    const where: Prisma.FgExceptionWhereInput = {}
    if (params.status) where.status = params.status as any
    if (params.category) where.category = params.category
    if (params.owner) where.owner = { contains: params.owner }
    if (params.keyword) {
      where.OR = [
        { code: { contains: params.keyword } },
        { fact: { contains: params.keyword } },
        { suggestion: { contains: params.keyword } },
      ]
    }
    const [total, rows] = await Promise.all([
      this.prisma.fgException.count({ where }),
      this.prisma.fgException.findMany({
        where,
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ])
    return {
      items: rows.map((r) => ({ ...r, amount: r.amount == null ? null : Number(r.amount) })),
      total,
      page,
      pageSize,
    }
  }

  async summary() {
    const [byStatus, byCategory, openRows] = await Promise.all([
      this.prisma.fgException.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.fgException.groupBy({ by: ['category'], _count: { _all: true } }),
      this.prisma.fgException.aggregate({
        where: { status: 'OPEN' },
        _count: { _all: true },
        _sum: { amount: true },
      }),
    ])
    return {
      open: openRows._count._all,
      openAmount: Number(openRows._sum.amount ?? 0),
      byStatus: byStatus.map((r) => ({ status: r.status, count: r._count._all })),
      byCategory: byCategory.map((r) => ({ category: r.category, count: r._count._all })),
    }
  }

  async create(
    data: {
      code: string
      category: string
      fact: string
      objectType?: string
      objectId?: string
      count?: number
      amount?: number
      suggestion?: string
      owner?: string
      dueDate?: string
    },
    operator: { adminId: string; username: string },
  ) {
    if (!data.code?.trim() || !data.fact?.trim()) throw new BadRequestException('异常编号与事实描述不能为空')
    const exists = await this.prisma.fgException.findUnique({ where: { code: data.code.trim() } })
    if (exists) throw new BadRequestException('异常编号已存在')
    const created = await this.prisma.fgException.create({
      data: {
        code: data.code.trim(),
        category: data.category || '其他',
        fact: data.fact,
        objectType: data.objectType || null,
        objectId: data.objectId || null,
        count: data.count ?? null,
        amount: data.amount == null ? null : new Prisma.Decimal(data.amount),
        suggestion: data.suggestion || null,
        owner: data.owner || null,
        dueDate: data.dueDate ? new Date(`${data.dueDate}T00:00:00.000Z`) : null,
      },
    })
    await this.prisma.fgAuditLog.create({
      data: {
        action: 'EXCEPTION_CREATE',
        objectType: 'EXCEPTION',
        objectId: created.id,
        afterJson: { code: created.code } as Prisma.InputJsonValue,
        operatorId: operator.adminId,
        operatorName: operator.username,
      },
    })
    return created
  }

  async update(
    id: string,
    data: { status?: string; result?: string; owner?: string; dueDate?: string; suggestion?: string },
    operator: { adminId: string; username: string },
  ) {
    const before = await this.prisma.fgException.findUnique({ where: { id } })
    if (!before) throw new NotFoundException('异常记录不存在')
    const closing = data.status === 'CLOSED'
    const updated = await this.prisma.fgException.update({
      where: { id },
      data: {
        ...(data.status ? { status: data.status as any } : {}),
        ...(data.result !== undefined ? { result: data.result } : {}),
        ...(data.owner !== undefined ? { owner: data.owner } : {}),
        ...(data.suggestion !== undefined ? { suggestion: data.suggestion } : {}),
        ...(data.dueDate !== undefined
          ? { dueDate: data.dueDate ? new Date(`${data.dueDate}T00:00:00.000Z`) : null }
          : {}),
        ...(closing ? { closedBy: operator.username, closedAt: new Date() } : {}),
        ...(data.status === 'OPEN' ? { closedBy: null, closedAt: null } : {}),
      },
    })
    await this.prisma.fgAuditLog.create({
      data: {
        action: closing ? 'EXCEPTION_CLOSE' : 'EXCEPTION_UPDATE',
        objectType: 'EXCEPTION',
        objectId: id,
        beforeJson: { status: before.status, owner: before.owner } as Prisma.InputJsonValue,
        afterJson: { status: updated.status, owner: updated.owner, result: updated.result } as Prisma.InputJsonValue,
        operatorId: operator.adminId,
        operatorName: operator.username,
      },
    })
    return { ...updated, amount: updated.amount == null ? null : Number(updated.amount) }
  }
}
