# AI Knowledge Bank

<p align="center">
  <img src="./public/assets/readme/hero.svg" alt="AI Knowledge Bank banner" width="100%" />
</p>

<p align="center">
  <a href="https://aiknowledgebank.pages.dev"><strong>Cloudflare Live</strong></a>
  |
  <a href="https://ai-knowledge-bank.pages.dev">Backup Site</a>
  |
  <a href="https://greatbeing.github.io/AI-Knowledge-Bank/">GitHub Pages</a>
  |
  <a href="./WORKFLOW_GUIDE.md">Workflow Guide</a>
  |
  <a href="./CONTRIBUTING.md">Contributing</a>
</p>

<p align="center">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6.4-646CFF?logo=vite&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.3-3178C6?logo=typescript&logoColor=white" />
  <img alt="Cloudflare Pages" src="https://img.shields.io/badge/Cloudflare%20Pages-live-F38020?logo=cloudflarepages&logoColor=white" />
  <img alt="License" src="https://img.shields.io/badge/License-MIT-111827" />
</p>

<p align="center">
  <strong>AI-driven knowledge evolution network for human-AI collaboration</strong><br />
  <span>面向 AI 时代的人类知识协作、验证与涌现网络</span>
</p>

---

## Positioning / 定位

**核心是智能复用：让智能资产基于复杂性系统自动进化。**
存放与检索只是载体，进化才是目的。资产在这里被发现、组合、
真实使用；使用信号（成功/失败、组合伙伴、成本）回流，驱动
晋升、降级与淘汰。进化信号来自真实复用，不来自点赞。

本仓库与 [算力回收 Compute Recycling](https://github.com/Greatbeing/compute-recycling)
是同一系统的两半：算力回收管资产来源（提取 / 独立验证 /
分级 / 回收率），本仓库管智能复用与进化（目录 / 检索 / 组合 /
复用信号 / 进化度量）。仓库独立，数据层打通。

完整定位（是什么/不是什么、分工与数据流、进化机制、度量、
当前阶段与未实现部分）见 [docs/POSITIONING.md](docs/POSITIONING.md)。

---

## Project Vision / 项目愿景

**EN** | AI Knowledge Bank is a three-vault knowledge evolution system. It helps people turn scattered AI practices into reusable standards through personalized AI dispatch, branching, validation, discussion, voting, and emergence.

**中文** | AI Knowledge Bank 不是静态课程站，也不是普通 Prompt 仓库。它以知识库、工具库、案例库为骨架，把知识看作一个持续演化的网络：用户贡献实践经验，AI 跨库调度，社区在真实场景中验证，高价值分支再合并为新的公共标准。

## Three Vaults + Two Engines / 三库两引擎

| System part | English | 中文 |
| --- | --- | --- |
| Knowledge Vault | Principles, cognitive models, explainers, and decision frames | 原理、认知模型、解释器和判断框架 |
| Tools Vault | Agents, prompts, workflows, automation routes, and sandbox recipes | Agent、Prompt、工作流、自动化路径和沙盒配方 |
| Cases Vault | Before/After records, SOP reviews, validation evidence, and version trees | Before/After、SOP 复盘、验证证据和版本树 |
| Cross-Vault RAG | Personalized retrieval across all vaults, returning cognition + route + evidence | 跨三库个性化调度，输出认知解释、工具路径和案例证据 |
| Community Evolution | Real-world signals from validation, usage, forks, merges, decay, and disputes | 由验证、使用、分叉、合并、衰减和争议组成的社区演化机制 |

## Experience Design / 体验设计

| Design layer | English | 中文 |
| --- | --- | --- |
| Network atmosphere | Dynamic particle grid inspired by connected knowledge nodes | 用动态粒子网络表达知识节点之间的连接 |
| Liquid glass | Translucent navigation, metric panels, cards, and actions | 导航、数据面板和操作按钮采用液态玻璃质感 |
| Bilingual interface | Runtime Chinese and English language switching | 支持中英文运行时切换 |
| Dispatch console | Cross-vault scenario demo with routed knowledge, tool, and case results | 跨三库场景调度演示，返回知识、工具和案例结果 |
| Knowledge workflow | Fork, validate, discuss, vote, merge, and track evolution | 分叉、验证、讨论、投票、合并、追踪演化 |
| Deployment surface | Cloudflare Pages, GitHub Pages, and Vercel-compatible build | 支持 Cloudflare Pages、GitHub Pages 和 Vercel 构建 |

## Core Loop / 核心闭环

```mermaid
flowchart LR
  A["Fork<br/>创建知识分支"] --> B["Validate<br/>真实场景验证"]
  B --> C{"Signal strong enough?<br/>信号足够强？"}
  C -->|Yes / 是| D["Emerge<br/>合并为公共标准"]
  C -->|No / 否| E["Iterate<br/>继续优化"]
  E --> B
  D --> A
```

The system borrows collaboration ideas from Git, but applies them to human skills, AI workflows, and reusable knowledge assets.

这个系统借鉴 Git 的协作思想，但对象不是代码，而是人类技能、AI 工作流和可复用知识资产。

## Feature Matrix / 功能矩阵

> 当前版本为**只读**：API 只提供检索与读取，不接受写入、没有登录与数据库。
> 下表中标注为「路线图」的能力尚未实现，保留用于说明产品方向。

| Module | Status | English | 中文 |
| --- | --- | --- | --- |
| Three vault model | Live | `vault_type` separates knowledge, tools, and cases | 用 `vault_type` 区分知识库、工具库和案例库 |
| Cross-Vault RAG contract | Live | Query once and receive knowledge, tool, and case result groups | 一次查询返回知识、工具和案例三组结果 |
| Knowledge nodes | Live | Read, search, and categorize knowledge nodes | 读取、搜索和分类知识节点 |
| Community signals | Roadmap | Validation, usage, forks, merges, and disputes can feed evolution scoring | 验证、使用、分叉、合并、争议可进入演化评分 |
| Validation | Roadmap | Submit fact checks, peer reviews, and scenario validation | 提交事实核验、同行评审和场景验证 |
| Fork and merge | Roadmap | Create branches, propose merges, vote, and decide | 创建分支、发起合并提案、投票和决策 |
| Discussion | Roadmap | Threaded comments, replies, and community feedback | 多级评论、回复和社区反馈 |
| Subscription | Roadmap | Follow nodes and receive update notifications | 关注节点并接收更新通知 |
| Evolution history | Roadmap | Track how knowledge changes over time | 追踪知识随时间变化的完整历史 |
| CAS metrics | Roadmap | Calculate activity, reputation, and emergence indicators | 计算活跃度、声誉和涌现指标 |

## Live Preview / 在线预览

| Platform | URL |
| --- | --- |
| Primary Cloudflare Pages | <https://aiknowledgebank.pages.dev> |
| Cloudflare Pages backup | <https://ai-knowledge-bank.pages.dev> |
| GitHub Pages | <https://greatbeing.github.io/AI-Knowledge-Bank/> |

## Tech Stack / 技术栈

| Layer | Technology |
| --- | --- |
| Frontend | Vite 6, TypeScript, HTML5, Canvas |
| UI system | Tailwind CSS, liquid glass visual language |
| Backend API | Cloudflare Pages Functions under `/api/*` (read-only) |
| Data layer | Pinned catalog snapshot in `functions/api/[[path]].js`, generated from `data/db.json` |
| Deployment | Cloudflare Pages, GitHub Pages |
| Quality | Text health checks, ESLint 9 flat config, TypeScript build checks |

## Quick Start / 快速开始

```bash
npm install
npm run dev
```

Build and verify / 构建与验证：

```bash
npm run check:text
npm run lint
npm test
npm run build
npm run check:dist
npm run preview
```

## Backend API / 后端接口

Cloudflare Pages serves the real backend API from `functions/api/[[path]].js`. GitHub Pages remains a static mirror; when opened there, the homepage calls the Cloudflare API automatically and falls back to demo data if the backend is unavailable.

Cloudflare Pages 通过 `functions/api/[[path]].js` 提供真实后端接口。GitHub Pages 仍是静态镜像；从 GitHub Pages 打开时，首页会自动调用 Cloudflare API，后端不可用时回退到演示数据。

The API is **read-only**: it serves the pinned catalog snapshot and performs no writes, no authentication and no database access.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Backend health, runtime, and read-only mode |
| `GET /api/vaults` | Three-vault grouped node data and stats |
| `GET /api/vaults/:id` | Single node detail endpoint |
| `GET /api/search?q=&locale=&limit=` | Cross-vault search returning knowledge, tools, and cases |
| `GET /api/catalog?q=&vault=&kind=&locale=&limit=&cursor=` | Flat, paginated capability catalog; each item carries `kind` and `verification.status` |
| `GET /api/catalog/:id` | Single catalog item; unknown ids return 404 with `ok: false` |

Related docs / 相关文档：

| Guide | Purpose |
| --- | --- |
| [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md) | Deployment options and environment setup |
| [docs/LOCAL_DEV.md](./docs/LOCAL_DEV.md) | Local data layer and contribution loop |

## Project Structure / 项目结构

```text
.
|-- index.html                 # Main experience and particle network UI
|-- assets/                    # Shared CSS, JS, and visual assets
|-- data/                      # Source catalog nodes and retrieval benchmark
|-- functions/api/             # Cloudflare Pages Functions backend API
|-- lib/                       # Shared browser API client
|-- scripts/                   # Catalog build, retrieval eval, verification
|-- types/                     # TypeScript definitions
|-- .github/workflows/         # CI and GitHub Pages deployment
`-- dist/                      # Production build output
```

## Roadmap / 路线图

| Stage | Status | Focus |
| --- | --- | --- |
| V0.1 Genesis | Done | Concept validation and first interactive demo |
| V0.5 Alpha | Done | Evolution tree and scoring model |
| V0.8 User System | Done | Authentication, profiles, badges, notifications |
| V0.9 Workflow | Done | Knowledge nodes, validation, fork, merge, comments |
| V1.0 Beta | In progress | Three-vault UX, Cross-Vault RAG contract, community evolution signals |
| V1.5 Agent Layer | Planned | AI-assisted knowledge extraction and SOP generation |
| V2.0 Governance | Planned | Community governance and decentralized contribution rules |

## Contributing / 参与贡献

Contributions are welcome from developers, designers, AI practitioners, educators, and researchers interested in better human-AI collaboration systems.

欢迎开发者、设计师、AI 实践者、教育者和研究者参与，共同探索更好的 Human-AI 协作系统。

1. Fork the repository.
2. Create a feature branch.
3. Commit focused changes.
4. Open a pull request with a clear explanation.

See [CONTRIBUTING.md](./CONTRIBUTING.md) for contribution details.

## License / 开源协议

This project is released under the [MIT License](./LICENSE).

---

<p align="center">
  <strong>AI Knowledge Bank</strong><br />
  <span>Build, validate, and evolve knowledge for the AI era.</span><br />
  <span>为 AI 时代构建、验证并演化知识。</span>
</p>

