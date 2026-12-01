# 在场门店大屏播放（屏幕播放）设计

- 日期：2026-12-01
- 状态：待评审
- 项目：在场（presence）

## 1. 目标

在在场后台新增「屏幕播放」模块：后台维护两块门店屏幕各自的图片/视频播放列表；屏幕所在电脑打开该屏专属播放链接，点「开始播放」进入全屏循环播放；办公室改内容后播放端下一轮自动生效。

## 2. 非目标（v1 不做）

- 播放排期/按时段自动切换内容
- 离线缓存（断网继续播新内容）
- 背景音乐、音频混播
- 小程序端查看/控制
- 多门店分组管理（数据模型支持多屏，界面按平铺列表）

## 3. 屏幕规格

| 屏 | 物理形态 | 显示分辨率 | 比例 | 素材建议 |
|---|---|---|---|---|
| LCD（SCREEN-LCD） | 85 寸电视，竖挂 | 2160×3840 | 9:16 | 图片/视频按 1080×1920 或 2160×3840 导出 |
| LED（SCREEN-LED） | 超宽 LED 屏 | 3840×1120 | ≈24:7 | 图片/视频按 3840×1120 同比例导出 |

视频统一 MP4（H.264），码率按 1080p 级别即可。分辨率在库里只作登记与校验参考，播放页按视口 100% 显示，填充方式（完整显示/铺满裁切）按屏配置。

## 4. 用户流程

办公室（任意电脑）：

1. 登录在场后台 →「屏幕播放」→ 上传图片/视频素材 → 分别编辑 LCD、LED 播放列表（拖拽排序、启用/停用）→ 复制某块屏的「播放链接」发给店里
2. 改完保存即生效，播放端下一轮自动换上

店里屏幕电脑：

1. 浏览器打开播放链接（链接内置该屏的播放密钥，无需登录）→ 显示屏幕名和「开始播放」按钮 → 点击进入全屏 → 循环播放
2. 也可以不走密钥：直接访问 `/#/screen/SCREEN-LCD`，用后台账号登录后同样能点播放
3. 按 Esc 退出全屏 → 回到按钮页，再点击继续

## 5. 架构

前端 `presence/apps/admin`（Vue 3 + Ant Design Vue）：

- 管理页 `/screen`：「屏幕设置 / 播放列表 / 素材库」三个分区（屏幕设置含填充方式、图片停留秒数、静音、播放链接复制与密钥重置）
- 播放页 `/screen/:id`：独立路由，不套 MainLayout（无侧栏），支持播放密钥进入
- 播放页核心是一个轮播器：图片按秒停留、视频播完切换、一轮结束重新拉列表

后端 `presence/apps/server` 新模块 `modules/screen`：

- 三张表：screens、screen_media、screen_playlist_items
- 播放接口支持两种凭证：admin JWT 或该屏播放密钥
- 复用现有 `StorageService`：前端直传签名（上传）、签名 URL（播放，24 小时有效期）
- 权限点（`packages/shared/src/permissions.ts`，模块 sales、分组「屏幕播放」）：`screen:content:view`（菜单/播放）、`screen:content:manage`（管理动作）

## 6. 数据模型（Prisma + additive SQL）

**screens**（初始两条：SCREEN-LCD、SCREEN-LED，可读主键沿用组织架构习惯）

- id、name、width、height
- fillMode：'contain'（完整显示，默认）| 'cover'（铺满裁切）
- imageDurationSec：默认 8
- muted：默认 true
- playToken：随机 32 位 hex，唯一；重置后旧链接立即失效
- sortOrder、isActive、createdAt、updatedAt

**screen_media**

- id、name、type（'IMAGE' | 'VIDEO'）、objectKey（只存 OSS key，不存签名 URL）、mimeType、sizeBytes、createdAt

**screen_playlist_items**

- id、screenId、mediaId、sortOrder、isActive
- 唯一约束（screenId, mediaId），同屏不重复同一素材；删除素材级联删除列表项

## 7. API

管理接口（admin JWT + 权限码）：

- `GET /screen/screens`：屏幕列表（含播放链接）
- `PATCH /screen/screens/:id`：改填充方式/秒数/静音/名称
- `POST /screen/screens/:id/rotate-token`：重置播放密钥
- `GET /screen/media`：素材列表（返回预览用签名 URL）
- `POST /screen/media`：登记直传完成的素材（校验 key 前缀 `screen/` 与扩展名）
- `DELETE /screen/media/:id`：删除素材（二次确认；删库记录 + 删 OSS 对象）
- `GET /screen/screens/:id/items`、`PUT /screen/screens/:id/items`：读取/整表保存列表顺序与启用状态

播放接口（admin JWT 或 `?k=播放密钥`）：

- `GET /screen/screens/:id/playlist?k=...`：返回屏幕配置 + 有序启用项（url 为 24h 签名）

上传：

- 复用 `POST /upload/policy`（现有直传签名接口）；对 `dir='screen'` 增加扩展名白名单（图片 jpg/png/webp/gif、视频 mp4/mov/webm）与体积上限（图片 ≤20MB、视频 ≤500MB）
- 前端直传 OSS 成功后调 `POST /screen/media` 登记

## 8. 播放页行为

- 有有效 `k` 直接进入；无密钥且未登录 → 跳登录页，登录后回跳
- 「开始播放」→ 浏览器全屏 → 隐藏鼠标光标 → 从第一项播放
- 图片：停留 imageDurationSec 秒，加载失败或 15 秒未完成则跳过
- 视频：按屏幕设置静音（默认静音），播完切下一个；加载报错（error 事件）或 30 秒无可播放进度则跳过
- 一轮播完 → 重新拉播放列表（内容与签名 URL 刷新）→ 从头开始
- 列表为空：显示品牌占位（logo + 提示），每 30 秒重试；已有列表但刷新失败：继续播旧列表
- 用 Wake Lock API 防熄屏（Chrome/Edge）；Esc 退出全屏回按钮态
- 播放端用原生 fetch 拉播放接口，不经过全局请求拦截器（避免网络抖动弹错误提示/被跳登录）

## 9. 安全

- OSS 桶保持私有；库内只存对象 key；播放 URL 为 24 小时签名
- 播放密钥只读本屏播放列表，可随时重置；泄露不影响后台其他功能
- 上传白名单与体积上限服务端强制校验（不仅前端）
- 删除素材需二次确认

## 10. 部署与配置

- additive SQL：建 3 张表 + permissions 插入 2 个权限点 + 初始两块屏记录；本地/测试/生产分别执行（生产执行属部署动作，需当次授权）
- OSS 桶 CORS 需允许后台域名直传（presence.fullyu.cn、test-presence.fullyu.cn）
- 测试环境当前无 OSS 凭据：上传/播放的端到端验收要么在生产做（需授权），要么先给测试环境配 OSS（复用桶，待确认）
- 不涉及 nginx 改动（大文件走 OSS 直传，不经服务器）

## 11. 验收标准

1. 上传 1 张图 + 1 段 MP4，给 LCD 和 LED 各配一份列表
2. LCD 电脑：打开播放链接 → 全屏 → 图片停留 8 秒、视频播完切换、循环正常
3. LED 电脑：3840×1120 真实比例下播放正确（完整显示无裁切/无意外黑边，具体以屏设置为准）
4. 后台停用一项或调整顺序 → 播放端下一轮生效
5. 重置播放密钥 → 旧链接打开提示无权限
6. Esc 退出全屏后可再点击进入；播放 1 小时以上无中断（Wake Lock 生效）

## 12. 风险与已知限制

- 全屏需人工点一次（浏览器策略）；屏幕电脑需设置不休眠、Chrome/Edge 常开
- 有声自动播放可能被浏览器拦截，建议默认静音；确有声音需求需现场实测
- 断网时无法拉新列表与续签，已加载内容可继续，视频可能中断
- 24h 签名 URL 在有效期内是 bearer 链接，敏感内容不要放播放列表
- 测试环境无 OSS 凭据，端到端验收依赖生产授权或补测试 OSS 配置

## 13. 规模评估

- 服务端：1 个新模块（3 表 + 约 9 个接口），复用现有存储/权限/鉴权设施
- 前端：1 个管理页 + 1 个播放页 + 菜单/路由注册
- 不改现有接口契约；回归面仅在后台壳（菜单/路由/权限树）与上传签名接口的扩展名校验