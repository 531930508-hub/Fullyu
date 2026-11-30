import { useEffect, useRef } from 'react';

// 引用计数：多个浮层同时打开时，任何一个先关都不会提前解锁；最后一个关闭才恢复原值。
let lockCount = 0;
let savedOverflow = '';

export function acquireBodyScrollLock(): () => void {
  lockCount += 1;
  if (lockCount === 1) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0) {
      document.body.style.overflow = savedOverflow;
    }
  };
}

export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    return acquireBodyScrollLock();
  }, [active]);
}

type EscapeEntry = { fire: () => void };

// 按打开顺序入栈，Esc 只交给最上层浮层，避免抽屉和弹窗被同一次按键一起关掉。
const escapeStack: EscapeEntry[] = [];

export function useEscapeKey(active: boolean, onEscape: () => void) {
  const handlerRef = useRef(onEscape);
  handlerRef.current = onEscape;

  useEffect(() => {
    if (!active) return;
    const entry: EscapeEntry = { fire: () => handlerRef.current() };
    escapeStack.push(entry);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (escapeStack[escapeStack.length - 1] !== entry) return;
      event.preventDefault();
      entry.fire();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const index = escapeStack.indexOf(entry);
      if (index >= 0) escapeStack.splice(index, 1);
    };
  }, [active]);
}
