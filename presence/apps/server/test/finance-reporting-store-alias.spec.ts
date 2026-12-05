import { StoreAliasService } from '../src/modules/finance-reporting/services/store-alias.service'

describe('StoreAliasService', () => {
  it('resolves known aliases exactly', async () => {
    const repo = {
      fgStoreAlias: { findUnique: jest.fn() },
      fgStore: { findUnique: jest.fn(), findFirst: jest.fn() },
    } as any
    const service = new StoreAliasService(repo)
    repo.fgStoreAlias.findUnique.mockResolvedValue({
      entityCode: 'FU',
      storeName: '来福士店',
      active: true,
    })
    await expect(service.resolve(' 人民广场来福士店 ')).resolves.toEqual({
      entityCode: 'FU',
      storeName: '来福士店',
      status: 'RESOLVED',
    })
  })

  it('falls back to an exact store name and never fuzzy matches', async () => {
    const repo = {
      fgStoreAlias: { findUnique: jest.fn().mockResolvedValue(null) },
      fgStore: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue({ entityCode: 'SJ', name: '世纪汇店' }),
      },
    } as any
    const service = new StoreAliasService(repo)
    await expect(service.resolve('世纪汇店')).resolves.toEqual({
      entityCode: 'SJ',
      storeName: '世纪汇店',
      status: 'RESOLVED',
    })
    expect(repo.fgStore.findFirst).toHaveBeenCalledWith({ where: { name: '世纪汇店' } })

    repo.fgStore.findFirst.mockResolvedValue(null)
    await expect(service.resolve('世纪汇店附近')).resolves.toEqual({
      entityCode: null,
      storeName: '世纪汇店附近',
      status: 'UNRESOLVED',
    })
  })

  it('marks empty store names as missing', async () => {
    const repo = { fgStoreAlias: { findUnique: jest.fn() }, fgStore: { findFirst: jest.fn() } } as any
    const service = new StoreAliasService(repo)
    await expect(service.resolve('  ')).resolves.toEqual({
      entityCode: null,
      storeName: null,
      status: 'MISSING',
    })
    expect(repo.fgStoreAlias.findUnique).not.toHaveBeenCalled()
  })
})