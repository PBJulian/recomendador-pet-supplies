"""Genera models/<version>/catalogo_web.parquet (categoría y resumen) para la tienda web.

Uso (desde la raíz del proyecto):
    .venv/bin/python scripts/preparar_catalogo_web.py [version]
"""

from __future__ import annotations

import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "src"))

from recomendador.catalogo_web import construir_catalogo_web  # noqa: E402

version = sys.argv[1] if len(sys.argv) > 1 else "5core_v1"
destino = construir_catalogo_web(RAIZ / "models" / version,
                                 RAIZ / "data" / "processed" / "productos_5core.parquet")
print(f"Catálogo web guardado en {destino}")
