/**
 * 能力单元（Capability Unit）—— AI 智能的沉淀形态。
 *
 * 五件套：工件 artifact / 契约 contract / 证据 evidence / 谱系 lineage / 生命状态 lifecycle。
 * 定义见 docs/SEDIMENTATION.md。任何进入目录的资产都必须能投影成一个能力单元；
 * 缺失的字段如实为空（null / []），不生成填充值。
 *
 * 本模块只做纯数据变换，无依赖、不访问网络、不写文件。
 */
export const CAPABILITY_UNIT_VERSION = '1.0';

/** 能力单元来源分桶：self = 自有（id 不以 "skill-" 开头），imported = 外部官方 skills（id 以 "skill-" 开头）。 */
export const UNIT_BUCKETS = ['self', 'imported'];

/** 按 id 判断能力单元属于哪个来源桶（唯一判定入口，audit 与 metrics 共用）。 */
export function unitBucket(id) {
  return String(id ?? '').startsWith('skill-') ? 'imported' : 'self';
}

const VAULT_BY_KIND = {
  knowledge: 'knowledge',
  tool: 'tools',
  case: 'cases',
  tools: 'tools',
  cases: 'cases'
};

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function sortedStrings(value) {
  return asArray(value).map(String).sort();
}

/** 作者自有的方法节点（data/db.json）→ 能力单元。 */
export function unitFromVaultNode(node) {
  const vaultType = node.vault_type || 'knowledge';
  return {
    unit_version: CAPABILITY_UNIT_VERSION,
    id: node.id,
    kind: vaultType,
    vault: VAULT_BY_KIND[vaultType] || vaultType,
    name: node.title,
    summary: node.summary,
    description: node.recommendation_reason || '',
    tags: sortedStrings(node.scenario_tags),
    language: node.language || 'zh',
    artifact: {
      form: 'method-note',
      content_hash: null,
      execution: null
    },
    // 契约：data/db.json 的节点可以自带 contract（inputs / outputs / requirements）。
    // 没写就如实为空，不做填充（不编造契约）。
    contract: {
      inputs: asArray(node.contract?.inputs),
      outputs: asArray(node.contract?.outputs),
      requirements: node.contract?.requirements ?? null
    },
    evidence: {
      verification: { status: 'self-validated', method: 'author' },
      quality: null
    },
    lineage: {
      source: null,
      source_refs: asArray(node.source_refs).map(String),
      relationships: []
    },
    lifecycle: {
      state: node.status || 'validated',
      version: null,
      created_at: node.created_at || null,
      updated_at: node.updated_at || null
    }
  };
}

/** compute-recycling 可见层资产（manifest 1.1）→ 能力单元。 */
export function unitFromManifestRecord(record) {
  const vault = record.vault || (record.kind === 'knowledge' ? 'knowledge' : record.kind === 'case' ? 'cases' : 'tools');
  return {
    unit_version: CAPABILITY_UNIT_VERSION,
    id: record.id,
    kind: record.kind || 'tool',
    vault,
    name: record.name,
    summary: record.summary || record.description || '',
    description: record.description || '',
    tags: sortedStrings(record.tags),
    language: record.language || 'zh',
    artifact: {
      form: record.execution && Array.isArray(record.execution.steps) ? 'procedure' : 'method-note',
      content_hash: record.content_hash || null,
      execution: record.execution || null
    },
    contract: {
      inputs: asArray(record.inputs),
      outputs: asArray(record.outputs),
      requirements: record.requirements ?? null
    },
    evidence: {
      verification: record.verification || { status: 'unverified', method: 'none' },
      quality: record.quality ?? null
    },
    lineage: {
      source: record.source ?? null,
      source_refs: [],
      relationships: asArray(record.relationships),
      lineage: record.lineage ?? null
    },
    lifecycle: {
      state: record.lifecycle || 'discovered',
      version: record.version || null,
      created_at: record.created_at || null,
      updated_at: record.updated_at || null,
      import_layer: record.import_layer ?? null
    }
  };
}

/**
 * 把自有节点与导入的可见层资产合成一份能力单元目录，按 id 排序并做去重/完整性检查。
 * 候选层（B）与已淘汰资产（C）不进入目录。
 */
export function buildCapabilityUnits({ nodes = [], visible = [], external = [] } = {}) {
  const seen = new Set();
  const units = [];
  const push = (unit, label) => {
    if (!unit.id || !unit.name || !unit.summary) {
      throw new Error(`能力单元缺少 id/name/summary：${JSON.stringify(label || unit.id || unit)}`);
    }
    if (seen.has(unit.id)) throw new Error(`重复的能力单元 id：${unit.id}`);
    seen.add(unit.id);
    units.push(unit);
  };
  for (const node of nodes) {
    if (node.status === 'draft' || node.status === 'rejected') continue;
    push(unitFromVaultNode(node), node.id);
  }
  for (const record of visible) push(unitFromManifestRecord(record), record.id);
  for (const record of external) push(unitFromManifestRecord(record), record.id);
  return units.sort((a, b) => a.id.localeCompare(b.id));
}

/** 能力单元 → normalizeNode 可消费的平铺行（供 /api/vaults、/api/search 派生视图使用）。 */
export function unitToNodeRow(unit) {
  const source = unit.lineage?.source;
  const sourceRef = source
    ? `${source.repo || source.repository || ''}/${source.path || ''}`.replace(/\/+$/, '')
    : '';
  const sourceRefs = asArray(unit.lineage?.source_refs).length
    ? asArray(unit.lineage.source_refs).map(String)
    : (sourceRef ? [sourceRef] : []);
  return {
    id: unit.id,
    vault_type: unit.vault,
    title: unit.name,
    summary: unit.summary,
    recommendation_reason: unit.description || '',
    scenario_tags: asArray(unit.tags),
    source_refs: sourceRefs,
    language: unit.language || 'zh',
    validation_status: unit.evidence?.verification?.status || null,
    verification: unit.evidence?.verification || null,
    created_at: unit.lifecycle?.created_at || null
  };
}

/** 五件套填充度审计（给文档/CI 用）：每一件有多少条真正有内容。 */
export function summarizeUnits(units) {
  const total = units.length;
  const count = (predicate) => units.filter(predicate).length;
  const verifications = {};
  for (const unit of units) {
    const status = unit.evidence?.verification?.status || 'unknown';
    verifications[status] = (verifications[status] || 0) + 1;
  }
  return {
    total,
    verification: verifications,
    artifact: {
      with_content_hash: count((u) => Boolean(u.artifact?.content_hash)),
      with_execution_steps: count((u) => Array.isArray(u.artifact?.execution?.steps) && u.artifact.execution.steps.length > 0)
    },
    contract: {
      with_inputs: count((u) => asArray(u.contract?.inputs).length > 0),
      with_outputs: count((u) => asArray(u.contract?.outputs).length > 0),
      with_requirements: count((u) => u.contract?.requirements != null)
    },
    evidence: {
      with_quality: count((u) => u.evidence?.quality != null),
      with_review_record: count((u) => Boolean(u.evidence?.verification?.reviewed))
    },
    lineage: {
      with_source: count((u) => Boolean(u.lineage?.source)),
      with_source_refs: count((u) => asArray(u.lineage?.source_refs).length > 0),
      with_relationships: count((u) => asArray(u.lineage?.relationships).length > 0),
      with_lineage_record: count((u) => Boolean(u.lineage?.lineage) && Object.keys(u.lineage.lineage).length > 0)
    },
    lifecycle: {
      with_version: count((u) => Boolean(u.lifecycle?.version)),
      with_dates: count((u) => Boolean(u.lifecycle?.created_at)),
      states: units.reduce((acc, u) => {
        const state = u.lifecycle?.state || 'unknown';
        acc[state] = (acc[state] || 0) + 1;
        return acc;
      }, {})
    }
  };
}