# Full愈平台 · 协作入口

发布单元：`presence/` 在场、`shixu/` 时叙、`crm/` 会员平台、`qingliao/apps/miniprogram` 轻疗小程序、`qingliao/tou-mall-*` 轻疗商城。通用底座由用户级 `fde-delivery` Skill 分发；版本化源码使用独立 `tooling/fde-kit/` 目录，不混入上述系统的构建、配置或数据。

## 按任务读取

- 全局协作边界沿用用户级规则；技术栈看 `docs/前端技术规范.md`。
- 改对应项目时才读项目细则：时叙 `shixu/AGENTS.md`，轻疗 `qingliao/docs/`。
- 部署/环境任务才读 `docs/deploy/发布与分支规范.md`、在场 `docs/deploy/发布标准流程.md`。域名、机器、端口唯一事实源为 `docs/deploy/domains.tsv`，禁止按命名猜测。
- 决策记录 `docs/DECISIONS.md` 按本次主题检索最新相关条目，不默认通读。已批准决定可追加到该文件，不复制整段发布日志到常驻规则。
- 新建后台/小程序使用 `fde-delivery` Skill 与版本化底座；存量改动只接入本次必要能力，不借机整库迁移。

## 环境与发布红线

- 生产默认只读；每次部署、重启、迁移与回滚均须明确目标环境授权。提交、推送、构建、部署、验收分开说；推送前核对CI是否会部署，不把Git操作等同于无线上影响。
- 凭据仅在批准的秘密存储中，不读出生产凭据，不写进仓库、文档、日志、截图；真实手机号、订单数据同样不能进入通用产物。
- `main` 是唯一可发布分支；发布单位是 `(项目, commit)`，生产发布使用 `prod-<项目>-<时间>` tag。禁止从历史分支、桌面旧副本构建发布；本地开发测试不等于发布。
- 服务器不是源码副本；代码通过本地 → Git → 既定部署通道，禁止上服务器直接改源码。服务器只允许环境文件、依赖、上传与备份目录有运行差异；环境文件变更也要授权。
- 禁止 `rsync --delete` 覆盖web根、手工 `cp -a` 代替既定部署备份、服务器 `git pull`、`migrate dev` / `migrate reset`。备份使用现有 `deploy/scripts/backup-dist.sh`，发布前先保留当前线上版本。

## 小程序环境不可串线

- 正式构建由运行时 `envVersion` 决定：`release` 用生产，`trial/develop` 用测试。`import.meta.env.PROD` 下忽略 `VITE_API_BASE`，仅开发构建允许注入。
- 发布构建必须通过 `scripts/mp-release-gate.mjs`：在场/时叙 `build:mp-weixin`，轻疗 `build:mp`。测试包禁止上传、提审、发布。
- 改请求层同步跑对应 `env-switch.test.cjs` / `envSwitch.test.mjs`；H5通过不等于微信真机通过，上传不等于体验版/提审/发布。

## 开发与验收

- 先 `git status` 核对已有改动；不同任务用独立工作区。分支用 `<feat|fix|chore|docs|hotfix>/<scope>-<yyyymmdd>`；长期搁置用 `parked/` 并记录负责人/复查日，不创建按系统复制的影子分支。分支清理先取得删除授权。
- 实施中跑相关测试；准备合main/发布时才执行 `scripts/release-check.sh --project <项目>`，需要全量时加 `--full`。只读咨询和通用工具修改不运行五套业务的构建。检查失败不得合main，不跳过钩子或断言。
- 不夹带他人未提交/未发布改动。发布前核对本地、远端与目标环境版本，明确本次全部待发布内容。
- 环境变更收尾给：目标环境｜commit或未提交状态｜构建/CI结论｜探针前后值｜回滚方式｜未验收项。其他任务只给修改、测试、风险和下一步；没有实际证据不能写已生效。

## 云端任务（Cloud Qoder）

- 云任务只使用账号云资源（设置 → 云端：Skills / 连接器 / 记忆）和附件，不自动携带本地工作区与用户级规则文件；长期事实以本仓库文档为准，云任务拿不到仓库时用云 Agent 指令承载约束摘要。
- 项目专属 Skill 源码在 `tooling/fde-kit/skills/`，仓库与本地用户目录各一份，不随任务删除或移动；打包与云端上传清单见 `tooling/fde-kit/README.md`。
- 生产凭据、真实用户数据不得进入云 Skill、云记忆或云任务附件。
