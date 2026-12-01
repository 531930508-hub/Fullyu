import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'
import { instanceCodePrefix, resolveTemplateByCode } from './exception-template.util'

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
    const [total, rows, templates] = await Promise.all([
      this.prisma.fgException.count({ where }),
      this.prisma.fgException.findMany({
        where,
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.fgExceptionTemplate.findMany({ where: { active: true } }),
    ])
    return {
      items: rows.map((r) => {
        const template = resolveTemplateByCode(r.code, templates)
        return {
          ...r,
          amount: r.amount == null ? null : Number(r.amount),
          templateTitle: template?.title || null,
          defaultHandling: template?.defaultHandling || null,
          suggestionJson: r.suggestionJson || template?.suggestionJson || null,
        }
      }),
      total,
      page,
      pageSize,
    }
  }

  async templates() {
    return this.prisma.fgExceptionTemplate.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    })
  }

  async detail(id: string) {
    const row = await this.prisma.fgException.findUnique({ where: { id } })
    if (!row) throw new NotFoundException('异常记录不存在')
    const [templates, voucher, logs] = await Promise.all([
      this.prisma.fgExceptionTemplate.findMany(),
      row.voucherId
        ? this.prisma.fgGlVoucher.findUnique({
            where: { id: row.voucherId },
            include: { entries: { orderBy: { lineNo: 'asc' } } },
          })
        : null,
      this.prisma.fgAuditLog.findMany({
        where: { objectType: 'EXCEPTION', objectId: id },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ])
    const template = resolveTemplateByCode(row.code, templates)
    return {
      ...row,
      amount: row.amount == null ? null : Number(row.amount),
      template,
      suggestionJson: row.suggestionJson || template?.suggestionJson || null,
      voucher: voucher
        ? {
            ...voucher,
            totalDebit: Number(voucher.totalDebit),
            totalCredit: Number(voucher.totalCredit),
            entries: voucher.entries.map((entry) => ({
              ...entry,
              debit: Number(entry.debit),
              credit: Number(entry.credit),
            })),
          }
        : null,
      logs,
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
      detail?: string
      period?: string
    },
    operator: { adminId: string; username: string },
  ) {
    const rawCode = (data.code || '').trim()
    if (!rawCode || !data.fact?.trim()) throw new BadRequestException('异常编号与事实描述不能为空')
    const template = await this.prisma.fgExceptionTemplate.findUnique({ where: { code: rawCode } })
    let code = rawCode
    if (template) {
      const prefix = instanceCodePrefix(template.code)
      let sequence = (await this.prisma.fgException.count({ where: { code: { startsWith: prefix } } })) + 1
      code = `${prefix}${String(sequence).padStart(3, '0')}`
      while (await this.prisma.fgException.findUnique({ where: { code } })) {
        sequence += 1
        code = `${prefix}${String(sequence).padStart(3, '0')}`
      }
    } else {
      const exists = await this.prisma.fgException.findUnique({ where: { code } })
      if (exists) throw new BadRequestException('异常编号已存在')
    }
    const created = await this.prisma.fgException.create({
      data: {
        code,
        category: data.category || template?.category || '其他',
        fact: data.fact,
        objectType: data.objectType || null,
        objectId: data.objectId || null,
        count: data.count ?? null,
        amount: data.amount == null ? null : new Prisma.Decimal(data.amount),
        suggestion: data.suggestion || null,
        owner: data.owner || null,
        dueDate: data.dueDate ? new Date(`${data.dueDate}T00:00:00.000Z`) : null,
        detail: data.detail?.trim() || null,
        period: data.period || null,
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
    data: {
      status?: string
      result?: string
      owner?: string
      dueDate?: string
      suggestion?: string
      handlingMethod?: string
      evidenceJson?: unknown
      period?: string
      detail?: string
    },
    operator: { adminId: string; username: string },
  ) {
    const before = await this.prisma.fgException.findUnique({ where: { id } })
    if (!before) throw new NotFoundException('异常记录不存在')
    const closing = data.status === 'CLOSED'
    const handlingMethod = data.handlingMethod || before.handlingMethod
    if (closing) {
      if (!handlingMethod || handlingMethod === 'UNSET') {
        throw new BadRequestException('关闭前必须选择处理方式（手工凭证/不做账/修数据/等证据）')
      }
      if (!(data.result ?? before.result ?? '').trim()) {
        throw new BadRequestException('关闭前必须填写处理说明')
      }
      if (handlingMethod === 'MANUAL_VOUCHER') {
        if (!before.voucherId) throw new BadRequestException('请先生成或关联手工凭证，再关闭异常')
        const voucher = await this.prisma.fgGlVoucher.findUnique({ where: { id: before.voucherId } })
        if (!voucher) throw new BadRequestException('关联凭证不存在，请重新生成')
        if (voucher.status !== 'EXPORTED') {
          throw new BadRequestException('关联凭证尚未成功推送金蝶，不能关闭异常')
        }
      }
    }
    const updated = await this.prisma.fgException.update({
      where: { id },
      data: {
        ...(data.status ? { status: data.status as any } : {}),
        ...(data.result !== undefined ? { result: data.result } : {}),
        ...(data.owner !== undefined ? { owner: data.owner } : {}),
        ...(data.suggestion !== undefined ? { suggestion: data.suggestion } : {}),
        ...(data.handlingMethod ? { handlingMethod: data.handlingMethod as any } : {}),
        ...(data.evidenceJson !== undefined
          ? { evidenceJson: (data.evidenceJson ?? Prisma.JsonNull) as Prisma.InputJsonValue }
          : {}),
        ...(data.period ? { period: data.period } : {}),
        ...(data.detail !== undefined ? { detail: data.detail } : {}),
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
        beforeJson: {
          status: before.status,
          owner: before.owner,
          handlingMethod: before.handlingMethod,
        } as Prisma.InputJsonValue,
        afterJson: {
          status: updated.status,
          owner: updated.owner,
          result: updated.result,
          handlingMethod: updated.handlingMethod,
        } as Prisma.InputJsonValue,
        operatorId: operator.adminId,
        operatorName: operator.username,
      },
    })
    return { ...updated, amount: updated.amount == null ? null : Number(updated.amount) }
  }
}
