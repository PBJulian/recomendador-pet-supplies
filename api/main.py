"""API web del recomendador de productos para mascotas.

Ejecutar desde la raíz del proyecto:
    .venv/bin/uvicorn api.main:app --port 8000

Carga una sola vez los artefactos ya entrenados de models/<version>/ (ALS, TF-IDF,
λ elegido en validación) y los expone mediante ServicioRecomendacion, la misma
lógica que usa la evaluación y la demo Streamlit. No entrena ni recalcula nada.
Si existe frontend/dist, también sirve la interfaz web.
"""

from __future__ import annotations

import csv
import json
import logging
import sys
from contextlib import asynccontextmanager
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "src"))

from api.catalogo import Catalogo  # noqa: E402
from api.etiquetas import ETIQUETA_TIPO  # noqa: E402
from api.navegacion import Navegacion  # noqa: E402
from recomendador.artefactos import cargar_artefactos  # noqa: E402
from recomendador.catalogo_web import NOMBRE_ARCHIVO, construir_catalogo_web  # noqa: E402
from recomendador.servicio import ServicioRecomendacion  # noqa: E402

VERSION_MODELO = "5core_v1"
N_PERFILES = 40
MIN_POSITIVOS_PERFIL = 3
log = logging.getLogger("api")


# --------------------------------------------------------------------------- utilidades
def _num(valor):
    """float o None (el JSON no admite NaN)."""
    if valor is None or (isinstance(valor, float) and np.isnan(valor)):
        return None
    return float(valor)


def _leer_json(ruta: Path):
    return json.loads(ruta.read_text(encoding="utf-8")) if ruta.exists() else None


def _clave_estrategia(estrategia: str) -> str:
    if estrategia.startswith("híbrido"):
        return "hibrido"
    return "contenido" if estrategia.startswith("contenido") else "popularidad"


def _cargar_extra(carpeta: Path, raiz: Path) -> pd.DataFrame | None:
    destino = carpeta / NOMBRE_ARCHIVO
    if not destino.exists():
        fuente = raiz / "data" / "processed" / "productos_5core.parquet"
        if not fuente.exists():
            log.warning("Sin %s ni datos procesados: la tienda no mostrará categorías ni resúmenes.",
                        NOMBRE_ARCHIVO)
            return None
        log.info("Generando %s (una sola vez)…", NOMBRE_ARCHIVO)
        construir_catalogo_web(carpeta, fuente)
    return pd.read_parquet(destino)


class Estado:
    """Todo lo que la API necesita en memoria; se construye una sola vez al arrancar."""

    def __init__(self, artefactos: dict, extra: pd.DataFrame | None, raiz: Path, version: str):
        self.raiz, self.version = raiz, version
        self.artefactos = artefactos
        self.servicio = ServicioRecomendacion(artefactos)
        self.catalogo = Catalogo(artefactos["productos"], artefactos["popularidad"], extra)
        self.perfiles = self._construir_perfiles()
        self.navegacion = Navegacion(artefactos, self.servicio, self.catalogo.con_imagen, self.catalogo.tipos)

    def _construir_perfiles(self) -> list[dict]:
        """Perfiles de ejemplo: usuarios reales (anonimizados) con historial suficiente.

        Misma selección con semilla fija que la demo Streamlit.
        """
        usuarios = self.artefactos["usuarios"]
        candidatos = np.flatnonzero(usuarios["n_entrenamiento"].to_numpy() >= 5)
        rng = np.random.default_rng(42)
        elegidos = sorted(rng.choice(candidatos, size=min(N_PERFILES, len(candidatos)),
                                     replace=False).tolist())
        perfiles = []
        for pos in elegidos:
            positivos = self.servicio.historial(pos)
            if len(positivos) < MIN_POSITIVOS_PERFIL:
                continue
            tipo, proporcion = self.catalogo.tipo_predominante(positivos)
            vistosos = [i for i in positivos[np.argsort(-self.catalogo.popularidad[positivos])]
                        if self.catalogo.con_imagen[i]][:3]
            perfiles.append({
                "pos": int(pos),
                "alias": usuarios.iloc[pos]["alias"],
                "n_valoraciones": int(usuarios.iloc[pos]["n_entrenamiento"]),
                "n_positivas": int(len(positivos)),
                "tipo": tipo,
                "tipo_etiqueta": ETIQUETA_TIPO.get(tipo, "Variado"),
                "proporcion_tipo": round(proporcion, 2),
                "muestra": [self.catalogo.producto(i) for i in vistosos],
            })
        for n, perfil in enumerate(perfiles, start=1):
            perfil["nombre"] = f"Perfil {n:02d}"
        return perfiles

    def respuesta(self, recomendacion, base: list[int] | None = None) -> dict:
        items = []
        for fila in recomendacion.tabla.to_dict("records"):
            parecido = fila.get("parecido_a")
            items.append({
                "posicion": int(fila["posicion"]),
                "producto": self.catalogo.producto(fila["indice"], detalle=True),
                "motivo": fila["motivo"],
                "explicacion": fila["explicacion"],
                "terminos": list(fila["terminos"]),
                "parecido_a": (self.catalogo.producto(int(parecido))
                               if parecido is not None and not pd.isna(parecido) else None),
                "peso_colaborativo": _num(fila["peso_colaborativo"]),
            })
        return {"estrategia": _clave_estrategia(recomendacion.estrategia),
                "estrategia_detalle": recomendacion.estrategia,
                "milisegundos": round(recomendacion.milisegundos, 1),
                "items": items,
                "base": [self.catalogo.producto(i) for i in base] if base else []}

    def modelo(self) -> dict:
        sel = self.artefactos["seleccion"]
        metricas = self.raiz / "outputs" / "metricas"
        prueba = _leer_json(metricas / "resultados_prueba.json")
        protocolo = _leer_json(metricas / "protocolo_particion_5core.json")
        info = {
            "version": self.version, "lambda": sel["lambda"], "k": sel.get("k", 10),
            "als": sel.get("als"), "contenido": sel.get("contenido"),
            "n_productos": sel.get("n_productos"), "n_usuarios": sel.get("n_usuarios"),
            "fecha": sel.get("fecha_utc"),
            "cortes": (protocolo or {}).get("cortes"),
            "muestra": ((protocolo or {}).get("cortes") or {}).get("muestra"),
            "prueba": None, "validacion_lambda": [],
        }
        if prueba:
            res = prueba["resultados"]
            grupos = prueba["por_grupo"]
            info["prueba"] = {
                "usuarios": prueba["usuarios_evaluados"], "lambda": prueba["lambda"],
                "hibrido": res["hibrido"], "popularidad": res["referencia_popularidad"],
                "intervalo": prueba["intervalo_hibrido_vs_popularidad"],
                "mejora_relativa": prueba["mejora_relativa_ndcg"],
                "latencia": prueba["latencia"],
                "por_grupo": [{"grupo": g, "usuarios": grupos["usuarios"][g],
                               "hibrido": grupos["hibrido"][g], "popularidad": grupos["popularidad"][g]}
                              for g in grupos["usuarios"]],
                "exclusiones": prueba["reporte_prueba"],
            }
        rejilla = self.raiz / "outputs" / "tablas" / "validacion_rejilla_lambda.csv"
        if rejilla.exists():
            with rejilla.open(encoding="utf-8") as f:
                info["validacion_lambda"] = [
                    {"lambda": float(r["lambda"]), "ndcg": float(r["ndcg@10"]),
                     "cobertura": float(r["cobertura_catalogo"])} for r in csv.DictReader(f)]
        return info


# --------------------------------------------------------------------------- esquemas
class PeticionPerfil(BaseModel):
    pos: int = Field(ge=0)
    k: int = Field(10, ge=1, le=20)
    tipo: str | None = None


class PeticionNavegacion(BaseModel):
    indices: list[int] = Field(default_factory=list, min_length=1, max_length=20)
    k: int = Field(10, ge=1, le=20)


class PeticionNuevo(BaseModel):
    indices: list[int] = Field(default_factory=list, max_length=40)
    k: int = Field(10, ge=1, le=20)
    tipo: str | None = None


def _tipo_valido(tipo: str | None) -> str | None:
    if tipo in (None, ""):
        return None
    if tipo not in ETIQUETA_TIPO:
        raise HTTPException(422, f"Tipo de mascota desconocido: {tipo}")
    return tipo


# --------------------------------------------------------------------------- aplicación
def crear_app(artefactos: dict | None = None, raiz: Path = RAIZ, version: str = VERSION_MODELO,
              extra: pd.DataFrame | None = None) -> FastAPI:
    @asynccontextmanager
    async def ciclo_de_vida(app: FastAPI):
        carpeta = raiz / "models" / version
        datos = artefactos
        extra_local = extra
        if datos is None:
            if not (carpeta / "seleccion.json").exists():
                raise RuntimeError(f"No hay artefactos en models/{version}. Ejecuta primero el notebook 05.")
            datos = cargar_artefactos(carpeta)
            extra_local = _cargar_extra(carpeta, raiz)
        app.state.e = Estado(datos, extra_local, raiz, version)
        yield

    app = FastAPI(title="Recomendador Pet Supplies", version="1.0", lifespan=ciclo_de_vida,
                  docs_url="/api/docs", openapi_url="/api/openapi.json")
    app.add_middleware(GZipMiddleware, minimum_size=800)

    def estado(request: Request) -> Estado:
        return request.app.state.e

    def producto_o_404(e: Estado, indice: int) -> int:
        if not 0 <= indice < e.catalogo.n:
            raise HTTPException(404, "Producto no encontrado")
        return indice

    @app.middleware("http")
    async def cabeceras(request: Request, call_next):
        respuesta = await call_next(request)
        ruta = request.url.path
        if ruta.startswith("/assets/"):
            respuesta.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif request.method == "GET" and ruta in ("/api/resumen", "/api/modelo", "/api/categorias"):
            respuesta.headers["Cache-Control"] = "public, max-age=300"
        return respuesta

    # -- catálogo ---------------------------------------------------------------------------
    @app.get("/api/salud")
    def salud(request: Request):
        return {"estado": "ok", "version_modelo": estado(request).version}

    @app.get("/api/resumen")
    def resumen(request: Request):
        e = estado(request)
        return {"n_productos": e.catalogo.n, "tipos": e.catalogo.tipos_con_conteo(),
                "lambda": float(e.artefactos["seleccion"]["lambda"]), "n_perfiles": len(e.perfiles)}

    @app.get("/api/categorias")
    def categorias(request: Request, tipo: str | None = None):
        return {"categorias": estado(request).catalogo.facetas(_tipo_valido(tipo))}

    @app.get("/api/productos")
    def productos(request: Request, q: str = Query("", max_length=120), tipo: str | None = None,
                  categoria: str | None = Query(None, max_length=80), pagina: int = Query(0, ge=0, le=500),
                  limite: int = Query(24, ge=1, le=60)):
        items, total = estado(request).catalogo.buscar(q, _tipo_valido(tipo), categoria or None, pagina, limite)
        return {"items": items, "total": total, "pagina": pagina, "limite": limite,
                "hay_mas": (pagina + 1) * limite < total}

    @app.get("/api/productos/{indice}")
    def producto(request: Request, indice: int):
        e = estado(request)
        return e.catalogo.producto(producto_o_404(e, indice), detalle=True)

    @app.get("/api/productos/{indice}/similares")
    def similares(request: Request, indice: int, k: int = Query(8, ge=1, le=20)):
        """Productos de texto parecido (componente de contenido del modelo)."""
        e = estado(request)
        indice = producto_o_404(e, indice)
        return e.respuesta(e.servicio.recomendar_nuevo([indice], k))

    @app.get("/api/productos/{indice}/tambien")
    def tambien(request: Request, indice: int, k: int = Query(12, ge=1, le=30)):
        """Clientes que valoraron este producto también valoraron (coocurrencia + ALS)."""
        e = estado(request)
        indice = producto_o_404(e, indice)
        return {"items": [e.catalogo.producto(j) for j in e.navegacion.tambien(indice, k)]}

    @app.post("/api/recomendaciones/navegacion")
    def recomendar_navegacion(request: Request, peticion: PeticionNavegacion):
        """Inspirado en lo que viste: productos abiertos en la sesión, del más reciente al más antiguo."""
        import time

        e = estado(request)
        indices = list(dict.fromkeys(e.catalogo.validar(peticion.indices)))
        if len(indices) != len(set(peticion.indices)):
            raise HTTPException(422, "Alguno de los productos vistos no existe en el catálogo")
        t0 = time.perf_counter()
        filas = e.navegacion.navegacion(indices, peticion.k)
        ms = (time.perf_counter() - t0) * 1000
        return {"estrategia": "hibrido",
                "estrategia_detalle": f"navegación (λ = {e.navegacion.lam})",
                "milisegundos": round(ms, 1),
                "items": [{"posicion": n, "producto": e.catalogo.producto(f["indice"]), "motivo": f["motivo"],
                           "explicacion": ("Lo valoraron clientes con gustos parecidos." if f["motivo"] == "colaborativo"
                                           else "Su descripción se parece a la de un producto que viste."),
                           "terminos": [], "parecido_a": e.catalogo.producto(f["origen"]),
                           "peso_colaborativo": None} for n, f in enumerate(filas, start=1)],
                "base": [e.catalogo.producto(i) for i in indices]}

    # -- perfiles de ejemplo ----------------------------------------------------------------
    @app.get("/api/perfiles")
    def perfiles(request: Request, tipo: str | None = None):
        tipo = _tipo_valido(tipo)
        lista = [p for p in estado(request).perfiles if not tipo or p["tipo"] == tipo]
        return {"perfiles": lista, "total": len(lista)}

    @app.get("/api/perfiles/{pos}")
    def perfil(request: Request, pos: int, limite: int = Query(24, ge=1, le=60)):
        e = estado(request)
        for p in e.perfiles:
            if p["pos"] == pos:
                historial = e.servicio.historial(pos)
                historial = [i for i in historial[np.argsort(-e.catalogo.popularidad[historial])]
                             if e.catalogo.con_imagen[i]]
                return {**p, "historial": [e.catalogo.producto(i) for i in historial[:limite]],
                        "n_historial": len(historial)}
        raise HTTPException(404, "Perfil no encontrado")

    # -- recomendaciones --------------------------------------------------------------------
    @app.post("/api/recomendaciones/perfil")
    def recomendar_perfil(request: Request, peticion: PeticionPerfil):
        e = estado(request)
        if peticion.pos not in {p["pos"] for p in e.perfiles}:
            raise HTTPException(404, "Perfil no encontrado")
        return e.respuesta(e.servicio.recomendar_usuario(peticion.pos, peticion.k, _tipo_valido(peticion.tipo)))

    @app.post("/api/recomendaciones/nuevo")
    def recomendar_nuevo(request: Request, peticion: PeticionNuevo):
        e = estado(request)
        indices = list(dict.fromkeys(e.catalogo.validar(peticion.indices)))
        if len(indices) != len(set(peticion.indices)):
            raise HTTPException(422, "Alguno de los productos elegidos no existe en el catálogo")
        return e.respuesta(e.servicio.recomendar_nuevo(indices, peticion.k, _tipo_valido(peticion.tipo)), indices)

    # -- información del modelo -------------------------------------------------------------
    @app.get("/api/modelo")
    def modelo(request: Request):
        return estado(request).modelo()

    @app.exception_handler(HTTPException)
    async def manejar_http(_: Request, exc: HTTPException):
        return JSONResponse({"detail": exc.detail}, status_code=exc.status_code)

    # -- interfaz web compilada (si existe) ------------------------------------------------
    dist = raiz / "frontend" / "dist"
    if (dist / "index.html").exists():
        if (dist / "assets").exists():
            app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

        @app.get("/{ruta:path}", include_in_schema=False)
        def interfaz(ruta: str):
            if ruta.startswith("api/"):
                raise HTTPException(404, "Ruta de API desconocida")
            archivo = (dist / ruta).resolve()
            if ruta and archivo.is_file() and dist.resolve() in archivo.parents:
                return FileResponse(archivo)
            return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})

    return app


app = crear_app()
