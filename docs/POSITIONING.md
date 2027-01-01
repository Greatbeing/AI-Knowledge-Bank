# Positioning / 定位

> AI-Knowledge-Bank 的核心是**智能复用**：让智能资产基于复杂性
> 系统自动进化。存放与检索只是载体，进化才是目的。
>
> The core of AI-Knowledge-Bank is **intelligence reuse**: letting
> intelligence assets evolve automatically as a complex system.
> Storage and retrieval are only the carrier; evolution is the point.
>
> 沉淀的原子——能力单元（工件 / 契约 / 证据 / 谱系 / 生命状态）——见
> [SEDIMENTATION.md](SEDIMENTATION.md)。本仓库的目录、API、页面都以它为标准。

## 是什么 / What it is

一个智能资产的复用与进化系统。资产（知识、工具、案例、技能、
工作流）在这里被发现、被组合、被真实使用；使用产生的信号
（成功/失败、组合伙伴、成本）回流，驱动资产晋升、降级、淘汰
与再组合。规则保持简单，靠规模与连接产生涌现——这是复杂性
系统的进化方式，不是人工编目。

An intelligence-reuse and evolution system. Assets (knowledge,
tools, cases, skills, workflows) are discovered, composed, and
actually used here; the signals from real use (success/failure,
composition partners, cost) flow back and drive promotion,
demotion, retirement, and recombination. Simple rules, scale and
connection, emergence — evolution as a complex system, not manual
cataloguing.

## 不是什么 / What it is not

- 不是静态知识库/课程站：条目数量不是目标，复用与进化才是。
- 不是 Prompt 仓库或链接收藏夹：没有验证状态与使用信号的
  条目只是候选，不是资产。
- 不是社区投票站：进化信号来自真实复用（被调用、被组合、
  结果如何），不来自点赞与讨论热度。
- 不是资产的来源地：资产从哪里来、是否可信，由算力回收
  （compute-recycling）负责，见下。

## 与算力回收的分工 / Division of labor with Compute Recycling

两个仓库是同一系统的两半，仓库保持独立，数据层打通：

| | compute-recycling（算力回收） | AI-Knowledge-Bank（智能复用） |
|---|---|---|
| 职责 | 资产来源：提取 / 独立验证 / 分级 / 回收率度量 | 资产复用：目录 / 检索 / 组合 / 复用信号 / 进化度量 |
| 回答的问题 | 历史算力沉淀里什么值得留下？凭什么可信？回收了多少？ | 资产被谁用了？和什么组合？效果如何？该晋升还是淘汰？ |
| 核心度量 | 回收率（含负迁移率） | 复用率、组合增益、资产半衰期 |

数据流：

```
历史项目 ──提取──▶ 候选资产 ──独立验证/分级──▶ 注册表
                                                    │ 导入（分层）
                                                    ▼
                              目录（可见层/候选池）──检索/组合──▶ 真实使用
                                                    ▲                    │
                                                    └── 复用事件信号 ◀───┘
                                                         （晋升/降级/淘汰，
                                                          回流回收率度量）
```

- 资产标准已收敛为一套（capability-manifest schema 1.1，
  IAS 的审查/质量/经济/血缘字段并入），见
  [ASSET-STANDARD.md](ASSET-STANDARD.md)。
- 导入是分层的：已验证资产进可见层，未验证的只进候选池
  默认不露出，已淘汰的不导入。全量上架未验证条目是囤积，
  不是回收，也会污染复用信号。
- 复用事件（asset_id、组合伙伴、结果、成本、调用方）只追加
  记录，回流 compute-recycling 的 measure 引擎——回收率的
  分子第一次有了真实来源。

## 进化机制如何工作 / How evolution works

1. **复用信号**：资产每次被真实使用，记录一条复用事件。
   没有使用信号，就没有进化——这是系统的生死项。
2. **组合**：资产通过 relationships（composes / derived_from
   等）记录组合与谱系；组合效果由复用事件的结果度量，
   不是由声明度量。
3. **反馈**：信号回流到资产状态。被反复成功复用的资产
   晋升；长期无人使用或频繁失败的降级、淘汰；候选池资产
   靠复用信号加补全字段晋升到可见层。
4. **涌现**：规则只做上面三件事。资产规模与组合连接上去
   之后，新的能力组合从使用中长出来，不靠中央规划。

复用决策遵循 ADR-0002 的六路框架（reuse / compose / adapt /
defer / build_gap / reject）：先复用，后新建；发现 ≠ 信任 ≠
执行授权。

## 度量 / Metrics

- **复用率**：至少有一条 success 复用事件的目录单元数 / 总单元数。
- **组合增益**：组合使用（带目录内 partner）相对单用的成功率差；任一侧无数据返回 `null`。
- **资产半衰期**：按假设的证据半衰期（90 天，`0.5^(age_days/90)`）对复用证据做时间衰减；
  实测存活时间（晋升 → 降级/淘汰）需要状态变更记录，目前 `measured_days` 为 `null`。
- 与 compute-recycling 的**回收率**成对：回收率管入口
  （多少历史算力被留下），复用度量管出口（留下的资产
  是否真的在进化）。只报一边都是营销。
- **已落地（2026-12-28）**：`lib/metrics.mjs`（纯函数）+ `scripts/metrics.mjs`（CLI：`--json` / `--api` / `--events`）
  + `GET /api/metrics`（只读端点）；公式与假设见 [SEDIMENTATION 第 8 节](SEDIMENTATION.md)。
  **当前实测（616 条能力单元 = 自有 35 + 外部 581，2 条复用事件，2027-01-01 线上 `/api/metrics`）：
  全量复用率 `used_assets=2` / `coverage=0.0032`（2/616），分桶 `self` 1/35 ≈ 0.0286、`imported` 1/581 ≈ 0.0017；
  组合增益 `null`（没有单用 vs 组合对照），半衰期 `measured_days=null`、`decayed_events≈1.9521`（以请求时刻计）。**

## 当前阶段与下一步 / Current stage and next steps

诚实标注（2026-12-28 更新，重构后）：

已成立：
- 资产标准收敛（schema 1.1）与分层导入：**616 条能力单元** = 自有 **35 条**（9 条作者自验 + 22 条策划复核
  verified + 4 条未验证）+ 外部导入 **581 条**官方 Agent Skills（`skill-*`，未验证；
  B 候选池 166 默认不露出；C 已淘汰 4 不导入），且已进入 API
  与检索（`/api/vaults`、`/api/search`、`/api/catalog`、`/api/catalog/:id` 同一数据源）。
- 能力单元五件套结构（工件/契约/证据/谱系/生命状态）已落进 `data/catalog.local.json`；
  缺字段如实为空，不伪造（见 SEDIMENTATION 第 6 节填充度）。
- 复用事件端点已实现（`POST/GET /api/reuse-events`，只追加、带校验）；
  **2026-12-28 起 `REUSE_EVENTS` KV 已绑定并部署，端点返回 200**，写入客户端 `scripts/reuse-event.mjs`。
- 只读快照的真相标注：`notice.level=snapshot` 带计数；验证状态三档（作者自验 / 已验证 / 未验证）。
- Cloudflare Pages 部署 workflow 已配置（手动部署可用）。
- 契约分桶覆盖（2026-12-28）：自有 35 条 requirements **35/35**（9 条自有单元自行声明 inputs / outputs / requirements；26 条 compute-recycling 单元的 requirements 由上游 manifest 字段推导，`implementation.type=prompt`，4 条通用单元把 `preconditions` 追加到 runtime 末尾；dependencies / environment_variables 为空数组，上游未声明）；外部 581 条官方 skills requirements **0/581**；全量 **35/616**。
- 选择机制规则引擎与 apply 回路已落地（2026-12-28）：`lib/selection.mjs`（纯函数：状态机 + 阈值 + 组合关系）+
  `scripts/selection.mjs`（CLI，`--json` / `--api` / `--events`）+ `lib/selection-apply.mjs`（纯函数、幂等、可 dry-run）+
  `scripts/selection-apply.mjs`（默认 dry-run，`--write` 追加 `data/selection-applied.json`）+
  `scripts/build-catalog.mjs` 读取账本作为 `lifecycle.state` override 层 + 只读端点 `GET /api/selection`（回读 `applied`）；
  规则与阈值见 [SEDIMENTATION 第 7 节](SEDIMENTATION.md)。**当前实测：2 条复用事件 → 0 条提案 → 0 applied、
  0 条组合边、2 个未解析 partner 标签（`ci-raw-503`、`phase1-import`）**——没证据就不提案，账本为 `[]`。

未成立（不要当作已有能力引用）：
- 契约仍缺：inputs / outputs 自有 13/35（4 条 `ce.general.*` 从上游 manifest 原样照抄；22 条写作原子上游未声明，保持 null）、外部 0/581，全量 13/616。
- **真实复用事件 2 条**（2026-12-28：`tool-failure-review-template`，自有，caller `athena`，用于复盘一次真实的 CI 503 失败；2026-12-29：`skill-anthropic-pptx`，外部，caller `athena`）；
  存储已通电（`REUSE_EVENTS` KV 已绑定，2026-12-28，端点返回 200）。**2 条事件不是「已经在进化」**：
  规则引擎一条提案都没提，apply 账本 0 条（0 applied），因为还够不上任何阈值。
- 自动部署待仓库 Secret `CLOUDFLARE_API_TOKEN` 配置，配置前主站不随推送更新
  （需手动 `wrangler pages deploy --branch main`）。
- 组合关系只有规则与建议（`deriveCombinations`）：现在 0 条目录内共用的真实事件 → 0 条边
  （`relationships` 0/616）；组合增益度量已实现，但因没有对照数据返回 `null`。
- 进化度量（复用率/组合增益/半衰期）已实现（`lib/metrics.mjs` + `scripts/metrics.mjs` + `GET /api/metrics`，含 `buckets: { self, imported }`）；
  2 条事件下全量复用率 2/616≈0.32%（自有 1/35≈2.86%、外部 1/581≈0.17%），组合增益 `null`，实测半衰期 `null`——还不足以支撑任何结论。
- 资产规模 616 条（自有 35 + 外部 581，外部 581 条尚无契约与复用信号）仍远未到涌现门槛；当前是进化机制的骨架，不是会进化的系统。

下一步顺序：KV 已通电（12-28）→ 补契约 → 真实复用事件积累（第一批：自己的 agent 工作流）→
measure 侧读事件算回收率与复用度量（度量层已落地，等事件积累）→ 候选池靠信号晋升扩规模。
选择机制的规则引擎与 apply 回路已在这条链上就位（默认 dry-run、幂等、可审计）；
等事件够阈值才会有第一条提案，当前 0 提案 → 0 applied。
详细评审见 [REVIEW-2026-12-17.md](REVIEW-2026-12-17.md)。

## 技能回收首测结果（2026-12-18，负结果）/ First skill-recycling test

预注册首测：3 技能 × 界内/界外 × 5 臂（A 裸模型、A-eq 等算力、
B1 裸转储、B2 渐进披露、C 契约加工资产）= 30 次运行，盲评，
判据运行前冻结。

**契约加工（C）没有赢过渐进披露（B2）**：界内质量
C 0.917 < B2 1.000，审查负担 C 2.33 > B2 1.67。预注册
证伪线①触发——提取加工目前是装修，停加工线，技能以
B2 渐进披露形态分发。

成立的部分：技能增量在等算力下真实（C 0.917 vs A-eq 0.667；
B1/B2 界内 1.000 vs A 0.750）；转储惩罚成立（唯一负迁移
事件来自 B1 界外，1/3）。免审复用本样本未成立：C 质量
避免成本为正、人时避免成本为负，计价转向验证/渐进披露。
契约齐备度本样本不预测负迁移。

诚实局限：每格 n=1 探索性首测，无置信区间；token 以字符
估算、审查负担以 1–5 评分代替真人计时；文本场景题有
天花板效应。不宣称回收率百分比。负结果保留在案，与
compute-recycling 的 RECYCLING-RATE.md 同步。

## 相关仓库 / Related

- 算力回收 Compute Recycling：
  https://github.com/Greatbeing/compute-recycling
- 资产标准：[ASSET-STANDARD.md](ASSET-STANDARD.md)
- 复用决策：[ADR-0002-REUSE-BEFORE-BUILD.md](ADR-0002-REUSE-BEFORE-BUILD.md)
