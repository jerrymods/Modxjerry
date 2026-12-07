export type StaffRole = 'owner' | 'admin';
export type AccountStatus = 'active' | 'blocked';
export type PanelStatus = 'active' | 'disabled';
export type KeyOwnerType = 'staff' | 'reseller' | 'system';
export type ResourceType = 'HTML' | 'CSS' | 'JS' | 'JSON' | 'image';

export interface PanelRecord {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  accent_color: string;
  status: PanelStatus;
  is_default: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface StaffRecord {
  id: string;
  username: string;
  display_name: string | null;
  password_hash: string;
  role: StaffRole;
  status: AccountStatus;
  allowed_products: string[];
  device_id: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface PanelMembershipRecord {
  id: string;
  panel_id: string;
  staff_id: string;
  created_by: string | null;
  created_at: string;
}

export interface ResellerRecord {
  id: string;
  panel_id: string;
  username: string;
  password_hash: string;
  email: string | null;
  credits: number;
  max_days: number;
  allowed_products: string[];
  device_id: string | null;
  status: AccountStatus;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface ProductRecord {
  id: string;
  panel_id: string;
  name: string;
  created_at: string;
}

export interface KeyRecord {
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
  owner_type: KeyOwnerType;
  owner_name: string;
  created_at: string;
  last_used_at: string | null;
}

export interface FreeSessionRecord {
  id: string;
  panel_id: string;
  product: string;
  status: 'pending' | 'verified' | 'completed';
  ip_hash: string;
  generated_key: string | null;
  created_at: string;
}

export interface CooldownRecord {
  ip_hash: string;
  last_claim_at: string;
}

export interface ActivityLogRecord {
  id: string;
  panel_id: string | null;
  actor: string;
  actor_role: string;
  action: string;
  detail: string;
  created_at: string;
}

export interface AppConfigRecord {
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

export interface ResourceRecord {
  id: string;
  panel_id: string;
  title: string;
  slug: string;
  resource_type: ResourceType;
  current_version: number;
  allow_js: boolean;
  enabled: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ResourceVersionRecord {
  id: string;
  resource_id: string;
  panel_id: string;
  version: number;
  content: string | null;
  storage_path: string | null;
  mime_type: string;
  created_by: string | null;
  created_at: string;
}

export interface CreditCostRule {
  days: number;
  cost: number;
}

export interface PanelSettingsRecord {
  panel_id: string;
  strict_app_binding: boolean;
  telegram_enabled: boolean;
  telegram_chat_id: string | null;
  telegram_notify_new_key: boolean;
  telegram_notify_reset: boolean;
  credit_cost_rules: {
    default: number;
    tiers: CreditCostRule[];
  };
  updated_at: string;
}

export interface AuthTokenPayload {
  sub: string;
  username: string;
  role: 'owner' | 'admin' | 'reseller';
  panel_id?: string;
}
