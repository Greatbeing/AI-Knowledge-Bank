# 本地轻量数据层

目标：不依赖云账号，在本地把「三库 + 读写 API」跑起来，验证产品形态。
线上版本是**只读**的（见 `README.md`）；本文件描述的是仅供本地开发的数据层。

## 运行

```bash
npm run pages:generate   # 生成四库页（knowledge/tools/cases/community.html，gitignored）
npm run dev:local        # = node server/dev-server.mjs   → http://127.0.0.1:4319
```

四库页由 `scripts/build-vault-pages.mjs` 从单一模板生成，不要直接编辑生成文件，
改模板或 `PAGES` 配置后重新运行上面的生成命令。`npm run dev` / `npm run build`
和测试前置都会自动生成。

打开首页即可看到三库计数是真实数字、条目是真实方法。

## 数据

- 存储：`data/db.json`（`nodes` / `signals`），零依赖，随改随存。
- 种子：9 条**真实方法**（知识 3 / 工具 3 / 案例 3），非虚构 demo。

## 接口

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/api/health` | 健康：`source=local`、可达、节点/信号计数 |
| GET | `/api/vaults` | 三库分组 + 统计（`source: "local"`） |
| GET | `/api/vaults/:id` | 单节点 |
| GET | `/api/nodes?status=` | 节点列表（可按 `pending`/`validated` 过滤） |
| GET | `/api/search?q=&limit=` | 跨三库检索 |
| GET | `/api/catalog?q=&vault=&kind=&limit=&cursor=` | 扁平分页目录（与线上同契约，`kind` 缺失时回落 `vault_type`） |
| GET | `/api/catalog/:id` | 单条目录项 |
| GET | `/api/leaderboard` | 按贡献者统计信号数 |
| POST | `/api/community-signals` | 记录验证/使用/分叉/争议信号 |
| POST | `/api/nodes` | 提交新节点（进入 `pending` 审核） |
| POST | `/api/nodes/:id/validate` | 审核：`{decision:"approve"|"reject"}` |

前端（`index.html` / `assets/vault-page.js`）支持 `source: "local"` 作为真实数据源。

## 贡献 / 审核界面

本地启动后打开 **http://127.0.0.1:4319/contribute.html**：

- 左侧表单：选择库类型 → 填标题/摘要/标签/出处 → 提交，进入 `pending`；
- 右侧列表：展示待审节点，「通过 ✓ / 驳回 ✕」一键审核；
- 审核通过后节点进入公开三库。

## 与线上 API 的差异（已知）

线上 `functions/api/[[path]].js` 是只读的，没有 `/api/nodes`、`/api/nodes/:id/validate`、
`/api/leaderboard`、`/api/community-signals`，也没有鉴权与限流。
本文件描述的写入能力**只存在于本地**，不会出现在任何线上部署里。

如果要在线上恢复写入能力，先决定存储方案（Cloudflare D1 是当前首选），再补齐鉴权与限流。

## 状态

- ✅ 本地读：health / vaults / search / leaderboard
- ✅ 本地写：提交节点 → 审核通过 → 入库
- ✅ 首页接真实数据渲染（计数 3/3/3、卡片「实时数据: 本地库」）
- ✅ 贡献/审核界面 `contribute.html`（提交→待审→通过→入库全链路可点用）
- ⏳ 线上后端——静态托管本身无后端；线上目前是只读快照
