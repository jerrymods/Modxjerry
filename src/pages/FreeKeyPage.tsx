import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, KeyRound } from 'lucide-react';
import { TurnstileWidget } from '../components/TurnstileWidget';
import type { PublicStats } from '../types';

export function FreeKeyPage({
  navigate,
  turnstileSiteKey,
}: {
  navigate: (to: string) => void;
  turnstileSiteKey: string;
}) {
  const [products, setProducts] = useState<string[]>([]);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('session');
  });
  const [isReturnVerified, setIsReturnVerified] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('verified') === '1' && Boolean(params.get('session'));
  });
  const [redirectUrl, setRedirectUrl] = useState('');
  const [shortenerActive, setShortenerActive] = useState(false);
  const [claimedKey, setClaimedKey] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/public-stats')
      .then((r) => r.json())
      .then((d: PublicStats) => {
        const list = Array.isArray(d.products) ? d.products : [];
        setProducts(list);
        if (list.length > 0) setSelectedProduct(list[0]);
      })
      .catch(() => {
        setError('Unable to load available products.');
      });
  }, []);

  async function handleStartSession(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!selectedProduct) {
      setError('Select a product first.');
      return;
    }
    if (!turnstileToken) {
      setError('Complete the security check first.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/free/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product: selectedProduct,
          turnstile_token: turnstileToken,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        session_id?: string;
        redirect_url?: string;
        shortener_active?: boolean;
      };
      if (!res.ok) {
        setError(data.error || 'Could not start free key session.');
        return;
      }
      setSessionId(data.session_id || null);
      setRedirectUrl(data.redirect_url || '');
      setShortenerActive(Boolean(data.shortener_active));
      if (!data.shortener_active && data.session_id) {
        setIsReturnVerified(true);
      }
    } catch {
      setError('Network error. Please retry.');
    } finally {
      setLoading(false);
    }
  }

  async function handleClaimKey() {
    if (!sessionId) return;
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/free/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId }),
      });
      const data = (await res.json()) as { error?: string; key?: string };
      if (!res.ok) {
        setError(data.error || 'Unable to claim key.');
        return;
      }
      setClaimedKey(data.key || '');
    } catch {
      setError('Network error while claiming key.');
    } finally {
      setLoading(false);
    }
  }

  function handleCopy() {
    if (!claimedKey) return;
    navigator.clipboard.writeText(claimedKey).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="min-h-screen bg-[#03060c] cyber-grid-bg flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-2 text-xs font-mono-tech text-[#a8b8d0] hover:text-[#00f3ff] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </button>

        <div className="glass-card rounded-2xl p-7 space-y-6 border border-[#00f3ff]/25">
          <div className="space-y-1 text-center">
            <h1 className="font-orbitron text-2xl font-bold text-[#00f3ff] drop-shadow-[0_0_12px_rgba(0,243,255,0.35)]">
              FREE 1-DAY KEY
            </h1>
            <p className="text-xs font-mono-tech uppercase tracking-wider text-[#a8b8d0]">
              One key per network every 12 hours
            </p>
          </div>

          {claimedKey ? (
            <div className="space-y-4">
              <p className="text-xs font-mono-tech uppercase text-[#00ff88] text-center">
                Key generated (click to copy)
              </p>
              <button
                type="button"
                onClick={handleCopy}
                className="w-full p-4 rounded-xl bg-black/60 border border-[#00f3ff]/40 hover:border-[#00f3ff] flex items-center justify-between gap-3 group transition-colors"
              >
                <span className="font-mono-tech text-lg font-semibold text-[#f0f6fc] tracking-wide truncate">
                  {claimedKey}
                </span>
                {copied ? (
                  <Check className="w-5 h-5 text-[#00ff88] shrink-0" />
                ) : (
                  <Copy className="w-5 h-5 text-[#00f3ff] shrink-0" />
                )}
              </button>
              <p className="text-xs text-[#a8b8d0] text-center">
                Duration starts on first Android app login. Valid for 1 device.
              </p>
            </div>
          ) : isReturnVerified && sessionId ? (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-[#00ff88]/10 border border-[#00ff88]/30 text-xs font-mono-tech text-[#00ff88] text-center">
                Verification complete. Your single-use session is ready.
              </div>
              <button
                type="button"
                onClick={handleClaimKey}
                disabled={loading}
                className="w-full btn-primary-glow py-3 rounded-xl font-exo font-semibold text-sm flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4" />
                {loading ? 'Generating Key...' : 'Claim Key'}
              </button>
            </div>
          ) : redirectUrl && shortenerActive ? (
            <div className="space-y-4 text-center">
              <p className="text-sm text-[#a8b8d0]">
                Complete the shortener step below to unlock your 1-day license key.
              </p>
              <a
                href={redirectUrl}
                className="w-full btn-primary-glow py-3 rounded-xl font-exo font-semibold text-sm flex items-center justify-center gap-2"
              >
                Continue to Verification Link
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          ) : (
            <form onSubmit={handleStartSession} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="free-product"
                  className="block text-xs font-mono-tech uppercase tracking-wider text-[#a8b8d0]"
                >
                  Select Product
                </label>
                <select
                  id="free-product"
                  value={selectedProduct}
                  onChange={(e) => setSelectedProduct(e.target.value)}
                  className="w-full rounded-xl bg-black/60 border border-white/15 px-3.5 py-2.5 text-sm text-[#f0f6fc] focus:outline-none focus:border-[#00f3ff]"
                >
                  {products.length === 0 ? (
                    <option value="">No active products</option>
                  ) : (
                    products.map((p) => (
                      <option key={p} value={p} className="bg-[#070b14]">
                        {p}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-mono-tech uppercase tracking-wider text-[#a8b8d0]">
                  Security Check
                </span>
                <TurnstileWidget siteKey={turnstileSiteKey} onVerified={setTurnstileToken} />
              </div>

              <button
                type="submit"
                disabled={loading || products.length === 0}
                className="w-full btn-primary-glow py-3 rounded-xl font-exo font-semibold text-sm"
              >
                {loading ? 'Preparing Session...' : 'Generate Free Key'}
              </button>
            </form>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-[#ff3366]/10 border border-[#ff3366]/35 text-xs font-mono-tech text-[#ff3366]">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
