export interface CapsuleMetrics {
  statusBarHeight: number
  windowWidth: number
  menu?: { top: number; bottom: number; left: number; height: number }
  safeBottom?: number
}

export function capsuleLayout(metrics: CapsuleMetrics) {
  const menu = metrics.menu
  return {
    contentTop: menu ? Math.max(metrics.statusBarHeight + 44, menu.bottom + 8) : metrics.statusBarHeight + 44,
    rightInset: menu ? Math.max(0, metrics.windowWidth - menu.left + 8) : 16,
    bottomInset: Math.max(0, metrics.safeBottom ?? 0),
    titleTop: metrics.statusBarHeight,
  }
}

export const miniReturnPaths = ['/pages/home/index'] as const

export async function authorizeThenResume<T>(consented: boolean, code: string | undefined, exchange: (code: string) => Promise<T>, returnTo: string) {
  if (!(miniReturnPaths as readonly string[]).includes(returnTo)) throw new Error('返回地址不在允许范围')
  if (!consented) return { status: 'consent-required' as const }
  if (!code) return { status: 'cancelled' as const }
  const session = await exchange(code)
  return { status: 'authenticated' as const, session, returnTo }
}
