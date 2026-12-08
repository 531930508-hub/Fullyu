import { describe, expect, test } from 'vitest';
import {
  canShipCart,
  normalizeReceiver,
  normalizeRetailShipping,
  receiverProblem,
  retailAvailable,
  retailShipFeeCents
} from './retailShipping';

describe('normalizeRetailShipping', () => {
  test('缺失或非法配置回落到包邮', () => {
    expect(normalizeRetailShipping(null)).toEqual({ flatFeeCents: 0, freeThresholdCents: 0 });
    expect(normalizeRetailShipping({ flatFeeCents: 'abc', freeThresholdCents: -5 })).toEqual({
      flatFeeCents: 0,
      freeThresholdCents: 0
    });
  });

  test('保留合法金额并取整', () => {
    expect(normalizeRetailShipping({ flatFeeCents: 1200.4, freeThresholdCents: 9900 })).toEqual({
      flatFeeCents: 1200,
      freeThresholdCents: 9900
    });
  });
});

describe('retailShipFeeCents', () => {
  const policy = { flatFeeCents: 1200, freeThresholdCents: 9900 };

  test('未达门槛收固定运费', () => {
    expect(retailShipFeeCents(policy, 9800)).toBe(1200);
  });

  test('刚好达到门槛即免运费', () => {
    expect(retailShipFeeCents(policy, 9900)).toBe(0);
    expect(retailShipFeeCents(policy, 20000)).toBe(0);
  });

  test('门槛为 0 表示不启用满额包邮', () => {
    expect(retailShipFeeCents({ flatFeeCents: 800, freeThresholdCents: 0 }, 100000)).toBe(800);
  });

  test('固定运费为 0 表示包邮', () => {
    expect(retailShipFeeCents({ flatFeeCents: 0, freeThresholdCents: 9900 }, 100)).toBe(0);
  });

  test('非法净额按 0 处理，不会算出负运费', () => {
    expect(retailShipFeeCents(policy, 'abc')).toBe(1200);
    expect(retailShipFeeCents(policy, -300)).toBe(1200);
  });
});

describe('receiverProblem', () => {
  const valid = { name: '田晓', phone: '13800001111', address: '上海市徐汇区龙兰路 88 号 1 栋 101 室' };

  test('完整收货信息通过', () => {
    expect(receiverProblem(valid)).toBe('');
    expect(receiverProblem({ ...valid, phone: '+86 138-0000-1111' })).toBe('');
  });

  test('姓名缺失或超长', () => {
    expect(receiverProblem({ ...valid, name: '  ' })).toBe('name');
    expect(receiverProblem({ ...valid, name: '名'.repeat(31) })).toBe('name');
  });

  test('手机号含字母或长度不足', () => {
    expect(receiverProblem({ ...valid, phone: '13800' })).toBe('phone');
    expect(receiverProblem({ ...valid, phone: '138abc00000' })).toBe('phone');
  });

  test('地址过短或超长', () => {
    expect(receiverProblem({ ...valid, address: '上海' })).toBe('address');
    expect(receiverProblem({ ...valid, address: '路'.repeat(201) })).toBe('address');
  });
});

describe('normalizeReceiver', () => {
  test('去首尾空白并去掉手机号中的空格', () => {
    expect(normalizeReceiver({ name: ' 田晓 ', phone: '138 0000 1111', address: ' 上海市徐汇区龙兰路 88 号 ' })).toEqual({
      name: '田晓',
      phone: '13800001111',
      address: '上海市徐汇区龙兰路 88 号'
    });
  });
});

describe('retailAvailable', () => {
  test('门店有提货库存即可购买（不支持快递也行）', () => {
    expect(retailAvailable({ totalStock: 2, shipEnabled: false, shipStock: 0 })).toBe(true);
  });

  test('门店没货但品牌仓可快递时仍可购买', () => {
    expect(retailAvailable({ totalStock: 0, shipEnabled: true, shipStock: 1 })).toBe(true);
  });

  test('两条渠道都没货才算售罄', () => {
    expect(retailAvailable({ totalStock: 0, shipEnabled: true, shipStock: 0 })).toBe(false);
    expect(retailAvailable({ totalStock: 0, shipEnabled: false, shipStock: 8 })).toBe(false);
    expect(retailAvailable(null)).toBe(false);
  });
});

describe('canShipCart', () => {
  const line = (overrides = {}) => ({
    qty: 1,
    item: { id: 'tea-box', shipEnabled: true, shipStock: 5, ...overrides }
  });

  test('全部商品支持快递且品牌仓库存足够才可寄', () => {
    expect(canShipCart([line(), line({ shipStock: 1 })])).toBe(true);
  });

  test('有一件不支持快递就不能整单寄', () => {
    expect(canShipCart([line(), line({ shipEnabled: false })])).toBe(false);
  });

  test('库存不够本单数量时不可寄', () => {
    expect(canShipCart([{ qty: 3, item: { id: 'x', shipEnabled: true, shipStock: 2 } }])).toBe(false);
  });

  test('空袋不可寄', () => {
    expect(canShipCart([])).toBe(false);
    expect(canShipCart(null)).toBe(false);
  });
});