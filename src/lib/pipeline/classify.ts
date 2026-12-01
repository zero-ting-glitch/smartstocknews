/**
 * 文章分类收敛：AI 频道键 → 信源默认 → 关键词兜底。
 *
 * 三个脚本（run-pipeline / resume-ai / fix-articles）共用这一份，
 * 避免各自维护一份枚举导致写出旧频道键（SPEC 12.3）。
 * category 一律由 taxonomy 从 subcategory 推导，AI 不参与域判断。
 */
import { domainOfChannel, isKnownChannel, normalizeChannel, type ChannelKey } from '../taxonomy';

export interface ClassifyInput {
  titleEn?: string | null;
  contentHtml?: string | null;
  contentFull?: string | null;
}

export interface ClassifySource {
  defaultSubcategory?: string | null;
}

export interface ClassifyResult {
  category: string;
  subcategory: ChannelKey;
}

export function classifyItem(item: ClassifyInput, source?: ClassifySource | null, aiChannel?: string | null): ClassifyResult {
  // 优先用 AI 返回的频道；未知值视为没判出来，交给后续回退
  if (aiChannel && isKnownChannel(aiChannel)) {
    const subcategory = normalizeChannel(aiChannel);
    return { category: domainOfChannel(subcategory), subcategory };
  }

  // 回退：信源默认频道（伴侣动物源靠这里直接归位）
  const fallbackChannel = normalizeChannel(source?.defaultSubcategory);
  if (fallbackChannel !== 'general') {
    return { category: domainOfChannel(fallbackChannel), subcategory: fallbackChannel };
  }

  // 回退：关键词匹配
  const text = `${item.titleEn || ''} ${item.contentHtml || ''} ${item.contentFull || ''}`.toLowerCase();
  const pick = (subcategory: ChannelKey): ClassifyResult => ({
    category: domainOfChannel(subcategory),
    subcategory,
  });

  // 水产先判：「fish farm」既含 fish 也含 farm，不能被大田抢走
  if (text.includes('aquaculture') || text.includes('fish farm') || text.includes('shrimp') || text.includes('salmon')
    || text.includes('tilapia') || text.includes('fishery') || text.includes('水产') || text.includes('渔业')) {
    return pick('aquaculture');
  }
  if (text.includes('pig') || text.includes('hog') || text.includes('swine') || text.includes('pork')) {
    return pick('swine-poultry');
  }
  if (text.includes('poultry') || text.includes('chicken') || text.includes('broiler') || text.includes('egg')) {
    return pick('swine-poultry');
  }
  if (text.includes('cattle') || text.includes('beef') || text.includes('dairy') || text.includes('cow')) {
    return pick('cattle-sheep');
  }
  if (text.includes('sheep') || text.includes('lamb') || text.includes('wool')) {
    return pick('cattle-sheep');
  }
  if (text.includes('corn') || text.includes('wheat') || text.includes('soybean') || text.includes('rice') || text.includes('grain')) {
    return pick('field');
  }
  if (text.includes('fruit') || text.includes('vegetable') || text.includes('harvest') || text.includes('orchard')) {
    return pick('fruit');
  }
  if (text.includes('greenhouse') || text.includes('nursery') || text.includes('floriculture') || text.includes('horticulture')) {
    return pick('horticulture');
  }
  // 伴侣动物兜底：放在农业之后，避免 "cattle dog" 这类词被抢
  if (text.includes('aquarium') || text.includes('fish tank') || text.includes('水族') || text.includes('观赏鱼')) {
    return pick('aquatics');
  }
  if (text.includes('reptile') || text.includes('terrarium') || text.includes('爬宠') || text.includes('hamster') || text.includes('parrot')) {
    return pick('exotic');
  }
  if (text.includes('dog') || text.includes('cat ') || text.includes('pet ') || text.includes('宠物') || text.includes('猫') || text.includes('狗')) {
    return pick('dog-cat');
  }

  return { category: 'aggtech', subcategory: 'general' };
}
