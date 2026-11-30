import { PrismaClient } from '@prisma/client'

const FG_ENTITIES = [
  { code: 'FY', name: '上海馥愈企业发展有限公司', type: 'PARENT' },
  { code: 'SJ', name: '上海世纪福愈健康管理有限公司', type: 'SUBSIDIARY' },
  { code: 'FU', name: '上海富愈健康管理有限公司', type: 'SUBSIDIARY' },
  { code: 'SX', name: '时叙', type: 'SUBSIDIARY' },
  { code: 'YJ', name: '云阶', type: 'SUBSIDIARY' },
  { code: 'XF', name: '香复', type: 'SUBSIDIARY' },
  { code: 'FM', name: '赋愈之盟', type: 'SUBSIDIARY' },
  { code: 'BJ', name: '北京公司', type: 'PENDING' },
]

const FG_ACCOUNTS = [
  ['1002', '银行存款', '资产', '借'],
  ['1012', '其他货币资金', '资产', '借'],
  ['1221', '其他应收款', '资产', '借'],
  ['1221.03', '员工往来', '资产', '借'],
  ['1403', '原材料', '资产', '借'],
  ['1405', '库存商品', '资产', '借'],
  ['1801.01', '门店装修费', '资产', '借'],
  ['2202', '应付账款', '负债', '贷'],
  ['2221', '应交税费', '负债', '贷'],
  ['2241', '其他应付款', '负债', '贷'],
  ['2241.03', '员工往来', '负债', '贷'],
  ['6001', '主营业务收入', '收入', '贷'],
  ['6401', '主营业务成本', '成本', '借'],
  ['6403', '税金及附加', '费用', '借'],
  ['6601.02', '广告费', '费用', '借'],
  ['6601.10', '佣金及手续费', '费用', '借'],
  ['6601.19', '劳务费', '费用', '借'],
  ['6601.21', '门店物料及耗材', '费用', '借'],
  ['6602.01.01', '工资', '费用', '借'],
  ['6602.02', '业务招待费', '费用', '借'],
  ['6602.09', '咨询顾问费', '费用', '借'],
  ['6602.10', '差旅费', '费用', '借'],
  ['6602.11', '办公费', '费用', '借'],
  ['6602.12', '通讯费', '费用', '借'],
  ['6602.13', '水费', '费用', '借'],
  ['6602.14', '电费', '费用', '借'],
  ['6602.15', '租赁费', '费用', '借'],
  ['6602.16', '物业管理费', '费用', '借'],
  ['6602.17', '劳务费', '费用', '借'],
  ['6602.18', '维修费', '费用', '借'],
  ['6602.99', '其他', '费用', '借'],
] as const

const FG_ACCOUNT_RULES = [
  ['房租', '6602.15', 10],
  ['租金', '6602.15', 15],
  ['物业', '6602.16', 20],
  ['推广', '6601.02', 30],
  ['广告', '6601.02', 35],
  ['差旅', '6602.10', 40],
  ['机票', '6602.10', 41],
  ['火车', '6602.10', 42],
  ['高铁', '6602.10', 43],
  ['住宿', '6602.10', 44],
  ['酒店', '6602.10', 45],
  ['办公', '6602.11', 50],
  ['文具', '6602.11', 51],
  ['打印', '6602.11', 52],
  ['招待', '6602.02', 60],
  ['餐费', '6602.02', 61],
  ['餐饮', '6602.02', 62],
  ['咨询', '6602.09', 70],
  ['顾问', '6602.09', 71],
  ['劳务', '6602.17', 80],
  ['兼职', '6602.17', 81],
  ['装修', '1801.01', 90],
  ['采购', '6601.21', 100],
  ['耗材', '6601.21', 101],
  ['茶叶', '6601.21', 102],
  ['咖啡', '6601.21', 103],
  ['快递', '6602.11', 110],
  ['物流', '6602.11', 111],
  ['话费', '6602.12', 120],
  ['通讯', '6602.12', 121],
  ['维修', '6602.18', 130],
  ['软件', '6602.11', 140],
  ['订阅', '6602.11', 141],
  ['水费', '6602.13', 150],
  ['电费', '6602.14', 151],
  ['工资', '6602.01.01', 160],
  ['社保', '6602.99', 170],
  ['公积金', '6602.99', 180],
] as const

export async function seedFinanceGroup(prisma: PrismaClient): Promise<void> {
  for (const entity of FG_ENTITIES) {
    await prisma.fgEntity.upsert({
      where: { code: entity.code },
      update: { name: entity.name, type: entity.type, active: true },
      create: entity,
    })
  }
  for (const [code, name, category, direction] of FG_ACCOUNTS) {
    await prisma.fgAccount.upsert({
      where: { code },
      update: { name, category, direction },
      create: { code, name, category, direction, level: code.split('.').length, isDetail: true },
    })
  }
  for (const [keyword, accountCode, priority] of FG_ACCOUNT_RULES) {
    await prisma.fgAccountRule.upsert({
      where: { scope_keyword: { scope: 'COMMON', keyword } },
      update: { accountCode, priority, active: true },
      create: { scope: 'COMMON', keyword, accountCode, priority },
    })
  }
  console.log(
    `✅ 集团财务: ${FG_ENTITIES.length} 主体 / ${FG_ACCOUNTS.length} 科目 / ${FG_ACCOUNT_RULES.length} 科目规则`,
  )
}

if (require.main === module) {
  const prisma = new PrismaClient()
  seedFinanceGroup(prisma)
    .catch((error) => {
      console.error('❌ 集团财务种子失败:', error)
      process.exitCode = 1
    })
    .finally(async () => {
      await prisma.$disconnect()
    })
}
