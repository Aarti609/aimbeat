'use client';

import { FormEvent, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Power,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { TableAction } from '@/components/TableAction';

type Field = {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'number' | 'password' | 'select' | 'textarea';
  options?: string[];
  required?: boolean;
  readOnly?: boolean;
  editReadOnly?: boolean;
  display?: boolean;
};

type Row = Record<string, unknown>;

export function CrudTable({
  resource,
  title,
  fields,
  canWrite,
  canDelete,
}: {
  resource: 'customers' | 'products' | 'organizations' | 'users';
  title: string;
  fields: Field[];
  canWrite: boolean;
  canDelete: boolean;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [stockProduct, setStockProduct] = useState<Row | null>(null);
  const [savingStock, setSavingStock] = useState(false);
  const [saving, setSaving] = useState(false);
  const activeOrganizationSlug =
    typeof window === 'undefined'
      ? ''
      : localStorage.getItem('accessToken')?.split(':')[1] || '';

  async function load() {
    setLoading(true);
    setError('');
    try {
      const result = await api(
        `/${resource}?search=${encodeURIComponent(search)}&page=${page}&limit=20`,
      );
      setRows(result.items);
      setTotalPages(result.totalPages || 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load records');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [search, page, resource]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const isEditing = Boolean(editing);
    setSaving(true);
    setError('');
    setNotice('');
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const body: Record<string, unknown> = {};
    fields.forEach((field) => {
      if (editing && resource === 'products' && field.name === 'availableStock') {
        return;
      }
      const value = form.get(field.name);
      if (value !== null && value !== '') {
        body[field.name] =
          field.type === 'number' ? Number(value) : String(value);
      }
    });
    try {
      await api(editing ? `/${resource}/${editing.id}` : `/${resource}`, {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(body),
      });
      setDialogOpen(false);
      setEditing(null);
      formElement.reset();
      await load();
      setNotice(`${title.slice(0, -1)} ${isEditing ? 'updated' : 'created'} successfully.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save');
    } finally {
      setSaving(false);
    }
  }

  async function adjustStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stockProduct) return;
    setSavingStock(true);
    setError('');
    setNotice('');
    const data = new FormData(event.currentTarget);
    try {
      await api(`/inventory/products/${stockProduct.id}/stock`, {
        method: 'PATCH',
        body: JSON.stringify({
          availableStock: Number(data.get('availableStock')),
          reason: data.get('reason'),
        }),
      });
      setStockProduct(null);
      await load();
      setNotice('Stock adjusted successfully.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to adjust stock');
    } finally {
      setSavingStock(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm(`Delete this ${title.toLowerCase()}?`)) return;
    setError('');
    setNotice('');
    try {
      await api(`/${resource}/${id}`, { method: 'DELETE' });
      await load();
      setNotice(`${title.slice(0, -1)} deleted successfully.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to delete');
    }
  }

  async function toggleStatus(row: Row) {
    const status = row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setError('');
    setNotice('');
    try {
      await api(`/${resource}/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await load();
      setNotice(`${title.slice(0, -1)} ${status === 'ACTIVE' ? 'activated' : 'deactivated'}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update status');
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
          placeholder={`Search ${title.toLowerCase()}…`}
          className="min-w-64 flex-1 rounded-lg border border-slate-200 bg-white px-4 py-3 outline-none focus:border-amber-500"
        />
        {canWrite && <button
          onClick={() => {
            setEditing(null);
            setDialogOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-3 font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
        >
          <Plus size={18} aria-hidden="true" focusable="false" />
          Add {title.slice(0, -1)}
        </button>}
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
      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b bg-slate-50 text-slate-500">
            <tr>
              {fields.filter((field) => field.display !== false).map((field) => <th key={field.name} className="px-5 py-3 font-medium">{field.label}</th>)}
              <th className="px-5 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => (
              <tr key={String(row.id)}>
                {fields.filter((field) => field.display !== false).map((field) => (
                  <td key={field.name} className="px-5 py-4">
                    {field.name === 'status' ? (
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${row.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                        {String(row.status ?? '—')}
                      </span>
                    ) : field.name === 'price' ? (
                      `₹${String(row[field.name] ?? '0.00')}`
                    ) : (
                      String(row[field.name] ?? '—')
                    )}
                  </td>
                ))}
                <td className="px-5 py-4 align-top">
                  <div className="flex min-w-[230px] flex-wrap justify-end gap-2">
                  {canWrite && resource === 'products' && (
                    <TableAction
                      icon={SlidersHorizontal}
                      label="Adjust stock"
                      ariaLabel={`Adjust stock for ${String(row.name ?? row.sku ?? 'product')}`}
                      variant="warning"
                      onClick={() => setStockProduct(row)}
                    />
                  )}
                  {canWrite && (
                    <TableAction
                      icon={Pencil}
                      label="Edit"
                      ariaLabel={`Edit ${String(row.name ?? row.slug ?? row.email ?? title.slice(0, -1).toLowerCase())}`}
                      variant="primary"
                      onClick={() => {
                        setEditing(row);
                        setDialogOpen(true);
                      }}
                    />
                  )}
                  {canWrite &&
                    fields.some((field) => field.name === 'status') &&
                    !(resource === 'organizations' && row.slug === activeOrganizationSlug && row.status === 'ACTIVE') && (
                    <TableAction
                      icon={Power}
                      label={row.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                      ariaLabel={`${row.status === 'ACTIVE' ? 'Deactivate' : 'Activate'} ${String(row.name ?? row.slug ?? row.email ?? title.slice(0, -1).toLowerCase())}`}
                      variant="neutral"
                      onClick={() => void toggleStatus(row)}
                    />
                  )}
                  {canDelete && (
                    <TableAction
                      icon={Trash2}
                      label="Delete"
                      ariaLabel={`Delete ${String(row.name ?? row.slug ?? row.email ?? title.slice(0, -1).toLowerCase())}`}
                      variant="danger"
                      onClick={() => void remove(String(row.id))}
                    />
                  )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <p role="status" className="p-6 text-center text-sm text-slate-500">Loading {title.toLowerCase()}…</p>}
        {!loading && rows.length === 0 && <p className="p-6 text-center text-sm text-slate-500">No records found</p>}
      </div>

      <div className="mt-4 flex items-center justify-between text-sm">
        <span className="text-slate-500">Page {page} of {totalPages}</span>
        <div className="flex gap-2">
          <button disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="rounded-lg border bg-white p-2 disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={18} /></button>
          <button disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)} className="rounded-lg border bg-white p-2 disabled:opacity-40" aria-label="Next page"><ChevronRight size={18} /></button>
        </div>
      </div>

      {dialogOpen && canWrite && (
        <div className="fixed inset-0 z-20 grid place-items-center bg-slate-950/40 p-4">
          <form onSubmit={submit} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">{editing ? 'Edit' : 'Add'} {title.slice(0, -1)}</h2>
              <button type="button" onClick={() => { setDialogOpen(false); setEditing(null); }} aria-label="Close form" title="Close form" className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500">
                <X size={18} aria-hidden="true" focusable="false" />
              </button>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {fields.filter((field) =>
                !field.readOnly &&
                !(editing && field.editReadOnly) &&
                !(editing && resource === 'products' && field.name === 'availableStock') &&
                !(editing && field.name === 'password'),
              ).map((field) => (
                <label key={field.name} className="text-sm font-medium text-slate-700">
                  {field.label}
                  {field.type === 'select' ? (
                    <select
                      name={field.name}
                      required={field.required}
                      defaultValue={editing ? String(editing[field.name] ?? '') : ''}
                      className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-3 outline-none focus:border-amber-500"
                    >
                      <option value="">Select {field.label.toLowerCase()}</option>
                      {field.options?.map((option) => <option key={option} value={option}>{option}</option>)}
                    </select>
                  ) : field.type === 'textarea' ? (
                    <textarea
                      name={field.name}
                      required={!editing && field.required}
                      defaultValue={editing ? String(editing[field.name] ?? '') : ''}
                      rows={3}
                      className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-3 outline-none focus:border-amber-500"
                    />
                  ) : (
                    <input
                      name={field.name}
                      type={field.type || 'text'}
                      required={!editing && field.required}
                      min={field.type === 'number' ? 0 : undefined}
                      defaultValue={editing ? String(editing[field.name] ?? '') : ''}
                      className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-3 outline-none focus:border-amber-500"
                    />
                  )}
                </label>
              ))}
            </div>
            <button disabled={saving} className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-3 font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 disabled:opacity-60">
              <Save size={16} aria-hidden="true" focusable="false" />
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Save'}
            </button>
          </form>
        </div>
      )}
      {stockProduct && (
        <div className="fixed inset-0 z-20 grid place-items-center bg-slate-950/40 p-4">
          <form onSubmit={adjustStock} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-xl font-bold">Adjust stock</h2>
            <p className="mt-1 text-sm text-slate-500">{String(stockProduct.name)}</p>
            <label className="mt-5 block text-sm font-medium">
              New available quantity
              <input
                name="availableStock"
                type="number"
                min={0}
                required
                defaultValue={Number(stockProduct.availableStock)}
                className="mt-2 w-full rounded-lg border px-3 py-3"
              />
            </label>
            <label className="mt-4 block text-sm font-medium">
              Reason
              <input name="reason" required className="mt-2 w-full rounded-lg border px-3 py-3" />
            </label>
            <div className="mt-6 flex gap-3">
              <button type="button" onClick={() => setStockProduct(null)} className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border py-3 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500">
                <X size={16} aria-hidden="true" focusable="false" />
                Cancel
              </button>
              <button disabled={savingStock} className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-ink py-3 font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 disabled:opacity-60">
                <Save size={16} aria-hidden="true" focusable="false" />
                {savingStock ? 'Saving…' : 'Adjust'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
