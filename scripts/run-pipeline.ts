/**
 * 一键运行完整数据管线：采集 → 全文爬取 → AI处理 → 导出JSON
 * 用法: npx tsx scripts/run-pipeline.ts
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { join } from 'path';
import { readFileSync } from 'fs';
import { scrapeArticle, scrapeListingPage, fetchWithBrowserRss, closeBrowser } from '../src/lib/collector/scraper';
import { calculateQualityScore, isHot } from '../src/lib/processor/calculator';
import { callDeepSeek, parseJson } from '../src/lib/ai/deepseek';
import { exportStaticData } from '../src/lib/export-static';
import { feedMetadata, isMetadataOnlySource, needsAiAnalysis, parsePublishedAt, shouldCollectSource } from '../src/lib/pipeline/content';
import { initialSourceHealth, type SourceHealth } from '../src/lib/pipeline/source-health';
import { recordSourceEvidence } from '../src/lib/pipeline/evidence';
import { matchKeyword } from '../src/lib/pipeline/keyword-match';
import { classifyItem } from '../src/lib/pipeline/classify';
import { normalizeSpecies } from '../src/lib/taxonomy';

const prisma = new PrismaClient();
const CONCURRENCY = 5;
const DELAY_MS = 100;
const DOMAIN_DELAY_MS = 2000; // 同域名请求间隔，防 429

// ========== 信源配置 ==========
function loadSources() {
  const raw = readFileSync(join(process.cwd(), 'data', 'sources.json'), 'utf-8');
  return JSON.parse(raw);
}

// ========== RSS 采集 ==========

/** 清理不规范的 XML：将 HTML 实体转为 Unicode 字符，修复裸 & */
function sanitizeXml(xml: string): string {
  // 常见 HTML 实体 → Unicode 字符
  const htmlEntities: Record<string, string> = {
    '&mdash;': '—', '&ndash;': '–', '&nbsp;': ' ', '&hellip;': '…',
    '&lsquo;': '‘', '&rsquo;': '’', '&ldquo;': '“', '&rdquo;': '”',
    '&bull;': '•', '&middot;': '·', '&copy;': '©', '&reg;': '®',
    '&trade;': '™', '&euro;': '€', '&pound;': '£', '&yen;': '¥',
    '&deg;': '°', '&micro;': 'µ', '&para;': '¶', '&sect;': '§',
  };
  let result = xml;
  for (const [entity, char] of Object.entries(htmlEntities)) {
    result = result.replaceAll(entity, char);
  }
  // 剩余未识别的 HTML 实体（&xxx; 格式）直接移除
  result = result.replace(/&[a-zA-Z]+;/g, (match) => {
    if (['&amp;', '&lt;', '&gt;', '&apos;', '&quot;'].includes(match)) return match;
    return '';
  });
  // 修复裸 & 字符
  result = result.replace(/&(?!amp;|lt;|gt;|apos;|quot;|#\d+;|#x[0-9a-fA-F]+;)/g, '&amp;');
  return result;
}

async function fetchRss(source: any): Promise<any[]> {
  const items: any[] = [];
  if (!source.rssUrl) return items;
  try {
    const rssParser = await import('rss-parser') as any;
    const Parser = rssParser.default || rssParser;
    const parser = new Parser({
      timeout: 15000,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36' },
    });
    const feed = await parser.parseURL(source.rssUrl);
    for (const entry of feed.items || []) {
      if (entry.title && entry.link) {
        items.push({
          title: entry.title.trim(),
          url: entry.link.trim(),
          publishedAt: parsePublishedAt(entry.pubDate),
          contentHtml: feedMetadata(entry, isMetadataOnlySource(source)),
        });
      }
    }
  } catch (e: any) {
    // RSS 解析失败（可能 403），尝试浏览器回退
    console.log(`  [RSS] ${source.name} 解析失败，尝试浏览器回退: ${e.message}`);
    try {
      const rawXml = await fetchWithBrowserRss(source.rssUrl);
      if (rawXml) {
        const rssParser = await import('rss-parser') as any;
        const Parser = rssParser.default || rssParser;
        const parser = new Parser();
        const feed = await parser.parseString(sanitizeXml(rawXml));
        for (const entry of feed.items || []) {
          if (entry.title && entry.link) {
            items.push({
              title: entry.title.trim(),
              url: entry.link.trim(),
              publishedAt: parsePublishedAt(entry.pubDate),
              contentHtml: feedMetadata(entry, isMetadataOnlySource(source)),
            });
          }
        }
        console.log(`  [RSS] ${source.name} 浏览器回退成功: ${items.length} 条`);
      }
    } catch (e2: any) {
      throw new Error(`RSS 与浏览器回退均失败: ${e2.message}`);
    }
  }
  return items;
}

// ========== 标题去重 ==========
function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9一-鿿]+/g, ' ').trim();
}

function titleSimilarity(a: string, b: string): number {
  const wordsA = new Set(normalizeTitle(a).split(' ').filter(Boolean));
  const wordsB = new Set(normalizeTitle(b).split(' ').filter(Boolean));
  if (wordsA.size === 0 || wordsB.size === 0) return 0;
  let intersection = 0;
  for (const w of wordsA) { if (wordsB.has(w)) intersection++; }
  return intersection / (wordsA.size + wordsB.size - intersection);
}

/**
 * 跨源去重记录：{ 标准化标题, 已入库记录的 id }
 * 2026-07-21 修复：旧逻辑发现重复直接跳过，导致 multiSourceCount 永远为 1
 * 新逻辑：发现相似标题时返回已存在记录的 id，用于给那条记录 multiSourceCount + 1
 */
interface SeenTitle {
  norm: string;
  id: string;
}

/**
 * 判断是否为跨源重复；若是，返回已存在记录的 id（用于 multiSourceCount 累加），否则返回 null
 */
function findDuplicateId(title: string, seenTitles: SeenTitle[]): string | null {
  const norm = normalizeTitle(title);
  for (const seen of seenTitles) {
    if (titleSimilarity(norm, seen.norm) >= 0.6) return seen.id;
  }
  return null;
}

function relevanceFilter(items: any[], source: any): any[] {
  const coreKeywords = (source.coreKeywords || '').split('|').map((k: string) => k.trim().toLowerCase());
  const excludeKeywords = (source.excludeKeywords || '').split('|').map((k: string) => k.trim().toLowerCase());

  return items.filter((item) => {
    const text = `${item.title} ${item.contentHtml}`;
    const hitCore = coreKeywords.some((kw: string) => matchKeyword(text, kw));
    if (!hitCore) return false;
    const hitExclude = excludeKeywords.some((kw: string) => matchKeyword(text, kw));
    if (hitExclude) return false;
    return true;
  });
}

// ========== 智慧农业预筛（全文爬取后快速过滤） ==========
// 核心逻辑：必须同时命中「技术词」和「农业词」才算相关
// 防止智慧城市/医疗/零售等非农业技术文章混入
// 运行时机：Step 3 全文爬取之后，Step 4 AI 处理之前（用全文内容判断）

const TECH_KEYWORDS = [
  // AI/ML
  'artificial intelligence', 'machine learning', 'deep learning', 'neural network',
  'computer vision', 'machine vision', 'image recognition', 'object detection',
  'natural language', 'nlp', 'predictive analytics', 'data analytics',
  // 自动化/机器人
  'automation', 'automated', 'robot', 'robotic', 'robotics',
  'autonomous', 'unmanned', 'self-driving', 'self-propelled',
  // 无人机
  'drone', 'uav', 'uas', 'unmanned aerial',
  // IoT/传感器
  'iot', 'internet of things', 'sensor', 'wearable', 'telemetric', 'telemetry',
  'rfid', 'camera system', 'imaging', 'spectral', 'ndvi',
  // 精准/数字（复合词，不加单独 "precision" 以避免 "precision of measurement" 等误匹配）
  'precision agriculture', 'precision farming', 'precision livestock',
  'smart farming', 'smart agriculture', 'digital farming', 'digital agriculture',
  'variable rate', 'yield mapping', 'crop monitoring', 'livestock monitoring',
  'gps', 'gnss', 'remote sensing', 'satellite', 'satellite imagery', 'geospatial',
  // 数据/平台
  'data-driven', 'analytics platform', 'cloud platform', 'dashboard',
  'blockchain', 'traceability', 'digital twin',
  // 环境/能源监测
  'methane', 'biogas', 'carbon credit',
  // 中文
  '人工智能', '机器学习', '深度学习', '神经网络',
  '计算机视觉', '机器视觉', '图像识别', '目标检测',
  '自然语言', '预测分析', '数据分析',
  '自动化', '自动', '机器人', '无人驾驶', '无人', '自主',
  '无人机',
  '物联网', '传感器', '穿戴', '射频', '摄像头', '光谱',
  '精准', '智慧农业', '智慧牧场', '数字农业',
  '变量', '产量图', '作物监测', '畜牧监测',
  '遥感', '卫星',
  '数据驱动', '云平台', '看板', '区块链', '溯源', '数字孪生',
];

const AG_KEYWORDS = [
  // 种植业 - 通用
  'farm', 'farming', 'agriculture', 'agricultural', 'agronom', 'crop',
  'greenhouse', 'horticulture', 'nursery', 'garden',
  'irrigation', 'soil', 'field', 'orchard', 'vineyard',
  'harvest', 'yield', 'planting', 'sowing', 'fertigation',
  'controlled environment', 'vertical farm', 'hydroponic', 'aeropon',
  'spraying', 'spray', 'weeding', 'weed control', 'pesticide',
  // 大田作物
  'rice', 'paddy', 'wheat', 'corn', 'soybean', 'maize', 'cotton',
  'sugarcane', 'potato', 'tomato', 'lettuce', 'grain', 'cereal',
  // 种植管理
  'seedling', 'nursery', 'acreage', 'hectare', 'protected cultivation',
  // 养殖业 - 通用
  'livestock', 'cattle', 'pig', 'poultry', 'sheep', 'goat', 'dairy',
  'feedlot', 'ranch', 'barn', 'stall', 'piggery',
  'broiler', 'layer', 'turkey', 'duck', 'quail',
  'calf', 'heifer', 'bull', 'cow', 'lamb', 'ewe', 'hog', 'sow',
  'chicken', 'hen', 'rooster',
  // 养殖业 - 技术场景
  'precision livestock', 'smart barn', 'smart farm',
  'animal monitoring', 'livestock monitoring', 'herd management',
  'automated feeding', 'automated milking', 'robotic milking',
  'environment control', 'climate control', 'ventilation',
  'feed optimization', 'health monitoring', 'disease detection',
  'behavior analysis', 'weight estimation', 'body condition',
  'breeding', 'phenotyping', 'genomic',
  // 水产
  'aquaculture', 'fish farm', 'shrimp', 'salmon', 'tilapia', 'fisheries',
  // 昆虫/其他
  'insect farm', 'apiculture', 'beekeeping',
  // 中文 - 种植业
  '农业', '种植', '作物', '温室', '大棚', '园艺', '灌溉',
  '土壤', '田间', '果园', '采摘', '播种', '施肥',
  '精准农业', '智慧农业', '数字农业', '植物工厂',
  '无土栽培', '水培', '气雾培', '环控',
  '水稻', '小麦', '玉米', '大豆', '棉花', '杂草', '除草', '喷洒',
  '检测', '监测', '探测', '育种', '表型',
  // 中文 - 养殖业
  '养殖', '畜牧', '猪', '牛', '羊', '鸡', '禽', '奶牛',
  '牧场', '圈舍', '畜禽', '生猪', '肉牛', '蛋鸡', '肉鸡',
  '精准畜牧', '智能养殖', '智慧牧场',
  '自动饲喂', '自动挤奶', '机器人挤奶',
  '环境控制', '通风', '饲料',
  '健康监测', '疾病检测', '行为分析',
  // 中文 - 水产
  '水产', '渔业', '鱼', '虾', '养殖池',
];

// ========== 伴侣动物域预筛（SPEC 12.6） ==========
// 与农业域完全隔离：不复用 AG_KEYWORDS，否则 breeding / field / cattle 等词
// 会把宠物繁育、宠物场地文章误判为农业内容。
// 判据是「技术主体存在性」，品类本身不设限（SPEC 12.5）。

/** 主体维度：文章必须真的在讲伴侣动物 */
const PET_SUBJECT_KEYWORDS = [
  'pet', 'pets', 'dog', 'dogs', 'cat', 'cats', 'puppy', 'kitten', 'canine', 'feline',
  'companion animal', 'pet owner', 'pet parent', 'pet industry',
  'guinea pig', 'hamster', 'rabbit', 'ferret', 'hedgehog', 'chinchilla',
  'parrot', 'budgie', 'cockatiel', 'songbird',
  'reptile', 'snake', 'lizard', 'gecko', 'chameleon', 'tortoise', 'turtle', 'terrarium', 'vivarium',
  'aquarium', 'fish tank', 'ornamental fish', 'koi', 'goldfish', 'discus', 'reef tank', 'shrimp tank',
  'veterinary', 'vet clinic', 'veterinarian',
  '宠物', '猫', '狗', '犬', '猫咪', '狗狗', '幼犬', '幼猫', '养宠', '宠主', '宠物主', '铲屎官',
  '异宠', '爬宠', '蜥蜴', '守宫', '陆龟', '水龟', '蛇类',
  '观赏鱼', '锦鲤', '金鱼', '龙鱼', '海水缸', '水族', '水族箱',
  '鹦鹉', '仓鼠', '兔子', '龙猫', '豚鼠', '雪貂', '刺猬', '宠业',
];

/** 技术维度：复用通用技术词，再补消费级智能硬件的专有词 */
const PET_TECH_KEYWORDS = [
  'smart collar', 'collar', 'tracker', 'activity monitor', 'activity tracker',
  'smart feeder', 'automatic feeder', 'feed dispenser', 'water fountain',
  'litter box', 'litter robot', 'self-cleaning litter', 'treat dispenser',
  'pet camera', 'smart bed', 'smart crate', 'pet door', 'microchip', 'rfid',
  'pose estimation', 'behavior recognition', 'behaviour recognition',
  'bark detection', 'audio classification', 'millimeter wave', 'radar sensor',
  'thermal camera', 'biometric', 'heart rate variability', 'respiratory rate',
  'telehealth', 'telemedicine', 'app-controlled',
  '智能项圈', '定位器', '防丢', '自动喂食器', '喂食器', '饮水机', '智能猫砂盆', '猫砂盆',
  '宠物摄像头', '陪伴机器人', '宠物机器人', '智能窝', '智能笼', '宠物门',
  '行为识别', '姿态识别', '步态', '心率', '呼吸频率', '体温监测',
  '毫米波', '芯片植入', '远程问诊', '在线问诊', '传感器', '物联网', '算法',
];

/**
 * 强技术主体：设备 / 系统 / 产线级别。
 * SOFT_EXCLUDE 命中时，必须有强技术词共现才放行 —— 这条规则让
 * 「新款冻干粮」被挡、而「冻干产线上了视觉分拣」通过（SPEC 12.5）。
 */
const PET_STRONG_TECH_KEYWORDS = [
  'automation', 'automated', 'robot', 'robotic', 'production line', 'sorting',
  'machine vision', 'computer vision', 'inspection', 'sensor', 'device', 'software',
  'platform', 'system', 'algorithm', 'iot', 'camera', 'monitor', 'monitoring',
  'scanner', 'imaging', 'diagnostic', 'app',
  '自动化', '机器人', '产线', '分拣', '视觉', '检测', '传感器', '设备', '系统', '平台', '算法', '软件',
];

/** 纯商业词：命中即拒，不看技术 */
const PET_HARD_EXCLUDE = [
  'franchise', 'store opening', 'retail chain', 'price war', 'market size',
  'market share report', 'promotion', 'sale event', 'hiring', 'job opening',
  'funeral', 'cremation', 'adoption event', 'pet auction',
  '加盟', '门店开业', '连锁扩张', '价格战', '行情', '促销', '招聘', '殡葬', '火化', '领养活动', '活体交易',
];

/**
 * 品类词：只有当全文没有强技术主体时才拒。
 * 注意 feeder（喂食器）是技术词，绝不进这张表；只放「pet food」这类完整品类词。
 */
const PET_SOFT_EXCLUDE = [
  'pet food', 'kibble', 'wet food', 'dry food', 'freeze-dried', 'jerky', 'pet treat',
  'prescription diet', 'supplement', 'probiotic', 'vitamin', 'nutrition',
  'vaccine', 'vaccination', 'dewormer', 'flea treatment', 'antibiotic', 'medication',
  'grooming salon', 'boarding kennel',
  '宠物粮', '主粮', '冻干', '罐头', '零食', '保健品', '营养膏', '益生菌', '维生素',
  '疫苗', '驱虫', '药品', '抗生素', '洗护店', '寄养',
];

function hitAny(text: string, keywords: string[]): boolean {
  return keywords.some((keyword) => matchKeyword(text, keyword));
}

function countHits(text: string, keywords: string[]): number {
  let hits = 0;
  for (const keyword of keywords) {
    if (matchKeyword(text, keyword)) hits++;
  }
  return hits;
}

/**
 * 伴侣动物域评分。返回 0 表示拒收。
 * 先判硬排除（纯商业），再判技术主体，最后才看品类词 —— 顺序不能反。
 */
function smartCompanionScore(text: string): number {
  if (hitAny(text, PET_HARD_EXCLUDE)) return 0;
  if (!hitAny(text, PET_SUBJECT_KEYWORDS)) return 0;

  const hitTech = hitAny(text, PET_TECH_KEYWORDS) || hitAny(text, TECH_KEYWORDS);
  if (!hitTech) return 0;

  // 品类词放行条件：必须有设备/系统级技术词共现
  if (hitAny(text, PET_SOFT_EXCLUDE) && !hitAny(text, PET_STRONG_TECH_KEYWORDS)) return 0;

  return countHits(text, [...PET_SUBJECT_KEYWORDS, ...PET_TECH_KEYWORDS, ...TECH_KEYWORDS]);
}

// 歧义词：匹配后需检查上下文，命中 negative patterns 则判定为非农业语义
const AMBIGUOUS_KWS: Record<string, RegExp[]> = {
  layer: [/supply.chain.{0,15}layer/i, /management.{0,15}layer/i, /organizati.{0,15}layer/i, /layer.{0,15}(of the|of a|between)/i],
  traceability: [/(visit|read|learn|discover|explore).{0,30}traceability/i, /traceability.{0,20}(page|platform|solution|program)/i],
};

function smartAgScore(text: string): number {
  const lower = text.toLowerCase();
  const hitTech = TECH_KEYWORDS.some((kw) => matchKeyword(lower, kw, AMBIGUOUS_KWS));
  const hitAg = AG_KEYWORDS.some((kw) => matchKeyword(lower, kw, AMBIGUOUS_KWS));
  if (!hitTech || !hitAg) return 0;
  let hits = 0;
  for (const kw of [...TECH_KEYWORDS, ...AG_KEYWORDS]) {
    if (matchKeyword(lower, kw, AMBIGUOUS_KWS)) hits++;
  }
  return hits;
}

const SMART_AG_THRESHOLD = 2; // 技术+农业各至少1个，总命中至少2个（宁可放过边缘，不可漏掉智慧农业）

/**
 * 预筛按信源所属域分流（SPEC 12.6）。
 * 农业域走技术词×农业词，伴侣动物域走技术词×伴侣动物词 + 硬排除。
 * domainOf 由调用方用 sources.json 的 defaultCategory 建好，缺省视为农业域。
 */
function preFilterItems(
  items: any[],
  domainOf: (sourceId: string) => string = () => 'aggtech',
): { accepted: any[]; rejected: any[]; rejectedByDomain: Record<string, number> } {
  const accepted: any[] = [];
  const rejected: any[] = [];
  const rejectedByDomain: Record<string, number> = { agri: 0, companion: 0 };
  for (const item of items) {
    const text = `${item.titleEn || ''} ${item.contentFull || ''} ${item.contentHtml || ''}`;
    const isCompanion = domainOf(item.sourceId) === 'companion';
    const score = isCompanion ? smartCompanionScore(text) : smartAgScore(text);
    if (score >= SMART_AG_THRESHOLD) {
      accepted.push(item);
    } else {
      rejected.push(item);
      rejectedByDomain[isCompanion ? 'companion' : 'agri']++;
    }
  }
  return { accepted, rejected, rejectedByDomain };
}

// ========== 全文爬取 ==========
async function scrapeArticlesBatch(items: any[]): Promise<{ scraped: number; failed: number; scrapedIds: string[] }> {
  const toScrape = items.filter((item) => !item.scrapedAt);
  if (toScrape.length === 0) {
    console.log(`  所有 ${items.length} 条已爬取过，跳过`);
    return { scraped: 0, failed: 0, scrapedIds: [] };
  }

  console.log(`  需爬取: ${toScrape.length} 条`);
  let scraped = 0;
  let failed = 0;
  const scrapedIds: string[] = [];

  // 域名级限速：同域名请求间隔 DOMAIN_DELAY_MS，防 429
  // 使用 Promise 链避免并发竞态（同一域名的多个请求串行排队）
  const domainQueues = new Map<string, Promise<void>>();
  async function scrapeWithDomainDelay(url: string, config?: string) {
    let domain = 'unknown';
    try { domain = new URL(url).hostname; } catch { /* ignore */ }

    // 排队：同一域名串行等待，不同域名并行
    const prev = domainQueues.get(domain) || Promise.resolve();
    const next = prev.then(() => new Promise<void>((r) => setTimeout(r, DOMAIN_DELAY_MS)));
    domainQueues.set(domain, next);
    await next;

    return scrapeArticle(url, config);
  }

  for (let i = 0; i < toScrape.length; i += CONCURRENCY) {
    const batch = toScrape.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map((item) => scrapeWithDomainDelay(item.url, item.source?.scrapeConfig))
    );

    for (let j = 0; j < results.length; j++) {
      const result = results[j];
      const item = batch[j];
      if (result.status === 'fulfilled' && result.value) {
        const { contentText, images, author, publishedAt } = result.value;
        await prisma.item.update({
          where: { id: item.id },
          data: {
            contentFull: contentText,
            images: JSON.stringify(images),
            author,
            ...(publishedAt ? { publishedAt } : {}),
            scrapedAt: new Date(),
            scrapeMethod: 'web_scrape',
          },
        });
        scraped++;
        scrapedIds.push(item.id);
      } else {
        // 爬取失败：不标记 scrapedAt，下次管线可重试
        failed++;
      }
    }

    if (i + CONCURRENCY < toScrape.length) {
      await new Promise((r) => setTimeout(r, DELAY_MS));
    }
  }

  console.log(`  爬取完成: ${scraped} 成功, ${failed} 失败`);
  return { scraped, failed, scrapedIds };
}

// ========== AI 处理（统一提示词） ==========
/** 检测文本是否含中文（CJK 统一表意文字） */
function hasChinese(text: string): boolean {
  return /[一-鿿㐀-䶿]/.test(text);
}

interface AnalysisResult {
  relevance: number;
  importance: number;
  novelty: number;
  readability: number;
  actionability: number;
  /** 频道键，落库到 subcategory（见 taxonomy.ts） */
  channel?: string;
  /** 物种标签，逗号分隔最多两个，落库到 species */
  species?: string;
  titleZh?: string;
  summaryZh: string;
  translationZh?: string;
  featuredReason: string;
}

/**
 * 频道 → 物种候选对照，写进 prompt 让 AI 输出自洽。
 * AI 仍可能越界，落库前由 normalizeSpecies 纠正（SPEC 12.3）。
 */
const CHANNEL_SPECIES_HINT = `- swine-poultry → pig（猪）或 poultry（禽）
- cattle-sheep → cattle（牛）或 sheep（羊）
- aquaculture → aqua-freshwater（淡水养殖）或 aqua-marine（海水养殖）
- field → field；fruit → fruit；horticulture → horticulture
- dog-cat → dog（犬）或 cat（猫）
- aquatics → fish（观赏鱼）
- exotic → reptile（爬宠）或 bird（鸟）或 small-mammal（小宠）
- general → general`;

const AGRI_CHANNEL_GUIDE = `- swine-poultry：猪业或禽业养殖（自动饲喂、环控、健康监测、屠宰加工自动化）
- cattle-sheep：牛业或羊业养殖（含奶牛、肉牛、羊）
- aquaculture：水产养殖（淡水或海水，鱼虾贝藻）
- field：大田作物（玉米、小麦、水稻、大豆等）
- fruit：果蔬种植
- horticulture：温室、花卉、苗圃、植物工厂
- general：跨品类或无法归入`;

const COMPANION_CHANNEL_GUIDE = `- dog-cat：猫犬智能硬件与健康科技
- aquatics：观赏鱼与水族设备
- exotic：爬宠、鸟类、小宠（兔、仓鼠、龙猫等）
- general：跨品类`;

async function analyzeItem(
  titleEn: string,
  content?: string,
  metadataOnly = false,
  domain: string = 'aggtech',
): Promise<AnalysisResult> {
  const isCompanion = domain === 'companion';
  const contentSnippet = content ? content.slice(0, metadataOnly ? 500 : 10000) : '';
  const isChinese = hasChinese(contentSnippet || titleEn);
  const wantsTranslation = !isChinese && !metadataOnly && contentSnippet.length >= 100;
  const fullTranslationSection = wantsTranslation ? `
同时提供中文全文翻译：
- 只翻译正文，去掉标题、日期、作者、标签、图片说明和分享按钮
- 保留段落结构，使用两个换行符分隔；小标题用 **小标题**
- 不得遗漏或编造内容` : '';
  const translationField = wantsTranslation ? '  "translationZh": "全文中文翻译",\n' : '';
  const titleZhField = isChinese ? '' : '  "titleZh": "中文标题(简短准确)",\n';
  const metadataGuard = metadataOnly ? `
材料限制：只有标题和来源摘要。不得补写材料中不存在的数据、结论、引语或事件细节。
摘要应忠实概括已有材料；材料不足时明确写“现有摘要未说明”，不要推测。` : '';
  const editorRole = isCompanion
    ? '伴侣动物科技（宠物智能硬件与数字化健康）资深编辑'
    : '智慧农业行业资深编辑';
  const relevanceHint = isCompanion
    ? 'relevance 相关性（与宠物智能硬件、数字化健康科技的关联度）'
    : 'relevance 相关性';
  const channelList = isCompanion
    ? 'dog-cat|aquatics|exotic|general'
    : 'swine-poultry|cattle-sheep|aquaculture|field|fruit|horticulture|general';
  const channelGuide = isCompanion ? COMPANION_CHANNEL_GUIDE : AGRI_CHANNEL_GUIDE;

  const prompt = `你是${editorRole}。对以下新闻进行分析。

标题: ${titleEn}
${contentSnippet ? `来源材料: ${contentSnippet}` : '来源材料: 仅有标题'}
${metadataGuard}
评分维度（每项0-100）：${relevanceHint}、importance 重要性、novelty 新颖性、readability 信息质量、actionability 实践价值。
材料越少，readability 和 actionability 越应保守，不得因标题夸张而给高分。

channel 只能是 ${channelList}，含义：
${channelGuide}

species 按 channel 从下表选，可多选（逗号分隔，最多2个）：
${CHANNEL_SPECIES_HINT}
${fullTranslationSection}
返回 JSON：
{
  "relevance": 0, "importance": 0, "novelty": 0, "readability": 0, "actionability": 0,
  "channel": "general",
  "species": "general",
${titleZhField}  "summaryZh": "中文摘要，忠实于所给材料，通常80-150字",
${translationField}  "featuredReason": "推荐理由；材料不足时说明适合跟踪的原因"
}`;

  const raw = await callDeepSeek(prompt, { maxTokens: wantsTranslation ? 16000 : 1800 });
  try {
    return parseJson<AnalysisResult>(raw);
  } catch (error) {
    console.error(`  [AI] JSON 解析失败: ${raw.slice(0, 200)}`);
    throw error;
  }
}

/**
 * Stage 1 语义筛选：轻量 AI 调用判断文章是否属于对应域
 * 只在通过后才进入 Stage 2 完整评分+翻译，节省 token
 * API 失败时默认通过（保守侧，不漏文章）
 * 伴侣动物域的判据是「技术主体存在性，品类不限」（SPEC 12.5）
 */
async function screeningEvaluate(titleEn: string, content?: string, domain: string = 'aggtech'): Promise<boolean> {
  const snippet = content ? content.slice(0, 1500) : '';
  const isCompanion = domain === 'companion';
  const criteria = isCompanion ? `相关：属于伴侣动物科技，且文中存在技术主体（设备/算法/软件/平台/数据系统），品类不限：
  - 智能硬件：智能项圈、定位器、自动喂食器、饮水机、智能猫砂盆、宠物摄像头、陪伴机器人、智能窝
  - 健康检测设备：活动量、心率、呼吸、体温、步态、便检设备、影像AI
  - 数字化系统：宠物医院信息系统、在线问诊平台、活体交易/领养平台、保险定损算法
  - 产线设备：宠粮/用品生产线的自动化、视觉分拣、质量检测
  - 覆盖猫犬、观赏鱼水族、爬宠、鸟类、小宠（兔/仓鼠/龙猫等）

不相关：没有技术主体，只在讲买卖和服务：
  - 新款主粮/零食/冻干/保健品的配方或评测
  - 门店经营、加盟扩张、促销活动、价格行情
  - 纯市场数据报告、消费趋势分析
  - 非电子用品（牵引绳、猫爬架、窝垫）
  - 殡葬、领养活动、活体拍卖` : `相关：在养殖业或种植业中应用科技，包括但不限于：
  - 畜牧科技：自动饲喂、机器人挤奶、智能环控、精准畜牧、健康监测、疾病检测、行为分析、体重估算、育种基因、基因组学、畜舍自动化、粪污处理技术、饲料优化、动物福利监测
  - 水产养殖：循环水养殖、网箱、投饵自动化、水质监测、鱼病检测
  - 种植科技：精准农业、自动驾驶拖拉机、喷洒无人机、除草机器人、温室自动化、植物工厂、水培、灌溉自动化、变量施肥、作物监测
  - 通用农业科技：IoT、AI、机器学习、计算机视觉、机器人、无人机、传感器、数据分析、数字孪生、区块链溯源、遥测、卫星遥感

不相关：纯市场价格行情、大宗商品交易、不带科技视角的消费者趋势报道、纯政策法规解读（不含技术）、食品零售促销、美食/烹饪内容、纯财经投资新闻（不含农业科技公司）、非农业的科技新闻（智慧城市/医疗/金融/零售等）`;

  const domainName = isCompanion ? '伴侣动物科技（宠物智能硬件与数字化健康）' : '智慧农业或智慧畜牧';
  const prompt = `判断这篇新闻是否与${domainName}相关。

${criteria}

标题: ${titleEn}
${snippet ? `内容: ${snippet}` : ''}

只返回 JSON，不要其他内容：
{"shouldInclude": true} 或 {"shouldInclude": false}`;

  try {
    const raw = await callDeepSeek(prompt, { maxTokens: 200 });
    const parsed = parseJson<{ shouldInclude?: boolean }>(raw);
    return parsed.shouldInclude === true;
  } catch (e: any) {
    console.error(`  [AI] 语义筛选失败 "${titleEn.slice(0, 40)}": ${e.message}，默认通过`);
    return true;
  }
}

/** 翻译截断时只续翻剩余段落，最多由调用方重试三次。 */
async function continueTranslation(
  _titleEn: string,
  fullContent: string,
  partialTranslation: string
): Promise<string> {
  const cleanPartial = partialTranslation.replace(/[.……]+$/, '').trim();
  const originalParagraphs = fullContent.split(/\n+/).filter(p => p.trim().length > 20);
  const ratio = Math.min(cleanPartial.length / fullContent.length, 0.95);
  const startIdx = Math.floor(originalParagraphs.length * ratio);
  const remaining = originalParagraphs.slice(startIdx).join('\n\n');
  if (!remaining.trim()) return partialTranslation;

  const prompt = `请将以下英文文章片段完整翻译成中文，只输出译文。保留段落结构，小标题加粗，不要重复已翻译内容：\n\n${remaining.slice(0, 6000)}`;
  const continuation = await callDeepSeek(prompt, { maxTokens: 8000, json: false });
  return continuation.trim() ? `${cleanPartial}\n\n${continuation.trim()}` : partialTranslation;
}

// 分类收敛逻辑已抽到 src/lib/pipeline/classify.ts，与 resume-ai / fix-articles 共用。

// ========== 主流程 ==========
async function main() {
  console.log('=== SmartStock 数据管线 v2 ===\n');
  const startTime = Date.now();

  // Step 1: 同步信源，并为历史文章补齐可追溯证据。
  console.log('[1/5] 同步信源...');
  const config = loadSources();
  const isCI = process.env.GITHUB_ACTIONS === 'true';
  const sourceHealth: SourceHealth[] = [];
  const skipScrapeSourceIds = new Set<string>(
    config.sources.filter(isMetadataOnlySource).map((source: any) => source.id),
  );
  for (const source of config.sources) {
    await prisma.source.upsert({
      where: { id: source.id },
      update: {
        name: source.name, nameZh: source.nameZh, url: source.url, rssUrl: source.rssUrl, tier: source.tier,
        sourceType: source.sourceType || '行业新闻站',
        category: source.defaultCategory || 'aggtech',
        defaultSubcategory: source.defaultSubcategory || 'general',
      },
      create: {
        id: source.id, name: source.name, nameZh: source.nameZh, url: source.url, rssUrl: source.rssUrl, tier: source.tier,
        sourceType: source.sourceType || '行业新闻站',
        category: source.defaultCategory || 'aggtech',
        defaultSubcategory: source.defaultSubcategory || 'general',
      },
    });
  }

  const identityItems = await prisma.item.findMany({ select: { id: true, sourceId: true, url: true, titleEn: true } });
  for (const item of identityItems) {
    await prisma.$executeRaw`
      INSERT OR IGNORE INTO "ItemSourceEvidence" ("itemId", "sourceId", "url", "title", "firstSeenAt")
      VALUES (${item.id}, ${item.sourceId}, ${item.url}, ${item.titleEn}, CURRENT_TIMESTAMP)
    `;
  }
  const evidenceCounts = await prisma.itemSourceEvidence.groupBy({ by: ['itemId'], _count: { sourceId: true } });
  for (const item of identityItems) {
    const count = Math.max(1, evidenceCounts.find(entry => entry.itemId === item.id)?._count.sourceId ?? 1);
    await prisma.item.update({ where: { id: item.id }, data: { multiSourceCount: count } });
  }
  console.log(`  ${config.sources.length} 个信源、${identityItems.length} 条证据化文章就绪\n`);

  const recordEvidence = (itemId: string, source: { id: string }, article: { url: string; title: string }) =>
    recordSourceEvidence(prisma, itemId, source.id, article);

  // Step 2: 采集 URL。精确 URL 和跨源标题匹配最终都写入同一证据表。
  console.log('[2/5] 采集 URL...');
  let totalRaw = 0;
  let totalSaved = 0;
  let totalDedup = 0;
  let totalMultiSource = 0;
  const recentItems = await prisma.item.findMany({
    where: { isRelevant: true, publishedAt: { gte: new Date(Date.now() - 30 * 24 * 3600 * 1000) } },
    select: { id: true, titleEn: true },
  });
  const seenTitles: SeenTitle[] = recentItems.map(item => ({ norm: normalizeTitle(item.titleEn), id: item.id }));

  for (const source of config.sources) {
    const health = initialSourceHealth(source.id, source.name);
    if (!shouldCollectSource(source, isCI)) {
      health.status = 'skipped';
      health.error = 'CI 不访问仅本机可用的信源';
      sourceHealth.push(health);
      console.log(`  ${source.name}: 跳过本机信源`);
      continue;
    }

    const attemptedAt = new Date().toISOString();
    health.lastAttemptAt = attemptedAt;
    let raw: any[] = [];
    try {
      if (source.rssUrl) raw = await fetchRss(source);
      if (source.scrapeType === 'listing_page' && source.listUrl && source.scrapeConfig) {
        const listings = await scrapeListingPage(source.listUrl, source.scrapeConfig);
        raw.push(...listings.map(listing => ({
          title: listing.title, url: listing.url, publishedAt: listing.publishedAt || null, contentHtml: '',
        })));
      }
    } catch (error: any) {
      health.status = 'error';
      health.error = error.message.slice(0, 300);
      sourceHealth.push(health);
      console.error(`  ${source.name}: 采集失败，保留上次成功时间: ${error.message}`);
      continue;
    }

    health.itemCount = raw.length;
    health.status = raw.length > 0 ? 'ok' : 'empty';
    health.lastSuccessAt = attemptedAt;
    sourceHealth.push(health);
    totalRaw += raw.length;
    const filtered = relevanceFilter(raw, source);
    let saved = 0;
    let dedup = 0;
    let multiSource = 0;

    for (const article of filtered) {
      try {
        const exact = await prisma.item.findUnique({ where: { url: article.url }, select: { id: true, sourceId: true } });
        const duplicateId = exact?.id ?? findDuplicateId(article.title, seenTitles);
        if (duplicateId) {
          dedup++;
          const evidence = await recordEvidence(duplicateId, source, article);
          if (evidence.created && evidence.count > 1) multiSource++;
          if (exact && exact.sourceId === source.id && article.contentHtml) {
            await prisma.item.update({ where: { id: exact.id }, data: { contentHtml: article.contentHtml } });
          }
          continue;
        }

        const metadataOnly = isMetadataOnlySource(source);
        const created = await prisma.item.create({
          data: {
            sourceId: source.id, titleEn: article.title, url: article.url, publishedAt: article.publishedAt,
            contentHtml: article.contentHtml, species: source.defaultCategory || 'aggtech', techTags: '', isRelevant: true,
            ...(metadataOnly ? { scrapedAt: new Date(), scrapeMethod: 'metadata_only', contentFull: null, translationZh: null } : {}),
          },
        });
        await recordEvidence(created.id, source, article);
        seenTitles.push({ norm: normalizeTitle(article.title), id: created.id });
        saved++;
      } catch (error: any) {
        console.error(`    入库失败 ${article.url}: ${error.message}`);
      }
    }
    totalSaved += saved;
    totalDedup += dedup;
    totalMultiSource += multiSource;
    console.log(`  ${source.name}: ${raw.length} raw → ${filtered.length} filtered → ${saved} saved${dedup > 0 ? ` (${dedup} 已见, ${multiSource} 个新独立信源)` : ''}`);
    await prisma.source.update({ where: { id: source.id }, data: { lastFetched: new Date(attemptedAt) } });
  }
  console.log(`  总计: ${totalRaw} raw → ${totalSaved} saved (${totalDedup} 已见, ${totalMultiSource} 个新独立信源)\n`);

  // Step 2.5: 修正错误的 publishedAt（以管线运行时间作为发表时间的文章）
  // 检测条件：已爬取 + publishedAt 与 scrapedAt 相差 < 5 分钟（说明日期是 new Date() fallback）
  const suspiciousItems = await prisma.$queryRaw`
    SELECT id, sourceId, titleEn, publishedAt, scrapedAt
    FROM Item
    WHERE isRelevant = 1
      AND scrapedAt IS NOT NULL
      AND publishedAt IS NOT NULL
      AND ABS(CAST(julianday(publishedAt) - julianday(scrapedAt) AS REAL)) * 86400 < 300
  ` as { id: string; sourceId: string; titleEn: string; publishedAt: Date; scrapedAt: Date }[];
  const rescrapable = suspiciousItems.filter(item => !skipScrapeSourceIds.has(item.sourceId));
  if (rescrapable.length > 0) {
    console.log(`  修正 ${rescrapable.length} 条日期可疑的普通源文章（重置爬取状态）`);
    for (const item of rescrapable) {
      await prisma.item.update({ where: { id: item.id }, data: { scrapedAt: null } });
    }
  }

  // Step 3: 全文爬取
  console.log('[3/5] 全文爬取...');

  // 前置：重置 contentFull 为空但已标记爬取的文章（上次爬取失败或数据丢失）
  const emptyContentItems = await prisma.item.findMany({
    where: {
      isRelevant: true,
      contentFull: null,
      scrapedAt: { not: null },
      // 门禁①：skipContentScrape 源（公众号）无正文是设计如此，永远不该被重置重爬
      ...(skipScrapeSourceIds.size ? { sourceId: { notIn: [...skipScrapeSourceIds] } } : {}),
    },
    select: { id: true },
  });
  if (emptyContentItems.length > 0) {
    console.log(`  重置 ${emptyContentItems.length} 条无正文但已标记爬取的文章`);
    for (const item of emptyContentItems) {
      await prisma.item.update({
        where: { id: item.id },
        data: { scrapedAt: null, scrapeMethod: null },
      });
    }
  }

  const unscraped = await prisma.item.findMany({
    where: {
      scrapedAt: null,
      isRelevant: true,
      // 门禁③：skipContentScrape 源（公众号）在 CI 永远爬不到正文，
      // 不进爬取队列（否则爬取落空后会被 3.5/3.7 的再评估误降级）
      ...(skipScrapeSourceIds.size ? { sourceId: { notIn: [...skipScrapeSourceIds] } } : {}),
    },
    include: { source: true },
  });
  const { scraped: scrapedCount, failed: failedCount, scrapedIds } = await scrapeArticlesBatch(unscraped);
  console.log(`  全文爬取完成: ${scrapedCount} 成功, ${failedCount} 失败\n`);

  // Step 3.5: 增量重新评估相关性（仅本轮新爬取的文章）
  console.log('[3.5] 重新评估新爬文章相关性...');
  const sourceKwMap: Record<string, { core: string[]; exclude: string[] }> = {};
  for (const source of config.sources) {
    sourceKwMap[source.id] = {
      core: (source.coreKeywords || '').split('|').map((k: string) => k.trim().toLowerCase()),
      exclude: (source.excludeKeywords || '').split('|').map((k: string) => k.trim().toLowerCase()),
    };
  }
  // 预筛按信源所属域分流（SPEC 12.6）：伴侣动物源走宠物判据，其余走农业判据
  const sourceDomainMap = new Map<string, string>(
    config.sources.map((source: any) => [source.id, source.defaultCategory || 'aggtech']),
  );
  const sourceDomainOf = (sourceId: string) => sourceDomainMap.get(sourceId) || 'aggtech';
  let demoted = 0;
  if (scrapedIds.length > 0) {
    const existingItems = await prisma.item.findMany({
      where: { id: { in: scrapedIds }, isRelevant: true },
      include: { source: true },
    });
    for (const item of existingItems) {
      // 门禁②：skipContentScrape 源（公众号）只有标题，不参与相关性再评估
      if (skipScrapeSourceIds.has(item.sourceId)) continue;
      const kw = sourceKwMap[item.sourceId];
      if (!kw) continue;
      const text = `${item.titleEn} ${item.contentHtml || ''} ${item.contentFull || ''}`;
      const hitCore = kw.core.some((k: string) => matchKeyword(text, k));
      const hitExclude = kw.exclude.some((k: string) => matchKeyword(text, k));
      if (!hitCore || hitExclude) {
        await prisma.item.update({
          where: { id: item.id },
          data: { isRelevant: false, techTags: 'relevance_demoted' },
        });
        demoted++;
      }
    }
    console.log(`  降级 ${demoted} 条不再相关的文章\n`);
  } else {
    console.log('  本次无新爬文章，跳过\n');
  }

  // Step 3.7: 智慧农业预筛（仅本轮新爬取的文章）
  console.log('[3.7] 智慧农业预筛...');
  if (scrapedIds.length > 0) {
    const allRelevant = await prisma.item.findMany({
      where: { id: { in: scrapedIds }, isRelevant: true },
      select: { id: true, sourceId: true, titleEn: true, contentFull: true, contentHtml: true },
    });
    const { accepted: preAccepted, rejected: preRejected, rejectedByDomain } = preFilterItems(allRelevant, sourceDomainOf);
    if (preRejected.length > 0) {
      console.log(`  预筛淘汰 ${preRejected.length} 条（农业域 ${rejectedByDomain.agri} / 伴侣动物域 ${rejectedByDomain.companion}，两域均需技术+主体各命中 1 个、总计 ≥ ${SMART_AG_THRESHOLD}）`);
      for (const item of preRejected) {
        await prisma.item.update({
          where: { id: item.id },
          data: { isRelevant: false, techTags: 'pre_filter_rejected' },
        });
      }
    }
    console.log(`  预筛通过: ${preAccepted.length} 条\n`);
  } else {
    console.log('  本次无新爬文章，跳过\n');
  }

  // 仅普通源需要截断续翻；公众号不允许通过翻译字段重新抓全文。
  const retranslateIds = new Set<string>();
  const withTranslation = await prisma.item.findMany({
    where: {
      isRelevant: true, translationZh: { not: null },
      ...(skipScrapeSourceIds.size ? { sourceId: { notIn: [...skipScrapeSourceIds] } } : {}),
    },
    select: { id: true, translationZh: true },
  });
  for (const item of withTranslation) {
    const translation = item.translationZh || '';
    if ((translation.endsWith('......') || translation.endsWith('……')) && translation.length < 200) retranslateIds.add(item.id);
  }

  console.log('[4/5] AI 处理（统一分析）...');
  const relevantItems = await prisma.item.findMany({ where: { isRelevant: true }, include: { source: true } });
  const pending = relevantItems.filter(item => needsAiAnalysis(item) || retranslateIds.has(item.id));
  console.log(`  待处理: ${pending.length} 条（中文无全文翻译不再视为待处理）`);

  const MIN_CONTENT_LEN = 100;
  const needsRescrape = pending.filter(item => {
    if (skipScrapeSourceIds.has(item.sourceId)) return false;
    return (item.contentFull || item.contentHtml || '').length < MIN_CONTENT_LEN;
  });
  for (const item of needsRescrape) {
    await prisma.item.update({
      where: { id: item.id },
      data: {
        techTags: item.techTags ? `${item.techTags},needs_full_scrape` : 'needs_full_scrape',
        ...(item.scrapedAt ? { scrapedAt: null, scrapeMethod: null } : {}),
      },
    });
  }
  const validForAI = pending.filter(item => skipScrapeSourceIds.has(item.sourceId) || (item.contentFull || item.contentHtml || '').length >= MIN_CONTENT_LEN);
  console.log(`  → 实际进入 AI: ${validForAI.length} 条；等待普通源正文: ${needsRescrape.length} 条\n`);

  let processed = 0;
  let rejected = 0;
  for (const item of validForAI) {
    try {
      const metadataOnly = skipScrapeSourceIds.has(item.sourceId);
      const itemDomain = sourceDomainOf(item.sourceId);
      // 元数据源明确忽略数据库里的历史全文，不让旧数据改变新策略。
      const contentForAI = metadataOnly ? item.contentHtml || item.titleEn : item.contentFull || item.contentHtml || item.titleEn;
      const shouldInclude = await screeningEvaluate(item.titleEn, contentForAI, itemDomain);
      if (!shouldInclude) {
        await prisma.item.update({ where: { id: item.id }, data: { isRelevant: false, techTags: 'ai_rejected' } });
        rejected++;
        console.log(`  ✗ [AI_REJECTED] ${item.titleEn.slice(0, 40)}`);
        continue;
      }

      const result = await analyzeItem(item.titleEn, contentForAI, metadataOnly, itemDomain);
      let translation = metadataOnly ? '' : result.translationZh || '';
      const isContentChinese = hasChinese(contentForAI || item.titleEn);
      if (!metadataOnly && !isContentChinese) {
        let continuationAttempts = 0;
        while (translation && (translation.endsWith('……') || translation.endsWith('......')) && continuationAttempts < 3) {
          continuationAttempts++;
          try {
            translation = await continueTranslation(item.titleEn, contentForAI, translation);
          } catch (error: any) {
            console.error(`    ✗ 续翻失败: ${error.message}，保留已生成内容`);
            break;
          }
        }
      }

      const titleZh = result.titleZh || (isContentChinese ? item.titleEn : '');
      const scores = {
        relevance: result.relevance, importance: result.importance, novelty: result.novelty,
        readability: result.readability, actionability: result.actionability,
      };
      const qualityScore = calculateQualityScore(scores, item.source.tier, item.multiSourceCount);
      const { category, subcategory } = classifyItem(item, item.source, result.channel);
      // 物种标签独立赋值：旧逻辑 species = subcategory 会把「猪禽」写进卡片标签
      const species = normalizeSpecies(result.species, subcategory);
      await prisma.item.update({
        where: { id: item.id },
        data: {
          aiScores: JSON.stringify(scores), titleZh, summaryZh: result.summaryZh,
          translationZh: metadataOnly ? null : translation || null,
          featuredReason: result.featuredReason, qualityScore,
          isHot: isHot(qualityScore, item.multiSourceCount, item.publishedAt),
          category, subcategory, species,
        },
      });
      processed++;
      console.log(`  ✓ [${qualityScore}] ${titleZh || item.titleEn.slice(0, 40)}`);
    } catch (error: any) {
      console.error(`  ✗ ${item.titleEn.slice(0, 40)}: ${error.message}`);
    }
  }
  console.log(`  处理完成: ${processed} 篇通过, ${rejected} 篇被 AI 拒稿\n`);

  // Step 4.5: 修复 species 字段（将 subcategory 同步到 species）
  const speciesMap: Record<string, string> = {
    pig: 'pig', poultry: 'poultry', cattle: 'cattle', sheep: 'sheep',
    field: 'field', fruit: 'fruit', horticulture: 'horticulture',
  };
  const needsFix = await prisma.item.findMany({
    where: {
      isRelevant: true,
      subcategory: { in: Object.keys(speciesMap) },
      NOT: { aiScores: null },
    },
  });
  let fixedCount = 0;
  for (const item of needsFix) {
    const correctSpecies = speciesMap[item.subcategory!];
    if (item.species !== correctSpecies) {
      await prisma.item.update({
        where: { id: item.id },
        data: { species: correctSpecies },
      });
      fixedCount++;
    }
  }
  if (fixedCount > 0) console.log(`  修复 ${fixedCount} 条 item 的 species 字段`);

  // Step 5: 网页、RSS、JSON API 共用唯一导出口径。
  console.log('[5/5] 导出静态数据、RSS 与信源健康状态...');
  const stats = await exportStaticData(prisma, { health: sourceHealth });
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
  console.log(`  stats.json: ${stats.items} items, ${stats.featured} featured, ${stats.hot} hot`);
  console.log(`\n=== 管线完成 (${elapsed}s) ===`);
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeBrowser().catch(() => {});
    await prisma.$disconnect().catch(() => {});
  });
