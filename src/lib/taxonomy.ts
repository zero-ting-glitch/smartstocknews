/**
 * 频道与分类体系的唯一来源。
 *
 * 三层结构：域(category) → 频道(subcategory) → 物种标签(species)。
 * AI 只判「频道」与「物种」，域永远由本文件的映射推导（见 SPEC.md 12.3）。
 * 禁止在脚本或组件里另抄一份枚举——新增品类只改这里。
 */

/** 域：精选计算与导航分组的单元 */
export type DomainKey = 'livestock' | 'crop' | 'companion' | 'aggtech';

/** 频道：决定路由与导出文件名 */
export type ChannelKey =
  | 'swine-poultry'
  | 'cattle-sheep'
  | 'aquaculture'
  | 'field'
  | 'fruit'
  | 'horticulture'
  | 'dog-cat'
  | 'aquatics'
  | 'exotic'
  | 'general';

export interface DomainDef {
  key: DomainKey;
  /** 侧边栏分组标题，aggtech 不出现在导航 */
  label: string;
  icon: string;
}

export const DOMAINS: DomainDef[] = [
  { key: 'livestock', label: '畜牧业', icon: '🐄' },
  { key: 'crop', label: '种植业', icon: '🌾' },
  { key: 'companion', label: '伴侣动物', icon: '🐾' },
];

export const DOMAIN_LABELS: Record<DomainKey, string> = {
  livestock: '畜牧业',
  crop: '种植业',
  companion: '伴侣动物',
  aggtech: '综合',
};

/**
 * 筛选 chip 的声明。三种匹配方式择一，判断集中在 Timeline，避免
 * 「按频道 / 按物种 / 按域」散落在各页面各写一遍（SPEC 12.4 / 12.7）。
 */
export interface ChipFilter {
  key: string;
  label: string;
  /** 按域筛选 —— 精选页的大类 tab */
  domains?: DomainKey[];
  /** 按频道筛选 —— 需要跨频道分组时用 */
  channels?: ChannelKey[];
  /** 按物种筛选 —— 频道内二级筛选（水产：淡水 / 海水） */
  species?: string[];
}

/**
 * 精选页的大类 chips。除「全部」由 Timeline 隐式补上外，这里只列域。
 * 注意「综合」(aggtech) 不在导航分组里，但确实会产生精选内容，
 * 因此不由本常量决定，改由 static-data 在「确实有综合类精选」时追加，
 * 避免出现一个永远点不开的空 tab（见 SPEC 12.7）。
 */
export const DOMAIN_FILTERS: ChipFilter[] = DOMAINS.map((domain) => ({
  key: `domain:${domain.key}`,
  label: domain.label,
  domains: [domain.key],
}));

/** 综合域 chip：仅在存在综合类精选时出现在精选页 */
export const AGG_FILTER: ChipFilter = {
  key: 'domain:aggtech',
  label: DOMAIN_LABELS.aggtech,
  domains: ['aggtech'],
};

export interface ChannelDef {
  key: ChannelKey;
  domain: DomainKey;
  /** 频道短名，用于标签与导航 */
  name: string;
  /** 页面完整标题，不再由代码拼接「X业」 */
  title: string;
  subtitle: string;
  icon: string;
  /** 是否出现在侧边栏导航 */
  nav: boolean;
  /** 该频道允许的物种标签，用于纠正 AI 越界输出 */
  allowedSpecies: string[];
  /** 一句话收录标准，空态页展示 */
  standard: string;
  filters?: ChipFilter[];
}

export const CHANNELS: ChannelDef[] = [
  {
    key: 'swine-poultry',
    domain: 'livestock',
    name: '猪禽',
    title: '猪禽智养',
    subtitle: '猪业与禽业智能养殖资讯全量信息流',
    icon: '🐖',
    nav: true,
    allowedSpecies: ['pig', 'poultry'],
    standard: '猪业或禽业养殖中的 IoT、AI、自动化与健康监测应用',
  },
  {
    key: 'cattle-sheep',
    domain: 'livestock',
    name: '牛羊',
    title: '牛羊智养',
    subtitle: '牛业与羊业智能养殖资讯全量信息流',
    icon: '🐄',
    nav: true,
    allowedSpecies: ['cattle', 'sheep'],
    standard: '牛业或羊业养殖中的智能装备、精准饲喂与健康监测',
  },
  {
    key: 'aquaculture',
    domain: 'livestock',
    name: '水产',
    title: '水产智养',
    subtitle: '淡水与海水养殖科技资讯全量信息流',
    icon: '🐟',
    nav: true,
    allowedSpecies: ['aqua-freshwater', 'aqua-marine'],
    standard: '淡水与海水养殖中的水质监测、投饵自动化与循环水系统',
    filters: [
      { key: 'freshwater', label: '淡水', species: ['aqua-freshwater'] },
      { key: 'marine', label: '海水', species: ['aqua-marine'] },
    ],
  },
  {
    key: 'field',
    domain: 'crop',
    name: '大田',
    title: '大田智农',
    subtitle: '大田作物智慧种植资讯全量信息流',
    icon: '🌽',
    nav: true,
    allowedSpecies: ['field'],
    standard: '大田作物的精准农业、无人机、变量作业与遥感',
  },
  {
    key: 'fruit',
    domain: 'crop',
    name: '果蔬',
    title: '果蔬智农',
    subtitle: '果蔬种植科技资讯全量信息流',
    icon: '🍎',
    nav: true,
    allowedSpecies: ['fruit'],
    standard: '果蔬种植中的智能分选、灌溉与环境控制',
  },
  {
    key: 'horticulture',
    domain: 'crop',
    name: '园艺',
    title: '园艺智农',
    subtitle: '温室、花卉与苗圃科技资讯全量信息流',
    icon: '🌸',
    nav: true,
    allowedSpecies: ['horticulture'],
    standard: '温室环控、植物工厂、水培与自动化采收',
  },
  {
    key: 'dog-cat',
    domain: 'companion',
    name: '猫犬',
    title: '猫犬科技',
    subtitle: '猫犬智能硬件与健康科技资讯全量信息流',
    icon: '🐕',
    nav: true,
    allowedSpecies: ['dog', 'cat'],
    standard: '猫犬的智能硬件、行为识别与健康检测设备',
    filters: [
      { key: 'dog', label: '犬', species: ['dog'] },
      { key: 'cat', label: '猫', species: ['cat'] },
    ],
  },
  {
    key: 'aquatics',
    domain: 'companion',
    name: '水族',
    title: '水族科技',
    subtitle: '观赏鱼与水族智能设备资讯全量信息流',
    icon: '🐠',
    nav: true,
    allowedSpecies: ['fish'],
    standard: '观赏鱼与水族的智能设备、水质控制与监测',
  },
  {
    key: 'exotic',
    domain: 'companion',
    name: '异宠',
    title: '异宠科技',
    subtitle: '爬宠、鸟类与小宠智能设备资讯全量信息流',
    icon: '🦎',
    nav: true,
    allowedSpecies: ['reptile', 'bird', 'small-mammal'],
    standard: '爬宠、鸟类与小宠的智能设备与健康监测',
    filters: [
      { key: 'reptile', label: '爬宠', species: ['reptile'] },
      { key: 'bird', label: '鸟类', species: ['bird'] },
      { key: 'small-mammal', label: '小宠', species: ['small-mammal'] },
    ],
  },
  {
    key: 'general',
    domain: 'aggtech',
    name: '综合',
    title: '综合',
    subtitle: '跨品类与综合资讯',
    icon: '📋',
    nav: false,
    allowedSpecies: ['general'],
    standard: '跨品类与综合技术',
  },
];

/** 物种标签：卡片上的小色标。种植业的标签沿用品类名，与历史数据兼容。 */
export const SPECIES: Record<string, { name: string; color: string }> = {
  pig: { name: '猪', color: '#ec4899' },
  poultry: { name: '禽', color: '#a78bfa' },
  cattle: { name: '牛', color: '#34d399' },
  sheep: { name: '羊', color: '#fbbf24' },
  'aqua-freshwater': { name: '淡水', color: '#38bdf8' },
  'aqua-marine': { name: '海水', color: '#1d4ed8' },
  dog: { name: '犬', color: '#fb923c' },
  cat: { name: '猫', color: '#e879f9' },
  reptile: { name: '爬宠', color: '#84cc16' },
  bird: { name: '鸟', color: '#22d3ee' },
  'small-mammal': { name: '小宠', color: '#7c3aed' },
  fish: { name: '观赏鱼', color: '#14b8a6' },
  field: { name: '大田', color: '#fb923c' },
  fruit: { name: '果蔬', color: '#f87171' },
  horticulture: { name: '园艺', color: '#e879f9' },
  general: { name: '综合', color: '#94a3b8' },
};

export const CHANNEL_KEYS: ChannelKey[] = CHANNELS.map((channel) => channel.key);
export const VALID_SPECIES: string[] = Object.keys(SPECIES);

/**
 * 旧 subcategory → 新频道键。
 * 重分类前后都靠它兜底，保证历史数据不会因为键改名而丢频道。
 */
export const LEGACY_CHANNEL_MAP: Record<string, ChannelKey> = {
  pig: 'swine-poultry',
  poultry: 'swine-poultry',
  cattle: 'cattle-sheep',
  sheep: 'cattle-sheep',
};

const CHANNEL_BY_KEY = new Map<ChannelKey, ChannelDef>(CHANNELS.map((channel) => [channel.key, channel]));

export function channelDef(key: ChannelKey): ChannelDef {
  return CHANNEL_BY_KEY.get(key) ?? CHANNEL_BY_KEY.get('general')!;
}

/** 把任意历史/脏值收敛到合法频道键，无法识别时落 general */
export function normalizeChannel(raw?: string | null): ChannelKey {
  const value = (raw || '').trim();
  if (!value) return 'general';
  if (CHANNEL_BY_KEY.has(value as ChannelKey)) return value as ChannelKey;
  return LEGACY_CHANNEL_MAP[value] ?? 'general';
}

/**
 * 判断原始值是否是一个「已知频道」（含旧键）。
 * normalizeChannel 会把未知值静默收敛成 general，因此调用方需要它来区分
 * 「AI 明确判为综合」与「AI 给了看不懂的值」。
 */
export function isKnownChannel(raw?: string | null): boolean {
  const value = (raw || '').trim();
  return CHANNEL_BY_KEY.has(value as ChannelKey) || Object.prototype.hasOwnProperty.call(LEGACY_CHANNEL_MAP, value);
}

export function domainOfChannel(key: ChannelKey): DomainKey {
  return channelDef(key).domain;
}

/** subcategory 或旧键 → 域，供导出与精选分组使用 */
export function domainOfSubcategory(raw?: string | null): DomainKey {
  return domainOfChannel(normalizeChannel(raw));
}

/**
 * 条目所属域。
 *
 * 首选 subcategory 推导（单一来源，与频道归一走同一条路），
 * 只有 subcategory 无法识别时才退回 category 字段——历史数据里
 * category 由 subcategory 映射而来，两者一致；这个兜底只防脏数据。
 */
export function domainOfItem(item: { subcategory?: string | null; category?: string | null }): DomainKey {
  const channel = normalizeChannel(item.subcategory);
  if (channel !== 'general') return domainOfChannel(channel);
  const raw = (item.category || '').trim();
  if (raw === 'livestock' || raw === 'crop' || raw === 'companion' || raw === 'aggtech') return raw;
  return 'aggtech';
}

export function navChannels(): ChannelDef[] {
  return CHANNELS.filter((channel) => channel.nav);
}

export function channelsOfDomain(domain: DomainKey): ChannelDef[] {
  return CHANNELS.filter((channel) => channel.domain === domain && channel.nav);
}

/**
 * 收敛 AI 返回的物种串：逗号分隔、最多两个、非法值丢弃。
 * 不属于该频道的物种会被丢弃（例如牛羊频道返回 dog）。
 * 全部丢弃时回退到该频道的第一个允许物种，保证卡片至少有标签。
 */
export function normalizeSpecies(raw: string | null | undefined, channel: ChannelKey): string {
  const allowed = channelDef(channel).allowedSpecies;
  const seen: string[] = [];
  for (const piece of (raw || '').split(',')) {
    const value = piece.trim().toLowerCase();
    if (!value || !VALID_SPECIES.includes(value)) continue;
    if (!allowed.includes(value)) continue;
    if (seen.includes(value)) continue;
    seen.push(value);
    if (seen.length >= 2) break;
  }
  if (seen.length === 0) return allowed[0] ?? 'general';
  return seen.join(',');
}

/** 频道允许的物种列表，供前端二级筛选与校验使用 */
export function allowedSpeciesOf(key: ChannelKey): string[] {
  return channelDef(key).allowedSpecies;
}

/**
 * 单条内容是否命中某个筛选 chip。判断集中在 taxonomy，
 * Timeline 只负责渲染——否则「按域 / 按频道 / 按物种」的判断会散进组件。
 */
export function matchesFilter(
  item: { subcategory?: string | null; category?: string | null; species?: string | null },
  filter: ChipFilter,
): boolean {
  if (filter.domains?.length) return filter.domains.includes(domainOfItem(item));
  if (filter.channels?.length) return filter.channels.includes(normalizeChannel(item.subcategory));
  if (filter.species?.length) return (item.species || '').split(',').some((value) => filter.species!.includes(value.trim()));
  return true;
}
