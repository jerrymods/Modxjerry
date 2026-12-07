import { Router } from 'express';
import { db, ensureBootstrapped } from '../db.ts';
import { getEnvOwnerCredentials } from '../env.ts';
import { requireAuth } from '../authMiddleware.ts';
import {
  checkRateLimit,
  clearAuthCookie,
  getClientIp,
  hashPassword,
  setAuthCookie,
  signAuthJwt,
  verifyCsrfOriginOrHeader,
  verifyPassword,
} from '../security.ts';

export const authRouter = Router();

authRouter.get('/status', async (_req, res) => {
  try {
    await ensureBootstrapped();
    const hasOwner = await db.hasAnyOwner();
    const envOwner = getEnvOwnerCredentials();
    const rawSiteKey =
      process.env.VITE_TURNSTILE_SITEKEY?.trim() ||
      process.env.NEXT_PUBLIC_TURNSTILE_SITEKEY?.trim() ||
      '';
    const hasSecret = Boolean(process.env.TURNSTILE_SECRET?.trim());
    const turnstileSiteKey = hasSecret && rawSiteKey ? rawSiteKey : '';
    res.json({
      needsSetup: !hasOwner && !envOwner,
      turnstileSiteKey,
    });
  } catch {
    res.status(500).json({ error: 'Unable to check authentication status' });
  }
});

authRouter.post('/setup', async (req, res) => {
  try {
    if (!verifyCsrfOriginOrHeader(req)) {
      res.status(403).json({ error: 'Invalid request origin' });
      return;
    }
    await ensureBootstrapped();
    const envOwner = getEnvOwnerCredentials();
    if (envOwner) {
      res.status(403).json({ error: 'Owner account is managed by environment configuration' });
      return;
    }
    if (await db.hasAnyOwner()) {
      res.status(409).json({ error: 'Owner setup has already been completed' });
      return;
    }

    const { username, password, display_name } = req.body as {
      username?: string;
      password?: string;
      display_name?: string;
    };

    const cleanUser = (username || '').trim().toLowerCase();
    if (!/^[a-z0-9_.-]{3,32}$/.test(cleanUser)) {
      res.status(400).json({ error: 'Username must be 3-32 characters (letters, numbers, _, ., -)' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters' });
      return;
    }

    const defaultPanel = await db.ensureDefaultPanel();
    const passwordHash = await hashPassword(password);
    const owner = await db.createStaff({
      username: cleanUser,
      display_name: (display_name || cleanUser).trim().slice(0, 48),
      password_hash: passwordHash,
      role: 'owner',
      status: 'active',
      allowed_products: [],
      device_id: null,
      note: 'Initial setup owner',
      created_by: 'setup',
    });

    await db.addActivityLog({
      panel_id: defaultPanel.id,
      actor: owner.username,
      actor_role: 'owner',
      action: 'OWNER_SETUP',
      detail: 'Completed initial owner account setup',
    });

    const token = signAuthJwt({
      sub: owner.id,
      username: owner.username,
      role: 'owner',
      panel_id: defaultPanel.id,
    });
    setAuthCookie(req, res, token);

    const panels = await db.listPanels();
    res.json({
      user: {
        id: owner.id,
        username: owner.username,
        display_name: owner.display_name,
        role: 'owner',
        allowed_products: [],
      },
      activePanel: defaultPanel,
      panels,
    });
  } catch {
    res.status(500).json({ error: 'Setup failed' });
  }
});

authRouter.post('/login', async (req, res) => {
  try {
    if (!verifyCsrfOriginOrHeader(req)) {
      res.status(403).json({ error: 'Invalid request origin' });
      return;
    }
    const ip = getClientIp(req);
    const limit = checkRateLimit('login', ip, 15, 15 * 60 * 1000);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Too many login attempts. Retry in ${limit.retryAfterSec}s.`,
      });
      return;
    }

    await ensureBootstrapped();

    const { username, password, role, device_id, panel_slug } = req.body as {
      username?: string;
      password?: string;
      role?: 'staff' | 'reseller';
      device_id?: string;
      panel_slug?: string;
    };

    const cleanUser = (username || '').trim().toLowerCase();
    if (!cleanUser || !password) {
      res.status(400).json({ error: 'Username and password are required' });
      return;
    }

    if (role === 'reseller') {
      const cleanDeviceId = (device_id || '').trim();
      if (!cleanDeviceId || cleanDeviceId.length < 6) {
        res.status(400).json({ error: 'Valid device identifier is required for reseller login' });
        return;
      }

      let reseller = null;
      if (panel_slug) {
        const p = await db.getPanelBySlug(panel_slug.trim().toLowerCase());
        if (p) {
          reseller = await db.getResellerByUsername(p.id, cleanUser);
        }
      } else {
        const matches = await db.findResellersByUsername(cleanUser);
        if (matches.length === 1) {
          reseller = matches[0];
        } else if (matches.length > 1) {
          res.status(400).json({ error: 'Multiple panels share this username. Specify panel slug.' });
          return;
        }
      }

      if (!reseller) {
        res.status(401).json({ error: 'Invalid reseller credentials' });
        return;
      }

      const validPw = await verifyPassword(password, reseller.password_hash);
      if (!validPw) {
        res.status(401).json({ error: 'Invalid reseller credentials' });
        return;
      }

      if (reseller.status === 'blocked') {
        res.status(403).json({ error: 'Your reseller account is blocked' });
        return;
      }

      const panel = await db.getPanelById(reseller.panel_id);
      if (!panel || panel.status !== 'active') {
        res.status(403).json({ error: 'Assigned panel is currently disabled' });
        return;
      }

      // Reseller single-device lock
      if (!reseller.device_id) {
        await db.updateReseller(reseller.id, reseller.panel_id, { device_id: cleanDeviceId });
        reseller = { ...reseller, device_id: cleanDeviceId };
      } else if (reseller.device_id !== cleanDeviceId) {
        res.status(403).json({
          error: 'Device locked. This account is bound to another device until an admin resets it.',
        });
        return;
      }

      await db.addActivityLog({
        panel_id: panel.id,
        actor: reseller.username,
        actor_role: 'reseller',
        action: 'RESELLER_LOGIN',
        detail: `Reseller logged in from bound device`,
      });

      const token = signAuthJwt({
        sub: reseller.id,
        username: reseller.username,
        role: 'reseller',
        panel_id: panel.id,
      });
      setAuthCookie(req, res, token);

      res.json({
        user: {
          id: reseller.id,
          username: reseller.username,
          email: reseller.email,
          role: 'reseller',
          credits: reseller.credits,
          max_days: reseller.max_days,
          allowed_products: reseller.allowed_products,
        },
        activePanel: panel,
        panels: [panel],
      });
      return;
    }

    // Staff (Owner / Admin)
    const staff = await db.getStaffByUsername(cleanUser);
    if (!staff) {
      res.status(401).json({ error: 'Invalid staff credentials' });
      return;
    }
    const validPw = await verifyPassword(password, staff.password_hash);
    if (!validPw) {
      res.status(401).json({ error: 'Invalid staff credentials' });
      return;
    }
    if (staff.status === 'blocked') {
      res.status(403).json({ error: 'Account is blocked by owner' });
      return;
    }

    const allPanels = await db.listPanels();
    let permittedPanels = allPanels;
    if (staff.role === 'admin') {
      const memberships = await db.listMembershipsForStaff(staff.id);
      const assignedIds = new Set(memberships.map((m) => m.panel_id));
      permittedPanels = allPanels.filter((p) => assignedIds.has(p.id) && p.status === 'active');
      if (permittedPanels.length === 0) {
        res.status(403).json({ error: 'No active panels are assigned to this admin account' });
        return;
      }
    }

    const activePanel = permittedPanels.find((p) => p.is_default) || permittedPanels[0];

    await db.addActivityLog({
      panel_id: activePanel.id,
      actor: staff.username,
      actor_role: staff.role,
      action: 'STAFF_LOGIN',
      detail: `${staff.role} signed in`,
    });

    const token = signAuthJwt({
      sub: staff.id,
      username: staff.username,
      role: staff.role,
      panel_id: activePanel.id,
    });
    setAuthCookie(req, res, token);

    res.json({
      user: {
        id: staff.id,
        username: staff.username,
        display_name: staff.display_name || staff.username,
        role: staff.role,
        allowed_products: staff.allowed_products,
      },
      activePanel,
      panels: permittedPanels,
    });
  } catch {
    res.status(500).json({ error: 'Login failed' });
  }
});

authRouter.post('/logout', (req, res) => {
  if (!verifyCsrfOriginOrHeader(req)) {
    res.status(403).json({ error: 'Invalid request origin' });
    return;
  }
  clearAuthCookie(req, res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const allPanels = await db.listPanels();
    const permittedSet = new Set(ctx.permittedPanelIds);
    const panels = allPanels.filter((p) => permittedSet.has(p.id));

    const keys = await db.listKeys(ctx.panel.id);
    const resellers = ctx.role !== 'reseller' ? await db.listResellers(ctx.panel.id) : [];
    const staffList = ctx.role === 'owner' ? await db.listStaff() : [];

    if (ctx.role === 'reseller' && ctx.reseller) {
      const ownKeys = keys.filter(
        (k) => k.owner_type === 'reseller' && k.owner_name.toLowerCase() === ctx.reseller!.username.toLowerCase()
      );
      res.json({
        user: {
          id: ctx.reseller.id,
          username: ctx.reseller.username,
          email: ctx.reseller.email,
          role: 'reseller',
          credits: ctx.reseller.credits,
          max_days: ctx.reseller.max_days,
          allowed_products: ctx.reseller.allowed_products,
        },
        activePanel: ctx.panel,
        panels,
        counts: {
          keys: ownKeys.length,
          resellers: 0,
          admins: 0,
        },
      });
      return;
    }

    res.json({
      user: {
        id: ctx.staff!.id,
        username: ctx.staff!.username,
        display_name: ctx.staff!.display_name || ctx.staff!.username,
        role: ctx.staff!.role,
        allowed_products: ctx.staff!.allowed_products,
      },
      activePanel: ctx.panel,
      panels,
      counts: {
        keys: keys.length,
        resellers: resellers.length,
        admins: staffList.filter((s) => s.role === 'admin').length,
      },
    });
  } catch {
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

authRouter.patch('/profile', requireAuth, async (req, res) => {
  try {
    const ctx = req.authContext!;
    const { display_name, current_password, new_password } = req.body as {
      display_name?: string;
      current_password?: string;
      new_password?: string;
    };

    if (ctx.role === 'reseller' && ctx.reseller) {
      if (!new_password) {
        res.status(400).json({ error: 'Provide a new password to update' });
        return;
      }
      if (!current_password || !(await verifyPassword(current_password, ctx.reseller.password_hash))) {
        res.status(400).json({ error: 'Current password is incorrect' });
        return;
      }
      if (new_password.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters' });
        return;
      }
      const password_hash = await hashPassword(new_password);
      await db.updateReseller(ctx.reseller.id, ctx.panel.id, { password_hash });
      await db.addActivityLog({
        panel_id: ctx.panel.id,
        actor: ctx.reseller.username,
        actor_role: 'reseller',
        action: 'UPDATE_PASSWORD',
        detail: 'Reseller updated account password',
      });
      res.json({ ok: true });
      return;
    }

    const staff = ctx.staff!;
    const patch: { display_name?: string; password_hash?: string } = {};
    if (typeof display_name === 'string' && display_name.trim()) {
      patch.display_name = display_name.trim().slice(0, 48);
    }
    if (new_password) {
      if (!current_password || !(await verifyPassword(current_password, staff.password_hash))) {
        res.status(400).json({ error: 'Current password is incorrect' });
        return;
      }
      if (new_password.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters' });
        return;
      }
      patch.password_hash = await hashPassword(new_password);
    }
    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: 'No changes provided' });
      return;
    }

    const updated = await db.updateStaff(staff.id, patch);
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: staff.username,
      actor_role: staff.role,
      action: 'UPDATE_PROFILE',
      detail: 'Updated profile settings',
    });
    res.json({
      ok: true,
      display_name: updated?.display_name || staff.username,
    });
  } catch {
    res.status(500).json({ error: 'Failed to update profile' });
  }
});
