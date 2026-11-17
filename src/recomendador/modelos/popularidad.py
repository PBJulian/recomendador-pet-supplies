"""Referencia mínima: popularidad en entrenamiento."""

from __future__ import annotations

import numpy as np

from recomendador.modelos.base import Recomendador


class RecomendadorPopularidad(Recomendador):
    """Ordena por número de usuarios distintos con interacción positiva en
    entrenamiento. Es la misma lista para todos (salvo exclusiones) y sirve
    también como alternativa para usuarios sin historial.
    """

    nombre = "popularidad"

    def ajustar(self, datos):
        self.conteo_positivos = np.asarray(datos.positivos.sum(axis=0)).ravel().astype(np.float32)
        return self

    def puntuar(self, indices_usuarios, excluir=None):
        return np.broadcast_to(self.conteo_positivos,
                               (len(indices_usuarios), len(self.conteo_positivos))).copy()

    def puntuar_vector(self) -> np.ndarray:
        return self.conteo_positivos
