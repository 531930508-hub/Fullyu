import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { createHash } from 'crypto'
import { PrismaService } from '../../../common/prisma.service'
import { buildReportWorkbook } from '../excel/report-workbook'
import type { ReportPayload } from '../types/report.types'
import { CashFlowReportService } from './cash-flow-report.service'
import { ChannelReportService } from './channel-report.service'
import { DataQualityReportService } from './data-quality-report.service'
import { IntercompanyReportService } from './intercompany-report.service'
import { LaborReportService } from './labor-report.service'
import { PnlReportService } from './pnl-report.service'
import { ReportSnapshotService } from './report-snapshot.service'

export type ReportType = 'PNL' | 'CASH_FLOW' | 'CHANNEL' | 'LABOR' | 'INTERCOMPANY' | 'DATA_QUALITY'

export interface ExportInput {
  reportType: ReportType
  period?: string
  scopeKey?: string
  entityCode?: string
}

export interface ExportResult {
  fileName: string
  fileHash: string
  base64: string
  rowCount: number
  snapshotId: string
  exportId: string
}

const FILE_LABELS: Record<ReportType, string> = {
  PNL: '管理P&L',
  CASH_FLOW: '现金流',
  CHANNEL: '渠道',
  LABOR: '劳务',
  INTERCOMPANY: '往来',
  DATA_QUALITY: '数据质量',
}

@Injectable()
export class ReportExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly snapshots: ReportSnapshotService,
    private readonly pnl: PnlReportService,
    private readonly cashFlow: CashFlowReportService,
    private readonly channel: ChannelReportService,
    private readonly labor: LaborReportService,
    private readonly intercompany: IntercompanyReportService,
    private readonly dataQuality: DataQualityReportService,
  ) {}

  async export(input: ExportInput, operator: string): Promise<ExportResult> {
    const payload = await this.buildPayload(input)
    const scopeKey = input.scopeKey || payload.scopeKey
    const snapshot = await this.snapshots.create({
      reportType: input.reportType,
      period: payload.period.months[0],
      scopeKey,
      payload: payload as ReportPayload<unknown>,
      operator,
    })
    const { workbook, rowCount } = buildReportWorkbook(payload, snapshot.sourceFingerprint)
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer())
    const fileName = this.fileName(input.reportType, payload.period.value)
    const fileHash = createHash('sha256').update(buffer).digest('hex')

    const record = await this.prisma.fgReportExport.create({
      data: {
        snapshotId: snapshot.id,
        reportType: input.reportType,
        period: payload.period.months[0],
        scopeKey,
        fileName,
        fileHash,
        rowCount,
        exportedBy: operator,
        meta: {
          periodValue: payload.period.value,
          periodLabel: payload.period.label,
          gaps: payload.gaps.length,
        } as Prisma.InputJsonValue,
      },
    })

    return {
      fileName,
      fileHash,
      base64: buffer.toString('base64'),
      rowCount,
      snapshotId: snapshot.id,
      exportId: record.id,
    }
  }

  async rebuild(exportId: string): Promise<ExportResult & { hashMatches: boolean; snapshotStatus: string }> {
    const record = await this.prisma.fgReportExport.findUnique({ where: { id: exportId } })
    if (!record) throw new NotFoundException('导出记录不存在')
    if (!record.snapshotId) throw new BadRequestException('导出记录没有关联快照，无法重新生成')
    const snapshot = await this.prisma.fgReportSnapshot.findUnique({ where: { id: record.snapshotId } })
    if (!snapshot) throw new NotFoundException('报表快照不存在，无法重新生成')

    const payload = snapshot.payload as unknown as ReportPayload<any>
    const { workbook, rowCount } = buildReportWorkbook(payload, snapshot.sourceFingerprint)
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer())
    const fileHash = createHash('sha256').update(buffer).digest('hex')

    return {
      fileName: record.fileName,
      base64: buffer.toString('base64'),
      rowCount,
      fileHash,
      hashMatches: fileHash === record.fileHash,
      snapshotId: snapshot.id,
      snapshotStatus: snapshot.status,
      exportId: record.id,
    }
  }

  private async buildPayload(input: ExportInput): Promise<ReportPayload<any>> {
    switch (input.reportType) {
      case 'PNL':
        return this.pnl.build({ period: input.period, entityCode: this.entityOf(input) })
      case 'CASH_FLOW':
        return this.cashFlow.build({ period: input.period, entityCode: this.entityOf(input) })
      case 'CHANNEL':
        return this.channel.build({ period: input.period })
      case 'LABOR':
        return this.labor.build({ period: input.period })
      case 'INTERCOMPANY':
        return this.intercompany.build({ period: input.period })
      case 'DATA_QUALITY':
        return this.dataQuality.build({ period: input.period })
      default:
        throw new BadRequestException(`不支持的报表类型：${input.reportType}`)
    }
  }

  private entityOf(input: ExportInput): string | undefined {
    if (input.entityCode) return input.entityCode
    const scope = (input.scopeKey || '').trim()
    if (!scope || scope === 'GROUP' || scope === 'ALL') return undefined
    return scope
  }

  private fileName(reportType: ReportType, periodValue: string): string {
    const stamp = new Date()
      .toISOString()
      .replace(/[-:TZ.]/g, '')
      .slice(0, 14)
    const period = periodValue.includes('..')
      ? `${periodValue.slice(0, 7).replace('-', '')}_${periodValue.slice(-7).replace('-', '')}`
      : periodValue.replace('-', '')
    return `FY_财务报表_${period}_${FILE_LABELS[reportType]}_${stamp}.xlsx`
  }
}