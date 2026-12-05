import { PrismaClient } from '@prisma/client'

const STORES = [
  { entityCode: 'FU', name: '来福士店' },
  { entityCode: 'SJ', name: '世纪汇店' },
] as const

const ALIASES = [
  ['来福士', 'FU', '来福士店'],
  ['来福士店', 'FU', '来福士店'],
  ['人民广场来福士店', 'FU', '来福士店'],
  ['人广来福士店', 'FU', '来福士店'],
  ['世纪汇', 'SJ', '世纪汇店'],
  ['世纪汇店', 'SJ', '世纪汇店'],
] as const

const LINE_MAPS = [
  ['6001', 'REVENUE'],
  ['6051', 'OTHER_REVENUE'],
  ['6401', 'COST'],
  ['6402', 'OTHER_COST'],
  ['6403', 'TAX_SURCHARGES'],
  ['6601.01', 'LABOR'],
  ['6601.02', 'PROMOTION'],
  ['6601.10', 'COMMISSION'],
  ['6601.17', 'RENT'],
  ['6601.18', 'PROPERTY'],
  ['6601.19', 'LABOR'],
  ['6601.21', 'CONSUMABLES'],
  ['6602', 'MANAGEMENT_EXPENSE'],
  ['6603', 'FINANCE_EXPENSE'],
  ['6711', 'NON_OPERATING'],
  ['6801', 'INCOME_TAX'],
] as const

function normalizeAlias(value: string): string {
  return value.trim().replace(/[\s\-_（）()]/g, '').toLowerCase()
}

export async function seedFinanceReporting(prisma: PrismaClient): Promise<void> {
  for (const store of STORES) {
    await prisma.fgStore.upsert({
      where: { entityCode_name: store },
      update: {},
      create: store,
    })
  }

  for (const [alias, entityCode, storeName] of ALIASES) {
    const normalizedAlias = normalizeAlias(alias)
    await prisma.fgStoreAlias.upsert({
      where: { normalizedAlias },
      update: { alias, entityCode, storeName, source: 'SEED', active: true },
      create: { alias, normalizedAlias, entityCode, storeName, source: 'SEED', active: true },
    })
  }

  for (const [accountPrefix, lineKey] of LINE_MAPS) {
    await prisma.fgReportLineMap.upsert({
      where: {
        reportType_scope_accountPrefix: {
          reportType: 'PNL',
          scope: 'ALL',
          accountPrefix,
        },
      },
      update: { lineKey, active: true },
      create: {
        reportType: 'PNL',
        scope: 'ALL',
        accountPrefix,
        lineKey,
        priority: 100,
        active: true,
      },
    })
  }
}

async function main(): Promise<void> {
  const prisma = new PrismaClient()
  try {
    await seedFinanceReporting(prisma)
    console.log('finance reporting seed done')
  } finally {
    await prisma.$disconnect()
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}