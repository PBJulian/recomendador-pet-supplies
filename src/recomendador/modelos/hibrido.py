"""Combinación lineal de puntajes colaborativos y de contenido.

s(u, i) = λ · s̃_colab(u, i) + (1 − λ) · s̃_contenido(u, i)

s̃ son puntajes normalizados min-max por usuario sobre su catálogo
candidato (sin productos ya vistos). Un componente constante aporta cero.
"""

from __future__ import annotations

from recomendador.modelos.base import Recomendador, normalizar_minmax_por_usuario


def combinar(colab_norm, contenido_norm, lam: float):
    return lam * colab_norm + (1.0 - lam) * contenido_norm


class RecomendadorHibrido(Recomendador):
    nombre = "hibrido"

    def __init__(self, colaborativo: Recomendador, contenido: Recomendador, lam: float = 0.5):
        self.colaborativo = colaborativo
        self.contenido = contenido
        self.lam = lam

    def hiperparametros(self):
        return {"lambda": self.lam, "colaborativo": self.colaborativo.hiperparametros(),
                "contenido": self.contenido.hiperparametros()}

    def ajustar(self, datos):
        """Ajusta ambos componentes. Si ya vienen ajustados (caso habitual en
        los notebooks), basta con construir el híbrido sin llamar a este método."""
        self.colaborativo.ajustar(datos)
        self.contenido.ajustar(datos)
        return self

    def componentes_normalizados(self, indices_usuarios, excluir=None):
        sc = normalizar_minmax_por_usuario(self.colaborativo.puntuar(indices_usuarios), excluir)
        st = normalizar_minmax_por_usuario(self.contenido.puntuar(indices_usuarios), excluir)
        return sc, st

    def puntuar(self, indices_usuarios, excluir=None):
        sc, st = self.componentes_normalizados(indices_usuarios, excluir)
        return combinar(sc, st, self.lam)
