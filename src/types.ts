export type UserRole = 'owner' | 'admin' | 'reseller';

export interface Panel {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  accent_color: string;
  status: 'active' | 'disabled';
  is_default: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthUser {
  id: string;
  username: string;
  display_name?: string;
  email?: string | null;
  role: UserRole;
  credits?: number;
  max_days?: number;
  allowed_products: string[];
}

export interface AuthMeResponse {
  user: AuthUser;
  activePanel: Panel;
  panels: Panel[];
  counts: {
    keys: number;
    resellers: number;
    admins: number;
  };
}

export interface LicenseKey {
  id: string;
  panel_id: string;
  key: string;
  product: string;
  days: number;
  expires_at: string | null;
  devices_allowed: number;
  hwids: string[];
  reset_count: number;
  last_reset_date: string | null;
  paused: boolean;
  note: string | null;
  owner_type: 'staff' | 'reseller' | 'system';
  owner_name: string;
  created_at: string;
  last_used_at: string | null;
}

export interface ProductItem {
  id: string;
  panel_id: string;
  name: string;
  created_at: string;
}

export interface ResellerItem {
  id: string;
  panel_id: string;
  username: string;
  email: string | null;
  credits: number;
  max_days: number;
  allowed_products: string[];
  device_id: string | null;
  status: 'active' | 'blocked';
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface AdminItem {
  id: string;
  username: string;
  display_name?: string | null;
  status: 'active' | 'blocked';
  allowed_products: string[];
  device_id: string | null;
  note: string | null;
  created_at: string;
  panel_ids: string[];
}

export interface ActivityLogItem {
  id: string;
  panel_id: string | null;
  actor: string;
  actor_role: string;
  action: string;
  detail: string;
  created_at: string;
}

export interface PanelSettings {
  panel_id: string;
  strict_app_binding: boolean;
  telegram_enabled: boolean;
  telegram_chat_id: string | null;
  telegram_notify_new_key: boolean;
  telegram_notify_reset: boolean;
  credit_cost_rules: {
    default: number;
    tiers: Array<{ days: number; cost: number }>;
  };
  updated_at: string;
}

export interface AppConfig {
  id: string;
  panel_id: string;
  app_name: string;
  package_name: string;
  product: string;
  app_version: string;
  icon_url: string | null;
  resource_base_url: string | null;
  strict_app_binding: boolean;
  enabled: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SketchwareIntegration {
  endpointUrl: string;
  requestMethod: 'POST';
  headers: Record<string, string>;
  requestPayloadExample: string;
  requestNetworkGuide: string[];
  javaSnippet: string;
  blockByBlockGuide: Array<{
    step: string;
    componentOrEvent: string;
    detail: string;
  }>;
  installIdGuide: string;
  sampleDemoResponse: string;
  webViewGuide: string;
}

export interface HostedResource {
  id: string;
  panel_id: string;
  title: string;
  slug: string;
  resource_type: 'HTML' | 'CSS' | 'JS' | 'JSON' | 'image';
  current_version: number;
  allow_js: boolean;
  enabled: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  public_url: string;
  current_content: string;
  versions: Array<{
    id: string;
    version: number;
    created_by: string | null;
    created_at: string;
    storage_path: string | null;
  }>;
}

export interface PublicStats {
  total_keys: number;
  total_resellers: number;
  active_users: number;
  chart_8d: Array<{ date: string; count: number }>;
  products: string[];
  cached_at: string;
}
