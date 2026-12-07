import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnvOwnerCredentials, getSupabaseConfig, isSupabaseConfigured } from './env.ts';
import { hashPassword } from './security.ts';
import type {
  ActivityLogRecord,
  AppConfigRecord,
  CooldownRecord,
  FreeSessionRecord,
  KeyRecord,
  PanelMembershipRecord,
  PanelRecord,
  PanelSettingsRecord,
  ProductRecord,
  ResellerRecord,
  ResourceRecord,
  ResourceVersionRecord,
  StaffRecord,
} from './types.ts';

interface LocalStore {
  panels: PanelRecord[];
  staff: StaffRecord[];
  panel_memberships: PanelMembershipRecord[];
  resellers: ResellerRecord[];
  products: ProductRecord[];
  keys: KeyRecord[];
  free_sessions: FreeSessionRecord[];
  cooldowns: CooldownRecord[];
  activity_logs: ActivityLogRecord[];
  app_configs: AppConfigRecord[];
  resources: ResourceRecord[];
  resource_versions: ResourceVersionRecord[];
  panel_settings: PanelSettingsRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'jerry-modx-db.json');

let supabaseClient: SupabaseClient | null = null;
let forceLocalFallback = false;

function useSupabase(): boolean {
  return !forceLocalFallback && isSupabaseConfigured();
}

function getSupabase(): SupabaseClient {
  if (!supabaseClient) {
    const cfg = getSupabaseConfig();
    if (!cfg) {
      throw new Error('Supabase configuration is missing or invalid');
    }
    supabaseClient = createClient(cfg.url, cfg.serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return supabaseClient;
}

function createEmptyStore(): LocalStore {
  return {
    panels: [],
    staff: [],
    panel_memberships: [],
    resellers: [],
    products: [],
    keys: [],
    free_sessions: [],
    cooldowns: [],
    activity_logs: [],
    app_configs: [],
    resources: [],
    resource_versions: [],
    panel_settings: [],
  };
}

let memoryStore: LocalStore | null = null;

function readLocalStore(): LocalStore {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LocalStore>;
      memoryStore = { ...createEmptyStore(), ...parsed };
      return memoryStore;
    }
  } catch {
    // Fall back to empty store if file is unreadable
  }
  memoryStore = createEmptyStore();
  return memoryStore;
}

function writeLocalStore(store: LocalStore): void {
  memoryStore = store;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmp, DATA_FILE);
  } catch {
    // Ignore disk write errors in read-only serverless environments
  }
}

let bootstrapPromise: Promise<void> | null = null;

async function runBootstrap(): Promise<void> {
  const defaultPanel = await db.ensureDefaultPanel();
  const envOwner = getEnvOwnerCredentials();
  if (envOwner) {
    const existing = await db.getStaffByUsername(envOwner.username);
    const pwHash = await hashPassword(envOwner.password);
    if (existing) {
      await db.updateStaff(existing.id, {
        password_hash: pwHash,
        role: 'owner',
        status: 'active',
      });
    } else {
      await db.createStaff({
        username: envOwner.username,
        display_name: envOwner.username,
        password_hash: pwHash,
        role: 'owner',
        status: 'active',
        allowed_products: [],
        device_id: null,
        note: 'Bootstrapped from environment',
        created_by: 'system',
      });
    }
  }
  const products = await db.listProducts(defaultPanel.id);
  if (products.length === 0) {
    await db.createProduct(defaultPanel.id, 'JERRYMODX_VIP');
  }
}

export async function ensureBootstrapped(): Promise<void> {
  if (bootstrapPromise) return bootstrapPromise;
  bootstrapPromise = (async () => {
    try {
      await runBootstrap();
    } catch (err) {
      if (useSupabase()) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`Supabase unavailable (${msg}); falling back to local store.`);
        forceLocalFallback = true;
        supabaseClient = null;
        await runBootstrap();
      } else {
        throw err;
      }
    }
  })();
  return bootstrapPromise;
}

export const db = {
  async ensureDefaultPanel(): Promise<PanelRecord> {
    if (useSupabase()) {
      const sb = getSupabase();
      const { data: existing } = await sb
        .from('panels')
        .select('*')
        .eq('is_default', true)
        .maybeSingle();
      if (existing) {
        await sb.from('panel_settings').upsert({ panel_id: existing.id }, { onConflict: 'panel_id' });
        return existing as PanelRecord;
      }
      const { data: created, error } = await sb
        .from('panels')
        .insert({
          name: 'Jerry ModX Primary',
          slug: 'default',
          accent_color: '#00f3ff',
          status: 'active',
          is_default: true,
          created_by: 'system',
        })
        .select()
        .single();
      if (error) throw error;
      await sb.from('panel_settings').upsert({ panel_id: created.id }, { onConflict: 'panel_id' });
      return created as PanelRecord;
    }

    const store = readLocalStore();
    let def = store.panels.find((p) => p.is_default);
    if (!def) {
      const now = new Date().toISOString();
      def = {
        id: crypto.randomUUID(),
        name: 'Jerry ModX Primary',
        slug: 'default',
        logo_url: null,
        accent_color: '#00f3ff',
        status: 'active',
        is_default: true,
        created_by: 'system',
        created_at: now,
        updated_at: now,
      };
      store.panels.push(def);
      store.panel_settings.push({
        panel_id: def.id,
        strict_app_binding: false,
        telegram_enabled: false,
        telegram_chat_id: null,
        telegram_notify_new_key: false,
        telegram_notify_reset: false,
        credit_cost_rules: { default: 1, tiers: [] },
        updated_at: now,
      });
      writeLocalStore(store);
    }
    return def;
  },

  async hasAnyOwner(): Promise<boolean> {
    if (useSupabase()) {
      const sb = getSupabase();
      const { count } = await sb
        .from('staff')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'owner');
      return (count ?? 0) > 0;
    }
    const store = readLocalStore();
    return store.staff.some((s) => s.role === 'owner');
  },

  // --- Panels ---
  async listPanels(): Promise<PanelRecord[]> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('panels')
        .select('*')
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data || []) as PanelRecord[];
    }
    const store = readLocalStore();
    return [...store.panels].sort((a, b) => Number(b.is_default) - Number(a.is_default));
  },

  async getPanelById(id: string): Promise<PanelRecord | null> {
    if (useSupabase()) {
      const { data } = await getSupabase().from('panels').select('*').eq('id', id).maybeSingle();
      return (data as PanelRecord) || null;
    }
    return readLocalStore().panels.find((p) => p.id === id) || null;
  },

  async getPanelBySlug(slug: string): Promise<PanelRecord | null> {
    if (useSupabase()) {
      const { data } = await getSupabase().from('panels').select('*').eq('slug', slug).maybeSingle();
      return (data as PanelRecord) || null;
    }
    return readLocalStore().panels.find((p) => p.slug === slug) || null;
  },

  async createPanel(input: {
    name: string;
    slug: string;
    logo_url: string | null;
    accent_color: string;
    status: 'active' | 'disabled';
    created_by: string;
  }): Promise<PanelRecord> {
    if (useSupabase()) {
      const sb = getSupabase();
      const { data, error } = await sb
        .from('panels')
        .insert({ ...input, is_default: false })
        .select()
        .single();
      if (error) throw error;
      await sb.from('panel_settings').insert({ panel_id: data.id });
      return data as PanelRecord;
    }
    const store = readLocalStore();
    if (store.panels.some((p) => p.slug === input.slug)) {
      throw new Error('Panel slug already exists');
    }
    const now = new Date().toISOString();
    const panel: PanelRecord = {
      id: crypto.randomUUID(),
      name: input.name,
      slug: input.slug,
      logo_url: input.logo_url,
      accent_color: input.accent_color,
      status: input.status,
      is_default: false,
      created_by: input.created_by,
      created_at: now,
      updated_at: now,
    };
    store.panels.push(panel);
    store.panel_settings.push({
      panel_id: panel.id,
      strict_app_binding: false,
      telegram_enabled: false,
      telegram_chat_id: null,
      telegram_notify_new_key: false,
      telegram_notify_reset: false,
      credit_cost_rules: { default: 1, tiers: [] },
      updated_at: now,
    });
    writeLocalStore(store);
    return panel;
  },

  async updatePanel(id: string, patch: Partial<PanelRecord>): Promise<PanelRecord | null> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('panels')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .maybeSingle();
      if (error) throw error;
      return (data as PanelRecord) || null;
    }
    const store = readLocalStore();
    const idx = store.panels.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    store.panels[idx] = { ...store.panels[idx], ...patch, updated_at: new Date().toISOString() };
    writeLocalStore(store);
    return store.panels[idx];
  },

  async deletePanel(id: string): Promise<boolean> {
    if (useSupabase()) {
      const { error } = await getSupabase().from('panels').delete().eq('id', id);
      if (error) throw error;
      return true;
    }
    const store = readLocalStore();
    store.panels = store.panels.filter((p) => p.id !== id);
    store.panel_memberships = store.panel_memberships.filter((m) => m.panel_id !== id);
    store.resellers = store.resellers.filter((r) => r.panel_id !== id);
    store.products = store.products.filter((p) => p.panel_id !== id);
    store.keys = store.keys.filter((k) => k.panel_id !== id);
    store.free_sessions = store.free_sessions.filter((f) => f.panel_id !== id);
    store.activity_logs = store.activity_logs.filter((l) => l.panel_id !== id);
    store.app_configs = store.app_configs.filter((a) => a.panel_id !== id);
    store.resources = store.resources.filter((r) => r.panel_id !== id);
    store.resource_versions = store.resource_versions.filter((rv) => rv.panel_id !== id);
    store.panel_settings = store.panel_settings.filter((ps) => ps.panel_id !== id);
    writeLocalStore(store);
    return true;
  },

  // --- Panel Memberships ---
  async listMembershipsForStaff(staffId: string): Promise<PanelMembershipRecord[]> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('panel_memberships')
        .select('*')
        .eq('staff_id', staffId);
      if (error) throw error;
      return (data || []) as PanelMembershipRecord[];
    }
    return readLocalStore().panel_memberships.filter((m) => m.staff_id === staffId);
  },

  async listAllMemberships(): Promise<PanelMembershipRecord[]> {
    if (useSupabase()) {
      const { data, error } = await getSupabase().from('panel_memberships').select('*');
      if (error) throw error;
      return (data || []) as PanelMembershipRecord[];
    }
    return readLocalStore().panel_memberships;
  },

  async setStaffPanels(staffId: string, panelIds: string[], actor: string): Promise<void> {
    if (useSupabase()) {
      const sb = getSupabase();
      await sb.from('panel_memberships').delete().eq('staff_id', staffId);
      if (panelIds.length > 0) {
        const rows = panelIds.map((panel_id) => ({
          panel_id,
          staff_id: staffId,
          created_by: actor,
        }));
        const { error } = await sb.from('panel_memberships').insert(rows);
        if (error) throw error;
      }
      return;
    }
    const store = readLocalStore();
    store.panel_memberships = store.panel_memberships.filter((m) => m.staff_id !== staffId);
    const now = new Date().toISOString();
    for (const panel_id of panelIds) {
      store.panel_memberships.push({
        id: crypto.randomUUID(),
        panel_id,
        staff_id: staffId,
        created_by: actor,
        created_at: now,
      });
    }
    writeLocalStore(store);
  },

  // --- Staff ---
  async getStaffById(id: string): Promise<StaffRecord | null> {
    if (useSupabase()) {
      const { data } = await getSupabase().from('staff').select('*').eq('id', id).maybeSingle();
      return (data as StaffRecord) || null;
    }
    return readLocalStore().staff.find((s) => s.id === id) || null;
  },

  async getStaffByUsername(username: string): Promise<StaffRecord | null> {
    const u = username.trim().toLowerCase();
    if (useSupabase()) {
      const { data } = await getSupabase().from('staff').select('*').eq('username', u).maybeSingle();
      return (data as StaffRecord) || null;
    }
    return readLocalStore().staff.find((s) => s.username.toLowerCase() === u) || null;
  },

  async listStaff(): Promise<StaffRecord[]> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('staff')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as StaffRecord[];
    }
    return [...readLocalStore().staff].sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async createStaff(input: Omit<StaffRecord, 'id' | 'created_at'>): Promise<StaffRecord> {
    const cleanUsername = input.username.trim().toLowerCase();
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('staff')
        .insert({ ...input, username: cleanUsername })
        .select()
        .single();
      if (error) throw error;
      return data as StaffRecord;
    }
    const store = readLocalStore();
    if (store.staff.some((s) => s.username.toLowerCase() === cleanUsername)) {
      throw new Error('Username already exists');
    }
    const rec: StaffRecord = {
      ...input,
      username: cleanUsername,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    store.staff.push(rec);
    writeLocalStore(store);
    return rec;
  },

  async updateStaff(id: string, patch: Partial<StaffRecord>): Promise<StaffRecord | null> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('staff')
        .update(patch)
        .eq('id', id)
        .select()
        .maybeSingle();
      if (error) throw error;
      return (data as StaffRecord) || null;
    }
    const store = readLocalStore();
    const idx = store.staff.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    store.staff[idx] = { ...store.staff[idx], ...patch };
    writeLocalStore(store);
    return store.staff[idx];
  },

  async deleteStaff(id: string): Promise<boolean> {
    if (useSupabase()) {
      const { error } = await getSupabase().from('staff').delete().eq('id', id);
      if (error) throw error;
      return true;
    }
    const store = readLocalStore();
    store.staff = store.staff.filter((s) => s.id !== id);
    store.panel_memberships = store.panel_memberships.filter((m) => m.staff_id !== id);
    writeLocalStore(store);
    return true;
  },

  // --- Resellers ---
  async getResellerById(id: string): Promise<ResellerRecord | null> {
    if (useSupabase()) {
      const { data } = await getSupabase().from('resellers').select('*').eq('id', id).maybeSingle();
      return (data as ResellerRecord) || null;
    }
    return readLocalStore().resellers.find((r) => r.id === id) || null;
  },

  async getResellerByUsername(panelId: string, username: string): Promise<ResellerRecord | null> {
    const u = username.trim().toLowerCase();
    if (useSupabase()) {
      const { data } = await getSupabase()
        .from('resellers')
        .select('*')
        .eq('panel_id', panelId)
        .ilike('username', u)
        .maybeSingle();
      return (data as ResellerRecord) || null;
    }
    return (
      readLocalStore().resellers.find(
        (r) => r.panel_id === panelId && r.username.toLowerCase() === u
      ) || null
    );
  },

  async findResellersByUsername(username: string): Promise<ResellerRecord[]> {
    const u = username.trim().toLowerCase();
    if (useSupabase()) {
      const { data } = await getSupabase().from('resellers').select('*').ilike('username', u);
      return (data || []) as ResellerRecord[];
    }
    return readLocalStore().resellers.filter((r) => r.username.toLowerCase() === u);
  },

  async listResellers(panelId: string): Promise<ResellerRecord[]> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('resellers')
        .select('*')
        .eq('panel_id', panelId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as ResellerRecord[];
    }
    return readLocalStore()
      .resellers.filter((r) => r.panel_id === panelId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async createReseller(input: Omit<ResellerRecord, 'id' | 'created_at'>): Promise<ResellerRecord> {
    const cleanUsername = input.username.trim().toLowerCase();
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('resellers')
        .insert({ ...input, username: cleanUsername })
        .select()
        .single();
      if (error) throw error;
      return data as ResellerRecord;
    }
    const store = readLocalStore();
    if (
      store.resellers.some(
        (r) => r.panel_id === input.panel_id && r.username.toLowerCase() === cleanUsername
      )
    ) {
      throw new Error('Reseller username already exists in this panel');
    }
    const rec: ResellerRecord = {
      ...input,
      username: cleanUsername,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    store.resellers.push(rec);
    writeLocalStore(store);
    return rec;
  },

  async updateReseller(
    id: string,
    panelId: string,
    patch: Partial<ResellerRecord>
  ): Promise<ResellerRecord | null> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('resellers')
        .update(patch)
        .eq('id', id)
        .eq('panel_id', panelId)
        .select()
        .maybeSingle();
      if (error) throw error;
      return (data as ResellerRecord) || null;
    }
    const store = readLocalStore();
    const idx = store.resellers.findIndex((r) => r.id === id && r.panel_id === panelId);
    if (idx === -1) return null;
    store.resellers[idx] = { ...store.resellers[idx], ...patch };
    writeLocalStore(store);
    return store.resellers[idx];
  },

  async deleteReseller(id: string, panelId: string): Promise<boolean> {
    if (useSupabase()) {
      const { error } = await getSupabase()
        .from('resellers')
        .delete()
        .eq('id', id)
        .eq('panel_id', panelId);
      if (error) throw error;
      return true;
    }
    const store = readLocalStore();
    store.resellers = store.resellers.filter((r) => !(r.id === id && r.panel_id === panelId));
    writeLocalStore(store);
    return true;
  },

  // --- Products ---
  async listProducts(panelId: string): Promise<ProductRecord[]> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('products')
        .select('*')
        .eq('panel_id', panelId)
        .order('name', { ascending: true });
      if (error) throw error;
      return (data || []) as ProductRecord[];
    }
    return readLocalStore()
      .products.filter((p) => p.panel_id === panelId)
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async createProduct(panelId: string, name: string): Promise<ProductRecord> {
    const clean = name.trim().toUpperCase();
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('products')
        .insert({ panel_id: panelId, name: clean })
        .select()
        .single();
      if (error) throw error;
      return data as ProductRecord;
    }
    const store = readLocalStore();
    if (store.products.some((p) => p.panel_id === panelId && p.name === clean)) {
      throw new Error('Product already exists in this panel');
    }
    const rec: ProductRecord = {
      id: crypto.randomUUID(),
      panel_id: panelId,
      name: clean,
      created_at: new Date().toISOString(),
    };
    store.products.push(rec);
    writeLocalStore(store);
    return rec;
  },

  async deleteProduct(panelId: string, id: string): Promise<boolean> {
    if (useSupabase()) {
      const { error } = await getSupabase()
        .from('products')
        .delete()
        .eq('id', id)
        .eq('panel_id', panelId);
      if (error) throw error;
      return true;
    }
    const store = readLocalStore();
    store.products = store.products.filter((p) => !(p.id === id && p.panel_id === panelId));
    writeLocalStore(store);
    return true;
  },

  // --- Keys ---
  async listKeys(panelId: string): Promise<KeyRecord[]> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('keys')
        .select('*')
        .eq('panel_id', panelId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return ((data || []) as KeyRecord[]).map((k) => ({
        ...k,
        days: Number(k.days),
        hwids: Array.isArray(k.hwids) ? k.hwids : [],
      }));
    }
    return readLocalStore()
      .keys.filter((k) => k.panel_id === panelId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async getKeyById(id: string, panelId: string): Promise<KeyRecord | null> {
    if (useSupabase()) {
      const { data } = await getSupabase()
        .from('keys')
        .select('*')
        .eq('id', id)
        .eq('panel_id', panelId)
        .maybeSingle();
      if (!data) return null;
      return {
        ...(data as KeyRecord),
        days: Number(data.days),
        hwids: Array.isArray(data.hwids) ? data.hwids : [],
      };
    }
    return readLocalStore().keys.find((k) => k.id === id && k.panel_id === panelId) || null;
  },

  async findKeyByValueInPanel(keyValue: string, panelId: string): Promise<KeyRecord | null> {
    const clean = keyValue.trim().toUpperCase();
    if (useSupabase()) {
      const { data } = await getSupabase()
        .from('keys')
        .select('*')
        .eq('key', clean)
        .eq('panel_id', panelId)
        .maybeSingle();
      if (!data) return null;
      return {
        ...(data as KeyRecord),
        days: Number(data.days),
        hwids: Array.isArray(data.hwids) ? data.hwids : [],
      };
    }
    return readLocalStore().keys.find((k) => k.key === clean && k.panel_id === panelId) || null;
  },

  async findKeyByValueForPublic(keyValue: string): Promise<KeyRecord | null> {
    const clean = keyValue.trim().toUpperCase();
    if (useSupabase()) {
      const { data } = await getSupabase().from('keys').select('*').eq('key', clean).maybeSingle();
      if (!data) return null;
      return {
        ...(data as KeyRecord),
        days: Number(data.days),
        hwids: Array.isArray(data.hwids) ? data.hwids : [],
      };
    }
    return readLocalStore().keys.find((k) => k.key === clean) || null;
  },

  async createKeys(records: Omit<KeyRecord, 'id' | 'created_at'>[]): Promise<KeyRecord[]> {
    if (useSupabase()) {
      const { data, error } = await getSupabase().from('keys').insert(records).select();
      if (error) throw error;
      return ((data || []) as KeyRecord[]).map((k) => ({
        ...k,
        days: Number(k.days),
        hwids: Array.isArray(k.hwids) ? k.hwids : [],
      }));
    }
    const store = readLocalStore();
    const now = new Date().toISOString();
    const created: KeyRecord[] = records.map((r) => ({
      ...r,
      id: crypto.randomUUID(),
      created_at: now,
    }));
    store.keys.push(...created);
    writeLocalStore(store);
    return created;
  },

  async updateKey(id: string, panelId: string, patch: Partial<KeyRecord>): Promise<KeyRecord | null> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('keys')
        .update(patch)
        .eq('id', id)
        .eq('panel_id', panelId)
        .select()
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        ...(data as KeyRecord),
        days: Number(data.days),
        hwids: Array.isArray(data.hwids) ? data.hwids : [],
      };
    }
    const store = readLocalStore();
    const idx = store.keys.findIndex((k) => k.id === id && k.panel_id === panelId);
    if (idx === -1) return null;
    store.keys[idx] = { ...store.keys[idx], ...patch };
    writeLocalStore(store);
    return store.keys[idx];
  },

  async deleteKeys(ids: string[], panelId: string): Promise<number> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('keys')
        .delete()
        .in('id', ids)
        .eq('panel_id', panelId)
        .select('id');
      if (error) throw error;
      return data?.length ?? 0;
    }
    const store = readLocalStore();
    const before = store.keys.length;
    const idSet = new Set(ids);
    store.keys = store.keys.filter((k) => !(k.panel_id === panelId && idSet.has(k.id)));
    writeLocalStore(store);
    return before - store.keys.length;
  },

  // --- Free Sessions & Cooldowns ---
  async createFreeSession(input: {
    panel_id: string;
    product: string;
    status: 'pending' | 'verified' | 'completed';
    ip_hash: string;
  }): Promise<FreeSessionRecord> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('free_sessions')
        .insert(input)
        .select()
        .single();
      if (error) throw error;
      return data as FreeSessionRecord;
    }
    const store = readLocalStore();
    const rec: FreeSessionRecord = {
      id: crypto.randomUUID(),
      panel_id: input.panel_id,
      product: input.product,
      status: input.status,
      ip_hash: input.ip_hash,
      generated_key: null,
      created_at: new Date().toISOString(),
    };
    store.free_sessions.push(rec);
    writeLocalStore(store);
    return rec;
  },

  async getFreeSession(id: string): Promise<FreeSessionRecord | null> {
    if (useSupabase()) {
      const { data } = await getSupabase().from('free_sessions').select('*').eq('id', id).maybeSingle();
      return (data as FreeSessionRecord) || null;
    }
    return readLocalStore().free_sessions.find((s) => s.id === id) || null;
  },

  async updateFreeSession(id: string, patch: Partial<FreeSessionRecord>): Promise<FreeSessionRecord | null> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('free_sessions')
        .update(patch)
        .eq('id', id)
        .select()
        .maybeSingle();
      if (error) throw error;
      return (data as FreeSessionRecord) || null;
    }
    const store = readLocalStore();
    const idx = store.free_sessions.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    store.free_sessions[idx] = { ...store.free_sessions[idx], ...patch };
    writeLocalStore(store);
    return store.free_sessions[idx];
  },

  async getCooldown(ipHash: string): Promise<CooldownRecord | null> {
    if (useSupabase()) {
      const { data } = await getSupabase()
        .from('cooldowns')
        .select('*')
        .eq('ip_hash', ipHash)
        .maybeSingle();
      return (data as CooldownRecord) || null;
    }
    return readLocalStore().cooldowns.find((c) => c.ip_hash === ipHash) || null;
  },

  async upsertCooldown(ipHash: string, lastClaimAt: string): Promise<void> {
    if (useSupabase()) {
      const { error } = await getSupabase()
        .from('cooldowns')
        .upsert({ ip_hash: ipHash, last_claim_at: lastClaimAt }, { onConflict: 'ip_hash' });
      if (error) throw error;
      return;
    }
    const store = readLocalStore();
    const idx = store.cooldowns.findIndex((c) => c.ip_hash === ipHash);
    if (idx === -1) {
      store.cooldowns.push({ ip_hash: ipHash, last_claim_at: lastClaimAt });
    } else {
      store.cooldowns[idx].last_claim_at = lastClaimAt;
    }
    writeLocalStore(store);
  },

  // --- Activity Logs ---
  async listActivityLogs(panelId: string, limit = 200): Promise<ActivityLogRecord[]> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('activity_logs')
        .select('*')
        .eq('panel_id', panelId)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (data || []) as ActivityLogRecord[];
    }
    return readLocalStore()
      .activity_logs.filter((l) => l.panel_id === panelId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  },

  async addActivityLog(entry: {
    panel_id: string | null;
    actor: string;
    actor_role: string;
    action: string;
    detail: string;
  }): Promise<void> {
    if (useSupabase()) {
      await getSupabase().from('activity_logs').insert(entry);
      return;
    }
    const store = readLocalStore();
    store.activity_logs.push({
      id: crypto.randomUUID(),
      ...entry,
      created_at: new Date().toISOString(),
    });
    if (store.activity_logs.length > 2000) {
      store.activity_logs = store.activity_logs.slice(-2000);
    }
    writeLocalStore(store);
  },

  // --- App Configs ---
  async listAppConfigs(panelId: string): Promise<AppConfigRecord[]> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('app_configs')
        .select('*')
        .eq('panel_id', panelId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as AppConfigRecord[];
    }
    return readLocalStore()
      .app_configs.filter((a) => a.panel_id === panelId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async getAppConfigById(id: string): Promise<AppConfigRecord | null> {
    if (useSupabase()) {
      const { data } = await getSupabase().from('app_configs').select('*').eq('id', id).maybeSingle();
      return (data as AppConfigRecord) || null;
    }
    return readLocalStore().app_configs.find((a) => a.id === id) || null;
  },

  async createAppConfig(
    input: Omit<AppConfigRecord, 'id' | 'created_at' | 'updated_at'>
  ): Promise<AppConfigRecord> {
    if (useSupabase()) {
      const { data, error } = await getSupabase().from('app_configs').insert(input).select().single();
      if (error) throw error;
      return data as AppConfigRecord;
    }
    const store = readLocalStore();
    const now = new Date().toISOString();
    const rec: AppConfigRecord = {
      ...input,
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
    };
    store.app_configs.push(rec);
    writeLocalStore(store);
    return rec;
  },

  async updateAppConfig(
    id: string,
    panelId: string,
    patch: Partial<AppConfigRecord>
  ): Promise<AppConfigRecord | null> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('app_configs')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('panel_id', panelId)
        .select()
        .maybeSingle();
      if (error) throw error;
      return (data as AppConfigRecord) || null;
    }
    const store = readLocalStore();
    const idx = store.app_configs.findIndex((a) => a.id === id && a.panel_id === panelId);
    if (idx === -1) return null;
    store.app_configs[idx] = {
      ...store.app_configs[idx],
      ...patch,
      updated_at: new Date().toISOString(),
    };
    writeLocalStore(store);
    return store.app_configs[idx];
  },

  async deleteAppConfig(id: string, panelId: string): Promise<boolean> {
    if (useSupabase()) {
      const { error } = await getSupabase()
        .from('app_configs')
        .delete()
        .eq('id', id)
        .eq('panel_id', panelId);
      if (error) throw error;
      return true;
    }
    const store = readLocalStore();
    store.app_configs = store.app_configs.filter((a) => !(a.id === id && a.panel_id === panelId));
    writeLocalStore(store);
    return true;
  },

  // --- Hosted Resources & Versions ---
  async listResources(panelId: string): Promise<ResourceRecord[]> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('resources')
        .select('*')
        .eq('panel_id', panelId)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return (data || []) as ResourceRecord[];
    }
    return readLocalStore()
      .resources.filter((r) => r.panel_id === panelId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  },

  async getResourceById(id: string, panelId: string): Promise<ResourceRecord | null> {
    if (useSupabase()) {
      const { data } = await getSupabase()
        .from('resources')
        .select('*')
        .eq('id', id)
        .eq('panel_id', panelId)
        .maybeSingle();
      return (data as ResourceRecord) || null;
    }
    return readLocalStore().resources.find((r) => r.id === id && r.panel_id === panelId) || null;
  },

  async getResourceBySlug(panelId: string, slug: string): Promise<ResourceRecord | null> {
    if (useSupabase()) {
      const { data } = await getSupabase()
        .from('resources')
        .select('*')
        .eq('panel_id', panelId)
        .eq('slug', slug)
        .maybeSingle();
      return (data as ResourceRecord) || null;
    }
    return readLocalStore().resources.find((r) => r.panel_id === panelId && r.slug === slug) || null;
  },

  async createResourceWithInitialVersion(input: {
    panel_id: string;
    title: string;
    slug: string;
    resource_type: ResourceRecord['resource_type'];
    allow_js: boolean;
    enabled: boolean;
    created_by: string;
    content: string;
    mime_type: string;
  }): Promise<{ resource: ResourceRecord; version: ResourceVersionRecord }> {
    const storagePath = await this.uploadToSupabaseStorageIfPossible(
      input.panel_id,
      input.slug,
      1,
      input.content,
      input.mime_type
    );

    if (useSupabase()) {
      const sb = getSupabase();
      const { data: resRow, error: resErr } = await sb
        .from('resources')
        .insert({
          panel_id: input.panel_id,
          title: input.title,
          slug: input.slug,
          resource_type: input.resource_type,
          current_version: 1,
          allow_js: input.allow_js,
          enabled: input.enabled,
          created_by: input.created_by,
        })
        .select()
        .single();
      if (resErr) throw resErr;

      const { data: verRow, error: verErr } = await sb
        .from('resource_versions')
        .insert({
          resource_id: resRow.id,
          panel_id: input.panel_id,
          version: 1,
          content: input.content,
          storage_path: storagePath,
          mime_type: input.mime_type,
          created_by: input.created_by,
        })
        .select()
        .single();
      if (verErr) throw verErr;
      return {
        resource: resRow as ResourceRecord,
        version: verRow as ResourceVersionRecord,
      };
    }

    const store = readLocalStore();
    if (store.resources.some((r) => r.panel_id === input.panel_id && r.slug === input.slug)) {
      throw new Error('Resource slug already exists in this panel');
    }
    const now = new Date().toISOString();
    const resource: ResourceRecord = {
      id: crypto.randomUUID(),
      panel_id: input.panel_id,
      title: input.title,
      slug: input.slug,
      resource_type: input.resource_type,
      current_version: 1,
      allow_js: input.allow_js,
      enabled: input.enabled,
      created_by: input.created_by,
      created_at: now,
      updated_at: now,
    };
    const version: ResourceVersionRecord = {
      id: crypto.randomUUID(),
      resource_id: resource.id,
      panel_id: input.panel_id,
      version: 1,
      content: input.content,
      storage_path: storagePath,
      mime_type: input.mime_type,
      created_by: input.created_by,
      created_at: now,
    };
    store.resources.push(resource);
    store.resource_versions.push(version);
    writeLocalStore(store);
    return { resource, version };
  },

  async uploadToSupabaseStorageIfPossible(
    panelId: string,
    slug: string,
    version: number,
    content: string,
    mimeType: string
  ): Promise<string | null> {
    if (!useSupabase()) return null;
    try {
      const sb = getSupabase();
      const bucket = 'panel-resources';
      const objectPath = `${panelId}/${slug}/v${version}`;
      const body =
        content.startsWith('data:') && content.includes(';base64,')
          ? Buffer.from(content.split(';base64,')[1], 'base64')
          : Buffer.from(content, 'utf8');
      const { error } = await sb.storage.from(bucket).upload(objectPath, body, {
        contentType: mimeType,
        upsert: true,
      });
      if (error) return null;
      return `${bucket}/${objectPath}`;
    } catch {
      return null;
    }
  },

  async updateResource(
    id: string,
    panelId: string,
    patch: Partial<ResourceRecord>
  ): Promise<ResourceRecord | null> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('resources')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('panel_id', panelId)
        .select()
        .maybeSingle();
      if (error) throw error;
      return (data as ResourceRecord) || null;
    }
    const store = readLocalStore();
    const idx = store.resources.findIndex((r) => r.id === id && r.panel_id === panelId);
    if (idx === -1) return null;
    store.resources[idx] = {
      ...store.resources[idx],
      ...patch,
      updated_at: new Date().toISOString(),
    };
    writeLocalStore(store);
    return store.resources[idx];
  },

  async deleteResource(id: string, panelId: string): Promise<boolean> {
    if (useSupabase()) {
      const { error } = await getSupabase()
        .from('resources')
        .delete()
        .eq('id', id)
        .eq('panel_id', panelId);
      if (error) throw error;
      return true;
    }
    const store = readLocalStore();
    store.resources = store.resources.filter((r) => !(r.id === id && r.panel_id === panelId));
    store.resource_versions = store.resource_versions.filter(
      (rv) => !(rv.resource_id === id && rv.panel_id === panelId)
    );
    writeLocalStore(store);
    return true;
  },

  async listResourceVersions(resourceId: string, panelId: string): Promise<ResourceVersionRecord[]> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('resource_versions')
        .select('*')
        .eq('resource_id', resourceId)
        .eq('panel_id', panelId)
        .order('version', { ascending: false });
      if (error) throw error;
      return (data || []) as ResourceVersionRecord[];
    }
    return readLocalStore()
      .resource_versions.filter((v) => v.resource_id === resourceId && v.panel_id === panelId)
      .sort((a, b) => b.version - a.version);
  },

  async getResourceVersion(
    resourceId: string,
    panelId: string,
    version: number
  ): Promise<ResourceVersionRecord | null> {
    if (useSupabase()) {
      const { data } = await getSupabase()
        .from('resource_versions')
        .select('*')
        .eq('resource_id', resourceId)
        .eq('panel_id', panelId)
        .eq('version', version)
        .maybeSingle();
      return (data as ResourceVersionRecord) || null;
    }
    return (
      readLocalStore().resource_versions.find(
        (v) => v.resource_id === resourceId && v.panel_id === panelId && v.version === version
      ) || null
    );
  },

  async addResourceVersion(input: {
    resource_id: string;
    panel_id: string;
    slug: string;
    version: number;
    content: string;
    mime_type: string;
    created_by: string;
  }): Promise<ResourceVersionRecord> {
    const storagePath = await this.uploadToSupabaseStorageIfPossible(
      input.panel_id,
      input.slug,
      input.version,
      input.content,
      input.mime_type
    );
    if (useSupabase()) {
      const sb = getSupabase();
      const { data, error } = await sb
        .from('resource_versions')
        .insert({
          resource_id: input.resource_id,
          panel_id: input.panel_id,
          version: input.version,
          content: input.content,
          storage_path: storagePath,
          mime_type: input.mime_type,
          created_by: input.created_by,
        })
        .select()
        .single();
      if (error) throw error;
      await sb
        .from('resources')
        .update({ current_version: input.version, updated_at: new Date().toISOString() })
        .eq('id', input.resource_id)
        .eq('panel_id', input.panel_id);
      return data as ResourceVersionRecord;
    }
    const store = readLocalStore();
    const now = new Date().toISOString();
    const rec: ResourceVersionRecord = {
      id: crypto.randomUUID(),
      resource_id: input.resource_id,
      panel_id: input.panel_id,
      version: input.version,
      content: input.content,
      storage_path: storagePath,
      mime_type: input.mime_type,
      created_by: input.created_by,
      created_at: now,
    };
    store.resource_versions.push(rec);
    const rIdx = store.resources.findIndex(
      (r) => r.id === input.resource_id && r.panel_id === input.panel_id
    );
    if (rIdx !== -1) {
      store.resources[rIdx].current_version = input.version;
      store.resources[rIdx].updated_at = now;
    }
    writeLocalStore(store);
    return rec;
  },

  // --- Panel Settings ---
  async getPanelSettings(panelId: string): Promise<PanelSettingsRecord> {
    if (useSupabase()) {
      const sb = getSupabase();
      const { data } = await sb
        .from('panel_settings')
        .select('*')
        .eq('panel_id', panelId)
        .maybeSingle();
      if (data) return data as PanelSettingsRecord;
      const { data: created, error } = await sb
        .from('panel_settings')
        .insert({ panel_id: panelId })
        .select()
        .single();
      if (error) throw error;
      return created as PanelSettingsRecord;
    }
    const store = readLocalStore();
    let settings = store.panel_settings.find((s) => s.panel_id === panelId);
    if (!settings) {
      settings = {
        panel_id: panelId,
        strict_app_binding: false,
        telegram_enabled: false,
        telegram_chat_id: null,
        telegram_notify_new_key: false,
        telegram_notify_reset: false,
        credit_cost_rules: { default: 1, tiers: [] },
        updated_at: new Date().toISOString(),
      };
      store.panel_settings.push(settings);
      writeLocalStore(store);
    }
    return settings;
  },

  async updatePanelSettings(
    panelId: string,
    patch: Partial<PanelSettingsRecord>
  ): Promise<PanelSettingsRecord> {
    if (useSupabase()) {
      const { data, error } = await getSupabase()
        .from('panel_settings')
        .upsert(
          { ...patch, panel_id: panelId, updated_at: new Date().toISOString() },
          { onConflict: 'panel_id' }
        )
        .select()
        .single();
      if (error) throw error;
      return data as PanelSettingsRecord;
    }
    const store = readLocalStore();
    const idx = store.panel_settings.findIndex((s) => s.panel_id === panelId);
    const now = new Date().toISOString();
    if (idx === -1) {
      const created: PanelSettingsRecord = {
        panel_id: panelId,
        strict_app_binding: false,
        telegram_enabled: false,
        telegram_chat_id: null,
        telegram_notify_new_key: false,
        telegram_notify_reset: false,
        credit_cost_rules: { default: 1, tiers: [] },
        ...patch,
        updated_at: now,
      };
      store.panel_settings.push(created);
      writeLocalStore(store);
      return created;
    }
    store.panel_settings[idx] = { ...store.panel_settings[idx], ...patch, updated_at: now };
    writeLocalStore(store);
    return store.panel_settings[idx];
  },

  // --- Public Stats (Real Counts Only) ---
  async getPublicStatsSummary(): Promise<{
    total_keys: number;
    total_resellers: number;
    active_users: number;
    chart_8d: Array<{ date: string; count: number }>;
  }> {
    const now = new Date();
    const days: string[] = [];
    for (let i = 7; i >= 0; i--) {
      const d = new Date(now);
      d.setUTCDate(now.getUTCDate() - i);
      days.push(d.toISOString().slice(0, 10));
    }

    if (useSupabase()) {
      const sb = getSupabase();
      const { data: activePanels } = await sb
        .from('panels')
        .select('id')
        .eq('status', 'active');
      const panelIds = (activePanels || []).map((p) => p.id as string);
      if (panelIds.length === 0) {
        return {
          total_keys: 0,
          total_resellers: 0,
          active_users: 0,
          chart_8d: days.map((date) => ({ date, count: 0 })),
        };
      }
      const { data: keys } = await sb
        .from('keys')
        .select('created_at, hwids, expires_at, paused')
        .in('panel_id', panelIds);
      const { count: resellersCount } = await sb
        .from('resellers')
        .select('id', { count: 'exact', head: true })
        .in('panel_id', panelIds);

      const allKeys = keys || [];
      const counts = new Map<string, number>();
      let activeUsers = 0;
      for (const k of allKeys) {
        const day = String(k.created_at).slice(0, 10);
        counts.set(day, (counts.get(day) || 0) + 1);
        const hwids = Array.isArray(k.hwids) ? k.hwids : [];
        const expired = k.expires_at ? new Date(k.expires_at).getTime() <= now.getTime() : false;
        if (!k.paused && !expired && hwids.length > 0) {
          activeUsers += 1;
        }
      }
      return {
        total_keys: allKeys.length,
        total_resellers: resellersCount ?? 0,
        active_users: activeUsers,
        chart_8d: days.map((date) => ({ date, count: counts.get(date) || 0 })),
      };
    }

    const store = readLocalStore();
    const activePanelIds = new Set(store.panels.filter((p) => p.status === 'active').map((p) => p.id));
    const keys = store.keys.filter((k) => activePanelIds.has(k.panel_id));
    const resellers = store.resellers.filter((r) => activePanelIds.has(r.panel_id));
    const counts = new Map<string, number>();
    let activeUsers = 0;
    for (const k of keys) {
      const day = k.created_at.slice(0, 10);
      counts.set(day, (counts.get(day) || 0) + 1);
      const expired = k.expires_at ? new Date(k.expires_at).getTime() <= now.getTime() : false;
      if (!k.paused && !expired && k.hwids.length > 0) {
        activeUsers += 1;
      }
    }
    return {
      total_keys: keys.length,
      total_resellers: resellers.length,
      active_users: activeUsers,
      chart_8d: days.map((date) => ({ date, count: counts.get(date) || 0 })),
    };
  },
};
