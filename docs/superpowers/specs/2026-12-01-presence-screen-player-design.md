# 在场门店大屏播放（屏幕播放）设计

- 日期：2026-12-01（2026-12-01 补充 LCD 课程看板）
- 状态：待评审
- 项目：在场（presence）

## 1. 目标

在在场后台新增「屏幕播放」模块，管理门店两块大屏：

- **LED（3840×1120 超宽）**：纯媒体轮播——后台维护图片/视频列表，屏幕电脑打开专属播放链接，点「开始播放」全屏循环。
- **LCD（85 寸电视竖挂 9:16）**：课程看板 + 媒体轮播自动切换——自动感知在场课程时间，出现「即将开始 / 进行中 / 刚结束」场景时整屏接管；日常时以媒体轮播为主、定时插播今日课表。

办公室改内容/改课表后，播放端 1 分钟内自动生效，无需去店里操作。

## 2. 非目标（v1 不做）

- 播放排期/按时段手动切换媒体
- 离线缓存（断网继续播新内容）
- 背景音乐、音频混播
- 小程序端查看/控制
- 多门店分组（数据模型支持多屏，界面按平铺列表）
- 预约制课程（APPOINTMENT）上看板

## 3. 屏幕规格

| 屏 | 物理形态 | 显示分辨率 | 比例 | 素材建议 |
|---|---|---|---|---|
| LCD（SCREEN-LCD） | 85 寸电视，竖挂，课程看板 + 媒体 | 2160×3840 | 9:16 | 图片/视频按 1080×1920 或 2160×3840 导出 |
| LED（SCREEN-LED） | 超宽 LED，纯媒体 | 3840×1120 | ≈24:7 | 图片/视频按 3840×1120 同比例导出 |

视频统一 MP4（H.264），码率按 1080p 级别即可。分辨率在库里只作登记与校验参考，播放页按视口 100% 显示，填充方式按屏配置。

## 4. LCD 课程看板场景设计

### 4.1 时间口径

- 今天场次 = PUBLISHED 课程覆盖今天：单次课（ONE_TIME）看 startDate 是今天；每周循环课（WEEKLY）看 startDate ≤ 今天 ≤ endDate 且今天的星期在 weekdays 里（1=周一…7=周日）
- 每场次的开始/结束 = 今天日期 + startTime / 今天日期 + endTime（每周循环课按场次当天算，不用课程级的课程起止）
- 状态判定一律用**服务器时间**；播放端每 60 秒拉一次看板状态，倒计时在本地按服务器时间偏移走
- 课程状态标签：进行中 / 已结束（按场次时间）；报名中 / 报名截止（复用 shared 课程生命周期）；已满（currentEnrolled ≥ maxCapacity）

### 4.2 四个场景（优先级从高到低）

**① 进行中（ONGOING）**：当前时刻落在某场次 [开始, 结束) 内

- 状态标签「课程进行中」
- 课程名（最大字）、时间段（如 14:00–15:30）、场地、导师
- 同一时刻多场 → 标题「N 节课进行中」，逐节列出
- 背景：品牌深色渐变 + 课程封面暗化

**② 即将开始（STARTING_SOON）**：距今天下一场次开始 ≤ 提醒阈值（leadMinutes，默认 60，后台可选 15/30/60）

- 倒计时「距开始还有 XX 分钟」+ 标签「即将开始」
- 课程封面大图、课程名最大字、开始时间大字（今天 14:00）
- 导师、场地、「请提前 10 分钟到场」

**③ 刚结束（JUST_ENDED）**：场次结束后 endedShowMinutes 内（默认 10 分钟）

- 「XX 课程已结束」大字
- 若有下一场次（今天或近期 7 天内），预告：日期/时间 + 课程名
- 到时自动回日常态

**④ 日常态（IDLE，用户已确认：媒体为主、课表插播）**

- 媒体轮播为主：播完 boardEveryN 个素材（默认 2）插播一次课表页，停 boardStaySec 秒（默认 20）后继续媒体
- 课表页内容：日期星期 + 实时时钟、今日课程时间轴（时间/课名/导师/场地/状态标签）、底部「近期课程」（未来 7 天最多 5 条）
- 今日无课：课表页显示「今日暂无课程安排」+ 近期课程，媒体照播
- 媒体列表为空：只循环课表页，每 30 秒刷新
- 今日无课且未来 7 天也无课：课表页显示品牌占位（logo +「今日暂无课程安排」）

### 4.3 切换规则

- 状态升级（进入 STARTING_SOON / ONGOING）**立即接管**，正在播的视频可被中断
- 状态降级（ONGOING → JUST_ENDED → IDLE）在素材/场景自然断点切换
- 拉取失败时继续用上一次的场景/列表；无任何数据时显示占位页并每 30 秒重试
- 一节课的起止若跨零点（罕见）：按当天场次处理，跨零点部分不在看板内展示（记录为已知限制）

## 5. 用户流程

办公室（任意电脑）：

1. 登录在场后台 →「屏幕播放」→ 上传图片/视频素材
2. 编辑 LED 播放列表（纯媒体）、LCD 播放列表（日常态媒体）；LCD 另可设提醒阈值、结束展示时长、插播节奏、填充方式、静音
3. 复制各屏「播放链接」发给店里

LCD 课表数据直接读现有「课程管理」里的已发布课程，**不需要在屏幕模块重复录入**；运营照常维护课程即可，屏幕自动感知。

店里屏幕电脑：

1. 浏览器打开播放链接（内置该屏播放密钥，无需登录）→ 显示屏幕名和「开始播放」按钮
2. 点击进入全屏后全自动：LED 循环媒体；LCD 自动在课程场景与媒体/课表之间切换，无需人工介入
3. 按 Esc 退出全屏 → 回到按钮页，再点击继续

## 6. 架构

前端 `presence/apps/admin`（Vue 3 + Ant Design Vue）：

- 管理页 `/screen`：「屏幕设置 / 播放列表 / 素材库」三个分区
- 播放页 `/screen/:id`：独立路由，不套 MainLayout
  - LED：媒体轮播器
  - LCD：状态机（看板接口每 60 秒刷新）驱动四个场景 + 媒体轮播器

后端 `presence/apps/server` 新模块 `modules/screen`：

- 三张表 + 看板计算服务（今天场次/下一场/近期 7 天）
- 播放接口支持 admin JWT 或该屏播放密钥
- 复用 `StorageService`（直传签名/24h 签名 URL）、shared `course-lifecycle` 口径
- 权限点（`packages/shared/src/permissions.ts`，模块 sales、分组「屏幕播放」）：`screen:content:view`、`screen:content:manage`

## 7. 数据模型（Prisma + additive SQL）

**screens**（初始两条：SCREEN-LCD、SCREEN-LED）

- id、name、width、height、mode（'MEDIA' | 'COURSE_BOARD'）
- fillMode：'contain'（默认）| 'cover'
- imageDurationSec：默认 8
- muted：默认 true
- 看板配置（仅 COURSE_BOARD 使用）：leadMinutes 默认 60、endedShowMinutes 默认 10、boardEveryN 默认 2、boardStaySec 默认 20
- playToken：随机 32 位 hex，唯一；重置后旧链接立即失效
- sortOrder、isActive、createdAt、updatedAt

**screen_media**

- id、name、type（'IMAGE' | 'VIDEO'）、objectKey（只存 OSS key）、mimeType、sizeBytes、createdAt

**screen_playlist_items**

- id、screenId、mediaId、sortOrder、isActive；唯一约束（screenId, mediaId）；删除素材级联删除列表项

看板数据不落表，实时从 courses 计算。

## 8. API

管理接口（admin JWT + 权限码）：

- `GET /screen/screens`、`PATCH /screen/screens/:id`（含看板配置）、`POST /screen/screens/:id/rotate-token`
- `GET /screen/media`、`POST /screen/media`（登记直传素材）、`DELETE /screen/media/:id`
- `GET /screen/screens/:id/items`、`PUT /screen/screens/:id/items`（整表保存顺序与启用）

播放接口（admin JWT 或 `?k=播放密钥`）：

- `GET /screen/screens/:id/playlist?k=`：媒体列表 + 屏幕配置（24h 签名 URL）
- `GET /screen/screens/:id/board?k=`：仅 COURSE_BOARD。返回：
  - serverNow、state（ONGOING / STARTING_SOON / JUST_ENDED / IDLE）
  - scene：当前场景所需数据（ongoing 列表 / next 课程 + 剩余分钟 / justEnded 课程 + 下一节）
  - todayCourses：今日场次列表（含状态标签）
  - upcoming：未来 7 天最多 5 场（含 weekly 展开）

上传：

- 复用 `POST /upload/policy`；对 `dir='screen'` 增加扩展名白名单（图片 jpg/png/webp/gif、视频 mp4/mov/webm）与体积上限（图片 ≤20MB、视频 ≤500MB）。前端直传 OSS 后调 `POST /screen/media` 登记

## 9. 播放页行为

通用：

- 有有效 `k` 直接进入；无密钥且未登录 → 跳登录页，登录后回跳
- 「开始播放」→ 浏览器全屏 → 隐藏鼠标光标
- 媒体播放：图片停 imageDurationSec 秒（加载失败/15 秒未完成跳过）；视频按屏静音设置，播完切下一个，error 或 30 秒无可播放进度跳过
- 用 Wake Lock API 防熄屏（Chrome/Edge）；Esc 退出全屏回按钮态
- 播放端用原生 fetch 拉播放接口，不经过全局请求拦截器（避免网络抖动被跳登录）

LCD 状态机：

- 每 60 秒拉 board；场景切换按 4.3 规则；倒计时用 serverNow 偏移在本地每秒走，走到 0 立即重新拉 board
- 日常态按 boardEveryN / boardStaySec 在媒体与课表页之间交替；媒体列表来自 playlist 接口，每次一轮结束重新拉（内容与签名 URL 刷新）

## 10. 安全

- OSS 桶保持私有；库内只存对象 key；播放 URL 为 24 小时签名
- 播放密钥只读本屏数据，可随时重置；泄露不影响后台其他功能
- 上传白名单与体积上限服务端强制校验
- 删除素材需二次确认

## 11. 部署与配置

- additive SQL：建 3 张表 + permissions 插入 2 个权限点 + 初始两块屏记录（生产执行属部署动作，需当次授权）
- OSS 桶 CORS 需允许后台域名直传（presence.fullyu.cn、test-presence.fullyu.cn）
- 测试环境当前无 OSS 凭据：上传/播放端到端验收要么在生产做（需授权），要么先给测试环境配 OSS（复用桶，待确认）
- 不涉及 nginx 改动（大文件走 OSS 直传）

## 12. 验收标准

1. 上传 1 张图 + 1 段 MP4，LED 配纯媒体列表，播放正确、循环正常、3840×1120 比例无意外裁切/黑边
2. LCD 造四类测试课验证场景：已开始 10 分钟（进行中）、30 分钟后开始（即将开始 + 倒计时）、5 分钟前结束（刚结束）、今天无但 3 天后有（日常态 + 近期课程）
3. 日常态媒体与课表插播节奏符合设置（2 个素材 → 课表 20 秒 → 继续媒体）
4. 后台下架课程/改开课时间 → LCD 1 分钟内反映，无需重启播放页
5. 在播放页刷新（F5）后：已登录会话直接回播放按钮态；播放密钥链接直接可用
6. 重置播放密钥 → 旧链接提示无权限
7. Esc 退出全屏后可再进入；连续播放 1 小时以上无中断（Wake Lock 生效）

## 13. 风险与已知限制

- 全屏需人工点一次（浏览器策略）；屏幕电脑需设置不休眠、Chrome/Edge 常开
- 有声自动播放可能被浏览器拦截，默认静音；确有声音需求需现场实测
- 断网时无法拉新状态与续签，已加载内容可继续，视频可能中断
- 每周循环课按场次当天计算起止；课程级 endDate 是系列结束日期，不用于单场判定
- 跨零点场次不在看板展示（v1 不处理）
- 测试环境无 OSS 凭据，端到端验收依赖生产授权或补测试 OSS 配置

## 14. 规模评估

- 服务端：1 个新模块（3 表 + 约 10 个接口 + 看板计算服务），复用现有存储/权限/鉴权/课程生命周期
- 前端：1 个管理页 + 1 个播放页（含 LCD 四场景与轮播器）+ 菜单/路由注册
- 新增单测：场次计算（单次/每周/边界）与看板状态机
- 不改现有接口契约；回归面仅在后台壳（菜单/路由/权限树）与上传签名接口的扩展名校验