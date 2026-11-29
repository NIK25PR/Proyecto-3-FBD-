// =====================================================================
// Punto 1c - Creacion de las colecciones e indices (Wheels Alpes - Entrega 3)
// Ejecutar en mongosh conectado a la base del grupo, parado en la raiz del repo:
//     load('mongo/esquemas/01_crear_colecciones.js')
// Es idempotente: si la coleccion ya existe no la borra ni toca sus datos.
// =====================================================================

use('ISIS2304B20202620');

const existentes = db.getCollectionNames();

// --------------------------------------------------------------------- colecciones
// resenas        -> resena del pasajero al conductor, con la respuesta del conductor EMBEBIDA
// calificaciones -> calificacion del conductor al pasajero
// Las tablas del modelo relacional (CONDUCTOR, PASAJERO, VIAJE, VEHICULO, PARADA,
// SOLICITUD, LOCALIDAD) NO se copian a Mongo: se quedan en Oracle y se referencian
// por su id: idRecorrido = VIAJE.id_viaje, pasajero.id = PASAJERO.id_pasajero,
// conductor.id = CONDUCTOR.id_conductor (el del VEHICULO del viaje).
for (const c of ['resenas', 'calificaciones']) {
  if (existentes.includes(c)) {
    print(c + ': ya existia, se deja como esta');
  } else {
    db.createCollection(c);
    print(c + ': creada');
  }
}

// --------------------------------------------------------------------- indices
// Unicos: implementan las reglas "no ha resenado / calificado previamente ese recorrido"
function indiceUnico(coleccion, llaves, nombre) {
  try {
    db[coleccion].createIndex(llaves, { unique: true, name: nombre });
  } catch (e) {
    // Pasa si en la coleccion ya hay documentos repetidos (p. ej. pruebas viejas desde APEX)
    print('!! No se pudo crear ' + nombre + ': hay documentos repetidos en ' + coleccion +
          '. Corra load("mongo/poblacion/poblar.js"), que limpia y vuelve a cargar los datos.');
    throw e;
  }
}
indiceUnico('resenas', { idRecorrido: 1, 'pasajero.id': 1 },
            'uq_resena_recorrido_pasajero');                                    // RF1
indiceUnico('calificaciones', { idRecorrido: 1, 'conductor.id': 1, 'pasajero.id': 1 },
            'uq_calif_recorrido_conductor_pasajero');                           // RF6

// De consulta: uno por cada forma de leer que sale del analisis de carga de trabajo
db.resenas.createIndex(
  { 'conductor.id': 1, estado: 1, fechaCreacion: -1 },
  { name: 'ix_resena_conductor_estado_fecha' }      // RF4 (por fecha), RF9, RFC2, RFA1
);
db.resenas.createIndex(
  { 'conductor.id': 1, estado: 1, votosUtiles: -1 },
  { name: 'ix_resena_conductor_estado_utilidad' }   // RF4 (por utilidad)
);
db.resenas.createIndex(
  { 'pasajero.id': 1, fechaCreacion: -1 },
  { name: 'ix_resena_pasajero_fecha' }              // RF5, RFA2
);
db.resenas.createIndex(
  { estado: 1, fechaCreacion: 1 },
  { name: 'ix_resena_estado_fecha' }                // RFC1 (periodo)
);
db.resenas.createIndex(
  { 'conductor.idUniversidad': 1, estado: 1 },
  { name: 'ix_resena_universidad_estado' }          // RFC3
);
db.resenas.createIndex(
  { 'conductor.zona': 1, estado: 1 },
  { name: 'ix_resena_zona_estado' }                 // RFC1 (filtro zona), RFC3 (promedio zonal)
);
db.calificaciones.createIndex(
  { 'pasajero.id': 1, fecha: -1 },
  { name: 'ix_calif_pasajero_fecha' }               // perfil publico del pasajero (RF6), RFA2
);
db.calificaciones.createIndex(
  { 'conductor.id': 1, fecha: 1 },
  { name: 'ix_calif_conductor_fecha' }              // RFC1 ($lookup de viajes del conductor)
);

for (const c of ['resenas', 'calificaciones']) {
  print(c + ' -> indices: ' + db[c].getIndexes().map(i => i.name).join(', '));
}
