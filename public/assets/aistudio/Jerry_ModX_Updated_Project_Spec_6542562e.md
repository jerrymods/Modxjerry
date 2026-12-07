Build a **License Key Management Website** called **Jerry ModX** (licensing panel brand: **Jerry ModX**). Use **Next.js 14 (App Router) + TypeScript + Tailwind CSS** for the app, **Supabase (Postgres)** for the database, and make it ready to **deploy on Vercel** (API routes = Vercel serverless functions). Do not use Firebase.

Build it in 3 phases. Finish Phase 1 fully and working before Phase 2 and 3. Keep code simple, with clear file names.

---

## 1. Roles

- **Owner**: full control. Manages admins, resellers, products, all keys, settings.
- **Admin**: manages resellers and keys, only for the products the owner allowed (`allowed_products`). Can be blocked by owner.
- **Reseller**: generates and manages only their own keys. Has credits, a max days limit, allowed products, and is locked to one device (device ID) until an admin resets it.
- **End user**: no login. Uses a key in the Android app, or uses the public pages (free key, reset key).

---

## 2. Supabase database (create SQL in `supabase/schema.sql`)

Use UUID primary keys and `timestamptz` for all dates (no bigint timestamps). Turn on Row Level Security on every table with no public policies. The app talks to Supabase only from server code with the service role key.

- `staff` : id, username (unique, lowercase), password_hash, role ('owner' | 'admin'), status ('active' | 'blocked'), allowed_products text[], device_id, note, created_by, created_at
- `resellers` : id, username (unique), password_hash, email, credits int, max_days int, allowed_products text[], device_id, status, note, created_by, created_at
- `products` : id, name (unique, uppercase)
- `keys` : id, key (unique, uppercase), product, days numeric (0 = lifetime, 0.5 = 12 hours), expires_at timestamptz null (timer starts at first login), devices_allowed int (0 = unlimited), hwids text[] default '{}', reset_count int default 0, last_reset_date date, paused bool, note, owner_type ('staff' | 'reseller' | 'system'), owner_name, created_at, last_used_at
- `free_sessions` : id, product, status ('pending' | 'verified' | 'completed'), ip_hash, generated_key, created_at
- `cooldowns` : ip_hash (primary key), last_claim_at
- `activity_logs` : id, actor, actor_role, action, detail, created_at

Add indexes on `keys.key`, `keys.owner_name`, `keys.product`. Add a seed script to create the first owner from env vars `OWNER_USERNAME` and `OWNER_PASSWORD`.

---

## 3. Security (very important)

- Hash all passwords with **bcrypt**. Never store or return plain passwords.
- Login creates a signed **JWT in an httpOnly, secure cookie**. Every admin / reseller API route checks the JWT and the role before doing anything. No admin API may be open to the public.
- Reseller device lock: first login saves device ID; a different device is denied until admin resets it.
- Rate-limit login, free key, reset key and license check by IP.
- Generate keys with `crypto.randomBytes`, not `Math.random`.
- **No secrets in code.** All secrets go in Vercel environment variables: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `JWT_SECRET`, `OWNER_USERNAME`, `OWNER_PASSWORD`, `TURNSTILE_SECRET`, `NEXT_PUBLIC_TURNSTILE_SITEKEY`, `SHORTENER_API_KEY`, `TELEGRAM_BOT_TOKEN`, `LICENSE_SIGNING_SECRET`. Include a `.env.example` file.
- CORS: only the public license-check endpoint is open to all origins. Everything else is same-origin only.

---

## 4. Phase 1: Core (build first)

**Pages**
- `/` landing page (see UI section)
- `/admin` login + admin/owner panel
- `/reseller` login + reseller panel

**Admin panel pages** (sidebar): Dashboard, Key Manager, Generate Keys, Device Manager, Settings.

- **Dashboard**: 3 stat cards (Total Licenses, Active Keys, Unused Stock), a donut chart (active / unused / expired), a 7-day "keys created" bar or line chart, and recent activity.
- **Key Manager**: searchable, filterable table with columns Key, Duration, Devices (used/allowed), Expires, Countdown, Last Used, Status, Note, Product, Owner, Actions. Actions: copy, pause/resume, reset HWID, edit note, extend days, delete. Bulk select + bulk delete. Export CSV/TXT.
- **Generate Keys**: form with Amount (1-50), Duration in days (decimals allowed, 0 = lifetime), Max devices (0 = unlimited), Assign to (me or a reseller), Product (dropdown), Optional prefix (max 6 chars). Show generated keys in a list with "Copy all" and export.
- **Device Manager**: list of keys with bound devices, remove one device or reset all.
- **Settings**: change my display name/password, owner-only product manager (add/delete products), optional Telegram notification settings saved in DB (not browser localStorage).

**License check API** (used by my Android app): `POST/GET /api/license/check`
- Input (accept JSON, form-encoded, or query): `user_key` or `key`, `serial` or `hwid` or `HWID`.
- Logic: find key (case-insensitive) -> not found / paused / expired checks -> on first login set `expires_at = now + days` (or lifetime) -> if HWID already bound, OK -> else if device limit reached, reject -> else bind the HWID. Update `last_used_at`.
- Response JSON always includes: `status` (bool), `valid` (bool), `reason`, `message`, and `data: { EXP, credit }` where `EXP` is a readable date or "Lifetime" and `credit` is the owner/reseller name. Return HTTP 200 for normal failures (invalid key, expired, device limit) so the app can show the message.
- Optional signed token in `data.token` using HMAC-SHA256 with `LICENSE_SIGNING_SECRET`.

---

## 5. Phase 2: Resellers and Admins

- Owner page **Admins**: create, block/unblock, delete, set `allowed_products`, reset device.
- **Resellers** page (owner + admin): create reseller with username, password, email, credits, max days, allowed products, note. Edit credits, block/unblock, reset device, delete.
- Credits: each generated key costs credits (1 credit per key by default; make cost configurable per duration in Settings). Block generation if credits are not enough or days > max_days.
- **Reseller panel** (`/reseller`): Dashboard, My Keys, Generate Keys, Activity Log, Settings. Only sees own keys and allowed products.
- **End Users** page: keys that are in use (has HWID) with reseller name and last ping.
- **Activity Log** page: saved in `activity_logs` table (not localStorage). Filter by actor and action. Export TXT.

---

## 6. Phase 3: Public features

- `/free` **Free 1-day key**: choose product -> Cloudflare Turnstile check -> create a session -> redirect user through a link-shortener (API key from env) -> user returns -> "Claim key" button -> generates `FREE-1D-XXXX-XXXX-XXXX` key. One key per IP every 12 hours (store a hash of the IP, not the raw IP). Each session can be claimed only once.
- `/reset` **Reset key HWID**: user enters their key -> clears bound devices. Max 2 resets per key per day (use `reset_count` + `last_reset_date`).
- `/api/telegram` **Telegram bot webhook**: `/start` and `/reset YOUR-KEY`, same 2 resets per day rule, nice formatted messages. Verify the Telegram webhook secret.
- `/api/public-stats`: total keys, total resellers, last 8 days chart data (cached 5 min). Show real numbers only (no fake offsets).

---

## 7. UI look (match this style)

**Theme: dark cyber / neon cyan, glassmorphism, clean and fast.**

Colors (CSS variables / Tailwind theme):
- Background `#03060c` (landing), pure black `#000000` (admin panel)
- Card `rgba(13,19,33,0.4)` with `backdrop-filter: blur`, border `rgba(255,255,255,0.08)`; on hover border `rgba(0,243,255,0.4)` and soft cyan glow
- Primary blue `#0066ff`, Cyan `#00f3ff`, Success green `#00ff88`, Danger `#ff3366`, Warning `#ffcc00`
- Text `#f0f6fc`, muted `#a8b8d0`, dim `#557777`

Fonts (Google Fonts): **Orbitron** (logo and big numbers), **Exo 2** (headings, buttons), **Inter** or **Space Grotesk** (body), **Share Tech Mono** / **IBM Plex Mono** (keys, labels, console text).

**Landing page `/`**
1. Short "Verifying secure connection..." screen with spinner, logo and Cloudflare Turnstile, then unlock the site.
2. Sticky glass navbar: logo "Jerry **ModX**" (Orbitron, cyan accent on MODX), links, "Get Free Key" button.
3. Hero: green "● System Online" pill, big headline "Premium License **Management System**" (cyan gradient on the second part), subtext, two buttons (primary glowing blue, secondary outline). On the right a fake **terminal / console card** in mono font showing live values: `total_licenses`, `active_users`, `uptime` (from `/api/public-stats`).
4. "Select Your Portal" section: two cards, **Reseller Portal** and **Admin Console**, each with icon, text and login button.
5. "Why choose ARPAN Panel?" **bento grid** (6 cards): Real-Time Key Analytics, Instant Generation, HWID Protection, Auto-Delivery System, Reseller Tools, 24/7 Uptime Monitoring. Hover = lift + cyan border glow.
6. Owner card (avatar, name, tag, Telegram button) and footer.
7. Subtle animated grid / glow background. Fully responsive (mobile first).

**Admin / Reseller panel**
- Left **sidebar** (260px, collapses to a slide-in drawer with overlay on mobile) with sections: MAIN, KEY SYSTEM, USERS, MASTER (owner only), SYSTEM. Icons + count badges (keys, resellers, admins). Active item has cyan left bar + tinted background.
- Top bar: page title, balance/credits pill, live clock pill, logout.
- Cards with 16px radius, cyan 15% borders, subtle top accent border on special cards.
- Stat cards: icon, title, big Orbitron number, small description with colored dot.
- Tables: sticky header, mono font for keys, colored status badges (active = green, paused = yellow, expired = red, unused = grey), countdown text, hover row highlight, horizontal scroll on mobile, pagination.
- Buttons: primary (cyan/blue gradient), ghost, danger, warning, small size variants. Toast notifications (top right) for success / error / info. Confirm modal for delete actions. Loading skeletons and "syncing" indicator.
- Login screen: centered glass card, role tabs (Admin | Reseller), show/hide password, clear error text.

**Public pages (`/free`, `/reset`)**: centered single glass card, Orbitron cyan title with glow, mono uppercase labels, big key display box that copies on click, glowing primary button, red mono error message.

---

## 8. Deployment (Vercel)

- Project must work with `vercel` out of the box (no custom server). Use Next.js route handlers in `app/api/...`.
- Include a **README.md** with short steps: 1) create Supabase project, 2) run `supabase/schema.sql` in the SQL editor, 3) run the owner seed, 4) add env vars in Vercel, 5) deploy, 6) set the Telegram webhook URL.
- Include a `vercel.json` only if needed.


---

## 10. Sketchware / Android App Integration (add to the panel)

Build a simple **App Integration** section so I can connect my Sketchware / Sketchware Pro Android apps to the Jerry ModX license system without manually writing the same integration every time.

### A. Panel navigation

Add a new sidebar item: **App Integration**.

Inside it, provide:
- **Create App**: app name, package name, product (linked to an existing product), app version, optional app icon URL, and allowed HTML/resource base URL.
- **App list**: edit, disable/enable, and delete app configurations.
- **Integration Generator**: select an app and generate ready-to-copy integration material for Sketchware / Sketchware Pro.
- **API tester**: enter a test license key and test HWID/serial, call the real license-check endpoint, and show the actual JSON response. Restrict this tool to authenticated staff.

### B. Sketchware integration generator

For each app configuration, generate and display these items in separate copyable sections:

1. **API endpoint** – the deployed `/api/license/check` URL.
2. **Request format** – POST JSON with `user_key` and `serial` (or `hwid`).
3. **Sketchware Web/API component setup** – simple step-by-step instructions for adding a RequestNetwork component, setting the URL, method, headers, and request body.
4. **Java custom-code snippet** – compatible with Sketchware Pro's Java/custom-code area, using Android-supported Java syntax. It must:
   - read the key from the app's key input field;
   - obtain a stable app/device installation ID for the license HWID (do not use IMEI, phone number, contacts, or other sensitive identifiers);
   - send the request over HTTPS;
   - parse `status`, `valid`, `reason`, `message`, and `data.EXP` from the JSON response;
   - handle success, invalid key, paused key, expired key, device limit, no internet, timeout, and malformed response;
   - update the UI on the Android UI thread;
   - never contain the Supabase service key, JWT secret, license signing secret, or any server secret.
5. **Sketchware block-by-block guide** – clearly list the component names, events, variables, and where each generated code block goes.
6. **Test request / sample response** – use a clearly marked demo response for documentation only; the API tester must show live results separately.

Provide **Copy** buttons for every section and a **Download integration ZIP** option containing the generated Java snippet, setup guide, request example, and a README. Do not claim that a ZIP is available unless the server has actually generated it.

### C. Secure device identifier

Use an app-generated installation ID:
- Generate a random UUID on first launch and save it in app-private storage / SharedPreferences.
- Reuse that same ID for later license checks.
- Provide a reset/reinstall explanation; do not silently change the ID on every app launch.
- Do not collect hardware identifiers or personal data.

### D. API behavior and app binding

Extend the app configuration model with:
- `app_configs`: UUID id, app_name, package_name, product, app_version, resource_base_url, enabled, created_by, created_at, updated_at.
- Validate that the requested product exists and that the app configuration is enabled.
- The Android app must send the selected product identifier along with the key and installation ID. The server must verify that the key belongs to that product before returning valid.
- Keep the existing `/api/license/check` behavior backward-compatible for existing apps that do not yet send an app identifier, unless strict app binding is explicitly enabled in Settings.
- Add optional `app_id` and `strict_app_binding` configuration. Never trust a product name supplied by the client without checking it against the stored app configuration.

### E. Hosted HTML / resource loader

Add a **Resources** area under App Integration so I can host and manage HTML-based app screens or help pages:
- Create resource entries with title, resource type (`HTML`, `CSS`, `JS`, `JSON`, `image`), version, and content or an uploaded file.
- Store resource files in Supabase Storage (or another explicitly configured object store); store metadata in Postgres.
- Provide a stable HTTPS resource URL and a preview.
- Allow the Sketchware app to load an HTML page in Android WebView using the generated resource URL.
- Generate a small WebView setup guide/snippet with JavaScript disabled by default, safe browsing / navigation restrictions where supported, and links opened externally only when allowlisted.
- For HTML pages that need JavaScript, require an explicit per-resource opt-in and document the risks. Never enable unrestricted file access or expose Android JavaScript bridges to untrusted HTML.
- Add resource versioning and a rollback option. Do not put private server credentials in downloadable HTML or Android code.

### F. API and resource security

- Keep all privileged database operations on the server using the Supabase service-role key.
- Public license-check endpoint may be called by Android clients, but it must be rate-limited and validate all inputs.
- Use HTTPS only. Add request size limits, input validation, generic server errors, and audit logging for staff actions.
- Treat app IDs and resource URLs as identifiers, not secrets. Do not rely on a hardcoded API key inside the APK as the security boundary.
- If signed license tokens are enabled, verify them server-side and define expiry/rotation behavior.
- Do not expose internal stack traces, database errors, or secret environment variables in API responses.

### G. Phase order and tests

- **Phase 1**: build the App Integration shell, app configuration CRUD, secure installation-ID instructions, and the live license-check API integration guide. The generator must produce working request examples for the deployed endpoint.
- **Phase 2**: add complete Sketchware / Sketchware Pro Java snippets, block-by-block guide, API tester, and downloadable integration ZIP.
- **Phase 3**: add hosted HTML/resource management, preview, versioning, rollback, and WebView integration output.

After Phase 1, test:
1. Create an app linked to an existing product.
2. Generate the endpoint and request example.
3. Call `/api/license/check` from a test client with a valid key and installation UUID.
4. Confirm a key for another product is rejected when app binding is enabled.
5. Confirm no server secrets appear in generated code or API responses.

After Phase 2, test:
1. Copy the generated Sketchware instructions and add the RequestNetwork component.
2. Verify success and each normal failure response in the Android app.
3. Confirm network errors do not crash the app and UI updates happen on the UI thread.
4. Download and inspect the generated ZIP.

After Phase 3, test:
1. Upload or create an HTML resource and open its HTTPS preview.
2. Load the resource in the app WebView.
3. Confirm untrusted navigation is blocked and JavaScript remains disabled unless explicitly enabled.
4. Roll back to an earlier resource version and confirm the app receives the selected version.



## 12. Multi-Panel Management (Add Panel option)

Add an owner-only **Panels** section to the main dashboard with an **Add Panel** button. The owner must be able to create and manage more than one independent licensing panel from the same deployed website.

### Panel management features
- Add Panel form: panel display name, unique panel slug/ID, logo URL (optional), theme accent color, and status.
- Panel list: show panel name, slug, status, created date, and actions.
- Actions: open/switch panel, edit details, enable/disable, and delete with confirmation.
- Each panel must have its own products, app configurations, license keys, resources, reseller assignments, and panel-specific settings.
- Keep the owner account as the platform-level super owner. Allow the owner to assign admins to one or more panels and restrict each admin to explicitly assigned panels.
- Add a clear panel switcher in the top bar. Show the currently selected panel name on every admin page.
- Scope every database query and every API mutation by the authenticated user's permitted `panel_id`. Never rely only on a client-supplied panel ID.
- Add `panels` table and `panel_memberships` table. Add `panel_id` foreign keys to panel-owned tables such as `products`, `keys`, `resellers`, `app_configs`, `resources`, and panel-specific settings/logs.
- Enforce panel isolation in server-side authorization checks. Keep RLS enabled and deny direct public access as already specified.
- Prevent accidental cross-panel key lookup, edits, exports, resource access, and reseller visibility.
- Include a default panel during initial owner setup so the existing single-panel flow works immediately.
- Provide a migration path that assigns existing records to the default panel.

### Multi-panel tests
1. Create a second panel from **Add Panel**.
2. Add a product and app configuration to the second panel.
3. Confirm its keys and resources are not visible in the first panel.
4. Assign an admin to only one panel and confirm access to the other panel is denied.
5. Switch panels and verify all dashboard counts and tables update to the selected panel.
6. Disable a panel and confirm its APIs and app integrations are rejected safely.

---

## 11. Output rules

- Give complete, runnable code for every file. No placeholders like "add logic here".
- Show the folder structure first, then each file.
- After each phase, tell me exactly what to test.
