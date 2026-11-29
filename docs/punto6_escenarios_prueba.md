# Punto 6 – Escenarios de prueba

Scripts en `mongo/poblacion/` y `mongo/pruebas/`. Orden de ejecución:

1. **APEX (Oracle):** en SQL Workshop → SQL Commands se corre `mongo/poblacion/exportar_desde_oracle.sql` y el resultado se descarga como `mongo/poblacion/participaciones.csv`.
2. **mongosh**, conectado a la base del grupo y parado en la raíz del repo:

```js
load('mongo/poblacion/poblar.js')          // 6.2: colecciones + índices + validadores + datos
load('mongo/pruebas/insert_invalido.js')   // 6.1: documentos que no cumplen el esquema
```

## 6.1 Inserción de documentos que no cumplen el esquema (RF1 y RF2)

`mongo/pruebas/insert_invalido.js` parte de una reseña válida y en cada caso le cambia una sola cosa, para que se vea qué regla del esquema la rechaza:

| Caso | Qué se intenta | Regla que lo rechaza | Código |
|---|---|---|---|
| RF1.1 | `insertOne` con `calificacion: 7` | `maximum: 5` | 121 |
| RF1.2 | `insertOne` con `calificacion: 4.5` | `bsonType: "int"` | 121 |
| RF1.3 | `insertOne` sin `comentario` | `required` | 121 |
| RF1.4 | `insertOne` con `fechaCreacion: "2026-11-20"` (texto) | `bsonType: "date"` | 121 |
| RF1.5 | `insertOne` con `estado: "borrada"` | `enum` | 121 |
| RF1.6 | `insertOne` con `pasajero` sin `id` | `required` del subdocumento | 121 |
| RF1.7 | `insertOne` con un campo extra `telefono` | `additionalProperties: false` | 121 |
| RF1.8 | `insertOne` con `estado: "eliminada_conductor"` y `fechaEliminacion: null` | `oneOf` estado/fecha | 121 |
| RF1.9 | `insertOne` de una segunda reseña del mismo pasajero al mismo viaje (toma una reseña que ya existe) | Índice único `{idRecorrido, pasajero.id}` | 11000 |
| RF2.1 | `updateOne` que pone `calificacion: 0` | `minimum: 1` | 121 |
| RF2.2 | `updateOne` que pone `calificacion: "cinco"` | `bsonType: "int"` | 121 |
| RF2.3 | `updateOne` que pone `comentario: ""` | `minLength: 1` | 121 |
| RF2.4 | `updateOne` con `$unset` del comentario | `required` | 121 |
| RF6.1 | `insertOne` en `calificaciones` con `puntuacion: 6` (extra) | `maximum: 5` | 121 |
| Control | El documento base sin cambios | Se acepta y luego se borra | — |

Resultado: **14 de 14** documentos inválidos fueron rechazados, y la reseña que se intentó editar en RF2 quedó igual.

Salida de referencia (el viaje y el pasajero de RF1.9 y la reseña de RF2 dependen de los datos cargados):

```text
========== RF1: insertOne en resenas que no cumple el esquema ==========

--- RF1.1 calificacion fuera de rango (7 estrellas)
    RECHAZADO  codigo 121: Document failed validation
    motivo: calificacion: maximum -> comparison failed

--- RF1.2 calificacion con decimales (4.5, debe ser entero)
    RECHAZADO  codigo 121: Document failed validation
    motivo: calificacion: bsonType -> type did not match

--- RF1.3 sin comentario (es obligatorio)
    RECHAZADO  codigo 121: Document failed validation
    motivo: faltan: comentario

--- RF1.4 fecha como texto en vez de tipo date
    RECHAZADO  codigo 121: Document failed validation
    motivo: fechaCreacion: bsonType -> type did not match

--- RF1.5 estado que no existe ("borrada")
    RECHAZADO  codigo 121: Document failed validation
    motivo: estado: enum -> value was not found in enum | oneOf -> no cumple la regla estado/fechaEliminacion (publicada sin fecha, eliminada con fecha)

--- RF1.6 pasajero sin id (no se puede ligar con Oracle)
    RECHAZADO  codigo 121: Document failed validation
    motivo: faltan: id

--- RF1.7 campo que no esta en el modelo (telefono)
    RECHAZADO  codigo 121: Document failed validation
    motivo: sobran: telefono

--- RF1.8 eliminada pero sin fecha de eliminacion (regla de consistencia)
    RECHAZADO  codigo 121: Document failed validation
    motivo: oneOf -> no cumple la regla estado/fechaEliminacion (publicada sin fecha, eliminada con fecha)

--- RF1.9 segunda resena del mismo pasajero al mismo viaje (viaje 2, pasajero 149)
    RECHAZADO  codigo 11000: llave duplicada

========== RF2: updateOne en resenas que deja el documento invalido ==========
Resena usada: 6b0c7464757e43cafa544da9 (calificacion 5, "Excelente conductor")

--- RF2.1 editar la calificacion a 0
    RECHAZADO  codigo 121: Document failed validation
    motivo: calificacion: minimum -> comparison failed

--- RF2.2 editar la calificacion a texto ("cinco")
    RECHAZADO  codigo 121: Document failed validation
    motivo: calificacion: bsonType -> type did not match

--- RF2.3 editar el comentario a texto vacio
    RECHAZADO  codigo 121: Document failed validation
    motivo: comentario: minLength -> specified string length was not satisfied

--- RF2.4 quitar el comentario con $unset
    RECHAZADO  codigo 121: Document failed validation
    motivo: faltan: comentario

La resena quedo igual: calificacion 5, "Excelente conductor"

========== RF6 (extra): insertOne en calificaciones que no cumple ==========

--- RF6.1 puntuacion 6
    RECHAZADO  codigo 121: Document failed validation
    motivo: puntuacion: maximum -> comparison failed

========== Control: el mismo documento base SI se acepta ==========
Insertado 6b0c756cc7702fa759544cb1 -> se borra para no ensuciar los datos de prueba

RESULTADO: 14 de 14 documentos invalidos fueron rechazados
```

## 6.2 Población de las colecciones (RFC1–RFC3, RFA1–RFA2)

Los datos salen de Oracle para que las dos bases sean consistentes por sus identificadores:

1. `exportar_desde_oracle.sql` devuelve una fila por cada pasajero **aceptado** en un viaje **completado**, con su conductor (`VIAJE → VEHICULO.id_conductor`), los nombres, la zona (`LOCALIDAD.zona`) y la universidad convertida a número. Son exactamente los pares para los que RF1 y RF6 dejan escribir.
2. `poblar.js` limpia las colecciones, ejecuta `01_crear_colecciones.js` y `02_esquemas_validacion.js`, y llama a `datos_desde_oracle.js`, que lee el CSV y genera los documentos. Como los validadores se ponen antes de insertar, que el `insertMany` termine bien prueba que todos los documentos cumplen el esquema.

Si no está `participaciones.csv`, `poblar.js` carga `datos_prueba.js`, que sirve para probar las consultas pero no cuadra con Oracle.

Cómo arma los datos `datos_desde_oracle.js`, y qué consulta queda cubierta:

| Regla del generador | Para qué consulta |
|---|---|
| ~85 % de los pasajeros reseña el viaje y el conductor califica a ~80 % de los pasajeros | RF4, RF5, RF6, RFA2 |
| Cada conductor tiene un nivel fijo (3.0 a 4.8), así sus promedios son distintos | RFC1 (top 10), RFC3 (debajo del promedio zonal) |
| Zona y universidad reales de Oracle: 4 zonas y 6 universidades | RFC1 (filtro por zona), RFC3 |
| Fechas después de la llegada del viaje, repartidas en los ~7 meses de viajes de la población de Oracle, nunca en el futuro | RFC2, RFA1 (evolución mensual) |
| ~5 % `eliminada_pasajero`, ~7 % `eliminada_conductor` (más en reseñas de 1 y 2 estrellas), con `fechaEliminacion` | RF3, RF8, RFA1 (eliminadas) |
| ~35 % de las publicadas con respuesta (más en las malas), destacadas entre las de 5 estrellas, ~8 % editadas, votos de utilidad | RF2, RF4 (orden por utilidad), RF7, RF9, RFA1 |
| Comentario opcional en ~60 % de las calificaciones | RF6 |
| Semilla fija | Si se vuelve a correr salen los mismos documentos |

Con los datos de la entrega 2 (25 conductores, 180 pasajeros, 300 viajes) salen del orden de 500 participaciones, 440 reseñas y 430 calificaciones.

**Captura de la ejecución de `poblar.js`** (fuente de datos, documentos que no cumplen = 0, resumen por estado, mes, universidad y zona):

> *Aquí va la captura 1.*

## Balance del plan de pruebas

**Qué se logró:**
- Los validadores rechazan los 14 casos inválidos. Cubren tipo, rango, campos obligatorios, campos extra, enum, consistencia entre `estado` y `fechaEliminacion`, y el índice único de la regla de RF1.
- Los datos de prueba salen de Oracle: todas las reseñas y calificaciones son de viajes completados y de pasajeros aceptados, con los mismos ids y nombres. Así las páginas de APEX muestran datos coherentes.
- Todos los documentos cumplen el esquema, y todos los endpoints de la API (RF1 a RF9, RFC1 a RFC3, RFA1 y RFA2) funcionan con los validadores puestos.

**Qué no se pudo hacer, y por qué:**
- La regla "existe un viaje **completado** en el que ambos participaron" (RF1 y RF6) no se puede validar con `$jsonSchema`, porque los viajes están en Oracle. En la población la garantiza la consulta de exportación, y en la aplicación la valida APEX con PL/SQL antes de llamar a la API.
- Que el `id` y el `nombre` copiados sigan iguales a Oracle tampoco se puede validar desde Mongo. Si un usuario cambia de nombre hay que actualizar las copias (`updateMany`, punto 1b.c).
