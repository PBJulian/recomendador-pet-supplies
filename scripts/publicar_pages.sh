#!/usr/bin/env bash
# Publica la web Huella en GitHub Pages (rama gh-pages, sin historial: cada publicación la reemplaza).
#
#   bash scripts/publicar_pages.sh            # exporta (si falta), compila y publica
#   bash scripts/publicar_pages.sh --exportar # fuerza a regenerar los datos estáticos
#
# Requisitos: artefactos en models/5core_v1, .venv con requirements.txt, Node, y para el mapa
# `uv` (UMAP corre en un entorno aparte; ver scripts/mapa_catalogo.py).
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
DATOS="$RAIZ/frontend/estatico/datos"
cd "$RAIZ"

if [[ "${1:-}" == "--exportar" || ! -f "$DATOS/vecinos/info.json" ]]; then
  .venv/bin/python scripts/exportar_pages.py
fi
if [[ ! -f "$DATOS/mapa.bin" ]]; then
  .venv/bin/python scripts/mapa_catalogo.py caracteristicas
  uv run --no-project --python 3.12 --with umap-learn --with pandas --with pyarrow \
    python scripts/mapa_catalogo.py proyectar
fi

REMOTO="$(git remote get-url origin)"
REPO="$(basename -s .git "$REMOTO")"
cd frontend
[[ -d node_modules ]] || npm ci
BASE_PAGES="/$REPO/" npx vite build --config vite.pages.config.ts

cd dist-pages
touch .nojekyll
rm -rf .git
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C "$RAIZ" config user.name)" -c user.email="$(git -C "$RAIZ" config user.email)" \
  commit -q -m "Publicación de la web ($(date -u +%Y-%m-%dT%H:%MZ))"
git push -f "$REMOTO" gh-pages
rm -rf .git
echo "Listo. Si es la primera vez, activa Pages en la rama gh-pages (Settings → Pages)."
