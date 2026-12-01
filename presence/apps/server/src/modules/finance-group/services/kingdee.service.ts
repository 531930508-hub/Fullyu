import { BadRequestException, Injectable, Logger } from '@nestjs/common'
import { randomUUID } from 'crypto'

interface CachedToken {
  value: string
  expiresAt: number
}

export interface KingdeeVoucherPayload {
  bookCode: string
  voucherWord: string
  voucherDate: string
  currency: string
  exchangeRate: number
  remark: string | null
  entries: {
    summary: string
    accountCode: string
    debit: number
    credit: number
  }[]
}

const VOUCHER_WORD_CODES: Record<string, string> = {
  记: '0001',
  收: '0002',
  付: '0003',
  转: '0004',
}

@Injectable()
export class KingdeeService {
  private readonly logger = new Logger(KingdeeService.name)
  private token: CachedToken | null = null

  isConfigured(): boolean {
    return Boolean(
      process.env.KINGDEE_BASE_URL &&
        process.env.KINGDEE_CLIENT_ID &&
        process.env.KINGDEE_CLIENT_SECRET &&
        process.env.KINGDEE_USERNAME,
    )
  }

  isExportEnabled(): boolean {
    return process.env.KINGDEE_VOUCHER_EXPORT_ENABLED === 'true'
  }

  bookOfEntity(entityCode: string): string | null {
    const raw = process.env.KINGDEE_BOOK_MAP
    if (raw) {
      try {
        const map = JSON.parse(raw) as Record<string, string>
        if (map[entityCode]) return map[entityCode]
      } catch {
        this.logger.warn('KINGDEE_BOOK_MAP 不是合法 JSON，已回退到默认映射')
      }
    }
    if (entityCode === 'FY') return 'fullyu@01'
    return null
  }

  async saveVoucher(payload: KingdeeVoucherPayload): Promise<{ kingdeeVoucherId: string | null; kingdeeVoucherNo: string | null; response: unknown }> {
    if (!this.isExportEnabled()) {
      throw new BadRequestException('金蝶凭证导出尚未启用，请先完成账套联调并设置 KINGDEE_VOUCHER_EXPORT_ENABLED=true')
    }
    if (!this.isConfigured()) {
      throw new BadRequestException('金蝶接口未配置（缺少 KINGDEE_BASE_URL / CLIENT_ID / CLIENT_SECRET / USERNAME）')
    }
    const wordCode = VOUCHER_WORD_CODES[payload.voucherWord]
    if (!wordCode) throw new BadRequestException(`不支持的凭证字：${payload.voucherWord}`)
    const token = await this.getToken()
    const body = {
      data: {
        book_number: payload.bookCode,
        vouchertype_number: wordCode,
        bizdate: payload.voucherDate,
        voucher_date: payload.voucherDate,
        currency_number: payload.currency,
        exchange_rate: payload.exchangeRate,
        remark: payload.remark || undefined,
        entries: payload.entries.map((entry, index) => ({
          seq: index + 1,
          summary: entry.summary,
          account_number: entry.accountCode,
          debit_amount: entry.debit,
          credit_amount: entry.credit,
          currency_number: payload.currency,
          exchange_rate: payload.exchangeRate,
        })),
      },
    }
    const response = await this.post('/kapi/v2/gl/gl_voucher/save', body, token)
    const code = this.codeOf(response)
    if (code !== '0') {
      throw new BadRequestException(`金蝶返回错误 ${code}：${this.messageOf(response)}`)
    }
    const data = (response as any)?.data
    const record = Array.isArray(data) ? data[0] : data
    return {
      kingdeeVoucherId: record?.id ? String(record.id) : null,
      kingdeeVoucherNo: record?.number ? String(record.number) : null,
      response,
    }
  }

  private async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value
    const body = {
      client_id: process.env.KINGDEE_CLIENT_ID,
      client_secret: process.env.KINGDEE_CLIENT_SECRET,
      username: process.env.KINGDEE_USERNAME,
      accountId: process.env.KINGDEE_ACCOUNT_ID,
      nonce: randomUUID().replace(/-/g, '').slice(0, 16),
      timestamp: this.beijingTimestamp(),
      language: 'zh_CN',
    }
    const response = await this.post('/kapi/oauth2/getToken', body, null)
    const code = this.codeOf(response)
    if (code !== '0') {
      throw new BadRequestException(`金蝶取 token 失败 ${code}：${this.messageOf(response)}`)
    }
    const data = (response as any)?.data || response
    const accessToken = data?.access_token
    if (!accessToken) throw new BadRequestException('金蝶取 token 返回缺少 access_token')
    const expiresInMs = Number(data?.expires_in || 7_200_000)
    this.token = {
      value: String(accessToken),
      expiresAt: Date.now() + Math.min(expiresInMs, 7_200_000) - 300_000,
    }
    return this.token.value
  }

  private async post(path: string, body: unknown, token: string | null): Promise<unknown> {
    const base = (process.env.KINGDEE_BASE_URL || '').replace(/\/+$/, '')
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (process.env.KINGDEE_IDENTITY) headers['x-acgw-identity'] = process.env.KINGDEE_IDENTITY
    if (token) headers.accesstoken = token
    let response: Response
    try {
      response = await fetch(`${base}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      })
    } catch (error) {
      this.logger.error(`金蝶请求失败 ${path}: ${(error as Error).message}`)
      throw new BadRequestException(`金蝶接口连接失败：${(error as Error).message}`)
    }
    const text = await response.text()
    try {
      return JSON.parse(text)
    } catch {
      throw new BadRequestException(`金蝶返回非 JSON（HTTP ${response.status}）：${text.slice(0, 300)}`)
    }
  }

  private codeOf(response: unknown): string {
    const value = (response as any)?.errorCode ?? (response as any)?.code
    return value == null ? 'unknown' : String(value)
  }

  private messageOf(response: unknown): string {
    return String((response as any)?.messagecn ?? (response as any)?.message ?? '未知错误')
  }

  private beijingTimestamp(): string {
    const parts = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date())
    const value = (type: string) => parts.find((part) => part.type === type)?.value || '00'
    return `${value('year')}-${value('month')}-${value('day')} ${value('hour')}:${value('minute')}:${value('second')}`
  }
}