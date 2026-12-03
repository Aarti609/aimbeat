type DemoRole = 'OWNER' | 'SALES' | 'INVENTORY';

type DemoOrganization = {
  id: string;
  name: string;
  slug: string;
  code: string;
  email: string;
  phone: string;
  address: string;
  status: 'ACTIVE' | 'INACTIVE';
};

type DemoUser = {
  id: string;
  name: string;
  email: string;
  role: DemoRole;
  status: 'ACTIVE' | 'INACTIVE';
  passwordSalt: string;
  passwordHash: string;
};

type DemoCustomer = {
  id: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  gstNumber: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
};

type DemoProduct = {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  price: string;
  availableStock: number;
  reservedStock: number;
  lowStockLimit: number;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
};

type DemoOrderItem = {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
};

type DemoPayment = {
  id: string;
  provider: string;
  providerPaymentId: string | null;
  providerRefundId: string | null;
  amount: string;
  currency: string;
  status: string;
  idempotencyKey: string | null;
  refundAmount: string | null;
  refundedAt: string | null;
};

type DemoOrder = {
  id: string;
  customerId: string;
  status: string;
  subtotal: string;
  total: string;
  createdAt: string;
  updatedAt: string;
  items: DemoOrderItem[];
  payment: DemoPayment | null;
};

type DemoDatabase = {
  users: DemoUser[];
  customers: DemoCustomer[];
  products: DemoProduct[];
  orders: DemoOrder[];
  notifications: Array<{
    id: string;
    title: string;
    message: string;
    status: 'PROCESSED';
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    actor: string;
    action: string;
    entity: string;
    entityId: string;
    createdAt: string;
  }>;
};

const STORAGE_PREFIX = 'aimbeat-demo-v2:';
const ORGANIZATIONS_KEY = 'aimbeat-demo-organizations-v1';
const DEMO_PASSWORD = 'Aimbeat@123';
const ROLES: DemoRole[] = ['OWNER', 'SALES', 'INVENTORY'];

function createId() {
  return crypto.randomUUID();
}

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(value: string) {
  return new Uint8Array(value.match(/.{2}/g)?.map((part) => parseInt(part, 16)) ?? []);
}

async function hashPassword(password: string, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const hash = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 120_000, hash: 'SHA-256' },
    key,
    256,
  );
  return { salt: bytesToHex(salt), hash: bytesToHex(new Uint8Array(hash)) };
}

async function verifyPassword(password: string, user: DemoUser) {
  const { hash } = await hashPassword(password, hexToBytes(user.passwordSalt));
  const expected = hexToBytes(user.passwordHash);
  const actual = hexToBytes(hash);
  return expected.length === actual.length && actual.every((byte, index) => byte === expected[index]);
}

function money(value: number) {
  return value.toFixed(2);
}

function readOrganizations(): DemoOrganization[] {
  const stored = localStorage.getItem(ORGANIZATIONS_KEY);
  if (stored) return JSON.parse(stored) as DemoOrganization[];

  const organizations: DemoOrganization[] = [
    {
      id: createId(),
      name: 'Northstar Supplies',
      slug: 'northstar',
      code: 'NORTHSTAR',
      email: 'northstar@aimbeat.test',
      phone: '+91 98765 43210',
      address: 'Mumbai, India',
      status: 'ACTIVE',
    },
    {
      id: createId(),
      name: 'Bluepeak Commerce',
      slug: 'bluepeak',
      code: 'BLUEPEAK',
      email: 'bluepeak@aimbeat.test',
      phone: '+91 98765 43211',
      address: 'Pune, India',
      status: 'ACTIVE',
    },
  ];
  localStorage.setItem(ORGANIZATIONS_KEY, JSON.stringify(organizations));
  return organizations;
}

function saveOrganizations(organizations: DemoOrganization[]) {
  localStorage.setItem(ORGANIZATIONS_KEY, JSON.stringify(organizations));
}

async function createSeed(slug: string): Promise<DemoDatabase> {
  const now = new Date();
  const date = (daysAgo: number) =>
    new Date(now.getTime() - daysAgo * 86_400_000).toISOString();
  const defaultPassword = await hashPassword(DEMO_PASSWORD);
  const salesPassword = await hashPassword(DEMO_PASSWORD);
  const inventoryPassword = await hashPassword(DEMO_PASSWORD);
  const users: DemoUser[] = [
    {
      id: createId(),
      name: `${slug} Demo Owner`,
      email: `${slug}@aimbeat.test`,
      role: 'OWNER',
      status: 'ACTIVE',
      passwordSalt: defaultPassword.salt,
      passwordHash: defaultPassword.hash,
    },
    {
      id: createId(),
      name: `${slug} Sales`,
      email: `sales.${slug}@aimbeat.test`,
      role: 'SALES',
      status: 'ACTIVE',
      passwordSalt: salesPassword.salt,
      passwordHash: salesPassword.hash,
    },
    {
      id: createId(),
      name: `${slug} Inventory`,
      email: `inventory.${slug}@aimbeat.test`,
      role: 'INVENTORY',
      status: 'ACTIVE',
      passwordSalt: inventoryPassword.salt,
      passwordHash: inventoryPassword.hash,
    },
  ];
  const customers = Array.from({ length: 5 }, (_, index) => ({
    id: createId(),
    code: `CUST-${String(index + 1).padStart(3, '0')}`,
    name: ['Aarav Mehta', 'Mira Shah', 'Rohan Patel', 'Anaya Rao', 'Kabir Das'][index],
    email: `customer${index + 1}@${slug}.test`,
    phone: `+91 98765 4321${index}`,
    address: 'Mumbai, India',
    gstNumber: null,
    status: 'ACTIVE' as const,
    createdAt: date(30 - index),
  }));
  const products: DemoProduct[] = [
    {
      id: createId(),
      sku: `${slug.toUpperCase()}-KEY-001`,
      name: 'Wireless Keyboard',
      description: 'Compact wireless keyboard',
      price: '2499.00',
      availableStock: 9,
      reservedStock: 1,
      lowStockLimit: 5,
      status: 'ACTIVE',
      createdAt: date(20),
      updatedAt: date(0),
    },
    {
      id: createId(),
      sku: `${slug.toUpperCase()}-HDP-002`,
      name: 'Studio Headphones',
      description: 'Over-ear headphones for work and travel',
      price: '3999.00',
      availableStock: 24,
      reservedStock: 1,
      lowStockLimit: 5,
      status: 'ACTIVE',
      createdAt: date(18),
      updatedAt: date(0),
    },
    {
      id: createId(),
      sku: `${slug.toUpperCase()}-MSE-003`,
      name: 'Ergonomic Mouse',
      description: 'Bluetooth ergonomic mouse',
      price: '1599.00',
      availableStock: 3,
      reservedStock: 0,
      lowStockLimit: 5,
      status: 'ACTIVE',
      createdAt: date(15),
      updatedAt: date(0),
    },
  ];
  const orderItem = (productIndex: number, quantity: number): DemoOrderItem => {
    const product = products[productIndex];
    return {
      id: createId(),
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      quantity,
      unitPrice: product.price,
      lineTotal: money(Number(product.price) * quantity),
    };
  };
  const createOrder = (
    customerIndex: number,
    status: string,
    item: DemoOrderItem,
    daysAgo: number,
    payment: DemoPayment | null = null,
  ): DemoOrder => ({
    id: createId(),
    customerId: customers[customerIndex].id,
    status,
    subtotal: item.lineTotal,
    total: item.lineTotal,
    createdAt: date(daysAgo),
    updatedAt: date(daysAgo),
    items: [item],
    payment,
  });
  const capturedPayment: DemoPayment = {
    id: createId(),
    provider: 'SIMULATED',
    providerPaymentId: 'demo_seed_payment',
    providerRefundId: null,
    amount: '2499.00',
    currency: 'INR',
    status: 'CAPTURED',
    idempotencyKey: 'demo-seed-payment',
    refundAmount: null,
    refundedAt: null,
  };

  return {
    users,
    customers,
    products,
    orders: [
      createOrder(0, 'DRAFT', orderItem(2, 2), 0),
      createOrder(1, 'CONFIRMED', orderItem(1, 1), 1),
      createOrder(2, 'PAID', orderItem(0, 1), 2, capturedPayment),
    ],
    notifications: [
      {
        id: createId(),
        title: 'Welcome to your demo workspace',
        message: 'Explore orders, inventory, and customer management.',
        status: 'PROCESSED',
        createdAt: date(0),
      },
    ],
    auditLogs: [],
  };
}

async function readDatabase(slug: string): Promise<DemoDatabase> {
  const key = `${STORAGE_PREFIX}${slug}`;
  const stored = localStorage.getItem(key);
  if (stored) return JSON.parse(stored) as DemoDatabase;
  const seeded = await createSeed(slug);
  localStorage.setItem(key, JSON.stringify(seeded));
  return seeded;
}

function saveDatabase(slug: string, database: DemoDatabase) {
  localStorage.setItem(`${STORAGE_PREFIX}${slug}`, JSON.stringify(database));
}

function requireRecord<T extends { id: string }>(
  records: T[],
  id: string,
  label: string,
) {
  const record = records.find((item) => item.id === id);
  if (!record) throw new Error(`${label} not found`);
  return record;
}

function orderResponse(database: DemoDatabase, order: DemoOrder) {
  const customer = requireRecord(database.customers, order.customerId, 'Customer');
  return {
    ...order,
    customer: { id: customer.id, name: customer.name, email: customer.email },
  };
}

function paginated<T>(
  records: T[],
  params: URLSearchParams,
  searchText: (record: T) => string,
) {
  const search = params.get('search')?.trim().toLowerCase();
  const matching = search
    ? records.filter((record) => searchText(record).toLowerCase().includes(search))
    : records;
  const limitValue = Number(params.get('limit') || 20);
  const limit = Number.isInteger(limitValue) && limitValue > 0
    ? Math.min(limitValue, 100)
    : 20;
  const pageValue = Number(params.get('page') || 1);
  const page = Number.isInteger(pageValue) && pageValue > 0 ? pageValue : 1;
  const start = (page - 1) * limit;
  return {
    items: matching.slice(start, start + limit),
    total: matching.length,
    page,
    limit,
    totalPages: Math.ceil(matching.length / limit),
  };
}

function readBody(options: RequestInit) {
  if (typeof options.body !== 'string' || options.body.length === 0) return {};
  return JSON.parse(options.body) as Record<string, unknown>;
}

function requireString(body: Record<string, unknown>, key: string) {
  const value = body[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${key} is required`);
  }
  return value.trim();
}

function requireRole(role: DemoRole, allowed: DemoRole[]) {
  if (!allowed.includes(role)) throw new Error('You do not have permission to perform this action');
}

function recordAudit(
  database: DemoDatabase,
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
) {
  const actor = database.users.find((user) => user.id === actorId);
  database.auditLogs.unshift({
    id: createId(),
    actor: actor?.name ?? 'Demo user',
    action,
    entity,
    entityId,
    createdAt: new Date().toISOString(),
  });
}

export async function demoApi(path: string, options: RequestInit = {}) {
  const url = new URL(path, 'http://aimbeat-demo.local');
  const method = (options.method || 'GET').toUpperCase();
  const body = readBody(options);

  if (url.pathname === '/auth/login' && method === 'POST') {
    const slug = requireString(body, 'organizationSlug').toLowerCase();
    const email = requireString(body, 'email').toLowerCase();
    const password = requireString(body, 'password');
    const organization = readOrganizations().find(
      (item) => item.slug === slug && item.status === 'ACTIVE',
    );
    if (!organization) throw new Error('Organization is unavailable');
    const database = await readDatabase(slug);
    const user = database.users.find((item) => item.email === email);
    if (!user || user.status !== 'ACTIVE' || !(await verifyPassword(password, user))) {
      throw new Error('Invalid email or password, or this account is inactive');
    }
    const accessToken = `demo:${slug}:${user.role}:${user.id}`;
    localStorage.setItem('accessToken', accessToken);
    return {
      success: true,
      role: user.role,
      accessToken,
      user: { id: user.id, email, name: user.name },
      organization,
    };
  }

  if (url.pathname === '/auth/logout' && method === 'POST') {
    return { success: true, message: 'Logged out successfully' };
  }

  const token = localStorage.getItem('accessToken') || '';
  const session = /^demo:([a-z0-9-]+):(OWNER|SALES|INVENTORY)(?::([^:]+))?$/.exec(token);
  if (url.pathname === '/auth/refresh' && method === 'POST') {
    if (!session) throw new Error('Demo session expired. Please sign in again.');
    return { success: true, accessToken: token };
  }
  if (!session) throw new Error('Please sign in to the demo workspace.');

  const slug = session[1];
  const role = session[2] as DemoRole;
  const database = await readDatabase(slug);
  const activeOrganization = readOrganizations().find(
    (organization) => organization.slug === slug && organization.status === 'ACTIVE',
  );
  const sessionUser = session[3]
    ? database.users.find((user) => user.id === session[3])
    : database.users.find((user) => user.role === role && user.status === 'ACTIVE');
  if (!activeOrganization || !sessionUser || sessionUser.status !== 'ACTIVE' || sessionUser.role !== role) {
    localStorage.removeItem('accessToken');
    throw new Error('Your demo session is inactive. Please sign in again.');
  }
  const actorId = sessionUser.id;
  const pathname = url.pathname;
  let result: unknown;

  if (pathname === '/organizations' && method === 'GET') {
    requireRole(role, ['OWNER']);
    result = paginated(readOrganizations(), url.searchParams, (organization) =>
      `${organization.name} ${organization.code} ${organization.slug} ${organization.email}`,
    );
  } else if (pathname === '/organizations' && method === 'POST') {
    requireRole(role, ['OWNER']);
    const organizations = readOrganizations();
    const code = requireString(body, 'code').toUpperCase();
    const slugValue = requireString(body, 'slug').toLowerCase();
    if (!/^[a-z0-9-]+$/.test(slugValue)) throw new Error('Organization code must use letters, numbers, and hyphens');
    if (organizations.some((item) => item.code === code || item.slug === slugValue)) {
      throw new Error('Organization code or workspace slug already exists');
    }
    const organization: DemoOrganization = {
      id: createId(),
      name: requireString(body, 'name'),
      slug: slugValue,
      code,
      email: requireString(body, 'email').toLowerCase(),
      phone: typeof body.phone === 'string' ? body.phone.trim() : '',
      address: typeof body.address === 'string' ? body.address.trim() : '',
      status: 'ACTIVE',
    };
    organizations.unshift(organization);
    saveOrganizations(organizations);
    await readDatabase(slugValue);
    recordAudit(database, actorId, 'ORGANIZATION_CREATED', 'ORGANIZATION', organization.id);
    result = organization;
  } else if (pathname.startsWith('/organizations/') && method === 'PATCH') {
    requireRole(role, ['OWNER']);
    const organizationId = pathname.split('/')[2];
    const organizations = readOrganizations();
    const organization = requireRecord(organizations, organizationId, 'Organization');
    if (typeof body.name === 'string') organization.name = body.name.trim();
    if (typeof body.code === 'string') {
      const code = body.code.trim().toUpperCase();
      if (organizations.some((item) => item.code === code && item.id !== organization.id)) {
        throw new Error('An organization with this code already exists');
      }
      organization.code = code;
    }
    if (typeof body.email === 'string') organization.email = body.email.trim().toLowerCase();
    if (typeof body.phone === 'string') organization.phone = body.phone.trim();
    if (typeof body.address === 'string') organization.address = body.address.trim();
    if (body.status === 'ACTIVE' || body.status === 'INACTIVE') organization.status = body.status;
    if (organization.slug === slug && organization.status === 'INACTIVE') {
      throw new Error('The active workspace cannot deactivate itself');
    }
    saveOrganizations(organizations);
    recordAudit(database, actorId, 'ORGANIZATION_UPDATED', 'ORGANIZATION', organization.id);
    result = organization;
  } else if (pathname === '/users' && method === 'GET') {
    requireRole(role, ['OWNER']);
    const userPage = paginated(database.users, url.searchParams, (user) =>
      `${user.name} ${user.email} ${user.role} ${user.status}`,
    );
    result = {
      ...userPage,
      items: userPage.items.map(({ passwordSalt: _salt, passwordHash: _hash, ...user }) => user),
    };
  } else if (pathname === '/users' && method === 'POST') {
    requireRole(role, ['OWNER']);
    const email = requireString(body, 'email').toLowerCase();
    if (database.users.some((user) => user.email === email)) throw new Error('A user with this email already exists');
    const userRole = body.role;
    if (typeof userRole !== 'string' || !ROLES.includes(userRole as DemoRole)) throw new Error('Select a valid role');
    const password = requireString(body, 'password');
    if (password.length < 8) throw new Error('Password must be at least 8 characters');
    const credentials = await hashPassword(password);
    const user: DemoUser = {
      id: createId(),
      name: requireString(body, 'name'),
      email,
      role: userRole as DemoRole,
      status: 'ACTIVE',
      passwordSalt: credentials.salt,
      passwordHash: credentials.hash,
    };
    database.users.unshift(user);
    recordAudit(database, actorId, 'USER_CREATED', 'USER', user.id);
    const { passwordSalt: _salt, passwordHash: _hash, ...safeUser } = user;
    result = safeUser;
  } else if (pathname.startsWith('/users/') && method === 'PATCH') {
    requireRole(role, ['OWNER']);
    const userId = pathname.split('/')[2];
    const user = requireRecord(database.users, userId, 'User');
    if (user.id === actorId && body.status === 'INACTIVE') throw new Error('You cannot deactivate your own account');
    if (user.id === actorId && typeof body.role === 'string' && body.role !== user.role) {
      throw new Error('You cannot change your own role');
    }
    const activeOwners = database.users.filter((item) => item.role === 'OWNER' && item.status === 'ACTIVE').length;
    if (
      user.role === 'OWNER' &&
      user.status === 'ACTIVE' &&
      activeOwners <= 1 &&
      (body.status === 'INACTIVE' || (typeof body.role === 'string' && body.role !== 'OWNER'))
    ) {
      throw new Error('The organization must have at least one active owner');
    }
    if (typeof body.name === 'string') user.name = body.name.trim();
    if (typeof body.email === 'string') {
      const email = body.email.trim().toLowerCase();
      if (database.users.some((item) => item.email === email && item.id !== user.id)) throw new Error('A user with this email already exists');
      user.email = email;
    }
    if (typeof body.role === 'string' && ROLES.includes(body.role as DemoRole)) user.role = body.role as DemoRole;
    if (body.status === 'ACTIVE' || body.status === 'INACTIVE') user.status = body.status;
    if (typeof body.password === 'string' && body.password.length >= 8) {
      const credentials = await hashPassword(body.password);
      user.passwordSalt = credentials.salt;
      user.passwordHash = credentials.hash;
    }
    recordAudit(database, actorId, 'USER_UPDATED', 'USER', user.id);
    const { passwordSalt: _salt, passwordHash: _hash, ...safeUser } = user;
    result = safeUser;
  } else if (pathname.startsWith('/users/') && method === 'DELETE') {
    requireRole(role, ['OWNER']);
    const userId = pathname.split('/')[2];
    if (userId === actorId) throw new Error('You cannot delete your own account');
    const user = requireRecord(database.users, userId, 'User');
    if (user.role === 'OWNER' && user.status === 'ACTIVE' && database.users.filter((item) => item.role === 'OWNER' && item.status === 'ACTIVE').length <= 1) {
      throw new Error('The organization must have at least one active owner');
    }
    database.users = database.users.filter((item) => item.id !== userId);
    recordAudit(database, actorId, 'USER_DELETED', 'USER', user.id);
    result = { success: true };
  } else if (pathname === '/dashboard' && method === 'GET') {
    const recentOrders = [...database.orders]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 10)
      .map((order) => ({
        ...orderResponse(database, order),
        customer: { name: orderResponse(database, order).customer.name },
      }));
    result = {
      orderCount: database.orders.length,
      paidRevenue: money(
        database.orders.reduce(
          (sum, order) =>
            sum + (order.payment?.status === 'CAPTURED' ? Number(order.payment.amount) : 0),
          0,
        ),
      ),
      lowStock: database.products
        .filter((product) => product.status === 'ACTIVE' && product.availableStock <= product.lowStockLimit)
        .sort((a, b) => a.availableStock - b.availableStock)
        .slice(0, 10),
      recentOrders,
      notifications: database.notifications.slice(0, 10),
    };
  } else if (/^\/(customers|products)(\/[^/]+)?$/.test(pathname)) {
    const [, resource, recordId] = /^\/(customers|products)(?:\/([^/]+))?$/.exec(pathname)!;
    const isCustomer = resource === 'customers';
    const basePath = `/${resource}`;
    if (method === 'GET' && pathname === basePath) {
      const status = url.searchParams.get('status');
      if (isCustomer) {
        const filtered = status
          ? database.customers.filter((customer) => customer.status === status)
          : database.customers;
        result = paginated(filtered, url.searchParams, (customer) =>
          `${customer.code} ${customer.name} ${customer.email || ''} ${customer.phone || ''}`,
        );
      } else {
        const products = database.products.map((product) => ({
          ...product,
          totalStock: product.availableStock + product.reservedStock,
        }));
        const filtered = status
          ? products.filter((product) => product.status === status)
          : products;
        result = paginated(filtered, url.searchParams, (product) =>
          `${product.sku} ${product.name} ${product.description || ''}`,
        );
      }
    } else if (method === 'POST' && pathname === basePath) {
      requireRole(role, isCustomer ? ['OWNER', 'SALES'] : ['OWNER', 'INVENTORY']);
      const now = new Date().toISOString();
      if (isCustomer) {
        const code = requireString(body, 'code').toUpperCase();
        if (database.customers.some((customer) => customer.code === code)) {
          throw new Error('A customer with this code already exists in your organization');
        }
        const customer: DemoCustomer = {
          id: createId(),
          code,
          name: requireString(body, 'name'),
          email: typeof body.email === 'string' && body.email.trim() ? body.email.trim().toLowerCase() : null,
          phone: typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : null,
          address: typeof body.address === 'string' && body.address.trim() ? body.address.trim() : null,
          gstNumber: typeof body.gstNumber === 'string' && body.gstNumber.trim() ? body.gstNumber.trim().toUpperCase() : null,
          status: body.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
          createdAt: now,
        };
        database.customers.unshift(customer);
        recordAudit(database, actorId, 'CUSTOMER_CREATED', 'CUSTOMER', customer.id);
        result = customer;
      } else {
        const sku = requireString(body, 'sku').toUpperCase();
        const price = Number(body.price);
        const availableStock = Number(body.availableStock);
        const lowStockLimit = Number(body.lowStockLimit);
        if (database.products.some((product) => product.sku === sku)) {
          throw new Error('A product with this SKU already exists in your organization');
        }
        if (!Number.isFinite(price) || price <= 0) throw new Error('Price must be greater than zero');
        if (!Number.isInteger(availableStock) || availableStock < 0) throw new Error('Stock must be a non-negative whole number');
        if (!Number.isInteger(lowStockLimit) || lowStockLimit < 0) throw new Error('Low stock limit must be a non-negative whole number');
        const product: DemoProduct = {
          id: createId(),
          sku,
          name: requireString(body, 'name'),
          description: typeof body.description === 'string' ? body.description.trim() || null : null,
          price: money(price),
          availableStock,
          reservedStock: 0,
          lowStockLimit,
          status: body.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
          createdAt: now,
          updatedAt: now,
        };
        database.products.unshift(product);
        recordAudit(database, actorId, 'PRODUCT_CREATED', 'PRODUCT', product.id);
        result = product;
      }
    } else if (method === 'PATCH' && recordId) {
      requireRole(role, isCustomer ? ['OWNER', 'SALES'] : ['OWNER', 'INVENTORY']);
      if (isCustomer) {
        const customer = requireRecord(database.customers, recordId, 'Customer');
        if (typeof body.code === 'string') {
          const code = body.code.trim().toUpperCase();
          if (database.customers.some((item) => item.code === code && item.id !== customer.id)) throw new Error('A customer with this code already exists');
          customer.code = code;
        }
        if (typeof body.name === 'string') customer.name = body.name.trim();
        if (typeof body.email === 'string') customer.email = body.email.trim().toLowerCase() || null;
        if (typeof body.phone === 'string') customer.phone = body.phone.trim() || null;
        if (typeof body.address === 'string') customer.address = body.address.trim() || null;
        if (typeof body.gstNumber === 'string') customer.gstNumber = body.gstNumber.trim().toUpperCase() || null;
        if (body.status === 'ACTIVE' || body.status === 'INACTIVE') customer.status = body.status;
        recordAudit(database, actorId, 'CUSTOMER_UPDATED', 'CUSTOMER', customer.id);
        result = customer;
      } else {
        const product = requireRecord(database.products, recordId, 'Product');
        if (typeof body.sku === 'string') {
          const sku = body.sku.trim().toUpperCase();
          if (database.products.some((item) => item.sku === sku && item.id !== product.id)) throw new Error('A product with this SKU already exists');
          product.sku = sku;
        }
        if (typeof body.name === 'string') product.name = body.name.trim();
        if (typeof body.description === 'string') product.description = body.description.trim() || null;
        if (body.price !== undefined) {
          const price = Number(body.price);
          if (!Number.isFinite(price) || price <= 0) throw new Error('Price must be greater than zero');
          product.price = money(price);
        }
        if (body.lowStockLimit !== undefined) {
          const lowStockLimit = Number(body.lowStockLimit);
          if (!Number.isInteger(lowStockLimit) || lowStockLimit < 0) throw new Error('Low stock limit must be a non-negative whole number');
          product.lowStockLimit = lowStockLimit;
        }
        if (body.status === 'ACTIVE' || body.status === 'INACTIVE') product.status = body.status;
        product.updatedAt = new Date().toISOString();
        recordAudit(database, actorId, 'PRODUCT_UPDATED', 'PRODUCT', product.id);
        result = product;
      }
    } else if (method === 'DELETE' && recordId) {
      requireRole(role, ['OWNER']);
      if (isCustomer && database.orders.some((order) => order.customerId === recordId)) {
        throw new Error('This customer cannot be deleted because it has existing orders');
      }
      if (!isCustomer && database.orders.some((order) => order.items.some((item) => item.productId === recordId))) {
        throw new Error('This product cannot be deleted because it is used in existing orders');
      }
      if (isCustomer) database.customers = database.customers.filter((item) => item.id !== recordId);
      else database.products = database.products.filter((item) => item.id !== recordId);
      recordAudit(database, actorId, `${resource.toUpperCase().slice(0, -1)}_DELETED`, resource.toUpperCase(), recordId);
      result = { success: true, message: `${resource.slice(0, -1)} deleted successfully` };
    } else {
      throw new Error(`Unsupported ${method} operation for ${pathname}`);
    }
  } else if (pathname === '/inventory' && method === 'GET') {
    const status = url.searchParams.get('status');
    const stock = database.products.map((product) => ({
      ...product,
      totalStock: product.availableStock + product.reservedStock,
    }));
    result = paginated(
      status === 'LOW' ? stock.filter((product) => product.availableStock <= product.lowStockLimit) : stock,
      url.searchParams,
      (product) => `${product.sku} ${product.name}`,
    );
  } else if (pathname.startsWith('/inventory/products/') && pathname.endsWith('/stock') && method === 'PATCH') {
    requireRole(role, ['OWNER', 'INVENTORY']);
    const productId = pathname.split('/')[3];
    const product = requireRecord(database.products, productId, 'Product');
    const availableStock = Number(body.availableStock);
    if (!Number.isInteger(availableStock) || availableStock < 0) throw new Error('Stock must be a non-negative whole number');
    product.availableStock = availableStock;
    product.updatedAt = new Date().toISOString();
    recordAudit(database, actorId, 'STOCK_ADJUSTED', 'PRODUCT', product.id);
    result = { success: true, message: 'Stock adjusted successfully', product, reason: body.reason };
  } else if (pathname === '/payments' && method === 'GET') {
    requireRole(role, ['OWNER', 'SALES']);
    const payments = database.orders
      .filter((order) => order.payment)
      .map((order) => ({
        ...order.payment!,
        orderId: order.id,
        orderStatus: order.status,
        customerName: requireRecord(database.customers, order.customerId, 'Customer').name,
        createdAt: order.updatedAt,
      }));
    result = paginated(payments, url.searchParams, (payment) =>
      `${payment.orderId} ${payment.customerName} ${payment.providerPaymentId || ''} ${payment.status}`,
    );
  } else if (pathname === '/invoices' && method === 'GET') {
    requireRole(role, ['OWNER', 'SALES']);
    const invoices = database.orders.map((order) => ({
      id: order.id,
      createdAt: order.createdAt,
      status: order.status,
      total: order.total,
      paymentStatus: order.payment?.status || 'PENDING',
      customerName: requireRecord(database.customers, order.customerId, 'Customer').name,
    }));
    result = paginated(invoices, url.searchParams, (invoice) =>
      `${invoice.id} ${invoice.customerName} ${invoice.status} ${invoice.paymentStatus}`,
    );
  } else if (pathname === '/notifications' && method === 'GET') {
    result = paginated(database.notifications, url.searchParams, (notification) =>
      `${notification.title} ${notification.message} ${notification.status}`,
    );
  } else if (pathname === '/audit-logs' && method === 'GET') {
    requireRole(role, ['OWNER']);
    result = paginated(database.auditLogs, url.searchParams, (entry) =>
      `${entry.actor} ${entry.action} ${entry.entity} ${entry.entityId}`,
    );
  } else if (pathname === '/orders' && method === 'GET') {
    let orders = [...database.orders];
    const status = url.searchParams.get('status');
    const search = url.searchParams.get('search')?.trim().toLowerCase();
    if (status) orders = orders.filter((order) => order.status === status);
    if (search) {
      orders = orders.filter((order) =>
        order.id.toLowerCase().includes(search) ||
        order.id.slice(0, 8).toLowerCase().includes(search) ||
        (database.customers
          .find((customer) => customer.id === order.customerId)
          ?.name.toLowerCase()
          .includes(search) ?? false),
      );
    }
    orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const pageValue = Number(url.searchParams.get('page') || 1);
    const page = Number.isInteger(pageValue) && pageValue > 0 ? pageValue : 1;
    const limitValue = Number(url.searchParams.get('limit') || 20);
    const limit = Number.isInteger(limitValue) && limitValue > 0
      ? Math.min(limitValue, 100)
      : 20;
    result = {
      items: orders
        .slice((page - 1) * limit, page * limit)
        .map((order) => orderResponse(database, order)),
      total: orders.length,
      page,
      limit,
      totalPages: Math.ceil(orders.length / limit),
    };
  } else if (pathname === '/orders' && method === 'POST') {
    requireRole(role, ['OWNER', 'SALES']);
    const customerId = requireString(body, 'customerId');
    requireRecord(database.customers, customerId, 'Customer');
    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw new Error('An order must contain at least one item');
    }
    const productIds = body.items.map((item) => (item as Record<string, unknown>).productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new Error('A product can only appear once in an order');
    }
    const items = body.items.map((rawItem) => {
      const item = rawItem as Record<string, unknown>;
      const product = requireRecord(database.products, String(item.productId), 'Product');
      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity <= 0) throw new Error('Quantity must be a positive whole number');
      if (product.availableStock < quantity) throw new Error(`Insufficient available stock for ${product.name}`);
      return {
        id: createId(),
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        quantity,
        unitPrice: product.price,
        lineTotal: money(Number(product.price) * quantity),
      };
    });
    const total = money(items.reduce((sum, item) => sum + Number(item.lineTotal), 0));
    const now = new Date().toISOString();
    const order: DemoOrder = {
      id: createId(),
      customerId,
      status: 'DRAFT',
      subtotal: total,
      total,
      createdAt: now,
      updatedAt: now,
      items,
      payment: null,
    };
    database.orders.unshift(order);
    recordAudit(database, actorId, 'ORDER_CREATED', 'ORDER', order.id);
    result = orderResponse(database, order);
  } else if (pathname.startsWith('/orders/')) {
    const [, , orderId, action] = pathname.split('/');
    const order = requireRecord(database.orders, orderId, 'Order');
    if (!action && method === 'PATCH') {
      requireRole(role, ['OWNER', 'SALES']);
      if (order.status !== 'DRAFT') throw new Error('Only draft orders can be edited');
      const customerId = requireString(body, 'customerId');
      requireRecord(database.customers, customerId, 'Customer');
      if (!Array.isArray(body.items) || body.items.length === 0) throw new Error('An order must contain at least one item');
      const productIds = body.items.map((item) => (item as Record<string, unknown>).productId);
      if (new Set(productIds).size !== productIds.length) throw new Error('A product can only appear once in an order');
      const items = body.items.map((rawItem) => {
        const item = rawItem as Record<string, unknown>;
        const product = requireRecord(database.products, String(item.productId), 'Product');
        const quantity = Number(item.quantity);
        if (!Number.isInteger(quantity) || quantity <= 0) throw new Error('Quantity must be a positive whole number');
        if (product.availableStock < quantity) throw new Error(`Insufficient available stock for ${product.name}`);
        return {
          id: createId(),
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          quantity,
          unitPrice: product.price,
          lineTotal: money(Number(product.price) * quantity),
        };
      });
      order.customerId = customerId;
      order.items = items;
      order.subtotal = money(items.reduce((sum, item) => sum + Number(item.lineTotal), 0));
      order.total = order.subtotal;
      order.updatedAt = new Date().toISOString();
      recordAudit(database, actorId, 'ORDER_UPDATED', 'ORDER', order.id);
      result = orderResponse(database, order);
    } else if (action === 'invoice' && method === 'GET') {
      const customer = requireRecord(database.customers, order.customerId, 'Customer');
      result = {
        id: order.id,
        createdAt: order.createdAt,
        status: order.status,
        customer,
        items: order.items,
        subtotal: order.subtotal,
        total: order.total,
        payment: order.payment,
      };
    } else if (method === 'POST' && action === 'confirm') {
      requireRole(role, ['OWNER', 'SALES']);
      if (order.status !== 'DRAFT') throw new Error('Only draft orders can be confirmed');
      for (const item of order.items) {
        const product = requireRecord(database.products, item.productId, 'Product');
        if (product.availableStock < item.quantity) throw new Error(`Insufficient stock for product ${item.productName}`);
      }
      for (const item of order.items) {
        const product = requireRecord(database.products, item.productId, 'Product');
        product.availableStock -= item.quantity;
        product.reservedStock += item.quantity;
      }
      order.status = 'CONFIRMED';
      order.updatedAt = new Date().toISOString();
      recordAudit(database, actorId, 'ORDER_CONFIRMED', 'ORDER', order.id);
      database.notifications.unshift({
        id: createId(),
        title: 'Order confirmed',
        message: `Order ${order.id.slice(0, 8)} was confirmed`,
        status: 'PROCESSED',
        createdAt: order.updatedAt,
      });
      result = { success: true, message: 'Order confirmed and stock reserved successfully', order };
    } else if (method === 'POST' && action === 'cancel') {
      requireRole(role, ['OWNER', 'SALES']);
      if (!['DRAFT', 'CONFIRMED'].includes(order.status)) {
        throw new Error('Only draft or confirmed unpaid orders can be cancelled');
      }
      if (order.status === 'CONFIRMED') {
        if (order.payment?.status === 'CAPTURED') throw new Error('Paid orders cannot be cancelled');
        for (const item of order.items) {
          const product = requireRecord(database.products, item.productId, 'Product');
          product.availableStock += item.quantity;
          product.reservedStock -= item.quantity;
        }
      }
      order.status = 'CANCELLED';
      order.updatedAt = new Date().toISOString();
      recordAudit(database, actorId, 'ORDER_CANCELLED', 'ORDER', order.id);
      database.notifications.unshift({
        id: createId(),
        title: 'Order cancelled',
        message: `Order ${order.id.slice(0, 8)} was cancelled`,
        status: 'PROCESSED',
        createdAt: order.updatedAt,
      });
      result = orderResponse(database, order);
    } else if (method === 'POST' && action === 'fulfill') {
      requireRole(role, ['OWNER', 'INVENTORY']);
      if (order.status !== 'PAID' || order.payment?.status !== 'CAPTURED') {
        throw new Error('A captured payment is required before fulfillment');
      }
      for (const item of order.items) {
        const product = requireRecord(database.products, item.productId, 'Product');
        product.reservedStock -= item.quantity;
      }
      order.status = 'FULFILLED';
      order.updatedAt = new Date().toISOString();
      recordAudit(database, actorId, 'ORDER_FULFILLED', 'ORDER', order.id);
      result = orderResponse(database, order);
    } else {
      throw new Error(`Unsupported order operation for ${pathname}`);
    }
  } else if (pathname.startsWith('/payments/orders/') && pathname.endsWith('/simulate') && method === 'POST') {
    requireRole(role, ['OWNER', 'SALES']);
    const orderId = pathname.split('/')[3];
    const order = requireRecord(database.orders, orderId, 'Order');
    const headers = new Headers(options.headers);
    const key = headers.get('idempotency-key')?.trim() || `simulated-payment-${orderId}`;
    if (key.length > 255) throw new Error('Idempotency key is too long');
    const keyOwner = database.orders.find((candidate) => candidate.payment?.idempotencyKey === key);
    if (keyOwner && keyOwner.id !== orderId) throw new Error('This idempotency key has already been used');
    if (order.payment?.provider === 'SIMULATED' && order.payment.idempotencyKey === key && ['CAPTURED', 'REFUNDED'].includes(order.payment.status)) {
      result = orderResponse(database, order);
    } else {
      if (order.status !== 'CONFIRMED') throw new Error('Only confirmed orders can be paid');
      if (order.payment && order.payment.provider !== 'SIMULATED') throw new Error('This order already has an external payment in progress');
      order.payment = {
        id: order.payment?.id || createId(),
        provider: 'SIMULATED',
        providerPaymentId: `simulated_${orderId}`,
        providerRefundId: null,
        amount: order.total,
        currency: 'INR',
        status: 'CAPTURED',
        idempotencyKey: key,
        refundAmount: null,
        refundedAt: null,
      };
      order.status = 'PAID';
      order.updatedAt = new Date().toISOString();
      recordAudit(database, actorId, 'PAYMENT_SIMULATED', 'ORDER', order.id);
      database.notifications.unshift({
        id: createId(),
        title: 'Payment received',
        message: `Payment for order ${order.id.slice(0, 8)} was captured`,
        status: 'PROCESSED',
        createdAt: order.updatedAt,
      });
      result = orderResponse(database, order);
    }
  } else if (pathname.startsWith('/payments/orders/') && pathname.endsWith('/refund') && method === 'POST') {
    requireRole(role, ['OWNER']);
    const orderId = pathname.split('/')[3];
    const order = requireRecord(database.orders, orderId, 'Order');
    if (!order.payment || order.payment.status !== 'CAPTURED' || !order.payment.providerPaymentId) {
      throw new Error('Only captured payments can be refunded');
    }
    order.payment.status = 'REFUNDED';
    order.payment.providerRefundId = `simulated_refund_${orderId}`;
    order.payment.refundAmount = order.payment.amount;
    order.payment.refundedAt = new Date().toISOString();
    order.updatedAt = new Date().toISOString();
    recordAudit(database, actorId, 'PAYMENT_REFUNDED', 'ORDER', order.id);
    result = orderResponse(database, order);
  } else if (pathname.startsWith('/payments/orders/') && pathname.endsWith('/checkout')) {
    throw new Error('Online gateway checkout is disabled in local demo mode. Use Simulate payment instead.');
  } else if (pathname === '/payments/reconcile' && method === 'POST') {
    result = { success: true, reconciled: 0 };
  } else if (pathname === '/payments/verify' && method === 'POST') {
    throw new Error('Online gateway verification is disabled in local demo mode.');
  } else {
    throw new Error(`Demo mode does not support ${method} ${pathname}`);
  }

  saveDatabase(slug, database);
  return result;
}
