import { Router } from 'express';
import { db } from '../db.ts';
import { requireAuth, requireOwner, requireStaff } from '../authMiddleware.ts';
import { hashPassword } from '../security.ts';

export const staffRouter = Router();
staffRouter.use(requireAuth);

// --- Admins (Owner only) ---
staffRouter.get('/admins', requireOwner, async (_req, res) => {
  try {
    const all = await db.listStaff();
    const memberships = await db.listAllMemberships();
    const admins = all
      .filter((s) => s.role === 'admin')
      .map((s) => ({
        id: s.id,
        username: s.username,
        display_name: s.display_name,
        role: s.role,
        status: s.status,
        allowed_products: s.allowed_products,
        device_id: s.device_id,
        note: s.note,
        created_by: s.created_by,
        created_at: s.created_at,
        panel_ids: memberships.filter((m) => m.staff_id === s.id).map((m) => m.panel_id),
      }));
    res.json({ admins });
  } catch {
    res.status(500).json({ error: 'Failed to load admins' });
  }
});

staffRouter.post('/admins', requireOwner, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const { username, password, allowed_products, panel_ids, note } = req.body as {
      username?: string;
      password?: string;
      allowed_products?: string[];
      panel_ids?: string[];
      note?: string;
    };

    const cleanUser = (username || '').trim().toLowerCase();
    if (!/^[a-z0-9_.-]{3,32}$/.test(cleanUser)) {
      res.status(400).json({ error: 'Username must be 3-32 characters' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters' });
      return;
    }
    if (await db.getStaffByUsername(cleanUser)) {
      res.status(409).json({ error: 'Staff username already exists' });
      return;
    }

    const pwHash = await hashPassword(password);
    const cleanProducts = Array.isArray(allowed_products)
      ? allowed_products.map((p) => p.trim().toUpperCase()).filter(Boolean)
      : [];

    const admin = await db.createStaff({
      username: cleanUser,
      display_name: cleanUser,
      password_hash: pwHash,
      role: 'admin',
      status: 'active',
      allowed_products: cleanProducts,
      device_id: null,
      note: note ? note.trim().slice(0, 200) : null,
      created_by: ctx.staff!.username,
    });

    const allPanels = await db.listPanels();
    const validIds = new Set(allPanels.map((p) => p.id));
    const requestedIds = Array.isArray(panel_ids)
      ? panel_ids.filter((id) => validIds.has(id))
      : [ctx.panel.id];
    const finalPanels = requestedIds.length > 0 ? requestedIds : [ctx.panel.id];
    await db.setStaffPanels(admin.id, finalPanels, ctx.staff!.username);

    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: 'owner',
      action: 'CREATE_ADMIN',
      detail: `Created admin ${admin.username} with ${finalPanels.length} assigned panel(s)`,
    });

    res.status(201).json({
      admin: {
        id: admin.id,
        username: admin.username,
        status: admin.status,
        allowed_products: admin.allowed_products,
        device_id: admin.device_id,
        note: admin.note,
        created_at: admin.created_at,
        panel_ids: finalPanels,
      },
    });
  } catch {
    res.status(500).json({ error: 'Failed to create admin' });
  }
});

staffRouter.patch('/admins/:id', requireOwner, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = req.params.id as string;
    const existing = await db.getStaffById(id);
    if (!existing || existing.role !== 'admin') {
      res.status(404).json({ error: 'Admin not found' });
      return;
    }

    const { status, allowed_products, reset_device, panel_ids, note } = req.body as {
      status?: 'active' | 'blocked';
      allowed_products?: string[];
      reset_device?: boolean;
      panel_ids?: string[];
      note?: string | null;
    };

    const patch: Record<string, unknown> = {};
    if (status === 'active' || status === 'blocked') patch.status = status;
    if (Array.isArray(allowed_products)) {
      patch.allowed_products = allowed_products.map((p) => p.trim().toUpperCase()).filter(Boolean);
    }
    if (reset_device) patch.device_id = null;
    if (note !== undefined) patch.note = note ? note.trim().slice(0, 200) : null;

    if (Object.keys(patch).length > 0) {
      await db.updateStaff(id, patch);
    }

    if (Array.isArray(panel_ids)) {
      const allPanels = await db.listPanels();
      const validIds = new Set(allPanels.map((p) => p.id));
      await db.setStaffPanels(
        id,
        panel_ids.filter((pid) => validIds.has(pid)),
        ctx.staff!.username
      );
    }

    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: 'owner',
      action: 'UPDATE_ADMIN',
      detail: `Updated admin ${existing.username}`,
    });

    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to update admin' });
  }
});

staffRouter.delete('/admins/:id', requireOwner, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = req.params.id as string;
    const existing = await db.getStaffById(id);
    if (!existing || existing.role !== 'admin') {
      res.status(404).json({ error: 'Admin not found' });
      return;
    }
    await db.deleteStaff(id);
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: 'owner',
      action: 'DELETE_ADMIN',
      detail: `Deleted admin ${existing.username}`,
    });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete admin' });
  }
});

// --- Resellers (Owner + Admin, strictly scoped to active panel) ---
staffRouter.get('/resellers', requireStaff, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const list = await db.listResellers(ctx.panel.id);
    res.json({
      resellers: list.map((r) => ({
        id: r.id,
        panel_id: r.panel_id,
        username: r.username,
        email: r.email,
        credits: r.credits,
        max_days: r.max_days,
        allowed_products: r.allowed_products,
        device_id: r.device_id,
        status: r.status,
        note: r.note,
        created_by: r.created_by,
        created_at: r.created_at,
      })),
    });
  } catch {
    res.status(500).json({ error: 'Failed to load resellers' });
  }
});

staffRouter.post('/resellers', requireStaff, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const { username, password, email, credits, max_days, allowed_products, note } = req.body as {
      username?: string;
      password?: string;
      email?: string;
      credits?: number;
      max_days?: number;
      allowed_products?: string[];
      note?: string;
    };

    const cleanUser = (username || '').trim().toLowerCase();
    if (!/^[a-z0-9_.-]{3,32}$/.test(cleanUser)) {
      res.status(400).json({ error: 'Username must be 3-32 characters' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters' });
      return;
    }

    const existing = await db.getResellerByUsername(ctx.panel.id, cleanUser);
    if (existing) {
      res.status(409).json({ error: 'Reseller username already exists in this panel' });
      return;
    }

    const panelProducts = await db.listProducts(ctx.panel.id);
    const validProductNames = new Set(panelProducts.map((p) => p.name));
    let requestedProducts = Array.isArray(allowed_products)
      ? allowed_products.map((p) => p.trim().toUpperCase()).filter((p) => validProductNames.has(p))
      : [];

    if (ctx.role === 'admin' && ctx.staff && ctx.staff.allowed_products.length > 0) {
      const adminAllowed = new Set(ctx.staff.allowed_products.map((p) => p.toUpperCase()));
      requestedProducts = requestedProducts.filter((p) => adminAllowed.has(p));
    }

    const pwHash = await hashPassword(password);
    const created = await db.createReseller({
      panel_id: ctx.panel.id,
      username: cleanUser,
      password_hash: pwHash,
      email: email ? email.trim().slice(0, 120) : null,
      credits: Math.max(0, Math.floor(Number(credits ?? 0))),
      max_days: Math.max(0, Math.floor(Number(max_days ?? 30))),
      allowed_products: requestedProducts,
      device_id: null,
      status: 'active',
      note: note ? note.trim().slice(0, 200) : null,
      created_by: ctx.staff!.username,
    });

    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: ctx.role,
      action: 'CREATE_RESELLER',
      detail: `Created reseller ${created.username} (${created.credits} credits, max ${created.max_days}d)`,
    });

    res.status(201).json({
      reseller: {
        id: created.id,
        panel_id: created.panel_id,
        username: created.username,
        email: created.email,
        credits: created.credits,
        max_days: created.max_days,
        allowed_products: created.allowed_products,
        device_id: created.device_id,
        status: created.status,
        note: created.note,
        created_by: created.created_by,
        created_at: created.created_at,
      },
    });
  } catch {
    res.status(500).json({ error: 'Failed to create reseller' });
  }
});

staffRouter.patch('/resellers/:id', requireStaff, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = req.params.id as string;
    const existing = await db.getResellerById(id);
    if (!existing || existing.panel_id !== ctx.panel.id) {
      res.status(404).json({ error: 'Reseller not found in this panel' });
      return;
    }

    const { credits, max_days, allowed_products, status, reset_device, note, password } =
      req.body as {
        credits?: number;
        max_days?: number;
        allowed_products?: string[];
        status?: 'active' | 'blocked';
        reset_device?: boolean;
        note?: string | null;
        password?: string;
      };

    const patch: Record<string, unknown> = {};
    if (typeof credits === 'number' && Number.isFinite(credits)) {
      patch.credits = Math.max(0, Math.floor(credits));
    }
    if (typeof max_days === 'number' && Number.isFinite(max_days)) {
      patch.max_days = Math.max(0, Math.floor(max_days));
    }
    if (Array.isArray(allowed_products)) {
      const panelProducts = await db.listProducts(ctx.panel.id);
      const validSet = new Set(panelProducts.map((p) => p.name));
      patch.allowed_products = allowed_products
        .map((p) => p.trim().toUpperCase())
        .filter((p) => validSet.has(p));
    }
    if (status === 'active' || status === 'blocked') patch.status = status;
    if (reset_device) patch.device_id = null;
    if (note !== undefined) patch.note = note ? note.trim().slice(0, 200) : null;
    if (typeof password === 'string' && password.length >= 8) {
      patch.password_hash = await hashPassword(password);
    }

    await db.updateReseller(id, ctx.panel.id, patch);
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: ctx.role,
      action: 'UPDATE_RESELLER',
      detail: `Updated reseller ${existing.username}`,
    });

    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to update reseller' });
  }
});

staffRouter.delete('/resellers/:id', requireStaff, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = req.params.id as string;
    const existing = await db.getResellerById(id);
    if (!existing || existing.panel_id !== ctx.panel.id) {
      res.status(404).json({ error: 'Reseller not found in this panel' });
      return;
    }
    await db.deleteReseller(id, ctx.panel.id);
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: ctx.role,
      action: 'DELETE_RESELLER',
      detail: `Deleted reseller ${existing.username}`,
    });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete reseller' });
  }
});

// --- Products (panel-scoped) ---
staffRouter.get('/products', async (req, res) => {
  try {
    const ctx = req.authContext!;
    let products = await db.listProducts(ctx.panel.id);
    if (ctx.role === 'reseller' && ctx.reseller && ctx.reseller.allowed_products.length > 0) {
      const allowed = new Set(ctx.reseller.allowed_products.map((p) => p.toUpperCase()));
      products = products.filter((p) => allowed.has(p.name.toUpperCase()));
    } else if (ctx.role === 'admin' && ctx.staff && ctx.staff.allowed_products.length > 0) {
      const allowed = new Set(ctx.staff.allowed_products.map((p) => p.toUpperCase()));
      products = products.filter((p) => allowed.has(p.name.toUpperCase()));
    }
    res.json({ products });
  } catch {
    res.status(500).json({ error: 'Failed to load products' });
  }
});

staffRouter.post('/products', requireOwner, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const { name } = req.body as { name?: string };
    const clean = (name || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '_');
    if (!clean || clean.length < 2) {
      res.status(400).json({ error: 'Product name must be at least 2 characters' });
      return;
    }
    const product = await db.createProduct(ctx.panel.id, clean.slice(0, 48));
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: 'owner',
      action: 'CREATE_PRODUCT',
      detail: `Added product ${product.name}`,
    });
    res.status(201).json({ product });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to create product';
    res.status(400).json({ error: msg.includes('exists') ? 'Product already exists' : 'Failed to create product' });
  }
});

staffRouter.delete('/products/:id', requireOwner, async (req, res) => {
  try {
    const ctx = req.authContext!;
    await db.deleteProduct(ctx.panel.id, req.params.id as string);
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: 'owner',
      action: 'DELETE_PRODUCT',
      detail: `Removed product ${req.params.id}`,
    });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete product' });
  }
});

// --- End Users (active bound keys in panel) ---
staffRouter.get('/end-users', requireStaff, async (req, res) => {
  try {
    const ctx = req.authContext!;
    let keys = await db.listKeys(ctx.panel.id);
    if (ctx.role === 'admin' && ctx.staff && ctx.staff.allowed_products.length > 0) {
      const allowed = new Set(ctx.staff.allowed_products.map((p) => p.toUpperCase()));
      keys = keys.filter((k) => allowed.has(k.product.toUpperCase()));
    }
    const endUsers = keys.filter((k) => k.hwids.length > 0);
    res.json({ endUsers });
  } catch {
    res.status(500).json({ error: 'Failed to load end users' });
  }
});

// --- Activity Logs ---
staffRouter.get('/activity-logs', async (req, res) => {
  try {
    const ctx = req.authContext!;
    let logs = await db.listActivityLogs(ctx.panel.id, 300);
    if (ctx.role === 'reseller' && ctx.reseller) {
      const username = ctx.reseller.username.toLowerCase();
      logs = logs.filter((l) => l.actor.toLowerCase() === username);
    }
    res.json({ logs });
  } catch {
    res.status(500).json({ error: 'Failed to load activity logs' });
  }
});

// --- Panel Settings ---
staffRouter.get('/settings', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const settings = await db.getPanelSettings(ctx.panel.id);
    res.json({ settings });
  } catch {
    res.status(500).json({ error: 'Failed to load panel settings' });
  }
});

staffRouter.patch('/settings', requireOwner, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const {
      strict_app_binding,
      telegram_enabled,
      telegram_chat_id,
      telegram_notify_new_key,
      telegram_notify_reset,
      credit_cost_rules,
    } = req.body as {
      strict_app_binding?: boolean;
      telegram_enabled?: boolean;
      telegram_chat_id?: string | null;
      telegram_notify_new_key?: boolean;
      telegram_notify_reset?: boolean;
      credit_cost_rules?: { default: number; tiers: Array<{ days: number; cost: number }> };
    };

    const patch: Record<string, unknown> = {};
    if (typeof strict_app_binding === 'boolean') patch.strict_app_binding = strict_app_binding;
    if (typeof telegram_enabled === 'boolean') patch.telegram_enabled = telegram_enabled;
    if (telegram_chat_id !== undefined) {
      patch.telegram_chat_id = telegram_chat_id ? telegram_chat_id.trim().slice(0, 64) : null;
    }
    if (typeof telegram_notify_new_key === 'boolean') {
      patch.telegram_notify_new_key = telegram_notify_new_key;
    }
    if (typeof telegram_notify_reset === 'boolean') {
      patch.telegram_notify_reset = telegram_notify_reset;
    }
    if (credit_cost_rules && typeof credit_cost_rules.default === 'number') {
      patch.credit_cost_rules = {
        default: Math.max(0, Number(credit_cost_rules.default)),
        tiers: Array.isArray(credit_cost_rules.tiers)
          ? credit_cost_rules.tiers
              .filter((t) => Number.isFinite(Number(t.days)) && Number.isFinite(Number(t.cost)))
              .map((t) => ({ days: Number(t.days), cost: Math.max(0, Number(t.cost)) }))
          : [],
      };
    }

    const updated = await db.updatePanelSettings(ctx.panel.id, patch);
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: 'owner',
      action: 'UPDATE_SETTINGS',
      detail: 'Updated panel configuration & rules',
    });

    res.json({ settings: updated });
  } catch {
    res.status(500).json({ error: 'Failed to update settings' });
  }
});
