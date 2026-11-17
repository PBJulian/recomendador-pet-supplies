"""Filtrado colaborativo con ALS para retroalimentación implícita."""

from __future__ import annotations

import os

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")  # recomendado por implicit

import numpy as np
from implicit.cpu.als import AlternatingLeastSquares

from recomendador.modelos.base import Recomendador


class RecomendadorALS(Recomendador):
    """ALS (Hu, Koren y Volinsky, 2008) sobre la matriz de positivos.

    Confianza c_ui = 1 + alpha * r_ui con r_ui binario. Se ajustan dimensión
    (factors), regularización, iteraciones y alpha en validación.
    """

    nombre = "colaborativo_als"

    def __init__(self, factors: int = 64, regularization: float = 0.01,
                 iterations: int = 15, alpha: float = 1.0, semilla: int = 42):
        self.parametros = dict(factors=factors, regularization=regularization,
                               iterations=iterations, alpha=alpha)
        self.semilla = semilla

    def hiperparametros(self):
        return dict(self.parametros)

    def ajustar(self, datos):
        self.modelo = AlternatingLeastSquares(random_state=self.semilla, dtype=np.float32,
                                              **self.parametros)
        self.modelo.fit(datos.positivos.astype(np.float32), show_progress=False)
        self.factores_usuario = np.asarray(self.modelo.user_factors, dtype=np.float32)
        self.factores_producto = np.asarray(self.modelo.item_factors, dtype=np.float32)
        return self

    def puntuar(self, indices_usuarios, excluir=None):
        return self.factores_usuario[indices_usuarios] @ self.factores_producto.T
