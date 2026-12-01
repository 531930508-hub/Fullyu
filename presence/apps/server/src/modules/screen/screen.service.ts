import { Injectable } from '@nestjs/common'
import * as crypto from 'crypto'
import { PrismaService } from '../../common/prisma.service'
import { BusinessException } from '../../common/exceptions/business.exception'
import { StorageService } from '../../common/storage/storage.service'
import { classifyScreenUpload } from '../../common/storage/screen-media.util'
import {
  computeBoardState,
  courseTag,
  occurrencesOnDate,
  startOfDay,
  upcomingOccurrences,
  type BoardOccurrence,
  type ScreenCourseRow,
} from './screen-board.util'

const SCREEN_PATCH_FIELDS = [
  'name',
  'venueId',
  'fillMode',
  'imageDurationSec',
  'muted',
  'leadMinutes',
  'endedShowMinutes',
  'boardEveryN',
  'boardStaySec',
  'isActive',
] as const

const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

@Injectable()
export class ScreenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  listScreens() {
    return this.prisma.screen.findMany({ orderBy: { sortOrder: 'asc' } })
  }

  async updateScreen(id: string, body: Record<string, any>) {
    const exist = await this.prisma.screen.findUnique({ where: { id } })
    if (!exist) throw new BusinessException('屏幕不存在', 4040)
    const data: Record<string, any> = {}
    const clamp = (value: any, min: number, max: number) =>
      Math.min(max, Math.max(min, Math.round(Number(value))))
    for (const key of SCREEN_PATCH_FIELDS) {
      const value = body?.[key]
      if (value === undefined) continue
      if (key === 'name') {
        if (typeof value === 'string' && value.trim()) data.name = value.trim().slice(0, 40)
      } else if (key === 'venueId') {
        if (value === null || value === '') {
          data.venueId = null
        } else if (typeof value === 'string') {
          const venue = await this.prisma.venue.findUnique({ where: { id: value }, select: { id: true } })
          if (!venue) throw new BusinessException('场地不存在', 4040)
          data.venueId = value
        }
      } else if (key === 'fillMode') {
        if (value === 'contain' || value === 'cover') data.fillMode = value
      } else if (key === 'muted' || key === 'isActive') {
        data[key] = Boolean(value)
      } else if (key === 'imageDurationSec') {
        data[key] = clamp(value, 3, 60)
      } else if (key === 'leadMinutes') {
        data[key] = clamp(value, 15, 120)
      } else if (key === 'endedShowMinutes') {
        data[key] = clamp(value, 1, 60)
      } else if (key === 'boardEveryN') {
        data[key] = clamp(value, 1, 10)
      } else if (key === 'boardStaySec') {
        data[key] = clamp(value, 5, 120)
      }
    }
    return this.prisma.screen.update({ where: { id }, data })
  }

  async rotateToken(id: string) {
    const exist = await this.prisma.screen.findUnique({ where: { id } })
    if (!exist) throw new BusinessException('屏幕不存在', 4040)
    const playToken = crypto.randomBytes(16).toString('hex')
    await this.prisma.screen.update({ where: { id }, data: { playToken } })
    return { playToken }
  }

  async listMedia() {
    const rows = await this.prisma.screenMedia.findMany({ orderBy: { createdAt: 'desc' } })
    return rows.map((m) => ({ ...m, url: this.storage.signedUrl(m.objectKey, 3600) }))
  }

  async createMedia(body: { key?: string; name?: string; type?: string; mimeType?: string; sizeBytes?: number }) {
    const key = String(body?.key || '')
    if (!key.startsWith('screen/')) throw new BusinessException('素材 key 不合法', 4000)
    const rule = classifyScreenUpload(key)
    if (!rule) throw new BusinessException('不支持的文件类型', 4000)
    const type = String(body?.type || rule.type).toUpperCase()
    if (type !== rule.type) throw new BusinessException('素材类型与扩展名不一致', 4000)
    return this.prisma.screenMedia.create({
      data: {
        name: String(body?.name || key.split('/').pop() || '素材').slice(0, 80),
        type,
        objectKey: key,
        mimeType: body?.mimeType ? String(body.mimeType) : null,
        sizeBytes: Number.isFinite(body?.sizeBytes) ? Number(body?.sizeBytes) : null,
      },
    })
  }

  async removeMedia(id: string) {
    const exist = await this.prisma.screenMedia.findUnique({ where: { id } })
    if (!exist) throw new BusinessException('素材不存在', 4040)
    await this.prisma.screenMedia.delete({ where: { id } })
    await this.storage.deleteObject(exist.objectKey)
    return { success: true }
  }

  async listItems(screenId: string) {
    const rows = await this.prisma.screenPlaylistItem.findMany({
      where: { screenId },
      orderBy: { sortOrder: 'asc' },
      include: { media: true },
    })
    return rows.map((it) => ({
      id: it.id,
      mediaId: it.mediaId,
      sortOrder: it.sortOrder,
      isActive: it.isActive,
      media: {
        id: it.media.id,
        name: it.media.name,
        type: it.media.type,
        url: this.storage.signedUrl(it.media.objectKey, 3600),
      },
    }))
  }

  async saveItems(screenId: string, items: { mediaId: string; isActive?: boolean }[]) {
    const exist = await this.prisma.screen.findUnique({ where: { id: screenId } })
    if (!exist) throw new BusinessException('屏幕不存在', 4040)
    const list = Array.isArray(items) ? items : []
    const mediaIds = list.map((it) => String(it?.mediaId || '')).filter(Boolean)
    if (new Set(mediaIds).size !== mediaIds.length) {
      throw new BusinessException('播放列表包含重复素材', 4000)
    }
    if (mediaIds.length) {
      const found = await this.prisma.screenMedia.findMany({
        where: { id: { in: mediaIds } },
        select: { id: true },
      })
      if (found.length !== mediaIds.length) throw new BusinessException('包含不存在的素材', 4040)
    }
    await this.prisma.$transaction([
      this.prisma.screenPlaylistItem.deleteMany({ where: { screenId } }),
      ...(list.length
        ? [
            this.prisma.screenPlaylistItem.createMany({
              data: list.map((it, index) => ({
                screenId,
                mediaId: String(it.mediaId),
                isActive: it.isActive !== false,
                sortOrder: index,
              })),
            }),
          ]
        : []),
    ])
    return this.listItems(screenId)
  }

  private async screenByToken(id: string, token: string) {
    const screen = await this.prisma.screen.findUnique({ where: { id } })
    if (!screen || !screen.isActive || !token || screen.playToken !== token) {
      throw new BusinessException('播放链接已失效，请在后台重新复制播放链接', 4030)
    }
    return screen
  }

  /** 播放用媒体列表（24h 签名，播放端每轮刷新） */
  async getPlaylist(id: string, token: string) {
    const screen = await this.screenByToken(id, token)
    const items = await this.prisma.screenPlaylistItem.findMany({
      where: { screenId: id, isActive: true },
      orderBy: { sortOrder: 'asc' },
      include: { media: true },
    })
    return {
      screen: {
        id: screen.id,
        name: screen.name,
        mode: screen.mode,
        width: screen.width,
        height: screen.height,
        fillMode: screen.fillMode,
        imageDurationSec: screen.imageDurationSec,
        muted: screen.muted,
        boardEveryN: screen.boardEveryN,
        boardStaySec: screen.boardStaySec,
      },
      items: items.map((it) => ({
        id: it.id,
        name: it.media.name,
        type: it.media.type,
        url: this.storage.signedUrl(it.media.objectKey, 86400),
      })),
    }
  }

  /** 课程看板数据（服务器时间判定，播放端 60s 轮询） */
  async getBoard(id: string, token: string) {
    const screen = await this.screenByToken(id, token)
    if (screen.mode !== 'COURSE_BOARD') throw new BusinessException('该屏幕未启用课程看板', 4000)

    const now = new Date()
    const dayStart = startOfDay(now)
    const rangeEnd = new Date(dayStart)
    rangeEnd.setDate(rangeEnd.getDate() + 8)

    const courses = await this.prisma.course.findMany({
      where: {
        status: 'PUBLISHED',
        scheduleType: { in: ['ONE_TIME', 'WEEKLY'] },
        startDate: { lte: rangeEnd },
        endDate: { gte: dayStart },
      },
      select: {
        id: true,
        title: true,
        coverImage: true,
        scheduleType: true,
        weekdays: true,
        venueId: true,
        startDate: true,
        endDate: true,
        startTime: true,
        endTime: true,
        duration: true,
        currentEnrolled: true,
        maxCapacity: true,
        enrollStartAt: true,
        enrollEndAt: true,
        venue: { select: { name: true } },
        trainer: { select: { displayName: true } },
      },
    })
    const rows: ScreenCourseRow[] = courses.map((c) => ({
      id: c.id,
      title: c.title,
      coverImage: c.coverImage,
      scheduleType: c.scheduleType,
      weekdays: c.weekdays,
      venueId: c.venueId,
      startDate: c.startDate,
      endDate: c.endDate,
      startTime: c.startTime,
      endTime: c.endTime,
      duration: c.duration,
      currentEnrolled: c.currentEnrolled,
      maxCapacity: c.maxCapacity,
      enrollStartAt: c.enrollStartAt,
      enrollEndAt: c.enrollEndAt,
      venueName: c.venue?.name ?? null,
      trainerName: c.trainer?.displayName ?? null,
    }))

    const today = occurrencesOnDate(rows, now)
    const upcoming = upcomingOccurrences(rows, now, 7, 5)
    // 场景态只统计本教室；日常态课表不过滤（用户确认展示全部场地）
    const sceneRows = screen.venueId ? rows.filter((r) => r.venueId === screen.venueId) : rows
    const sceneToday = occurrencesOnDate(sceneRows, now)
    const sceneUpcoming = upcomingOccurrences(sceneRows, now, 7, 5)
    const state = computeBoardState(sceneToday, now, screen.leadMinutes, screen.endedShowMinutes)

    const posterOf = (ref: string | null): string | null => {
      if (!ref) return null
      const resolved = this.storage.resolveImageRef(ref, 86400)
      return typeof resolved === 'string' ? resolved : null
    }
    const clock = (d: Date) =>
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    const weekdayOf = (d: Date) => WEEKDAY_LABELS[(d.getDay() + 6) % 7]
    const dateOf = (d: Date) => `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`
    const occurrenceDto = (o: BoardOccurrence) => ({
      title: o.title,
      startText: clock(o.startAt),
      endText: clock(o.endAt),
      venueName: o.venueName,
      trainerName: o.trainerName,
      poster: posterOf(o.coverImage),
    })

    return {
      serverNow: now.toISOString(),
      state: state.state,
      config: {
        fillMode: screen.fillMode,
        imageDurationSec: screen.imageDurationSec,
        muted: screen.muted,
        boardEveryN: screen.boardEveryN,
        boardStaySec: screen.boardStaySec,
        leadMinutes: screen.leadMinutes,
        endedShowMinutes: screen.endedShowMinutes,
      },
      scene: {
        ongoing: state.ongoing.map(occurrenceDto),
        next: state.next
          ? {
              ...occurrenceDto(state.next),
              remainingSeconds: Math.max(0, Math.floor((state.next.startAt.getTime() - now.getTime()) / 1000)),
            }
          : null,
        justEnded: state.justEnded
          ? {
              ...occurrenceDto(state.justEnded),
              nextPreview: sceneUpcoming[0]
                ? {
                    dateText: dateOf(sceneUpcoming[0].date),
                    weekdayText: weekdayOf(sceneUpcoming[0].date),
                    startText: clock(sceneUpcoming[0].occurrence.startAt),
                    title: sceneUpcoming[0].occurrence.title,
                  }
                : state.next
                  ? { dateText: '今天', weekdayText: '', startText: clock(state.next.startAt), title: state.next.title }
                  : null,
            }
          : null,
      },
      today: today.map((o) => ({ ...occurrenceDto(o), id: o.courseId, tag: courseTag(o, now) })),
      upcoming: upcoming.map((u) => ({
        dateText: dateOf(u.date),
        weekdayText: weekdayOf(u.date),
        startText: clock(u.occurrence.startAt),
        title: u.occurrence.title,
      })),
    }
  }
}