# 能力包 Capability Route（akb.capability-route/0.1）

首页的“一分钟体验”会把一条能力路径导出成能力包，供 agent 直接接收。它不是执行授权，也不是技能安装脚本；它是一份**可携带、可核对的候选路径**。

## 它解决什么

外部层智能要能在不同 agent、不同环境之间流转，必须有机器可读的交接格式。能力包把“我找到了什么、它验证到哪一步、契约有没有声明、证据和谱系在哪里”打包成一个 JSON，减少口头转述与幻觉。

## 字段

| 字段 | 必填 | 说明 |
|---|---|---|
| `schema` | 是 | 固定为 `akb.capability-route/0.1` |
| `created_at` | 否 | 本地复制时生成的时间戳 |
| `source` | 是 | 来源：站点、API 端点、快照文件、schema URL |
| `task` | 是 | 用户输入的任务描述；站点不保存它 |
| `route` | 是 | 能力路径数组，按顺序为 知识 → 工具 → 案例 |
| `instruction` | 是 | 使用约束：候选路径、需核对、不含执行权限 |

`route[]` 每一项：

| 字段 | 说明 |
|---|---|
| `step` / `layer` / `asset_id` / `name` / `status` | 步骤、层、资产 id、名称、验证状态 |
| `contract` | 五件套中的契约；为 `null` 时代表未声明 |
| `contract_status` | `declared` 或 `unspecified` |
| `requires_contract_review` | 是否必须由接收方确认输入、输出与前置条件 |
| `evidence` / `lineage` | 证据与谱系 |
| `note` | 使用提示 |

完整机器可读定义：[schemas/akb.capability-route.schema.json](../schemas/akb.capability-route.schema.json)。

## 诚实性约定

- **不编造契约**：616 条能力单元里只有自有 13/35 声明了 `inputs` / `outputs`（9 条自有单元自行声明，4 条 `ce.general.*` 从上游 manifest 照抄；外部 581 条为 0/581；全量 13/616，2026-12-28）；其余仍是空的。能力包会显式标出 `contract_status: "unspecified"`，并要求接收方复核。
- **不授予执行权限**：能力包只描述候选路径；是否调用、组合、执行由接收方自行判断并承担环境责任。
- **不保存输入**：任务描述只存在于用户自己复制出去的文本里。

## 下一步

当 `REUSE_EVENTS` 通电后，接收方可以把“使用这条路径的结果”写成复用事件；那时能力包才会从“候选路径”变成“有真实结果反馈的能力资产”。
