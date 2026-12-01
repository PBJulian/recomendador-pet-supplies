"""Recomendaciones de tienda a partir de vecinos de producto (sin cuenta ni historial guardado).

* `tambien`: "clientes con gustos parecidos también valoraron". Primero, productos que valoraron
  bien al menos MIN_COMUNES de los mismos clientes (coocurrencia en la matriz de positivos de
  entrenamiento, ordenada por coseno con encogimiento); si no alcanzan, se completa con el
  producto punto de los factores ALS, que es como puntúa el componente colaborativo, limitado
  al mismo tipo de mascota (en productos con pocas valoraciones ALS tiende a lo popular).
* `navegacion`: "inspirado en lo que viste". Para los productos que la persona abrió en esta
  sesión se toman sus N vecinos colaborativos (ALS) y sus N vecinos de texto (TF-IDF); cada
  componente se suma, se normaliza min-max sobre los candidatos y se combinan con el mismo λ del
  híbrido. Es la misma idea del modelo evaluado aplicada a un visitante anónimo: no se usan
  factores de usuario porque el visitante no existe en el entrenamiento.

La versión estática de la web (frontend/src/estatico/motor.ts) aplica exactamente este cálculo
sobre los mismos N vecinos precalculados, así que ambas devuelven las mismas listas.
"""

from __future__ import annotations

import numpy as np

N_VECINOS = 30
TIPOS = {"Dogs", "Cats", "Fish & Aquatic Pets", "Birds", "Small Animals", "Reptiles & Amphibians", "Horses"}
ALIAS_TIPO = {"Top Dog Supplies": "Dogs", "Top Cat Supplies": "Cats"}
MIN_COMUNES = 3
ENCOGIMIENTO = 10.0


class Navegacion:
    def __init__(self, artefactos: dict, servicio, con_imagen: np.ndarray, tipos: np.ndarray | None = None):
        self.factores = np.asarray(artefactos["factores_producto"], dtype=np.float32)
        positivos = artefactos["positivos"].tocsr().astype(np.float32)
        positivos.data[:] = 1
        self.positivos = positivos
        self.positivos_t = positivos.T.tocsr()
        self.n_positivos = np.asarray(positivos.sum(axis=0)).ravel()
        self.servicio = servicio
        self.lam = float(artefactos["seleccion"]["lambda"])
        self.con_imagen = np.asarray(con_imagen, dtype=bool)
        self.tipos = (np.asarray([ALIAS_TIPO.get(t, t) for t in tipos], dtype=object) if tipos is not None
                      else np.full(len(self.con_imagen), "", dtype=object))
        self._tipo_inferido: dict[int, str] = {}

    def tipo_efectivo(self, i: int) -> str:
        """Tipo de mascota del producto; si los datos no lo traen, el más común entre sus 10 vecinos de texto."""
        if self.tipos[i] in TIPOS:
            return self.tipos[i]
        if i not in self._tipo_inferido:
            vecinos = [self.tipos[j] for j in self.vecinos_texto(int(i), 10)[0] if self.tipos[j] in TIPOS]
            self._tipo_inferido[i] = max(set(vecinos), key=vecinos.count) if vecinos else ""
        return self._tipo_inferido[i]

    @staticmethod
    def _top(puntajes: np.ndarray, i: int, n: int) -> tuple[np.ndarray, np.ndarray]:
        puntajes = puntajes.astype(np.float32, copy=True)
        puntajes[i] = -np.inf
        n = min(n, len(puntajes) - 1)
        top = np.argpartition(-puntajes, n)[:n] if n < len(puntajes) else np.arange(len(puntajes))
        top = top[np.lexsort((top, -puntajes[top]))]
        top = top[puntajes[top] > 0]
        return top, puntajes[top]

    def vecinos_texto(self, i: int, n: int = N_VECINOS):
        s = self.servicio
        return self._top((s.matriz_productos[i] @ s.matriz_productos_t).toarray().ravel(), i, n)

    def tambien(self, i: int, k: int) -> list[int]:
        return self.tambien_lote(np.array([i]), k)[0]

    def tambien_lote(self, indices: np.ndarray, k: int) -> list[list[int]]:
        """Para varios productos a la vez (lo usa también la exportación estática)."""
        indices = np.asarray(indices, dtype=int)
        comunes = (self.positivos_t[indices] @ self.positivos).toarray()
        comunes[np.arange(len(indices)), indices] = 0
        sim = comunes / (np.sqrt(self.n_positivos[indices][:, None] * self.n_positivos[None, :]) + ENCOGIMIENTO)
        sim[(comunes < MIN_COMUNES) | ~self.con_imagen[None, :]] = 0
        punto = self.factores[indices] @ self.factores.T
        punto[np.arange(len(indices)), indices] = -np.inf
        punto[:, ~self.con_imagen] = -np.inf
        salida = []
        for f in range(len(indices)):
            validos = np.flatnonzero(sim[f] > 0)
            orden = validos[np.lexsort((validos, -sim[f, validos]))][:k].tolist()
            if len(orden) < k:
                fila = punto[f]
                tipo = self.tipo_efectivo(int(indices[f]))
                if tipo:
                    fila = np.where(self.tipos == tipo, fila, -np.inf)
                m = min(k + len(orden), len(fila) - 1)
                cand = np.argpartition(-fila, m)[:m]
                cand = cand[np.lexsort((cand, -fila[cand]))]
                ya = set(orden)
                orden += [int(j) for j in cand if j not in ya and fila[j] > 0][:k - len(orden)]
            salida.append([int(j) for j in orden])
        return salida

    def navegacion(self, indices: list[int], k: int) -> list[dict]:
        """`indices`: productos vistos, del más reciente al más antiguo."""
        vistos = set(indices)
        listas = {
            "colaborativo": [self.tambien(i, N_VECINOS) for i in indices],
            "contenido": [[int(j) for j in self.vecinos_texto(i)[0]] for i in indices],
        }
        ordenados = {}
        for motivo, por_visto in listas.items():
            puntaje: dict[int, float] = {}
            origen: dict[int, tuple[int, float]] = {}
            for n, (i, lista) in enumerate(zip(indices, por_visto)):
                reciente = 1.0 / (1.0 + 0.5 * n)
                for r, j in enumerate(lista):
                    if j in vistos or not self.con_imagen[j]:
                        continue
                    aporte = reciente * (1.0 - r / N_VECINOS)
                    puntaje[j] = puntaje.get(j, 0.0) + aporte
                    if j not in origen or aporte > origen[j][1]:
                        origen[j] = (i, aporte)
            orden = sorted(puntaje, key=lambda j: (-puntaje[j], j))
            ordenados[motivo] = [(j, origen[j][0]) for j in orden]
        # λ reparte los lugares de la lista entre ambos componentes (mayor resto en cada paso)
        cuota = {"colaborativo": self.lam, "contenido": 1 - self.lam}
        usados = {"colaborativo": 0, "contenido": 0}
        pos = {"colaborativo": 0, "contenido": 0}
        salida: list[dict] = []
        elegidos: set[int] = set()
        while len(salida) < k:
            disponibles = [m for m in cuota if pos[m] < len(ordenados[m])]
            if not disponibles:
                break
            m = max(disponibles, key=lambda m: (cuota[m] * (len(salida) + 1) - usados[m], m == "colaborativo"))
            j, origen = ordenados[m][pos[m]]
            pos[m] += 1
            if j in elegidos:
                continue
            elegidos.add(j)
            usados[m] += 1
            salida.append({"indice": j, "motivo": m, "origen": origen})
        return salida
