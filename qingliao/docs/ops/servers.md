# 服务器与部署信息清单

> **2026-11-17 时效说明**：轻疗测试环境已从 121.40 搬到 **8.133.6.18**，域名由 `mall-test.fullyu.cn` 改为 **`test-cityretreat.fullyu.cn`**；管理后台从 `/mall-admin/` 移到站点根，商城 H5 移到 `/h5/`。本文下文若仍写 121.40 / mall-test，按此口径理解。

> 用途：新会话/新同事接手时，不必再翻聊天记录。**只记主机、路径、端口、库名；密码不写在这里**。
> 最后核对：2026-11-17（改名后四个入口实测：站点根 `/`、`/api`、`/h5/`、`/game/` 均 200；`mall-test.fullyu.cn` 公网 DNS 已无记录）

## 1. 主机一览

| 主机 | 角色 | 依据 |
|---|---|---|
| `8.133.6.18`（`test-cityretreat.fullyu.cn`） | **轻疗测试环境**（2026-11-17 从 121.40 整栈搬来，域名同日由 `mall-test` 改名） | `/opt/fullyu-mall-test`：后端 19929、管理后台 `admin-dist` 占站点根、H5 在 `/h5/` |
| `47.111.136.49`（私网 `172.19.180.137`） | Redis + RabbitMQ；同机跑 CRM | `application-prod.yml`、`docs/crm-integration.md` |
| `120.55.36.3` | **生产应用机**，jar 在 `/server/java/fully/`，端口 9929，nginx 在 `/etc/nginx/conf.d/fully.conf`；启动只走 `start-120.sh`（JDK8 + `/etc/fullyu/qingliao.env` + redis 密码） | 2026-11-17 00:22 由 8.133.6.18 迁入；11-19 实测主机名 `iZbp177ate42gwpx7r8zczZ`，站点根 `/server/www/fully/dist`。**8.133.6.18 现在是纯测试机，别再把生产发到它上面**（`deploy-prod.sh` 已默认 120.55.36.3 并带身份校验） |

本机已配 `~/.ssh/config` 的 `Host test-cityretreat` → `8.133.6.18`（原 `Host mall-test` 指 121.40，11-17 随环境搬迁改名）。

## 2. 测试机（8.133.6.18；2026-11-17 前在 121.40.119.57，下文路径未变）

| 项 | 值 |
|---|---|
| 源码（rsync 自本机） | `/opt/fullyu-mall-test/src/tou-mall-server` |
| jar | `src/tou-mall-server/mall-admin/target/mall-admin-1.0-SNAPSHOT.jar` |
| 启动脚本 | `/opt/fullyu-mall-test/start-backend.sh`（`--spring.profiles.active=test`，端口 **19929**） |
| 端口守卫 | 启动前结束占着 19929 的野进程：`/opt/fullyu-mall-test/free-port.sh`（源 `scripts/systemd/free-port.sh`）+ systemd drop-in `mall-test.service.d/10-free-port.conf`。没有它时手工 setsid 起的旧进程会让 `systemctl restart` 静默失败、服务一直跑旧包（2026-11-18 事故） |
| 服务器 JDK/Maven | `/usr/bin/java` 17.0.12、`/usr/bin/mvn` |
| 环境变量 | `crm.env`(600)、`.env`、`.rds.cnf`；启动脚本里 `INCENTIVE_TEAM_CERT_ENABLED=true`、`-Duser.timezone=Asia/Shanghai`（2026-11-13 补，之前每次巡检都在报缺这个参数） |
| 看护 | `bin/backend-guard.sh`，root crontab `*/2 * * * *`：进程没了就拉起，日志 `logs/backend-guard.log`；发布期间靠 `$APP_DIR/.deploy.lock` 避让 |
| 后台前端 | `admin-dist/`，nginx 占**站点根** `/`（11-17 前是 `/mall-admin/`）；商城 H5 在 `/h5/`，游戏在 `/game/`；SPA 用 no-cache + 带哈希 bundle，改域名后不会再出现旧 JS 被缓存的问题 |
| 小程序 | `apps/miniprogram`，`utils/appConfig.js` 里测试域名 `https://test-cityretreat.fullyu.cn`（11-17 统一，旧 `mall-test` 已从包内清除）；AppID `wxeb4e8a99b7eeebf8`，开发版最新 **1.0.22**（会员卡入口未登录直达登录页） |
| 备份 | `backup/deploy-<时间戳>/`、`backup/jar-*.jar` |
| 日志 | `logs/app.log` |
| Jenkins | `/var/jenkins`，job：`Full愈大会员后端部署`、`Full愈大会员管理端前端部署` |

## 3. 数据库 / 中间件

| 项 | 值 |
|---|---|
| RDS | `rm-bp127cdsipvc7dtseno.mysql.rds.aliyuncs.com:3306` |
| 库 | `tou_mall_test`（测试）、`tou_mall_current`（生产）、`tou_mall_demo`（dev 默认） |
| Redis / RabbitMQ | `47.111.136.49` |
| CRM | `47.111.136.49`，systemd `fullyu-crm`，私网 `172.19.180.137:8898`，数据 `/opt/fullyu-crm/data/crm.db` |

## 4. 发布

```bash
cd tou-mall-server
./scripts/deploy-test.sh              # rsync → 停应用 → 服务器打包 → 启动 → 健康检查（实测约 3 分钟）
./scripts/deploy-test.sh --with-web   # 后端 + 管理端前端：本机 npm run build:test → 备份 admin-dist → rsync → 首页校验
./scripts/deploy-test.sh --status     # 只看 jar 时间/进程/端口/开关/前端静态文件
```

不经过 GitHub。2026-11-11 实测跑通：备份 → TERM 强杀 → `build-exit: 0` → 54s 就绪 → 实例数 1。
`--with-web` 需本机有 `tou-mall-admin-web/node_modules`（缺了会提示 `npm ci`），前端产物走 `BASE_API=/api`（同源，不再烧域名），回滚包在 `backup/deploy-<时间戳>/admin-dist.tgz`。

脚本自带中断兜底（2026-11-13 补）：只要走到「已停应用」，后续任何一步失败或 Ctrl-C 都会自动恢复
`backup/deploy-<时间戳>/` 里的旧 jar 并重新拉起，健康检查 200 后才退出（实测中断后 2 分钟内自愈）。

### 4.1 2026-11-17 域名统一发布（mall-test → test-cityretreat）

| 项 | 结果 |
|---|---|
| 服务器 nginx | `server_name test-cityretreat.fullyu.cn`；旧 `mall-test` server 块已删；后台从 `/mall-admin/` 移到站点根，旧路径留 301 |
| 后端 | 19929 重启，`crm.env` 的 `CRM_BASE_URL` / `BRAND_CRM_BASE_URL` 指向新域名；仅本地/内网监听，外网走 nginx 反代 |
| 管理端前端 | 同源重建后覆盖 `admin-dist/`（16:21），回滚包 `backup/admin-dist-pre-rename-20261117-1621.tgz`；`index.html` 引相对路径 `./static/js/app.<hash>.js`，所以根路径和子路径都能用 |
| 小程序 | `utils/appConfig.js` 改新域名 → 重建 mp-weixin → 开发版 **1.0.18** 上传（1.1 MB）；包内 `grep -r mall-test` = 0 命中 |
| H5 / game | `/opt/fullyu-mall-test/h5`、`game` 两份产物里 `mall-test` 与 `test-cityretreat` 都是 0 命中（全走相对 `/api`），不需要再为改域名重新构建 |
| 验收 | `https://test-cityretreat.fullyu.cn/` `/api/shop/authorized` `/h5/` `/game/` 均 200；`dig @223.5.5.5 mall-test.fullyu.cn` 空（域名已不再解析） |

### 4.2 2026-11-29 19:27 生产发布：前台手工加钟按折扣价落库

| 项 | 结果 |
|---|---|
| 内容 | 前台手工建的加钟单不再一律挂原价：原单享会员价则继承原单费率，否则在「原单折扣 / 门店通用折扣」里取低（新客折扣仍不参与）；建单与结算页共用 `resolveAddServiceDiscountCandidate()`，两处口径不再漂移。原因单 53612（门店 8 / 30 分钟 / 198 元原价）按配置应为 177 |
| commit | `8a7ef0b`（分支 `feat/shift-preset-20261125`，含同期接待队列/排班可预约改动，未合 main） |
| jar | sha256 `df5e2df4…`，311.7 MB；`deploy-prod.sh` 走完 preflight GO / 库快照 / 上传校验 / 停换起 / 冒烟 4 项全 PASS，`HEALTH_OK` |
| 回滚 | `120.55.36.3:/server/java/fully/backup/20261129-192728/`（旧 jar sha `22847f10…`）；库快照 `test-cityretreat:/opt/fullyu-mall-backups/db/tou_mall_current-20261129T112556Z.sql.gz` |
| 未做 | 管理端前端 dist 未发（`tou-mall-admin-web` 的加钟打烊顺延/改派提示仍是工作区改动）；`scripts/release-tag.sh` 要求 main 且工作区干净，本次未打 tag |

### 4.3 2026-11-29 23:14 生产重发：产物回到 main，补回结算明细文案

| 项 | 结果 |
|---|---|
| 起因 | 19:27 那次发的是分支 tip `8a7ef0b`，不含 main 上的 `b6e56b1` → 现网 jar 里 `基础服务费单价` **0 处**、`基础薪资单价` 3 处，结算明细退回旧文案。检查 11-27 接待队修复未受影响（`ReceptionQueueService` 等文件与 main 内容一致） |
| 基线 | 分支 `feat/shift-preset-20261125` 合 main 得 `75715a0`（0 冲突，仅 `docs/DECISIONS.md` 手工归并），main 快进至该点；再补 `63c5a21`（导出表头 + 配置校验提示统一为「基础服务费单价」）。`8a7ef0b` 的加钟落价与 `f49c836` 的加钟按人开单都在 main 里了 |
| jar | sha256 `7f5c36e2…`，311,745,718 B，`Implementation-Build: 63c5a21`；PID 2506558（23:15:12 起）；tag `prod-qingliao-mall-api-20261129-2314` |
| 变更 | 仅激励中心文案：档位提示、导出 CSV 表头、配置校验提示。无 DDL（未给 `--with-sql`）、无管理端 dist、无小程序 |
| 测试 | 测试环境 23:10 同源发布（`Implementation-Build` 同为 `63c5a21`，`/health` 200）；后端全量 **924 例通过**（1 skipped），`IncentiveExportTest` 17 例含新增表头守卫 |
| 回滚 | `/server/java/fully/backup/20261129-231441/`（旧 jar `df5e2df4…` 即 19:27 的分支包）+ `start-120.sh`；库快照 `test-cityretreat:/opt/fullyu-mall-backups/db/tou_mall_current-20261129T151206Z.sql.gz` |
| 冒烟 | preflight GO（0 FAIL，`PF_DB_HOST=test-cityretreat PF_DB_CNF=/opt/fullyu-mall-test/.rds.cnf`）；`/health`、站点根、`/api/product/list` PASS；新进程 `Unknown column` / `Illegal mix of collations` / `NoClassDefFoundError` 各 0；当日 18 条 ERROR 全属旧进程的微信换号日志 |
| 仍未做 | 管理端 dist 未发：`settings/index.vue` 的「基础薪资单价须在…」校验提示、`BoardDrawer` 的「基础薪资」标签仍是旧词，等前端发布时一并改 |

### 4.4 2026-11-29 23:36 管理端 dist 发布（11-23 以来首次）

| 项 | 结果 |
|---|---|
| 基线 | `505f36b`（main）；上一版 dist `5025d02`（11-23 14:57，`builtAt 2026-11-23T14:57:01Z`） |
| 内容 | 三个提交：`cb9be83` CRM 卡同步接口（`api/memberCard.js`，按钮仍未做）、`f49c836` 加钟按人开单 + 打烊顺延/改派提示、`51f8573` 请假列表「当前审批人」列 |
| 出包 | `release-dist.mjs --env prod`：标记 **17/17**，入口 `app.ef9181b8ca8a30c57273.js`（与旧版同名，改动落在懒加载 chunk），包 sha256 `d6b07179…` |
| 测试环境 | 23:34 发 `/opt/fullyu-mall-test/admin-dist`（`--env test`，`BASE_API=/api`，入口 `app.9b3b9681…`）；`/` 200、`build-info.json` 回读 `commit 505f36b`；新 chunk 含「加钟」「当前审批人」。回滚包 `backup/deploy-20261129-2334/admin-dist.tgz` |
| 生产 | 先 `tar czf /server/www/fully/dist.bak-20261129-2336.tgz dist`（7.7 MB），再 tar 覆盖（不删旧 chunk，缓存旧 HTML 不白屏）；`/`、入口 `app.ef9181b8…`、新 chunk `36.eb524688…` 均 200，`build-info.json` 回读 `commit 505f36b` / `env prod` |
| 回滚 | `ssh root@120.55.36.3 "cd /server/www/fully && rm -rf dist && tar xzf dist.bak-20261129-2336.tgz"` |
| 说明 | 11-24「管理端 dist 不换」的结论仅对那一次发版有效，本轮已换；`settings/index.vue` 配置页的「基础薪资」命名保持原样（11-24 决定只改结算明细的档位提示文案） |

### 4.5 2026-12-01 09:16 测试环境管理端 dist 发布：结算单行内调整服务费 + 总助劳务服务费设置

| 项 | 结果 |
|---|---|
| 基线 | `ae53b15`（main，含 `091dba6`）；上一版测试 dist `505f36b`（11-29 23:34） |
| 内容 | 月度结算草稿行新增「调整」按钮，复用劳务服务费调整弹窗/接口（预填门店+疗愈师+月份，仅超管/总助/财务/admin 可见）；`2026-12-01-salary-set-grant-assistant.sql` 把 salarySet 菜单授权给总助 |
| 出包 | `release-dist.mjs --env test`：标记 **19/19**，入口 `app.816b5d8a2822b0d28878.js`，包 sha256 `2d07f3cb…`（6.6 MB） |
| 测试环境 | tar 覆盖 `/opt/fullyu-mall-test/admin-dist`（不删旧 chunk）；回滚包 `backup/deploy-20261201-0916/admin-dist.tgz` |
| SQL | `tou_mall_test` 执行 `2026-12-01-salary-set-grant-assistant.sql`，关系行 role 11（总助）→ menu 132（salarySet），重跑仍 1 行（幂等） |
| 验收 | `/` 200；`build-info.json` 回读 `commit ae53b15` / `env test`；chunk `40.e8dfe86d427df14a028a.js` 200 且含新提示文案；以总助账号 `13661804647` 调 `/admin/info` 返回 `roles ['总助']`、menus 含 `salarySet`（18 项） |
| 生产 | **未发**：前端 dist 与 SQL 生产版（`sql/prod/2026-12-01-salary-set-grant-assistant.sql`）均待授权 |
| 回滚 | `ssh root@8.133.6.18 "cd /opt/fullyu-mall-test && rm -rf admin-dist && tar xzf backup/deploy-20261201-0916/admin-dist.tgz"` |

## 5. 四个真实故障（脚本已堵住）

| 故障 | 现象 | 根因 |
|---|---|---|
| 边跑边就地 `mvn package` | 随机接口 500，日志 `NoClassDefFoundError: ModelAndViewDefiningException`（实测 `/shop/list`） | jar 被替换后运行中的 JVM 懒加载类失败 → 先停应用再打包 |
| 旧进程杀不掉 | 两个 JVM 并存、定时任务重复 | `-Dfullyu.test-mode` 下 SIGTERM 无效 → TERM 15s 后 `kill -9` |
| `pgrep -f 'mall-admin...jar'` | 误杀自己的 ssh 会话 | 命令行含 jar 名的 shell 也被匹配 → 改用 `ps -C java` 再按 jar 名过滤 |
| **停完没起来** | 2026-11-13 20:54 发布中断，后端停到 21:37，全站 502 持续 40 分钟；只有 `brand-crm-watch.sh` 21:07 那条「轻疗进程不存在」报警 | 停服和启动之间没有任何保护 ⇒ `deploy-test.sh` 加了 EXIT trap（`PHASE=stopped` 失败→恢复备份 jar 并拉起；`PHASE=started` 失败→回滚 `admin-dist`）；另有 `bin/backend-guard.sh` 每 2 分钟兜底 |

**拉起后端必须二次 fork**：`setsid --fork nohup ... &`（并 `9>&-` 关掉看护的 flock fd）。
普通 `&` 或前台执行时，JVM 是脚本的子进程，bash 退出会一直等它 ⇒ ssh 通道不关闭、
`deploy-test.sh`/cron 看护双双挂死，flock 也一直被占（2026-11-13 实测卡了 8 分钟才发现）。

另有：Jenkins 若有 GitHub 触发的流水线在跑，会与手动发布争同一个 jar，发布前先 `--status` 看"构建中"。
（2026-11-11 核查：`jenkins.fullyu.cn` 返回 502，测试机上的 remoting agent 未连上控制器、无在跑的 mvn，两个部署 job 当前不会触发。）

## 6. 测试基线

`mvn -pl mall-admin -am -DskipTests=false -Dtest='!OssServiceImplTest' test`：**614 用例 0 失败**（2026-11-11 修复了 `SalaryRecordAccessTest` 3 个红用例；`AdminNoticePortalCryptoTest` 已自行恢复绿）。绝不跑 `OssServiceImplTest`（会访问真实 OSS）。

## 7. 风险项

`服务单项目说明.md:115-126` **明文写着两台机器的 root 密码**，含 `8.133.6.18`（主服务）。建议挪到服务器 `*.env`(600) 或个人密码管理器，仓库只留主机+路径，改密后同步更新该文件。