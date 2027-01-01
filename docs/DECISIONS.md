# 决策记录

格式：`YYYY-MM-DD 决定：X（原因 Y，不要再讨论）`

**2026-12-07 决定：在场老师合作结算本轮仅测试环境（fullyu_test），不推 main、不触发生产 CI。**

用户确认：每课固定课费与联合招生分成二选一（课程优先、老师默认其次），渠道费独立叠加。首次注册限在场新用户；首次实付大于零的正式课订单永久锁定，首单全退冲回佣金，不释放首单资格。净收入=确认收入−固定课费−联合招生分成−渠道费，直接成本仅用于分成基数，不另设课程贡献利润。默认分成50%、渠道20%，规则版本化且金额计算保留快照。直接成本未确认时分成挂起，已成功退款才冲减，未决退款挂待核对；已关账月不改写。北京时间自然月，次月15日生成应结账单，不自动打款。评价默认教学质量、课程内容、环境体验、服务态度四维1–5分等权。

执行顺序：独立worktree与测试连接核验 → 计算器/约束测试 → 增量模型和迁移 → 推荐归因/费用明细/月结 → 既有后台与导师/学员页面接入 → MySQL集成/构建/界面验证 → 测试库及前后端快照、增量迁移、测试部署、验收。禁止复制生产数据、调用真实支付或修改生产配置。

2026-12-07 验证记录：仅测试机 8.133.6.18 / fullyu_test 已执行增量迁移（9张费用/评价版本表、评价2列、财务分类1列、首单不可释放更新触发器及默认配置）。迁移前备份 `/opt/presence-test/backups/teacher-fees-before-20261207-211016.sql.gz`，SHA-256 `5e8f62c202edae9ddc51eaf9bf64683b0f7a61212d728ef5c5e1f35c544c3c50`，gzip校验通过；未做整库恢复演练，禁止直接覆盖后来测试数据。迁移SQL不可整份重跑。

最终串行回归7套45项通过（111.902秒），包括真实MySQL费用/归因/跨月冲减、财务500−150=350不二扣成本、HTTP权限和老师范围、并发确认幂等、关账保护、支付/候补、评价及导师门户；后端、后台、H5、微信小程序构建及类型检查通过，环境回归5/5与小程序发布包闸门通过。并发确认曾复现确认人覆盖，改为共享行锁事务重查后完整回归通过。未调用真实支付。

2026-12-07 21:40 部署记录：已生效（测试环境能直接看到）。用户补充明确授权“本地产物走测试直发、不推main、不触发生产CI”。复核 `deploy/scripts/deploy-test-env.sh` 接受 `--server/--admin` 且没有分支校验；`release-check.sh` 96–118行允许合规分支，145–148行已有 `--allow-dirty`，原样使用后8项通过、2项未提交状态警告。此前将main-only总则当技术阻断的判断已纠正；未修改任何校验、CI、测试env或nginx，也没执行脚本打印的推main建议。

版本 `teacher-fees-20261207-test-v1`：仍在 `feat/presence-teacher-20261207`，基线 f55bcb021bedae6b1d6d78bc18b73915b69db38f + 未提交42个文件；没有新增commit、推送或合并。发现本地基线包含另一轮尚未发测试的财务驾驶舱产物，因此只发17个本次后端源码对应增量，后台排除finance-dashboard目录；74个无关模块文件保持原hash。测试schema与开发基线原schema一致；9表/3列/触发器已存在，未重跑DDL；更新测试schema与Linux Prisma Client，实际连接确认fullyu_test。仅重启systemd的presence-test（21:40:12），没有操作PM2或生产。H5部署在后台静态根mp/，同源/api，不改nginx，不上传微信包。

生效证据：health 200；teacher-fees从404变为未登录401、授权访问200；trainer-portal/fees未登录401；reviews/dimensions从404变200。后台/与H5/mp/均200，480个部署文件指纹一致；入口JS/CSS及4个新结算/评价动态模块HTTP200。浏览器实际加载后台登录页和老师门户登录页，无console error；面板不可见，未完成登录后点击和截图，微信真机未验。测试课次/流水/账单当前均0，需按试用步骤配置；没创建账号、权限或真实支付。历史小时结算与新课次切换、关账与业务变化同刻压力测试仍未覆盖。

备份：`/opt/presence-test/backups/teacher-fees-20261207-test-v1-app-before.tar.gz`（SHA256 7d5a38c8b924726c257d204d4375a4149f44c77472a2bcfefc0b1705e0f9b52e；2921文件解包恢复校验一致）；数据库另备份 `teacher-fees-20261207-test-v1-db-before.sql.gz`（SHA256 76ad70aec0d94ce7e7486fcd91a994f76e8a95dce4a73de18f58669453c421df；仅gzip校验，未恢复数据库）。本地产物/源码归档/验收JSON/不删除文件的回滚脚本：主工作区 `qa/teacher-fees-20261207-test-v1/`；完整中文报告 `qa/presence-teacher-20261207-report.html`。回滚仅恢复测试应用并保留新增表列，不直接整库覆盖。后续main发布可能覆盖这批未提交功能，入库安排仍未执行。

---

**2026-11-23 决定：前端统一 Vue 3 + TS + Vite（后台 Ant Design Vue，小程序 uni-app），后端 NestJS + Prisma。**

原因：三个小程序已是 uni-app + Vue 3、在场后台已是 Vue 3，改造成本最小；一套语言覆盖小程序 + H5 + 后台 + 服务端。细则见 `docs/前端技术规范.md`。不要再讨论是否改用 React。

---

**2026-11-23 决定：时叙后台保持 React，不做框架迁移、不并入 CRM 平台。**

原因：约 13,300 行（AdminApp 7,483 / StoreApp 3,541）、26 个导航项、门店每天在用、页面级测试为零。与其它系统的衔接全部发生在服务端（`shixu/apps/server/src/crm/crm.client.ts` 调 CRM `/api/external/*`，HMAC 签名），前端框架对互通零影响。统一技术栈的收益小于门店回归风险。

重新评估的触发条件（满足任一才启动）：
1. 要做跨后台统一账号 / 单点登录；
2. 时叙后台要接入平台进销存（现在只有自己的 `Stock` 简版）；
3. 团队只剩 Vue 人手。

真要动时，第一步是 React 内部按导航项拆文件（框架不动），不是整体重写。

---

**2026-11-23 决定：CRM 后台按平台壳方案换壳，成为中后台平台（CRM 只是其中一个模块）。**

顺序：阶段 0 起 Vue 3 壳（登录/布局/菜单装配/权限指令/请求层）→ 阶段 1 迁 CRM 16 个页面（API 零改动）→ 阶段 2 补平台能力（权限表化、组织门店主数据、dataScope）→ 阶段 3 起搬进销存。旧零构建后台保留一个版本周期用于回滚。

---

**2026-11-24 决定：CRM 是会员卡唯一真源，轻疗本地权益表只做可查询投影；不做前台完整信息页。**

原因：顾客身份、卡期、退款状态和权益归属必须统一，避免轻疗与 CRM 各自计算出不同结论。轻疗以 `crm_card_id` 幂等回填与增量同步，进程首轮全量、之后每小时回看两天；同步失败不推进水位、不合成会员权益，失败只影响同步而不阻塞排班看板。畅练附赠卡停止新发，历史 `FY_BUNDLE` 数据保留兼容；赠卡与付费卡权益一致。

---

**2026-11-24 决定：会员卡同步与三端分享菜单先同步 `main` 并上传小程序开发版，生产留待当晚随其他需求统一上线。**

原因：用户明确要求暂不单独发布生产；直接推送含 `presence/**` 改动的 `main` 会触发在场生产自动部署，因此本次提交使用 `[skip ci]` 跳过自动部署，只做代码入库和小程序开发版上传。

---

**2026-11-24 记录：三端小程序开发版已上传，生产未发布。**

代码基线 `095d29d`；在场 `2026.11.24.1223`、轻疗 `2026.11.24.1224`、时叙 `2026.11.24.1225`。三个项目的 G0 门禁通过，分享菜单契约测试 12/12、轻疗测试 113/113；在场干净检出的全量旧测试为 74/97，23 条失败均包含在基线 `5e61e88` 的 29 条失败集合中，无新增回归。生产留待当晚随其他需求统一上线。

---

**2026-11-24 复核记录：本轮三端开发版上传以 CLI 回执为准。**

代码基线 `095d29d`（分享实现 `418b45c`）：在场 `2026.11.24.2`（`wxa7572dea26f5f4e4`，978,757 B）、轻疗 `1.0.23.1`（`wxeb4e8a99b7eeebf8`，1,206,532 B）、时叙 `2026.11.24.1`（`wxd9e4e4568d1bc8bb`，953,314 B）。三份源码与产物快照已保存；未设体验版、未提审、未部署生产。上一条记录中的 `2026.11.24.1223/1224/1225` 不是本轮 CLI 回执；本轮未读到公众平台最新版本列表，版本号按仓库记录避让，真机右上角菜单仍待验收。

---

**2026-11-24 决定：在场小程序登录页未勾选协议时先弹确认层，“同意并登录”按钮直接发起手机号授权。**

原因：原实现先触发 `getPhoneNumber`、回调后再弹协议确认，顺序与轻疗/时叙相反，也可能在用户确认协议前触发微信隐私授权。未勾选按钮改为普通按钮，确认层同意按钮保留静态 `open-type="getPhoneNumber"`，拒绝不取号、不登录。

---

**2026-11-24 决定：在场登录统一使用“我的”页现有居中弹窗，取消独立登录大页与冷启动强制跳转；点“手机号一键登录”后先弹第二层居中协议确认卡，点“同意并登录”直接发起微信取号。**

原因：独立登录页和冷启动强制跳转让游客一进小程序就被打断，不符合现有产品入口。用户已确认采用居中紧凑确认卡方案；协议闸门必须发生在 `getPhoneNumber` 之前，拒绝、关闭或点“暂不”均不得取号或登录。

---

**2026-11-24 记录：在场登录双层确认开发版 `2026.11.24.5` 已上传；`2026.11.24.4` 因主工作区夹带社区详情页未提交改动作废。**

---

**2026-11-24 决定：CRM 先发、轻疗后发，CRM 的 `member_brand_cards` 索引与轻疗的 `crm_card_id` 一起进生产；管理端 dist 不换。**

原因：轻疗 `BRAND_CRM_ENABLED=1` 已开，新 jar 首轮同步会立刻拉 CRM 卡账本，CRM 没有该路由只会原地重试，所以顺序不能反。管理端唯一改动 `api/memberCard.js` 的 `syncCrmCards()` 全项目无引用（按钮未做），构建产物里没有该串，替换 23 M 静态产物只增加风险。

生产实测 `d40801b`：CRM 22:53 换 dist（health 200，`/api/v1/brand-member/cards` 未签名 401 而非 404），轻疗 23:04 换 jar（`c1c82c17…`，311,705,184 B，PID 1791419），23:17 定时轮 `新增 8、跳过 0、失败 0`，`c_customer_member_card` 0 → 8 行。轻疗生产表在发前是空的，所以 DDL 与回填零风险；风险点全在"同步打开后首次全量会不会凭空造卡"——实测 8 张卡都对应真实客户且带手机号，没有幻影卡。标签 `prod-crm-20261124-2253`、`prod-qingliao-mall-api-20261124-2304`。

干净 detached worktree 仅包含本次 6 个登录文件改动，构建包 973,467 B，AppID `wxa7572dea26f5f4e4`。登录专项 16/16、`vue-tsc --noEmit`、测试环境小程序构建均通过；未设体验版、未提审、未部署生产。

---

**2026-11-24 复核记录：干净开发版冷启动实测进入首页，旧登录页来自旧产物或旧预览入口。**

15:21 在开发者工具单独打开干净产物后，模拟器日志依次为 `App onLaunch` → `page pages/index/index onLoad/onShow/onRouteDone`，本次启动无 `reLaunch`、`redirectTo` 或 `pages/login/index`；关闭的仅是该干净项目窗口。此前主工作区产物仍注册独立登录页并在 11:53 的日志中于首页后跳转，开发者工具工作区也仍指向该旧产物。15:02 上传的 `2026.11.24.5` 预览二维码使用同一干净包；真机须完全终止小程序后从新二维码冷启动，扫旧码、恢复“我的”页或带待领会员码场景不按普通首页冷启动验收。

---

**2026-11-24 决定：在场协议确认卡移出 `BottomSheet` 的 actions 插槽，改为页面根节点下的兄弟节点并稳定覆盖登录弹窗。**

原因：真机截图显示协议遮罩嵌在登录弹窗插槽内时，与 `BottomSheet` 自身遮罩互相影响。现将协议遮罩排在 `BottomSheet` 之后，`z-index` 从 20 提升至 2100（登录遮罩为 2000），并阻止底层触摸滚动；新增结构回归测试，防止再次嵌回插槽。

---

**2026-11-24 记录：在场登录层级修复开发版 `2026.11.24.6` 已上传，真机验收待用户完成。**

上传源码为 `/tmp/fullyu-presence-login-consent-20261124` 干净 detached worktree（基线 `e1c5bfc` + 6 个登录文件改动），未夹带主工作区其他会话修改。登录专项 17/17、`vue-tsc --noEmit`、`build:mp-weixin:test` 均通过；开发者工具实测协议遮罩固定覆盖 390×844 视口、协议卡完整位于遮罩内，“暂不”和关闭仅退出第二层。验证截图 SHA-256 为 `3da41baad9119fbc67d06b8c028c826cd2ec3aef33c62764bddc03ead4c7fb3f`。CLI 上传回执为 AppID `wxa7572dea26f5f4e4`、973,490 B；新预览码为 `/Users/th/Desktop/presence-login-layer-fixed-preview-20261124-v6.png`（SHA-256 `44a9b31e88afd40ee315eb1c86f1735c7182e80a60531e0fbdf2ef2f791184cd`），与旧 `presence-homepage-first-preview-v6.png` 内容不同，旧码仍是 `2026.11.24.5`，不要用于本次验收。快照为 `/Users/th/Desktop/_releases/presence/20261124-155555-v2026.11.24.6`；manifest 的 `dirty_files: 15` 是主工作区状态，不代表上传范围。未设体验版、未提审、未部署生产、未提交、未推送。

---

**2026-11-24 决定：疗愈师结算明细中的“基础薪资单价”统一改为“基础服务费单价”。**

原因：灵活用工口径使用服务费表述，避免薪资语义；仅修改页面生成的档位提示文案，不改计价字段、金额或规则。

---

**2026-11-24 记录：轻疗“基础服务费单价”文案已发布测试环境，生产留待晚间统一发布。**

代码基线 `b6e56b18ce7ca9063da7434332f7f5199e76d8a7`，测试标签 `test-qingliao-mall-20261124-1624`。测试机 `mall-test` 已完成 SQL 对账、旧 jar 备份、部署与健康检查；运行 jar 内 `Implementation-Build` 为该 commit，`/api/incentive/dashboard` 实测返回 13 条“基础服务费单价”提示、0 条“基础薪资单价”提示。上一版测试 jar 保留在 `/opt/fullyu-mall-test/backup/deploy-20261124-1610/`。本轮未部署生产。

---

**2026-11-27 决定：接待单派单只看接待队队序；占位接待也算一轮，顾客到店那张单由挂着占位岗的人来接。**

原因：店里反馈「接待单没按轮牌走，固定两个人来回（莎莎→别人→莎莎）」。两个原因叠加：① `ReceptionScheduled` 每 15 分钟补的占位接待以前显式 `is_update_sort=0` 且不推队，队首永远不动，空岗一结束下一张还是他；② `OrderDetailService#buildReceptionDetailList` 在队序之上又按「这一小段窗口里接待单数量」排了一次，刚下接待岗的人窗口里已经数不到他的单，又被拉回队首。现在：占位接待只推接待队一轮（不挂排班行、不算真接待、不吃值班意向），真实接待单只在队序上取人（`ReceptionQueueService#queueFirstOrder`）；前台开单时这段的占位单作废（明细删、订单取消、推出去的那一轮还回去），谁挂着占位岗谁接这张单，净效果仍是一轮；改期/换人重建前先按明细回位（`releaseReceptionTurns`），避免同一单改两次到店时间被多退两位。守卫测试 `ReceptionQueueReceptionPickOrderTest`；服务单队与看板接待数口径都不动。

---

**2026-11-30 记录：时叙小程序开发版 `2026.11.30.1` 已上传，线上仍未发布。**

本版从 `origin/main`（`0c9b2df`，mp 源码 tip `0d25714`）干净 worktree 重打，含 11-24 之后未上传的 4 个定位/坐标提交（`85d2307`、`f004cfe`、`12550bb`、`0d25714`）；`env-switch.test.cjs` 5/5、`mp-release-gate` 通过；AppID `wxd9e4e4568d1bc8bb`，953,484 B；产物快照 `~/Desktop/_releases/shixu/20261130-121520-v2026.11.30.1`，上一开发版为 `2026.11.24.1`。仓库记录显示时叙小程序此前各版均「未提审、未发布」；本次同样未设体验版、未提审、未发布线上，需公众平台手动完成体验版 → 提审 → 发布。

---

**2026-11-29 决定：生产 jar 只能从 `main` 重打；分支直发会把 main 上的修复悄悄盖掉。**

原因：11-29 19:27 那次发的是分支 tip `8a7ef0b`（未合 main），它不含 11-24 的 `b6e56b1`，现网结算明细直接退回「基础薪资单价」，而 `servers.md` 只记了"未合 main、未打 tag"，没有任何机制拦住。现在分支已合回 main（`75715a0`，快进无冲突），main tip `63c5a21` 重打并于 23:14 换上生产，jar 内旧词 0 处。另记两条教训：① `pom.xml` 的 `skipTests` 默认 true，`mvn test` 不加 `-DskipTests=false` 是假绿；② `deploy-prod.sh` 在 `set -u` + bash 3.2 下空数组展开会报 unbound，必须带 `PF_DB_HOST=test-cityretreat PF_DB_CNF=/opt/fullyu-mall-test/.rds.cnf` 走库检查，别直接 `--skip-preflight`。

---

**2026-11-30 决定：时叙西岸店取餐位置固定为已印刷桌签的 8 个（吧台01、吧台02、窗边01–06），后台导出/打印桌签前必须先保存门店配置。**

原因：11-28 调整座位后导出了 8 张桌签并已送印，但生产库从未保存过这 8 个位置——当天后台发出了导出却没有发出保存请求（nginx 14 天 PATCH `/api/admin/stores` 为 0 条，`logs` 无「更新门店配置」，11-27～11-30 每日备份里 `stores.sh` 全是 12 个默认值），页面刷新即回到默认列表。桌签二维码内容是「门店ID|位置名」，位置名一变实物码就作废或下单被拒（`orders.service` 校验 seat 必须在本店列表）。现已把生产与测试 `stores.sh.positions_json` 恢复为上述 8 个并补审计日志；后台导出桌签改为「有未保存改动时禁止导出」，`seed-data.ts` 与 `deploy/apply-store-launch-data.cjs` 的西岸店默认位置同步改为 8 个，防止重跑脚本再次冲掉。

---

**2026-11-30 决定：员工是排班/工时/结算的主数据，登录账号只是可选绑定；离职即停号且不可恢复。**

原因：此前员工=账号，员工离职只能停号，但历史班次仍指向该账号，店长无法把人从排班里摘掉。现在新增 `employees`（姓名/花名/身份证/银行卡/尺码/证件照/状态）与一次性入职邀请：手机自助填表 → 待审核 → 在职/暂挂/离职。排班、工时、月报、结算优先按 `employeeId`，旧 `userId` 列保留只做历史回退；只有「在职」进入班表，暂挂可登录但不可排班，离职会停用绑定账号并把 `tokenVersion` +1、可选清未来班次，状态不可改回，需重新走入职。审核要能核对证件，权限与「看证件」一致（`hr:sensitive`，财务/超管）；店长持 `hr:edit` 做邀请与状态维护。身份证/银行卡只存 AES-256-GCM 密文并用 HMAC 盲索引查重，列表只出脱敏值；证件照落私有目录，仅经鉴权接口流式返回（`no-store`）。花名全品牌唯一。生产环境启动强制要求 `EMPLOYEE_PII_KEY`（32 字节 base64），部署前必须先写进生产 env 并归档到 `~/.fullyu-secrets`；换 key 会导致存量密文解不开（页面脱敏位留空，不阻塞打开）。

---

**2026-11-30 决定：时叙员工管理已上测试与生产（commit `26340d2`，tag `prod-shixu-20261130-1610`），DDL 均手工执行，生产 PII 密钥已生成并归档。**

原因/事实：① 测试 `test-teahour.fullyu.cn`（8.133，库 `teahour_test`）先备份（`/root/backups/shixu-test-db-20261130-155531.sql.gz` 等），再执行 `20261130120000_employee_management/migration.sql`（MySQL 方言，禁止走 prisma migrate），回填 3 名员工、13 条班次；实测新入职提交 201、身份证/银行卡落库为密文、证件照入 `private-uploads`，冒烟数据已删除。② 生产 `teahour.fullyu.cn`（121.40，RDS `teahour`）备份 38 表（`shixu-prod-db-20261130-160811.sql.gz`，RDS 账号无 RELOAD，dump 需 `--skip-lock-tables --no-tablespaces`），env 备份 `shixu-prod-api-env-20261130-160729.bak`；写入 `EMPLOYEE_PII_KEY`（32 字节 base64）并归档 `~/.fullyu-secrets/shixu-employee-pii-key-prod-20261130.txt`；DDL 回填 4 名员工、62 条班次。③ 两台都需同步新 `schema.prisma` 后跑 `prisma generate`，否则运行时没有 employee 模型；`prisma generate` 以 root 跑会把 query engine 留成 `751 root:root`，`teahour` 用户 dlopen 报 Permission denied（生产首启崩过），需 `chown teahour` + `chmod 755`。④ 测试环境（NODE_ENV=staging）继续用内置开发 PII 密钥；若日后给测试配正式 key，旧的测试密文会解不开。回滚只回 dist + schema.prisma 并重启即可——本次 DDL 全部是新增表/可空列，旧代码不受影响。

---

**2026-11-30 决定：时叙员工模块面向用户的文案统一改「灵活用工」口径，内部标识不动。**

映射：员工→合作者；入职→合作登记/合作邀请；在职→合作中；暂挂→暂停合作；离职→已结束合作；工资→服务费；入职日期→加入日期。覆盖后台菜单/页面/统计/CSV 表头、H5 合作登记页、服务端提示、操作记录 action 与共享权限名称（模块「灵活用工」，权限「合作者名册与合作登记 / 邀请合作与资料维护」）。不改：`employees` 表、`Employee*` 类型、`EMPLOYEE_PII_KEY`、接口路径、测试用例名；`expense.ts` 中 `['人力','人工','工资','薪酬','员工',…]` 别名保留，仅用于旧数据归类，不出现在界面。原因：伙伴均为灵活用工，雇佣类词汇有合规风险。

---

**2026-11-30 决定：营业台「帮客人点单」改为单屏左右两栏独立滚动，随员工管理版上测试与生产（commit `dec9f4b`，tag `test-shixu-20261130-1640` / `prod-shixu-20261130-1640`）。**

原因：右侧收银 `.cart-panel` 是 `position: sticky` 且高度随菜品数增长，29 个商品时面板比视口高，滚过 top 后被钉住、底部的「收款」按钮永远进不了视口，前台表现为"卡住滑不下去"。修复只在 ≥1081px 生效：`main` 变 `height:100dvh; overflow:hidden` 的 flex 列，菜单面板和收银面板各自 `overflow-y:auto; overscroll-behavior:contain`；≤1080px 维持原单列整页滚动。改动 3 个文件（StoreApp/StaffShell/app-parity.css，+52/-2），无接口与数据变更，服务端不重发。发布产物 `index-DUkHyse-.js`/`index-CXamBmXS.css`，两台覆盖前均已备份 dist（`/root/backups/shixu-admin-dist-20261130-1640.tar.gz`），回滚=解包该 tarball 覆盖回去。

---

**2026-11-30 决定：轻疗后台礼品卡新增「收款」（收款即发放），已发测试环境（commit `89bafa3`，未发生产）。**

原因：礼品卡此前只有发放/失效，实收与预收台账两条线不闭合。现在操作列按收款状态给「收款 / 继续收款 / 补记收款」：金额默认面值可改、只收一次；支付宝/微信走常规订单同一条汇付码链路（R 前缀收款单、`/order/payed/info` 轮询、`wx.html` 落地页），扫码成功自动把「待发放」卡置为「待领取」并写预收台账 `DISTRIBUTE`；银行转账按到账日期（默认今天、可补过去、不可未来）直接落 `PAID`。已发放/已领取的旧卡允许补记收款（只记资金、不改卡状态）；金额不符、卡已失效、同卡重复支付一律转 `REVIEW` 人工核对，不自动退款；待核对只能人工作废。有 `PENDING/REVIEW` 收款时禁止失效卡。测试服 `-Dfullyu.test-mode=true` 下不发起真实支付，前端给「模拟支付成功」按钮；真实小额演练需另授权。新表 `s_gift_card_payment` 只在 `tou_mall_test` 建（sql/2026-11-30-gift-card-payment.sql 带库名守卫），旧代码不读该表，回滚只需恢复 jar/前端、删表可选。测试环境端到端冒烟已过：卡 210（门店1）扫码模拟支付后 1→2 且台账 +1000；卡 272（门店8，已领取）补记收款 1000 且状态不变。

---

**2026-11-30 决定：轻疗小程序分享卡统一落首页，旧邀请落地页保留「回到首页」出口；已上传开发版 `1.0.24`，未设体验版（commit `55072d6`）。**

原因：好友点开邀请/订单/预约分享卡会落到没有底部导航、没有返回的邀请页，旧卡无法退出；推荐有礼邀请卡落登录页后，已登录用户点「暂不登录」也因页面栈只有一页退不出去。现在邀请、订单、预约三类分享卡一律落 `/pages/index/index`，推荐有礼的邀请码经本地暂存（`pendingInvitationCode`）到真正登录时再提交，登录成功即清除；旧卡仍会打开 `appointment-share` / `get-share`，两页底部补「回到首页」；登录页无上一页时回首页。礼品卡分享保持落领取页。产物 1,207,520 B，发布门禁通过（release=生产 / trial·develop=测试）；真机右上角菜单分享此前未生效是因为 11-24 的分享修复包一直未切体验版。回滚：体验版切回上一开发版，代码回退本提交即可。

---

**2026-11-30 决定：时叙后台支持管理员直接编辑合作者资料，随灵活用工文案一起上测试与生产（commit `d749ce7`，main `bae0f40`，tag `test-shixu-20261130-1743` / `prod-shixu-20261130-1745`）。**

原因：此前合作者资料只能在合作登记时提交一次，手机号/尺码/门店等错了只能重新邀请。现在后台合作者详情页底部有「编辑资料」（`review/active/suspended` 可用），可改真实姓名、花名、花名英文、手机号、性别、生日、衣服尺码、合作门店；身份证号/银行卡在敏感区单独编辑，仅 `hr:sensitive` 可改，只提交发生变化的字段（审计只记字段名）。服务端逐字段校验：生日与身份证号一致、花名/手机号唯一、已结束合作不能改（409）、门店为空拒绝。接口 `PATCH /admin/employees/:id`（`hr:edit`）；店长可改基础资料但改证件 403，财务有敏感查看但无 `hr:edit` 不能改。测试端到端覆盖：jest 真库 MySQL 10/10（含权限/重复/离职后拒改），admin vitest 60/60，两端 tsc/构建绿灯。本次无 schema 变更（相对 `26340d2` prisma 无 diff），无需 DDL/prisma generate。部署：测试备份 `/root/backups/test-teahour-20261130-174305.tar.gz`；生产备份 `/opt/teahour/backups/app-20261130-174518-pre-edit.tar.gz`，覆盖后 `chown -R root:teahour` + `systemctl restart teahour-api`；探针：health 200、服务 bundle `index-D3cf3zRm.js` 含「编辑资料」、服务端含「修改合作者资料」、PATCH 未鉴权 401。回滚=解包上述 tarball 覆盖 dist 并重启。

---

**2026-11-30 记录：时叙管理端 dist 已发布生产（桌签导出防呆 + 西岸店默认位置 8 个）。**

产物从 `main` `74aa69e` 干净重打（`tsc --noEmit && vite build` 通过），包 `admin-dist.tar.gz` SHA-256 `f67a8795453ba88e239ae08628c3ba8c04bd0dcd59fff5276445305a0122b333`，本地留档 `~/Desktop/_releases/shixu/20261130-130127-admin-seat-qr`。部署目标 121.40.119.57 · `teahour.fullyu.cn` · `/opt/teahour/app/apps/admin/dist`，同时更新服务器 `/opt/teahour/app/deploy/apply-store-launch-data.cjs`。部署前备份 `/root/backups/shixu-admin-dist-20261130-183255.tar.gz`。探针：`index.html` 指向 `assets/index-CF1Bd8HH.js`（HTTP 200，651252 B，含「位置有未保存的改动」拦截文案），`/api/health` 返回 ok，顾客端门店列表 `sh` 为吧台01、02 + 窗边01–06。本次只发桌签相关改动，未夹带 main 上之后合入的其他功能。回滚：解回上述备份 tar 覆盖 dist（静态资源，无需重启服务）。

---

**2026-11-30 事故与纠正：时叙生产后台 admin dist 被 18:32「桌签防呆」发布整包覆盖回 13:00 旧版（`74aa69e`），员工管理等 4 项已上功能从生产消失；19:39 已从 `origin/main` `43c0c16` 干净重打恢复。**

原因/事实：`f878e3c` 发布记录写明「从 main `74aa69e` 干净重打、未夹带 main 上之后合入的其他功能」——静态 SPA 整包替换 dist 无法只发单个功能，等于把 16:10/16:40/17:45 已上生产的员工管理/入职邀请（`67b5679`）、灵活用工文案（`366b91c`）、帮点单两栏滚动修复（`dec9f4b`）、合作者资料编辑（`d749ce7`）一并回退。证据：生产旧包 `index-CF1Bd8HH.js` 全文无「合作者管理 / onboard / hr:view / 编辑资料 / ops-main-pos」；后端 `/api/onboard` 410、`/api/admin/employees` 401 一直正常，测试环境同功能正常。纠正：从 `origin/main` `43c0c16` 构建（`tsc --noEmit && vite build`，产物 `index-D3cf3zRm.js` / `index-CXamBmXS.css`，与 17:43 已验收产物同哈希），备份 `/root/backups/shixu-admin-dist-20261130-193937-pre-restore.tar.gz` 后覆盖 `/opt/teahour/app/apps/admin/dist`，保留独立验证文件 `tSw8RyOofT.txt` 与 `img/`；探针：新 bundle 功能标记齐全、`/onboard/:token` 加载新包、`/api` health 200 / onboard 410 / employees 401。教训：禁止为「只发一个功能」从旧 commit 重打整包覆盖线上 dist；发布产物必须来自 `origin/main` 最新 commit，发布后按功能清单探针（菜单/入口/近期修复标记），不能只验本次改动。另：本地 `main` 与 `origin/main` 已分叉（缺 `d749ce7`/`bae0f40`/`f878e3c`/`730903a`/`43c0c16`，多一条重复的补签修复 `d523590`），下次发布前先 `merge --no-ff origin/main`。回滚：解包上述备份 tar 覆盖 dist。

---

**2026-11-30 决定：时叙 20 款茶（醒/松/庆/眠 × 馥愈花园/柚子汽水/天竺之愈/奇愈森林/雾岭月白）的描述与标签按成分表重写，中英同步，生产 RDS `teahour` 与测试库 `teahour_test` 已更新。**

原因：旧文案的香气意象（如醒·馥愈花园写"白花/蜂蜜/佛手"）与实际成分（祁红×玫瑰×粉红胡椒）不符；用户定稿去掉款名前缀、不写 GABA（成分格未列，避免无依据表述）。仅改 `desc_zh/desc_en/tag_zh/tag_en`，名称、价格、状态不动；9 款 archived 一并更新但仍不显示。回滚：121.40 `/root/backups/sql-20261130-tea-copy-v2/rollback.sql`（20 条 UPDATE），快照同目录 `products-before-20261130.sql`；测试库快照 8.133 `/root/teahour-products-before-20261130.sql`。

---

**2026-11-30 决定/复盘：时叙 admin「下划没反应」两处根因已修（commit `91d55f9`），测试与生产已发布。**

事实：① 侧栏 `.sidebar-nav` 自 11-10 菜单增至 21 项后带 `overscroll-behavior: contain`，滚轮/触摸滚到菜单尽头即被截断、不带动页面（headless Chromium 复现：菜单滚到底后页面 scrollY 仍 0；去掉 contain 后同手势页面滚 2287px）。② Modal/Drawer/窄屏侧栏各自「存旧值→置 hidden→恢复旧值」，多浮层非后进先出关闭时互相覆盖，`body{overflow:hidden}` 残留 → 整页滚不动。修复：新增 `src/lib/scrollLock.ts` 引用计数锁（任意顺序关闭、最后一个才恢复）+ Esc 只关最上层；侧栏去掉 contain，POS 两栏的 contain 保留。验证：单测 63/63（含新增 3 条）、`tsc --noEmit`、`vite build` 产物 `index-BRgXZ7ur.js` / `index-CJpok7NR.css`。发布：测试 8.133 `/opt/teahour-test/app/apps/admin/dist`、生产 121.40 `/opt/teahour/app/apps/admin/dist`；覆盖前备份 `test-shixu-admin-dist-20261130-2006.tar.gz` 与 `shixu-admin-dist-20261130-2006-pre-91d55f9.tar.gz`，不加 `--delete`，`tSw8RyOofT.txt`/`img/` 保留；tag `test-shixu-20261130-2006` / `prod-shixu-20261130-2006`。探针：两环境首页均指向新 bundle，JS/CSS sha256 与本地构建一致（`1c4b5d27…` / `53292ef4…`），CSS 中 overscroll-behavior 由 3 处降为 2 处（仅 POS），`/api/health` 200，`/staff`、`/login` 深链 200。回滚：解对应备份 tar 覆盖 dist 即可（纯静态包，无需重启）。

---

**2026-11-30 决定：时叙线上 15 款商品头图启用 AI 意向图（液面微距、无器皿），生产 `teahour` 与测试 `teahour_test` 的 `image_url` 已同时写入并验证。**

背景：真实产品未拍摄；此前 `image_url` 全为空，小程序回退内置插画。前两版方向（按系列造图、加杯子摆拍）被否——后者等于虚构实际器皿。最终方向：每款一张，只拍饮品本身（茶汤液面、漂浮原料、蒸汽、气泡、水下视角），画面不出现杯子/瓶子/包装；边缘残留的器沿统一裁掉（醒3 重出、眠4 二次收紧）。15 张 4:5 竖图（800×1000 webp，14–99KB）对应线上菜单 15 款（醒1-4、康普茶3款、松1/2/4、庆·细泡香槟、眠1-4），9 款 archived 不配图。

实现：文件放两环境 `UPLOAD_ROOT/products/<id>-20261130.webp`（生产 `/var/lib/teahour/uploads`，测试 `/var/lib/teahour-test/uploads`，属主 teahour），库里只存相对 key，与后台「商品图上传」同一约定（`assetUrl` 拼 `ASSET_BASE_URL/uploads/`）。生产库经 120.55 客户端写入、测试库本机写入，各 15 行；图片走 `/uploads` 静态直出（365 天 immutable，文件名带日期故无缓存问题）。

验证：两环境菜单接口 15/15 返回 `imageUrl`；15 张 URL 逐张 200 `image/webp`，字节数与本地一致；回滚：121.40 `/root/backups/sql-20261130-tea-images/`（`products-image-before.sql` 15 条、`tea-images-forward.sql`、`tea-images-rollback.sql`），测试库快照 `/root/tea-products-image-before-20261130.sql`；删图即恢复内置插画。

---

**2026-11-30 决定：时叙排班保留非在职合作者历史行（整行只读），衬线字体子集重建；admin 已发两环境，小程序开发版已上传。**

提交：`727fdc1` 排班月历/班表把补出来的暂停/结束/待审核行显示徽章并置灰、不可再排（空档不再显「＋」）；`a9940f6` TeaHourSerif.woff2 子集重建 311→474KB，补 `shixu/scripts/build-serif-subset.py` + `font-chars/` 使其可复现；`524f9ab` 文档。验证：单测 63/63、`tsc --noEmit`、`vite build` 通过，产物 `index-ePWa8902.js` / `index-B5lOMtxq.css`（sha256 `1f4728ec…` / `d30151ac…`）。发布：测试 8.133 与生产 121.40 均覆盖 `apps/admin/dist`（备份 `test-shixu-admin-dist-20261130-2108.tar.gz`、`shixu-admin-dist-20261130-2108-pre-524f9ab.tar.gz`，不加 `--delete`）；探针：两环境资源切到新包且 sha256 逐字节一致、JS 含「已结束合作」2 处、CSS 含 `is-inactive`、`/api/health` 与 `/staff` 均 200；tag `test-shixu-20261130-2108` / `prod-shixu-20261130-2108`。小程序：`build:mp-weixin`（发布闸门 OK）后 devtools CLI 上传开发版 `2026.11.30.1`（1,175,868 B，字体以 data URI 内嵌 `app.wxss`）；体验版切换/提审/发布仍在公众平台手动。回滚：admin 解对应备份 tar 覆盖 dist（静态包，无需重启）；小程序在公众平台回指上一开发版，代码回退到 `524f9ab` 之前的 commit。

---

**2026-11-30 决定：轻疗礼品卡收款已发生产（jar + 管理端 dist，`efdf9a3`，tag `prod-qingliao-mall-api-20261130-2156` / `prod-qingliao-mall-web-20261130-2156`）。**

原因：测试环境验收口径确认后按用户当轮授权直接发生产。生产只差该功能一个后端提交；新表 `s_gift_card_payment` 先备份快照（`tou_mall_current-20261130T134943Z`）再幂等建表，换 jar 前再快照一份（`135137Z`）。`deploy-prod.sh` preflight GO、换包 HEALTH_OK、env 29 键齐、三类致命指纹 0、冒烟全 200；前端闸门 17/17、入口 `app.cbb48e86…`、`build-info commit=efdf9a3`。真实生产扫码支付未演练（首次实付建议小额），小程序分享卡 1.0.24 不在本批、待提审。生产根盘 94%，列入清理待办。详见 `qingliao/docs/ops/生产上线手册.md` §23。

---

**2026-11-30 决定：在场小程序登录回到「我的」弹层两层确认，撤掉独立登录页；已上传开发版 `2026.11.30.1`，未设体验版、未提审、线上未变。**

背景：`1d6e2f6`（11-23）为修「点登录没反应」做了独立登录页 + 冷启动强制跳登录，现场不接受跳页打断。现改为：启动不再 reLaunch，登录入口只在「我的」；第一层登录面板，第二层居中协议确认卡（锁图标 + 用户协议/隐私政策 + 「同意并登录」），点确认才唤起 `getPhoneNumber`；`usePhoneLogin` 不再内置协议闸门。同批修社群详情：加入接口返回成功但刷新失败时不再回退显示「加入」。

提交：`77785c0` 登录改造（删 `pages/login`）、`8b32fbb` 会员/课程详情/社群测试对齐当前契约（HEAD 上这三套原本 18 条红：member 页已下线、课程详情加退款勾选/订阅消息、社群改用值集与 ended 标记）、`ad33806` 社群加入状态；合并提交 `6ff9372`（`--no-ff` 进 main）。验证：8 套 97/97 通过，`build:mp-weixin` + `mp-release-gate` OK，CI「小程序环境门禁」「CI/CD」均 success。产物：AppID `wxa7572dea26f5f4e4`，950.8 KB（973,609 B），快照 `~/Desktop/_releases/presence/20261130-215711-v2026.11.30.1`（216 文件，`app.js` sha256 `81939ab1…`）。回滚：公众平台把体验版/线上回指上一开发版 `2026.11.24.8`；代码 `git revert -m 1 6ff9372`。H5 与后台本次未构建未部署。

---

**2026-11-30 决定：轻疗生产启用待办中心微信审批通知（`/etc/fullyu/qingliao.env` 注入 `FULLYU_NOTICE_*` 后重启 java，不重新构建/发版）。**

原因：生产代码（`efdf9a3` 批次）已含全部通知类、库表 `n_admin_*` 与前端入口齐全，唯独缺 `fullyu.notice.*` 配置，默认关闭导致后台显示「审批通知尚未开启」。按用户当轮授权直接在生产开启，仅配置变更 + 重启进程，产物与代码版本不变。

配置（9 键，`link-secret` 现场生成，不记录明文）：`FULLYU_NOTICE_ENABLED/ADMIN_ENABLED=true`、`MODE=live`、`ADMIN_APP_ID=wx3b4f1e642bda21a1`、`ADMIN_TEMPLATE_ID=hSqK…eJyE`、`ADMIN_OAUTH_CALLBACK=https://cityretreat.fullyu.cn/api/admin/open/admin-notice/oauth/callback`、`ADMIN_WEB_URL=https://cityretreat.fullyu.cn`、`LINK_SECRET=<生成>`、`LINK_TTL_HOURS=168`。副作用：`fullyu.notice.enabled=true` 同时开启客户券到期站内提醒（写 `c_customer_notice`，30 分钟一扫，不真发微信；两表已存在）。

验证：`/api/shop/authorized` 200（重启约 88s 就绪）；新进程 environ 含 9 个键；自签 JWT 调 `/api/adminNotice/status` 返回 `enabled/realDeliveryEnabled/templateConfigured/qrAvailable` 均为 true；公众号模板列表 4 个中含目标模板 ID。未验证：真实扫码绑定与首条审批推送（需管理员个人绑定+关注）。

待人工：公众号「网页授权域名」需含 `cityretreat.fullyu.cn`（服务号最多 2 个，测试域名已占其一），否则扫码回调报 `redirect_uri` 错误。回滚：恢复 `/etc/fullyu/qingliao.env.bak-notice-20261130-2157` 并 `stop-120.sh` + `start-120.sh`。

补记（22:10）：扫码报 10003 后查明 `cityretreat.fullyu.cn` 根路径被 SPA 兜底成首页、未提供 MP_verify 文件。已按 vhost 预留说明在 `qingliao-cityretreat.conf` 加 `MP_verify_mykulC90vaTl9goH.txt` 精确 alias（指向 `/home/www/mall-wp/`），`nginx -t` 通过并 reload；两域名该文件均返回 16 字节 `text/plain` 原文，`/api` 与首页 200。回滚 nginx：恢复 `/root/backups/nginx/cityretreat-20261130-2210.conf` 后 reload。域名仍需在公众号后台手动加入「网页授权域名」。

---

**2026-11-30 决定：轻疗审批通知的「测试消息」改落免登录页（`notice-approval.html?test=1`），不再回退待办中心；真实审批消息本就免登录。代码已提交，未发布生产。**

原因：用户点开审批消息落到后台登录页。排查：生产 `n_admin_approval_notice` 0 行，尚无真实审批推送；点的是「发送测试消息」——原实现 `link(null)` 恒回退 `https://cityretreat.fullyu.cn/#/todo/index`（SPA 路由需 JWT，被路由到登录页）。真实推送走 `AdminNoticeLinkService.approvalUrl(...)` 签名深链 `/static/notice-approval.html`，`/api/admin/open/admin-notice/link/*` 位于安全白名单，不校验登录。生产实测：`/static/notice-approval.html` 200（8571 B）；合法 HMAC 签名请求返回「审批不存在或链接已失效」（说明验签已过、未被登录拦截），篡改签名返回「链接已失效」。

实现：`AdminNoticeLinkService` 抽出 `pageBase()` 并新增 `testUrl()`；`AdminApprovalNoticeService.sendTest()` 优先用 `testUrl()`，无配置时才回退原 `link(null)`；静态页识别 `test=1` 显示「审批通知通道正常／真实审批消息会直接打开审批页，无需再次登录」。

验证：`mvn -o -pl mall-admin -am -DskipTests compile` BUILD SUCCESS；页面内联脚本 `node --check` 通过。未验证：真机微信点开新测试消息（依赖发布）。

发布状态：未生效，需发布（jar + `tou-mall-admin-web` dist），生产部署需用户当轮明确授权。回滚：revert 本提交；已部署则还原上一版 jar 与 dist。

---

**2026-11-30 决定：审批测试消息免登录页已发测试与生产（jar + 管理端 dist，`7d6adc6d`，tag `prod-qingliao-mall-20261130-2231`）。**

背景：真实审批推送本就免登录（签名深链）；用户点「发送测试消息」被带到登录页，因为测试消息原回退 `/#/todo/index`。本次把测试消息也落到 `/static/notice-approval.html?test=1`，页面显示「审批通知通道正常」，与真实消息行为一致。

测试环境：`deploy-test.sh --with-web` 22:21–22:23，备份 `/opt/fullyu-mall-test/backup/deploy-20261130-2221`；后端 jar 311,735,013 B（服务器 JDK8 构建，`Implementation-Build 7d6adc6d`），PID 3256562（22:23:25），`Started` 22:23:47，启动后无新 ERROR；admin-dist 回读 `commit 7d6adc6d / env test / markers 17 / 入口 app.816b5d8a…`；`/api/shop/authorized`、首页、静态页新文案均 200。

生产前端：`release-dist.mjs --env prod` 出包（标记 17/17，入口 `app.cbb48e86…` 与旧同名，sha256 `6be8739b…`）；`incoming` 解包校验后 `mv dist dist.bak-20261130-222508` → `mv incoming dist`，`SWITCH_OK`。回读：`static/build-info.json` = `7d6adc6d / prod`、静态页含新文案、首页/新旧入口/`/api/product/list` 均 200；`manage.fullytherapy.com` 同产物新文案命中。

生产后端：本机 JDK17 打包（`-Dbuild.commit=7d6adc6d`，311,768,147 B，sha256 `5e59d8a7…`，MANIFEST `Build-Jdk-Spec 17`、字节码 major 52），`deploy-prod.sh`（`PF_DB_HOST=test-cityretreat PF_DB_CNF=/opt/fullyu-mall-test/.rds.cnf`）preflight GO、快照 `tou_mall_current-20261130T142544Z.sql.gz`（172 表）、备份 `/server/java/fully/backup/20261130-222820`（旧 jar `3b2730e7…`）、新 PID 2651963（22:28:49）、`HEALTH_OK`、env 29 键齐、三类指纹 0、冒烟 4 项 PASS；新进程含 9 个 `FULLYU_NOTICE_*` 键；发布后自签合法签名请求免登录返回「审批不存在」，篡改签名返回「链接已失效」。

未做/待人工：未真实下发测试消息（避免打扰）；请在微信里点一次「发送测试消息」确认新页与文案。小程序未动。生产根盘 95%（剩 2.2G）列入清理待办。回滚：dist `cd /server/www/fully && rm -rf dist && mv dist.bak-20261130-222508 dist`；jar 用 `/server/java/fully/backup/20261130-222820/` 的旧包覆盖后执行 `start-120.sh`；无 DDL，库无需回滚。

---

**2026-12-01 决定：轻疗奖励参数与门店目标未单独设置的月份，自动沿用之前最近一次设置，不再要求每月重填。**

口径：奖励参数本就按 `effective_month ≤ 所选月份` 取最新一版（12 月沿用 11 月）；本次把门店目标从「精确月份读取」改为「每个门店取 `month_code ≤ 所选月份` 的最新一条」，设置页对继承行标「沿用 YYYY-MM」，在当月点编辑保存会生成当月独立目标，历史月份不变。原因：用户明确「设置不会每月改，默认取上一个月，要改再改」。代码已验证（单测 18/18、管理端构建通过），未发布生产。

---

**2026-12-01 决定：时叙杯贴顾客称呼从 3 字格放宽到 4 字格（中文 4 字 / 英文 8 字母），超长仍截断补「…」。**

口径：TSPL 通道 `customer.maxUnits=4`、`maxDots=140→132`（截断时与取餐号右缘 160 保底 1mm/8 点）；条码云通道 `truncateUnits(...,4)`、`fitMm(15)` 不变（4 字格 + 省略号最宽正好 15mm，右对齐后左缘 22mm，距取餐号右缘 19mm 仍有余量）。原因：「会员1234」这类 2 汉字 + 4 数字的昵称此前被截成「会员12…」；不加行、不改其它坐标。已发测试与生产（commit `80a4d63`，tag `test-shixu-20261201-1605` / `prod-shixu-20261201-1607`），真机杯贴待门店出单复核。

---

**2026-12-01 决定：在场「屏幕播放」合并 main（39d0e06）并上生产 presence.fullyu.cn；首推 CI 在缺表校验处中止，按用户授权手工执行 additive SQL 并在服务器补跑 tsc + pm2 重启收尾。**

口径：功能=LED 3840×1120 纯媒体轮播 + LCD 2160×3840 课程看板四场景（进行中/即将开始/刚结束/日常媒体+课表插播），播放端免登录 playToken 链接；LCD 绑定场地后场景态只显示该教室课程，日常态显示全部场地。生产库已执行 `additive-screen-player.sql`（3 表 + 2 权限点 + 两块屏，幂等）；SUPER_ADMIN 已授 view/manage；SCREEN-LCD 已绑「在场（云阶店）」。探针：health 200、`/screen/screens` 401、带 `?k=` 的 board/playlist 200。教训：presence 推 main 即自动部署生产（ENABLE_DEPLOY=true），deploy 脚本先换前端 dist、删后端 dist，再跑缺表校验——**加表类改动必须先在生产库执行 additive SQL 再推 main**。回滚：`/tmp/server-dist.bak-20261201-183052.tar.gz` 恢复后端 dist、`/tmp/fullyu-dist-{admin,h5}.bak-20261201-183049.tar.gz` 恢复前端、DB DROP 3 表 + 删 2 权限行。未做：OSS CORS 未验证、双屏真机验收。

测试环境同步（2026-12-01 18:47，commit `22f344d`）：fullyu_test 已执行同一 SQL 并授超管、绑 LCD 云阶店；测试机上传新 schema.prisma 与 shared dist 后原地 `prisma generate`，`deploy/scripts/deploy-test-env.sh presence` 覆盖 dist 并重启 `presence-test`（active）。探针：test-presence health 200、`/screen/screens` 401、带 `?k=` 的 board 返回 STARTING_SOON（今日 19:30 女性瑜伽@在场（云阶店），今日列表同时含 20:00 露台场次，符合「场景按教室过滤、日常列表全场地」）、playlist 200。测试回滚：`/root/backups/test-presence-20261201-184635.tar.gz`（后端 dist）、`presence-schema.prisma.bak-20261201-184619`、`test-presence-shared-20261201-184619.tar.gz`；admin dist 本次脚本未备份（脚本只备后端目录），上一版可用 `/root/backups/presence-test-admin-20261201-180636.tar.gz`。

---

**2026-12-01 决定：时叙 11 款在售鲜酿茶按《FULL愈-组分交接单11月30日复核》重写商品描述与标签，中英同步，生产 RDS `teahour` 已生效；测试库按要求未动。**

映射：柚香小憩→松·柚子汽水、竹影禅径→松·天竺之愈、月白雾棠→松·雾岭月白、柚蜜晚安→眠·柚子汽水、禅径归心→眠·天竺之愈、破晓林线→醒·奇愈森林、夜林絮语→眠·奇愈森林、翠径香桃→醒·天竺之愈、雾岭安梦→眠·雾岭月白、雾岭银针→醒·雾岭月白、柚屿晨汽→醒·柚子汽水。第 12 张「酱香普洱」对应庆系列茶底，5 款均已 archived，本次未改。仅改 `desc_zh/desc_en/tag_zh/tag_en`，名称、价格、状态不动；主要纠正：眠·雾岭月白改云南大白毫+丹桂+茯苓+锡兰肉桂、醒·雾岭月白改大白毫+兰花茶、醒·柚子汽水改单枞+青皮+青花椒、眠·天竺之愈茯神→香茅、眠·奇愈森林酸枣仁→松针，其余补齐甜菊叶/单枞/雪梨/薄荷等。回滚：121.40 `/root/backups/sql-20261201-tea-copy-v3/rollback.sql`（11 条 UPDATE），同目录留 `forward.sql`。探针：生产库回读 11/11；公开菜单 `GET /api/customer/menu?storeId=sh` 命中 6 条新文案标记，11 款均在售可见。测试库 `teahour_test` 仍是旧文案与旧商品名（醒·花园蜜香那套），未同步。

---

**2026-12-01 记录：三端小程序文案精简开发版已上传，未设体验版、未提审、未发布线上。**

代码基线 `main` 合并提交 `a804374`（源码 `65bb2d1`，含 `26db2ed` 文档记录）。三端均从 `main` 重打并通过 `mp-release-gate`；轻疗英文界面与券提醒测试 33/33。上传回执：在场 `2026.12.1.1`（AppID `wxa7572dea26f5f4e4`，991,722 B，miniprogram-ci）、时叙 `2026.12.1.1`（AppID `wxd9e4e4568d1bc8bb`，1,174,187 B，开发者工具 CLI）、轻疗 `1.0.25`（AppID `wxeb4e8a99b7eeebf8`，1,205,333 B，开发者工具 CLI）。快照：`~/Desktop/_releases/presence/20261201-233114-v2026.12.1.1`、`~/Desktop/_releases/shixu/20261201-233115-v2026.12.1.1`、`~/Desktop/_releases/qingliao-mini/20261201-233119-v1.0.25`；manifest 的 `dirty_files: 2` 是两份未跟踪的食品经营许可证 PNG，不在小程序包内。推送 `main` 使用 `[skip ci]`，避免 `presence/**` 触发在场生产自动部署；GitHub API 未出现 `a804374` 的工作流运行。三个包均未设体验版、未提审、未发布线上，需公众平台手动完成体验版 → 提审 → 发布。回滚：公众平台回指上一开发版（在场 `2026.11.30.1`、时叙 `2026.11.30.1`、轻疗 `1.0.24`）；代码 `git revert -m 1 a804374`。

---

**2026-12-03 决定：疗愈师本人激励页（/incentive/mine）补店长姓名改走跨店读取，不再受门店行级校验；修复已提交 main（3417821），未部署。**

现象：果果（后台账号 66 / 疗愈师 46，授权门店 [8]）打开个人结算明细报「该月份数据暂时无法读取」；生产日志 10:18–10:29 多次出现 `[SHOP_SCOPE] 越权访问 entity=Massagist shopId=1 authorized=[8] adminId=66 enforce=true`。根因：12-01 上线的门店目标进度在 loadContext 里为补店长姓名调用 `massagistService.listByIds`，而 1 号店目标的店长不在她的授权门店内，被 BaseService 行级校验拒绝，整个 /incentive/mine 500；前端把任意失败统一显示为这句文案。本人看板/结算数据本就不该按门店权限拦截。修复：姓名补全改用 `listByIdsAcrossShops`，补回归用例（旧实现下该用例报同款「无权访问该门店的数据」）。验证：IncentiveExportTest 21/21；mall-admin 全量 961 用例仅 GiftCardPrepaidLedgerTest 3 个既有 NullPointer 失败（与本次无关）。回滚：`git revert 721ac86`（main 合并提交 3417821）。
2026-12-03 11:25 已随 `fe46e1a` 发生产（jar + 管理端 dist，先建 12-02 赠券两表；备份 `/server/java/fully/backup/20261203-112538/`、`dist.bak-20261203-112823`，tag `prod-qingliao-mall-api-20261203-1125`）。测试环境同批发 `fe46e1a`，并用果果测试账号实测 `/incentive/mine` 200。详见 `qingliao/docs/ops/生产上线手册.md` §26。

---

**2026-12-05 决定：财务报表模块独立于集团财务导入/凭证模块，读取 fg_* 事实表；旧门店 P&L 只复用样式，不作为数据源。轻疗实收在履约确认前单列待确认收入，缺失数据不按 0 处理。报销与正式凭证未建立关联时，保守暂停报销管理层并报阻塞缺口。**

落地：`feat/finance-reporting-module-20261205` 分支（基线 `ad62c2c`），后端 `apps/server/src/modules/finance-reporting`，管理端 `/finance/reports/*` 共 8 个页面；旧 `/finance/group/pnl` 仅保留重定向。现金流按「主体+账号」勾稽，余额缺失返回 null 并报缺口；导出每次生成快照与来源指纹，重新下载按快照 payload 重建并回比 SHA-256（单测覆盖 hashMatches）。渠道佣金/推广费无渠道级数据源时显示「—」，不按比例分摊；公司间抵销四件套缺件时前端禁止确认。验证：服务端 build、42+4 个财务报表单测通过，管理端 `vue-tsc && vite build` 通过。未验证：真实工作簿导入（本机无 MySQL/Docker 与 `.env`）、浏览器角色验收与黄金路径。未部署，未推送远端，生产零接触。

---

**2026-12-05 发布记录：财务报表模块发 presence 测试环境（8.133），生产零接触；上线时发现并修复两处 schema 缺陷。**

代码：分支 `feat/finance-reporting-module-20261205`，部署 commit `0d5ed77`（含修复：① 公司间抵销唯一索引名超过 MySQL 64 字符上限，改为 `fg_ic_elim_period_line_left_right_key`；② `FgStoreAlias.entityCode/storeName` 缺 `@map`，与建表列 `entity_code/store_name` 不一致）。产物：server `dist/main.js` sha256 `a2f77a35…`、admin `dist/index.html` sha256 `b87a8803…`，本地与测试服一致；公网 admin 入口为 `https://test-presence.fullyu.cn/`（`/admin/assets/*` 非静态根，assets 在站点根 `/assets/`）。验证：12 套财务报表演示 45/45 单测通过；服务端/管理端构建通过；`presence-test` active，启动日志 11 条 `/api/v1/finance/reports/*` 路由全部 Mapped、无启动错误；`/api/v1/health` 200、`/api/v1/finance/reports/overview` 无 token 401、新前端 chunk 公网 200。

DB（仅 `fullyu_test`）：执行 `additive-finance-reporting-v1.sql`（枚举 +2 值、9 张新表，幂等），种子写入 4 个 `finance:report:*` 权限并授予 `SUPER_ADMIN`/`HQ_FINANCE`（8 条映射）、16 条 P&L 行映射、6 条门店别名、2 家门店；9 个新模型 `count+findMany` 冒烟全通过。测试库现有 45 张凭证/378 分录、3059 笔银行流水、2428 笔报销可作为报表数据源；轻疗营业/劳务事实仍为 0，页面应显示缺口而非 0。备份：`/root/backups/fullyu_test-20261205-pre-finance-reporting.sql.gz`（3.0MB）、`/root/backups/test-presence-prisma-shared-20261205-165355.tgz`（schema+Prisma client+shared dist）、`/root/backups/test-presence-20261205-165620.tar.gz`（后端 dist）。回滚：后端 `rm -rf server/dist && tar -xzf test-presence-20261205-165620.tar.gz -C server/dist && systemctl restart presence-test`；Prisma/shared 解 165355 包后 `prisma generate`；DB `DROP` 9 张新表并把 `fg_import_batch.dataset` 枚举改回 11 值（或整库恢复 pre 备份）；admin 本次脚本未备份（已知缺口，回滚可重建 origin/main 版或恢复 `/root/backups/test-presence-admin-20261201-094658.tar.gz`）。未验证：真实工作簿导入、浏览器登录后角色/菜单与导出全流程；`HQ_FINANCE` 之外角色默认无新权限。生产未推送 main、未改 120.55。
---

**2026-12-05 决定：激励中心看板默认不按合作状态过滤（全部状态），只展示当月有数据的人；月度结算单生成把“仅有人工调整、没有服务数据”的疗愈师（含暂挂合作）也算有数据。**

原因：暂挂疗愈师可能只做一笔单独调整，而调整不计入 subtotal，旧逻辑按“subtotal=0 且分钟=0”跳过，导致结算单不生成、无法确认发布，本人也看不到结算；看板默认只看合作中同样挡住暂挂人员。统一口径：服务分钟≠0 或 薪资小计≠0 或 调整≠0 才算“有数据”，看板与结算生成共用此口径。改动：`MonthlySettlementService.doGenerate`、`IncentiveDataService.fullDashboard`、看板页默认 `status=-1`；`IncentiveExportTest` 补“暂挂只有调整也展示 / 无数据不展示”用例（23/23 通过）。状态：2026-12-06 已随生产 `3f1891c` 发布（jar 12:16 / 管理端 dist 12:18），测试环境同版本已验；同车带上另一会话刚合入 main 的排班接单门店改动（`b7bd2f5`，经用户确认一起发）。详见 `qingliao/docs/ops/生产上线手册.md` §30。

---

**2026-12-06 记录：轻疗 `3f1891c` 发生产（激励看板仅展示有数据人员 + 结算生成纳入仅调整人员 + 排班接单门店调入）。**

jar 从 `git archive origin/main` 干净导出、JDK17（release=8）打包，sha256 `cacc3e96…`，预检 0 FAIL、176 表；备份 `/server/java/fully/backup/20261206-121601/`，新 PID 3461307，健康 200、三类日志指纹 0。dist 标记 25/25，入口 `app.c56dd22b…`，双域名 build-info `commit=3f1891c / env=prod`，新 chunk `50.56f5a48a…`（看板默认 `status:-1`）与 `39.e7cd2699…`（排班「调入」）公网 200；备份 `dist.bak-20261206-121815`。tag `prod-qingliao-mall-api-20261206-1216` / `prod-qingliao-mall-web-20261206-1218`。无 SQL。回滚：`rollback-prod-code.sh --jar-dir 20261206-121601`、dist 回 `dist.bak-20261206-121815`。

---

**2026-12-05 决定：轻疗激励中心作为结算唯一入口（第二批 IA 与灵活用工用词）已部署测试环境 fc7ae02，生产零接触。**

在 §27 第一批（`f8ef715` 统一薪资调整入口）基础上收口：一级分组「数据与劳务服务费」→「数据与激励」；激励中心「薪资调整」→「结算调整」、「培训考核」→「培训认证」；奖励参数/门店目标/统计排除拆为独立菜单「激励设置」（`/salary/settings`，菜单 id 203，sort 76）；「劳务服务费明细 / 劳务服务费设置」隐藏不删（路由、权限保留供财务查历史）；全站口径统一灵活用工（基础服务费、培训奖励、店长奖励比例、合作中疗愈师、现场证明等），CSV 表头列序不变；旧 `/salaryOtherAmount/*` 调整接口补 `requireAdjuster()`，店长直调被拒。菜单脚本 `sql/2026-12-05-incentive-ia-wording.sql` 在 `tou_mall_test` 执行（备份表 `ums_menu_bak_20261205`、`ums_role_menu_relation_bak_20261205`，激励设置授权角色 5/10/11）。测试环境 `deploy-test.sh --with-web` 发 `fc7ae02`：jar 311,778,970 B（`Implementation-Build fc7ae02…`，PID 3655403）、admin-dist build-info `fc7ae02` + 25/25 标记、健康 200；自签 token 实测财务/超管/总助菜单与接口正常、店长被拒、三个 CSV 文件名与表头正确。回滚：备份 `/opt/fullyu-mall-test/backup/deploy-20261205-1927/` + 脚本末尾 SQL 回滚注释。详见 `qingliao/docs/ops/生产上线手册.md` §28。生产未部署，需单独授权。

---

**2026-12-06 决定：轻疗激励中心统一入口与灵活用工用词（第二批）已发生产 `4c2cfc3`（jar 03:09 / 管理端 dist 03:11 / 菜单 SQL 03:12）。**

发布顺序 **jar → dist → 菜单 SQL**：菜单改名与新增只影响前端入口，旧 dist 不认识 `incentiveSettings` 路由，先换 dist 再改菜单，避免旧页面点到新菜单 404。生产库快照 `tou_mall_current-20261205T190714Z.sql.gz`（174 表），预检 0 FAIL。菜单脚本 `sql/prod/2026-12-05-incentive-ia-wording.sql`：备份表 `ums_menu_bak_20261205` / `ums_role_menu_relation_bak_20261205`；`analysis`→「数据与激励」；`salaryDetail/salarySet hidden=1`；新增 `incentiveSettings`(203)，按原激励中心持有角色授权 **5/7/9/10/11**（生产比测试多店铺运营、店长，与「能看到激励中心即可看到激励设置」一致）。探针：jar `Implementation-Build=4c2cfc3…` PID 3407621、dist 双域名 build-info `4c2cfc3` + 25/25 标记、健康 200、启动后三类日志指纹 0；tag `prod-qingliao-mall-api-20261206-0309` / `prod-qingliao-mall-web-20261206-0311`。回滚：jar `/server/java/fully/backup/20261206-030911/`，dist `dist.bak-20261206-031129`，SQL 回滚语句见脚本末尾注释。详见 `qingliao/docs/ops/生产上线手册.md` §29。遗留：生产账号实际点击验收（菜单/页签/保存/移动端）。

---

**2026-12-06 决定：月度结算单「导出结算单」无反应按前端 Blob 缺失修复，已发生产 `3d416f9`（仅管理端 dist）。**

原因：`responseType:'blob'` 时 request.js 对非 JSON 返回整个 response，页面把 response 直接传给 file-saver `saveAs`，普通对象无法 `URL.createObjectURL`，TypeError 被 async 吞掉，表现为点击无反应。修复与其它导出页一致：`saveAs(new Blob([res.data], {type:'text/csv;charset=utf-8'}), ...)`；今后 CSV/Blob 导出均按此写法，不要把 response 直接交 saveAs。发布：`release-dist.mjs --env prod` 从 `3d416f9` 构建（25/25 标记，入口 `app.c56dd22b…` 同名，tgz sha256 `2c1af58e…`），12:54:27 切换，备份 `dist.bak-20261206-125427`；双域名 build-info `commit=3d416f99 / env=prod`、结算 chunk `41.a7643b…` 与本地构建 md5 一致、首页/API 200；tag `prod-qingliao-mall-web-20261206-1254`。测试环境已用无头浏览器真实点击下载 CSV 验证。详见 §31。

---

**2026-12-07 发布记录：在场场景凭证引擎发测试与生产 `da1ef6f`；同轮补齐 S-16 科目 `6051.01 管理费` / `6602.21 总部管理费`（COA 329 条）。**

范围：仅 `presence` 场景凭证引擎（21 场景 / 14 模板，S-02 结算/推广/提现可建 MANUAL 暂存凭证）+ 两个 S-16 科目与 seed；D-53 管理损益看板 `b9ac222` 未随本次发布。测试：`deploy-test-env.sh presence` 发布 `20261207-020244`，备份 `/root/backups/test-presence-20261207-020244.tar.gz`；公网健康 200，`GET /api/v1/finance/group/gl/scenarios` 无 token 401，测试管理员预览 `S02-PLATFORM-SETTLE` 返回 `READY` 且 4 条分录平衡。生产：GitHub Actions run 65（`47683231723`）build-check 与 deploy 均 success，02:10:48 CST PM2 `fullyu-api` 重启；`/root/fullyu/apps/server/dist/modules/finance-group/scenario/` 五个模块已就位；公网健康 200、场景路由无 token 401；生产 `fg_account` 329 条，`6051.01`（FY/营业收入）与 `6602.21`（FU/SJ/管理费用）字段正确。DB 改动已先备份：`/root/backups/fullyu-coa/fg_account-fullyu-20261207-015930.sql` 与 `fg_account-fullyu_test-20261207-015930.sql`；COA 工作簿备份 `01-基础架构/02-COA集团统一科目表-v2-对齐金蝶_备份_20261207.xlsx`。回滚：代码回到 tag `prod-presence-20261206-1758-bilingual-labels`（`14245b5`），生产 dist 解 `/tmp/server-dist.bak-20261207-021009.tar.gz` 后 `pm2 restart fullyu-api`；本次发布 tag `prod-presence-20261207-0211-scenario-voucher`。未验证：生产账号登录后的页面级操作；S-02 退款/月末 1012 归零模板与 S-16 批量入账仍未开放。

---

**2026-12-07 发布记录：在场「管理损益驾驶舱」管理口径 v3 发测试与生产 `f538c37`（D-55 租金合同口径 / D-56 开办费与开业前共同费用；美团代扣三项总数 167,373.14 仅备注不入表）。**

范围：仅 `presence` 财务中台管理损益看板（服务端快照 + 管理端内嵌 `finance-dashboard`），无 schema/科目/DB 改动；快照数不变（REV 4,272,805.36 / COST A 5,198,455.64 / 集团 A -925,650.28、B -798,495.26），新增美团代扣说明与 v3 口径。代码：`48da238`（v3 看板）+ `f538c37`（美团代扣总数备注），基于 `34ca58a` 快进合并。测试：`deploy-test-env.sh presence` 发布 `20261207-103933`，备份 `/root/backups/test-presence-20261207-103933.tar.gz`；公网健康 200，内嵌页含「管理损益驾驶舱 · 管理口径 v3」，看板接口无 token 401。生产：GitHub Actions run 66（`47737521518`）build-check 与 deploy 均 success，10:47:18 CST PM2 `fullyu-api` 重启；生产 dist 同步 10:44–10:45，管理端 `index.html` md5 `2f288c0b…` 与本地构建一致、`finance-dashboard/index.html` md5 `20191c34…` 一致；公网健康 200、`/admin/` 200、看板接口无 token 401。回滚：代码回 `34ca58a`，生产 dist 解 `/tmp/server-dist.bak-20261207-104638.tar.gz` 后 `pm2 restart fullyu-api`；本次 tag `prod-presence-20261207-1048-pnl-v3`。未验证：生产账号登录后的页面级渲染（接口与静态产物已核验）；美团代扣明细到账后按 Q-N17 分类并入 v3.1。

---

**2026-12-07 决定：管理损益看板 iframe 壳地址加构建版本参数 `?v=__BUILD_STAMP__`，修复发版后旧壳缓存导致筛选与图表空白；不要再靠“让用户强刷”收尾。**

根因：浏览器缓存了 v2.2 旧壳 `finance-dashboard/index.html`（URL 无哈希、缓存未失效），v3 后端注入的新脚本在旧壳 DOM 上抛 `TypeError: Cannot set properties of null (setting 'textContent')`，期间/视角筛选与全部图表不渲染；同时段两个看板接口 200/304 正常。生产日志证据：用户 10:28:27 对壳体只拿到 304，11:03 再开看板时该 URL 无请求（直接内存缓存）。本地复现：旧壳 + 新脚本 0 图表并报上述 TypeError；新壳 + 新脚本 5 图表正常。

改法：`presence/apps/admin/vite.config.ts` 增加 `define.__BUILD_STAMP__`（构建时刻 ISO 时间戳），宿主页 iframe `src = /finance-dashboard/index.html?v=<encodeURIComponent(__BUILD_STAMP__)>`，每次构建换 URL，旧壳缓存自然失效；服务端脚本接口保持 `Cache-Control: no-store` 不动。

测试：管理端 dist 发布 test-presence `20261207-115149`，备份 `/root/backups/test-presence-web-20261207-115149.tar.gz`；无头浏览器实测路由 `#/finance/reports/management-dashboard`：iframe src 带 `?v=2026-12-07T03:49:22.198Z`、5 个图表、无 JS 异常、v3 标题与筛选可见。生产：待发布（推 main 触发 ci-deploy 会自动部署，需单独授权）。

---

**2026-12-08 记录：场景凭证补齐“账务校验”，并在测试环境完成“场景 → 凭证草稿 → 删除”端到端；金蝶仍只到人工确认 + 快照。**

范围：`ScenarioVoucherService` 预览/制单同一套门禁新增 5 类查库校验：凭证日期格式、主体存在/启用、科目存在、科目必须为明细科目（`fg_account.is_detail`）、同一 `sourceId` 已有手工凭证（`fg_gl_voucher`）。制单失败消息带前 3 条阻断原因。金蝶推送仍要求 `CONFIRMED`，推送前写 `fg_kingdee_snapshot`（`voucherNo/action=gl_voucher/save/request`），失败保快照并标 `FAILED`；新增 4 条单测覆盖“未确认/未配账簿/成功/失败”分支。测试：3 套 20 条 Jest 全过、`tsc --noEmit` 与 `nest build` 通过；测试环境发布 `20261208-013225`（备份 `/root/backups/test-presence-20261208-013225.tar.gz`），11/11 端到端检查通过：S-02 预览 `READY`、草稿 `TEST-FU-202612-001` 4 行借贷 533.00、重复 `sourceId` 被拦、凭证列表可见、删除后 `data=null`，审计 `VOUCHER_CREATE`/`VOUCHER_DELETE` 保留；S-07（6603）与 S-16（1122）被 `ACCOUNT_NOT_DETAIL` 拦截，证实两家科目在 COA 中为上级科目。验证草稿已删除，未确认、未推送、未产生金蝶快照。测试库无 `KINGDEE_BOOK_MAP`，验证时显式传 `bookCode=TEST-FU`。回滚：解 `/root/backups/test-presence-20261208-013225.tar.gz` 到 `server/dist` 后重启 `presence-test`；代码回到 `185ace0` 前一提交 `953ff17`。生产零接触、未推 main。遗留见 `08-决策与记忆/02-待确认.md` Q-N21–Q-N24（折旧 B 逐月拆分、6603/1122 明细科目、S-02 退款/月末归零模板、金蝶 API 联调）。

---

**2026-12-08 记录：S-02 退款与月末 1012 归零模板落地测试环境（模板 14→19），6603/1122 改用现有明细科目，端到端 21/21 通过。**

范围：S-02 新增 5 个已确认模板——`S02-REFUND`（按 R-09 §3.4 反向冲回收入/销项/佣金/1012，佣金未退填 0）、`S02-1012-ZERO-STORE-DR/CR`（FU/SJ 门店 1012 归零转 1221.05/2241.05）、`S02-1012-ZERO-HQ-DR/CR`（FY 总部镜像）；后四者与门店分录同月同额人工配对。新增模板级门禁：`requireSourceId`（退款/归零必须传业务批次号，缺失即 `MISSING_SOURCE_ID` 阻断）与 `entityCodes`（主体不符即 `ENTITY_NOT_ALLOWED` 阻断）。同时关闭 6603/1122 上级科目问题：不改 COA、不新增科目，S-07 手续费改用 `6603.04`、S-16 应收改用 `1122.01`（客户辅助核算），映射草案见工作区 `04-场景与规则/05-明细科目映射草案-20261208.md`。

验证：Jest 场景/凭证 3 套 25 条全过（模板数 19、S-02 模板 8）、`tsc --noEmit` 与 `nest build` 通过；测试服发布 `20261208-014610`（备份 `/root/backups/test-presence-20261208-014610.tar.gz`），端到端 21/21 通过：S-07/S-16 预览由 `ACCOUNT_NOT_DETAIL` 变为 `SUGGESTED`（仅剩场景/模板未确认警告）；退款预览 `READY`（借贷各 103.00，科目 6001/2221.02/6601.10/1012），缺 `sourceId` 或主体错配均被阻断；门店归零 `1221.05/1012`、总部镜像 `1012/2241.05` 预览 `READY`；结算与退款草稿 `TEST-FU-202612-001/002` 落库后删除，未确认、未推送、无金蝶快照、无业务残留。测试库仍无 `KINGDEE_*`，导出开关未开。

回滚：解 `/root/backups/test-presence-20261208-014610.tar.gz` 到 `/opt/presence-test/app/apps/server/dist` 后重启 `presence-test`；代码回到提交 `369f73d`。生产零接触、未推 main。遗留：Q-N21 折旧 B 逐月拆分待财务确认；Q-N23 退款/归零模板待财务复核；Q-N24 金蝶最小联调清单已出（`00-总方案/11-金蝶最小联调清单-20261208.md`），Q-N25 辅助核算到金蝶档案映射待建。

---

**2026-12-08 发布记录：在场财务三阶段全量发生产 `ce1cf07`（导入管线 + DB 管报 + 场景 19 模板）；生产库先备份后 additive 7 表 + `MGMT_PACK`；首次管报导入 1,917 行。**

授权与窗口：田昊当日明确「发布生产」，范围「全量代码 + 导入 1,917 行」，库变更「备份后加表」，并确认「授权白天发布，现在全量执行」（非凌晨窗口，属一次性例外，不延续）。基线 `f55bcb0`（tag `prod-presence-20261207-1408-dashboard-fullui`）。功能分支 `feat/finance-architecture-20261208` 在干净 release 工作树合并 `origin/main`（merge `53c5b5c`，fixture 修复 `b742ec2`，controller 测试异步化 `1823d97`），二轮修下钻文案 `ce1cf07`。

DB：`mysqldump 8.4` 需 RELOAD（应用账号无），改用 Node+Prisma 逐表导出可还原 SQL 逻辑备份：`/root/backups/prod-presence-db-20261208-1044.sql.gz`（116 表 / 12,867 行 / 2,506,217 B / sha256 `f5194421c0a26d3be2fef9ce31f7c208bb140aa8dbb8ac068b758079d96239e9`；`gzip -t` 通过，含 CREATE TABLE 与 INSERT；manifest 同行数）。additive diff 仅 1 条 `fg_import_batch.dataset` 枚举追加 `MGMT_PACK` + 7 张 `fg_mgmt_*` 建表；先备份后应用，应用后 7 表存在、枚举含 `MGMT_PACK`、`fg_import_batch` 原 11 行不变。首次 dump 因 Prisma `SHOW CREATE TABLE` 列名取错（f0/f1）写出 116 处 `undefined;`，已修正重导并复核建表数=116。

CI/部署：run `47973570039`（1823d97）build-check 与 deploy 均 success，10:49–10:50 CST 上线（server/admin/h5 同步，PM2 首次重启）；run `47975523417`（ce1cf07）11:02–11:05 CST，PM2 于 11:04:58 二次重启，健康探针通过。部署备份：server `/tmp/server-dist.bak-20261208-104903.tar.gz`、`/tmp/server-dist.bak-20261208-110406.tar.gz`；admin `/tmp/fullyu-dist-admin.bak-20261208-104901.tar.gz`、`-110404.tar.gz`；h5 同时间戳。

导入与验收：`POST /api/v1/finance/group/import/MGMT_PACK` 导入 `轻疗_管报数据集_202507-202610_v2_20261208.xlsx`（sha256 `3e002415…4b374879`），批次 `cmxe432in0000vr18zpff2gfl`：1,917/1,917、`IMPORTED`、金额 5,198,455.64；7 表行数 1,764/30/16/28/26/37/16；`mgmt-pack/status` `allOk=true`（10 项勾稽）；看板 200（meta v3），下钻 base A 5,198,455.64 / B 5,071,300.62；场景 21、模板 19；`/api/v1/health` database/redis ok；`/admin/` 200；`KINGDEE_*` 0 个、导出开关关闭；未创建/确认任何凭证，未新增金蝶快照。发布后把下钻页「测试草稿 · 未发布生产」改为「管理口径 v3 · 未入账 · 折旧待核实」（含期望 fixture，5 套 37 条 Jest 通过）。

tag：`prod-presence-20261208-1106-finance-architecture`（ce1cf07）。回滚：代码回 `f55bcb0`；server/admin/h5 解对应 bak 后重启并复核；DB 备份仅在数据损坏时按批准恢复；additive 表通常保留。未验证/待确认：生产账号登录后的页面级渲染与图表交互；财务签字 §5-1/2/5/6 仍待完成（Q-N21 折旧 B、Q-N22 科目映射、Q-N23 退款/归零模板、S-16 四件套）；`fg_report_snapshot` 未落库定版。
---

**2026-12-04 决定：轻疗后台礼品卡收款统一走总公司“上海馥愈企业发展有限公司”商户，不再继承礼品卡所属门店的支付商户。**

原因：礼品卡收款合成订单原先携带 `shopId`，`PayService` 会按门店选择商户（1号店→来福士、8号店→世纪汇、其他→总公司），导致礼品卡款可能进入门店/子公司账户。现在收款单仍保留 `shopId` 做业务归属，但二维码出码与微信落地页支付使用不带 `shopId` 的合成订单，统一走 `PAY_SYS_ID_1` 总公司商户；普通商城订单路由不变。验证：新增 2 条回归用例，旧实现均因 `shopId=8` 失败；修复后 `GiftCardPaymentServiceTest` 20/20 通过，`mvn -o -pl mall-admin -am -DskipTests package` 通过。全量 967 用例仅有 `GiftCardPrepaidLedgerTest` 3 个既有空指针错误。当前未提交、未推送、未部署；回滚可还原本分支这两个文件。

---

**2026-12-07 决定：时叙「灵活用工」权限目录以共享包 dist 为发布产物，角色模板变化必须同步补齐现有角色；总部运营 `r-ops` 已追加 3 项 hr 权限，测试与生产均已生效。**

原因：生产前端和后台合作者代码已存在，但 `/opt/teahour/app/packages/shared/dist` 仍是 2026-11-26 旧产物，只有 38 项权限且没有 `hr` 模块；角色权限页直接渲染后端 catalog，所以看不到「灵活用工」。仅改数据库角色虽能短暂显示菜单，但后续保存角色仍可能丢失 hr 权限。本次从 `origin/main` `f55bcb0` 干净 worktree 重打 `@teahour/shared`，`dist/index.js` SHA-256 为 `9fcae717c084cb6e858a93c010628103f601d76ed7e8382ca8aebc051c05a879`，同步测试与生产并重启各自 API；仅给 `r-ops` 追加 `hr:view`、`hr:edit`、`hr:sensitive`，其他角色与权限未改。

备份：测试 `/root/backups/test-teahour-rbac-20261207-171350`，生产 `/root/backups/prod-teahour-rbac-20261207-171508`。生产 `teahour-api` 于 2026-12-07 17:15:23 重启（本次为用户当轮明确要求的生产修复，未在 00:00–06:00 窗口执行）；测试 `teahour-test` 同批重启。验证：两环境 `/api/admin/permissions` 均返回 41 项权限、含 `hr` 模块及 3 项 hr 权限；`/api/admin/roles` 中 `r-ops` 均含这 3 项权限，生产从 17 项变为 20 项、测试从 19 项变为 22 项；生产实际 `r-ops` 账号 `/admin/me` 返回 3 项 hr 权限；生产后台刷新后角色抽屉显示「灵活用工」且 3 项均勾选；`systemctl is-active teahour-api` 为 `active`，`/api/health` 返回 HTTP 200、`ok=true`。未改源码、未提交、未推送，未夹带其他生产变更。

回滚：测试与生产分别解包上述备份目录中的 `shared-dist.tgz` 覆盖 `/opt/teahour/app/packages/shared/dist`（测试为 `/opt/teahour-test/app/packages/shared/dist`），并用备份的 `r-ops.before.json` 恢复角色权限，然后重启 `teahour-test` / `teahour-api`。

---

---

**2026-12-07 决定：时叙「带回家」升级为线上零售（到店提货 + 快递到家），不新增小程序；发货管理补在时叙后台既有零售页，作为「时叙 React 后台冻结」规则的一次明确例外（退出条件：零售后台继续变重时整体评估迁 CRM 平台）。**

原因：小红书等渠道问家具/茶包/精油等零售商品时没有线上商品页可付款；时叙本来就是体验式零售入口（「带回家」模块已有商品/购物车/优惠券/汇付支付/退款引擎，零售订单已落 `storeId='brand'`），扩这一层比新开一个小程序便宜且不增加小程序数量。一期以小件快递为主，椅子等大件走小红书店铺人工（不进 v1）。设计稿 `docs/superpowers/specs/2026-12-07-shixu-takehome-online-retail-design.md`，计划 `docs/superpowers/plans/2026-12-07-shixu-takehome-online-retail.md`。不要再讨论“新建商城小程序/独立网页”方案。

---

**2026-12-08 发布记录：在场老师合作费用结算/推荐分成/四维评价/双口径看板发测试并全量发生产 `401f3df`；生产库先备份后 additive 9 表 + 3 列 + 触发器 + 2 条种子。**

范围：仅 `presence`，42 个文件（+1623/−104），`5f0a469` + merge `401f3df`（基线 `7bd0d42`）；无依赖/lock 变更，无新增环境变量。

测试（test-presence @ 8.133）：真实 MySQL `fullyu_test`（隧道 13317）回归 7 套 45 条全过（138.141s），含并发确认账单/关账保护；`env-switch` 5/5；`build:mp-weixin` 发布门禁通过（未上传）。测试 schema 更新 + Linux Prisma Client 重生成，未重跑 DDL（12-07 已建对象，复核 9 表/3 列/触发器仍在）。`deploy-test-env.sh presence` 发布 `20261208-140357`，备份 `/root/backups/test-presence-20261208-140357.tar.gz`、admin `/root/backups/test-presence-admin-20261208-140344.tar.gz`；H5 覆盖到 `admin/dist/mp`（不带 --delete）。探针：`teacher-fees` 404→401、`reviews/dimensions` 404→200、`trainer-portal/fees` 404→401、health 200、`/` 200、`/mp/` 200；admin index md5 `c46bc8…`、H5 `928994…`，公网=服务器文件。

生产库：先做逻辑备份 `/root/backups/prod-presence-db-20261208-1412.sql.gz`（123 表 / 14,787 行 / 2,705,734 B / sha256 `7970fb3f…`；`gzip -t` 通过，123 个 CREATE TABLE，0 处 `undefined;`）。additive 脚本改为生产门禁 `DATABASE()='fullyu'` 后用 mysql CLI（无 `--force`）执行，输出 `verified_database/fullyu`。应用后：8 张 `teacher_*` + `review_dimension_versions`、`reviews` 2 列、`presence_finance_entries.teacher_fee_kind`、触发器 `teacher_referral_immutable`（BEFORE UPDATE）、种子 `teacher_fee_defaults`（shareBps 5000）与四维版本 1 条；存量行数不变（reviews 1、presence_finance_entries 17、orders 9；system_configs 2→3）。上线前用与 CI 相同的 `prisma migrate diff` 复核：无 ADD COLUMN/CREATE TABLE（仅遗留 DROP/FK 漂移，`db push` 按设计告警跳过）。

生产部署：`7bd0d42..401f3df` 推 `main`；`小程序环境门禁` run `48001067195` success；`CI/CD` run `48001067059` build-check 06:17:58–06:20:00Z、deploy 06:20:03–06:21:18Z 均 success（14:20–14:21 CST），PM2 `fullyu-api` online（restarts 4）。部署备份 `/tmp/server-dist.bak-20261208-142030.tar.gz`、`/tmp/fullyu-dist-admin.bak-20261208-142028.tar.gz`、h5 同时间戳。探针前后：`teacher-fees` 404→401，`reviews/dimensions` 404→200（返回四维种子），`trainer-portal/fees` 404→401，health 200（database/redis ok），`/` 与 `/admin/` 200；admin index 公网=ECS md5 `929ea9…`，H5 公网=ECS md5 `928994…`。tag `prod-presence-20261208-1421-teacher-fees`。

回滚：代码回 `7bd0d42`；server/admin/h5 解上述 `/tmp/*.bak` 后 `pm2 restart fullyu-api`；DB additive 表/列通常保留（备份仅在数据损坏时按批准恢复，触发器可单独 DROP）。未验证/遗留：小程序上传-提审-发布需人工（发布包门禁已过，本次未上传）；生产登录后的页面级渲染未验；`qa/worktrees/presence-teacher-20261207` 工作树与功能分支待确认后清理。

---

**2026-12-08 记录：在场小程序开发版 `2026.12.8.1` 已上传（miniprogram-ci，AppID `wxa7572dea26f5f4e4`，1,005,939 B）；未设体验版、未提审、未发布。**

内容：老师合作费用结算、推荐分成、四维评价与老师费用门户。源码为 `main` `401f3df`（与本轮生产同批，tag `prod-presence-20261208-1421-teacher-fees`），构建走 `build:mp-weixin` 并经 `mp-release-gate`（`request.js` 含生产+测试双域名、环境仅由 `envVersion` 判定）；上传前复核 `app.json` 无 `pages/member` 注册，zip 644,597 B、代码文件 167 个、产物目录 220 文件 / 1.4 MB。快照 `~/Desktop/_releases/presence/20261208-143647-v2026.12.8.1`（manifest 含 treeSha256）。回滚：公众平台「版本管理」回指上一开发版 `2026.12.1.1`。遗留人工项：设为体验版 → 真机验收 → 提交审核 → 发布，均需公众平台手动完成（CLI 无此权限）。

---

**2026-12-08 发布记录：在场导师管理去掉时薪显示（卡片/编辑抽屉/添加弹窗），测试+生产 `d44c6c1`。**

范围：仅后台单文件 `presence/apps/admin/src/views/education/trainer/index.vue`（+1/−16）：移除导师卡片「时薪 ¥x」、编辑抽屉「时薪（由等级配置决定，不可修改）」、添加弹窗「时薪（自动取等级配置）」，并删掉随之无用的 `getLevelRate()` 与 `levelOptions.hourlyRate`；不动导师等级页（默认时薪配置）、导师入驻审核、财务页。无 server / DB / 依赖 / 环境变量变更。原因：实际结算按固定课酬/收益分成等多种模式，与导师档案时薪无关（用户决定）。

测试（test-presence @ 8.133）：`release-check.sh --project presence` 9/9（shared / prisma generate / server / admin 含 vue-tsc / H5 / mp type-check）；`deploy-test-env.sh presence` 发布 `20261208-150425`（备份 `/root/backups/test-presence-20261208-150425.tar.gz`，905K）。探针：`/` 200，index md5 `53f11f…` 公网=本地；导师页 chunk `index-CLl2ZbW6.js` md5 `c6c326…` 公网=本地，`时薪 ¥` / `由等级配置决定` 0 命中；health 200。

生产：`f645944..d44c6c1` 推 `main`；`CI/CD` run `48008168042` build-check 07:09:19–07:11:39Z、deploy 07:11:42–07:13:02Z 均 success（15:09–15:13 CST），admin 备份 `/tmp/fullyu-dist-admin.bak-20261208-151211.tar.gz`。探针前后：`由等级配置决定|时薪 ¥` 在 `/opt/fullyu/apps/admin/dist/assets` 0 命中；admin index 公网=ECS md5 `14ca27…`；导师页 chunk `index-DqYJrMkg.js` md5 `cde76271…`（时薪 0 命中）公网=ECS；health 200。tag `prod-presence-20261208-1514-trainer-wage`。

回滚：代码回 `f645944`；admin 解 `/tmp/fullyu-dist-admin.bak-20261208-151211.tar.gz` 覆盖 `/opt/fullyu/apps/admin/dist`（纯静态，无需重启）；server 无变更。遗留：生产登录后导师页未实际点开渲染验证（产物与 chunk 已核）；导师等级页「默认时薪」、入驻审核时薪录入未动。

---

**2026-12-08 发布记录：在场导师等级页去掉「默认时薪」、入驻审核去掉时薪录入，测试+生产 `ff1a585`。**

范围：仅后台两文件（+7/−30）：`views/education/trainer-level/index.vue` 移除「默认时薪」列与表单项、副标题改为「配置各等级名称与排序…」；`views/education/trainer-application/index.vue` 移除等级下拉的时薪展示、审批弹窗「时薪（元/课时）」录入及 `onLevelChange`。原因：与结算无关（实际按固定课酬/收益分成结算），用户决定。不动 server / DB / 财务结算页（`finance/presence` 导师结算表「时薪」保留）。server 审批 DTO `hourlyRate` 仍可选，缺省自动取等级配置，无兼容问题。无依赖 / 环境变量变更。

测试（test-presence @ 8.133）：`release-check.sh --project presence` 9/9；`deploy-test-env.sh presence` 发布 `20261208-152808`（备份 `/root/backups/test-presence-20261208-152808.tar.gz`）。探针：`/` 200，admin index md5 `68babbd0…` 公网=本地；等级页 chunk `index-37N1GDGu.js` md5 `796a692b…`、审核页 chunk `index-DvQdctXG.js` md5 `f4afebd7…` 公网=本地；全量 assets 中 `默认时薪` / `时薪（元/课时）` 0 命中；health 200。

生产：`2334b08..ff1a585` 推 `main`；`CI/CD` run `48011559965` build-check 07:32:55–07:35:02Z、deploy 07:35:05–07:40:54Z 均 success（15:32–15:40 CST），admin 备份 `/tmp/fullyu-dist-admin.bak-20261208-154002.tar.gz`，PM2 `fullyu-api` 于 15:40:45 重启（server 无代码变更，同版重建）。探针前后：`默认时薪|时薪（元/课时）` 在 `/opt/fullyu/apps/admin/dist/assets` 0 命中；批内新串「导师档案选择等级时按此展示」命中 `index-B2ORuX3j.js`（md5 `0cd9d064…`）与 `index-legacy-DUsJvoCq.js`（md5 `af1a0114…`），公网=ECS；admin index 公网=ECS md5 `c215b5…`；health 200。tag `prod-presence-20261208-1543-trainer-rate`（ff1a585）。

回滚：代码回 `2334b08`；admin 解 `/tmp/fullyu-dist-admin.bak-20261208-154002.tar.gz` 覆盖 `/opt/fullyu/apps/admin/dist`（纯静态，无需重启）；server 无变更。遗留：生产登录后两页未实际点开渲染验证（产物与 chunk 已核）；`qa/worktrees/presence-trainer-rate-20261208` 工作树与 `fix/presence-trainer-rate-20261208` 分支待确认后清理。

---

**2026-12-08 发布记录：导师门户导航让开微信胶囊、提案课程分类读值集、审批售价「元」入库转「分」，测试+生产 `2cc7fb6`。**

范围：仅 4 文件（+83/−4）：`PortalNav.vue` 顶部 padding 改为 `statusBarHeight + headerTop`，9 个导师门户页右上按钮不再与微信胶囊重叠；`proposal-edit/index.vue` 课程分类改读公开值集 `course_tag`（进入页面强刷、值集为空回退内置项、编辑旧提案保留已下线已选值）；`trainer-portal-admin.service.ts` 审批通过建课 `originalPrice` 改为 `Math.round(price * 100)`（提案 `finalPrice` 仍存元）；新增 `money-units.spec.ts` 回归（299→29900、299.5→29950，红绿验证）。不动 admin、DB schema、依赖。

测试（test-presence @ 8.133）：`deploy-test-env.sh presence` 发布 `20261208-162445`（备份 `/root/backups/test-presence-20261208-162445.tar.gz`）。探针：presence-test 16:27:05 重启，`trainer-portal-admin.service.js` md5 `d4dff9f7…` 本地=ECS，含 `Math.round(price * 100)`；health 200；`dicts/items?code=course_tag` 返回 4 项。

生产：`14d3407..2cc7fb6` ff 推 `main`；`CI/CD` run `48019082739` build-check、deploy 两 job 均 success；server 备份 `/tmp/server-dist.bak-20261208-162552.tar.gz`、admin `/tmp/fullyu-dist-admin.bak-20261208-162549.tar.gz`、h5 `/tmp/fullyu-dist-h5.bak-20261208-162549.tar.gz`，PM2 `fullyu-api` 于 16:26:32 重启。探针：`presence.fullyu.cn/api/v1/health` 200；生产 dist 同 md5 `d4dff9f7…` 且含修复串；`dicts/items?code=course_tag` 200/4 项。tag `prod-presence-20261208-1628-trainer-portal`。

小程序：开发版 `1.0.20261208` 已上传（appid `wxa7572dea26f5f4e4`，`__FULL__` 1,006,338 B），发布构建串 `mp-release-gate`（release=生产 / trial·develop=测试）；体验版设置、提审、线上发布仍人工。发布前快照 `~/Desktop/_releases/presence/20261208-162720-v1.0.20261208`。

回滚：代码 `git revert 2cc7fb6`（或重发 `14d3407`）；生产 server 解上述 `server-dist.bak` 覆盖 `/root/fullyu/apps/server/dist` 后 `pm2 restart fullyu-api`，admin/h5 解对应备份覆盖（纯静态）；测试解 `/root/backups/test-presence-20261208-162445.tar.gz` 后重启 `presence-test`；小程序在公众平台回退体验版到上一上传版本。遗留：工作树 `qa/worktrees/presence-trainer-portal-20261208` 与分支 `fix/presence-trainer-portal-20261208` 待确认后清理；导师门户/提案页未在真机逐页点验（产物与门禁已核）。

---

**2026-12-08 决定：删除场地前先统计预约记录，存在预约时返回业务提示，不再透出 `venue_id` 外键报错。**

原因：`venues` 有两条 `ON DELETE RESTRICT` 外键（`courses.venue_id`、`venue_reservations.venue_id`），`VenueService.remove()` 只拦截了课程；纯租赁/内部预约占用的场地会直接触发 Prisma P2003（用户报错 `Foreign key constraint violated: venue_id`）。现删除前统计预约数并拦截「该场地存在 N 条预约记录，请先取消预约后再删除」，保留合同/收款等财务追溯数据（方案经用户确认：友好拦截，不级联删除）。验证：新增 `presence/apps/server/test/venue-remove.spec.ts`，旧实现复现同款外键报错（红），修复后 3/3 通过；`course-venue-lifecycle` 8/8 回归通过；`tsc --noEmit` 与 `nest build` 通过。当前仅本地提交，未推送、未部署。

**2026-12-08 开发记录：导师可授课时间改为「场地+日期+1 小时时段」，测试已生效，生产未动，分支未推送 `39f62e8`。**

决定：导师申请与已入驻维护共用一套「可授课时间」——先选场地（单选）与日期，公开接口按场地营业时间返回 1 小时格子并扣除预约/当天已过，导师多选时段后加入意向日期列表；选填，最多 10 条、今天~+90 天；仅作排课参考，不占场地、不做导师互斥（用户确认）。首页保留「入驻资料」卡并新增「可授课时间」卡。旧 `availableDays` 字段保留展示但前端不再发送。

实现：server 新增 `availability.ts` 纯函数（营业时间/切格/占用/过期/校验）与 18 条单测；`trainer_profiles.availability JSON NULL`（additive SQL）；公开 `GET trainer-portal/venues/:id/slots`；`me/updateMe/apply/审批通过` 全链路读写；admin 审核详情按区间格式化展示；小程序新增 `AvailabilityPicker` 与已入驻维护页，申请页替换星期选择。

修复：预约表 `date` 存在两种写入口径（课程=本地零点、后台手填=UTC 零点），原精确相等查询会漏掉后台预约；改为 `localDayRange` 本地日区间查询，补单测钉死。

测试（test-presence @ 8.133）：备份 `/opt/presence-test/backups/presence-before-trainer-availability-20261208-180606.sql.gz`（3.2M，sha256 `f14c6549…`）；DDL 后 `availability json YES NULL`。部署 `20261208-180634`、`20261208-181544`（备份 `/root/backups/test-presence-20261208-181544.tar.gz`；回滚解此包覆盖 `apps/server/dist` 后重启 `presence-test`）。**注意**：`deploy-test-env.sh` 只传 server/admin dist，本批新增了 shared 导出与 Prisma schema 字段，手工补了：schema 备份 `/root/backups/schema-before-trainer-availability-*.prisma` 后同步并 `prisma generate`；shared dist 备份 `/root/backups/test-presence-shared-20261208-182213.tar.gz` 后同步。探针：health 200；`/options` 4 场地；`/venues/cmwen…/slots` 2026-12-29 的 19:00/20:00 因课程预约占用=false、18:00/21:00=true；当天 18:19 时 ≤18:00 全 false；过去日期 400。导师登录：`me` 200 且 `availability=[]` → `PUT me` 合法条目 200，读回含场地名 → 占用时段 400「已被占用或已过时间」→ +175 天 400「最多只能登记 90 天内的日期」→ 恢复为空。小程序：`build:mp-weixin` + `mp-release-gate` OK；开发版 `1.0.20261208.1` 已上传（`__FULL__` 1,022,523 B）。

未做/遗留：生产零接触（未推 `main`、未触发 CI）；admin 审核详情未造测试申请点开验证（构建通过、格式化单测覆盖）；H5 未构建；体验版设置/提审/发布人工；工作树与本分支（含上一批 `presence-trainer-portal-20261208`）待确认后清理。回滚：测试 server 解 `/root/backups/test-presence-20261208-181544.tar.gz` 覆盖 dist 并重启；schema/shared 解对应备份；代码 `git revert 39f62e8 5d4cee3 c85dd81 fb5a4a2`；`availability` 列为可空新增列，保留不影响旧代码。

---

**2026-12-08 决定：时叙合作者管理对 `hr:view` 明文展示手机号/身份证/银行卡并支持名册 CSV 导出；入职新增鞋码（34–47 必填）；店长与财务角色收回 `hr:*` 权限。**

原因：合作者页面原本打码且需逐条解锁，总部无法核对也无法导出；权限只放给超管与总部运营（用户确认：店长、财务都移除）。实现口径：证件照与审核仍限 `hr:sensitive`；导出 `GET /admin/employees/export` 复用列表筛选与数据范围，写「导出合作者名册」日志且不落证件号；CSV 带 UTF-8 BOM，长数字加 `="…"` 文本锁；`employees.shoe_size` 只增列（空串=存量未填）。验证：`employees.spec.ts` 11/11，server/admin `tsc --noEmit` 通过，`release-check --project shixu` 通过；测试 18:40、生产 18:43 部署，tag `prod-shixu-20261208-1843`。不要再讨论「是否打码/是否需要解锁/导出格式选型」。

---

**2026-12-08 发布记录：导师可授课时间（场地/日期/1 小时时段）+ 删除场地前拦截预约，测试+生产 `1a97ae9`。**

范围：本批三部分——① 导师可授课时间全链路（server 纯函数/公开 slots/me/updateMe/审批写读、admin 审核详情格式化、小程序 AvailabilityPicker/维护页/申请页/首页新卡）；② 此前本地 main 两条未发布提交（`c08790b` 删除场地前统计预约并友好拦截、`b3b749d` 决策文档），经用户确认「一起发布」；③ 合并 `origin/main`（时叙 `f7a76eb`、`393f594`）。DB 仅新增可空列 `trainer_profiles.availability JSON NULL`。小程序开发版 `1.0.20261208.2` 已上传（`__FULL__` 1,022,523 B，release gate OK），体验版/提审/发布人工。

测试（test-presence @ 8.133）：`release-check.sh --project presence` 9/9；部署 `20261208-183835`（dist 备份 `/root/backups/test-presence-20261208-183835.tar.gz`）；手工补 schema + `prisma generate`、shared dist（备份 `/root/backups/test-presence-shared-20261208-182213.tar.gz`）与 DDL；DB 备份 `/opt/presence-test/backups/presence-before-trainer-availability-20261208-180606.sql.gz`。探针：health 200；slots 2026-12-29 19:00/20:00=false、18:00/21:00=true；登录态 `me/updateMe` 合法保存、占用拒绝、超 90 天拒绝、恢复为空；`venue.service.js` md5 本地=ECS 且含「预约记录」。

生产（presence @ 120.55.36.3）：`393f594..1a97ae9` 推 `main`；`CI/CD` run `48043177157` build-check 全绿，deploy 在「Deploy server over SSH」失败——生产库历史漂移使非交互 `prisma db push` 被跳过，缺列兜底检出 `ADD COLUMN availability` 后按设计中止。此时为半部署：admin/H5 已换新（18:48），`apps/server/dist` 已清空，PM2 旧进程靠内存运行。经用户授权（先选「补列+重跑 CI」，后改「手工收尾」）：生产库执行 `ALTER TABLE trainer_profiles ADD COLUMN availability JSON NULL`（前 `[]` → 后 `json/YES`，复核 `no_additive_gap`；遗留 17 处 DROP 漂移不拦）；ECS 上按 CI 同款顺序补跑 shared build → `prisma generate` → `npx tsc` → `pm2 restart fullyu-api`（restart_time=9，health attempt 2 通过）。探针：公网 health 200；slots 200（09:00–21:00 共 12 格全 true，该场地当日无预约）；admin index md5 `2dbf76aa…`（基线 `16d11647…`），chunk `index-legacy-B0ft2ZUK.js` 含 `availability` 审核渲染分支；H5 目录含 `pages-trainer-portal-availability-index.*`，默认站 80 200；DB 列已存在。tag `prod-presence-20261208-1923-trainer-availability`（`1a97ae9`）。注意：该次 CI run 仍为红（未重跑），后续触碰 `presence/**` 的 main push 会正常触发新 run。

回滚：代码回 `393f594`；server 解 `/tmp/server-dist.bak-20261208-184918.tar.gz` 覆盖 `apps/server/dist` 后 `pm2 restart fullyu-api`；admin/h5 解 `/tmp/fullyu-dist-admin.bak-20261208-184915.tar.gz`、`/tmp/fullyu-dist-h5.bak-20261208-184915.tar.gz` 覆盖（纯静态）；DB 可 `ALTER TABLE trainer_profiles DROP COLUMN availability`（新增可空列，旧代码不读）。遗留：生产未用真实导师账号走 `me/updateMe`（公开 slots 与 admin 产物已核）；体验版/提审/发布人工；工作树 `presence-trainer-availability-20261208`、`presence-trainer-portal-20261208` 与对应分支待确认后清理。

---

**2026-12-09 决定：课程结算设置迁入课程管理（默认按小时，可改分成），全局统一次月 3 号出账，结算管理按老师汇总、明细按课程，手动出账按最新设置整体重算，人工调整即锁定；取代 2026-12-07 结算规则的「设置页配置出账日、按节计费」部分。**

原因：原结算管理设置页的分成规则不直观、无操作留痕，选择课程时同名课程无法区分；用户要求出账日全局固定、默认按小时、分成可选，结算单可追溯。口径经用户确认：① 按小时 = 课程时薪（默认取导师资料/等级时薪，可改）× 单节课时 × 总节数；② 分成 = max(0, 实收 − 成功退款 − 已确认直接成本) × 比例，成本按课程每月登记一次，未确认则该课程分成挂起（COST_UNCONFIRMED）；③ 渠道费保留，全局默认 20%，并入老师月度账单；④ 出账日固定次月 3 号 00:00（北京时间），不再按规则/课程单独配置。

实现：`courses` 增 `settlement_mode`（HOURLY/SHARE，默认 HOURLY）/`settlement_hourly_rate_fen`/`settlement_share_bps`（默认 5000）/`settlement_updated_by`，新增 `course_settlement_changes`（设置变更留痕）与 `course_settlement_costs`（课程月度直接成本）；建课自动取导师时薪（资料优先、等级兜底）或复制来源课程设置，改设置写审计；课程列表/详情显示结算标签并可改。服务端 `teacher-fees.rules/service` 重写核算、出账、确认、调整、成本、推荐渠道费逻辑，结课即核算 + 每 10 分钟补算近 45 天，月末关账前先跑当月核算；出账批次确认后不可变，迟到差额顺延下一开放月；人工调整 = 最终金额 + 永久锁定（按 requestId 幂等）。管理端结算页改为「按老师汇总（可展开课程明细）/未出账课程/月度账单/入账流水/推荐归因」，行内可看依据、调整、登记成本；原结算表降级为只读历史 + 单笔调整。同名课程在筛选与明细中带日期、导师与短 ID 区分。

验证：`tsc --noEmit`、`vue-tsc --noEmit`、`nest build`、`vite build` 通过（仅 chunk 体积警告）；Jest `teacher-fees-rules` + `course-list-lifecycle` 16/16 通过；`teacher-fees-integration`（真实 MySQL `fullyu_test`）已按新口径重写但未执行。状态：本记录随分支 `feat/presence-course-settlement-20261209` 提交；additive SQL（`presence/apps/server/prisma/additive-course-settlement.sql`）与测试/生产发布按当次部署授权执行，发布结果另记。

---

**2026-12-09 发布记录：课程结算重构（设置迁入课程管理、统一按月出账）发测试与生产 `459f993`。**

范围：课程结算字段/变更留痕/课程月度成本两表 + 结算服务与后台页面重写。历史中的课程生命周期修复（`e249df4` 跨天课程次日结束与自动结课、`ea6919a` 往期课程包含自动结课）此前已由 CI run `48203832853` / `48204609813` 发过生产，本次不新增。

测试（test-presence @ 8.133）：DB 为 `fullyu_test`，执行前备份 `/opt/presence-test/backups/presence-before-course-settlement-20261209-101521.sql.gz`（3.2M，含 Dump completed），执行 additive SQL 后 4 列/3 列/2 表齐全，12 节课程时薪全部回填（资料时薪），`teacher_fee_defaults.settlementDay=3`；schema 备份 `/root/backups/schema-before-course-settlement-20261209-101612.prisma` 后同步并 `prisma generate`（DMMF 已含新模型）；`deploy-test-env.sh presence` 发布 `20261209-101636`（server 备份 `/root/backups/test-presence-20261209-101636.tar.gz`），unit active。探针：health 200；`GET /api/v1/courses/probe/settlement` 404→401；后台产物含「课程结算设置」；tag `test-presence-20261209-1028-course-settlement`。该脚本只备份 server dist，admin 回滚需按旧 commit 重新构建。

生产（presence @ 120.55.36.3）：DB 为 RDS `fullyu`，执行前备份 `/root/backups/fullyu-before-course-settlement-20261209-102153.sql.gz`（2.6M，含 Dump completed），additive SQL 执行成功，8 节课程时薪回填；推 `main` `ea6919a..459f993`，CI run `48212527461` 的 build-check 与 deploy 均 success，PM2 `fullyu-api` 重启（uptime 52s，restarts 13），部署后库结构未回退（4 列/3 列/2 表仍在）。探针：health 200；新路由 404→401；admin 公网 `index.html?cb` md5 = 宿主 `ac715003d5ec68a39f92e5e7d89181a6`，产物含「课程结算设置」。tag `prod-presence-20261209-1027-course-settlement`（`459f993`）。回滚：代码回 `ea6919a`；server/admin 用 CI `/tmp/*.bak-*`（或重发旧 commit）；新增列/表保留不影响旧代码。未验证：后台登录后的页面点验、真实 MySQL 集成测试（`teacher-fees-integration`）未执行、旧结算/课次存量未清理。

---

**2026-12-09 决定：修正课程结算口径——按小时只乘课程单次时长；切换结算方式先冲回旧口径；恢复导师等级默认时薪；移除旧版结算入口与数据。**

原因：课程结算重构上线后用户核对发现三处问题：① 导师等级页没有默认时薪入口；② 分成课程没有成本确认入口，且历史错误金额（¥7200/¥14400）在切换后仍残留；③ 按小时把课程总节数（默认 12）乘进课时，单次课程被放大成 12/24 小时。另确认旧「历史按小时结算（存量，只读）」不再需要，视为无历史数据并清理。

口径（用户确认）：
- 按小时 = 课程单次时长（开始/结束时间，跨天按次日）× 课程时薪；`totalSessions` 只作课程档案，不参与计费。
- 课程改结算方式时，先在旧口径下冲回该课程累计（写负向流水），再按新口径重新累计；切换后旧口径不得在入账流水中残留正数。
- 导师等级恢复「默认时薪（元/小时）」；新建课程沿用“导师资料时薪优先、等级时薪兜底”，单门课程仍可单独覆盖。
- 分成课程在「未出账课程」与已核算明细都提供「直接成本」登记/确认；确认后才计算分成，未确认继续挂起。
- 删除旧版 `GET/PATCH /settlements` 后端接口与后台「历史按小时结算」区块；`settlements` 表保留但清空存量，旧财务流水读取逻辑保留（无数据即不影响报表）。

验证（本地 worktree `feat/presence-course-settlement-20261209`）：server `tsc --noEmit`、`nest build`，admin `vue-tsc --noEmit`、`vite build` 均通过；`teacher-fees-rules` 12/12 通过（已改为「单次时长 × 时薪」）。`teacher-fees-integration` 已按新模式更新（小时 ¥200；切换分成时流水为 +200/−200/+480；账单仍 ¥680），待在测试库执行。生产存量两条旧结算记录与错误应计流水待本次发布时按授权清理/重算。状态：本地未提交、未推送、未部署。

---

**2026-12-09 发布记录：结算口径修正（单次时长、模式切换冲回、等级时薪、成本确认、旧结算清理）发测试与生产。**

范围：运行时提交 `9056ae2`，测试修正 `215de7b`。按小时改为单次时长×时薪；课程改结算方式先在旧口径冲回；恢复导师等级默认时薪；分成课程提供成本确认；移除旧结算接口与「历史按小时结算」区块；清理旧 `settlements` 存量。

测试（test-presence @ 8.133，`9056ae2`）：`deploy-test-env.sh presence` 发布 `20261209-112432`（server 备份 `/root/backups/test-presence-20261209-112432.tar.gz`）。测试机 shared 产物缺 `courseDurationHours`，补发并备份 `/root/backups/test-presence-shared-20261209-113304.tar.gz`，重启后探针 200。`fullyu_test` 旧 `settlements` 10 条 + 关联财务分录 10 条，先备份 `/root/backups/fullyu_test-legacy-settlements-20261209033026.sql`（15,867 B）后清零；`teacher-fees-integration` 9/9 通过（小时 20000；切换分成流水 [20000,-20000,48000]；账单 68000；鉴权 401/403；并发确认）。失败用例残留的合成 `fee-test-*` 数据另备份 `/root/backups/fee-test-leftovers-20261209034250.json` 后清理。测试脚本不 `--delete`，旧 chunk 仍在目录中，但入口引用的新产物含新文案、无旧结算区块。tag `test-presence-20261209-1124-course-settlement-fix`（`9056ae2`）。

生产（presence @ 120.55.36.3，`215de7b`）：推 `main` 触发 CI run `48222765538`（build-check + deploy 均 success，11:44 CST）；PM2 `fullyu-api` online；health/admin 200；shared `courseDurationHours`、server 新公式、admin「默认时薪/课程单次时长/直接成本」均在，旧文案 0。生产旧 `settlements` 2 条 + 关联 `settle:` 财务分录 1 条（90,000 分），备份 `/root/backups/fullyu-legacy-settlements-20261209034623.sql`（9,417 B）后清零。11:50 定时核算结果：全感创造 1,440,000→120,000 分（2h×¥600；11 月已关账，差额 -1,320,000 入 12 月）；身心整合 720,000→SHARE/0，挂 `COST_UNCONFIRMED`（冲回 -720,000 入 12 月）；新生成有光正念 30,000、教练对话 90,000；账单 0 条（到期日 2027-01-03）。tag `prod-presence-20261209-1145-course-settlement-fix`（`215de7b`）。CI 备份：server `/tmp/server-dist.bak-20261209-114421.tar.gz`，admin `/tmp/fullyu-dist-admin.bak-20261209-114418.tar.gz`，h5 `/tmp/fullyu-dist-h5.bak-20261209-114418.tar.gz`。

回滚：代码回 `a8dc4fb`；测试/生产 server/admin 解对应备份；旧结算数据解备份 SQL；本次无 schema 变更，无需回滚表结构。未验证：后台登录后的页面点验（仅产物字符串与构建）；财务看板 `ensureThrough` 尚未触发，首次打开报表会按新的老师费用流水生成 `teacher-fee:` 分录；11 月已关账，修正差额在 12 月，手动出账请出 12 月；身心整合疗愈需先在结算管理确认直接成本。

---

**2026-12-09 决定：fde-kit 结构对齐为 `tooling/fde-kit/skills/` 复数版，合入 main 供云端任务直接读取。**

原因：两条并行分支各自产出了 `tooling/fde-kit/` 结构——`feat/fde-kit-20261209`（`5c27970`，单数 `skill/` + 根 `starter/` + `package_skill.py` + `verification/` 验收日志）与 `fix/presence-venue-delete-20261208`（`986952a`，复数 `skills/` 6 个 Skill + `pack-skills.mjs` + `README.md`）。核对确认 `skills/fde-delivery/` 是旧结构的完整超集：7 个同名文件一致，starter 收入 `assets/starter/`，`package-manifest.json` 完全一致；`986952a` 的 AGENTS.md 重写已覆盖 `5c27970` 的同名重写，feat 独有内容仅为 `docs/前端技术规范.md` 的锁文件规则，已一并带入。

执行：main 只保留 `skills/` 复数结构；不带入旧 `package_skill.py`（被 `pack-skills.mjs` 取代且引用旧路径）、根 `starter/`（已收为 `assets/starter/`）、`verification/` 验收日志（一次性证据，留在本地 feat 分支存档）、`starter/tests/tooling.test.py`（打包器按设计排除）。`feat/fde-kit-20261209` 视为被完全吸收，删除需另行授权。对齐后推送 main，云端任务 clone 默认分支即可读到全部 6 个 Skill。

---

**2026-12-10 发布记录：导师入驻申请照片改本地压缩提交（修复上传后跳登录页），测试+生产 `4ab6216`。**

范围：申请页是公开页，申请人没有导师令牌，原作品/证书照走鉴权接口 `/trainer-portal/upload`，匿名请求 401 后 `backToLogin()` 清令牌并 reLaunch 回门户登录页。改为与会员头像一致的本地压缩 data URL 随申请表提交（`compressImageToDataUrl`，长边 720、≤900KB/张、上限 3 张）；后端零改动（form 原样入库、审批复制到档案、`resolveImageRef` 透传 data URL）。admin 审核详情新增作品图预览（`a-image`），与上游 availability 格式化分支共存。同批合入本分支 3 个未发布提交（fde-kit `986952a`、部署文档 `907953c`/`30f89c2`，无运行时影响），并合并 `origin/main`（冲突处理：申请页保留上游「移除可授课时间」、保留本修复；admin 详情两分支并存）。验证：双端 vue-tsc 通过；H5 实测 data URL 预览、无 `/trainer-portal/upload` 请求、不回登录；`release-check.sh --project presence` 8/8 通过；本地 admin 产物 chunk 含 `key==="portfolio"` 与 `"availability"` 分支；微信包 `mp-release-gate` OK 且申请页不引用上传接口。

测试（test-presence @ 8.133）：`deploy-test-env.sh presence` 部署 `20261210-190930`，备份 `/root/backups/test-presence-20261210-190930.tar.gz`；探针 health 200、`systemctl is-active presence-test` active；admin index md5 `c321f8a8…` → `a0ab0ebe…`（与本地同产物一致）。注意：脚本仅备份 server dist，admin 回滚需重发上一 commit 产物。

生产（presence @ 120.55.36.3）：`94e84fa..4ab6216` 推 `main`；CI run `48532442037` build-check 与 deploy 均 success；探针 health 200、admin 200；admin index md5 `3358fed6…` → `4e02a6c7…`，ECS `assets/index-gLOcl3YP.js` 含 `key==="portfolio"`；H5 默认站 80 返回 200 且新 `pages-trainer-portal-apply-index.*` 200。小程序开发版 `1.0.20261210.1` 已上传（`__FULL__` 1,022,781 B），体验版/提审/发布人工。tag `prod-presence-20261210-1917`（`4ab6216`）。

未做/遗留：生产未用真实导师账号走一次申请上传（客户端修复，H5 已实测等价路径）；admin 详情未用真实登录账号人工点开（产物分支标记已核）；测试环境无 OSS 凭据，导师档案头像/作品集在测试仍无法服务端上传（历史遗留，与本修复无关）；体验版/提审/发布人工。回滚：代码回 `94e84fa`；生产按发布规范 §2 用 CI 备份或重发上一 commit 产物；测试解 `/root/backups/test-presence-20261210-190930.tar.gz` 覆盖 `apps/server/dist` 后重启 `presence-test`。

---

**2026-12-10 决定：499 联合权益按「轻疗单收银台 + 待领取」方案落地（用户当日确认，方案见 `docs/superpowers/specs/2026-12-10-joint-benefit-bundle-design.md`）。**

轻疗唯一收银台收 499，支付成功后发四项权益：轻疗 60 分钟服务（4×30 分钟券）即时到本地账户；CRM 按 90 天卡（报价=499，`FY_MONTH`）异步开卡，CRM 为会员卡唯一真源；在场/时叙收到签名推送的待领取记录，顾客首次登录各自小程序时自动领取（unionId 优先、手机号兜底），不发兑换码。整单退款仅当四项全部未使用，退款自动撤各端权益；会员卡不单独退款。券有效期 180 天、会员 90 天；一期只记录销售方=轻疗，三家线下结算，不做自动分账、不做三端收银、不回传外部核销状态。iOS 合规按「线下服务/到店核销」定位，不按虚拟商品售卖。

生产上线前置（缺一不可）：CRM 配好 90 天会员卡商品；轻疗后台建联合权益券模板并配 `JOINT_BENEFIT_LOCAL_COUPON_ID`；三端 `JOINT_BENEFIT_*` 密钥与地址配齐；未配 `joint-benefit.enabled` 前功能整体关闭。轻疗建表脚本 `sql/2026-12-10-joint-benefit.sql` + 菜单 `2026-12-10-joint-benefit-menu.sql`（prod 版已生成），清单与回滚见 `qingliao/tou-mall-server/sql/PENDING-PROD.md` 第二十一节。三端小程序登录领取提示已接入（`jointBenefit.claimed`），领取结果在各端既有「我的资产/我的权益」查看。

**2026-12-11 补充（用户当日口径纠正，覆盖上条的券表述）：** 轻疗对外只称「60 分钟抵用券」，不提张数/30 分钟逻辑；系统默认发 2 张 30 分钟券（`JOINT_BENEFIT_LOCAL_COUPON_COUNT=2`，原默认 4 已下调）。在场权益改为「¥299 课程抵用券」：发券 `REDUCE_BY amount=299`，课程价 ≤299 全抵、>299 补差价（原 `REDUCE_TO 0` 全免已废弃）。

**2026-12-11 13:0x 测试环境部署（用户当次授权；代码为未提交工作区，分支 `fix/presence-venue-delete-20261208`）。**
- 在场 test-presence：`deploy/scripts/deploy-test-env.sh presence` 发布 `20261211-130249`，备份 `/root/backups/test-presence-20261211-130249.tar.gz`（929K）；joint-benefit.service.js 本地/远端 md5 均为 `e3310048…`（含 `REDUCE_BY`/`299 元课程抵用券`）；重启后本机 health 200、公网 200、unit active。
- 轻疗 test-cityretreat：`scripts/deploy-test.sh`（未发前端）停在 `mall-test` 上就地打包，SQL 预检 61 脚本/142 对象与排序规则一致；备份 `/opt/fullyu-mall-test/backup/deploy-20261211-1303`；新 jar 311,830,465 B（13:04，服务器构建），`Started` 20.1s，健康 200、实例数 1、last-good 已刷新；jar 内 `local-coupon-count: ${…:2}`，JointBenefitService.class 含「轻疗 60 分钟抵用券」「在场 ¥299 课程抵用券」「部分使用」「已到账」；`/api/shop/authorized` 200、`/api/jointBenefit/status` 200（匿名态）。
- 回滚：在场解上述 tar 覆盖 `apps/server/dist` 后 `systemctl restart presence-test`；轻疗用 `backup/deploy-20261211-1303` 的 jar（或 `backup/last-good`）覆盖 target 后 `systemctl restart mall-test`。
- 未做：真实购买→发券→登录领取的端到端（需测试账号/微信）；测试库 `s_coupon` #10 标题仍为「联合权益·30分钟服务券」，改标题属测试库写操作，待单独授权。
---

**2026-12-11 发布记录：员工报销拆分与批量结算登记发测试与生产 `97743c1`。**

范围：报销台账拆为「员工报销 / 对公及其他 / 结算批次」；员工报销按垫资人+付款主体汇总未付，批量登记真实银行支付日期后置为已支付，支持撤销与审计；新增两张结算表与结算接口。运行时代码 `f3b14cb`，外键补充 `97743c1`。

测试（test-presence @ 8.133）：DB `fullyu_test`，发布前备份 `/opt/presence-test/backups/presence-before-employee-reimbursement-20261211-171936.sql.gz`（3.2M，sha256 `eadec526e82e0dcc7bc271a926812120bea363b91aec3fdd6f4094dcaa1e6bc1`）；执行 `additive-finance-group-v4.sql` 后 134→136 表，唯一索引与外键齐全；schema 备份 `/root/backups/schema-before-employee-reimbursement-20261211-171936.prisma`，`prisma generate` 后重启。发布 `20261211-172026`（server 备份 `/root/backups/test-presence-20261211-172026.tar.gz`，admin 备份 `/root/backups/test-presence-admin-20261211-171936.tar.gz`），`presence-test` 自 17:21:10 active。探针：health 200，`employee-summary`/`settlements` 401，journal 无错误；server 产物含 `REIMB_SETTLEMENT_CREATE`，admin 产物含「员工报销批量结算登记」；公网/宿主/本地 index md5 均为 `130e78160cbe20e7490d0c73f7ba7eb5`。tag `test-presence-20261211-1721-employee-reimbursement`（`97743c1`）。

生产（presence @ 120.55.36.3）：DB RDS `fullyu`，发布前备份 `/root/backups/pre-release/employee-reimbursement-20261211-172258/fullyu-before-employee-reimbursement.sql.gz`（2.6M，dump/live 均 134 表，sha256 `b181808d5bdcfde9f65c862c79801248d3756ffcf6ceaef5aaae95557737af66`），同目录保留 `dist-server.tgz`/`dist-admin.tgz`。执行 additive SQL 后 134→136 表，`fg_reimbursement` 行数 2425 不变，唯一键/索引/FK CASCADE 齐全；预演 CI `prisma migrate diff` 无 `ADD COLUMN|CREATE TABLE` 缺口（遗留 DROP 漂移不拦）。推 `main` `4ab6216..97743c1`，CI run `48753746308` build-check 17:26:17、deploy 17:27:52 均 success。探针：PM2 `fullyu-api` 17:27:44 重启，health 200，`employee-summary`/`settlements` 401；admin 于 17:25:42 切换，公网 index md5 `434cef325e0734b9e72e8cdd86997504`，入口 `index-legacy-INj8Mq7a.js` 动态引用 `index-legacy-C2rHl9o1.js`，该 chunk 含「员工报销/对公及其他/结算批次/垫资」。用户端在 17:25–17:27 窗口内仍看到旧页，产物与接口已核新，需硬刷新或重新进入页面。tag `prod-presence-20261211-1727-employee-reimbursement`（`97743c1`）。

回滚：代码回 `4ab6216` 并重发；或解 `pre-release/.../dist-server.tgz` 到 `/root/fullyu/apps/server/dist`、`dist-admin.tgz` 到 `/opt/fullyu/apps/admin/dist` 后 `pm2 restart fullyu-api`（admin 纯静态）。DB 新增两表旧代码不读取，可保留；确需回滚结构则先确认无结算数据后 `DROP TABLE fg_reimbursement_settlement_item; DROP TABLE fg_reimbursement_settlement;`；数据恢复用 pre-release 全量 dump。未验证：生产登录态页面点验与真实批量结算操作（本次仅单测 12/12、构建与匿名探针）；测试库未跑该功能的真实 MySQL 集成测试。另：本地 main 的未合并提交 `6aa42a3`（支付回调金额校验）不在本次范围，未推送未部署。

---

**2026-12-11 发布记录：499 联合权益上生产 `d71745d`（四端），tag 四个（presence/shixu/crm/qingliao-mall-api 各一）。**

背景：用户报告「会员卡续费拉起支付失败、499 购买也失败」。会员卡根因是生产 `BRAND_CRM_PURCHASE_ENABLED=0`（20:12 已授权开启并重启，备份 `/etc/fullyu/qingliao.env.bak-purchase-20261211-201203`）；499 根因是生产 jar（12-06）根本不含联合权益模块且四端数据/env 全未配置。用户授权「以上所有步骤都授权你直接执行」，按方案完成四端发布。

数据（生产库）：
- 轻疗 `tou_mall_current`（RDS rm-bp127）：执行 `sql/prod/2026-12-10-joint-benefit.sql` 与 `-menu.sql`，176→179 表；菜单 `ums_menu` id=204 挂 `growth`，授超级管理员；新建券模板 `s_coupon` id=10（`JointBenefit60`，「联合权益·服务抵用券」，minutes=30、use_type=0、state=1、valid_date=180；`JOINT_BENEFIT_LOCAL_COUPON_COUNT=2` 即 60 分钟）。备份 `/root/backups/pre-release/joint-benefit-20261211-2042*/tou_mall_current.sql.gz`（12.5MB）。
- 时叙 `teahour`：建 `joint_benefit_claims`（迁移 `20261210120000_joint_benefit_claim`）；建券模板 `coupons` id=`joint-tea-1`（¥30、180 天、claimable=0、active=1）。备份 `/opt/teahour/backups/joint-benefit-20261211-204239/teahour.sql.gz`（71KB/43 表）。
- CRM `crm`：新建商品 `FY_JOINT90`「Full愈联合会员90天」v1 ACTIVE 49900 分/90 天（权益/权益 JSON 复制 FY_MONTH v11，benefits 421B、perks 135B）。备份 `/root/backups/pre-release/joint-benefit-20261211-204239/crm.sql.gz`（2.76MB/35 表）。
- 在场 `fullyu`：`joint_benefit_claims` 由部署流程新建（136→137 表）。备份 `/root/backups/pre-release/joint-benefit-presence-20261211-204240/fullyu.sql.gz`（2.72MB/136 表）。

env（新生成两对生产 HMAC 密钥，值只落在 600 权限 env 文件，未回显）：
- 在场 `/root/fullyu/apps/server/.env.local` +2 键（备份 `.bak-jb-20261211-204732`）；时叙 `/etc/teahour/api.env` +3 键（`COUPON_ID=joint-tea-1`）；轻疗 `/etc/fullyu/qingliao.env` +13 键（ENABLED/499/id=10/count=2/PRODUCT_CODE=FY_JOINT90/两 base-url/两对密钥，备份同名 bak）。

部署与证据：
- 推 main `a7556ea..d71745d`；`mp-env-gate` success。CI run `48785949923` build-check success、**deploy job 在「Deploy server over SSH」失败**：`prisma db push` 被生产库**历史破坏性漂移**（courses.type 转 enum、drop brand_issue_attempts/phone、去 BRAND_CARD、drop 备份表）拒绝，drift 守卫报缺 `CREATE TABLE joint_benefit_claims` 而中止；此时前端 dist 已替换、server dist 已删除。已手工按同流程补完：仅建 claim 表（additive）→ drift 复检 0 缺口 → tsc → `pm2 restart --update-env`；mp 后台/h5 由 CI 第 8 步已同步。探针：health 200（本机+公网）、未签名 hook 401、pm2 正常。**CI 该 run 仍显示 failure（记录保留），后续 presence 任何 schema 变更仍需先手工 additive DDL 才能过闸。**
- 时叙：备份 `/opt/teahour/backups/joint-benefit-deploy-20261211-205515/`（server dist + schema）；schema 同步 + 生产 `prisma generate` + dist rsync + 重启。**事故**：root 生成 client 使引擎 `.so.node` 权限 711，teahour 用户 dlopen 被拒，服务 502 约 3 分钟；`chmod 755` 后恢复。探针：health 200（本机+公网）、hook 401、journal 确认 `JointBenefitModule` 与 `/api/hooks/joint-benefit(/revoke)` 路由。
- CRM：`build:mysql` 后 rsync dist 到 `/opt/fullyu-crm/apps/server/dist`（备份 `/root/backups/joint-benefit-crm-20261211-205724/server-dist.tgz`），重启 `fullyu-crm`；health 200、未授权 `bundle-revoke` 返回 401 信封（HTTP 200）。
- 轻疗后端：jar sha256 `3d38b016…`（311,864,784B，main 构建）。`deploy-prod.sh`（`PF_DB_HOST=root@120.55.36.3` 真实库对账）：预检 GO（0 FAIL，179 表，0 缺失/0 漂移），快照 `test-cityretreat:/opt/fullyu-mall-backups/db/tou_mall_current-20261211T125840Z.sql.gz`（179 表），备份 `/server/java/fully/backup/20261211-211243`（旧 jar `cacc3e96…`），new pid 71051、HEALTH_OK、env 29 键齐、三类指纹 0、冒烟 3 项 PASS。进程 environ 13 个 JOINT_BENEFIT_* 键齐；`admin/page`、`status`、`order` 未登录均 401 信封。今日日志 ERROR 20 条均为旧进程（上午会员卡事故）残留。
- 管理端 dist：`release-dist.mjs --env prod` 于 `d71745d`（25/25 标记，入口 `app.84b7dc11…`，包 sha256 `d2e49154…`），tar 覆盖 `/server/www/fully/dist`（备份 `dist.bak-jb-20261211-210845.tgz`）；`/` 200，`build-info.json` 回读 commit `d71745d`/env prod，入口 200。
- tag：`prod-presence-20261211-2104-joint-benefit`、`prod-shixu-20261211-2056-joint-benefit`、`prod-crm-20261211-2057-joint-benefit`、`prod-qingliao-mall-api-20261211-2112-joint-benefit`（均指向 `d71745d`，已推 origin）。

未做/待授权：真实 ¥499 生产下单→支付→发券→三端领取的端到端（属真实扣款，需当次授权；测试环境已具备 testMode 模拟支付链路）；小程序正式版提审/发布（体验版 1.0.27 运行时 trial→测试环境，正式版另行授权）；生产后台「联合权益」菜单的登录态点验。

回滚：轻疗置空 `JOINT_BENEFIT_ENABLED` 并重启回到关闭态；换回备份 jar（`backup/20261211-211243`）；时叙/在场/CRM 解各端 dist 备份重启；管理端解 `dist.bak-jb-20261211-210845.tgz`；DB 新增表与模板旧代码不读，可保留（轻疗三表删除脚本见 PENDING-PROD §21）。

---

**2026-12-11 决定：499 联合权益专供卡 `FY_JOINT90` 不进会员购买/续费目录。**

用户要求三端会员购买/续费页只展示 99（FY_MONTH）与 365（FY_ANNUAL）两档，不把 499 当成可选卡型展示。实现为 CRM `BrandMemberService.products()` 单点过滤（`CATALOG_HIDDEN_CODES`），轻疗/在场/时叙会员页共用该接口，无需各端发版；`quote/issue` 保持可用，499 商品页与发卡链路不受影响（契约用例覆盖）。

发布（`299465b`，测试+生产）：测试 `deploy-test-env.sh crm`（备份 `/root/backups/test-crm-20261211-214441.tar.gz`）；生产 dist rsync 到 `/opt/fullyu-crm/apps/server/dist` 并重启 `fullyu-crm`（备份 `/root/backups/crm-server-dist-pre-20261211-214625.tar.gz`）。探针：test-cityretreat / cityretreat `/api/brandMember/products` 均只返回 `FY_MONTH`(9900/90d)、`FY_ANNUAL`(36500/365d)；生产 CRM health 200、journal 无新错误。回滚：解备份 tar 覆盖 dist 后重启。commit 在 `feat/joint-benefit-20261210` 分支，未合入/推送 main（push 会触发 presence CI 生产部署，需单独授权）。

---

**2026-12-11 修复：在场分享海报二维码扫开是体验版（生产 env 配错）+ 朋友圈卡片打开详情页失败（query 丢失）。**

原因 ①：生产 `/root/fullyu/apps/server/.env.local` 的 `WECHAT_MP_STATE=trial`，`getwxacodeunlimit` 按它传 `env_version=trial`，生成的分享码指向体验版（码的版本在生成时固化，已发出的旧海报需重新生成）。已备份 `.env.local.bak-20261211-share-state` 后改为 `formal` 并 `pm2 restart fullyu-api`；同一变量也控制订阅消息 `miniprogram_state`，一并修正。原因 ②：朋友圈「单页模式」只打开当前页并透传 query，全局 mixin `onShareTimeline` 原来返回空 query，详情页缺 id 显示「课程暂不可查看」。新增 `resolveBrandTimelineShare()` 把当前页 `options` 编码为 query（`utils/share.ts`），`main.ts` 全局 mixin 改用它；`onShareAppMessage` 逻辑不变。

发布（`e00736c` + merge `a6d30e4` = `dee5d2c`）：
- 测试（test-presence @ 8.133.6.18）：`deploy-test-env.sh presence`，备份 `/root/backups/test-presence-20261211-220144.tar.gz`，unit active、公网探针 200。
- 生产（120.55.36.3）：`a6d30e4..dee5d2c` 推 main，CI build-check + deploy 完成，pm2 `fullyu-api` 14:10:08Z 重启，health 200 / admin 200；本批 server/admin 无代码改动。
- 小程序开发版 `1.0.20261211.2` 已上传（miniprogram-ci，appid `wxa7572dea26f5f4e4`，`__FULL__` 1,015,127 B）；`build:mp-weixin` + `mp-release-gate` OK（双域名、envVersion 判定），产物含 `resolveBrandTimelineShare` 与课程详情 `white-space:pre-wrap`（同批含 a6d30e4 换行保留）。快照 `~/Desktop/_releases/presence/20261211-220325-v1.0.20261211.2`（228 文件，treeSha256 `87af5410…`）。体验版设置/提审/发布人工。
- tag `prod-presence-20261211-2214-share-timeline`（`dee5d2c`，已推）。

回滚：小程序公众平台回退开发版到 `2026.12.11.1`（今日 18:14）或上一线上版本；测试解备份 tar 覆盖 `apps/server/dist`/`apps/admin/dist` 后重启 `presence-test`；代码 revert merge `dee5d2c`（纯小程序端，需重构建上传）。

遗留：① 本地 main 有 5 个 2026-12-09 未推提交（`6aa42a3` 支付回调金额校验 / `1a30503` 时叙财务日期 / `35ff9f4` crm 改密限速 / `6bf6c3c` merge / `f8ad163` 时叙卡期），从未打 tag、未上线；当晚已逐提交核对（`git cherry` + 代码 grep，origin/main 实际均无等价实现，此前"已含等价校验"的判断有误），已合并上线，见下一条。② 朋友圈入口需正式版发布后在朋友圈实际点开验证（单页模式免登录，详情页接口本就公开）。③ 已生成的旧海报二维码仍指向体验版（需重新生成分享图）。

---

**2026-12-11 合并本地 main 分叉（4 个 12-09 未发布提交）；presence 支付回调金额闸门上线。**

范围：`6aa42a3` presence 支付回调金额校验（新增 `payment-notify.guard.ts`，缺失/非整数/≤0/不一致只告警不履约不退款）；`1a30503` 时叙财务日期按上海时区 + 改密至少 8 位；`35ff9f4` crm 改密 8 位/退出撤销令牌/登录限速/退款未知结果回查；`f8ad163` 时叙 CRM 卡期最后一天按上海自然日。合并方式：从 `origin/main` `804d8e0` 建 `chore/merge-local-main-20261211`，merge 本地 main `f8ad163`，无冲突 → `1b44728`。

验证：presence `release-check.sh --project presence` 9/9 通过；`payment-notify-amount.spec` 5/5 通过；`money-guards.spec` 需 `DATABASE_URL`（本机无测试库，未跑，非本批回归）。单位口径已核：汇付 `trans_amt`（元）在 `huifu-pay.service.ts` 内已 ×100 取整为分，微信 `amount.total` 本就是分，闸门按整数分比较。时叙 shared/integrations/server/admin 构建通过（jest 需 `TEST_DATABASE_URL`，未跑）；crm shared/server/console 构建通过（jest 需 DB，未跑）。

发布：推 main `804d8e0..1b44728`，CI build-check + deploy 完成，pm2 `fullyu-api` 22:27:00 CST 重启；探针 health 200 / admin 200；生产 `dist/modules/payment/payment-notify.guard.js` 与 `payment.service.js` 的 `checkNotifyAmount` 均在。测试 `deploy-test-env.sh presence`（备份 `/root/backups/test-presence-20261211-222732.tar.gz`，探针 200）。tag `prod-presence-20261211-2227-pay-amount-check`（`1b44728`）。本地 main 已快进到 `1b44728`，分叉清零。

未做/风险：**时叙与 CRM 仅代码进 main，未部署任何环境**（两端发布需独立窗口与授权；crm `apps/admin/public/app.js` 静态、console、server 均未上）。金额闸门上线后，金额缺失/不符的真实回调会被拒并推 `ALERT_WEBHOOK`；真实支付回调验证要等下一笔真实订单（未做真实扣款）。时叙/CRM 的 DB 依赖测试未在本机执行。

回滚：代码 revert/重发 `804d8e0`；presence 生产按发布规范 §2 用 CI 备份或重发上一 commit 产物；测试解上述 tar 覆盖后重启 `presence-test`。时叙/CRM 未部署，无需回滚。

---

**2026-12-11 在场导师门户放宽英文字段字数上限（开发版 `1.0.20261211.3`）。**

背景：外教反馈英文环境仍打不满字。核实已上线版本 `1.0.20261211.1` 已含 specialty 上限 30，H5 英文环境复现输入正常，判断为旧客户端缓存；本批整体放宽以防其他字段再次截断：课程标题 30→60（proposal-edit，另目标/要求 400/300→600、材料标签 20→60）、申请页姓名/城市 20→40、简介 40→60、证书/标签 30→60、个人介绍 600→1000、动机 300→600；资料页简介 40→60、城市 20→40、bio/作品说明等同步加大。全部仍在服务端既有上限内（headline 60、bio 2000、portfolio title 60/desc 200），无服务端改动。

发布：`1130654` 经 main 同步为 `ea252ec`（`d772e34..ea252ec`，仅 3 个 miniprogram 文件），已推 main，presence CI（ci-deploy + mp-env-gate）由推送触发；本次因 GitHub API 限额未读到 run 结论，server/admin/H5 无代码差异。`build:mp-weixin` + `mp-release-gate` OK，快照 `~/Desktop/_releases/presence/20261211-223712-v1.0.20261211.2`（含本改动，目录名沿用构建时版本号）。开发版先传 `1.0.20261211.2`（与当日分享修复上传重号，微信不校验唯一性，仅影响辨认），随即补传 `1.0.20261211.3`（`__FULL__` 1,015,593 B，同一产物）；体验版/提审/发布以 `1.0.20261211.3` 为准。

回滚：公众平台回退开发版/线上版本；代码 revert `ea252ec`。

---

**2026-12-17 轻疗退款单收口修复：汇付退款查单必须按退款全局流水号查，且不能带日期。**

背景：测试单 56221（177 元）汇付已退款成功、用户银行已到账，本地订单一直停在 state=5「退款中」。根因链：① 退款请求不带 notify_url，退款结果唯一主动通道是 opps-webhook 事件，而该事件不可验签（2026-12-17 抓包确认），修复后的代码只把未验签事件当触发信号去查单核实；② 首版核实用「原支付流水号 + 支付日期」查退款（`org_req_seq_id`/`org_hf_seq_id` 传支付侧），汇付一律返回 `23000001 原交易不存在`——经生产只读探针实测：退款查单的 `org_*` 指**退款交易本身**，传退款全局流水号（`refund_hf_seq_id`）或退款请求流水号才能查到；且 `org_req_date` 会按**退款日期**匹配，传支付日期/错误日期即「原交易不存在」，日期未知时**不能传**；③ 付款走「查单补结算」的订单 `hf_seq_id` 未落库：V3 支付查单响应的支付流水字段名是 `org_hf_seq_id`，原代码只取 `hf_seq_id` 导致漏存，也让退款查单少了一条定位途径。

修复（commit `cf7a8b5c`，4 文件）：`DouGongPayClient` 新增 `queryRefundStateByRefundHfId`（按退款全局流水、不传日期）；`OrderService.settleRefundByQuery(order, refundHfSeqId)` 改为按退款流水核实，S 时沿用 `handleRefundNotify2` 收敛（仅退款单回未付款、取消单转已退款）；`settleByQuery` 补 `org_hf_seq_id` 落库；`DyPayController.corroborateRefundByQuery` 优先用事件 `remark` 定位订单、用事件 `hf_seq_id` 核实；`RefundReconcileScheduled` 每 3 分钟扫 state=5/refund_state=0/refund_hf_seq_id 非空且 3 天内的单主动查单收口（测试模式跳过）。

验证与发布：测试 `deploy-test.sh` 备份 `deploy-20261217-0330`、健康 200；生产 `deploy-prod.sh` GO 0 FAIL、健康 OK、冒烟 3 项 PASS、新 jar sha256 `65ee9c64…`、回滚包 `/server/java/fully/backup/20261217-033352`（替换前 jar `d0c0928e…` = `cc05be8`）、库快照 179 表。上线后 03:36:01 对账任务日志「汇付退款查单(按退款流水) refundHfSeqId=003100HS11A261217025336P5850a4f257b00000 … trans_stat=S ord_amt=177.00」，`s_order` 56221 → state=6/refund_state=1/has_refund_amount=177.00。

附带处置：56220 同一订单重复支付的第二笔 62 元（A356 支付流水，经支付查单确认 trans_stat=S、62.00）在生产用一次性程序按原商户号发起退款（reqSeq `S202612170056220-R6200-20261217004542`），退款全局流水 `003100HS10A261217033732P0770a4f26c900000`，03:37:32 查单确认 trans_stat=S；该笔本无本地订单记录，不回写 DB。56220 经审批的 62 元仍待 Bella（ums_admin 37，审批 1847 节点 5660）本人通过后自动退款，通过后即使事件丢失也会被对账任务 3 分钟内收口。

回滚：代码 revert `cf7a8b5c`；生产按发布规范重发 `cc05be8` 版 jar（回滚包含旧 jar 与 MANIFEST）。注意：回滚会带回「退款查单用支付流水」的缺陷，56221 这类停留退款中的单需人工核对汇付。另发现 SDK `BasePay.debug=true` 会把商户私钥打印到应用日志（`PRIVATE_KEY=` 前缀），属既有行为，建议后续关闭 debug 并清理历史日志敏感行。

---

**2026-12-17 在场导师入驻拆分「花名（对外展示）」与「结算信息（仅教务/结算使用）」。**

背景：导师入驻表单原先只有一个「真实姓名」，既当对外展示名（建 TrainerProfile.displayName、课程页/导师主页显示），又被期待用于结算，语义混用。用户要求：对外只展示花名；真实姓名+证件+银行卡在入驻时采集，仅供结算。

决定与实现（commit `1142e9d`，11 文件）：
- 申请表单：对外展示资料首字段改为「花名 displayName」（课程页/导师主页只出现花名），手机号移入「登录账号」卡；新增「结算信息」卡（必填，页面标「仅教务可见」）：真实姓名、证件类型（身份证/护照/港澳台居住证）+证件号、开户银行、户名（可一键「与真实姓名一致」）、银行卡号（4 位分组展示，去空格存储）。证件号规则：身份证/居住证 18 位（末位可 X）、护照字母开头 6–18 位字母数字；卡号 8–23 位数字。共享校验在 `packages/shared/src/trainer-portal.ts`（TRAINER_ID_TYPE_OPTIONS / isValidTrainerIdNo / isValidBankAccountNo / trainerApplicationDisplayName）。
- 服务端：申请 JSON 存 `displayName` + `settlement{...}`；缺结算/证件/卡号非法按 4002 拒绝；旧客户端（只有 realName、无 settlement）返回「入驻表单已升级，请更新小程序后重新提交」。审核通过用花名建档案（displayName 唯一不变），结算信息写入 `trainer_profiles.settle_real_name/settle_id_type/settle_id_no/settle_bank_name/settle_account_name/settle_account_no`（2026-12-17 增量 SQL，纯加列）。历史申请（2026-12 前）审核时花名回退 realName、settle_* 留空，后台详情提示「未采集结算信息，结算前线下补录」。
- 管理端：列表/详情以花名为主并附真实姓名；结算信息块默认脱敏（证件号只露前 4 后 4、卡号只露后 4），点「显示」才展示完整值；通过弹窗提示「用花名建档」。待办中心标题用花名。
- 落地顺序约束：CI 的 migrate diff 守卫会因缺列中止部署，**生产/测试库必须先执行 `prisma/sql/2026-12-17-trainer-settlement.sql` 再推 main**。另：`deploy/scripts/deploy-test-env.sh presence` 只同步 server/admin dist，不同步 `packages/shared/dist`；测试机运行期 require 的是 packages/shared/dist（CJS），shared 有新导出时必须 `rsync dist/` 到 `/opt/presence-test/app/packages/shared/dist/` 再重启 presence-test（本次已实测踩到 `normalizeBankAccountNo is not a function`）。生产由 CI 在 ECS 上重编 shared，无此问题。

验证：新增 `test/trainer-application-settlement.spec.ts`（9 用例：缺结算/旧载荷升级提示/证件号非法/成功提交规范化/花名建档+settle_* 落列/历史申请兜底/重名拒绝/详情花名与 settlement 块）。`release-check.sh --project presence` 全绿。测试环境（8.133，`fullyu_test` 加列 + deploy-test-env + shared dist 同步）：旧载荷→4002 升级提示；缺结算→4002；证件号非法→4002；合法提交落库 displayName/规范化 settlement/nickname=花名 均正确（测试数据已清理）；管理端分块含「结算信息」。生产（120.55，先加列）：CI `49975460042` build-check + deploy 全绿；health 200 / admin 200；旧载荷→4002 升级提示（未落库，探测用手机号已确认 0 行）；证件号非法→「证件号格式不正确」（shared 重编生效）；PM2 fullyu-api 重启 online；管理端分块 `index-legacy-CFzKwvVC.js` 含「结算信息」；tag `prod-presence-20261217-1229`。快照 `~/Desktop/_releases/presence/20261217-122539-v1.0.20261217.1`（含回滚步骤）。小程序开发版 `1.0.20261217.1` 已上传（__FULL__ 1,026,089 B），体验版/提审/发布仍在微信公众平台手动操作。

回滚：代码 revert `1142e9d` 重发上版；生产 DB 的 settle_* 列保留（旧代码不引用，无需删列）；测试环境解 `test-presence-20261217-122020.tar.gz` 与 `test-presence-shared-dist-20261217-1222.tar.gz`；小程序在公众平台回退版本。未做：结算导出/对账侧尚未消费 settle_*（后续结算模块用）；旧 pending 申请不回填结算信息。

---

**2026-12-17 轻疗商城掉单二次事故：表单回调报文被安全过滤器耗尽；参数表验签 + 商城单补结算 + 支付对账兜底。**

背景：订单 S202612170056318（id 56318，299 元，手机尾号 0938）客户银行已扣款、后台一直未付款。排查结论：① 汇付查单 A277（S202612170056318A277）`trans_stat=S`、`trans_amt=299.00`，确已收款；② nginx 与日志显示 20:24:59/20:25:00 两笔表单通知已到达（`dougong form notify sign err, len=0`）——`DynamicSecurityFilter` 白名单分支取 `request.getParameter("auth_token")`，表单 POST 被 Tomcat 提前解析成参数表、请求体被耗尽，控制器 `readRequestBody()` 只读到空串，验签失败后处理器仍返回 200，汇付视为投递成功不再重试；③ 该客户支付后未停留在小程序，客户端轮询也未发生，通知与轮询双丢失。另发现表单通知分支只结算退款/礼品卡/合并支付/品牌卡/联合权益，从来不含普通商城单（S/E/H/X），即便验签通过也不入账。当日 15 对通知中仅此单卡住（13 单靠小程序轮询查单救回，1 对无对应订单，1 单已退款，1 单美团支付）。

修复（commit `23b07d5`，6 文件）：
- `DgPayNotifyParser` 新增参数表验签重载（参数值已完成 URL 解码，不再二次解码），raw-body 入口委托同一实现；
- `DyPayController.handleFormNotify` 改为从参数表验签，失败 `sendError(400)`（非 200 汇付才重试）；新增普通商城单结算分支（单号 S/E/H/X 且无 org_req_seq_id、`trans_stat=S`、`resp_code=00000000`；`trans_amt` 缺失返回 400），组装后走 `orderService.handlePaySuccess`；
- `PayService.generatePay` 在下单成功后把带随机码尝试单号登记到 `s_order.mer_ord_id`（仅 S/E/H/X，复用现有列，无 DDL）；
- 新增 `PayReconcileScheduled`：每 3 分钟扫描近 24h 未付款/超时且已登记尝试单号的订单主动查单（同单 10 分钟节流、`org_hf_seq_id` 落库），确认 S 且金额一致后补结算，测试模式跳过；`DgPayNotifyParserTest` 3/3。

验证与发布：测试环境结构探针——回调返回 400、日志 `dougong form notify verify failed, len=0, … params=3`，证明报文耗尽时仍能取到参数表（测试环境无汇付证书，正向验签只能等生产下一笔真实支付验证）。生产 `deploy-prod.sh` 预检 GO 0 FAIL、健康 OK、新 pid 954903 启动 66.8s、jar sha256 `87af5ebd…`（MANIFEST `23b07d5`、bytecode 52）、新进程 ERROR 0；冒烟两项告警均为假警（`/api/product/list` 503 为冷启动瞬态、ERROR 计数 109 为旧进程全天累计）。tag `prod-qingliao-mall-api-20261217-2124`。上线后 21:30:30 对账任务对 56318（经授权先补 SQL `mer_ord_id=S202612170056318A277`，state=0 守卫）查单收口：「汇付查单确认已收款，补结算 … trans_amt=299.00」→「支付对账补结算成功 orderId=56318」，库内 state=1、hf_seq_id=`002900HS11A261217202452P1930a4f264500000`、pay_time=21:30:31、appointment_state=1、cancel_order_type=5；近 24h 无其他卡单。预约成功通知异步推送失败（获取公众号openId失败）为既有常态（当日 48 次），不影响入账。

回滚：代码 revert `23b07d5` 重发上一版 jar `65ee9c64…`（回滚包 `/server/java/fully/backup/20261217-212425`；DB 快照 `/opt/fullyu-mall-backups/db/tou_mall_current-20261217T132303Z.sql.gz`）。回滚会带回三缺陷：验签失败仍 200、商城单通知不入账、无支付对账兜底，需同步恢复人工轮询与手工对账。

遗留风险（本次代码审视结论，未修复，建议下版处理）：
1. **重复发起支付覆盖尝试单号**：state=0 时客户可再次发起支付，`mer_ord_id` 只保留最新一次；若前一次已扣款而后一次未付，对账只查最新单号会永久漏结。建议在登记新单号前先对旧单号查单收口。
2. **取消单后到账无人认领**：state=4（已取消）不在对账范围；客户先打开收银台、随后取消订单再完成支付，会出现扣款不入账且无告警。建议把近 24h 已取消且带尝试单号的订单纳入扫描，查到 S 时告警并原路退款。
3. **多实例约束**：`handlePaySuccess` 幂等依赖 JVM 内 `synchronized` 与读后写，多实例部署前必须改为 DB 条件更新或分布式锁，否则并发通知/轮询/对账会双结算。
4. **支付/退款发起的证书竞态**：查单路径已用 `MERCHANT_LOCK` 原子切证书，但 `createPayOrder`/`refundPay` 的「切证书→发请求」未加锁，多门店并发时可能签名商户不匹配导致偶发支付失败（不串账）。另 SDK `BasePay.debug=true` 会把商户私钥打进日志（既有项），建议关闭并清理历史敏感行。

---

**2026-12-17 掉单复盘遗留风险全部修复（commit `08f4dce`，4 文件，未部署）。**

对应上一条遗留风险 1–4：
1. 重复发起支付：`generatePayInfo` 换新单号前先对旧 `mer_ord_id` 查单（today/yesterday），确认 S 且金额一致即补结算并提示「上一笔已入账」；`payTime` 非空或有已退金额的退款轮回单不查，避免误把已退款旧交易二次入账。
2. 取消单到账：对账任务新增近 24h `state=4` 且带「A」尝试单号订单的扫描（同样 10 分钟节流）；`reconcileCanceledPay` 查实 S、金额与订单一致后补齐 pay_time/hf_seq_id/out_trans_id（退款按原交易定位），走 `refundOrder(..., RefundType.CANCEL)` 自动原路退款；渠道拒绝落 refund_state=-1 留运营处理，受理/未知落 REFUNDING 由退款对账收敛，中途异常（有 pay_time 无退款记录）下轮重试。
3. 多实例幂等：`handlePaySuccess` 在状态前置检查后增加 DB 条件更新（state ∈ {0,3} → 1）原子抢占，抢不到直接让出；`synchronized` 仅作单实例内短路，不再承担幂等职责。
4. 证书竞态与调试日志：`PayService.generatePay/refundPay/queryRefundState/validRefundSign` 与 `DouGongPayClient.queryRefundState` 全部纳入 `MERCHANT_LOCK`（锁序恒为 orderLock → MERCHANT_LOCK，无反向路径）；`BasePay.debug` 5 处全部置 false。副作用：单实例内收款/退款请求串行化（商城单量下可接受，验证码并发不可再依赖）。
另：`settleByQuery` 抽出 `queryPaidTrans`/`PaidTrans` 复用，补结算与查单收口共用同一实现。

验证与发布：`mvn compile`（JDK8 target）EXIT=0；`DgPayNotifyParserTest` 3/3；`release-check.sh --project qingliao-mall` 通过。测试环境（12-17 22:25，`deploy-test.sh`）：release 对账 61 脚本/142 对象一致、排序规则一致；服务器 JDK8 构建（jar 311,846,470B sha256 `156f7743…`，MANIFEST `Implementation-Build da80d3e`、`Build-Jdk-Spec: 1.8`、major 52，`reconcileCanceledPay` 与 `MERCHANT_LOCK` 已编入类常量池），systemd 启动 18.2s、公网探针 200、启动后 ERROR 0。生产（12-17 22:37，`deploy-prod.sh`，jar 由测试机构建回传、sha 三方一致）：preflight GO 0 FAIL、env 29 键齐全、库快照 `/opt/fullyu-mall-backups/db/tou_mall_current-20261217T143614Z.sql.gz`（179 表 + binlog 位点）、旧 jar `87af5ebd…` 备份至 `/server/java/fully/backup/20261217-223744`、HEALTH_OK、三类指纹 0、冒烟 3 项 PASS；新进程 965234 启动 63.3s、启动后 ERROR 0；tag `prod-qingliao-mall-api-20261217-2237`；本地发布前快照 `~/Desktop/_releases/qingliao-mall/20261217-222833-vda80d3e`。仍未实测：取消单「取消后到账」在真实渠道下的自动退款全链（需真实样例单触发，上线后对账任务每 3 分钟扫描该类订单）；测试环境无支付证书且 `fullyu.test-mode` 跳过对账，故测试只验启动与探针。

未做：历史日志中 `PRIVATE_KEY` 敏感行清理需单独授权；多实例部署前建议给 `reconcileCanceledPay` 的退款发起再加一层分布式互斥（当前 10 分钟节流 + refundState 记录已足够单实例）。
回滚：生产恢复 `/server/java/fully/backup/20261217-223744` 的旧 jar（`87af5ebd…`）重启；库快照见上；无 DDL。

---

**2026-12-17 在场小程序登录失效统一清态并跳登录（开发版 `1.0.20261217.2`）。**

背景：顾客兑换代金券输入券码后红字「未授权」。生产 nginx（120.55）实证：该设备（鸿蒙，正式版 v11）21:53:15–19 连续 6 次 `POST /api/v1/vouchers/redeem` 均 401，响应体 49 B = 服务端默认 `{"code":401,"message":"Unauthorized","data":null}`（JWT 验签/过期阶段拒绝，非账号被删）；当日另有 2 笔兑换 201 成功，服务端无回归。生产 `JWT_EXPIRES_IN=7d`，失效来源为登录态过期或体验版/开发版（测试库独立 JWT_SECRET）签发的 token 打开正式版后验签被拒。客户端两处缺陷把用户困住：`request.ts` 对 401 只清 storage + toast，不清 Pinia 登录态、不跳登录，错误文案写死「未授权」；兑换页只读 Store `isLoggedIn`，页面停留在「已登录」表单，重试全 401（首跳失败后 storage 已清，后续请求连 token 都不带，命中 6 连 401）。

决定与实现（commit `387048e`，5 文件）：
- 请求层统一兜底（所有页面生效）：401 时 storage 与 Pinia store 一起清（`setAuthExpiredHandler` 由 App.vue 启动注入 `userStore.logout`，避免 stores→api→request 循环依赖）；非静默请求提示「登录已过期，请重新登录」后 600ms 切「我的」Tab（登录入口在该 Tab），并发 401 去重只处理一次；静默预加载只清态不打扰；`auth:false` 公开接口 401 不清态不跳转；错误对象带 `status=401`。对齐导师门户 `trainer-request.ts` 既有模式。
- 兑换页：401 时把券码存 `voucher_redeem_pending`（30 分钟 TTL），登录后回页自动带出并兑换（扫码 `pendingAuto` 同链路跨登录保留）；`onShow` 校验 storage 与 Store 同步，失效即回访客态；业务错误（券码不存在/已兑/过期）仍原样透传服务端文案。
- 登录接口本身失败走业务错误码（HTTP 200），不会被误判为登录失效。

验证：新增 `presence/apps/miniprogram/auth-401.test.cjs`（5 用例：清态+跳转、并发去重、静默不打扰、公开接口不误伤、业务错误透传）；`node --test` 103/103 通过；`vue-tsc --noEmit` 通过；`build:mp-weixin` + `mp-release-gate` OK。快照 `~/Desktop/_releases/presence/20261217-222602-v1.0.20261217.2`（含回滚步骤）。开发版 `1.0.20261217.2` 已上传（miniprogram-ci，`__FULL__` 1,026,905 B）；体验版/提审/发布仍在微信公众平台手动操作。commit 未推送（本地 main 落后 origin/main 3 个轻疗提交，推送时会触发 presence 生产 CI，另轮授权后处理）。

回滚：公众平台回指上一开发版 `1.0.20261217.1`；代码 `git revert 387048e` 重发。过渡期用户侧：杀小程序重进、重新登录即可兑换，券码不受 401 影响不会被消耗。

---

**2026-12-20 在场导师收益展示改结算口径，分成成本未登记按 0 计提并标记（commit `f64f6c5`）。**

背景：Sergei 工作台显示课程收益 ¥675，与其按实收 50% 的预期不符。定位为两处口径：导师工作台 `trainer.service.ts` 用「课时 × 导师等级时薪（1.5h × ¥450）」估算，完全没看结算方式；结算引擎本身按「(实收 − 退款 − 直接成本) × 分成比例」计算，但课程直接成本表全库 0 行，旧逻辑把分成项挂 `COST_UNCONFIRMED`、金额记 0，工作台和结算页都看不到真实应得。用户确认分成口径无问题，并要求「成本没操作就默认 0，支持以后修改」。

决定与实现（改动 5 文件 + 1 测试）：
- 导师工作台收入改读 `teacher_fee_items`（按课程取最新一项），分成课无费用项时不估算；旧课程无费用项仍按课程时薪兜底显示，附「估算」说明。小程序金额补两位小数，挂起项显示原因标签。
- 结算引擎：分成成本未登记或未勾选确认时按 ¥0 计提并写 `snapshot.costDefaulted`，不再挂 `COST_UNCONFIRMED`；`REFUND_PENDING` 仍挂起。成本确认后按差额自动修正（含已确认账单顺延到下一开放月）。
- 后台结算明细加「成本未登记（按 ¥0 计）」标记与核算依据文案；成本弹窗、保存提示、未出账提示同步说明默认 0 与修改方式。

验证：`teacher-fees-rules` 12/12；真实 MySQL 集成 `teacher-fees-integration` 9/9（`fullyu_test`，经 SSH 隧道，合成数据）；server tsc、admin vue-tsc、miniprogram vue-tsc 通过；`build:mp-weixin` + `mp-release-gate` OK；`release-check.sh --project presence` 8 OK / 3 WARN。

发布：生产快照 `~/Desktop/_releases/presence/20261220-113120-v2026.12.20.1`；CI/CD run 50576041753 success，生产 `dist/main.js` 11:37:31（PM2 restart 5，health/admin 200），server dist 含 `costDefaulted`、后台分块含「成本未登记（按 ¥0 计）」；tag `prod-presence-20261220-1137`。11:40 定时核算后 Sergei 课程费用项 `amount_fen=29400`（58800 × 50%）、`held_reason=NULL`、`snapshot.costDefaulted=true`，本轮共 3 个分成项全部解除挂起。小程序开发版 `1.0.20261220.1` 已上传（`__FULL__` 1,027,640 B）；体验版/提审/发布仍须公众平台手动操作。

未做：历史 `COST_UNCONFIRMED` 项由定时核算自然覆盖（近 45 天课程），更早课程不追溯；测试环境本轮未部署。

回滚：`git revert f64f6c5` 重新推送；后台与小程序回上一版（mp `1.0.20261217.2`）；无 DDL、无数据修复。

---

**2026-12-21 轻疗新增用户默认密码统一为 123456（commit `1eb83df`，jar + 管理端 dist 已发生产）。**

背景：用户要求把轻疗后台新增用户时的默认密码统一为 `123456`。核查发现两条入口口径不一致：新增疗愈师档案会自动开通后台账号（用户名与初始密码均取手机号，`MassagistService.saveOrUpd`），而「人员中心 → 账号列表 → 添加用户」弹窗密码框没有默认值、必须手填。

决定与实现（2 文件）：疗愈师自动开通账号的初始密码改为固定 `123456`（用户名仍为手机号）；账号列表添加用户弹窗密码默认填入 `123456`，提交前可改。已提示弱口令风险，建议员工首次登录后自行改密。

验证：`mvn -o -pl mall-admin -am compile -DskipTests` 通过；生产 jar 内 `MassagistService.class` 常量含 `123456`、class major 52；生产 dist 新 chunk `50.701b57…` 含 `password:"123456"`，旧 dist 无。

发布：代码自生产旧基线 `da80d3e9` 仅此一提交。jar sha256 `04f2c266…`（`Implementation-Build: 1eb83df`），`deploy-prod.sh` preflight GO、快照 `tou_mall_current-20261221T145100Z.sql.gz`、备份 `/server/java/fully/backup/20261221-230044/`、新 PID 1536061（23:01:16 起）`HEALTH_OK`、今日 ERROR 0；dist 备份 `dist.bak-20261221-2306`，build-info 回读 `commit 1eb83df / env prod / markers 26 / entry app.84b7dc11…`。探针：`/health`、站点根、`/api/product/list` 均 200。tag `prod-qingliao-mall-api-20261221-2302`、`prod-qingliao-mall-web-20261221-2306`。

回滚：jar `./scripts/rollback-prod-code.sh --jar-dir 20261221-230044`（回 `da80d3e9`，sha `156f7743…`）；dist `cd /server/www/fully && rm -rf dist && mv dist.bak-20261221-2306 dist`；无 SQL/DDL。

---

**2026-12-22 轻疗月度结算新增「导出身边云账单」，按身边云代发模板输出（commit `d5e437cd`，jar + 管理端 dist 已发生产）。**

需求：月度结算页「导出结算单」右侧加「导出身边云账单」（仅总部视角），按桌面《Full愈1222.xlsx》模板生成当月代发账单。姓名/身份证/银行卡/手机号直接取「疗愈师管理 → 任职与结算资料」（`s_massagist.realName/sfzCard/bankCard/phone`），不另建资料源、不做数据回填。

决定与实现：只导应发大于 0 的结算单；缺任一必填资料时整批拒绝并列出名单（前 10 + 等 N 人），避免半批账单误上传；商户订单号 `yyyyMMddHHmmss`+6 位序号保证纯数字唯一；金额两位小数四舍五入 `0.00`；备注 `YYYY-MM 结算`；身份证末位统一大写；模板第 1 行说明行与表头文案原样保留；文件名/备注规避工资、薪酬、提现等禁用词。导出走 `error` 消息通道，blob 请求返回 JSON 错误时前端解析出 message 再提示（`utils/request.js` 新增分支，不影响其它下载）。

验证：单测 2/2（表头/字段/金额格式/订单号唯一）；`mvn -pl mall-admin -am compile` 通过；`release-check --project qingliao` 通过；`release-dist --env prod` 标记 27/27。

发布：代码自生产旧基线 `1eb83df` 仅此一提交（外加用户批准的两份 12-17 补记文档 `5d6ca72a`）。jar sha256 `1ec5e7dc…1f47`（`Implementation-Build: d5e437cd`），备份 `/server/java/fully/backup/20261222-120220/`，库快照 `tou_mall_current-20261222T035539Z.sql.gz`，新 PID 1612627 `HEALTH_OK`；dist 备份 `dist.bak-20261222-120528`，build-info `commit d5e437cd / markers 27 / entry app.e5c14f12…`。探针：`/health`、根、`/api/product/list` 200；新接口未登录 401（原 404）；新 chunk `42.cdfc40…` 含按钮文案且 200。tag `prod-qingliao-mall-api-20261222-1202`、`prod-qingliao-mall-web-20261222-1205`。

未做：生产账号真实点击导出、真实身份资料内容核对、身边云侧上传校验；为守住「个人资料不出生产」边界，本批未在生产或本地生成任何真实代发文件。

回滚：jar `./scripts/rollback-prod-code.sh --jar-dir 20261222-120220`；dist `cd /server/www/fully && rm -rf dist && mv dist.bak-20261222-120528 dist`；无 SQL/DDL。

---

**2026-12-23 轻疗身边云账单导出：商户订单号与备注留空（commit `7fbe77b6`，仅 jar 已发生产）。**

用户要求两列不自动填写：商户订单号、备注（第 1、8 列）写空串，由财务按需补齐；批次名、表头、金额 `0.00` 格式、身份证末位大写、缺资料整批拦截均不变。前端无改动，dist 不重发。

验证：单测 2/2（三列留空断言）；jar `Implementation-Build: 7fbe77b6`、major 52、无订单号格式常量。发布：preflight GO、库快照 `tou_mall_current-20261223T030901Z.sql.gz`、备份 `/server/java/fully/backup/20261223-111039/`、新 PID 1750661 `HEALTH_OK`；手工复探 `/`、`/health`、`/api/product/list` 200，导出接口未登录返回 code 401。tag `prod-qingliao-mall-api-20261223-1110`。

回滚：`./scripts/rollback-prod-code.sh --jar-dir 20261223-111039`（回 `d5e437cd`）；无 SQL/DDL。未验收：生产实际点击导出核对留空；身边云侧上传。

---

**2026-12-23 轻疗身边云导出文件名改为 `Full愈-yyyyMMdd-01.xlsx`，文件名不含平台字样（commit `d2def5de`，jar + 管理端 dist 已发生产）。**

用户要求导出文件名按「企业名称+日期+编号」（例 `Full愈-20160909-01`），且不能出现「身边云」三字。后端 `Content-Disposition` 与管理端 `saveAs` 均改为导出当天日期 + 固定编号 `01`；按钮文案、接口、表格内容不变。

验证：单测 2/2；jar 308MB 级，`Implementation-Build: d2def5de` 且 controller class 含 `Full愈-`、不再含旧文件名；`release-dist --env prod` 标记 27/27。发布：preflight GO、库快照 `tou_mall_current-20261223T035717Z.sql.gz`、jar 备份 `20261223-115901`、新 PID 1757129 `HEALTH_OK`；dist 备份 `dist.bak-20261223-120138`，结算页新分块 `43.4a44c5e…` 公网 200 且含 `Full愈-`。tag `prod-qingliao-mall-api-20261223-1159`、`prod-qingliao-mall-web-20261223-1201`。

回滚：jar `./scripts/rollback-prod-code.sh --jar-dir 20261223-115901`；dist 用 `dist.bak-20261223-120138` 还原；无 SQL/DDL。未验收：生产实际下载文件名与内容核对、身边云侧上传。

---

**2026-12-23 在场邀请分享落地页直达邀请人已报名课程（commit `8552e05`，H5 已发生产，小程序开发版 `1.0.20261223.1` 已上传）。**

需求：A 报课后分享买一赠一邀请，落地页原先只展示通用邀请、点「去选课预约」跳全部课程列表；改为分享路径携带 A 已付款未开课的课程（多节可在「同行课程」切换，默认最近一节），落地页展示该课程卡片，主按钮直达课程详情报名，次按钮保留「先看看其他课程」。课程失效/下架/结束或详情读取失败时提示并退化为通用邀请页；登录前回跳路径保留 `courseId`。未改后端：买一赠一券同席校验与退款回收仍由现有服务端规则兜底。

决定与实现（5 个源码文件 + 1 个测试）：`api/brandMember.ts` `inviteSharePath(code, courseId?)` 追加编码后的 `courseId`；`api/order.ts` `listMyOrders` 支持 `silent`；`api/course.ts` `getCourseDetail` 支持 `silent`；`pages/brand-member/index.vue` 读取已付款未开课课程、选择器与分享 `data-course`；`pages/share-landing/index.vue` 解析 `courseId`、展示课程卡、主/次按钮分流及失效提示。

验证：新增 `presence/apps/miniprogram/invite-share-landing.test.cjs`（3 用例）；在场小程序现有测试 103/103 通过；`vue-tsc --noEmit`、H5 构建、`build:mp-weixin` + `mp-release-gate` 通过；`scripts/release-check.sh --project presence` 9 项通过、2 项警告（未跟踪文件/未推送）。共享 `scripts/miniprogram-share-menu.test.mjs` 存在与本改动无关的存量失败（`trainer-portal/fees/index.vue` 注册了分享钩子），CI 不运行该脚本，本次未处理。

发布：推 `main` 后 CI 部署生效，H5 `index.html` 更新于 2026-12-23 18:00:53，新分块 `pages-share-landing-index.pe_-cA6b.js` 线上 sha256 与本地一致（`99041920…`），admin `index.html` 更新于 18:00:36；探针前后 presence health 200、admin 200。tag `prod-presence-20261223-1802`。快照 `~/Desktop/_releases/presence/20261223-180250-v1.0.20261223.1`（含 ROLLBACK.md）。开发版已上传 `1.0.20261223.1`（miniprogram-ci，`__FULL__` 1,035,548 B）；体验版/提审/发布仍须公众平台手动操作。

未验收：微信开发者工具/真机实际点击分享与落地页跳转、H5 浏览器实测页面展示；仅完成构建、静态测试与线上产物核对。回滚：H5/前端用 CI 的 `/tmp/fullyu-dist-h5.bak-<ts>.tar.gz` 等还原或回滚 commit 重跑；小程序在公众平台回退/重建旧版本即可。

---

**2026-12-23 在场管理后台分块加载失败自动刷新一次（commit `dd2c26c3`，管理端已发生产）。**

背景：生产后台点击「Cindy 谭」入驻申请审核无反应，定位为当日 18:00 发版清空旧 chunk 后，旧标签页懒加载旧 hash chunk（`index-legacy-CFzKwvVC.js`）404，Vue Router 导航失败被静默吞掉；后端与权限无异常，申请仍为 `PENDING`。

实现：新增 `presence/apps/admin/src/utils/chunkReload.ts` 并在 `main.ts` 注册，监听 `vite:preloadError`、`unhandledrejection` 与 `router.onError`，识别 modern/legacy chunk 加载错误后保留目标 hash 路由刷新一次；`sessionStorage` 60 秒冷却防循环，路由成功后清除冷却标记。

验证：`pnpm --filter @fullyu/admin lint`、`build` 通过；`scripts/release-check.sh --project presence` 9 项通过、2 项警告（未跟踪文件/未推送，提交前）。

发布：推 `main` 触发 CI 部署；探针前后 health 200，生产 admin 入口 `index-legacy-Dug8NJ6V.js` → `index-legacy-7Z66C15I.js`，index md5 `e3babde5…` → `4264484c…`，dist 标记文件 0 → 2，公网入口 JS 200 且含 `fullyu_admin_chunk_reload_at`；PM2 `fullyu-api` online 已重启。tag `prod-presence-20261223-2050`。

未验收：真实旧标签页跨发版触发自动刷新需后续发版现场验证；Cindy 谭申请仍为 `PENDING`，未代为审批。回滚：CI 备份 `/tmp/fullyu-dist-admin.bak-<ts>.tgz` 还原或回退 commit `232f460d` 重跑（需另行授权）。

---

**2026-12-25 在场课程卡片档位价与早鸟收尾文案、预约卡成团水印（commit `e02929f`，生产已部署，小程序开发版 `1.0.20261224.1` 已上传）。**

需求：课程卡片右侧由「余 N 位」升级为销售引导文案（阈值 3 席）：早鸟档最后 1–3 席显示「早鸟价最后 N 席」，总余位紧张显示「最后 N 席 · 早鸟价」，否则「余 N 位」，中英文同步；卡片左侧改为当前档位价。已报名课程卡片增加浅色成团水印，显示「已成团」或「差 N 人成团」。课程标题保持原样不拼接任何文案。

实现：服务端 `course.service.ts` 审核发现流卡片摘要（`currentPrice`/`availableSeats`/`discountTier`/`tierSeatsLeft`），复用 `pricing.service.ts` 的 `tierPriceAt` 与待支付占位口径；`order.service.ts` 订单课程查询补 `minCapacity`、`currentEnrolled`；小程序 `presence-view.ts` 统一文案函数，首页卡片价格与右侧文案改用新字段，`my-courses` 只在已支付课程卡片右下角渲染浅色水印。QA 合成数据截图验证中英文、390/360 宽度、点击跳转均通过，无横向溢出与运行时错误。

验证：server jest 8/8；小程序 node 测试 108/108；`build:mp-weixin` + `mp-release-gate` 通过；`scripts/release-check.sh --project presence --full` 9 项通过、2 项警告（未跟踪文件/未推送）。

发布：CI `51619622388` build-check 与 deploy 均成功；探针前后 health 200、admin 200，生产 `/api/v1/courses` 返回字段新增 `currentPrice`/`availableSeats`/`discountTier`/`tierSeatsLeft`。tag `prod-presence-20261225-0001`。小程序快照 `~/Desktop/_releases/presence/20261224-235713-v1.0.20261224.1`（含 ROLLBACK.md）；开发版 `1.0.20261224.1` 已上传（`__FULL__` 1,037,088 B），体验版/提审/发布仍须公众平台手动操作。

未验收：微信开发者工具/真机实际展示与预约卡水印点击；H5 仅用本地合成数据验证。回滚：生产回退 commit `e02929f` 重跑或还原 CI `/tmp/fullyu-dist-{admin,h5}.bak-<ts>.tar.gz` 与 `/tmp/server-dist.bak-<ts>.tar.gz`；小程序在公众平台回退或重传上一版。

---

**2026-12-25 时叙「买一送一」改为支付后按杯发等额无门槛券（commit `d2dd5ba7`，测试与生产已同版部署，小程序开发版 `2026.12.25.1` 已上传）。**

口径：选中现制茶饮买 N 杯，支付成功（小程序/营业台识别会员）后按杯各发 1 张等额无门槛券；面额按该杯实付（会员/自带杯减免并分摊券抵扣后按杯均分，余数给前几杯），默认 7 天有效（可配 1–365 天），全场通用、一单限用一张；活动停用只停止新发放，已发券仍可用。营业台未识别会员按标准价收款不发券。退款按退款杯数回收未使用赠券，已用不追回；日志记发放/作废张数。

实现：新增 `Promotion`/`PromotionProduct` 与 `CustomerCoupon` 赠券字段/唯一键；`PromotionsService` 管理活动与在 `markPaid` 同事务发券，`orders.service` 退款回收；`catalog`/bootstrap 返回角标与 `validDays`；管理端沿用 `coupon:view/coupon:manage` 权限（避免扩充 43 个权限点断言），活动券模板禁止单改/手动发；客服端文案明确「送等额无门槛券，非本单直接减免」；小程序卡片角标「买一送一」，详情/结算写清券口径与有效天数。

验证：服务端新增 `bogo.spec.ts` 5 例（MySQL 测试库）及相关回归 10 套件 119 例通过，`tsc --noEmit` 通过；admin `lint/build` 通过；小程序 `env-switch.test.cjs` 5/5、`build:mp-weixin` + `mp-release-gate` 通过；`release-check --project shixu` 通过。

发布：测试 8.133 与生产 121.40 均手工执行 MySQL 版 `20261225120000_bogo_promotion`（只增：2 表、5 列、8 索引、4 外键；生产 44→46 表），同步 schema 后 `prisma generate`（teahour 身份），备份后覆盖 server/admin dist（不加 `--delete`），重启 active；探针 health 200、`/api/admin/promotions` 404→401、bootstrap `bogoPromotion` 就位、admin bundle `index-DM5WZSha.js`。备份：生产 `/root/backups/shixu-{server-dist,admin-dist}-20261225-012313.tar.gz`、`shixu-schema-20261225-012313.prisma`、`teahour-db-20261225-012313.sql.gz`；测试 `/root/backups/test-shixu-{server-dist,admin-dist}-20261225-012321.tar.gz`、`test-shixu-schema-20261225-012321.prisma`、`test-teahour-20261225-012351.tar.gz`。tag `test-shixu-20261225-0127` / `prod-shixu-20261225-0127`。小程序开发版 `2026.12.25.1`（AppID `wxd9e4e4568d1bc8bb`，`__FULL__` 1,208,051 B）；体验版/提审/发布需公众平台手动，本次未提审。详见 `shixu/docs/release-2026-12-25-买一送一.md`。

未验收/待人工：生产后台创建活动并选品/日期/天数后启用；小程序体验版真机走通角标、下单、支付发券、我的券、退款作废；未做真实支付订单冒烟。回滚：按发布记录解备份 tar 覆盖 dist 并重启（新增表/列只增，代码回滚可不回库；DROP 需另行授权）；小程序在公众平台指回上一版本。

---

**2026-12-31 在场业务看板支持按日/按区间查看与明细导出，并随 main 发布登录过期自动跳登录（commit `e2b9c462`，测试与生产已同版部署）。**

需求：在场业务看板增加按天或按时间段查看，并为筛选结果提供表格导出；确认范围为整页（KPI、社群卡片、趋势表、三个明细页签）跟随时间维度，关账仍仅按月；三个明细页签各自「导出 Excel」导出当前筛选条件下全部结果。

实现：后端 `resolvePresenceRange` 解析 `month` 或 `startDate/endDate`（按日=单日，按区间跨日；校验缺失/非法/倒置/未来/超 366 天），账簿查询按月模式保持原 `{ month }` / `{ month: { lte } }` 过滤，按日/区间模式按 `entryDate` 区间过滤、累计截至结束日；趋势按月（近半年）、按日（≤31 天逐日补零）或按月（>31 天）分桶。新增 `PresenceExportService` + `GET /finance/presence/export?type=courses|community|trainers`，沿用 `finance:presence:view` 与组织数据范围，Excel 含标题、筛选条件行、表头、明细与合计行，文件名按 `month`/`startDate`/`startDate至endDate`。后台看板顶部新增「按月/按日/按区间」切换、日期控件（不可选未来）与分页签导出按钮。同一发布批次含 `fix/presence-auth-expired-20261231`：401 时同步清 Pinia 登录态并跳登录页。

验证：`scripts/release-check.sh --project presence --full` 9 项通过、2 项警告（未推送/未跟踪文件）；`test/presence-report-range.spec.ts` 9/9 通过（范围校验、Excel 结构回读、区间聚合与分页、按月口径不变）。测试环境用 QA 管理员实际登录：`dashboard?startDate=2026-12-01&endDate=2026-12-10` 返回 `range.mode=range`、`trendUnit=day`、10 条日桶；`export?type=courses` 与 `trainers` 返回有效 xlsx（PK 头、文件名正确、count=0 因测试库无区间数据）；按月模式回归返回 `mode=month`、`trendUnit=month`。

发布：测试 8.133 手工部署（`deploy/scripts/deploy-test-env.sh presence`，备份 `/root/backups/test-presence-20261231-112809.tar.gz`，admin 备份仅保留旧文件不 --delete），`presence-test` active，探针 health 200、新接口 404→401、admin index md5 `25e0dc5f…`→`318fb927…` 与公网一致；生产 CI run `52894634294` build-check 与 deploy 均 success，探针 health 200、新接口 404→401、`/admin/` 200、admin index md5 `9e765afc…`→`ee16665d…` 与 ECS 一致，`pm2 fullyu-api` online；两端 dist 均检出「所选区间每日趋势」与 `presence/export` 文案。备份：生产 `/tmp/{server-dist,fullyu-dist-admin,fullyu-dist-h5}.bak-20261231-1135*.tar.gz`。tag `test-presence-20261231-1128` / `prod-presence-20261231-1137`。

未验收：未在浏览器中实际点击看板与下载按钮（仅接口端真实调用与产物字符串核对）；测试环境导出行数为 0，未用有数据的区间核对 Excel 明细行；真实 MySQL 集成单测 `teacher-fees-integration.spec.ts` 未运行。回滚：测试解 `/root/backups/test-presence-20261231-112809.tar.gz` 覆盖 server dist 并按上一版重新构建/还原 admin dist 后重启 `presence-test`；生产还原 CI 三个 `/tmp/*.bak-20261231-1135*.tar.gz` 并 `pm2 restart fullyu-api`，或回退 commit `e2b9c462` 重发（需另行授权）。

---

**2026-12-31 修复在场业务看板授权后仍报无权限（commit `7f8a8cd0`，生产已发布）。**

根因：总部运营（`HQ_OPERATION`）分配 `finance:presence:view` 后，看板页仍调用受 `org:view` 保护的 `/organizations/options` 导致 403；同时后台 JWT 内权限是登录时快照，角色授权后不重新登录不生效。

实现：新增 `GET /finance/presence/org-options`（权限 `finance:presence:view`，按 `buildOrgScope` 数据范围过滤组织），后台看板改调该接口，不再依赖 `org:view`；`AdminJwtStrategy.validate` 每次请求按数据库当前角色解析权限、`dataScope`、`orgId`，管理员停用或不存在时 401，缺 `dataScope` 的历史 token 仍判失效。同步更新 `admin-account.spec.ts`、`presence-report-range.spec.ts` 与 `teacher-fees-integration.spec.ts` 的鉴权夹具。

验证：`npx jest test/presence-report-range.spec.ts test/admin-account.spec.ts test/permission.spec.ts --silent` 3 套件 70 例通过；server `tsc --noEmit`、admin `vue-tsc --noEmit` 通过；`scripts/release-check.sh --project presence` 9 项通过。真实 MySQL 集成单测 `teacher-fees-integration.spec.ts` 未运行（本机无测试 MySQL）。

发布：CI run `52920474410` build-check 与 deploy 均 success；探针 health 200、新接口 `/api/v1/finance/presence/org-options` 404→401、`/admin/` 200；ECS 与公网 `index.html` md5 均为 `b2fd247da36594b17babbfaf22f58db4`，产物 `finance-BqUxVE5C.js` / `finance-legacy-BlGfR_Ds.js` 含 `presence/org-options`；PM2 `fullyu-api` online。备份：`/tmp/server-dist.bak-20261231-150718.tar.gz`、`/tmp/fullyu-dist-admin.bak-20261231-150715.tar.gz`、`/tmp/fullyu-dist-h5.bak-20261231-150715.tar.gz`。tag `prod-presence-20261231-1512`。

未验收：未用真实 `HQ_OPERATION` 账号在浏览器点击看板做端到端验证（仅接口鉴权与产物核对）。回滚：还原上述 CI 备份并 `pm2 restart fullyu-api`，或回退 commit `7f8a8cd0` 重发（需另行授权）。

---

**2026-12-31 时叙「买一送一」改为一次返券：使用活动赠券的订单不再返新券，已发出的券不回收（commit `014f5c74`，测试与生产已同版部署）。**

口径（用户确认）：原价买参与活动的现制茶饮仍按杯发等额无门槛券；订单只要用了买一送一赠券（哪怕只抵一部分），支付成功后不再发放新券，循环到此中断；普通优惠券抵扣的订单仍按本杯实付返券。此前的无限循环（23 元买→23 元券→28 元用券实付 5 元→又发 5 元券→28 元用 5 元券实付 23 元→又发 23 元券）不再成立。已发出的券（含此前循环发出的）继续有效、不回收；退款回收、单券限制、按杯发券规则不变。

实现：`PromotionsService.issueForPaidOrder` 在现有前置校验后检查本单所用券（`order.couponId` → `customer_coupons.coupon.promotion` 非空即活动赠券），命中直接返回不发券；服务端券说明与小程序/后台文案补「使用赠券的订单不再返券」。无数据库结构变更。

验证：`bogo.spec.ts` 6 例（MySQL 测试库，rebase 后重跑）通过——用赠券订单实付 1800 不再返券、其后原价复购仍返 1800；普通 5 元券订单实付 1500 仍返 1500。相关回归 5 套件 62 例（coupons、orders、refund-chain、money-flow、byo-cup）通过；server / admin `tsc --noEmit` 通过；`scripts/release-check.sh --project shixu` 5 项通过 0 警告；小程序 `build:mp-weixin` + `mp-release-gate` 通过。

发布：测试 8.133 与生产 121.40 均于 2026-12-31 15:33–15:35 手工部署 main `014f5c74`（同批包含当日 15:28 已上线的 `3fd55e09` 流水会员）；无 DB/schema 变更，dist 覆盖不加 `--delete`，重启 `teahour-api` / `teahour-test` 均 active、journal 无 error。探针：两端 health 200→200、admin `index.html` md5 `c078a105`→`93684393`、bundle `index-BLTCSvIC.js`→`index-Cb1Np1ZT.js`（含「使用赠券的订单不再返券」2 处）、`promotions.service.js` `f9f3739e`→`c20acbea`。备份：生产 `/root/backups/shixu-{server-dist,admin-dist}-20261231-153325.tar.gz`、`shixu-schema-20261231-153325.prisma`、`teahour-db-20261231-153325.sql.gz`（46 表）；测试 `test-shixu-{server-dist,admin-dist}-20261231-153338.tar.gz`、`test-shixu-schema-20261231-153338.prisma`、`test-teahour-db-20261231-153349.sql.gz`（45 表）及 `test-teahour-20261231-153501.tar.gz`。tag `test-shixu-20261231-1536` / `prod-shixu-20261231-1536`。详见 `shixu/docs/release-2026-12-31-买一送一不循环.md`。

未验收/遗留：未在生产用真实订单做支付发券冒烟（避免触碰真实会员与支付数据）；已有活动券模板的 `note` 文案需下次「编辑保存活动」才刷新（不影响拦截逻辑）；小程序文案改动已合入并本地构建通过，但未上传开发版/体验版、未提审，需另行操作。测试机既有差异未触碰：`schema.prisma` 缺 12-26 三列、测试库无 `_prisma_migrations`。回滚：解上述备份 tar 覆盖对应环境 dist 并重启（无 DB 变更无需回库）。

**2026-12-31 全环境一致性盘点收口：在场测试环境同步 main，CRM 补发测试与生产，清理已合并分支（main `d951c667`）。**

背景：盘点本地文件与 worktree、远端分支、测试与生产环境时发现两处漂移 + 一批已合并/已等价旧分支。经用户确认执行：① 在场测试环境落后 main 的 `7f8a8cd0`（财务看板授权修复），② CRM 测试与生产均未部署 `35ff9f49`/`1b447281`（改密≥8 位、退出吊销 token、登录限速、静修支付未知结果回查），③ 清理已合并分支。时叙测试/生产、轻疗生产/测试、在场生产经核对与 main 一致，未改动。

执行与证据（代码源 main `d951c667`，CPU 时间 2026-12-31 20:15–20:19 CST）：
- 在场测试（8.133）：从 main 重编 shared/server/admin，`deploy/scripts/deploy-test-env.sh presence` 部署，备份 `/root/backups/test-presence-20261231-201543.tar.gz`（仅 server dist；admin 静态未单独备份，旧文件因不带 `--delete` 仍在，`index.html` 已被覆盖）。重启 active，`/api/v1/health` 200；`org-options` 未登录探针 404→401；admin `index.html` md5 `86243bfa736a2101437c219ab309503a`（与本地构建同）。tag `test-presence-20261231-2015`。
- CRM 测试（8.133）：`pnpm --filter @fullyu/crm-shared build`、`build:mysql` 构建；部署前备份 admin `/root/backups/test-crm-admin-public-20261231-201826.tar.gz`，`deploy-test-env.sh crm` 部署，server 备份 `/root/backups/test-crm-20261231-201826.tar.gz`。服务 active，探针 200；admin `app.js` md5 `13417565…`→`244748a7655e0c5636e8f5959191813b`；`dist/auth/login-throttle.js` 生成；`/api/auth/logout` 未登录 401；journal 无 error。tag `test-crm-20261231-2018`。
- CRM 生产（121.40）：同产物经 scp + rsync（无 `--delete`）覆盖 `/opt/fullyu-crm/apps/server/dist`、`/opt/fullyu-crm/apps/admin/public`；备份 `/root/backups/crm-server-dist-20261231-201901.tar.gz`、`/root/backups/crm-admin-public-20261231-201901.tar.gz`。恢复属主 server dist `501:staff`（原备份 tar 属主）、admin public `root:root`；`systemctl restart fullyu-crm` active，health 200，`/api/auth/logout` 401，`app.js` md5 同测试 `244748a7655e0c5636e8f5959191813b`，`login-throttle.js` 存在，journal 无 error。tag `prod-crm-20261231-2019`。
- CRM 后端测试：SQLite 客户端下 `pnpm --filter @fullyu/crm-server test` 15 套件 / 129 例通过（含登录限速、改密、退出吊销、支付回查用例）。
- 分支清理：先打全量 bundle `/Users/th/Desktop/_releases/branch-bundles-20261231/branches-before-cleanup-20261231.bundle`（`git bundle verify` 通过）；`scripts/branch-audit.sh --remote --apply` 删除 30 条，手工 `git branch -D` 4 条旧分支。剩余旧分支未动：`chore/fullyu-booking-backup-20261207`（本地+远端）、`parked/wip-crm-mirror-20261114`（本地+远端）、`feat/cost-drilldown-20261207`、`feat/queue-single-order`、`wip/main-workspace-20261121`，待用户决定保留或删除。

回滚：在场测试解 `/root/backups/test-presence-20261231-201543.tar.gz` 覆盖 `/opt/presence-test/app/apps/server/dist` 并重启 `presence-test`；admin 需用上一版 commit 重建覆盖（未单独备份）。CRM 测试/生产分别解对应 `test-crm-*` / `crm-*` 两个 tar 覆盖 server dist 与 admin public，重启 `fullyu-crm-test` / `fullyu-crm`。

未验收/遗留：本次均以健康探针、静态产物 md5/关键字、日志和服务状态核验，未做浏览器/真机端到端；桌面工作区仍在已合并旧分支 `feat/shixu-finance-member-20261231`（含未追踪文件）；`fullyu-platform-finance-reporting-20261205` worktree 有未提交改动（schema、import.service 及 7 个未追踪文件）保持原样未动；`deploy-test-env.sh` 不备份 admin 静态目录是脚本缺口。

---

**2027-01-01 轻疗审批流程节点支持生效条件配置，原请假内置规则改为可配置节点（commit `2a6bfac7`，生产 API jar + 管理端 dist + SQL 已生效）。**

需求与口径：审批配置保持「节点 + 审批人/身份 + 或签/会签」，每个节点增加生效条件（AND/OR 组合）。请假类别支持 `leave.sameDay`、`requester.shopManager`，退款类别支持 `refund.amount`（单位元，`eq/gt/gte/lt/lte`）；未配置条件的节点保持无条件生效（旧配置兼容）。原请假规则不变：提前请假仅店长；当天请假、店长本人请假走店长→总部CEO；店长兼CEO不重复挂级。生产 2 个请假类别原来无节点，按条件模板落成 4 条节点；原请假 `second_approver_admin_id` 作为模板初始 CEO 人选。退款金额条件已开放配置，但本次未给任何现有类别新增金额规则。

实现：后端新增 `f_approval_flow_node.condition_json`（可空）与 `ApprovalNodeCondition`/`ApprovalNodeConditions` 白名单校验和求值；提交时按请假/退款上下文过滤不生效节点，全部节点均不满足则提示到「审批设置」检查条件；连续相同审批人合并沿用原逻辑，无节点请假仍回退内置规则。管理端审批配置表单与节点卡片支持按类别选择条件字段、比较方式、布尔/数字值及 AND/OR；列表展示「生效条件」。生产 SQL 迁移台账执行器与生成脚本的日期 glob 扩展为 `20??-*.sql`，覆盖 2027 年及以后脚本并加契约测试。

验证：后端 `ApprovalNodeConditionContractTest`、`ApprovalFlowNodeResolutionTest`、`ApprovalNodeConditionsTest` 共 40 例通过；管理端 `node --test tests/approvalFlowConfig.test.mjs` 13/13 通过；`scripts/release-check.sh --project qingliao-mall` 通过；`scripts/make-prod-sql.py --check` 通过。

发布（生产 `cityretreat.fullyu.cn` / `120.55.36.3`）：
- 代码源 clean `git archive main@2a6bfac7`；jar `/tmp/qingliao-mall-api-2a6bfac7.jar`（311,913,762 B，sha256 `a01af95cef55dfa67b3947c96135f8d0555fced8d8190abdabcb9d600aaf7862`，MANIFEST `Implementation-Build: 2a6bfac7a32a26ace61716d4447d94ba05c18e91`、Branch main）。
- 加列 DDL `2027-01-01-approval-node-condition.sql` 经台账于部署前执行：`SQL_SUMMARY ran=1 skipped=0 baselined=0 fails=0`，`condition_json` 列已存在、台账已登记。部署前快照 `/opt/fullyu-mall-backups/db/tou_mall_current-20270101T144758Z.sql.gz`（183 表，13,863,640 B，sha256 `55be2349b4fd0d7874026d27f065dcc7e7384a01cba6cf4f64fff5d9a00fa59a`）。
- `deploy-prod.sh` 生产 identity/preflight GO（0 FAIL、库结构 0 缺失、9929 LISTEN、磁盘/表数/日志指纹正常），部署前快照 `tou_mall_current-20270101T144958Z.sql.gz`；备份目录 `/server/java/fully/backup/20270101-225513`（旧 jar sha256 `7cb4e54588098b66ae8a2c34a4c7817dd0a298c5b9d71b7c5d5946dcf14aab91`），新进程 PID `3122066`，`HEALTH_OK`，smoke `/health`、`https://cityretreat.fullyu.cn/`、`/api/product/list` 均 200，当日 ERROR 0。
- 请假 seed `2027-01-01-approval-leave-node-seed.sql` 在新 jar 生效后经台账执行：`ran=1 fails=0`，复核 2 个 askForLeave 类别共 4 条节点均带 `condition_json`，无节点请假类别数量为 0。
- 管理端 dist 由 clean `origin/main@2a6bfac7` 构建（`release-dist.mjs --env prod`，sha256 `c0115ef481cb74504b5363d760fc124d71a57ba5ae3e87a6fa989fe93d4785d7`，markers 27/27，入口 `app.e5c14f12d687a9edf4ff.js`）；线上旧 `dist` 备份为 `/server/www/fully/dist.bak-20270101-225713` 后切换，`static/build-info.json` 为 commit `2a6bfac7a32a26ace61716d4447d94ba05c18e91` / env prod / baseApi `https://cityretreat.fullyu.cn/api` / markers 27；公网探针 root 200、`/static/build-info.json` 200 且内容一致、含「节点生效条件」的新 chunk `static/js/53.4fcb5fb6ee7b0fe0dd8a.js` 200，API `/api/product/list` 未登录 401（后端可达）。
- 发布 tag：`prod-qingliao-mall-api-20270101-2259`、`prod-qingliao-mall-web-20270101-2259`（均指向 `2a6bfac7`，已推 origin）。同批核对其他项目：在场 `prod-presence-20261231-1512`、时叙 `prod-shixu-20261231-1758`、CRM `prod-crm-20261231-2019` 已覆盖各自 main 最新代码，无额外待发生产改动；未动任何旧分支/未提交工作区。

未验收/风险：未在生产浏览器登录实际走「审批设置」编辑保存并提交一单请假/退款，仅验证了管理端产物与接口可达；测试环境本次未同步（本次只授权/执行生产）；真实员工请假与退款数据未触碰。回滚：仅回退管理端可 `cd /server/www/fully && mv dist dist.new-bad && mv dist.bak-20270101-225713 dist`；回退后端 jar 用 `./scripts/rollback-prod-code.sh --jar-dir 20270101-225513`，若需回到旧 jar 必须先删除本次 seed 的 4 条请假节点（否则旧版会无条件把店长与总部CEO串行）或从上述部署前快照恢复；`condition_json` 为只增列可保留；完整回库用快照恢复需另行授权。

**2027-01-01 在场导师门户微信登录态免二次登录，退出后回手机号密码页（commit `015875f9`，测试与生产已部署，小程序开发版 `1.0.20270101.1` 已上传）。**

需求：导师门户入口不要求已用微信登录小程序的导师再输一遍手机号密码；只有点「退出登录」后才回手机号+密码页，便于换其他导师账号登录；学员端微信登录态不受影响。

实现：
- 后端新增 `POST /api/v1/trainer-portal/login/sso`（`AuthGuard('jwt')` 会员会话），`TrainerPortalService.ssoLogin(userId)` 每次回库校验同一用户 `isTrainer=true` 且 `trainerProfile.status=ACTIVE`，条件与手机号密码登录一致（非导师 4001、已停用 4003），复用 `issueSession()` 签发同一载荷的导师令牌（12h，`{ sub, type:'trainer', trainerId, phone }`）；`login()` 同步改用 `issueSession()`。
- 小程序 `utils/trainer-request.ts`：`ensureTrainerAuth()` 改为异步，无导师令牌时先调 SSO（`silent:true, auth:false`，不弹错误、不误清学员 401）；`backToLogin` 仅在缓存 `trainer_me.id` 与 SSO 返回导师一致时静默续签回门户，否则保留「登录已过期」提示并回手机号密码页；退出登录清导师令牌并回登录页，不触发自动 SSO。10 个导师门户页面 `await ensureTrainerAuth()`；`home` / `profile` 补「退出登录」按钮及说明文案。
- 测试：服务端 `test/trainer-portal-sso.spec.ts` 3/3；小程序 `trainer-portal-sso.test.cjs` 6/6，全量 `node --test` 114/114；server `tsc --noEmit`、小程序 `vue-tsc --noEmit` 通过；`scripts/release-check.sh --project presence` 8 项通过（2 警告：他人未提交的轻疗改动与未跟踪文件，未纳入提交）。

发布：
- 代码源 `main` `015875f9`（`feat/presence-trainer-sso-20270101` 基于 `5d4ba85a` 提交后快进推 `main`）；CI/CD run `53159315435` build-check 与 deploy 全部 success（小程序环境门禁 run `53159315351` success）。
- 生效探针（发布前 → 发布后）：生产 `GET /api/v1/health` 200→200、`GET /admin/` 200→200、`POST /api/v1/trainer-portal/login/sso` 404→401；测试 `health` 200→200、`admin` 200→200、`sso` 404→401。生产 `/root/fullyu/apps/server/dist/modules/trainer-portal/trainer-portal.service.js` 含 `ssoLogin`，`main.js` mtime `2027-01-01 23:35:59`，PM2 `fullyu-api` online。
- 测试环境（8.133 `test-presence`，`fullyu_test`）：`deploy/scripts/deploy-test-env.sh presence` 部署后 `presence-test` active，备份 `/root/backups/test-presence-20270101-233256.tar.gz`（脚本只备份 server dist；admin 静态无差异）；脚本内本机 3000 探针连接被拒（ss 显示 `*:3000` 监听、公网探针 200，属脚本探针口径），公网探针已复核。
- 生产回滚备份（CI 自动）：`/tmp/server-dist.bak-20270101-233514.tar.gz`、`/tmp/fullyu-dist-admin.bak-20270101-233511.tar.gz`、`/tmp/fullyu-dist-h5.bak-20270101-233511.tar.gz`。
- 小程序：`build:mp-weixin` + `mp-release-gate` OK；开发版 `1.0.20270101.1` 已上传（appid `wxa7572dea26f5f4e4`，`__FULL__` 1,040,062 B，zip 669,741 B）；快照 `~/Desktop/_releases/presence/20270101-233515-v1.0.20270101.1`。
- 发布 tag：`test-presence-20270101-2332`、`prod-presence-20270101-2336`（均指向 `015875f9`，已推 origin）。

未验收/遗留：未在微信开发者工具/真机逐页走「微信登录导师 → 进门户免密 → 退出登录 → 换手机号密码登录」端到端；小程序体验版设置、提审、线上发布仍须微信公众平台人工操作（开发版上传不等于线上生效）。未动他人未提交的轻疗改动及未跟踪文件。回滚：生产解上述 `/tmp/*.bak-20270101-2335*.tar.gz` 覆盖对应目录后 `pm2 restart fullyu-api`（纯静态直接覆盖回）；测试解 `/root/backups/test-presence-20270101-233256.tar.gz` 覆盖 `/opt/presence-test/app/apps/server/dist` 后 `systemctl restart presence-test`（admin 需用上一版 commit 重建）；小程序在公众平台回退到上一开发版；代码 `git revert 015875f9` 重发。
