import { Injectable, BadRequestException } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'
import { GlVoucherService } from '../services/gl-voucher.service'
import { SCENARIO_TEMPLATES } from './scenario-templates'
import { buildScenarioVoucher, listScenarioCatalog, ScenarioVoucherError } from './scenario-voucher.builder'
import { ScenarioPreviewInput, ScenarioPreviewResult } from './scenario.types'

@Injectable()
export class ScenarioVoucherService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vouchers: GlVoucherService,
  ) {}

  catalog() {
    return listScenarioCatalog()
  }

  templates() {
    return {
      items: SCENARIO_TEMPLATES,
      total: SCENARIO_TEMPLATES.length,
      note: '模板只生成暂存凭证；确认仍走凭证中心，金蝶推送必须人工确认并留快照。',
    }
  }

  preview(input: ScenarioPreviewInput): ScenarioPreviewResult {
    try {
      return buildScenarioVoucher(input)
    } catch (error) {
      if (error instanceof ScenarioVoucherError) {
        throw new BadRequestException({ code: error.code, message: error.message })
      }
      throw error
    }
  }

  async createDraft(
    input: ScenarioPreviewInput,
    operator: { adminId: string; username: string },
  ) {
    const preview = this.preview(input)
    if (preview.status === 'BLOCKED') {
      throw new BadRequestException({
        code: 'PREVIEW_BLOCKED',
        message: '场景校验未通过，不能生成凭证草稿',
        gates: preview.gates,
      })
    }
    if (preview.status !== 'READY' || !preview.scenario.formalAllowed) {
      throw new BadRequestException({
        code: 'SCENARIO_NOT_CONFIRMED',
        message: `场景或模板尚未确认（${preview.scenario.statusLabel} / ${preview.template.status}），只能预览`,
      })
    }
    if (!input.voucherDate) {
      throw new BadRequestException('请填写凭证日期（YYYY-MM-DD）')
    }
    if (!input.entityCode) {
      throw new BadRequestException('请选择记账主体')
    }
    if (input.sourceId) {
      const exists = await this.prisma.fgGlVoucher.findFirst({
        where: { sourceType: 'MANUAL', sourceId: input.sourceId },
        select: { id: true, voucherNo: true },
      })
      if (exists) {
        throw new BadRequestException(`来源单据 ${input.sourceId} 已生成凭证 ${exists.voucherNo}`)
      }
    }

    const voucher = await this.vouchers.create(
      {
        voucherDate: input.voucherDate,
        entityCode: input.entityCode,
        bookCode: input.bookCode,
        voucherWord: input.voucherWord,
        remark: [`[${preview.scenario.code}] ${preview.template.name}`, input.remark]
          .filter(Boolean)
          .join(' · '),
        entries: preview.entries.map((entry) => ({
          summary: entry.summary,
          accountCode: entry.accountCode,
          debit: entry.debit,
          credit: entry.credit,
          aux: entry.aux,
        })),
        sourceType: 'MANUAL',
        sourceId: input.sourceId || null,
      },
      operator,
    )
    return { voucher, preview }
  }
}