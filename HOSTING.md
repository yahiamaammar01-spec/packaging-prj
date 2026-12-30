# Showing the site to a client — free, no domain needed

Two free options:

| | A. Cloudflare Quick Tunnel (recommended for a demo) | B. Free cloud hosting (Render + Neon) |
|---|---|---|
| Cost | Free, **no account**, no domain | Free tiers (account + GitHub needed) |
| Setup time | ~5 minutes | ~1 hour |
| Link | `https://random-words.trycloudflare.com` (HTTPS) | `https://your-app.onrender.com` |
| Your PC | must stay **on** with the servers running | can be off |
| Link changes | every time you restart the tunnel | stays the same |
| Best for | a meeting / sending a link for a day | letting the client test for several days |

---

## A. Cloudflare Quick Tunnel (from your PC)

The tunnel gives your local site a public HTTPS address. Nothing is uploaded: visitors reach your PC through Cloudflare.

### 1. Install `cloudflared` (once)

```powershell
winget install --id Cloudflare.cloudflared
```

Close and reopen the terminal afterwards.

### 2. Start the backend (terminal 1)

```powershell
cd "C:\Users\User\Downloads\mahdi project\backend"; .\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000
```

### 3. Start the website in demo mode (terminal 2)

Demo mode uses the optimized production build and only accepts `*.trycloudflare.com` visitors besides localhost.

```powershell
cd "C:\Users\User\Downloads\mahdi project\frontend"; $env:NAPI_RS_FORCE_WASI='1'; npm run demo
```

Wait for `Local: http://localhost:4300/`.

### 4. Open the tunnel (terminal 3)

```powershell
cloudflared tunnel --url http://localhost:4300
```

After a few seconds it prints a line such as:

```
Your quick Tunnel has been created! Visit it at: https://xxxx-yyyy-zzzz.trycloudflare.com
```

**Send that link to the client.** It works on phones and computers. The admin panel is at `<link>/admin`.

### 5. After the demo

Press `Ctrl+C` in the three terminals. The link stops working immediately.

### Notes

- Everything the client does (orders, quotes, accounts) is saved in your local database `backend/dev.db`.
- Quick tunnels are meant for testing: no uptime guarantee, and the link changes each time.
  For a fixed link you need a free Cloudflare account plus a domain (named tunnel) — or option B.
- **Admin access**: do not send the admin password from `backend/.env` in a public message.
  If the client should see the back-office, create a separate account for them
  (Admin → Clients → *Nouveau client*, then open it and set the role to *staff*) and deactivate it after the demo.
- Alternative to Cloudflare: **ngrok** (free account required): `ngrok http 4300`, then add `.ngrok-free.app`
  to `allowedHosts` in `frontend/angular.json` (configuration `demo`).

---

## B. Free cloud hosting (site stays online when your PC is off)

Free tiers change often — check the current limits on each website before choosing.

| Piece | Service | Free tier notes |
|---|---|---|
| Code | GitHub (private repo) | required by Render |
| Database | **Neon** (neon.tech) — PostgreSQL | free project, no expiry; sleeps when idle |
| Backend | **Render** Web Service, Docker, root `backend/` | free instance **sleeps after ~15 min idle** (first visit then takes ~1 min); disk is not persistent → uploaded images are lost on restart |
| Frontend | **Render** Static Site, root `frontend/` | free |

### Steps (overview)

1. Push the project to a **private** GitHub repository (the `.gitignore` already excludes `.env`, databases and uploads).
2. **Neon**: create a project and copy the connection string; change the start to
   `postgresql+psycopg://` (keep `?sslmode=require`).
3. **Render → New Web Service** → the repo, root directory `backend`, runtime Docker. Environment variables:
   `DATABASE_URL` (Neon), `JWT_SECRET` (new long random value), `FIRST_ADMIN_EMAIL`, `FIRST_ADMIN_PASSWORD`
   (a new password, not your local one), `SEED_DEMO_PRODUCTS=true`, `CORS_ORIGINS=https://<frontend>.onrender.com`.
   The container runs the migrations and the seed automatically on start.
4. **Render → New Static Site** → the repo, root `frontend`,
   build command `npm ci && npx ng build`, publish directory `dist/frontend/browser`.
   Add rewrite rules: `/api/*` → `https://<backend>.onrender.com/api/*`, `/media/*` → `https://<backend>.onrender.com/media/*`,
   and `/*` → `/index.html` (for the Angular routes).
5. Open `https://<frontend>.onrender.com` and send that link.

Render's Linux build machines don't have the Windows Smart App Control problem, so `NAPI_RS_FORCE_WASI` is not needed there.

Other free options: **Oracle Cloud "Always Free"** VM (run `docker compose up -d` on it; needs a card for identity check),
**Koyeb** (one free service), **Hugging Face Spaces** (Docker, public by default).

---

## Before showing it to a client

- The 8 products are **DEMO** products with placeholder prices — say so, or add a few real products first.
- Fill **Admin → Paramètres**: phone, e-mail, address (shown in the footer and contact page).
- Delete test orders if you want a clean dashboard (orders cannot be hard-deleted by design; cancel them,
  or start from a fresh database: stop the backend, rename `backend/dev.db`, then run
  `alembic upgrade head` and `python -m app.seed --demo`).
