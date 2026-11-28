# Guía de estudio completa: Huella, recomendador híbrido de productos para mascotas

**Materia:** Datos Masivos II · **Equipo:** Carlo Kiliano Ferrera Gudarrama, Aldo Sebastian Altamirano Vazquez, José Julián Pérez Bustamante

> **Cómo usar este archivo con Gemini.** Súbelo completo y pídele, por ejemplo: *"Con base en este documento, hazme preguntas tipo examen oral sobre el proyecto, una por una, y corrígeme"* o *"Explícame la sección de NDCG como si no supiera nada"*. Todo lo que está aquí sale del código y de los resultados oficiales del proyecto (`outputs/metricas/`). Si Gemini dice algo que contradice este documento, este documento manda.

---

## Índice
1. Resumen en un minuto
2. El problema
3. Los datos
4. Conceptos clave explicados desde cero
5. El proceso paso a paso (notebooks 01 a 06)
6. La partición temporal a detalle
7. El modelo híbrido a detalle
8. Cómo se mide: métricas
9. Elección de λ en validación
10. Resultados finales
11. La aplicación web Huella
12. Limitaciones y trabajo futuro
13. La presentación (10 min, 3 integrantes)
14. Preguntas probables y cómo responderlas
15. Cifras para memorizar
16. Glosario

---

## 1. Resumen en un minuto

Una tienda en línea con unos 100 mil productos para mascotas necesita mostrarle a cada cliente **10 productos** que probablemente le gusten. Lo más fácil es mostrarle a todos lo más vendido, pero entonces todos ven lo mismo (sobre todo cosas de perro) y casi todo el catálogo queda invisible.

Construimos **Huella**, un recomendador **híbrido** que combina dos ideas:
- **Colaborativo (ALS):** "a clientes con gustos parecidos a los tuyos les gustó esto".
- **Contenido (TF‑IDF):** "este producto se describe parecido a lo que ya te gustó".

Se combinan así: `puntaje = 0.7 × colaborativo + 0.3 × contenido`. El 0.7 (llamado **λ**) se eligió en un periodo de validación.

Lo evaluamos **como en la vida real**: el modelo aprende sólo con datos hasta septiembre de 2021 y tiene que adivinar qué les gustó a los clientes después (agosto 2022 a septiembre 2023). El conjunto de prueba se usó **una sola vez**.

**Resultado:** NDCG@10 de **0.0102** contra **0.0054** de recomendar lo más popular, es decir **+88 %**, con un intervalo de confianza del 95 % que no incluye el cero. Recomienda **≈ 5,800 productos distintos** contra **15** de popularidad (385× más variedad) y tarda **8 ms** por recomendación. Todo se puede usar desde una aplicación web (React + FastAPI).

---

## 2. El problema

- **Contexto:** comercio electrónico de productos para mascotas. Hay demasiados productos para que una persona los revise.
- **Pregunta del proyecto:** ¿combinar lo que valoran usuarios parecidos con el texto de los productos recomienda mejor que mostrar lo más popular?
- **Tarea concreta:** para cada usuario, ordenar los productos que **todavía no ha visto** y quedarse con los 10 mejores (un *top‑10*).
- **Objetivos:**
  1. Superar a la referencia simple (popularidad).
  2. Evaluar de forma honesta, respetando el tiempo (entrenar con el pasado, medir con el futuro).
  3. Poder usarlo desde una aplicación web.
- **Alcance recortado a propósito:** el plan original era más amplio (comparar muchos modelos, búsqueda en rejilla de ALS, robustez con los datos completos). Se recortó para entregar algo que funcione y se pueda explicar. Popularidad se usa sólo como **referencia** y como **respaldo**.
- **Lo que NO hace:** no predice ventas ni da consejos veterinarios.

---

## 3. Los datos

**Fuente:** Amazon Reviews 2023, categoría *Pet Supplies*, del McAuley Lab (UCSD). Cita: Hou, Li, He, Yan, Chen y McAuley (2024), *Bridging Language and Items for Retrieval and Recommendation*, arXiv:2403.03952.

**Versión 5‑core:** cada usuario y cada producto tiene al menos 5 reseñas. Esto quita a la gente y a los productos con casi nada de información.

### Archivos
| Archivo | Columnas que se usaron |
|---|---|
| Interacciones 5‑core | `user_id`, `parent_asin` (producto), `rating` (1 a 5), `timestamp` |
| Metadatos | título, características, descripción, categorías, precio, imagen |

Se descargan con un script desde el servidor oficial. Cada archivo queda registrado con su URL, fecha y una huella **SHA‑256** (para comprobar que es el mismo archivo). Son ≈ 490 MB.

### Cifras
| | Valor |
|---|---|
| Interacciones (reseñas) | 5,277,315 |
| Usuarios | 594,800 |
| Productos | 114,625 |
| Periodo | 31‑dic‑2001 a 8‑sep‑2023 |
| Productos con metadatos | 100 % |
| Productos con texto útil (≥ 20 caracteres) | 99.9 % |

### Limpieza (notebook 02)
- Se revisaron nulos, calificaciones fuera de 1–5, fechas inválidas y pares usuario‑producto duplicados. **No se eliminó ninguna fila**, porque el 5‑core ya viene limpio.
- Los metadatos (≈ 400 MB) se procesan **por bloques de 50,000** y se guardan en **Parquet** (formato columnar, comprimido y mucho más rápido de leer que JSON o CSV).
- **Se descartaron `average_rating` y `rating_number`** de los metadatos. Son promedios calculados con *todas* las reseñas, incluidas las del futuro. Usarlos sería **fuga de información** (*data leakage*): el modelo "vería" el futuro.

### Hallazgos del análisis exploratorio (notebook 03)
| Hallazgo | Dato | Por qué importa |
|---|---|---|
| Historiales cortos | Mediana de **7** reseñas por usuario; el 90 % tiene 15 o menos; media 8.9; máximo 993 | Hay poca información por persona: conviene aprovechar también el texto de los productos |
| Popularidad concentrada | Mediana de **13** reseñas por producto, pero el máximo es **12,674**; el 10 % más popular concentra ≈ 66 % de las interacciones | Recomendar lo popular es fácil pero repetitivo (cola larga) |
| Señal positiva | ≈ 79 % de las calificaciones son de 4 o 5 estrellas | Se usa "4 o 5 estrellas = le gustó" |
| Predominio de perros | Interacciones: perros **59 %**, gatos **24 %**, peces **7 %**, aves 2 %, pequeños animales 2 % | Lo más vendido es casi todo de perro; la categoría permite filtrar por mascota |

---

## 4. Conceptos clave explicados desde cero

### 4.1 Sistema de recomendación
Programa que, para cada usuario, ordena productos según qué tan probable es que le gusten. Aquí la salida es un **top‑10**.

### 4.2 Retroalimentación explícita vs. implícita
- **Explícita:** el usuario dice cuánto le gustó algo (estrellas).
- **Implícita:** sólo sabemos que interactuó (compró, vio, reseñó).
- En el proyecto convertimos las estrellas en una señal **binaria**: 4–5 estrellas = **positivo (1)**; lo demás no cuenta como positivo. Por eso se usa **ALS implícito**. Importante: que alguien no haya reseñado algo **no significa que no le guste**; sólo no sabemos.

### 4.3 Matriz usuario‑producto y matrices dispersas
Imagina una tabla con una fila por usuario (≈ 563 mil en entrenamiento) y una columna por producto (98,121). Cada celda vale 1 si al usuario le gustó el producto. Casi todas las celdas son 0.
- En forma **densa** ocuparía **cientos de gigabytes**.
- En forma **dispersa** (sólo se guardan las celdas distintas de cero, formato CSR de SciPy) ocupa **decenas de megabytes**.
Esto es lo más "de datos masivos" del proyecto: hay que pensar en la memoria desde el inicio.

### 4.4 Línea base: popularidad
Ordena los productos por **cuántos usuarios distintos los valoraron positivamente en entrenamiento**. Es la misma lista para todos (sólo se quitan los ya vistos). Es la referencia contra la que comparamos y el respaldo cuando el híbrido no tiene información.

### 4.5 Filtrado colaborativo y factorización de matrices
Idea: si a ti y a otra persona les gustaron las mismas cosas, lo que le gustó a ella probablemente te guste a ti. No necesita saber nada del producto, sólo **quién valoró qué**.

**Factorización de matrices:** se aprende un vector de números (aquí de **128** números, llamados **factores latentes**) para cada usuario y para cada producto. El puntaje de un usuario *u* para un producto *i* es el **producto punto** de sus vectores: `x_u · y_i`. Usuarios y productos con vectores parecidos "apuntan" en la misma dirección. Los factores no tienen un significado fijo, pero suelen capturar cosas como "productos de gato" o "juguetes para perro grande".

### 4.6 ALS (Alternating Least Squares) para datos implícitos
Método de Hu, Koren y Volinsky (2008). Minimiza:

$$\sum_{u,i} c_{ui}\,(p_{ui} - x_u^\top y_i)^2 + \text{reg}\left(\sum_u \lVert x_u\rVert^2 + \sum_i \lVert y_i\rVert^2\right)$$

- `p_ui` = 1 si al usuario le gustó el producto, 0 si no.
- `c_ui = 1 + α · r_ui` es la **confianza**: los positivos pesan más (con **α = 10**, un positivo pesa 11 veces más que un cero).
- **reg** (regularización, **0.01**) evita que los vectores crezcan demasiado y se sobreajusten.
- **"Alternating":** se fijan los vectores de productos y se resuelven los de usuarios con mínimos cuadrados (tiene solución exacta); luego al revés. Se repite **15 iteraciones**.
- Librería: `implicit`. Entrenar tarda ≈ **93 s** en una laptop (Apple M5, 16 GB).

### 4.7 TF‑IDF y similitud coseno (componente de contenido)
Convierte el texto de cada producto (título + características + descripción) en un vector de palabras con pesos:
- **TF (term frequency):** cuántas veces aparece la palabra en ese producto. Con `sublinear_tf` se usa `1 + log(tf)` para que repetir una palabra 20 veces no pese 20 veces más.
- **IDF (inverse document frequency):** baja el peso de las palabras que aparecen en muchísimos productos ("dog", "pet") y sube el de las raras e informativas ("aquarium filter").
- **Configuración:** hasta **50,000 términos**, **unigramas y bigramas** (palabras sueltas y pares, como "cat litter"), se ignoran términos en menos de **3** productos (`min_df`) o en más del **50 %** (`max_df`), y se quitan *stop words* en inglés.
- **Perfil del usuario:** el promedio de los vectores TF‑IDF de los productos que le gustaron (normalizado).
- **Puntaje:** **similitud coseno** entre el perfil y cada producto (el coseno del ángulo entre los dos vectores: 1 = idénticos, 0 = nada en común).
- Ventaja: funciona aunque el producto o el usuario tengan poca historia, y permite **explicar** la recomendación (términos en común). Entrenar tarda ≈ **11 s**.

### 4.8 Modelo híbrido
Combina los dos puntajes. Como están en escalas distintas, primero se **normalizan min‑max por usuario** (ver 7.2) y luego se mezclan con un peso λ.

### 4.9 Arranque en frío (*cold start*)
Problema de recomendar a alguien sin historial (usuario nuevo) o un producto sin reseñas (producto nuevo).
- En Huella, un **usuario nuevo** elige uno o más productos y recibe recomendaciones por **contenido**; si no elige nada, recibe **popularidad**.
- La evaluación oficial **no** mide usuarios ni productos nuevos (ver limitaciones).

### 4.10 Fuga de información (*data leakage*)
Cuando el modelo usa, sin querer, información que en la vida real no tendría (por ejemplo, del futuro). Infla los resultados. Se evitó: (1) partiendo por fecha, (2) quitando promedios globales de calificación, (3) aprendiendo vocabulario, factores y popularidad **sólo con entrenamiento**, (4) eligiendo la muestra de usuarios sólo con información de entrenamiento.

### 4.11 Validación vs. prueba
- **Validación:** periodo para **tomar decisiones** (elegir λ). Se puede usar muchas veces.
- **Prueba:** periodo para **medir el resultado final**. Se usa **una sola vez**, con todo ya fijo. Si se ajustara algo viendo la prueba, el resultado dejaría de ser honesto.

---

## 5. El proceso paso a paso

Seis notebooks (`notebooks/01` a `06`) que usan el mismo código (`src/recomendador/`). Todos los parámetros están en `configs/config.yaml` (semilla 42). Corren en local y en Google Colab. El flujo completo tarda ≈ **7 minutos**.

```
01 Obtención ─▶ 02 Limpieza ─▶ 03 EDA ─▶ 04 Partición temporal ─▶ 05 Modelo híbrido ─▶ 06 Evaluación final
                                                                        │
                                                                        └─▶ models/5core_v1/ ─▶ API FastAPI ─▶ App web Huella
```

| # | Notebook | Qué hace |
|---|---|---|
| 01 | Obtención | Descarga trazable (URL, fecha, SHA‑256) y diccionario de datos |
| 02 | Preparación y limpieza | Revisión de calidad, metadatos por bloques a Parquet, se quitan campos con fuga |
| 03 | Análisis exploratorio | Historiales, popularidad, calificaciones, tiempo, metadatos faltantes, tipo de mascota |
| 04 | Partición temporal | Cortes por fecha, catálogo, usuarios evaluables, exclusiones y muestra fija |
| 05 | Modelo híbrido | Entrena ALS y TF‑IDF, prueba λ de 0.3 a 0.9 en validación, guarda el modelo |
| 06 | Evaluación final | Mide en prueba **una sola vez**, compara con popularidad, IC bootstrap, resultados por grupo y latencia |

Otras piezas:
- **Registro de experimentos:** cada corrida guarda parámetros, métricas, tiempo y memoria (`outputs/registros/experimentos.jsonl`).
- **Pruebas automáticas:** 20 pruebas con datos sintéticos (`pytest`) revisan que no se mezclen fechas, que nunca se recomienden productos ya vistos, que las métricas se calculen bien, que la app dé lo mismo que la evaluación y que la API responda bien.
- **Herramientas:** Python 3.11, pandas, Parquet, SciPy (matrices dispersas), scikit‑learn (TF‑IDF), implicit (ALS), FastAPI y React (app).

---

## 6. La partición temporal a detalle

### Por qué por fecha y no al azar
Si se parte al azar, el modelo puede entrenar con una reseña de 2023 y "predecir" una de 2019: está viendo el futuro. Eso da números más altos pero irreales. En la vida real, una tienda sólo conoce el pasado y quiere adivinar lo que viene.

### Cortes globales (iguales para todos los usuarios)
| Conjunto | Periodo | Interacciones | Cómo se definió |
|---|---|---|---|
| Entrenamiento | hasta 30‑sep‑2021 | 4,221,852 (80 %) | antes del percentil 80 de las fechas (t1) |
| Validación | 30‑sep‑2021 a 15‑ago‑2022 | 527,731 (10 %) | entre t1 y el percentil 90 (t2) |
| Prueba | 15‑ago‑2022 a 8‑sep‑2023 | 527,732 (10 %) | después de t2 |

### Reglas
- **Catálogo:** los **98,121** productos que aparecen en entrenamiento. Un producto que no existía antes no se puede recomendar.
- **Usuarios evaluables:** al menos **5 interacciones en entrenamiento** y al menos **un positivo nuevo** en el periodo dentro del catálogo.
- **Exclusiones:** nunca se recomienda algo que el usuario ya había visto antes del periodo (incluidos los que calificó mal). Para prueba se excluye lo visto en entrenamiento **y** validación.
- **Los modelos se entrenan sólo con entrenamiento**, también al evaluar en prueba.
- **Objetivo (lo que cuenta como acierto):** productos que el usuario calificó con 4 o 5 estrellas en el periodo evaluado.

### Muestra fija
- Hay 444,187 usuarios elegibles. Se toma una muestra fija de **50,000** (semilla 42), elegidos **sólo con información de entrenamiento**.
- De ellos, **9,323** son evaluables en validación y **5,604** en prueba (no todos vuelven a reseñar algo en cada periodo).

### Lo que queda fuera de la evaluación (prueba)
De las **417,986** reseñas positivas del periodo de prueba:
- **142,191** son de usuarios que no existían en entrenamiento (usuarios nuevos).
- **100,319** son de productos que no estaban en el catálogo (productos nuevos).
- **92,822** son de usuarios con menos de 5 interacciones en entrenamiento.

---

## 7. El modelo híbrido a detalle

### 7.1 Fórmula
$$s(u,i) = \lambda \cdot \tilde{s}_{colab}(u,i) + (1-\lambda) \cdot \tilde{s}_{contenido}(u,i), \quad \lambda = 0.7$$

### 7.2 Normalización min‑max por usuario
Para cada usuario, entre sus productos candidatos (sin los ya vistos):

$$\tilde{s} = \frac{s - \min}{\max - \min}$$

Así ambos puntajes quedan entre 0 y 1 y se pueden sumar. Si un componente da el mismo puntaje a todo (no distingue nada), aporta 0.

### 7.3 Respaldo
Si el puntaje final de un usuario es constante (el híbrido no tiene información), recibe **popularidad**. Le pasó sólo al **0.1 %** de los usuarios en prueba.

### 7.4 Por qué híbrido
- El **colaborativo** es más preciso cuando hay suficientes datos, pero tiende a recomendar lo popular.
- El **contenido** aporta variedad, ayuda con historiales cortos y permite explicar.
- Juntos aprovechan lo mejor de cada uno. Esto se ve en la tabla de λ: más colaborativo sube la precisión hasta cierto punto pero baja la variedad.

### 7.5 Hiperparámetros finales
| Componente | Configuración |
|---|---|
| ALS | 128 factores, regularización 0.01, 15 iteraciones, α = 10 |
| TF‑IDF | hasta 50,000 términos, unigramas + bigramas, min_df 3, max_df 0.5, sublinear_tf, stop words en inglés |
| Híbrido | λ = 0.7 |

Los valores de ALS se fijaron con una búsqueda preliminar en validación (nunca en prueba).

### 7.6 Modelo guardado
`models/5core_v1/` (≈ 390 MB): factores ALS, modelo TF‑IDF, popularidad, matrices de positivos y vistos, productos, usuarios y la selección (λ). La app lo carga sin reentrenar.

---

## 8. Cómo se mide: métricas

Todas se calculan sobre el **top‑10** (K = 10), con el **catálogo completo** como candidatos (98 mil productos, no una muestra pequeña).

### 8.1 NDCG@10 (métrica principal)
Mide si los productos correctos aparecen **y qué tan arriba**. Un acierto en la posición 1 vale más que uno en la posición 10.
- **DCG** = suma de `1 / log2(posición + 1)` para cada acierto.
- **IDCG** = el DCG ideal (todos los relevantes hasta arriba).
- **NDCG = DCG / IDCG**, entre 0 y 1. Se promedia entre usuarios.

**Ejemplo:** un usuario tiene 2 productos relevantes y el top‑10 sólo acierta uno, en la posición 3.
- DCG = 1 / log2(4) = 0.5
- IDCG = 1 / log2(2) + 1 / log2(3) = 1 + 0.631 = 1.631
- NDCG = 0.5 / 1.631 ≈ **0.31**

Un usuario sin ningún acierto tiene NDCG = 0. Como la gran mayoría no tiene aciertos, el promedio queda bajo (≈ 0.01).

### 8.2 Recall@10
De todos los productos que le gustaron al usuario en el periodo, qué fracción aparece en su top‑10. Híbrido **1.68 %** vs popularidad **1.11 %**.

### 8.3 Hit rate (usuarios con al menos un acierto)
Fracción de usuarios con al menos un producto correcto en su top‑10. Híbrido **2.7 %** vs popularidad **1.6 %**.

### 8.4 Cobertura del catálogo
Cuántos productos **distintos** aparecen en todas las listas, entre el tamaño del catálogo. Mide variedad. Híbrido **5.9 %** (≈ 5,785 productos) vs popularidad **0.015 %** (15 productos).

### 8.5 Latencia
Tiempo para generar el top‑10 de **un** usuario, medido con 300 usuarios: mediana (p50) **5.6 ms**, percentil 95 (p95) **8.2 ms**. La meta del plan era menos de 2 segundos.

### 8.6 Intervalo de confianza bootstrap
¿La mejora es real o suerte? Se hace un **bootstrap pareado**:
1. Para cada usuario se calcula la diferencia NDCG(híbrido) − NDCG(popularidad).
2. Se remuestrean los 5,604 usuarios **con reemplazo** 1,000 veces y en cada vez se saca el promedio de las diferencias.
3. El intervalo del 95 % va del percentil 2.5 al 97.5 de esos promedios.

Resultado: diferencia **0.0047**, IC 95 % **[0.0027, 0.0071]**. **No incluye el 0**, así que la mejora es estadísticamente significativa. "Pareado" significa que se comparan los dos modelos sobre los mismos usuarios.

---

## 9. Elección de λ en validación

Se probaron λ = 0.3 a 0.9 en validación (9,323 usuarios). Popularidad en validación: NDCG 0.0055.

| λ | NDCG@10 | Recall@10 | Hit rate | Cobertura |
|---|---|---|---|---|
| 0.3 | 0.0072 | 1.11 % | 2.0 % | 28.2 % |
| 0.4 | 0.0086 | 1.32 % | 2.4 % | 26.3 % |
| 0.5 | 0.0098 | 1.51 % | 2.7 % | 22.8 % |
| 0.6 | 0.0108 | 1.67 % | 3.1 % | 16.9 % |
| **0.7** | **0.0112** | **1.83 %** | **3.2 %** | **8.0 %** |
| 0.8 | 0.0110 | 1.82 % | 3.1 % | 2.6 % |
| 0.9 | 0.0104 | 1.69 % | 2.9 % | 1.9 % |

- Se eligió **λ = 0.7** porque tiene el **mejor NDCG@10** (criterio definido de antemano).
- **Trade‑off precisión vs. variedad:** con más peso colaborativo sube la precisión hasta 0.7, pero la cobertura se desploma (de 28 % a 2 %), porque el colaborativo tiende a lo popular.
- Con λ = 0.5 se tendría casi el triple de variedad perdiendo ≈ 12 % de NDCG; es una decisión de negocio razonable para trabajo futuro.

---

## 10. Resultados finales (prueba, 5,604 usuarios, usada una sola vez)

| Métrica | Híbrido (λ = 0.7) | Popularidad |
|---|---|---|
| **NDCG@10** | **0.0102** | 0.0054 |
| Recall@10 | 1.68 % | 1.11 % |
| Usuarios con ≥ 1 acierto | 2.7 % | 1.6 % |
| Cobertura del catálogo | 5.9 % | 0.015 % |
| Latencia (p50 / p95) | 5.6 / 8.2 ms | — |

- **Mejora relativa en NDCG@10: +88 %** (0.0102 / 0.0054 ≈ 1.88).
- **IC 95 % de la diferencia: [0.0027, 0.0071]** → significativa.
- **Variedad:** ≈ 5,800 productos distintos contra 15 → **385×**.
- **Respaldo:** sólo 0.1 % de los usuarios recibió popularidad.
- Validación y prueba dan resultados parecidos (0.0112 vs 0.0102), señal de que no hubo sobreajuste a validación.

### Por tamaño de historial (NDCG@10)
| Interacciones en entrenamiento | Usuarios | Híbrido | Popularidad |
|---|---|---|---|
| 5–9 | 3,577 | **0.0095** | 0.0057 |
| 10–19 | 1,476 | **0.0118** | 0.0043 |
| 20–49 | 479 | **0.0108** | 0.0054 |
| 50+ | 72 | 0.0049 | **0.0123** |

- El híbrido gana en los grupos que suman **98.7 %** de los usuarios (5,532 de 5,604), incluso con historiales muy cortos.
- Con 50+ gana popularidad, pero son sólo **72 usuarios**: la estimación es muy ruidosa y no es concluyente. Posible explicación: los usuarios muy activos tienen gustos más amplios y el perfil promedio se "diluye"; además suelen comprar también lo popular.

### Cómo interpretar un NDCG de 0.01
Parece bajo, pero es normal en este escenario:
- Hay que adivinar entre **98 mil productos**.
- Se predice lo que la persona hará **el año siguiente**, no una reseña escondida al azar.
- Cada usuario tiene pocas reseñas (la mayoría entre 5 y 9) y en el periodo de prueba suele reseñar sólo 1 o 2 productos.
- Que no reseñara algo no significa que no le gustara (un "fallo" puede ser una buena recomendación).
Lo importante es la **comparación**: el híbrido **casi duplica** a la referencia y personaliza de verdad (cobertura).

---

## 11. La aplicación web Huella

**Arranque:** `bash scripts/iniciar_web.sh` → http://localhost:8000 (documentación de la API en `/api/docs`).

### Arquitectura
- **API (`api/`, FastAPI, Python).** Al iniciar carga una sola vez el modelo de `models/5core_v1/` y lo expone con `ServicioRecomendacion`, **la misma lógica que la evaluación**. No entrena nada. Rutas principales:
  - `GET /api/productos` (búsqueda y filtros), `GET /api/productos/{id}` y `/similares`
  - `GET /api/perfiles` y `/api/perfiles/{pos}` (40 perfiles de ejemplo)
  - `POST /api/recomendaciones/perfil` (usuario con historial → híbrido)
  - `POST /api/recomendaciones/nuevo` (usuario nuevo → contenido o popularidad)
  - `GET /api/modelo` (métricas oficiales leídas de `outputs/`)
- **Catálogo web:** `catalogo_web.parquet` agrega categoría y resumen a cada producto.
- **Interfaz (`frontend/`, React + TypeScript + Vite + Motion).** Pantallas: inicio, tienda (búsqueda, mascota, categoría), ficha de producto con similares, **Para ti** (perfiles de ejemplo y cliente nuevo) y **Cómo funciona** (modelo y métricas).
- Diseño pensado para verse como una tienda real (referencia visual: Apple), no como un tablero de ML.

### Casos que atiende
- **Perfil de ejemplo:** 40 usuarios reales anonimizados con alias. Muestra lo que ya le gustó y su top‑10 (5 o 10), con filtro por mascota.
- **Cliente nuevo:** busca y elige productos → recomendaciones por contenido; sin selección → popularidad.

### Cómo se calcula la explicación de cada recomendación
- **Motivo:** se compara el aporte de cada componente al puntaje final: `0.7 × colaborativo normalizado` contra `0.3 × contenido normalizado`. El mayor define si dice "por usuarios con historial parecido" o "por similitud de texto".
- **Peso colaborativo:** qué fracción del puntaje vino del colaborativo.
- **Términos en común:** las palabras del vocabulario TF‑IDF que más contribuyen a la similitud entre el perfil y el producto.
- **Parecido a:** el producto del historial con el texto más parecido (cuando el motivo es contenido).
- Son **similitudes reales calculadas por el modelo**, no textos inventados, pero **no son causas comprobadas** de preferencia.

### Rendimiento
Genera cada lista en milisegundos porque el modelo ya está entrenado y en memoria. La demo original en Streamlit (`app/app.py`) se conserva como respaldo.

---

## 12. Limitaciones y trabajo futuro

### Limitaciones
1. **Reseñas no son compras:** el historial está incompleto.
2. **Sesgo del 5‑core:** el filtro de 5 reseñas se calcula con todo el periodo (incluido el futuro) y favorece a usuarios activos.
3. **Metadatos actuales:** las descripciones son una foto del momento de la descarga, no de la fecha de cada reseña.
4. **Usuarios y productos nuevos no se evalúan** (142 mil y 100 mil positivos de prueba, respectivamente).
5. **Usuarios muy activos (50+):** el híbrido rindió peor que popularidad, con pocos casos.
6. **Evaluación fuera de línea:** las métricas no demuestran que aumenten las ventas; eso requiere una **prueba A/B** con clientes reales.
7. **Explicaciones:** muestran similitudes, no causas.
8. **Filtro por mascota** en la app es una variante distinta de la evaluada; sus métricas no son comparables.
9. Los modelos de prueba no se reentrenaron con validación (decisión conservadora y simple).

### Trabajo futuro
- Repetir con los datos completos (sin 5‑core).
- Ajustar λ según el tamaño del historial (más contenido para historiales cortos o muy largos).
- Revisar el caso de usuarios muy activos.
- Usar precio, imágenes o categorías como señales extra.
- Evaluar arranque en frío de usuarios y productos nuevos.
- Prueba A/B en una tienda real.

---

## 13. La presentación (10 min, 3 integrantes)

Enlace: https://claude.ai/artifact/D9Z1RKSaoXX4bicvXnbuG4 (las notas de cada diapositiva traen el guion completo).

**Enfoque:** **vender la solución** (problema → solución → por qué es buena). Nada técnico, salvo una línea rápida; el detalle está en el reporte.

| Parte | Quién | Diapositivas | Tiempo | Mensaje |
|---|---|---|---|---|
| Problema | Carlo | Portada · El problema · Hoy: todos ven lo mismo | ≈ 2.5 min | 100 mil productos, caben 10; lo más vendido = 15 productos para todos, casi todo de perro; poca info por cliente |
| Solución | Aldo | Huella: un top‑10 para cada cliente · Así se ve · Demo en vivo | ≈ 3.5 min | "Clientes como tú" + "productos como los tuyos" = 10 productos con su porqué |
| Por qué es buena | José Julián | Por qué Huella es mejor · Probado como en la vida real · En resumen | ≈ 2.5 min | +88 % aciertos, 385× variedad, 8 ms; probado con 2022–2023; siguiente paso: A/B |
| Preguntas | Todos | ¡Gracias! | resto | |

**Guion de la demo (≈ 2 min):**
1. *Para ti → Perfiles de ejemplo:* abrir un perfil de gato (p. ej. Perfil 20), mostrar lo que le gustó, su top‑10 y la razón de cada producto.
2. Cambiar el filtro de mascota.
3. *Para ti* como cliente nuevo: buscar "aquarium", elegir dos productos y ver cómo las sugerencias cambian a acuario.

---

## 14. Preguntas probables y cómo responderlas

**¿Por qué el NDCG es tan bajo (0.01)?**
Porque se elige entre 98 mil productos y se predice lo que el usuario reseñó el año siguiente, con historiales de 5 a 9 reseñas. Es normal en evaluaciones temporales con catálogo completo. Lo que importa es que casi duplica a la referencia con una diferencia significativa.

**¿Por qué no partieron los datos al azar?**
Porque se filtraría información del futuro y los resultados serían optimistas e irreales. Partir por fecha simula cómo se usaría en una tienda.

**¿Por qué 4 o 5 estrellas como positivo?**
Es la forma estándar de convertir calificaciones en señal implícita; ≈ 79 % de las calificaciones son 4–5. Una de 3 o menos no indica claramente que le gustó.

**¿Qué es λ y por qué 0.7?**
El peso del componente colaborativo. Se probaron 0.3 a 0.9 en validación y 0.7 dio el mejor NDCG@10. Nunca se usó la prueba para elegirlo.

**¿Por qué normalizar antes de combinar?**
Porque los puntajes de ALS (productos punto) y de contenido (coseno) están en escalas distintas. Min‑max por usuario los pone ambos entre 0 y 1.

**¿Qué pasa con un usuario nuevo?**
Elige uno o más productos y recibe recomendaciones por contenido; sin selección, ve lo más popular. No está en la evaluación oficial.

**¿Y con un producto nuevo?**
El colaborativo no puede recomendarlo (no tiene vector). El contenido sí podría, porque sólo necesita su texto, pero eso quedó como trabajo futuro y no se evaluó.

**¿Cómo saben que la mejora no es suerte?**
Bootstrap pareado con 1,000 remuestreos: IC 95 % de la diferencia [0.0027, 0.0071], no incluye el cero. Además validación y prueba dan resultados similares.

**¿Por qué el híbrido pierde con usuarios de 50+ reseñas?**
Son sólo 72 usuarios, así que es muy ruidoso. Una hipótesis: tienen gustos más variados y el perfil se diluye, y compran mucho de lo popular.

**¿Qué es la cobertura y por qué importa?**
Cuántos productos distintos llegan a recomendarse. Popularidad muestra los mismos 15 a todos; el híbrido ≈ 5,800. Más cobertura = más personalización y más catálogo con oportunidad de venderse.

**¿Por qué ALS y no una red neuronal?**
ALS es estándar, rápido (≈ 90 s con 4 millones de reseñas en una laptop), funciona bien con datos implícitos y dispersos, y es fácil de explicar. El alcance priorizó algo que funcione y se entienda.

**¿Cuánto tarda entrenar y recomendar?**
TF‑IDF ≈ 11 s, ALS ≈ 93 s; todo el flujo ≈ 7 min. Recomendar: 5.6 ms mediana, 8.2 ms p95.

**¿Qué tiene de "datos masivos"?**
5.3 millones de reseñas, 600 mil usuarios, 115 mil productos y 400 MB de metadatos. Se resolvió con matrices dispersas (la densa ocuparía cientos de GB), lectura por bloques, Parquet y evaluación por bloques de 2,000 usuarios.

**¿Las explicaciones son reales?**
Sí, salen del modelo (qué componente pesó más y qué términos comparten), pero muestran similitudes, no causas comprobadas.

**¿Cómo se evitó la fuga de información?**
Partición por fecha, sin `average_rating`/`rating_number`, todo aprendido sólo con entrenamiento, muestra elegida sólo con entrenamiento, λ elegido en validación y prueba usada una vez.

**¿Por qué el 5‑core?**
Garantiza un mínimo de información por usuario y producto y reduce el tamaño. Su costo es un sesgo hacia usuarios activos (limitación reconocida).

**¿Esto aumenta las ventas?**
No lo podemos afirmar: es una evaluación fuera de línea. Lo siguiente sería una prueba A/B con clientes reales.

**¿Qué harían diferente?**
Ajustar λ por tamaño de historial, evaluar arranque en frío, usar más señales (precio, imagen) y probar con los datos completos.

---

## 15. Cifras para memorizar

| Qué | Número |
|---|---|
| Reseñas / usuarios / productos | 5.28 M / 594,800 / 114,625 |
| Periodo de los datos | 2001 – 2023 |
| Reseñas por usuario (mediana) | 7 |
| Perros / gatos / peces | 59 % / 24 % / 7 % |
| Catálogo candidato | 98,121 productos |
| Entrenamiento / validación / prueba | 80 % / 10 % / 10 % (cortes: sep‑2021 y ago‑2022) |
| Usuarios evaluados en prueba | 5,604 (muestra de 50,000, semilla 42) |
| λ | 0.7 (70 % colaborativo, 30 % contenido) |
| ALS | 128 factores, reg 0.01, 15 iteraciones, α = 10 |
| NDCG@10 híbrido vs popularidad | 0.0102 vs 0.0054 (+88 %) |
| IC 95 % de la diferencia | [0.0027, 0.0071] |
| Cobertura | 5.9 % vs 0.015 % (≈ 5,800 vs 15 productos, 385×) |
| Hit rate | 2.7 % vs 1.6 % |
| Latencia | 5.6 ms (p50), 8.2 ms (p95) |
| Grupos donde gana el híbrido | 98.7 % de los usuarios |

---

## 16. Glosario

- **ALS:** *Alternating Least Squares*; factoriza la matriz usuario‑producto alternando entre resolver usuarios y productos.
- **Arranque en frío:** recomendar a usuarios o productos sin historial.
- **Bootstrap:** remuestrear con reemplazo para estimar la incertidumbre de una métrica.
- **Cobertura:** proporción del catálogo que aparece en alguna recomendación.
- **Cola larga:** muchos productos con pocas interacciones y pocos con muchísimas.
- **Contenido (recomendación por):** recomendar productos parecidos en sus características (aquí, texto).
- **Filtrado colaborativo:** recomendar a partir de patrones de muchos usuarios.
- **Fuga de información:** usar datos que en la realidad no se tendrían.
- **Hit rate:** proporción de usuarios con al menos un acierto.
- **IDF:** peso que baja la importancia de términos muy comunes.
- **λ (lambda):** peso del componente colaborativo en el híbrido.
- **Latencia p50/p95:** tiempo que no supera el 50 % / 95 % de las peticiones.
- **Matriz dispersa:** guarda sólo los valores distintos de cero.
- **NDCG@K:** métrica de ranking que premia aciertos en posiciones altas, normalizada entre 0 y 1.
- **Parquet:** formato de archivo columnar comprimido.
- **Prueba A/B:** experimento con clientes reales comparando dos versiones.
- **Recall@K:** fracción de los productos relevantes que aparecen en el top‑K.
- **SHA‑256:** huella digital de un archivo para verificar su integridad.
- **Similitud coseno:** qué tan parecidos son dos vectores por su dirección.
- **TF‑IDF:** representación de texto que pesa cada término por su frecuencia en el documento y su rareza en el corpus.
- **Top‑K:** los K productos con mayor puntaje.
- **5‑core:** subconjunto donde cada usuario y producto tiene al menos 5 reseñas.
