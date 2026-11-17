"""Descarga los datos oficiales. Uso: python scripts/descargar_datos.py [--opcionales interacciones_originales]"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from recomendador.configuracion import cargar_configuracion
from recomendador.descarga import descargar_fuentes

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--opcionales", nargs="*", default=[])
    parser.add_argument("--forzar", action="store_true")
    args = parser.parse_args()
    registro = descargar_fuentes(cargar_configuracion(), args.opcionales, args.forzar)
    for nombre, info in registro.items():
        print(f"{nombre}: {info['archivo']} ({info['tamano_bytes']/1e6:.1f} MB) sha256={info['sha256'][:12]}…")
