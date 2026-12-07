import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';
import { AUTH_COOKIE_NAME, verifyAuthJwt, verifyCsrfOriginOrHeader } from './security.ts';
import type { PanelRecord, ResellerRecord, StaffRecord } from './types.ts';

export interface AuthenticatedContext {
  role: 'owner' | 'admin' | 'reseller';
  staff?: StaffRecord;
  reseller?: ResellerRecord;
  panel: PanelRecord;
  permittedPanelIds: string[];
}

declare global {
  namespace Express {
    interface Request {
      authContext?: AuthenticatedContext;
    }
  }
}

function getCookieToken(req: Request): string | null {
  const cookies = req.cookies as Record<string, string> | undefined;
  if (cookies && typeof cookies[AUTH_COOKIE_NAME] === 'string') {
    return cookies[AUTH_COOKIE_NAME];
  }
  const raw = req.headers.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === AUTH_COOKIE_NAME) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!verifyCsrfOriginOrHeader(req)) {
    res.status(403).json({ error: 'Invalid request origin or missing CSRF header' });
    return;
  }

  const token = getCookieToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const payload = verifyAuthJwt(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }

  const requestedPanelId =
    (req.headers['x-panel-id'] as string | undefined)?.trim() ||
    (typeof req.query.panel_id === 'string' ? req.query.panel_id.trim() : undefined);

  if (payload.role === 'reseller') {
    const reseller = await db.getResellerById(payload.sub);
    if (!reseller || reseller.status === 'blocked') {
      res.status(403).json({ error: 'Reseller account is unavailable or blocked' });
      return;
    }
    const panel = await db.getPanelById(reseller.panel_id);
    if (!panel || panel.status !== 'active') {
      res.status(403).json({ error: 'Assigned panel is disabled or unavailable' });
      return;
    }
    if (requestedPanelId && requestedPanelId !== reseller.panel_id) {
      res.status(403).json({ error: 'Cross-panel access denied' });
      return;
    }
    req.authContext = {
      role: 'reseller',
      reseller,
      panel,
      permittedPanelIds: [panel.id],
    };
    next();
    return;
  }

  const staff = await db.getStaffById(payload.sub);
  if (!staff || staff.status === 'blocked') {
    res.status(403).json({ error: 'Staff account is unavailable or blocked' });
    return;
  }

  const allPanels = await db.listPanels();
  if (staff.role === 'owner') {
    const permittedPanelIds = allPanels.map((p) => p.id);
    const targetId = requestedPanelId || payload.panel_id;
    const chosen =
      (targetId ? allPanels.find((p) => p.id === targetId) : undefined) ||
      allPanels.find((p) => p.is_default) ||
      allPanels[0];
    if (!chosen) {
      res.status(404).json({ error: 'No panels configured' });
      return;
    }
    req.authContext = {
      role: 'owner',
      staff,
      panel: chosen,
      permittedPanelIds,
    };
    next();
    return;
  }

  // Admin: strictly limited to explicitly assigned panels
  const memberships = await db.listMembershipsForStaff(staff.id);
  const assignedIds = new Set(memberships.map((m) => m.panel_id));
  const permittedPanels = allPanels.filter((p) => assignedIds.has(p.id));
  if (permittedPanels.length === 0) {
    res.status(403).json({ error: 'No panels assigned to this admin account' });
    return;
  }

  const targetId = requestedPanelId || payload.panel_id;
  if (targetId && !assignedIds.has(targetId)) {
    res.status(403).json({ error: 'Access denied for the requested panel' });
    return;
  }

  const chosen =
    (targetId ? permittedPanels.find((p) => p.id === targetId) : undefined) ||
    permittedPanels.find((p) => p.status === 'active') ||
    permittedPanels[0];

  if (chosen.status !== 'active') {
    res.status(403).json({ error: 'Selected panel is disabled' });
    return;
  }

  req.authContext = {
    role: 'admin',
    staff,
    panel: chosen,
    permittedPanelIds: permittedPanels.map((p) => p.id),
  };
  next();
}

export function requireStaff(req: Request, res: Response, next: NextFunction): void {
  const ctx = req.authContext;
  if (!ctx || (ctx.role !== 'owner' && ctx.role !== 'admin')) {
    res.status(403).json({ error: 'Staff authorization required' });
    return;
  }
  next();
}

export function requireOwner(req: Request, res: Response, next: NextFunction): void {
  const ctx = req.authContext;
  if (!ctx || ctx.role !== 'owner') {
    res.status(403).json({ error: 'Owner authorization required' });
    return;
  }
  next();
}
