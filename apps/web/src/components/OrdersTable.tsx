'use client';

import { FormEvent, useEffect, useState } from 'react';
import {
  Banknote,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  LoaderCircle,
  PackageCheck,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { TableAction } from '@/components/TableAction';

type Order = {
  id: string;
  customerId: string;
  createdAt: string;
  status: string;
  total: string;
  customer: { id: string; name: string };
  items: Array<{ id: string; productId: string; quantity: number; productName: string }>;
  payment?: {
    status: string;
    provider: string;
    providerRefundId?: string | null;
  } | null;
};

type Customer = { id: string; name: string };
type Product = { id: string; name: string; price: string };
type Invoice = {
  id: string;
  createdAt: string;
  status: string;
  customer: { name: string; email?: string | null; phone?: string | null };
  items: Array<{
    id: string;
    productName: string;
    sku: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
  }>;
  subtotal: string;
  total: string;
};

export function OrdersTable({
  role,
}: {
  role: 'OWNER' | 'SALES' | 'INVENTORY' | null;
}) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [payingOrderId, setPayingOrderId] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [paymentIdempotencyKeys, setPaymentIdempotencyKeys] = useState<
    Record<string, string>
  >({});
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [open, setOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [lines, setLines] = useState<Array<{ productId: string; quantity: number }>>([
    { productId: '', quantity: 1 },
  ]);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const orderParams = new URLSearchParams({
        limit: '20',
        page: String(page),
        search,
      });
      if (statusFilter) orderParams.set('status', statusFilter);
      const [orderResult, customerResult, productResult] = await Promise.all([
        api(`/orders?${orderParams.toString()}`),
        api('/customers?limit=100'),
        api('/products?limit=100'),
      ]);
      setOrders(orderResult.items);
      setTotalPages(orderResult.totalPages || 1);
      setCustomers(customerResult.items);
      setProducts(productResult.items);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load orders');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [search, statusFilter, page]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const isEditing = Boolean(editingOrder);
    setError('');
    setNotice('');
    try {
      await api(editingOrder ? `/orders/${editingOrder.id}` : '/orders', {
        method: editingOrder ? 'PATCH' : 'POST',
        body: JSON.stringify({
          customerId,
          items: lines.filter((line) => line.productId),
        }),
      });
      setOpen(false);
      setEditingOrder(null);
      setCustomerId('');
      setLines([{ productId: '', quantity: 1 }]);
      setPage(1);
      await load();
      setNotice(isEditing ? 'Draft order updated.' : 'Draft order created.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to create order');
    }
  }

  function editDraft(order: Order) {
    setEditingOrder(order);
    setCustomerId(order.customerId);
    setLines(order.items.map(({ productId, quantity }) => ({ productId, quantity })));
    setOpen(true);
  }

  async function action(
    orderId: string,
    actionName: 'confirm' | 'cancel' | 'fulfill',
  ) {
    setError('');
    setNotice('');
    try {
      await api(`/orders/${orderId}/${actionName}`, { method: 'POST' });
      await load();
      setNotice({
        confirm: 'Order confirmed and stock reserved.',
        cancel: 'Order cancelled and reserved stock released.',
        fulfill: 'Order fulfilled.',
      }[actionName]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `Unable to ${actionName}`);
    }
  }

  async function simulatePayment(order: Order) {
    setError('');
    setNotice('');
    setPayingOrderId(order.id);
    const idempotencyKey =
      paymentIdempotencyKeys[order.id] || crypto.randomUUID();
    setPaymentIdempotencyKeys((keys) => ({
      ...keys,
      [order.id]: idempotencyKey,
    }));
    try {
      await api(`/payments/orders/${order.id}/simulate`, {
        method: 'POST',
        headers: { 'idempotency-key': idempotencyKey },
      });
      await load();
      setPaymentIdempotencyKeys((keys) => {
        const next = { ...keys };
        delete next[order.id];
        return next;
      });
      setNotice('Demo payment captured successfully.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to simulate payment');
    } finally {
      setPayingOrderId('');
    }
  }

  async function showInvoice(orderId: string) {
    setError('');
    setNotice('');
    try {
      const result = await api(`/orders/${orderId}/invoice`);
      setInvoice(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load invoice');
    }
  }

  async function checkout(order: Order) {
    setError('');
    try {
      const checkoutDetails = await api(
        `/payments/orders/${order.id}/checkout`,
        { method: 'POST' },
      );
      if (!window.Razorpay) {
        throw new Error('Razorpay checkout script is not loaded');
      }
      const razorpay = new window.Razorpay({
        key: checkoutDetails.keyId,
        amount: checkoutDetails.amount,
        currency: checkoutDetails.currency,
        order_id: checkoutDetails.gatewayOrderId,
        name: 'Aimbeat',
        description: `Order ${order.id}`,
        handler: async (response) => {
          try {
            await api('/payments/verify', {
              method: 'POST',
              body: JSON.stringify({ orderId: order.id, ...response }),
            });
            await load();
          } catch (reason) {
            setError(
              reason instanceof Error
                ? reason.message
                : 'Unable to verify payment',
            );
          }
        },
      });
      razorpay.open();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to start payment');
    }
  }

  async function refund(orderId: string) {
    if (!window.confirm('Refund this captured payment?')) return;
    setError('');
    try {
      await api(`/payments/orders/${orderId}/refund`, { method: 'POST' });
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to refund');
    }
  }

  async function reconcile() {
    setError('');
    try {
      const result = await api('/payments/reconcile', { method: 'POST' });
      await load();
      window.alert(`Reconciled ${result.reconciled} payment(s).`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to reconcile');
    }
  }

  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center gap-3">
        <input
          value={search}
          onChange={(event) => {
            setPage(1);
            setSearch(event.target.value);
          }}
          placeholder="Search customer or order…"
          aria-label="Search orders"
          className="min-w-56 flex-1 rounded-lg border border-slate-200 bg-white px-4 py-3 outline-none focus:border-amber-500"
        />
        <select
          value={statusFilter}
          onChange={(event) => {
            setPage(1);
            setStatusFilter(event.target.value);
          }}
          aria-label="Filter orders by status"
          className="rounded-lg border border-slate-200 bg-white px-3 py-3"
        >
          <option value="">All statuses</option>
          {['DRAFT', 'CONFIRMED', 'PAID', 'FULFILLED', 'CANCELLED'].map((status) => (
            <option key={status} value={status}>{status}</option>
          ))}
        </select>
        {role === 'OWNER' && (
          <button
            onClick={reconcile}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-3 font-semibold transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
          >
            <CreditCard size={17} aria-hidden="true" />
            Reconcile payments
          </button>
        )}
        {(role === 'OWNER' || role === 'SALES') && (
          <button
            onClick={() => {
              setEditingOrder(null);
              setCustomerId('');
              setLines([{ productId: '', quantity: 1 }]);
              setOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-3 font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
          >
            <Plus size={18} aria-hidden="true" />
            Create order
          </button>
        )}
      </div>
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-5 top-5 z-50 max-w-sm rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 shadow-lg"
        >
          {notice}
        </div>
      )}
      {error && (
        <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead className="border-b bg-slate-50 text-slate-500">
            <tr>
              <th className="whitespace-nowrap px-5 py-3">Order number</th>
              <th className="min-w-32 px-5 py-3">Customer</th>
              <th className="whitespace-nowrap px-5 py-3">Order date</th>
              <th className="min-w-36 px-5 py-3">Status / payment</th>
              <th className="min-w-44 px-5 py-3">Items</th>
              <th className="whitespace-nowrap px-5 py-3">Total</th>
              <th className="min-w-[260px] px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {orders.map((order) => (
              <tr key={order.id}>
                <td className="whitespace-nowrap px-5 py-4 font-medium">ORD-{order.id.slice(0, 8).toUpperCase()}</td>
                <td className="px-5 py-4">{order.customer.name}</td>
                <td className="whitespace-nowrap px-5 py-4 text-slate-600">{new Date(order.createdAt).toLocaleDateString()}</td>
                <td className="px-5 py-4">
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">
                    {order.status}
                  </span>
                  {order.payment && (
                    <span className="ml-2 text-xs text-slate-500">
                      {order.payment.status}
                    </span>
                  )}
                </td>
                <td className="px-5 py-4">
                  <div className="space-y-1">
                    {order.items.map((item) => (
                      <p key={item.id} className="break-words">{item.productName} × {item.quantity}</p>
                    ))}
                  </div>
                </td>
                <td className="whitespace-nowrap px-5 py-4 font-semibold">₹{order.total}</td>
                <td className="px-5 py-4 align-top">
                  <div className="flex min-w-[260px] flex-wrap justify-end gap-2">
                  <TableAction
                    icon={FileText}
                    label="Invoice"
                    ariaLabel={`View invoice for order ${order.id.slice(0, 8)}`}
                    onClick={() => void showInvoice(order.id)}
                  />
                  {(role === 'OWNER' || role === 'SALES') && order.status === 'DRAFT' && (
                    <TableAction
                      icon={Pencil}
                      label="Edit"
                      ariaLabel={`Edit order ${order.id.slice(0, 8)}`}
                      variant="primary"
                      onClick={() => editDraft(order)}
                    />
                  )}
                  {(role === 'OWNER' || role === 'SALES') && order.status === 'DRAFT' && (
                    <TableAction
                      icon={Check}
                      label="Confirm"
                      variant="warning"
                      onClick={() => void action(order.id, 'confirm')}
                    />
                  )}
                  {(role === 'OWNER' || role === 'SALES') && (order.status === 'DRAFT' ||
                    order.status === 'CONFIRMED') && (
                    <TableAction
                      icon={X}
                      label="Cancel"
                      ariaLabel={`Cancel order ${order.id.slice(0, 8)}`}
                      variant="danger"
                      onClick={() => void action(order.id, 'cancel')}
                    />
                  )}
                  {(role === 'OWNER' || role === 'SALES') && order.status === 'CONFIRMED' && (
                    <TableAction
                      icon={CreditCard}
                      label="Pay online"
                      variant="primary"
                      onClick={() => void checkout(order)}
                    />
                  )}
                  {(role === 'OWNER' || role === 'SALES') && order.status === 'CONFIRMED' && (
                    <TableAction
                      icon={payingOrderId === order.id ? LoaderCircle : Banknote}
                      label={payingOrderId === order.id ? 'Processing…' : 'Simulate payment'}
                      variant="success"
                      disabled={payingOrderId === order.id}
                      onClick={() => void simulatePayment(order)}
                    />
                  )}
                  {(role === 'OWNER' || role === 'INVENTORY') && order.status === 'PAID' && (
                    <TableAction
                      icon={PackageCheck}
                      label="Fulfill"
                      variant="success"
                      onClick={() => void action(order.id, 'fulfill')}
                    />
                  )}
                  {role === 'OWNER' && (order.payment?.status === 'CAPTURED' ||
                    (order.payment?.status === 'REFUND_PENDING' &&
                      !order.payment.providerRefundId)) && (
                    <TableAction
                      icon={RotateCcw}
                      label="Refund"
                      variant="danger"
                      onClick={() => void refund(order.id)}
                    />
                  )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading && (
          <p role="status" className="p-6 text-center text-sm text-slate-500">
            Loading orders…
          </p>
        )}
        {!loading && orders.length === 0 && (
          <p className="p-6 text-center text-sm text-slate-500">
            No orders found
          </p>
        )}
      </div>
      <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
        <span>Page {page} of {totalPages}</span>
        <div className="flex gap-2">
          <button
            disabled={page <= 1}
            onClick={() => setPage((value) => value - 1)}
            className="rounded-lg border bg-white p-2 disabled:opacity-40"
            aria-label="Previous orders page"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((value) => value + 1)}
            className="rounded-lg border bg-white p-2 disabled:opacity-40"
            aria-label="Next orders page"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      {invoice && (
        <div className="fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-slate-950/40 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-8 shadow-2xl">
            <div id="invoice-print">
              <div className="flex items-start justify-between border-b pb-5">
                <div>
                  <p className="text-sm font-bold uppercase tracking-widest text-amber-600">Aimbeat</p>
                  <h2 className="mt-2 text-2xl font-bold">Invoice</h2>
                </div>
                <div className="text-right text-sm text-slate-500">
                  <p>Order {invoice.id.slice(0, 8)}</p>
                  <p>{new Date(invoice.createdAt).toLocaleDateString()}</p>
                </div>
              </div>
              <div className="py-5 text-sm">
                <p className="font-semibold">{invoice.customer.name}</p>
                {invoice.customer.email && <p className="text-slate-500">{invoice.customer.email}</p>}
                {invoice.customer.phone && <p className="text-slate-500">{invoice.customer.phone}</p>}
              </div>
              <table className="w-full text-left text-sm">
                <thead className="border-y bg-slate-50 text-slate-500">
                  <tr>
                    <th className="py-3">Item</th>
                    <th className="py-3">Qty</th>
                    <th className="py-3">Unit price</th>
                    <th className="py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {invoice.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3">
                        <p className="font-medium">{item.productName}</p>
                        <p className="text-xs text-slate-500">{item.sku}</p>
                      </td>
                      <td className="py-3">{item.quantity}</td>
                      <td className="py-3">₹{item.unitPrice}</td>
                      <td className="py-3 text-right">₹{item.lineTotal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="ml-auto mt-5 max-w-xs space-y-2 text-sm">
                <div className="flex justify-between">
                  <span>Subtotal</span><span>₹{invoice.subtotal}</span>
                </div>
                <div className="flex justify-between border-t pt-2 text-base font-bold">
                  <span>Total</span><span>₹{invoice.total}</span>
                </div>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3 print:hidden">
              <button onClick={() => setInvoice(null)} className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500">
                <X size={16} aria-hidden="true" focusable="false" />
                Close
              </button>
              <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2 font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2">
                <FileText size={16} aria-hidden="true" focusable="false" />
                Print invoice
              </button>
            </div>
          </div>
        </div>
      )}
      {open && (
        <div className="fixed inset-0 z-20 grid place-items-center bg-slate-950/40 p-4">
          <form
            onSubmit={create}
            className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">{editingOrder ? 'Edit draft order' : 'Create order'}</h2>
              <button
                type="button"
                onClick={() => { setOpen(false); setEditingOrder(null); }}
                aria-label="Close order form"
                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              >
                <X size={18} />
              </button>
            </div>
            <label className="mt-5 block text-sm font-medium">
              Customer
              <select
                required
                value={customerId}
                onChange={(event) => setCustomerId(event.target.value)}
                className="mt-2 w-full rounded-lg border px-3 py-3"
              >
                <option value="">Select customer</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="mt-4 space-y-3">
              {lines.map((line, index) => (
                <div key={index} className="grid grid-cols-[1fr_100px] gap-3">
                  <select
                    required
                    value={line.productId}
                    onChange={(event) =>
                      setLines((values) =>
                        values.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, productId: event.target.value }
                            : item,
                        ),
                      )
                    }
                    className="rounded-lg border px-3 py-3"
                  >
                    <option value="">Select product</option>
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name} - ₹{product.price}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    required
                    value={line.quantity}
                    onChange={(event) =>
                      setLines((values) =>
                        values.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, quantity: Number(event.target.value) }
                            : item,
                        ),
                      )
                    }
                    className="rounded-lg border px-3 py-3"
                  />
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                setLines((values) => [
                  ...values,
                  { productId: '', quantity: 1 },
                ])
              }
              className="mt-3 inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
            >
              <Plus size={16} aria-hidden="true" focusable="false" />
              Add line item
            </button>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => { setOpen(false); setEditingOrder(null); }}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border py-3 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              >
                <X size={16} aria-hidden="true" focusable="false" />
                Cancel
              </button>
              <button className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-ink py-3 font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2">
                {editingOrder ? <Save size={16} aria-hidden="true" focusable="false" /> : <Plus size={16} aria-hidden="true" focusable="false" />}
                {editingOrder ? 'Save changes' : 'Create draft'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
