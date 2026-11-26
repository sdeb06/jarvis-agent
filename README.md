# Jarvis

A single-user personal AI life manager designed for **$0 free-tier hosting**, combining a **Windows desktop command center** (Tauri v2 + React + Vite + Tailwind CSS) with **iPhone Apple Shortcuts** voice capture and bidirectional Apple Reminders sync.

---

## Features

- **Natural-Language & Voice Scheduling**: Parses tasks, time-blocks around existing Google Calendar events without conflicts, extracts Apple Reminders, and drafts emails in a single LLM pass.
- **Human-in-the-Loop Email Safety**: Jarvis **never** sends emails automatically. Every email draft is queued in `pending_actions` (`status = 'pending'`) and is sent via Gmail only after explicit user approval (`POST /api/actions/:id/approve`), with editable `To` / `Subject` / `Body` fields in the desktop UI.
- **Windows Native Desktop (`apps/desktop`)**:
  - Dark-mode command center with text & Push-to-Talk (`MediaRecorder`) command bar, chronological timeline + checklist, Approval Queue, and Agent Activity feed.
  - Global hotkey `Ctrl+Shift+Space` to toggle & focus from anywhere in Windows.
  - System tray menu (`Open Jarvis`, `Quick Voice Capture`, `Quit`) with close-to-tray behavior and optional launch-on-startup (`tauri-plugin-autostart`).
- **Apple Shortcuts Sync (`apps/api/src/routes/ios.ts`)**: Flat, Shortcuts-friendly `/api/ios/ingest`, `/api/ios/sync`, and `/api/ios/ack` endpoints for Siri voice capture and idempotent Apple Reminders sync.

---

## Tech Stack ($0 Free Tiers)

| Layer | Technology |
| :--- | :--- |
| **API Runtime** | [Hono](https://hono.dev) on Cloudflare Workers (pure Web Standard `fetch()`) |
| **Database** | [Neon](https://neon.tech) Serverless Postgres + [Drizzle ORM](https://orm.drizzle.team) (`@neondatabase/serverless`) |
| **LLM** | Google Gemini REST API (`gemini-3.5-flash-lite` default, `gemini-3.8-flash` fallback) |
| **Voice STT** | Groq Whisper REST API (`whisper-large-v3-turbo`, `whisper-large-v3` fallback) |
| **Calendar & Email** | Google Calendar & Gmail REST APIs directly via `fetch()` |
| **Desktop** | Tauri v2 + React 19 + Vite + Tailwind CSS v4 |
| **Shared Contracts** | TypeScript strict mode + Zod (`packages/shared`) |

---

## Monorepo Structure

```text
Jarvis/
├── apps/
│   ├── api/                 # Cloudflare Workers + Hono API + Drizzle schema + Vitest tests
│   └── desktop/             # React + Vite + Tailwind + Tauri v2 Windows app
├── packages/
│   └── shared/              # Shared Zod schemas & TypeScript types (@jarvis/shared)
├── scripts/
│   ├── google-auth.ts       # Local OAuth CLI (localhost:3333) for GOOGLE_REFRESH_TOKEN
│   └── test-ios-flow.sh     # End-to-end curl test for /api/ios/ingest, sync, ack
├── DEPLOY.md                # Production deployment & Windows .exe build guide
└── package.json             # pnpm workspace root scripts
```

---

## Local Development

### 1. Install Dependencies
```bash
pnpm install
```

### 2. Configure Local Secrets
Copy the template and fill in your keys (never commit `.dev.vars`):

```bash
cp apps/api/.dev.vars.example apps/api/.dev.vars
```

Required variables in `apps/api/.dev.vars`:
- `JARVIS_API_KEY` — Bearer token required on all `/api/*` endpoints (except `GET /api/health`)
- `DATABASE_URL` — Neon Postgres connection string
- `GEMINI_API_KEY` — Google AI Studio key
- `GROQ_API_KEY` — Groq API key
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` — obtained via `pnpm run google-auth`

### 3. Push Database Schema & Generate Google Token
```bash
pnpm db:push
pnpm run google-auth
```

### 4. Run Dev Servers
```bash
# Terminal 1: Cloudflare Worker API (http://localhost:8787)
pnpm dev:api

# Terminal 2: Tauri v2 Desktop App
pnpm dev:desktop
```

### 5. Verify Typecheck & Tests
```bash
pnpm typecheck
pnpm test
```

---

## API Endpoints

All `/api/*` endpoints (except `GET /api/health`) require `Authorization: Bearer <JARVIS_API_KEY>`.

- `GET /api/health` — Public health check
- `POST /api/agent/command` — Natural-language text command
- `POST /api/agent/voice` — Multipart audio (`webm`/`m4a`/`wav`) -> Groq Whisper -> agent pipeline
- `GET /api/agent/logs` — Recent agent execution logs
- `GET /api/tasks?date=YYYY-MM-DD` — Ordered daily timeline & checklist
- `POST /api/tasks` — Quick inline task creation
- `PATCH /api/tasks/:id` — Toggle completion, reschedule, or edit task
- `DELETE /api/tasks/:id` — Delete task
- `GET /api/actions/pending` — List pending drafts awaiting approval
- `POST /api/actions/:id/approve` — Approve & execute (`send_email` / `delete_event`)
- `POST /api/actions/:id/reject` — Reject pending action
- `POST /api/ios/ingest` — Apple Shortcuts voice transcript ingest
- `POST /api/ios/sync` — Mark completed IDs & fetch unsynced Windows tasks
- `POST /api/ios/ack` — Acknowledge synced Apple Reminder IDs

For full deployment instructions (Cloudflare Workers + Windows `.exe` installer), see [DEPLOY.md](./DEPLOY.md).
