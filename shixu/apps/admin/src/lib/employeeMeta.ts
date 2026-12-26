import type { EmployeeBusinessLine, EmployeeResidenceType } from './types';

export const BUSINESS_LINE_OPTIONS: Array<{ value: EmployeeBusinessLine; label: string }> = [
  { value: 'teahour', label: '时叙' },
  { value: 'qingliao', label: '轻疗' },
  { value: 'presence', label: '在场' },
  { value: 'other', label: '其他' }
];

export const businessLineLabel = (value: string): string =>
  BUSINESS_LINE_OPTIONS.find((item) => item.value === value)?.label ?? value ?? '';

export const residenceLabel = (type: string, address: string): string => {
  if (type === 'dorm') return '住宿舍';
  if (type === 'self') return address.trim() ? `自填住址：${address.trim()}` : '自填住址（未填）';
  return '未填写';
};

export const residenceTypeLabel = (type: EmployeeResidenceType | string): string => {
  if (type === 'dorm') return '住宿舍';
  if (type === 'self') return '自己填住址';
  return '未填写';
};
