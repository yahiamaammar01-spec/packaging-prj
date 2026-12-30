> **No longer free (checked 2026-12-30):** Hugging Face now requires a paid PRO subscription for Docker Spaces
> (error 402 "Payment Required"). Use Render (DEPLOY-RENDER.md) for a free online demo.

# Free permanent demo link — Hugging Face Spaces (no GitHub, no credit card)

Result: a fixed link like **https://YOUR-NAME-ecofilm-demo.hf.space** that works even when your PC is off.
Hugging Face builds and runs the site for you (website + API + demo database in one container).

Time: ~5 minutes of your work + 5–15 minutes of build the first time.

## 1. Create a free account (once)

1. Sign up on **https://huggingface.co/join** and confirm your e-mail.
2. Open **https://huggingface.co/settings/tokens** → **Create new token** → type **Write** → name `ecofilm` → **Create**.
   Copy the token (it starts with `hf_`). Keep it private.

## 2. Publish (one command)

In a **new** PowerShell terminal:

```powershell
cd "C:\Users\User\Downloads\mahdi project"; .\backend\.venv\Scripts\python.exe deploy\hf_deploy.py
```

The script asks you, with hidden input:
- your **Hugging Face token** (paste it with right-click, nothing appears — that is normal, press Enter),
- the **admin e-mail** of the demo (Enter keeps `admin@example.com`),
- a **new admin password** for the demo (twice).

It uploads the project, then waits and shows the build status. At the end it prints:

```
LINK TO SEND TO THE CLIENT:  https://your-name-ecofilm-demo.hf.space
```

Send **that** link (the `.hf.space` one). The `huggingface.co/spaces/...` page shows build logs; the site itself
is not displayed inside that page.

## 3. Update the demo after a change

```powershell
cd "C:\Users\User\Downloads\mahdi project"; .\backend\.venv\Scripts\python.exe deploy\hf_deploy.py --keep-secrets
```

`--keep-secrets` keeps the current admin password. `--dry-run` lists what would be uploaded without sending anything.

## Good to know

| | |
|---|---|
| **Public code** | Free Spaces are public: anyone can read the uploaded source code (no passwords or data are in it — the script refuses `.env` and database files, tests are not uploaded). |
| **Sleep** | After ~48 h without visitors the Space sleeps; the next visit wakes it up (about 1 minute). |
| **Demo data resets** | The database is recreated at each restart: test orders/accounts disappear, the 8 demo products come back. |
| **Admin access** | `<link>/admin` with the e-mail and password you typed. Don't give that password to the client; create a separate staff account if needed. |
| **Remove it** | huggingface.co → your Space → **Settings** → **Delete this Space**. |

If the build fails: open the Space page → **Logs**, and send the last red lines to your developer / Claude.
