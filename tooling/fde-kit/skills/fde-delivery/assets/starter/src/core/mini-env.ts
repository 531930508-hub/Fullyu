export interface MiniHosts { production: string; test: string; development: string }

export function resolveMiniApi(productionBuild: boolean, envVersion: string, hosts: MiniHosts, developmentOverride?: string): string {
  const target = productionBuild ? envVersion === 'release' ? hosts.production : hosts.test : developmentOverride || hosts.development
  if (!target) throw new Error('尚未配置当前环境的服务地址')
  if (productionBuild && (!hosts.production || !hosts.test || hosts.production.replace(/\/+$/, '') === hosts.test.replace(/\/+$/, ''))) throw new Error('生产与测试服务地址须分别配置且不可相同')
  if (!/^https:\/\/[^/?#\s]+(?:\/[^?#\s]*)?$/.test(target) && !( !productionBuild && /^http:\/\/127\.0\.0\.1:\d+(?:\/[^?#\s]*)?$/.test(target))) throw new Error('服务地址须为 HTTPS；仅本地开发允许回环 HTTP')
  if (!['release', 'trial', 'develop'].includes(envVersion)) throw new Error('未知小程序运行环境')
  return target.replace(/\/$/, '')
}
