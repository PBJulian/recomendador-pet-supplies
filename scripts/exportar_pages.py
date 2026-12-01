"""Exporta la aplicación web Huella a archivos estáticos para GitHub Pages.

GitHub Pages no ejecuta Python, así que todo lo que la API calcula se deja listo aquí:

* Respuestas exactas de la API real (resumen, métricas, categorías, perfiles de ejemplo y sus
  recomendaciones híbridas para cada filtro y k), obtenidas llamando a los endpoints con
  TestClient sobre los artefactos ya entrenados. No se entrena ni se recalcula nada del modelo.
* Catálogo completo en formato columnar (búsqueda y filtros se hacen en el navegador).
* Vecinos de contenido: para cada producto, los 30 productos con mayor coseno TF-IDF y los
  4 términos que más aportan a esa similitud. Con ellos el navegador reproduce
  `recomendar_nuevo` (usuario nuevo / productos similares): para un solo producto es exacto
  dentro del top 30; para varios, suma las similitudes de los vecinos de cada uno.
* Mapa del catálogo (scripts/mapa_catalogo.py, opcional): coordenadas 2D de los 98 121 productos.

Uso (desde la raíz):
    .venv/bin/python scripts/exportar_pages.py [--salida frontend/estatico]
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))
sys.path.insert(0, str(RAIZ / "src"))

N_VECINOS = 30
N_TERMINOS = 4
TAM_FRAGMENTO = 1024  # productos por archivo de resúmenes
TAM_FRAGMENTO_VECINOS = 256  # productos por archivo de vecinos


def _json(ruta: Path, datos) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def exportar_api(salida: Path, cliente, estado) -> None:
    """Respuestas exactas de la API para todo lo que no depende de lo que escriba el usuario."""
    from api.etiquetas import TIPOS_MASCOTA

    tipos = [""] + [t for t, _ in TIPOS_MASCOTA]

    def get(url: str, **params):
        r = cliente.get(url, params=params)
        r.raise_for_status()
        return r.json()

    pre = {"resumen": get("/api/resumen"), "modelo": get("/api/modelo"), "perfiles": get("/api/perfiles"),
           "categorias": {t: get("/api/categorias", **({"tipo": t} if t else {})) for t in tipos},
           # primera página de la tienda por tipo: el inicio y la tienda no esperan al catálogo completo
           "vitrina": {t: get("/api/productos", limite=24, **({"tipo": t} if t else {})) for t in tipos}}
    _json(salida / "precalculado.json", pre)

    # Perfiles de ejemplo: detalle + recomendaciones híbridas (filtro de mascota × k).
    for p in estado.perfiles:
        pos = p["pos"]
        detalle = cliente.get(f"/api/perfiles/{pos}").json()
        recs = {}
        for t in tipos:
            for k in (5, 10, 20):
                r = cliente.post("/api/recomendaciones/perfil", json={"pos": pos, "k": k, "tipo": t or None})
                r.raise_for_status()
                recs[f"{t}|{k}"] = r.json()
        _json(salida / "perfiles" / f"{pos}.json", {"detalle": detalle, "recs": recs})
    print(f"  API: {len(pre)} bloques + {len(estado.perfiles)} perfiles")


def exportar_catalogo(salida: Path, estado) -> None:
    from api.etiquetas import ETIQUETA_TIPO, TIPOS_MASCOTA, etiqueta_categoria

    c = estado.catalogo
    prefijo = "https://m.media-amazon.com/images/I/"
    imagenes = [im[len(prefijo):] if im.startswith(prefijo) else ("!" + im if im else "") for im in c.imagenes]
    claves_tipo = [t for t, _ in TIPOS_MASCOTA]
    cod_tipo = [claves_tipo.index(t) if t in ETIQUETA_TIPO else -1 for t in c.tipos]
    cats = sorted({x for x in c.categorias if x})
    idx_cat = {x: i for i, x in enumerate(cats)}
    tiendas = sorted({x for x in c.tiendas if x})
    idx_tienda = {x: i for i, x in enumerate(tiendas)}
    precios = [None if not (p > 0) else round(float(p), 2) for p in c.precios]
    _json(salida / "catalogo.json", {
        "n": c.n,
        "prefijo_imagen": prefijo,
        "tipos": [{"clave": k, "etiqueta": e} for k, e in TIPOS_MASCOTA],
        "categorias": [{"clave": k, "etiqueta": etiqueta_categoria(k)} for k in cats],
        "tiendas": tiendas,
        "asin": list(c.asins),
        "titulo": list(c.titulos),
        "tipo": cod_tipo,
        "categoria": [idx_cat.get(x, -1) for x in c.categorias],
        "tienda": [idx_tienda.get(x, -1) for x in c.tiendas],
        "precio": precios,
        "imagen": imagenes,
        "popularidad": [int(x) for x in c.popularidad],
        "orden_popular": [int(x) for x in c.orden_popular],
    })
    for inicio in range(0, c.n, TAM_FRAGMENTO):
        _json(salida / "resumenes" / f"{inicio // TAM_FRAGMENTO}.json",
              list(c.resumenes[inicio:inicio + TAM_FRAGMENTO]))
    print(f"  Catálogo: {c.n} productos, {len(cats)} categorías")


def _u16(x: np.ndarray) -> np.ndarray:
    return np.round(np.clip(x, 0, 1) * 65535).astype("<u2")


def exportar_vecinos(salida: Path, estado) -> None:
    """Formato por fragmento (little endian), N = productos del fragmento, V = N_VECINOS:
    uint32[N*V] índices (0xFFFFFFFF = vacío) · uint16[N*V] coseno·65535 ·
    uint16[N*V*4] términos (0xFFFF = vacío) · uint16[N*V*4] aporte de cada término·65535.
    (coseno y aportes están en [0, 1] porque las filas TF-IDF tienen norma 1)
    """
    servicio = estado.servicio
    X = servicio.matriz_productos.astype(np.float32).tocsr()
    XT = X.T.tocsr()
    n = X.shape[0]
    vocab = list(servicio.vocabulario)
    _json(salida / "vocabulario.json", vocab)
    carpeta = salida / "vecinos"
    carpeta.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    for f, inicio in enumerate(range(0, n, TAM_FRAGMENTO_VECINOS)):
        fin = min(n, inicio + TAM_FRAGMENTO_VECINOS)
        m = fin - inicio
        idx = np.full((m, N_VECINOS), 0xFFFFFFFF, dtype=np.uint32)
        sim = np.zeros((m, N_VECINOS), dtype=np.float32)
        for a in range(inicio, fin, 256):
            b = min(fin, a + 256)
            S = (X[a:b] @ XT).toarray()
            S[np.arange(b - a), np.arange(a, b)] = -1  # sin el propio producto
            top = np.argpartition(-S, N_VECINOS, axis=1)[:, :N_VECINOS]
            val = np.take_along_axis(S, top, axis=1)
            orden = np.argsort(-val, axis=1, kind="stable")
            top, val = np.take_along_axis(top, orden, 1), np.take_along_axis(val, orden, 1)
            valido = val > 0
            idx[a - inicio:b - inicio] = np.where(valido, top, 0xFFFFFFFF)
            sim[a - inicio:b - inicio] = np.where(valido, val, 0)
        # términos compartidos por par: X[i] ⊙ X[j], los 4 de mayor aporte
        pares_i = np.repeat(np.arange(inicio, fin), N_VECINOS)
        pares_j = idx.ravel().astype(np.int64)
        ok = pares_j != 0xFFFFFFFF
        terminos = np.full((m * N_VECINOS, N_TERMINOS), 0xFFFF, dtype=np.uint16)
        aportes = np.zeros((m * N_VECINOS, N_TERMINOS), dtype=np.float32)
        filas_ok = np.flatnonzero(ok)
        if len(filas_ok):
            P = X[pares_i[filas_ok]].multiply(X[pares_j[filas_ok]]).tocsr()
            for r in range(P.shape[0]):
                s, e = P.indptr[r], P.indptr[r + 1]
                if s == e:
                    continue
                d, cols = P.data[s:e], P.indices[s:e]
                o = np.argsort(-d, kind="stable")[:N_TERMINOS]
                terminos[filas_ok[r], :len(o)] = cols[o]
                aportes[filas_ok[r], :len(o)] = d[o]
        with open(carpeta / f"{f}.bin", "wb") as fh:
            fh.write(idx.astype("<u4").tobytes())
            fh.write(_u16(sim).tobytes())
            fh.write(terminos.astype("<u2").tobytes())
            fh.write(_u16(aportes).tobytes())
        if f % 40 == 0:
            print(f"  vecinos: fragmento {f + 1}/{(n + TAM_FRAGMENTO_VECINOS - 1) // TAM_FRAGMENTO_VECINOS} ({time.time() - t0:.0f} s)")
    _json(salida / "vecinos" / "info.json", {"n": n, "vecinos": N_VECINOS, "terminos": N_TERMINOS,
                                             "fragmento": TAM_FRAGMENTO_VECINOS,
                                             "fragmento_resumenes": TAM_FRAGMENTO})


def exportar_tambien(salida: Path, estado) -> None:
    """"También valoraron" (coocurrencia + ALS, api/navegacion.py): uint32[N*30] por fragmento."""
    nav = estado.navegacion
    n = estado.catalogo.n
    carpeta = salida / "tambien"
    carpeta.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    for f, inicio in enumerate(range(0, n, TAM_FRAGMENTO_VECINOS)):
        fin = min(n, inicio + TAM_FRAGMENTO_VECINOS)
        listas = nav.tambien_lote(np.arange(inicio, fin), N_VECINOS)
        bloque = np.full((fin - inicio, N_VECINOS), 0xFFFFFFFF, dtype="<u4")
        for r, lista in enumerate(listas):
            bloque[r, :len(lista)] = lista
        (carpeta / f"{f}.bin").write_bytes(bloque.tobytes())
        if f % 40 == 0:
            print(f"  también valoraron: fragmento {f + 1} ({time.time() - t0:.0f} s)")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--salida", default=str(RAIZ / "frontend" / "estatico" / "datos"))
    ap.add_argument("--sin-vecinos", action="store_true")
    ap.add_argument("--solo-tambien", action="store_true", help="sólo regenera tambien/")
    args = ap.parse_args()
    salida = Path(args.salida)
    salida.mkdir(parents=True, exist_ok=True)

    from fastapi.testclient import TestClient

    from api.main import crear_app

    print("Cargando artefactos del modelo…")
    with TestClient(crear_app()) as cliente:
        estado = cliente.app.state.e
        if args.solo_tambien:
            exportar_tambien(salida, estado)
            return
        exportar_api(salida, cliente, estado)
        exportar_catalogo(salida, estado)
        exportar_tambien(salida, estado)
        if not args.sin_vecinos:
            exportar_vecinos(salida, estado)
    print(f"Listo: {salida}")


if __name__ == "__main__":
    main()
