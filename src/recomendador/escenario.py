"""Carga en un paso todo lo que necesitan los notebooks de modelado.

Lee las particiones guardadas por el notebook 04 y reconstruye los índices,
matrices y conjuntos de evaluación. Así los notebooks 05-08 comparten
exactamente los mismos usuarios, catálogo y exclusiones.
"""

from __future__ import annotations

import json
from dataclasses import dataclass

import numpy as np
import pandas as pd

from recomendador.particion import (ConjuntoEvaluacion, DatosEntrenamiento,
                                    construir_conjunto_evaluacion, construir_datos_entrenamiento)


@dataclass
class Escenario:
    datos: DatosEntrenamiento
    validacion: ConjuntoEvaluacion
    prueba: ConjuntoEvaluacion | None
    textos: pd.Series
    productos: pd.DataFrame
    cortes: dict


def filtrar_usuarios(conjunto: ConjuntoEvaluacion, permitidos: np.ndarray) -> ConjuntoEvaluacion:
    """Restringe un conjunto de evaluación a una muestra fija de usuarios."""
    filas = np.flatnonzero(np.isin(conjunto.indices_usuarios, permitidos))
    reporte = dict(conjunto.reporte, usuarios_evaluables_total=conjunto.n_usuarios,
                   usuarios_evaluados_muestra=int(len(filas)))
    return ConjuntoEvaluacion(conjunto.nombre, conjunto.indices_usuarios[filas],
                              conjunto.objetivos[filas], conjunto.excluir[filas], reporte)


def muestrear_usuarios_elegibles(datos: DatosEntrenamiento, min_interacciones: int,
                                 max_usuarios: int, semilla: int) -> np.ndarray:
    """Muestra fija de usuarios elegibles definida SÓLO con entrenamiento."""
    elegibles = np.flatnonzero(datos.n_interacciones >= min_interacciones)
    if len(elegibles) <= max_usuarios:
        return elegibles
    rng = np.random.default_rng(semilla)
    return np.sort(rng.choice(elegibles, size=max_usuarios, replace=False))


def cargar_escenario(config: dict, nombre_dataset: str = "5core",
                     incluir_prueba: bool = False, usar_muestra: bool = True) -> Escenario:
    procesados = config["rutas_abs"]["datos_procesados"]
    carpeta = procesados / f"particiones_{nombre_dataset}"
    cortes = json.loads((carpeta / "cortes.json").read_text(encoding="utf-8"))
    entrenamiento = pd.read_parquet(carpeta / "entrenamiento.parquet")
    validacion = pd.read_parquet(carpeta / "validacion.parquet")

    datos = construir_datos_entrenamiento(entrenamiento, config["senal"]["umbral_positivo"])
    min_inter = config["particion"]["min_interacciones_entrenamiento"]
    conj_val = construir_conjunto_evaluacion(datos, validacion, entrenamiento, "validacion", min_inter)
    conj_prueba = None
    if incluir_prueba:
        prueba = pd.read_parquet(carpeta / "prueba.parquet")
        historial = pd.concat([entrenamiento, validacion], ignore_index=True)
        conj_prueba = construir_conjunto_evaluacion(datos, prueba, historial, "prueba", min_inter)

    if usar_muestra:
        muestra = muestrear_usuarios_elegibles(datos, min_inter, config["muestra"]["max_usuarios"],
                                               config["proyecto"]["semilla"])
        conj_val = filtrar_usuarios(conj_val, muestra)
        if conj_prueba is not None:
            conj_prueba = filtrar_usuarios(conj_prueba, muestra)

    productos = pd.read_parquet(procesados / f"productos_{nombre_dataset}.parquet")
    textos = productos.set_index("parent_asin")["texto"]
    return Escenario(datos, conj_val, conj_prueba, textos, productos, cortes)
