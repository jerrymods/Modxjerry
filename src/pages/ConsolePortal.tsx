import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Cpu,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  PlusSquare,
  RefreshCw,
  Settings,
  Shield,
  Smartphone,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, formatKeyStatus, setActivePanelHeader } from '../lib/api';
import { DonutStatusChart, KeysBarChart } from '../components/Charts';
import { LoginView } from '../components/LoginView';
import {
  DeviceManagerSection,
  GenerateKeysSection,
  KeyManagerSection,
} from '../components/KeysWorkspace';
import {
  ActivityLogsSection,
  AdminsSection,
  EndUsersSection,
  ResellersSection,
} from '../components/UsersAndLogsView';
import { AppIntegrationView } from '../components/AppIntegrationView';
import { PanelsView } from '../components/PanelsView';
import { SettingsView } from '../components/SettingsView';
import type {
  ActivityLogItem,
  AuthMeResponse,
  LicenseKey,
  PanelSettings,
  ProductItem,
  ResellerItem,
} from '../types';

type NavTab =
  | 'dashboard'
  | 'keys'
  | 'generate'
  | 'devices'
  | 'end-users'
  | 'resellers'
  | 'admins'
  | 'panels'
  | 'app-integration'
  | 'activity'
  | 'settings';

export function ConsolePortal({
  portalMode,
  needsSetup,
  navigate,
  onToast,
  onRefreshStatus,
}: {
  portalMode: 'admin' | 'reseller';
  needsSetup: boolean;
  navigate: (to: string) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
  onRefreshStatus: () => Promise<void>;
}) {
  const [auth, setAuth] = useState<AuthMeResponse | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);

  const [tab, setTab] = useState<NavTab>('dashboard');
  const [openAddPanelSignal, setOpenAddPanelSignal] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString());

  const [keys, setKeys] = useState<LicenseKey[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [resellers, setResellers] = useState<ResellerItem[]>([]);
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [settings, setSettings] = useState<PanelSettings | null>(null);

  useEffect(() => {
    const t = setInterval(() => setClock(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(t);
  }, []);

  const loadSessionAndData = useCallback(
    async (panelOverride?: string | null) => {
      if (panelOverride !== undefined) {
        setActivePanelHeader(panelOverride);
      }
      setSyncing(true);
      try {
        const me = await apiFetch<AuthMeResponse>('/api/auth/me', {
          panelId: panelOverride !== undefined ? panelOverride : selectedPanelId,
        });
        setAuth(me);
        setSelectedPanelId(me.activePanel.id);
        setActivePanelHeader(me.activePanel.id);

        const requests: Promise<unknown>[] = [
          apiFetch<{ keys: LicenseKey[] }>('/api/keys', { panelId: me.activePanel.id }),
          apiFetch<{ products: ProductItem[] }>('/api/products', { panelId: me.activePanel.id }),
          apiFetch<{ logs: ActivityLogItem[] }>('/api/activity-logs', {
            panelId: me.activePanel.id,
          }),
          apiFetch<{ settings: PanelSettings }>('/api/settings', { panelId: me.activePanel.id }),
        ];

        if (me.user.role !== 'reseller') {
          requests.push(
            apiFetch<{ resellers: ResellerItem[] }>('/api/resellers', {
              panelId: me.activePanel.id,
            })
          );
        }

        const results = await Promise.all(requests);
        setKeys((results[0] as { keys: LicenseKey[] }).keys);
        setProducts((results[1] as { products: ProductItem[] }).products);
        setLogs((results[2] as { logs: ActivityLogItem[] }).logs);
        setSettings((results[3] as { settings: PanelSettings }).settings);
        if (me.user.role !== 'reseller' && results[4]) {
          setResellers((results[4] as { resellers: ResellerItem[] }).resellers);
        } else {
          setResellers([]);
        }
      } catch {
        setAuth(null);
      } finally {
        setCheckingAuth(false);
        setSyncing(false);
      }
    },
    [selectedPanelId]
  );

  useEffect(() => {
    void loadSessionAndData();
  }, [loadSessionAndData]);

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setActivePanelHeader(null);
    setAuth(null);
    setSelectedPanelId(null);
    navigate('/');
  }

  async function handleSwitchPanel(panelId: string) {
    setSelectedPanelId(panelId);
    setActivePanelHeader(panelId);
    await loadSessionAndData(panelId);
    onToast('info', 'Switched active panel');
  }

  const keyStats = useMemo(() => {
    let active = 0;
    let unused = 0;
    let expired = 0;
    for (const k of keys) {
      const st = formatKeyStatus(k);
      if (st === 'active') active++;
      else if (st === 'unused') unused++;
      else if (st === 'expired') expired++;
    }

    const now = new Date();
    const chart7d: Array<{ date: string; count: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setUTCDate(now.getUTCDate() - i);
      const dayStr = d.toISOString().slice(0, 10);
      chart7d.push({
        date: dayStr,
        count: keys.filter((k) => k.created_at.slice(0, 10) === dayStr).length,
      });
    }
    return { total: keys.length, active, unused, expired, chart7d };
  }, [keys]);

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#000000] flex items-center justify-center p-6">
        <div className="panel-card p-8 max-w-sm w-full space-y-4">
          <div className="h-6 w-40 bg-white/10 rounded animate-pulse mx-auto" />
          <div className="h-4 w-56 bg-white/5 rounded animate-pulse mx-auto" />
        </div>
      </div>
    );
  }

  if (!auth) {
    return (
      <LoginView
        initialRole={portalMode === 'reseller' ? 'reseller' : 'staff'}
        needsSetup={portalMode === 'admin' && needsSetup}
        navigate={navigate}
        onSuccess={async () => {
          await onRefreshStatus();
          await loadSessionAndData(null);
        }}
      />
    );
  }

  const isReseller = auth.user.role === 'reseller';
  const isOwner = auth.user.role === 'owner';

  const navSections: Array<{
    section: string;
    items: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard; badge?: number }>;
  }> = isReseller
    ? [
        {
          section: 'MAIN',
          items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
        },
        {
          section: 'KEY SYSTEM',
          items: [
            { id: 'keys', label: 'My Keys', icon: KeyRound, badge: auth.counts.keys },
            { id: 'generate', label: 'Generate Keys', icon: PlusSquare },
          ],
        },
        {
          section: 'SYSTEM',
          items: [
            { id: 'activity', label: 'Activity Log', icon: Activity },
            { id: 'settings', label: 'Settings', icon: Settings },
          ],
        },
      ]
    : [
        {
          section: 'MAIN',
          items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
        },
        {
          section: 'KEY SYSTEM',
          items: [
            { id: 'keys', label: 'Key Manager', icon: KeyRound, badge: keys.length },
            { id: 'generate', label: 'Generate Keys', icon: PlusSquare },
            { id: 'devices', label: 'Device Manager', icon: Cpu },
          ],
        },
        {
          section: 'USERS',
          items: [
            { id: 'end-users', label: 'End Users', icon: UserCheck },
            { id: 'resellers', label: 'Resellers', icon: Users, badge: resellers.length },
          ],
        },
        ...(isOwner
          ? [
              {
                section: 'MASTER',
                items: [
                  { id: 'admins' as NavTab, label: 'Admins', icon: Shield, badge: auth.counts.admins },
                  { id: 'panels' as NavTab, label: 'Panels', icon: Layers, badge: auth.panels.length },
                ],
              },
            ]
          : []),
        {
          section: 'SYSTEM',
          items: [
            { id: 'app-integration', label: 'App Integration', icon: Smartphone },
            { id: 'activity', label: 'Activity Log', icon: Activity },
            { id: 'settings', label: 'Settings', icon: Settings },
          ],
        },
      ];

  const pageTitles: Record<NavTab, string> = {
    dashboard: 'Dashboard',
    keys: isReseller ? 'My Keys' : 'Key Manager',
    generate: 'Generate Keys',
    devices: 'Device Manager',
    'end-users': 'End Users',
    resellers: 'Resellers',
    admins: 'Admins',
    panels: 'Multi-Panel Management',
    'app-integration': 'App Integration & Resources',
    activity: 'Activity Log',
    settings: 'Settings',
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#03060c] border-r border-white/10 w-[260px]">
      <div className="h-16 px-5 border-b border-white/10 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="font-orbitron text-lg font-bold tracking-wider whitespace-nowrap"
        >
          Jerry <span className="text-[#00f3ff]">ModX</span>
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden text-[#a8b8d0] hover:text-white p-1"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navSections.map((group) => (
          <div key={group.section} className="space-y-1">
            <p className="px-3 text-[10px] font-mono-tech uppercase tracking-widest text-[#557777]">
              {group.section}
            </p>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setDrawerOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm transition-colors ${
                    active
                      ? 'bg-[#00f3ff]/10 text-[#00f3ff] border-l-2 border-[#00f3ff] font-medium'
                      : 'text-[#a8b8d0] hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span className="text-[11px] font-mono-tech tabular-nums px-1.5 py-0.5 rounded bg-white/5 text-[#a8b8d0]">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className="p-4 border-t border-white/10 text-xs font-mono-tech space-y-1">
        <div className="text-[#f0f6fc] truncate">{auth.user.display_name || auth.user.username}</div>
        <div className="text-[#00f3ff] uppercase">{auth.user.role}</div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#000000] text-[#f0f6fc] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0">{SidebarContent}</aside>

      {/* Mobile Slide-in Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 h-full">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 px-4 sm:px-6 border-b border-white/10 bg-[#03060c]/85 backdrop-blur-md flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-white/10 text-[#a8b8d0] hover:text-white"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="font-exo text-base sm:text-lg font-semibold text-[#f0f6fc] truncate">
                {pageTitles[tab]}
              </h2>
              <p className="text-[11px] font-mono-tech text-[#00f3ff] truncate">
                Panel: {auth.activePanel.name} ({auth.activePanel.slug})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Panel Switcher + Owner Add Panel */}
            {!isReseller && auth.panels.length > 0 && (
              <div className="flex items-center gap-1.5">
                <select
                  value={auth.activePanel.id}
                  onChange={(e) => handleSwitchPanel(e.target.value)}
                  aria-label="Active Panel Switcher"
                  className="rounded-lg bg-black/70 border border-[#00f3ff]/35 px-2.5 py-1.5 text-xs font-mono-tech text-[#00f3ff] focus:outline-none max-w-[150px]"
                >
                  {auth.panels.map((p) => (
                    <option key={p.id} value={p.id} className="bg-[#070b14]">
                      {p.name}
                    </option>
                  ))}
                </select>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setTab('panels');
                      setOpenAddPanelSignal((n) => n + 1);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#00f3ff]/15 border border-[#00f3ff]/40 text-xs font-exo font-semibold text-[#00f3ff] hover:bg-[#00f3ff]/25 inline-flex items-center gap-1 whitespace-nowrap"
                    title="Create another panel"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Add Panel</span>
                  </button>
                )}
              </div>
            )}

            {/* Credits / Role Pill */}
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/10 text-xs font-mono-tech whitespace-nowrap">
              <Package className="w-3.5 h-3.5 text-[#00f3ff]" />
              {isReseller ? (
                <span className="tabular-nums text-[#00ff88]">{auth.user.credits ?? 0} Credits</span>
              ) : (
                <span className="uppercase text-[#f0f6fc]">{auth.user.role}</span>
              )}
            </div>

            {/* Live Clock */}
            <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/10 text-xs font-mono-tech text-[#a8b8d0] tabular-nums whitespace-nowrap">
              <Clock className="w-3.5 h-3.5 text-[#00f3ff]" />
              {clock}
            </div>

            {/* Sync Indicator / Refresh */}
            <button
              type="button"
              onClick={() => loadSessionAndData()}
              className="p-2 rounded-lg border border-white/10 text-[#a8b8d0] hover:text-[#00f3ff] transition-colors"
              title="Sync panel data"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin text-[#00f3ff]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg border border-[#ff3366]/35 text-xs font-medium text-[#ff3366] hover:bg-[#ff3366]/10 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {tab === 'dashboard' && (
            <div className="space-y-6">
              {/* Owner Multi-Panel Switcher & Add Panel Strip */}
              {isOwner && (
                <div className="panel-card p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono-tech uppercase text-[#a8b8d0] mr-1 inline-flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-[#00f3ff]" />
                      Panels:
                    </span>
                    {auth.panels.map((p) => {
                      const active = p.id === auth.activePanel.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleSwitchPanel(p.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-mono-tech border transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#00f3ff]/15 border-[#00f3ff]/50 text-[#00f3ff]'
                              : 'bg-black/50 border-white/10 text-[#a8b8d0] hover:text-white'
                          }`}
                        >
                          {p.name}
                          {p.status === 'disabled' ? ' (Disabled)' : ''}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTab('panels');
                      setOpenAddPanelSignal((n) => n + 1);
                    }}
                    className="btn-primary-glow px-3.5 py-1.5 rounded-lg text-xs font-exo font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Panel
                  </button>
                </div>
              )}

              {/* 3 Stat Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="panel-card p-6 space-y-3 border-t-2 border-t-[#0066ff]">
                  <div className="flex items-center justify-between text-xs font-mono-tech text-[#a8b8d0]">
                    <span>TOTAL LICENSES</span>
                    <KeyRound className="w-4 h-4 text-[#00f3ff]" />
                  </div>
                  <div className="font-orbitron text-3xl font-bold text-[#f0f6fc] tabular-nums">
                    {keyStats.total}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#a8b8d0]">
                    <span className="w-2 h-2 rounded-full bg-[#0066ff]" />
                    Issued in {auth.activePanel.name}
                  </div>
                </div>

                <div className="panel-card p-6 space-y-3 border-t-2 border-t-[#00ff88]">
                  <div className="flex items-center justify-between text-xs font-mono-tech text-[#a8b8d0]">
                    <span>ACTIVE KEYS</span>
                    <CheckCircle2 className="w-4 h-4 text-[#00ff88]" />
                  </div>
                  <div className="font-orbitron text-3xl font-bold text-[#00ff88] tabular-nums">
                    {keyStats.active}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#a8b8d0]">
                    <span className="w-2 h-2 rounded-full bg-[#00ff88]" />
                    Currently bound & unexpired
                  </div>
                </div>

                <div className="panel-card p-6 space-y-3 border-t-2 border-t-[#00f3ff]">
                  <div className="flex items-center justify-between text-xs font-mono-tech text-[#a8b8d0]">
                    <span>UNUSED STOCK</span>
                    <Package className="w-4 h-4 text-[#00f3ff]" />
                  </div>
                  <div className="font-orbitron text-3xl font-bold text-[#00f3ff] tabular-nums">
                    {keyStats.unused}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#a8b8d0]">
                    <span className="w-2 h-2 rounded-full bg-[#00f3ff]" />
                    Ready for first activation
                  </div>
                </div>
              </div>

              {/* Charts Row */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 panel-card p-6 space-y-4">
                  <h3 className="font-exo text-base font-semibold text-[#f0f6fc]">
                    License Distribution
                  </h3>
                  <DonutStatusChart
                    active={keyStats.active}
                    unused={keyStats.unused}
                    expired={keyStats.expired}
                  />
                </div>

                <div className="lg:col-span-7 panel-card p-6 space-y-4">
                  <h3 className="font-exo text-base font-semibold text-[#f0f6fc]">
                    Keys Created (Last 7 Days)
                  </h3>
                  <KeysBarChart data={keyStats.chart7d} />
                </div>
              </div>

              {/* Recent Activity */}
              <div className="panel-card p-6 space-y-4">
                <h3 className="font-exo text-base font-semibold text-[#f0f6fc]">
                  Recent Activity
                </h3>
                {logs.length === 0 ? (
                  <p className="text-sm text-[#a8b8d0]">No activity recorded in this panel yet.</p>
                ) : (
                  <div className="divide-y divide-white/5">
                    {logs.slice(0, 8).map((l) => (
                      <div
                        key={l.id}
                        className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono-tech text-[#00f3ff]">{l.action}</span>
                          <span className="text-[#f0f6fc]">{l.detail}</span>
                        </div>
                        <span className="font-mono-tech text-[#a8b8d0] tabular-nums">
                          {l.actor} · {l.created_at.replace('T', ' ').slice(0, 16)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'keys' && (
            <KeyManagerSection
              keys={keys}
              products={products}
              role={auth.user.role}
              onReload={() => loadSessionAndData()}
              onToast={onToast}
            />
          )}

          {tab === 'generate' && (
            <GenerateKeysSection
              products={products}
              resellers={resellers}
              role={auth.user.role}
              maxDaysLimit={auth.user.max_days}
              onGenerated={() => loadSessionAndData()}
              onToast={onToast}
            />
          )}

          {tab === 'devices' && !isReseller && (
            <DeviceManagerSection
              keys={keys}
              onReload={() => loadSessionAndData()}
              onToast={onToast}
            />
          )}

          {tab === 'end-users' && !isReseller && <EndUsersSection keys={keys} />}

          {tab === 'resellers' && !isReseller && (
            <ResellersSection
              resellers={resellers}
              products={products}
              onReload={() => loadSessionAndData()}
              onToast={onToast}
            />
          )}

          {tab === 'admins' && isOwner && (
            <AdminsSection
              panels={auth.panels}
              products={products}
              onToast={onToast}
            />
          )}

          {tab === 'panels' && isOwner && (
            <PanelsView
              panels={auth.panels}
              activePanel={auth.activePanel}
              openAddSignal={openAddPanelSignal}
              onSwitchPanel={handleSwitchPanel}
              onPanelsChanged={() => loadSessionAndData()}
              onToast={onToast}
            />
          )}

          {tab === 'app-integration' && !isReseller && (
            <AppIntegrationView
              activePanel={auth.activePanel}
              products={products}
              onToast={onToast}
            />
          )}

          {tab === 'activity' && <ActivityLogsSection logs={logs} />}

          {tab === 'settings' && (
            <SettingsView
              user={auth.user}
              products={products}
              settings={settings}
              onReload={() => loadSessionAndData()}
              onToast={onToast}
            />
          )}
        </main>
      </div>
    </div>
  );
}
