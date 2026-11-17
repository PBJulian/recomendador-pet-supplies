"""Datos sintéticos compartidos por las pruebas."""

import numpy as np
import pandas as pd
import pytest

from recomendador.particion import (calcular_cortes, construir_conjunto_evaluacion,
                                    construir_datos_entrenamiento, particionar_temporal)
from recomendador.preparacion import limpiar_interacciones


@pytest.fixture
def interacciones():
    rng = np.random.default_rng(0)
    filas = []
    for u in range(60):
        productos = rng.choice(40, size=12, replace=False)
        for j, p in enumerate(productos):
            filas.append((f"U{u}", f"P{p}", float(rng.integers(1, 6)), 1_000_000 + u * 7 + j * 1000))
    df = pd.DataFrame(filas, columns=["user_id", "parent_asin", "rating", "timestamp"])
    df["user_id"] = df["user_id"].astype("category")
    df["parent_asin"] = df["parent_asin"].astype("category")
    return df


@pytest.fixture
def escenario(interacciones):
    df, _ = limpiar_interacciones(interacciones)
    t1, t2 = calcular_cortes(df, 0.6, 0.8)
    partes = particionar_temporal(df, t1, t2)
    datos = construir_datos_entrenamiento(partes["entrenamiento"], 4.0)
    val = construir_conjunto_evaluacion(datos, partes["validacion"], partes["entrenamiento"],
                                        "validacion", min_interacciones=5)
    textos = pd.Series({f"P{p}": f"producto {p} perro juguete grupo{p % 5} " * 3 for p in range(40)})
    return df, partes, datos, val, textos
