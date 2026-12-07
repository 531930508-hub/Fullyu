import { SCENARIO_BY_CODE, SCENARIO_CATALOG } from './scenario-catalog'
import { findScenarioTemplate, SCENARIO_TEMPLATES } from './scenario-templates'
import {
  ScenarioGate,
  ScenarioPreviewEntry,
  ScenarioPreviewInput,
  ScenarioPreviewResult,
  ScenarioTemplateDef,
  ScenarioTemplateLineDef,
} from './scenario.types'

export class ScenarioVoucherError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ScenarioVoucherError'
  }
}

function round2(value: number): number {
  if (!Number.isFinite(value)) throw new ScenarioVoucherError('INVALID_AMOUNT', '金额格式无效')
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function resolveAmount(
  line: ScenarioTemplateLineDef,
  amounts: Record<string, number>,
): number {
  if ('input' in line.amount) {
    const value = amounts[line.amount.input]
    if (value == null) {
      throw new ScenarioVoucherError('MISSING_AMOUNT', `缺少金额：${line.amount.input}`)
    }
    return round2(Number(value))
  }
  return round2(
    line.amount.sum.reduce((sum, key) => {
      const value = amounts[key]
      if (value == null) {
        throw new ScenarioVoucherError('MISSING_AMOUNT', `缺少金额：${key}`)
      }
      return sum + Number(value)
    }, 0),
  )
}

function requiredDimensionsOf(template: ScenarioTemplateDef): string[] {
  return [...new Set(template.lines.flatMap((line) => line.requiredDims || []))]
}

export function buildScenarioVoucher(input: ScenarioPreviewInput): ScenarioPreviewResult {
  if (!input.templateCode && input.scenarioCode && !input.eventType) {
    const candidates = SCENARIO_TEMPLATES.filter((item) => item.scenarioCode === input.scenarioCode)
    if (candidates.length > 1) {
      throw new ScenarioVoucherError(
        'TEMPLATE_AMBIGUOUS',
        `场景 ${input.scenarioCode} 有多个模板，请指定 templateCode 或 eventType：${candidates
          .map((item) => `${item.code}/${item.eventType}`)
          .join('、')}`,
      )
    }
  }
  const template = findScenarioTemplate(input)
  if (!template) {
    throw new ScenarioVoucherError(
      'TEMPLATE_NOT_FOUND',
      input.templateCode
        ? `凭证模板不存在：${input.templateCode}`
        : `场景 ${input.scenarioCode || '未指定'} 没有匹配的凭证模板`,
    )
  }
  if (input.scenarioCode && input.scenarioCode !== template.scenarioCode) {
    throw new ScenarioVoucherError(
      'SCENARIO_MISMATCH',
      `模板 ${template.code} 属于 ${template.scenarioCode}，与请求的场景 ${input.scenarioCode} 不一致`,
    )
  }
  if (input.eventType && input.eventType !== template.eventType) {
    throw new ScenarioVoucherError(
      'EVENT_TYPE_MISMATCH',
      `模板 ${template.code} 的事件类型是 ${template.eventType}，与请求的 ${input.eventType} 不一致`,
    )
  }
  const scenario = SCENARIO_BY_CODE.get(template.scenarioCode)
  if (!scenario) {
    throw new ScenarioVoucherError('SCENARIO_NOT_FOUND', `场景目录不存在：${template.scenarioCode}`)
  }

  const gates: ScenarioGate[] = []
  const amounts = input.amounts || {}
  const dimensions = input.dimensions || {}

  for (const def of template.inputs) {
    const value = amounts[def.key]
    if (def.required && (value == null || !Number.isFinite(Number(value)) || Number(value) < 0)) {
      gates.push({
        code: 'MISSING_AMOUNT',
        severity: 'BLOCK',
        message: `缺少有效金额：${def.label}（${def.key}）`,
      })
    }
  }

  if (scenario.status !== 'CONFIRMED') {
    gates.push({
      code: 'SCENARIO_NOT_CONFIRMED',
      severity: 'WARN',
      message: `场景 ${scenario.code} 当前为「${scenario.statusLabel}」，只能生成建议，不能生成正式凭证`,
    })
  }
  if (template.status !== 'CONFIRMED') {
    gates.push({
      code: 'TEMPLATE_NOT_CONFIRMED',
      severity: 'WARN',
      message: `凭证模板 ${template.code} 当前为「${template.status}」，只能生成建议`,
    })
  }
  if (template.requireSourceId && !input.sourceId) {
    gates.push({
      code: 'MISSING_SOURCE_ID',
      severity: 'BLOCK',
      message: `模板 ${template.code} 要求传业务批次号 sourceId（用于防重复）`,
    })
  }
  if (template.entityCodes?.length && input.entityCode && !template.entityCodes.includes(input.entityCode)) {
    gates.push({
      code: 'ENTITY_NOT_ALLOWED',
      severity: 'BLOCK',
      message: `模板 ${template.code} 只适用于主体 ${template.entityCodes.join(' / ')}，当前主体 ${input.entityCode}`,
    })
  }

  const entries: ScenarioPreviewEntry[] = []
  for (const line of template.lines) {
    let amount: number
    try {
      amount = resolveAmount(line, amounts)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      gates.push({ code: 'MISSING_AMOUNT', severity: 'BLOCK', message, lineKey: line.key })
      continue
    }
    if (amount < 0) {
      gates.push({
        code: 'NEGATIVE_AMOUNT',
        severity: 'BLOCK',
        message: `第 ${line.key} 行金额不能为负：${amount.toFixed(2)}`,
        lineKey: line.key,
      })
      continue
    }
    if (amount === 0 && line.optionalWhenZero) continue
    if (amount === 0) {
      gates.push({
        code: 'ZERO_AMOUNT',
        severity: 'BLOCK',
        message: `第 ${line.key} 行金额必须大于 0`,
        lineKey: line.key,
      })
      continue
    }

    const aux: Record<string, string> = {}
    for (const [dim, raw] of Object.entries(dimensions)) {
      if (raw != null && String(raw).trim() !== '') aux[dim] = String(raw).trim()
    }
    for (const dim of line.requiredDims || []) {
      if (!aux[dim]) {
        gates.push({
          code: 'MISSING_DIMENSION',
          severity: 'BLOCK',
          message: `第 ${line.key} 行缺少必填辅助核算：${dim}`,
          lineKey: line.key,
        })
      }
    }

    entries.push({
      lineKey: line.key,
      summary: `[${scenario.code}] ${line.summary}`,
      accountCode: line.accountCode,
      accountName: line.accountName,
      debit: line.side === 'DEBIT' ? amount : 0,
      credit: line.side === 'CREDIT' ? amount : 0,
      aux,
    })
  }

  const totalDebit = round2(entries.reduce((sum, entry) => sum + entry.debit, 0))
  const totalCredit = round2(entries.reduce((sum, entry) => sum + entry.credit, 0))
  if (Math.abs(totalDebit - totalCredit) > 0.005) {
    gates.push({
      code: 'UNBALANCED',
      severity: 'BLOCK',
      message: `借贷不平衡：借方 ${totalDebit.toFixed(2)}，贷方 ${totalCredit.toFixed(2)}`,
    })
  }

  const blocked = gates.some((gate) => gate.severity === 'BLOCK')
  const status = blocked
    ? 'BLOCKED'
    : scenario.status === 'CONFIRMED' && template.status === 'CONFIRMED'
      ? 'READY'
      : 'SUGGESTED'

  return {
    scenario: {
      code: scenario.code,
      name: scenario.name,
      status: scenario.status,
      statusLabel: scenario.statusLabel,
      formalAllowed: scenario.formalAllowed,
    },
    template: {
      code: template.code,
      eventType: template.eventType,
      name: template.name,
      version: template.version,
      status: template.status,
    },
    status,
    gates,
    entries,
    totalDebit,
    totalCredit,
  }
}

export function listScenarioCatalog() {
  return {
    items: SCENARIO_CATALOG.map((item) => ({
      ...item,
      templates: item.templateCodes.map((code) => {
        const template = findScenarioTemplate({ templateCode: code })
        return template
          ? {
              code: template.code,
              eventType: template.eventType,
              name: template.name,
              version: template.version,
              status: template.status,
              inputs: template.inputs,
              requiredDimensions: requiredDimensionsOf(template),
            }
          : { code, missing: true }
      }),
    })),
    summary: {
      total: SCENARIO_CATALOG.length,
      confirmed: SCENARIO_CATALOG.filter((item) => item.status === 'CONFIRMED').length,
      pending: SCENARIO_CATALOG.filter((item) => item.status === 'PENDING').length,
      draft: SCENARIO_CATALOG.filter((item) => item.status === 'DRAFT').length,
      waitingData: SCENARIO_CATALOG.filter((item) => item.status === 'WAITING_DATA').length,
    },
  }
}