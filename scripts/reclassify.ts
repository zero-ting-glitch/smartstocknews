/**
 * 存量文章重分类（SPEC 12.8）
 *
 * 只输出 subcategory（频道键）+ species，不改 qualityScore / summaryZh /
 * translationZh / aiScores —— 重分类不应该影响已有内容质量。
 *
 * 用法：
 *   npx tsx scripts/reclassify.ts --dry-run        # 只打印，不写库
 *   npx tsx scripts/reclassify.ts --limit 30       # 抽检 30 篇（按等距取样）
 *   npx tsx scripts/reclassify.ts --yes            # 全量执行（先自己备份 prisma/dev.db）
 *
 * 附加参数：
 *   --verbose   逐条打印 原频道 → 新频道，人工抽检时看这个
 *
 * 每次运行都会在 reports/ 下写一份明细 JSON（含 AI 原始输出），
 * 用于核对准确率、以及出问题时定位是哪一批被改坏了。
 *
 * v2 不重评 pre_filter_rejected / ai_rejected 的存量，放开等于同时动三个变量。
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { PrismaClient } from '@prisma/client';
import { callDeepSeek, parseJson } from '../src/lib/ai/deepseek';
import { classifyItem } from '../src/lib/pipeline/classify';
import { normalizeSpecies, channelDef } from '../src/lib/taxonomy';

const prisma = new PrismaClient();
const CONCURRENCY = 5;
const DELAY_MS = 200;

interface ReclassifyResult {
  channel?: string;
  species?: string;
}

const CHANNEL_GUIDE = `- swine-poultry：猪业或禽业养殖（自动饲喂、环控、健康监测、屠宰加工自动化）
- cattle-sheep：牛业或羊业养殖（含奶牛、肉牛、羊）
- aquaculture：水产养殖（淡水或海水，鱼虾贝藻）
- field：大田作物（玉米、小麦、水稻、大豆等）
- fruit：果蔬种植
- horticulture：温室、花卉、苗圃、植物工厂
- dog-cat：猫犬智能硬件与健康科技
- aquatics：观赏鱼与水族设备
- exotic：爬宠、鸟类、小宠
- general：跨品类或无法归入`;

const SPECIES_HINT = `- swine-poultry → pig | poultry
- cattle-sheep → cattle | sheep
- aquaculture → aqua-freshwater | aqua-marine
- field → field；fruit → fruit；horticulture → horticulture
- dog-cat → dog | cat
- aquatics → fish
- exotic → reptile | bird | small-mammal
- general → general

species 只标**文章主体**的物种，通常只给 1 个。
不要因为正文提到、对比、举例、引用其他物种就给它打标（例：讲禽类沙门氏菌的稿子只给 poultry，不给 pig）。
只有整篇确实同等覆盖两个物种时才用逗号分隔，最多 2 个。`;

async function reclassifyOne(item: any): Promise<ReclassifyResult> {
  const snippet = (item.contentFull || item.contentHtml || '').slice(0, 2000);
  const prompt = `给下面的新闻归类，不要解释。

频道 channel 只能选一个：
${CHANNEL_GUIDE}

物种标签 species 按 channel 选，可多选（逗号分隔，最多2个）：
${SPECIES_HINT}

标题: ${item.titleEn || ''}
${item.summaryZh ? `摘要: ${item.summaryZh}` : ''}
${snippet ? `正文节选: ${snippet}` : ''}

只返回 JSON：{"channel":"...","species":"..."}`;

  const raw = await callDeepSeek(prompt, { maxTokens: 120 });
  const parsed = parseJson<ReclassifyResult>(raw);
  return { channel: parsed.channel, species: parsed.species };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 等距取样，避免抽检样本全落在最近的新闻上 */
function sampleEvenly<T>(list: T[], count: number): T[] {
  if (count >= list.length) return list;
  const step = list.length / count;
  const picked: T[] = [];
  for (let i = 0; i < count; i++) picked.push(list[Math.floor(i * step)]);
  return picked;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const confirmed = args.includes('--yes');
  const verbose = args.includes('--verbose');
  const limitIndex = args.indexOf('--limit');
  const limit = limitIndex >= 0 ? Number(args[limitIndex + 1]) : null;

  if (!dryRun && limit === null && !confirmed) {
    console.log('全量重分类会改写所有文章的 subcategory / species。');
    console.log('请先备份 prisma/dev.db，再执行：npx tsx scripts/reclassify.ts --yes');
    console.log('想先看效果：--dry-run；想抽检：--limit 30');
    return;
  }

  const all = await prisma.item.findMany({
    where: { isRelevant: true, aiScores: { not: null } },
    select: {
      id: true, sourceId: true, titleEn: true, summaryZh: true,
      contentFull: true, contentHtml: true, subcategory: true, species: true,
    },
    orderBy: { id: 'asc' },
  });

  const targets = limit !== null ? sampleEvenly(all, limit) : all;
  console.log(`=== 重分类 ${targets.length} 篇${dryRun ? '（dry-run，不写库）' : ''} ===\n`);

  const changes: { id: string; from: string; to: string }[] = [];
  // 明细留档：AI 原始返回也记下来，否则分错了无法判断是模型问题还是收敛规则问题
  const details: {
    id: string;
    title: string;
    from: string;
    to: string;
    aiChannel: string | null;
    aiSpecies: string | null;
    species: string;
  }[] = [];
  let processed = 0;
  let failed = 0;
  const startTime = Date.now();

  for (let i = 0; i < targets.length; i += CONCURRENCY) {
    const batch = targets.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(batch.map((item) => reclassifyOne(item)));

    for (let j = 0; j < results.length; j++) {
      const item = batch[j];
      const result = results[j];
      if (result.status !== 'fulfilled') {
        failed++;
        console.error(`  ✗ ${item.titleEn?.slice(0, 40)}: ${result.reason?.message?.slice(0, 80)}`);
        continue;
      }

      const { category, subcategory } = classifyItem(item, null, result.value.channel);
      const species = normalizeSpecies(result.value.species, subcategory);
      const from = item.subcategory || '(空)';

      details.push({
        id: item.id,
        title: (item.titleEn || '').slice(0, 70),
        from,
        to: subcategory,
        aiChannel: result.value.channel ?? null,
        aiSpecies: result.value.species ?? null,
        species,
      });

      if (from === subcategory && item.species === species) {
        processed++;
        continue;
      }

      if (verbose) {
        // \r 进度条之后要先换行，否则明细会被覆盖
        process.stdout.write(`\n  ${from} → ${subcategory}  [${species}]  ${(item.titleEn || '').slice(0, 56)}`);
      }

      changes.push({ id: item.id, from, to: subcategory });
      if (!dryRun) {
        await prisma.item.update({
          where: { id: item.id },
          data: { category, subcategory, species },
        });
      }
      processed++;
    }

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
    process.stdout.write(`\r  进度 ${processed + failed}/${targets.length} | ${elapsed}s | 变更 ${changes.length}`);
    await sleep(DELAY_MS);
  }

  console.log('\n');

  // 变更分布：看清哪类被大量改写，便于判断 AI 归类是否可信
  const distribution = new Map<string, number>();
  for (const change of changes) {
    const key = `${change.from} → ${change.to}`;
    distribution.set(key, (distribution.get(key) || 0) + 1);
  }
  console.log('=== 变更分布 ===');
  for (const [key, count] of [...distribution.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${key}: ${count}`);
  }

  const finalCounts = new Map<string, number>();
  for (const item of targets) {
    const changed = changes.find((change) => change.id === item.id);
    const channel = changed ? changed.to : (item.subcategory || 'general');
    finalCounts.set(channel, (finalCounts.get(channel) || 0) + 1);
  }
  console.log('\n=== 重分类后频道分布 ===');
  for (const [channel, count] of [...finalCounts.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${channelDef(channel as any).name}（${channel}）: ${count}`);
  }

  // 留档：抽检和事后回溯都靠它，不依赖终端滚屏
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
  const reportDir = join(process.cwd(), 'reports');
  mkdirSync(reportDir, { recursive: true });
  const reportPath = join(reportDir, `reclassify-${stamp}${dryRun ? '-dryrun' : ''}.json`);
  writeFileSync(reportPath, JSON.stringify({
    ranAt: new Date().toISOString(),
    dryRun,
    limit,
    total: targets.length,
    processed,
    failed,
    changed: changes.length,
    distribution: Object.fromEntries([...distribution.entries()].sort((a, b) => b[1] - a[1])),
    finalCounts: Object.fromEntries([...finalCounts.entries()].sort((a, b) => b[1] - a[1])),
    details,
  }, null, 2), 'utf8');
  console.log(`\n明细报告: ${reportPath}`);

  console.log(`\n处理 ${processed} 篇，失败 ${failed} 篇，实际变更 ${changes.length} 篇${dryRun ? '（未写库）' : ''}`);
  if (dryRun) console.log('去掉 --dry-run 即可写库；建议先用 --limit 30 抽检准确率。');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect().catch(() => {}));
