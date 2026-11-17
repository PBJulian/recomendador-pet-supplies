"""Interfaz común de los recomendadores."""

from __future__ import annotations

import numpy as np
import scipy.sparse as sp

from recomendador.particion import DatosEntrenamiento


class Recomendador:
    """Todos los modelos aprenden sólo de DatosEntrenamiento y devuelven
    una matriz densa de puntajes (usuarios del bloque x catálogo completo).
    El evaluador se encarga de excluir productos vistos y ordenar.
    """

    nombre: str = "base"

    def ajustar(self, datos: DatosEntrenamiento) -> "Recomendador":
        raise NotImplementedError

    def puntuar(self, indices_usuarios: np.ndarray,
                excluir: sp.csr_matrix | None = None) -> np.ndarray:
        raise NotImplementedError

    def hiperparametros(self) -> dict:
        return {}


def normalizar_minmax_por_usuario(puntajes: np.ndarray,
                                  excluir: sp.csr_matrix | None = None) -> np.ndarray:
    """Escala cada fila a [0, 1] usando sólo los productos candidatos.

    Si un usuario tiene puntajes constantes entre sus candidatos, la fila
    queda en cero (el componente no aporta), como define el plan.
    """
    s = puntajes.astype(np.float32, copy=True)
    if excluir is not None and excluir.nnz:
        mascara = excluir.toarray().astype(bool)
        s_min = np.where(mascara, np.inf, s).min(axis=1, keepdims=True)
        s_max = np.where(mascara, -np.inf, s).max(axis=1, keepdims=True)
    else:
        s_min = s.min(axis=1, keepdims=True)
        s_max = s.max(axis=1, keepdims=True)
    rango = s_max - s_min
    constante = ~(rango > 0)
    s = (s - s_min) / np.where(constante, 1.0, rango)
    s[constante.ravel()] = 0.0
    return s
