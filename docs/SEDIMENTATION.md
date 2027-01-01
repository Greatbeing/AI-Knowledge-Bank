# AI 智能的沉淀形态（Sedimentation）

> 结论先行：**人类把智慧沉淀成可教的东西，AI 把智能沉淀成可调用、可组合、可检验、可淘汰的东西。**
>
> 这份文档定义本仓库的原子——「能力单元（Capability Unit）」。目录、API、页面、评审都以它为准；
> 不在这个形态里的东西，不是本仓库的资产。

## 1. 为什么不是“知识条目”

AI 的智能分两个沉积层：

| 层 | 载体 | 由谁沉淀 | 本仓库能否改动 |
|---|---|---|---|
| 参数层 | 模型权重 | 训练 | 不能 |
| 外部层 | 上下文、工具、证据 | 使用 | **能，本仓库只管这里** |

公共事实已经被压进模型参数里——一个只存“文章与事实”的知识库，边际价值趋近零。
值得沉淀的是模型没有的：**私有经验、环境约束、真实结果、判断标准**。

所以稀缺度排序是：

> **证据 > 判断标准 > 程序 > 事实**

## 2. 原子：能力单元（五件套）

一个可沉淀的 AI 能力 = 五个组件，缺一不可：

| 组件 | 英文 | 内容 | 缺了它意味着什么 |
|---|---|---|---|
| 工件 | `artifact` | 可执行的 skill / prompt / 工具 / 工作流 / 判断标准 | 没有可复用的内容本体 |
| 契约 | `contract` | 输入、输出、前置条件、成本、权限、失败模式 | 不知道何时能用、何时会坏 |
| 证据 | `evidence` | 测试、评测、真实使用结果（**非自评**） | 无法判断是否可信 |
| 谱系 | `lineage` | 来源、依赖、组合、被谁取代 | 无法追溯与组合 |
| 生命状态 | `lifecycle` | `candidate → validated → deprecated → retired` | 无法选择与淘汰 |

对应的 JSON 形状（`data/catalog.local.json` 的每条 record，字段完整定义见
`lib/capability-unit.mjs`）：

```jsonc
{
  "unit_version": "1.0",
  "id": "we.acheng.a10",
  "kind": "primitive",
  "vault": "tools",
  "name": "冷收",
  "summary": "…",
  "description": "…",
  "tags": ["…"],
  "language": "zh",
  "artifact": { "form": "procedure", "content_hash": "…", "execution": { "steps": ["…"] } },
  "contract": { "inputs": [], "outputs": [], "requirements": null },
  "evidence": { "verification": { "status": "verified", "method": "curated review (compute-recycling)" }, "quality": { "…": "…" } },
  "lineage": { "source": { "repo": "Greatbeing/compute-recycling", "path": "…" }, "source_refs": [], "relationships": [] },
  "lifecycle": { "state": "verified", "version": "0.1.0", "created_at": null }
}
```

规则：**缺什么就如实为空（`null` / `[]`），不生成填充值。**

## 3. 传播、复用、演化

- **传播像软件包，不像图书馆。** 版本化、依赖解析、锁文件，被 agent 直接加载而不是
  “被人读到”。人类靠学校与同行评审建立信任，AI 需要的是评测集、来源谱系、
  供应链安全（pin 版本、权限）和弃用机制。
- **复用是“被调用、被组合”，不是“被阅读”。** 每次真实调用留一条复用事件：
  任务、资产版本、结果、成本、耗时、调用方。这是全系统最贵的原子。
- **演化是选择。** 晋升、降级、淘汰、再组合。关键是**“会死”**：没有淘汰，库只是堆积。
  遗传 = 版本与谱系；变异 = 改写、适配、组合；选择 = 真实任务结果，不是点赞。

## 4. 复杂性系统与自动涌现：成立的条件

涌现是真实现象，但不能被直接设计；它是三个条件同时成立的**结果**：

1. 足够多、足够异质的单元；
2. 一个真实的适应度信号（真实任务的成功/失败，不是投票，不是自报）；
3. 可复制、可淘汰的机制。

真正可能涌现的是具体的：组合工作流（A+B 完成 C）、能力生态（变体在真实结果中竞争）、
需求缺口（失败任务暴露的新能力需求）、失效知识（哪类任务在什么条件下会失败）。

**警惕用复杂性科学的词汇给自己讲故事，把“会进化的系统”当作已经拥有的能力。**

## 5. 对本仓库的约束（设计规则）

1. 任何进入目录的对象都必须投影为能力单元；缺字段如实为空。
2. 验证状态只能由证据产生：`self-validated` 仅作者自验，不能冒充外部验证；
   `verified` 指 compute-recycling 的策划复核（review-only），也不是独立复跑。
3. 复用 = 被真实调用/组合，不是阅读/点赞；复用事件只追加。
4. 演化 = 基于真实结果的晋升/降级/淘汰。
5. 度量：**复用率、组合增益、资产半衰期**，与 compute-recycling 的**回收率**成对。
6. 目录的单一数据源是 `data/catalog.local.json`；它由 `data/db.json`、`data/compute-recycling.json`
   与 apply 账本 `data/selection-applied.json`（`lifecycle.state` override 层）确定性生成（`npm run catalog:build`）。

## 6. 现状对照（2027-01-01，`npm run units:audit` 实测，分桶）

616 条能力单元 = 自有 **35 条**（`self`，id 不以 `skill-` 开头：9 条作者自验（`self-validated`）+ 22 条 compute-recycling 策划复核（`verified`）
+ 4 条通用原子未验证（`unverified`））+ 外部 **581 条**（`imported`，id 以 `skill-` 开头，官方 Agent Skills，均为 `unverified` / `discovered`）。候选池 166 条不进入目录；已淘汰 4 条排除。
`npm run units:audit` 的 JSON 顶层保留全量 summary，并输出 `buckets: { self, imported }`（每桶与顶层同构）。

| 五件套 | 自有 35 条 | 外部 581 条 | 全量 616 条 | 判断 |
|---|---|---|---|---|
| 工件 artifact | 26/35 有 `content_hash` 与执行步骤；9 条自有方法为文本体 | 581/581 有 `content_hash`；0/581 有执行步骤 | 607/616 有 `content_hash`；26/616 有执行步骤 | 基本成立 |
| 契约 contract | **inputs 13/35，outputs 13/35；requirements 35/35**（9 条自有单元自行声明，2026-12-28；26 条 compute-recycling 单元 requirements 由上游 manifest 的 implementation.type / preconditions 推导；4 条 ce.general.* 的 inputs / outputs 照抄上游） | inputs 0/581，outputs 0/581，requirements 0/581（只带 SKILL.md 原文与来源） | inputs 13/616，outputs 13/616，requirements 35/616 | 自有 requirements 齐了，自有 inputs / outputs 13/35（22 条写作原子上游未声明）；外部契约全空 |
| 证据 evidence | reviewed 22/35；quality 26/35 | reviewed 0/581；quality 0/581 | reviewed 22/616；quality 26/616 | 只有“策划复核/自验”档；无外部独立复跑 |
| 谱系 lineage | source 26/35；source_refs 6/35；relationships 0/35 | source 581/581；source_refs 0/581；relationships 0/581 | source 607/616；source_refs 6/616；relationships 0/616 | 有来源、无关系 |
| 生命状态 lifecycle | 版本 26/35；日期 9/35；状态 validated 9 / verified 22 / discovered 4 | 版本 0/581；日期 0/581；状态 discovered 581 | 版本 26/616；日期 9/616；状态 validated 9 / verified 22 / discovered 585 | 骨架成立 |

结论：**这是“能力单元的形状”，还不是“会进化的系统”。** 下一步按顺序：
补契约 → 复用事件通电（KV，2026-12-28 已绑）→ 真实复用数据 → 复用率/组合增益/半衰期
（2026-12-28：度量层已落地，见第 8 节；真实事件仍只有 2 条）。

## 7. 选择机制：规则与阈值（2026-12-28 落地）

把「用结果选择」从口号变成可执行、可复现、可被证伪的规则引擎：
**每一条晋升 / 降级 / 淘汰都带着它的证据事件；没证据就不提案。**
实现：`lib/selection.mjs`（纯函数，零依赖，无 I/O）、`scripts/selection.mjs`（CLI）、
`GET /api/selection`（只读端点，读 `REUSE_EVENTS` KV + 目录快照）；
阈值是导出常量 `SELECTION_THRESHOLDS`，可被 `opts` 覆盖；测试在 `tests/selection.test.js`。
apply 回路：`lib/selection-apply.mjs`（纯函数，零依赖，无 I/O）、`scripts/selection-apply.mjs`（CLI，默认 dry-run）、
`data/selection-applied.json`（append-only 账本）；`scripts/build-catalog.mjs` 读账本覆盖 `lifecycle.state`，
`GET /api/selection` 回读 `applied`。详见 7.1。

状态机（按 `data/catalog.local.json` 里**实际存在**的 `lifecycle.state` 映射：validated 9 / verified 22 / discovered 585）：

| 动作 | 起始状态 | 目标状态 |
|---|---|---|
| 晋升 promote | `discovered`、`verified` | `validated` |
| 降级 demote | `validated`、`verified` | `deprecated` |
| 淘汰 retire（终态） | `deprecated` | `retired` |

其它状态（未知 / `candidate` / `retired`）不提案。判定顺序：`retired` 跳过 → retire → demote → promote；
一条资产一次最多一个提案。

阈值（按 `asset_id` 聚合同一资产的全部事件，按 `at` 升序）：

| 动作 | 条件 |
|---|---|
| promote | `success >= 3` 且 `distinct callers >= 2` 且 成功率 `>= 0.75` |
| demote | `total >= 3` 且 成功率 `< 0.5`（非 success = `fail` 或 `abandoned`） |
| retire | 当前 `deprecated` 且 **末尾连续非 success >= 3** |

边界：0 条事件 → 不提案；事件的 `asset_id` 不在目录里 → 进 `unknown_assets`，不提案；
`callers` 只数非空 caller。

组合关系 `deriveCombinations(events, unitIds)`：`asset_id` 与每个 partner 配对，
**两端都在目录里且不相等**才算一条边 `{ a, b, co_use, success, fail, abandoned, last_at }`（`a < b` 字典序规范化，
按 `co_use` 降序再按 a、b 升序）；partner 不在目录里 → 进 `unresolved_partners`（去重、排序），不算边。
**只出建议，不写回 `data/catalog.local.json`**（不编造：现在也没有目录内共用的真实事件）。

当前事实（2027-01-01，线上 `GET /api/selection` 实测）：

- 复用事件 **2 条**（`tool-failure-review-template`，自有，caller `athena`；`skill-anthropic-pptx`，外部，caller `athena`）
- 提案 **0 条** —— 两条事件够不上任何阈值
- 组合边 **0 条**（relationships 仍 0/616）
- `unresolved_partners` **2 个**：`ci-raw-503`、`phase1-import` —— 它们是自由标签，不是目录里的 unit id
- `unknown_assets` **0 个**

**这不是「已经在进化」**：规则引擎落地 ≠ 有适应度数据。只有当真实复用事件积累到阈值，
提案才会出现；apply 回路已就位（默认 dry-run、幂等、可审计），当前 0 提案 → 0 applied。

### 7.1 apply 回路：账本、幂等、override（2026-12-28 落地）

`lib/selection-apply.mjs` 的 `applySelection(units, events, appliedLog, opts)` 是纯函数：内部调用
`evaluateSelection` 得提案，把每条提案变成一条 applied 记录
`{ at, asset_id, from, to, action, reason, evidence }`（`evidence` 原样带过来），返回
`{ applied, skipped, log }`。

- **幂等**：签名 = `asset_id + to + evidence`（键序稳定的 canonical JSON）；账本里已有同签名记录 →
  进 `skipped`，不重复记。账本 append-only。
- **dry-run**：`opts.dryRun === true` 只算 `applied` / `skipped`，不把新记录并入 `log`；
  CLI 默认 dry-run，`--write` 才写 `data/selection-applied.json`。
- **状态 override**：`scripts/build-catalog.mjs` 读 `data/selection-applied.json`（缺省/空数组均可），
  asset_id 命中的 unit 把 `lifecycle.state` 覆盖为账本中最后一条记录的 `to`；`data/db.json`、
  `data/compute-recycling.json` 不动。`GET /api/selection` 把账本作为 `applied`（+ `applied_count`）回读。
- **空数据**：0 条事件 → 0 提案 → 0 applied。

当前事实（2027-01-01）：2 条复用事件 → 0 提案 → **0 applied**，`data/selection-applied.json` 为 `[]`；
没有目录状态因选择机制而改变。

## 8. 度量：公式与当前事实（2026-12-28 落地）

实现：`lib/metrics.mjs`（纯函数，零依赖，无 I/O）、`scripts/metrics.mjs`（CLI：`--json` / `--api` / `--events`）、
`GET /api/metrics`（只读端点，读 `REUSE_EVENTS` KV + 目录快照）；假设常量导出为
`HALF_LIFE_DAYS = 90` 与 `METRICS_ASSUMPTIONS`，可用 `opts` 覆盖；测试在 `tests/metrics.test.js`。
**只读，不写回 `data/catalog.local.json`；没有数据就如实为 0 / `null`，不编造。**

三项度量：

| 度量 | 公式 | 空数据时 |
|---|---|---|
| 复用率 `reuse` | 至少有一条 `success` 事件的目录单元数 / 总单元数 = `used_assets` / `units_total`；另给 `events_per_unit`、事件总数、`success`/`fail`/`abandoned`、`success_rate`、`callers`、`by_asset`（按 `asset_id` 汇总全部事件） | `0` / `success_rate: null` / `by_asset: []` |
| 组合增益 `combination_gain` | 组合使用（事件带**目录内**且非自身的 partner）成功率 − 单用（其余事件）成功率；`pairs` 由 `deriveCombinations` 给出 | `null`（任一侧没有事件就无法比较） |
| 半衰期 `half_life` | 证据衰减权重 `w = 0.5^(age_days / 90)`，`age_days = (as_of − at) / 1 天`；逐资产给 `weight`、`decayed_events`、`decayed_success`。90 天是**假设**，不是实测值 | `null`（没有带可解析时间的事件） |
| 分桶 `buckets` | `{ self, imported }`，按 `lib/capability-unit.mjs` 的 `unitBucket(id)` 判定：`self` = id 不以 `skill-` 开头，`imported` = id 以 `skill-` 开头；单元与事件按同一规则分桶，每桶与顶层同构（`events_count` / `units_total` / `reuse` / `combination_gain` / `half_life` 等），顶层口径保持不变 | 空桶如实为 0 / `null` |

半衰期假设与边界：

- `HALF_LIFE_DAYS = 90`：一条复用证据 90 天后权重减半；这是可解释的**假设**，不是从数据拟合出来的。
- `as_of` 默认取最新事件时间（离线 CLI 因此是确定性的）；`GET /api/metrics` 传入请求时刻，
  `evaluateMetrics(units, events, { now })` 可显式指定。
- `measured_days`（资产从晋升到降级/淘汰的实测存活时间）需要状态变更记录；复用事件里没有，
  因此**恒为 `null`**——不把“证据衰减假设”冒充“实测半衰期”。

当前事实（2027-01-01，616 条能力单元 = 自有 35 + 外部 581，线上 2 条复用事件：
`tool-failure-review-template` / success / caller `athena` / partners `phase1-import`、`ci-raw-503`（自有）；
`skill-anthropic-pptx` / success / caller `athena` / partners `[]`（外部））：

- 复用率（全量）：`used_assets = 2`，`coverage = 2/616 ≈ 0.0032`，`events_per_unit ≈ 0.0032`，事件 2 条，caller 1 个，成功率 1。
- 分桶：`self`（35 条）事件 1 条，`used_assets = 1`，`coverage = 1/35 ≈ 0.0286`，`events_per_unit ≈ 0.0286`；
  `imported`（581 条）事件 1 条，`used_assets = 1`，`coverage = 1/581 ≈ 0.0017`，`events_per_unit ≈ 0.0017`。
- 组合增益：`null`——两个 partner 标签都不在目录里（`combined_events = 0`），单用侧 2 条事件，
  任一侧无对照，算不出差；两桶的组合增益也都为 `null`。
- 半衰期：`assumption_days = 90`，`measured_days = null`；离线 CLI 默认 `as_of = 最新事件时间`（2026-12-29T10:44:44.195Z）→
  `decayed_events = 1.9913`；线上 `GET /api/metrics` 以请求时刻为 `as_of`（2027-01-01T00:44Z 实测）→
  `decayed_events ≈ 1.9521`（`self` `0.9718`、`imported` `0.9803`）。
- `unknown_assets = []`。

**2 条事件不是「已经有度量结论」**：复用率只是“616 条里有 2 条被成功用过一次”（自有 1/35、外部 1/581），
组合增益和实测半衰期都还是 `null`。要等真实事件积累后才谈得上比较与对账。

## 9. 相关

- [POSITIONING.md](POSITIONING.md)：现在是什么、不是什么、与 compute-recycling 的分工
- [ASSET-STANDARD.md](ASSET-STANDARD.md)：capability-manifest 1.1（外部资产的原始标准）
- [REVIEW-2026-12-17.md](REVIEW-2026-12-17.md)：本次全面评审与重构记录
- [ADR-0003-CAPABILITY-COMPRESSION.md](ADR-0003-CAPABILITY-COMPRESSION.md)：压缩表示与复用驱动的决策
