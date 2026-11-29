// =====================================================================
// Punto 1d - Esquemas de validacion (Wheels Alpes - Entrega 3)
// Ejecutar en mongosh conectado a la base del grupo, DESPUES de 01_crear_colecciones.js:
//     load('mongo/esquemas/02_esquemas_validacion.js')
// Los mismos esquemas estan en esquema_resenas.json y esquema_calificaciones.json
// (se pueden pegar tal cual en Compass -> pestana Validation).
// =====================================================================

use('ISIS2304B20202620');

const validadorResenas = {
  "$jsonSchema": {
    "bsonType": "object",
    "title": "resenas: resena de un pasajero a un conductor (RF1-RF5, RF7-RF9)",
    "required": [
      "idRecorrido",
      "pasajero",
      "conductor",
      "calificacion",
      "comentario",
      "fechaCreacion",
      "fechaEdicion",
      "estado",
      "destacada",
      "votosUtiles",
      "respuesta",
      "fechaEliminacion"
    ],
    "additionalProperties": false,
    "properties": {
      "_id": {
        "bsonType": "objectId"
      },
      "idRecorrido": {
        "bsonType": [
          "int",
          "long"
        ],
        "minimum": 1,
        "description": "VIAJE.id_viaje en Oracle, viaje completado (referencia)"
      },
      "pasajero": {
        "bsonType": "object",
        "description": "Pasajero que escribe la resena (referencia extendida a Oracle)",
        "required": [
          "id",
          "nombre"
        ],
        "additionalProperties": false,
        "properties": {
          "id": {
            "bsonType": [
              "int",
              "long"
            ],
            "minimum": 1,
            "description": "PASAJERO.id_pasajero en Oracle"
          },
          "nombre": {
            "bsonType": "string",
            "minLength": 1,
            "maxLength": 100,
            "description": "Copia de nombre + apellidos de Oracle (referencia extendida)"
          }
        }
      },
      "conductor": {
        "bsonType": "object",
        "description": "Conductor resenado (referencia extendida a Oracle)",
        "required": [
          "id",
          "nombre",
          "zona",
          "idUniversidad"
        ],
        "additionalProperties": false,
        "properties": {
          "id": {
            "bsonType": [
              "int",
              "long"
            ],
            "minimum": 1,
            "description": "CONDUCTOR.id_conductor en Oracle"
          },
          "nombre": {
            "bsonType": "string",
            "minLength": 1,
            "maxLength": 100,
            "description": "Copia de nombre + apellidos de Oracle (referencia extendida)"
          },
          "zona": {
            "bsonType": [
              "string",
              "null"
            ],
            "minLength": 1,
            "maxLength": 50,
            "description": "LOCALIDAD.zona desde donde salen sus viajes (RFC1, RFC3)"
          },
          "idUniversidad": {
            "bsonType": [
              "int",
              "long",
              "null"
            ],
            "minimum": 1,
            "maximum": 6,
            "description": "1 Andes, 2 Javeriana, 3 Nacional, 4 Rosario, 5 Externado, 6 La Sabana (RFC3)"
          }
        }
      },
      "calificacion": {
        "bsonType": "int",
        "minimum": 1,
        "maximum": 5,
        "description": "Estrellas de 1 a 5 (RF1, RF2)"
      },
      "comentario": {
        "bsonType": "string",
        "minLength": 1,
        "maxLength": 1000,
        "description": "Texto libre obligatorio (RF1, RF2)"
      },
      "fechaCreacion": {
        "bsonType": "date"
      },
      "fechaEdicion": {
        "bsonType": [
          "date",
          "null"
        ],
        "description": "Ultima edicion (RF2)"
      },
      "estado": {
        "enum": [
          "publicada",
          "eliminada_pasajero",
          "eliminada_conductor"
        ],
        "description": "RF3 y RF8 hacen borrado logico"
      },
      "destacada": {
        "bsonType": "bool",
        "description": "Estado destacada de RF9"
      },
      "votosUtiles": {
        "bsonType": [
          "int",
          "long"
        ],
        "minimum": 0,
        "description": "Para ordenar por utilidad (RF4)"
      },
      "respuesta": {
        "bsonType": [
          "object",
          "null"
        ],
        "description": "Respuesta publica del conductor, embebida (RF7)",
        "required": [
          "texto",
          "fecha"
        ],
        "additionalProperties": false,
        "properties": {
          "texto": {
            "bsonType": "string",
            "minLength": 1,
            "maxLength": 1000
          },
          "fecha": {
            "bsonType": "date"
          }
        }
      },
      "fechaEliminacion": {
        "bsonType": [
          "date",
          "null"
        ],
        "description": "Marca de tiempo de la eliminacion (RF3, RF8)"
      }
    },
    "oneOf": [
      {
        "properties": {
          "estado": {
            "enum": [
              "publicada"
            ]
          },
          "fechaEliminacion": {
            "bsonType": "null"
          }
        }
      },
      {
        "properties": {
          "estado": {
            "enum": [
              "eliminada_pasajero",
              "eliminada_conductor"
            ]
          },
          "fechaEliminacion": {
            "bsonType": "date"
          }
        }
      }
    ]
  }
};

const validadorCalificaciones = {
  "$jsonSchema": {
    "bsonType": "object",
    "title": "calificaciones: calificacion de un conductor a un pasajero (RF6)",
    "required": [
      "idRecorrido",
      "conductor",
      "pasajero",
      "puntuacion",
      "fecha"
    ],
    "additionalProperties": false,
    "properties": {
      "_id": {
        "bsonType": "objectId"
      },
      "idRecorrido": {
        "bsonType": [
          "int",
          "long"
        ],
        "minimum": 1,
        "description": "VIAJE.id_viaje en Oracle, viaje completado (referencia)"
      },
      "conductor": {
        "bsonType": "object",
        "description": "Conductor que califica (referencia extendida a Oracle)",
        "required": [
          "id",
          "nombre"
        ],
        "additionalProperties": false,
        "properties": {
          "id": {
            "bsonType": [
              "int",
              "long"
            ],
            "minimum": 1,
            "description": "CONDUCTOR.id_conductor en Oracle"
          },
          "nombre": {
            "bsonType": "string",
            "minLength": 1,
            "maxLength": 100,
            "description": "Copia de nombre + apellidos de Oracle (referencia extendida)"
          }
        }
      },
      "pasajero": {
        "bsonType": "object",
        "description": "Pasajero calificado (referencia extendida a Oracle)",
        "required": [
          "id",
          "nombre"
        ],
        "additionalProperties": false,
        "properties": {
          "id": {
            "bsonType": [
              "int",
              "long"
            ],
            "minimum": 1,
            "description": "PASAJERO.id_pasajero en Oracle"
          },
          "nombre": {
            "bsonType": "string",
            "minLength": 1,
            "maxLength": 100,
            "description": "Copia de nombre + apellidos de Oracle (referencia extendida)"
          }
        }
      },
      "puntuacion": {
        "bsonType": "int",
        "minimum": 1,
        "maximum": 5,
        "description": "Estrellas de 1 a 5 (RF6)"
      },
      "comentario": {
        "bsonType": [
          "string",
          "null"
        ],
        "minLength": 1,
        "maxLength": 200,
        "description": "Comentario breve OPCIONAL (RF6)"
      },
      "fecha": {
        "bsonType": "date"
      }
    }
  }
};

// collMod aplica el validador aunque la coleccion ya exista y ya tenga datos.
// strict + error: cualquier insert o update que no cumpla se rechaza (codigo 121).
for (const [coleccion, validador] of [['resenas', validadorResenas],
                                       ['calificaciones', validadorCalificaciones]]) {
  const r = db.runCommand({
    collMod: coleccion,
    validator: validador,
    validationLevel: 'strict',
    validationAction: 'error'
  });
  print(coleccion + ' -> validador aplicado: ' + (r.ok === 1 ? 'ok' : JSON.stringify(r)));
}

// Verificacion: documentos que ya estaban y NO cumplen el esquema (debe dar 0)
print('resenas que no cumplen: ' +
      db.resenas.countDocuments({ $nor: [validadorResenas] }));
print('calificaciones que no cumplen: ' +
      db.calificaciones.countDocuments({ $nor: [validadorCalificaciones] }));
