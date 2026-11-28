# Contexto del proyecto: recomendador híbrido de productos para mascotas

**Materia:** Datos Masivos II · **Equipo:** Carlo Kiliano Ferrera Gudarrama, Aldo Sebastian Altamirano Vazquez, Jose Julian Perez Bustamante

---

## 1. Contexto

### El problema
En una tienda en línea con más de cien mil productos para mascotas, nadie puede revisar el catálogo completo. La tienda necesita mostrarle a cada cliente **diez productos que probablemente le gusten**. Si sólo muestra lo más vendido, todos ven lo mismo (sobre todo artículos para perro) y casi todo el catálogo queda sin mostrarse.

### Objetivo
Construir un **recomendador híbrido** que, para cada usuario, genere un top‑10 personalizado. Debe:

1. Superar a la referencia simple (recomendar lo más popular).
2. Evaluarse de forma honesta, respetando el orden del tiempo (entrenar con el pasado, predecir el futuro).
3. Poder usarse desde una aplicación web interactiva (Huella).

### Alcance
El plan original ([plan_recomendador_pet_supplies.pdf](plan_recomendador_pet_supplies.pdf)) era más amplio. Se recortó a propósito para entregar algo que funcione y se explique en 15 minutos:

- **Sí incluye:** modelo híbrido, partición temporal, elección de λ en validación, una sola evaluación en prueba y la aplicación web **Huella** (React + FastAPI). La demo original en Streamlit se conserva sólo como referencia.
- **No incluye:** comparación entre muchos enfoques, búsqueda de hiperparámetros de ALS en rejilla, pruebas de robustez con los datos originales completos ni reporte en LaTeX.
- **Popularidad** se usa sólo como referencia de comparación y como respaldo cuando el híbrido no tiene información.

### Datos
**Amazon Reviews 2023**, categoría *Pet Supplies* (McAuley Lab, UCSD). Hou et al. (2024), *Bridging Language and Items for Retrieval and Recommendation*, arXiv:2403.03952.

| Archivo | Contenido |
|---|---|
| Interacciones 5‑core | `user_id`, `parent_asin`, `rating`, `timestamp` (cada usuario y producto tiene al menos 5 reseñas) |
| Metadatos | título, características, descripción, categorías, precio, imagen |

| Cifra | Valor |
|---|---|
| Interacciones | 5,277,315 |
| Usuarios | 594,800 |
| Productos | 114,625 |
| Periodo | dic‑2001 a sep‑2023 |
| Productos con metadatos | 100% |
| Productos con texto útil (≥ 20 caracteres) | 99.9% |

Rasgos que se ven en el análisis exploratorio:
- **Historiales cortos:** la mediana es de 7 interacciones por usuario y el 90% tiene 15 o menos.
- **Popularidad concentrada:** la mediana es de 13 reseñas por producto, pero el máximo llega a 12,674.
- **Predominio de perros y gatos:** perros 59% de las interacciones, gatos 24% y peces 7%.

---

## 2. Proceso

El trabajo está en seis notebooks (`notebooks/01` a `06`) que usan el código compartido de `src/recomendador/`. Todos los parámetros están en [configs/config.yaml](../configs/config.yaml). Corren en local (`.venv`) y en Google Colab.

```
01 Obtención ─▶ 02 Limpieza ─▶ 03 EDA ─▶ 04 Partición temporal ─▶ 05 Modelo híbrido ─▶ 06 Evaluación final
                                                                         │
                                                                         └──▶ models/5core_v1/ ─▶ API FastAPI ─▶ App web Huella
```

### 01 · Obtención de datos
- Descarga desde las URL oficiales con `scripts/descargar_datos.py` (≈ 490 MB).
- Cada archivo queda registrado (URL, fecha y hash SHA‑256) en `data/raw/registro_descargas.json`.
- Genera el diccionario de datos ([diccionario_datos.md](diccionario_datos.md)).

### 02 · Preparación y limpieza
- Busca nulos, calificaciones inválidas, fechas inválidas y pares usuario‑producto duplicados. No se eliminó ninguna fila porque el 5‑core ya viene limpio.
- Convierte los metadatos a Parquet, que es más rápido de leer.
- **Evita la fuga de información:** se descartan `average_rating` y `rating_number`, porque son agregados globales que incluyen reseñas del futuro.

### 03 · Análisis exploratorio
Revisa la distribución de historiales, la concentración de popularidad, las calificaciones, las interacciones por mes, los metadatos faltantes y el tipo de mascota. Las figuras se guardan en `outputs/figuras/eda_*.png`.

### 04 · Partición temporal
- **Señal positiva:** una calificación de 4 o 5 estrellas significa "le gustó".
- **Cortes globales por fecha:**

| Conjunto | Periodo | Interacciones |
|---|---|---|
| Entrenamiento | hasta 30‑sep‑2021 (percentil 80) | 4,221,852 |
| Validación | 30‑sep‑2021 a 15‑ago‑2022 | 527,731 |
| Prueba | 15‑ago‑2022 a 8‑sep‑2023 | 527,732 |

- **Catálogo:** los 98,121 productos que aparecen en entrenamiento.
- **Usuarios evaluables:** al menos 5 interacciones en entrenamiento. Además, se excluye todo lo que el usuario ya había visto.
- **Muestra fija:** 50,000 usuarios elegibles (semilla 42), elegidos sólo con información de entrenamiento. De ellos, 9,323 se evalúan en validación y 5,604 en prueba.

### 05 · Modelo híbrido
El modelo tiene dos componentes que se entrenan sólo con datos de entrenamiento:

| Componente | Qué aprende | Configuración |
|---|---|---|
| **Colaborativo (ALS implícito)** | "Usuarios parecidos a ti también valoraron…" | 128 factores, regularización 0.01, 15 iteraciones, α = 10 |
| **Contenido (TF‑IDF)** | "Productos con texto parecido a lo que te gustó…" (título + características + descripción) | hasta 50,000 términos, unigramas y bigramas, `sublinear_tf` |

**Combinación:** para cada usuario, ambos puntajes se normalizan (min‑max sobre sus candidatos) y se combinan así:

$$s(u,i) = \lambda \cdot \tilde{s}_{colab}(u,i) + (1-\lambda) \cdot \tilde{s}_{contenido}(u,i)$$

**Elección de λ en validación:** se probaron los valores de 0.3 a 0.9.

| λ | NDCG@10 | Cobertura del catálogo |
|---|---|---|
| 0.3 | 0.0072 | 28.2% |
| 0.5 | 0.0098 | 22.8% |
| 0.6 | 0.0108 | 16.9% |
| **0.7** | **0.0112** | **8.0%** |
| 0.8 | 0.0110 | 2.6% |
| 0.9 | 0.0104 | 1.9% |

Se eligió **λ = 0.7** porque tiene el mejor NDCG@10. Con más peso colaborativo mejora la precisión, pero la cobertura cae rápido. El modelo final se guarda en `models/5core_v1/`.

### 06 · Evaluación final
El conjunto de prueba **se usó una sola vez**, con el modelo y el λ ya fijos. Las métricas se calculan sobre el top‑10 (K = 10). La diferencia entre el híbrido y popularidad lleva un intervalo de confianza bootstrap con 1,000 remuestreos.

---

## 3. Resultados (prueba, 5,604 usuarios)

| Métrica | Híbrido (λ = 0.7) | Popularidad (referencia) |
|---|---|---|
| **NDCG@10** | **0.0102** | 0.0054 |
| Recall@10 | 1.68% | 1.11% |
| Usuarios con al menos un acierto en su top‑10 | 2.7% | 1.6% |
| Cobertura del catálogo | 5.9% | 0.02% |
| Latencia por recomendación (p50 / p95) | 5.6 ms / 8.2 ms | — |

- **Mejora relativa en NDCG@10:** +88%.
- **IC 95% de la diferencia:** [0.0027, 0.0071]. No incluye el 0, así que la mejora es estadísticamente significativa.
- **Cobertura:** el híbrido recomienda casi 6% del catálogo, contra un puñado de productos de popularidad.
- **Respaldo:** sólo el 0.1% de los usuarios recibió popularidad porque el híbrido no tuvo información.

### Por tamaño de historial (NDCG@10)

| Interacciones en entrenamiento | Usuarios | Híbrido | Popularidad |
|---|---|---|---|
| 5–9 | 3,577 | **0.0095** | 0.0057 |
| 10–19 | 1,476 | **0.0118** | 0.0043 |
| 20–49 | 479 | **0.0108** | 0.0054 |
| 50+ | 72 | 0.0049 | **0.0123** |

El híbrido gana en los grupos que concentran al 99% de los usuarios. En el grupo de 50+ gana popularidad, pero ese grupo tiene apenas 72 usuarios y su estimación es muy ruidosa.

### Cómo interpretar los números
Un NDCG de 0.01 parece bajo, pero es normal en este escenario: el modelo debe adivinar, entre **98 mil productos**, cuáles comprará el usuario en **el siguiente año**, y la mayoría de los usuarios sólo tiene entre 5 y 9 reseñas. Lo importante es la comparación: el híbrido **casi duplica** a la referencia y personaliza de verdad, como muestra su cobertura.

### Limitaciones
- **Usuarios nuevos:** no se evalúan. En prueba, 142 mil valoraciones positivas son de usuarios nuevos.
- **Productos nuevos:** tampoco se evalúan. En prueba, 100 mil valoraciones positivas son de productos que no estaban en el catálogo de entrenamiento.
- **Explicaciones:** la aplicación muestra similitudes (términos en común y qué componente pesó más), no causas comprobadas de preferencia.
- **Filtro por tipo de mascota:** es una variante distinta de la evaluada, así que sus métricas no son comparables.

---

## 4. Cómo se mostrará el resultado

### a) Presentación (10 minutos, 3 integrantes)
Diapositivas en Claude Artifacts (estilo azul/blanco): https://claude.ai/artifact/D9Z1RKSaoXX4bicvXnbuG4

La presentación **vende la solución**: problema, solución y por qué es buena, sin entrar en detalle técnico. Cada diapositiva tiene a lo más una línea técnica pequeña para quien la quiera leer; el detalle completo está en este reporte. Las notas de cada diapositiva traen el guion, quién la presenta y cuánto dura.

| Parte | Quién | Diapositivas | Tiempo |
|---|---|---|---|
| El problema | Carlo | Portada · El problema · Hoy: todos ven lo mismo | ≈ 2.5 min |
| La solución | Aldo | Huella: un top‑10 para cada cliente · Así se ve · Demo en vivo | ≈ 3.5 min |
| Por qué es buena | José Julián | Por qué Huella es mejor · Probado como en la vida real · En resumen | ≈ 2.5 min |
| Preguntas | Todos | ¡Gracias! | resto |

Mensajes clave (todos salen de `outputs/metricas/resultados_prueba.json`):
- **+88 % de aciertos** (NDCG@10 de 0.0102 contra 0.0054 de recomendar lo más popular).
- **385× más variedad:** el híbrido recomienda ≈ 5,800 productos distintos (5.9 % del catálogo) contra 15 de popularidad (0.015 %).
- **8 ms** por recomendación (p95).
- **Probado como en la vida real:** aprende hasta 2021 y se evalúa con 2022–2023, con 5,604 clientes; gana en los grupos que suman el 98.7 % de ellos.

El PDF `docs/Recomendador de productos para mascotas.pdf` es una exportación de la versión anterior (técnica, 12 diapositivas). Si se necesita en PDF, hay que volver a exportarla desde el enlace.

### b) Aplicación web Huella

```bash
bash scripts/iniciar_web.sh      # compila la interfaz y sirve todo en http://localhost:8000
```

**Arquitectura**
- **API (`api/`, FastAPI).** Al arrancar carga una sola vez los artefactos de `models/5core_v1/` (factores ALS, TF‑IDF, λ) y los expone con `recomendador.servicio.ServicioRecomendacion`, la misma lógica de la evaluación. No entrena nada. Rutas principales: `/api/productos` (búsqueda y filtros), `/api/productos/{id}/similares`, `/api/perfiles`, `/api/recomendaciones/perfil`, `/api/recomendaciones/nuevo` y `/api/modelo` (métricas oficiales leídas de `outputs/`). Documentación interactiva en `/api/docs`.
- **Catálogo web.** `models/5core_v1/catalogo_web.parquet` agrega a cada producto su categoría y un resumen en texto. Se genera desde `data/processed/` la primera vez que arranca la API, o con `scripts/preparar_catalogo_web.py`.
- **Interfaz (`frontend/`, React + TypeScript + Vite + Motion).** CSS propio, sin librerías de componentes. Pantallas: inicio, tienda (búsqueda, tipo de mascota y categoría), producto (con similares), **Para ti** (perfiles de ejemplo y cliente nuevo) y **Cómo funciona** (modelo y métricas).
- **Explicaciones.** Además del texto original, el servicio devuelve para cada recomendación el componente que más pesó (`motivo`, `peso_colaborativo`), los términos que comparte con el historial (`terminos`) y el producto del historial al que más se parece (`parecido_a`). Son similitudes reales calculadas por el modelo, no textos inventados.
- **Pruebas.** `tests/test_api.py` cubre la API con datos sintéticos, junto con las pruebas del recomendador (`python -m pytest`, 20 pruebas).

**Cómo atiende a cada tipo de cliente**
- **Perfil de ejemplo:** 40 usuarios reales anonimizados con alias. Se ve lo que ya le gustó y su top‑10 del híbrido, con filtro por tipo de mascota y opción de 5 o 10 recomendaciones.
- **Cliente nuevo:** busca y elige productos. Con al menos uno recibe recomendaciones por **contenido**; sin selección, **popularidad**.

**Guion de la demo en vivo (≈ 2 min)**
1. *Para ti → Perfiles de ejemplo:* abrir un perfil de gato (p. ej. el Perfil 20) y mostrar lo que le gustó, su top‑10 y la razón de cada producto.
2. Cambiar el filtro de mascota para mostrar el control por tipo.
3. *Para ti* como cliente nuevo: buscar "aquarium", elegir dos productos y ver cómo las sugerencias cambian a acuario.

La demo de Streamlit (`.venv/bin/streamlit run app/app.py`) sigue funcionando como respaldo.

### c) Repositorio
- `README.md`: resumen y forma de ejecutarlo.
- `notebooks/01–06`: proceso completo y reproducible.
- `outputs/metricas/resultados_prueba.json`: números oficiales.
- `api/` y `frontend/`: aplicación web Huella.
- `tests/`: pruebas automáticas con datos sintéticos (`python -m pytest`).
