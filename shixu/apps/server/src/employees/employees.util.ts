/** 员工状态的唯一取值表：排班/打卡/看板/月报共用，避免各处写字符串。 */
export const EMPLOYEE_STATUS = {
  review: 'review',
  active: 'active',
  suspended: 'suspended',
  left: 'left',
  rejected: 'rejected'
} as const;

export type EmployeeStatus = (typeof EMPLOYEE_STATUS)[keyof typeof EMPLOYEE_STATUS];

export const EMPLOYEE_STATUS_VALUES: EmployeeStatus[] = ['review', 'active', 'suspended', 'left', 'rejected'];

/** 排班可选名单：只有在职员工。 */
export const SCHEDULABLE_STATUSES: EmployeeStatus[] = ['active'];

/** 显示名：花名优先，没有花名用真实姓名。 */
export const employeeDisplayName = (row: { nickname?: string | null; realName: string }): string =>
  (row.nickname || '').trim() || row.realName;

export const statusRank = (status: string): number => {
  const order: Record<string, number> = { review: 0, active: 1, suspended: 2, left: 3, rejected: 4 };
  return order[status] ?? 9;
};

export const statusLabel = (status: string): string => {
  const labels: Record<string, string> = {
    review: '待审核',
    active: '合作中',
    suspended: '暂停合作',
    left: '已结束合作',
    rejected: '未通过'
  };
  return labels[status] || status;
};

/** 敏感字段的展示名（只用于日志与界面）。 */
export const sensitiveFieldLabel = (field: string): string =>
  field === 'bankAccount' ? '银行卡号' : '身份证号';