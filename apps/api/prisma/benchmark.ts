import { Prisma, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const slug = process.argv[2] || 'northstar';
  const organization = await prisma.organization.findUnique({
    where: { slug },
    select: { id: true },
  });
  if (!organization) {
    throw new Error(`Organization "${slug}" was not found`);
  }

  const query = (tx: Prisma.TransactionClient) =>
    tx.$queryRaw<Array<{ 'QUERY PLAN': string }>>`
      EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
      SELECT "id", "status", "total", "createdAt"
      FROM "Order"
      WHERE "organizationId" = ${organization.id}::uuid
      ORDER BY "createdAt" DESC
      LIMIT 50
    `;

  const indexedPlan = await prisma.$transaction((tx) => query(tx));
  const baselinePlan = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET LOCAL enable_indexscan = off');
    await tx.$executeRawUnsafe('SET LOCAL enable_bitmapscan = off');
    return query(tx);
  });

  console.log('Indexed tenant recent-orders query:');
  console.log(indexedPlan.map((row) => row['QUERY PLAN']).join('\n'));
  console.log('\nSequential-scan baseline:');
  console.log(baselinePlan.map((row) => row['QUERY PLAN']).join('\n'));
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
