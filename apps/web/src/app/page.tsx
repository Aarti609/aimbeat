'use client';

import { FormEvent, useEffect, useState } from 'react';
import {
  Activity,
  Boxes,
  Building2,
  ClipboardList,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  Package,
  ShoppingCart,
  Users,
  UsersRound,
} from 'lucide-react';
import { api, isDemoMode } from '@/lib/api';
import { CrudTable } from '@/components/CrudTable';
import { OperationalTable } from '@/components/OperationalTable';
import { OrdersTable } from '@/components/OrdersTable';

type Dashboard = {
  orderCount: number;
  paidRevenue: string;
  lowStock: Array<{ id: string; name: string; sku: string; availableStock: number }>;
  recentOrders: Array<{ id: string; status: string; total: string; customer: { name: string }; createdAt: string }>;
  notifications: Array<{ id: string; title: string; message: string; createdAt: string }>;
};
type UserRole = 'OWNER' | 'SALES' | 'INVENTORY';
type Tab =
  | 'overview'
  | 'organizations'
  | 'users'
  | 'customers'
  | 'products'
  | 'inventory'
  | 'orders'
  | 'payments'
  | 'invoices'
  | 'notifications'
  | 'audit-logs';

const navigation = [
  { id: 'overview', label: 'Dashboard', section: 'Workspace', icon: LayoutDashboard },
  { id: 'organizations', label: 'Organizations', section: 'Masters', icon: Building2, ownerOnly: true },
  { id: 'users', label: 'Users & roles', section: 'Masters', icon: Users, ownerOnly: true },
  { id: 'customers', label: 'Customers', section: 'Masters', icon: UsersRound },
  { id: 'products', label: 'Products', section: 'Masters', icon: Package },
  { id: 'inventory', label: 'Inventory', section: 'Masters', icon: Boxes },
  { id: 'orders', label: 'Orders', section: 'Transactions', icon: ShoppingCart },
  { id: 'payments', label: 'Payments', section: 'Transactions', icon: CreditCard, salesOrOwner: true },
  { id: 'invoices', label: 'Invoices', section: 'Transactions', icon: FileText, salesOrOwner: true },
  { id: 'notifications', label: 'Notifications', section: 'Activity', icon: Activity },
  { id: 'audit-logs', label: 'Audit logs', section: 'Activity', icon: ClipboardList, ownerOnly: true },
] as const;

export default function Home() {
  const [token, setToken] = useState('');
  const [role, setRole] = useState<UserRole | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [tab, setTab] = useState<Tab>('overview');

  useEffect(() => {
    setToken(localStorage.getItem('accessToken') || '');
    const savedRole = localStorage.getItem('userRole');
    if (savedRole === 'OWNER' || savedRole === 'SALES' || savedRole === 'INVENTORY') {
      setRole(savedRole);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    api('/dashboard')
      .then(setDashboard)
      .catch((reason) => setError(reason.message))
      .finally(() => setLoading(false));
  }, [token]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSigningIn(true);
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      const result = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: form.get('email'),
          password: form.get('password'),
          organizationSlug: form.get('organization'),
        }),
      });
      localStorage.setItem('accessToken', result.accessToken);
      localStorage.setItem('userRole', result.role);
      setRole(result.role);
      setToken(result.accessToken);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Login failed');
    } finally {
      setSigningIn(false);
    }
  }

  async function logout() {
    setError('');
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Logout failed');
    } finally {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('userRole');
      setToken('');
      setRole(null);
      setDashboard(null);
    }
  }

  const visibleNavigation = navigation
    .filter((item) => !('ownerOnly' in item) || role === 'OWNER')
    .filter((item) => !('salesOrOwner' in item) || role === 'OWNER' || role === 'SALES');

  if (!token) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-100 px-4">
        <form onSubmit={login} className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
          <div className="mb-8">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-500">Aimbeat</p>
            <h1 className="mt-2 text-3xl font-bold text-ink">Welcome back</h1>
            <p className="mt-2 text-sm text-slate-500">Sign in to your organization workspace</p>
            {isDemoMode && (
              <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                Local demo: data is saved in this browser only.
              </p>
            )}
          </div>
          <label className="block text-sm font-medium text-slate-700">Organization
            <input name="organization" defaultValue="northstar" required className="mt-2 w-full rounded-lg border border-slate-200 px-4 py-3 outline-none focus:border-amber-500" />
          </label>
          <label className="mt-4 block text-sm font-medium text-slate-700">Email
            <input name="email" type="email" defaultValue="northstar@aimbeat.test" required className="mt-2 w-full rounded-lg border border-slate-200 px-4 py-3 outline-none focus:border-amber-500" />
          </label>
          <label className="mt-4 block text-sm font-medium text-slate-700">Password
            <input name="password" type="password" defaultValue="Aimbeat@123" required className="mt-2 w-full rounded-lg border border-slate-200 px-4 py-3 outline-none focus:border-amber-500" />
          </label>
          {isDemoMode && (
            <p className="mt-3 text-xs leading-5 text-slate-500">
              Demo roles: {`northstar@aimbeat.test (Owner), sales.northstar@aimbeat.test (Sales), inventory.northstar@aimbeat.test (Inventory)`}. Password: Aimbeat@123.
            </p>
          )}
          {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button disabled={signingIn} className="mt-6 w-full rounded-lg bg-ink px-4 py-3 font-semibold text-white hover:bg-slate-800 disabled:opacity-60">
            {signingIn ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="flex flex-col bg-ink text-white lg:sticky lg:top-0 lg:h-screen">
        <div className="border-b border-white/10 px-6 py-6">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-amber-400">Aimbeat</p>
          <p className="mt-1 text-sm text-slate-300">Order management</p>
        </div>
        <nav aria-label="Main navigation" className="flex gap-1 overflow-x-auto px-3 py-4 lg:flex-1 lg:flex-col lg:overflow-y-auto">
          {visibleNavigation.map((item, index) => {
              const Icon = item.icon;
              return (
                <div key={item.id}>
                  {(index === 0 || visibleNavigation[index - 1].section !== item.section) && (
                    <p className={`px-3 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-wider text-slate-400 ${index === 0 ? 'lg:pt-1' : ''}`}>
                      {item.section}
                    </p>
                  )}
                  <button
                    onClick={() => setTab(item.id)}
                    aria-current={tab === item.id ? 'page' : undefined}
                    className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${tab === item.id ? 'bg-white/15 font-semibold text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                </div>
              );
            })}
        </nav>
        <div className="border-t border-white/10 p-4">
          <button onClick={logout} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-300 hover:bg-white/10 hover:text-white">
            <LogOut size={18} aria-hidden="true" />
            Logout
          </button>
        </div>
      </aside>
      <section className="min-w-0 p-5 md:p-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-slate-500">Workspace</p>
            <h1 className="mt-1 text-3xl font-bold">
              {navigation.find((item) => item.id === tab)?.label ?? 'Dashboard'}
            </h1>
          </div>
          {isDemoMode && (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
              Local demo
            </span>
          )}
        </header>
        {loading && <p className="mt-8 text-slate-500">Loading dashboard…</p>}
        {error && <p className="mt-8 rounded-lg bg-red-50 p-4 text-red-700">{error}</p>}
        {dashboard && tab === 'overview' && (
          <div className="mt-8">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[
                ['Orders', dashboard.orderCount],
                ['Paid revenue', `₹${dashboard.paidRevenue}`],
                ['Low stock', dashboard.lowStock.length],
                ['Notifications', dashboard.notifications.length],
              ].map(([label, value]) => (
                <article key={String(label)} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm text-slate-500">{label}</p>
                  <p className="mt-3 text-2xl font-bold">{value}</p>
                </article>
              ))}
            </div>
            <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
              <article className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <h2 className="border-b px-5 py-4 font-semibold">Recent orders</h2>
                {dashboard.recentOrders.length === 0 ? (
                  <p className="p-5 text-sm text-slate-500">No orders yet</p>
                ) : (
                  <div className="divide-y">
                    {dashboard.recentOrders.map((order) => (
                      <div key={order.id} className="grid grid-cols-[1fr_auto] gap-4 px-5 py-4 text-sm">
                        <div><p className="font-medium">{order.customer.name}</p><p className="text-slate-400">{order.id.slice(0, 8)}</p></div>
                        <div className="text-right"><p className="font-semibold">₹{order.total}</p><p className="capitalize text-slate-500">{order.status.toLowerCase()}</p></div>
                      </div>
                    ))}
                  </div>
                )}
              </article>
              <article className="rounded-xl border border-slate-200 bg-white">
                <h2 className="border-b px-5 py-4 font-semibold">Low stock</h2>
                {dashboard.lowStock.length === 0 ? (
                  <p className="p-5 text-sm text-slate-500">Stock levels are healthy</p>
                ) : (
                  dashboard.lowStock.map((product) => (
                    <div key={product.id} className="flex items-center justify-between border-b px-5 py-4 text-sm last:border-0">
                      <div><p className="font-medium">{product.name}</p><p className="text-slate-400">{product.sku}</p></div>
                      <span className="rounded-full bg-red-50 px-3 py-1 font-semibold text-red-700">{product.availableStock}</span>
                    </div>
                  ))
                )}
              </article>
            </div>
            <article className="mt-6 rounded-xl border border-slate-200 bg-white">
              <h2 className="border-b px-5 py-4 font-semibold">Notifications</h2>
              {dashboard.notifications.length === 0 ? (
                <p className="p-5 text-sm text-slate-500">No recent notifications</p>
              ) : (
                <div className="divide-y">
                  {dashboard.notifications.map((notification) => (
                    <div key={notification.id} className="px-5 py-4">
                      <p className="font-medium">{notification.title}</p>
                      <p className="mt-1 text-sm text-slate-500">{notification.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </div>
        )}
        {dashboard && tab === 'organizations' && (
          <CrudTable
            resource="organizations"
            title="Organizations"
            canWrite={role === 'OWNER'}
            canDelete={false}
            fields={[
              { name: 'code', label: 'Organization code', required: true },
              { name: 'slug', label: 'Workspace slug', required: true, editReadOnly: true },
              { name: 'name', label: 'Organization name', required: true },
              { name: 'email', label: 'Email', type: 'email', required: true },
              { name: 'phone', label: 'Phone' },
              { name: 'address', label: 'Address', type: 'textarea' },
              { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'INACTIVE'] },
            ]}
          />
        )}
        {dashboard && tab === 'users' && (
          <CrudTable
            resource="users"
            title="Users"
            canWrite={role === 'OWNER'}
            canDelete={role === 'OWNER'}
            fields={[
              { name: 'name', label: 'Full name', required: true },
              { name: 'email', label: 'Email', type: 'email', required: true },
              { name: 'password', label: 'Initial password', type: 'password', required: true, display: false },
              { name: 'role', label: 'Role', type: 'select', options: ['OWNER', 'SALES', 'INVENTORY'], required: true },
              { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'INACTIVE'] },
            ]}
          />
        )}
        {dashboard && tab === 'customers' && (
          <CrudTable
            resource="customers"
            title="Customers"
            canWrite={role === 'OWNER' || role === 'SALES'}
            canDelete={role === 'OWNER'}
            fields={[
              { name: 'code', label: 'Customer code', required: true },
              { name: 'name', label: 'Customer name', required: true },
              { name: 'email', label: 'Email', type: 'email' },
              { name: 'phone', label: 'Phone' },
              { name: 'address', label: 'Address', type: 'textarea' },
              { name: 'gstNumber', label: 'GST number' },
              { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'INACTIVE'] },
            ]}
          />
        )}
        {dashboard && tab === 'products' && (
          <CrudTable
            resource="products"
            title="Products"
            canWrite={role === 'OWNER' || role === 'INVENTORY'}
            canDelete={role === 'OWNER'}
            fields={[
              { name: 'sku', label: 'SKU', required: true },
              { name: 'name', label: 'Product name', required: true },
              { name: 'price', label: 'Price', type: 'number', required: true },
              { name: 'availableStock', label: 'Available stock', type: 'number', required: true },
              { name: 'reservedStock', label: 'Reserved', readOnly: true },
              { name: 'totalStock', label: 'Total stock', readOnly: true },
              { name: 'lowStockLimit', label: 'Low stock limit', type: 'number', required: true },
              { name: 'description', label: 'Description', type: 'textarea' },
              { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'INACTIVE'] },
            ]}
          />
        )}
        {dashboard && tab === 'orders' && <OrdersTable role={role} />}
        {dashboard && tab === 'inventory' && (
          <OperationalTable module="inventory" canManage={role === 'OWNER' || role === 'INVENTORY'} />
        )}
        {dashboard && tab === 'payments' && (
          <OperationalTable module="payments" canManage={role === 'OWNER'} />
        )}
        {dashboard && tab === 'invoices' && <OperationalTable module="invoices" />}
        {dashboard && tab === 'notifications' && <OperationalTable module="notifications" />}
        {dashboard && tab === 'audit-logs' && role === 'OWNER' && (
          <OperationalTable module="audit-logs" />
        )}
      </section>
    </main>
  );
}
