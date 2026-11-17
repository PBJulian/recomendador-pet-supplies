"""Registro trazable de experimentos y utilidades de recursos."""

from __future__ import annotations

import json
import platform
import resource
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path


def version_codigo(raiz: Path) -> str:
    """Hash corto del commit actual, o 'sin_git' si no hay repositorio."""
    try:
        salida = subprocess.run(["git", "-C", str(raiz), "rev-parse", "--short", "HEAD"],
                                capture_output=True, text=True, timeout=5)
        return salida.stdout.strip() or "sin_git"
    except Exception:
        return "sin_git"


def memoria_pico_mb() -> float:
    """Memoria residente máxima del proceso (MB)."""
    pico = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return pico / (1024 * 1024) if sys.platform == "darwin" else pico / 1024


def info_entorno() -> dict:
    import numpy, pandas, scipy, sklearn
    return {
        "python": platform.python_version(), "sistema": platform.platform(),
        "procesador": platform.processor() or platform.machine(),
        "numpy": numpy.__version__, "pandas": pandas.__version__,
        "scipy": scipy.__version__, "sklearn": sklearn.__version__,
    }


def registrar_experimento(config: dict, nombre: str, periodo: str, hiperparametros: dict,
                          metricas: dict, extra: dict | None = None) -> dict:
    """Agrega una línea a outputs/registros/experimentos.jsonl."""
    entrada = {
        "fecha_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "experimento": nombre,
        "periodo": periodo,
        "version_codigo": version_codigo(config["raiz"]),
        "semilla": config["proyecto"]["semilla"],
        "hiperparametros": hiperparametros,
        "metricas": metricas,
        "memoria_pico_mb": round(memoria_pico_mb(), 1),
        "entorno": info_entorno(),
        **(extra or {}),
    }
    ruta = config["rutas_abs"]["registros"] / "experimentos.jsonl"
    with open(ruta, "a", encoding="utf-8") as f:
        f.write(json.dumps(entrada, ensure_ascii=False, default=str) + "\n")
    return entrada


def guardar_json(datos: dict, ruta: Path) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(json.dumps(datos, indent=2, ensure_ascii=False, default=str), encoding="utf-8")
