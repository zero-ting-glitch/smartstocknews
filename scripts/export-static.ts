/** 单独导出静态网页、RSS、JSON API 与信源健康状态。 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { exportStaticData } from '../src/lib/export-static';

const prisma = new PrismaClient();

exportStaticData(prisma)
  .then(result => console.log('Static data exported:', result))
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
