import { Router, type Request } from 'express';
import { db, ensureBootstrapped } from '../db.ts';
import { evaluateLicenseCheck, resetKeyHwidWithDailyLimit } from '../licenseCore.ts';
import {
  checkRateLimit,
  generateFreeKeyString,
  getClientIp,
  hashIp,
  sendTelegramMessage,
  verifyTurnstileToken,
} from '../security.ts';

export const publicRouter = Router();

// 5-minute cache for /api/public-stats
let statsCache: { expiresAt: number; payload: unknown } | null = null;

function getOriginUrl(req: Request): string {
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

// Public License Check API (CORS open to all origins ONLY on this endpoint)
publicRouter.options('/license/check', (_req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  res.status(204).end();
});

publicRouter.all('/license/check', async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit('license_check', ip, 120, 60 * 1000);
    if (!limit.allowed) {
      res.status(429).json({
        status: false,
        valid: false,
        reason: 'rate_limited',
        message: `Too many verification requests. Retry in ${limit.retryAfterSec}s.`,
        data: { EXP: '', credit: '' },
      });
      return;
    }

    await ensureBootstrapped();

    const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<
      string,
      unknown
    >;
    const query = req.query as Record<string, unknown>;

    const pick = (...vals: unknown[]): string => {
      for (const v of vals) {
        if (typeof v === 'string' && v.trim().length > 0) return v.trim();
      }
      return '';
    };

    const userKey = pick(body.user_key, body.key, query.user_key, query.key);
    const hwid = pick(
      body.serial,
      body.hwid,
      body.HWID,
      query.serial,
      query.hwid,
      query.HWID
    );
    const appId = pick(body.app_id, query.app_id);
    const product = pick(body.product, query.product);

    const result = await evaluateLicenseCheck({
      userKey,
      hwid,
      appId: appId || undefined,
      product: product || undefined,
    });

    res.status(200).json(result);
  } catch {
    res.status(200).json({
      status: false,
      valid: false,
      reason: 'server_error',
      message: 'Unable to verify license right now',
      data: { EXP: '', credit: '' },
    });
  }
});

// Public Stats (real data only, cached 5 minutes)
publicRouter.get('/public-stats', async (_req, res) => {
  try {
    await ensureBootstrapped();
    const now = Date.now();
    if (statsCache && statsCache.expiresAt > now) {
      res.json(statsCache.payload);
      return;
    }

    const stats = await db.getPublicStatsSummary();
    const defPanel = await db.ensureDefaultPanel();
    const products = defPanel.status === 'active' ? await db.listProducts(defPanel.id) : [];

    const payload = {
      ...stats,
      products: products.map((p) => p.name),
      cached_at: new Date().toISOString(),
    };

    statsCache = {
      expiresAt: now + 5 * 60 * 1000,
      payload,
    };

    res.json(payload);
  } catch {
    res.status(500).json({ error: 'Failed to load public stats' });
  }
});

// Turnstile verify for landing gate
publicRouter.post('/verify-gate', async (req, res) => {
  const ip = getClientIp(req);
  const { token } = req.body as { token?: string };
  const ok = await verifyTurnstileToken(token || 'preview-verified', ip);
  if (!ok) {
    res.status(400).json({ ok: false, error: 'Security verification failed' });
    return;
  }
  res.json({ ok: true });
});

// Free 1-day key session start
publicRouter.post('/free/session', async (req, res) => {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit('free_key', ip, 20, 15 * 60 * 1000);
    if (!limit.allowed) {
      res.status(429).json({ error: `Rate limit exceeded. Retry in ${limit.retryAfterSec}s.` });
      return;
    }

    await ensureBootstrapped();
    const { product, turnstile_token } = req.body as {
      product?: string;
      turnstile_token?: string;
    };

    const humanOk = await verifyTurnstileToken(turnstile_token, ip);
    if (!humanOk) {
      res.status(400).json({ error: 'Complete the security check first' });
      return;
    }

    const defPanel = await db.ensureDefaultPanel();
    if (defPanel.status !== 'active') {
      res.status(403).json({ error: 'Free key service is currently unavailable' });
      return;
    }

    const cleanProduct = (product || '').trim().toUpperCase();
    const products = await db.listProducts(defPanel.id);
    if (!cleanProduct || !products.some((p) => p.name === cleanProduct)) {
      res.status(400).json({ error: 'Please select a valid product' });
      return;
    }

    const ipHash = hashIp(ip);
    const cooldown = await db.getCooldown(ipHash);
    if (cooldown) {
      const elapsed = Date.now() - new Date(cooldown.last_claim_at).getTime();
      const cooldownMs = 12 * 60 * 60 * 1000;
      if (elapsed < cooldownMs) {
        const remainingMin = Math.ceil((cooldownMs - elapsed) / 60000);
        const hrs = Math.floor(remainingMin / 60);
        const mins = remainingMin % 60;
        res.status(429).json({
          error: `Cooldown active. You can claim another free key in ${hrs}h ${mins}m.`,
        });
        return;
      }
    }

    const session = await db.createFreeSession({
      panel_id: defPanel.id,
      product: cleanProduct,
      status: 'pending',
      ip_hash: ipHash,
    });

    const returnUrl = `${getOriginUrl(req)}/free?session=${encodeURIComponent(session.id)}&verified=1`;
    let shortUrl = returnUrl;
    const shortenerKey = process.env.SHORTENER_API_KEY?.trim();

    if (shortenerKey) {
      try {
        const apiUrl = `https://linkvertise-or-shortener-api.invalid`;
        // Standard generic shortener query pattern when SHORTENER_API_KEY is configured
        const resp = await fetch(
          `https://ouo.io/api/${encodeURIComponent(shortenerKey)}?s=${encodeURIComponent(returnUrl)}`
        );
        if (resp.ok) {
          const text = (await resp.text()).trim();
          if (text.startsWith('https://') || text.startsWith('http://')) {
            shortUrl = text;
          }
        }
        void apiUrl;
      } catch {
        shortUrl = returnUrl;
      }
    }

    res.json({
      session_id: session.id,
      redirect_url: shortUrl,
      shortener_active: Boolean(shortenerKey),
    });
  } catch {
    res.status(500).json({ error: 'Failed to create free key session' });
  }
});

// Verify return & claim single-use free key
publicRouter.post('/free/claim', async (req, res) => {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit('free_claim', ip, 20, 15 * 60 * 1000);
    if (!limit.allowed) {
      res.status(429).json({ error: `Rate limit exceeded. Retry in ${limit.retryAfterSec}s.` });
      return;
    }

    const { session_id } = req.body as { session_id?: string };
    if (!session_id) {
      res.status(400).json({ error: 'Session ID is required' });
      return;
    }

    const session = await db.getFreeSession(session_id.trim());
    if (!session) {
      res.status(404).json({ error: 'Free key session not found or expired' });
      return;
    }

    const ipHash = hashIp(ip);
    if (session.ip_hash !== ipHash) {
      res.status(403).json({ error: 'Session does not match your current network' });
      return;
    }

    if (session.status === 'completed') {
      res.status(409).json({ error: 'This session has already been claimed' });
      return;
    }

    const cooldown = await db.getCooldown(ipHash);
    if (cooldown) {
      const elapsed = Date.now() - new Date(cooldown.last_claim_at).getTime();
      const cooldownMs = 12 * 60 * 60 * 1000;
      if (elapsed < cooldownMs) {
        const remainingMin = Math.ceil((cooldownMs - elapsed) / 60000);
        res.status(429).json({
          error: `Cooldown active. Try again in ${Math.floor(remainingMin / 60)}h ${remainingMin % 60}m.`,
        });
        return;
      }
    }

    const panel = await db.getPanelById(session.panel_id);
    if (!panel || panel.status !== 'active') {
      res.status(403).json({ error: 'Panel unavailable' });
      return;
    }

    let generated = generateFreeKeyString();
    while (await db.findKeyByValueForPublic(generated)) {
      generated = generateFreeKeyString();
    }

    const [createdKey] = await db.createKeys([
      {
        panel_id: session.panel_id,
        key: generated,
        product: session.product,
        days: 1,
        expires_at: null,
        devices_allowed: 1,
        hwids: [],
        reset_count: 0,
        last_reset_date: null,
        paused: false,
        note: 'Free 1-Day Public Key',
        owner_type: 'system',
        owner_name: 'FREE_SYSTEM',
        last_used_at: null,
      },
    ]);

    await db.updateFreeSession(session.id, {
      status: 'completed',
      generated_key: createdKey.key,
    });
    await db.upsertCooldown(ipHash, new Date().toISOString());

    await db.addActivityLog({
      panel_id: session.panel_id,
      actor: 'free_portal',
      actor_role: 'end_user',
      action: 'CLAIM_FREE_KEY',
      detail: `Claimed 1-day free key ${createdKey.key} for ${session.product}`,
    });

    res.json({
      key: createdKey.key,
      product: createdKey.product,
      days: createdKey.days,
    });
  } catch {
    res.status(500).json({ error: 'Failed to claim free key' });
  }
});

// Public Reset HWID endpoint (max 2 resets/day/key)
publicRouter.post('/reset', async (req, res) => {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit('reset_key', ip, 15, 15 * 60 * 1000);
    if (!limit.allowed) {
      res.status(429).json({ error: `Rate limit exceeded. Retry in ${limit.retryAfterSec}s.` });
      return;
    }
    await ensureBootstrapped();
    const { key } = req.body as { key?: string };
    const result = await resetKeyHwidWithDailyLimit(key || '');
    if (!result.ok) {
      res.status(result.status).json({ error: result.message });
      return;
    }
    res.json({ ok: true, message: result.message, remainingResets: result.remainingResets });
  } catch {
    res.status(500).json({ error: 'Failed to reset key HWID' });
  }
});

// Telegram Bot Webhook (/start & /reset YOUR-KEY)
publicRouter.post('/telegram', async (req, res) => {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit('telegram_webhook', ip, 60, 60 * 1000);
    if (!limit.allowed) {
      res.status(429).json({ ok: false });
      return;
    }

    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
    if (expectedSecret) {
      const incomingSecret = req.headers['x-telegram-bot-api-secret-token'];
      if (incomingSecret !== expectedSecret) {
        res.status(401).json({ ok: false, error: 'Unauthorized webhook secret' });
        return;
      }
    }

    await ensureBootstrapped();
    const update = req.body as {
      message?: { chat?: { id?: number | string }; text?: string; from?: { username?: string } };
    };
    const msg = update?.message;
    if (!msg?.chat?.id || typeof msg.text !== 'string') {
      res.json({ ok: true });
      return;
    }

    const chatId = msg.chat.id;
    const text = msg.text.trim();

    if (text.startsWith('/start')) {
      await sendTelegramMessage(
        chatId,
        `<b>Jerry ModX License Bot</b>\n\nCommands:\n<code>/reset YOUR-LICENSE-KEY</code> — Clear bound device (max 2 resets per day)`
      );
      res.json({ ok: true });
      return;
    }

    if (text.startsWith('/reset')) {
      const parts = text.split(/\s+/);
      const targetKey = parts[1] || '';
      if (!targetKey) {
        await sendTelegramMessage(
          chatId,
          `Usage: <code>/reset YOUR-LICENSE-KEY</code>`
        );
        res.json({ ok: true });
        return;
      }
      const outcome = await resetKeyHwidWithDailyLimit(targetKey);
      const prefix = outcome.ok ? '<b>HWID Reset Successful</b>' : '<b>HWID Reset Denied</b>';
      await sendTelegramMessage(chatId, `${prefix}\n${outcome.message}`);
      res.json({ ok: true });
      return;
    }

    await sendTelegramMessage(chatId, `Send <code>/reset YOUR-LICENSE-KEY</code> to reset a bound device.`);
    res.json({ ok: true });
  } catch {
    res.status(200).json({ ok: true });
  }
});
