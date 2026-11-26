# Jarvis Deployment Guide ($0 Free Tiers)

Follow these steps in order from the repository root (`Jarvis/`) to deploy the Neon database, Cloudflare Workers API (`apps/api`), optional Cloudflare Pages frontend preview, and Windows desktop installer (`apps/desktop`).

## Prerequisites

- `node` v24+ and `pnpm` (`pnpm install` already completed)
- A free [Neon](https://neon.tech) Postgres database (`DATABASE_URL`)
- A free [Cloudflare](https://dash.cloudflare.com) account (`wrangler login`)
- A Google Cloud OAuth 2.0 Desktop/Web Client (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) with `http://localhost:3333/callback` configured as an authorized redirect URI
- Free API keys for [Google AI Studio](https://aistudio.google.com) (`GEMINI_API_KEY`) and [Groq](https://console.groq.com) (`GROQ_API_KEY`)
- Rust toolchain + MSVC Build Tools + WebView2 (for Windows `.exe`/`.msi` Tauri build)

---

## 1. Push Drizzle Schema to Neon Postgres

Set `DATABASE_URL` in your shell, then push the schema:

```bash
export DATABASE_URL="postgresql://user:password@ep-example.us-east-2.aws.neon.tech/jarvis?sslmode=require"
pnpm db:push
```

*(On Windows PowerShell: `$env:DATABASE_URL="..."; pnpm db:push`)*

---

## 2. Generate `GOOGLE_REFRESH_TOKEN`

Run the one-time local OAuth helper script (opens callback server on `http://localhost:3333/callback` for Calendar + Gmail Send scopes):

```bash
pnpm run google-auth
```

Copy the printed `GOOGLE_REFRESH_TOKEN=...` into `apps/api/.dev.vars` (for local `wrangler dev`) and keep it ready for Cloudflare secrets below.

---

## 3. Set Cloudflare Worker Secrets

Authenticate Wrangler once if needed (`pnpm --filter @jarvis/api exec wrangler login`), then set every secret on the Worker:

```bash
cd apps/api
pnpm exec wrangler secret put JARVIS_API_KEY
pnpm exec wrangler secret put DATABASE_URL
pnpm exec wrangler secret put GEMINI_API_KEY
pnpm exec wrangler secret put GROQ_API_KEY
pnpm exec wrangler secret put GOOGLE_CLIENT_ID
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
pnpm exec wrangler secret put GOOGLE_REFRESH_TOKEN
```

*(Non-secret defaults such as `USER_TIMEZONE = "Asia/Kolkata"`, `GEMINI_DEFAULT_MODEL`, and `GROQ_WHISPER_MODEL` live in `apps/api/wrangler.toml`.)*

---

## 4. Deploy `apps/api` to Cloudflare Workers (and Optional Pages Build)

Deploy the Hono API Worker:

```bash
pnpm --filter @jarvis/api deploy
```

Verify the live health endpoint:

```bash
curl https://<your-worker-subdomain>.workers.dev/api/health
```

*(Optional) If you also host a static web build of the dashboard on Cloudflare Pages:*

```bash
pnpm --filter @jarvis/desktop build
pnpm exec wrangler pages deploy apps/desktop/dist --project-name jarvis-desktop
```

---

## 5. Build the Windows Desktop `.exe` Installer

Compile the Tauri v2 Windows installer (`.exe` NSIS / `.msi`):

```bash
pnpm --filter @jarvis/desktop tauri build
```

The installer binaries will be output under `apps/desktop/src-tauri/target/release/bundle/`. Open Jarvis, click **Settings**, enter your Worker URL and `JARVIS_API_KEY`, and optionally enable **Launch on Windows Startup**.

---

## 6. Test the iOS Apple Shortcuts Flow

Run the end-to-end bash verification script against your local or deployed Worker:

```bash
JARVIS_API_KEY="your-secret-key" API_URL="https://<your-worker>.workers.dev" ./scripts/test-ios-flow.sh
```

