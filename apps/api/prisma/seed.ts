import { Prisma, PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('Aimbeat@123', 12);

  for (const [slug, name] of [
    ['northstar', 'Northstar Supplies'],
    ['bluepeak', 'Bluepeak Commerce'],
  ] as const) {
    const organization = await prisma.organization.upsert({
      where: { slug },
      update: { name },
      create: { name, slug },
    });

    const user = await prisma.user.upsert({
      where: { email: `${slug}@aimbeat.test` },
      update: { passwordHash, name: `${name} Owner` },
      create: {
        email: `${slug}@aimbeat.test`,
        passwordHash,
        name: `${name} Owner`,
      },
    });
    await prisma.membership.upsert({
      where: {
        organizationId_userId: {
          organizationId: organization.id,
          userId: user.id,
        },
      },
      update: { role: Role.OWNER },
      create: {
        organizationId: organization.id,
        userId: user.id,
        role: Role.OWNER,
      },
    });

    for (let index = 1; index <= 5; index++) {
      const email = `customer${index}@${slug}.test`;
      const customer = await prisma.customer.findFirst({
        where: { organizationId: organization.id, email },
        select: { id: true },
      });
      if (!customer) {
        await prisma.customer.create({
          data: {
            organizationId: organization.id,
            name: `Customer ${index}`,
            email,
          },
        });
      }
    }

    await prisma.product.upsert({
      where: {
        organizationId_sku: {
          organizationId: organization.id,
          sku: `${slug.toUpperCase()}-001`,
        },
      },
      update: {},
      create: {
        organizationId: organization.id,
        sku: `${slug.toUpperCase()}-001`,
        name: `${name} Keyboard`,
        price: new Prisma.Decimal('2499.00'),
        availableStock: 10,
        reservedStock: 0,
      },
    });
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
