"""Guardado y carga de artefactos versionados para la demo.

Estructura de models/<version>/:
    seleccion.json           hiperparámetros elegidos en validación y metadatos
    productos.parquet        catálogo (posición -> parent_asin, título, ...)
    usuarios.parquet         posición -> alias (sin exponer user_id original)
    popularidad.npy          conteo de positivos por producto
    als_factores.npz         factores de usuario y producto
    contenido.joblib         vectorizador TF-IDF y matriz de productos
    positivos.npz            matriz de positivos de entrenamiento (perfiles)
"""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import scipy.sparse as sp


def alias_usuario(user_id: str) -> str:
    return "usuario_" + hashlib.sha256(user_id.encode()).hexdigest()[:10]


def guardar_artefactos(carpeta: Path, datos, productos: pd.DataFrame, popularidad, als,
                       contenido, seleccion: dict) -> Path:
    carpeta = Path(carpeta)
    carpeta.mkdir(parents=True, exist_ok=True)
    catalogo = (pd.DataFrame({"parent_asin": datos.productos})
                .merge(productos[["parent_asin", "titulo", "categoria_nivel_1", "tienda", "precio", "imagen_url"]],
                       on="parent_asin", how="left"))
    catalogo["titulo"] = catalogo["titulo"].fillna("(sin título)")
    catalogo.to_parquet(carpeta / "productos.parquet", index=False)
    pd.DataFrame({"alias": [alias_usuario(u) for u in datos.usuarios],
                  "n_entrenamiento": datos.n_interacciones}).to_parquet(carpeta / "usuarios.parquet", index=False)
    np.save(carpeta / "popularidad.npy", popularidad.conteo_positivos)
    np.savez_compressed(carpeta / "als_factores.npz", usuario=als.factores_usuario,
                        producto=als.factores_producto)
    joblib.dump({"vectorizador": contenido.vectorizador, "matriz_productos": contenido.matriz_productos},
                carpeta / "contenido.joblib", compress=3)
    sp.save_npz(carpeta / "positivos.npz", datos.positivos)
    sp.save_npz(carpeta / "vistos.npz", datos.vistos)
    seleccion = dict(seleccion, fecha_utc=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                     n_usuarios=datos.n_usuarios, n_productos=datos.n_productos)
    (carpeta / "seleccion.json").write_text(json.dumps(seleccion, indent=2, ensure_ascii=False, default=str),
                                            encoding="utf-8")
    return carpeta


def cargar_artefactos(carpeta: Path) -> dict:
    carpeta = Path(carpeta)
    contenido = joblib.load(carpeta / "contenido.joblib")
    factores = np.load(carpeta / "als_factores.npz")
    return {
        "seleccion": json.loads((carpeta / "seleccion.json").read_text(encoding="utf-8")),
        "productos": pd.read_parquet(carpeta / "productos.parquet"),
        "usuarios": pd.read_parquet(carpeta / "usuarios.parquet"),
        "popularidad": np.load(carpeta / "popularidad.npy"),
        "factores_usuario": factores["usuario"],
        "factores_producto": factores["producto"],
        "vectorizador": contenido["vectorizador"],
        "matriz_productos": contenido["matriz_productos"],
        "positivos": sp.load_npz(carpeta / "positivos.npz").tocsr(),
        "vistos": sp.load_npz(carpeta / "vistos.npz").tocsr(),
    }
