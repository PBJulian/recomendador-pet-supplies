"""Pruebas pequeñas con datos sintéticos (rápidas, aptas para CI)."""

import numpy as np
import pandas as pd
import pytest
import scipy.sparse as sp

from recomendador.evaluacion import evaluar_modelo, evaluar_rejilla_hibrido
from recomendador.metricas import intervalo_bootstrap_diferencia, ndcg_at_k, recall_at_k, top_k
from recomendador.modelos.base import normalizar_minmax_por_usuario
from recomendador.modelos.colaborativo import RecomendadorALS
from recomendador.modelos.contenido import RecomendadorContenido
from recomendador.modelos.hibrido import RecomendadorHibrido
from recomendador.modelos.popularidad import RecomendadorPopularidad
from recomendador.particion import (calcular_cortes, construir_conjunto_evaluacion,
                                    construir_datos_entrenamiento, particionar_temporal)
from recomendador.preparacion import limpiar_interacciones


def test_limpieza_conserva_primera_observacion():
    df = pd.DataFrame({"user_id": ["a", "a", "b"], "parent_asin": ["x", "x", "x"],
                       "rating": [5.0, 1.0, 9.0], "timestamp": [2000, 1000, 1500]})
    df = df.astype({"user_id": "category", "parent_asin": "category"})
    limpio, reporte = limpiar_interacciones(df)
    assert reporte["eliminadas_rating_invalido"] == 1
    assert reporte["eliminadas_duplicado_usuario_producto"] == 1
    assert limpio.iloc[0]["rating"] == 1.0  # la observación más antigua


def test_top_k_respeta_exclusiones_y_listas_cortas():
    s = np.array([[0.1, 0.9, -np.inf, 0.5], [-np.inf, -np.inf, 0.2, -np.inf]], dtype=np.float32)
    r = top_k(s, 3)
    assert r[0].tolist() == [1, 3, 0]
    assert r[1].tolist() == [2, -1, -1]


def test_metricas_casos_extremos():
    rel = np.array([[1, 0, 0], [0, 0, 0], [0, 0, 1]], dtype=np.float32)
    n_rel = np.array([1, 2, 1])
    assert ndcg_at_k(rel, n_rel)[0] == pytest.approx(1.0)
    assert ndcg_at_k(rel, n_rel)[1] == 0.0
    assert ndcg_at_k(rel, n_rel)[2] == pytest.approx(1 / np.log2(4))
    assert recall_at_k(rel, n_rel).tolist() == [1.0, 0.0, 1.0]


def test_particion_temporal_sin_mezcla(escenario):
    _, partes, *_ = escenario
    assert partes["entrenamiento"]["timestamp"].max() < partes["validacion"]["timestamp"].min()
    assert partes["validacion"]["timestamp"].max() < partes["prueba"]["timestamp"].min()


def test_objetivos_nuevos_y_en_catalogo(escenario):
    _, _, datos, val, _ = escenario
    assert val.n_usuarios > 0
    # Ningún objetivo fue visto en entrenamiento.
    assert val.objetivos.multiply(datos.vistos[val.indices_usuarios]).nnz == 0
    # Todos los usuarios evaluados cumplen el mínimo de historial.
    assert (datos.n_interacciones[val.indices_usuarios] >= 5).all()


@pytest.mark.parametrize("fabrica", ["popularidad", "contenido", "als", "hibrido"])
def test_modelos_no_recomiendan_vistos(escenario, fabrica):
    _, _, datos, val, textos = escenario
    pop = RecomendadorPopularidad().ajustar(datos)
    modelos = {
        "popularidad": lambda: pop,
        "contenido": lambda: RecomendadorContenido(textos, min_df=1, max_df=1.0).ajustar(datos),
        "als": lambda: RecomendadorALS(factors=8, iterations=3).ajustar(datos),
        "hibrido": lambda: RecomendadorHibrido(
            RecomendadorALS(factors=8, iterations=3).ajustar(datos),
            RecomendadorContenido(textos, min_df=1, max_df=1.0).ajustar(datos), 0.5),
    }
    res = evaluar_modelo(modelos[fabrica](), val, datos, k=5, tamano_bloque=7,
                         respaldo=pop.puntuar_vector())
    vistos = val.excluir
    for fila, recs in enumerate(res.recomendaciones):
        recs = recs[recs >= 0]
        assert not set(recs) & set(vistos[fila].indices)
    assert 0.0 <= res.resumen["ndcg@5"] <= 1.0


def test_rejilla_hibrido_extremos_igualan_componentes(escenario):
    _, _, datos, val, textos = escenario
    als = RecomendadorALS(factors=8, iterations=3).ajustar(datos)
    cont = RecomendadorContenido(textos, min_df=1, max_df=1.0).ajustar(datos)
    rejilla = evaluar_rejilla_hibrido(als, cont, val, datos, [0.0, 1.0], k=5, tamano_bloque=9)
    solo_als = evaluar_modelo(als, val, datos, k=5, tamano_bloque=9)
    assert rejilla[1.0].resumen["ndcg@5"] == pytest.approx(solo_als.resumen["ndcg@5"])


def test_normalizacion_constante_aporta_cero():
    s = np.array([[3.0, 3.0, 3.0], [1.0, 2.0, 3.0]], dtype=np.float32)
    n = normalizar_minmax_por_usuario(s, sp.csr_matrix((2, 3)))
    assert n[0].tolist() == [0, 0, 0]
    assert n[1].tolist() == [0, 0.5, 1]


def test_bootstrap_detecta_diferencia_nula():
    a = np.random.default_rng(1).random(500)
    ic = intervalo_bootstrap_diferencia(a, a.copy(), n_remuestreos=50)
    assert ic["diferencia"] == 0 and ic["ic_inferior"] == 0
