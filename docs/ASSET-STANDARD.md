# 资产标准收敛（2026-12-17）

单一标准：capability-manifest 为外层，compute-recycling IAS 字段并入。
取舍：manifest 的 source/relationships/lifecycle 更成熟，作外层；
IAS 的 verification.reviewed、quality（completeness 等）、economics、
lineage 作为扩展字段并入 schema（1.1）。生命周期映射：
IAS tested → lifecycle=verified + verification.status=verified（curated）；
draft → discovered + unverified；retired → 不导入。
分层导入：A 可见 26（22 tested + 4 general，进 tools 库）、
B 候选 166 draft（默认不露出）、C retired 4 排除。
缺字段如实标记（summary_quality=placeholder、step_count=1），不生成填充。
复用事件经 POST /api/reuse-events 只追加记录（`REUSE_EVENTS` KV 已于 2026-12-28 绑定；
写入用 `scripts/reuse-event.mjs`），回流 compute-recycling measure 算回收率与组合增益。
