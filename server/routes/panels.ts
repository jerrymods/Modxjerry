import { Router } from 'express';
import { db } from '../db.ts';
import { requireAuth, requireOwner } from '../authMiddleware.ts';
import { sanitizeSlug } from '../security.ts';

export const panelsRouter = Router();

panelsRouter.use(requireAuth);

panelsRouter.get('/', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const all = await db.listPanels();
    const permitted = new Set(ctx.permittedPanelIds);
    const panels = all.filter((p) => permitted.has(p.id));
    res.json({ panels });
  } catch {
    res.status(500).json({ error: 'Failed to load panels' });
  }
});

panelsRouter.post('/', requireOwner, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const { name, slug, logo_url, accent_color, status } = req.body as {
      name?: string;
      slug?: string;
      logo_url?: string;
      accent_color?: string;
      status?: 'active' | 'disabled';
    };

    const cleanName = (name || '').trim();
    const cleanSlug = sanitizeSlug(slug || cleanName);
    if (!cleanName || !cleanSlug) {
      res.status(400).json({ error: 'Panel display name and valid slug are required' });
      return;
    }
    if (await db.getPanelBySlug(cleanSlug)) {
      res.status(409).json({ error: 'Panel slug already exists' });
      return;
    }

    const safeAccent = /^#[0-9a-fA-F]{6}$/.test(accent_color || '') ? accent_color! : '#00f3ff';
    const safeLogo =
      logo_url && /^https?:\/\//i.test(logo_url.trim()) ? logo_url.trim().slice(0, 500) : null;

    const panel = await db.createPanel({
      name: cleanName.slice(0, 64),
      slug: cleanSlug,
      logo_url: safeLogo,
      accent_color: safeAccent,
      status: status === 'disabled' ? 'disabled' : 'active',
      created_by: ctx.staff!.username,
    });

    await db.addActivityLog({
      panel_id: panel.id,
      actor: ctx.staff!.username,
      actor_role: 'owner',
      action: 'CREATE_PANEL',
      detail: `Created panel "${panel.name}" (${panel.slug})`,
    });

    res.status(201).json({ panel });
  } catch {
    res.status(500).json({ error: 'Failed to create panel' });
  }
});

panelsRouter.patch('/:id', requireOwner, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = req.params.id as string;
    const existing = await db.getPanelById(id);
    if (!existing) {
      res.status(404).json({ error: 'Panel not found' });
      return;
    }

    const { name, slug, logo_url, accent_color, status } = req.body as {
      name?: string;
      slug?: string;
      logo_url?: string | null;
      accent_color?: string;
      status?: 'active' | 'disabled';
    };

    const patch: Record<string, unknown> = {};
    if (typeof name === 'string' && name.trim()) {
      patch.name = name.trim().slice(0, 64);
    }
    if (typeof slug === 'string' && slug.trim()) {
      const cleanSlug = sanitizeSlug(slug);
      if (!cleanSlug) {
        res.status(400).json({ error: 'Invalid panel slug' });
        return;
      }
      const conflict = await db.getPanelBySlug(cleanSlug);
      if (conflict && conflict.id !== id) {
        res.status(409).json({ error: 'Slug already in use by another panel' });
        return;
      }
      patch.slug = cleanSlug;
    }
    if (logo_url === null || logo_url === '') {
      patch.logo_url = null;
    } else if (typeof logo_url === 'string' && /^https?:\/\//i.test(logo_url.trim())) {
      patch.logo_url = logo_url.trim().slice(0, 500);
    }
    if (typeof accent_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(accent_color)) {
      patch.accent_color = accent_color;
    }
    if (status === 'active' || status === 'disabled') {
      patch.status = status;
    }

    const updated = await db.updatePanel(id, patch);
    await db.addActivityLog({
      panel_id: id,
      actor: ctx.staff!.username,
      actor_role: 'owner',
      action: 'UPDATE_PANEL',
      detail: `Updated panel "${updated?.name}" (${updated?.status})`,
    });

    res.json({ panel: updated });
  } catch {
    res.status(500).json({ error: 'Failed to update panel' });
  }
});

panelsRouter.delete('/:id', requireOwner, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = req.params.id as string;
    const existing = await db.getPanelById(id);
    if (!existing) {
      res.status(404).json({ error: 'Panel not found' });
      return;
    }
    if (existing.is_default) {
      res.status(400).json({ error: 'The default primary panel cannot be deleted' });
      return;
    }

    await db.deletePanel(id);
    const defPanel = await db.ensureDefaultPanel();
    await db.addActivityLog({
      panel_id: defPanel.id,
      actor: ctx.staff!.username,
      actor_role: 'owner',
      action: 'DELETE_PANEL',
      detail: `Deleted panel "${existing.name}" (${existing.slug})`,
    });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete panel' });
  }
});

panelsRouter.get('/memberships', requireOwner, async (_req, res) => {
  try {
    const memberships = await db.listAllMemberships();
    res.json({ memberships });
  } catch {
    res.status(500).json({ error: 'Failed to load panel memberships' });
  }
});

panelsRouter.put('/memberships/:staffId', requireOwner, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const staffId = req.params.staffId as string;
    const target = await db.getStaffById(staffId);
    if (!target || target.role !== 'admin') {
      res.status(404).json({ error: 'Admin account not found' });
      return;
    }
    const { panel_ids } = req.body as { panel_ids?: string[] };
    const cleanIds = Array.isArray(panel_ids)
      ? Array.from(new Set(panel_ids.filter((x) => typeof x === 'string' && x.trim().length > 0)))
      : [];

    const allPanels = await db.listPanels();
    const validIds = new Set(allPanels.map((p) => p.id));
    const filtered = cleanIds.filter((pid) => validIds.has(pid));

    await db.setStaffPanels(staffId, filtered, ctx.staff!.username);
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: 'owner',
      action: 'ASSIGN_PANELS',
      detail: `Assigned ${filtered.length} panel(s) to admin ${target.username}`,
    });

    res.json({ ok: true, panel_ids: filtered });
  } catch {
    res.status(500).json({ error: 'Failed to update panel assignments' });
  }
});
