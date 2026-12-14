# 100× 能力评估：先把“100×”拆开，再决定优化什么

> 评估日期：2026-12-14
> 基线：`9248324`（当前 `arena/b945f2d3-ai-knowledge-bank` 分支，main）
> 范围：本文先给出第一性原理评估与分阶段建议（0–9 节），再记录已经落地并验证的部分（10 节）。临时测量脚本位于 `/tmp`；仓库内新增的生产文档就是本文档。

## 0. 结论摘要

这套系统当前不是一个计算密集型系统，而是一个**只读知识目录 + 词法检索 + 静态站点**。它的能力上限首先由“有哪些可信条目、条目质量如何、检索排序是否可靠”决定，而不是由 CPU、函数冷启动或网络决定。

实测得到四个关键数字：

1. **线上实际服务 9 条节点**（知识 3 / 工具 3 / 案例 3）；仓库已经能从固定快照生成 **231 条能力记录**。记录数差距是 **25.7×**。
2. 但这 231 条并不等于 231 条“同等可信的能力”：其中 **186 条是 `draft` 状态的 primitive**，**36 条 maturity 未知**（17 个 engine + 1 个 workflow + 18 条未知种子），只有 **9 条**带 `validated` maturity；全部 231 条在导入器输出中都是 `verification.status = unverified`。按用户可见的高层能力粗略计，17 个 engine 加上现有节点最多带来 **3.9–4.9×**，而不是 100×。
3. 检索质量在 25 条人工基准上为 **Recall@5 0.9600、MRR 0.7993、nDCG@5 0.8386、P@1 0.7200**。这些指标都有硬上限：MRR 最高 1.0，P@1 最高 1.0，因此质量改进的理论空间分别只有约 **1.25×** 和 **1.39×**。用“100× 更准”在数学上不成立。
4. 延迟远不是瓶颈：9 条节点的检索 p50 约 **0.05ms**；231 条在本次改造前约 **8.3ms**，缓存词元集合后实测约 **0.31–0.48ms**（p95 0.43–0.69ms）。把数据扩大 100× 到 900 条，仍约 **17–27ms**。只有继续放大到数万甚至 10 万条时，线性扫描才会成为问题（100k 条约 **2.2s**）。

因此，当前最真实的“能力缺口”不是速度，而是：

- 已生成但没有真正服务的目录；
- 大量不可直接展示的 draft primitive 与不可信的成熟度标签；
- 英文 locale 的空查询返回 0 条，与 `/api/vaults?locale=en` 返回的 9 条自相矛盾；
- 本地 dev-server 的响应只有顶层 `knowledge/tools/cases`，前端只读 `results`，本地模式下的跨库调度会回退；
- 首页“方法预览”把 91/86/83 标为“可信度”，与 API 返回 `confidence: null` 的诚实性原则冲突。
- 缺少生产遥测，无法知道真实 p95、搜索成功率和失败率。

本文建议的顺序是：**先修正确性并建立测量，再按“用户可见高层能力”和“机器可读 primitive”两层暴露目录，然后做检索索引与基准扩展；不要把 231 条记录直接倒进三个库页，也不要为了追 100× 而引入向量库或重写核心。**

## 1. 评估边界与方法

### 1.1 这次测的是什么

- 代码基线是当前分支的 `9248324`，工作区干净；没有修改 `functions/`、`assets/`、`index.html` 或数据文件。
- “线上 9 条”指 `functions/api/[[path]].js` 内由 `data/db.json` 生成的 `FALLBACK_NODES`。
- “231 条”指对 `config/capability-sources.phase1.json` 中固定 commit 的三仓库快照执行 `scripts/phase1-import.mjs` 的结果；本次在沙箱中通过 GitHub API 读取固定快照（raw.githubusercontent.com 在当前环境不可用），得到的数量与仓库文档中的 231、17、182、4、27 一致。
- 检索基准使用仓库已有的 `data/retrieval-benchmark.phase1.json`（25 条任务、k=5）和 `data/retrieval-benchmark.akb.json`（12 条任务、k=3）。

### 1.2 这次没测什么

仓库没有请求级生产遥测，也没有 RUM/APM 数据；本文中的延迟是本地进程内微基准，不等同于用户感知的端到端延迟。真实用户延迟还包含 DNS、TLS、CDN、浏览器解析和首次加载，当前没有数据可以可靠估算。

同样，本文没有执行仓库代码，也没有调用任何写入 API；所有结论只来自只读文件、离线导入和本地函数调用。

## 2. 系统实际是什么

当前可用的产品面是一个静态 Vite 站点：首页、四个库页、详情面板和跨库搜索。API 是 Cloudflare Pages Functions，只读：

- `GET /api/health`
- `GET /api/vaults`
- `GET /api/vaults/:id`
- `GET /api/search?q=&locale=&limit=`

线上 API 没有数据库、认证、写入路径，也没有执行任何仓库代码。`data/db.json` 是本地数据层；线上只使用从它生成的 `FALLBACK_NODES`。Phase 1 的 231 条目录目前只在 CI 中生成和校验，**没有接入线上 API 或前端**。

这很重要：现阶段的“能力”不是一个已经跑起来的编排平台，而是一个策划好的只读目录。`docs/PROJECT_DEVELOPMENT_BLUEPRINT.md` 中的任务规划、执行、验证、社区演化等能力仍属于后续阶段；把它们算入“当前 100×”会混淆产品愿景和已实现系统。

## 3. 实测基线

### 3.1 数据量与信任层级

| 层次 | 数量 | 状态 |
|---|---:|---|
| 线上 API 的 fallback 节点 | 9 | `validation_status: self-validated`，作者自验 |
| Phase 1 目录总记录 | 231 | 全部 `verification.status: unverified` |
| 其中 knowledge | 9 | 9 条 `validated` maturity |
| 其中 case | 9 | 9 条 `validated` maturity |
| 其中 tool/engine/primitive | 213 | 9 条旧 tool + 17 engine + 1 workflow + 186 primitive |
| primitive | 186 | 全部 `maturity: draft` |
| engine | 17 | `maturity: unknown` |
| workflow | 1 | `maturity: unknown` |

这里要区分两个容易混淆的字段：`maturity` 是来源/生命周期标签，`verification.status` 是平台验证结论。导入器把所有记录的 `verification.status` 都设为 `unverified`；因此“231 条”不能被读成“231 条已验证能力”。即使是 27 条旧 AKB 节点，其 `self-validated` 状态也没有完整映射成 catalog 的验证结论。

按不同口径：

- **全部记录 / 9** = 25.7×；
- **knowledge + case + engine** = 35 条，约 3.9×；
- **knowledge + case + tool + engine** = 44 条，约 4.9×；
- **maturity = validated** = 9 条，约 1×。

也就是说，如果“能力”指可展示、可理解的高层能力，真实倍数在 4× 左右；如果“能力”指底层可组合零件，则是 25.7×，但其中绝大多数尚未验证，不能直接当成用户价值。

### 3.2 检索质量

在 231 条真实导入记录上，使用仓库现有的 `scripts/evaluate-catalog-retrieval.mjs`：

| 指标 | 结果 |
|---|---:|
| Recall@5 | 0.9600 |
| MRR | 0.7993 |
| nDCG@5 | 0.8386 |
| Precision@1 | 0.7200 |
| Precision@5 | 0.1920 |
| 零命中任务 | 1 / 25（`policy-redline-review`） |

这个基准本身有几个必须一起阅读的局限：

- 25 条任务每条只有一个相关资产，因此 Precision@5 的理论上限是 0.2；0.192 不能说明“几乎没有正确结果”。
- 25 条任务的相关项集中在 17 个 engine 和 8 次 primitive 命中上，**没有知识库/案例库任务**；它不能证明“跨三库”检索的整体质量。
- 没有负例/无匹配任务，也没有多意图、错别字、模糊请求；当前无法测量假阳性。
- `policy-redline-review` 的 query 与相关记录 `ce.general.redline_audit` 在词法上几乎没有交集（“合规性审阅” vs “红线审查”），这是词法检索的结构性盲区，不是调权重能解决的。

在 9 条节点、12 条小基准上，旧结果是 literal 全 0、keyword MRR 0.9028、structured MRR 0.9583；这个数字很好看，但样本只有 9 条、12 个查询，不能外推到 231 条。两个基准的数字不能直接比较。

### 3.3 延迟与规模曲线

用与生产 API 相同的 `filterNodes` 逻辑，在本地进程内测得：

| 记录数 | p50 | 说明 |
|---:|---:|---|
| 9 | ~0.05ms | 当前线上数据量 |
| 231 | ~8.3ms | 真实 Phase 1 目录（字段映射后） |
| 900 | ~17ms | 100× 当前线上数据 |
| 2,300 | ~46ms | 约 10× Phase 1 目录 |
| 5,000 | ~97ms | 线性外推区间 |
| 10,000 | ~227ms | 合成数据 |
| 100,000 | ~2.2s | 合成数据，交互不可接受 |

当前 231 条的 8ms 中，相当一部分是在每次查询时对每个条目的标题、标签、摘要、推荐理由重新分词。把词元集合按节点缓存后，同一批查询实测 p50 为 **0.31–0.48ms**、p95 为 **0.43–0.69ms**（约 17–27×），排序结果与未缓存版本逐条一致。这是真实的优化，但它优化的是进程内 CPU，不是用户感知延迟；对当前规模，网络和首屏加载更大。

曲线是线性的：当前算法是 O(记录数 × 文本长度)。在 900 条时没有问题；在 2 万条左右开始接近 0.8s；到 10 万条时已经不适合同步搜索。**真正的性能极限不在今天，而在“未来目录扩大几个数量级”时**。

### 3.4 产物与工程成本

| 项目 | 实测 |
|---|---:|
| `npm run build` | ~3.6s |
| `npm test` | 101 个测试，~5.2s |
| `npm run lint` | ~3.8s |
| `dist/index.html` | 168,811 bytes；gzip ~36.7KB |
| 首页内联 module | 67,860 bytes；gzip ~20.5KB |
| vault 页 HTML | ~10.5KB；gzip ~3.5KB |
| vault 页 JS | 23.8KB；gzip ~9.4KB |
| Phase 1 目录 JSON | 300,924 bytes；gzip ~45.6KB |
| 紧凑目录（去掉部分 provenance） | ~164KB；gzip ~27KB |

这些数字说明构建和首页体积都处在正常范围；继续压缩毫秒级构建时间或几 KB JS 不是 100× 的来源。231 条目录的紧凑 JSON 约 27KB gzip，本身并不大；真正的问题是接口语义、分页、信任标签和 DOM 渲染，而不是“传不传得过来”。

## 4. 第一性原理：100× 在哪里成立、哪里不成立

### 4.1 质量指标有上限，100× 不可能

检索质量不是越大越好的计数器。Recall@K 最多 1，MRR 最多 1，P@1 最多 1。当前 MRR 0.7993，即使完美排序也只有 1/0.7993 ≈ **1.25×**；P@1 0.72 的上限约 **1.39×**。如果把“100×”用于准确率、召回率或相关性，它不是一个雄心勃勃的目标，而是一个类别错误。

真正可以“100×”的通常是：数据量、吞吐量、延迟或成本。但这四者中，当前没有一个是用户体验的瓶颈。更准确的目标应该是“在可接受延迟下，让更多用户任务得到可验证的正确结果”，而不是“让某个指标乘以 100”。

### 4.2 条目数不等于能力

231 条记录里有 186 条 primitive。Primitive 更像乐高零件：对 Cognitive Engine 或组合规划有价值，但直接塞进面向普通用户的知识库/工具库页面，会制造“看起来很多、实际不可用”的错觉。目录的价值取决于：

- 是否有明确的输入、输出和适用边界；
- 是否有可复现的验证证据；
- 是否有足够的描述让用户判断适用性；
- 是否能与现有 9 条精选内容形成连续的体验。

在这些条件没有建立之前，把 231 条全部列出来不是“能力 ×25.7”，而是“待办清单 ×25.7”。仓库自己的 Phase 1 盘点也明确说：182 条领域 primitive 全部是 `draft`，“engine existence must not be equated with demonstrated performance”。Blueprint 的非目标也写着“在检索质量未验证前追求庞大目录规模”。100× 目录与项目已有原则直接冲突。

### 4.3 延迟不是当前瓶颈

9 条节点 0.05ms、231 条 8.3ms，这两个数字对用户来说都远小于一次 HTTP 往返。把 8.3ms 降到 0.08ms（100×）在本地可能做到，但用户看不出来，反而可能增加代码复杂度。更实际的问题是：

- 首页首屏约 36.7KB gzip + 20.5KB inline JS gzip，外加外部 Tailwind CDN 和字体；
- 231 条记录如果一次性渲染，DOM 卡片数量和详情面板会比网络更先成为瓶颈；
- 100k 条记录如果一次性返回，任何 API 都不现实，必须分页/检索，而不是“更快地返回全部”。

所以“优化检索算法”有价值，但它的价值属于**可扩展性**，不是今天的 100×。先把 231 条完整返回并一次性渲染，会比优化 8ms 更先碰到问题。另外，当前所有 JSON 响应都是 `Cache-Control: no-store`；这保证了新鲜度，但放弃了边缘缓存。当前请求量下影响不大；放大后需要重新权衡缓存与版本一致性。

### 4.4 正确性和信任问题比速度更限制能力

以下问题不是性能问题，但会直接降低“能力”的可信度：

- **英文 locale 的空查询为空**：`/api/search?locale=en` 在空查询时返回 0 条，而 `/api/vaults?locale=en` 返回 9 条；`model` 也返回 0。根因是节点先按默认 locale 归一化（`language` 变成 `zh`），再用 `locale='en'` 过滤，而快照中没有英文记录。**本次修复**让空查询在无匹配 locale 时回退到完整快照（并用 `localeFallback` 标记）；`模型` 这类中文查询也会回退并命中，`model` 仍为 0——这是内容缺口而非排序缺陷：没有英文翻译时，词法检索无法匹配中文标题。
- **本地契约不一致**：`server/dev-server.mjs` 的 `searchPayload` 只返回顶层 `knowledge/tools/cases`，线上 `buildSearchPayload` 同时返回 `results` 与顶层字段；前端只读 `results`，本地模式下的跨库调度会回退。**本次修复**统一本地服务为 `results` 结构并让前端两种形状都可读；本地仍用子串匹配、线上用 n-gram 排序，两者算法不同但响应契约一致。
- **硬编码“可信度”**：首页的“方法预览”和静态调度卡片展示 91/86/83 等百分比；这些数字不来自 API，而 API 的 fallback 节点 `confidence` 为 `null`。**本次修复**把方法层标签改为“演示权重”，并在方法卡与调度卡下加显式说明；接口返回真实 `confidence` 时仍照常显示。
- **多份真相来源**：`data/db.json`、`functions/api` 内联的 `FALLBACK_NODES`、`data/catalog.local.json`、首页的 `methodCatalog`、vault 页的 fallback 调度数据，是多个并行维护的示例/数据源；`sync-fallback-nodes` 与 `catalog:build` 已经在做同步，但首页硬编码数据不在这个治理范围内。
- **部署面分裂**：Cloudflare Pages 是唯一真正运行 API 的地方，GitHub Pages 与 Vercel 是静态镜像；Cloudflare 发布目前仍依赖手动 `wrangler pages deploy`，CI 只负责 GitHub Pages。代码改进不一定到达线上，验证结果可能被旧构建掩盖。

这些问题的修复成本远低于一次“100× 性能工程”，但对用户信任和本地可复现性的收益更高。

### 4.5 哪些工作不该做

- **不要为了只读目录重新引入数据库、认证或写入 API。** 现阶段没有写入需求；Supabase 已被移除，重新引入会增加运维和安全面，而不是增加检索能力。
- **不要一上来引入向量库或大型 embedding 模型。** 231 条记录上词法 MRR 已经 0.80；语义检索可能改善某些改写查询，但需要额外模型/算力，且当前基准没有足够证据证明增量。仓库自己的 reuse log 也把 MiniSearch/Fuse/FlexSearch 留在“先扩展基准、再比较”的阶段。
- **不要把 186 条 draft primitive 直接渲染成用户可浏览的卡片。** 这会把“待验证的组件”和“可复用方法”混在一起，违反“发现不等于信任”。
- **不要为了 100× 而重写前端或后端语言。** 8ms 的检索和 3.6s 的构建不是重写的理由；主要成本是迁移、测试和维护。

## 5. 方案对比

| 方案 | 预期收益 | 成本/风险 | 判断 |
|---|---|---|---|
| A. 预计算 token，必要时加倒排索引 | 231 条内 8.3ms → ~0.5ms（~16×）；大规模时避免逐条分词 | 中等；索引构建/部署复杂度；需保持 API 不变 | **已实施词元缓存**（实测 p50 0.31–0.48ms）；倒排索引仍待容量触发 |
| B. 把 231 条全量接入现有 `/api/vaults` 和三库页 | 记录数 25.7×；用户可见高层约 4× | 单次响应约 100KB（231 条映射后）；231 张卡片 DOM；186 条 draft 可能稀释信任 | **不推荐全量直接渲染**；应分层 + 分页 |
| C. 语义/向量检索 + 重排 | 可能改善改写查询和“红线/合规”这类零词法重叠任务 | 需要模型/向量索引/额外成本；当前基准不足以证明收益；违反“不增加资源” | **暂缓**，等基准扩展后再判断 |
| D. 把只读 API 改为构建期静态 JSON | 消除函数冷启动、CORS、限流；三套部署行为一致 | 改变 API 契约；客户端搜索/分页；大目录时首屏变重 | **可作为后续架构选项**，不是当前必需 |
| E. 重写为 Rust/Go/WASM 或全新前端 | 理论上更快 | 8ms 已不是瓶颈；迁移成本和稳定性风险巨大 | **不推荐** |
| F. 追求 100× 记录数 | 数量上 100× | 需要 900+ 高质量记录；当前没有来源；会放大噪声和信任问题 | **不推荐** |
| G. 两层目录：高层 engine/知识/案例给用户，primitive 给机器 | 高层覆盖约 4×；primitive 仍可供路由/检索 | 需要明确 API 契约和信任标签；不能把 draft 当 validated | **推荐**，且是本方案的基础 |

## 6. 推荐路线

### Stage 0：先让事实和测量可信（1–2 周，不新增基础设施）

目标不是“提升性能”，而是让后续任何改动能被正确衡量。

动作：

1. 修复英文检索的 locale 过滤；补一条回归测试，要求 `/api/search?locale=en` 与 `/api/search?locale=zh` 在同一查询上都能返回预期结果。
2. 统一本地服务与线上 API 的搜索响应形状（`results`），并让本地开发服务复用同一套排序/分词逻辑；至少增加契约测试，避免“本地能跑、线上不一样”。
3. 把首页硬编码的 91/86/83 等数字从“可信度”语义中移出：保留方法预览，改为“示例值/未测量”或直接移除百分比；不要把占位数据叫可信度。
4. 修复 `scripts/evaluate-catalog-retrieval.mjs` 对 `catalog.local.json` 的 `asset_id` 兼容问题，并统一 local catalog 与 Phase 1 catalog 的字段映射（`id`/`asset_id`、`kind`/`vault`、`description`/`recommendation_reason`）。
5. 增加最小可观测性：请求 ID、路由、状态码、耗时、结果数；默认不记录原始 query，避免隐私问题。没有这层数据，后续“提升”只能靠离线基准说话。

验收：

- `npm test`、`npm run lint`、`npm run check:text` 全部通过；
- 英文检索有非空结果；本地与线上契约测试通过；
- 首页不再出现未标注来源的“可信度百分比”；
- 每次 API 请求可关联到一次日志，且不含敏感输入。

### Stage 1：按信任层级暴露目录，而不是全量倾倒（3–5 周）

目标：把“已经生成但没人能用的 231 条”变成可控、可解释的产品能力，同时不破坏现有 9 条精选体验。

建议把目录分成两层：

- **用户可见层**：现有 9 条 + 17 个 engine（以及可选的 1 个 workflow）。这些是“可理解、可展示”的单元；engine 仍需标注 `maturity: unknown` / “未验证”，不能给 verified 徽章。
- **机器可读层**：186 条 primitive。它们通过 catalog API 暴露给 Cognitive Engine/检索，而不是默认渲染成 186 张卡片。

API 可以新增一个版本化端点，例如 `/api/catalog?vault=tools&kind=engine&q=&cursor=&limit=`，同时保留 `/api/vaults` 的旧契约；或者给 `/api/vaults` 增加可选的 `limit/cursor`，但不要破坏现有前端。关键是：

- 响应里带 `kind`（engine/primitive/knowledge/case）、`maturity`、`verification.status`、`license_status`；
- 默认分页，`limit` 上限明确；不要一次返回 231 条；
- `/api/vaults` 的 9 条精选行为保持不变；
- 新增内容可以先放在 Tools 页的“引擎”分组，或单独的 catalog 页面，而不是把所有 primitive 平铺。

验收：

- 17 个 engine 能被检索/浏览到，且页面明确标注“未验证/待评测”，不使用 91% 这类数字；
- 现有 9 条三库页仍然可用，计数和详情不回归；
- 单次 catalog 响应在约 100KB 以内（或分页后更小），首屏不退化；
- API 契约测试覆盖分页、空结果、未知 kind、未验证状态。

这个阶段的真实收益是“可寻址的高层能力约 4×，原始记录约 25.7×”，不是 100×。

### Stage 2：把检索从“能用”做到“可比较、可回归”（4–6 周）

目标：在扩大数据之前，先让排序质量可测量、可回归。

动作：

1. 把条目的分词结果在导入/构建阶段预计算，查询时只做词集相交；这是低风险、可逆的优化，当前 231 条可从 ~8ms 降到 ~0.5ms。
2. 在同一基准上比较当前“词元重叠 × 字段权重”、IDF/BM25 风格加权、标题短语加权；只保留在独立测试集上稳定提升的方案。小规模实验表明 IDF 只把 MRR 从 0.7993 提到约 0.803，收益有限；不要为了“高级”而增加复杂度。
3. 扩展基准：至少增加知识库/案例库任务、无匹配负例、多意图查询、硬干扰项；保留 25 条旧任务做回归。报告 Recall@5、MRR、nDCG、P@1 和“无匹配时的假阳性率”，而不是只看 P@5（当前每题一个相关项，P@5 上限 0.2）。
4. 对“红线审查 vs 合规性审阅”这类零词法重叠任务，先评估是否需要同义词/概念映射；如果要上语义模型，先做离线小规模 A/B，而不是直接替换。

验收：

- 新排序在独立保留集上不低于旧排序，目标是 MRR/P@1 提升 10–20%，而不是“100×”；
- 无匹配查询不会因为新权重而被强行填充；
- 回归测试覆盖中文 bigram/trigram、英文词、混合查询和 locale。

### Stage 3：只有在数据量真的超过阈值时做索引/容量工程

当前 231 条不需要复杂索引。建议设定触发条件而不是一开始重构：

- 目录超过约 5,000–10,000 条，或生产 p95 搜索延迟超过约 100–200ms；
- 或决定把目录扩到 10× 以上，使线性扫描不可接受。

届时再评估倒排索引、分块/分片或外部搜索服务。可以用合成数据做容量测试：例如 23,100 条（100× 当前 231 条）或 90,000 条（更高压力），要求 p95 在可交互范围内、内存可控。**这是“100× 容量”的工程目标，不是“当前已经快 100×”的声明。** 在此之前，把简单算法换成复杂索引只会增加维护成本。

### Stage 4：数据质量与治理，优先于继续扩数量

动作：

- 改善 importer 的描述提取：当前 231 条的 description 平均约 77 字，40 条不足 40 字；短描述会直接限制词法检索和用户判断。
- 去重/清理元数据标签：182 条 primitive 共享 `normalized-via:...`、`description:source-extracted` 等标签，标签维度被这些常量占满；`family:` 与 `primitive-family:` 也重复。
- 明确“draft / unknown / validated / unverified”的展示规则；不要让 `maturity: validated` 被误读成平台验证。
- 对重复句子（例如一个 atom 的 purpose 与提取段落重复）做归一化；这类问题不会影响性能，但会影响检索和可信度。

验收：

- 重复描述率、描述长度覆盖率、标签噪声指标有前后对比；
- 导入报告仍保持零重复 ID、零 schema 错误；
- 检索基准不回归。

## 7. 如果“100×”必须保留

可以把 100× 重新定义为以下之一，但要明确它不是同一个承诺：

1. **100× 数据容量**：23,100 条（100× 当前 231 条）或 90,000 条的压力测试下仍满足 p95 延迟和内存预算。当前线性扫描在 100k 条约 2.2s，不满足；需要 Stage 3 的索引方案。这是可测试的工程目标。
2. **100× 当前数据量**：9 → 900 条。当前算法约 17–27ms，性能上完全可行；真正困难的是怎样获得 900 条高质量、可展示记录，而不是算法。
3. **100× 原始记录数**：231 → 23,100 条。当前算法约 0.8s，需要索引；但 23,100 条高质量内容的获取/验证超出本仓库代码范围。
4. **100× 用户任务成功率**：没有端到端任务基准，无法定义；即便定义，也不是搜索延迟可以解决的问题。

我不建议把“100×”写成对当前系统的性能或质量承诺。更可辩护的目标是：**在不增加外部基础设施的前提下，把已有目录的可服务范围做实，把检索延迟曲线改成可预测、可扩展，并把正确性/信任问题清零**。这比一个无法验证的 100× 数字更有工程价值。

## 8. 明确不做清单

- 不引入 Supabase/D1/向量库来替代现有只读快照；
- 不执行任何被发现仓库的代码、脚本或 Prompt；
- 不把 186 条 draft primitive 直接作为“已验证能力”展示；
- 不把首页占位数字包装成可信度；
- 不为了追求 100× 而重写已经跑通的静态站或 API；
- 不在没有负例基准的情况下宣布“检索质量大幅提升”。

## 9. 需要用户决定的问题

1. “100×”的优先级是**数据覆盖**、**检索质量**、**运行效率**，还是**产品完整度**？这四个方向会得到完全不同的方案。
2. 是否接受把 186 条 primitive 暂时只暴露给机器/API，而不是全部放进三个库页？
3. 是否接受为新增 catalog API 增加分页和新的信任标签，作为不破坏现有 `/api/vaults` 的兼容扩展？
4. 是否愿意在基准扩展前暂缓向量检索？如果不愿意，需要接受额外的模型/索引成本和新的评估负担。

## 附录：复现口径

- 数据导入：`node scripts/phase1-import.mjs --out /tmp/phase1-catalog.json`（当前沙箱的 raw.githubusercontent.com 不可用；本次使用 GitHub API 读取同一固定快照，数量与仓库文档一致）。
- 检索评测：`node scripts/evaluate-catalog-retrieval.mjs /tmp/phase1-catalog.json data/retrieval-benchmark.phase1.json`。
- 小基准：`node scripts/retrieval-eval.mjs --catalog data/db.json --benchmark data/retrieval-benchmark.akb.json`。
- 延迟：本地进程内调用 `filterNodes`，先 warm-up，重复采样取中位数；不是端到端 HTTP 延迟。
- 构建/测试：`npm run build`、`npm test`、`npm run lint`；数字来自当前工作区，受机器影响。

## 10. 本轮已执行的内容

四组问题得到同意后，先落地了**不需要新增数据、风险最低、可独立验证**的部分；尚未把 231 条第三方派生记录直接提交进仓库，因为其 `license_status` 仍是 `review_required`，这需要单独的授权判断。

### 10.1 已完成的修改

- **`/api/search` 的 locale 回退**：当请求 locale 在快照中没有任何记录时，空查询回退到完整快照，而不是返回与 `/api/vaults` 矛盾的空结果；非空查询只在回退后重新排名，并通过 `localeFallback: true` 显式标记。`zh`、`bilingual` 的既有行为不变。
- **`/api/catalog`**：新增只读的扁平目录端点，支持 `vault`、`kind`、`q`、`locale`、`limit`（1–50）和 `cursor`；响应带 `page.total`、`nextCursor`、`kind`、`verification.status`。当前数据仍是同一份 9 条 fallback 快照，端点是为后续 231 条目录预留的稳定契约，并不冒充“已接入 231 条”。`vault` 与 `kind` 使用同一套别名（`tools`→`tool`、`cases`→`case`）；无法识别的取值返回空页而不是静默忽略过滤条件。
- **词元预计算**：`filterNodes` 为每个节点对象缓存标题/标签/理由/摘要/出处的词集（`WeakMap`），查询时只做集合求交；未命中缓存时行为与旧实现一致。`search` 的字段权重 `4/3/2/2/1`、locale 过滤和稳定排序均未改变。
- **本地 dev-server 契约**：`/api/search` 改为返回 `results: { knowledge, tools, cases }`，并补充 `synthesis`；注释明确本地用子串匹配、线上用 n-gram 排序。
- **前端双形状读取**：`assets/vault-page.js` 与 `index.html` 的跨库调度统一先读 `payload.results[layer]`，缺失时回退到顶层 `payload[layer]`；这样线上和本地响应都能直接使用，不再静默回退到硬编码演示。
- **诚实性措辞**：方法预览的 `可信度` / `Trust` 改为 `演示权重` / `Demo weight`，并新增说明“百分比是演示用的示意权重，不是实测可信度”；调度卡片下方新增同样的说明。接口返回真实 `confidence` 时的显示逻辑未改。
- **`evaluate-catalog-retrieval.mjs` 的字段适配**：现在接受 `asset_id`/`title`/`vault_type` 与 `id`/`name` 两种记录形态，`catalog.local.json` 不再崩溃；指标口径、`k`、任务数和输出字段保持不变。

### 10.2 验证结果

- `npm test`：12 个测试文件、**122 个测试全部通过**（新增 locale 回退、catalog 分页/`kind` 过滤/单条查找、Manifest 记录投影、`asset_id` 记录形态等 22 条）。
- `npm run lint`、`npm run check:text`：通过。
- `npm run build` 与 `scripts/check-build-output.mjs`：通过；6 个 HTML 入口与 3 个平台资产齐全。
- 独立评测脚本在 231 条真实导入记录上重跑，基线保持不变：**Recall@5 0.9600、MRR 0.7993、nDCG@5 0.8386、P@1 0.7200**。
- API 的 `filterNodes` 另外与未缓存的完整扫描参考实现逐条比对：5 个代表查询的 **top-N 顺序完全一致**；缓存后 p50 **0.31–0.48ms**、p95 **0.43–0.69ms**。
- 本地 dev-server 实测：`/api/search?q=模型&locale=en&limit=2` 返回 `results` 结构、3 条知识/1 条工具/2 条案例中的前两条，`locale` 字段保留；响应不再需要前端回退。
- `/api/catalog` 实测：`?limit=2` 返回 2 条且 `nextCursor=2`；`?vault=tools&q=Prompt` 返回 1 条；`?limit=999` 被钳制为 50；`?vault=bogus` 返回空页而不是静默忽略过滤条件。
- 检索兼容实测：同一份 231 条产物上 `filterNodes(records, "prompt", "bilingual")` 返回 5 条相关引擎/Prompt 记录，`filterNodes(records, "模型", "bilingual")` 返回 8 条；标题字段可用后排名不再依赖摘要偶然命中。
- 投影门禁实测：`node scripts/catalog-ingest.mjs /tmp/phase1-real.json --check` → 231 条全部通过 schema 校验、231 条成功投影、0 issues；产物 **271,041 B 原始 / 27,482 B gzip**（均值 1,173 B/条），`kind` 分布为 primitive 186、engine 17、case 9、knowledge 9、tool 9、workflow 1；`verification.status` 全部为 `unverified`。

### 10.3 目录契约加固（本轮追加）

- **`kind` 的诚实来源**：`buildCatalogItem` 优先使用记录自带的 `kind`（manifest 的 `kind` 字段），缺失时回落到 `vault_type`；过滤时同样回落。因此当前 9 条 fallback 节点只会出现 `knowledge`/`tool`/`case` 三个 `kind`，不会被伪造成 `engine` 或 `primitive`。等 231 条 manifest 记录接入后，`engine`、`primitive`、`case-study` 等真实类型才会自然出现。
- **`/api/catalog/:id`**：新增单条查找，成功返回 `{ ok: true, item }`，未知 id 返回 404 与 `ok: false`，客户端可以按需补水而不必重复拉取分页。
- **记录字段透传**：`normalizeNode` 在记录携带 `lifecycle`、`maturity`、`verification`、`source`、`relationships` 时原样透出（`verification` 归一为 `status` 加证据字段，`source` 归一为 `provenance`）；缺失时不生成占位值，避免把“未验证”伪装成“已验证”。
- **vault 别名扩展**：`normalizeVaultType` 接受 `tools`/`cases` 复数形式，与 catalog 过滤别名一致，避免同一份记录因字段拼写不同被归入 `knowledge`。
- **本地契约对齐**：`server/dev-server.mjs` 新增 `/api/catalog` 与 `/api/catalog/:id`，复用同一套分页/过滤语义，本地验证无需为目录另写适配层。
- **投影复用生产实现**：`scripts/catalog-ingest.mjs` 把 Phase 1 产物投影到同一 item 契约（直接复用 `buildCatalogItem`），并逐条用 Manifest Schema 校验；`--check` 以退出码表达发布门禁，默认只读、不写仓库。
- **检索字段兼容**：`filterNodes` 的标题、标签与语言读取改为 `title || name`、`scenario_tags || tags`、`languages`（`["zh","en"]` 视为 bilingual），避免 Manifest 记录因字段命名不同被静默降权或过滤掉。

实测：`?kind=knowledge` → 3 条；`?kind=tools` → 3 条且 `vault_type = "tool"`；`?kind=engine` → 0 条（快照没有该类型，不臆造）；`/api/catalog/kb-define-acceptance-first` → 200 与单条 item；未知 id → 404。

### 10.4 仍未完成、需要另行决定的部分

1. **231 条目录的数据接入**：导入器可以生成 231 条记录，但把第三方仓库的派生内容提交进本仓库会带来许可与维护负担；在 `license_status` 完成审阅前，不应把它们直接发布到 `/api/catalog`。
2. **基准扩展**：现有 25 条任务没有知识库/案例库用例，也没有“无匹配”负例；新增任务需要独立标注，不能靠现有 25 条自证。
3. **索引/容量工程**：只有在目录超过约 5,000–10,000 条或生产 p95 超过约 100–200ms 时才值得引入；当前 231 条不需要。
4. **语义检索**：`model` → `模型` 这类跨语言/改写查询仍是词法盲区；是否引入向量检索需要先扩展基准并接受额外的模型与索引成本，本轮未引入。
5. **生产遥测**：本次只增加了接口层的 `localeFallback` 等显式信号，没有接入平台日志/APM；真实 p95 和搜索成功率仍需部署侧采集。
