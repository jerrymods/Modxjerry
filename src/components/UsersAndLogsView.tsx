import { useCallback, useEffect, useState } from 'react';
import { Download, Plus, RotateCcw, Shield, Trash2, UserX, UserCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { ConfirmModal } from './ConfirmModal';
import type {
  ActivityLogItem,
  AdminItem,
  LicenseKey,
  Panel,
  ProductItem,
  ResellerItem,
} from '../types';

export function EndUsersSection({ keys }: { keys: LicenseKey[] }) {
  const activeUsers = keys.filter((k) => k.hwids.length > 0);
  return (
    <div className="panel-card overflow-hidden">
      <div className="p-5 border-b border-white/10">
        <h3 className="font-exo text-lg font-semibold text-[#f0f6fc]">
          Active End Users ({activeUsers.length})
        </h3>
        <p className="text-xs text-[#a8b8d0] mt-0.5">
          Keys bound to one or more Android installation IDs with latest check-in timestamps.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-white/10 text-xs font-mono-tech text-[#a8b8d0] bg-black/50">
              <th className="py-3 px-4">Key</th>
              <th className="py-3 px-4">Product</th>
              <th className="py-3 px-4">Owner / Reseller</th>
              <th className="py-3 px-4">Bound HWIDs</th>
              <th className="py-3 px-4">Last Ping</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 text-xs">
            {activeUsers.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-sm text-[#a8b8d0]">
                  No end users have activated keys yet.
                </td>
              </tr>
            ) : (
              activeUsers.map((k) => (
                <tr key={k.id} className="hover:bg-white/[0.02]">
                  <td className="py-3 px-4 font-mono-tech text-[#00f3ff]">{k.key}</td>
                  <td className="py-3 px-4 font-mono-tech text-[#f0f6fc]">{k.product}</td>
                  <td className="py-3 px-4 font-mono-tech text-[#a8b8d0]">{k.owner_name}</td>
                  <td className="py-3 px-4 font-mono-tech tabular-nums text-[#f0f6fc]">
                    {k.hwids.length}
                  </td>
                  <td className="py-3 px-4 font-mono-tech tabular-nums text-[#a8b8d0]">
                    {k.last_used_at ? k.last_used_at.replace('T', ' ').slice(0, 19) : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ResellersSection({
  resellers,
  products,
  onReload,
  onToast,
}: {
  resellers: ResellerItem[];
  products: ProductItem[];
  onReload: () => Promise<void>;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [credits, setCredits] = useState(10);
  const [maxDays, setMaxDays] = useState(30);
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const [editTarget, setEditTarget] = useState<ResellerItem | null>(null);
  const [editCredits, setEditCredits] = useState(0);
  const [editMaxDays, setEditMaxDays] = useState(30);
  const [deleteTarget, setDeleteTarget] = useState<ResellerItem | null>(null);

  function toggleProd(name: string) {
    setSelectedProducts((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/resellers', {
        method: 'POST',
        body: JSON.stringify({
          username,
          password,
          email,
          credits,
          max_days: maxDays,
          allowed_products: selectedProducts,
          note,
        }),
      });
      onToast('success', `Reseller ${username} created`);
      setUsername('');
      setPassword('');
      setEmail('');
      setNote('');
      setSelectedProducts([]);
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to create reseller');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveCredits(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    try {
      await apiFetch(`/api/resellers/${editTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ credits: editCredits, max_days: editMaxDays }),
      });
      onToast('success', `Updated ${editTarget.username}`);
      setEditTarget(null);
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update reseller');
    }
  }

  async function toggleStatus(r: ResellerItem) {
    try {
      await apiFetch(`/api/resellers/${r.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: r.status === 'active' ? 'blocked' : 'active' }),
      });
      onToast('info', `${r.username} ${r.status === 'active' ? 'blocked' : 'unblocked'}`);
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to toggle status');
    }
  }

  async function resetDevice(r: ResellerItem) {
    try {
      await apiFetch(`/api/resellers/${r.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ reset_device: true }),
      });
      onToast('success', `Device lock reset for ${r.username}`);
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to reset device');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/resellers/${deleteTarget.id}`, { method: 'DELETE' });
      onToast('success', `Deleted reseller ${deleteTarget.username}`);
      setDeleteTarget(null);
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed');
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="panel-card p-5 space-y-4">
        <h3 className="font-exo text-base font-semibold text-[#f0f6fc]">Add Reseller</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <input
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
            className="rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
          />
          <input
            required
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min 8 chars)"
            className="rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email (optional)"
            className="rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
          />
          <div>
            <label className="block text-[11px] font-mono-tech text-[#a8b8d0] mb-1">Credits</label>
            <input
              type="number"
              min={0}
              value={credits}
              onChange={(e) => setCredits(Number(e.target.value))}
              className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-mono-tech text-[#a8b8d0] mb-1">
              Max Days (0 = Lifetime allowed)
            </label>
            <input
              type="number"
              min={0}
              value={maxDays}
              onChange={(e) => setMaxDays(Number(e.target.value))}
              className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-mono-tech text-[#a8b8d0] mb-1">Note</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note"
              className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono-tech text-[#a8b8d0]">Allowed Products:</span>
          {products.map((p) => {
            const active = selectedProducts.includes(p.name);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggleProd(p.name)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono-tech border ${
                  active
                    ? 'bg-[#00f3ff]/15 border-[#00f3ff]/50 text-[#00f3ff]'
                    : 'bg-black/40 border-white/10 text-[#a8b8d0]'
                }`}
              >
                {active ? '✓ ' : '+ '}
                {p.name}
              </button>
            );
          })}
          {selectedProducts.length === 0 && (
            <span className="text-[11px] text-[#557777]">(Empty = all panel products)</span>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="btn-primary-glow px-5 py-2 rounded-lg text-sm font-exo font-semibold inline-flex items-center gap-2"
        >
          <Plus className="w-4 h-4" />
          {saving ? 'Creating...' : 'Create Reseller'}
        </button>
      </form>

      <div className="panel-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs font-mono-tech text-[#a8b8d0] bg-black/50">
                <th className="py-3 px-4">Username</th>
                <th className="py-3 px-4">Credits</th>
                <th className="py-3 px-4">Max Days</th>
                <th className="py-3 px-4">Products</th>
                <th className="py-3 px-4">Device</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs">
              {resellers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm text-[#a8b8d0]">
                    No resellers in this panel yet.
                  </td>
                </tr>
              ) : (
                resellers.map((r) => (
                  <tr key={r.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-mono-tech font-semibold text-[#f0f6fc]">
                      {r.username}
                    </td>
                    <td className="py-3 px-4 font-mono-tech tabular-nums text-[#00f3ff]">
                      {r.credits}
                    </td>
                    <td className="py-3 px-4 font-mono-tech tabular-nums text-[#a8b8d0]">
                      {r.max_days === 0 ? 'Lifetime' : `${r.max_days}d`}
                    </td>
                    <td className="py-3 px-4 font-mono-tech text-[#a8b8d0]">
                      {r.allowed_products.length > 0 ? r.allowed_products.join(', ') : 'All'}
                    </td>
                    <td className="py-3 px-4 font-mono-tech text-[#a8b8d0]">
                      {r.device_id ? 'Bound' : 'Unbound'}
                    </td>
                    <td className="py-3 px-4 font-mono-tech">
                      <span className={r.status === 'active' ? 'text-[#00ff88]' : 'text-[#ff3366]'}>
                        {r.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditTarget(r);
                            setEditCredits(r.credits);
                            setEditMaxDays(r.max_days);
                          }}
                          className="px-2 py-1 rounded border border-white/10 text-[#00f3ff] hover:border-[#00f3ff]/50"
                        >
                          Credits
                        </button>
                        <button
                          type="button"
                          onClick={() => resetDevice(r)}
                          className="p-1.5 rounded text-[#a8b8d0] hover:text-[#00f3ff]"
                          title="Reset device lock"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStatus(r)}
                          className="p-1.5 rounded text-[#a8b8d0] hover:text-[#ffcc00]"
                          title={r.status === 'active' ? 'Block reseller' : 'Unblock reseller'}
                        >
                          {r.status === 'active' ? (
                            <UserX className="w-3.5 h-3.5" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(r)}
                          className="p-1.5 rounded text-[#a8b8d0] hover:text-[#ff3366]"
                          title="Delete reseller"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={handleSaveCredits} className="panel-card max-w-sm w-full p-6 space-y-4">
            <h4 className="font-exo text-base font-semibold text-[#f0f6fc]">
              Edit Credits — {editTarget.username}
            </h4>
            <div>
              <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">Credits</label>
              <input
                type="number"
                min={0}
                value={editCredits}
                onChange={(e) => setEditCredits(Number(e.target.value))}
                className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech"
              />
            </div>
            <div>
              <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">Max Days</label>
              <input
                type="number"
                min={0}
                value={editMaxDays}
                onChange={(e) => setEditMaxDays(Number(e.target.value))}
                className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="px-4 py-2 rounded-lg border border-white/10 text-xs text-[#a8b8d0]"
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary-glow px-4 py-2 rounded-lg text-xs font-semibold">
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Reseller"
        message={`Delete reseller "${deleteTarget?.username}"?`}
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function AdminsSection({
  panels,
  products,
  onToast,
}: {
  panels: Panel[];
  products: ProductItem[];
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [admins, setAdmins] = useState<AdminItem[]>([]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [allowedProducts, setAllowedProducts] = useState<string[]>([]);
  const [assignedPanels, setAssignedPanels] = useState<string[]>(panels.map((p) => p.id));
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminItem | null>(null);

  const loadAdmins = useCallback(async () => {
    try {
      const data = await apiFetch<{ admins: AdminItem[] }>('/api/admins');
      setAdmins(data.admins);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadAdmins();
  }, [loadAdmins]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/admins', {
        method: 'POST',
        body: JSON.stringify({
          username,
          password,
          allowed_products: allowedProducts,
          panel_ids: assignedPanels,
        }),
      });
      onToast('success', `Admin ${username} created`);
      setUsername('');
      setPassword('');
      setAllowedProducts([]);
      await loadAdmins();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to create admin');
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(a: AdminItem) {
    try {
      await apiFetch(`/api/admins/${a.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: a.status === 'active' ? 'blocked' : 'active' }),
      });
      onToast('info', `Admin ${a.username} ${a.status === 'active' ? 'blocked' : 'unblocked'}`);
      await loadAdmins();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Update failed');
    }
  }

  async function resetDevice(a: AdminItem) {
    try {
      await apiFetch(`/api/admins/${a.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ reset_device: true }),
      });
      onToast('success', `Reset device for ${a.username}`);
      await loadAdmins();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Reset failed');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/admins/${deleteTarget.id}`, { method: 'DELETE' });
      onToast('success', `Deleted admin ${deleteTarget.username}`);
      setDeleteTarget(null);
      await loadAdmins();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed');
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="panel-card p-5 space-y-4">
        <h3 className="font-exo text-base font-semibold text-[#f0f6fc] flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#00f3ff]" />
          Create Panel Admin
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Admin username"
            className="rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
          />
          <input
            required
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min 8 chars)"
            className="rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono-tech text-[#a8b8d0]">Assigned Panels:</span>
          {panels.map((p) => {
            const on = assignedPanels.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  setAssignedPanels((prev) =>
                    prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                  )
                }
                className={`px-2.5 py-1 rounded-lg text-xs font-mono-tech border ${
                  on
                    ? 'bg-[#00f3ff]/15 border-[#00f3ff]/50 text-[#00f3ff]'
                    : 'bg-black/40 border-white/10 text-[#a8b8d0]'
                }`}
              >
                {on ? '✓ ' : '+ '}
                {p.name}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono-tech text-[#a8b8d0]">Allowed Products:</span>
          {products.map((p) => {
            const on = allowedProducts.includes(p.name);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  setAllowedProducts((prev) =>
                    prev.includes(p.name) ? prev.filter((x) => x !== p.name) : [...prev, p.name]
                  )
                }
                className={`px-2.5 py-1 rounded-lg text-xs font-mono-tech border ${
                  on
                    ? 'bg-[#00ff88]/15 border-[#00ff88]/50 text-[#00ff88]'
                    : 'bg-black/40 border-white/10 text-[#a8b8d0]'
                }`}
              >
                {on ? '✓ ' : '+ '}
                {p.name}
              </button>
            );
          })}
          {allowedProducts.length === 0 && (
            <span className="text-[11px] text-[#557777]">(Empty = all products)</span>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="btn-primary-glow px-5 py-2 rounded-lg text-sm font-exo font-semibold inline-flex items-center gap-2"
        >
          <Plus className="w-4 h-4" />
          {saving ? 'Creating...' : 'Create Admin'}
        </button>
      </form>

      <div className="panel-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs font-mono-tech text-[#a8b8d0] bg-black/50">
                <th className="py-3 px-4">Username</th>
                <th className="py-3 px-4">Allowed Products</th>
                <th className="py-3 px-4">Panels</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs">
              {admins.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-[#a8b8d0]">
                    No admin accounts yet.
                  </td>
                </tr>
              ) : (
                admins.map((a) => (
                  <tr key={a.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-mono-tech font-semibold text-[#f0f6fc]">
                      {a.username}
                    </td>
                    <td className="py-3 px-4 font-mono-tech text-[#a8b8d0]">
                      {a.allowed_products.length > 0 ? a.allowed_products.join(', ') : 'All'}
                    </td>
                    <td className="py-3 px-4 font-mono-tech tabular-nums text-[#00f3ff]">
                      {a.panel_ids.length} assigned
                    </td>
                    <td className="py-3 px-4 font-mono-tech">
                      <span className={a.status === 'active' ? 'text-[#00ff88]' : 'text-[#ff3366]'}>
                        {a.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => resetDevice(a)}
                          className="p-1.5 rounded text-[#a8b8d0] hover:text-[#00f3ff]"
                          title="Reset device"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStatus(a)}
                          className="p-1.5 rounded text-[#a8b8d0] hover:text-[#ffcc00]"
                          title={a.status === 'active' ? 'Block admin' : 'Unblock admin'}
                        >
                          {a.status === 'active' ? (
                            <UserX className="w-3.5 h-3.5" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(a)}
                          className="p-1.5 rounded text-[#a8b8d0] hover:text-[#ff3366]"
                          title="Delete admin"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Admin"
        message={`Delete admin account "${deleteTarget?.username}"?`}
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function ActivityLogsSection({ logs }: { logs: ActivityLogItem[] }) {
  const [actorFilter, setActorFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('all');

  const actions = Array.from(new Set(logs.map((l) => l.action)));
  const filtered = logs.filter((l) => {
    if (actionFilter !== 'all' && l.action !== actionFilter) return false;
    if (actorFilter.trim() && !l.actor.toLowerCase().includes(actorFilter.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  function exportTxt() {
    const content = filtered
      .map((l) => `[${l.created_at}] ${l.actor} (${l.actor_role}) ${l.action}: ${l.detail}`)
      .join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'activity-logs.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="panel-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
            placeholder="Filter by actor..."
            className="rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
          />
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
          >
            <option value="all" className="bg-[#070b14]">All Actions</option>
            {actions.map((a) => (
              <option key={a} value={a} className="bg-[#070b14]">
                {a}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={exportTxt}
          className="px-3 py-2 rounded-lg border border-white/15 hover:border-[#00f3ff]/50 text-xs text-[#a8b8d0] hover:text-white inline-flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          Export TXT
        </button>
      </div>

      <div className="panel-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs font-mono-tech text-[#a8b8d0] bg-black/50">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-sm text-[#a8b8d0]">
                    No matching activity entries.
                  </td>
                </tr>
              ) : (
                filtered.map((l) => (
                  <tr key={l.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-4 font-mono-tech tabular-nums text-[#a8b8d0] whitespace-nowrap">
                      {l.created_at.replace('T', ' ').slice(0, 19)}
                    </td>
                    <td className="py-2.5 px-4 font-mono-tech text-[#f0f6fc] whitespace-nowrap">
                      {l.actor} <span className="text-[#557777]">({l.actor_role})</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono-tech text-[#00f3ff] whitespace-nowrap">
                      {l.action}
                    </td>
                    <td className="py-2.5 px-4 text-[#a8b8d0]">{l.detail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
