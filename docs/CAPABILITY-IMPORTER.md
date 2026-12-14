# Phase 1 Capability Importer（只读目录导入器）

把三个公开仓库在**固定 commit 快照**上的能力资产，只读地规范化成一份
Capability Manifest 目录，供检索评测与后续路由消费。

## 它是什么 / 不是什么

| 是 | 不是 |
|---|---|
| 只读导入：拉取文本、解析、校验、输出 JSON | 不执行任何仓库代码或技能指令 |
| 确定性：同一快照 + 同一解析器版本 → 字节一致的输出 | 不写数据库、不部署、不调用任何写入 API |
| 每条记录带不可变溯源（repo / path / commit SHA / blob SHA / 内容哈希） | 不授予信任：新记录一律 `verification.status = unverified` |
| 失败关闭：重复 ID、校验错误、Atom↔Primitive 对不齐会让导入失败 | 不推断许可证：`license_status` 一律 `review_required` |

决策依据见 [ADR-0002（复用优先）](./ADR-0002-REUSE-BEFORE-BUILD.md) 与
[ADR-0003（能力压缩）](./ADR-0003-CAPABILITY-COMPRESSION.md)。

## 命令

```bash
npm run catalog:import:phase1        # 输出完整目录 JSON 到 stdout
npm run catalog:import:phase1 -- --out catalog.json
npm run catalog:check:phase1         # 只输出对账报告（CI 门禁即用此路径的数据）
npm run github:discover -- --query "json schema validator language:TypeScript" --limit 10
```

导入器从环境变量 `GITHUB_TOKEN` 读取令牌（CI 中由 workflow 注入）。
未提供令牌时走未认证的 GitHub API，共享出口 IP 上可能触发限流。

## 来源快照

固定在 `config/capability-sources.phase1.json`，全部为完整 40 位 commit SHA
（不可变引用，`main` 之类的可变引用会被导入器拒绝），且只拉取 allowlist 内的文件：

| 来源 | 内容 |
|---|---|
| `Greatbeing/AI-Knowledge-Bank` | `data/akb_seed_nodes.json`、`data/db.json` 中的种子节点（运行时信号不导入） |
| `Greatbeing/cognitive-engine` | `registry/writing-engines.json`、`registry/general.json` 原子 |
| `Greatbeing/writing-engines` | 17 个写作引擎 `SKILL.md`、`atoms/index.json`、`cangjie/SKILL.md` 与各引擎 atom-ops |

更新快照时：改三处 `commit_sha` → 跑 `--check` → 确认对账报告中
`duplicate_ids` / `validation_errors` / `missing_*` 均为零，再更新 CI 的计数门禁。

## 首轮结果（固定快照）

231 条规范化记录：17 个写作引擎、1 个引擎创作工作流、182 个领域原子、
4 个通用原子、27 条 AKB 种子。Atom↔Primitive 对账、重复检查、Schema 校验均为零错误。
这些数字只对固定快照成立，不代表任何生产质量声明。

## 检索种子基准

`data/retrieval-benchmark.phase1.json`：25 项人工标注任务，单相关资产。
离线词元基线产物（`scripts/evaluate-catalog-retrieval.mjs`）在固定快照上为
Recall@5 0.9600、MRR 0.7993、NDCG@5 0.8386、Precision@1 0.7200。
Precision@5 上限 0.2（每任务仅一个相关资产），因此该指标没有区分度。
这是种子基准，不是生产检索质量；扩充需要独立评审的相关性判断、难负例与无匹配任务。

## GitHub 候选发现器

`scripts/github-capability-discovery.mjs` 只读搜索仓库元数据并给出透明分项信号
（维护时间、许可证是否明确、文档信号、生态信号），输出 `shortlist / review_required /
defer / reject` 决策与风险标记。评分是初筛信号，**不是**功能、安全或许可证结论；
候选接入前必须解析不可变 commit SHA 并逐项审查。

## 与本地目录的关系

仓库已有的 `scripts/build-catalog.mjs`（`catalog:build`）把本地 `data/db.json`
压缩成检索目录，服务当前只读站点。本导入器是它的跨仓库版本：数据源是三个仓库的
固定快照，产物是带完整溯源的 Manifest。两者职责不同，暂不合并；待导入目录接入
线上检索后，再评估是否统一表示（见 ADR-0003）。

## 目录投影与发布门禁

导入器输出的是 Manifest，不是可以直接发布的目录项。`scripts/catalog-ingest.mjs`
把任意 `{ records: [...] }` 产物投影到 `/api/catalog` 的 item 契约——复用
`buildCatalogItem`，与线上函数同源——并用 `schemas/capability-manifest.schema.json`
逐条校验：

```bash
node scripts/catalog-ingest.mjs /tmp/phase1-real.json --check
node scripts/catalog-ingest.mjs /tmp/phase1-real.json --json
```

输出是只读的：记录数、投影数、`kind` / vault / maturity 分布、`verification.status`
以及原始与 gzip 体积；`--check` 在存在非法记录时以退出码 1 失败。脚本不写仓库、
不改线上数据；把第三方派生内容发布出去仍是独立决定，需先完成 `license_status`
审阅。

## 范围说明

本 PR 是 Draft PR #17（GitHub 原生 AI 能力平台架构）的拆分部分，只包含可运行的
导入器、Schema、配置、测试与两份 ADR。产品蓝图、愿景与仓库盘点文档仍在 #17 中，
待方向确认后再决定其去留。
