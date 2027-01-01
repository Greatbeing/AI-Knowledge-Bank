# AI Knowledge Bank

[English](README.md) | [中文](README.zh-CN.md)

**大模型在参数里进化。智能，也该在外部沉淀。**

训练靠 RSI（递归自指迭代）在参数层让模型进化；AI Knowledge Bank 做外部层：让上下文、工具、证据在真实使用中沉淀为**能力单元**——可调用、可组合、可检验、可淘汰。

<p>
  <a href="https://aiknowledgebank.pages.dev"><strong>Cloudflare Live</strong></a>
  | <a href="https://greatbeing.github.io/AI-Knowledge-Bank/">GitHub Pages</a>
  | <a href="./docs/VISION.md">愿景与路线</a>
  | <a href="./docs/POSITIONING.md">定位</a>
  | <a href="./docs/SEDIMENTATION.md">沉淀形态</a>
  | <a href="./docs/REVIEW-2026-12-17.md">评审与重构</a>
  | <a href="https://github.com/Greatbeing/compute-recycling">算力回收 ↗</a>
</p>

## 定位 / Positioning

**核心是智能复用：让智能资产在真实使用中沉淀、复用、进化。** 存放与检索只是载体。

- **是什么**：能力单元的只读目录 + 复用信号入口。资产在这里被发现、比较、检索；
  被真实使用后，复用事件回流，驱动晋升、降级、淘汰。
- **不是什么**：不是社区投票站，不是 Prompt 收藏夹，不执行资产，当前不写入数据。
- **与 [compute-recycling](https://github.com/Greatbeing/compute-recycling) 的分工**：
  它管资产来源（提取 / 独立验证 / 分级 / 回收率）；本仓库管复用（目录 / 检索 / 复用信号 / 进化度量）。
  完整说明见 [docs/POSITIONING.md](docs/POSITIONING.md)。

## 沉淀的原子：能力单元（五件套）

| 组件 | 内容 |
|---|---|
| 工件 artifact | 可执行的 skill / prompt / 工具 / 工作流 / 判断标准 |
| 契约 contract | 输入输出、前置条件、成本、权限、失败模式 |
| 证据 evidence | 测试、评测、真实使用结果（非自评） |
| 谱系 lineage | 来源、依赖、组合、被谁取代 |
| 生命状态 lifecycle | candidate → validated → deprecated → retired |

定义与现状对照见 [docs/SEDIMENTATION.md](docs/SEDIMENTATION.md)。

## 当前状态（诚实标注）

- **616 条能力单元**，单一数据源 `data/catalog.local.json`，按来源分两桶：
  **自有 35 条**（`self`，id 不以 `skill-` 开头：9 条作者自验（self-validated）
  + 22 条 compute-recycling 策划复核（verified，review-only）
  + 4 条通用原子未验证（unverified））与**外部 581 条**（`imported`，id 以 `skill-` 开头，均为官方 Agent Skills，未验证）；候选池 166 条不露出；已淘汰 4 条排除。
- API 为**只读**（无登录、无数据库）；三库与目录共用同一份 616 条快照。
- **信号已通电（2026-12-28）**：`REUSE_EVENTS` KV 已绑定，`POST/GET /api/reuse-events` 返回 200。
  **已有 2 条复用事件**——`tool-failure-review-template`（自有，2026-12-28，caller `athena`，用于复盘一次真实的 CI 503 失败）与 `skill-anthropic-pptx`（外部，2026-12-29，caller `athena`）。
- **选择机制规则引擎已落地（2026-12-28）**：`lib/selection.mjs`（纯函数规则）+ `scripts/selection.mjs` + `GET /api/selection`。
  当前事实：**2 条复用事件 → 0 条提案、0 条组合边、2 个未解析的 partner 标签**（`phase1-import`、`ci-raw-503` 是自由标签，不是目录里的 unit id）。没证据就不提案——引擎此刻一条都不提，也从不写回 `data/catalog.local.json`。规则与阈值见 [docs/SEDIMENTATION.md](docs/SEDIMENTATION.md)。
- **apply 回路已落地（2026-12-28）**：`lib/selection-apply.mjs`（纯函数、幂等、无 I/O）+ `scripts/selection-apply.mjs`（默认 dry-run；`--write` / `--json` / `--api` / `--events`）+ `data/selection-applied.json`（append-only 账本）。`scripts/build-catalog.mjs` 读取账本作为 `lifecycle.state` override 层，`GET /api/selection` 以 `applied` 字段回读。当前事实：**0 提案 → 0 applied**——选择机制尚未改变任何目录状态。
- **度量层已落地（2026-12-28）**：`lib/metrics.mjs`（纯函数）+ `scripts/metrics.mjs` + `GET /api/metrics`，从同一批复用事件算复用率、组合增益、资产半衰期；报告在顶层之外新增 `buckets: { self, imported }` 分桶（每桶与顶层同构）。
  当前事实（2 条事件，2027-01-01 线上 `/api/metrics` 实测）：全量复用率 **2/616 ≈ 0.32%**（`reuse.used_assets=2`、`coverage=0.0032`、事件 2 条、caller 1 个），分桶 **自有 1/35 ≈ 2.86%**（`coverage=0.0286`）、**外部 1/581 ≈ 0.17%**（`coverage=0.0017`）；组合增益 **`null`**（没有单用 vs 组合的对照数据，不编造）；半衰期为 **90 天证据衰减假设**（`0.5^(age_days/90)`），离线 CLI 以最新事件时刻计 `decayed_events=1.9913`，线上端点以 2027-01-01T00:44Z 请求时刻计 **≈1.9521**；实测存活时间 `measured_days` 为 **`null`**（事件不含状态变更记录）。公式与假设见 [docs/SEDIMENTATION.md](docs/SEDIMENTATION.md)。
- **契约分桶覆盖**——自有 35 条：requirements **35/35**、inputs / outputs **13/35**。9 条自有单元已声明 `inputs` + `outputs` + `requirements`（2026-12-28）；compute-recycling 的 26 条已补上 `requirements`，由上游 manifest 字段推导（`implementation.type=prompt`；4 条通用单元把 `preconditions` 追加到 `runtime` 末尾），`dependencies`/`environment_variables` 为空数组，因为上游未声明；4 条 `ce.general.*` 从上游 manifest 原样照抄 inputs / outputs，22 条写作原子上游未声明，保持 null。外部 581 条官方 Agent Skills：requirements **0/581**、inputs / outputs **0/581**（只带 SKILL.md 原文与来源）。全量口径：requirements **35/616**、inputs / outputs **13/616**。
- **未成立**：没有外部独立复跑；2 条事件不足以支撑任何度量结论（组合增益与实测半衰期仍为 `null`）。
- 详细差距见 [docs/REVIEW-2026-12-17.md](docs/REVIEW-2026-12-17.md)。

## 数据流

```
data/db.json（自有方法 9 条）  +  data/compute-recycling.json（可见层 26 条）
                 +  data/external-skills.json（外部官方 Agent Skills 581 条）
                 +  data/selection-applied.json（apply 账本 → lifecycle.state override；当前为空数组）
                 └─ scripts/build-catalog.mjs ─▶ data/catalog.local.json（616 条能力单元：自有 35 + 外部 581）
                       ├─ functions/api/[[path]].js（线上只读 API）
                       ├─ scripts/retrieval-eval.mjs（检索基准）
                       ├─ scripts/metrics.mjs（度量报告，含 self / imported 分桶）
                       └─ scripts/audit-units.mjs（五件套填充度审计，含 self / imported 分桶）
```

## 快速开始

```bash
npm install
npm run dev            # vite（生成三库页）
npm test               # vitest
npm run lint
npm run build && npm run check:dist
npm run catalog:build  # 重建 data/catalog.local.json
npm run catalog:check  # 校验目录是否最新
npm run bench:retrieval
npm run units:audit    # 五件套填充度
npm run selection:report  # 从线上复用事件出选择机制报告
npm run selection:apply   # 选择机制 apply dry-run（加 --write 才追加账本）
npm run metrics:report    # 从线上复用事件出度量报告
```

## API（只读）

| Endpoint | 作用 |
|---|---|
| `GET /api/health` | 健康状态、版本、目录计数 |
| `GET /api/vaults` | 三库（knowledge 3 / tools 29 / cases 3）与统计 |
| `GET /api/vaults/:id` | 单条节点 |
| `GET /api/search?q=&locale=&limit=` | 结构化跨库检索（词元加权） |
| `GET /api/catalog?q=&vault=&kind=&locale=&limit=&cursor=` | 分页能力目录（每条是能力单元） |
| `GET /api/catalog/:id` | 单条能力单元（五件套） |
| `POST/GET /api/reuse-events` | 复用事件（只追加；2026-12-28 起已通电） |
| `GET /api/selection` | 选择机制报告（晋升/降级/淘汰提案 + 组合关系 + `applied` 账本；规则在 `lib/selection.mjs`，apply 回路在 `lib/selection-apply.mjs`） |
| `GET /api/metrics` | 度量报告（复用率 / 组合增益 / 资产半衰期，含 `buckets: { self, imported }` 分桶；纯函数在 `lib/metrics.mjs`） |

记一条真实使用——只在真的用过之后，阅读、点赞不算：

```bash
node scripts/reuse-event.mjs --asset <unit-id> --result success|fail|abandoned --caller <who>
node scripts/reuse-event.mjs --summary      # 按能力汇总
```

从同一批事件读选择机制报告（提案 + 组合关系，只读）：

```bash
npm run selection:report                    # 人类可读
node scripts/selection.mjs --json           # 机器可读
node scripts/selection.mjs --events <file>  # 离线，不联网
```

把提案记入审计账本（默认 dry-run；不修改 `data/catalog.local.json`）：

```bash
npm run selection:apply                     # dry-run（不写文件）
node scripts/selection-apply.mjs --write    # 追加到 data/selection-applied.json
node scripts/selection-apply.mjs --json     # 机器可读
node scripts/selection-apply.mjs --events <file>  # 离线，不联网
```

`--write` 之后运行 `npm run catalog:build`，账本才会投影进 `data/catalog.local.json`。
当前事实：0 提案 → 0 applied；`data/selection-applied.json` 为 `[]`。

从同一批事件读度量报告（复用率 / 组合增益 / 半衰期，只读；没数据就如实为 `null`）：

```bash
npm run metrics:report                    # 人类可读
node scripts/metrics.mjs --json           # 机器可读
node scripts/metrics.mjs --events <file>  # 离线，不联网
```

部署：Cloudflare Pages（`wrangler pages deploy dist --project-name aiknowledgebank --branch main`）；
GitHub Pages 为静态镜像。

## 文档

- [docs/VISION.md](docs/VISION.md)：愿景与路线——两个沉积层、目标、分工、路线图
- [docs/SEDIMENTATION.md](docs/SEDIMENTATION.md)：AI 智能的沉淀形态（能力单元五件套）
- [docs/POSITIONING.md](docs/POSITIONING.md)：定位、分工与数据流
- [docs/REVIEW-2026-12-17.md](docs/REVIEW-2026-12-17.md)：全面评审与系统重构
- [docs/ASSET-STANDARD.md](docs/ASSET-STANDARD.md)：capability-manifest 1.1（外部资产原始标准）
- [docs/RETRIEVAL_BENCHMARK.md](docs/RETRIEVAL_BENCHMARK.md)：检索基准
- [docs/CAPABILITY-IMPORTER.md](docs/CAPABILITY-IMPORTER.md)：Phase 1 只读导入器
- [docs/ENTRY_TEMPLATE.md](docs/ENTRY_TEMPLATE.md)：条目撰写模具
- [docs/README.md](docs/README.md)：文档索引（含归档）

## License

MIT
