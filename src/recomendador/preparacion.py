"""Lectura, validación y limpieza de interacciones y metadatos."""

from __future__ import annotations

import gzip
import json
from pathlib import Path

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

COLUMNAS_INTERACCIONES = ["user_id", "parent_asin", "rating", "timestamp"]


# ---------------------------------------------------------------------------
# Interacciones
# ---------------------------------------------------------------------------

def cargar_interacciones_csv(ruta: str | Path) -> pd.DataFrame:
    """Lee el CSV oficial (rating_only) con tipos compactos.

    user_id y parent_asin se leen como category para reducir memoria;
    timestamp viene en milisegundos Unix.
    """
    df = pd.read_csv(
        ruta,
        dtype={"user_id": "category", "parent_asin": "category",
               "rating": "float32", "timestamp": "int64"},
        engine="c",
    )
    faltantes = set(COLUMNAS_INTERACCIONES) - set(df.columns)
    if faltantes:
        raise ValueError(f"Faltan columnas en interacciones: {faltantes}")
    return df[COLUMNAS_INTERACCIONES]


def limpiar_interacciones(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Valida y depura las interacciones.

    Pasos (cada uno se registra en el reporte):
    1. Eliminar filas con nulos en columnas clave.
    2. Eliminar calificaciones fuera de [1, 5].
    3. Eliminar marcas de tiempo no positivas o posteriores a la fecha actual.
    4. Conservar la primera observación de cada par usuario-producto.
    """
    reporte = {"filas_iniciales": int(len(df))}

    nulos = df[COLUMNAS_INTERACCIONES].isna().any(axis=1)
    reporte["eliminadas_nulos"] = int(nulos.sum())
    df = df.loc[~nulos]

    rating_invalido = ~df["rating"].between(1, 5)
    reporte["eliminadas_rating_invalido"] = int(rating_invalido.sum())
    df = df.loc[~rating_invalido]

    ahora_ms = pd.Timestamp.now(tz="UTC").value // 1_000_000
    fecha_invalida = (df["timestamp"] <= 0) | (df["timestamp"] > ahora_ms)
    reporte["eliminadas_fecha_invalida"] = int(fecha_invalida.sum())
    df = df.loc[~fecha_invalida]

    df = df.sort_values(["timestamp", "user_id", "parent_asin"], kind="stable")
    duplicado = df.duplicated(["user_id", "parent_asin"], keep="first")
    reporte["eliminadas_duplicado_usuario_producto"] = int(duplicado.sum())
    df = df.loc[~duplicado].reset_index(drop=True)

    df["fecha"] = pd.to_datetime(df["timestamp"], unit="ms", utc=True)
    for col in ["user_id", "parent_asin"]:
        df[col] = df[col].cat.remove_unused_categories()

    reporte["filas_finales"] = int(len(df))
    reporte["usuarios"] = int(df["user_id"].nunique())
    reporte["productos"] = int(df["parent_asin"].nunique())
    reporte["fecha_min"] = str(df["fecha"].min())
    reporte["fecha_max"] = str(df["fecha"].max())
    return df, reporte


def guardar_interacciones(df: pd.DataFrame, ruta: str | Path) -> None:
    """Guarda interacciones en Parquet con identificadores como texto.

    Con dtype category, Parquet reescribe el diccionario COMPLETO de
    categorías en cada grupo de filas (con 7.8 M usuarios eso multiplica el
    tamaño por ~10). Como texto, cada grupo sólo guarda los valores que usa.
    """
    df.astype({"user_id": "string", "parent_asin": "string"}).to_parquet(
        ruta, index=False, compression="zstd")


# ---------------------------------------------------------------------------
# Metadatos
# ---------------------------------------------------------------------------

def _unir_texto(valor) -> str:
    """Convierte listas/cadenas de los metadatos en texto plano."""
    if valor is None:
        return ""
    if isinstance(valor, list):
        return " ".join(str(v).strip() for v in valor if v)
    return str(valor).strip()


def _a_precio(valor) -> float:
    try:
        return float(str(valor).replace("$", "").replace(",", ""))
    except (TypeError, ValueError):
        return np.nan


def _primera_imagen(imagenes) -> str:
    if isinstance(imagenes, list) and imagenes:
        primera = imagenes[0]
        return primera.get("large") or primera.get("thumb") or ""
    return ""


def _procesar_registro_meta(registro: dict) -> dict:
    categorias = registro.get("categories") or []
    detalles = registro.get("details") or {}
    return {
        "parent_asin": registro.get("parent_asin"),
        "titulo": _unir_texto(registro.get("title")),
        "categoria_principal": registro.get("main_category") or "",
        "categorias": " > ".join(categorias) if isinstance(categorias, list) else "",
        "categoria_nivel_1": categorias[1] if isinstance(categorias, list) and len(categorias) > 1 else "",
        "caracteristicas": _unir_texto(registro.get("features")),
        "descripcion": _unir_texto(registro.get("description")),
        "tienda": registro.get("store") or "",
        "precio": _a_precio(registro.get("price")),
        "imagen_url": _primera_imagen(registro.get("images")),
        "detalles_json": json.dumps(detalles, ensure_ascii=False) if detalles else "",
    }


def convertir_metadatos_a_parquet(ruta_jsonl_gz: str | Path, ruta_parquet: str | Path,
                                  tamano_bloque: int = 50_000,
                                  asins_filtro: set[str] | None = None) -> dict:
    """Lee el JSONL comprimido por bloques y escribe un Parquet compacto.

    No carga el archivo completo en memoria. Se omiten a propósito
    average_rating y rating_number: son agregados globales que incluyen
    reseñas futuras y no deben usarse como características (fuga temporal).
    """
    ruta_parquet = Path(ruta_parquet)
    ruta_parquet.parent.mkdir(parents=True, exist_ok=True)
    escritor = None
    bloque: list[dict] = []
    leidos = escritos = 0

    def _volcar():
        nonlocal escritor, escritos
        if not bloque:
            return
        tabla = pa.Table.from_pandas(pd.DataFrame(bloque), preserve_index=False)
        if escritor is None:
            escritor = pq.ParquetWriter(ruta_parquet, tabla.schema, compression="zstd")
        escritor.write_table(tabla)
        escritos += len(bloque)
        bloque.clear()

    with gzip.open(ruta_jsonl_gz, "rt", encoding="utf-8") as f:
        for linea in f:
            leidos += 1
            registro = json.loads(linea)
            if asins_filtro is not None and registro.get("parent_asin") not in asins_filtro:
                continue
            bloque.append(_procesar_registro_meta(registro))
            if len(bloque) >= tamano_bloque:
                _volcar()
    _volcar()
    if escritor is not None:
        escritor.close()
    return {"registros_leidos": leidos, "registros_escritos": escritos}


def construir_texto_producto(meta: pd.DataFrame, min_caracteres: int = 20) -> pd.DataFrame:
    """Agrega la columna 'texto' (título + características + descripción).

    'texto_util' marca productos con texto suficiente para el modelo de
    contenido; los demás dependerán del componente colaborativo o de
    popularidad.
    """
    meta = meta.copy()
    meta["texto"] = (
        meta["titulo"].fillna("") + " " + meta["caracteristicas"].fillna("") + " "
        + meta["descripcion"].fillna("")
    ).str.strip()
    meta["texto_util"] = meta["texto"].str.len() >= min_caracteres
    return meta


def reporte_calidad_metadatos(meta: pd.DataFrame) -> pd.DataFrame:
    """Proporción de valores vacíos por columna de metadatos."""
    filas = []
    for col in meta.columns:
        serie = meta[col]
        if serie.dtype == object or pd.api.types.is_string_dtype(serie):
            vacios = serie.isna() | (serie.astype(str).str.strip() == "")
        else:
            vacios = serie.isna()
        filas.append({"columna": col, "vacios": int(vacios.sum()),
                      "proporcion_vacios": float(vacios.mean())})
    return pd.DataFrame(filas)
