"""Consistencia entre la demo (ServicioRecomendacion) y la evaluación offline."""

import numpy as np
import pandas as pd
import pytest

from recomendador.artefactos import cargar_artefactos, guardar_artefactos
from recomendador.evaluacion import evaluar_modelo
from recomendador.modelos.colaborativo import RecomendadorALS
from recomendador.modelos.contenido import RecomendadorContenido
from recomendador.modelos.hibrido import RecomendadorHibrido
from recomendador.modelos.popularidad import RecomendadorPopularidad
from recomendador.servicio import ServicioRecomendacion


@pytest.fixture
def servicio_y_evaluacion(escenario, tmp_path):
    _, _, datos, val, textos = escenario
    productos = pd.DataFrame({"parent_asin": textos.index, "titulo": textos.index,
                              "categoria_nivel_1": ["Dogs" if int(a[1:]) % 2 else "Cats" for a in textos.index],
                              "tienda": "", "precio": 1.0, "imagen_url": ""})
    pop = RecomendadorPopularidad().ajustar(datos)
    als = RecomendadorALS(factors=8, iterations=3).ajustar(datos)
    cont = RecomendadorContenido(textos, min_df=1, max_df=1.0).ajustar(datos)
    guardar_artefactos(tmp_path, datos, productos, pop, als, cont, {"lambda": 0.4})
    servicio = ServicioRecomendacion(cargar_artefactos(tmp_path))
    res = evaluar_modelo(RecomendadorHibrido(als, cont, 0.4), val, datos, k=5, tamano_bloque=50,
                         respaldo=pop.puntuar_vector())
    return servicio, res, val, datos


def test_demo_coincide_con_evaluacion(servicio_y_evaluacion):
    servicio, res, val, datos = servicio_y_evaluacion
    # En validación se excluyen los vistos en entrenamiento: igual que en la demo.
    for fila in range(min(10, val.n_usuarios)):
        u = val.indices_usuarios[fila]
        demo = servicio.recomendar_usuario(int(u), k=5).tabla["indice"].tolist()
        offline = [i for i in res.recomendaciones[fila] if i >= 0]
        assert demo == offline


def test_usuario_nuevo_y_filtro_mascota(servicio_y_evaluacion):
    servicio, *_ = servicio_y_evaluacion
    sin_seleccion = servicio.recomendar_nuevo([], k=5)
    assert sin_seleccion.estrategia == "popularidad" and len(sin_seleccion.tabla) == 5
    con_seleccion = servicio.recomendar_nuevo([0, 1], k=5, tipo_mascota="Dogs")
    assert not {0, 1} & set(con_seleccion.tabla["indice"])
    assert (con_seleccion.tabla["tipo_mascota"] == "Dogs").all()
