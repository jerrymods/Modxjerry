import crypto from 'node:crypto';

const ephemeralJwtSecret = crypto.randomBytes(32).toString('hex');
const ephemeralLicenseSecret = crypto.randomBytes(32).toString('hex');
const ephemeralIpSalt = crypto.randomBytes(32).toString('hex');

export function getJwtSecret(): string {
  return process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : ephemeralJwtSecret;
}

export function getLicenseSigningSecret(): string {
  return process.env.LICENSE_SIGNING_SECRET && process.env.LICENSE_SIGNING_SECRET.trim().length >= 16
    ? process.env.LICENSE_SIGNING_SECRET.trim()
    : ephemeralLicenseSecret;
}

export function getIpHashSalt(): string {
  return process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length > 0
    ? `ip-salt:${process.env.JWT_SECRET.trim()}`
    : ephemeralIpSalt;
}

function stripQuotes(val: string): string {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getSupabaseConfig(): { url: string; serviceKey: string } | null {
  const rawUrl = process.env.SUPABASE_URL;
  const rawKey = process.env.SUPABASE_SERVICE_KEY;
  if (!rawUrl || !rawKey) return null;

  const url = stripQuotes(rawUrl);
  const serviceKey = stripQuotes(rawKey);
  if (!url || !serviceKey || serviceKey.length <= 20) return null;

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    if (
      parsed.hostname === 'your-project.supabase.co' ||
      parsed.hostname === 'example.supabase.co'
    ) {
      return null;
    }
    return { url: parsed.origin, serviceKey };
  } catch {
    return null;
  }
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function getEnvOwnerCredentials(): { username: string; password: string } | null {
  const username = process.env.OWNER_USERNAME?.trim().toLowerCase();
  const password = process.env.OWNER_PASSWORD;
  if (!username || !password) return null;
  return { username, password };
}
