# Punto 1 – Diseño de la base de datos documental (MongoDB)

Los scripts de este punto están en `mongo/esquemas/`. Los diagramas se pueden editar en `docs/diagramas/modelo_mongo.drawio` (diagrams.net, una página por diagrama) y están exportados en `docs/Fotos/modelo/`.

**Resumen del modelo:** dos colecciones nuevas en MongoDB, `resenas` y `calificaciones`. Las tablas del modelo relacional de la entrega 2 (`CONDUCTOR`, `PASAJERO`, `VIAJE`, `VEHICULO`, `PARADA`, `SOLICITUD`, `LOCALIDAD`) se quedan en Oracle y se referencian por su id. De cada usuario la reseña guarda una copia de los pocos campos que muestran las consultas (patrón de **referencia extendida**). La respuesta del conductor va **embebida** en la reseña.

### Correspondencia con el modelo relacional (entrega 2)

Las dos bases son consistentes porque usan los mismos identificadores. Esta tabla dice de dónde sale cada campo de Mongo:

| Campo en Mongo | Sale de Oracle | Cómo |
|---|---|---|
| `idRecorrido` | `VIAJE.id_viaje` | El "recorrido" del enunciado es la tabla `VIAJE`. Solo viajes con `estado = 'completado'` |
| `conductor.id` | `VEHICULO.id_conductor` | Desde la entrega 2 (FNBC) `VIAJE` no tiene `id_conductor`: se saca por `VIAJE.id_vehiculo → VEHICULO` |
| `pasajero.id` | `SOLICITUD.id_pasajero` | Participó en el viaje si tiene una `SOLICITUD` con `estado_solicitud = 'aceptada'` en una `PARADA` de ese viaje (`SOLICITUD → PARADA.id_viaje`) |
| `conductor.nombre`, `pasajero.nombre` | `nombre \|\| ' ' \|\| apellidos` | Copia (referencia extendida) |
| `conductor.zona` | `LOCALIDAD.zona` | `CONDUCTOR` no tiene zona. Es la zona tarifaria desde donde más arrancan sus viajes: la localidad de la primera `PARADA` de cada viaje (`STATS_MODE`) |
| `conductor.idUniversidad` | `CONDUCTOR.universidad` (texto) | Equivalencia del grupo: 1 Andes, 2 Javeriana, 3 Nacional, 4 Rosario, 5 Externado, 6 La Sabana |

La consulta que hace esta correspondencia está en `mongo/poblacion/exportar_desde_oracle.sql`, y la misma lógica es la que tiene que validar APEX antes de llamar a RF1 y a RF6.

---

## 1a. Análisis de la carga de trabajo (workload)

### 1a.a Cuantificación de las entidades

| Entidad | Dónde vive | Cantidad estimada | De dónde sale |
|---|---|---|---|
| Usuarios (`CONDUCTOR` + `PASAJERO`) | Oracle | 5.000 activos | Enunciado. **Supuesto:** 20 % conductores (≈1.000) y 80 % pasajeros (≈4.000). En los datos de prueba de la entrega 2 hay 25 y 180 |
| Universidades | Oracle (texto en `CONDUCTOR.universidad`) | 6 | Equivalencia fija 1 Andes, 2 Javeriana, 3 Nacional, 4 Rosario, 5 Externado, 6 La Sabana |
| Zonas tarifarias | Oracle (`LOCALIDAD.zona`) | 4 (Norte, Centro, Sur, Occidente) | Población de la entrega 2 |
| Viajes completados (`VIAJE`) | Oracle | 80–120 al día → ≈73.000 en 2 años | 100 × 730 días |
| **Reseñas** (pasajero → conductor) | MongoDB `resenas` | ≈75.000 en 2 años (100/día) | Cada recorrido completado es una reseña potencial |
| Respuestas del conductor | Embebidas en `resenas` | ≈26.000 (35 % de las reseñas) | **Supuesto**, igual a la proporción de los datos de prueba (149 de 427) |
| **Calificaciones** (conductor → pasajero) | MongoDB `calificaciones` | ≈65.000 en 2 años (65–100/día) | El 80 % de los recorridos |
| **Total documentos MongoDB** | | **≈140.000 en 2 años** | Coincide con el enunciado |

Tamaño medido con los datos de prueba (`db.coleccion.stats().avgObjSize`): una reseña ocupa ≈370 bytes y una calificación ≈190 bytes. En 2 años: 75.000 × 0,37 KB ≈ **28 MB** de reseñas y 65.000 × 0,19 KB ≈ **12 MB** de calificaciones. Un conductor recibe en promedio 75.000 / 1.000 ≈ **75 reseñas** en 2 años, pero los más activos tienen cientos y el número no tiene tope.

### 1a.b Operaciones de lectura y escritura (Anexo A)

| Entidades | Operación | Información necesaria | Tipo |
|---|---|---|---|
| Reseñas | RF4 – Ver las reseñas publicadas de un conductor (paginadas, por fecha o utilidad) | Reseña + nombre del pasajero + respuesta | Lectura |
| Reseñas, Pasajero, Conductor | RF1 – Crear reseña | Reseña + id y nombre del pasajero + id, nombre, zona y universidad del conductor | Escritura |
| VIAJE, VEHICULO, PARADA, SOLICITUD (Oracle) | Verificar que el viaje esté completado y que ambos participaron (antes de RF1 y RF6) | `VIAJE.estado`, `VEHICULO.id_conductor`, `SOLICITUD` aceptada en una `PARADA` del viaje | Lectura |
| Reseñas | RF2 – Editar reseña | Calificación + comentario + estado | Escritura |
| Reseñas | RF3 – Eliminar reseña (pasajero) | Estado + fecha de eliminación | Escritura |
| Reseñas | RF5 – Historial de reseñas del pasajero | Reseñas del pasajero + estado + calificación + si tiene respuesta | Lectura |
| Calificaciones, Conductor, Pasajero | RF6 – Calificar pasajero | Calificación + id y nombre de conductor y pasajero | Escritura |
| Calificaciones | Perfil público del pasajero (la calificación de RF6 es visible) | Calificaciones recibidas por el pasajero | Lectura |
| Reseñas, Respuesta | RF7 – Responder reseña | Respuesta (texto + fecha) | Escritura |
| Reseñas | RF8 – Eliminar reseña (conductor) | Estado + fecha de eliminación | Escritura |
| Reseñas | RF9 – Historial de reseñas recibidas por el conductor | Reseñas + estado + destacada + calificación + si respondió | Lectura |
| Reseñas, Calificaciones | RFC1 – Top 10 conductores | Calificación, conductor (id, nombre, zona), recorridos | Lectura |
| Reseñas | RFC2 – Evolución mensual de un conductor | Calificación + fecha | Lectura |
| Reseñas | RFC3 – Comparativo por universidad | Calificación, respuesta, universidad y zona del conductor | Lectura |
| Reseñas | RFA1 – Tablero del conductor | Calificación, estado, respuesta, fecha | Lectura |
| Reseñas, Calificaciones | RFA2 – Tablero del pasajero | Reseñas escritas + calificaciones recibidas | Lectura |
| CONDUCTOR, PASAJERO (Oracle) | Cambiar nombre o universidad de un usuario | Copias en las reseñas y calificaciones | Escritura |

### 1a.c Cuantificación de las operaciones (Anexo B)

| Entidades | Operación | Información necesaria | Tipo | Frecuencia |
|---|---|---|---|---|
| Reseñas | RF4 – Reseñas de un conductor | Reseña + nombre del pasajero + respuesta | Lectura | **1.500–3.000/día** (≈2/min), la más frecuente (enunciado) |
| Calificaciones | Perfil público del pasajero | Calificaciones recibidas | Lectura | ≈300/día (**supuesto:** el conductor revisa al pasajero antes de aceptar la solicitud) |
| VIAJE, VEHICULO, PARADA, SOLICITUD (Oracle) | Verificar viaje completado y participación | Estado y participantes | Lectura | 145–220/día (una por cada RF1 y RF6) |
| Reseñas | RF5 – Historial del pasajero | Reseñas del pasajero | Lectura | ≈150/día (**supuesto**) |
| Reseñas | RF9 – Historial del conductor | Reseñas recibidas | Lectura | ≈150/día (**supuesto**) |
| Reseñas | RF1 – Crear reseña | Reseña completa | Escritura | **80–120/día** (enunciado) |
| Calificaciones | RF6 – Calificar pasajero | Calificación completa | Escritura | **65–100/día** (enunciado, 80 % de los recorridos) |
| Reseñas | RF7 – Responder reseña | Respuesta | Escritura | ≈35/día (**supuesto:** 35 % de las reseñas) |
| Reseñas | RF2 – Editar reseña | Calificación + comentario | Escritura | ≈10/día (**supuesto:** 10 %) |
| Reseñas | RF8 – Eliminar (conductor) | Estado + fecha | Escritura | ≈7/día (**supuesto:** 7 %, como en los datos de prueba) |
| Reseñas | RF3 – Eliminar (pasajero) | Estado + fecha | Escritura | ≈5/día (**supuesto:** 5 %, como en los datos de prueba) |
| Reseñas, Calificaciones | RFC1, RFC2, RFC3 | Agregaciones | Lectura | **20–40/día** en total (enunciado) |
| Reseñas, Calificaciones | RFA1, RFA2 – Tableros | Agregaciones | Lectura | ≈30/día cada uno (**supuesto**, del mismo orden que las RFC) |
| CONDUCTOR, PASAJERO (Oracle) | Cambio de nombre o universidad | Copias en Mongo | Escritura | Pocas veces al año |

**Conclusión del análisis:**
- Hay ≈3.000 lecturas por ≈250 escrituras al día: la carga es **de lectura (≈12 a 1)**. Conviene desnormalizar para que la lectura más frecuente (RF4) sea una sola consulta, sin join con Oracle.
- Los datos que se copian de Oracle (nombre, zona, universidad) casi nunca cambian, así que mantener las copias cuesta poco.
- Las reseñas y calificaciones se crean de a una, en momentos distintos y por usuarios distintos, y su número crece sin límite. No conviene meterlas como arreglo dentro de un documento de usuario.
- Lo que se lee junto con cada reseña es su respuesta (RF4, RF5, RF9). Es 0 o 1 por reseña: conviene embeberla.

---

## 1b. Modelo conceptual

![Modelo conceptual](Fotos/modelo/modelo_conceptual.png)

### 1b.a Entidades

| Entidad | Dónde | Descripción |
|---|---|---|
| `PASAJERO` | Oracle | Estudiante que pide cupos. Escribe reseñas a los conductores y recibe calificaciones. En Mongo solo se guarda `{id, nombre}`. |
| `CONDUCTOR` | Oracle | Estudiante con vehículo. Recibe reseñas, las responde o elimina, y califica pasajeros. En Mongo se guarda `{id, nombre, zona, idUniversidad}`. |
| `VIAJE` (el "recorrido") | Oracle | Viaje publicado con un vehículo. Solo los viajes `completado` habilitan RF1 y RF6. En Mongo se guarda su `id_viaje` como `idRecorrido`. |
| `VEHICULO` | Oracle | Une el viaje con su conductor (`id_conductor`). No se pasa a Mongo. |
| `PARADA` y `SOLICITUD` | Oracle | Dicen qué pasajeros participaron en el viaje (solicitud `aceptada` en una parada del viaje). No se pasan a Mongo. |
| `LOCALIDAD` | Oracle | De aquí sale la zona tarifaria (`zona`) que se copia en `conductor.zona`. |
| Universidad | Oracle (texto en `CONDUCTOR.universidad`) | Una de las 6 universidades. En Mongo se guarda su número (`idUniversidad`). |
| **Reseña** | MongoDB `resenas` | Opinión de un pasajero sobre el conductor de un viaje: calificación de 1 a 5, comentario, fechas, estado (`publicada`, `eliminada_pasajero`, `eliminada_conductor`), si está destacada y sus votos de utilidad. |
| **Respuesta** | Embebida en `resenas` | Respuesta pública y oficial del conductor a una reseña (texto y fecha). Puede no existir (`null`). |
| **Calificación** | MongoDB `calificaciones` | Puntuación de 1 a 5 que un conductor le da a un pasajero de un viaje, con un comentario breve opcional. |

### 1b.b Relaciones y cardinalidad

| # | Relación | Cardinalidad | Esquema elegido |
|---|---|---|---|
| 1 | PASAJERO **escribe** Reseña | 1 a muchos (1 : 0..*) | Referenciado + referencia extendida `pasajero{id, nombre}` |
| 2 | CONDUCTOR **recibe** Reseña | 1 a muchos (1 : 0..*) | Referenciado + referencia extendida `conductor{id, nombre, zona, idUniversidad}` |
| 3 | VIAJE **se reseña en** Reseña | 1 a muchos (1 : 0..*, máximo una por pasajero) | Referenciado (`idRecorrido` = `id_viaje`) |
| 4 | Reseña **tiene** Respuesta | 1 a 1 (1 : 0..1) | **Embebido** |
| 5 | CONDUCTOR **otorga** Calificación | 1 a muchos (1 : 0..*) | Referenciado + referencia extendida `conductor{id, nombre}` |
| 6 | PASAJERO **recibe** Calificación | 1 a muchos (1 : 0..*) | Referenciado + referencia extendida `pasajero{id, nombre}` |
| 7 | VIAJE **se califica en** Calificación | 1 a muchos (1 : 0..*, máximo una por pasajero) | Referenciado (`idRecorrido` = `id_viaje`) |
| 8 | Universidad **tiene** CONDUCTOR | 1 a muchos (1 : 0..*) | Embebido como `idUniversidad` dentro de la copia del conductor |
| 9 | Reseña y Calificación del mismo viaje y pasajero | 1 a 1 (0..1 : 0..1) | Documentos separados, unidos por `idRecorrido` + `pasajero.id` |

Las relaciones del modelo relacional (PASAJERO hace SOLICITUD, SOLICITUD en PARADA, PARADA de VIAJE, PARADA en LOCALIDAD, VIAJE usa VEHICULO, CONDUCTOR registra VEHICULO) se quedan en Oracle. Mongo no las copia: solo guarda el resultado que necesita (quién viajó con quién, la zona y la universidad).

### 1b.c Análisis de embeber o referenciar (Anexo C)

Cada celda responde la pregunta de la guía para esa relación. **E** = la respuesta favorece embeber, **R** = favorece referenciar, **—** = no favorece ninguna de las dos.

Relaciones de `resenas`:

| Guía | Pregunta | 1 Pasajero–Reseña | 2 Conductor–Reseña | 3 Viaje–Reseña | 4 Reseña–Respuesta | 8 Universidad–Conductor |
|---|---|---|---|---|---|---|
| Simplicity | ¿Juntar la información simplifica el modelo y el código? | Sí → E | Sí → E | No — | Sí → E | Sí → E |
| Go Together | ¿Hay una relación "tiene" o "contiene"? | No — | Sí → E (las reseñas son del perfil) | No — | Sí → E | Sí → E |
| Query Atomicity | ¿La aplicación consulta los datos juntos? | Sí → E (RF4 muestra el nombre) | Sí → E (RF4, RFC1, RFC3) | No — | Sí → E (RF4, RF5, RF9) | Sí → E (RFC3) |
| Update Complexity | ¿Se actualizan juntos? | No — | No — | No — | Sí → E | No — |
| Archival | ¿Se archivan juntos? | No — | No — | No — | Sí → E | No — |
| Cardinality | ¿Hay alta cardinalidad en el lado hijo? | Sí → R | Sí → R (cientos por conductor) | No — (≤ cupos) | No — (0..1) | No — (6) |
| Data Duplication | ¿La duplicación sería difícil de manejar? | No — (solo el nombre) | No — (4 campos estables) | Sí → R (el viaje cambia de estado) | No — | No — |
| Document Size | ¿Juntos ocuparían demasiado? | Sí → R (si se embeben las reseñas) | Sí → R | No — | No — (texto corto) | No — |
| Document Growth | ¿Lo embebido crecería sin límite? | Sí → R | Sí → R | No — | No — | No — |
| Workload | ¿Se escriben en momentos distintos con muchas escrituras? | Sí → R | Sí → R (100/día) | Sí → R | No — (≈35/día, sobre la misma reseña) | No — |
| Individuality | ¿El hijo existe por sí solo? | Sí → R | Sí → R (se edita, responde y elimina sola) | Sí → R | No — | Sí → R |
| **Resultado** | | 2 E / 5 R | 3 E / 5 R | 0 E / 3 R | 5 E / 0 R | 3 E / 1 R |
| **Decisión** | | **Referenciar + ref. extendida** | **Referenciar + ref. extendida** | **Referenciar** | **Embeber** | **Embeber el id** |

Relaciones de `calificaciones`:

| Guía | Pregunta | 5 Conductor–Calificación | 6 Pasajero–Calificación | 7 Viaje–Calificación | 9 Reseña–Calificación |
|---|---|---|---|---|---|
| Simplicity | ¿Juntar la información simplifica el modelo y el código? | Sí → E | Sí → E | No — | No — |
| Go Together | ¿Hay una relación "tiene" o "contiene"? | No — | Sí → E (las calificaciones son del perfil) | No — | No — (autores distintos) |
| Query Atomicity | ¿La aplicación consulta los datos juntos? | Sí → E (RFC1) | Sí → E (perfil, RFA2) | No — | No — (perfiles distintos) |
| Update Complexity | ¿Se actualizan juntos? | No — | No — | No — | No — |
| Archival | ¿Se archivan juntos? | No — | No — | No — | No — (borrar la reseña no borra la calificación) |
| Cardinality | ¿Hay alta cardinalidad en el lado hijo? | Sí → R | Sí → R | No — | No — |
| Data Duplication | ¿La duplicación sería difícil de manejar? | No — | No — | Sí → R | No — |
| Document Size | ¿Juntos ocuparían demasiado? | Sí → R | Sí → R | No — | No — |
| Document Growth | ¿Lo embebido crecería sin límite? | Sí → R | Sí → R | No — | No — |
| Workload | ¿Se escriben en momentos distintos con muchas escrituras? | Sí → R | Sí → R | Sí → R | Sí → R (cada una cuando la escribe su autor) |
| Individuality | ¿El hijo existe por sí solo? | Sí → R | Sí → R | Sí → R | Sí → R (solo el 80 % de los viajes tiene calificación) |
| **Resultado** | | 2 E / 5 R | 3 E / 5 R | 0 E / 3 R | 0 E / 2 R |
| **Decisión** | | **Referenciar + ref. extendida** | **Referenciar + ref. extendida** | **Referenciar** | **Documentos separados** |

**Por qué "referencia extendida" y no solo referencia:** en las relaciones 1, 2, 5 y 6 sale "referenciar", pero Query Atomicity da "embeber". El patrón de referencia extendida, visto en clase, cubre los dos lados: la reseña es un documento aparte (no crece el documento del usuario) y copia solo los campos que se leen siempre. Así RF4 es un solo `find` por `conductor.id`, y RFC1 y RFC3 agrupan por zona y universidad sin ir a Oracle. El costo es actualizar las copias si un usuario cambia de nombre, de zona o de universidad, algo que pasa pocas veces al año:

```js
db.resenas.updateMany({ 'conductor.id': 4 }, { $set: { 'conductor.nombre': 'Laura Rojas Torres' } });
db.calificaciones.updateMany({ 'conductor.id': 4 }, { $set: { 'conductor.nombre': 'Laura Rojas Torres' } });
```

### 1b.d Descripción gráfica en JSON de cada relación (Anexo D)

Los ejemplos son documentos de `mongo/poblacion/datos_prueba.js`: el recorrido 3, de la conductora Valentina Gómez. Las fechas van en el formato Extended JSON de Mongo. Amarillo: copia de un dato de Oracle. Verde: subdocumento embebido. Rojo: id que referencia otro documento o fila. Debajo de cada diagrama hay una nota que explica el porqué.

**Relación 1 – PASAJERO escribe Reseña (referenciado + referencia extendida)**
![Relación 1](Fotos/modelo/rel1_pasajero_resena.png)

**Relación 2 – CONDUCTOR recibe Reseña (referenciado + referencia extendida)**
![Relación 2](Fotos/modelo/rel2_conductor_resena.png)

**Relación 3 – VIAJE se reseña en Reseña (referenciado)**
![Relación 3](Fotos/modelo/rel3_recorrido_resena.png)

**Relación 4 – Reseña tiene Respuesta (embebido)**
![Relación 4](Fotos/modelo/rel4_resena_respuesta.png)

**Relación 5 – CONDUCTOR otorga Calificación (referenciado + referencia extendida)**
![Relación 5](Fotos/modelo/rel5_conductor_calificacion.png)

**Relación 6 – PASAJERO recibe Calificación (referenciado + referencia extendida)**
![Relación 6](Fotos/modelo/rel6_pasajero_calificacion.png)

**Relación 7 – VIAJE se califica en Calificación (referenciado)**
![Relación 7](Fotos/modelo/rel7_recorrido_calificacion.png)

**Relación 8 – Universidad tiene CONDUCTOR (id embebido)**
![Relación 8](Fotos/modelo/rel8_universidad_conductor.png)

**Relación 9 – Reseña y Calificación del mismo viaje (documentos separados)**
![Relación 9](Fotos/modelo/rel9_resena_calificacion.png)

---

## 1c. Creación de las colecciones (`mongo/esquemas/01_crear_colecciones.js`)

```js
load('mongo/esquemas/01_crear_colecciones.js')
```

- Crea `resenas` y `calificaciones` si no existen. Si ya existen, no las borra.
- Crea los índices que salen del análisis de carga de trabajo:

| Colección | Índice | Para qué |
|---|---|---|
| resenas | `{idRecorrido, pasajero.id}` **único** | Regla de RF1: un pasajero no reseña dos veces el mismo viaje |
| calificaciones | `{idRecorrido, conductor.id, pasajero.id}` **único** | Regla de RF6: una calificación por pasajero en cada viaje |
| resenas | `{conductor.id, estado, fechaCreacion: -1}` | RF4 por fecha (la operación más frecuente), RF9, RFC2, RFA1 |
| resenas | `{conductor.id, estado, votosUtiles: -1}` | RF4 por utilidad |
| resenas | `{pasajero.id, fechaCreacion: -1}` | RF5, RFA2 |
| resenas | `{estado, fechaCreacion}` | RFC1 (período) |
| resenas | `{conductor.idUniversidad, estado}` | RFC3 |
| resenas | `{conductor.zona, estado}` | RFC1 (filtro por zona), RFC3 (promedio zonal) |
| calificaciones | `{pasajero.id, fecha: -1}` | Perfil público del pasajero, RFA2 |
| calificaciones | `{conductor.id, fecha}` | RFC1 (`$lookup` de los viajes del conductor) |

Las escrituras son pocas (≈250 al día), así que tener varios índices no afecta el rendimiento.

## 1d. Esquemas de validación (`mongo/esquemas/02_esquemas_validacion.js`)

```js
load('mongo/esquemas/02_esquemas_validacion.js')
```

- Aplica un `$jsonSchema` a cada colección con `collMod`, con `validationLevel: 'strict'` y `validationAction: 'error'`. Así se rechaza cualquier insert o update que no cumpla, también los que llegan desde la API.
- Los mismos esquemas están en `esquema_resenas.json` y `esquema_calificaciones.json`. Se pueden pegar tal cual en Compass, en la pestaña **Validation**.
- Al final, el script cuenta los documentos que ya estaban y no cumplen el esquema. Con los datos de prueba da 0.
- Los nombres de campo son los mismos de `datos_prueba.js` y de la API (`api/main.py`), y todas las fechas son de tipo `date`. Así funcionan igual los datos de Nico y los que salen de Oracle.

Reglas de `resenas`:

| Campo | Regla | Requerimiento |
|---|---|---|
| todos | Los 12 campos son obligatorios y no se aceptan campos extra (`additionalProperties: false`) | Integridad |
| `idRecorrido`, `pasajero.id`, `conductor.id` | Entero ≥ 1 | Ids compartidos con Oracle (`id_viaje`, `id_pasajero`, `id_conductor`, que son `NUMBER(9)`) |
| `pasajero.nombre`, `conductor.nombre` | Texto de 1 a 100 caracteres | Referencia extendida (`nombre` y `apellidos` son `VARCHAR2(60)` cada uno) |
| `conductor.zona` | Texto o `null` | RFC1, RFC3 (`LOCALIDAD.zona`) |
| `conductor.idUniversidad` | Entero de 1 a 6 o `null` | RFC3 |
| `calificacion` | Entero de 1 a 5 (no acepta 4.5 ni texto) | RF1, RF2 |
| `comentario` | Texto de 1 a 1.000 caracteres | RF1, RF2 |
| `fechaCreacion` | `date` | RF4, RFC2 |
| `fechaEdicion`, `fechaEliminacion` | `date` o `null` | RF2, RF3, RF8 |
| `estado` | `publicada`, `eliminada_pasajero` o `eliminada_conductor` | RF3, RF5, RF8, RF9 |
| `destacada` | `bool` | RF9 |
| `votosUtiles` | Entero ≥ 0 | RF4 (orden por utilidad) |
| `respuesta` | `null` o `{texto, fecha}` con los dos campos obligatorios | RF7 |
| `estado` + `fechaEliminacion` | `oneOf`: si está publicada no tiene fecha de eliminación; si está eliminada tiene que tenerla | RF3, RF8 ("queda registrada con marca de tiempo") |

Reglas de `calificaciones`: `idRecorrido`, `conductor{id, nombre}`, `pasajero{id, nombre}`, `puntuacion` (entero de 1 a 5) y `fecha` (`date`) son obligatorios. `comentario` es opcional: puede no venir, venir en `null` (así lo manda la API) o ser un texto de 1 a 200 caracteres. No se aceptan campos extra.

**Supuesto:** `zona` e `idUniversidad` aceptan `null` porque la API (`ConductorInfo`) los tiene como opcionales. En Oracle `CONDUCTOR.universidad` es `NOT NULL` y todo conductor con viajes tiene zona, así que APEX siempre los puede mandar. Una reseña sin ellos simplemente no aparece en los filtros de RFC1 y RFC3.

**Verificación:** con los validadores puestos se probaron todos los endpoints de la API (RF1 a RF9, RFC1 a RFC3, RFA1 y RFA2) y todos funcionan. Los casos que el esquema rechaza están en el punto 6 (`docs/punto6_escenarios_prueba.md`).
