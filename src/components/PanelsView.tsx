import { useCallback, useEffect, useState } from 'react';
import { ArrowRightLeft, Edit3, Layers, Plus, Power, Trash2, UserCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { ConfirmModal } from './ConfirmModal';
import type { AdminItem, Panel } from '../types';

export function PanelsView({
  panels,
  activePanel,
  openAddSignal = 0,
  onSwitchPanel,
  onPanelsChanged,
  onToast,
}: {
  panels: Panel[];
  activePanel: Panel;
  openAddSignal?: number;
  onSwitchPanel: (panelId: string) => void;
  onPanelsChanged: () => Promise<void>;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [editingPanel, setEditingPanel] = useState<Panel | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [accentColor, setAccentColor] = useState('#00f3ff');
  const [status, setStatus] = useState<'active' | 'disabled'>('active');
  const [saving, setSaving] = useState(false);

  const [admins, setAdmins] = useState<AdminItem[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Panel | null>(null);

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

  useEffect(() => {
    if (openAddSignal > 0) {
      setEditingPanel(null);
      setName('');
      setSlug('');
      setLogoUrl('');
      setAccentColor('#00f3ff');
      setStatus('active');
      setShowForm(true);
    }
  }, [openAddSignal]);

  function openCreate() {
    setEditingPanel(null);
    setName('');
    setSlug('');
    setLogoUrl('');
    setAccentColor('#00f3ff');
    setStatus('active');
    setShowForm(true);
  }

  function openEdit(p: Panel) {
    setEditingPanel(p);
    setName(p.name);
    setSlug(p.slug);
    setLogoUrl(p.logo_url || '');
    setAccentColor(p.accent_color || '#00f3ff');
    setStatus(p.status);
    setShowForm(true);
  }

  async function handleSavePanel(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingPanel) {
        await apiFetch(`/api/panels/${editingPanel.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name,
            slug,
            logo_url: logoUrl || null,
            accent_color: accentColor,
            status,
          }),
        });
        onToast('success', 'Panel updated');
      } else {
        await apiFetch('/api/panels', {
          method: 'POST',
          body: JSON.stringify({
            name,
            slug: slug || name,
            logo_url: logoUrl || null,
            accent_color: accentColor,
            status,
          }),
        });
        onToast('success', 'New panel created');
      }
      setShowForm(false);
      await onPanelsChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save panel');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(p: Panel) {
    try {
      const next = p.status === 'active' ? 'disabled' : 'active';
      await apiFetch(`/api/panels/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      onToast('info', `Panel "${p.name}" ${next}`);
      await onPanelsChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to toggle panel');
    }
  }

  async function handleDeletePanel() {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/panels/${deleteTarget.id}`, { method: 'DELETE' });
      onToast('success', `Deleted panel "${deleteTarget.name}"`);
      if (activePanel.id === deleteTarget.id) {
        const def = panels.find((x) => x.is_default) || panels[0];
        if (def) onSwitchPanel(def.id);
      }
      setDeleteTarget(null);
      await onPanelsChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to delete panel');
    }
  }

  async function toggleAdminPanel(admin: AdminItem, panelId: string) {
    const has = admin.panel_ids.includes(panelId);
    const next = has
      ? admin.panel_ids.filter((id) => id !== panelId)
      : [...admin.panel_ids, panelId];
    try {
      await apiFetch(`/api/panels/memberships/${admin.id}`, {
        method: 'PUT',
        body: JSON.stringify({ panel_ids: next }),
      });
      onToast('success', `Updated panel assignments for ${admin.username}`);
      await loadAdmins();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update assignment');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-exo text-lg font-semibold text-[#f0f6fc] flex items-center gap-2">
            <Layers className="w-5 h-5 text-[#00f3ff]" />
            Multi-Panel Management
          </h3>
          <p className="text-xs text-[#a8b8d0] mt-0.5">
            Create isolated licensing panels with separate products, keys, resellers, apps, and
            hosted resources.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="btn-primary-glow px-4 py-2 rounded-lg text-sm font-exo font-semibold inline-flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Add Panel
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSavePanel} className="panel-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-exo text-base font-semibold text-[#f0f6fc]">
              {editingPanel ? `Edit Panel: ${editingPanel.name}` : 'Create New Licensing Panel'}
            </h4>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs text-[#a8b8d0] hover:text-white"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                Panel Display Name
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jerry ModX VIP"
                className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
              />
            </div>

            <div>
              <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                Unique Slug / ID
              </label>
              <input
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="vip-panel"
                className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
              />
            </div>

            <div>
              <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                Logo URL (Optional)
              </label>
              <input
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
              />
            </div>

            <div>
              <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                Theme Accent Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="h-9 w-12 rounded bg-black/60 border border-white/15 cursor-pointer"
                />
                <input
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="flex-1 rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'disabled')}
                className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
              >
                <option value="active" className="bg-[#070b14]">
                  Active
                </option>
                <option value="disabled" className="bg-[#070b14]">
                  Disabled
                </option>
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="btn-primary-glow px-5 py-2.5 rounded-lg text-sm font-exo font-semibold"
            >
              {saving ? 'Saving...' : editingPanel ? 'Save Changes' : 'Create Panel'}
            </button>
          </div>
        </form>
      )}

      {/* Panel List Table */}
      <div className="panel-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs font-mono-tech text-[#a8b8d0] bg-white/[0.02]">
                <th className="py-3 px-4">Panel Name</th>
                <th className="py-3 px-4">Slug</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Created</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm">
              {panels.map((p) => {
                const isCurrent = p.id === activePanel.id;
                return (
                  <tr key={p.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: p.accent_color || '#00f3ff' }}
                        />
                        <span className="font-exo font-semibold text-[#f0f6fc]">{p.name}</span>
                        {p.is_default && (
                          <span className="text-[11px] font-mono-tech text-[#00f3ff]">DEFAULT</span>
                        )}
                        {isCurrent && (
                          <span className="text-[11px] font-mono-tech text-[#00ff88]">ACTIVE VIEW</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono-tech text-xs text-[#a8b8d0]">{p.slug}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-mono-tech font-medium ${
                          p.status === 'active' ? 'text-[#00ff88]' : 'text-[#ff3366]'
                        }`}
                      >
                        {p.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono-tech text-xs text-[#a8b8d0] tabular-nums">
                      {p.created_at.slice(0, 10)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSwitchPanel(p.id)}
                          disabled={isCurrent}
                          className="px-2.5 py-1 rounded-lg border border-white/10 hover:border-[#00f3ff]/50 text-xs text-[#00f3ff] disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                          {isCurrent ? 'Selected' : 'Switch'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="p-1.5 rounded-lg text-[#a8b8d0] hover:text-[#00f3ff]"
                          title="Edit panel"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(p)}
                          className="p-1.5 rounded-lg text-[#a8b8d0] hover:text-[#ffcc00]"
                          title={p.status === 'active' ? 'Disable panel' : 'Enable panel'}
                        >
                          <Power className="w-4 h-4" />
                        </button>
                        {!p.is_default && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            className="p-1.5 rounded-lg text-[#a8b8d0] hover:text-[#ff3366]"
                            title="Delete panel"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin Panel Membership Matrix */}
      <div className="panel-card p-5 space-y-4">
        <h4 className="font-exo text-base font-semibold text-[#f0f6fc] flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-[#00f3ff]" />
          Admin Panel Assignments
        </h4>
        {admins.length === 0 ? (
          <p className="text-sm text-[#a8b8d0]">
            No admin accounts created yet. Create admins in the Admins section to assign them to
            specific panels.
          </p>
        ) : (
          <div className="space-y-3">
            {admins.map((admin) => (
              <div
                key={admin.id}
                className="p-3.5 rounded-xl bg-black/45 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <span className="font-mono-tech text-sm font-semibold text-[#f0f6fc]">
                    {admin.username}
                  </span>
                  <span className="text-xs text-[#a8b8d0] ml-2">
                    ({admin.status})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {panels.map((p) => {
                    const assigned = admin.panel_ids.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleAdminPanel(admin, p.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-mono-tech border transition-colors ${
                          assigned
                            ? 'bg-[#00f3ff]/15 border-[#00f3ff]/50 text-[#00f3ff]'
                            : 'bg-black/50 border-white/10 text-[#a8b8d0] hover:text-white'
                        }`}
                      >
                        {assigned ? '✓ ' : '+ '}
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Panel"
        message={`Delete "${deleteTarget?.name}" and all its isolated keys, products, resellers, apps, and resources? This cannot be undone.`}
        confirmLabel="Delete Panel"
        onConfirm={handleDeletePanel}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
