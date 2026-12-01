import ExcelJS from 'exceljs'
import {
  cellDate,
  cellNumber,
  cellText,
  cellValue,
  headerMap,
  isBlankRow,
  normalizeDate,
  normalizeTime,
  optionalNumber,
  optionalText,
  ParseResult,
  ParsedRow,
  requireHeaders,
  WorkbookFormatError,
} from './workbook'
import { BankRow } from './types'

const CLEANED_REQUIRED = ['序号', '交易日期', '主体码', '收支方向', '交易金额（元）', '交易流水号']
const CMB_REQUIRED = ['付方账户', '付方名称', '收方账户', '收方名称', '交易金额', '余额', '交易时间', '交易流水号']

const ENTITY_NAMES: Record<string, string> = {
  FY: '上海馥愈企业发展有限公司',
  FU: '上海富愈健康管理有限公司',
  SJ: '上海世纪福愈健康管理有限公司',
}

const ENTITY_BY_ACCOUNT: Record<string, string> = {
  '121982621510001': 'FY',
  '121984490410001': 'FU',
  '121990329410001': 'SJ',
}

const ENTITY_ALIASES: { code: string; pattern: RegExp }[] = [
  { code: 'SJ', pattern: /世纪福愈/ },
  { code: 'FY', pattern: /馥愈/ },
  { code: 'FU', pattern: /富愈/ },
]

type BankFormat = 'CLEANED' | 'CMB'

interface SheetMatch {
  ws: ExcelJS.Worksheet
  headerRow: number
  headers: Map<string, number>
  format: BankFormat
}

function resolveEntityByName(name: string): string | null {
  const normalized = (name || '').replace(/\s+/g, '')
  if (!normalized) return null
  for (const [code, fullName] of Object.entries(ENTITY_NAMES)) {
    if (normalized === fullName) return code
  }
  for (const alias of ENTITY_ALIASES) {
    if (alias.pattern.test(normalized)) return alias.code
  }
  return null
}

function resolveEntityByFileName(fileName: string): string | null {
  const base = fileName || ''
  for (const alias of ENTITY_ALIASES) {
    if (alias.pattern.test(base)) return alias.code
  }
  return null
}

function findSheets(wb: ExcelJS.Workbook): SheetMatch[] {
  const matches: SheetMatch[] = []
  for (const ws of wb.worksheets) {
    const lastRow = Math.min(ws.rowCount, 10)
    for (let r = 1; r <= lastRow; r++) {
      const headers = headerMap(ws, r)
      if (CLEANED_REQUIRED.every((h) => headers.has(h))) {
        matches.push({ ws, headerRow: r, headers, format: 'CLEANED' })
        break
      }
      if (CMB_REQUIRED.every((h) => headers.has(h))) {
        matches.push({ ws, headerRow: r, headers, format: 'CMB' })
        break
      }
    }
  }
  return matches
}

function addSerial(
  raw: string,
  fileName: string,
  rowNumber: number,
  seen: Set<string>,
  warnings: string[],
): string | null {
  let serialNo = raw
  if (!serialNo) {
    serialNo = `AUTO-${fileName}-${rowNumber}`
    warnings.push('交易流水号为空，已用文件与行号生成')
  }
  if (seen.has(serialNo)) return null
  seen.add(serialNo)
  return serialNo
}

function parseCleanedSheet(
  match: SheetMatch,
  fileName: string,
  seen: Set<string>,
  rows: ParsedRow<BankRow>[],
  errors: { rowNumber: number; message: string }[],
): void {
  const { ws, headerRow, headers } = match
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    if (isBlankRow(ws, r, headers)) continue
    const warnings: string[] = []
    const txnDate = cellDate(ws.getRow(r), headers.get('交易日期')!)
    const amount = cellNumber(ws.getRow(r), headers.get('交易金额（元）')!)
    const directionRaw = cellText(ws.getRow(r), headers.get('收支方向')!)
    const entityCode = cellText(ws.getRow(r), headers.get('主体码')!)
    const counterpartyName = cellText(ws.getRow(r), headers.get('对方户名')!)

    if (!txnDate) {
      errors.push({ rowNumber: r, message: '交易日期为空或无法识别' })
      continue
    }
    if (amount == null) {
      errors.push({ rowNumber: r, message: '交易金额为空或无法识别' })
      continue
    }
    if (!entityCode) {
      errors.push({ rowNumber: r, message: '主体码为空' })
      continue
    }
    const serialNo = addSerial(
      cellText(ws.getRow(r), headers.get('交易流水号')!),
      fileName,
      r,
      seen,
      warnings,
    )
    if (!serialNo) {
      errors.push({ rowNumber: r, message: '交易流水号重复' })
      continue
    }

    const direction = directionRaw.includes('收')
      ? 'IN'
      : directionRaw.includes('支') || directionRaw.includes('付')
        ? 'OUT'
        : null
    if (!direction) {
      errors.push({ rowNumber: r, message: `收支方向无法识别：${directionRaw}` })
      continue
    }

    const txnTimeRaw = optionalText(ws.getRow(r), headers, '交易时间')
    const txnTime = txnTimeRaw && !txnTimeRaw.startsWith('1899-12-30') ? txnTimeRaw : null

    rows.push({
      rowNumber: r,
      warnings,
      data: {
        serialNo,
        entityCode,
        entityName: cellText(ws.getRow(r), headers.get('主体名称')!),
        storeName: optionalText(ws.getRow(r), headers, '门店') || null,
        accountNo: optionalText(ws.getRow(r), headers, '我方账号'),
        txnDate,
        txnTime,
        direction,
        amount: Math.abs(amount),
        balance: optionalNumber(ws.getRow(r), headers, '账户余额（元）'),
        counterpartyName: counterpartyName || '未知对方',
        counterpartyAccount: optionalText(ws.getRow(r), headers, '对方账号') || null,
        counterpartyBank: optionalText(ws.getRow(r), headers, '对方开户行') || null,
        txnType: optionalText(ws.getRow(r), headers, '交易类型') || null,
        memo: optionalText(ws.getRow(r), headers, '摘要') || null,
        sourceFile: fileName,
        sourceRow: r,
      },
    })
  }
}

function parseCmbSheet(
  match: SheetMatch,
  fileName: string,
  seen: Set<string>,
  rows: ParsedRow<BankRow>[],
  errors: { rowNumber: number; message: string }[],
): void {
  const { ws, headerRow, headers } = match
  const dataRows: number[] = []
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    if (!isBlankRow(ws, r, headers)) dataRows.push(r)
  }
  if (!dataRows.length) return

  // 招行导出没有主体列：以整张表里出现次数最多的本集团账户作为我方账户
  const accountCounts = new Map<string, number>()
  for (const r of dataRows) {
    for (const key of ['付方账户', '收方账户']) {
      const account = cellText(ws.getRow(r), headers.get(key)!)
      if (ENTITY_BY_ACCOUNT[account]) {
        accountCounts.set(account, (accountCounts.get(account) || 0) + 1)
      }
    }
  }
  let ownAccount: string | null = null
  let bestCount = 0
  for (const [account, count] of accountCounts.entries()) {
    if (count > bestCount) {
      ownAccount = account
      bestCount = count
    }
  }

  let fileEntity = ownAccount ? ENTITY_BY_ACCOUNT[ownAccount] : null
  if (!fileEntity) {
    const nameCounts = new Map<string, number>()
    for (const r of dataRows) {
      for (const key of ['付方名称', '收方名称']) {
        const entity = resolveEntityByName(cellText(ws.getRow(r), headers.get(key)!))
        if (entity) nameCounts.set(entity, (nameCounts.get(entity) || 0) + 1)
      }
    }
    let bestNameCount = 0
    for (const [entity, count] of nameCounts.entries()) {
      if (count > bestNameCount) {
        fileEntity = entity
        bestNameCount = count
      }
    }
  }
  if (!fileEntity) fileEntity = resolveEntityByFileName(fileName)

  for (const r of dataRows) {
    const row = ws.getRow(r)
    const warnings: string[] = []
    const payerAccount = cellText(row, headers.get('付方账户')!)
    const payeeAccount = cellText(row, headers.get('收方账户')!)
    const payerName = cellText(row, headers.get('付方名称')!)
    const payeeName = cellText(row, headers.get('收方名称')!)
    const signedAmount = cellNumber(row, headers.get('交易金额')!)
    const timeValue = cellValue(row, headers.get('交易时间')!)

    const txnDate = normalizeDate(timeValue)
    if (!txnDate) {
      errors.push({ rowNumber: r, message: '交易时间为空或无法识别' })
      continue
    }
    if (signedAmount == null || signedAmount === 0) {
      errors.push({ rowNumber: r, message: '交易金额为空或无法识别' })
      continue
    }

    let direction: 'IN' | 'OUT' | null = null
    if (ownAccount) {
      if (payerAccount === ownAccount) direction = 'OUT'
      else if (payeeAccount === ownAccount) direction = 'IN'
    }
    if (!direction && fileEntity) {
      const payerEntity = resolveEntityByName(payerName)
      const payeeEntity = resolveEntityByName(payeeName)
      if (payerEntity === fileEntity && payeeEntity !== fileEntity) direction = 'OUT'
      else if (payeeEntity === fileEntity && payerEntity !== fileEntity) direction = 'IN'
    }
    if (!direction) {
      errors.push({ rowNumber: r, message: `无法识别我方账户与收付方向：付方「${payerName}」收方「${payeeName}」` })
      continue
    }

    const serialNo = addSerial(
      cellText(row, headers.get('交易流水号')!),
      fileName,
      r,
      seen,
      warnings,
    )
    if (!serialNo) {
      errors.push({ rowNumber: r, message: '交易流水号重复' })
      continue
    }

    if (direction === 'IN' && signedAmount < 0) {
      warnings.push('金额为负但收付方向为收入，已按收入记录')
    }
    if (direction === 'OUT' && signedAmount > 0) {
      warnings.push('金额为正但收付方向为支出，已按支出记录')
    }

    const entityCode = fileEntity || resolveEntityByName(direction === 'IN' ? payeeName : payerName)
    if (!entityCode) {
      errors.push({ rowNumber: r, message: `无法识别我方主体：${direction === 'IN' ? payeeName : payerName}` })
      continue
    }

    const ownSide = direction === 'IN'
      ? { account: payeeAccount, name: payeeName }
      : { account: payerAccount, name: payerName }
    const otherSide = direction === 'IN'
      ? {
          account: payerAccount,
          name: payerName,
          bank: cellText(row, headers.get('付方开户行')!),
        }
      : {
          account: payeeAccount,
          name: payeeName,
          bank: cellText(row, headers.get('收方开户银行')!),
        }

    rows.push({
      rowNumber: r,
      warnings,
      data: {
        serialNo,
        entityCode,
        entityName: ENTITY_NAMES[entityCode] || ownSide.name,
        storeName: null,
        accountNo: ownSide.account,
        txnDate,
        txnTime: normalizeTime(timeValue),
        direction,
        amount: Math.abs(signedAmount),
        balance: optionalNumber(row, headers, '余额'),
        counterpartyName: otherSide.name || '未知对方',
        counterpartyAccount: otherSide.account || null,
        counterpartyBank: otherSide.bank || null,
        txnType: optionalText(row, headers, '交易类型') || null,
        memo: optionalText(row, headers, '摘要') || null,
        sourceFile: fileName,
        sourceRow: r,
      },
    })
  }
}

export function parseBankWorkbook(wb: ExcelJS.Workbook, fileName: string): ParseResult<BankRow> {
  const matches = findSheets(wb)
  if (!matches.length) {
    throw new WorkbookFormatError(
      '未找到银行流水表头：支持清洗格式（序号/交易日期/主体码…）或招商银行导出格式（付方账户/收方账户…），表头可在任意工作表、任意前 10 行',
    )
  }

  const rows: ParsedRow<BankRow>[] = []
  const errors: { rowNumber: number; message: string }[] = []
  const seen = new Set<string>()

  for (const match of matches) {
    if (match.format === 'CLEANED') {
      requireHeaders(match.headers, CLEANED_REQUIRED, match.ws.name)
      parseCleanedSheet(match, fileName, seen, rows, errors)
    } else {
      parseCmbSheet(match, fileName, seen, rows, errors)
    }
  }

  return { rows, errors }
}