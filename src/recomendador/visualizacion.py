"""Estilo común de figuras (paleta categórica validada, marcas finas)."""

from __future__ import annotations

from pathlib import Path

import matplotlib as mpl
import matplotlib.pyplot as plt

# Orden fijo: el color sigue a la entidad (modelo), nunca a su posición.
PALETA = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"]
COLOR_MODELO = {
    "popularidad": "#52514e",       # referencia en gris neutro
    "contenido": PALETA[0],
    "colaborativo_als": PALETA[1],
    "hibrido": PALETA[2],
}
COLOR_SECUENCIAL = PALETA[0]
TEXTO_PRIMARIO, TEXTO_SECUNDARIO, REJILLA = "#0b0b0b", "#52514e", "#e4e3df"


def aplicar_estilo() -> None:
    mpl.rcParams.update({
        "figure.figsize": (8, 4.2), "figure.dpi": 110, "savefig.dpi": 160,
        "figure.facecolor": "#fcfcfb", "axes.facecolor": "#fcfcfb",
        "axes.prop_cycle": mpl.cycler(color=PALETA),
        "axes.spines.top": False, "axes.spines.right": False,
        "axes.edgecolor": TEXTO_SECUNDARIO, "axes.labelcolor": TEXTO_SECUNDARIO,
        "axes.titlesize": 12, "axes.titleweight": "bold", "axes.titlelocation": "left",
        "axes.titlecolor": TEXTO_PRIMARIO,
        "axes.grid": True, "axes.grid.axis": "y", "grid.color": REJILLA, "grid.linewidth": 0.8,
        "xtick.color": TEXTO_SECUNDARIO, "ytick.color": TEXTO_SECUNDARIO,
        "lines.linewidth": 2, "lines.markersize": 6,
        "legend.frameon": False, "font.size": 10,
    })


def guardar_figura(fig, carpeta: Path, nombre: str) -> Path:
    ruta = Path(carpeta) / f"{nombre}.png"
    fig.savefig(ruta, bbox_inches="tight")
    return ruta
