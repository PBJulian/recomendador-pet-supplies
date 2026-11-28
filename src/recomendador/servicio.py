"""Servicio de recomendación para la demo a partir de artefactos precalculados.

Usa la misma lógica que la evaluación (normalización min-max sobre
candidatos, exclusión de vistos, combinación con λ) para que la demo y los
resultados offline sean consistentes. No entrena ni descarga datos.
"""

from __future__ import annotations

import time
from dataclasses import dataclass

import numpy as np
import pandas as pd
import scipy.sparse as sp
from sklearn.preprocessing import normalize

from recomendador.metricas import top_k
from recomendador.modelos.base import normalizar_minmax_por_usuario
from recomendador.modelos.hibrido import combinar


@dataclass
class Recomendacion:
    tabla: pd.DataFrame
    estrategia: str
    milisegundos: float


class ServicioRecomendacion:
    def __init__(self, artefactos: dict):
        self.a = artefactos
        self.lam = float(artefactos["seleccion"]["lambda"])
        self.productos = artefactos["productos"]
        self.matriz_productos = artefactos["matriz_productos"].tocsr()
        self.matriz_productos_t = self.matriz_productos.T.tocsr()
        self.vocabulario = artefactos["vectorizador"].get_feature_names_out()
        self.n_productos = len(self.productos)

    # -- puntajes ---------------------------------------------------------
    def _perfil(self, indices_productos) -> sp.csr_matrix:
        fila = sp.csr_matrix((np.ones(len(indices_productos), dtype=np.float32),
                              (np.zeros(len(indices_productos), dtype=int), indices_productos)),
                             shape=(1, self.n_productos))
        return normalize(fila @ self.matriz_productos)

    def _contenido(self, perfil) -> np.ndarray:
        return (perfil @ self.matriz_productos_t).toarray().astype(np.float32)

    def _colaborativo(self, pos_usuario: int) -> np.ndarray:
        return (self.a["factores_usuario"][pos_usuario] @ self.a["factores_producto"].T)[None, :]

    def _mascara(self, excluidos, tipo_mascota: str | None) -> np.ndarray:
        mascara = np.zeros(self.n_productos, dtype=bool)
        mascara[np.asarray(excluidos, dtype=int)] = True
        if tipo_mascota:
            mascara |= (self.productos["categoria_nivel_1"].fillna("") != tipo_mascota).to_numpy()
        return mascara

    def _ordenar(self, puntajes, mascara, k):
        puntajes = puntajes.astype(np.float32, copy=True)
        puntajes[0, mascara] = -np.inf
        recs = top_k(puntajes, k)[0]
        return recs[recs >= 0]

    def _terminos(self, perfil, indice: int, n: int = 4) -> list[str]:
        contrib = perfil.multiply(self.matriz_productos[indice]).tocoo()
        if contrib.nnz == 0:
            return []
        orden = np.argsort(-contrib.data)[:n]
        return [self.vocabulario[j] for j in contrib.col[orden]]

    def _parecido_en_origen(self, origen, indice: int) -> int | None:
        """Producto de `origen` con mayor similitud de texto (coseno) con `indice`."""
        origen = np.asarray(origen, dtype=int)
        if len(origen) == 0:
            return None
        sim = (self.matriz_productos[origen] @ self.matriz_productos[indice].T).toarray().ravel()
        mejor = int(np.argmax(sim))
        return int(origen[mejor]) if sim[mejor] > 0 else None

    def _tabla(self, recs, perfil, explicacion_base, motivo_base=None, origen=None,
               peso_colab=None) -> pd.DataFrame:
        """explicacion_base / motivo_base: valor común o función índice_producto -> valor.

        Además del texto (`explicacion`, usado por la demo Streamlit) devuelve campos
        estructurados para otras interfaces: `motivo` (colaborativo | contenido |
        popularidad), `terminos`, `parecido_a` (producto del historial con mayor
        similitud de texto, sólo cuando el motivo es contenido) y `peso_colaborativo`.
        """
        filas = []
        for pos, i in enumerate(recs, start=1):
            terminos = self._terminos(perfil, i) if perfil is not None else []
            explicacion = explicacion_base(i) if callable(explicacion_base) else explicacion_base
            motivo = motivo_base(i) if callable(motivo_base) else motivo_base
            if terminos:
                explicacion += " Comparte términos con tu historial: " + ", ".join(terminos) + "."
            parecido = (self._parecido_en_origen(origen, i)
                        if motivo == "contenido" and origen is not None else None)
            fila = self.productos.iloc[i]
            filas.append({"posicion": pos, "indice": int(i), "titulo": fila["titulo"],
                          "tipo_mascota": fila.get("categoria_nivel_1", ""), "precio": fila.get("precio"),
                          "imagen_url": fila.get("imagen_url", ""), "explicacion": explicacion.strip(),
                          "motivo": motivo, "terminos": list(terminos), "parecido_a": parecido,
                          "peso_colaborativo": None if peso_colab is None else float(peso_colab(i))})
        return pd.DataFrame(filas)

    # -- API pública ------------------------------------------------------
    def historial(self, pos_usuario: int) -> np.ndarray:
        return self.a["positivos"][pos_usuario].indices

    def recomendar_usuario(self, pos_usuario: int, k: int = 10,
                           tipo_mascota: str | None = None) -> Recomendacion:
        """Usuario con historial: híbrido con el λ elegido en validación."""
        t0 = time.perf_counter()
        vistos = self.a["vistos"][pos_usuario].indices
        positivos = self.historial(pos_usuario)
        excluir = sp.csr_matrix((np.ones(len(vistos), dtype=np.float32),
                                 (np.zeros(len(vistos), dtype=int), vistos)), shape=(1, self.n_productos))
        perfil = self._perfil(positivos) if len(positivos) else None
        sc = normalizar_minmax_por_usuario(self._colaborativo(pos_usuario), excluir)
        st = (normalizar_minmax_por_usuario(self._contenido(perfil), excluir) if perfil is not None
              else np.zeros_like(sc))
        puntajes = combinar(sc, st, self.lam)
        estrategia = f"híbrido (λ = {self.lam})"
        if not np.ptp(puntajes) > 0:
            puntajes, estrategia = self.a["popularidad"][None, :], "popularidad (respaldo)"
        recs = self._ordenar(puntajes, self._mascara(vistos, tipo_mascota), k)
        aporte_colab, aporte_contenido = self.lam * sc[0], (1 - self.lam) * st[0]

        def motivo(i):
            if estrategia.startswith("popularidad"):
                return "popularidad"
            return "colaborativo" if aporte_colab[i] >= aporte_contenido[i] else "contenido"

        def base(i):
            return {"popularidad": "Entre los más valorados positivamente en entrenamiento.",
                    "colaborativo": "Principalmente por patrones de usuarios con historial parecido (colaborativo).",
                    "contenido": "Principalmente por similitud de texto con tu historial (contenido)."}[motivo(i)]

        def peso_colab(i):
            total = aporte_colab[i] + aporte_contenido[i]
            return aporte_colab[i] / total if total > 0 else self.lam

        tabla = self._tabla(recs, perfil, base, motivo, positivos if len(positivos) else None,
                            None if estrategia.startswith("popularidad") else peso_colab)
        return Recomendacion(tabla, estrategia, (time.perf_counter() - t0) * 1000)

    def recomendar_nuevo(self, indices_elegidos: list[int], k: int = 10,
                         tipo_mascota: str | None = None) -> Recomendacion:
        """Usuario nuevo: contenido si eligió productos; si no, popularidad."""
        t0 = time.perf_counter()
        if indices_elegidos:
            perfil = self._perfil(indices_elegidos)
            puntajes, estrategia = self._contenido(perfil), "contenido (selección inicial)"
        else:
            perfil, puntajes, estrategia = None, self.a["popularidad"][None, :], "popularidad"
        recs = self._ordenar(puntajes, self._mascara(indices_elegidos, tipo_mascota), k)
        base = "" if perfil is not None else "Entre los más valorados positivamente en entrenamiento."
        motivo = "contenido" if perfil is not None else "popularidad"
        tabla = self._tabla(recs, perfil, base, motivo, indices_elegidos if perfil is not None else None)
        return Recomendacion(tabla, estrategia, (time.perf_counter() - t0) * 1000)
