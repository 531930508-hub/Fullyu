import { del, get, post, put } from './request'

export interface ScreenInfo {
  id: string
  name: string
  mode: 'MEDIA' | 'COURSE_BOARD'
  venueId: string | null
  width: number
  height: number
  fillMode: 'contain' | 'cover'
  imageDurationSec: number
  muted: boolean
  leadMinutes: number
  endedShowMinutes: number
  boardEveryN: number
  boardStaySec: number
  playToken: string
  isActive: boolean
}

export interface ScreenMediaItem {
  id: string
  name: string
  type: 'IMAGE' | 'VIDEO'
  objectKey: string
  mimeType: string | null
  sizeBytes: number | null
  createdAt: string
  url: string
}

export interface ScreenItemRow {
  id: string
  mediaId: string
  sortOrder: number
  isActive: boolean
  media: { id: string; name: string; type: 'IMAGE' | 'VIDEO'; url: string }
}

export const listScreens = () => get<ScreenInfo[]>('/screen/screens')
export const updateScreen = (id: string, body: Partial<ScreenInfo>) => put<ScreenInfo>(`/screen/screens/${id}`, body)
export const rotateScreenToken = (id: string) => post<{ playToken: string }>(`/screen/screens/${id}/rotate-token`)
export const listScreenMedia = () => get<ScreenMediaItem[]>('/screen/media')
export const createScreenMedia = (body: { key: string; name?: string; type: string; mimeType?: string; sizeBytes?: number }) =>
  post<ScreenMediaItem>('/screen/media', body)
export const deleteScreenMedia = (id: string) => del<{ success: boolean }>(`/screen/media/${id}`)
export const listScreenItems = (screenId: string) => get<ScreenItemRow[]>(`/screen/screens/${screenId}/items`)
export const saveScreenItems = (screenId: string, items: { mediaId: string; isActive?: boolean }[]) =>
  put<ScreenItemRow[]>(`/screen/screens/${screenId}/items`, { items })