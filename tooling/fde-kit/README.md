# fde-kit · 通用交付底座

版本化源码目录，不参与各发布单元的构建。项目专属 Skill 以仓库为源，本地用户目录和 Qoder 云端各保留一份。

## 目录

- `skills/<name>/` — 项目专属 Skill 源码（仓库为准）
- `scripts/pack-skills.mjs` — 打包为 `dist/<name>.zip`，用于上传云端
- `dist/` — 打包产物，本地生成，不入库

## 本地与云端双份

- 本地：`~/.qoder/skills/<name>/`；从仓库刷新用 `cp -R tooling/fde-kit/skills/. ~/.qoder/skills/`
- 云端：打包后在 设置 → 云端 → 技能 上传并确认。仅更新选中的技能，未选中的云端技能不受影响。

## 打包

```bash
node tooling/fde-kit/scripts/pack-skills.mjs
```

## 云端准备清单

1. Skills：设置 → 云端 → 技能，上传 6 个 zip 并确认。
2. 记忆：设置 → 云端 → 记忆，导入本地全局记忆（以本地为准，云端多余的会被删）；跨设备同步在 设置 → 记忆 → 记忆共享 开启，默认关闭。
3. 连接器：设置 → 云端 → 连接器 → 从本地同步；仅支持 Streamable HTTP 或无静态请求头的 HTTPS 用户级连接器，stdio 与插件内置连接器不在此列。
4. 规范：仓库 `AGENTS.md` 是长期入口；云任务拿不到仓库时，用云 Agent 指令承载约束摘要。
5. 验证：Cloud Qoder 新任务里用 `/` 选中 Skill，跑一个低风险任务确认可用；云任务不自动携带本地工作区和用户级规则文件。
6. 密钥：云端模型与密钥独立，不继承本地 BYOK；生产凭据、真实用户数据不得进入云 Skill、云记忆或云任务附件。