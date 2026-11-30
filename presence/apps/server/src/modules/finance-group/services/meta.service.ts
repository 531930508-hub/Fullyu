import { Injectable } from '@nestjs/common'
import { FgDataset } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'

@Injectable()
export class MetaService {
  constructor(private readonly prisma: PrismaService) {}

  async entities() {
    return this.prisma.fgEntity.findMany({ where: { active: true }, orderBy: { code: 'asc' } })
  }

  async stores() {
    return this.prisma.fgStore.findMany({ orderBy: [{ entityCode: 'asc' }, { name: 'asc' }] })
  }

  async accounts(keyword?: string, limit = 50) {
    const where = keyword
      ? { OR: [{ code: { contains: keyword } }, { name: { contains: keyword } }] }
      : {}
    return this.prisma.fgAccount.findMany({
      where,
      orderBy: { code: 'asc' },
      take: Math.min(200, Math.max(1, limit)),
    })
  }

  async suppliers(keyword?: string, limit = 50) {
    const where = keyword ? { name: { contains: keyword } } : {}
    return this.prisma.fgSupplier.findMany({
      where,
      orderBy: { name: 'asc' },
      take: Math.min(200, Math.max(1, limit)),
    })
  }

  async datasets() {
    const datasets = Object.values(FgDataset)
    const latest = await Promise.all(
      datasets.map(async (dataset) => {
        const batch = await this.prisma.fgImportBatch.findFirst({
          where: { dataset },
          orderBy: { importedAt: 'desc' },
        })
        return { dataset, latest: batch }
      }),
    )
    return latest
  }

  async batches(params: { dataset?: FgDataset; page?: number; pageSize?: number }) {
    const page = Math.max(1, Number(params.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 20))
    const where = params.dataset ? { dataset: params.dataset } : {}
    const [items, total] = await Promise.all([
      this.prisma.fgImportBatch.findMany({
        where,
        orderBy: { importedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.fgImportBatch.count({ where }),
    ])
    return {
      items: items.map((b) => ({ ...b, amountTotal: Number(b.amountTotal) })),
      total,
      page,
      pageSize,
    }
  }

  async rules() {
    return this.prisma.fgAccountRule.findMany({
      orderBy: [{ scope: 'asc' }, { priority: 'asc' }, { keyword: 'asc' }],
    })
  }
}
