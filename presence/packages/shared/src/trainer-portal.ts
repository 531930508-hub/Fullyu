/**
 * 导师入驻 / 课程提案（前后端共用口径）。
 *
 * 两类单据共用一套「状态 → 文案 → 颜色」映射，避免门户、后台、待办中心
 * 各写一份中文而互相打架。
 */

// ===== 导师入驻申请 =====

export type TrainerApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export const TRAINER_APPLICATION_STATUS_META: Record<
  TrainerApplicationStatus,
  { text: string; color: string }
> = {
  PENDING: { text: '待审核', color: 'gold' },
  APPROVED: { text: '已通过', color: 'green' },
  REJECTED: { text: '已驳回', color: 'red' },
}

/** 入驻申请表字段：key 与提交 JSON 一致，用于后台逐项展示与勾选驳回原因。
 *  2026-12 起对外展示资料以「花名 displayName」为首字段；结算信息单独成块，不在此列表。 */
export const TRAINER_APPLICATION_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'displayName', label: '花名（对外展示）' },
  { key: 'phone', label: '手机号' },
  { key: 'city', label: '所在城市' },
  { key: 'headline', label: '一句话介绍' },
  { key: 'specialties', label: '擅长方向' },
  { key: 'intro', label: '个人介绍' },
  { key: 'experienceYears', label: '从业年限' },
  { key: 'certificates', label: '资质证书' },
  { key: 'portfolio', label: '作品/证明' },
  { key: 'availability', label: '可授课时间（场地/日期）' },
  { key: 'availableDays', label: '可授课时间（旧：星期）' },
  { key: 'motivation', label: '为什么想加入 Full愈' },
]

/** 申请人对外名：新表单为 displayName；2026-12 前旧申请只有 realName（当时即对外名） */
export function trainerApplicationDisplayName(form: any): string {
  const source = form && typeof form === 'object' ? form : {}
  return String(source.displayName || source.realName || '').trim()
}

// ===== 导师结算信息（仅入驻审核与结算使用，任何对外接口不得返回） =====

export type TrainerSettlementIdType = 'ID_CARD' | 'PASSPORT' | 'RESIDENCE_PERMIT'

export const TRAINER_ID_TYPE_OPTIONS: Array<{
  value: TrainerSettlementIdType
  label: string
  enLabel: string
}> = [
  { value: 'ID_CARD', label: '身份证', enLabel: 'ID card' },
  { value: 'PASSPORT', label: '护照', enLabel: 'Passport' },
  { value: 'RESIDENCE_PERMIT', label: '港澳台居住证', enLabel: 'Residence permit' },
]

export const TRAINER_ID_TYPE_LABEL: Record<string, string> = Object.fromEntries(
  TRAINER_ID_TYPE_OPTIONS.map((o) => [o.value, o.label]),
)

export interface TrainerSettlementInfo {
  /** 结算用真实姓名（不与对外花名混用） */
  realName: string
  idType: TrainerSettlementIdType
  idNo: string
  bankName: string
  accountName: string
  accountNo: string
}

/** 证件号校验：身份证 / 港澳台居住证 18 位（末位可为 X）；护照字母开头 6–18 位字母数字 */
export function isValidTrainerIdNo(idType: string, idNo: string): boolean {
  const v = String(idNo || '').trim()
  if (idType === 'PASSPORT') return /^[A-Za-z][A-Za-z0-9]{5,17}$/.test(v)
  if (idType === 'ID_CARD' || idType === 'RESIDENCE_PERMIT') return /^\d{17}[\dXx]$/.test(v)
  return false
}

/** 银行卡号统一去空格存储；展示时再按 4 位分组 */
export function normalizeBankAccountNo(v: unknown): string {
  return String(v || '').replace(/\s+/g, '')
}

export function isValidBankAccountNo(v: string): boolean {
  return /^\d{8,23}$/.test(v)
}

// ===== 课程提案 =====

export type CourseProposalStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'REVIEWING'
  | 'REJECTED'
  | 'APPROVED'
  | 'PUBLISHED'

export const COURSE_PROPOSAL_STATUS_META: Record<
  CourseProposalStatus,
  { text: string; color: string; /** 导师在门户里看到的一句话说明 */ hint: string }
> = {
  DRAFT: { text: '草稿', color: 'default', hint: '还没提交，只有你能看到' },
  SUBMITTED: { text: '待教务受理', color: 'blue', hint: '教务一般 1–2 个工作日内处理' },
  REVIEWING: { text: '教务审核中', color: 'processing', hint: '教务正在核对内容和场地' },
  REJECTED: { text: '需修改', color: 'red', hint: '按教务说明修改后可重新提交' },
  APPROVED: { text: '已通过', color: 'green', hint: '已通过审核，等待上架排期' },
  PUBLISHED: { text: '已上架', color: 'green', hint: '已上架，学员可以报名了' },
}

/** 课程提案 5 步表单 */
export const PROPOSAL_STEPS = [
  { key: 'basic', title: '课程基础信息' },
  { key: 'content', title: '课程内容与形式' },
  { key: 'outcome', title: '学员收获与成果' },
  { key: 'capacity', title: '场地与人数需求' },
  { key: 'submit', title: '确认与提交' },
] as const

export type ProposalStepKey = (typeof PROPOSAL_STEPS)[number]['key']

/** 课程分类（与后台课程表单口径一致） */
export const COURSE_CATEGORY_OPTIONS = [
  '瑜伽',
  '普拉提',
  '冥想',
  '呼吸训练',
  '身心疗愈',
  '体态调整',
  '孕产修复',
  '亲子',
]

/** 课程主题 */
export const COURSE_THEME_OPTIONS = [
  '减压放松',
  '睡眠改善',
  '体态改善',
  '核心力量',
  '产后修复',
  '情绪调节',
  '呼吸与专注',
  '入门体验',
]

/** 适合人群 */
export const TARGET_AUDIENCE_OPTIONS = [
  '零基础',
  '有练习基础',
  '久坐办公人群',
  '产后人群',
  '中老年',
  '青少年',
  '企业团队',
]

/** 希望平台提供的支持（内部字段，不对学员展示） */
export const SUPPORT_NEED_OPTIONS = [
  '场地与设备',
  '助教配合',
  '物料采购',
  '摄影/录像',
  '前期宣传',
  '价格建议',
]

/** 驳回时需要导师修改的内容项 */
export const COURSE_PROPOSAL_REJECT_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'title', label: '课程名称' },
  { key: 'coverImage', label: '封面图' },
  { key: 'theme', label: '课程主题' },
  { key: 'categories', label: '课程分类' },
  { key: 'description', label: '课程介绍' },
  { key: 'goals', label: '学员收获' },
  { key: 'requirements', label: '学员要求' },
  { key: 'duration', label: '时长与节数' },
  { key: 'capacity', label: '人数与价格建议' },
  { key: 'materials', label: '物料清单' },
]

export const courseProposalStatusText = (status: string) =>
  COURSE_PROPOSAL_STATUS_META[status as CourseProposalStatus]?.text || status

export const trainerApplicationStatusText = (status: string) =>
  TRAINER_APPLICATION_STATUS_META[status as TrainerApplicationStatus]?.text || status
// ===== 导师可授课时间（场地 / 日期 / 1 小时时段） =====

export interface TrainerAvailabilityEntry {
  venueId: string
  /** 服务端按场地档案回填，前端传值不采信 */
  venueName: string
  /** YYYY-MM-DD，按字符串存，避免时区漂移 */
  date: string
  /** 1 小时时段的起始整点，如 ['09:00','10:00']，排序去重 */
  slots: string[]
}

export const AVAILABILITY_LIMITS = {
  /** 最多可登记的意向日期条数 */
  maxEntries: 10,
  /** 只允许登记今天起 90 天内的日期 */
  daysAhead: 90,
  /** 单条日期最多时段数（一天最多 24 个整点） */
  maxSlots: 24,
} as const

const WEEKDAY_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const WEEKDAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function parseDateOnly(date: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '')
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  const d = new Date(Date.UTC(year, month - 1, day))
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null
  }
  return d
}

/** 日期对应的星期文案（UTC 构造，服务器时区不影响） */
export function weekdayOfDate(date: string, locale: 'zh' | 'en' = 'zh'): string {
  const d = parseDateOnly(date)
  if (!d) return ''
  return (locale === 'en' ? WEEKDAY_EN : WEEKDAY_ZH)[d.getUTCDay()]
}

/** 日期文案：中文 12月12日（周六）/ 英文 Dec 12 (Sat) */
export function formatAvailabilityDate(date: string, locale: 'zh' | 'en' = 'zh'): string {
  const d = parseDateOnly(date)
  if (!d) return date
  const month = d.getUTCMonth() + 1
  const day = d.getUTCDate()
  const weekday = weekdayOfDate(date, locale)
  if (locale === 'en') return `${MONTH_EN[month - 1]} ${day} (${weekday})`
  return `${month}月${day}日（${weekday}）`
}

function slotToMinutes(slot: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(slot || '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

function minutesToSlot(value: number): string {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

/**
 * 把 1 小时时段起始合并成连续区间，用于后台/门户展示。
 * ['09:00','10:00','11:00','14:00'] → ['09:00–12:00','14:00–15:00']
 */
export function groupSlotRanges(slots: string[]): string[] {
  const minutes = Array.from(
    new Set((slots || []).map(slotToMinutes).filter((v): v is number => v !== null)),
  ).sort((a, b) => a - b)
  const ranges: string[] = []
  let start: number | null = null
  let prev: number | null = null
  for (const current of minutes) {
    if (start === null) {
      start = current
    } else if (prev !== null && current !== prev + 60) {
      ranges.push(`${minutesToSlot(start)}–${minutesToSlot(prev + 60)}`)
      start = current
    }
    prev = current
  }
  if (start !== null && prev !== null) ranges.push(`${minutesToSlot(start)}–${minutesToSlot(prev + 60)}`)
  return ranges
}

/** 一条意向时间的中文/英文可读文案：场地 · 日期（周X） 09:00–12:00、14:00–15:00 */
export function formatAvailabilityEntry(
  entry: Pick<TrainerAvailabilityEntry, 'venueName' | 'date' | 'slots'>,
  locale: 'zh' | 'en' = 'zh',
): string {
  const ranges = groupSlotRanges(entry.slots || [])
  if (!ranges.length) return ''
  const separator = locale === 'en' ? ', ' : '、'
  return `${entry.venueName || ''} · ${formatAvailabilityDate(entry.date, locale)} ${ranges.join(separator)}`
}
