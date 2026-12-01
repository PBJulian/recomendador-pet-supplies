"""Mapa 2D del catálogo para la web (sección "Mapa").

Cada producto se representa con la misma mezcla que usa el híbrido:
    [ sqrt(λ) · factores ALS normalizados  ,  sqrt(1-λ) · TF-IDF reducido (SVD) normalizado ]
de modo que el producto punto entre dos productos es λ·cos_colaborativo + (1-λ)·cos_texto.
Después UMAP (métrica coseno) lo proyecta a 2D. Es sólo una visualización: no cambia el modelo.

Dos pasos (UMAP no forma parte de requirements.txt, así que corre en un entorno aparte con uv):
    .venv/bin/python scripts/mapa_catalogo.py caracteristicas
    uv run --no-project --python 3.12 --with umap-learn --with pandas --with pyarrow \
        python scripts/mapa_catalogo.py proyectar
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parents[1]
CARPETA = RAIZ / "models" / "5core_v1"
TEMPORAL = RAIZ / "frontend" / "estatico" / "mapa_caracteristicas.npy"
SALIDA = RAIZ / "frontend" / "estatico" / "datos"


def caracteristicas() -> None:
    import joblib
    from sklearn.decomposition import TruncatedSVD
    from sklearn.preprocessing import normalize

    lam = float(json.loads((CARPETA / "seleccion.json").read_text())["lambda"])
    als = np.load(CARPETA / "als_factores.npz")["producto"].astype(np.float32)
    X = joblib.load(CARPETA / "contenido.joblib")["matriz_productos"]
    texto = TruncatedSVD(n_components=64, random_state=42).fit_transform(X).astype(np.float32)
    f = np.hstack([np.sqrt(lam) * normalize(als), np.sqrt(1 - lam) * normalize(texto)]).astype(np.float32)
    TEMPORAL.parent.mkdir(parents=True, exist_ok=True)
    np.save(TEMPORAL, f)
    print("características", f.shape, "λ =", lam)


def proyectar() -> None:
    import pandas as pd
    import umap

    f = np.load(TEMPORAL)
    xy = umap.UMAP(n_neighbors=20, min_dist=0.08, metric="cosine", random_state=42,
                   low_memory=True, verbose=True).fit_transform(f)
    # recorte de valores extremos para que el mapa no quede dominado por islas lejanas
    lo, hi = np.percentile(xy, 0.2, axis=0), np.percentile(xy, 99.8, axis=0)
    xy = np.clip((xy - lo) / (hi - lo), 0, 1)
    q = np.round(xy * 65535).astype("<u2")
    SALIDA.mkdir(parents=True, exist_ok=True)
    (SALIDA / "mapa.bin").write_bytes(q[:, 0].tobytes() + q[:, 1].tobytes())

    # Etiquetas de regiones: mediana de cada (tipo, categoría) con suficientes productos.
    prods = pd.read_parquet(CARPETA / "productos.parquet")
    web = pd.read_parquet(CARPETA / "catalogo_web.parquet")
    df = pd.DataFrame({"tipo": prods["categoria_nivel_1"].fillna(""), "cat": web["categoria"].fillna(""),
                       "x": xy[:, 0], "y": xy[:, 1]})
    regiones = []
    for (tipo, cat), g in df[df.cat != ""].groupby(["tipo", "cat"]):
        if len(g) < 600:
            continue
        cx, cy = g.x.median(), g.y.median()
        # compacidad: proporción del grupo a menos de 0.06 de su mediana
        dentro = float(((g.x - cx) ** 2 + (g.y - cy) ** 2 < 0.06 ** 2).mean())
        regiones.append({"tipo": tipo, "categoria": cat, "x": round(float(cx), 4), "y": round(float(cy), 4),
                         "n": int(len(g)), "compacidad": round(dentro, 3)})
    (SALIDA / "mapa_regiones.json").write_text(json.dumps(regiones, ensure_ascii=False), encoding="utf-8")
    print("mapa listo:", len(q), "productos,", len(regiones), "regiones")


if __name__ == "__main__":
    {"caracteristicas": caracteristicas, "proyectar": proyectar}[sys.argv[1]]()
