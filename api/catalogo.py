"""Búsqueda, filtros y serialización del catálogo para la tienda web."""

from __future__ import annotations

import numpy as np
import pandas as pd

from api.etiquetas import ETIQUETA_TIPO, TIPOS_MASCOTA, etiqueta_categoria


def _limpio(valor):
    """None en lugar de NaN para que el JSON sea válido."""
    if valor is None:
        return None
    if isinstance(valor, float) and (np.isnan(valor) or valor <= 0):
        return None
    return valor


class Catalogo:
    def __init__(self, productos: pd.DataFrame, popularidad: np.ndarray,
                 extra: pd.DataFrame | None = None):
        self.n = len(productos)
        self.titulos = productos["titulo"].fillna("").to_numpy(dtype=object)
        self._titulos_min = pd.Series(self.titulos).str.lower()
        self._titulos_min_np = self._titulos_min.to_numpy(dtype=object)
        self.tipos = productos["categoria_nivel_1"].fillna("").to_numpy(dtype=object)
        self.tiendas = productos["tienda"].fillna("").to_numpy(dtype=object)
        self.precios = productos["precio"].to_numpy(dtype=float)
        self.imagenes = productos["imagen_url"].fillna("").to_numpy(dtype=object)
        self.asins = productos["parent_asin"].to_numpy(dtype=object)
        if extra is not None and len(extra) == self.n:
            self.categorias = extra["categoria"].fillna("").to_numpy(dtype=object)
            self.resumenes = extra["resumen"].fillna("").to_numpy(dtype=object)
        else:
            self.categorias = np.full(self.n, "", dtype=object)
            self.resumenes = np.full(self.n, "", dtype=object)
        self.popularidad = np.asarray(popularidad)
        self.con_imagen = self.imagenes != ""
        self.orden_popular = np.argsort(-self.popularidad, kind="stable")
        self._facetas: dict[str, list[dict]] = {}

    # -- serialización ------------------------------------------------------
    def producto(self, i: int, detalle: bool = False) -> dict:
        i = int(i)
        tipo = self.tipos[i]
        categoria = self.categorias[i]
        datos = {
            "indice": i,
            "asin": self.asins[i],
            "titulo": self.titulos[i],
            "tipo": tipo if tipo in ETIQUETA_TIPO else "",
            "tipo_etiqueta": ETIQUETA_TIPO.get(tipo, "Otros"),
            "categoria": categoria,
            "categoria_etiqueta": etiqueta_categoria(categoria) if categoria else "",
            "tienda": self.tiendas[i],
            "precio": _limpio(float(self.precios[i])),
            "imagen": self.imagenes[i] or None,
        }
        if detalle:
            datos["resumen"] = self.resumenes[i]
            datos["url_amazon"] = f"https://www.amazon.com/dp/{self.asins[i]}"
        return datos

    def validar(self, indices) -> list[int]:
        return [int(i) for i in indices if 0 <= int(i) < self.n]

    # -- consulta -------------------------------------------------------------
    def _mascara(self, tipo: str | None, categoria: str | None) -> np.ndarray:
        mascara = self.con_imagen.copy()
        if tipo:
            mascara &= self.tipos == tipo
        if categoria:
            mascara &= self.categorias == categoria
        return mascara

    def buscar(self, q: str = "", tipo: str | None = None, categoria: str | None = None,
               pagina: int = 0, limite: int = 24) -> tuple[list[dict], int]:
        mascara = self._mascara(tipo, categoria)
        texto = " ".join(q.lower().split())
        for token in texto.split():
            mascara &= self._titulos_min.str.contains(token, regex=False).to_numpy()
        candidatos = self.orden_popular[mascara[self.orden_popular]]
        if texto:  # los títulos que empiezan por la búsqueda van primero; luego, popularidad
            empieza = np.fromiter((self._titulos_min_np[i].startswith(texto) for i in candidatos),
                                  dtype=bool, count=len(candidatos))
            candidatos = np.concatenate([candidatos[empieza], candidatos[~empieza]])
        inicio = pagina * limite
        return [self.producto(i) for i in candidatos[inicio:inicio + limite]], int(len(candidatos))

    def tipos_con_conteo(self) -> list[dict]:
        return [{"clave": clave, "etiqueta": etiqueta,
                 "n": int(((self.tipos == clave) & self.con_imagen).sum())}
                for clave, etiqueta in TIPOS_MASCOTA]

    def facetas(self, tipo: str | None = None, maximo: int = 14) -> list[dict]:
        clave = tipo or ""
        if clave not in self._facetas:
            conteo = pd.Series(self.categorias[self._mascara(tipo, None)]).value_counts()
            self._facetas[clave] = [
                {"clave": k, "etiqueta": etiqueta_categoria(k), "n": int(n)}
                for k, n in conteo.items() if k][:maximo]
        return self._facetas[clave]

    def tipo_predominante(self, indices) -> tuple[str, float]:
        """Tipo de mascota más frecuente entre `indices` y su proporción."""
        tipos = [self.tipos[i] for i in indices if self.tipos[i] in ETIQUETA_TIPO]
        if not tipos:
            return "", 0.0
        valores, cuentas = np.unique(np.array(tipos, dtype=object), return_counts=True)
        mejor = int(np.argmax(cuentas))
        return str(valores[mejor]), float(cuentas[mejor] / len(tipos))
