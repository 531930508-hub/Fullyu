import { Prisma, PrismaClient } from '@prisma/client'

export const FG_MONTHLY_BUSINESS_LINES = [
  '美团打车',
  '美团用餐',
  '美团外卖',
  '京东京采',
  '顺丰快递',
  '跨越速运',
] as const

type SuggestionLine = {
  summary: string
  accountCode: string
  accountName: string
  side: 'DEBIT' | 'CREDIT'
  amountMode: 'EXCEPTION_ABS'
}

type ExceptionTemplateDef = {
  code: string
  category: string
  title: string
  detailTemplate: string
  defaultHandling: 'UNSET' | 'MANUAL_VOUCHER' | 'NO_ACCOUNTING' | 'DATA_FIX' | 'WAIT_EVIDENCE'
  ownerRole: string
  sortOrder: number
  note: string
  lines?: SuggestionLine[]
}

const FG_EXCEPTION_TEMPLATES: ExceptionTemplateDef[] = [
  {
    code: 'E-01', category: 'E01 缺票', title: '报销缺票',
    detailTemplate: '报销单未勾到发票。先补导发票再重跑；补不到票的标无票支出，汇算清缴调整。',
    defaultHandling: 'WAIT_EVIDENCE', ownerRole: '财务', sortOrder: 10,
    note: '补票前不生成凭证；无票支出只做税务调整，不单独做账。',
  },
  {
    code: 'E-02', category: 'E01 缺票', title: '京东/多单同票缺票',
    detailTemplate: '按账单号向京东或卖家索票；同一张票覆盖多单时按票面拆分核销。',
    defaultHandling: 'WAIT_EVIDENCE', ownerRole: '财务', sortOrder: 20,
    note: '补票后按费用科目入账；同票多单按票面金额拆分，不重复入账。',
  },
  {
    code: 'E-03', category: 'E01 缺票', title: '支付方式待定导致缺票',
    detailTemplate: '逐行确认支付方式：员工垫付、对公直付或现金；能补票补票，不能补按无票支出处理。',
    defaultHandling: 'DATA_FIX', ownerRole: '财务', sortOrder: 30,
    note: '先改数据；无票支出只做税务调整。',
  },
  {
    code: 'E-04', category: 'E02 缺流水', title: '有票无流水',
    detailTemplate: '有发票但未勾到银行流水，无法证明已付款。补流水或确认现金/个人垫付，不得长期挂账。',
    defaultHandling: 'WAIT_EVIDENCE', ownerRole: '财务', sortOrder: 40,
    note: '补流水或确认垫付后，再按实际支付方式入账。',
  },
  {
    code: 'E-05', category: 'E04 税务状态', title: '红冲状态异常',
    detailTemplate: '蓝票标已红冲但查无红票，或红票所配蓝票仍为正常。勾选平台查红字信息表，按红票做进项转出。',
    defaultHandling: 'DATA_FIX', ownerRole: '税务', sortOrder: 50,
    note: '以税务平台红字信息表为准；涉及进项转出的，按税局口径调整。',
  },
  {
    code: 'E-06', category: 'E04 税务状态', title: '专票不可抵扣',
    detailTemplate: '不应抵扣的专票，要求销方改开普票；已收专票做不抵扣勾选并留说明。',
    defaultHandling: 'NO_ACCOUNTING', ownerRole: '税务', sortOrder: 60,
    note: '账务不单独做分录；税务侧做不抵扣勾选，税额计入成本费用。',
  },
  {
    code: 'E-07', category: 'E05 主体不明', title: '泰柏往来主体待定',
    detailTemplate: '付款方为泰柏/发票缺失/泰柏待开且无票，先取泰柏对账单并补票，按 D-25 挂其他应付款-泰柏。',
    defaultHandling: 'WAIT_EVIDENCE', ownerRole: '财务', sortOrder: 70,
    note: '建议口径：借费用/成本、贷其他应付款-泰柏；科目与金额需业务确认后生成凭证。',
    lines: [
      { summary: '暂估费用/成本 · 主体待确认', accountCode: '6602.99', accountName: '其他', side: 'DEBIT', amountMode: 'EXCEPTION_ABS' },
      { summary: '其他应付款 · 泰柏', accountCode: '2241.99', accountName: '其他', side: 'CREDIT', amountMode: 'EXCEPTION_ABS' },
    ],
  },
  {
    code: 'E-08', category: 'E05 主体不明', title: '主体列填成状态值',
    detailTemplate: '「账户」列填了状态值而非主体，按付款方归集会串户。改主体或补票，状态值不能当主体。',
    defaultHandling: 'DATA_FIX', ownerRole: '财务', sortOrder: 80,
    note: '先修数据；修正后再按正确主体入账。',
  },
  {
    code: 'E-09', category: 'E05 主体不明', title: '购方为空',
    detailTemplate: '购方为空，无法归属主体，也不得抵扣。按销方/订单补购买方；确认不了挂待确认。',
    defaultHandling: 'WAIT_EVIDENCE', ownerRole: '财务', sortOrder: 90,
    note: '购方未确认前不得抵扣、不得入账。',
  },
  {
    code: 'E-10', category: 'E06 数据质量', title: '同销方同日两个价税',
    detailTemplate: '同一发票号同销方同日出现两个价税。向销方确认是两张还是重复；确认前按两张挂账并标记。',
    defaultHandling: 'WAIT_EVIDENCE', ownerRole: '财务', sortOrder: 100,
    note: '确认重复的，按红字冲销重复部分；未确认前不合并。',
  },
  {
    code: 'E-11', category: 'E06 数据质量', title: '老格式发票信息不全',
    detailTemplate: '19 位老格式发票，金额/税额不全。税局按票号查原票，补金额、税额、票种。',
    defaultHandling: 'DATA_FIX', ownerRole: '财务', sortOrder: 110,
    note: '补齐票面信息后再入账。',
  },
  {
    code: 'E-12', category: 'E06 数据质量', title: '无票号小计行',
    detailTemplate: '有金额税额但无发票号/销方/购方/日期，疑似分组小计。确认是否小计；不得当进项。',
    defaultHandling: 'DATA_FIX', ownerRole: '财务', sortOrder: 120,
    note: '小计行不生成凭证、不作为进项。',
  },
  {
    code: 'E-13', category: 'E07 分摊缺失', title: '门店分摊缺失',
    detailTemplate: '未填世纪汇/来福士/馥愈/赋愈之盟，无法归门店成本。运营按订单补分摊；补不了进待分摊。',
    defaultHandling: 'DATA_FIX', ownerRole: '运营', sortOrder: 130,
    note: '建议口径：确认分摊后借主营业务成本、贷待分摊费用；金额与门店需运营确认。',
    lines: [
      { summary: '主营业务成本 · 门店分摊', accountCode: '6401', accountName: '主营业务成本', side: 'DEBIT', amountMode: 'EXCEPTION_ABS' },
      { summary: '其他 · 待分摊转出', accountCode: '6602.99', accountName: '其他', side: 'CREDIT', amountMode: 'EXCEPTION_ABS' },
    ],
  },
  {
    code: 'E-14', category: 'E09 误录', title: '打款/结算误录',
    detailTemplate: '把打款/结算录成支出，或出现 0 金额行。逐行核银行流水，删除或改单；0 金额行确认成单原因。',
    defaultHandling: 'DATA_FIX', ownerRole: '财务', sortOrder: 140,
    note: '已入账的误录用红字冲销；未入账的直接修数据。',
  },
  {
    code: 'E-15', category: 'E10 往来', title: '员工往来未核销',
    detailTemplate: '支出/打款分别挂往来，月度对账核销；净额不能当费用。',
    defaultHandling: 'DATA_FIX', ownerRole: '财务', sortOrder: 150,
    note: '先做往来对账；核销分录按实际借款/报销关系生成，需人工确认。',
  },
  {
    code: 'E-16', category: 'E11 待入账', title: '报销未入账',
    detailTemplate: '未报销 + 标记，尚未进入费用。确认是否入账；不入账的关闭并注明原因。',
    defaultHandling: 'WAIT_EVIDENCE', ownerRole: '财务', sortOrder: 160,
    note: '确认入账的按报销规则生成凭证；不入账的关闭并留原因。',
  },
]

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
  ['2221.02', '简易计税', '负债', '贷'],
  ['2241', '其他应付款', '负债', '贷'],
  ['2241.03', '员工往来', '负债', '贷'],
  ['6001', '主营业务收入', '收入', '贷'],
  ['6051.01', '管理费', '收入', '贷'],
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
  ['6602.21', '总部管理费', '费用', '借'],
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
  for (const tpl of FG_EXCEPTION_TEMPLATES) {
    const suggestionJson = {
      note: tpl.note,
      requiresConfirmation: true,
      lines: tpl.lines || [],
    } as unknown as Prisma.InputJsonValue
    await prisma.fgExceptionTemplate.upsert({
      where: { code: tpl.code },
      update: {
        category: tpl.category,
        title: tpl.title,
        detailTemplate: tpl.detailTemplate,
        suggestionJson,
        defaultHandling: tpl.defaultHandling,
        ownerRole: tpl.ownerRole,
        sortOrder: tpl.sortOrder,
        active: true,
      },
      create: {
        code: tpl.code,
        category: tpl.category,
        title: tpl.title,
        detailTemplate: tpl.detailTemplate,
        suggestionJson,
        defaultHandling: tpl.defaultHandling,
        ownerRole: tpl.ownerRole,
        sortOrder: tpl.sortOrder,
        active: true,
      },
    })
  }
  console.log(
    `✅ 集团财务: ${FG_ENTITIES.length} 主体 / ${FG_ACCOUNTS.length} 科目 / ${FG_ACCOUNT_RULES.length} 科目规则 / ${FG_EXCEPTION_TEMPLATES.length} 异常码模板`,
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
