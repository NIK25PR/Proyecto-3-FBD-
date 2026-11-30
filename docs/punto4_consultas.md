# Punto 4 – Diseño de sentencias MongoDB (RFC1–RFC3, RFA1–RFA2)

Los scripts de cada consulta están en `mongo/consultas/` y la API los ejecuta desde `api/pipelines.py`.
Los datos con los que se ejecutaron las consultas son los de `mongo/poblacion/datos_prueba.js` (12 conductores, 30 pasajeros, 427 reseñas y 357 calificaciones entre enero de 2025 y noviembre de 2026), y se cargan con `mongo/poblacion/poblar.js`.

## Colecciones que usan las consultas

| Colección | Documento | Atributos que usan las consultas |
|---|---|---|
| `resenas` | Reseña de un pasajero a un conductor | `conductor.id`, `conductor.nombre`, `conductor.zona`, `conductor.idUniversidad`, `pasajero.id`, `idRecorrido`, `calificacion`, `estado`, `respuesta`, `fechaCreacion` |
| `calificaciones` | Calificación de un conductor a un pasajero | `conductor.id`, `pasajero.id`, `idRecorrido`, `puntuacion`, `fecha` |

**Decisiones que aplican a todas las consultas:**
- **Patrón de referencia extendida:** la reseña guarda una copia del nombre, la zona y la universidad del conductor, además de su id. Así las consultas agrupan por zona o universidad sin hacer join con Oracle. Esto vale la pena porque estos datos casi nunca cambian y las reseñas se leen entre 1.500 y 3.000 veces al día.
- **Solo cuentan las reseñas publicadas:** las eliminadas (`eliminada_pasajero` o `eliminada_conductor`) se quitan del perfil público (RF3 y RF8), así que no entran en los promedios. La excepción es RFA1, que las cuenta por aparte.
- **Etapas usadas:** solo las vistas en clase: `$match`, `$group`, `$lookup` (con `let` y `pipeline`), `$unwind`, `$addFields`, `$project`, `$sort` y `$limit`.

---

## RFC1 – Top 10 conductores por calificación

- **Documentos:** `resenas` (calificaciones recibidas) y `calificaciones` (para contar los viajes del conductor en el período).
- **Atributos:** `estado` y `fechaCreacion` filtran el período, `conductor.zona` aplica el filtro opcional, `conductor.id` y `conductor.nombre` agrupan, `calificacion` da el promedio e `idRecorrido` cuenta los viajes.
- **Pipeline:**
  1. `$match`: reseñas publicadas del período y, si se pide, de la zona.
  2. `$group` por `conductor.id`: `$avg` de la calificación, `$sum` del total de reseñas y `$addToSet` de los recorridos.
  3. `$lookup` con `let` y `pipeline` a `calificaciones`: trae los recorridos del período en los que el conductor calificó pasajeros.
  4. `$addFields` con `$setUnion`: junta los recorridos de ambas colecciones y cuenta los distintos, que son los viajes completados.
  5. `$sort` descendente por promedio y `$limit` de 10.
- **Por qué esta agregación:** hay que resumir muchas reseñas en un solo valor por conductor, y eso lo hace `$group`. El `$lookup` con pipeline permite filtrar y agrupar en la otra colección antes de unir, como el ejemplo de clase de "transacciones que superan el límite". Así se trae un solo documento por conductor en vez de todas sus calificaciones.
- **Supuesto:** "viajes completados" se cuenta con los recorridos que aparecen en el módulo de reseñas, es decir, los que tienen al menos una reseña o una calificación. El dato exacto vive en Oracle.

**Resultado (punto 4b):**

![RFC1](Fotos/RFC1.png)

## RFC2 – Evolución de la reputación de un conductor

- **Documentos:** `resenas`.
- **Atributos:** `conductor.id`, `estado`, `fechaCreacion` (año y mes) y `calificacion`.
- **Pipeline:**
  1. `$match`: el conductor, las reseñas publicadas y el rango de fechas del año (`$gte` el 1 de enero y `$lt` el 1 de enero del año siguiente).
  2. `$group` por `$month` de `fechaCreacion`: el promedio y el total del mes.
  3. `$sort` por mes ascendente.
- **Por qué esta agregación:** es una serie de tiempo. Agrupar por mes da un punto por mes para la gráfica de APEX. Como todos los datos están en `resenas`, no hace falta join.

**Resultado (punto 4b):**

![RFC2](Fotos/RFC2.png)

## RFC3 – Perfil comparativo de conductores por universidad

- **Documentos:** `resenas`. La colección se une consigo misma para sacar el promedio de cada zona.
- **Atributos:** `conductor.idUniversidad`, `conductor.zona`, `conductor.id`, `calificacion` y `respuesta`.
- **Pipeline:**
  1. `$match`: reseñas publicadas de la universidad.
  2. `$group` por conductor: el promedio, el total y cuántas reseñas tienen respuesta (`$sum` con `$cond`).
  3. `$lookup` con `let` (la zona del conductor) sobre la misma colección `resenas`: calcula el promedio de todas las reseñas de esa zona, de cualquier universidad.
  4. `$addFields` y `$project`: el porcentaje de reseñas con respuesta, el promedio zonal y un indicador `debajoPromedioZonal`.
- **Por qué esta agregación:** comparar cada conductor contra un promedio de grupo es el mismo caso del ejemplo de clase "buckets con más transacciones que el promedio", que se resuelve con un `$lookup` a la misma colección más un `$group` interno.

**Resultado (punto 4b):**

![RFC3_1](Fotos/RFC3_1.png)

![RFC3_2](Fotos/RFC3_2.png)

## RFA1 – Tablero de reputación del conductor

- **Documentos:** `resenas`.
- **Atributos:** `conductor.id`, `fechaCreacion` (el filtro de rango), `estado`, `calificacion` y `respuesta`.
- **Pipeline 1 (indicadores):** `$match` por conductor y rango, y luego un `$group` que en una sola pasada calcula:
  - el total de reseñas
  - las eliminadas (`$cond` sobre `estado`)
  - las respondidas
  - el promedio solo de las publicadas, con un `$avg` sobre un `$cond` que devuelve `null` para las demás, porque `$avg` ignora los `null`.
- **Pipeline 2 (evolución):** el mismo filtro, más un `$group` por año y mes, para la gráfica.
- **Por qué esta agregación:** el tablero pide varios contadores sobre el mismo grupo de documentos. Con `$cond` dentro de un solo `$group` se calculan todos sin recorrer la colección varias veces. La evolución va en una consulta aparte porque produce una lista de meses en vez de un solo documento.

**Resultado (punto 4b):**

![RFA1_1](Fotos/RFA1_1.png)

![RFA1_2](Fotos/RFA1_2.png)

## RFA2 – Tablero de reputación del pasajero

- **Documentos:** `resenas` (lo que el pasajero escribió) y `calificaciones` (lo que recibió de los conductores).
- **Atributos:** `pasajero.id`, `fechaCreacion` y `fecha` (el filtro de rango), `calificacion`, `respuesta` y `puntuacion`.
- **Pipeline:**
  1. `$match`: las reseñas del pasajero en el rango.
  2. `$group`: el total escrito, el promedio otorgado y cuántas tienen respuesta.
  3. `$lookup` con `let` y `pipeline` a `calificaciones`: el promedio y el total de lo que recibió en el rango.
  4. `$unwind` con `preserveNullAndEmptyArrays`: deja el resultado del lookup como un objeto y conserva al pasajero aunque no tenga calificaciones.
- **Por qué esta agregación:** los indicadores salen de dos colecciones distintas. El `$lookup` con pipeline agrupa del otro lado y devuelve un solo documento, en vez de traer todas las calificaciones.
- **Caso borde:** si el pasajero no ha escrito reseñas, el pipeline no devuelve nada. En ese caso la API consulta solo `calificaciones`.

**Resultado (punto 4b):**

![RFA2](Fotos/RFA2.png)

---

## Cómo reproducir los reportes
1. Carga los datos: en mongosh, parado en la raíz del repo, `load('mongo/poblacion/poblar.js')`.
2. Abre cada archivo de `mongo/consultas/`, pégalo en mongosh o en Compass (en **Aggregations → Text**) y ejecútalo.
3. Las capturas de la sentencia y de los documentos resultantes están en `docs/Fotos/` (RFC1, RFC2, RFC3_1, RFC3_2, RFA1_1, RFA1_2 y RFA2).
