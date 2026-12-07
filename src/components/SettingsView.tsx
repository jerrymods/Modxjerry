import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AuthUser, PanelSettings, ProductItem } from '../types';

export function SettingsView({
  user,
  products,
  settings,
  onReload,
  onToast,
}: {
  user: AuthUser;
  products: ProductItem[];
  settings: PanelSettings | null;
  onReload: () => Promise<void>;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [displayName, setDisplayName] = useState(user.display_name || user.username);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [newProduct, setNewProduct] = useState('');
  const [strictAppBinding, setStrictAppBinding] = useState(
    settings?.strict_app_binding ?? false
  );
  const [telegramEnabled, setTelegramEnabled] = useState(settings?.telegram_enabled ?? false);
  const [telegramChatId, setTelegramChatId] = useState(settings?.telegram_chat_id || '');
  const [notifyNewKey, setNotifyNewKey] = useState(settings?.telegram_notify_new_key ?? false);
  const [notifyReset, setNotifyReset] = useState(settings?.telegram_notify_reset ?? false);
  const [defaultCost, setDefaultCost] = useState(settings?.credit_cost_rules?.default ?? 1);
  const [tiers, setTiers] = useState<Array<{ days: number; cost: number }>>(
    settings?.credit_cost_rules?.tiers ?? []
  );
  const [savingSettings, setSavingSettings] = useState(false);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          display_name: user.role !== 'reseller' ? displayName : undefined,
          current_password: currentPassword || undefined,
          new_password: newPassword || undefined,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      onToast('success', 'Profile updated');
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleAddProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!newProduct.trim()) return;
    try {
      await apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify({ name: newProduct }),
      });
      setNewProduct('');
      onToast('success', 'Product added');
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to add product');
    }
  }

  async function handleDeleteProduct(id: string) {
    try {
      await apiFetch(`/api/products/${id}`, { method: 'DELETE' });
      onToast('info', 'Product removed');
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to remove product');
    }
  }

  async function handleSavePanelSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          strict_app_binding: strictAppBinding,
          telegram_enabled: telegramEnabled,
          telegram_chat_id: telegramChatId || null,
          telegram_notify_new_key: notifyNewKey,
          telegram_notify_reset: notifyReset,
          credit_cost_rules: {
            default: defaultCost,
            tiers,
          },
        }),
      });
      onToast('success', 'Panel settings saved to database');
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Account Profile */}
      <form onSubmit={handleSaveProfile} className="panel-card p-6 space-y-4">
        <h3 className="font-exo text-lg font-semibold text-[#f0f6fc]">Account Security</h3>

        {user.role !== 'reseller' && (
          <div>
            <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
              Display Name
            </label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
            Current Password (required to change password)
          </label>
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
          />
        </div>

        <div>
          <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
            New Password (min 8 chars)
          </label>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
          />
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="btn-primary-glow px-5 py-2.5 rounded-lg text-sm font-exo font-semibold"
        >
          {savingProfile ? 'Saving...' : 'Update Account'}
        </button>
      </form>

      {/* Owner-only Products */}
      {user.role === 'owner' && (
        <div className="panel-card p-6 space-y-4">
          <h3 className="font-exo text-lg font-semibold text-[#f0f6fc]">
            Panel Products ({products.length})
          </h3>
          <form onSubmit={handleAddProduct} className="flex gap-2">
            <input
              value={newProduct}
              onChange={(e) => setNewProduct(e.target.value.toUpperCase())}
              placeholder="PRODUCT_CODE"
              className="flex-1 rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
            />
            <button
              type="submit"
              className="btn-primary-glow px-4 py-2 rounded-lg text-sm font-exo font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
          </form>

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {products.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between px-3.5 py-2 rounded-lg bg-black/50 border border-white/10"
              >
                <span className="font-mono-tech text-sm text-[#f0f6fc]">{p.name}</span>
                <button
                  type="button"
                  onClick={() => handleDeleteProduct(p.id)}
                  className="text-[#a8b8d0] hover:text-[#ff3366] p-1"
                  title="Delete product"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Owner-only Panel Policies, Telegram, Credit Cost Rules */}
      {user.role === 'owner' && settings && (
        <form
          onSubmit={handleSavePanelSettings}
          className="lg:col-span-2 panel-card p-6 space-y-5"
        >
          <h3 className="font-exo text-lg font-semibold text-[#f0f6fc]">
            Panel Security, Telegram & Credit Pricing
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <label className="flex items-center gap-2.5 text-sm text-[#f0f6fc] cursor-pointer">
                <input
                  type="checkbox"
                  checked={strictAppBinding}
                  onChange={(e) => setStrictAppBinding(e.target.checked)}
                  className="accent-[#00f3ff]"
                />
                Enforce Strict App Binding on /api/license/check
              </label>

              <label className="flex items-center gap-2.5 text-sm text-[#f0f6fc] cursor-pointer">
                <input
                  type="checkbox"
                  checked={telegramEnabled}
                  onChange={(e) => setTelegramEnabled(e.target.checked)}
                  className="accent-[#00f3ff]"
                />
                Enable Telegram Admin Notifications
              </label>

              <input
                value={telegramChatId}
                onChange={(e) => setTelegramChatId(e.target.value)}
                placeholder="Telegram Chat ID (e.g. -1001234567890)"
                className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
              />

              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-xs text-[#a8b8d0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyNewKey}
                    onChange={(e) => setNotifyNewKey(e.target.checked)}
                    className="accent-[#00f3ff]"
                  />
                  Notify on Key Generation
                </label>
                <label className="flex items-center gap-2 text-xs text-[#a8b8d0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyReset}
                    onChange={(e) => setNotifyReset(e.target.checked)}
                    className="accent-[#00f3ff]"
                  />
                  Notify on HWID Reset
                </label>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                  Default Reseller Credit Cost Per Key
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={defaultCost}
                  onChange={(e) => setDefaultCost(Number(e.target.value))}
                  className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono-tech text-[#a8b8d0]">
                    Duration Credit Tiers
                  </span>
                  <button
                    type="button"
                    onClick={() => setTiers((t) => [...t, { days: 30, cost: 2 }])}
                    className="text-xs text-[#00f3ff] hover:underline"
                  >
                    + Add Tier
                  </button>
                </div>
                {tiers.map((tier, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      value={tier.days}
                      onChange={(e) =>
                        setTiers((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, days: Number(e.target.value) } : x))
                        )
                      }
                      placeholder="Days"
                      className="w-28 rounded-lg bg-black/60 border border-white/15 px-2.5 py-1.5 text-xs font-mono-tech"
                    />
                    <span className="text-xs text-[#a8b8d0]">days =</span>
                    <input
                      type="number"
                      min={0}
                      value={tier.cost}
                      onChange={(e) =>
                        setTiers((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, cost: Number(e.target.value) } : x))
                        )
                      }
                      placeholder="Cost"
                      className="w-24 rounded-lg bg-black/60 border border-white/15 px-2.5 py-1.5 text-xs font-mono-tech"
                    />
                    <span className="text-xs text-[#a8b8d0]">credits</span>
                    <button
                      type="button"
                      onClick={() => setTiers((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[#ff3366] text-xs px-1"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="btn-primary-glow px-5 py-2.5 rounded-lg text-sm font-exo font-semibold"
          >
            {savingSettings ? 'Saving...' : 'Save Panel Configuration'}
          </button>
        </form>
      )}
    </div>
  );
}
