import catalogSnapshot from '../../data/catalog.local.json' with { type: 'json' };
import connectionsSnapshot from '../../data/connections.json' with { type: 'json' };
import selectionAppliedSnapshot from '../../data/selection-applied.json' with { type: 'json' };
import { unitToNodeRow } from '../../lib/capability-unit.mjs';
import { evaluateSelection } from '../../lib/selection.mjs';
import { applyLifecycleOverrides, normalizeAppliedLog } from '../../lib/selection-apply.mjs';
import { evaluateMetrics } from '../../lib/metrics.mjs';
import { coUseEdges, CONNECTION_TYPES } from '../../lib/connections.mjs';

const API_VERSION = '2026-12-17.capability-unit';
const VAULT_TYPES = ['knowledge', 'tool', 'case'];

// Rate limiting: max requests per IP per window (ms)
const RATE_LIMIT_MAX = 60;
const RATE_LIMIT_WINDOW = 60000;
const rateLimitStore = new Map();

// 能力目录快照（单一数据源）：data/catalog.local.json 由 scripts/build-catalog.mjs 从
// data/db.json（作者自验的 9 条方法）、data/compute-recycling.json（可见层 26 条）与
// data/external-skills.json（外部官方 Agent Skills 581 条）生成，共 616 条能力单元（自有 35 + 外部 581）。
// 五件套见 docs/SEDIMENTATION.md。目录的每一项是一个「能力单元（Capability Unit）」。
const CATALOG_UNITS = Array.isArray(catalogSnapshot?.records) ? catalogSnapshot.records : [];
const UNITS_BY_ID = new Map(CATALOG_UNITS.map((unit) => [unit.id, unit]));
// selection apply 账本（append-only，只读）：作为 lifecycle.state override 层随 /api/selection 回读。
const SELECTION_APPLIED = normalizeAppliedLog(selectionAppliedSnapshot);
// 平铺行视图（供 /api/vaults、/api/search 沿用既有 normalizeNode 管线）。
// 展示顺序：作者自验 → 已验证 → 未验证（同档按 id）；未验证的导入原子不占首屏。
const VALIDATION_RANK = { 'self-validated': 0, verified: 1, unverified: 2 };
const VAULT_NODE_ROWS = CATALOG_UNITS.map(unitToNodeRow).sort((a, b) => {
  const rankDiff = (VALIDATION_RANK[a.validation_status] ?? 9) - (VALIDATION_RANK[b.validation_status] ?? 9);
  return rankDiff || String(a.id).localeCompare(String(b.id));
});



export async function onRequest(context) {
  const { request } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request, context.env) });
  }

  const rateLimitEntry = checkRateLimit(getClientIp(request));
  const rateHeaders = getRateLimitHeaders(rateLimitEntry);

  if (rateLimitEntry.count > RATE_LIMIT_MAX) {
    return jsonResponse({
      ok: false,
      error: 'rate_limited',
      message: 'Too many requests. Please retry after a moment.',
      retryAfter: Math.ceil((rateLimitEntry.windowStart + RATE_LIMIT_WINDOW - Date.now()) / 1000)
    }, 429, rateHeaders, request);
  }

  try {
    const route = getRoute(context);

    if (route === 'health' && request.method === 'GET') {
      return jsonResponse(handleHealth(context.env), 200, {}, request, context.env);
    }

    if (route === 'vaults' && request.method === 'GET') {
      return jsonResponse(handleVaults(request), 200, {}, request, context.env);
    }

    if (route === 'search' && request.method === 'GET') {
      return jsonResponse(handleSearch(request), 200, {}, request, context.env);
    }

    if (route === 'reuse-events' && (request.method === 'POST' || request.method === 'GET')) {
      return handleReuseEvents(context, request);
    }

    if (route === 'selection' && request.method === 'GET') {
      return handleSelection(context, request);
    }

    if (route === 'metrics' && request.method === 'GET') {
      return handleMetrics(context, request);
    }

    if (route === 'connections' && request.method === 'GET') {
      return handleConnections(context, request);
    }

    if (route === 'catalog' && request.method === 'GET') {
      return jsonResponse(handleCatalog(request), 200, {}, request, context.env);
    }

    if (route.startsWith('catalog/') && request.method === 'GET') {
      let itemId = '';
      try {
        itemId = decodeURIComponent(route.slice('catalog/'.length));
      } catch {
        itemId = '';
      }
      const unit = itemId ? UNITS_BY_ID.get(itemId) : null;
      return jsonResponse({
        ok: !!unit,
        source: 'snapshot',
        item: unit ? buildCatalogItem(unit) : null,
        error: unit ? undefined : 'not_found',
        message: unit ? undefined : 'Catalog item not found.',
        generatedAt: new Date().toISOString()
      }, unit ? 200 : 404, {}, request, context.env);
    }

    if (route.startsWith('vaults/') && request.method === 'GET') {
      const nodeId = route.replace('vaults/', '');
      return jsonResponse(handleVaultNodeDetail(nodeId), 200, {}, request, context.env);
    }

    return jsonResponse({
      ok: false,
      error: 'not_found',
      message: 'Unknown AI Knowledge Bank API route.'
    }, 404, {}, request, context.env);
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 500;
    return jsonResponse({
      ok: false,
      error: error.code || (status === 500 ? 'internal_error' : 'request_error'),
      message: Number.isInteger(error.status) ? error.message : 'Unexpected API error.'
    }, status, rateHeaders, request, context.env);
  }
}

function getRoute(context) {
  const rawPath = context.params.path;
  if (Array.isArray(rawPath)) return rawPath.join('/');
  return rawPath || '';
}

function handleHealth(env) {
  return {
    ok: true,
    service: 'AI Knowledge Bank API',
    version: API_VERSION,
    runtime: env.API_RUNTIME || 'cloudflare-pages-functions',
    mode: 'read-only',
    catalog: {
      unit_version: catalogSnapshot.unit_version || '1.0',
      records: CATALOG_UNITS.length
    },
    endpoints: ['/api/health', '/api/vaults', '/api/vaults/:id', '/api/search', '/api/catalog', '/api/catalog/:id', '/api/reuse-events', '/api/selection', '/api/metrics', '/api/connections'],
    generatedAt: new Date().toISOString()
  };
}

function handleVaults(request) {
  const url = new URL(request.url);
  const locale = normalizeLocale(url.searchParams.get('locale') || 'bilingual');
  return buildVaultPayload(VAULT_NODE_ROWS, 'snapshot', locale);
}

function handleSearch(request) {
  const url = new URL(request.url);
  const query = (url.searchParams.get('q') || '').trim();
  const locale = normalizeLocale(url.searchParams.get('locale'));
  const limitPerVault = clampNumber(Number(url.searchParams.get('limit') || 3), 1, 6);
  const selection = selectFallbackNodes(query, locale);

  return buildSearchPayload(query, locale, selection.nodes, 'snapshot', limitPerVault, selection.localeFallback);
}

function handleCatalog(request) {
  const url = new URL(request.url);
  const query = (url.searchParams.get('q') || '').trim();
  const locale = normalizeLocale(url.searchParams.get('locale'));
  const vault = normalizeCatalogVault(url.searchParams.get('vault'));
  const kind = normalizeCatalogKind(url.searchParams.get('kind'));
  const limit = clampNumber(Number(url.searchParams.get('limit') || 12), 1, 1000);
  const cursor = Math.max(0, Math.floor(Number(url.searchParams.get('cursor') || 0)) || 0);
  const selection = selectFallbackNodes(query, locale);
  const selected = selection.nodes.map((node) => UNITS_BY_ID.get(node.id)).filter(Boolean);
  const filtered = vault === null || kind === null
    ? []
    : selected.filter((unit) => {
        return (!vault || normalizeCatalogVault(unit.vault) === vault) && (!kind || unit.kind === kind);
      });
  const total = filtered.length;
  const pageUnits = filtered.slice(cursor, cursor + limit);
  const items = pageUnits.map((unit) => buildCatalogItem(unit, locale));

  return {
    ok: true,
    source: 'snapshot',
    schema_version: catalogSnapshot.schema_version,
    unit_version: catalogSnapshot.unit_version,
    locale,
    query,
    page: {
      limit,
      cursor,
      nextCursor: cursor + limit < total ? cursor + limit : null,
      total
    },
    items,
    generatedAt: new Date().toISOString(),
    notice: buildFallbackNotice()
  };
}

const CATALOG_KINDS = new Set([
  'principle', 'framework', 'prompt', 'script', 'tool', 'agent', 'workflow',
  'case-study', 'dataset', 'model-adapter', 'engine', 'primitive', 'knowledge', 'case'
]);

function normalizeCatalogVault(value) {
  if (!value) return '';
  if (value === 'tools') return 'tool';
  if (value === 'cases') return 'case';
  return value === 'knowledge' || value === 'tool' || value === 'case' ? value : null;
}

function normalizeCatalogKind(value) {
  if (!value) return '';
  if (value === 'tools') return 'tool';
  if (value === 'cases') return 'case';
  return CATALOG_KINDS.has(value) ? value : null;
}

function handleVaultNodeDetail(nodeId) {
  if (!nodeId || nodeId.length < 3) {
    return { ok: false, error: 'invalid_id', message: 'Node ID must be at least 3 characters.', generatedAt: new Date().toISOString() };
  }

  const fallback = VAULT_NODE_ROWS.find((n) => n.id === nodeId);
  return {
    ok: !!fallback,
    source: 'snapshot',
    node: fallback ? normalizeNode(fallback) : null,
    generatedAt: new Date().toISOString()
  };
}

function buildVaultPayload(nodes, source, locale = 'bilingual') {
  const normalized = nodes.map((node) => normalizeNode(node, locale));
  const vaults = {
    knowledge: normalized.filter((node) => node.vault_type === 'knowledge'),
    tools: normalized.filter((node) => node.vault_type === 'tool'),
    cases: normalized.filter((node) => node.vault_type === 'case')
  };

  const payload = {
    ok: true,
    source,
    locale,
    vaults,
    stats: {
      knowledge: vaults.knowledge.length,
      tools: vaults.tools.length,
      cases: vaults.cases.length,
      total: normalized.length
    },
    generatedAt: new Date().toISOString()
  };
  if (source === 'snapshot') {
    payload.notice = buildFallbackNotice();
  }
  return payload;
}

function buildFallbackNotice() {
  const byStatus = {};
  for (const unit of CATALOG_UNITS) {
    const status = unit.evidence?.verification?.status || 'unverified';
    byStatus[status] = (byStatus[status] || 0) + 1;
  }
  const verified = byStatus.verified || 0;
  const unverified = byStatus.unverified || 0;
  const selfValidated = byStatus['self-validated'] || 0;
  return {
    level: 'snapshot',
    counts: { total: CATALOG_UNITS.length, verified, unverified, self_validated: selfValidated },
    zh: `只读快照：${CATALOG_UNITS.length} 条能力单元，其中 ${selfValidated} 条为作者自验、${verified} 条经 compute-recycling 策划复核、${unverified} 条未验证；均未经过外部独立复跑。`,
    en: `Read-only snapshot: ${CATALOG_UNITS.length} capability units — ${selfValidated} author self-validated, ${verified} curated by compute-recycling, ${unverified} unverified. None independently re-run.`
  };
}

function buildSearchPayload(query, locale, nodes, source, limitPerVault, localeFallback = false) {
  const normalized = nodes.map((node) => normalizeNode(node, locale));
  // 只有空查询（浏览态）才补足各库覆盖。带查询时补位会把「无命中」变成
  // 「返回不相关结果 + 一段编造的合成结论」，因此必须保留空结果让前端显示无匹配。
  const shouldPad = source === 'snapshot' && !String(query || '').trim();
  const covered = shouldPad ? ensureVaultCoverage(normalized, locale, limitPerVault) : normalized;
  const grouped = {
    knowledge: covered.filter((node) => node.vault_type === 'knowledge'),
    tools: covered.filter((node) => node.vault_type === 'tool'),
    cases: covered.filter((node) => node.vault_type === 'case')
  };
  const results = {
    knowledge: grouped.knowledge.slice(0, limitPerVault),
    tools: grouped.tools.slice(0, limitPerVault),
    cases: grouped.cases.slice(0, limitPerVault)
  };

  const payload = {
    ok: true,
    query,
    locale,
    source,
    results,
    synthesis: buildSynthesis(query, results, locale),
    generatedAt: new Date().toISOString()
  };
  if (localeFallback) {
    payload.localeFallback = true;
  }
  if (source === 'snapshot') {
    payload.notice = buildFallbackNotice();
  }
  return payload;
}

function ensureVaultCoverage(nodes, locale, limitPerVault) {
  const covered = [...nodes];
  const seen = new Set(covered.map((node) => node.id));
  const fallbackCandidates = VAULT_NODE_ROWS.map(normalizeNode).filter((node) => {
    return locale === 'bilingual' || node.language === 'bilingual' || node.language === locale;
  });

  VAULT_TYPES.forEach((vaultType) => {
    const currentCount = covered.filter((node) => node.vault_type === vaultType).length;
    const missingCount = Math.max(0, Math.min(limitPerVault, 1) - currentCount);
    if (!missingCount) return;

    fallbackCandidates
      .filter((node) => node.vault_type === vaultType && !seen.has(node.id))
      .slice(0, missingCount)
      .forEach((node) => {
        covered.push(node);
        seen.add(node.id);
      });
  });

  return covered;
}

function normalizeNode(row, locale = 'bilingual') {
  const content = parseContent(row.content);
  const localized = getLocalizedContent(content, locale);
  const vaultType = normalizeVaultType(row.vault_type || row.vault || getContentVault(content), row.category || content?.category, row.node_type);
  const summary = cleanText(localized?.summary || row.summary || row.description || content?.summary || content?.description || summarizeText(content) || fallbackSummary(vaultType));
  const weight = Number(row.weight);
  // 诚实性规则：只有节点真正带有 trust_score/emergence 数据来源时才计算分数；
  // 否则返回 null（UI 显示验证状态而非编造的百分比）。
  const hasTrustSource = row.trust_score != null || content?.trust_score != null || Number.isFinite(weight);
  const trustScore = hasTrustSource
    ? clampNumber(Number(row.trust_score ?? content?.trust_score ?? weight / 120), 0, 1)
    : null;
  const hasEmergenceSource = row.emergence_level != null || content?.emergence_level != null || Number.isFinite(weight) || row.is_emerging != null;
  const emergence = hasEmergenceSource
    ? clampNumber(Number(row.emergence_level ?? content?.emergence_level ?? (row.is_emerging ? 0.86 : weight / 140)), 0, 1)
    : null;

  const recommendationReason = row.recommendation_reason ?? row.reason ?? content?.recommendation_reason ?? content?.reason
    ?? (trustScore != null && emergence != null ? buildReason(vaultType, trustScore, emergence) : null);
  const verification = row.verification && typeof row.verification === 'object'
    ? row.verification
    : (content?.verification && typeof content.verification === 'object' ? content.verification : null);
  const source = row.source && typeof row.source === 'object'
    ? row.source
    : (content?.source && typeof content.source === 'object' ? content.source : null);
  const lifecycle = row.lifecycle ?? content?.lifecycle ?? null;
  const maturity = row.maturity ?? content?.maturity ?? null;
  const relationships = Array.isArray(row.relationships)
    ? row.relationships
    : (Array.isArray(content?.relationships) ? content.relationships : null);

  return {
    id: String(row.id),
    vault_type: vaultType,
    title: cleanText(localized?.title || row.title || row.name || content?.title || fallbackTitle(vaultType)),
    summary,
    recommendation_reason: cleanText(recommendationReason ?? ''),
    trust_score: trustScore,
    emergence_level: emergence,
    confidence: trustScore != null && emergence != null ? Math.round((trustScore * 0.65 + emergence * 0.35) * 100) : null,
    validation_status: row.validation_status ?? content?.validation_status ?? null,
    source_refs: normalizeRefs(row.source_refs ?? content?.source_refs ?? content?.sources ?? content?.references),
    scenario_tags: normalizeArray(row.scenario_tags ?? row.tags ?? content?.scenario_tags ?? content?.keywords ?? content?.tags),
    language: locale === 'zh' || locale === 'en' ? locale : row.language || content?.language || 'bilingual',
    validation_count: Number(row.validation_count || content?.validation_count || 0),
    fork_count: Number(row.fork_count || content?.fork_count || 0),
    merge_count: Number(row.merge_count || content?.merge_count || 0),
    created_at: row.created_at || null,
    ...(lifecycle ? { lifecycle: String(lifecycle) } : {}),
    ...(maturity ? { maturity: String(maturity) } : {}),
    ...(verification ? {
      verification: {
        status: verification.status || 'unverified',
        ...(verification.method ? { method: String(verification.method) } : {}),
        ...(Array.isArray(verification.evidence) ? { evidence: verification.evidence.map(String) } : {}),
        ...(verification.last_verified_at ? { last_verified_at: verification.last_verified_at } : {}),
        ...(verification.evaluation_ref ? { evaluation_ref: String(verification.evaluation_ref) } : {})
      }
    } : {}),
    ...(source ? {
      provenance: {
        ...(source.repository ? { repository: String(source.repository) } : {}),
        ...(source.path ? { path: String(source.path) } : {}),
        ...(source.commit_sha ? { commit_sha: String(source.commit_sha) } : {}),
        ...(source.license_status ? { license_status: String(source.license_status) } : {})
      }
    } : {}),
    ...(relationships ? { relationships } : {})
  };
}

/**
 * Project a stored record onto the public catalog-item contract.
 *
 * - Capability Unit（data/catalog.local.json 的 records，五件套）：原样返回并补上
 *   vault_type / title / validation_status 兼容别名（供旧消费方读取）。
 * - 其余（Phase 1 manifest 记录）：沿用 normalizeNode + kind + verification。
 */
export function buildCatalogItem(record, locale = 'bilingual') {
  if (record && record.unit_version) {
    return {
      ...record,
      vault_type: normalizeVaultType(record.vault),
      title: record.name,
      validation_status: record.evidence?.verification?.status || null
    };
  }
  const normalized = normalizeNode(record, locale);
  return {
    ...normalized,
    kind: record?.kind || normalized.vault_type,
    verification: normalized.verification || {
      status: normalized.validation_status || 'unverified'
    }
  };
}

function getLocalizedContent(content, locale) {
  if (!content || typeof content !== 'object') return null;
  if (locale !== 'en' && locale !== 'zh') return null;

  const i18n = content.i18n;
  if (!i18n || typeof i18n !== 'object') return null;

  const localized = i18n[locale];
  return localized && typeof localized === 'object' ? localized : null;
}

function cleanText(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map(cleanText).filter(Boolean).join(' · ');
  if (typeof value === 'object') return summarizeText(value);
  return String(value).replace(/\s+/g, ' ').trim();
}

function normalizeArray(value) {
  if (Array.isArray(value)) return value.map(cleanText).filter(Boolean);
  if (typeof value !== 'string' || !value.trim()) return [];

  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(cleanText).filter(Boolean);
  } catch {
    // Plain comma-separated strings are supported below.
  }

  return value.split(/[,，]/).map(cleanText).filter(Boolean);
}

export function normalizeVaultType(vaultType, category = '', nodeType = '') {
  if (vaultType === 'tools') return 'tool';
  if (vaultType === 'cases') return 'case';
  if (vaultType === 'tool' || vaultType === 'case' || vaultType === 'knowledge') return vaultType;
  if (nodeType === 'workflow') return 'tool';
  if (nodeType === 'case_study' || nodeType === 'case') return 'case';
  if (nodeType === 'prompt') return 'knowledge';

  const categoryText = String(category || '').toLowerCase();
  if (['tool', 'workflow', 'agent', 'sandbox'].some((term) => categoryText.includes(term))) return 'tool';
  if (['case', 'study', 'sop', 'example'].some((term) => categoryText.includes(term))) return 'case';
  return 'knowledge';
}

function normalizeRefs(value) {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      return [value];
    }
  }
  return [];
}

function getContentVault(content) {
  const parsed = parseContent(content);
  if (!parsed || typeof parsed !== 'object') return '';
  const vault = parsed.vault;
  return vault === 'knowledge' || vault === 'tool' || vault === 'case' ? vault : '';
}

function parseContent(content) {
  if (content && typeof content === 'object') return content;
  if (typeof content !== 'string' || !content.trim()) return null;
  try {
    return JSON.parse(content);
  } catch {
    return null;
  }
}

function tokenizeText(value) {
  const text = String(value || '').toLocaleLowerCase().normalize('NFKC');
  const tokens = new Set(text.match(/[a-z0-9][a-z0-9._-]*/g) || []);
  const compact = text.replace(/[^\u3400-\u9fff]/g, '');
  for (let i = 0; i < compact.length - 1; i += 1) tokens.add(compact.slice(i, i + 2));
  for (const word of text.match(/[\u3400-\u9fff]{3,}/g) || []) {
    for (let i = 0; i < word.length - 2; i += 1) tokens.add(word.slice(i, i + 3));
  }
  return [...tokens];
}

const SEARCH_WEIGHTS = { title: 4, tags: 3, reason: 2, summary: 2, refs: 1 };
const NODE_TOKEN_CACHE = new WeakMap();
const NODE_DF_CACHE = new WeakMap();
// 英文停用词：查询里的 the / my / how / to … 不参与打分（否则会拉高无关单元的分数）。
const EN_STOPWORDS = new Set(['a','an','the','and','or','but','if','of','to','in','on','at','for','with','from','by','as','is','are','was','were','be','been','being','am','do','does','did','have','has','had','this','that','these','those','i','my','me','we','you','your','it','its','they','them','their','how','what','when','where','which','who','why','can','could','should','would','will','just','so','than','then','there','here','also','not','no','yes','into','about','over','more','most','some','any','all','each','every','both','few','many','much','such','own','same','too','very','s','t','don','now','up','out','off','again','further','once','only','other']);

/**
 * 结构化检索（ADR-0003 压缩表示）：字段加权 + 中英 n-gram 词元。
 * 基线数据：对自然语言问法，旧「整串子串」方案 recall 0（12 条人工标注），
 * 本方案 MRR 0.9583 / nDCG 0.9692 / P@1 0.9167（见 docs/RETRIEVAL_BENCHMARK.md）。
 * 行为契约保留：locale 过滤、空查询返回全部、按标题/摘要/标签/出处命中。
 */
/**
 * Locale tag for a node. Fallback nodes use `language`; manifest records use
 * `languages: ["zh", "en"]`, which behaves as bilingual.
 */
function nodeLanguage(node) {
  if (node.language === 'zh' || node.language === 'en' || node.language === 'bilingual') return node.language;
  const languages = Array.isArray(node.languages) ? node.languages : [];
  if (languages.includes('zh') && languages.includes('en')) return 'bilingual';
  return languages.find((value) => value === 'zh' || value === 'en') || undefined;
}

export function filterNodes(nodes, query, locale) {
  const localeMatched = nodes.filter((node) => {
    const language = nodeLanguage(node);
    return locale === 'bilingual' || language === 'bilingual' || language === locale;
  });
  const normalized = query.trim().toLowerCase();
  if (!normalized) return localeMatched;

  const queryTokens = tokenizeText(normalized).filter((token) => !EN_STOPWORDS.has(token) && token.length > 1);
  if (!queryTokens.length) return localeMatched;

  // IDF 加权：语料里到处都有的词（如 github，出现在 80%+ 的单元里）权重低，稀有词权重高。
  const df = documentFrequency(localeMatched);
  const idf = (token) => Math.log((localeMatched.length + 1) / ((df.get(token) || 0) + 1)) + 1;

  const scored = localeMatched.map((node) => {
    const sets = nodeTokenSets(node);
    let score = 0;
    for (const token of queryTokens) {
      const weight =
        (sets.title.has(token) ? SEARCH_WEIGHTS.title : 0) +
        (sets.tags.has(token) ? SEARCH_WEIGHTS.tags : 0) +
        (sets.reason.has(token) ? SEARCH_WEIGHTS.reason : 0) +
        (sets.summary.has(token) ? SEARCH_WEIGHTS.summary : 0) +
        (sets.refs.has(token) ? SEARCH_WEIGHTS.refs : 0);
      if (weight) score += weight * idf(token);
    }
    return { node, score };
  });

  const matched = scored.filter((item) => item.score > 0);
  if (!matched.length) return [];
  return matched
    .sort((a, b) => b.score - a.score || String(a.node.id).localeCompare(String(b.node.id)))
    .map((item) => item.node);
}

/**
 * Fallback nodes are stored once; their token sets can be reused across every
 * request. The WeakMap keeps the cache scoped to the node objects, so callers
 * that pass fresh copies still get correct results.
 */
function nodeTokenSets(node) {
  const cached = NODE_TOKEN_CACHE.get(node);
  if (cached) return cached;
  const sets = {
    title: new Set(tokenizeText(node.title || node.name || '')),
    tags: new Set(tokenizeText((node.scenario_tags || node.tags || []).join(' '))),
    reason: new Set(tokenizeText(node.recommendation_reason || '')),
    summary: new Set(tokenizeText(node.summary || '')),
    refs: new Set(tokenizeText((node.source_refs || []).join(' ')))
  };
  NODE_TOKEN_CACHE.set(node, sets);
  return sets;
}

/** 文档频率（IDF 用）：按 nodes 数组引用缓存。 */
function documentFrequency(nodes) {
  const cached = NODE_DF_CACHE.get(nodes);
  if (cached) return cached;
  const df = new Map();
  for (const node of nodes) {
    const sets = nodeTokenSets(node);
    const seen = new Set([...sets.title, ...sets.tags, ...sets.reason, ...sets.summary, ...sets.refs]);
    for (const token of seen) df.set(token, (df.get(token) || 0) + 1);
  }
  NODE_DF_CACHE.set(nodes, df);
  return df;
}

/**
 * Select fallback nodes for a locale. A locale with no records in the snapshot
 * must not turn browsing into an empty result: /api/vaults already returns the
 * full snapshot for such a locale, so search falls back to it as well.
 */
function selectFallbackNodes(query, locale) {
  const preferred = filterNodes(VAULT_NODE_ROWS, query, locale);
  if (preferred.length || locale === 'bilingual') {
    return { nodes: preferred, localeFallback: false };
  }
  const all = filterNodes(VAULT_NODE_ROWS, query, 'bilingual');
  return { nodes: all, localeFallback: all.length > 0 };
}

function buildSynthesis(query, results, locale) {
  const hasResults = results.knowledge.length || results.tools.length || results.cases.length;
  if (!hasResults) {
    return locale === 'en'
      ? 'No cross-vault route is available yet. Add validated nodes to expand retrieval coverage.'
      : '暂时没有匹配到跨库路径。继续沉淀已验证节点后，检索覆盖会自动扩大。';
  }

  if (locale === 'en') {
    return `For "${query || 'this scenario'}", start with the knowledge frame, select an executable tool route, then verify with case evidence.`;
  }

  return `针对“${query || '当前场景'}”，先调用知识库形成判断框架，再选择工具库里的执行路径，最后用案例库证据验证可行性。`;
}

function buildReason(vaultType, trustScore, emergence) {
  const score = Math.round((trustScore * 0.65 + emergence * 0.35) * 100);
  const labels = {
    knowledge: '适合作为判断框架和认知解释',
    tool: '适合作为可执行工具路径',
    case: '适合作为真实结果和证据链'
  };
  return `${labels[vaultType]}，综合可信度 ${score}。`;
}

function summarizeText(text) {
  if (text === null || text === undefined) return '';
  const raw = typeof text === 'string' ? text : JSON.stringify(text);
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  return trimmed.length > 130 ? `${trimmed.slice(0, 130)}...` : trimmed;
}

function fallbackSummary(vaultType) {
  const summaries = {
    knowledge: '认知模型、原理解释、判断框架和边界条件。',
    tool: 'Agent、Prompt、自动化流程和工具组合。',
    case: 'Before/After、SOP 复盘和真实验证记录。'
  };
  return summaries[vaultType];
}

function fallbackTitle(vaultType) {
  const titles = {
    knowledge: '未命名知识节点',
    tool: '未命名工具节点',
    case: '未命名案例节点'
  };
  return titles[vaultType];
}

export function normalizeLocale(locale) {
  if (locale === 'zh' || locale === 'en') return locale;
  return 'bilingual';
}

export function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function sanitizeError(error) {
  const message = error && error.message ? String(error.message) : 'Unknown backend warning.';
  return message.slice(0, 220);
}

function jsonResponse(payload, status = 200, extraHeaders = {}, request = null, env = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders(request, env),
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}

function checkRateLimit(clientIp) {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW;
  let entry = rateLimitStore.get(clientIp);
  if (!entry || entry.windowStart < windowStart) {
    entry = { count: 0, windowStart: now };
  }
  entry.count += 1;
  rateLimitStore.set(clientIp, entry);
  if (entry.count === 1 && now % 300000 < 1000) {
    for (const [ip, e] of rateLimitStore) {
      if (e.windowStart < now - RATE_LIMIT_WINDOW) rateLimitStore.delete(ip);
    }
  }
  return entry;
}

function getRateLimitHeaders(entry) {
  return {
    'X-RateLimit-Limit': String(RATE_LIMIT_MAX),
    'X-RateLimit-Remaining': String(Math.max(0, RATE_LIMIT_MAX - entry.count)),
    'X-RateLimit-Reset': String(Math.ceil((entry.windowStart + RATE_LIMIT_WINDOW) / 1000))
  };
}

function getClientIp(request) {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp) return cfIp;
  const xff = request.headers.get('X-Forwarded-For');
  if (xff) return xff.split(',')[0].trim();
  return 'unknown';
}

const ALLOWED_ORIGINS = new Set([
  'https://aiknowledgebank.pages.dev',
  'https://ai-knowledge-bank.pages.dev',
  'https://greatbeing.github.io',
  'http://localhost:5173',
  'http://localhost:4173'
]);

function corsHeaders(request, env = {}) {
  const origin = request?.headers?.get('Origin') || '';
  const configuredOrigins = String(env.API_ALLOWED_ORIGINS || '').split(',').map((item) => item.trim()).filter(Boolean);
  const allowedOrigins = new Set([...ALLOWED_ORIGINS, ...configuredOrigins]);
  const allowedOrigin = allowedOrigins.has(origin) ? origin : ALLOWED_ORIGINS.values().next().value;
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Reuse-Write-Key',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

// 选择机制（只读）：读 KV 里的复用事件 + 目录快照，跑 lib/selection.mjs 的规则引擎。
// 只出建议（晋升 / 降级 / 淘汰提案 + 组合关系），不写回目录；没有证据就不提案。
// 未绑定 REUSE_EVENTS 时按 reuse-events 的惯例诚实返回 503 storage_unbound。
async function handleSelection(context, request) {
  const kv = context.env && context.env.REUSE_EVENTS;
  if (!kv) {
    return jsonResponse({ ok: false, error: 'storage_unbound',
      message: 'REUSE_EVENTS KV binding not configured; selection report unavailable.' },
      503, {}, request, context.env);
  }
  const list = await kv.list({ prefix: 'reuse:', limit: 100 });
  const events = [];
  for (const k of list.keys) events.push(JSON.parse(await kv.get(k.name)));
  const effectiveUnits = applyLifecycleOverrides(CATALOG_UNITS, SELECTION_APPLIED);
  const report = evaluateSelection(effectiveUnits, events);
  return jsonResponse({
    ok: true,
    ...report,
    applied: SELECTION_APPLIED,
    applied_count: SELECTION_APPLIED.length
  }, 200, {}, request, context.env);
}

// 进化度量（只读）：读 KV 里的复用事件 + 目录快照，跑 lib/metrics.mjs 的复用率 / 组合增益 / 半衰期。
// 未绑定 REUSE_EVENTS 时按 reuse-events 的惯例诚实返回 503 storage_unbound。
async function handleMetrics(context, request) {
  const kv = context.env && context.env.REUSE_EVENTS;
  if (!kv) {
    return jsonResponse({ ok: false, error: 'storage_unbound',
      message: 'REUSE_EVENTS KV binding not configured; metrics report unavailable.' },
      503, {}, request, context.env);
  }
  const list = await kv.list({ prefix: 'reuse:', limit: 100 });
  const events = [];
  for (const k of list.keys) events.push(JSON.parse(await kv.get(k.name)));
  const report = evaluateMetrics(CATALOG_UNITS, events, { now: new Date().toISOString() });
  return jsonResponse({ ok: true, ...report }, 200, {}, request, context.env);
}

// 连接层（只读）：能力单元之间的边 —— reference（文本点名）/ sibling（同族）来自静态快照
// data/connections.json；co_use（实测组合）在有 KV 绑定时从复用事件实时推导（没有就 0，不编造）。
// 支持 ?id=<unitId> 只看某条单元的边、?type=reference|sibling|co_use 过滤、?limit=N 截断。
async function handleConnections(context, request) {
  const url = new URL(request.url);
  const id = (url.searchParams.get('id') || '').trim();
  const type = (url.searchParams.get('type') || '').trim();
  const limit = clampNumber(Number(url.searchParams.get('limit') || 200), 1, 1000);

  let edges = Array.isArray(connectionsSnapshot.edges) ? connectionsSnapshot.edges : [];
  const kv = context.env && context.env.REUSE_EVENTS;
  if (kv) {
    const list = await kv.list({ prefix: 'reuse:', limit: 100 });
    const events = [];
    for (const k of list.keys) events.push(JSON.parse(await kv.get(k.name)));
    edges = edges.concat(coUseEdges(events, CATALOG_UNITS.map((unit) => unit.id)));
  }

  const byType = Object.fromEntries(CONNECTION_TYPES.map((type) => [type, 0]));
  for (const edge of edges) {
    byType[edge.type] = (byType[edge.type] || 0) + 1;
  }

  let matched = edges;
  if (type) matched = matched.filter((edge) => edge.type === type);
  if (id) matched = matched.filter((edge) => edge.a === id || edge.b === id);

  return jsonResponse({
    ok: true,
    schema_version: connectionsSnapshot.schema_version || '1.0',
    unit_count: connectionsSnapshot.unit_count || CATALOG_UNITS.length,
    edge_count: edges.length,
    by_type: byType,
    matched: matched.length,
    edges: matched.slice(0, limit)
  }, 200, {}, request, context.env);
}

// 复用事件信号回流（最小写入端点）：只追加，记录 asset_id/组合伙伴/结果/成本。
// 存储依赖 Cloudflare KV 绑定 REUSE_EVENTS；未绑定时诚实返回 503，不假装写入。
async function handleReuseEvents(context, request) {
  const kv = context.env && context.env.REUSE_EVENTS;
  if (!kv) {
    return jsonResponse({ ok: false, error: 'storage_unbound',
      message: 'REUSE_EVENTS KV binding not configured; event not recorded.' },
      503, {}, request, context.env);
  }
  if (request.method === 'GET') {
    const list = await kv.list({ prefix: 'reuse:', limit: 100 });
    const events = [];
    for (const k of list.keys) events.push(JSON.parse(await kv.get(k.name)));
    return jsonResponse({ ok: true, count: events.length, events }, 200, {}, request, context.env);
  }
  // 写入鉴权：账本是证据，写入必须带共享密钥；未配置密钥时 fail-closed，
  // 宁可 503 也不开放匿名写入。GET 保持公开（见上）。
  const writeKey = context.env && context.env.REUSE_WRITE_KEY;
  if (!writeKey) {
    return jsonResponse({ ok: false, error: 'write_key_unbound',
      message: 'REUSE_WRITE_KEY not configured; writes are disabled.' },
      503, {}, request, context.env);
  }
  if (!timingSafeEqual(request.headers.get('x-reuse-write-key') || '', String(writeKey))) {
    return jsonResponse({ ok: false, error: 'unauthorized',
      message: 'A valid X-Reuse-Write-Key header is required to record reuse events.' },
      401, {}, request, context.env);
  }
  let body;
  try { body = await request.json(); } catch { body = null; }
  const results = ['success', 'fail', 'abandoned'];
  if (!body || !body.asset_id || !results.includes(body.result)) {
    return jsonResponse({ ok: false, error: 'invalid_event',
      message: 'asset_id and result (success|fail|abandoned) are required.' },
      400, {}, request, context.env);
  }
  // asset_id 与 partners 必须是目录内真实存在的能力，防灌水与拼写污染。
  const partners = Array.isArray(body.partners) ? body.partners.map(String) : [];
  const unknown = [String(body.asset_id), ...partners].filter((id) => !UNITS_BY_ID.has(id));
  if (unknown.length) {
    return jsonResponse({ ok: false, error: 'unknown_asset',
      message: `asset_id/partners must exist in the catalog; unknown: ${unknown.join(', ')}` },
      400, {}, request, context.env);
  }
  const event = {
    asset_id: String(body.asset_id),
    partners,
    result: body.result,
    cost: body.cost ?? null,
    caller: body.caller ? String(body.caller) : null,
    at: new Date().toISOString()
  };
  await kv.put(`reuse:${event.at}:${event.asset_id}`, JSON.stringify(event));
  return jsonResponse({ ok: true, event }, 201, {}, request, context.env);
}

// 常量时间字符串比较，避免密钥校验的时序侧信道。
function timingSafeEqual(a, b) {
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  let diff = ba.length ^ bb.length;
  const len = Math.max(ba.length, bb.length);
  for (let i = 0; i < len; i += 1) diff |= (ba[i] || 0) ^ (bb[i] || 0);
  return diff === 0;
}
