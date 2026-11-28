"""Campos adicionales del catálogo para la tienda web.

Los artefactos del modelo (`models/<version>/productos.parquet`) sólo guardan lo
necesario para recomendar. La tienda además muestra la categoría del producto y
un resumen, que salen de los metadatos ya procesados (`data/processed`). Este
módulo los alinea con el orden del catálogo del modelo y los guarda en
`models/<version>/catalogo_web.parquet`. No modifica ningún artefacto del modelo.
"""

from __future__ import annotations

import re
from pathlib import Path

import pandas as pd

NOMBRE_ARCHIVO = "catalogo_web.parquet"
_SIMBOLOS = re.compile(r"[★☆【】\[\]●•◆■▶►✔✓]+")
_ESPACIOS = re.compile(r"\s+")


def _resumen(descripcion: str, caracteristicas: str, maximo: int = 320) -> str:
    """Texto breve y legible: prefiere la descripción; si es muy corta, las características."""
    for crudo in (descripcion, caracteristicas):
        texto = _ESPACIOS.sub(" ", _SIMBOLOS.sub(" ", crudo or "")).strip()
        if len(texto) >= 60:
            break
    if len(texto) <= maximo:
        return texto
    corte = texto[:maximo]
    fin_frase = max(corte.rfind(". "), corte.rfind("! "), corte.rfind("? "))
    if fin_frase >= maximo * 0.5:
        return corte[:fin_frase + 1]
    return corte[:corte.rfind(" ")].rstrip(",;:") + "…"


def construir_catalogo_web(carpeta_modelo: Path, productos_procesados: Path) -> Path:
    carpeta_modelo = Path(carpeta_modelo)
    catalogo = pd.read_parquet(carpeta_modelo / "productos.parquet", columns=["parent_asin"])
    meta = pd.read_parquet(productos_procesados,
                           columns=["parent_asin", "categorias", "descripcion", "caracteristicas"])
    meta = meta.drop_duplicates("parent_asin").set_index("parent_asin")
    unido = catalogo.join(meta, on="parent_asin")
    partes = unido["categorias"].fillna("").str.split(" > ")
    salida = pd.DataFrame({
        "parent_asin": unido["parent_asin"],
        "categoria": partes.str[2].fillna(""),
        "resumen": [_resumen(d, c) for d, c in zip(unido["descripcion"], unido["caracteristicas"])],
    })
    destino = carpeta_modelo / NOMBRE_ARCHIVO
    salida.to_parquet(destino, index=False)
    return destino
