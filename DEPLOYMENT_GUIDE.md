# 🚀 AI Knowledge Bank 部署上线指南

当前版本是**只读站点**：静态前端 + Cloudflare Pages Functions 只读 API。
API 只提供检索与读取，不写数据库、不需要登录，因此**无需配置任何密钥**。

## 📋 部署前准备

### 1. 检查文件完整性

- ✅ `functions/api/[[path]].js` — 只读 API（健康检查、三库列表、节点详情、跨库检索）
- ✅ `data/db.json` — 目录数据源；改动后运行 `npm run catalog:build` 重新生成 `data/catalog.local.json`（API 数据源）
- ✅ `assets/`、`index.html`、四个库页 — 前端
- ✅ `.github/workflows/` — CI 与 GitHub Pages 部署

### 2. 本地验证

```bash
npm ci
npm run check:text
npm run lint
npm test
npm run build
npm run check:dist
```

---

## 🌐 部署方案 (二选一)

### 方案 A: Cloudflare Pages (推荐 ⭐⭐⭐⭐⭐)

**优点**: 静态前端和 `/api/*` 后端接口在同一域名下运行，是唯一能真正提供 API 的方案。

#### 步骤

1. **推送代码到 GitHub**

   ```bash
   git push origin main
   ```

2. **构建项目**

   ```bash
   npm install
   npm run check:text
   npm run lint
   npm run build
   ```

3. **部署到 Cloudflare Pages**

   ```bash
   npx wrangler pages deploy dist --project-name aiknowledgebank --branch main --commit-dirty=true
   ```

4. **环境变量（全部可选）**

   API 是只读的，默认无需任何环境变量。只有在需要收紧 CORS 或自定义运行标签时才配置：

   - `API_ALLOWED_ORIGINS` — 逗号分隔的浏览器来源白名单
   - `API_RUNTIME` — `/api/health` 返回的运行标签

5. **验证接口**

   - `https://aiknowledgebank.pages.dev/api/health` — 应返回 `"mode": "read-only"`
   - `https://aiknowledgebank.pages.dev/api/vaults` — 应返回 `"source": "snapshot"` 与三库分组（knowledge 3 / tools 29 / cases 3）
   - 搜索示例：`https://aiknowledgebank.pages.dev/api/search?q=marketing&locale=zh`
   - 无命中查询必须返回空结果集（不要把「没有匹配」当成接口故障）

---

### 方案 B: GitHub Pages (静态镜像 ⭐⭐⭐)

**优点**: 无需额外账户、完全免费。
**限制**: GitHub Pages 不运行 `/api/*`，页面会自动调用 Cloudflare Pages API，失败时回退到内置演示数据。

#### 步骤

1. 推送代码到 GitHub（`.github/workflows/deploy.yml` 在 push 到 `main` 时自动构建并上传 `./dist`）

2. 启用 GitHub Pages

   - 进入仓库 → **Settings** → **Pages**
   - Source: 选择 **GitHub Actions**
   - 点击 **Save**

3. 等待 1-2 分钟

   - 获得链接：`https://YOUR_USERNAME.github.io/AI-Knowledge-Bank/`

> 不要把 Source 设为「Deploy from a branch / root」：那样会直接发布源码目录，
> 把 `data/`、测试和未构建的脚本一起上线。必须走 Actions 上传 `dist`。

---

## 🔧 部署后验证

- [ ] 打开部署链接，首页正常渲染
- [ ] `/api/health` 返回 `mode: read-only`
- [ ] `/api/vaults` 返回三库分组与 `stats`
- [ ] `/api/search?q=模型&locale=zh` 返回命中结果
- [ ] `/api/search?q=zzzzqqqq` 返回空结果集与「暂时没有匹配到跨库路径」
- [ ] 三库子页可以筛选、打开节点详情
- [ ] 移动端响应式布局正常

---

## 🎯 生产环境优化建议

### 安全性

- [ ] 配置 CSP 头（`public/_headers` 会在构建时复制到 `dist` 根目录，Cloudflare Pages 据此生效）
- [ ] 启用 HTTPS（Cloudflare / GitHub Pages 默认开启）
- [ ] 限制 API 调用频率（handler 内置 60 次/分/IP 限流）

### 性能

- [ ] 配置浏览器缓存策略
- [ ] 压缩 HTML/CSS/JS（Vite 构建默认产出压缩产物）
- [ ] 使用懒加载优化首屏

### 监控

- [ ] 集成 Google Analytics 或 Plausible
- [ ] 设置错误追踪 (Sentry)
- [ ] 配置 Uptime 监控 (UptimeRobot)

---

## 🆘 常见问题排查

### Q: 部署后页面空白

**A**: 打开浏览器开发者工具 (F12) 查看 Console 错误。

- 如果是 404 错误：确认文件路径大小写敏感
- 如果是 CORS 错误：确认部署域名在 `API_ALLOWED_ORIGINS` 白名单里

### Q: 搜索总是返回结果，哪怕查询完全无关

**A**: 这是旧版本的缺陷（会用不相关节点补位并生成编造的推荐结论）。
当前版本只对**空查询**补足三库覆盖；带查询且无命中时返回空结果集。
如果仍看到这个现象，说明部署的是旧代码。

### Q: 首页显示「只读快照」

**A**: 正常。当前 API 服务的是只读快照（`source: snapshot`），没有实时数据库。
首页的连接状态指示器会如实显示数据来源（只读快照），不应把它理解为故障。

---

## 📊 部署检查清单

```markdown
- [ ] 代码已推送到 GitHub
- [ ] `npm run check:text` 通过
- [ ] `npm run lint` 通过
- [ ] `npm test` 通过
- [ ] `npm run build` 与 `npm run check:dist` 通过
- [ ] Cloudflare Pages 部署成功
- [ ] GitHub Pages 静态镜像部署成功（可选）
- [ ] `/api/health` 返回 `mode: read-only`
- [ ] 无命中查询返回空结果集
- [ ] 移动端适配测试通过
- [ ] 自定义域名已绑定 (可选)
```

---

## 🎉 恭喜上线！

现在您可以将部署链接分享给朋友、同事或社区成员，开始收集真实用户反馈！

**下一步建议**:

1. 添加分析追踪了解用户行为
2. 收集用户反馈迭代产品
3. 规划写入能力（贡献、验证、分叉）——需要先决定数据存储方案

如有任何问题，欢迎查阅文档或提交 Issue！
