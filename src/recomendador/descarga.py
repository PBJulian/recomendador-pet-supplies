"""Descarga automática y trazable de los archivos oficiales.

Cada descarga queda registrada en data/raw/registro_descargas.json con URL,
fecha, tamaño y huella SHA-256, como pide el plan del proyecto.
"""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import requests
from tqdm.auto import tqdm

NOMBRE_REGISTRO = "registro_descargas.json"


def calcular_sha256(ruta: Path, tamano_bloque: int = 1 << 20) -> str:
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        while bloque := f.read(tamano_bloque):
            h.update(bloque)
    return h.hexdigest()


def _leer_registro(carpeta: Path) -> dict:
    ruta = carpeta / NOMBRE_REGISTRO
    if ruta.exists():
        return json.loads(ruta.read_text(encoding="utf-8"))
    return {}


def _guardar_registro(carpeta: Path, registro: dict) -> None:
    (carpeta / NOMBRE_REGISTRO).write_text(
        json.dumps(registro, indent=2, ensure_ascii=False), encoding="utf-8"
    )


def descargar_archivo(url: str, destino: Path, forzar: bool = False) -> Path:
    """Descarga por streaming a un archivo .part y lo renombra al terminar.

    Si el archivo ya existe con el mismo tamaño que reporta el servidor,
    no se vuelve a descargar.
    """
    destino.parent.mkdir(parents=True, exist_ok=True)
    cabecera = requests.head(url, allow_redirects=True, timeout=60)
    cabecera.raise_for_status()
    tamano_remoto = int(cabecera.headers.get("content-length", 0))

    if destino.exists() and not forzar and destino.stat().st_size == tamano_remoto:
        print(f"Ya existe y está completo: {destino.name}")
        return destino

    temporal = destino.with_suffix(destino.suffix + ".part")
    with requests.get(url, stream=True, timeout=60) as r:
        r.raise_for_status()
        with open(temporal, "wb") as f, tqdm(
            total=tamano_remoto, unit="B", unit_scale=True, desc=destino.name
        ) as barra:
            for bloque in r.iter_content(chunk_size=1 << 20):
                f.write(bloque)
                barra.update(len(bloque))
    temporal.rename(destino)
    return destino


def descargar_fuentes(config: dict, incluir_opcionales: list[str] | None = None,
                      forzar: bool = False) -> dict:
    """Descarga los archivos obligatorios y los opcionales indicados.

    incluir_opcionales: nombres de archivos opcionales del config
    (p. ej. ["interacciones_originales"]).
    """
    incluir_opcionales = set(incluir_opcionales or [])
    carpeta = config["rutas_abs"]["datos_crudos"]
    fuentes = config["fuentes"]
    registro = _leer_registro(carpeta)

    for nombre, info in fuentes["archivos"].items():
        if not info["obligatorio"] and nombre not in incluir_opcionales:
            continue
        url = f"{fuentes['url_base']}/{info['ruta']}"
        # Prefijo con el nombre lógico: evita colisiones entre 5core y 0core,
        # que en el servidor se llaman igual (Pet_Supplies.csv.gz).
        destino = carpeta / f"{nombre}__{Path(info['ruta']).name}"
        ruta = descargar_archivo(url, destino, forzar=forzar)

        anterior = registro.get(nombre, {})
        if anterior.get("tamano_bytes") == ruta.stat().st_size and anterior.get("sha256"):
            continue  # ya registrado
        registro[nombre] = {
            "url": url,
            "archivo": ruta.name,
            "descripcion": info["descripcion"],
            "tamano_bytes": ruta.stat().st_size,
            "sha256": calcular_sha256(ruta),
            "fecha_descarga_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }
        _guardar_registro(carpeta, registro)
    return registro


def ruta_cruda(config: dict, nombre: str) -> Path:
    """Ruta local de un archivo descargado según su nombre en el config."""
    registro = _leer_registro(config["rutas_abs"]["datos_crudos"])
    if nombre not in registro:
        raise FileNotFoundError(f"'{nombre}' no se ha descargado. Ejecuta el notebook 01.")
    return config["rutas_abs"]["datos_crudos"] / registro[nombre]["archivo"]
