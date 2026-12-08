import { describe, expect, it } from 'vitest';
import { deepProductId } from './deeplink';

describe('deepProductId', () => {
  it('直接参数 p / product 优先', () => {
    expect(deepProductId({ p: 'P-1' })).toBe('P-1');
    expect(deepProductId({ product: 'P-2' })).toBe('P-2');
  });

  it('scene 为编码后的 query 串', () => {
    expect(deepProductId({ scene: encodeURIComponent('p=P-3') })).toBe('P-3');
    expect(deepProductId({ scene: encodeURIComponent('product=P-4&from=xhs') })).toBe('P-4');
  });

  it('scene 已是明文 query 也能解析', () => {
    expect(deepProductId({ scene: 'p=P-5' })).toBe('P-5');
  });

  it('无参数、无 scene 或 scene 不含商品时返回空', () => {
    expect(deepProductId({})).toBe('');
    expect(deepProductId(null)).toBe('');
    expect(deepProductId({ scene: encodeURIComponent('from=xhs') })).toBe('');
  });

  it('非法编码不抛错，按无参数处理', () => {
    expect(deepProductId({ scene: '%E0%A4%A' })).toBe('');
  });
});