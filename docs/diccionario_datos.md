# Diccionario de datos

| fuente        | variable       | tipo             | descripcion                                         | uso_en_proyecto                              |
|:--------------|:---------------|:-----------------|:----------------------------------------------------|:---------------------------------------------|
| interacciones | user_id        | texto            | Identificador anónimo del usuario                   | Historial, partición y evaluación            |
| interacciones | parent_asin    | texto            | Identificador del producto padre (agrupa variantes) | Llave de unión con metadatos                 |
| interacciones | rating         | flotante 1-5     | Calificación de la reseña                           | Señal positiva si rating >= 4                |
| interacciones | timestamp      | entero (ms Unix) | Momento de la reseña                                | Cortes temporales t1 y t2                    |
| metadatos     | title          | texto            | Nombre del producto                                 | TF-IDF y presentación en la demo             |
| metadatos     | features       | lista de texto   | Viñetas de características                          | TF-IDF                                       |
| metadatos     | description    | lista de texto   | Descripción del producto                            | TF-IDF                                       |
| metadatos     | categories     | lista jerárquica | Ruta de categorías                                  | Tipo de mascota (filtro opcional) y análisis |
| metadatos     | main_category  | texto            | Categoría de la tienda                              | Exploración                                  |
| metadatos     | store          | texto            | Marca o tienda                                      | Exploración                                  |
| metadatos     | price          | flotante         | Precio (fotografía actual)                          | Opcional, presentación                       |
| metadatos     | images         | lista de dict    | URLs de imágenes                                    | Opcional, presentación                       |
| metadatos     | details        | dict             | Atributos adicionales                               | Exploración                                  |
| metadatos     | average_rating | flotante         | Promedio global de estrellas                        | NO usar: incluye el futuro                   |
| metadatos     | rating_number  | entero           | Número global de reseñas                            | NO usar: incluye el futuro                   |
