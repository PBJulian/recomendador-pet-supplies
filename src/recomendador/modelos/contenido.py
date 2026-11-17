"""Recomendación por contenido con TF-IDF y similitud coseno."""

from __future__ import annotations

import numpy as np
import pandas as pd
import scipy.sparse as sp
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

from recomendador.modelos.base import Recomendador


class RecomendadorContenido(Recomendador):
    """TF-IDF sobre título, características y descripción.

    Perfil de usuario = promedio de los vectores TF-IDF de los productos que
    valoró positivamente en entrenamiento (normalizado L2). Puntaje =
    similitud coseno entre perfil y producto. El vocabulario se aprende sólo
    con los productos del catálogo de entrenamiento.
    """

    nombre = "contenido"

    def __init__(self, textos: pd.Series, max_features: int = 50_000, min_df: int = 3,
                 max_df: float = 0.5, ngram_range=(1, 2), sublinear_tf: bool = True):
        self.textos = textos  # índice parent_asin -> texto
        self.parametros = dict(max_features=max_features, min_df=min_df, max_df=max_df,
                               ngram_range=tuple(ngram_range), sublinear_tf=sublinear_tf)

    def hiperparametros(self):
        return dict(self.parametros)

    def ajustar(self, datos):
        textos = self.textos.reindex(datos.productos).fillna("").astype(str)
        self.vectorizador = TfidfVectorizer(stop_words="english", dtype=np.float32,
                                            strip_accents="unicode", **self.parametros)
        self.matriz_productos = normalize(self.vectorizador.fit_transform(textos.to_numpy())).tocsr()
        self.matriz_productos_t = self.matriz_productos.T.tocsr()
        self.positivos = datos.positivos
        self.productos_sin_texto = int((self.matriz_productos.getnnz(axis=1) == 0).sum())
        return self

    def perfiles(self, indices_usuarios: np.ndarray) -> sp.csr_matrix:
        return normalize(self.positivos[indices_usuarios] @ self.matriz_productos)

    def perfil_desde_productos(self, indices_productos: list[int]) -> sp.csr_matrix:
        """Perfil para un usuario nuevo a partir de productos elegidos en la demo."""
        fila = sp.csr_matrix((np.ones(len(indices_productos), dtype=np.float32),
                              (np.zeros(len(indices_productos), dtype=int), indices_productos)),
                             shape=(1, self.matriz_productos.shape[0]))
        return normalize(fila @ self.matriz_productos)

    def puntuar_perfiles(self, perfiles: sp.csr_matrix) -> np.ndarray:
        return (perfiles @ self.matriz_productos_t).toarray().astype(np.float32)

    def puntuar(self, indices_usuarios, excluir=None):
        return self.puntuar_perfiles(self.perfiles(indices_usuarios))

    def terminos_compartidos(self, perfil: sp.csr_matrix, indice_producto: int, n: int = 5) -> list[str]:
        """Términos con mayor contribución a la similitud perfil-producto.

        Sirve para explicar una recomendación; no implica causalidad.
        """
        contrib = perfil.multiply(self.matriz_productos[indice_producto]).tocoo()
        if contrib.nnz == 0:
            return []
        orden = np.argsort(-contrib.data)[:n]
        vocab = self.vectorizador.get_feature_names_out()
        return [vocab[j] for j in contrib.col[orden]]
