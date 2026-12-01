# SmartStock - 智慧农业信息聚合站

## 项目简介

聚焦智慧农业（IoT/AI/自动化/机器人在种植业与养殖业的应用）与伴侣动物科技的新闻聚合站。中海外信源结合，按域/频道细分。RSS 仅作发现入口，实际爬取完整文章页面，AI 评分、全文翻译后以自定义排版展示。参考 AIHOT (aihot.virxact.com) 设计。

> **v2（2026-12-01）起为「三域九频道」结构**：畜牧业（猪禽 / 牛羊 / 水产）、种植业（大田 / 果蔬 / 园艺）、伴侣动物（猫犬 / 水族 / 异宠）。
> 分类体系的唯一来源是 `src/lib/taxonomy.ts`，新增品类只改这个文件，不要在各处另抄枚举。

## 目录结构

```
smartstock/
├── .claude/               # Claude Code 配置（仅 settings，无 skill）
├── .github/workflows/
│   ├── deploy.yml         # push to master → 构建 → GitHub Pages
│   └── collect.yml        # 每周一 08:07 自动 + 手动触发 → 采集+AI+导出 → 自动提交（public/data/ + dev.db）
├── data/
│   └── sources.json       # 信源配置
├── Docker/                # wechat-download-api 本地服务（gitignored，公众号 RSS 中转）
├── prisma/
│   ├── schema.prisma      # 数据库 schema
│   └── dev.db             # 本地工作库（gitignored）
├── public/                # 静态资源（构建后全量部署到 GitHub Pages）
│   ├── _headers           # 安全头（CSP、CORS 等）
│   └── data/              # 前端数据（items.json、items/{id}.json、hot-items.json 等）
├── scripts/               # 数据管线 & 工具脚本
│   ├── run-pipeline.ts    # 完整管线（5+步，内联导出已与 export-static 对齐）
│   ├── export-static.ts   # 独立导出（含增量合并 + 精选重算）
│   ├── preview-server.js  # 本地静态预览服务器（预览网站.bat 调用）
│   ├── resume-ai.ts       # 恢复中断的 AI 管线
│   ├── fix-articles.ts    # 补爬 + 重跑 AI
│   ├── reclassify.ts      # 存量重分类（只改 subcategory/species，不重跑评分翻译）
│   ├── import-wechat.ts   # 导入公众号历史文章
│   ├── cleanup-irrelevant.ts # AI 语义清理不相关文章
│   ├── clear-truncated.ts # 清除截断翻译
│   ├── seed-sources.ts    # 信源初始化
│   ├── check-items.ts     # 数据检查
│   └── backfill-multi-source.ts # 补填多源计数
├── src/
│   ├── app/               # Next.js App Router 页面（静态导出）
│   │   ├── page.tsx       # 主页（精选，按大类 tab，SSG 注入数据）
│   │   ├── detail/        # 文章详情页（query param 路由）
│   │   ├── swine-poultry|cattle-sheep|aquaculture/  # 畜牧业频道
│   │   ├── field|fruit|horticulture/               # 种植业频道
│   │   ├── dog-cat|aquatics|exotic/                # 伴侣动物频道
│   │   ├── all/           # 全部动态
│   │   └── about/         # 关于页面
│   ├── components/        # React UI 组件（ListPageClient / ChannelPage / Timeline 等）
│   └── lib/
│       ├── taxonomy.ts    # ★ 域/频道/物种三层唯一来源（频道表、筛选 chips、旧键映射）
│       ├── pipeline/      # 管线通用模块（classify 分类收敛、keyword-match、content 门禁…）
│       ├── collector/     # 数据采集（爬虫、RSS 解析、过滤去重）
│       ├── processor/     # AI 处理（评分、精选计算、质量分）
│       ├── static-data.ts # SSG 数据注入（构建时读 public/data，仅 Server Component 用）
│       ├── sources.ts     # 信源配置加载
│       ├── db.ts          # Prisma 客户端单例
│       ├── config.ts      # BASE_PATH 等前端配置
│       └── utils.ts       # formatTime、speciesNames、speciesColors、sourceTypeEmoji
├── dev.db                 # CI 持久化数据库（已入库，每周随采集回传）
├── 预览网站.bat            # 双击预览（静态服务 out/，与线上一致）
├── HANDOFF.md             # 统一交接文档（gitignored，本地）
├── .env.example
├── CLAUDE.md
├── README.md
├── SPEC.md
├── next.config.ts
├── package.json
└── tsconfig.json
```

## 命名规范

- 文件/目录名：kebab-case（`news-card.tsx`、`sources.json`）
- 组件文件：PascalCase（`NewsCard.tsx`）
- 函数/变量：camelCase（`collectAll`、`qualityScore`）
- 常量：UPPER_SNAKE_CASE（`SCORING_PROMPT`）
- 数据库字段：camelCase（`sourceId`、`titleZh`）
- 文件内容：优先中文注释，代码/变量名英文
- **API 导出**：`api/{访问级别}/`（`api/public/` 公开，未来可加 `api/internal/`）
- **RSS 输出**：`rss/{品类英文}.xml`（`rss/main.xml`、`rss/pig.xml`）
- **JSON 文件名**：kebab-case（`search-index.json`、`hot.json`）

## 技术栈

- Next.js 16 (App Router) + TypeScript + `output: 'export'` 静态导出
- Tailwind CSS v4 + CSS 变量（亮色主题）
- Prisma + SQLite（仅 CI 管线使用，本地开发也可用）
- DeepSeek API（统一调用评分+全文翻译+摘要+精选理由）
- 主管线、CI 采集和维护脚本默认使用 `deepseek-flash`，可由 `DEEPSEEK_MODEL` 覆盖；现有请求显式设置 `thinking: { type: 'disabled' }`，不依赖服务端默认行为
- cheerio（HTML 解析，全文爬取）
- rss-parser（RSS feed 解析）
- Playwright + Stealth 插件（Headless Browser，绕过 Cloudflare 反爬）
- Jina Reader API / Google Cache / Wayback Machine（全文抓取多层回退）
- 部署：GitHub Pages + GitHub Actions CI/CD

## 数据管线

```
[1/5] 同步信源      sources.json → SQLite（upsert）
[2/5] 采集 URL      RSS 解析 + 列表页爬取 → core/exclude 初始过滤 → 跨源标题去重 → 发现文章链接
                    RSS/列表页 403 时自动回退 headless browser
[2.5] 修正日期      检测 publishedAt 与 scrapedAt 相差 < 5 分钟的文章，重置重新爬取
[3/5] 全文爬取      cheerio 解析 → 提取文本/图片/作者/发表日期（已爬过跳过）
                    域名级限速（2s 间隔）防 429，403 时自动回退 Playwright headless browser
[3.5] 重评相关性    增量执行：仅本轮新爬文章，用完整内容和 core/exclude 共享匹配器重新判断（不再全表扫描）
[3.7] 域分流预筛    增量执行：仅本轮新爬文章；按 `source.defaultCategory` 分域
                    农业域：技术+农业双维度共享匹配，阈值 ≥ 2；伴侣动物域：独立词表（详见下方）
[4/5] AI 处理       ▸ 内容守卫：contentFull + contentHtml < 100 字 → 标记 needs_full_scrape，跳过 AI
                    ▸ Stage 1 语义筛选 → Stage 2 完整评分+翻译+频道&物种分类（prompt 按域切换）
[4.5] 修复 species  按频道 allowedSpecies 收敛物种标签（不再等于 subcategory）
[5/5] 导出 JSON     仅公开 isRelevant=true 且通过基础展示门禁的文章 → 增量合并 → 清理孤立 detail 文件
                    → items.json + featured-items.json + items/{id}.json + hot-items + stats（含 domains）
                    → 频道文件按 CHANNEL_KEYS 生成，旧键经 normalizeChannel 归位
                    → 精选 isFeatured 只从完整分析文章中选择，导出阶段按「域|tier」分别重算
```

### 管线完整性守卫（2026-07-22 加入）

Step 4 入口有内容完整性检查：如果 item 的 `contentFull` 和 `contentHtml` 都不足 100 字，则跳过 AI 处理，标记 `needs_full_scrape` 并重置爬取状态。防止只有标题的条目（产品页列表、空 RSS 条目）浪费 token 产出低质量评分。

### skipContentScrape 源门禁（2026-08-24 加入）

公众号等 `skipContentScrape` 源只有标题没有正文是设计如此，且 CI 访问不到本地微信服务。run-pipeline.ts 有三道门禁防止它们被误伤（8-24 曾因此被误降级 133 篇）：①"无正文重置"排除；②Step 3.5 相关性再评估跳过；③Step 3 全文爬取队列排除。任何新的"重置/重爬/再评估"机制都必须显式排除这类源。

恢复脚本 `resume-ai.ts` 同样启用此守卫。详情见 `docs/handoff-2026-07.md` 中的踩坑记录。

### 公众号标题摘要初筛、入选后补全文（2026-11-27）

本地 `Docker/wechat-download-api/.env` 设置 `RSS_FETCH_FULL_CONTENT=false`，RSS 轮询只保存标题、摘要、封面和链接，不再批量抓全文。主管线对这类源不作普通正文长度限制：先用标题/RSS 摘要执行 Stage 1 语义筛选，只有 `shouldInclude=true` 才调用本地 `POST /api/article` 补取正文，再执行 Stage 2 完整分析；AI 拒稿不会请求全文。

补取成功会保存 `contentFull`、`contentHtml`、`images`、`author`，并标记 `scrapeMethod='wechat_api'`。单次请求 45 秒超时、不自动重试，成功后等待 3 秒；失败则保留标题摘要模式继续分析，不重置 `scrapedAt`。上述三道 skipContentScrape 门禁继续保留。该按需接口依赖本机微信服务，CI 不能执行此补取。

**上游失效警告（2026-11-30 GitHub 核实）**：旧版 wechat-download-api 依赖的微信文章列表接口已被封禁，作者在原仓库 Issue #22/#23 明确确认 `200013 freq control` 代表当前方案无法使用，并非本地短期限流。不要再等待旧 RSS 轮询自行恢复或密集重试。按已知 URL 补单篇正文可能仍可用，但新文章发现必须切换到替代信源；优先隔离试用 WeWe RSS，未经验证不要直接迁移主管线。

### 翻译完整度保障

- `max_tokens: 16000`，覆盖绝大多数长文章
- Prompt 要求"完整翻译所有段落，不得截断"
- **截断续翻**：翻译以 `……`/`......` 结尾时，自动定位原文断点，翻译剩余部分拼接
- **截断清理**：Step 4 前置清除 < 200 字的明显废翻译（以省略号结尾），让管线重新生成
- **语言检测跳过翻译**（2026-07-22）：`analyzeItem` 自动判断内容是否含中文。含中文 → 跳过全文翻译（`translationZh`），`titleZh` 直接用原标题，保留评分+摘要+精选理由；纯英文 → 全流程翻译
- 详情页翻译支持 `**加粗**` markdown 语法渲染

### 发表时间修正

- RSS/列表页不再用 `new Date()` 作 publishedAt fallback，改为 null
- Step 3 爬虫提取真实发表日期（`extractDate`：time[datetime]、meta[property="article:published_time"] 等）
- Step 2.5 自动检测日期可疑文章（publishedAt 与 scrapedAt 相差 < 5 分钟），重置重新爬取
- 前端适配 null 日期：formatTime 显示 `--:--`，Timeline 归入"其他"组

### 预筛过滤（Step 3.7，按域分流）

先按 `source.defaultCategory` 判断文章属于哪个域，两个域各用一套词表，**互不复用**：

| 域 | 组成 | 判定 |
|---|---|---|
| 农业域（livestock / crop） | `TECH_KEYWORDS`（技术）+ `AG_KEYWORDS`（农业） | 每组至少命中 1 个，总命中 ≥ 2 |
| 伴侣动物域（companion） | `PET_SUBJECT_KEYWORDS`（主体：犬猫/爬宠/水族…）+ `PET_TECH_KEYWORDS` / `TECH_KEYWORDS` | 必须命中主体 + 至少 1 个技术词；命中 `PET_HARD_EXCLUDE` 直接 0 分；命中 `PET_SOFT_EXCLUDE` 时必须同时有 `PET_STRONG_TECH_KEYWORDS` 才放行 |

- 伴侣动物域**绝不复用 `AG_KEYWORDS`**：`breeding`、`field`、`cattle` 会把宠物繁育、宠物场地当成农业
- 硬排除只挡"纯商品/纯服务/纯数据"（主粮、零食、药品、疫苗、殡葬），不挡品类——判据是"有没有技术主体"（见 SPEC 12.5）
- 支持中英文关键词；被拒 item 标记 `isRelevant: false, techTags: 'pre_filter_rejected'`
- **歧义词处理**（`AMBIGUOUS_KWS`）：对多义词（如 `layer`、`traceability`）维护负面上下文正则列表，命中歧义词时检查是否匹配负面模式，匹配则排除
- **共享匹配器**：初始 `coreKeywords` / `excludeKeywords` 过滤、Step 3.5、Step 3.7 统一使用 `matchKeyword`。含 CJK 的关键词按子串匹配；纯 ASCII 且长度 ≤ 5 的短词使用 `\b` 词边界，避免子串误匹配（如 `iot` 不匹配 `riot`）；其余长词按子串匹配。构造正则前转义关键词

### AI 语义筛选（Step 4 内置）

预筛（关键词匹配）通过的文章，仍可能语义上不相关。在 AI 完整处理前增加一级轻量语义筛选：

- **Stage 1 筛选**：轻量 API 调用（title + 前 1500 字，max_tokens=200），判断是否与智慧农业/畜牧语义相关
- **Stage 2 完整分析**：仅筛选通过的文章进入五维评分 + 全文翻译 + 摘要 + 精选理由
- 筛选失败标记 `isRelevant: false, techTags: 'ai_rejected'`，DB 保留但不导出（前端完全不可见）
- API 失败时默认通过，避免意外丢失文章

**筛选 prompt 设计要点**：
- "相关"示例覆盖畜牧科技（自动饲喂、机器人挤奶、育种基因、健康监测、疾病检测等）和种植科技（精准农业、无人机、温室自动化等），避免偏科
- "不相关"范围精准，不误杀畜牧技术文章（如 meat processing 涉及 automation 应保留）
- Stage 1 不通过则不调用 Stage 2，节省 token（被拒文章只消耗 ~200 token）

### AI 完成判定与两级门禁

- **补跑判定**：`hasCompleteAiAnalysis` / `needsAiAnalysis` 仍按完整分析标准执行。`aiScores` 必须可解析且包含完整五维分，`titleZh`、`summaryZh`、`category`、`subcategory`、`featuredReason` 均须非空；`'{}'`、坏 JSON 或缺任一维度都视为未完成。
- **基础展示门禁**：在 `isRelevant=true` 候选中，`isExportableItem` 要求 `titleZh`、`summaryZh` 非空；普通源另需至少 100 字的当前可用正文，微信公众号等元数据源豁免正文长度。`aiScores`、`category`、`subcategory`、`featuredReason` 缺失不阻止普通导出。门禁直接检查当前正文，不依赖历史 `needs_full_scrape` 标签。
- **精选门禁**：只从通过 `hasCompleteAiAnalysis` 的文章中选择精选，再按质量分阈值和 tier 内百分位重算；缺推荐理由可以普通展示，但不能精选。
- **热点门禁**：`parseAiScores` 必须得到有效五维分，但不要求推荐理由；无有效五维分时 `heatScore=0`、`isHot=false`。

### AI 分类（Step 4 内置）

`analyzeItem` 的 prompt 要求 AI 输出 **`channel`（频道键）+ `species`（物种标签）**，域（category）一律由 `domainOfChannel()` 推导，**AI 不参与判断域**（分层判断会让错分变成"物种对了、大类错了"这种更难查的 bug）。

- 频道键（10 个，含兜底）：`swine-poultry` / `cattle-sheep` / `aquaculture` / `field` / `fruit` / `horticulture` / `dog-cat` / `aquatics` / `exotic` / `general`
- **强制分类原则**："不要轻易选 general"，仅当确属多品类或完全无法归入时才选
- 物种标签必须落在该频道的 `allowedSpecies` 内，越界由 `normalizeSpecies()` 丢弃并回退（如牛羊频道返回 `dog` → 收敛为 `cattle`）
- 分类收敛顺序：AI 返回的合法频道 > 信源 `defaultSubcategory` > 关键词兜底（`src/lib/pipeline/classify.ts`，`run-pipeline` / `resume-ai` / `fix-articles` 共用这一份）
- 分类不精准时，优化 prompt 中各类别的示例描述，**不要改枚举**——枚举只在 `taxonomy.ts`

### 跨源标题去重（Step 2 内置）

- 标题归一化后计算 Jaccard 相似度
- 相似度 ≥ 0.6 视为重复，跳过入库
- 防止同一文章在多个信源重复出现

### 爬虫选择器

默认选择器按优先级尝试（第一个匹配 > 200 字的生效）：
`article .entry-content` → `article .post-content` → `.article-body` → `.story-body` → `.article-content` → `.article-page` → `.post-body` → `.entry-content` → `.post-content` → `article` → `main`

特殊站点可在 `sources.json` 的 `scrapeConfig` 中配置 `contentSelector`、`dateSelector`、`authorSelector` 等。

**爬虫反封措施（5 层回退链）**：
1. **直接 fetch**：Chrome UA + 完整浏览器特征头（Sec-Fetch-*, Accept-Encoding 等），绕过基础 bot 检测
2. **Playwright + Stealth**：fetch 失败时自动回退到 headless browser（真正的 Chrome，绕过 Cloudflare TLS 指纹 + JS challenge）
3. **Jina Reader**：`r.jina.ai/URL`，第三方全文提取服务，自带反爬
4. **Google Cache**：`webcache.googleusercontent.com`，谷歌缓存版本
5. **Wayback Machine**：`web.archive.org`，互联网档案馆存档

- 域名级限速（`DOMAIN_DELAY_MS = 2000ms`），同一域名请求间隔 ≥ 2 秒防 429
- 浏览器懒加载单例，管线结束自动关闭；RSS 解析失败时也走浏览器回退
- 任何一层成功即跳过后续层，日志标注使用了哪种方式

## 开发原则

1. **能用代码就不用 AI**：去重/权重/阈值判断全用代码，AI 只做语义评分
2. **信源比信息重要**：白名单制，T1/T1.5/T2 分级
3. **宁缺毋滥**：宁可少一个信源，也不放垃圾信源
4. **先建规范再动手**：新需求先写 SPEC.md，确认后再编码

## 安全规范

- API Key 仅通过环境变量 / GitHub Secrets 传递，绝不进代码
- SSRF 防护：URL 协议校验 + 私有 IP 拦截 + DNS 解析后 IP 校验
- 前端外链统一 `startsWith('http')` 校验 + `rel="noopener noreferrer"`
- contentHtml 导出前净化（移除 script/style/事件属性）
- GitHub Actions 全部锁定到 commit SHA
- 详情页 id 参数正则校验 `/^[a-zA-Z0-9_-]+$/`

## 环境变量

```bash
DATABASE_URL="file:./dev.db"
DEEPSEEK_API_KEY=sk-xxx
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-flash
ADMIN_TOKEN=xxx  # 采集触发鉴权（当前未启用 API 路由）
```

## AI 接入接口（规划中，尚未实现）

规划中的 4 种接入方式：RSS 2.0 输出（`public/rss/`）、公开只读 REST API（`public/api/public/`）、MCP Server（本地 stdio + 云端 SSE）、Claude Code Skill（`/smartstock` 命令）。

**当前版本均未实现**（线上 `rss/`、`api/` 端点 404，`scripts/mcp-server.ts` 等文件不存在）。现状数据直接读 `public/data/*.json` 即可。

## 常用命令

```bash
npm run dev              # 本地开发 → http://localhost:3000/smartstocknews/
npm run build            # 静态导出到 out/
node scripts/preview-server.js   # 本地预览 out/ → http://localhost:8080/smartstocknews/（或直接双击 预览网站.bat）
npx prisma generate      # 生成 Prisma 客户端
npx prisma db push       # 同步 schema 到 SQLite
npx prisma studio        # 可视化查看数据库
npx tsx scripts/run-pipeline.ts           # 运行完整管线
npx tsx scripts/export-static.ts          # 导出静态数据（含增量合并 + 精选重算）
npx tsx scripts/clear-truncated.ts        # 清除截断翻译（一次性）
npx tsx scripts/cleanup-irrelevant.ts     # AI 语义清理现有文章（一次性，需 DEEPSEEK_API_KEY）
npx tsx scripts/import-wechat.ts          # 导入公众号历史文章（5 月至今，含关键词预筛）
npx tsx scripts/resume-ai.ts             # 恢复中断的 AI 管线（预筛 → AI 评分+翻译 → 导出）
npx tsx scripts/fix-articles.ts          # 补爬+重跑 AI（针对缺正文就已 AI 处理的文章）
```

## 部署

- 线上地址：https://zero-ting-glitch.github.io/smartstocknews/
- GitHub 仓库：https://github.com/zero-ting-glitch/smartstocknews
- 推送到 master 自动触发构建和部署
- 采集工作流：GitHub Actions 每周一 08:07 自动运行 + 手动触发，运行管线后自动提交 `public/data/` 和 `dev.db`（CI 持久化数据库，2026-08-18 起入库，避免每周空库重跑；2026-08-24 修正：采集前 `cp dev.db prisma/dev.db` 播种、提交前回写，因为管线实际读写 `prisma/dev.db`）
- 本地预览成品：双击 `预览网站.bat`（静态服务 out/，端口 8080）
- Secret 名称：`CFG_01`（DeepSeek API Key）

## 域与频道

三层结构：**域（category，精选计算与导航分组的单元）→ 频道（subcategory，决定路由与导出文件名）→ 物种标签（species，卡片上的小色标）**。全部定义在 `src/lib/taxonomy.ts`。

| 域 | 频道 | 路径 | subcategory | 物种标签 |
|---|---|---|---|---|
| 畜牧业 | 猪禽 | `/swine-poultry` | swine-poultry | pig, poultry |
| 畜牧业 | 牛羊 | `/cattle-sheep` | cattle-sheep | cattle, sheep |
| 畜牧业 | 水产 | `/aquaculture` | aquaculture | aqua-freshwater, aqua-marine |
| 种植业 | 大田 | `/field` | field | field |
| 种植业 | 果蔬 | `/fruit` | fruit | fruit |
| 种植业 | 园艺 | `/horticulture` | horticulture | horticulture |
| 伴侣动物 | 猫犬 | `/dog-cat` | dog-cat | dog, cat |
| 伴侣动物 | 水族 | `/aquatics` | aquatics | fish |
| 伴侣动物 | 异宠 | `/exotic` | exotic | reptile, bird, small-mammal |

- `general`（综合）不建路由、不进导航，文章只出现在 `/` 与 `/all`
- 频道内二级筛选（淡水/海水、犬/猫、爬宠/鸟/小宠）走 chips，**不建路由**
- 旧路由 `/pig` `/poultry` `/cattle` `/sheep` 已移除；历史数据的旧 subcategory 由 `normalizeChannel()` 归位（`pig→swine-poultry`、`cattle→cattle-sheep`）

### 精选与热点

- **精选按域分别计算**：分组键 `域|tier`，各组取自己的百分位（T1 30% / T1.5 20% / T2 15%），组内样本 < 10 时退回绝对阈值 80 且不设名额
- **「全部」= 各域精选的并集**，不独立计算，否则会出现"在全部里是精选、在自己域里不是"
- 精选只在导出阶段重算，不在 AI 阶段决定；改精选规则后**必须重跑导出**才生效
- 首页 chips 是大类（全部 / 畜牧业 / 种植业 / 伴侣动物 / 综合），「综合」仅在确有综合类精选时出现
- 热点 `isHot = qualityScore >= 82 || multiSourceCount >= 2`，48 小时热度窗口外自动出榜

## 信源体系

39 个信源配置（含 5 个微信公众号，通过 wechat-download-api 本地服务中转 RSS；另有 2 个伴侣动物域信源）。分 RSS 和列表页爬取两种方式。配置在 `data/sources.json`，`defaultCategory` 决定该源走哪套预筛词表。

| 等级 | 定义 | 质量分权重 |
|------|------|-----------|
| T1 | 官方一手/学术 | 1.0 |
| T1.5 | 行业权威媒体 | 0.7 |
| T2 | 综合媒体 | 0.4 |

**种植/综合信源（19 个）**：precisionagriculture、agfundernews、futurefarming、freshplaza、agri.cn（3 个中文源）、thepigsite、world-agriculture、agriculture、AGRIVI、AgriTech New Zealand、Farm Progress、Vertical Farm Daily、HortiDaily、绿水智慧农业（公众号）、DJI大疆农业（公众号）、中环易达（公众号）、数字农业 Insights（公众号）、智慧水产（公众号）

**畜牧信源（18 个）**：
- 传统行业媒体（6）：nationalhogfarmer、porkorg、beefmagazine、poultrytimes、meatpoultry、feedstuffs
- 行业技术媒体（5）：thepigsite、thecattlesite、thepoultrysite、pigprogress、poultryworld
- 设备厂商（3）：nedap、lely、delaval
- 中文信源（3）：caaa（中国畜牧业协会）、zkzhimu（中科智牧）、jxct（精讯畅通）
- 新增（1）：Agriland

**伴侣动物信源（2 个，`defaultCategory: "companion"`）**：TechCrunch Pet Tech（T2，标签页 RSS）、Petfood Industry（T1.5，标准 RSS，只收产线自动化/检测设备类，配方与原料被软排除挡掉）。

**已知短板**：宠物智能硬件几乎没有垂直媒体。2026-12-01 实测十余个候选站，只有上述两个可用（`petproductnews` / `petbusiness` 域名无响应，`petsafe` / `whisker` 无 feed，`globalpetindustry` 403 Cloudflare）。伴侣动物频道前几周大概率靠空态页撑着，扩源需要单独一轮工作。

**Cloudflare 封锁说明**：farmprogress 系（nationalhogfarmer、beefmagazine、poultrytimes、meatpoultry）及 feedstuffs、agfundernews 等站点被 Cloudflare 封锁。管线通过 Playwright + Stealth 插件（headless browser）自动回退绕过，403 时启动真实 Chrome 获取内容。feedstuffs 的 RSS XML 不规范（含 HTML 实体），目前仍无法解析。

## 详情页

- 路由：`/detail?id={articleId}`（静态导出，query param 路由）
- 翻译卡片显示条件：`contentFull` 或 `translationZh` 存在即显示
- 翻译中 `**加粗**` 语法渲染为实际粗体
- 有原文时可切换"显示中文"/"显示原文"；无原文时只显示翻译
- 发表时间：优先显示爬虫提取的真实日期，null 时不显示
- 数据来源：`public/data/items/{id}.json`（导出时含 contentFull、translationZh、images 等）
- **标签行**（`detail-meta`）：来源名称 → 信源类型（主题色）→ T1/T1.5/T2 → 质量分 → 精选 → 物种卡片，全部统一 padding/font-size/font-weight，视觉效果一致（2026-07-23 统一）
- **图片系统**（2026-07-20 重构）：
  - 三级分类：`decor`（URL 关键词+尺寸过滤）→ `small`（宽<420）→ `big`（宽≥420）
  - 5 种布局：hero（单张大图领衔）、duo（并排）、pin（品字形）、small-row（小图横排不拉伸）、masonry（双列瀑布流）
  - 首图穿插：翻译段落≥3 时，hero 图插入第 2 段后
  - Lightbox：点击放大，ESC/点背景关闭，背景模糊
  - **乐观渲染**：图片加载前直接显示，不阻塞；加载后渐进修正分类，裂图只隐藏自己不连坐

## 备选

- **更名待定**：`SmartFarm` 为备选站名（覆盖种植+养殖，更准确），暂不改动
