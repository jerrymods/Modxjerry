import { Router } from 'express';
import { db } from '../db.ts';
import { requireAuth } from '../authMiddleware.ts';
import { generateLicenseKeyString, sendTelegramMessage } from '../security.ts';
import type { KeyRecord } from '../types.ts';

export const keysRouter = Router();

keysRouter.use(requireAuth);

function filterKeysForActor(req: Express.Request, keys: KeyRecord[]): KeyRecord[] {
  const ctx = req.authContext!;
  if (ctx.role === 'reseller' && ctx.reseller) {
    const name = ctx.reseller.username.toLowerCase();
    return keys.filter((k) => k.owner_type === 'reseller' && k.owner_name.toLowerCase() === name);
  }
  if (ctx.role === 'admin' && ctx.staff && ctx.staff.allowed_products.length > 0) {
    const allowed = new Set(ctx.staff.allowed_products.map((p) => p.toUpperCase()));
    return keys.filter((k) => allowed.has(k.product.toUpperCase()));
  }
  return keys;
}

function canMutateKey(req: Express.Request, key: KeyRecord): boolean {
  const ctx = req.authContext!;
  if (key.panel_id !== ctx.panel.id) return false;
  if (ctx.role === 'owner') return true;
  if (ctx.role === 'reseller' && ctx.reseller) {
    return (
      key.owner_type === 'reseller' &&
      key.owner_name.toLowerCase() === ctx.reseller.username.toLowerCase()
    );
  }
  if (ctx.role === 'admin' && ctx.staff) {
    if (ctx.staff.allowed_products.length === 0) return true;
    return ctx.staff.allowed_products.map((p) => p.toUpperCase()).includes(key.product.toUpperCase());
  }
  return false;
}

keysRouter.get('/', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const all = await db.listKeys(ctx.panel.id);
    const keys = filterKeysForActor(req, all);
    res.json({ keys });
  } catch {
    res.status(500).json({ error: 'Failed to load license keys' });
  }
});

keysRouter.post('/generate', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const { amount, days, devices_allowed, product, prefix, assign_to, note } = req.body as {
      amount?: number;
      days?: number;
      devices_allowed?: number;
      product?: string;
      prefix?: string;
      assign_to?: string;
      note?: string;
    };

    const count = Math.floor(Number(amount));
    if (!Number.isFinite(count) || count < 1 || count > 50) {
      res.status(400).json({ error: 'Amount must be between 1 and 50' });
      return;
    }

    const durationDays = Number(days);
    if (!Number.isFinite(durationDays) || durationDays < 0 || durationDays > 36500) {
      res.status(400).json({ error: 'Duration must be 0 (lifetime) or a positive number of days' });
      return;
    }

    const maxDevices = Math.floor(Number(devices_allowed ?? 1));
    if (!Number.isFinite(maxDevices) || maxDevices < 0 || maxDevices > 1000) {
      res.status(400).json({ error: 'Max devices must be 0 (unlimited) or 1-1000' });
      return;
    }

    const cleanProduct = (product || '').trim().toUpperCase();
    const panelProducts = await db.listProducts(ctx.panel.id);
    if (!cleanProduct || !panelProducts.some((p) => p.name === cleanProduct)) {
      res.status(400).json({ error: 'Selected product does not exist in this panel' });
      return;
    }

    let ownerType: 'staff' | 'reseller' = 'staff';
    let ownerName = ctx.staff?.username || ctx.reseller?.username || 'owner';

    if (ctx.role === 'admin' && ctx.staff) {
      if (
        ctx.staff.allowed_products.length > 0 &&
        !ctx.staff.allowed_products.map((p) => p.toUpperCase()).includes(cleanProduct)
      ) {
        res.status(403).json({ error: 'You are not permitted to generate keys for this product' });
        return;
      }
    }

    if (ctx.role === 'reseller' && ctx.reseller) {
      const reseller = ctx.reseller;
      if (
        reseller.allowed_products.length > 0 &&
        !reseller.allowed_products.map((p) => p.toUpperCase()).includes(cleanProduct)
      ) {
        res.status(403).json({ error: 'Product is not in your allowed products list' });
        return;
      }

      if (reseller.max_days > 0 && (durationDays === 0 || durationDays > reseller.max_days)) {
        res.status(403).json({
          error: `Duration exceeds your max allowed limit (${reseller.max_days} days)`,
        });
        return;
      }

      const settings = await db.getPanelSettings(ctx.panel.id);
      const tier = settings.credit_cost_rules.tiers.find((t) => Number(t.days) === durationDays);
      const costPerKey = tier ? Number(tier.cost) : Number(settings.credit_cost_rules.default ?? 1);
      const totalCost = Math.max(0, costPerKey) * count;

      if (reseller.credits < totalCost) {
        res.status(403).json({
          error: `Insufficient credits. Required: ${totalCost}, Available: ${reseller.credits}`,
        });
        return;
      }

      await db.updateReseller(reseller.id, ctx.panel.id, {
        credits: reseller.credits - totalCost,
      });

      ownerType = 'reseller';
      ownerName = reseller.username;
    } else if (assign_to && assign_to !== 'me') {
      const targetReseller = await db.getResellerById(assign_to);
      if (!targetReseller || targetReseller.panel_id !== ctx.panel.id) {
        res.status(400).json({ error: 'Assigned reseller not found in this panel' });
        return;
      }
      ownerType = 'reseller';
      ownerName = targetReseller.username;
    }

    const toCreate: Omit<KeyRecord, 'id' | 'created_at'>[] = [];
    const seen = new Set<string>();
    while (toCreate.length < count) {
      const candidate = generateLicenseKeyString(prefix);
      if (seen.has(candidate)) continue;
      if (await db.findKeyByValueForPublic(candidate)) continue;
      seen.add(candidate);
      toCreate.push({
        panel_id: ctx.panel.id,
        key: candidate,
        product: cleanProduct,
        days: durationDays,
        expires_at: null,
        devices_allowed: maxDevices,
        hwids: [],
        reset_count: 0,
        last_reset_date: null,
        paused: false,
        note: note ? note.trim().slice(0, 200) : null,
        owner_type: ownerType,
        owner_name: ownerName,
        last_used_at: null,
      });
    }

    const created = await db.createKeys(toCreate);

    const actor = ctx.staff?.username || ctx.reseller!.username;
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor,
      actor_role: ctx.role,
      action: 'GENERATE_KEYS',
      detail: `Generated ${created.length} key(s) for ${cleanProduct} (${durationDays === 0 ? 'Lifetime' : `${durationDays}d`}) assigned to ${ownerName}`,
    });

    const settings = await db.getPanelSettings(ctx.panel.id);
    if (settings.telegram_enabled && settings.telegram_notify_new_key && settings.telegram_chat_id) {
      await sendTelegramMessage(
        settings.telegram_chat_id,
        `<b>New Keys Generated</b>\nPanel: ${ctx.panel.name}\nProduct: ${cleanProduct}\nCount: ${created.length}\nDuration: ${durationDays === 0 ? 'Lifetime' : `${durationDays}d`}\nActor: ${actor}`
      );
    }

    res.status(201).json({ keys: created });
  } catch {
    res.status(500).json({ error: 'Failed to generate keys' });
  }
});

keysRouter.patch('/:id', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = req.params.id as string;
    const existing = await db.getKeyById(id, ctx.panel.id);
    if (!existing || !canMutateKey(req, existing)) {
      res.status(404).json({ error: 'License key not found' });
      return;
    }

    const { paused, note, reset_hwid, remove_hwid, add_days } = req.body as {
      paused?: boolean;
      note?: string | null;
      reset_hwid?: boolean;
      remove_hwid?: string;
      add_days?: number;
    };

    const patch: Partial<KeyRecord> = {};
    const actions: string[] = [];

    if (typeof paused === 'boolean') {
      patch.paused = paused;
      actions.push(paused ? 'paused' : 'resumed');
    }
    if (note !== undefined) {
      patch.note = note ? note.trim().slice(0, 200) : null;
      actions.push('updated note');
    }
    if (reset_hwid) {
      patch.hwids = [];
      actions.push('reset all HWIDs');
    } else if (typeof remove_hwid === 'string' && remove_hwid.trim()) {
      patch.hwids = existing.hwids.filter((h) => h !== remove_hwid.trim());
      actions.push('removed 1 HWID');
    }
    if (typeof add_days === 'number' && Number.isFinite(add_days) && add_days > 0) {
      if (ctx.role === 'reseller') {
        res.status(403).json({ error: 'Resellers cannot extend key days directly' });
        return;
      }
      if (existing.days > 0) {
        patch.days = existing.days + add_days;
        if (existing.expires_at) {
          const base = Math.max(Date.now(), new Date(existing.expires_at).getTime());
          patch.expires_at = new Date(base + add_days * 86400000).toISOString();
        }
        actions.push(`extended +${add_days}d`);
      }
    }

    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: 'No valid update fields supplied' });
      return;
    }

    const updated = await db.updateKey(id, ctx.panel.id, patch);
    const actor = ctx.staff?.username || ctx.reseller!.username;
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor,
      actor_role: ctx.role,
      action: 'UPDATE_KEY',
      detail: `${existing.key}: ${actions.join(', ')}`,
    });

    res.json({ key: updated });
  } catch {
    res.status(500).json({ error: 'Failed to update license key' });
  }
});

keysRouter.delete('/:id', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = req.params.id as string;
    const existing = await db.getKeyById(id, ctx.panel.id);
    if (!existing || !canMutateKey(req, existing)) {
      res.status(404).json({ error: 'License key not found' });
      return;
    }
    await db.deleteKeys([id], ctx.panel.id);
    const actor = ctx.staff?.username || ctx.reseller!.username;
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor,
      actor_role: ctx.role,
      action: 'DELETE_KEY',
      detail: `Deleted key ${existing.key}`,
    });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete key' });
  }
});

keysRouter.post('/bulk-delete', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const { ids } = req.body as { ids?: string[] };
    if (!Array.isArray(ids) || ids.length === 0) {
      res.status(400).json({ error: 'No key IDs provided' });
      return;
    }
    const all = await db.listKeys(ctx.panel.id);
    const allowedIds = all
      .filter((k) => ids.includes(k.id) && canMutateKey(req, k))
      .map((k) => k.id);

    const deleted = await db.deleteKeys(allowedIds, ctx.panel.id);
    const actor = ctx.staff?.username || ctx.reseller!.username;
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor,
      actor_role: ctx.role,
      action: 'BULK_DELETE_KEYS',
      detail: `Deleted ${deleted} license key(s)`,
    });
    res.json({ deleted });
  } catch {
    res.status(500).json({ error: 'Failed to bulk delete keys' });
  }
});
