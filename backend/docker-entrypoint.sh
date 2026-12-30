#!/bin/sh
set -e
echo "Applying database migrations..."
alembic upgrade head
echo "Seeding reference data..."
if [ "$SEED_DEMO_PRODUCTS" = "true" ]; then python -m app.seed --demo; else python -m app.seed; fi
if [ "$ENVIRONMENT" = "development" ]; then
  exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload --proxy-headers
else
  exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2 --proxy-headers
fi
