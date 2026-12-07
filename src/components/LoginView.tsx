import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { apiFetch, getOrCreatePortalDeviceId } from '../lib/api';

export function LoginView({
  initialRole,
  needsSetup,
  onSuccess,
  navigate,
}: {
  initialRole: 'staff' | 'reseller';
  needsSetup: boolean;
  onSuccess: () => Promise<void>;
  navigate: (to: string) => void;
}) {
  const [roleTab, setRoleTab] = useState<'staff' | 'reseller'>(initialRole);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [panelSlug, setPanelSlug] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (needsSetup && roleTab === 'staff') {
        await apiFetch('/api/auth/setup', {
          method: 'POST',
          body: JSON.stringify({
            username,
            password,
            display_name: displayName || username,
          }),
        });
      } else {
        await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            username,
            password,
            role: roleTab,
            device_id: roleTab === 'reseller' ? getOrCreatePortalDeviceId() : undefined,
            panel_slug: roleTab === 'reseller' && panelSlug.trim() ? panelSlug.trim() : undefined,
          }),
        });
      }
      await onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#000000] cyber-grid-bg flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-2 text-xs font-mono-tech text-[#a8b8d0] hover:text-[#00f3ff] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Landing
        </button>

        <div className="panel-card p-7 space-y-6">
          <div className="text-center space-y-1.5">
            <div className="w-11 h-11 rounded-xl bg-[#00f3ff]/10 border border-[#00f3ff]/30 flex items-center justify-center mx-auto text-[#00f3ff]">
              {needsSetup ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <h1 className="font-orbitron text-xl font-bold tracking-wider">
              Jerry <span className="text-[#00f3ff]">ModX</span>
            </h1>
            <p className="text-xs font-mono-tech text-[#a8b8d0]">
              {needsSetup
                ? 'Initial Owner Setup — Claim Platform Control'
                : 'Encrypted Session Authentication'}
            </p>
          </div>

          {!needsSetup && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/70 border border-white/10">
              <button
                type="button"
                onClick={() => {
                  setRoleTab('staff');
                  setError('');
                }}
                className={`py-2 rounded-lg text-xs font-exo font-semibold transition-colors ${
                  roleTab === 'staff'
                    ? 'bg-[#00f3ff]/15 text-[#00f3ff] border border-[#00f3ff]/35'
                    : 'text-[#a8b8d0] hover:text-white'
                }`}
              >
                Admin / Owner
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoleTab('reseller');
                  setError('');
                }}
                className={`py-2 rounded-lg text-xs font-exo font-semibold transition-colors ${
                  roleTab === 'reseller'
                    ? 'bg-[#00f3ff]/15 text-[#00f3ff] border border-[#00f3ff]/35'
                    : 'text-[#a8b8d0] hover:text-white'
                }`}
              >
                Reseller
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-mono-tech uppercase text-[#a8b8d0] mb-1">
                Username
              </label>
              <input
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="username"
                className="w-full rounded-xl bg-black/70 border border-white/15 px-3.5 py-2.5 text-sm text-[#f0f6fc] focus:outline-none focus:border-[#00f3ff]"
              />
            </div>

            {needsSetup && roleTab === 'staff' && (
              <div>
                <label className="block text-xs font-mono-tech uppercase text-[#a8b8d0] mb-1">
                  Display Name
                </label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Jerry ModX Owner"
                  className="w-full rounded-xl bg-black/70 border border-white/15 px-3.5 py-2.5 text-sm text-[#f0f6fc] focus:outline-none focus:border-[#00f3ff]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-mono-tech uppercase text-[#a8b8d0] mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  required
                  type={showPw ? 'text' : 'password'}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={needsSetup ? 'Minimum 8 characters' : '••••••••'}
                  className="w-full rounded-xl bg-black/70 border border-white/15 px-3.5 py-2.5 pr-10 text-sm text-[#f0f6fc] focus:outline-none focus:border-[#00f3ff]"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#a8b8d0] hover:text-white"
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {!needsSetup && roleTab === 'reseller' && (
              <div>
                <label className="block text-xs font-mono-tech uppercase text-[#a8b8d0] mb-1">
                  Panel Slug (Optional)
                </label>
                <input
                  value={panelSlug}
                  onChange={(e) => setPanelSlug(e.target.value)}
                  placeholder="default"
                  className="w-full rounded-xl bg-black/70 border border-white/15 px-3.5 py-2.5 text-sm font-mono-tech text-[#f0f6fc] focus:outline-none focus:border-[#00f3ff]"
                />
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-[#ff3366]/10 border border-[#ff3366]/35 text-xs font-mono-tech text-[#ff3366]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full btn-primary-glow py-3 rounded-xl font-exo font-semibold text-sm"
            >
              {loading
                ? 'Authenticating...'
                : needsSetup
                  ? 'Create Owner Account'
                  : roleTab === 'reseller'
                    ? 'Sign In to Reseller Portal'
                    : 'Sign In to Console'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
