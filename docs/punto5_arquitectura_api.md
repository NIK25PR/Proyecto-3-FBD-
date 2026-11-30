# Desarrollo de la aplicación – Arquitectura y API REST

El código de la API está en `api/` (`main.py` tiene las rutas, `pipelines.py` las agregaciones). El diagrama se puede editar en `docs/diagramas/arquitectura_aplicacion.drawio`.

## Arquitectura de la aplicación

![Arquitectura de la aplicación](Fotos/arquitectura/arquitectura_aplicacion.png)

La aplicación tiene tres capas:

| Capa | Tecnología | Qué hace |
|---|---|---|
| Presentación | **Oracle APEX** | Muestra las páginas de los RF y los tableros de RFC y RFA. Antes de crear una reseña (RF1) o una calificación (RF6), revisa en Oracle con PL/SQL que el recorrido esté completado y que los dos usuarios hayan participado en él |
| Servicios | **API REST en FastAPI (Python + PyMongo)**, desplegada en **Render** | Es el puente entre APEX y MongoDB, porque APEX no se conecta directamente a Mongo. Recibe peticiones HTTP con JSON, valida los datos y ejecuta la operación en MongoDB |
| Datos | **Oracle** (modelo relacional de las entregas 1 y 2) y **MongoDB** (módulo de reseñas) | Oracle guarda usuarios, vehículos, viajes y solicitudes. MongoDB guarda `resenas` y `calificaciones`. Las dos bases se relacionan por los mismos ids (`idRecorrido`, `conductor.id` y `pasajero.id`) |

**Flujo de una operación, por ejemplo RF1 (crear reseña):**
1. El pasajero llena el formulario en APEX.
2. APEX revisa en Oracle que el viaje esté completado y que el pasajero haya sido aceptado.
3. APEX envía `POST /resenas` a la API con el JSON de la reseña.
4. La API valida los campos, revisa que no exista otra reseña del mismo pasajero para ese recorrido y hace `insertOne` en `resenas`.
5. MongoDB aplica el esquema de validación (`$jsonSchema`) y el índice único, y la API le responde a APEX con el código HTTP correspondiente.

**Despliegue:** la API vive en `https://proyecto-3-fbd-ofuv.onrender.com`. Render la vuelve a desplegar cada vez que se hace push a GitHub. La cadena de conexión a Mongo se guarda en la variable de entorno `MONGO_URI` de Render y no aparece en el código. En `/docs` está la documentación interactiva que genera FastAPI, y desde ahí se puede probar cada ruta.

## Rutas de la API

| Requerimiento | Método y ruta | Operación en MongoDB |
|---|---|---|
| RF1 – Crear reseña | `POST /resenas` | `countDocuments` (que no exista ya) + `insertOne` |
| RF2 – Editar reseña | `PUT /resenas/{id}` | `updateOne` con `$set` de `calificacion`, `comentario` y `fechaEdicion` |
| RF3 – Eliminar reseña (pasajero) | `DELETE /resenas/{id}` | `updateOne`: `estado = "eliminada_pasajero"` y `fechaEliminacion` |
| RF4 – Reseñas públicas del conductor | `GET /conductores/{id}/resenas?orden=fecha\|utilidad&pagina=&tam=` | `find` + `sort` + `skip` + `limit` |
| RF5 – Historial del pasajero | `GET /pasajeros/{id}/resenas` | `find` + `sort` por fecha |
| RF6 – Calificar pasajero | `POST /calificaciones` | `countDocuments` + `insertOne` en `calificaciones` |
| RF6 – Perfil público del pasajero | `GET /pasajeros/{id}/calificaciones` | `find` + `sort` por fecha, con el total y el promedio |
| RF7 – Responder reseña | `PUT /resenas/{id}/respuesta` | `updateOne` con `$set` del objeto embebido `respuesta` |
| RF8 – Eliminar reseña (conductor) | `PATCH /resenas/{id}/eliminar` | `updateOne`: `estado = "eliminada_conductor"` y `fechaEliminacion` |
| RF9 – Historial del conductor | `GET /conductores/{id}/resenas-recibidas?orden=fecha\|calificacion` | `find` + `sort` |
| RFC1 – Top 10 conductores | `GET /consultas/top-conductores?inicio=&fin=&zona=` | `aggregate` |
| RFC2 – Evolución de un conductor | `GET /consultas/evolucion/{idConductor}?anio=` | `aggregate` |
| RFC3 – Comparativo por universidad | `GET /consultas/universidad/{idUniversidad}` | `aggregate` |
| RFA1 – Tablero del conductor | `GET /tableros/conductor/{id}?inicio=&fin=` | Dos `aggregate`: indicadores y evolución |
| RFA2 – Tablero del pasajero | `GET /tableros/pasajero/{id}?inicio=&fin=` | `aggregate` con `$lookup` a `calificaciones` |

Las fechas se envían en formato ISO (`2025-01-01`) y la API las guarda en Mongo como tipo `date`.

## Decisiones de diseño

- **Borrado lógico:** RF3 y RF8 no borran el documento: cambian `estado` y guardan `fechaEliminacion`. Así RF5 y RF9 pueden mostrar la reseña como eliminada y queda la marca de tiempo que pide RF8. Las reseñas eliminadas no salen en el perfil público (RF4) ni entran en los promedios.
- **Reglas de negocio en dos niveles:** la API revisa con `countDocuments` que el pasajero no haya reseñado ya ese recorrido (RF1) y que el conductor no haya calificado ya a ese pasajero (RF6). Además, MongoDB tiene índices únicos sobre esas combinaciones, que garantizan que no queden duplicados aunque lleguen dos peticiones al mismo tiempo.
- **Validación de entrada:** la API valida tipos y rangos con modelos de Pydantic (calificación de 1 a 5, comentario no vacío) antes de llegar a Mongo. Esto se suma al `$jsonSchema` de cada colección.
- **Reglas sobre el estado:** no se puede editar ni responder una reseña eliminada, y no se puede eliminar dos veces.
- **Referencia extendida:** la API guarda dentro de la reseña el id, el nombre, la zona y la universidad del conductor. Así las consultas RFC y RFA no tienen que ir a Oracle.
- **El `_id` como texto:** la API devuelve el `ObjectId` como texto para que APEX pueda usarlo en las rutas de editar, responder y eliminar.

## Códigos de respuesta

| Código | Cuándo |
|---|---|
| `200` / `201` | Operación exitosa (`201` cuando se crea una reseña o una calificación) |
| `400` | El id de la reseña no tiene formato de `ObjectId` |
| `403` | Se intenta editar o responder una reseña eliminada |
| `404` | La reseña no existe |
| `409` | Reseña o calificación repetida para el mismo recorrido, o reseña que ya estaba eliminada |
| `422` | Datos inválidos (por ejemplo, una calificación de 7 o un campo obligatorio vacío) |
