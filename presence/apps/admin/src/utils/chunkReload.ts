import type { Router } from 'vue-router'

const RELOAD_KEY = 'fullyu_admin_chunk_reload_at'
const RELOAD_COOLDOWN_MS = 60_000

const CHUNK_ERROR_PATTERNS = [
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /Failed to load module script/i,
  /Loading chunk [\w-]+ failed/i,
  /ChunkLoadError/i,
  /Error loading https?:\/\/\S+\.js/i,
  /\b[45]\d\d [^,\n]*, loading https?:\/\/\S+\.js/i,
  /Unable to (?:load|fetch) https?:\/\/\S+\.js/i,
]

export function isChunkLoadError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '')
  return CHUNK_ERROR_PATTERNS.some((re) => re.test(text))
}

let reloading = false
let pendingTarget = ''

function reloadOnce(targetPath?: string) {
  if (!import.meta.env.PROD || reloading) return
  let last = 0
  try {
    last = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
  } catch {
    return
  }
  if (last && Date.now() - last < RELOAD_COOLDOWN_MS) return
  try {
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    return
  }
  reloading = true
  const target = targetPath && targetPath.startsWith('/') ? targetPath : ''
  if (target) {
    window.location.replace(`${window.location.pathname}${window.location.search}#${target}`)
  } else {
    window.location.reload()
  }
}

export function setupChunkReload(router: Router) {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault()
    reloadOnce(pendingTarget)
  })

  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkLoadError(event.reason)) reloadOnce(pendingTarget)
  })

  router.beforeEach((to) => {
    pendingTarget = to.fullPath
  })

  router.onError((error, to) => {
    if (!isChunkLoadError(error)) return
    reloadOnce(to?.fullPath || pendingTarget)
  })

  router.afterEach((_to, _from, failure) => {
    pendingTarget = ''
    if (failure) return
    try {
      sessionStorage.removeItem(RELOAD_KEY)
    } catch {
      // sessionStorage 不可用时忽略
    }
  })
}
