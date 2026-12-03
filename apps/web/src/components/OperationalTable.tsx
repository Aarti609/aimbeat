'use client';

import { FormEvent, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Printer,
  Search,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';

type ModuleName = 'inventory' | 'payments' | 'invoices' | 'notifications' | 'audit-logs';
type Row = Record<string, unknown> & { id: string };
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
  payment?: { status: string } | null;
};

const columns: Record<ModuleName, Array<{ key: string; label: string }>> = {
  inventory: [
    { key: 'sku', label: 'SKU' },
    { key: 'name', label: 'Product' },
    { key: 'totalStock', label: 'Total' },
    { key: 'reservedStock', label: 'Reserved' },
    { key: 'availableStock', label: 'Available' },
    { key: 'lowStockLimit', label: 'Low limit' },
  ],
  payments: [
    { key: 'orderId', label: 'Order' },
    { key: 'customerName', label: 'Customer' },
    { key: 'amount', label: 'Amount' },
    { key: 'provider', label: 'Method' },
    { key: 'status', label: 'Status' },
    { key: 'providerPaymentId', label: 'Gateway reference' },
  ],
  invoices: [
    { key: 'id', label: 'Invoice / order' },
    { key: 'customerName', label: 'Customer' },
    { key: 'createdAt', label: 'Date' },
    { key: 'total', label: 'Total' },
    { key: 'status', label: 'Order status' },
    { key: 'paymentStatus', label: 'Payment' },
  ],
  notifications: [
    { key: 'title', label: 'Activity' },
    { key: 'message', label: 'Details' },
    { key: 'status', label: 'Status' },
    { key: 'createdAt', label: 'Date' },
  ],
  'audit-logs': [
    { key: 'actor', label: 'User' },
    { key: 'action', label: 'Action' },
    { key: 'entity', label: 'Entity' },
    { key: 'entityId', label: 'Reference' },
    { key: 'createdAt', label: 'Date' },
  ],
};

export function OperationalTable({
  module,
  canManage = false,
}: {
  module: ModuleName;
  canManage?: boolean;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adjusting, setAdjusting] = useState<Row | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        search,
        page: String(page),
        limit: '20',
      });
      if (module === 'inventory' && status) params.set('status', status);
      const result = await api(`/${module}?${params.toString()}`);
      setRows(result.items);
      setTotalPages(result.totalPages || 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `Unable to load ${module}`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [module, search, status, page]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function submitStockAdjustment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!adjusting) return;
    const form = new FormData(event.currentTarget);
    setError('');
    setNotice('');
    try {
      await api(`/inventory/products/${adjusting.id}/stock`, {
        method: 'PATCH',
        body: JSON.stringify({
          availableStock: Number(form.get('availableStock')),
          reason: String(form.get('reason') || ''),
        }),
      });
      setAdjusting(null);
      await load();
      setNotice('Inventory updated.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update inventory');
    }
  }

  async function refundPayment(row: Row) {
    if (!window.confirm(`Refund payment for order ${String(row.orderId).slice(0, 8)}?`)) return;
    setError('');
    setNotice('');
    try {
      await api(`/payments/orders/${row.orderId}/refund`, { method: 'POST' });
      await load();
      setNotice('Refund completed.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to refund payment');
    }
  }

  async function viewInvoice(orderId: string) {
    setError('');
    try {
      setInvoice(await api(`/orders/${orderId}/invoice`));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load invoice');
    }
  }

  function displayValue(key: string, value: unknown) {
    if (value === null || value === undefined || value === '') return '—';
    if (key === 'createdAt') return new Date(String(value)).toLocaleDateString();
    if (key === 'total' || key === 'amount') return `₹${String(value)}`;
    if (key === 'id' || key === 'orderId' || key === 'entityId') return String(value).slice(0, 8);
    return String(value);
  }

  return (
    <div className="mt-8">
      <div className="flex flex-wrap gap-3">
        <label className="relative min-w-56 flex-1">
          <Search size={17} className="absolute left-3 top-3.5 text-slate-400" aria-hidden="true" />
          <input
            value={search}
            onChange={(event) => {
              setPage(1);
              setSearch(event.target.value);
            }}
            placeholder={`Search ${module.replace('-', ' ')}…`}
            className="w-full rounded-lg border border-slate-200 bg-white py-3 pl-10 pr-4 outline-none focus:border-amber-500"
          />
        </label>
        {module === 'inventory' && (
          <select
            value={status}
            onChange={(event) => {
              setPage(1);
              setStatus(event.target.value);
            }}
            aria-label="Filter inventory"
            className="rounded-lg border border-slate-200 bg-white px-3 py-3"
          >
            <option value="">All stock</option>
            <option value="LOW">Low stock</option>
          </select>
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
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-slate-50 text-slate-500">
            <tr>
              {columns[module].map((column) => <th key={column.key} className="px-5 py-3 font-medium">{column.label}</th>)}
              {(module === 'invoices' || (module === 'inventory' && canManage) || (module === 'payments' && canManage)) && (
                <th className="px-5 py-3 text-right font-medium">Actions</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => (
              <tr key={row.id}>
                {columns[module].map((column) => (
                  <td key={column.key} className="max-w-72 px-5 py-4">
                    {column.key === 'status' || column.key === 'paymentStatus' ? (
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                        {displayValue(column.key, row[column.key])}
                      </span>
                    ) : (
                      <span className="break-words">{displayValue(column.key, row[column.key])}</span>
                    )}
                  </td>
                ))}
                {(module === 'invoices' || (module === 'inventory' && canManage) || (module === 'payments' && canManage)) && (
                  <td className="whitespace-nowrap px-5 py-4 text-right">
                    {module === 'invoices' && (
                      <button
                        onClick={() => void viewInvoice(row.id)}
                        className="inline-flex items-center gap-1 font-semibold text-blue-700"
                        aria-label={`View invoice for order ${row.id.slice(0, 8)}`}
                      >
                        <Eye size={15} aria-hidden="true" />
                        View
                      </button>
                    )}
                    {module === 'inventory' && canManage && (
                      <button
                        onClick={() => setAdjusting(row)}
                        className="font-semibold text-amber-700"
                      >
                        Adjust stock
                      </button>
                    )}
                    {module === 'payments' && canManage && row.status === 'CAPTURED' && (
                      <button
                        onClick={() => void refundPayment(row)}
                        className="font-semibold text-red-600"
                      >
                        Refund
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <p role="status" className="p-6 text-center text-sm text-slate-500">Loading…</p>}
        {!loading && rows.length === 0 && <p className="p-6 text-center text-sm text-slate-500">No records found</p>}
      </div>

      <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
        <span>Page {page} of {totalPages}</span>
        <div className="flex gap-2">
          <button
            disabled={page <= 1}
            onClick={() => setPage((value) => value - 1)}
            className="rounded-lg border bg-white p-2 disabled:opacity-40"
            aria-label="Previous page"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((value) => value + 1)}
            className="rounded-lg border bg-white p-2 disabled:opacity-40"
            aria-label="Next page"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {adjusting && (
        <div className="fixed inset-0 z-30 grid place-items-center bg-slate-950/40 p-4">
          <form onSubmit={submitStockAdjustment} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Adjust stock</h2>
              <button type="button" onClick={() => setAdjusting(null)} aria-label="Close stock adjustment" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <p className="mt-1 text-sm text-slate-500">{String(adjusting.name)} · {String(adjusting.sku)}</p>
            <label className="mt-5 block text-sm font-medium">
              Available quantity
              <input
                name="availableStock"
                type="number"
                min={0}
                required
                defaultValue={Number(adjusting.availableStock)}
                className="mt-2 w-full rounded-lg border px-3 py-3"
              />
            </label>
            <label className="mt-4 block text-sm font-medium">
              Reason
              <input name="reason" required className="mt-2 w-full rounded-lg border px-3 py-3" />
            </label>
            <button className="mt-6 w-full rounded-lg bg-ink px-4 py-3 font-semibold text-white">Save stock</button>
          </form>
        </div>
      )}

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
                  <tr><th className="py-3">Item</th><th className="py-3">Qty</th><th className="py-3">Unit price</th><th className="py-3 text-right">Amount</th></tr>
                </thead>
                <tbody className="divide-y">
                  {invoice.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3"><p className="font-medium">{item.productName}</p><p className="text-xs text-slate-500">{item.sku}</p></td>
                      <td className="py-3">{item.quantity}</td>
                      <td className="py-3">₹{item.unitPrice}</td>
                      <td className="py-3 text-right">₹{item.lineTotal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="ml-auto mt-5 max-w-xs space-y-2 text-sm">
                <div className="flex justify-between"><span>Subtotal</span><span>₹{invoice.subtotal}</span></div>
                <div className="flex justify-between"><span>Payment</span><span>{invoice.payment?.status ?? 'Pending'}</span></div>
                <div className="flex justify-between border-t pt-2 text-base font-bold"><span>Total</span><span>₹{invoice.total}</span></div>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3 print:hidden">
              <button onClick={() => setInvoice(null)} className="inline-flex items-center gap-2 rounded-lg border px-4 py-2">
                <X size={16} aria-hidden="true" />
                Close
              </button>
              <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2 font-semibold text-white">
                <Printer size={16} aria-hidden="true" />
                Print invoice
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
