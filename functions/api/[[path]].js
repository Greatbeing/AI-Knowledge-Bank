const API_VERSION = '2026-06-10.cross-vault-backend';
const VAULT_TYPES = ['knowledge', 'tool', 'case'];

// Rate limiting: max requests per IP per window (ms)
const RATE_LIMIT_MAX = 60;
const RATE_LIMIT_WINDOW = 60000;
const rateLimitStore = new Map();

// 真实方法节点（来源：作者实测沉淀；validation_status=self-validated 表示仅作者自验，无外部复跑）。
// 生成方式：node scripts/sync-fallback-nodes.mjs（勿手改，运行脚本重新生成）。
const FALLBACK_NODES = [
  {
    "id": "kb-define-acceptance-first",
    "vault_type": "knowledge",
    "title": "先定验收标准，再选工具",
    "summary": "拿到一个模糊的 AI 需求，先写清「怎样算做对了」——可核的验收指标、必须保留的人工确认点、出错时的兜底。验收没定义之前，不选模型、不写 Prompt。",
    "recommendation_reason": "大多数 AI 项目失败在开工前没定义「对」，而不是工具不够强。",
    "validation_status": "self-validated",
    "source_refs": [
      "AI-Knowledge-Bank/DEVELOPMENT.md"
    ],
    "scenario_tags": [
      "方法",
      "需求",
      "验收"
    ],
    "language": "zh",
    "created_at": "2026-11-20T02:00:00.000Z"
  },
  {
    "id": "kb-numbers-by-code-words-by-model",
    "vault_type": "knowledge",
    "title": "数字由代码算，模型只写字",
    "summary": "可核的数字（金额、涨跌、计数、比例）一律由确定性代码算好，大模型只负责把结论写成人话，不参与算数。生成与核对分离，避免一本正经地算错。",
    "recommendation_reason": "让 LLM 直接算数是幻觉与错误的头号来源；分离后错误可定位、可复算。",
    "validation_status": "self-validated",
    "source_refs": [
      "AI-Knowledge-Bank/DEVELOPMENT.md"
    ],
    "scenario_tags": [
      "原则",
      "可靠性",
      "LLM"
    ],
    "language": "zh",
    "created_at": "2026-11-18T03:30:00.000Z"
  },
  {
    "id": "kb-cite-or-drop",
    "vault_type": "knowledge",
    "title": "有出处才入库，核不过就丢掉",
    "summary": "知识条目里的每条事实必须能指回可核的材料；引用的数字/年份要能在原文里找到。不通过就丢弃，而不是先写进去再补来源。没有出处的知识只是观点。",
    "recommendation_reason": "把「知识库」和「模型幻觉」隔开的最小纪律；否则库越大越不可信。",
    "validation_status": "self-validated",
    "source_refs": [
      "AI-Knowledge-Bank/DEVELOPMENT.md"
    ],
    "scenario_tags": [
      "原则",
      "证据",
      "反幻觉"
    ],
    "language": "zh",
    "created_at": "2026-11-19T06:00:00.000Z"
  },
  {
    "id": "tool-anti-hallucination-prompt",
    "vault_type": "tool",
    "title": "反幻觉 Prompt 边界模板",
    "summary": "一段可直接套用的 System 骨架：声明未知如何处理、事实必须带来源、把「生成」与「判断」拆成两步、关键决策保留人工复核、明确禁止猜测的范围。",
    "recommendation_reason": "高风险场景（财务/医疗/对外发布）先把边界写进 Prompt，比事后审查便宜得多。",
    "validation_status": "self-validated",
    "source_refs": [
      "AI-Knowledge-Bank/WORKFLOW_GUIDE.md"
    ],
    "scenario_tags": [
      "工具",
      "Prompt",
      "安全"
    ],
    "language": "zh",
    "created_at": "2026-11-21T02:00:00.000Z"
  },
  {
    "id": "tool-model-probe-scoring",
    "vault_type": "tool",
    "title": "模型实测打分脚本",
    "summary": "对同一批请求实测每个模型的成功率、延迟与稳定性；成功率用置信下界、样本少打折，输出可排序的评分表，用来选型与路由，而不是看排行榜宣称。",
    "recommendation_reason": "「宣称可用」和「真能用」经常是两回事，选型要测出来的分数。",
    "validation_status": "self-validated",
    "source_refs": [
      "AI-Knowledge-Bank/WORKFLOW_GUIDE.md"
    ],
    "scenario_tags": [
      "工具",
      "评测",
      "模型路由"
    ],
    "language": "zh",
    "created_at": "2026-11-22T05:00:00.000Z"
  },
  {
    "id": "tool-failure-review-template",
    "vault_type": "tool",
    "title": "失败复盘与回归用例模板",
    "summary": "一次线上错误 → 记录触发条件、根因、修复、以及一条能复现它的回归用例。修复必须带用例，否则同样的错会再来一次。",
    "recommendation_reason": "把「踩过的坑」沉淀成可自动重放的用例，是团队不再重复踩坑的最省事办法。",
    "validation_status": "self-validated",
    "source_refs": [
      "AI-Knowledge-Bank/DEVELOPMENT.md"
    ],
    "scenario_tags": [
      "工具",
      "复盘",
      "回归"
    ],
    "language": "zh",
    "created_at": "2026-11-17T08:00:00.000Z"
  },
  {
    "id": "case-blind-eval-writing-engine",
    "vault_type": "case",
    "title": "用盲评证明「写作引擎」有用",
    "summary": "同题四体盲排：裸模型 baseline + 三个写作引擎，同模型同温度、隐藏出处，让评分者盲排。产出的是「用了比不用好」的胜率与可分性结论，而不是自评「我觉得挺好」。",
    "recommendation_reason": "写作是主观领域，没有对照就没有说服力；盲评是把「主张」变成「证据」的 cheapest 办法。",
    "validation_status": "self-validated",
    "source_refs": [
      "AI-Knowledge-Bank/README.md"
    ],
    "scenario_tags": [
      "案例",
      "评测",
      "写作"
    ],
    "language": "zh",
    "created_at": "2026-11-15T03:00:00.000Z"
  },
  {
    "id": "case-alert-false-positive-fix",
    "vault_type": "case",
    "title": "告警误报的回归修复记录",
    "summary": "真实误报：一条新闻因含地名被命中不相关告警；修复把关键词平铺改为实体短语分层，并加向后兼容的回归用例。误报率下降，且不再误伤真阳性。",
    "recommendation_reason": "一次真实误报的复盘，比十篇「如何做好告警」的理论更能说明问题。",
    "validation_status": "self-validated",
    "source_refs": [
      "AI-Knowledge-Bank/WORKFLOW_GUIDE.md"
    ],
    "scenario_tags": [
      "案例",
      "告警",
      "回归"
    ],
    "language": "zh",
    "created_at": "2026-11-16T05:00:00.000Z"
  },
  {
    "id": "case-claimed-vs-measured",
    "vault_type": "case",
    "title": "「宣称可用」对不上「实测可用」",
    "summary": "某网关宣称近百个模型，默认路由却把响应几十秒的排在前、快的排在后面。一次实测就暴露「宣称」与「实测」的差距，据此改为按测出来的分数路由。",
    "recommendation_reason": "这是「测出来的分数」相对「宣称」最直接的价值证明。",
    "validation_status": "self-validated",
    "source_refs": [
      "AI-Knowledge-Bank/README.md"
    ],
    "scenario_tags": [
      "案例",
      "模型路由",
      "证据"
    ],
    "language": "zh",
    "created_at": "2026-11-14T02:00:00.000Z"
  }
];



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
      const node = itemId ? FALLBACK_NODES.find((candidate) => candidate.id === itemId) : null;
      return jsonResponse({
        ok: !!node,
        source: 'fallback',
        item: node ? buildCatalogItem(node) : null,
        error: node ? undefined : 'not_found',
        message: node ? undefined : 'Catalog item not found.',
        generatedAt: new Date().toISOString()
      }, node ? 200 : 404, {}, request, context.env);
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
    endpoints: ['/api/health', '/api/vaults', '/api/vaults/:id', '/api/search', '/api/catalog'],
    generatedAt: new Date().toISOString()
  };
}

function handleVaults(request) {
  const url = new URL(request.url);
  const locale = normalizeLocale(url.searchParams.get('locale') || 'bilingual');
  return buildVaultPayload(FALLBACK_NODES, 'fallback', locale);
}

function handleSearch(request) {
  const url = new URL(request.url);
  const query = (url.searchParams.get('q') || '').trim();
  const locale = normalizeLocale(url.searchParams.get('locale'));
  const limitPerVault = clampNumber(Number(url.searchParams.get('limit') || 3), 1, 6);
  const selection = selectFallbackNodes(query, locale);

  return buildSearchPayload(query, locale, selection.nodes, 'fallback', limitPerVault, selection.localeFallback);
}

function handleCatalog(request) {
  const url = new URL(request.url);
  const query = (url.searchParams.get('q') || '').trim();
  const locale = normalizeLocale(url.searchParams.get('locale'));
  const vault = normalizeCatalogVault(url.searchParams.get('vault'));
  const kind = normalizeCatalogKind(url.searchParams.get('kind'));
  const limit = clampNumber(Number(url.searchParams.get('limit') || 12), 1, 50);
  const cursor = Math.max(0, Math.floor(Number(url.searchParams.get('cursor') || 0)) || 0);
  const selection = selectFallbackNodes(query, locale);
  const filtered = vault === null || kind === null
    ? []
    : selection.nodes.filter((node) => {
        const itemKind = node.kind || node.vault_type;
        return (!vault || node.vault_type === vault) && (!kind || itemKind === kind);
      });
  const total = filtered.length;
  const pageNodes = filtered.slice(cursor, cursor + limit);
  const items = pageNodes.map((node) => buildCatalogItem(node, locale));

  return {
    ok: true,
    source: 'fallback',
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

  const fallback = FALLBACK_NODES.find((n) => n.id === nodeId);
  return {
    ok: !!fallback,
    source: 'fallback',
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
  if (source === 'fallback') {
    payload.notice = buildFallbackNotice();
  }
  return payload;
}

function buildFallbackNotice() {
  return {
    level: 'demo',
    zh: '当前展示的是示例数据（占位），不是经真实使用验证的内容；真实数据接入后此提示会移除。',
    en: 'Showing placeholder demo data, not real-world validated content. This notice is removed once a live data source is connected.'
  };
}

function buildSearchPayload(query, locale, nodes, source, limitPerVault, localeFallback = false) {
  const normalized = nodes.map((node) => normalizeNode(node, locale));
  // 只有空查询（浏览态）才补足各库覆盖。带查询时补位会把「无命中」变成
  // 「返回不相关结果 + 一段编造的合成结论」，因此必须保留空结果让前端显示无匹配。
  const shouldPad = source === 'fallback' && !String(query || '').trim();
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
  if (source === 'fallback') {
    payload.notice = buildFallbackNotice();
  }
  return payload;
}

function ensureVaultCoverage(nodes, locale, limitPerVault) {
  const covered = [...nodes];
  const seen = new Set(covered.map((node) => node.id));
  const fallbackCandidates = FALLBACK_NODES.map(normalizeNode).filter((node) => {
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
 * Project a stored record onto the public catalog-item contract. Fallback nodes
 * supply only `kind` and `validation_status`; manifest records can also expose
 * lifecycle, maturity, verification and provenance without inventing values.
 */
export function buildCatalogItem(record, locale = 'bilingual') {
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

  const queryTokens = tokenizeText(normalized);
  if (!queryTokens.length) return localeMatched;

  const scored = localeMatched.map((node) => {
    const sets = nodeTokenSets(node);
    const score =
      overlapCount(queryTokens, sets.title) * SEARCH_WEIGHTS.title +
      overlapCount(queryTokens, sets.tags) * SEARCH_WEIGHTS.tags +
      overlapCount(queryTokens, sets.reason) * SEARCH_WEIGHTS.reason +
      overlapCount(queryTokens, sets.summary) * SEARCH_WEIGHTS.summary +
      overlapCount(queryTokens, sets.refs) * SEARCH_WEIGHTS.refs;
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

function overlapCount(queryTokens, tokenSet) {
  let count = 0;
  for (const token of queryTokens) {
    if (tokenSet.has(token)) count += 1;
  }
  return count;
}

/**
 * Select fallback nodes for a locale. A locale with no records in the snapshot
 * must not turn browsing into an empty result: /api/vaults already returns the
 * full snapshot for such a locale, so search falls back to it as well.
 */
function selectFallbackNodes(query, locale) {
  const preferred = filterNodes(FALLBACK_NODES, query, locale);
  if (preferred.length || locale === 'bilingual') {
    return { nodes: preferred, localeFallback: false };
  }
  const all = filterNodes(FALLBACK_NODES, query, 'bilingual');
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
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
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
  let body;
  try { body = await request.json(); } catch { body = null; }
  const results = ['success', 'fail', 'abandoned'];
  if (!body || !body.asset_id || !results.includes(body.result)) {
    return jsonResponse({ ok: false, error: 'invalid_event',
      message: 'asset_id and result (success|fail|abandoned) are required.' },
      400, {}, request, context.env);
  }
  const event = {
    asset_id: String(body.asset_id),
    partners: Array.isArray(body.partners) ? body.partners.map(String) : [],
    result: body.result,
    cost: body.cost ?? null,
    caller: body.caller ? String(body.caller) : null,
    at: new Date().toISOString()
  };
  await kv.put(`reuse:${event.at}:${event.asset_id}`, JSON.stringify(event));
  return jsonResponse({ ok: true, event }, 201, {}, request, context.env);
}
