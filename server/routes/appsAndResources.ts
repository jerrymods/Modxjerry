import { Router, type Request } from 'express';
import { db } from '../db.ts';
import { requireAuth, requireStaff } from '../authMiddleware.ts';
import { evaluateLicenseCheck } from '../licenseCore.ts';
import { sanitizeSlug } from '../security.ts';
import { buildSketchwareIntegration, generateIntegrationZipBuffer } from '../sketchwareGenerator.ts';
import type { ResourceType } from '../types.ts';

export const appsRouter = Router();
export const resourcesPublicRouter = Router();

function getBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  const proto =
    (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0].trim() ||
    req.protocol ||
    'https';
  const host =
    (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0].trim() ||
    req.headers.host ||
    'localhost:3000';
  return `${proto}://${host}`;
}

function getMimeType(type: ResourceType): string {
  switch (type) {
    case 'HTML':
      return 'text/html; charset=utf-8';
    case 'CSS':
      return 'text/css; charset=utf-8';
    case 'JS':
      return 'application/javascript; charset=utf-8';
    case 'JSON':
      return 'application/json; charset=utf-8';
    case 'image':
      return 'image/png';
  }
}

// Public HTTPS Resource Loader Endpoint (panel + resource enabled check)
resourcesPublicRouter.get('/serve/:panelSlug/:resourceSlug', async (req, res) => {
  try {
    const panelSlug = sanitizeSlug(req.params.panelSlug);
    const resourceSlug = sanitizeSlug(req.params.resourceSlug);
    const panel = await db.getPanelBySlug(panelSlug);
    if (!panel || panel.status !== 'active') {
      res.status(404).type('text/plain').send('Resource unavailable');
      return;
    }

    const resource = await db.getResourceBySlug(panel.id, resourceSlug);
    if (!resource || !resource.enabled) {
      res.status(404).type('text/plain').send('Resource not found or disabled');
      return;
    }

    const requestedVer = req.query.v ? Number(req.query.v) : resource.current_version;
    const versionNum = Number.isFinite(requestedVer) && requestedVer > 0 ? requestedVer : resource.current_version;
    const version = await db.getResourceVersion(resource.id, panel.id, versionNum);

    if (!version || version.content === null) {
      res.status(404).type('text/plain').send('Resource version not found');
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');

    if (resource.resource_type === 'HTML') {
      const csp = resource.allow_js
        ? "default-src 'self' https: data:; script-src 'unsafe-inline'; style-src 'unsafe-inline' https:; object-src 'none'; base-uri 'none';"
        : "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; font-src https: data:; script-src 'none'; object-src 'none'; base-uri 'none';";
      res.setHeader('Content-Security-Policy', csp);
    }

    if (resource.resource_type === 'image' && version.content.startsWith('data:')) {
      const match = /^data:([^;]+);base64,(.+)$/.exec(version.content);
      if (match) {
        res.setHeader('Content-Type', match[1]);
        res.send(Buffer.from(match[2], 'base64'));
        return;
      }
    }

    res.setHeader('Content-Type', version.mime_type || getMimeType(resource.resource_type));
    res.send(version.content);
  } catch {
    res.status(500).type('text/plain').send('Unable to load resource');
  }
});

// Staff-authenticated App Integration & Resource routes
appsRouter.use(requireAuth, requireStaff);

appsRouter.get('/apps', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const apps = await db.listAppConfigs(ctx.panel.id);
    res.json({ apps });
  } catch {
    res.status(500).json({ error: 'Failed to load app configurations' });
  }
});

appsRouter.post('/apps', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const {
      app_name,
      package_name,
      product,
      app_version,
      icon_url,
      resource_base_url,
      strict_app_binding,
      enabled,
    } = req.body as {
      app_name?: string;
      package_name?: string;
      product?: string;
      app_version?: string;
      icon_url?: string;
      resource_base_url?: string;
      strict_app_binding?: boolean;
      enabled?: boolean;
    };

    const cleanName = (app_name || '').trim();
    const cleanPkg = (package_name || '').trim();
    const cleanProduct = (product || '').trim().toUpperCase();

    if (!cleanName || !/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(cleanPkg)) {
      res.status(400).json({ error: 'Valid app name and Android package name (e.g. com.jerry.modx) are required' });
      return;
    }

    const panelProducts = await db.listProducts(ctx.panel.id);
    if (!panelProducts.some((p) => p.name === cleanProduct)) {
      res.status(400).json({ error: 'Linked product does not exist in this panel' });
      return;
    }

    if (
      ctx.role === 'admin' &&
      ctx.staff &&
      ctx.staff.allowed_products.length > 0 &&
      !ctx.staff.allowed_products.map((p) => p.toUpperCase()).includes(cleanProduct)
    ) {
      res.status(403).json({ error: 'You are not allowed to configure apps for this product' });
      return;
    }

    const safeIcon = icon_url && /^https?:\/\//i.test(icon_url.trim()) ? icon_url.trim().slice(0, 400) : null;
    const safeResBase =
      resource_base_url && /^https?:\/\//i.test(resource_base_url.trim())
        ? resource_base_url.trim().slice(0, 400)
        : null;

    const app = await db.createAppConfig({
      panel_id: ctx.panel.id,
      app_name: cleanName.slice(0, 80),
      package_name: cleanPkg.slice(0, 120),
      product: cleanProduct,
      app_version: (app_version || '1.0.0').trim().slice(0, 24),
      icon_url: safeIcon,
      resource_base_url: safeResBase,
      strict_app_binding: Boolean(strict_app_binding),
      enabled: enabled !== false,
      created_by: ctx.staff!.username,
    });

    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: ctx.role,
      action: 'CREATE_APP',
      detail: `Created app config ${app.app_name} (${app.package_name}) -> ${app.product}`,
    });

    res.status(201).json({ app });
  } catch {
    res.status(500).json({ error: 'Failed to create app configuration' });
  }
});

appsRouter.patch('/apps/:id', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = req.params.id as string;
    const existing = await db.getAppConfigById(id);
    if (!existing || existing.panel_id !== ctx.panel.id) {
      res.status(404).json({ error: 'App configuration not found' });
      return;
    }

    const {
      app_name,
      package_name,
      product,
      app_version,
      icon_url,
      resource_base_url,
      strict_app_binding,
      enabled,
    } = req.body as {
      app_name?: string;
      package_name?: string;
      product?: string;
      app_version?: string;
      icon_url?: string | null;
      resource_base_url?: string | null;
      strict_app_binding?: boolean;
      enabled?: boolean;
    };

    const patch: Record<string, unknown> = {};
    if (typeof app_name === 'string' && app_name.trim()) patch.app_name = app_name.trim().slice(0, 80);
    if (
      typeof package_name === 'string' &&
      /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(package_name.trim())
    ) {
      patch.package_name = package_name.trim().slice(0, 120);
    }
    if (typeof product === 'string' && product.trim()) {
      const cleanProd = product.trim().toUpperCase();
      const panelProducts = await db.listProducts(ctx.panel.id);
      if (!panelProducts.some((p) => p.name === cleanProd)) {
        res.status(400).json({ error: 'Product not found in panel' });
        return;
      }
      patch.product = cleanProd;
    }
    if (typeof app_version === 'string' && app_version.trim()) {
      patch.app_version = app_version.trim().slice(0, 24);
    }
    if (icon_url === null || icon_url === '') patch.icon_url = null;
    else if (typeof icon_url === 'string' && /^https?:\/\//i.test(icon_url.trim())) {
      patch.icon_url = icon_url.trim().slice(0, 400);
    }
    if (resource_base_url === null || resource_base_url === '') patch.resource_base_url = null;
    else if (typeof resource_base_url === 'string' && /^https?:\/\//i.test(resource_base_url.trim())) {
      patch.resource_base_url = resource_base_url.trim().slice(0, 400);
    }
    if (typeof strict_app_binding === 'boolean') patch.strict_app_binding = strict_app_binding;
    if (typeof enabled === 'boolean') patch.enabled = enabled;

    const updated = await db.updateAppConfig(id, ctx.panel.id, patch);
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: ctx.role,
      action: 'UPDATE_APP',
      detail: `Updated app config ${existing.app_name}`,
    });
    res.json({ app: updated });
  } catch {
    res.status(500).json({ error: 'Failed to update app configuration' });
  }
});

appsRouter.delete('/apps/:id', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = req.params.id as string;
    const existing = await db.getAppConfigById(id);
    if (!existing || existing.panel_id !== ctx.panel.id) {
      res.status(404).json({ error: 'App configuration not found' });
      return;
    }
    await db.deleteAppConfig(id, ctx.panel.id);
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: ctx.role,
      action: 'DELETE_APP',
      detail: `Deleted app config ${existing.app_name}`,
    });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete app configuration' });
  }
});

appsRouter.get('/apps/:id/integration', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const app = await db.getAppConfigById(req.params.id as string);
    if (!app || app.panel_id !== ctx.panel.id) {
      res.status(404).json({ error: 'App configuration not found' });
      return;
    }
    const resources = await db.listResources(ctx.panel.id);
    const sampleResource = resources[0] || null;
    const baseUrl = app.resource_base_url || getBaseUrl(req);
    const bundle = buildSketchwareIntegration(app, ctx.panel, baseUrl, sampleResource);
    res.json({ integration: bundle });
  } catch {
    res.status(500).json({ error: 'Failed to generate integration guide' });
  }
});

appsRouter.get('/apps/:id/zip', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const app = await db.getAppConfigById(req.params.id as string);
    if (!app || app.panel_id !== ctx.panel.id) {
      res.status(404).json({ error: 'App configuration not found' });
      return;
    }
    const resources = await db.listResources(ctx.panel.id);
    const baseUrl = app.resource_base_url || getBaseUrl(req);
    const zipBuffer = await generateIntegrationZipBuffer(
      app,
      ctx.panel,
      baseUrl,
      resources[0] || null
    );
    const safeFileName = `${sanitizeSlug(app.app_name) || 'app'}-jerry-modx-integration.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    res.send(zipBuffer);
  } catch {
    res.status(500).json({ error: 'Failed to generate integration ZIP' });
  }
});

appsRouter.post('/apps/:id/test', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const app = await db.getAppConfigById(req.params.id as string);
    if (!app || app.panel_id !== ctx.panel.id) {
      res.status(404).json({ error: 'App configuration not found' });
      return;
    }
    const { user_key, hwid } = req.body as { user_key?: string; hwid?: string };
    const result = await evaluateLicenseCheck({
      userKey: user_key || '',
      hwid: hwid || '',
      appId: app.id,
      product: app.product,
    });
    res.json({ liveResponse: result });
  } catch {
    res.status(500).json({ error: 'Live API test failed' });
  }
});

// --- Hosted HTML / Resource Loader (Panel-scoped) ---
appsRouter.get('/resources', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const resources = await db.listResources(ctx.panel.id);
    const baseUrl = getBaseUrl(req);
    const enriched = await Promise.all(
      resources.map(async (r) => {
        const versions = await db.listResourceVersions(r.id, ctx.panel.id);
        const current = versions.find((v) => v.version === r.current_version) || versions[0] || null;
        return {
          ...r,
          public_url: `${baseUrl}/api/resources/serve/${encodeURIComponent(ctx.panel.slug)}/${encodeURIComponent(r.slug)}`,
          current_content: current?.content ?? '',
          versions: versions.map((v) => ({
            id: v.id,
            version: v.version,
            created_by: v.created_by,
            created_at: v.created_at,
            storage_path: v.storage_path,
          })),
        };
      })
    );
    res.json({ resources: enriched });
  } catch {
    res.status(500).json({ error: 'Failed to load hosted resources' });
  }
});

appsRouter.post('/resources', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const { title, slug, resource_type, content, allow_js, enabled } = req.body as {
      title?: string;
      slug?: string;
      resource_type?: ResourceType;
      content?: string;
      allow_js?: boolean;
      enabled?: boolean;
    };

    const cleanTitle = (title || '').trim();
    const cleanSlug = sanitizeSlug(slug || cleanTitle);
    const validTypes: ResourceType[] = ['HTML', 'CSS', 'JS', 'JSON', 'image'];
    if (!cleanTitle || !cleanSlug || !resource_type || !validTypes.includes(resource_type)) {
      res.status(400).json({ error: 'Title, valid slug, and resource type are required' });
      return;
    }
    if (typeof content !== 'string' || content.length === 0 || content.length > 500000) {
      res.status(400).json({ error: 'Resource content must be between 1 byte and 500KB' });
      return;
    }

    const created = await db.createResourceWithInitialVersion({
      panel_id: ctx.panel.id,
      title: cleanTitle.slice(0, 80),
      slug: cleanSlug,
      resource_type,
      allow_js: Boolean(allow_js),
      enabled: enabled !== false,
      created_by: ctx.staff!.username,
      content,
      mime_type: getMimeType(resource_type),
    });

    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: ctx.role,
      action: 'CREATE_RESOURCE',
      detail: `Created hosted ${resource_type} resource "${cleanTitle}" (${cleanSlug}) v1`,
    });

    res.status(201).json({ resource: created.resource });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    res.status(400).json({
      error: msg.includes('exists') ? 'Resource slug already exists in this panel' : 'Failed to create resource',
    });
  }
});

appsRouter.patch('/resources/:id', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = req.params.id as string;
    const existing = await db.getResourceById(id, ctx.panel.id);
    if (!existing) {
      res.status(404).json({ error: 'Resource not found' });
      return;
    }

    const { title, allow_js, enabled, content } = req.body as {
      title?: string;
      allow_js?: boolean;
      enabled?: boolean;
      content?: string;
    };

    const patch: Record<string, unknown> = {};
    if (typeof title === 'string' && title.trim()) patch.title = title.trim().slice(0, 80);
    if (typeof allow_js === 'boolean') patch.allow_js = allow_js;
    if (typeof enabled === 'boolean') patch.enabled = enabled;

    if (Object.keys(patch).length > 0) {
      await db.updateResource(id, ctx.panel.id, patch);
    }

    if (typeof content === 'string' && content.length > 0) {
      if (content.length > 500000) {
        res.status(400).json({ error: 'Resource content exceeds 500KB limit' });
        return;
      }
      const versions = await db.listResourceVersions(id, ctx.panel.id);
      const maxVersion = versions.reduce((m, v) => Math.max(m, v.version), existing.current_version);
      const nextVersion = maxVersion + 1;
      await db.addResourceVersion({
        resource_id: id,
        panel_id: ctx.panel.id,
        slug: existing.slug,
        version: nextVersion,
        content,
        mime_type: getMimeType(existing.resource_type),
        created_by: ctx.staff!.username,
      });
    }

    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: ctx.role,
      action: 'UPDATE_RESOURCE',
      detail: `Updated resource "${existing.title}"${typeof content === 'string' ? ' (published new version)' : ''}`,
    });

    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to update resource' });
  }
});

appsRouter.post('/resources/:id/rollback', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = req.params.id as string;
    const existing = await db.getResourceById(id, ctx.panel.id);
    if (!existing) {
      res.status(404).json({ error: 'Resource not found' });
      return;
    }
    const targetVersion = Number((req.body as { version?: number }).version);
    const ver = await db.getResourceVersion(id, ctx.panel.id, targetVersion);
    if (!ver) {
      res.status(404).json({ error: 'Requested version not found' });
      return;
    }

    await db.updateResource(id, ctx.panel.id, { current_version: ver.version });
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: ctx.role,
      action: 'ROLLBACK_RESOURCE',
      detail: `Rolled back "${existing.title}" to v${ver.version}`,
    });
    res.json({ ok: true, current_version: ver.version });
  } catch {
    res.status(500).json({ error: 'Failed to rollback resource' });
  }
});

appsRouter.delete('/resources/:id', async (req, res) => {
  try {
    const ctx = req.authContext!;
    const id = req.params.id as string;
    const existing = await db.getResourceById(id, ctx.panel.id);
    if (!existing) {
      res.status(404).json({ error: 'Resource not found' });
      return;
    }
    await db.deleteResource(id, ctx.panel.id);
    await db.addActivityLog({
      panel_id: ctx.panel.id,
      actor: ctx.staff!.username,
      actor_role: ctx.role,
      action: 'DELETE_RESOURCE',
      detail: `Deleted hosted resource "${existing.title}"`,
    });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete resource' });
  }
});
