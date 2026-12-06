import { nextTick, type Directive } from 'vue'
import { FINANCE_REPORT_EN } from './financeReportEn'

const SELECTOR = [
  '.page-title',
  '.kpi-label',
  '.stat-label',
  '.ant-card-head-title',
  '.ant-descriptions-item-label',
  '.ant-statistic-title',
  '.ant-table-column-title',
  '.ant-table-summary b',
  '.ant-modal-title',
].join(',')

const observers = new WeakMap<HTMLElement, MutationObserver>()

function labelOf(el: HTMLElement) {
  return (el.textContent || '').replace(/\s+/g, ' ').trim()
}

function annotate(root: ParentNode) {
  root.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
    const en = FINANCE_REPORT_EN[labelOf(el)]
    if (en) {
      if (el.getAttribute('data-fin-en') !== en) el.setAttribute('data-fin-en', en)
    } else if (el.hasAttribute('data-fin-en')) {
      el.removeAttribute('data-fin-en')
    }
  })
}

export const financeEn: Directive<HTMLElement> = {
  mounted(el) {
    let timer: number | undefined
    const scan = () => annotate(document.body)
    const schedule = () => {
      if (timer) return
      timer = window.setTimeout(() => {
        timer = undefined
        scan()
      }, 50)
    }
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, { childList: true, subtree: true, characterData: true })
    observers.set(el, observer)
    nextTick(scan)
  },
  unmounted(el) {
    observers.get(el)?.disconnect()
    observers.delete(el)
  },
}