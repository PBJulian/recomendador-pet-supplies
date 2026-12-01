"""API web: usa la misma lógica de recomendación que la evaluación (sin reentrenar)."""

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from api.main import crear_app
from recomendador.artefactos import cargar_artefactos, guardar_artefactos
from recomendador.modelos.colaborativo import RecomendadorALS
from recomendador.modelos.contenido import RecomendadorContenido
from recomendador.modelos.popularidad import RecomendadorPopularidad
from recomendador.servicio import ServicioRecomendacion


@pytest.fixture
def cliente(escenario, tmp_path):
    _, _, datos, _, textos = escenario
    productos = pd.DataFrame({
        "parent_asin": textos.index,
        "titulo": [f"Dog toy {a}" if int(a[1:]) % 2 else f"Cat bed {a}" for a in textos.index],
        "categoria_nivel_1": ["Dogs" if int(a[1:]) % 2 else "Cats" for a in textos.index],
        "tienda": "Marca", "precio": 9.5, "imagen_url": "https://m.media-amazon.com/images/I/x._AC_.jpg"})
    pop = RecomendadorPopularidad().ajustar(datos)
    als = RecomendadorALS(factors=8, iterations=3).ajustar(datos)
    cont = RecomendadorContenido(textos, min_df=1, max_df=1.0).ajustar(datos)
    carpeta = tmp_path / "models" / "v"
    guardar_artefactos(carpeta, datos, productos, pop, als, cont, {"lambda": 0.4})
    artefactos = cargar_artefactos(carpeta)
    app = crear_app(artefactos=artefactos, raiz=tmp_path, version="v")
    with TestClient(app) as c:
        c.servicio = ServicioRecomendacion(artefactos)
        yield c


def test_salud_y_resumen(cliente):
    assert cliente.get("/api/salud").json()["estado"] == "ok"
    r = cliente.get("/api/resumen").json()
    assert r["n_productos"] == 40 and r["lambda"] == 0.4
    assert {t["clave"] for t in r["tipos"]} >= {"Dogs", "Cats"}


def test_busqueda_y_filtros(cliente):
    r = cliente.get("/api/productos", params={"q": "dog toy", "tipo": "Dogs", "limite": 5}).json()
    assert r["total"] == 20 and len(r["items"]) == 5 and r["hay_mas"]
    assert all(p["tipo"] == "Dogs" and p["precio"] == 9.5 for p in r["items"])
    assert cliente.get("/api/productos", params={"q": "zzzz"}).json()["total"] == 0
    assert cliente.get("/api/productos", params={"tipo": "Foo"}).status_code == 422


def test_producto_y_similares(cliente):
    p = cliente.get("/api/productos/3").json()
    asin = cliente.servicio.productos.iloc[3]["parent_asin"]
    assert p["asin"] == asin and p["url_amazon"].endswith(f"/{asin}")
    assert cliente.get("/api/productos/9999").status_code == 404
    sim = cliente.get("/api/productos/3/similares", params={"k": 4}).json()
    assert len(sim["items"]) == 4 and 3 not in {i["producto"]["indice"] for i in sim["items"]}


def test_recomendar_nuevo(cliente):
    r = cliente.post("/api/recomendaciones/nuevo", json={"indices": [0, 1], "k": 5}).json()
    assert r["estrategia"] == "contenido" and len(r["items"]) == 5
    assert not {0, 1} & {i["producto"]["indice"] for i in r["items"]}
    assert all(i["motivo"] == "contenido" and i["explicacion"] is not None for i in r["items"])
    assert [b["indice"] for b in r["base"]] == [0, 1]
    vacio = cliente.post("/api/recomendaciones/nuevo", json={"indices": []}).json()
    assert vacio["estrategia"] == "popularidad"
    assert cliente.post("/api/recomendaciones/nuevo", json={"indices": [9999]}).status_code == 422
    assert cliente.post("/api/recomendaciones/nuevo", json={"indices": [0], "tipo": "Foo"}).status_code == 422


def test_perfiles_coinciden_con_el_servicio(cliente):
    perfiles = cliente.get("/api/perfiles").json()["perfiles"]
    assert perfiles
    pos = perfiles[0]["pos"]
    detalle = cliente.get(f"/api/perfiles/{pos}").json()
    assert detalle["historial"] and detalle["n_historial"] >= len(detalle["historial"])
    api = cliente.post("/api/recomendaciones/perfil", json={"pos": pos, "k": 5}).json()
    esperado = cliente.servicio.recomendar_usuario(pos, 5).tabla["indice"].tolist()
    assert [i["producto"]["indice"] for i in api["items"]] == esperado
    assert api["estrategia"] == "hibrido"
    assert all(i["motivo"] in ("colaborativo", "contenido") and i["peso_colaborativo"] is not None
               for i in api["items"])
    assert cliente.post("/api/recomendaciones/perfil", json={"pos": 123456}).status_code == 404
    assert cliente.get("/api/perfiles/123456").status_code == 404


def test_modelo_sin_metricas_no_falla(cliente):
    m = cliente.get("/api/modelo").json()
    assert m["lambda"] == 0.4 and m["prueba"] is None


def test_tambien_y_navegacion(cliente):
    t = cliente.get("/api/productos/3/tambien", params={"k": 5}).json()["items"]
    assert 0 < len(t) <= 5 and 3 not in {p["indice"] for p in t}
    assert cliente.get("/api/productos/9999/tambien").status_code == 404
    r = cliente.post("/api/recomendaciones/navegacion", json={"indices": [3, 7], "k": 6}).json()
    assert 0 < len(r["items"]) <= 6
    assert not {3, 7} & {i["producto"]["indice"] for i in r["items"]}
    assert {i["motivo"] for i in r["items"]} <= {"colaborativo", "contenido"}
    assert all(i["parecido_a"]["indice"] in (3, 7) for i in r["items"])
    assert cliente.post("/api/recomendaciones/navegacion", json={"indices": []}).status_code == 422
