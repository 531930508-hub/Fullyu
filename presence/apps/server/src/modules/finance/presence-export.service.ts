import { BadRequestException, Injectable } from '@nestjs/common'
import ExcelJS from 'exceljs'
import { PrismaService } from '../../common/prisma.service'
import {
  PresenceReportService,
  type PresenceQuery,
  type PresenceRange,
} from './presence-report.service'

export type PresenceExportType = 'courses' | 'community' | 'trainers'

const CST_OFFSET_MS = 8 * 60 * 60 * 1000

function yuan(fen: number): number {
  return Math.round(Number(fen) || 0) / 100
}

function isoDay(value: Date | string | null): string {
  if (!value) return ''
  const text = value instanceof Date ? value.toISOString() : String(value)
  return text.slice(0, 10)
}

function cstNowText(): string {
  return new Date(Date.now() + CST_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ')
}

interface ExportColumn {
  header: string
  key: string
  width: number
  money?: boolean
}

interface SheetData {
  title: string
  filterText: string
  columns: ExportColumn[]
  rows: Record<string, string | number | null>[]
  summary?: Record<string, string | number | null>
}

@Injectable()
export class PresenceExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly report: PresenceReportService,
  ) {}

  async exportTable(admin: any, type: string | undefined, query: PresenceQuery) {
    if (type === 'courses') return this.exportCourses(admin, query)
    if (type === 'community') return this.exportCommunity(admin, query)
    if (type === 'trainers') return this.exportTrainers(admin, query)
    throw new BadRequestException('导出类型应为 courses / community / trainers')
  }

  private async exportCourses(admin: any, query: PresenceQuery) {
    const { rows, range } = await this.report.collectCourseRows(admin, query)
    const orgName = await this.orgName(query.orgId)
    const columns: ExportColumn[] = [
      { header: '订单号', key: 'orderNo', width: 26 },
      { header: '类型', key: 'category', width: 16 },
      { header: '课程 / 畅练卡', key: 'name', width: 32 },
      { header: '归属组织', key: 'orgName', width: 18 },
      { header: '服务期开始', key: 'serviceStart', width: 14 },
      { header: '服务期结束', key: 'serviceEnd', width: 14 },
      { header: '实收(元)', key: 'periodCashFen', width: 16, money: true },
      { header: '确认收入(元)', key: 'periodRevenueFen', width: 16, money: true },
      { header: '退款冲减(元)', key: 'periodReversalFen', width: 16, money: true },
      { header: '累计确认(元)', key: 'cumulativeRevenueFen', width: 16, money: true },
      { header: '剩余预收(元)', key: 'deferredFen', width: 16, money: true },
    ]
    const sum = (pick: (row: (typeof rows)[number]) => number) =>
      rows.reduce((acc, row) => acc + pick(row), 0)
    const sheet: SheetData = {
      title: '在场业务看板 · 报课与畅练卡（历史）',
      filterText: this.filterText(range, orgName, query.keyword),
      columns,
      rows: rows.map((row) => ({
        orderNo: row.orderNo || row.orderId,
        category: row.category === 'MEMBER_CARD' ? '畅练卡（历史）' : '课程',
        name: row.name,
        orgName: row.orgName ?? '',
        serviceStart: isoDay(row.serviceStart),
        serviceEnd: isoDay(row.serviceEnd),
        periodCashFen: yuan(row.periodCashFen),
        periodRevenueFen: yuan(row.periodRevenueFen),
        periodReversalFen: yuan(row.periodReversalFen),
        cumulativeRevenueFen: yuan(row.cumulativeRevenueFen),
        deferredFen: yuan(row.deferredFen),
      })),
      summary: {
        orderNo: `合计（${rows.length} 笔）`,
        periodCashFen: yuan(sum((r) => r.periodCashFen)),
        periodRevenueFen: yuan(sum((r) => r.periodRevenueFen)),
        periodReversalFen: yuan(sum((r) => r.periodReversalFen)),
        cumulativeRevenueFen: yuan(sum((r) => r.cumulativeRevenueFen)),
        deferredFen: yuan(sum((r) => r.deferredFen)),
      },
    }
    return this.buildFile('报课与畅练卡', range, sheet, rows.length)
  }

  private async exportCommunity(admin: any, query: PresenceQuery) {
    const { rows, range } = await this.report.collectCommunityRows(admin, query)
    const orgName = await this.orgName(query.orgId)
    const columns: ExportColumn[] = [
      { header: '社群', key: 'communityName', width: 30 },
      { header: '主理人', key: 'hostName', width: 18 },
      { header: '代收(元)', key: 'periodCashFen', width: 16, money: true },
      { header: '手续费(元)', key: 'periodFeeFen', width: 16, money: true },
      { header: '退款冲减(元)', key: 'periodReversalFen', width: 16, money: true },
      { header: '累计手续费(元)', key: 'cumulativeFeeFen', width: 16, money: true },
      { header: '累计应结主理人(元)', key: 'payableFen', width: 18, money: true },
    ]
    const sum = (pick: (row: (typeof rows)[number]) => number) =>
      rows.reduce((acc, row) => acc + pick(row), 0)
    const sheet: SheetData = {
      title: '在场业务看板 · 社群代收',
      filterText: this.filterText(range, orgName, query.keyword),
      columns,
      rows: rows.map((row) => ({
        communityName: row.communityName,
        hostName: row.hostName,
        periodCashFen: yuan(row.periodCashFen),
        periodFeeFen: yuan(row.periodFeeFen),
        periodReversalFen: yuan(row.periodReversalFen),
        cumulativeFeeFen: yuan(row.cumulativeFeeFen),
        payableFen: yuan(row.payableFen),
      })),
      summary: {
        communityName: `合计（${rows.length} 个社群）`,
        periodCashFen: yuan(sum((r) => r.periodCashFen)),
        periodFeeFen: yuan(sum((r) => r.periodFeeFen)),
        periodReversalFen: yuan(sum((r) => r.periodReversalFen)),
        cumulativeFeeFen: yuan(sum((r) => r.cumulativeFeeFen)),
        payableFen: yuan(sum((r) => r.payableFen)),
      },
    }
    return this.buildFile('社群代收', range, sheet, rows.length)
  }

  private async exportTrainers(admin: any, query: PresenceQuery) {
    const { rows, range } = await this.report.collectTrainerRows(admin, query)
    const orgName = await this.orgName(query.orgId)
    const columns: ExportColumn[] = [
      { header: '导师', key: 'trainerName', width: 16 },
      { header: '课程', key: 'courseName', width: 32 },
      { header: '归属组织', key: 'orgName', width: 18 },
      { header: '课时', key: 'hours', width: 10 },
      { header: '时薪(元)', key: 'rate', width: 14, money: true },
      { header: '结算金额(元)', key: 'amountFen', width: 16, money: true },
      { header: '补差', key: 'adjusted', width: 10 },
      { header: '结算日', key: 'entryDate', width: 14 },
    ]
    const sum = (pick: (row: (typeof rows)[number]) => number) =>
      rows.reduce((acc, row) => acc + pick(row), 0)
    const hours = rows.reduce((acc, row) => acc + (row.hours ?? 0), 0)
    const sheet: SheetData = {
      title: '在场业务看板 · 导师结算',
      filterText: this.filterText(range, orgName, query.keyword),
      columns,
      rows: rows.map((row) => ({
        trainerName: row.trainerName,
        courseName: row.courseName,
        orgName: row.orgName ?? '',
        hours: row.hours ?? '',
        rate: row.rate === null ? '' : Number(row.rate),
        amountFen: yuan(row.amountFen),
        adjusted: row.adjusted ? '是' : '否',
        entryDate: isoDay(row.entryDate),
      })),
      summary: {
        trainerName: `合计（${rows.length} 笔）`,
        hours: rows.some((r) => r.hours !== null) ? Number(hours.toFixed(2)) : '',
        amountFen: yuan(sum((r) => r.amountFen)),
      },
    }
    return this.buildFile('导师结算', range, sheet, rows.length)
  }

  private async buildFile(
    label: string,
    range: PresenceRange,
    sheetData: SheetData,
    count: number,
  ) {
    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet(label)
    this.fillSheet(sheet, sheetData)
    const buffer = await workbook.xlsx.writeBuffer()
    const suffix =
      range.mode === 'month'
        ? range.month
        : range.mode === 'day'
          ? range.startDate
          : `${range.startDate}至${range.endDate}`
    return {
      fileName: `在场业务_${label}_${suffix}.xlsx`,
      base64: Buffer.from(buffer).toString('base64'),
      count,
    }
  }

  private fillSheet(sheet: ExcelJS.Worksheet, data: SheetData): void {
    sheet.columns = data.columns.map((column) => ({ width: column.width }))
    const titleRow = sheet.addRow([data.title])
    titleRow.font = { bold: true, size: 14 }
    sheet.addRow([data.filterText])
    const headerRow = sheet.addRow(data.columns.map((column) => column.header))
    headerRow.font = { bold: true }
    headerRow.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5EEE5' } }
      cell.border = { bottom: { style: 'thin' } }
    })
    for (const row of data.rows) {
      const added = sheet.addRow(data.columns.map((column) => row[column.key] ?? ''))
      data.columns.forEach((column, index) => {
        if (column.money) added.getCell(index + 1).numFmt = '#,##0.00'
      })
    }
    if (data.summary) {
      const summaryRow = sheet.addRow(data.columns.map((column) => data.summary![column.key] ?? ''))
      summaryRow.font = { bold: true }
      data.columns.forEach((column, index) => {
        if (column.money) summaryRow.getCell(index + 1).numFmt = '#,##0.00'
      })
    }
    sheet.mergeCells(1, 1, 1, data.columns.length)
    sheet.mergeCells(2, 1, 2, data.columns.length)
    sheet.views = [{ state: 'frozen', ySplit: 3 }]
  }

  private filterText(range: PresenceRange, orgName: string | null, keyword?: string): string {
    const period =
      range.mode === 'month'
        ? `按月 ${range.month}`
        : range.mode === 'day'
          ? `按日 ${range.startDate}`
          : `按区间 ${range.startDate} 至 ${range.endDate}`
    return [
      `筛选条件：${period}`,
      `组织：${orgName ?? '全部'}`,
      `关键词：${keyword?.trim() || '无'}`,
      `导出时间：${cstNowText()}`,
    ].join(' ｜ ')
  }

  private async orgName(orgId?: string): Promise<string | null> {
    if (!orgId) return null
    const org = await this.prisma.organization
      .findUnique({ where: { id: orgId }, select: { name: true, shortName: true } })
      .catch(() => null)
    return org ? org.shortName || org.name : orgId
  }
}
