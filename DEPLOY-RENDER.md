# Put the demo online for free (Render) — fixed link, your PC can be off

Result: a permanent link like **https://ecofilm-demo.onrender.com** that you can send to the client.
Everything (website + API + demo database) runs as **one free service**. No domain, no credit card.

Time: about 20 minutes (the first build takes 5–10 minutes by itself).

---

## Step 1 — Put the code on GitHub (private)

1. Create a free account on **https://github.com** (skip if you have one).
2. Click **+ → New repository**:
   - Name: `ecofilm`
   - Visibility: **Private**
   - Do **not** add a README, .gitignore or licence (the project already has them)
   - Click **Create repository**.
3. In a **new** PowerShell terminal, run (replace `YOUR-USERNAME`):

```powershell
cd "C:\Users\User\Downloads\mahdi project"
git remote add origin https://github.com/YOUR-USERNAME/ecofilm.git
git push -u origin main
```

A browser window opens to sign in to GitHub the first time: sign in and click **Authorize**.
When it finishes, refresh the GitHub page: you should see the project files.

> The commit is already prepared. Secrets and local data (`.env`, databases, uploads) are excluded by `.gitignore`.

---

## Step 2 — Create the service on Render

1. Go to **https://render.com** → **Get Started** → **Sign up with GitHub**.
2. In the dashboard: **New + → Blueprint**.
3. Connect GitHub if asked, and give Render access to the `ecofilm` repository.
4. Select `ecofilm`. Render reads the file `render.yaml` and shows one service: **ecofilm-demo (Free)**.
5. It asks for two values:
   - `FIRST_ADMIN_EMAIL` — the admin login, e.g. `admin@example.com`
   - `FIRST_ADMIN_PASSWORD` — choose a **new** password (12+ characters). Write it down.
6. Click **Apply** / **Deploy Blueprint**.
7. Open the service → **Logs**. Wait for `Starting on port …` and the status **Live** (5–10 minutes the first time).
8. The link is shown at the top of the service page (`https://ecofilm-demo.onrender.com` or with a few extra letters).

Open it: the shop should show the 8 demo products. Admin panel: `<link>/admin`.

---

## Step 3 — Send the link to the client

Send only the link. If the client must see the back-office, create a separate account for them
(Admin → Clients → *Nouveau client*, then set the role to *staff*) rather than sharing your admin password.

---

## Good to know (free plan)

| | |
|---|---|
| **Sleep** | After 15 minutes without visitors the service sleeps. The next visit takes **about 1 minute** to load, then it is fast. Open the link yourself a couple of minutes before a meeting. |
| **Data resets** | The demo database is recreated at every restart/redeploy (after sleeping too): test orders, accounts and uploaded images disappear and the 8 demo products come back. Perfect for a demo, not for real sales. |
| **Admin password** | Changed in Render → service → **Environment** (`FIRST_ADMIN_PASSWORD`), then **Manual Deploy**. |
| **Monthly limit** | The free plan includes enough hours to run one service all month. |

### Keep data between restarts (optional)

Create a free PostgreSQL database on **https://neon.tech**, copy its connection string, change the beginning to
`postgresql+psycopg://` and add it in Render → **Environment** as `DATABASE_URL`, then redeploy.
(Uploaded images are still lost on restart on the free plan.)

---

## Updating the online demo after changing the code

```powershell
cd "C:\Users\User\Downloads\mahdi project"
git add -A
git commit -m "Describe the change"
git push
```

Render rebuilds and publishes automatically within a few minutes.

---

## If something goes wrong

| Problem | Fix |
|---|---|
| `git push` asks for a password | Use the browser sign-in window, or a GitHub *personal access token* instead of the password. |
| Render build fails | Open **Logs**, copy the last red lines and send them to your developer / Claude. |
| Page loads but shows no products | Check **Logs** for errors during `Creating the demo database...`. |
| "Service unavailable" for ~1 min | The service was asleep: wait and refresh. |
