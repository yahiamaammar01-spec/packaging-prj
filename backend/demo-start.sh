#!/bin/sh
# Start script of the single-container demo (Dockerfile.demo).
set -e
echo "Creating the demo database..."
alembic upgrade head
if [ "$SEED_DEMO_PRODUCTS" = "true" ]; then python -m app.seed --demo; else python -m app.seed; fi
echo "Starting on port ${PORT:-8000}"
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" --proxy-headers --forwarded-allow-ips="*"
