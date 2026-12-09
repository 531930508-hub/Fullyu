# FDE Starter 0.2

独立的本地参考底座：Vue 3 / TypeScript / Vite / Ant Design Vue / Pinia，NestJS / Prisma，附 uni-app 小程序模板。不包含任何客户品牌、真实业务数据、商户资料或生产凭据。

## 本地启动

需要 Node 20.18+、npm、Python 3.9+。在本目录执行：

```bash
npm ci
npm run db:generate
npm run db:init
npm run dev:api
```

另开终端执行 `npm run dev:web`，打开终端输出的回环地址（端口5179）。API仅监听127.0.0.1:4319。

初始化只创建新的 `.local/development.db`；已有文件时拒绝覆盖。随机演示密码和三个账号保存在权限0600的 `.local/demo-credentials.json`，只用于本机。`owner-a` 与 `reviewer-a` 属于演示组织A，`owner-b` 属于组织B。不要复制这些运行文件到客户模板或生产。

`npm run build` 构建后，先停止自己启动的开发API，再运行 `npm start`，验证编译后的同一接口。Web产物位于 `dist/web`；本模板不自动部署，`NODE_ENV=production` 会明确阻止误用本地演示入口。

## 复用方式与成熟度

规范入口是用户级`fde-delivery` Skill：`references/baseline.md`包含后台页面/菜单合同，`mini.md`包含小程序组件/登录流程，`finance.md`包含金额时间与支付矩阵，`verification.md`说明按交付对象选择验收范围。外部客户继承结构和质量要求，不继承Full愈品牌或经营参数。

后台是通过本地回归的参考实现，不是开箱即上线的生产ERP；小程序存在下述已知依赖冲突，仅供模式参考；支付仅为纯模型。筛选分页、脏数据关闭确认和复杂详情是规范要求，不代表此参考实现已具备所有页面模式。规范/工具建设完成不要求真实商户、真机或客户数据库，真实客户交付仍需对应验证。

## 已提供的基础能力

- 随机盐scrypt密码、HttpOnly/SameSite会话、来源校验、登录限流；修改密码、停用与角色变更撤销旧会话。
- 组织隔离、权限码、服务端逐请求鉴权；创建角色和账号、停用账号、查看审计。组织由初始化或客户接入过程配置，不开放无审批的租户注册。
- 模块声明驱动分级导航与路由；完整品牌/缩略符号都可回首页，一级二级可展开，折叠浮层、深链高亮与权限空组过滤；窄屏抽屉和键盘导航。桌面侧栏236/72px、一级14px/二级13px，沿用轻疗交互但不携带客户品牌。
- 后台空态、错误、加载、取消和窄屏布局。
- 一个统一待办入口；业务来源以`source/businessKey/permission`标识。参考实现提供申请来源，新模块接入同一任务契约，不另做审批队列。
- 1至10步顺序审批，配置乐观版本检查，申请保存流程快照；任务领取、审批状态与审计同一数据库事务。没有审批人的配置拒绝提交，审批人失效时阻止流转，不静默跳过。
- 金额边界使用十进制元字符串，内部整数分；拒绝隐式number、负数、超精度和不安全整数。演示数据库单笔上限2147483647分；更大金额需显式升级字段与契约，不能截断。
- UTC时间戳、IANA业务时区、业务日期分别处理；日期不借用宿主时区。
- 支付/退款纯状态模型及边界测试。它不是可直接收款的支付网关：仍需签名校验、持久化事件/请求编号、渠道订单约束、事务锁、查询补偿和已授权真实渠道验收。

## 验证

```bash
npm run verify
npm run test:faults
```

`npm test`每次新建独立临时SQLite数据库，检查金额入库、跨组织隔离、密码会话、并发审批一次生效、配置快照和重启恢复。测试清理只涉及本次自己创建的临时目录。20次串行本地待办请求预算为2000ms，不代表生产并发性能。

浏览器测试先运行本地API和Web，再执行：

```bash
npx playwright install chromium
FDE_DEMO_PASSWORD="$(node -p "JSON.parse(require('fs').readFileSync('.local/demo-credentials.json','utf8')).password")" npm run test:browser
```

浏览器用例会新增明确命名的本地验收申请，断言界面、API及真实本地数据库，检查取消、超精度输入、审批审计、390px布局和页面异常；另测品牌回首页、两级菜单展开/收起、字号层级、折叠浮层、键盘、深链刷新和权限空组。截图在动画结束后保存到 `test-results`；不读取生产数据。

## 小程序

0.1.0 已通过H5和微信预览构建，但uni-app内置Vue 3.4.21与锁定的vue-router 4.6.5存在peer依赖冲突，`npm ls vue vue-router --depth=3`未通过。此项连同原生验收阻断小程序正式交付；不得使用force或legacy-peer-deps掩盖，需在独立目录解决并重新验收。

```bash
cd miniprogram
npm ci
npm run dev:h5
npm run build:preview
```

H5只验证浏览、隐私说明、拒绝/取消等UI，不伪造微信身份。`build:preview`仅供开发者工具检查，不能作为上传发布包；只有`npm run build:mp`串入发布配置门禁。模板未配置客户appid、域名与正式条款，因此发布门禁默认失败，这是预期保护。

接入客户时填写 `src/deployment.json` 的独立生产/测试/开发API地址和经客户确认的隐私条款及版本；填写 `src/manifest.json` 的客户微信appid。正式构建由运行时`envVersion`选择地址，忽略开发覆盖变量。微信后台还须配置隐私保护指引、合法域名和服务类目。

服务端微信适配器已提供，但默认不启用。通过授权的秘密存储向服务端传入 `WECHAT_APP_ID`、`WECHAT_APP_SECRET`、`MINI_ORG_ID`、`MINI_ROLE_ID`、`MINI_PRIVACY_VERSION`；公开注册角色必须归属配置组织且权限列表为空，服务端拒绝任何后台权限。客户侧业务权限应在增加独立的数据归属契约后接入，不能复用后台组织级读取权限。接口`POST /api/mini/session`核验授权码与同意版本，返回Bearer会话；前端不能自报用户身份。测试仅注入隔离身份提供者，不调用真实微信。

真实微信登录、原生隐私弹窗、胶囊避让、键盘和安全区必须在开发者工具及真机分别验收；未测不可填写PASS。

## 交付边界

`fde.project.json`默认声明admin与approvals；生成mini-admin项目会增加mini必验项。涉及真实支付时显式增加payments，并完成真实渠道门禁，不能以状态机单测替代。

本地SQLite只用于零凭据启动与可重复验证，不能证明MySQL/PostgreSQL锁、迁移与恢复行为。客户正式交付前必须选定目标数据库，生成迁移、验证并发/恢复、HTTPS、分布式限流、运维备份与业务授权。本模板不继承任何历史生产授权。

品牌样式与菜单尺寸在`src/admin/theme.css`，Ant主题在`App.vue`；品牌名、独立缩略符号、分组与模块入口在`src/admin/modules/registry.ts`。模块用`parentId`归入分组，一级与二级分组都支持子项；首页为首个有权限页面，无权限则显示拒绝态。示例使用完整文字品牌与独立F标记，接入客户时替换为客户确认的完整/缩略品牌，不复制轻疗素材。0.2.0新增统一导航，依赖版本未升级；现有客户项目不自动覆盖，仅按本次需求接入。
