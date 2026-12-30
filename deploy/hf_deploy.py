"""Publish the free online demo of the shop on Hugging Face Spaces (no GitHub, no Docker on this PC).

Run from the project folder:
    backend\\.venv\\Scripts\\python.exe deploy\\hf_deploy.py            # upload / update the demo
    backend\\.venv\\Scripts\\python.exe deploy\\hf_deploy.py --dry-run  # only show what would be uploaded

The script asks for your Hugging Face access token and for the demo admin password itself:
they are sent only to Hugging Face (as private Space secrets), never written to disk or to the code.
Hugging Face builds `Dockerfile.demo` (website + API + demo database in one container).
"""

from __future__ import annotations

import argparse
import getpass
import os
import re
import secrets
import shutil
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Only what the demo image needs. Tests, local data and secrets are never uploaded.
BACKEND_ITEMS = ["app", "migrations", "alembic.ini", "requirements.txt", "demo-start.sh", "docker-entrypoint.sh"]
FRONTEND_SKIP_DIRS = {"node_modules", "dist", ".angular", "e2e", "test-results", "playwright-report", ".vscode"}
NEVER_UPLOAD = re.compile(r"(^|[\\/])(\.env.*|.*\.db|.*\.sqlite3?|.*\.pem|.*\.key)$", re.IGNORECASE)

SPACE_README = """---
title: Eco Film demo
emoji: 📦
colorFrom: green
colorTo: gray
sdk: docker
app_port: 8000
pinned: false
---

Online demo of the Eco Film packaging shop (demo products, data reset on restart).
"""


def build_staging(dest: Path) -> list[str]:
    def ignore_frontend(directory: str, names: list[str]) -> set[str]:
        skipped = {n for n in names if n in FRONTEND_SKIP_DIRS or n.endswith(".spec.ts") or n == "playwright.config.ts"}
        return skipped | {n for n in names if NEVER_UPLOAD.search(n)}

    def ignore_backend(directory: str, names: list[str]) -> set[str]:
        return {n for n in names if n == "__pycache__" or NEVER_UPLOAD.search(n)}

    (dest / "backend").mkdir(parents=True)
    for item in BACKEND_ITEMS:
        src = ROOT / "backend" / item
        if src.is_dir():
            shutil.copytree(src, dest / "backend" / item, ignore=ignore_backend)
        else:
            shutil.copy2(src, dest / "backend" / item)
    shutil.copytree(ROOT / "frontend", dest / "frontend", ignore=ignore_frontend)
    shutil.copy2(ROOT / "Dockerfile.demo", dest / "Dockerfile")
    (dest / "README.md").write_text(SPACE_README, encoding="utf-8")

    files = sorted(str(p.relative_to(dest)).replace("\\", "/") for p in dest.rglob("*") if p.is_file())
    leaked = [f for f in files if NEVER_UPLOAD.search(f)]
    if leaked:
        sys.exit(f"Refusing to upload sensitive files: {leaked}")
    return files


def ask_password() -> str:
    while True:
        pw = getpass.getpass("Choose the demo ADMIN password (10+ characters, input hidden): ")
        if len(pw) < 10:
            print("  Too short.")
            continue
        if getpass.getpass("Type it again: ") != pw:
            print("  The two passwords differ.")
            continue
        return pw


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--space", default="ecofilm-demo", help="Space name (default: ecofilm-demo)")
    parser.add_argument("--dry-run", action="store_true", help="only list the files that would be uploaded")
    parser.add_argument("--keep-secrets", action="store_true", help="update the code only, keep the current admin password")
    args = parser.parse_args()

    with tempfile.TemporaryDirectory(prefix="ecofilm-space-") as tmp:
        staging = Path(tmp)
        files = build_staging(staging)
        size_kb = sum((staging / f).stat().st_size for f in files) // 1024
        print(f"{len(files)} files to upload ({size_kb} KB).")
        if args.dry_run:
            for f in files:
                print("  ", f)
            return

        try:
            from huggingface_hub import HfApi
        except ImportError:
            sys.exit("Missing library. Run:  backend\\.venv\\Scripts\\python.exe -m pip install huggingface_hub")

        print("\nCreate a token at https://huggingface.co/settings/tokens  (type: Write).")
        token = os.environ.get("HF_TOKEN") or getpass.getpass("Paste your Hugging Face token (input hidden, then Enter): ")
        token = token.strip().strip('"').strip("'")
        if not token.startswith("hf_"):
            sys.exit(f"The token was not pasted correctly (got {len(token)} characters, it must start with hf_).\n"
                     "In the hidden prompt, paste with a RIGHT-CLICK (Ctrl+V may not work), then press Enter.")
        api = HfApi(token=token)
        try:
            user = api.whoami()["name"]
        except Exception:
            sys.exit("Hugging Face refused this token (deleted, expired or mistyped).\n"
                     "Create a new one at https://huggingface.co/settings/tokens with type 'Write', then run this again.")
        repo_id = f"{user}/{args.space}"
        print(f"Signed in as {user}. Space: {repo_id}")

        api.create_repo(repo_id, repo_type="space", space_sdk="docker", private=False, exist_ok=True)

        if not args.keep_secrets:
            email = input("Demo ADMIN e-mail [admin@example.com]: ").strip() or "admin@example.com"
            password = ask_password()
            api.add_space_variable(repo_id, "FIRST_ADMIN_EMAIL", email)
            api.add_space_secret(repo_id, "FIRST_ADMIN_PASSWORD", password)
            api.add_space_secret(repo_id, "JWT_SECRET", secrets.token_urlsafe(48))
            api.add_space_variable(repo_id, "SEED_DEMO_PRODUCTS", "true")

        print("Uploading…")
        api.upload_folder(repo_id=repo_id, repo_type="space", folder_path=str(staging),
                          commit_message="Update demo", delete_patterns=["*"])

    subdomain = re.sub(r"[^a-z0-9]+", "-", f"{user}-{args.space}".lower()).strip("-")
    url = f"https://{subdomain}.hf.space"
    print(f"\nUploaded. Hugging Face is now building the site (5–15 minutes the first time).")
    print(f"Build logs : https://huggingface.co/spaces/{repo_id}")
    print(f"LINK TO SEND TO THE CLIENT:  {url}\n")

    print("Waiting for the build (Ctrl+C to stop waiting, the build continues online)…")
    last = None
    try:
        for _ in range(120):  # up to ~20 minutes
            stage = api.get_space_runtime(repo_id).stage
            if stage != last:
                print(f"  status: {stage}")
                last = stage
            if stage == "RUNNING":
                print(f"\nOnline: {url}")
                return
            if stage in {"BUILD_ERROR", "RUNTIME_ERROR", "CONFIG_ERROR"}:
                print(f"\nThe build failed. Open https://huggingface.co/spaces/{repo_id} → Logs, and send the red lines to your developer.")
                return
            time.sleep(10)
    except KeyboardInterrupt:
        pass
    print(f"Still building. Check later: {url}")


if __name__ == "__main__":
    main()
