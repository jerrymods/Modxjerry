import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FlaskConical,
  History,
  Plus,
  Power,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { ConfirmModal } from './ConfirmModal';
import type {
  AppConfig,
  HostedResource,
  Panel,
  ProductItem,
  SketchwareIntegration,
} from '../types';

export function AppIntegrationView({
  activePanel,
  products,
  onToast,
}: {
  activePanel: Panel;
  products: ProductItem[];
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [subTab, setSubTab] = useState<'apps' | 'tester' | 'resources'>('apps');
  const [apps, setApps] = useState<AppConfig[]>([]);
  const [resources, setResources] = useState<HostedResource[]>([]);
  const [loading, setLoading] = useState(true);

  // Create / Edit App form
  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [appName, setAppName] = useState('');
  const [packageName, setPackageName] = useState('');
  const [product, setProduct] = useState(products[0]?.name || '');
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [iconUrl, setIconUrl] = useState('');
  const [resourceBaseUrl, setResourceBaseUrl] = useState('');
  const [strictBinding, setStrictBinding] = useState(false);
  const [savingApp, setSavingApp] = useState(false);

  // Selected app for Sketchware generator
  const [selectedAppId, setSelectedAppId] = useState<string>('');
  const [integration, setIntegration] = useState<SketchwareIntegration | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Live API Tester
  const [testAppId, setTestAppId] = useState<string>('');
  const [testKey, setTestKey] = useState('');
  const [testHwid, setTestHwid] = useState('11111111-2222-4333-8444-555555555555');
  const [testingApi, setTestingApi] = useState(false);
  const [testOutput, setTestOutput] = useState<string>('');

  // Hosted Resources form
  const [resTitle, setResTitle] = useState('');
  const [resSlug, setResSlug] = useState('');
  const [resType, setResType] = useState<'HTML' | 'CSS' | 'JS' | 'JSON' | 'image'>('HTML');
  const [resContent, setResContent] = useState(
    '<!doctype html>\n<html>\n<head>\n  <meta name="viewport" content="width=device-width,initial-scale=1"/>\n  <style>body{background:#03060c;color:#f0f6fc;font-family:sans-serif;padding:20px;}</style>\n</head>\n<body>\n  <h2>Jerry ModX App Notice</h2>\n  <p>Welcome to the latest release.</p>\n</body>\n</html>'
  );
  const [resAllowJs, setResAllowJs] = useState(false);
  const [savingRes, setSavingRes] = useState(false);
  const [editingRes, setEditingRes] = useState<HostedResource | null>(null);
  const [previewRes, setPreviewRes] = useState<HostedResource | null>(null);

  // Confirm Delete
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'app' | 'resource';
    id: string;
    label: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [appsRes, resRes] = await Promise.all([
        apiFetch<{ apps: AppConfig[] }>('/api/apps'),
        apiFetch<{ resources: HostedResource[] }>('/api/resources'),
      ]);
      setApps(appsRes.apps);
      setResources(resRes.resources);
      if (appsRes.apps.length > 0) {
        setSelectedAppId((prev) =>
          prev && appsRes.apps.some((a) => a.id === prev) ? prev : appsRes.apps[0].id
        );
        setTestAppId((prev) =>
          prev && appsRes.apps.some((a) => a.id === prev) ? prev : appsRes.apps[0].id
        );
      } else {
        setSelectedAppId('');
        setIntegration(null);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load integration data');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadData();
  }, [activePanel.id, loadData]);

  useEffect(() => {
    if (!product && products.length > 0) {
      setProduct(products[0].name);
    }
  }, [products, product]);

  useEffect(() => {
    if (!selectedAppId) {
      setIntegration(null);
      return;
    }
    apiFetch<{ integration: SketchwareIntegration }>(`/api/apps/${selectedAppId}/integration`)
      .then((d) => setIntegration(d.integration))
      .catch(() => setIntegration(null));
  }, [selectedAppId, resources.length]);

  function copyText(id: string, value: string) {
    navigator.clipboard.writeText(value).catch(() => {});
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 1600);
  }

  function resetAppForm() {
    setEditingAppId(null);
    setAppName('');
    setPackageName('');
    setProduct(products[0]?.name || '');
    setAppVersion('1.0.0');
    setIconUrl('');
    setResourceBaseUrl('');
    setStrictBinding(false);
  }

  async function handleSaveApp(e: React.FormEvent) {
    e.preventDefault();
    setSavingApp(true);
    try {
      const body = {
        app_name: appName,
        package_name: packageName,
        product,
        app_version: appVersion,
        icon_url: iconUrl || null,
        resource_base_url: resourceBaseUrl || null,
        strict_app_binding: strictBinding,
      };
      if (editingAppId) {
        await apiFetch(`/api/apps/${editingAppId}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
        onToast('success', 'App configuration updated');
      } else {
        await apiFetch('/api/apps', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        onToast('success', 'App configuration created');
      }
      resetAppForm();
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save app');
    } finally {
      setSavingApp(false);
    }
  }

  async function toggleAppEnabled(app: AppConfig) {
    try {
      await apiFetch(`/api/apps/${app.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !app.enabled }),
      });
      onToast('info', `${app.app_name} ${app.enabled ? 'disabled' : 'enabled'}`);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to toggle app');
    }
  }

  async function handleRunLiveTest(e: React.FormEvent) {
    e.preventDefault();
    if (!testAppId) return;
    setTestingApi(true);
    setTestOutput('');
    try {
      const data = await apiFetch<{ liveResponse: unknown }>(`/api/apps/${testAppId}/test`, {
        method: 'POST',
        body: JSON.stringify({ user_key: testKey, hwid: testHwid }),
      });
      setTestOutput(JSON.stringify(data.liveResponse, null, 2));
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Test request failed');
    } finally {
      setTestingApi(false);
    }
  }

  async function handleSaveResource(e: React.FormEvent) {
    e.preventDefault();
    setSavingRes(true);
    try {
      if (editingRes) {
        await apiFetch(`/api/resources/${editingRes.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: resTitle,
            allow_js: resAllowJs,
            content: resContent,
          }),
        });
        onToast('success', 'Published new resource version');
        setEditingRes(null);
      } else {
        await apiFetch('/api/resources', {
          method: 'POST',
          body: JSON.stringify({
            title: resTitle,
            slug: resSlug || resTitle,
            resource_type: resType,
            content: resContent,
            allow_js: resAllowJs,
          }),
        });
        onToast('success', 'Hosted resource created');
      }
      setResTitle('');
      setResSlug('');
      setResAllowJs(false);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save resource');
    } finally {
      setSavingRes(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400000) {
      onToast('error', 'Uploaded file must be under 400KB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setResContent(reader.result);
      }
    };
    if (resType === 'image') {
      reader.readAsDataURL(file);
    } else {
      reader.readAsText(file);
    }
  }

  async function handleRollback(resourceId: string, version: number) {
    try {
      await apiFetch(`/api/resources/${resourceId}/rollback`, {
        method: 'POST',
        body: JSON.stringify({ version }),
      });
      onToast('success', `Rolled back resource to v${version}`);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Rollback failed');
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.kind === 'app') {
        await apiFetch(`/api/apps/${deleteTarget.id}`, { method: 'DELETE' });
        onToast('success', 'App deleted');
      } else {
        await apiFetch(`/api/resources/${deleteTarget.id}`, { method: 'DELETE' });
        onToast('success', 'Resource deleted');
      }
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed');
    }
  }

  const CopyBtn = ({ id, text }: { id: string; text: string }) => (
    <button
      type="button"
      onClick={() => copyText(id, text)}
      className="px-2.5 py-1 rounded-lg border border-white/10 hover:border-[#00f3ff]/50 text-xs font-mono-tech text-[#a8b8d0] hover:text-[#00f3ff] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
    >
      {copiedKey === id ? <Check className="w-3.5 h-3.5 text-[#00ff88]" /> : <Copy className="w-3.5 h-3.5" />}
      {copiedKey === id ? 'Copied' : 'Copy'}
    </button>
  );

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
        {[
          { id: 'apps', label: 'Apps & Sketchware Generator', icon: Smartphone },
          { id: 'tester', label: 'Live API Tester', icon: FlaskConical },
          { id: 'resources', label: 'Hosted Resources', icon: FileCode2 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#00f3ff]/15 text-[#00f3ff] border border-[#00f3ff]/40'
                  : 'text-[#a8b8d0] hover:text-white border border-transparent hover:border-white/10'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {subTab === 'apps' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Left: Create/Edit App + App List */}
          <div className="xl:col-span-5 space-y-6">
            <form onSubmit={handleSaveApp} className="panel-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-exo text-base font-semibold text-[#f0f6fc]">
                  {editingAppId ? 'Edit App Configuration' : 'Create Android App'}
                </h3>
                {editingAppId && (
                  <button
                    type="button"
                    onClick={resetAppForm}
                    className="text-xs text-[#a8b8d0] hover:text-white"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">App Name</label>
                  <input
                    required
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    placeholder="Jerry ModX Client"
                    className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                    Package Name
                  </label>
                  <input
                    required
                    value={packageName}
                    onChange={(e) => setPackageName(e.target.value)}
                    placeholder="com.jerry.modx"
                    className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                    Linked Product
                  </label>
                  <select
                    required
                    value={product}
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
                    App Version
                  </label>
                  <input
                    value={appVersion}
                    onChange={(e) => setAppVersion(e.target.value)}
                    placeholder="1.0.0"
                    className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                    Icon URL (Optional)
                  </label>
                  <input
                    value={iconUrl}
                    onChange={(e) => setIconUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                    Resource Base URL (Optional)
                  </label>
                  <input
                    value={resourceBaseUrl}
                    onChange={(e) => setResourceBaseUrl(e.target.value)}
                    placeholder="https://your-domain.vercel.app"
                    className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[#a8b8d0] cursor-pointer">
                <input
                  type="checkbox"
                  checked={strictBinding}
                  onChange={(e) => setStrictBinding(e.target.checked)}
                  className="rounded border-white/20 bg-black/60 accent-[#00f3ff]"
                />
                Enforce strict product & app binding on verification
              </label>

              <button
                type="submit"
                disabled={savingApp || products.length === 0}
                className="w-full btn-primary-glow py-2.5 rounded-lg text-sm font-exo font-semibold inline-flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                {savingApp
                  ? 'Saving...'
                  : editingAppId
                    ? 'Save App Changes'
                    : 'Create App Config'}
              </button>
            </form>

            {/* App List */}
            <div className="panel-card p-5 space-y-3">
              <h3 className="font-exo text-base font-semibold text-[#f0f6fc]">
                Configured Apps ({apps.length})
              </h3>
              {loading ? (
                <div className="h-24 rounded-lg bg-white/5 animate-pulse" />
              ) : apps.length === 0 ? (
                <p className="text-sm text-[#a8b8d0] py-4">
                  No apps configured in {activePanel.name} yet. Create one above to generate
                  Sketchware snippets.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {apps.map((a) => {
                    const selected = selectedAppId === a.id;
                    return (
                      <div
                        key={a.id}
                        className={`p-3.5 rounded-xl border transition-colors ${
                          selected
                            ? 'bg-[#00f3ff]/10 border-[#00f3ff]/45'
                            : 'bg-black/40 border-white/10 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedAppId(a.id)}
                            className="text-left flex-1 min-w-0"
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-exo font-semibold text-sm text-[#f0f6fc] truncate">
                                {a.app_name}
                              </span>
                              <span
                                className={`text-[11px] font-mono-tech ${
                                  a.enabled ? 'text-[#00ff88]' : 'text-[#ff3366]'
                                }`}
                              >
                                {a.enabled ? 'ENABLED' : 'DISABLED'}
                              </span>
                            </div>
                            <p className="text-xs font-mono-tech text-[#a8b8d0] truncate mt-0.5">
                              {a.package_name} · {a.product} · v{a.app_version}
                            </p>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAppId(a.id);
                                setAppName(a.app_name);
                                setPackageName(a.package_name);
                                setProduct(a.product);
                                setAppVersion(a.app_version);
                                setIconUrl(a.icon_url || '');
                                setResourceBaseUrl(a.resource_base_url || '');
                                setStrictBinding(a.strict_app_binding);
                              }}
                              className="p-1.5 rounded-lg text-[#a8b8d0] hover:text-[#00f3ff]"
                              title="Edit app"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleAppEnabled(a)}
                              className="p-1.5 rounded-lg text-[#a8b8d0] hover:text-[#ffcc00]"
                              title={a.enabled ? 'Disable app' : 'Enable app'}
                            >
                              <Power className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({ kind: 'app', id: a.id, label: a.app_name })
                              }
                              className="p-1.5 rounded-lg text-[#a8b8d0] hover:text-[#ff3366]"
                              title="Delete app"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: Sketchware Integration Generator */}
          <div className="xl:col-span-7 space-y-5">
            {!integration || !selectedAppId ? (
              <div className="panel-card p-8 text-center text-sm text-[#a8b8d0]">
                Select or create an app configuration to generate Sketchware / Sketchware Pro
                integration code and download the ZIP bundle.
              </div>
            ) : (
              <div className="panel-card p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                  <div>
                    <h3 className="font-exo text-lg font-semibold text-[#f0f6fc] flex items-center gap-2">
                      <Code2 className="w-5 h-5 text-[#00f3ff]" />
                      Sketchware Integration Generator
                    </h3>
                    <p className="text-xs text-[#a8b8d0] mt-0.5">
                      Contains zero server secrets. Uses persistent app-private installation UUID.
                    </p>
                  </div>
                  <a
                    href={`/api/apps/${selectedAppId}/zip`}
                    className="btn-primary-glow px-4 py-2 rounded-lg text-xs font-exo font-semibold inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    Download Integration ZIP
                  </a>
                </div>

                {/* 1. Endpoint */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono-tech uppercase text-[#00f3ff]">
                      1. API Endpoint ({integration.requestMethod})
                    </span>
                    <CopyBtn id="endpoint" text={integration.endpointUrl} />
                  </div>
                  <pre className="p-3 rounded-xl bg-black/70 border border-white/10 font-mono-tech text-xs text-[#f0f6fc] overflow-x-auto">
                    {integration.endpointUrl}
                  </pre>
                </div>

                {/* 2. Request JSON */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono-tech uppercase text-[#00f3ff]">
                      2. Request JSON Format
                    </span>
                    <CopyBtn id="payload" text={integration.requestPayloadExample} />
                  </div>
                  <pre className="p-3 rounded-xl bg-black/70 border border-white/10 font-mono-tech text-xs text-[#f0f6fc] overflow-x-auto">
                    {integration.requestPayloadExample}
                  </pre>
                </div>

                {/* 3. RequestNetwork Setup */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono-tech uppercase text-[#00f3ff]">
                      3. Sketchware RequestNetwork Component Setup
                    </span>
                    <CopyBtn id="rn-guide" text={integration.requestNetworkGuide.join('\n')} />
                  </div>
                  <div className="p-3.5 rounded-xl bg-black/50 border border-white/10 text-xs text-[#a8b8d0] space-y-1.5 leading-relaxed">
                    {integration.requestNetworkGuide.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </div>
                </div>

                {/* 4. Java Custom Code */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono-tech uppercase text-[#00f3ff]">
                      4. Sketchware Pro Java Custom-Code Snippet
                    </span>
                    <CopyBtn id="java" text={integration.javaSnippet} />
                  </div>
                  <pre className="p-3.5 rounded-xl bg-black/75 border border-white/10 font-mono-tech text-xs text-[#f0f6fc] overflow-x-auto max-h-80">
                    {integration.javaSnippet}
                  </pre>
                </div>

                {/* 5. Block-by-block guide */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono-tech uppercase text-[#00f3ff]">
                      5. Block-by-Block Sketchware Guide
                    </span>
                    <CopyBtn
                      id="blocks"
                      text={integration.blockByBlockGuide
                        .map((b) => `${b.step} [${b.componentOrEvent}]: ${b.detail}`)
                        .join('\n')}
                    />
                  </div>
                  <div className="space-y-2">
                    {integration.blockByBlockGuide.map((b) => (
                      <div
                        key={b.step}
                        className="p-3 rounded-xl bg-black/50 border border-white/10 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#f0f6fc]">{b.step}</span>
                          <span className="font-mono-tech text-[#00f3ff]">{b.componentOrEvent}</span>
                        </div>
                        <p className="text-[#a8b8d0]">{b.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 6. Secure Install ID + Sample Demo Response */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono-tech uppercase text-[#00f3ff]">
                        Secure Installation ID
                      </span>
                      <CopyBtn id="install-id" text={integration.installIdGuide} />
                    </div>
                    <pre className="p-3 rounded-xl bg-black/60 border border-white/10 font-mono-tech text-[11px] text-[#a8b8d0] whitespace-pre-wrap">
                      {integration.installIdGuide}
                    </pre>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono-tech uppercase text-[#ffcc00]">
                        Sample Demo Response (Docs Only)
                      </span>
                      <CopyBtn id="sample-resp" text={integration.sampleDemoResponse} />
                    </div>
                    <pre className="p-3 rounded-xl bg-black/60 border border-white/10 font-mono-tech text-[11px] text-[#a8b8d0] overflow-x-auto">
                      {integration.sampleDemoResponse}
                    </pre>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'tester' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleRunLiveTest} className="lg:col-span-5 panel-card p-6 space-y-4">
            <h3 className="font-exo text-lg font-semibold text-[#f0f6fc]">
              Live License API Tester (Staff Only)
            </h3>
            <p className="text-xs text-[#a8b8d0]">
              Executes the real license verification engine against {activePanel.name} with
              configured app binding rules.
            </p>

            <div>
              <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                Target App Configuration
              </label>
              <select
                value={testAppId}
                onChange={(e) => setTestAppId(e.target.value)}
                className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
              >
                {apps.map((a) => (
                  <option key={a.id} value={a.id} className="bg-[#070b14]">
                    {a.app_name} ({a.product})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                Test License Key
              </label>
              <input
                required
                value={testKey}
                onChange={(e) => setTestKey(e.target.value.toUpperCase())}
                placeholder="JMX-XXXX-XXXX-XXXX"
                className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
              />
            </div>

            <div>
              <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                Test Installation UUID / Serial
              </label>
              <input
                required
                value={testHwid}
                onChange={(e) => setTestHwid(e.target.value)}
                className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
              />
            </div>

            <button
              type="submit"
              disabled={testingApi || apps.length === 0}
              className="w-full btn-primary-glow py-2.5 rounded-lg text-sm font-exo font-semibold"
            >
              {testingApi ? 'Testing Live Endpoint...' : 'Send Live Verification Request'}
            </button>
          </form>

          <div className="lg:col-span-7 panel-card p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-exo text-base font-semibold text-[#f0f6fc]">
                Live JSON Response
              </h3>
              {testOutput && <CopyBtn id="live-test-out" text={testOutput} />}
            </div>
            <pre className="p-4 rounded-xl bg-black/75 border border-white/10 font-mono-tech text-xs text-[#00ff88] min-h-[260px] overflow-x-auto">
              {testOutput || '// Run a live test to inspect the exact JSON response returned to Android clients.'}
            </pre>
          </div>
        </div>
      )}

      {subTab === 'resources' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Resource Form */}
          <form onSubmit={handleSaveResource} className="xl:col-span-5 panel-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-exo text-base font-semibold text-[#f0f6fc]">
                {editingRes ? `Publish New Version: ${editingRes.title}` : 'Create Hosted Resource'}
              </h3>
              {editingRes && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingRes(null);
                    setResTitle('');
                    setResSlug('');
                    setResAllowJs(false);
                  }}
                  className="text-xs text-[#a8b8d0] hover:text-white"
                >
                  Cancel
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">Title</label>
                <input
                  required
                  value={resTitle}
                  onChange={(e) => setResTitle(e.target.value)}
                  placeholder="Changelog Screen"
                  className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
                />
              </div>

              {!editingRes && (
                <div>
                  <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">Slug</label>
                  <input
                    value={resSlug}
                    onChange={(e) => setResSlug(e.target.value)}
                    placeholder="changelog-screen"
                    className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-tech focus:outline-none focus:border-[#00f3ff]"
                  />
                </div>
              )}

              {!editingRes && (
                <div>
                  <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">Type</label>
                  <select
                    value={resType}
                    onChange={(e) => setResType(e.target.value as typeof resType)}
                    className="w-full rounded-lg bg-black/60 border border-white/15 px-3 py-2 text-sm focus:outline-none focus:border-[#00f3ff]"
                  >
                    {['HTML', 'CSS', 'JS', 'JSON', 'image'].map((t) => (
                      <option key={t} value={t} className="bg-[#070b14]">
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">
                  Upload File (Optional)
                </label>
                <label className="flex items-center justify-center gap-2 rounded-lg bg-black/60 border border-white/15 hover:border-[#00f3ff]/50 px-3 py-2 text-xs text-[#a8b8d0] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Load File
                  <input type="file" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono-tech text-[#a8b8d0] mb-1">Content</label>
              <textarea
                required
                rows={7}
                value={resContent}
                onChange={(e) => setResContent(e.target.value)}
                className="w-full rounded-lg bg-black/70 border border-white/15 px-3 py-2 font-mono-tech text-xs text-[#f0f6fc] focus:outline-none focus:border-[#00f3ff]"
              />
            </div>

            <div className="p-3 rounded-xl bg-[#ffcc00]/10 border border-[#ffcc00]/30 space-y-1.5">
              <label className="flex items-center gap-2 text-xs font-medium text-[#ffcc00] cursor-pointer">
                <input
                  type="checkbox"
                  checked={resAllowJs}
                  onChange={(e) => setResAllowJs(e.target.checked)}
                  className="accent-[#ffcc00]"
                />
                <ShieldAlert className="w-4 h-4 shrink-0" />
                Explicitly allow JavaScript in WebView (disabled by default)
              </label>
              <p className="text-[11px] text-[#a8b8d0]">
                Only enable JavaScript for trusted HTML you author. Never expose Android
                JavaScriptInterface bridges or store server secrets in hosted HTML.
              </p>
            </div>

            <button
              type="submit"
              disabled={savingRes}
              className="w-full btn-primary-glow py-2.5 rounded-lg text-sm font-exo font-semibold"
            >
              {savingRes
                ? 'Saving...'
                : editingRes
                  ? `Publish Version v${editingRes.current_version + 1}`
                  : 'Create Hosted Resource'}
            </button>
          </form>

          {/* Resource List + WebView Guide */}
          <div className="xl:col-span-7 space-y-5">
            <div className="panel-card p-5 space-y-4">
              <h3 className="font-exo text-base font-semibold text-[#f0f6fc]">
                Hosted Resources ({resources.length})
              </h3>
              {resources.length === 0 ? (
                <p className="text-sm text-[#a8b8d0]">
                  No hosted resources in {activePanel.name}. Create HTML screens, JSON manifests, or
                  assets on the left.
                </p>
              ) : (
                <div className="space-y-3">
                  {resources.map((r) => (
                    <div
                      key={r.id}
                      className="p-4 rounded-xl bg-black/45 border border-white/10 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-exo font-semibold text-sm text-[#f0f6fc]">
                              {r.title}
                            </span>
                            <span className="text-[11px] font-mono-tech text-[#00f3ff]">
                              {r.resource_type} · v{r.current_version}
                            </span>
                            <span className="text-[11px] font-mono-tech text-[#a8b8d0]">
                              JS: {r.allow_js ? 'OPTED-IN' : 'OFF'}
                            </span>
                          </div>
                          <p className="text-xs font-mono-tech text-[#a8b8d0] break-all mt-1">
                            {r.public_url}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <CopyBtn id={`res-url-${r.id}`} text={r.public_url} />
                          <button
                            type="button"
                            onClick={() => setPreviewRes(r)}
                            className="px-2.5 py-1 rounded-lg border border-white/10 hover:border-[#00f3ff]/50 text-xs text-[#a8b8d0] hover:text-white inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRes(r);
                              setResTitle(r.title);
                              setResContent(r.current_content);
                              setResAllowJs(r.allow_js);
                            }}
                            className="px-2.5 py-1 rounded-lg border border-white/10 hover:border-[#00f3ff]/50 text-xs text-[#a8b8d0] hover:text-white inline-flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            New Ver
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ kind: 'resource', id: r.id, label: r.title })
                            }
                            className="p-1.5 rounded-lg text-[#a8b8d0] hover:text-[#ff3366]"
                            title="Delete resource"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Versions & Rollback */}
                      {r.versions.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/5 text-xs">
                          <span className="text-[#a8b8d0] inline-flex items-center gap-1">
                            <History className="w-3.5 h-3.5" /> Versions:
                          </span>
                          {r.versions.map((v) => {
                            const isCurrent = v.version === r.current_version;
                            return (
                              <button
                                key={v.id}
                                type="button"
                                disabled={isCurrent}
                                onClick={() => handleRollback(r.id, v.version)}
                                className={`px-2 py-0.5 rounded font-mono-tech inline-flex items-center gap-1 ${
                                  isCurrent
                                    ? 'bg-[#00ff88]/15 text-[#00ff88] border border-[#00ff88]/30'
                                    : 'bg-white/5 text-[#a8b8d0] hover:text-white border border-white/10'
                                }`}
                                title={isCurrent ? 'Active version' : `Rollback to v${v.version}`}
                              >
                                v{v.version}
                                {!isCurrent && <RotateCcw className="w-3 h-3" />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {integration && (
              <div className="panel-card p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono-tech uppercase text-[#00f3ff]">
                    Safe Android WebView Loader Snippet
                  </span>
                  <CopyBtn id="webview-snippet" text={integration.webViewGuide} />
                </div>
                <pre className="p-3.5 rounded-xl bg-black/75 border border-white/10 font-mono-tech text-xs text-[#f0f6fc] overflow-x-auto">
                  {integration.webViewGuide}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sandboxed Resource Preview Modal */}
      {previewRes && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="panel-card max-w-3xl w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h4 className="font-exo font-semibold text-[#f0f6fc]">
                  Preview: {previewRes.title} (v{previewRes.current_version})
                </h4>
                <p className="text-xs font-mono-tech text-[#a8b8d0]">
                  Sandboxed iframe · JavaScript {previewRes.allow_js ? 'Opted-in' : 'Disabled'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewRes(null)}
                className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-[#a8b8d0] hover:text-white"
              >
                Close
              </button>
            </div>
            {previewRes.resource_type === 'image' ? (
              <div className="flex justify-center bg-black/60 rounded-xl p-4">
                <img
                  src={previewRes.public_url}
                  alt={previewRes.title}
                  referrerPolicy="no-referrer"
                  className="max-h-[60vh] rounded-lg"
                />
              </div>
            ) : (
              <iframe
                title={`Preview ${previewRes.title}`}
                sandbox={previewRes.allow_js ? 'allow-scripts' : ''}
                srcDoc={
                  previewRes.resource_type === 'HTML'
                    ? previewRes.current_content
                    : `<pre style="color:#f0f6fc;background:#03060c;padding:16px;font-family:monospace;white-space:pre-wrap;">${previewRes.current_content.replace(/</g, '&lt;')}</pre>`
                }
                className="w-full h-[55vh] rounded-xl bg-[#03060c] border border-white/10"
              />
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.kind === 'app' ? 'App Configuration' : 'Resource'}`}
        message={`Are you sure you want to permanently delete "${deleteTarget?.label}"? This action cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
