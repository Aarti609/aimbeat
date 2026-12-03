import { createHash } from 'crypto';
import { OrderStatus, Prisma, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const batchSize = 1000;
const orderCount = Number(process.env.PERFORMANCE_ORDER_COUNT || 100000);
const statuses = [
  OrderStatus.DRAFT,
  OrderStatus.CANCELLED,
];

function stableUuid(value: string) {
  const bytes = createHash('sha1')
    .update(`aimbeat-performance:${value}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function main() {
  if (!Number.isSafeInteger(orderCount) || orderCount < 1) {
    throw new Error('PERFORMANCE_ORDER_COUNT must be a positive integer');
  }

  const organizations = await prisma.organization.findMany({
    where: { slug: { in: ['northstar', 'bluepeak'] } },
    include: {
      customers: { select: { id: true }, orderBy: { id: 'asc' } },
      products: {
        select: { id: true, name: true, sku: true, price: true },
        orderBy: { id: 'asc' },
      },
    },
    orderBy: { slug: 'asc' },
  });
  if (
    organizations.length !== 2 ||
    organizations.some(
      (organization) =>
        organization.customers.length === 0 ||
        organization.products.length === 0,
    )
  ) {
    throw new Error('Run the standard seed first to create both tenant fixtures');
  }

  for (let start = 0; start < orderCount; start += batchSize) {
    const end = Math.min(start + batchSize, orderCount);
    const orders: Prisma.OrderCreateManyInput[] = [];
    const items: Prisma.OrderItemCreateManyInput[] = [];

    for (let index = start; index < end; index++) {
      const organization = organizations[index % organizations.length];
      const customer = organization.customers[index % organization.customers.length];
      const product = organization.products[index % organization.products.length];
      const quantity = (index % 5) + 1;
      const amount = new Prisma.Decimal(product.price).mul(quantity);
      const orderId = stableUuid(`order-${index}`);

      orders.push({
        id: orderId,
        organizationId: organization.id,
        customerId: customer.id,
        status: statuses[index % statuses.length],
        subtotal: amount,
        total: amount,
        createdAt: new Date(Date.UTC(2024, 0, 1) + index * 60 * 60 * 1000),
      });
      items.push({
        id: stableUuid(`item-${index}`),
        orderId,
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        quantity,
        unitPrice: product.price,
        lineTotal: amount,
      });
    }

    await prisma.order.createMany({ data: orders, skipDuplicates: true });
    await prisma.orderItem.createMany({ data: items, skipDuplicates: true });
    console.log(`Seeded performance fixtures through ${end}/${orderCount} orders`);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
