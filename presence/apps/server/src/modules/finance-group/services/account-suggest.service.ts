import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'

export interface AccountSuggestion {
  accountCode: string
  accountName: string
  keyword: string | null
  confidence: number
}

const DEFAULT_ACCOUNT = '6602.99'

@Injectable()
export class AccountSuggestService {
  constructor(private readonly prisma: PrismaService) {}

  private async loadContext() {
    const [rules, accounts] = await Promise.all([
      this.prisma.fgAccountRule.findMany({
        where: { active: true, scope: { in: ['COMMON', 'REIMBURSEMENT'] } },
        orderBy: [{ priority: 'asc' }, { keyword: 'asc' }],
      }),
      this.prisma.fgAccount.findMany({ select: { code: true, name: true } }),
    ])
    return { rules, accountNames: new Map(accounts.map((a) => [a.code, a.name])) }
  }

  suggestWithContext(
    input: { item?: string | null; remark?: string | null; sellerName?: string | null; override?: string | null },
    context: { rules: { keyword: string; accountCode: string; priority: number }[]; accountNames: Map<string, string> },
  ): AccountSuggestion {
    if (input.override) {
      return {
        accountCode: input.override,
        accountName: context.accountNames.get(input.override) || input.override,
        keyword: null,
        confidence: 1,
      }
    }
    const text = `${input.item || ''} ${input.remark || ''} ${input.sellerName || ''}`
    for (const rule of context.rules) {
      if (text.includes(rule.keyword)) {
        return {
          accountCode: rule.accountCode,
          accountName: context.accountNames.get(rule.accountCode) || rule.accountCode,
          keyword: rule.keyword,
          confidence: rule.priority <= 50 ? 0.9 : rule.priority <= 100 ? 0.75 : 0.6,
        }
      }
    }
    return {
      accountCode: DEFAULT_ACCOUNT,
      accountName: context.accountNames.get(DEFAULT_ACCOUNT) || '其他',
      keyword: null,
      confidence: 0.3,
    }
  }

  async suggest(input: { item?: string | null; remark?: string | null; sellerName?: string | null; override?: string | null }) {
    const context = await this.loadContext()
    return this.suggestWithContext(input, context)
  }

  async applyToBatch(batchId: string): Promise<number> {
    const context = await this.loadContext()
    const rows = await this.prisma.fgReimbursement.findMany({
      where: { importBatchId: batchId },
      select: { id: true, item: true, remark: true, sellerName: true, accountOverride: true },
    })
    let updated = 0
    for (let i = 0; i < rows.length; i += 20) {
      const chunk = rows.slice(i, i + 20)
      await Promise.all(
        chunk.map((row) => {
          const suggestion = this.suggestWithContext(
            { ...row, override: row.accountOverride },
            context,
          )
          updated += 1
          return this.prisma.fgReimbursement.update({
            where: { id: row.id },
            data: {
              accountSuggested: suggestion.accountCode,
              accountSuggestedName: suggestion.accountName,
              accountKeyword: suggestion.keyword,
              accountConfidence: suggestion.confidence,
            },
          })
        }),
      )
    }
    return updated
  }
}
