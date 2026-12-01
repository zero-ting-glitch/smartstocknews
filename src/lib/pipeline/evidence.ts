import type { PrismaClient } from '@prisma/client';

/** URL 与 itemId+sourceId 双唯一约束共同保证重复运行不增加多源计数。 */
export async function recordSourceEvidence(
  prisma: PrismaClient,
  itemId: string,
  sourceId: string,
  article: { url: string; title: string },
): Promise<{ count: number; created: boolean }> {
  let created = false;
  try {
    await prisma.itemSourceEvidence.create({ data: { itemId, sourceId, url: article.url, title: article.title } });
    created = true;
  } catch (error) {
    if ((error as { code?: string }).code !== 'P2002') throw error;
  }
  const count = Math.max(1, await prisma.itemSourceEvidence.count({ where: { itemId } }));
  await prisma.item.update({ where: { id: itemId }, data: { multiSourceCount: count } });
  return { count, created };
}
