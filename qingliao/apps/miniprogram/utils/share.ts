import { t } from './locale'

export const SHARE_CARD_IMAGE = '/static/share/share-card.jpg'
export const HOME_PAGE = '/pages/index/index'

const PENDING_INVITATION_CODE_KEY = 'pendingInvitationCode'

export function homeSharePath(invitationCode?: string) {
  const code = (invitationCode || '').trim()
  return code ? `${HOME_PAGE}?invitationCode=${encodeURIComponent(code)}` : HOME_PAGE
}

// 分享卡落在首页时，邀请码要留到用户真正注册登录那一刻再用
export function rememberSharedInvitationCode(options: any) {
  const query = options && options.query
  const code = (query && query.invitationCode) || (options && options.invitationCode)
  if (!code) return
  const raw = String(code)
  let decoded = raw
  try {
    decoded = decodeURIComponent(raw)
  } catch (error) {
    decoded = raw
  }
  uni.setStorageSync(PENDING_INVITATION_CODE_KEY, decoded)
}

export function takeSharedInvitationCode() {
  return uni.getStorageSync(PENDING_INVITATION_CODE_KEY) || ''
}

export function clearSharedInvitationCode() {
  uni.removeStorageSync(PENDING_INVITATION_CODE_KEY)
}

export function defaultShareMessage() {
  return {
    title: t('邀请好友共同Full愈'),
    path: '/pages/index/index',
    imageUrl: SHARE_CARD_IMAGE,
  }
}

export function defaultShareTimeline() {
  return {
    title: t('邀请好友共同Full愈'),
    query: '',
    imageUrl: SHARE_CARD_IMAGE,
  }
}

type ShareHandler = (res: any) => ReturnType<typeof defaultShareMessage> | Promise<ReturnType<typeof defaultShareMessage>>

const pageShareHandlers = new WeakMap<object, ShareHandler>()

export function registerShareHandler(handler: ShareHandler) {
  const pages = getCurrentPages()
  const page = pages[pages.length - 1]
  if (page) pageShareHandlers.set(page, handler)
}

export function resolveShareMessage(res: any) {
  const pages = getCurrentPages()
  const page = pages[pages.length - 1]
  const handler = page && pageShareHandlers.get(page)
  return handler ? handler(res) : defaultShareMessage()
}
