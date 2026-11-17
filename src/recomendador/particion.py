"""Partición temporal global y construcción de los datos de evaluación.

Convenciones
------------
- Entrenamiento: timestamp < t1. Validación: t1 <= timestamp < t2.
  Prueba: timestamp >= t2. Los cortes son globales (iguales para todos).
- El catálogo son los productos presentes en entrenamiento.
- Usuarios evaluables en un periodo P: al menos `min_interacciones` en
  entrenamiento y al menos un positivo nuevo en P dentro del catálogo.
- Productos excluidos de las recomendaciones: todo lo que el usuario observó
  antes del inicio de P (incluidos los mal valorados).
- Los modelos se entrenan sólo con datos anteriores a t1, también para prueba.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd
import scipy.sparse as sp


def calcular_cortes(df: pd.DataFrame, percentil_t1: float, percentil_t2: float) -> tuple[int, int]:
    """Cortes t1 y t2 (ms) como percentiles de la marca de tiempo."""
    t1, t2 = np.quantile(df["timestamp"].to_numpy(), [percentil_t1, percentil_t2])
    return int(t1), int(t2)


def particionar_temporal(df: pd.DataFrame, t1: int, t2: int) -> dict[str, pd.DataFrame]:
    ts = df["timestamp"]
    return {
        "entrenamiento": df.loc[ts < t1].reset_index(drop=True),
        "validacion": df.loc[(ts >= t1) & (ts < t2)].reset_index(drop=True),
        "prueba": df.loc[ts >= t2].reset_index(drop=True),
    }


@dataclass
class DatosEntrenamiento:
    """Índices y matrices dispersas aprendidos sólo con entrenamiento."""

    usuarios: pd.Index            # posición -> user_id
    productos: pd.Index           # posición -> parent_asin (catálogo)
    positivos: sp.csr_matrix      # usuarios x productos, 1 si rating >= umbral
    vistos: sp.csr_matrix         # usuarios x productos, 1 si hubo cualquier interacción
    n_interacciones: np.ndarray   # interacciones de entrenamiento por usuario
    umbral_positivo: float = 4.0
    info: dict = field(default_factory=dict)

    @property
    def n_usuarios(self) -> int:
        return len(self.usuarios)

    @property
    def n_productos(self) -> int:
        return len(self.productos)


def _matriz(filas, columnas, forma) -> sp.csr_matrix:
    datos = np.ones(len(filas), dtype=np.float32)
    m = sp.csr_matrix((datos, (filas, columnas)), shape=forma)
    m.sum_duplicates()
    m.data[:] = 1.0
    return m


def construir_datos_entrenamiento(entrenamiento: pd.DataFrame, umbral_positivo: float) -> DatosEntrenamiento:
    usuarios = pd.Index(entrenamiento["user_id"].astype(str).unique(), name="user_id")
    productos = pd.Index(entrenamiento["parent_asin"].astype(str).unique(), name="parent_asin")
    u = usuarios.get_indexer(entrenamiento["user_id"].astype(str))
    i = productos.get_indexer(entrenamiento["parent_asin"].astype(str))
    forma = (len(usuarios), len(productos))
    es_positivo = (entrenamiento["rating"] >= umbral_positivo).to_numpy()
    vistos = _matriz(u, i, forma)
    positivos = _matriz(u[es_positivo], i[es_positivo], forma)
    return DatosEntrenamiento(
        usuarios=usuarios, productos=productos, positivos=positivos, vistos=vistos,
        n_interacciones=np.asarray(vistos.sum(axis=1)).ravel().astype(np.int32),
        umbral_positivo=umbral_positivo,
        info={"interacciones": int(len(entrenamiento)), "positivos": int(es_positivo.sum())},
    )


@dataclass
class ConjuntoEvaluacion:
    """Usuarios evaluados, sus objetivos y los productos a excluir."""

    nombre: str
    indices_usuarios: np.ndarray       # posiciones en DatosEntrenamiento.usuarios
    objetivos: sp.csr_matrix           # filas alineadas con indices_usuarios
    excluir: sp.csr_matrix             # filas alineadas con indices_usuarios
    reporte: dict = field(default_factory=dict)

    @property
    def n_usuarios(self) -> int:
        return len(self.indices_usuarios)

    def submuestra(self, n: int, semilla: int) -> "ConjuntoEvaluacion":
        """Muestra aleatoria de usuarios con semilla fija (catálogo intacto)."""
        if n >= self.n_usuarios:
            return self
        rng = np.random.default_rng(semilla)
        filas = np.sort(rng.choice(self.n_usuarios, size=n, replace=False))
        reporte = dict(self.reporte, usuarios_muestreados=int(n), semilla_muestra=semilla)
        return ConjuntoEvaluacion(self.nombre, self.indices_usuarios[filas],
                                  self.objetivos[filas], self.excluir[filas], reporte)


def construir_conjunto_evaluacion(datos: DatosEntrenamiento, periodo: pd.DataFrame,
                                  historial_previo: pd.DataFrame, nombre: str,
                                  min_interacciones: int) -> ConjuntoEvaluacion:
    """Construye objetivos y exclusiones para un periodo de evaluación.

    historial_previo: todas las interacciones anteriores al inicio del
    periodo (entrenamiento para validación; entrenamiento + validación
    para prueba). Sólo se usa para excluir productos ya vistos.
    """
    rep: dict = {"periodo": nombre, "interacciones_periodo": int(len(periodo))}
    periodo = periodo.assign(user_id=periodo["user_id"].astype(str),
                             parent_asin=periodo["parent_asin"].astype(str))
    positivos = periodo.loc[periodo["rating"] >= datos.umbral_positivo]
    rep["positivos_periodo"] = int(len(positivos))

    u = datos.usuarios.get_indexer(positivos["user_id"])
    i = datos.productos.get_indexer(positivos["parent_asin"])
    usuario_conocido = u >= 0
    rep["positivos_usuario_nuevo"] = int((~usuario_conocido).sum())
    en_catalogo = i >= 0
    rep["positivos_fuera_catalogo"] = int((usuario_conocido & ~en_catalogo).sum())

    elegible = np.zeros(datos.n_usuarios, dtype=bool)
    elegible[datos.n_interacciones >= min_interacciones] = True
    usuario_elegible = usuario_conocido & elegible[np.where(usuario_conocido, u, 0)]
    rep["positivos_usuario_historial_corto"] = int((usuario_conocido & en_catalogo & ~usuario_elegible).sum())

    # Productos vistos antes del periodo (para excluir y para filtrar objetivos).
    hist = historial_previo.assign(user_id=historial_previo["user_id"].astype(str),
                                   parent_asin=historial_previo["parent_asin"].astype(str))
    hu = datos.usuarios.get_indexer(hist["user_id"])
    hi = datos.productos.get_indexer(hist["parent_asin"])
    ok = (hu >= 0) & (hi >= 0)
    excluir_total = _matriz(hu[ok], hi[ok], (datos.n_usuarios, datos.n_productos))

    mantener = usuario_conocido & en_catalogo & usuario_elegible
    obj_total = _matriz(u[mantener], i[mantener], (datos.n_usuarios, datos.n_productos))
    ya_visto = obj_total.multiply(excluir_total)
    rep["positivos_ya_vistos"] = int(ya_visto.nnz)
    obj_total = (obj_total - ya_visto).tocsr()
    obj_total.eliminate_zeros()

    filas = np.flatnonzero(np.diff(obj_total.indptr) > 0)
    rep["usuarios_evaluables"] = int(len(filas))
    rep["positivos_evaluables"] = int(obj_total.nnz)
    rep["usuarios_con_positivo_en_periodo"] = int(positivos["user_id"].nunique())
    return ConjuntoEvaluacion(nombre, filas.astype(np.int64), obj_total[filas], excluir_total[filas], rep)
