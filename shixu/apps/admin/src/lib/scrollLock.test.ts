import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { acquireBodyScrollLock } from './scrollLock';

type FakeDocument = { body: { style: { overflow: string } } };

describe('acquireBodyScrollLock', () => {
  const body = { style: { overflow: '' } };

  beforeEach(() => {
    (globalThis as unknown as { document?: FakeDocument }).document = { body };
    body.style.overflow = '';
  });

  afterEach(() => {
    delete (globalThis as unknown as { document?: FakeDocument }).document;
  });

  it('先开的浮层先关，也不会把 hidden 留在 body 上', () => {
    const releaseOuter = acquireBodyScrollLock();
    const releaseInner = acquireBodyScrollLock();
    expect(body.style.overflow).toBe('hidden');

    releaseOuter();
    expect(body.style.overflow).toBe('hidden');

    releaseInner();
    expect(body.style.overflow).toBe('');
  });

  it('最后一个浮层关闭时恢复到加锁前的原值', () => {
    body.style.overflow = 'scroll';
    const release = acquireBodyScrollLock();
    expect(body.style.overflow).toBe('hidden');
    release();
    expect(body.style.overflow).toBe('scroll');
  });

  it('重复释放不会把计数减成负数', () => {
    const release = acquireBodyScrollLock();
    release();
    release();
    expect(body.style.overflow).toBe('');

    const releaseAgain = acquireBodyScrollLock();
    expect(body.style.overflow).toBe('hidden');
    releaseAgain();
    expect(body.style.overflow).toBe('');
  });
});
