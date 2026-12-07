# Jerry ModX — License Key Management System

Multi-panel licensing console with HWID protection, reseller credit controls, Sketchware/Android integration generator, hosted WebView resource versioning, public free-key / HWID-reset portals, and Telegram bot support.

## Features

- **Multi-Panel Architecture**: Owner can create isolated licensing panels (`panels` + `panel_memberships`), assign admins to specific panels, and switch panels from the top bar.
- **Role-Based Access**: Owner, Admin (restricted to assigned panels and allowed products), Reseller (credits, max days, device lock), and End User (no login).
- **License Check API (`/api/license/check`)**: Supports JSON, form-encoded, and query parameters (`user_key`/`key`, `serial`/`hwid`/`HWID`, optional `app_id` and `product`), automatic first-login countdown activation, HWID binding, HMAC-SHA256 signed response token, and CORS enabled only on this endpoint.
- **Sketchware / Android App Integration**: Configure Android apps, test live `/api/license/check` responses (staff-only), generate Sketchware RequestNetwork & Java snippets with persistent installation UUID, download a server-generated integration ZIP, and host versioned HTML/CSS/JS/JSON/image resources with rollback and safe WebView setup guides.
- **Public Portals & Telegram Bot**: `/free` (1-day key with Turnstile + link-shortener + 12h IP-hash cooldown), `/reset` (2 resets/day/key), `/api/telegram` webhook (`/start`, `/reset <KEY>`), and `/api/public-stats` (5-min cached real metrics).

## Setup & Deployment (Supabase + Vercel)

1. **Create a Supabase Project**
   - Create a new project in [Supabase](https://supabase.com).
   - Optionally create a private Storage bucket named `panel-resources` for uploaded resource files (if omitted, resource contents are stored safely in `resource_versions`).

2. **Run `supabase/schema.sql`**
   - Open the Supabase **SQL Editor**, paste the contents of `supabase/schema.sql`, and execute it.
   - All tables have Row Level Security (RLS) enabled with zero public policies; all access happens server-side using `SUPABASE_SERVICE_KEY`.

3. **Configure Environment Variables**
   - Copy `.env.example` to `.env` for local development or add them in **Vercel Project Settings -> Environment Variables**:
     - `SUPABASE_URL`
     - `SUPABASE_SERVICE_KEY`
     - `JWT_SECRET`
     - `LICENSE_SIGNING_SECRET`
     - `OWNER_USERNAME`
     - `OWNER_PASSWORD`
     - `TURNSTILE_SECRET` & `VITE_TURNSTILE_SITEKEY` (optional)
     - `SHORTENER_API_KEY` (optional)
     - `TELEGRAM_BOT_TOKEN` & `TELEGRAM_WEBHOOK_SECRET` (optional)
     - `APP_URL` (your deployed HTTPS URL)

4. **Run the Owner Seed**
   ```bash
   npm install
   npm run seed
   ```
   *(If `OWNER_USERNAME`/`OWNER_PASSWORD` are not set in preview mode, visit `/admin` to complete the one-time Initial Owner Setup form.)*

5. **Deploy to Vercel**
   - Connect your repository to Vercel and deploy (`vercel.json` automatically routes `/api/*` to `api/index.ts` and serves the built SPA from `dist/`).

6. **Set the Telegram Webhook URL**
   ```bash
   curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url":"https://your-domain.vercel.app/api/telegram","secret_token":"<TELEGRAM_WEBHOOK_SECRET>"}'
   ```

## Verification Checklist After Setup

- **Phase 1**: Create an app in **App Integration** linked to a product, copy the `/api/license/check` payload, test with a valid key + UUID, verify mismatched product rejection when app binding is enabled, and confirm zero secrets appear in generated snippets or responses.
- **Phase 2**: Create a reseller with credits & max days, generate keys as reseller, inspect the downloaded Sketchware ZIP, and verify `/api/license/check` handles valid, paused, expired, and device-limit states.
- **Phase 3**: Create a hosted HTML resource, preview it, verify JavaScript remains off unless explicitly opted in, roll back to a prior version, and test `/free`, `/reset`, and `/api/public-stats`.
- **Multi-Panel**: Create a second panel, verify products/keys/resources are isolated between panels, assign an admin to one panel only, and confirm disabled panels reject API calls.
