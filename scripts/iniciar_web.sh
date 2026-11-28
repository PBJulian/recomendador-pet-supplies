#!/usr/bin/env bash
# Compila la interfaz web (si hace falta) y la sirve junto con la API en http://localhost:8000
# Uso (desde la raíz del proyecto): bash scripts/iniciar_web.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -d frontend/node_modules ]; then
  (cd frontend && npm install)
fi
if [ ! -f frontend/dist/index.html ] || [ -n "$(find frontend/src frontend/index.html -newer frontend/dist/index.html -print -quit)" ]; then
  (cd frontend && npm run build)
fi
exec .venv/bin/uvicorn api.main:app --host 127.0.0.1 --port "${PORT:-8000}"
