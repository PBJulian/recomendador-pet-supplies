"""Carga de configuración y resolución de rutas del proyecto."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import yaml


def encontrar_raiz_proyecto(inicio: Path | None = None) -> Path:
    """Busca hacia arriba la carpeta que contiene configs/config.yaml.

    Permite ejecutar notebooks desde notebooks/, scripts desde scripts/ o
    la aplicación desde app/ sin cambiar rutas a mano. La variable de entorno
    PROYECTO_RAIZ tiene prioridad (útil en Colab).
    """
    if os.environ.get("PROYECTO_RAIZ"):
        return Path(os.environ["PROYECTO_RAIZ"]).resolve()
    actual = (inicio or Path.cwd()).resolve()
    for carpeta in [actual, *actual.parents]:
        if (carpeta / "configs" / "config.yaml").exists():
            return carpeta
    raise FileNotFoundError("No se encontró configs/config.yaml en ninguna carpeta superior.")


def cargar_configuracion(ruta: str | Path | None = None) -> dict[str, Any]:
    """Lee el YAML y agrega rutas absolutas en config['rutas_abs']."""
    raiz = encontrar_raiz_proyecto()
    ruta = Path(ruta) if ruta else raiz / "configs" / "config.yaml"
    with open(ruta, encoding="utf-8") as f:
        config = yaml.safe_load(f)
    config["raiz"] = raiz
    config["rutas_abs"] = {}
    for nombre, relativa in config["rutas"].items():
        absoluta = raiz / relativa
        absoluta.mkdir(parents=True, exist_ok=True)
        config["rutas_abs"][nombre] = absoluta
    return config
