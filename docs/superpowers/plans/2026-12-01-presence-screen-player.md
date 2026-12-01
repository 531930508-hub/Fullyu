# 在场门店大屏播放（屏幕播放）实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在在场后台新增「屏幕播放」模块：LED 纯媒体轮播；LCD 课程看板（进行中/即将开始/刚结束/日常态）+ 媒体轮播自动切换；屏幕电脑用播放密钥链接免登录播放。

**Architecture:** 服务端新增 `modules/screen`（3 张表 + 纯函数看板计算）；前端 admin 新增管理页与独立播放页（无侧栏），播放数据接口仅用播放密钥鉴权；课程数据实时复用现有 courses 表与 `@fullyu/shared` 生命周期口径。

**Tech Stack:** NestJS + Prisma(MySQL) / Vue 3 + TS + Ant Design Vue + Vite / 阿里云 OSS 直传 / Jest。

**设计文档:** `docs/superpowers/specs/2026-12-01-presence-screen-player-design.md`

**约定:** 所有命令在 `presence/` 目录执行（除非另注）。每个 Task 结束都提交一次。不要动工作区里与本任务无关的未提交改动。

---

## 文件结构总览

**服务端（新建）**
- `apps/server/src/modules/screen/screen-board.util.ts` — 场次展开与看板状态机（纯函数）
- `apps/server/src/common/storage/screen-media.util.ts` — 屏幕素材类型/体积白名单（纯函数）
- `apps/server/src/modules/screen/screen.service.ts` — 屏幕/素材/列表/播放数据
- `apps/server/src/modules/screen/screen.controller.ts` — 管理接口（JWT + 权限码）
- `apps/server/src/modules/screen/screen-play.controller.ts` — 播放接口（仅播放密钥 k）
- `apps/server/src/modules/screen/screen.module.ts`
- `apps/server/test/screen-board.spec.ts`、`apps/server/test/screen-media.spec.ts`

**服务端（修改）**
- `packages/shared/src/permissions.ts` — 新增 `screen:content:view/manage`
- `apps/server/prisma/schema.prisma` — Screen / ScreenMedia / ScreenPlaylistItem
- `apps/server/prisma/additive-screen-player.sql` — 建表 + 权限点 + 初始两块屏
- `apps/server/prisma/seed.ts` — 本地/新环境种子补两块屏
- `apps/server/src/common/storage/storage.service.ts` — `deleteObject`
- `apps/server/src/common/storage/upload.controller.ts` — screen 目录白名单/体积
- `apps/server/src/app.module.ts` — 注册 ScreenModule

**前端（新建）**
- `apps/admin/src/api/screen.ts`
- `apps/admin/src/views/screen/index.vue` — 管理页（屏幕设置/播放列表/素材库）
- `apps/admin/src/views/screen/components/MediaLibrary.vue`
- `apps/admin/src/views/screen/components/PlaylistEditor.vue`
- `apps/admin/src/views/screen/player/index.vue` — 播放页（状态机/轮播）
- `apps/admin/src/views/screen/player/MediaStage.vue`
- `apps/admin/src/views/screen/player/CourseBoard.vue`

**前端（修改）**
- `apps/admin/src/api/upload.ts` — 直传签名 + OSS 直传
- `apps/admin/src/config/menu.ts` — 系统管理下新增菜单
- `apps/admin/src/layouts/MainLayout.vue` — 图标表加 DesktopOutlined
- `apps/admin/src/router/index.ts` — 管理路由 + 播放路由 + 守卫放行 k

---

### Task 0: 建工作分支

- [ ] **Step 1: 从最新 main 建分支**

```bash
cd /Users/th/Desktop/fullyu-platform
git fetch origin main
git switch main && git pull --ff-only
git switch -c feat/screen-player-20261201
```

预期：当前分支 `feat/screen-player-20261201`。工作区若有他人未提交改动，保持原样不碰。

---

### Task 1: 权限点 + Prisma 模型 + additive SQL + seed

**Files:**
- Modify: `presence/packages/shared/src/permissions.ts`（"// ===== 系统设置 =====" 段，banner 权限之后）
- Modify: `presence/apps/server/prisma/schema.prisma`（文件末尾追加）
- Create: `presence/apps/server/prisma/additive-screen-player.sql`
- Modify: `presence/apps/server/prisma/seed.ts`

- [ ] **Step 1: 权限点**

在 `packages/shared/src/permissions.ts` 的系统设置段（`banner:manage` 行之后）加：

```ts
  { code: 'screen:content:view', name: '屏幕播放查看', module: 'system', level: 'MENU', group: '屏幕播放' },
  { code: 'screen:content:manage', name: '屏幕播放管理', module: 'system', level: 'ACTION', group: '屏幕播放' },
```

- [ ] **Step 2: Prisma 模型**

`schema.prisma` 末尾追加：

```prisma
// ========== 门店大屏播放 ==========

model Screen {
  id               String   @id // 可读主键：SCREEN-LCD / SCREEN-LED
  name             String
  mode             String   @default("MEDIA") // MEDIA=纯媒体 | COURSE_BOARD=课程看板+媒体
  venueId          String?  @map("venue_id") // 绑定教室（场地 id），仅 COURSE_BOARD 使用
  width            Int
  height           Int
  fillMode         String   @default("contain") @map("fill_mode") // contain | cover
  imageDurationSec Int      @default(8) @map("image_duration_sec")
  muted            Boolean  @default(true)
  leadMinutes      Int      @default(60) @map("lead_minutes")
  endedShowMinutes Int      @default(10) @map("ended_show_minutes")
  boardEveryN      Int      @default(2) @map("board_every_n")
  boardStaySec     Int      @default(20) @map("board_stay_sec")
  playToken        String   @unique @map("play_token")
  sortOrder        Int      @default(0) @map("sort_order")
  isActive         Boolean  @default(true) @map("is_active")
  createdAt        DateTime @default(now()) @map("created_at")
  updatedAt        DateTime @updatedAt @map("updated_at")

  items ScreenPlaylistItem[]

  @@map("screens")
}

model ScreenMedia {
  id        String   @id @default(cuid())
  name      String
  type      String // IMAGE | VIDEO
  objectKey String   @map("object_key")
  mimeType  String?  @map("mime_type")
  sizeBytes Int?     @map("size_bytes")
  createdAt DateTime @default(now()) @map("created_at")

  items ScreenPlaylistItem[]

  @@map("screen_media")
}

model ScreenPlaylistItem {
  id        String   @id @default(cuid())
  screenId  String   @map("screen_id")
  mediaId   String   @map("media_id")
  sortOrder Int      @default(0) @map("sort_order")
  isActive  Boolean  @default(true) @map("is_active")
  createdAt DateTime @default(now()) @map("created_at")

  screen Screen      @relation(fields: [screenId], references: [id], onDelete: Cascade)
  media  ScreenMedia @relation(fields: [mediaId], references: [id], onDelete: Cascade)

  @@unique([screenId, mediaId])
  @@index([screenId, sortOrder])
  @@map("screen_playlist_items")
}
```

- [ ] **Step 3: additive SQL**

创建 `apps/server/prisma/additive-screen-player.sql`：

```sql
-- Full愈 · 在场门店大屏播放增量迁移（只新增表/权限点/两块屏，不改既有表）
-- 适用：MySQL 8
-- 执行：npx prisma db execute --file prisma/additive-screen-player.sql --schema prisma/schema.prisma
-- 注意：不要用 prisma db push / migrate；生产执行属部署动作，需当次授权。

CREATE TABLE `screens` (
  `id` VARCHAR(191) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `mode` VARCHAR(32) NOT NULL DEFAULT 'MEDIA',
  `venue_id` VARCHAR(191) NULL,
  `width` INT NOT NULL,
  `height` INT NOT NULL,
  `fill_mode` VARCHAR(16) NOT NULL DEFAULT 'contain',
  `image_duration_sec` INT NOT NULL DEFAULT 8,
  `muted` BOOLEAN NOT NULL DEFAULT true,
  `lead_minutes` INT NOT NULL DEFAULT 60,
  `ended_show_minutes` INT NOT NULL DEFAULT 10,
  `board_every_n` INT NOT NULL DEFAULT 2,
  `board_stay_sec` INT NOT NULL DEFAULT 20,
  `play_token` VARCHAR(191) NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_active` BOOLEAN NOT NULL DEFAULT true,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `screens_play_token_key` (`play_token`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `screen_media` (
  `id` VARCHAR(191) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `type` VARCHAR(16) NOT NULL,
  `object_key` VARCHAR(191) NOT NULL,
  `mime_type` VARCHAR(191) NULL,
  `size_bytes` INT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `screen_playlist_items` (
  `id` VARCHAR(191) NOT NULL,
  `screen_id` VARCHAR(191) NOT NULL,
  `media_id` VARCHAR(191) NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_active` BOOLEAN NOT NULL DEFAULT true,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `screen_playlist_items_screen_id_media_id_key` (`screen_id`, `media_id`),
  INDEX `screen_playlist_items_screen_id_sort_order_idx` (`screen_id`, `sort_order`),
  CONSTRAINT `screen_playlist_items_screen_id_fkey` FOREIGN KEY (`screen_id`) REFERENCES `screens` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `screen_playlist_items_media_id_fkey` FOREIGN KEY (`media_id`) REFERENCES `screen_media` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `permissions` (`id`, `code`, `name`, `module`, `level`, `group_name`, `sort_order`) VALUES
('perm-screen-content-view', 'screen:content:view', '屏幕播放查看', 'system', 'MENU', '屏幕播放', 990),
('perm-screen-content-manage', 'screen:content:manage', '屏幕播放管理', 'system', 'ACTION', '屏幕播放', 991)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `module` = VALUES(`module`), `level` = VALUES(`level`), `group_name` = VALUES(`group_name`);

INSERT INTO `screens` (`id`, `name`, `mode`, `width`, `height`, `fill_mode`, `lead_minutes`, `sort_order`, `play_token`, `updated_at`) VALUES
('SCREEN-LCD', 'LCD 课程屏', 'COURSE_BOARD', 2160, 3840, 'contain', 60, 1, REPLACE(UUID(), '-', ''), CURRENT_TIMESTAMP(3)),
('SCREEN-LED', 'LED 媒体屏', 'MEDIA', 3840, 1120, 'contain', 60, 2, REPLACE(UUID(), '-', ''), CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `mode` = VALUES(`mode`);
```

- [ ] **Step 4: seed.ts 补两块屏（本地/新环境）**

在 `seed.ts` 顶部 import 区加 `import * as crypto from 'crypto'`；在 `main()` 里 `await seedBiz(prisma)` 之前加一行 `await seedScreens(prisma)`；在文件底部 `seedFinanceGroup` 定义附近加：

```ts
/** 门店大屏：固定两块屏，仅首次创建；不覆盖后台已改的配置 */
async function seedScreens(prisma: PrismaClient) {
  const rows = [
    { id: 'SCREEN-LCD', name: 'LCD 课程屏', mode: 'COURSE_BOARD', width: 2160, height: 3840, sortOrder: 1 },
    { id: 'SCREEN-LED', name: 'LED 媒体屏', mode: 'MEDIA', width: 3840, height: 1120, sortOrder: 2 },
  ]
  for (const row of rows) {
    await prisma.screen.upsert({
      where: { id: row.id },
      update: {},
      create: { ...row, playToken: crypto.randomBytes(16).toString('hex') },
    })
  }
  console.log('✅ 门店大屏: SCREEN-LCD / SCREEN-LED')
}
```

（`seedScreens` 若与已有函数重名，改名 `seedScreenRows` 并同步调用处。）

- [ ] **Step 5: 验证**

```bash
pnpm --filter @fullyu/server exec prisma validate
pnpm --filter @fullyu/server db:generate
pnpm --filter @fullyu/server exec jest test/permission.spec.ts
```

预期：validate 成功；generate 生成 Screen* 类型；permission 套件全部通过（该文件含权限目录自检，新旧权限点都会过）。

- [ ] **Step 6: 提交**

```bash
git add packages/shared/src/permissions.ts apps/server/prisma/schema.prisma apps/server/prisma/additive-screen-player.sql apps/server/prisma/seed.ts
git commit -m "feat(presence): 屏幕播放数据表、权限点与初始屏幕种子"
```

---

### Task 2: 看板纯函数（TDD）

**Files:**
- Create: `presence/apps/server/test/screen-board.spec.ts`
- Create: `presence/apps/server/src/modules/screen/screen-board.util.ts`

- [ ] **Step 1: 先写失败测试**

`apps/server/test/screen-board.spec.ts`：

```ts
/**
 * 门店大屏 · 场次展开与看板状态机单测（纯函数，不连库）
 * 固定日期：2026-12-01 是周二（isoWeekday=2）
 */
import {
  courseTag,
  computeBoardState,
  isoWeekday,
  occurrenceOnDate,
  occurrencesOnDate,
  upcomingOccurrences,
  type ScreenCourseRow,
} from '../src/modules/screen/screen-board.util'

function row(over: Partial<ScreenCourseRow> = {}): ScreenCourseRow {
  return {
    id: 'C1',
    title: '正念呼吸课',
    coverImage: null,
    scheduleType: 'ONE_TIME',
    weekdays: [],
    startDate: new Date(2026, 11, 1),
    endDate: new Date(2026, 11, 1),
    startTime: '14:00',
    endTime: '15:00',
    duration: 60,
    currentEnrolled: 5,
    maxCapacity: 12,
    enrollStartAt: null,
    enrollEndAt: null,
    venueName: '全场区',
    trainerName: '小满',
    ...over,
  }
}

const at = (h: number, m = 0) => new Date(2026, 11, 1, h, m)

describe('isoWeekday', () => {
  it('周日返回 7', () => {
    expect(isoWeekday(new Date(2026, 11, 6))).toBe(7)
  })
  it('周二返回 2', () => {
    expect(isoWeekday(new Date(2026, 11, 1))).toBe(2)
  })
})

describe('occurrenceOnDate', () => {
  it('单次课当天展开，时间正确', () => {
    const occ = occurrenceOnDate(row(), at(9))
    expect(occ).not.toBeNull()
    expect(occ!.startAt.getHours()).toBe(14)
    expect(occ!.endAt.getHours()).toBe(15)
  })
  it('单次课不在当天不展开', () => {
    expect(occurrenceOnDate(row(), new Date(2026, 11, 2))).toBeNull()
  })
  it('每周循环课命中星期', () => {
    const weekly = row({ scheduleType: 'WEEKLY', weekdays: [2], startDate: new Date(2026, 10, 24), endDate: new Date(2026, 11, 31) })
    expect(occurrenceOnDate(weekly, at(9))).not.toBeNull()
  })
  it('每周循环课不命中星期不展开', () => {
    const weekly = row({ scheduleType: 'WEEKLY', weekdays: [3], startDate: new Date(2026, 10, 24), endDate: new Date(2026, 11, 31) })
    expect(occurrenceOnDate(weekly, at(9))).toBeNull()
  })
  it('预约制课程不上看板', () => {
    expect(occurrenceOnDate(row({ scheduleType: 'APPOINTMENT' }), at(9))).toBeNull()
  })
  it('缺 endTime 时用 duration 兜底', () => {
    const occ = occurrenceOnDate(row({ endTime: null, duration: 90 }), at(9))
    expect(occ!.endAt.getTime() - occ!.startAt.getTime()).toBe(90 * 60_000)
  })
})

describe('occurrencesOnDate', () => {
  it('按开始时间排序', () => {
    const late = row({ id: 'B', startTime: '16:00', endTime: '17:00' })
    const early = row({ id: 'A', startTime: '10:00', endTime: '11:00' })
    const list = occurrencesOnDate([late, early], at(9))
    expect(list.map((o) => o.courseId)).toEqual(['A', 'B'])
  })
})

describe('upcomingOccurrences', () => {
  it('从明天起展开 weekly 并截断到 max', () => {
    const weekly = row({ scheduleType: 'WEEKLY', weekdays: [3, 4, 5], startDate: new Date(2026, 10, 24), endDate: new Date(2026, 11, 31) })
    const list = upcomingOccurrences([weekly], at(9), 7, 2)
    expect(list).toHaveLength(2)
    expect(list[0].occurrence.startAt.getTime()).toBeLessThan(list[1].occurrence.startAt.getTime())
    expect(list[0].occurrence.startAt.getDate()).toBe(2) // 12-02 周三
  })
})

describe('computeBoardState', () => {
  const course14 = occurrenceOnDate(row(), at(9))!

  it('进行中优先', () => {
    const state = computeBoardState([course14], at(14, 30), 60, 10)
    expect(state.state).toBe('ONGOING')
    expect(state.ongoing).toHaveLength(1)
  })
  it('提前阈值内是即将开始', () => {
    const state = computeBoardState([course14], at(13, 30), 60, 10)
    expect(state.state).toBe('STARTING_SOON')
    expect(state.next!.startAt.getHours()).toBe(14)
  })
  it('阈值外是日常态', () => {
    const state = computeBoardState([course14], at(12, 0), 60, 10)
    expect(state.state).toBe('IDLE')
  })
  it('结束后窗口内是刚结束', () => {
    const state = computeBoardState([course14], at(15, 5), 60, 10)
    expect(state.state).toBe('JUST_ENDED')
    expect(state.justEnded!.title).toBe('正念呼吸课')
  })
  it('结束窗口外回到日常态', () => {
    const state = computeBoardState([course14], at(15, 30), 60, 10)
    expect(state.state).toBe('IDLE')
  })
  it('刚结束且下一节进入阈值时，即将开始优先', () => {
    const next = occurrenceOnDate(row({ id: 'C2', startTime: '16:00', endTime: '17:00' }), at(9))!
    const state = computeBoardState([course14, next], at(15, 10), 60, 10)
    expect(state.state).toBe('STARTING_SOON')
  })
})

describe('courseTag', () => {
  const occ = occurrenceOnDate(row(), at(9))!
  it('报名中', () => expect(courseTag(occ, at(9))).toBe('报名中'))
  it('已满', () => expect(courseTag({ ...occ, enrolled: 12 }, at(9))).toBe('已满'))
  it('进行中', () => expect(courseTag(occ, at(14, 10))).toBe('进行中'))
  it('已结束', () => expect(courseTag(occ, at(16))).toBe('已结束'))
  it('过报名截止未开始', () => expect(courseTag({ ...occ, enrollDeadline: at(8) }, at(9))).toBe('报名截止'))
})
```

- [ ] **Step 2: 跑测试确认失败**

```bash
pnpm --filter @fullyu/server exec jest test/screen-board.spec.ts
```

预期：FAIL，报找不到 `../src/modules/screen/screen-board.util`。

- [ ] **Step 3: 实现纯函数**

`apps/server/src/modules/screen/screen-board.util.ts`：

```ts
/**
 * 门店大屏 · 课程场次与看板状态（纯函数，便于单测）
 *
 * 口径：
 * - 场次 = 某一天 + 课程 startTime/endTime；单次课按日期区间、每周循环课按星期展开
 * - 只算 PUBLISHED 且 ONE_TIME/WEEKLY（预约制不上看板，查询层已过滤）
 * - 状态优先级：ONGOING > STARTING_SOON > JUST_ENDED > IDLE
 */
export interface ScreenCourseRow {
  id: string
  title: string
  coverImage: string | null
  scheduleType: string
  weekdays: unknown
  startDate: Date
  endDate: Date | null
  startTime: string | null
  endTime: string | null
  duration: number | null
  currentEnrolled: number
  maxCapacity: number
  enrollStartAt: Date | null
  enrollEndAt: Date | null
  venueId?: string | null
  venueName?: string | null
  trainerName?: string | null
}

export interface BoardOccurrence {
  courseId: string
  title: string
  coverImage: string | null
  startAt: Date
  endAt: Date
  venueName: string | null
  trainerName: string | null
  enrolled: number
  capacity: number
  enrollDeadline: Date
}

export type BoardStateName = 'ONGOING' | 'STARTING_SOON' | 'JUST_ENDED' | 'IDLE'

export interface BoardStateResult {
  state: BoardStateName
  ongoing: BoardOccurrence[]
  next: BoardOccurrence | null
  justEnded: BoardOccurrence | null
}

export interface UpcomingEntry {
  occurrence: BoardOccurrence
  date: Date
}

export function isoWeekday(date: Date): number {
  const day = date.getDay()
  return day === 0 ? 7 : day
}

export function startOfDay(date: Date): Date {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

function parseClock(value: string | null | undefined): { h: number; m: number } | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value ?? '').trim())
  if (!match) return null
  const h = Number(match[1])
  const m = Number(match[2])
  if (!Number.isFinite(h) || !Number.isFinite(m) || h > 23 || m > 59) return null
  return { h, m }
}

function weekdayList(value: unknown): number[] {
  return Array.isArray(value) ? value.map((d) => Number(d)).filter((n) => n >= 1 && n <= 7) : []
}

/** 课程级报名截止：显式 enrollEndAt 优先，否则到首场开始为止（与 shared 口径一致） */
export function enrollDeadlineOf(course: ScreenCourseRow): Date {
  if (course.enrollEndAt) return new Date(course.enrollEndAt)
  const date = new Date(course.startDate)
  const c = parseClock(course.startTime)
  date.setHours(c?.h ?? 0, c?.m ?? 0, 0, 0)
  return date
}

/** 某课程在指定日期是否有场次；有则返回该场次 */
export function occurrenceOnDate(course: ScreenCourseRow, date: Date): BoardOccurrence | null {
  const type = String(course.scheduleType || '').toUpperCase()
  if (type !== 'ONE_TIME' && type !== 'WEEKLY') return null
  const day = startOfDay(date)
  const first = startOfDay(course.startDate)
  const last = startOfDay(course.endDate ?? course.startDate)
  if (day.getTime() < first.getTime() || day.getTime() > last.getTime()) return null
  if (type === 'WEEKLY' && !weekdayList(course.weekdays).includes(isoWeekday(day))) return null

  const startClock = parseClock(course.startTime)
  const startAt = new Date(day)
  startAt.setHours(startClock?.h ?? 0, startClock?.m ?? 0, 0, 0)

  const endClock = parseClock(course.endTime)
  let endAt: Date
  if (endClock) {
    endAt = new Date(day)
    endAt.setHours(endClock.h, endClock.m, 0, 0)
  } else {
    endAt = new Date(startAt.getTime() + (course.duration ?? 60) * 60_000)
  }
  // endTime 早于等于 startTime（跨零点或录错）：按 duration 兜底
  if (endAt.getTime() <= startAt.getTime()) {
    endAt = new Date(startAt.getTime() + (course.duration ?? 60) * 60_000)
  }

  return {
    courseId: course.id,
    title: course.title,
    coverImage: course.coverImage,
    startAt,
    endAt,
    venueName: course.venueName ?? null,
    trainerName: course.trainerName ?? null,
    enrolled: course.currentEnrolled,
    capacity: course.maxCapacity,
    enrollDeadline: enrollDeadlineOf(course),
  }
}

export function occurrencesOnDate(courses: ScreenCourseRow[], date: Date): BoardOccurrence[] {
  return courses
    .map((course) => occurrenceOnDate(course, date))
    .filter((occ): occ is BoardOccurrence => Boolean(occ))
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
}

/** 明天起 N 天内的场次（含 weekly 展开），按时间升序截取 max 条 */
export function upcomingOccurrences(courses: ScreenCourseRow[], now: Date, days = 7, max = 5): UpcomingEntry[] {
  const result: UpcomingEntry[] = []
  const base = startOfDay(now)
  for (let i = 1; i <= days; i++) {
    const date = new Date(base)
    date.setDate(date.getDate() + i)
    for (const occ of occurrencesOnDate(courses, date)) result.push({ occurrence: occ, date })
  }
  return result
    .sort((a, b) => a.occurrence.startAt.getTime() - b.occurrence.startAt.getTime())
    .slice(0, max)
}

export function computeBoardState(
  todayOccurrences: BoardOccurrence[],
  now: Date,
  leadMinutes: number,
  endedShowMinutes: number,
): BoardStateResult {
  const t = now.getTime()
  const ongoing = todayOccurrences.filter((o) => o.startAt.getTime() <= t && t < o.endAt.getTime())
  const next = todayOccurrences.find((o) => o.startAt.getTime() > t) ?? null
  if (ongoing.length) return { state: 'ONGOING', ongoing, next, justEnded: null }
  if (next && next.startAt.getTime() - t <= leadMinutes * 60_000) {
    return { state: 'STARTING_SOON', ongoing: [], next, justEnded: null }
  }
  const justEnded =
    todayOccurrences
      .filter((o) => o.endAt.getTime() <= t && t < o.endAt.getTime() + endedShowMinutes * 60_000)
      .sort((a, b) => b.endAt.getTime() - a.endAt.getTime())[0] ?? null
  if (justEnded) return { state: 'JUST_ENDED', ongoing: [], next, justEnded }
  return { state: 'IDLE', ongoing: [], next, justEnded: null }
}

export type CourseTag = '进行中' | '已结束' | '已满' | '报名中' | '报名截止'

export function courseTag(occ: BoardOccurrence, now: Date): CourseTag {
  const t = now.getTime()
  if (t >= occ.startAt.getTime() && t < occ.endAt.getTime()) return '进行中'
  if (t >= occ.endAt.getTime()) return '已结束'
  if (occ.enrolled >= occ.capacity) return '已满'
  if (t < occ.enrollDeadline.getTime()) return '报名中'
  return '报名截止'
}
```

- [ ] **Step 4: 跑测试确认通过**

```bash
pnpm --filter @fullyu/server exec jest test/screen-board.spec.ts
```

预期：PASS（18 条左右全绿）。

- [ ] **Step 5: 提交**

```bash
git add apps/server/test/screen-board.spec.ts apps/server/src/modules/screen/screen-board.util.ts
git commit -m "feat(presence): 屏幕看板场次展开与状态机纯函数及单测"
```

---

### Task 3: 素材白名单 + OSS 删除 + 上传 policy 收紧（TDD）

**Files:**
- Create: `presence/apps/server/test/screen-media.spec.ts`
- Create: `presence/apps/server/src/common/storage/screen-media.util.ts`
- Modify: `presence/apps/server/src/common/storage/storage.service.ts`
- Modify: `presence/apps/server/src/common/storage/upload.controller.ts`

- [ ] **Step 1: 先写失败测试**

`apps/server/test/screen-media.spec.ts`：

```ts
import { classifyScreenUpload } from '../src/common/storage/screen-media.util'

describe('classifyScreenUpload', () => {
  it('图片扩展名返回 IMAGE 与 20MB 上限', () => {
    expect(classifyScreenUpload('a.JPG')).toEqual({ type: 'IMAGE', maxSizeMB: 20 })
    expect(classifyScreenUpload('poster.webp')).toEqual({ type: 'IMAGE', maxSizeMB: 20 })
  })
  it('视频扩展名返回 VIDEO 与 500MB 上限', () => {
    expect(classifyScreenUpload('promo.mp4')).toEqual({ type: 'VIDEO', maxSizeMB: 500 })
    expect(classifyScreenUpload('a.mov')).toEqual({ type: 'VIDEO', maxSizeMB: 500 })
  })
  it('不支持的类型返回 null', () => {
    expect(classifyScreenUpload('a.exe')).toBeNull()
    expect(classifyScreenUpload('a')).toBeNull()
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

```bash
pnpm --filter @fullyu/server exec jest test/screen-media.spec.ts
```

预期：FAIL，模块不存在。

- [ ] **Step 3: 实现白名单**

`apps/server/src/common/storage/screen-media.util.ts`：

```ts
/** 门店大屏素材白名单：图片 ≤20MB、视频 ≤500MB（客户端直传前与服务端签名双重校验） */
const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif']
const VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm']

export interface ScreenUploadRule {
  type: 'IMAGE' | 'VIDEO'
  maxSizeMB: number
}

export function classifyScreenUpload(filename: string): ScreenUploadRule | null {
  const ext = String(filename).split('.').pop()?.toLowerCase() ?? ''
  if (IMAGE_EXTENSIONS.includes(ext)) return { type: 'IMAGE', maxSizeMB: 20 }
  if (VIDEO_EXTENSIONS.includes(ext)) return { type: 'VIDEO', maxSizeMB: 500 }
  return null
}
```

- [ ] **Step 4: StorageService 增加 deleteObject**

`storage.service.ts` 在 `putBuffer` 方法后加：

```ts
  /** 删除对象；未配置 OSS 或对象不存在时静默跳过（删素材以数据库记录为准） */
  async deleteObject(key: string): Promise<void> {
    if (!this.configured) return
    try {
      await this.client.delete(key)
    } catch (e) {
      this.logger.warn(`OSS 删除失败: ${(e as Error).message}`)
    }
  }
```

- [ ] **Step 5: upload.controller.ts 收紧 screen 目录**

在文件顶部加 import：

```ts
import { classifyScreenUpload } from './screen-media.util'
```

把 `policy` 方法整体替换为：

```ts
  /** 获取前端直传签名（后台） */
  @Post('policy')
  @AdminAuth('upload:create')
  @ApiOperation({ summary: '获取 OSS 直传签名' })
  async policy(@Body() body: { dir?: string; filename: string; maxSizeMB?: number }) {
    const dir = body.dir ?? 'common'
    let maxSizeMB = body.maxSizeMB
    if (dir.replace(/^\/+/, '').startsWith('screen')) {
      const rule = classifyScreenUpload(String(body.filename || ''))
      if (!rule) {
        throw new BadRequestException('屏幕素材仅支持图片（jpg/png/webp/gif）或视频（mp4/mov/webm）')
      }
      maxSizeMB = Math.min(Number(body.maxSizeMB) || rule.maxSizeMB, rule.maxSizeMB)
    }
    return this.storage.directUploadPolicy(dir, body.filename, maxSizeMB)
  }
```

- [ ] **Step 6: 跑测试与构建**

```bash
pnpm --filter @fullyu/server exec jest test/screen-media.spec.ts
pnpm --filter @fullyu/server build
```

预期：测试 PASS；build 成功。

- [ ] **Step 7: 提交**

```bash
git add apps/server/test/screen-media.spec.ts apps/server/src/common/storage/screen-media.util.ts apps/server/src/common/storage/storage.service.ts apps/server/src/common/storage/upload.controller.ts
git commit -m "feat(presence): 屏幕素材类型白名单、OSS 对象删除与上传签名收紧"
```

---

### Task 4: 服务端 screen 模块（管理接口 + 播放接口）

**Files:**
- Create: `presence/apps/server/src/modules/screen/screen.service.ts`
- Create: `presence/apps/server/src/modules/screen/screen.controller.ts`
- Create: `presence/apps/server/src/modules/screen/screen-play.controller.ts`
- Create: `presence/apps/server/src/modules/screen/screen.module.ts`
- Modify: `presence/apps/server/src/app.module.ts`

- [ ] **Step 1: service**

`apps/server/src/modules/screen/screen.service.ts`：

```ts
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
```

- [ ] **Step 2: 管理控制器**

`apps/server/src/modules/screen/screen.controller.ts`：

```ts
import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { ScreenService } from './screen.service'

@ApiTags('门店大屏·管理')
@Controller('screen')
export class ScreenController {
  constructor(private readonly screenService: ScreenService) {}

  @Get('screens')
  @AdminAuth('screen:content:view')
  @ApiOperation({ summary: '屏幕列表（含播放密钥）' })
  listScreens() {
    return this.screenService.listScreens()
  }

  @Put('screens/:id')
  @AdminAuth('screen:content:manage')
  @ApiOperation({ summary: '更新屏幕设置' })
  updateScreen(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.screenService.updateScreen(id, body)
  }

  @Post('screens/:id/rotate-token')
  @AdminAuth('screen:content:manage')
  @ApiOperation({ summary: '重置播放密钥' })
  rotateToken(@Param('id') id: string) {
    return this.screenService.rotateToken(id)
  }

  @Get('media')
  @AdminAuth('screen:content:view')
  @ApiOperation({ summary: '素材列表' })
  listMedia() {
    return this.screenService.listMedia()
  }

  @Post('media')
  @AdminAuth('screen:content:manage')
  @ApiOperation({ summary: '登记直传完成的素材' })
  createMedia(@Body() body: { key?: string; name?: string; type?: string; mimeType?: string; sizeBytes?: number }) {
    return this.screenService.createMedia(body)
  }

  @Delete('media/:id')
  @AdminAuth('screen:content:manage')
  @ApiOperation({ summary: '删除素材' })
  removeMedia(@Param('id') id: string) {
    return this.screenService.removeMedia(id)
  }

  @Get('screens/:id/items')
  @AdminAuth('screen:content:view')
  @ApiOperation({ summary: '播放列表' })
  listItems(@Param('id') id: string) {
    return this.screenService.listItems(id)
  }

  @Put('screens/:id/items')
  @AdminAuth('screen:content:manage')
  @ApiOperation({ summary: '整表保存播放列表' })
  saveItems(@Param('id') id: string, @Body('items') items: { mediaId: string; isActive?: boolean }[]) {
    return this.screenService.saveItems(id, items)
  }
}
```

- [ ] **Step 3: 播放控制器**

`apps/server/src/modules/screen/screen-play.controller.ts`：

```ts
import { Controller, Get, Param, Query } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { ScreenService } from './screen.service'

/** 播放端接口：仅凭播放密钥（?k=）访问，不依赖后台登录态 */
@ApiTags('门店大屏·播放')
@Controller('screen')
export class ScreenPlayController {
  constructor(private readonly screenService: ScreenService) {}

  @Get('screens/:id/playlist')
  @ApiOperation({ summary: '播放媒体列表（播放密钥）' })
  playlist(@Param('id') id: string, @Query('k') k: string) {
    return this.screenService.getPlaylist(id, String(k || ''))
  }

  @Get('screens/:id/board')
  @ApiOperation({ summary: '课程看板数据（播放密钥）' })
  board(@Param('id') id: string, @Query('k') k: string) {
    return this.screenService.getBoard(id, String(k || ''))
  }
}
```

- [ ] **Step 4: module + 注册**

`apps/server/src/modules/screen/screen.module.ts`：

```ts
import { Module } from '@nestjs/common'
import { ScreenController } from './screen.controller'
import { ScreenPlayController } from './screen-play.controller'
import { ScreenService } from './screen.service'

@Module({
  controllers: [ScreenController, ScreenPlayController],
  providers: [ScreenService],
})
export class ScreenModule {}
```

`app.module.ts`：`import { ScreenModule } from './modules/screen/screen.module'`，并在 `imports` 里 `BannerModule,` 之后加 `ScreenModule,`。

`StorageModule` 是 `@Global()` 且已导出 `StorageService`（`apps/server/src/common/storage/storage.module.ts`），`ScreenService` 直接注入即可，`screen.module.ts` 不需要 imports。

- [ ] **Step 5: 构建验证**

```bash
pnpm --filter @fullyu/server build
pnpm --filter @fullyu/server exec jest test/screen-board.spec.ts test/screen-media.spec.ts test/permission.spec.ts
```

预期：build 成功；三个套件全绿。

- [ ] **Step 6: 手工冒烟（本地，指向测试库）**

前提：本地 `.env.local` 的 `DATABASE_URL` 指向测试库（库名含 `_test`），已执行：
`pnpm --filter @fullyu/server exec prisma db execute --file prisma/additive-screen-player.sql --schema prisma/schema.prisma`

```bash
DISABLE_SCHEDULER=true pnpm --filter @fullyu/server dev
```

用后台账号登录（浏览器 `http://localhost:5173/#/login`），DevTools 里取 `localStorage.admin_token`，然后：

```bash
TOKEN=<admin_token>
curl -s http://localhost:3000/api/v1/screen/screens -H "Authorization: Bearer $TOKEN" | head -c 400
```

预期：返回 SCREEN-LCD / SCREEN-LED 两条，含 playToken。再取 LCD 的 token：

```bash
curl -s "http://localhost:3000/api/v1/screen/screens/SCREEN-LCD/board?k=<playToken>" | head -c 600
curl -s "http://localhost:3000/api/v1/screen/screens/SCREEN-LCD/board?k=bad" 
```

预期：第一条返回 `state`（课程库为空时是 IDLE，`today: []`）；第二条返回 code 4030「播放链接已失效」。

- [ ] **Step 7: 提交**

```bash
git add apps/server/src/modules/screen apps/server/src/app.module.ts
git commit -m "feat(presence): 屏幕模块管理接口、播放接口与课程看板服务"
```

---

### Task 5: 前端 API 与 OSS 直传封装

**Files:**
- Create: `presence/apps/admin/src/api/screen.ts`
- Modify: `presence/apps/admin/src/api/upload.ts`

- [ ] **Step 1: api/screen.ts**

```ts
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
```

- [ ] **Step 2: upload.ts 增加直传**

在 `apps/admin/src/api/upload.ts` 现有 `uploadFile` 之外追加：

```ts
export interface UploadPolicy {
  host: string
  key: string
  policy: string
  signature: string
  OSSAccessKeyId: string
  expire: number
}

/** 获取 OSS 直传签名（screen 目录由服务端校验扩展名与体积上限） */
export async function getUploadPolicy(dir: string, filename: string, maxSizeMB: number): Promise<UploadPolicy> {
  return service.request({ method: 'POST', url: '/upload/policy', data: { dir, filename, maxSizeMB } })
}

/** 浏览器直传 OSS（PostObject），返回对象 key */
export function uploadToOss(policy: UploadPolicy, file: File, onProgress?: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('key', policy.key)
    form.append('OSSAccessKeyId', policy.OSSAccessKeyId)
    form.append('policy', policy.policy)
    form.append('signature', policy.signature)
    form.append('success_action_status', '200')
    form.append('file', file)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', policy.host, true)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve()
      else reject(new Error(`上传失败（${xhr.status}）`))
    }
    xhr.onerror = () => reject(new Error('上传网络错误'))
    xhr.send(form)
  })
}
```

- [ ] **Step 3: 类型检查**

```bash
pnpm --filter @fullyu/admin lint
```

预期：通过。

- [ ] **Step 4: 提交**

```bash
git add apps/admin/src/api/screen.ts apps/admin/src/api/upload.ts
git commit -m "feat(presence): 屏幕播放前端 API 与 OSS 直传封装"
```

---

### Task 6: 管理页（屏幕设置 / 播放列表 / 素材库）+ 菜单 + 路由

**Files:**
- Create: `presence/apps/admin/src/views/screen/index.vue`
- Create: `presence/apps/admin/src/views/screen/components/MediaLibrary.vue`
- Create: `presence/apps/admin/src/views/screen/components/PlaylistEditor.vue`
- Modify: `presence/apps/admin/src/config/menu.ts`
- Modify: `presence/apps/admin/src/layouts/MainLayout.vue`
- Modify: `presence/apps/admin/src/router/index.ts`

- [ ] **Step 1: 菜单**

`config/menu.ts` 的「系统管理」分组 children 里，`banner` 行之后加：

```ts
      { key: 'screen', title: '屏幕播放', path: '/screen', perm: ['screen:content:view'] },
```

- [ ] **Step 2: 图标**

`layouts/MainLayout.vue`：从 `@ant-design/icons-vue` 的 import 列表加 `DesktopOutlined`；`iconMap` 里加一行 `DesktopOutlined,`。

- [ ] **Step 3: 管理路由**

`router/index.ts` 的 `/` 布局 children，`system/banner` 路由之后加：

```ts
      {
        path: 'screen',
        name: 'ScreenManage',
        component: () => import('@/views/screen/index.vue'),
        meta: { title: '屏幕播放', icon: 'DesktopOutlined', module: 'system', perm: ['screen:content:view'] },
      },
```

- [ ] **Step 4: 素材库组件**

`views/screen/components/MediaLibrary.vue`：

```vue
<template>
  <div>
    <div class="toolbar">
      <a-button type="primary" :loading="uploading" @click="pickFile">上传图片 / 视频</a-button>
      <span v-if="uploading" class="progress">上传中 {{ progress }}%</span>
      <span class="hint">图片 JPG/PNG/WebP ≤20MB；视频 MP4 ≤500MB；建议按屏幕比例制作</span>
      <input ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm" style="display: none" @change="onFileChange" />
    </div>
    <a-spin :spinning="loading">
      <div class="grid">
        <a-card v-for="item in medias" :key="item.id" size="small" class="cell">
          <template #title>
            <span class="name" :title="item.name">{{ item.name }}</span>
          </template>
          <div class="preview">
            <img v-if="item.type === 'IMAGE'" :src="item.url" />
            <video v-else :src="item.url" preload="metadata" muted playsinline />
          </div>
          <div class="foot">
            <a-tag :color="item.type === 'IMAGE' ? 'blue' : 'purple'">{{ item.type === 'IMAGE' ? '图片' : '视频' }}</a-tag>
            <span class="size">{{ sizeText(item.sizeBytes) }}</span>
            <a-popconfirm title="删除素材会同时从各屏播放列表移除，确定？" @confirm="remove(item)">
              <a style="color: #c0392b">删除</a>
            </a-popconfirm>
          </div>
        </a-card>
      </div>
      <a-empty v-if="!loading && !medias.length" description="还没有素材，先上传一张图片试试" />
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { createScreenMedia, deleteScreenMedia, listScreenMedia, type ScreenMediaItem } from '@/api/screen'
import { getUploadPolicy, uploadToOss } from '@/api/upload'

const emit = defineEmits<{ (e: 'change'): void }>()
const medias = ref<ScreenMediaItem[]>([])
const loading = ref(false)
const uploading = ref(false)
const progress = ref(0)
const fileInput = ref<HTMLInputElement | null>(null)

function sizeText(bytes: number | null) {
  if (!bytes) return '-'
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)}MB` : `${Math.round(bytes / 1024)}KB`
}

async function load() {
  loading.value = true
  try {
    medias.value = await listScreenMedia()
  } finally {
    loading.value = false
  }
}

function pickFile() {
  fileInput.value?.click()
}

function classify(name: string): { type: 'IMAGE' | 'VIDEO'; maxSizeMB: number } | null {
  const ext = name.split('.').pop()?.toLowerCase() || ''
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return { type: 'IMAGE', maxSizeMB: 20 }
  if (['mp4', 'mov', 'webm'].includes(ext)) return { type: 'VIDEO', maxSizeMB: 500 }
  return null
}

async function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const rule = classify(file.name)
  if (!rule) { message.error('仅支持 JPG/PNG/WebP/GIF 图片或 MP4/MOV/WebM 视频'); return }
  if (file.size > rule.maxSizeMB * 1024 * 1024) { message.error(`文件超过 ${rule.maxSizeMB}MB 上限`); return }
  uploading.value = true
  progress.value = 0
  try {
    const policy = await getUploadPolicy('screen', file.name, rule.maxSizeMB)
    await uploadToOss(policy, file, (p) => { progress.value = p })
    await createScreenMedia({ key: policy.key, name: file.name, type: rule.type, mimeType: file.type, sizeBytes: file.size })
    message.success('上传成功')
    await load()
    emit('change')
  } catch (err: any) {
    message.error(err?.message || '上传失败')
  } finally {
    uploading.value = false
  }
}

async function remove(item: ScreenMediaItem) {
  try {
    await deleteScreenMedia(item.id)
    message.success('已删除')
    await load()
    emit('change')
  } catch { /* 全局拦截器已提示 */ }
}

onMounted(load)
defineExpose({ load })
</script>

<style scoped>
.toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
.progress { color: #6b463c; }
.hint { color: #999; font-size: 12px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; }
.preview { height: 140px; background: #111; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.preview img, .preview video { max-width: 100%; max-height: 140px; }
.name { display: inline-block; max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.foot { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
.size { color: #999; font-size: 12px; flex: 1; }
</style>
```

- [ ] **Step 5: 播放列表编辑器**

`views/screen/components/PlaylistEditor.vue`：

```vue
<template>
  <div>
    <div class="toolbar">
      <a-select v-model:value="screenId" style="width: 220px" @change="load">
        <a-select-option v-for="s in screens" :key="s.id" :value="s.id">{{ s.name }}</a-select-option>
      </a-select>
      <a-button type="primary" :disabled="!dirty" :loading="saving" @click="save">保存列表</a-button>
      <span class="hint">按顺序播放；停用的项播放端会跳过</span>
    </div>

    <a-spin :spinning="loading">
      <a-empty v-if="!items.length" description="列表为空，点下方「添加素材」" />
      <div v-for="(row, index) in items" :key="row.mediaId" class="row">
        <span class="order">{{ index + 1 }}</span>
        <div class="thumb">
          <img v-if="row.media.type === 'IMAGE'" :src="row.media.url" />
          <video v-else :src="row.media.url" preload="metadata" muted playsinline />
        </div>
        <div class="info">
          <div class="title">{{ row.media.name }}</div>
          <a-tag :color="row.media.type === 'IMAGE' ? 'blue' : 'purple'">{{ row.media.type === 'IMAGE' ? '图片' : '视频' }}</a-tag>
        </div>
        <a-switch :checked="row.isActive" checked-children="启用" un-checked-children="停用" @change="(v: boolean) => { row.isActive = v; dirty = true }" />
        <a-space>
          <a-button size="small" :disabled="index === 0" @click="move(index, -1)">上移</a-button>
          <a-button size="small" :disabled="index === items.length - 1" @click="move(index, 1)">下移</a-button>
          <a-button size="small" danger @click="remove(index)">移除</a-button>
        </a-space>
      </div>
    </a-spin>

    <a-button style="margin-top: 16px" @click="showAdd = true">+ 添加素材</a-button>

    <a-modal v-model:open="showAdd" title="添加素材" :footer="null" width="640">
      <a-empty v-if="!available.length" description="素材库没有可添加的素材，先去「素材库」上传" />
      <div class="add-grid">
        <a-card v-for="m in available" :key="m.id" size="small" hoverable class="add-cell" @click="add(m)">
          <div class="thumb">
            <img v-if="m.type === 'IMAGE'" :src="m.url" />
            <video v-else :src="m.url" preload="metadata" muted playsinline />
          </div>
          <div class="title">{{ m.name }}</div>
        </a-card>
      </div>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import {
  listScreens,
  listScreenItems,
  listScreenMedia,
  saveScreenItems,
  type ScreenInfo,
  type ScreenItemRow,
  type ScreenMediaItem,
} from '@/api/screen'

const props = defineProps<{ screens: ScreenInfo[] }>()
const screenId = ref(props.screens[0]?.id || '')
const items = ref<{ mediaId: string; isActive: boolean; media: { id: string; name: string; type: 'IMAGE' | 'VIDEO'; url: string } }[]>([])
const mediaLibrary = ref<ScreenMediaItem[]>([])
const loading = ref(false)
const saving = ref(false)
const dirty = ref(false)
const showAdd = ref(false)

const available = computed(() => {
  const used = new Set(items.value.map((i) => i.mediaId))
  return mediaLibrary.value.filter((m) => !used.has(m.id))
})

async function load() {
  if (!screenId.value) return
  loading.value = true
  try {
    const [rows, medias] = await Promise.all([listScreenItems(screenId.value), listScreenMedia()])
    items.value = rows.map((r: ScreenItemRow) => ({
      mediaId: r.mediaId,
      isActive: r.isActive,
      media: { id: r.media.id, name: r.media.name, type: r.media.type, url: r.media.url },
    }))
    mediaLibrary.value = medias
    dirty.value = false
  } finally {
    loading.value = false
  }
}

function add(m: ScreenMediaItem) {
  items.value.push({ mediaId: m.id, isActive: true, media: { id: m.id, name: m.name, type: m.type, url: m.url } })
  dirty.value = true
}

function move(index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= items.value.length) return
  const list = [...items.value]
  ;[list[index], list[target]] = [list[target], list[index]]
  items.value = list
  dirty.value = true
}

function remove(index: number) {
  items.value.splice(index, 1)
  dirty.value = true
}

async function save() {
  saving.value = true
  try {
    await saveScreenItems(screenId.value, items.value.map((i) => ({ mediaId: i.mediaId, isActive: i.isActive })))
    await load()
    message.success('已保存，播放端下一轮生效')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  if (!props.screens.length) return
  await load()
})
defineExpose({ load })
</script>

<style scoped>
.toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
.hint { color: #999; font-size: 12px; }
.row { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid #f0f0f0; }
.order { width: 24px; color: #999; text-align: right; }
.thumb { width: 96px; height: 56px; background: #111; display: flex; align-items: center; justify-content: center; overflow: hidden; flex: none; }
.thumb img, .thumb video { max-width: 100%; max-height: 100%; }
.info { flex: 1; display: flex; align-items: center; gap: 8px; }
.title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 320px; }
.add-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }
.add-cell { cursor: pointer; }
</style>
```

- [ ] **Step 6: 管理页容器**

`views/screen/index.vue`：

```vue
<template>
  <div class="page-container">
    <div class="page-header">
      <h2 class="page-title">屏幕播放</h2>
    </div>

    <a-tabs v-model:activeKey="tab">
      <a-tab-pane key="settings" tab="屏幕设置">
        <a-spin :spinning="loading">
          <a-row :gutter="24">
            <a-col v-for="s in screens" :key="s.id" :span="12">
              <a-card :title="s.name" size="small">
                <a-form layout="vertical">
                  <a-row :gutter="12">
                    <a-col :span="12">
                      <a-form-item label="填充方式">
                        <a-select v-model:value="s.fillMode">
                          <a-select-option value="contain">完整显示（留黑边）</a-select-option>
                          <a-select-option value="cover">铺满裁切</a-select-option>
                        </a-select>
                      </a-form-item>
                    </a-col>
                    <a-col :span="12">
                      <a-form-item label="图片停留（秒）">
                        <a-input-number v-model:value="s.imageDurationSec" :min="3" :max="60" style="width: 100%" />
                      </a-form-item>
                    </a-col>
                  </a-row>
                  <a-form-item label="视频声音">
                    <a-switch v-model:checked="s.muted" checked-children="静音" un-checked-children="有声" />
                  </a-form-item>
                  <template v-if="s.mode === 'COURSE_BOARD'">
                    <a-form-item label="所属教室（场地）" extra="未绑定教室时，场景态（即将开始/进行中/刚结束）会显示所有场地的课程">
                      <a-select v-model:value="s.venueId" allow-clear placeholder="未绑定" style="width: 100%">
                        <a-select-option v-for="v in venues" :key="v.id" :value="v.id">{{ v.name }}</a-select-option>
                      </a-select>
                    </a-form-item>
                    <a-divider orientation="left" style="margin: 8px 0">课程看板</a-divider>
                    <a-row :gutter="12">
                      <a-col :span="12">
                        <a-form-item label="提前提醒（分钟）">
                          <a-select v-model:value="s.leadMinutes">
                            <a-select-option :value="15">15</a-select-option>
                            <a-select-option :value="30">30</a-select-option>
                            <a-select-option :value="60">60</a-select-option>
                          </a-select>
                        </a-form-item>
                      </a-col>
                      <a-col :span="12">
                        <a-form-item label="课后已结束展示（分钟）">
                          <a-input-number v-model:value="s.endedShowMinutes" :min="1" :max="60" style="width: 100%" />
                        </a-form-item>
                      </a-col>
                      <a-col :span="12">
                        <a-form-item label="每播 N 个素材插播课表">
                          <a-input-number v-model:value="s.boardEveryN" :min="1" :max="10" style="width: 100%" />
                        </a-form-item>
                      </a-col>
                      <a-col :span="12">
                        <a-form-item label="课表停留（秒）">
                          <a-input-number v-model:value="s.boardStaySec" :min="5" :max="120" style="width: 100%" />
                        </a-form-item>
                      </a-col>
                    </a-row>
                  </template>
                  <a-space wrap>
                    <a-button type="primary" @click="saveScreen(s)">保存设置</a-button>
                    <a-button @click="copyLink(s)">复制播放链接</a-button>
                    <a-button @click="preview(s)">预览播放</a-button>
                    <a-popconfirm title="重置后旧链接立即失效，确定？" @confirm="rotate(s)">
                      <a-button danger>重置播放密钥</a-button>
                    </a-popconfirm>
                  </a-space>
                  <div class="meta-line">分辨率 {{ s.width }}×{{ s.height }} · {{ s.mode === 'COURSE_BOARD' ? '课程看板 + 媒体' : '纯媒体轮播' }}</div>
                </a-form>
              </a-card>
            </a-col>
          </a-row>
        </a-spin>
      </a-tab-pane>
      <a-tab-pane key="playlist" tab="播放列表">
        <PlaylistEditor :screens="screens" />
      </a-tab-pane>
      <a-tab-pane key="media" tab="素材库">
        <MediaLibrary />
      </a-tab-pane>
    </a-tabs>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { listScreens, rotateScreenToken, updateScreen, type ScreenInfo } from '@/api/screen'
import { listVenues } from '@/api/venue'
import MediaLibrary from './components/MediaLibrary.vue'
import PlaylistEditor from './components/PlaylistEditor.vue'

const tab = ref('settings')
const screens = ref<ScreenInfo[]>([])
const venues = ref<{ id: string; name: string }[]>([])
const loading = ref(false)

function playLink(s: ScreenInfo) {
  return `${window.location.origin}${window.location.pathname}#/screen/${s.id}?k=${s.playToken}`
}

async function load() {
  loading.value = true
  try {
    const [rows, venueRows] = await Promise.all([listScreens(), listVenues()])
    screens.value = rows
    venues.value = (venueRows || []).map((v: any) => ({ id: v.id, name: v.name }))
  } finally {
    loading.value = false
  }
}

async function saveScreen(s: ScreenInfo) {
  try {
    const updated = await updateScreen(s.id, {
      name: s.name,
      venueId: s.venueId ?? null,
      fillMode: s.fillMode,
      imageDurationSec: s.imageDurationSec,
      muted: s.muted,
      leadMinutes: s.leadMinutes,
      endedShowMinutes: s.endedShowMinutes,
      boardEveryN: s.boardEveryN,
      boardStaySec: s.boardStaySec,
    })
    Object.assign(s, updated)
    message.success('已保存')
  } catch { /* 拦截器已提示 */ }
}

async function copyLink(s: ScreenInfo) {
  try {
    await navigator.clipboard.writeText(playLink(s))
    message.success('播放链接已复制')
  } catch {
    message.info(playLink(s))
  }
}

function preview(s: ScreenInfo) {
  window.open(playLink(s), '_blank')
}

async function rotate(s: ScreenInfo) {
  try {
    const res = await rotateScreenToken(s.id)
    s.playToken = res.playToken
    message.success('已重置，请重新复制播放链接')
  } catch { /* 拦截器已提示 */ }
}

onMounted(load)
</script>

<style scoped>
.meta-line { color: #999; font-size: 12px; margin-top: 12px; }
</style>
```

- [ ] **Step 7: 类型检查 + 手工验证**

```bash
pnpm --filter @fullyu/admin lint
DISABLE_SCHEDULER=true pnpm dev:server   # 终端 1
pnpm dev:admin                            # 终端 2
```

浏览器打开 `http://localhost:5173/#/screen`（用有 screen:content:view 的账号）：三个 Tab 可切换；屏幕设置能保存；播放列表能加素材/排序/启停/保存；素材库上传（OSS 凭据所在环境才行，测试环境无 OSS 时会提示失败，属预期）。

- [ ] **Step 8: 提交**

```bash
git add apps/admin/src/views/screen apps/admin/src/config/menu.ts apps/admin/src/layouts/MainLayout.vue apps/admin/src/router/index.ts
git commit -m "feat(presence): 屏幕播放管理页、素材库与播放列表编辑"
```

---

### Task 7: 播放页（LED 媒体 + LCD 四场景）+ 播放路由

**Files:**
- Create: `presence/apps/admin/src/views/screen/player/index.vue`
- Create: `presence/apps/admin/src/views/screen/player/MediaStage.vue`
- Create: `presence/apps/admin/src/views/screen/player/CourseBoard.vue`
- Modify: `presence/apps/admin/src/router/index.ts`

- [ ] **Step 1: 路由与守卫**

`router/index.ts`：
1) 顶层 routes 数组里（`/403` 之后、`/` 之前）加：

```ts
  {
    path: '/screen/:id',
    name: 'ScreenPlayer',
    component: () => import('@/views/screen/player/index.vue'),
    meta: { title: '屏幕播放', allowPlayToken: true },
  },
```

2) `beforeEach` 里，`const auth = useAuthStore()` 之后加：

```ts
  // 屏幕播放页：带播放密钥时免登录（密钥由播放接口校验）
  if (to.meta?.allowPlayToken && typeof to.query.k === 'string' && to.query.k) {
    next()
    return
  }
```

- [ ] **Step 2: MediaStage.vue**

```vue
<template>
  <div class="media-stage">
    <img
      v-if="item.type === 'IMAGE'"
      :src="item.url"
      class="media"
      :style="{ objectFit: fillMode }"
      @load="startImageTimer"
      @error="emit('done')"
    />
    <video
      v-else
      ref="videoEl"
      :src="item.url"
      class="media"
      :style="{ objectFit: fillMode }"
      :muted="muted"
      playsinline
      @ended="emit('done')"
      @error="emit('done')"
      @timeupdate="onTimeUpdate"
    />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps<{
  item: { type: 'IMAGE' | 'VIDEO'; url: string }
  fillMode: string
  muted: boolean
  imageDurationSec: number
}>()
const emit = defineEmits<{ (e: 'done'): void }>()

const videoEl = ref<HTMLVideoElement | null>(null)
let imageTimer: ReturnType<typeof setTimeout> | null = null
let stuckTimer: ReturnType<typeof setInterval> | null = null
let lastProgress = Date.now()

function startImageTimer() {
  clearImageTimer()
  imageTimer = setTimeout(() => emit('done'), Math.max(3, props.imageDurationSec) * 1000)
}
function clearImageTimer() {
  if (imageTimer) { clearTimeout(imageTimer); imageTimer = null }
}
function onTimeUpdate() {
  lastProgress = Date.now()
}

onMounted(() => {
  if (props.item.type === 'VIDEO') {
    lastProgress = Date.now()
    stuckTimer = setInterval(() => {
      if (Date.now() - lastProgress > 30_000) emit('done')
    }, 5_000)
    videoEl.value?.play?.().catch(() => { /* 有声自动播放被拦截时保留首帧，30 秒后自动跳过 */ })
  }
})

onBeforeUnmount(() => {
  clearImageTimer()
  if (stuckTimer) clearInterval(stuckTimer)
})
</script>

<style scoped>
.media-stage { position: fixed; inset: 0; background: #000; display: flex; align-items: center; justify-content: center; }
.media { width: 100%; height: 100%; }
</style>
```

- [ ] **Step 3: CourseBoard.vue**

```vue
<template>
  <div class="board" :class="{ page: mode === 'page' }">
    <!-- 进行中 -->
    <template v-if="mode === 'scene' && board.state === 'ONGOING'">
      <div class="tag">课程进行中</div>
      <div v-if="board.scene.ongoing.length > 1" class="sub">{{ board.scene.ongoing.length }} 节课同时进行</div>
      <div v-for="(c, i) in board.scene.ongoing" :key="i" class="block">
        <div class="title huge">{{ c.title }}</div>
        <div class="time">{{ c.startText }} – {{ c.endText }}</div>
        <div class="meta">{{ [c.venueName, c.trainerName].filter(Boolean).join(' · ') }}</div>
      </div>
    </template>

    <!-- 即将开始 -->
    <template v-else-if="mode === 'scene' && board.state === 'STARTING_SOON' && board.scene.next">
      <div class="countdown">距开始还有 {{ countdownText }}</div>
      <div class="tag">即将开始</div>
      <img v-if="board.scene.next.poster" :src="board.scene.next.poster" class="poster" />
      <div class="title huge">{{ board.scene.next.title }}</div>
      <div class="start-time">今天 {{ board.scene.next.startText }}</div>
      <div class="meta">{{ [board.scene.next.trainerName, board.scene.next.venueName].filter(Boolean).join(' · ') }}</div>
      <div class="tip">请提前 10 分钟到场</div>
    </template>

    <!-- 刚结束 -->
    <template v-else-if="mode === 'scene' && board.state === 'JUST_ENDED' && board.scene.justEnded">
      <div class="title huge">{{ board.scene.justEnded.title }}</div>
      <div class="tag">课程已结束</div>
      <div v-if="board.scene.justEnded.nextPreview" class="preview">
        <div class="preview-label">下一节</div>
        <div class="preview-date">{{ board.scene.justEnded.nextPreview.weekdayText }} {{ board.scene.justEnded.nextPreview.dateText }} {{ board.scene.justEnded.nextPreview.startText }}</div>
        <div class="preview-title">{{ board.scene.justEnded.nextPreview.title }}</div>
      </div>
    </template>

    <!-- 日常课表页 -->
    <template v-else>
      <div class="page-head">
        <div class="clock">{{ clockText }}</div>
        <div class="date">{{ dateText }}</div>
      </div>
      <div class="section">今日课程</div>
      <div v-if="!board.today.length" class="empty">今日暂无课程安排</div>
      <div v-for="(c, i) in board.today" :key="i" class="today-row">
        <div class="today-time">{{ c.startText }}<span class="dash"> – </span>{{ c.endText }}</div>
        <div class="today-main">
          <div class="today-title">{{ c.title }}</div>
          <div class="today-meta">{{ [c.venueName, c.trainerName].filter(Boolean).join(' · ') }}</div>
        </div>
        <div class="today-tag" :class="tagClass(c.tag)">{{ c.tag }}</div>
      </div>
      <template v-if="board.upcoming.length">
        <div class="section">近期课程</div>
        <div v-for="(u, i) in board.upcoming" :key="i" class="upcoming-row">
          <div class="upcoming-date">{{ u.weekdayText }} {{ u.dateText }}</div>
          <div class="upcoming-title">{{ u.title }}</div>
          <div class="upcoming-time">{{ u.startText }}</div>
        </div>
      </template>
      <div class="brand">Full愈 · 轻疗疗愈空间</div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  board: any
  nowTick: number
  serverOffsetMs: number
  remainingSeconds: number
  mode: 'scene' | 'page'
}>()

const now = computed(() => new Date(props.nowTick + props.serverOffsetMs))
const clockText = computed(() => now.value.toTimeString().slice(0, 8))
const dateText = computed(() => {
  const d = now.value
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  return `${d.getMonth() + 1}月${d.getDate()}日 ${weekdays[d.getDay()]}`
})
const countdownText = computed(() => {
  const s = Math.max(0, props.remainingSeconds)
  const m = Math.floor(s / 60)
  return m >= 1 ? `${m} 分钟` : `${s} 秒`
 
})
function tagClass(tag: string) {
  if (tag === '进行中') return 'cyan'
  if (tag === '报名中') return 'green'
  if (tag === '已满') return 'orange'
  return 'gray'
}
</script>

<style scoped>
.board { position: fixed; inset: 0; background: radial-gradient(120% 90% at 20% 0%, #4a3730 0%, #1d1512 55%, #120d0b 100%); color: #f5efe9; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 6vh 5vw; text-align: center; gap: 2.2vh; }
.board.page { justify-content: flex-start; align-items: stretch; text-align: left; gap: 1.4vh; }
.tag { font-size: clamp(22px, 3.6vh, 44px); letter-spacing: 0.12em; color: #d9b98f; border: 2px solid #d9b98f; border-radius: 999px; padding: 0.4em 1.2em; }
.title { font-size: clamp(30px, 5vh, 64px); letter-spacing: 0.06em; }
.title.huge { font-size: clamp(44px, 8.4vh, 110px); }
.time, .start-time { font-size: clamp(40px, 7.6vh, 104px); font-weight: 600; letter-spacing: 0.05em; }
.countdown { font-size: clamp(24px, 4.2vh, 52px); color: #d9b98f; letter-spacing: 0.12em; }
.meta { font-size: clamp(18px, 2.8vh, 34px); color: #cbbfb4; letter-spacing: 0.05em; }
.tip { font-size: clamp(16px, 2.4vh, 28px); color: #9c8f84; letter-spacing: 0.12em; }
.poster { max-height: 34vh; max-width: 82vw; object-fit: contain; border-radius: 2vh; }
.block { display: flex; flex-direction: column; gap: 1.4vh; }
.preview { margin-top: 3vh; border-top: 1px solid rgba(255, 255, 255, 0.18); padding-top: 2.4vh; display: flex; flex-direction: column; gap: 1vh; }
.preview-label { color: #9c8f84; letter-spacing: 0.12em; font-size: clamp(14px, 2vh, 24px); }
.preview-date { color: #d9b98f; font-size: clamp(20px, 3vh, 36px); }
.preview-title { font-size: clamp(26px, 4.2vh, 54px); }
.page-head { display: flex; align-items: baseline; gap: 2vw; }
.clock { font-size: clamp(44px, 8vh, 100px); font-weight: 600; }
.date { font-size: clamp(20px, 3vh, 40px); color: #cbbfb4; }
.section { margin-top: 1.6vh; font-size: clamp(20px, 3vh, 40px); color: #d9b98f; letter-spacing: 0.12em; border-left: 6px solid #d9b98f; padding-left: 14px; }
.empty { font-size: clamp(22px, 3.4vh, 44px); color: #9c8f84; padding: 2vh 0; }
.today-row { display: flex; align-items: center; gap: 2vw; padding: 1.1vh 0; border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
.today-time { width: 26%; font-size: clamp(22px, 3.6vh, 46px); font-weight: 600; white-space: nowrap; }
.today-main { flex: 1; }
.today-title { font-size: clamp(22px, 3.6vh, 46px); }
.today-meta { font-size: clamp(14px, 2.2vh, 26px); color: #a89a8e; margin-top: 0.4vh; }
.today-tag { font-size: clamp(14px, 2.2vh, 26px); padding: 0.2em 0.8em; border-radius: 999px; border: 1px solid currentColor; }
.today-tag.cyan { color: #6fd3d3; }
.today-tag.green { color: #8fd38f; }
.today-tag.orange { color: #e0a060; }
.today-tag.gray { color: #8d8177; }
.upcoming-row { display: flex; align-items: center; gap: 2vw; padding: 0.8vh 0; }
.upcoming-date { width: 24%; font-size: clamp(16px, 2.6vh, 32px); color: #cbbfb4; }
.upcoming-title { flex: 1; font-size: clamp(18px, 2.8vh, 34px); }
.upcoming-time { font-size: clamp(18px, 2.8vh, 34px); color: #d9b98f; }
.brand { position: absolute; bottom: 2.4vh; left: 0; right: 0; text-align: center; color: #6d6055; letter-spacing: 0.18em; font-size: clamp(12px, 1.8vh, 22px); }
</style>
```

- [ ] **Step 4: player/index.vue**

```vue
<template>
  <div class="player-root" :class="{ playing: started }">
    <div v-if="!started" class="overlay" @click="start">
      <div class="screen-name">{{ screenName || screenId }}</div>
      <div class="start-btn">开始播放</div>
      <div v-if="errorMsg" class="error">{{ errorMsg }}</div>
    </div>
    <template v-else>
      <CourseBoard
        v-if="isLcd && (boardState !== 'IDLE' || showBoardPage)"
        :board="board"
        :now-tick="nowTick"
        :server-offset-ms="serverOffsetMs"
        :remaining-seconds="remainingSeconds"
        :mode="boardState !== 'IDLE' ? 'scene' : 'page'"
      />
      <MediaStage
        v-else-if="current"
        :key="`${current.id}-${mediaRound}`"
        :item="current"
        :fill-mode="String(cfg.fillMode || 'contain')"
        :muted="cfg.muted !== false"
        :image-duration-sec="Number(cfg.imageDurationSec) || 8"
        @done="onMediaDone"
      />
      <div v-else class="overlay"><div class="placeholder">暂无播放内容</div></div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { listScreens } from '@/api/screen'
import CourseBoard from './CourseBoard.vue'
import MediaStage from './MediaStage.vue'

interface PlayItem { id: string; name: string; type: 'IMAGE' | 'VIDEO'; url: string }
interface PlayPayload { screen: any; items: PlayItem[] }

const route = useRoute()
const screenId = String(route.params.id || '')

const started = ref(false)
const errorMsg = ref('')
const screenName = ref('')
const cfg = ref<Record<string, any>>({})
const isLcd = ref(false)
const board = ref<any>(null)
const boardFetchedAtLocal = ref(0)
const nowTick = ref(Date.now())
const current = ref<PlayItem | null>(null)
const mediaRound = ref(0)
const showBoardPage = ref(false)

let token = ''
let items: PlayItem[] = []
let mediaIndex = 0
let mediaSinceBoard = 0
let stepTimer: ReturnType<typeof setTimeout> | null = null
let boardTimer: ReturnType<typeof setInterval> | null = null
let clockTimer: ReturnType<typeof setInterval> | null = null
let wakeLock: any = null

const boardState = computed(() => (isLcd.value && board.value ? String(board.value.state) : 'IDLE'))
const serverOffsetMs = computed(() =>
  board.value ? new Date(board.value.serverNow).getTime() - boardFetchedAtLocal.value : 0,
)
const remainingSeconds = computed(() => {
  const next = board.value?.scene?.next
  if (!next || boardState.value !== 'STARTING_SOON') return 0
  const elapsed = Math.floor((nowTick.value - boardFetchedAtLocal.value) / 1000)
  return Math.max(0, Number(next.remainingSeconds) - elapsed)
})

async function rawGet<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' })
  const body = await res.json().catch(() => null)
  if (!body || body.code !== 0) throw new Error(body?.message || '加载失败')
  return body.data as T
}

async function resolveToken(): Promise<void> {
  const k = typeof route.query.k === 'string' ? route.query.k : ''
  if (k) { token = k; return }
  const screens = await listScreens()
  const hit = screens.find((s) => s.id === screenId)
  if (!hit) throw new Error('屏幕不存在')
  token = hit.playToken
}

async function loadPlaylist(): Promise<void> {
  const data = await rawGet<PlayPayload>(`/api/v1/screen/screens/${screenId}/playlist?k=${encodeURIComponent(token)}`)
  cfg.value = data.screen
  screenName.value = data.screen.name
  isLcd.value = data.screen.mode === 'COURSE_BOARD'
  items = data.items || []
}

async function loadBoard(): Promise<void> {
  if (!isLcd.value) return
  try {
    const data = await rawGet<any>(`/api/v1/screen/screens/${screenId}/board?k=${encodeURIComponent(token)}`)
    board.value = data
    boardFetchedAtLocal.value = Date.now()
  } catch { /* 保留上一次看板数据，占位逻辑兜底 */ }
}

function clearStep() {
  if (stepTimer) { clearTimeout(stepTimer); stepTimer = null }
}

function nextStep(): void {
  clearStep()
  if (!started.value) return
  if (boardState.value !== 'IDLE') {
    current.value = null
    showBoardPage.value = false
    stepTimer = setTimeout(nextStep, 1000)
    return
  }
  if (showBoardPage.value) return
  if (!items.length) {
    showBoardPage.value = isLcd.value
    stepTimer = setTimeout(() => { showBoardPage.value = false; nextStep() }, 30_000)
    return
  }
  const everyN = Number(cfg.value.boardEveryN) > 0 ? Number(cfg.value.boardEveryN) : 2
  if (isLcd.value && mediaSinceBoard >= everyN) {
    mediaSinceBoard = 0
    showBoardPage.value = true
    const stay = (Number(cfg.value.boardStaySec) || 20) * 1000
    stepTimer = setTimeout(() => { showBoardPage.value = false; nextStep() }, stay)
    return
  }
  current.value = items[mediaIndex % items.length]
  mediaIndex++
  mediaSinceBoard++
  mediaRound.value++
  if (items.length && mediaIndex % items.length === 0) void loadPlaylist().catch(() => {})
}

function onMediaDone(): void {
  if (boardState.value !== 'IDLE') return
  stepTimer = setTimeout(nextStep, 200)
}

watch(boardState, () => {
  if (!started.value) return
  clearStep()
  if (boardState.value === 'IDLE') {
    showBoardPage.value = false
    nextStep()
  } else {
    // 被状态打断的是媒体时回退一次下标，降级后从这条素材继续，而不是跳过
    if (current.value) {
      mediaIndex = Math.max(0, mediaIndex - 1)
      mediaSinceBoard = Math.max(0, mediaSinceBoard - 1)
    }
    current.value = null
    showBoardPage.value = false
    stepTimer = setTimeout(nextStep, 1000)
  }
})

watch(remainingSeconds, (value) => {
  if (started.value && boardState.value === 'STARTING_SOON' && value <= 0) void loadBoard()
})

function isFullViewport(): boolean {
  return Math.abs(window.innerWidth - screen.width) < 8 && Math.abs(window.innerHeight - screen.height) < 8
}

async function requestFullscreen(): Promise<void> {
  try {
    if (!document.fullscreenElement && !isFullViewport()) {
      await document.documentElement.requestFullscreen()
    }
  } catch { /* 不支持时保持窗口模式 */ }
}

async function acquireWakeLock(): Promise<void> {
  try {
    const nav = navigator as any
    if (nav.wakeLock?.request) wakeLock = await nav.wakeLock.request('screen')
  } catch { /* 不支持则忽略 */ }
}

function handleVisibility(): void {
  if (document.visibilityState === 'visible' && started.value) {
    void acquireWakeLock()
    void loadPlaylist().catch(() => {})
    void loadBoard()
  }
}

function handleFullscreenChange(): void {
  if (started.value && !document.fullscreenElement && !isFullViewport()) {
    started.value = false
    clearStep()
  }
}

async function start(): Promise<void> {
  errorMsg.value = ''
  try {
    if (!token) await resolveToken()
    await loadPlaylist()
    await loadBoard()
    started.value = true
    void requestFullscreen()
    void acquireWakeLock()
    mediaIndex = 0
    mediaSinceBoard = 0
    nextStep()
    if (!clockTimer) clockTimer = setInterval(() => { nowTick.value = Date.now() }, 1000)
    if (isLcd.value && !boardTimer) boardTimer = setInterval(() => { void loadBoard() }, 60_000)
  } catch (e: any) {
    errorMsg.value = e?.message || '播放失败，请检查播放链接或网络'
  }
}

onMounted(async () => {
  document.addEventListener('fullscreenchange', handleFullscreenChange)
  document.addEventListener('visibilitychange', handleVisibility)
  try {
    await resolveToken()
    await loadPlaylist()
  } catch (e: any) {
    errorMsg.value = e?.message || ''
  }
  if (isFullViewport()) void start() // kiosk：已全屏直接开播
})

onBeforeUnmount(() => {
  clearStep()
  if (boardTimer) clearInterval(boardTimer)
  if (clockTimer) clearInterval(clockTimer)
  wakeLock?.release?.().catch(() => {})
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
  document.removeEventListener('visibilitychange', handleVisibility)
})
</script>

<style scoped>
.player-root { position: fixed; inset: 0; background: #000; }
.player-root.playing { cursor: none; }
.overlay { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3vh; background: radial-gradient(120% 90% at 20% 0%, #4a3730 0%, #1d1512 55%, #120d0b 100%); color: #f5efe9; cursor: pointer; }
.screen-name { font-size: clamp(20px, 3vh, 40px); letter-spacing: 0.12em; color: #cbbfb4; }
.start-btn { font-size: clamp(26px, 4vh, 52px); border: 2px solid #d9b98f; color: #d9b98f; border-radius: 999px; padding: 0.6em 1.6em; letter-spacing: 0.12em; }
.error { color: #e08a7a; font-size: clamp(14px, 2.2vh, 26px); max-width: 70vw; text-align: center; }
.placeholder { color: #9c8f84; font-size: clamp(18px, 2.6vh, 32px); }
</style>
```

- [ ] **Step 5: 类型检查与手工验证**

```bash
pnpm --filter @fullyu/admin lint
```

浏览器（dev server + 测试库）验证播放页：
1. 管理页复制 LED 链接 → 新窗口打开 → 点「开始播放」→ 进入全屏、循环媒体
2. LCD 链接 → 无临近课程时：媒体轮播 + 每隔配置素材数插课表页
3. 在课程管理里造测试课（见 Task 8 验收数据），观察四场景切换
4. 改 URL 里的 k 为乱码 → 显示「播放链接已失效…」提示，不跳登录

- [ ] **Step 6: 提交**

```bash
git add apps/admin/src/views/screen/player apps/admin/src/router/index.ts
git commit -m "feat(presence): 屏幕播放页（LED 媒体轮播 + LCD 课程看板四场景）"
```

---

### Task 8: 收尾验证与交付清单

- [ ] **Step 1: 全量检查**

```bash
pnpm --filter @fullyu/server exec jest test/screen-board.spec.ts test/screen-media.spec.ts test/permission.spec.ts
pnpm --filter @fullyu/server build
pnpm --filter @fullyu/admin lint
pnpm --filter @fullyu/admin build
```

预期：全部通过。

- [ ] **Step 2: 按验收标准走一遍（测试库/测试环境）**

造数（课程管理后台）：
0. 屏幕设置里给 LCD 绑定「云阶店」教室场地；另准备一个其他场地（如大厅）用于验证过滤
1. 「云阶店教室」一节 `今天 当前时间-10分钟` 开始的课（进行中）
2. 「云阶店教室」一节 `30 分钟后` 开始的课（即将开始，≤60 分钟阈值）
3. 「云阶店教室」一节 `今天 5 分钟前` 结束的课（刚结束）
4. 「其他场地」一节 `今天 20 分钟后` 开始的课（验证：不应在 LCD 场景态出现，但日常态今日课程里要出现）
5. 「云阶店教室」一节 3 天后开始的课（近期课程）

对照验收：
- [ ] LCD 四场景按时间自动切换，倒计时走秒，到点重拉状态
- [ ] 场景态只出现「云阶店教室」的课；其他场地同时段的课不触发场景
- [ ] 日常态今日课程/近期课程包含全部场地，每行标注场地名
- [ ] 解除教室绑定后：场景态退化为全部场地，设置页提示可见
- [ ] 日常态：媒体为主，每 2 个素材插播课表 20 秒（后台可改）
- [ ] 课程下架/改时间 → 1 分钟内 LCD 反映
- [ ] LED 纯媒体循环，3840×1120 比例展示正确
- [ ] 重置播放密钥 → 旧链接提示失效，新链接可用
- [ ] Esc 退出全屏回按钮页；kiosk 全屏打开时自动开播
- [ ] 连续播放 1 小时以上无中断（Wake Lock 生效）

- [ ] **Step 3: 发布前检查**

```bash
scripts/release-check.sh --project presence
```

（该脚本只做构建/状态检查，不部署。部署与生产 SQL 执行需另行授权，按「提交/推送/发布/部署」四词规范走。）

- [ ] **Step 4: 合并回 main（经用户确认后）**

```bash
git switch main && git merge --no-ff feat/screen-player-20261201
git push origin main
```

---

## 部署与验收备忘（不在本计划执行范围内）

- 测试环境无 OSS 凭据：上传/真实播放验收需生产授权，或先给测试环境配 OSS 桶（复用现有桶，需确认）
- OSS 桶需配置 CORS 允许 `presence.fullyu.cn`、`test-presence.fullyu.cn` 直传（浏览器直传）
- 生产/测试库执行 `additive-screen-player.sql` 属部署动作，需当次明确授权
- 门店电脑 kiosk 快捷方式（Windows）：`chrome.exe --kiosk "https://presence.fullyu.cn/#/screen/SCREEN-LCD?k=<密钥>"`