"""Demo web del recomendador de productos para mascotas.

Ejecutar desde la raíz del proyecto:
    .venv/bin/streamlit run app/app.py

Carga artefactos precalculados de models/<version>/ (generados por el
notebook 07). No entrena ni descarga datos al arrancar.
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

import numpy as np
import streamlit as st

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "src"))

from recomendador.artefactos import cargar_artefactos  # noqa: E402
from recomendador.servicio import ServicioRecomendacion  # noqa: E402

VERSION_MODELO = "5core_v1"
N_PERFILES_EJEMPLO = 40

st.set_page_config(page_title="Recomendador Pet Supplies", page_icon="🐾", layout="wide")


@st.cache_resource(show_spinner="Cargando artefactos del modelo…")
def cargar_servicio():
    t0 = time.perf_counter()
    artefactos = cargar_artefactos(RAIZ / "models" / VERSION_MODELO)
    servicio = ServicioRecomendacion(artefactos)
    return servicio, artefactos, (time.perf_counter() - t0)


carpeta = RAIZ / "models" / VERSION_MODELO
if not (carpeta / "seleccion.json").exists():
    st.error(f"No se encontraron artefactos en `models/{VERSION_MODELO}`. Ejecuta primero el notebook 07.")
    st.stop()

servicio, artefactos, segundos_inicio = cargar_servicio()
productos = artefactos["productos"]
usuarios = artefactos["usuarios"]
seleccion = artefactos["seleccion"]


@st.cache_data
def perfiles_ejemplo(semilla: int = 42) -> list[int]:
    """Usuarios con historial de entrenamiento suficiente, elegidos con semilla fija."""
    candidatos = np.flatnonzero(usuarios["n_entrenamiento"].to_numpy() >= 5)
    rng = np.random.default_rng(semilla)
    return sorted(rng.choice(candidatos, size=min(N_PERFILES_EJEMPLO, len(candidatos)), replace=False).tolist())


@st.cache_data
def opciones_tipo_mascota() -> list[str]:
    conteo = productos["categoria_nivel_1"].fillna("").value_counts()
    return [t for t in conteo.index if t][:12]


# --------------------------------------------------------------------------- barra lateral
st.sidebar.title("🐾 Recomendador")
modo = st.sidebar.radio("Tipo de usuario", ["Perfil de ejemplo", "Usuario nuevo"])
tipo = st.sidebar.selectbox("Filtrar por tipo de mascota (opcional)", ["(todos)"] + opciones_tipo_mascota())
tipo = None if tipo == "(todos)" else tipo
k = st.sidebar.slider("Número de recomendaciones", 5, 10, 10)
st.sidebar.caption(
    f"Modelo `{VERSION_MODELO}` · λ = {seleccion['lambda']} · ALS {seleccion['als']['factors']} factores · "
    f"catálogo de {seleccion['n_productos']:,} productos. Artefactos cargados en {segundos_inicio:.1f}s."
)
if tipo:
    st.sidebar.info("El filtro por mascota es una variante distinta de la evaluada; sus métricas no son comparables.")

st.title("Productos para tu mascota")
st.caption("Prototipo académico con Amazon Reviews 2023 (Pet Supplies). "
           "Las explicaciones muestran similitudes, no causas comprobadas de preferencia.")


def mostrar(recomendacion):
    st.markdown(f"**Estrategia:** {recomendacion.estrategia} · **tiempo de inferencia:** "
                f"{recomendacion.milisegundos:.0f} ms")
    tabla = recomendacion.tabla
    if tabla.empty:
        st.warning("No hay candidatos con estos filtros.")
        return
    if len(tabla) < k:
        st.info(f"Sólo hay {len(tabla)} candidatos disponibles.")
    for _, fila in tabla.iterrows():
        col_img, col_txt = st.columns([1, 6])
        if fila["imagen_url"]:
            col_img.image(fila["imagen_url"], width=90)
        precio = f" · ${fila['precio']:.2f}" if fila["precio"] == fila["precio"] and fila["precio"] else ""
        col_txt.markdown(f"**{fila['posicion']}. {fila['titulo']}**  \n"
                         f"<small>{fila['tipo_mascota'] or 'sin categoría'}{precio}</small>",
                         unsafe_allow_html=True)
        if fila["explicacion"]:
            col_txt.caption(fila["explicacion"])


if modo == "Perfil de ejemplo":
    ejemplos = perfiles_ejemplo()
    pos = st.selectbox("Perfil", ejemplos,
                       format_func=lambda p: f"{usuarios.iloc[p]['alias']} ({usuarios.iloc[p]['n_entrenamiento']} interacciones)")
    izquierda, derecha = st.columns([2, 3])
    with izquierda:
        st.subheader("Historial (valoraciones positivas)")
        historial = servicio.historial(pos)
        if len(historial) == 0:
            st.write("Sin valoraciones positivas en entrenamiento.")
        for i in historial[:15]:
            st.write("·", productos.iloc[i]["titulo"][:110])
        if len(historial) > 15:
            st.caption(f"… y {len(historial) - 15} más")
    with derecha:
        st.subheader("Recomendaciones")
        mostrar(servicio.recomendar_usuario(pos, k, tipo))
else:
    st.subheader("Elige algunos productos que te gusten")
    texto = st.text_input("Buscar en el catálogo", placeholder="p. ej. cat litter, dog chew toy, aquarium filter")
    if texto:
        coincidencias = productos.index[productos["titulo"].str.contains(texto, case=False, regex=False, na=False)][:200]
    else:
        coincidencias = productos.index[:0]
    # Conserva lo ya elegido aunque cambie la búsqueda.
    opciones = list(dict.fromkeys(list(st.session_state.get("elegidos", [])) + list(coincidencias)))
    elegidos = st.multiselect("Productos", options=opciones,
                              format_func=lambda i: productos.iloc[i]["titulo"][:100],
                              key="elegidos")
    st.subheader("Recomendaciones")
    mostrar(servicio.recomendar_nuevo([int(i) for i in elegidos], k, tipo))
