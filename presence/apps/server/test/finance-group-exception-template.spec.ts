import { instanceCodePrefix, resolveTemplateByCode } from '../src/modules/finance-group/services/exception-template.util'

const templates = [
  { code: 'E-07', title: '个人垫资未收款' },
  { code: 'E-07-A', title: '个人垫资未收款（子类）' },
  { code: 'E-03', title: '月结缺明细' },
]

describe('finance group exception templates', () => {
  it('resolves exact template codes', () => {
    expect(resolveTemplateByCode('E-07', templates)?.title).toBe('个人垫资未收款')
  })

  it('resolves the longest matching template prefix for instance codes', () => {
    expect(resolveTemplateByCode('E-07-20261201-001', templates)?.code).toBe('E-07')
    expect(resolveTemplateByCode('E-07-A-20261201-001', templates)?.code).toBe('E-07-A')
    expect(resolveTemplateByCode('E-07_A-20261201-001', templates)?.code).toBe('E-07')
  })

  it('returns undefined for unknown or empty codes', () => {
    expect(resolveTemplateByCode('EX-99', templates)).toBeUndefined()
    expect(resolveTemplateByCode('', templates)).toBeUndefined()
  })

  it('builds Beijing-date instance code prefixes', () => {
    expect(instanceCodePrefix('E-07', new Date('2026-11-30T17:00:00.000Z'))).toBe('E-07-20261201-')
    expect(instanceCodePrefix('E-07', new Date('2026-12-01T15:59:59.000Z'))).toBe('E-07-20261201-')
  })
})