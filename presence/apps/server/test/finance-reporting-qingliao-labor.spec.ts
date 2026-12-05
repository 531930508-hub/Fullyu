import ExcelJS from 'exceljs'
import { parseQingliaoLaborWorkbook } from '../src/modules/finance-group/parsers/qingliao-labor.parser'

function buildWorkbook(rows: unknown[][]): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('明细')
  ws.addRow(['月份', '主体码', '门店', '疗愈师', '时长', '系数', '计薪', '其他调整', '税前', '代扣个税', '实发'])
  for (const row of rows) ws.addRow(row)
  return wb
}

describe('parseQingliaoLaborWorkbook', () => {
  it('parses labor detail and keeps pretax amount', () => {
    const wb = buildWorkbook([
      ['2026-01', 'FY', '来福士店', '疗愈师A', 10, 100, 1000, 200, 1200, 20, 1180],
    ])
    const result = parseQingliaoLaborWorkbook(wb, '轻疗_劳务服务费_v1.xlsx', 'hash')
    expect(result.errors).toEqual([])
    expect(result.rows[0].data).toMatchObject({
      period: '2026-01',
      entityCode: 'FY',
      storeName: '来福士店',
      therapist: '疗愈师A',
      duration: 10,
      coefficient: 100,
      payAmount: 1000,
      adjustment: 200,
      pretaxAmount: 1200,
      taxWithheld: 20,
      netPay: 1180,
    })
    expect(result.rows[0].data.dedupeKey).toMatch(/^[0-9a-f]{64}$/)
  })

  it('maps entity names and treats a blank adjustment as zero', () => {
    const wb = buildWorkbook([
      ['2026-01', '富愈', '人广来福士店', '刘莎', 8955, 1.3, 11641.5, null, 10962, 113.09, 10733.85],
    ])
    const result = parseQingliaoLaborWorkbook(wb, 'x.xlsx', 'hash')
    expect(result.errors).toEqual([])
    expect(result.rows[0].data).toMatchObject({ entityCode: 'FU', adjustment: 0 })
  })

  it('rejects non-numeric amounts instead of importing them', () => {
    const wb = buildWorkbook([
      ['2026-01', '富愈', '人广来福士店', '刘莎', 100, 1.3, '待补', 0, 100, 0, 100],
      ['2026-01', '富愈', '人广来福士店', '刘莎', 100, 1.3, 100, '待补', 100, 0, 100],
    ])
    const result = parseQingliaoLaborWorkbook(wb, 'x.xlsx', 'hash')
    expect(result.rows).toHaveLength(0)
    expect(result.errors.map((error) => error.message)).toEqual([
      '计薪必须为数字',
      '其他调整必须为数字',
    ])
  })
})