export type ScenarioStatus = 'DRAFT' | 'PENDING' | 'CONFIRMED' | 'WAITING_DATA'

export type ScenarioPriority = 'P0' | 'P1' | 'P2'

export type ScenarioGateSeverity = 'BLOCK' | 'WARN'

export interface ScenarioGate {
  code: string
  severity: ScenarioGateSeverity
  message: string
  lineKey?: string
}

export interface ScenarioTemplateInputDef {
  key: string
  label: string
  required: boolean
  description?: string
}

export type ScenarioAmountSpec =
  | { input: string }
  | { sum: string[] }

export interface ScenarioTemplateLineDef {
  key: string
  summary: string
  accountCode: string
  accountName: string
  side: 'DEBIT' | 'CREDIT'
  amount: ScenarioAmountSpec
  requiredDims?: string[]
  optionalWhenZero?: boolean
}

export interface ScenarioTemplateDef {
  code: string
  scenarioCode: string
  eventType: string
  name: string
  version: string
  status: ScenarioStatus
  description: string
  inputs: ScenarioTemplateInputDef[]
  lines: ScenarioTemplateLineDef[]
  requireSourceId?: boolean
  entityCodes?: string[]
}

export interface ScenarioDefinition {
  code: string
  name: string
  priority: ScenarioPriority
  status: ScenarioStatus
  statusLabel: string
  dataSource: string
  keyAccounts: string[]
  formalAllowed: boolean
  templateCodes: string[]
  note?: string
}

export interface ScenarioPreviewInput {
  templateCode?: string
  scenarioCode?: string
  eventType?: string
  voucherDate?: string
  entityCode?: string
  bookCode?: string
  voucherWord?: string
  amounts: Record<string, number>
  dimensions?: Record<string, string | null | undefined>
  sourceId?: string | null
  remark?: string | null
}

export interface ScenarioPreviewEntry {
  lineKey: string
  summary: string
  accountCode: string
  accountName: string
  debit: number
  credit: number
  aux: Record<string, string>
}

export type ScenarioPreviewStatus = 'READY' | 'SUGGESTED' | 'BLOCKED'

export interface ScenarioPreviewResult {
  scenario: Pick<ScenarioDefinition, 'code' | 'name' | 'status' | 'statusLabel' | 'formalAllowed'>
  template: Pick<ScenarioTemplateDef, 'code' | 'eventType' | 'name' | 'version' | 'status'>
  status: ScenarioPreviewStatus
  gates: ScenarioGate[]
  entries: ScenarioPreviewEntry[]
  totalDebit: number
  totalCredit: number
}