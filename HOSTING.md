# Showing the site to a client — free, no domain needed

Two free options:

| | A. Cloudflare Quick Tunnel (quick test from your PC) | B. Render, one free service (**recommended**, needs GitHub) |
|---|---|---|
| Cost | Free, **no account**, no domain | Free, no card (GitHub + Render accounts) |
| Setup time | ~5 minutes | ~20 minutes, step by step in **DEPLOY-RENDER.md** |
| Link | `https://random-words.trycloudflare.com` (HTTPS) | `https://your-app.onrender.com` |
| Your PC | must stay **on** with the servers running | can be off |
| Link changes | every time you restart the tunnel | stays the same |
| Best for | a meeting / sending a link for a day | letting the client test for several days |

---

## A. Cloudflare Quick Tunnel (from your PC)

The tunnel gives your local site a public HTTPS address. Nothing is uploaded: visitors reach your PC through Cloudflare.

> **Shortcut:** `powershell -ExecutionPolicy Bypass -File deploy\demo-link.ps1` starts the API and the demo site if needed,
> then opens the tunnel (steps 2–4 below in one command). If Cloudflare answers **HTTP 530** for every new link, it is refusing
> new quick tunnels for a while: try again a few hours later.

> **If Cloudflare fails, use serveo (no account, nothing to install):** with the demo site running on port 4300, run
> `ssh -R 80:localhost:4300 serveo.net` and send the `https://….serveousercontent.com` link it prints. Visitors first see a
> Serveo notice page and click *Continue to Site*. The link contains your public IP address and changes each time.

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

## C. Hugging Face Spaces — NOT free any more (Docker Spaces need PRO since 2026)

Follow **DEPLOY-HUGGINGFACE.md**: one command uploads the site, Hugging Face builds and hosts it for free with a fixed `*.hf.space` link (your PC can be off). The uploaded code is public.

---

## B. Render — one free service (needs GitHub)

Follow **DEPLOY-RENDER.md**. The whole shop (website + API + demo database) runs as a single free service built from `Dockerfile.demo` and `render.yaml`. Fixed link, works when your PC is off; sleeps after 15 min idle and the demo data resets on restart.

For real production later: `docker-compose.yml` (PostgreSQL + nginx) on a VPS, e.g. Oracle Cloud *Always Free* VM.

---

## Before showing it to a client

- The 8 products are **DEMO** products with placeholder prices — say so, or add a few real products first.
- Fill **Admin → Paramètres**: phone, e-mail, address (shown in the footer and contact page).
- Delete test orders if you want a clean dashboard (orders cannot be hard-deleted by design; cancel them,
  or start from a fresh database: stop the backend, rename `backend/dev.db`, then run
  `alembic upgrade head` and `python -m app.seed --demo`).
