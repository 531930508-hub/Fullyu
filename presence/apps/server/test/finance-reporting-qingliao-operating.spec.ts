import ExcelJS from 'exceljs'
import { parseQingliaoOperatingWorkbook } from '../src/modules/finance-group/parsers/qingliao-operating.parser'

function buildWorkbook(rows: unknown[][]): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('渠道明细')
  ws.addRow(['月份', '主体码', '门店', '类目', '渠道', '单数', '金额', '退款'])
  for (const row of rows) ws.addRow(row)
  return wb
}

describe('parseQingliaoOperatingWorkbook', () => {
  it('parses channel detail and preserves unassigned rows', () => {
    const wb = buildWorkbook([
      ['2026-01', '未归属', '（订单无门店）', '轻疗', '美团', 10, 1000, 100],
    ])
    const result = parseQingliaoOperatingWorkbook(wb, '轻疗_经营数据_v1.xlsx', 'hash')
    expect(result.errors).toEqual([])
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0].data).toMatchObject({
      period: '2026-01',
      entityCode: null,
      storeName: '（订单无门店）',
      category: '轻疗',
      channel: '美团',
      orderCount: 10,
      amount: 1000,
      refund: 100,
      netAmount: 900,
    })
    expect(result.rows[0].data.dedupeKey).toMatch(/^[0-9a-f]{64}$/)
  })

  it('maps entity names to codes and computes net amounts', () => {
    const wb = buildWorkbook([
      ['2026-01', '富愈', '人广来福士店', '产品订单（服务实收）', '美团点评', 470, 98240.43, 0],
      ['2026-01', '世纪福愈', '世纪汇店', '产品订单（服务实收）', '微信支付', 40, 1000, 20],
    ])
    const result = parseQingliaoOperatingWorkbook(wb, 'x.xlsx', 'hash')
    expect(result.errors).toEqual([])
    expect(result.rows.map((row) => row.data.entityCode)).toEqual(['FU', 'SJ'])
    expect(result.rows[1].data.netAmount).toBe(980)
  })

  it('rejects unknown entities and non-numeric amounts instead of guessing', () => {
    const wb = buildWorkbook([
      ['2026-01', '某新主体', '某店', '轻疗', '美团', 1, 100, 0],
      ['2026-01', '富愈', '人广来福士店', '轻疗', '美团', 1, '待补', 0],
      ['2026-01', '富愈', '人广来福士店', '轻疗', '美团', 1, 100, null],
    ])
    const result = parseQingliaoOperatingWorkbook(wb, 'x.xlsx', 'hash')
    expect(result.rows).toHaveLength(0)
    expect(result.errors.map((error) => error.message)).toEqual([
      '主体无法识别：某新主体',
      '金额为空或无法识别',
      '退款为空或无法识别',
    ])
  })
})