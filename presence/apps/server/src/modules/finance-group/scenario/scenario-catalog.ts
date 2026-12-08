import { ScenarioDefinition, ScenarioStatus } from './scenario.types'

const STATUS_LABEL: Record<ScenarioStatus, string> = {
  DRAFT: '草稿',
  PENDING: '待确认',
  CONFIRMED: '已确认',
  WAITING_DATA: '待数据',
}

function scenario(
  code: string,
  name: string,
  priority: ScenarioDefinition['priority'],
  status: ScenarioStatus,
  dataSource: string,
  keyAccounts: string[],
  templateCodes: string[] = [],
  note?: string,
): ScenarioDefinition {
  return {
    code,
    name,
    priority,
    status,
    statusLabel: STATUS_LABEL[status],
    dataSource,
    keyAccounts,
    formalAllowed: status === 'CONFIRMED',
    templateCodes,
    note,
  }
}

export const SCENARIO_CATALOG: ScenarioDefinition[] = [
  scenario('S-01', '门店线下收款（微信/支付宝/POS）', 'P0', 'DRAFT', '门店收银、银行流水', ['1002', '1012', '6001', '2221.02', '6601.10'], ['S01-STORE-SALE']),
  scenario('S-02', '美团团购券售卖、核销、退款、结算', 'P0', 'CONFIRMED', '美团开店宝', ['1012', '6001', '2221.02', '6601.10', '6601.02', '1221.05', '2241.05', '1002'], ['S02-PLATFORM-SETTLE', 'S02-PROMOTION', 'S02-WITHDRAWAL', 'S02-REFUND', 'S02-1012-ZERO-STORE-DR', 'S02-1012-ZERO-STORE-CR', 'S02-1012-ZERO-HQ-DR', 'S02-1012-ZERO-HQ-CR'], 'R-09/D-27～D-39；结算/推广/提现走导入通道，退款与月末 1012 归零走场景模板'),
  scenario('S-03', '储值卡/礼品卡发行与消费', 'P0', 'PENDING', 'CRM、门店、银行', ['1002', '2204.01', '6001', '2221.02'], ['S03-SELL-CARD']),
  scenario('S-04', '课程包/会员卡预收与履约确认', 'P0', 'PENDING', '轻疗/在场后台', ['1002', '2204.02', '6001', '2221.02'], ['S04-PREPAY']),
  scenario('S-05', '社群年费代收与主理人分成', 'P1', 'DRAFT', '赋愈之盟/CRM', ['1002', '2204.03', '2241', '6001', '2221.02']),
  scenario('S-06', '线上订单与平台手续费', 'P0', 'PENDING', '小程序后台、汇付、银行', ['1002', '2204.02', '6001', '2221.02', '6601.10', '2241', '1221'], ['S06-ONLINE-RECEIPT', 'S06-REVENUE-RECOGNITION']),
  scenario('S-07', '银行收付款、手续费、利息', 'P0', 'DRAFT', '招行流水', ['1002', '6603.04', '6603.02.01', '1122.01', '2202', '2241'], ['S07-BANK-FEE']),
  scenario('S-08', '员工报销', 'P0', 'DRAFT', '报销清单、发票、银行', ['6602', '6601', '2221.01.01', '2241', '1002'], ['S08-REIMBURSEMENT-ACCRUAL']),
  scenario('S-09', '采购与入库（耗材/茶饮原料/商品）', 'P1', 'DRAFT', '采购单、进销存', ['1403', '1405', '2202', '2221.01.01', '6401']),
  scenario('S-10', '房租、物业、水电', 'P0', 'DRAFT', '合同、发票、银行', ['6601.17', '6602', '2221', '1123', '1002']),
  scenario('S-11', '装修与长期待摊', 'P1', 'DRAFT', '装修合同、发票', ['1801', '6601.07', '1002', '2202']),
  scenario('S-12', '固定资产采购与折旧', 'P2', 'DRAFT', '资产清单、发票', ['1601', '1602', '6602', '1002', '2202']),
  scenario('S-13', '工资、社保、公积金、个税', 'P0', 'DRAFT', '工资表', ['6601.01', '6602', '2211', '2221.21', '1002']),
  scenario('S-14', '外部老师/主理人劳务结算', 'P1', 'DRAFT', '合作协议、结算单', ['6601', '6602', '2241', '2221', '1002']),
  scenario('S-15', '税费计提与缴纳', 'P0', 'DRAFT', '申报表', ['6403', '6801', '2221']),
  scenario('S-16', '总部管理费（品牌/运营/技术/培训）', 'P1', 'PENDING', '服务合同、发票、门店收入', ['1122.01', '1002', '6051.01', '2221.01.02', '6602.21', '2241.05'], ['S16-SUBSIDIARY-ACCRUAL', 'S16-SUBSIDIARY-PAYMENT', 'S16-PARENT-REVENUE', 'S16-PARENT-RECEIPT', 'S16-ELIMINATION'], '15% 含税收入净额已确认；合同/服务证据/发票仍待补'),
  scenario('S-17', '关联方资金往来、借款、投资', 'P1', 'DRAFT', '银行流水、协议', ['1221', '2241', '1511', '2001', '1002']),
  scenario('S-18', '退款、赔付、平台罚款', 'P1', 'DRAFT', '平台后台、银行', ['6001', '6711', '1002', '2241']),
  scenario('S-19', '现金与备用金', 'P2', 'DRAFT', '盘点表', ['1001', '1002', '6602', '2241']),
  scenario('S-20', '期末结转（成本、损益、所得税）', 'P0', 'DRAFT', '金蝶', ['6401', '4103', '6801', '6001', '6601', '6602']),
  scenario('S-21', '美团 38 元会员卡（单独结算）', 'P1', 'WAITING_DATA', '美团开店宝会员卡明细', ['2204', '6001', '2221.02'], [], '未取得会员卡明细，暂不确认收入'),
]

export const SCENARIO_BY_CODE = new Map(SCENARIO_CATALOG.map((item) => [item.code, item]))