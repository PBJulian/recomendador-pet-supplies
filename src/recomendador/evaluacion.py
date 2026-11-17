"""Evaluación top-k por bloques con el mismo protocolo para todos los modelos."""

from __future__ import annotations

import time
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from recomendador.metricas import ndcg_at_k, recall_at_k, relevancia_binaria, top_k
from recomendador.modelos.base import Recomendador, normalizar_minmax_por_usuario
from recomendador.modelos.hibrido import combinar
from recomendador.particion import ConjuntoEvaluacion, DatosEntrenamiento

GRUPOS_HISTORIAL = [(5, 9), (10, 19), (20, 49), (50, np.inf)]


def etiqueta_grupo_historial(n: np.ndarray) -> np.ndarray:
    etiquetas = np.full(len(n), "<5", dtype=object)
    for lo, hi in GRUPOS_HISTORIAL:
        etiqueta = f"{lo}+" if np.isinf(hi) else f"{lo}-{hi}"
        etiquetas[(n >= lo) & (n <= hi)] = etiqueta
    return etiquetas


@dataclass
class ResultadoEvaluacion:
    modelo: str
    periodo: str
    por_usuario: pd.DataFrame
    resumen: dict
    recomendaciones: np.ndarray | None = None  # (usuarios x k) índices de producto
    hiperparametros: dict = field(default_factory=dict)


def _aplicar_exclusiones(puntajes: np.ndarray, excluir) -> np.ndarray:
    filas, columnas = excluir.nonzero()
    puntajes[filas, columnas] = -np.inf
    return puntajes


def _respaldo_si_constante(puntajes: np.ndarray, respaldo: np.ndarray | None) -> np.ndarray:
    """Usuarios cuyo modelo no distingue productos (fila constante) reciben
    los puntajes de popularidad. Devuelve la máscara de filas afectadas."""
    constante = ~(np.ptp(puntajes, axis=1) > 0)
    if respaldo is not None and constante.any():
        puntajes[constante] = respaldo
    return constante


def _metricas_bloque(recomendados, objetivos):
    rel = relevancia_binaria(recomendados, objetivos)
    n_rel = np.diff(objetivos.indptr)
    return recall_at_k(rel, n_rel), ndcg_at_k(rel, n_rel), rel.sum(axis=1), n_rel


def _resumir(df: pd.DataFrame, recomendaciones: np.ndarray, n_catalogo: int, k: int,
             segundos: float) -> dict:
    validas = recomendaciones[recomendaciones >= 0]
    tiempos = df["segundos_por_usuario"].to_numpy()
    return {
        "usuarios": int(len(df)),
        f"ndcg@{k}": float(df["ndcg"].mean()),
        f"recall@{k}": float(df["recall"].mean()),
        "hit_rate": float((df["aciertos"] > 0).mean()),
        "cobertura_catalogo": float(len(np.unique(validas)) / n_catalogo),
        "proporcion_listas_completas": float((recomendaciones >= 0).all(axis=1).mean()),
        "proporcion_respaldo_popularidad": float(df["respaldo"].mean()),
        "segundos_totales": float(segundos),
        "ms_por_usuario_en_bloque_p50": float(np.quantile(tiempos, 0.5) * 1000),
        "ms_por_usuario_en_bloque_p95": float(np.quantile(tiempos, 0.95) * 1000),
    }


def evaluar_modelo(modelo: Recomendador, conjunto: ConjuntoEvaluacion, datos: DatosEntrenamiento,
                   k: int = 10, tamano_bloque: int = 2000,
                   respaldo: np.ndarray | None = None) -> ResultadoEvaluacion:
    """Evalúa un modelo sobre el catálogo completo procesando usuarios por bloques."""
    partes, recomendaciones = [], []
    inicio_total = time.perf_counter()
    for inicio in range(0, conjunto.n_usuarios, tamano_bloque):
        fin = min(inicio + tamano_bloque, conjunto.n_usuarios)
        idx = conjunto.indices_usuarios[inicio:fin]
        excluir = conjunto.excluir[inicio:fin]
        t0 = time.perf_counter()
        puntajes = modelo.puntuar(idx, excluir).astype(np.float32, copy=False)
        usa_respaldo = _respaldo_si_constante(puntajes, respaldo)
        puntajes = _aplicar_exclusiones(puntajes, excluir)
        recomendados = top_k(puntajes, k)
        dt = time.perf_counter() - t0
        rec, ndcg, aciertos, n_rel = _metricas_bloque(recomendados, conjunto.objetivos[inicio:fin])
        partes.append(pd.DataFrame({
            "indice_usuario": idx, "n_entrenamiento": datos.n_interacciones[idx],
            "n_relevantes": n_rel, "aciertos": aciertos, "recall": rec, "ndcg": ndcg,
            "respaldo": usa_respaldo, "segundos_por_usuario": dt / len(idx),
        }))
        recomendaciones.append(recomendados)
    df = pd.concat(partes, ignore_index=True)
    df["grupo_historial"] = etiqueta_grupo_historial(df["n_entrenamiento"].to_numpy())
    recs = np.vstack(recomendaciones)
    resumen = _resumir(df, recs, datos.n_productos, k, time.perf_counter() - inicio_total)
    return ResultadoEvaluacion(modelo.nombre, conjunto.nombre, df, resumen, recs,
                               modelo.hiperparametros())


def evaluar_rejilla_hibrido(colaborativo: Recomendador, contenido: Recomendador,
                            conjunto: ConjuntoEvaluacion, datos: DatosEntrenamiento,
                            lambdas: list[float], k: int = 10, tamano_bloque: int = 2000,
                            respaldo: np.ndarray | None = None) -> dict[float, ResultadoEvaluacion]:
    """Evalúa todos los valores de λ calculando cada componente una sola vez por bloque."""
    partes = {lam: [] for lam in lambdas}
    recs = {lam: [] for lam in lambdas}
    tiempos = {lam: 0.0 for lam in lambdas}
    for inicio in range(0, conjunto.n_usuarios, tamano_bloque):
        fin = min(inicio + tamano_bloque, conjunto.n_usuarios)
        idx = conjunto.indices_usuarios[inicio:fin]
        excluir = conjunto.excluir[inicio:fin]
        objetivos = conjunto.objetivos[inicio:fin]
        t0 = time.perf_counter()
        sc = normalizar_minmax_por_usuario(colaborativo.puntuar(idx), excluir)
        st = normalizar_minmax_por_usuario(contenido.puntuar(idx), excluir)
        t_componentes = time.perf_counter() - t0
        for lam in lambdas:
            t1 = time.perf_counter()
            puntajes = combinar(sc, st, lam)
            usa_respaldo = _respaldo_si_constante(puntajes, respaldo)
            puntajes = _aplicar_exclusiones(puntajes, excluir)
            recomendados = top_k(puntajes, k)
            dt = t_componentes + (time.perf_counter() - t1)
            tiempos[lam] += dt
            rec, ndcg, aciertos, n_rel = _metricas_bloque(recomendados, objetivos)
            partes[lam].append(pd.DataFrame({
                "indice_usuario": idx, "n_entrenamiento": datos.n_interacciones[idx],
                "n_relevantes": n_rel, "aciertos": aciertos, "recall": rec, "ndcg": ndcg,
                "respaldo": usa_respaldo, "segundos_por_usuario": dt / len(idx),
            }))
            recs[lam].append(recomendados)
    resultados = {}
    for lam in lambdas:
        df = pd.concat(partes[lam], ignore_index=True)
        df["grupo_historial"] = etiqueta_grupo_historial(df["n_entrenamiento"].to_numpy())
        r = np.vstack(recs[lam])
        resumen = _resumir(df, r, datos.n_productos, k, tiempos[lam])
        resultados[lam] = ResultadoEvaluacion(
            "hibrido", conjunto.nombre, df, resumen, r,
            {"lambda": lam, "colaborativo": colaborativo.hiperparametros(),
             "contenido": contenido.hiperparametros()})
    return resultados


def resumen_por_grupo(resultados: list[ResultadoEvaluacion], metrica: str = "ndcg") -> pd.DataFrame:
    """Tabla métrica promedio por grupo de historial (filas) y modelo (columnas)."""
    filas = []
    for r in resultados:
        g = r.por_usuario.groupby("grupo_historial")[metrica].agg(["mean", "size"])
        g["modelo"] = r.modelo if r.modelo != "hibrido" else f"hibrido_λ={r.hiperparametros['lambda']}"
        filas.append(g.reset_index())
    tabla = pd.concat(filas)
    pivote = tabla.pivot(index="grupo_historial", columns="modelo", values="mean")
    pivote["usuarios"] = tabla.groupby("grupo_historial")["size"].first()
    orden = [f"{lo}+" if np.isinf(hi) else f"{lo}-{hi}" for lo, hi in GRUPOS_HISTORIAL]
    return pivote.reindex([o for o in orden if o in pivote.index])


def medir_latencia(modelo: Recomendador, conjunto: ConjuntoEvaluacion, n: int = 200,
                   k: int = 10, semilla: int = 42) -> dict:
    """Latencia de inferencia de un usuario a la vez (sin precálculo)."""
    rng = np.random.default_rng(semilla)
    filas = rng.choice(conjunto.n_usuarios, size=min(n, conjunto.n_usuarios), replace=False)
    tiempos = []
    for f in filas:
        idx = conjunto.indices_usuarios[f:f + 1]
        excluir = conjunto.excluir[f:f + 1]
        t0 = time.perf_counter()
        p = modelo.puntuar(idx, excluir)
        p = _aplicar_exclusiones(p.astype(np.float32, copy=False), excluir)
        top_k(p, k)
        tiempos.append(time.perf_counter() - t0)
    t = np.array(tiempos) * 1000
    return {"modelo": modelo.nombre, "n": len(t), "latencia_ms_p50": float(np.quantile(t, 0.5)),
            "latencia_ms_p95": float(np.quantile(t, 0.95)), "latencia_ms_max": float(t.max())}
