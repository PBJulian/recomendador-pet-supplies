# Recomendador híbrido de productos para mascotas

Proyecto de **Datos Masivos II**. Recomienda diez productos de la categoría *Pet Supplies* de [Amazon Reviews 2023](https://amazon-reviews-2023.github.io/) a cada usuario con un **modelo híbrido**: combina filtrado colaborativo (ALS) con similitud de texto de los productos (TF-IDF), se evalúa respetando el orden temporal y se usa desde la aplicación web **Huella** (React + FastAPI). El detalle completo del proyecto está en [docs/contexto_proyecto.md](docs/contexto_proyecto.md).

## Resultado (periodo de prueba, evaluado una sola vez)

| | Híbrido (λ = 0.7) | Referencia: popularidad |
|---|---|---|
| NDCG@10 | **0.0102** (+88%) | 0.0054 |
| Usuarios con un acierto en su top-10 | 2.7% | 1.6% |
| Cobertura del catálogo | 5.9% | 0.02% |
| Latencia por recomendación (p95) | 8 ms | — |

IC 95% de la diferencia de NDCG@10: [0.0027, 0.0071]. 5,604 usuarios evaluados, 98,121 productos candidatos. Detalle en `notebooks/06_evaluacion_final.ipynb`.

## Aplicación web (Huella)

Interfaz comercial en **React + TypeScript + Vite** (CSS propio, Motion) con una API **FastAPI** que reutiliza el recomendador ya entrenado (`models/5core_v1/`). No reentrena ALS ni TF-IDF: usa `recomendador.servicio.ServicioRecomendacion`, la misma lógica de la evaluación y de la demo Streamlit (que sigue disponible como referencia).

```bash
# Requisitos: Node 20+ (brew install node) y el .venv con requirements.txt instalado

# Opción A: un solo comando (compila la interfaz y sirve todo en http://localhost:8000)
bash scripts/iniciar_web.sh

# Opción B: desarrollo con recarga en caliente
.venv/bin/uvicorn api.main:app --port 8000      # terminal 1: API
cd frontend && npm install && npm run dev        # terminal 2: http://localhost:5173 (proxy /api → 8000)
```

Pantallas: inicio, tienda (búsqueda, tipo de mascota y categoría), producto (con similares), **Para ti** (elegir productos → recomendaciones; perfiles de ejemplo) y **Cómo funciona** (modelo y métricas oficiales, leídas de `outputs/`). La documentación interactiva de la API está en `/api/docs`. La primera vez, la API genera `models/5core_v1/catalogo_web.parquet` (categoría y resumen de cada producto) desde `data/processed/`; también se puede hacer con `scripts/preparar_catalogo_web.py`.

## Estructura

```
Proyecto_BigData/
├── configs/config.yaml        # rutas, semilla, cortes, muestra e hiperparámetros
├── data/
│   ├── raw/                   # descargas oficiales + registro_descargas.json (URL, fecha, SHA-256)
│   ├── interim/               # metadatos convertidos a Parquet
│   └── processed/             # interacciones limpias, productos y particiones temporales
├── docs/                      # reporte (contexto_proyecto.md), plan original y diccionario de datos
├── notebooks/                 # 01 a 06 (ver tabla)
├── src/recomendador/          # código compartido por notebooks, pruebas y app
│   ├── modelos/               #   popularidad (respaldo), contenido, colaborativo, híbrido
│   ├── preparacion.py, particion.py, escenario.py, evaluacion.py, metricas.py
│   └── servicio.py, artefactos.py, descarga.py, registro.py, visualizacion.py
├── api/                       # API FastAPI de la aplicación web
├── frontend/                  # interfaz React + TypeScript + Vite
├── app/app.py                 # demo Streamlit (referencia)
├── models/5core_v1/           # modelo entrenado que usan la app y la demo
├── outputs/                   # figuras, tablas, métricas y registro de experimentos
├── scripts/                   # descarga, ejecución de notebooks y arranque de la app web
└── tests/                     # pruebas con datos sintéticos (pytest)
```

## Notebooks

| # | Notebook | Qué hace |
|---|---|---|
| 01 | `01_obtencion_datos` | Descarga trazable y diccionario de datos |
| 02 | `02_preparacion_limpieza` | Limpieza de interacciones y metadatos a Parquet |
| 03 | `03_analisis_exploratorio` | Historiales, popularidad, calificaciones, tiempo y tipo de mascota |
| 04 | `04_particion_temporal` | Cortes t1/t2, catálogo, exclusiones y muestra fija |
| 05 | `05_modelo_hibrido` | Entrena el híbrido, elige λ en validación y guarda el modelo |
| 06 | `06_evaluacion_final` | Evaluación en prueba (una sola vez) |

## Cómo ejecutar

```bash
# 1. Entorno (Python 3.11)
python3 -m venv .venv            # o: uv venv .venv --python 3.11
.venv/bin/pip install -r requirements.txt

# 2. Datos (≈ 490 MB) y notebooks 01 a 06 (≈ 7 min con 16 GB de RAM)
.venv/bin/python scripts/descargar_datos.py
bash scripts/ejecutar_notebooks.sh

# 3. Aplicación web Huella (http://localhost:8000)
bash scripts/iniciar_web.sh
#    (respaldo: .venv/bin/streamlit run app/app.py)

# Pruebas
.venv/bin/python -m pytest
```

**Google Colab:** sube la carpeta a Drive (sin `data/` ni `.venv/`) y abre los notebooks en orden. La primera celda monta Drive, instala `requirements-colab.txt` y usa `/content/drive/MyDrive/Proyecto_BigData` (ajústala si la carpeta está en otro lugar).

## Cómo funciona

- **Señal:** una calificación de 4 o 5 estrellas es "le gustó".
- **Colaborativo (ALS, 128 factores):** aprende de quién valoró qué.
- **Contenido (TF-IDF):** compara título, características y descripción con lo que le gustó al usuario.
- **Híbrido:** ambos puntajes se normalizan por usuario y se combinan con `0.7 · colaborativo + 0.3 · contenido` (λ elegido en validación).
- **Usuarios nuevos:** contenido a partir de los productos que eligen en la app; sin selección, popularidad.

## Protocolo de evaluación

- Partición **temporal** global: entrenamiento antes de t1 (percentil 80, sep-2021), validación hasta t2 (percentil 90, ago-2022), prueba después.
- Catálogo = productos de entrenamiento. Se evalúan usuarios con ≥ 5 interacciones en entrenamiento y se excluye todo lo que ya habían visto.
- Muestra fija de 50,000 usuarios elegibles (semilla 42), definida sólo con entrenamiento.
- Todo (vocabulario, factores, popularidad) se aprende sólo con entrenamiento; λ se elige en validación; prueba se usó una sola vez.

## Datos

Amazon Reviews 2023, McAuley Lab: Hou, Y., Li, J., He, Z., Yan, A., Chen, X., & McAuley, J. (2024). *Bridging Language and Items for Retrieval and Recommendation*. arXiv:2403.03952. El repositorio no incluye el dataset; la app usa alias en lugar de identificadores reales.

## Equipo

Carlo Kiliano Ferrera Gudarrama · Aldo Sebastian Altamirano Vazquez · Jose Julian Perez Bustamante
