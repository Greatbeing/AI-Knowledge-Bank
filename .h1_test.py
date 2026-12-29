import json, urllib.request, urllib.parse, random, time

BASE = "https://feat-life-demo-v1.aiknowledgebank.pages.dev/api/catalog"

cases = [
 ("skill-github-gh-attach", "upload local screenshot to GitHub user-attachments"),
 ("skill-github-postgresql-optimization", "PostgreSQL advanced data types optimization"),
 ("skill-github-efcore-d2-db-diagram", "EF Core database diagram D2"),
 ("skill-github-swiftdata", "SwiftData persistence for Apple apps"),
 ("skill-github-embedding-anisotropy-check", "cosine similarity embedding anisotropy check"),
 ("skill-vercel-vercel-optimize", "Vercel cost performance optimization"),
 ("skill-github-copilot-cli-quickstart", "learn GitHub Copilot CLI step by step"),
 ("skill-github-adobe-after-effects-scripting", "Adobe After Effects scripting ExtendScript"),
 ("skill-openai-figma-create-new-file", "create new Figma file"),
 ("skill-github-unit-test-vue-pinia", "Vue 3 Pinia unit test Vitest"),
 ("skill-github-dotnet-design-pattern-review", "C# .NET design pattern review"),
 ("skill-github-arize-instrumentation", "Arize tracing LLM application"),
 ("skill-github-azure-logic-apps-standard-cli", "Azure Logic Apps Standard CLI deploy"),
 ("skill-github-pr-artifact-explorer", "inspect GitHub PR workflow artifacts"),
 ("skill-github-ssma-console", "SSMA Oracle to SQL Server migration"),
 ("skill-github-dotnet-timezone", "dotnet timezone handling TimeZoneInfo"),
 ("skill-github-publish-to-pages", "publish presentation to GitHub Pages"),
 ("skill-github-roundup-setup", "configure personalized status briefing"),
 ("skill-github-kotlin-springboot", "Kotlin Spring Boot best practices"),
 ("skill-openai-notion-research-documentation", "research Notion sources documentation"),
]

hits5 = 0
hits1 = 0
rr = 0.0
rows = []
for target, q in cases:
    url = BASE + "?limit=5&q=" + urllib.parse.quote(q) + "&v=" + str(random.randint(1, 10**9))
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
        with urllib.request.urlopen(req, timeout=30) as r:
            d = json.load(r)
    except Exception as e:
        print("ERR", q, e); continue
    ids = [it["id"] for it in d.get("items", [])]
    rank = ids.index(target) + 1 if target in ids else None
    if rank: hits5 += 1
    if rank == 1: hits1 += 1
    if rank: rr += 1.0 / rank
    rows.append((rank, target, q, ids[:3]))

for rank, target, q, top3 in rows:
    print(("HIT@" + str(rank)) if rank else "MISS ", "|", target.replace("skill-",""), "|", q, "|", top3)
print()
print("N=", len(rows), "Recall@5=", round(hits5 / len(rows), 3), "top1=", hits1, "MRR=", round(rr / len(rows), 3))
