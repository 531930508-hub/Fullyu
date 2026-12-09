export interface NavigationEntry {
  id: string
  title: string
  order: number
  parentId?: string
  path?: string
  permission?: string
}

export interface NavigationNode {
  key: string
  title: string
  path?: string
  children?: NavigationNode[]
}

export function buildNavigation(entries: readonly NavigationEntry[], can: (permission: string) => boolean, parentId?: string): NavigationNode[] {
  return entries.filter(entry => entry.parentId === parentId).sort((left, right) => left.order - right.order).flatMap<NavigationNode>(entry => {
    if (entry.path) return entry.permission && can(entry.permission) ? [{ key: entry.path, title: entry.title, path: entry.path }] : []
    const children = buildNavigation(entries, can, entry.id)
    return children.length ? [{ key: entry.id, title: entry.title, children }] : []
  })
}

export function ancestorKeys(nodes: readonly NavigationNode[], path: string): string[] {
  for (const node of nodes) {
    if (node.path === path) return []
    if (node.children) {
      const child = node.children.find(item => item.path === path)
      const ancestors = ancestorKeys(node.children, path)
      if (child || ancestors.length) return [node.key, ...ancestors]
    }
  }
  return []
}

export function firstPage(nodes: readonly NavigationNode[]): string {
  for (const node of nodes) {
    if (node.path) return node.path
    const path = firstPage(node.children ?? [])
    if (path !== '/forbidden') return path
  }
  return '/forbidden'
}
