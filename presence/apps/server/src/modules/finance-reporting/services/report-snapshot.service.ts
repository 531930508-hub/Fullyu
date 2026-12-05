import { Injectable, NotFoundException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'
import type { ReportPayload } from '../types/report.types'
import { ReportSourceService } from './report-source.service'

@Injectable()
export class ReportSnapshotService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sources: ReportSourceService,
  ) {}

  async create(input: {
    reportType: string
    period: string
    scopeKey: string
    payload: ReportPayload<unknown>
    operator: string
  }) {
    const payload = JSON.parse(JSON.stringify(input.payload)) as ReportPayload<unknown>
    const fingerprint = this.sources.fingerprint({
      reportType: input.reportType,
      period: payload.period.value,
      scopeKey: input.scopeKey,
      gaps: payload.gaps,
      sources: payload.sources,
      data: payload.data,
    })
    return this.prisma.fgReportSnapshot.create({
      data: {
        reportType: input.reportType,
        period: input.period,
        scopeKey: input.scopeKey,
        payload: payload as unknown as Prisma.InputJsonValue,
        sourceFingerprint: fingerprint,
        status: 'DRAFT',
        createdBy: input.operator,
      },
    })
  }

  async finalize(id: string, operator: string) {
    const snapshot = await this.prisma.fgReportSnapshot.findUnique({ where: { id } })
    if (!snapshot) throw new NotFoundException('报表快照不存在')
    return this.prisma.fgReportSnapshot.update({
      where: { id },
      data: { status: 'FINAL', finalizedBy: operator, finalizedAt: new Date() },
    })
  }

  async get(id: string) {
    const snapshot = await this.prisma.fgReportSnapshot.findUnique({ where: { id } })
    if (!snapshot) throw new NotFoundException('报表快照不存在')
    return snapshot
  }

  async list(reportType: string, period: string, scopeKey: string) {
    return this.prisma.fgReportSnapshot.findMany({
      where: { reportType, period, scopeKey },
      orderBy: { createdAt: 'desc' },
      take: 20,
    })
  }
}