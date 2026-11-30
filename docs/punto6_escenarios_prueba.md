# Punto 6 – Escenarios de prueba

Scripts en `mongo/poblacion/` y `mongo/pruebas/`. Se ejecutan en **mongosh**, conectado a la base del grupo y parado en la raíz del repo:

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
| RF1.9 | `insertOne` de una segunda reseña del mismo pasajero al mismo recorrido (toma una reseña que ya existe) | Índice único `{idRecorrido, pasajero.id}` | 11000 |
| RF2.1 | `updateOne` que pone `calificacion: 0` | `minimum: 1` | 121 |
| RF2.2 | `updateOne` que pone `calificacion: "cinco"` | `bsonType: "int"` | 121 |
| RF2.3 | `updateOne` que pone `comentario: ""` | `minLength: 1` | 121 |
| RF2.4 | `updateOne` con `$unset` del comentario | `required` | 121 |
| RF6.1 | `insertOne` en `calificaciones` con `puntuacion: 6` (extra) | `maximum: 5` | 121 |
| Control | El documento base sin cambios | Se acepta y luego se borra | — |

Resultado: **14 de 14** documentos inválidos fueron rechazados, y la reseña que se intentó editar en RF2 quedó igual.

![Ejecución de insert_invalido.js](Fotos/Pruebas/Insert_Invalido.png)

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

`poblar.js` limpia las colecciones, ejecuta `01_crear_colecciones.js` y `02_esquemas_validacion.js` y carga `datos_prueba.js`. Como los validadores se ponen antes de insertar, que el `insertMany` termine bien prueba que los 784 documentos cumplen el esquema.

Los ids de los datos de prueba son ids que existen en Oracle: conductores 1 a 12, pasajeros 101 a 130 y recorridos 1 a 240. `idUniversidad` usa la equivalencia del grupo (1 Andes, 2 Javeriana, 3 Nacional).

Qué trae cada parte de los datos para probar las consultas:

| Consulta | Qué necesita | Qué hay en los datos |
|---|---|---|
| RFC1 | Varios conductores, varias zonas y un período | 12 conductores en 4 zonas: Norte, Centro, Sur y Occidente. Reseñas de enero de 2025 a noviembre de 2026 |
| RFC2 | Reseñas de un conductor en muchos meses de un año | Reseñas en los 12 meses de 2025 y en los 11 meses de 2026: 213 y 214 |
| RFC3 | Varios conductores por universidad, con y sin respuesta | 3 universidades con 4 conductores cada una, uno por zona; 149 reseñas con respuesta |
| RFA1 | Reseñas publicadas, eliminadas y respondidas | 374 publicadas, 21 eliminadas por el pasajero, 32 eliminadas por el conductor y 40 destacadas |
| RFA2 | Pasajeros que escriben reseñas y reciben calificaciones | 30 pasajeros; 357 calificaciones, 216 de ellas con comentario |

Resultado de la ejecución: 427 reseñas y 357 calificaciones, 0 documentos que incumplen el esquema.

![Ejecución de poblar.js, parte 1](Fotos/Pruebas/Poblar1.png)

![Ejecución de poblar.js, parte 2](Fotos/Pruebas/Poblar2.png)

**Opción para datos reales de Oracle:** `mongo/poblacion/exportar_desde_oracle.sql` saca de Oracle cada pasajero aceptado en un viaje completado, con su conductor por `VIAJE → VEHICULO.id_conductor`, la zona de `LOCALIDAD` y la universidad convertida a número. Guardando el resultado como `participaciones.csv` y corriendo `var usarOracle = true; load('mongo/poblacion/poblar.js')`, `datos_desde_oracle.js` genera reseñas y calificaciones solo para esos pares reales. Se probó contra la base del grupo y produjo 440 reseñas y 429 calificaciones que cumplen el esquema, pero el grupo se quedó con `datos_prueba.js` porque las consultas del punto 4 ya estaban documentadas con esos datos.

## Balance del plan de pruebas

**Qué se logró:**
- Los validadores rechazan los 14 casos inválidos. Cubren tipo, rango, campos obligatorios, campos extra, enum, consistencia entre `estado` y `fechaEliminacion`, y el índice único de la regla de RF1.
- Los datos de prueba cubren todas las consultas: varios meses, zonas, universidades y estados, con ids que existen en Oracle.
- Todos los documentos cumplen el esquema, y todos los endpoints de la API (RF1 a RF9, RFC1 a RFC3, RFA1 y RFA2) funcionan con los validadores puestos.

**Qué no se pudo hacer, y por qué:**
- La regla "existe un viaje **completado** en el que ambos participaron" (RF1 y RF6) no se puede validar con `$jsonSchema`, porque los viajes están en Oracle. En la aplicación la valida APEX con PL/SQL antes de llamar a la API, y la consulta `exportar_desde_oracle.sql` muestra cómo sacar de Oracle solo los pares válidos.
- Que el `id` y el `nombre` copiados sigan iguales a Oracle tampoco se puede validar desde Mongo. Si un usuario cambia de nombre hay que actualizar las copias (`updateMany`, punto 1b.c).
