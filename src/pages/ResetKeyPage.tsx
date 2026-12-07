import { useState } from 'react';
import { ArrowLeft, RotateCcw } from 'lucide-react';

export function ResetKeyPage({ navigate }: { navigate: (to: string) => void }) {
  const [keyInput, setKeyInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const clean = keyInput.trim().toUpperCase();
    if (!clean) {
      setErrorMsg('ENTER A VALID LICENSE KEY');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: clean }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setErrorMsg(data.error || 'HWID reset failed');
        return;
      }
      setSuccessMsg(data.message || 'Bound devices cleared.');
    } catch {
      setErrorMsg('Network error. Please retry.');
    } finally {
      setLoading(false);
    }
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
              RESET KEY HWID
            </h1>
            <p className="text-xs font-mono-tech uppercase tracking-wider text-[#a8b8d0]">
              Clear bound devices (max 2 resets per day)
            </p>
          </div>

          <form onSubmit={handleReset} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="reset-key-input"
                className="block text-xs font-mono-tech uppercase tracking-wider text-[#a8b8d0]"
              >
                License Key
              </label>
              <input
                id="reset-key-input"
                type="text"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value.toUpperCase())}
                placeholder="JMX-XXXX-XXXX-XXXX"
                className="w-full rounded-xl bg-black/60 border border-white/15 px-3.5 py-3 font-mono-tech text-sm text-[#f0f6fc] placeholder:text-[#557777] focus:outline-none focus:border-[#00f3ff]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full btn-primary-glow py-3 rounded-xl font-exo font-semibold text-sm flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              {loading ? 'Clearing Devices...' : 'Reset Bound Devices'}
            </button>
          </form>

          {successMsg && (
            <div className="p-3 rounded-xl bg-[#00ff88]/10 border border-[#00ff88]/35 text-xs font-mono-tech text-[#00ff88]">
              {successMsg}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#ff3366]/10 border border-[#ff3366]/35 text-xs font-mono-tech text-[#ff3366]">
              {errorMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
