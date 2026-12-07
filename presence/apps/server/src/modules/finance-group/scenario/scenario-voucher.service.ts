import { Injectable, BadRequestException } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'
import { GlVoucherService } from '../services/gl-voucher.service'
import { SCENARIO_TEMPLATES } from './scenario-templates'
import { buildScenarioVoucher, listScenarioCatalog, ScenarioVoucherError } from './scenario-voucher.builder'
import { ScenarioGate, ScenarioPreviewInput, ScenarioPreviewResult } from './scenario.types'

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

  async preview(input: ScenarioPreviewInput): Promise<ScenarioPreviewResult> {
    let result: ScenarioPreviewResult
    try {
      result = buildScenarioVoucher(input)
    } catch (error) {
      if (error instanceof ScenarioVoucherError) {
        throw new BadRequestException({ code: error.code, message: error.message })
      }
      throw error
    }
    const bookGates = await this.bookGates(input, result)
    if (!bookGates.length) return result
    const gates = [...result.gates, ...bookGates]
    return {
      ...result,
      gates,
      status: gates.some((gate) => gate.severity === 'BLOCK') ? 'BLOCKED' : result.status,
    }
  }

  async createDraft(
    input: ScenarioPreviewInput,
    operator: { adminId: string; username: string },
  ) {
    if (!input.voucherDate) {
      throw new BadRequestException('请填写凭证日期（YYYY-MM-DD）')
    }
    if (!input.entityCode) {
      throw new BadRequestException('请选择记账主体')
    }
    const preview = await this.preview(input)
    if (preview.status === 'BLOCKED') {
      const blocked = preview.gates.filter((gate) => gate.severity === 'BLOCK')
      const detail = blocked
        .slice(0, 3)
        .map((gate) => gate.message)
        .join('；')
      throw new BadRequestException({
        code: 'PREVIEW_BLOCKED',
        message: `场景校验未通过：${detail}${blocked.length > 3 ? `；另有 ${blocked.length - 3} 项` : ''}`,
        gates: preview.gates,
      })
    }
    if (preview.status !== 'READY' || !preview.scenario.formalAllowed) {
      throw new BadRequestException({
        code: 'SCENARIO_NOT_CONFIRMED',
        message: `场景或模板尚未确认（${preview.scenario.statusLabel} / ${preview.template.status}），只能预览`,
      })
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

  private async bookGates(
    input: ScenarioPreviewInput,
    preview: ScenarioPreviewResult,
  ): Promise<ScenarioGate[]> {
    const gates: ScenarioGate[] = []
    if (input.voucherDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.voucherDate.trim())) {
      gates.push({
        code: 'INVALID_VOUCHER_DATE',
        severity: 'BLOCK',
        message: `凭证日期应为 YYYY-MM-DD：${input.voucherDate}`,
      })
    }
    if (input.entityCode) {
      const entity = await this.prisma.fgEntity.findUnique({
        where: { code: input.entityCode },
        select: { code: true, active: true },
      })
      if (!entity) {
        gates.push({
          code: 'ENTITY_NOT_FOUND',
          severity: 'BLOCK',
          message: `记账主体不存在：${input.entityCode}`,
        })
      } else if (!entity.active) {
        gates.push({
          code: 'ENTITY_INACTIVE',
          severity: 'BLOCK',
          message: `记账主体已停用：${input.entityCode}`,
        })
      }
    }
    if (preview.entries.length) {
      const codes = [...new Set(preview.entries.map((entry) => entry.accountCode))]
      const accounts = await this.prisma.fgAccount.findMany({
        where: { code: { in: codes } },
        select: { code: true, name: true, isDetail: true },
      })
      const byCode = new Map(accounts.map((account) => [account.code, account]))
      for (const entry of preview.entries) {
        const account = byCode.get(entry.accountCode)
        if (!account) {
          gates.push({
            code: 'ACCOUNT_NOT_FOUND',
            severity: 'BLOCK',
            message: `科目不存在：${entry.accountCode}（第 ${entry.lineKey} 行）`,
            lineKey: entry.lineKey,
          })
        } else if (!account.isDetail) {
          gates.push({
            code: 'ACCOUNT_NOT_DETAIL',
            severity: 'BLOCK',
            message: `科目 ${account.code} ${account.name} 不是明细科目，不能直接记账（第 ${entry.lineKey} 行）`,
            lineKey: entry.lineKey,
          })
        }
      }
    }
    if (input.sourceId) {
      const exists = await this.prisma.fgGlVoucher.findFirst({
        where: { sourceType: 'MANUAL', sourceId: input.sourceId },
        select: { voucherNo: true },
      })
      if (exists) {
        gates.push({
          code: 'SOURCE_DUPLICATED',
          severity: 'BLOCK',
          message: `来源单据 ${input.sourceId} 已生成凭证 ${exists.voucherNo}`,
        })
      }
    }
    return gates
  }
}