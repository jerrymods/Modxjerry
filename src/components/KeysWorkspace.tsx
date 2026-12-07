import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  Pause,
  Play,
  PlusCircle,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { apiFetch, formatCountdown, formatKeyStatus } from '../lib/api';
import { ConfirmModal } from './ConfirmModal';
import type { LicenseKey, ProductItem, ResellerItem, UserRole } from '../types';

export function KeyManagerSection({
  keys,
  products,
  role,
  onReload,
  onToast,
}: {
  keys: LicenseKey[];
  products: ProductItem[];
  role: UserRole;
  onReload: () => Promise<void>;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'unused' | 'paused' | 'expired'>('all');
  const [productFilter, setProductFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editNoteKey, setEditNoteKey] = useState<LicenseKey | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [extendKey, setExtendKey] = useState<LicenseKey | null>(null);
  const [extendDays, setExtendDays] = useState('7');
  const [confirmDelete, setConfirmDelete] = useState<{ ids: string[]; label: string } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return keys.filter((k) => {
      const st = formatKeyStatus(k);
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (productFilter !== 'all' && k.product !== productFilter) return false;
      if (q) {
        const hay = `${k.key} ${k.product} ${k.owner_name} ${k.note || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [keys, search, statusFilter, productFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectPage() {
    const pageIds = pageItems.map((k) => k.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of pageIds) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }

  function handleCopyKey(k: LicenseKey) {
    navigator.clipboard.writeText(k.key).catch(() => {});
    setCopiedId(k.id);
    setTimeout(() => setCopiedId(null), 1400);
  }

  async function handleTogglePause(k: LicenseKey) {
    try {
      await apiFetch(`/api/keys/${k.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ paused: !k.paused }),
      });
      onToast('info', `${k.key} ${k.paused ? 'resumed' : 'paused'}`);
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update key');
    }
  }

  async function handleResetHwid(k: LicenseKey) {
    try {
      await apiFetch(`/api/keys/${k.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ reset_hwid: true }),
      });
      onToast('success', `Cleared bound devices for ${k.key}`);
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to reset HWID');
    }
  }

  async function handleSaveNote(e: React.FormEvent) {
    e.preventDefault();
    if (!editNoteKey) return;
    try {
      await apiFetch(`/api/keys/${editNoteKey.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ note: noteDraft }),
      });
      onToast('success', 'Note updated');
      setEditNoteKey(null);
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save note');
    }
  }

  async function handleExtendDays(e: React.FormEvent) {
    e.preventDefault();
    if (!extendKey) return;
    try {
      await apiFetch(`/api/keys/${extendKey.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ add_days: Number(extendDays) }),
      });
      onToast('success', `Extended ${extendKey.key} by ${extendDays} days`);
      setExtendKey(null);
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to extend key');
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    try {
      await apiFetch('/api/keys/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: confirmDelete.ids }),
      });
      onToast('success', `Deleted ${confirmDelete.ids.length} key(s)`);
      setSelectedIds(new Set());
      setConfirmDelete(null);
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed');
    }
  }

  function exportKeys(format: 'csv' | 'txt') {
    const rows = filtered;
    const content =
      format === 'txt'
        ? rows.map((k) => `${k.key} | ${k.product} | ${k.days === 0 ? 'Lifetime' : `${k.days}d`} | ${k.owner_name}`).join('\n')
        : [
            'Key,Product,Days,DevicesUsed,DevicesAllowed,ExpiresAt,Status,Owner,Note',
            ...rows.map((k) =>
              [
                k.key,
                k.product,
                k.days,
                k.hwids.length,
                k.devices_allowed,
                k.expires_at || '',
                formatKeyStatus(k),
                k.owner_name,
                `"${(k.note || '').replace(/"/g, '""')}"`,
              ].join(',')
            ),
          ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jerry-modx-keys.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="panel-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-[#557777] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search key, owner, note..."
              className="w-full rounded-lg bg-black/60 border border-white/15 pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as typeof statusFilter);
              setPage(1);
            }}
            className="rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
          >
            <option value="all" className="bg-[#070b14]">All Statuses</option>
            <option value="active" className="bg-[#070b14]">Active</option>
            <option value="unused" className="bg-[#070b14]">Unused</option>
            <option value="paused" className="bg-[#070b14]">Paused</option>
            <option value="expired" className="bg-[#070b14]">Expired</option>
          </select>

          <select
            value={productFilter}
            onChange={(e) => {
              setProductFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
          >
            <option value="all" className="bg-[#070b14]">All Products</option>
            {products.map((p) => (
              <option key={p.id} value={p.name} className="bg-[#070b14]">
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() =>
                setConfirmDelete({
                  ids: Array.from(selectedIds),
                  label: `${selectedIds.size} selected key(s)`,
                })
              }
              className="px-3 py-2 rounded-lg bg-[#ff3366]/15 border border-[#ff3366]/40 text-xs font-medium text-[#ff3366] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete ({selectedIds.size})
            </button>
          )}
          <button
            type="button"
            onClick={() => exportKeys('csv')}
            className="px-3 py-2 rounded-lg border border-white/15 hover:border-[#00f3ff]/50 text-xs text-[#a8b8d0] hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => exportKeys('txt')}
            className="px-3 py-2 rounded-lg border border-white/15 hover:border-[#00f3ff]/50 text-xs text-[#a8b8d0] hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export TXT
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="panel-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs font-mono-tech text-[#a8b8d0] bg-black/60 sticky top-0">
                <th className="py-3 px-3 w-9">
                  <input
                    type="checkbox"
                    checked={
                      pageItems.length > 0 && pageItems.every((k) => selectedIds.has(k.id))
                    }
                    onChange={toggleSelectPage}
                    className="accent-[#00f3ff]"
                    aria-label="Select all on page"
                  />
                </th>
                <th className="py-3 px-3">Key</th>
                <th className="py-3 px-3">Duration</th>
                <th className="py-3 px-3">Devices</th>
                <th className="py-3 px-3">Expires</th>
                <th className="py-3 px-3">Countdown</th>
                <th className="py-3 px-3">Last Used</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Note</th>
                <th className="py-3 px-3">Product</th>
                <th className="py-3 px-3">Owner</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs">
              {pageItems.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-10 text-center text-sm text-[#a8b8d0]">
                    No license keys match your current filter.
                  </td>
                </tr>
              ) : (
                pageItems.map((k) => {
                  const st = formatKeyStatus(k);
                  const statusColor =
                    st === 'active'
                      ? 'text-[#00ff88] bg-[#00ff88]/10 border-[#00ff88]/30'
                      : st === 'paused'
                        ? 'text-[#ffcc00] bg-[#ffcc00]/10 border-[#ffcc00]/30'
                        : st === 'expired'
                          ? 'text-[#ff3366] bg-[#ff3366]/10 border-[#ff3366]/30'
                          : 'text-[#a8b8d0] bg-white/5 border-white/15';

                  return (
                    <tr key={k.id} className="hover:bg-[#00f3ff]/[0.04] transition-colors">
                      <td className="py-2.5 px-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(k.id)}
                          onChange={() => toggleSelect(k.id)}
                          className="accent-[#00f3ff]"
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech font-medium text-[#f0f6fc] whitespace-nowrap">
                        {k.key}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech tabular-nums text-[#a8b8d0] whitespace-nowrap">
                        {k.days === 0 ? 'Lifetime' : `${k.days}d`}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech tabular-nums text-[#a8b8d0] whitespace-nowrap">
                        {k.hwids.length}/{k.devices_allowed === 0 ? '∞' : k.devices_allowed}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech tabular-nums text-[#a8b8d0] whitespace-nowrap">
                        {k.days === 0
                          ? 'Never'
                          : k.expires_at
                            ? k.expires_at.slice(0, 10)
                            : 'On login'}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech tabular-nums text-[#00f3ff] whitespace-nowrap">
                        {formatCountdown(k.expires_at, k.days)}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech tabular-nums text-[#a8b8d0] whitespace-nowrap">
                        {k.last_used_at ? k.last_used_at.slice(0, 16).replace('T', ' ') : '—'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border font-mono-tech uppercase text-[10px] ${statusColor}`}
                        >
                          {st}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#a8b8d0] max-w-[140px] truncate">
                        {k.note || '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech text-[#f0f6fc] whitespace-nowrap">
                        {k.product}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech text-[#a8b8d0] whitespace-nowrap">
                        {k.owner_name}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleCopyKey(k)}
                            className="p-1.5 rounded text-[#a8b8d0] hover:text-[#00f3ff]"
                            title="Copy key"
                          >
                            {copiedId === k.id ? (
                              <Check className="w-3.5 h-3.5 text-[#00ff88]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTogglePause(k)}
                            className="p-1.5 rounded text-[#a8b8d0] hover:text-[#ffcc00]"
                            title={k.paused ? 'Resume key' : 'Pause key'}
                          >
                            {k.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResetHwid(k)}
                            className="p-1.5 rounded text-[#a8b8d0] hover:text-[#00f3ff]"
                            title="Reset HWID"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditNoteKey(k);
                              setNoteDraft(k.note || '');
                            }}
                            className="p-1.5 rounded text-[#a8b8d0] hover:text-white"
                            title="Edit note"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {role !== 'reseller' && k.days > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setExtendKey(k);
                                setExtendDays('7');
                              }}
                              className="p-1.5 rounded text-[#a8b8d0] hover:text-[#00ff88]"
                              title="Extend days"
                            >
                              <PlusCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ ids: [k.id], label: k.key })
                            }
                            className="p-1.5 rounded text-[#a8b8d0] hover:text-[#ff3366]"
                            title="Delete key"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-white/10 text-xs font-mono-tech text-[#a8b8d0]">
          <span className="tabular-nums">
            Showing {filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filtered.length)} of {filtered.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded border border-white/10 disabled:opacity-40 hover:text-white"
            >
              Prev
            </button>
            <span className="tabular-nums">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 rounded border border-white/10 disabled:opacity-40 hover:text-white"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Edit Note Modal */}
      {editNoteKey && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={handleSaveNote} className="panel-card max-w-md w-full p-6 space-y-4">
            <h4 className="font-exo text-base font-semibold text-[#f0f6fc]">
              Edit Note — {editNoteKey.key}
            </h4>
            <input
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="Customer name or reference"
              className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditNoteKey(null)}
                className="px-4 py-2 rounded-lg border border-white/10 text-xs text-[#a8b8d0]"
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary-glow px-4 py-2 rounded-lg text-xs font-semibold">
                Save Note
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Extend Days Modal */}
      {extendKey && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={handleExtendDays} className="panel-card max-w-sm w-full p-6 space-y-4">
            <h4 className="font-exo text-base font-semibold text-[#f0f6fc]">
              Extend Days — {extendKey.key}
            </h4>
            <input
              type="number"
              min="0.5"
              step="0.5"
              required
              value={extendDays}
              onChange={(e) => setExtendDays(e.target.value)}
              className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setExtendKey(null)}
                className="px-4 py-2 rounded-lg border border-white/10 text-xs text-[#a8b8d0]"
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary-glow px-4 py-2 rounded-lg text-xs font-semibold">
                Extend
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Delete License Key(s)"
        message={`Permanently delete ${confirmDelete?.label}? Active app sessions using these keys will stop validating.`}
        confirmLabel="Delete"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

export function GenerateKeysSection({
  products,
  resellers,
  role,
  maxDaysLimit,
  onGenerated,
  onToast,
}: {
  products: ProductItem[];
  resellers: ResellerItem[];
  role: UserRole;
  maxDaysLimit?: number;
  onGenerated: () => Promise<void>;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [amount, setAmount] = useState(1);
  const [days, setDays] = useState(30);
  const [devicesAllowed, setDevicesAllowed] = useState(1);
  const [product, setProduct] = useState(products[0]?.name || '');
  const [prefix, setPrefix] = useState('');
  const [assignTo, setAssignTo] = useState('me');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdKeys, setCreatedKeys] = useState<LicenseKey[]>([]);
  const [copiedAll, setCopiedAll] = useState(false);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const data = await apiFetch<{ keys: LicenseKey[] }>('/api/keys/generate', {
        method: 'POST',
        body: JSON.stringify({
          amount,
          days,
          devices_allowed: devicesAllowed,
          product: product || products[0]?.name,
          prefix,
          assign_to: role === 'reseller' ? 'me' : assignTo,
          note,
        }),
      });
      setCreatedKeys(data.keys);
      onToast('success', `Generated ${data.keys.length} license key(s)`);
      await onGenerated();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Key generation failed');
    } finally {
      setSubmitting(false);
    }
  }

  function handleCopyAll() {
    const text = createdKeys.map((k) => k.key).join('\n');
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 1600);
  }

  function handleExportTxt() {
    const text = createdKeys
      .map((k) => `${k.key} | ${k.product} | ${k.days === 0 ? 'Lifetime' : `${k.days}d`}`)
      .join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'generated-keys.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form onSubmit={handleGenerate} className="lg:col-span-6 panel-card p-6 space-y-4">
        <h3 className="font-exo text-lg font-semibold text-[#f0f6fc]">Generate License Keys</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
              Amount (1–50)
            </label>
            <input
              type="number"
              min={1}
              max={50}
              required
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
            />
          </div>

          <div>
            <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
              Duration in Days (0 = Lifetime{maxDaysLimit ? `, max ${maxDaysLimit}d` : ''})
            </label>
            <input
              type="number"
              min={0}
              step="0.5"
              required
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
            />
          </div>

          <div>
            <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
              Max Devices (0 = Unlimited)
            </label>
            <input
              type="number"
              min={0}
              max={1000}
              required
              value={devicesAllowed}
              onChange={(e) => setDevicesAllowed(Number(e.target.value))}
              className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
            />
          </div>

          <div>
            <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">Product</label>
            <select
              required
              value={product || products[0]?.name || ''}
              onChange={(e) => setProduct(e.target.value)}
              className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
            >
              {products.map((p) => (
                <option key={p.id} value={p.name} className="bg-[#070b14]">
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
              Prefix (Optional, max 6 chars)
            </label>
            <input
              maxLength={6}
              value={prefix}
              onChange={(e) => setPrefix(e.target.value.toUpperCase())}
              placeholder="VIP"
              className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
            />
          </div>

          {role !== 'reseller' && (
            <div>
              <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                Assign To
              </label>
              <select
                value={assignTo}
                onChange={(e) => setAssignTo(e.target.value)}
                className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
              >
                <option value="me" className="bg-[#070b14]">Me (Staff)</option>
                {resellers.map((r) => (
                  <option key={r.id} value={r.id} className="bg-[#070b14]">
                    Reseller: {r.username}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
            Note (Optional)
          </label>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Order reference or customer"
            className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || products.length === 0}
          className="w-full btn-primary-glow py-3 rounded-xl font-exo font-semibold text-sm"
        >
          {submitting ? 'Generating...' : `Generate ${amount} License Key${amount > 1 ? 's' : ''}`}
        </button>
      </form>

      <div className="lg:col-span-6 panel-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-exo text-lg font-semibold text-[#f0f6fc]">
            Generated Output ({createdKeys.length})
          </h3>
          {createdKeys.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyAll}
                className="px-3 py-1.5 rounded-lg border border-white/15 hover:border-[#00f3ff]/50 text-xs text-[#00f3ff] inline-flex items-center gap-1.5"
              >
                {copiedAll ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedAll ? 'Copied All' : 'Copy All'}
              </button>
              <button
                type="button"
                onClick={handleExportTxt}
                className="px-3 py-1.5 rounded-lg border border-white/15 hover:border-[#00f3ff]/50 text-xs text-[#a8b8d0] hover:text-white inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export TXT
              </button>
            </div>
          )}
        </div>

        {createdKeys.length === 0 ? (
          <p className="text-sm text-[#a8b8d0] py-8 text-center">
            Generated keys will appear here ready to copy or export.
          </p>
        ) : (
          <div className="max-h-96 overflow-y-auto space-y-2 pr-1">
            {createdKeys.map((k) => (
              <div
                key={k.id}
                className="px-3.5 py-2.5 rounded-xl bg-black/55 border border-white/10 flex items-center justify-between gap-3"
              >
                <span className="font-mono-tech text-sm text-[#00f3ff]">{k.key}</span>
                <span className="font-mono-tech text-xs text-[#a8b8d0]">
                  {k.product} · {k.days === 0 ? 'Lifetime' : `${k.days}d`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function DeviceManagerSection({
  keys,
  onReload,
  onToast,
}: {
  keys: LicenseKey[];
  onReload: () => Promise<void>;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const boundKeys = keys.filter((k) => k.hwids.length > 0);

  async function removeOne(keyId: string, hwid: string) {
    try {
      await apiFetch(`/api/keys/${keyId}`, {
        method: 'PATCH',
        body: JSON.stringify({ remove_hwid: hwid }),
      });
      onToast('success', 'Removed device binding');
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to remove device');
    }
  }

  async function resetAll(keyId: string) {
    try {
      await apiFetch(`/api/keys/${keyId}`, {
        method: 'PATCH',
        body: JSON.stringify({ reset_hwid: true }),
      });
      onToast('success', 'Cleared all bound devices');
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to reset devices');
    }
  }

  return (
    <div className="panel-card p-5 space-y-4">
      <h3 className="font-exo text-lg font-semibold text-[#f0f6fc]">
        Bound Devices ({boundKeys.length} keys with active devices)
      </h3>
      {boundKeys.length === 0 ? (
        <p className="text-sm text-[#a8b8d0] py-6">
          No keys currently have bound hardware/installation IDs.
        </p>
      ) : (
        <div className="space-y-3">
          {boundKeys.map((k) => (
            <div
              key={k.id}
              className="p-4 rounded-xl bg-black/50 border border-white/10 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="font-mono-tech text-sm font-semibold text-[#00f3ff]">
                    {k.key}
                  </span>
                  <span className="text-xs font-mono-tech text-[#a8b8d0]">
                    {k.product} · {k.hwids.length}/{k.devices_allowed === 0 ? '∞' : k.devices_allowed}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => resetAll(k.id)}
                  className="px-3 py-1 rounded-lg border border-[#ff3366]/40 text-xs text-[#ff3366] hover:bg-[#ff3366]/10 inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset All
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {k.hwids.map((hwid) => (
                  <div
                    key={hwid}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 font-mono-tech text-xs text-[#f0f6fc] inline-flex items-center gap-2"
                  >
                    <span className="max-w-[220px] truncate">{hwid}</span>
                    <button
                      type="button"
                      onClick={() => removeOne(k.id, hwid)}
                      className="text-[#a8b8d0] hover:text-[#ff3366]"
                      title="Remove this device"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
