# SmartStock 需求规格说明书

## 1. 产品概述

- **名称**：SmartStock
- **定位**：智慧农业信息聚合站，聚焦技术应用、新模式、新玩法
- **Slogan**：智慧农业的新玩法，一个站看全球
- **参考**：AIHOT (aihot.virxact.com)
- **部署**：GitHub Pages（静态导出）

## 2. 内容边界

### 做
- IoT、AI、自动化、精准饲喂、环境监控、数字孪生、溯源、机器人、可穿戴设备等技术在**养殖业**的应用
- 同类技术在**种植业**（大田、果蔬、园艺/温室）的应用

### 不做
- 行情价格、单纯疫病防治、非技术类新闻

## 3. 频道体系

### 物种频道

| 频道 | 路径 | 说明 |
|------|------|------|
| 主页 | `/` | 今日热点 + 精选时间线 |
| 猪业 | `/pig` | 猪业智养频道 |
| 禽业 | `/poultry` | 禽业智养频道 |
| 牛业 | `/cattle` | 牛业智养频道 |
| 羊业 | `/sheep` | 羊业智养频道 |
| 大田 | `/field` | 大田作物（玉米/小麦/大豆/水稻） |
| 果蔬 | `/fruit` | 果蔬种植 |
| 园艺 | `/horticulture` | 温室/花卉/苗圃 |
| 全部 | `/all` | 全部动态（多维筛选） |
| 详情 | `/detail?id=xxx` | 文章详情页 |
| 关于 | `/about` | 关于页面 |

## 4. 信源体系

### 分级

| 等级 | 定义 | 权重 |
|------|------|------|
| T1 | 官方/学术一手 | 1.0 |
| T1.5 | 行业权威媒体 | 0.7 |
| T2 | 综合媒体/KOL | 0.4 |

### 当前 37 个信源

**种植/综合信源（19 个）**

| 信源 | 物种 | 采集方式 | 等级 |
|------|------|----------|------|
| PrecisionAg | 综合 | RSS | T1 |
| Future Farming | 综合 | RSS | T1 |
| Global Ag Tech Initiative | 综合 | RSS | T1 |
| Greenhouse Grower | 园艺 | RSS | T1.5 |
| Fresh Plaza | 果蔬 | RSS | T2 |
| AgFunderNews | 综合 | 列表页爬取 | T1 |
| Agri-Pulse | 综合 | 列表页爬取 | T1 |
| 中国农业农村信息网-智慧农业 | 综合 | 列表页爬取 | T1 |
| 中国农业农村信息网-信息化 | 综合 | 列表页爬取 | T1 |
| AGRIVI | 综合 | RSS | T1.5 |
| AgriTech New Zealand | 综合 | RSS | T1.5 |
| Farm Progress | 综合 | RSS | T1.5 |
| Vertical Farm Daily | 园艺 | RSS | T1.5 |
| HortiDaily | 园艺 | RSS | T1.5 |
| 绿水智慧农业 (公众号) | 综合 | RSS (wechat-download-api) | T1 |
| DJI大疆农业 (公众号) | 综合 | RSS (wechat-download-api) | T1 |
| 中环易达 (公众号) | 园艺 | RSS (wechat-download-api) | T1 |
| 数字农业 Insights (公众号) | 综合 | RSS (wechat-download-api) | T1 |
| 智慧水产 (公众号) | 综合 | RSS (wechat-download-api) | T1.5 |

**畜牧信源（18 个）**

| 信源 | 物种 | 采集方式 | 等级 |
|------|------|----------|------|
| National Hog Farmer | 猪业 | RSS | T1.5 |
| Pork.org | 猪业 | RSS | T1 |
| Beef Magazine | 牛业 | RSS | T1.5 |
| Poultry Times | 禽业 | RSS | T1.5 |
| MEAT+POULTRY | 禽业 | RSS | T1.5 |
| Feedstuffs | 综合 | RSS | T1.5 |
| The Pig Site | 猪业 | RSS | T1.5 |
| The Cattle Site | 牛业 | RSS | T1.5 |
| The Poultry Site | 禽业 | RSS | T1.5 |
| Pig Progress | 猪业 | RSS | T1.5 |
| Poultry World | 禽业 | RSS | T1.5 |
| Nedap | 综合 | RSS | T1 |
| Lely | 综合 | RSS | T1 |
| DeLaval | 综合 | RSS | T1 |
| 中国畜牧业协会 | 综合 | RSS | T1 |
| 中科智牧 | 综合 | RSS | T1.5 |
| 精讯畅通 | 综合 | RSS | T1.5 |
| Agriland | 综合 | RSS | T1.5 |

### 采集方式

- **RSS**：配置 `rssUrl`，管线用 rss-parser 解析（403 时自动回退 Playwright headless browser 获取 XML）
- **列表页爬取**：配置 `scrapeType: "listing_page"` + `listUrl` + `scrapeConfig`（CSS 选择器），cheerio 爬取（403 时回退 Playwright）
- **反爬绕过**：Playwright + Stealth 插件，绕过 Cloudflare TLS 指纹 + JS challenge

### 过滤策略（三层）

1. **信源级别**：`sources.json` 各信源配置 `coreKeywords` / `excludeKeywords`，核心词命中且排除词未命中才通过
2. **管线预筛（Step 3.7）**：技术词 + 农业词双维度交叉匹配，每组至少 1 个，总命中 ≥ 2；包含歧义词处理 + 短词边界匹配；不通过标记 `pre_filter_rejected`
3. **AI 语义筛选（Step 4 Stage 1）**：轻量 API 判断是否与智慧农业/畜牧语义相关；不通过标记 `ai_rejected`，DB 保留但不导出

初始 core/exclude 过滤、Step 3.5 相关性再评估和 Step 3.7 统一使用共享 `matchKeyword`：含 CJK 的关键词按子串匹配，纯 ASCII 且长度 ≤ 5 的短词使用 `\b` 词边界，其余长词按子串匹配；构造正则前转义关键词。歧义词规则、阈值和词表不变。

## 5. 数据处理流程

### 管线步骤

```
[1/5]   同步信源    sources.json → SQLite Source 表（upsert）
[2/5]   采集 URL    RSS 解析 + 列表页爬取 → 发现文章链接 → core/exclude 共享匹配过滤 → Item 表（403 时自动回退浏览器）
[2.5]   修正日期    检测 publishedAt 与 scrapedAt 相差 < 5 分钟的文章，重置重新爬取
[3/5]   全文爬取    cheerio 解析每篇文章 → 提取文本/图片/作者/发表日期 → 写入 contentFull/images/author（403 时回退 Playwright）
[3.5]   重评相关性  仅本轮新爬文章，用完整内容和 core/exclude 共享匹配器重新判断
[3.7]   智慧农业预筛 技术+农业双维度共享匹配，阈值 ≥ 2（歧义词处理 + 短词边界匹配）
[4/5]   AI 处理     Stage 1 语义筛选 → Stage 2 五维评分+中文标题+摘要+全文翻译/语言检测跳过+精选理由+物种分类
[4.5]   修复 species 将 subcategory 同步到 species 字段
[5/5]   导出 JSON   仅公开 isRelevant=true 且通过基础展示门禁的文章 → 增量合并 → 列表 JSON + 详情 JSON + 热点 JSON + 统计 JSON + 按分类导出
                    → 精选另需完整 AI 分析；热点需有效五维分
                    → api/public/ 公开 REST API JSON（统一格式 + 分页 + 版本自检）
                    → rss/ RSS 2.0 XML（主 feed + 各品类子频道）
```

### AI 完成判定与两级门禁

- **补跑判定**：`hasCompleteAiAnalysis` / `needsAiAnalysis` 仍按完整分析标准执行。`aiScores` 必须可解析且包含完整五维分，`titleZh`、`summaryZh`、`category`、`subcategory`、`featuredReason` 均须非空；`'{}'`、坏 JSON 或缺任一维度都视为未完成。
- **基础展示门禁**：在 `isRelevant=true` 候选中，`isExportableItem` 要求 `titleZh`、`summaryZh` 非空；普通源另需至少 100 字的当前可用正文，微信公众号等元数据源豁免正文长度。`aiScores`、`category`、`subcategory`、`featuredReason` 缺失不阻止普通导出。门禁直接检查当前正文，不依赖历史 `needs_full_scrape` 标签。
- **精选门禁**：只从通过 `hasCompleteAiAnalysis` 的文章中选择精选，再按质量分阈值和 tier 内百分位重算；缺推荐理由可以普通展示，但不能精选。
- **热点门禁**：`parseAiScores` 必须得到有效五维分，但不要求推荐理由；无有效五维分时 `heatScore=0`、`isHot=false`。

### AI 评分维度

| 维度 | 说明 | 范围 |
|------|------|------|
| relevance | 与智慧畜牧（IoT/AI/自动化）的关联度 | 0-100 |
| importance | 对行业的影响程度 | 0-100 |
| novelty | 技术新颖性和创新程度 | 0-100 |
| readability | 内容可读性和信息密度 | 0-100 |
| actionability | 可操作性和实践参考价值 | 0-100 |

### 质量分计算

```
qualityScore = 五维平均分 × 信源权重 + min(多源数, 3) × 5
```

### 语言检测跳过翻译

2026-07-22 起，`analyzeItem` 自动判断内容语言：
- **含中文** → 跳过全文翻译（`translationZh`），`titleZh` 直接用原标题，保留评分+摘要+精选理由
- **纯英文** → 全流程（评分 + 全文翻译 + 标题翻译 + 摘要 + 精选理由）

- `isHot`：先要求 `parseAiScores` 得到有效五维分；无有效五维分时 `heatScore=0`、`isHot=false`。满足此前提后，热点阈值为 qualityScore >= 82 或 multiSourceCount >= 2；不要求推荐理由
  - 2026-07-21 调整：单源热点门槛 75→82；多源门槛 >=3 降为 >=2（为跨源去重生效后留口子）
- `isFeatured`：候选文章先通过 `hasCompleteAiAnalysis`，再满足**阈值 + tier 内百分位双条件**（导出阶段统一重算）；缺推荐理由可普通展示但不能精选
  - 阈值：T1 >= 75，T1.5 >= 65，T2 >= 80
  - 百分位：同 tier 内按 qualityScore 排序，T1 取前 40%，T1.5 取前 30%，T2 取前 15%
  - 2026-07-21 调整：旧阈值 T1=60 导致 T1 精选率 95%（精选泛滥），T1.5=70 导致精选率 0%（误杀）。新机制控制整体精选率 20-30%

## 6. 数据模型

### Source 表

| 字段 | 类型 | 说明 |
|------|------|------|
| id | String | 主键 |
| name | String | 英文名 |
| nameZh | String | 中文名 |
| url | String | 网站地址 |
| rssUrl | String? | RSS 地址 |
| tier | String | T1 / T1.5 / T2 |
| sourceType | String | 微信公众号 / 行业新闻站 / 技术博客 / 厂商官网 / 政府/协会/政策公告（默认"行业新闻站"） |
| category | String | 分类（livestock / crop / aggtech） |
| defaultSubcategory | String | 默认子类（pig/.../general） |
| scrapeType | String | "rss" / "listing_page" |
| listUrl | String? | 列表页 URL |
| scrapeConfig | String? | CSS 选择器配置（JSON） |
| isActive | Boolean | 是否启用 |
| lastFetched | DateTime? | 上次采集时间 |

### Item 表

| 字段 | 类型 | 说明 |
|------|------|------|
| id | String | 主键 |
| sourceId | String | 外键 |
| titleEn | String | 英文原标题 |
| url | String | 原文链接（唯一） |
| publishedAt | DateTime? | 发布时间（可能为 null） |
| contentHtml | String? | 原文 HTML |
| contentFull | String? | 纯文本全文（max ~10000 chars） |
| images | String? | 图片 URL 数组（JSON） |
| author | String? | 作者 |
| titleZh | String? | 中文标题 |
| summaryZh | String? | 中文摘要（150 字） |
| featuredReason | String? | 精选理由（1-2 句） |
| species | String | 物种标签 |
| category | String? | livestock / crop / aggtech |
| subcategory | String? | pig/poultry/cattle/sheep/field/fruit/horticulture/general |
| techTags | String | 技术标签（逗号分隔） |
| isRelevant | Boolean | 是否与智慧畜牧相关 |
| isHot | Boolean | 是否热点 |
| qualityScore | Float | 质量分 |
| aiScores | String? | AI 五维分数（JSON） |
| multiSourceCount | Int | 多源报道数 |
| scrapedAt | DateTime? | 全文爬取时间 |
| scrapeMethod | String? | rss / web_scrape |

### Feedback 表

| 字段 | 类型 | 说明 |
|------|------|------|
| id | String | 主键 |
| itemId | String | 外键 |
| rating | String | "up" / "down" |
| createdAt | DateTime | 创建时间 |

## 7. 前端设计

### 布局

- 三栏：侧边栏(180px) + 时间线(flex-1) + 右侧面板(300px)
- 侧边栏 `position: sticky`
- 按日期分组的时间线
- 响应式：手机隐藏侧边栏

### 新闻卡片

- 双语标题（中文翻译 + 英文原标题）
- 来源 + 等级 + 物种标签 + 精选标记 + 质量分
- 精选理由 / AI 推荐理由
- 链接到详情页 `/detail?id=xxx`

### 详情页

```
← 返回
[来源] [T1] [76] [精选]
中文标题
English Title
作者 · 日期 · 物种标签
━━ 精选理由（黄色背景）━━
━━ AI 摘要（蓝色背景）━━
━━ AI 翻译 / 原文切换 ━━
[文章图片]
[技术标签]
[阅读原文 →]
```

### 主题配色（亮色）

```css
--bg-main: #f8fafc;
--bg-surface: #ffffff;
--accent: #16a34a;
--text-primary: #1e293b;
--text-secondary: #64748b;
```

## 8. 安全

- SSRF 防护：URL 协议校验 + 私有 IP/IPv6/CGNAT 拦截 + DNS 解析后 IP 校验
- XSS 防护：React 自动转义 + 外链协议校验 + contentHtml 净化
- 安全头：CSP、X-Frame-Options: DENY、X-Content-Type-Options: nosniff
- GitHub Actions 全部锁定到 commit SHA
- API Key 仅通过环境变量传递

## 9. 环境变量

主管线、CI 采集和维护脚本默认使用 `deepseek-flash`，可通过 `DEEPSEEK_MODEL` 覆盖；现有 DeepSeek 请求显式设置 `thinking: { type: 'disabled' }`。

```bash
DATABASE_URL="file:./dev.db"
DEEPSEEK_API_KEY=sk-xxx
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-flash
ADMIN_TOKEN=xxx
```

## 10. 部署

- 静态导出：`npm run build` → `out/` 目录
- GitHub Pages：push to master 自动构建部署
- 采集：GitHub Actions 每周一 08:07 自动 + 手动触发，运行管线后自动提交 `public/data/` 和 `dev.db`（CI 持久化数据库，避免每周空库重跑；2026-08-24 起采集前播种 `prisma/dev.db`、提交前回写；skipContentScrape 源有三道防误伤门禁，详见 CLAUDE.md）
- Secret：`CFG_01`（DeepSeek API Key）

## 11. AI 接入接口（规划中，尚未实现）

> 以下为规划方案，当前版本未实现（线上 `rss/`、`api/` 端点尚不存在）。现状数据直接读 `public/data/*.json` 即可。

### 11.1 四种接入方式（规划）

| 接口 | 技术方案 | 数据源 | 适用场景 |
|------|---------|--------|---------|
| **RSS** | 构建时生成 RSS 2.0 XML → `public/rss/` | 同一次导出 | RSS 阅读器、传统聚合 |
| **REST API** | 构建时生成统一格式 JSON → `public/api/public/` | 同一次导出 | 程序化读取、AI Agent |
| **MCP Server** | `@modelcontextprotocol/sdk` → `scripts/mcp-server.ts` | 读取导出 JSON | MCP 客户端（Claude Desktop 等） |
| **Claude Code Skill** | `.claude/skills/smartstock.md` → `/smartstock` 命令 | 本地 JSON 或远程 API | Claude Code 内查询 |

### 11.2 设计原则

- **API 先行**：所有接口长在同一个数据导出层上，不重复造轮
- **薄 Skill**：Skill 是 API 的说明书，不装数据逻辑
- **只读安全**：不鉴权、不写数据、不索要凭据
- **渐进增强**：静态 JSON 零成本起步，云服务器可升级为动态 API
