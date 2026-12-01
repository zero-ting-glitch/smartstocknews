# SmartStock - 智慧农业信息聚合站

> 智慧农业的新玩法，一个站看全球

聚焦智慧农业（IoT / AI / 自动化 / 机器人在种植业与养殖业的应用）的新闻聚合站。RSS 仅作为发现入口，实际爬取完整文章页面，由 AI 进行评分、翻译、摘要和推荐，以自定义排版重新展示。

## 功能特性

- **全文爬取**：RSS + 列表页发现链接 → cheerio 爬取完整文章（文本 + 图片 + 作者），403 时自动回退 Playwright headless browser 绕过 Cloudflare
- **统一 AI 处理**：单次 DeepSeek API 调用完成评分 / 全文翻译 / 摘要 / 精选理由
- **多维度评分**：相关性、重要性、新颖性、可读性、可操作性（0-100）
- **预筛过滤**：按信源域分流——农业域走「技术词×农业词」，伴侣动物域走「技术词×伴侣动物词 + 硬排除」
- **跨源去重**：标题 Jaccard 相似度去重，避免同一文章重复入库
- **三域九频道**：畜牧业（猪禽/牛羊/水产）、种植业（大田/果蔬/园艺）、伴侣动物（猫犬/水族/异宠）
- **详情页**：精选理由、AI 摘要、全文中文翻译（中英切换）、原文链接
- **信源分级**：T1（官方一手）/ T1.5（行业权威）/ T2（综合媒体）
- **自动采集**：GitHub Actions 每周一 08:07 自动 + 手动触发，自动导出静态 JSON

## 技术栈

| 层级 | 技术 |
|------|------|
| 框架 | Next.js 16 (App Router) + TypeScript |
| 样式 | Tailwind CSS v4 + CSS 变量（亮色主题） |
| 数据库 | Prisma + SQLite（仅 CI 管线使用） |
| AI | DeepSeek API（openai SDK；默认 `deepseek-flash`，可由 `DEEPSEEK_MODEL` 覆盖；请求显式禁用 thinking） |
| 爬虫 | cheerio（HTML 解析）、rss-parser（RSS）、Playwright + Stealth（绕过 Cloudflare） |
| 部署 | GitHub Pages（静态导出 `output: 'export'`） |
| CI/CD | GitHub Actions |

## 目录结构

```
smartstock/
├── .claude/                # Claude Code 配置
├── .github/workflows/      # CI/CD
├── data/sources.json       # 信源配置
├── prisma/schema.prisma    # 数据库 schema
├── public/
│   ├── _headers            # 安全头（CSP、CORS）
│   └── data/               # 前端数据（items.json、items/{id}.json 等）
├── scripts/                # 数据管线 & 工具脚本
├── src/
│   ├── app/                # Next.js 页面
│   ├── components/         # React 组件
│   └── lib/                # 核心库
│       ├── collector/      # 数据采集
│       ├── processor/      # AI 处理
│       ├── data-types.ts   # API/RSS/MCP 共享类型
│       ├── data-loader.ts  # JSON 文件加载工具
│       ├── rss-builder.ts  # RSS 2.0 XML 生成器
│       └── ...             # sources.ts, db.ts, config.ts, utils.ts
├── .env.example
├── CLAUDE.md
├── README.md
├── SPEC.md
└── package.json
```

## 快速开始

### 环境要求

- Node.js 22+
- npm

### 安装

```bash
git clone https://github.com/zero-ting-glitch/smartstocknews.git
cd smartstocknews
npm install
```

### 配置

```bash
cp .env.example .env
# 编辑 .env，填入 DeepSeek API Key
# DEEPSEEK_MODEL 默认为 deepseek-flash，可按需覆盖
```

### 本地开发

```bash
npm run dev
# 访问 http://localhost:3000/smartstocknews/
```

### 本地预览（与线上一致的成品）

双击项目根目录的 `预览网站.bat`（或执行 `node scripts/preview-server.js`），
浏览器打开 http://localhost:8080/smartstocknews/ ——静态服务 `out/` 目录，所见即线上。

### 运行数据管线

```bash
# 初始化数据库
npx prisma generate
npx prisma db push

# 运行完整管线：采集 → 爬取 → AI处理 → 导出JSON
npx tsx scripts/run-pipeline.ts
```

### 构建

```bash
npm run build
# 静态文件输出到 out/ 目录
```

## AI 接入（规划中，尚未实现）

> 以下接口在规划中，**当前版本未上线**（线上 `rss/`、`api/` 端点尚不存在）。设计原则已定：所有接口长在同一个数据导出层上、只读不鉴权。现状数据可直接读 `public/data/*.json`（如 `https://zero-ting-glitch.github.io/smartstocknews/data/items.json`）。

规划中的 4 种接入方式：RSS 2.0 输出（`public/rss/`）、公开只读 REST API（`public/api/public/`）、MCP Server、Claude Code Skill。

## 数据管线

`scripts/run-pipeline.ts` 一键运行 5+ 个步骤：

```
[1/5]   同步信源    sources.json → SQLite（upsert）
[2/5]   采集 URL    RSS + 列表页爬取 → core/exclude 初始过滤 → 跨源标题去重 → 发现文章链接（403 时自动回退 headless browser）
[2.5]   修正日期    检测 publishedAt 与 scrapedAt 相差 < 5 分钟的文章，重置重新爬取
[3/5]   全文爬取    cheerio 解析 → 提取文本/图片/作者（域名级限速 2s，403 时回退 Playwright headless browser）
[3.5]   重评相关性  仅本轮新爬文章，用完整内容和 core/exclude 共享匹配器重新判断
[3.7]   域预筛      按信源域分流：农业域「技术+农业」、伴侣动物域「技术+伴侣动物+硬排除」，均阈值 ≥ 2
[4/5]   AI 处理     内容守卫（<100 字标记 needs_full_scrape 跳过）→ Stage 1 语义筛选 → Stage 2 评分+全文翻译+摘要+精选理由+频道分类
[4.5]   分类收敛    频道键由 AI 输出、`category` 由 taxonomy 推导；`species` 独立赋值，不再等于 subcategory
[5/5]   导出 JSON   仅公开 isRelevant=true 且通过基础展示门禁的文章 → 增量合并 + 按频道导出 + 精选 + 热点 + 统计 + 频道规模
                    精选 isFeatured 只从完整分析文章中选择，并在导出阶段按「域 + tier」分组重算
                    首页只读 featured-items.json；stats.json 内含 domains 分域统计
```

### 预筛过滤（Step 3.7）

AI 处理前进行关键词预筛，降低成本：
- 关键词分两组：`TECH_KEYWORDS`（技术）+ `AG_KEYWORDS`（农业）
- 必须每组至少命中 1 个，总命中 ≥ 2 才进入 AI 处理（阈值从 3 降到 2）
- **按信源域分流**（v2）：`defaultCategory === 'companion'` 的信源走伴侣动物判据（技术词 × 伴侣动物词 + 硬排除），其余走农业判据。伴侣动物域不复用 `AG_KEYWORDS`，否则 breeding / field 等词会把宠物文章误判为农业内容
- 支持中英文关键词（覆盖 agri.cn 中文源）
- **歧义词处理**：对多义词（如 `layer`、`traceability`）维护负面上下文正则列表，匹配负面模式时排除
- **共享匹配器**：初始 core/exclude 过滤、Step 3.5 和 Step 3.7 统一使用 `matchKeyword`；CJK 关键词按子串匹配，纯 ASCII 且长度 ≤ 5 的短词使用 `\b` 词边界，其余长词按子串匹配，构造正则前转义关键词；阈值和词表不变
- 被拒 item 标记 `isRelevant: false, techTags: 'pre_filter_rejected'`

### AI 处理（Step 4）

两级处理，节省 token：

- **Stage 1 语义筛选**：轻量 API 调用（title + 前 1500 字，max_tokens=200），判断是否与智慧农业/畜牧语义相关。API 失败时默认通过。
- **Stage 2 完整分析**：仅筛选通过的文章进入：
  - 五维评分（relevance / importance / novelty / readability / actionability）
  - 中文标题和摘要（100-150 字）
  - 全文中文翻译（完整翻译所有段落）
  - 精选理由（1-2 句推荐语）
  - 频道分类（swine-poultry / cattle-sheep / aquaculture / field / fruit / horticulture / dog-cat / aquatics / exotic / general）与物种标签（pig / poultry / cattle / sheep / aqua-freshwater / aqua-marine / dog / cat / reptile / bird / small-mammal / fish）

分类字段分三层，各管一件事（详见 `src/lib/taxonomy.ts`）：`category`（域，代码由频道推导）/ `subcategory`（频道键，决定路由与导出文件）/ `species`（卡片标签，AI 独立输出）。**AI 永远不判 `category`。**

最终质量分 = 五维平均分 × 信源权重 + 多源验证加分

### AI 完成判定与两级门禁（Step 5）

- **补跑判定**：`hasCompleteAiAnalysis` / `needsAiAnalysis` 仍严格要求 `aiScores` 可解析且含完整五维分，以及 `titleZh`、`summaryZh`、`category`、`subcategory`、`featuredReason` 均非空；`'{}'`、坏 JSON 或缺任一维度都视为未完成。
- **基础展示门禁**：在 `isRelevant=true` 候选中，`isExportableItem` 要求中文标题和摘要非空；普通源另需至少 100 字的当前可用正文，微信公众号等元数据源豁免正文长度。五维分、分类或推荐理由缺失不阻止普通导出。门禁直接检查当前正文，不依赖历史 `needs_full_scrape` 标签。
- **精选门禁**：只从通过 `hasCompleteAiAnalysis` 的文章中选择精选，再按质量分阈值和 tier 内百分位重算；缺推荐理由可以普通展示，但不能精选。
- **热点门禁**：`parseAiScores` 必须得到有效五维分，但不要求推荐理由；无有效五维分时 `heatScore=0`、`isHot=false`。

## 信源体系

### 当前 39 个信源

**种植/综合信源（19 个）**

| 信源 | 方向 | 采集方式 | 等级 |
|------|------|----------|------|
| PrecisionAg | 精准农业 | RSS | T1 |
| Future Farming | 农业机器人/自动化 | RSS | T1 |
| Global Ag Tech Initiative | 农业科技创新 | RSS | T1 |
| Greenhouse Grower | 温室/设施农业 | RSS | T1.5 |
| Fresh Plaza | 农产品供应链 | RSS | T2 |
| AgFunderNews | 农业科技投资 | 列表页 | T1 |
| Agri-Pulse | 农业政策+技术 | 列表页 | T1 |
| 中国农业农村信息网-智慧农业 | 中国智慧农业 | 列表页 | T1 |
| 中国农业农村信息网-信息化 | 中国农业信息化 | 列表页 | T1 |
| AGRIVI | 农业管理软件/数字农业 | RSS | T1.5 |
| AgriTech New Zealand | 新西兰农业科技创新 | RSS | T1.5 |
| Farm Progress | 美国大田/精准农业 | RSS | T1.5 |
| Vertical Farm Daily | 垂直农场/室内种植 | RSS | T1.5 |
| HortiDaily | 园艺日报/温室设施 | RSS | T1.5 |
| 绿水智慧农业 | 中国智慧农业 | RSS (微信) | T1 |
| DJI大疆农业 | 农业无人机 | RSS (微信) | T1 |
| 中环易达 | 设施园艺 | RSS (微信) | T1 |
| 数字农业 Insights | 农业科技投资/趋势 | RSS (微信) | T1 |
| 智慧水产 | 智慧渔业 | RSS (微信) | T1.5 |

**畜牧信源（18 个）**

| 信源 | 方向 | 采集方式 | 等级 |
|------|------|----------|------|
| National Hog Farmer | 养猪技术 | RSS | T1.5 |
| Pork.org | 猪业协会 | RSS | T1 |
| Beef Magazine | 肉牛养殖 | RSS | T1.5 |
| Poultry Times | 禽业 | RSS | T1.5 |
| MEAT+POULTRY | 肉禽加工 | RSS | T1.5 |
| Feedstuffs | 饲料营养 | RSS | T1.5 |
| The Pig Site | 养猪技术 | RSS | T1.5 |
| The Cattle Site | 养牛技术 | RSS | T1.5 |
| The Poultry Site | 养禽技术 | RSS | T1.5 |
| Pig Progress | 养猪进展 | RSS | T1.5 |
| Poultry World | 全球禽业 | RSS | T1.5 |
| Nedap | 畜牧物联网设备 | RSS | T1 |
| Lely | 挤奶/饲喂机器人 | RSS | T1 |
| DeLaval | 牧场自动化设备 | RSS | T1 |
| 中国畜牧业协会 | 中国畜牧政策/行业 | RSS | T1 |
| 中科智牧 | 中国智慧畜牧 | RSS | T1.5 |
| 精讯畅通 | 农业物联网设备 | RSS | T1.5 |
| Agriland | 爱尔兰畜牧+农机 | RSS | T1.5 |

**伴侣动物信源（2 个）**

| 信源 | 方向 | 采集方式 | 等级 |
|------|------|----------|------|
| TechCrunch Pet Tech | 宠物科技创业/智能硬件 | RSS | T2 |
| Petfood Industry | 宠粮产线自动化与检测设备 | RSS | T1.5 |

> 伴侣动物垂媒极度稀缺：实测 `globalpetindustry`（Cloudflare 403）、`petbusiness`/`petproductnews`（域名无响应）、`chongyejia`（已改版无文章列表）均不可用。当前只上两个通过验证的源，产出量偏低是已知状态，扩源见 SPEC 12 章。

### 信源配置

信源配置在 `data/sources.json`，支持两种采集方式：

- **RSS**：设置 `rssUrl`，管线自动解析 feed
- **列表页爬取**：设置 `scrapeType: "listing_page"` + `listUrl` + `scrapeConfig`（CSS 选择器）

## 部署

### 自动部署

- Push to `master` → GitHub Actions 自动构建 → 部署到 GitHub Pages
- 手动触发采集（或每周一 08:07 自动）：GitHub Actions → "采集 + AI处理 + 导出" → Run workflow
- 采集完成后自动提交 `public/data/` 和 `dev.db`（CI 持久化数据库，采集前播种 `prisma/dev.db`、提交前回写）

### 线上地址

https://zero-ting-glitch.github.io/smartstocknews/

## 安全

- SSRF 防护：URL 协议校验 + 私有 IP 拦截 + DNS 解析后 IP 校验
- XSS 防护：React 自动转义 + 外链协议校验 + contentHtml 净化
- 安全头：CSP、X-Frame-Options: DENY、X-Content-Type-Options: nosniff
- GitHub Actions：全部 action 锁定到 commit SHA
- 密钥管理：API Key 仅通过环境变量 / GitHub Secrets 传递，不进代码

## License

Private - 仅限个人使用
