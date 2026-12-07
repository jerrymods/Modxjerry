import { db } from './db.ts';
import { sendTelegramMessage, signLicenseToken } from './security.ts';

export interface LicenseCheckInput {
  userKey: string;
  hwid: string;
  appId?: string;
  product?: string;
}

export interface LicenseCheckResult {
  status: boolean;
  valid: boolean;
  reason: string;
  message: string;
  data: {
    EXP: string;
    credit: string;
    product?: string;
    panel?: string;
    token?: string;
  };
}

function formatReadableExp(expiresAt: string | null, days: number): string {
  if (days === 0 || !expiresAt) return 'Lifetime';
  const d = new Date(expiresAt);
  if (Number.isNaN(d.getTime())) return 'Lifetime';
  return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export async function evaluateLicenseCheck(input: LicenseCheckInput): Promise<LicenseCheckResult> {
  const cleanKey = (input.userKey || '').trim().toUpperCase();
  const cleanHwid = (input.hwid || '').trim();
  const cleanAppId = (input.appId || '').trim();
  const cleanProduct = (input.product || '').trim().toUpperCase();

  if (!cleanKey) {
    return {
      status: false,
      valid: false,
      reason: 'missing_key',
      message: 'License key is required',
      data: { EXP: '', credit: '' },
    };
  }

  if (!cleanHwid) {
    return {
      status: false,
      valid: false,
      reason: 'missing_hwid',
      message: 'Device / installation ID is required',
      data: { EXP: '', credit: '' },
    };
  }

  let targetPanelId: string | null = null;
  let boundProduct: string | null = null;
  let boundPanelSlug: string | null = null;

  if (cleanAppId) {
    const app = await db.getAppConfigById(cleanAppId);
    if (!app) {
      return {
        status: false,
        valid: false,
        reason: 'invalid_app',
        message: 'Unknown app configuration',
        data: { EXP: '', credit: '' },
      };
    }
    const panel = await db.getPanelById(app.panel_id);
    if (!panel || panel.status !== 'active') {
      return {
        status: false,
        valid: false,
        reason: 'panel_disabled',
        message: 'Licensing panel is disabled',
        data: { EXP: '', credit: '' },
      };
    }
    if (!app.enabled) {
      return {
        status: false,
        valid: false,
        reason: 'app_disabled',
        message: 'This application integration is currently disabled',
        data: { EXP: '', credit: '' },
      };
    }
    if (cleanProduct && cleanProduct !== app.product.toUpperCase()) {
      return {
        status: false,
        valid: false,
        reason: 'product_mismatch',
        message: 'Requested product does not match configured application',
        data: { EXP: '', credit: '' },
      };
    }
    targetPanelId = app.panel_id;
    boundProduct = app.product.toUpperCase();
    boundPanelSlug = panel.slug;
  }

  const keyRec = targetPanelId
    ? await db.findKeyByValueInPanel(cleanKey, targetPanelId)
    : await db.findKeyByValueForPublic(cleanKey);

  if (!keyRec) {
    return {
      status: false,
      valid: false,
      reason: 'invalid_key',
      message: 'Invalid or unrecognized license key',
      data: { EXP: '', credit: '' },
    };
  }

  const panel = await db.getPanelById(keyRec.panel_id);
  if (!panel || panel.status !== 'active') {
    return {
      status: false,
      valid: false,
      reason: 'panel_disabled',
      message: 'Licensing panel is currently disabled',
      data: { EXP: '', credit: '' },
    };
  }
  boundPanelSlug = panel.slug;

  const settings = await db.getPanelSettings(panel.id);
  if (!cleanAppId && settings.strict_app_binding) {
    return {
      status: false,
      valid: false,
      reason: 'app_binding_required',
      message: 'App binding is enabled. A valid app_id is required.',
      data: { EXP: '', credit: '' },
    };
  }

  if (boundProduct && keyRec.product.toUpperCase() !== boundProduct) {
    return {
      status: false,
      valid: false,
      reason: 'product_mismatch',
      message: `License key is not valid for product ${boundProduct}`,
      data: { EXP: '', credit: keyRec.owner_name },
    };
  }

  if (!boundProduct && cleanProduct && keyRec.product.toUpperCase() !== cleanProduct) {
    return {
      status: false,
      valid: false,
      reason: 'product_mismatch',
      message: `License key does not match product ${cleanProduct}`,
      data: { EXP: '', credit: keyRec.owner_name },
    };
  }

  if (keyRec.paused) {
    return {
      status: false,
      valid: false,
      reason: 'paused',
      message: 'License key is currently paused',
      data: { EXP: formatReadableExp(keyRec.expires_at, keyRec.days), credit: keyRec.owner_name },
    };
  }

  const now = new Date();
  let expiresAt = keyRec.expires_at;

  // First login starts countdown if duration > 0
  if (!expiresAt && keyRec.days > 0) {
    expiresAt = new Date(now.getTime() + keyRec.days * 86400000).toISOString();
  }

  if (expiresAt && new Date(expiresAt).getTime() <= now.getTime()) {
    return {
      status: false,
      valid: false,
      reason: 'expired',
      message: 'License key has expired',
      data: { EXP: formatReadableExp(expiresAt, keyRec.days), credit: keyRec.owner_name },
    };
  }

  const currentHwids = Array.isArray(keyRec.hwids) ? [...keyRec.hwids] : [];
  const alreadyBound = currentHwids.includes(cleanHwid);

  if (!alreadyBound) {
    if (keyRec.devices_allowed > 0 && currentHwids.length >= keyRec.devices_allowed) {
      return {
        status: false,
        valid: false,
        reason: 'device_limit',
        message: `Device limit reached (${currentHwids.length}/${keyRec.devices_allowed})`,
        data: { EXP: formatReadableExp(expiresAt, keyRec.days), credit: keyRec.owner_name },
      };
    }
    currentHwids.push(cleanHwid);
  }

  const updated = await db.updateKey(keyRec.id, keyRec.panel_id, {
    expires_at: expiresAt,
    hwids: currentHwids,
    last_used_at: now.toISOString(),
  });

  const expText = formatReadableExp(updated?.expires_at ?? expiresAt, keyRec.days);
  const signedToken = signLicenseToken({
    key: keyRec.key,
    product: keyRec.product,
    hwid: cleanHwid,
    exp: expText,
    panel_id: keyRec.panel_id,
  });

  return {
    status: true,
    valid: true,
    reason: 'ok',
    message: 'License verified successfully',
    data: {
      EXP: expText,
      credit: keyRec.owner_name,
      product: keyRec.product,
      panel: boundPanelSlug,
      token: signedToken,
    },
  };
}

export async function resetKeyHwidWithDailyLimit(
  keyValue: string
): Promise<{ ok: boolean; status: number; message: string; remainingResets?: number }> {
  const cleanKey = keyValue.trim().toUpperCase();
  if (!cleanKey) {
    return { ok: false, status: 400, message: 'License key is required' };
  }

  const keyRec = await db.findKeyByValueForPublic(cleanKey);
  if (!keyRec) {
    return { ok: false, status: 404, message: 'License key not found' };
  }

  const panel = await db.getPanelById(keyRec.panel_id);
  if (!panel || panel.status !== 'active') {
    return { ok: false, status: 403, message: 'Licensing panel is currently disabled' };
  }

  if (keyRec.paused) {
    return { ok: false, status: 403, message: 'Paused keys cannot be reset' };
  }

  const today = new Date().toISOString().slice(0, 10);
  const countToday = keyRec.last_reset_date === today ? keyRec.reset_count : 0;
  if (countToday >= 2) {
    return {
      ok: false,
      status: 429,
      message: 'Daily reset limit reached (max 2 resets per key per day)',
    };
  }

  const nextCount = countToday + 1;
  await db.updateKey(keyRec.id, keyRec.panel_id, {
    hwids: [],
    reset_count: nextCount,
    last_reset_date: today,
  });

  await db.addActivityLog({
    panel_id: keyRec.panel_id,
    actor: 'public_reset',
    actor_role: 'end_user',
    action: 'PUBLIC_RESET_HWID',
    detail: `Reset HWID for key ${keyRec.key} (${nextCount}/2 today)`,
  });

  const settings = await db.getPanelSettings(keyRec.panel_id);
  if (settings.telegram_enabled && settings.telegram_notify_reset && settings.telegram_chat_id) {
    await sendTelegramMessage(
      settings.telegram_chat_id,
      `<b>HWID Reset</b>\nPanel: ${panel.name}\nKey: <code>${keyRec.key}</code>\nResets Today: ${nextCount}/2`
    );
  }

  return {
    ok: true,
    status: 200,
    message: `Bound devices cleared for ${keyRec.key}. Remaining resets today: ${2 - nextCount}.`,
    remainingResets: 2 - nextCount,
  };
}
