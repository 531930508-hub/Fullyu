import { BadRequestException, Injectable } from '@nestjs/common'

export interface ResolvedReportPeriod {
  value: string
  months: string[]
  label: string
  from: Date
  to: Date
}

@Injectable()
export class ReportPeriodService {
  async resolve(input?: string): Promise<ResolvedReportPeriod> {
    const value = input?.trim() || this.defaultPeriod()
    const range = /^(\d{4}-(0[1-9]|1[0-2]))(?:\.\.(\d{4}-(0[1-9]|1[0-2])))?$/.exec(value)
    if (!range) throw new BadRequestException('期间格式应为 YYYY-MM 或 YYYY-MM..YYYY-MM')
    const fromMonth = range[1]
    const toMonth = range[3] || fromMonth
    if (fromMonth > toMonth) throw new BadRequestException('开始期间不能晚于结束期间')

    const months: string[] = []
    let cursor = new Date(Date.UTC(Number(fromMonth.slice(0, 4)), Number(fromMonth.slice(5, 7)) - 1, 1))
    const end = new Date(Date.UTC(Number(toMonth.slice(0, 4)), Number(toMonth.slice(5, 7)) - 1, 1))
    while (cursor <= end) {
      months.push(cursor.toISOString().slice(0, 7))
      cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1))
    }

    return {
      value,
      months,
      label: this.label(months),
      from: new Date(`${months[0]}-01T00:00:00.000Z`),
      to: new Date(Date.UTC(Number(toMonth.slice(0, 4)), Number(toMonth.slice(5, 7)), 1)),
    }
  }

  private label(months: string[]): string {
    const text = (month: string) => `${month.slice(0, 4)}年${Number(month.slice(5))}月`
    if (months.length === 1) return text(months[0])
    const first = months[0]
    const last = months[months.length - 1]
    if (first.slice(0, 4) === last.slice(0, 4)) {
      return `${text(first)}—${Number(last.slice(5))}月`
    }
    return `${text(first)}—${text(last)}`
  }

  private defaultPeriod(): string {
    const now = new Date()
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
  }
}