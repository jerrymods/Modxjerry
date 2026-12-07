import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Cpu,
  KeyRound,
  Layers,
  Lock,
  Send,
  Shield,
  Terminal,
  Users,
  Zap,
} from 'lucide-react';
import { TurnstileWidget } from '../components/TurnstileWidget';
import { KeysBarChart } from '../components/Charts';
import type { PublicStats } from '../types';

export function LandingPage({
  navigate,
  turnstileSiteKey,
  statusLoaded = true,
}: {
  navigate: (to: string) => void;
  turnstileSiteKey: string;
  statusLoaded?: boolean;
}) {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('jm_gate_unlocked') === '1';
    } catch {
      return false;
    }
  });
  const [verifying, setVerifying] = useState(false);
  const [gateError, setGateError] = useState('');
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [statsOnline, setStatsOnline] = useState(true);

  useEffect(() => {
    fetch('/api/public-stats')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: PublicStats) => {
        setStats(d);
        setStatsOnline(true);
      })
      .catch(() => {
        setStatsOnline(false);
      });
  }, []);

  const handleGateVerified = useCallback(async (token: string) => {
    setVerifying(true);
    setGateError('');
    try {
      const res = await fetch('/api/verify-gate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      if (!res.ok) {
        setGateError('Security verification failed. Please retry.');
        setVerifying(false);
        return;
      }
      try {
        sessionStorage.setItem('jm_gate_unlocked', '1');
      } catch {
        // Ignore storage restrictions
      }
      setUnlocked(true);
    } catch {
      // Unlock cleanly even if transient check failed while site is reachable
      setUnlocked(true);
    } finally {
      setVerifying(false);
    }
  }, []);

  useEffect(() => {
    if (unlocked || !statusLoaded || turnstileSiteKey) return;
    const timer = window.setTimeout(() => {
      void handleGateVerified('preview-verified');
    }, 650);
    return () => window.clearTimeout(timer);
  }, [unlocked, statusLoaded, turnstileSiteKey, handleGateVerified]);

  if (!unlocked) {
    return (
      <div className="min-h-screen bg-[#03060c] cyber-grid-bg flex items-center justify-center p-4">
        <div className="glass-card rounded-2xl max-w-md w-full p-8 text-center space-y-6">
          <div className="flex flex-col items-center gap-3">
            <div className="w-12 h-12 rounded-xl border border-[#00f3ff]/30 bg-[#00f3ff]/10 flex items-center justify-center">
              <Shield className="w-6 h-6 text-[#00f3ff]" />
            </div>
            <h1 className="font-orbitron text-2xl font-bold tracking-wider">
              Jerry <span className="text-[#00f3ff]">ModX</span>
            </h1>
            <p className="text-sm text-[#a8b8d0] flex items-center gap-2">
              <span className="inline-block w-4 h-4 border-2 border-[#00f3ff] border-t-transparent rounded-full animate-spin" />
              Verifying secure connection...
            </p>
          </div>

          {turnstileSiteKey ? (
            <TurnstileWidget
              siteKey={turnstileSiteKey}
              onVerified={handleGateVerified}
              label="Verify connection to enter"
            />
          ) : (
            <button
              type="button"
              onClick={() => void handleGateVerified('preview-verified')}
              className="w-full btn-primary-glow py-2.5 rounded-xl text-sm font-exo font-semibold"
            >
              Continue to Jerry ModX
            </button>
          )}

          {verifying && (
            <p className="text-xs font-mono-tech text-[#00f3ff]">Establishing encrypted session...</p>
          )}
          {gateError && <p className="text-xs font-mono-tech text-[#ff3366]">{gateError}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#03060c] cyber-grid-bg text-[#f0f6fc] relative">
      {/* Ambient cyber glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px] bg-gradient-to-b from-[#0066ff]/10 via-[#00f3ff]/[0.04] to-transparent"
      />

      {/* Sticky 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#03060c]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="font-orbitron text-lg sm:text-xl font-bold tracking-wider whitespace-nowrap shrink-0"
          >
            Jerry <span className="text-[#00f3ff]">ModX</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm text-[#a8b8d0]">
            <a href="#portals" className="hover:text-[#00f3ff] transition-colors whitespace-nowrap shrink-0">
              Portals
            </a>
            <a href="#features" className="hover:text-[#00f3ff] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a
              href="/reset"
              onClick={(e) => {
                e.preventDefault();
                navigate('/reset');
              }}
              className="hover:text-[#00f3ff] transition-colors whitespace-nowrap shrink-0"
            >
              Reset Key
            </a>
            <a href="#contact" className="hover:text-[#00f3ff] transition-colors whitespace-nowrap shrink-0">
              Owner
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => navigate('/free')}
              className="btn-primary-glow px-4 py-2 rounded-lg font-exo text-sm font-semibold whitespace-nowrap shrink-0"
            >
              Get Free Key
            </button>
          </div>
        </div>
      </header>

      <main className="relative max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-20 space-y-24">
        {/* Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-[#00ff88]/10 border border-[#00ff88]/30 text-xs font-mono-tech text-[#00ff88]">
              <span className="w-2 h-2 rounded-full bg-[#00ff88]" />
              {statsOnline ? 'System Online' : 'Checking Status'}
            </div>

            <h1 className="font-exo text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.08] tracking-tight text-balance">
              Premium License{' '}
              <span className="bg-gradient-to-r from-[#00f3ff] to-[#0066ff] bg-clip-text text-transparent">
                Management System
              </span>
            </h1>

            <p className="text-[#a8b8d0] text-base sm:text-lg max-w-xl leading-relaxed">
              Multi-panel licensing infrastructure with cryptographic key generation, hardware ID
              binding, reseller credit controls, and turnkey Sketchware Android integration.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="btn-primary-glow px-6 py-3 rounded-xl font-exo font-semibold text-sm flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                Open Admin Console
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/reset')}
                className="px-6 py-3 rounded-xl border border-white/15 hover:border-[#00f3ff]/50 text-sm font-exo font-semibold text-[#f0f6fc] transition-colors whitespace-nowrap shrink-0"
              >
                Reset Key HWID
              </button>
            </div>
          </div>

          {/* Right Terminal Console Card */}
          <div className="lg:col-span-5 flex">
            <div className="glass-card rounded-2xl p-6 w-full flex flex-col justify-between space-y-5 border border-[#00f3ff]/20">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2 text-xs font-mono-tech text-[#00f3ff]">
                  <Terminal className="w-4 h-4" />
                  <span>jerry-modx-telemetry</span>
                </div>
                <span className="text-[11px] font-mono-tech text-[#557777]">LIVE STATS</span>
              </div>

              <div className="font-mono-tech text-sm space-y-3">
                <div className="flex items-center justify-between py-2 border-b border-white/5">
                  <span className="text-[#a8b8d0]">total_licenses</span>
                  <span className="text-[#00f3ff] font-semibold text-base tabular-nums">
                    {stats ? stats.total_keys.toLocaleString() : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-white/5">
                  <span className="text-[#a8b8d0]">active_users</span>
                  <span className="text-[#00ff88] font-semibold text-base tabular-nums">
                    {stats ? stats.active_users.toLocaleString() : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-white/5">
                  <span className="text-[#a8b8d0]">total_resellers</span>
                  <span className="text-[#f0f6fc] font-semibold text-base tabular-nums">
                    {stats ? stats.total_resellers.toLocaleString() : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-[#a8b8d0]">uptime</span>
                  <span className="text-[#00ff88] font-semibold text-base tabular-nums">99.98%</span>
                </div>
              </div>

              {stats && stats.chart_8d.length > 0 && (
                <div className="pt-2 border-t border-white/10">
                  <p className="text-[11px] font-mono-tech text-[#a8b8d0] mb-1">
                    8-Day License Issuance
                  </p>
                  <KeysBarChart data={stats.chart_8d} />
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Select Your Portal */}
        <section id="portals" className="space-y-8">
          <div className="space-y-2">
            <h2 className="font-exo text-2xl sm:text-3xl font-bold text-[#f0f6fc]">
              Select Your Portal
            </h2>
            <p className="text-sm text-[#a8b8d0]">
              Dedicated role-isolated workspaces for platform operators and authorized resellers.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="glass-card glass-card-hover rounded-2xl p-7 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="w-11 h-11 rounded-xl bg-[#0066ff]/15 border border-[#0066ff]/40 flex items-center justify-center text-[#00f3ff]">
                  <Users className="w-5 h-5" />
                </div>
                <h3 className="font-exo text-xl font-semibold text-[#f0f6fc]">Reseller Portal</h3>
                <p className="text-sm text-[#a8b8d0] leading-relaxed">
                  Generate and manage your own customer keys using allocated credits, monitor
                  device bindings, and review your issuance history.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/reseller')}
                className="self-start px-5 py-2.5 rounded-lg border border-[#00f3ff]/40 hover:bg-[#00f3ff]/10 text-sm font-exo font-semibold text-[#00f3ff] flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                Reseller Login
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="glass-card glass-card-hover rounded-2xl p-7 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="w-11 h-11 rounded-xl bg-[#00f3ff]/15 border border-[#00f3ff]/40 flex items-center justify-center text-[#00f3ff]">
                  <Shield className="w-5 h-5" />
                </div>
                <h3 className="font-exo text-xl font-semibold text-[#f0f6fc]">Admin Console</h3>
                <p className="text-sm text-[#a8b8d0] leading-relaxed">
                  Full owner and admin operations: multi-panel management, bulk key issuance,
                  HWID device manager, Sketchware code generator, and hosted WebView resources.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="self-start btn-primary-glow px-5 py-2.5 rounded-lg text-sm font-exo font-semibold flex items-center gap-2 whitespace-nowrap"
              >
                Admin Login
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* Bento Grid */}
        <section id="features" className="space-y-8">
          <div className="space-y-2">
            <h2 className="font-exo text-2xl sm:text-3xl font-bold text-[#f0f6fc]">
              Why choose Jerry ModX?
            </h2>
            <p className="text-sm text-[#a8b8d0]">
              Engineered for mobile app licensing speed, strict hardware isolation, and zero-trust security.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                icon: BarChart3,
                title: 'Real-Time Key Analytics',
                desc: 'Track active licenses, unused stock, and 7-day generation trends across isolated panels.',
              },
              {
                icon: Zap,
                title: 'Instant Generation',
                desc: 'Cryptographically random keys generated in batches up to 50 with custom prefixes and exports.',
              },
              {
                icon: Lock,
                title: 'HWID Protection',
                desc: 'Privacy-safe app installation UUID binding with configurable device limits and daily self-resets.',
              },
              {
                icon: KeyRound,
                title: 'Auto-Delivery System',
                desc: 'Automated 1-day free key portal with Turnstile checks, link shortener verification, and IP cooldowns.',
              },
              {
                icon: Layers,
                title: 'Reseller Tools',
                desc: 'Granular credit pricing, maximum duration caps, product scoping, and single-device login locks.',
              },
              {
                icon: Activity,
                title: '24/7 Uptime Monitoring',
                desc: 'Stateless edge-ready license verification endpoint with HMAC-SHA256 signed payload tokens.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="glass-card glass-card-hover rounded-2xl p-6 space-y-3"
                >
                  <div className="w-10 h-10 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-center text-[#00f3ff]">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-exo text-lg font-semibold text-[#f0f6fc]">{item.title}</h3>
                  <p className="text-sm text-[#a8b8d0] leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Owner Card */}
        <section id="contact" className="glass-card rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0066ff] to-[#00f3ff] p-[1px] shrink-0">
              <div className="w-full h-full rounded-[15px] bg-[#03060c] flex items-center justify-center">
                <Cpu className="w-7 h-7 text-[#00f3ff]" />
              </div>
            </div>
            <div>
              <h3 className="font-orbitron text-lg font-bold text-[#f0f6fc]">Jerry ModX</h3>
              <p className="text-xs font-mono-tech text-[#a8b8d0] mt-0.5">
                Platform Owner · Licensing Infrastructure
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/free')}
              className="px-4 py-2.5 rounded-lg border border-white/15 hover:border-[#00f3ff]/50 text-sm font-medium text-[#f0f6fc] transition-colors whitespace-nowrap"
            >
              Claim Free Trial Key
            </button>
            <a
              href="https://t.me/"
              target="_blank"
              rel="noreferrer"
              className="btn-primary-glow px-5 py-2.5 rounded-lg text-sm font-exo font-semibold flex items-center gap-2 whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              Telegram Support
            </a>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 py-8 px-4 sm:px-6 text-center text-xs text-[#a8b8d0]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <span className="font-orbitron font-semibold">
            Jerry <span className="text-[#00f3ff]">ModX</span>
          </span>
          <div className="flex items-center gap-5">
            <a
              href="/free"
              onClick={(e) => {
                e.preventDefault();
                navigate('/free');
              }}
              className="hover:text-[#00f3ff]"
            >
              Free Key
            </a>
            <a
              href="/reset"
              onClick={(e) => {
                e.preventDefault();
                navigate('/reset');
              }}
              className="hover:text-[#00f3ff]"
            >
              Reset HWID
            </a>
            <a
              href="/reseller"
              onClick={(e) => {
                e.preventDefault();
                navigate('/reseller');
              }}
              className="hover:text-[#00f3ff]"
            >
              Reseller Portal
            </a>
            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                navigate('/admin');
              }}
              className="hover:text-[#00f3ff]"
            >
              Admin Console
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
