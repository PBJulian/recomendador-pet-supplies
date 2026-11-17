"""Métricas top-k por usuario y comparación por remuestreo."""

from __future__ import annotations

import numpy as np
import scipy.sparse as sp


def top_k(puntajes: np.ndarray, k: int) -> np.ndarray:
    """Índices de los k mayores puntajes por fila, ordenados de mayor a menor.

    Los productos excluidos deben venir con -inf; si una fila tiene menos de k
    candidatos válidos, las posiciones sobrantes se marcan con -1.
    """
    k = min(k, puntajes.shape[1])
    parte = np.argpartition(-puntajes, k - 1, axis=1)[:, :k]
    valores = np.take_along_axis(puntajes, parte, axis=1)
    orden = np.argsort(-valores, axis=1, kind="stable")
    indices = np.take_along_axis(parte, orden, axis=1)
    valores = np.take_along_axis(valores, orden, axis=1)
    indices[~np.isfinite(valores)] = -1
    return indices


def relevancia_binaria(recomendados: np.ndarray, objetivos: sp.csr_matrix) -> np.ndarray:
    """Matriz (usuarios x k) con 1 si el producto recomendado es relevante."""
    rel = np.zeros(recomendados.shape, dtype=np.float32)
    for fila in range(recomendados.shape[0]):
        inicio, fin = objetivos.indptr[fila], objetivos.indptr[fila + 1]
        relevantes = objetivos.indices[inicio:fin]
        rel[fila] = np.isin(recomendados[fila], relevantes) & (recomendados[fila] >= 0)
    return rel


def recall_at_k(rel: np.ndarray, n_relevantes: np.ndarray) -> np.ndarray:
    """|L ∩ R| / |R| por usuario (definición del plan, sin min(k, |R|))."""
    return rel.sum(axis=1) / np.maximum(n_relevantes, 1)


def ndcg_at_k(rel: np.ndarray, n_relevantes: np.ndarray) -> np.ndarray:
    k = rel.shape[1]
    descuentos = 1.0 / np.log2(np.arange(2, k + 2))
    dcg = (rel * descuentos).sum(axis=1)
    acumulado_ideal = np.concatenate([[0.0], np.cumsum(descuentos)])
    idcg = acumulado_ideal[np.minimum(n_relevantes, k)]
    return np.where(idcg > 0, dcg / np.where(idcg > 0, idcg, 1), 0.0)


def intervalo_bootstrap_diferencia(metrica_a: np.ndarray, metrica_b: np.ndarray,
                                   n_remuestreos: int = 1000, semilla: int = 42,
                                   nivel: float = 0.95) -> dict:
    """IC por remuestreo pareado de usuarios para mean(a) - mean(b)."""
    assert metrica_a.shape == metrica_b.shape
    rng = np.random.default_rng(semilla)
    dif = metrica_a - metrica_b
    n = len(dif)
    medias = np.empty(n_remuestreos)
    for r in range(n_remuestreos):
        medias[r] = dif[rng.integers(0, n, n)].mean()
    alfa = (1 - nivel) / 2
    return {
        "diferencia": float(dif.mean()),
        "ic_inferior": float(np.quantile(medias, alfa)),
        "ic_superior": float(np.quantile(medias, 1 - alfa)),
        "n_usuarios": int(n),
        "n_remuestreos": int(n_remuestreos),
    }
