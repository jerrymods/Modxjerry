let currentPanelId: string | null = null;

export function setActivePanelHeader(panelId: string | null): void {
  currentPanelId = panelId;
}

export function getActivePanelHeader(): string | null {
  return currentPanelId;
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit & { panelId?: string | null } = {}
): Promise<T> {
  const { panelId, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);
  headers.set('X-Requested-With', 'JerryModX');
  if (rest.body && !(rest.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const effectivePanel = panelId !== undefined ? panelId : currentPanelId;
  if (effectivePanel) {
    headers.set('X-Panel-Id', effectivePanel);
  }

  const res = await fetch(url, {
    credentials: 'include',
    ...rest,
    headers,
  });

  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || 'Unexpected response format' };
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }

  return data as T;
}

export function getOrCreatePortalDeviceId(): string {
  const storageKey = 'jm_reseller_device_id';
  try {
    const existing = localStorage.getItem(storageKey);
    if (existing && existing.length >= 12) return existing;
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const id = `JMX-DEV-${hex}`;
    localStorage.setItem(storageKey, id);
    return id;
  } catch {
    return `JMX-DEV-${Date.now().toString(36)}`;
  }
}

export function formatKeyStatus(key: {
  paused: boolean;
  expires_at: string | null;
  hwids: string[];
}): 'active' | 'paused' | 'expired' | 'unused' {
  if (key.paused) return 'paused';
  if (key.expires_at && new Date(key.expires_at).getTime() <= Date.now()) return 'expired';
  if (!key.expires_at && key.hwids.length === 0) return 'unused';
  return 'active';
}

export function formatCountdown(expiresAt: string | null, days: number): string {
  if (days === 0) return 'Lifetime';
  if (!expiresAt) return `Unused (${days}d)`;
  const diff = new Date(expiresAt).getTime() - Date.now();
  if (diff <= 0) return 'Expired';
  const totalSec = Math.floor(diff / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
