// =====================================================================
// Punto 6.2 - Script de poblacion (Wheels Alpes - Entrega 3)
// Deja la base lista de cero: colecciones + indices + validadores + datos de prueba.
// Ejecutar en mongosh conectado a la base del grupo, parado en la RAIZ del repo:
//     load('mongo/poblacion/poblar.js')
// o desde cualquier lado con la ruta completa: load('C:/.../Proyecto-3-FBD-/mongo/poblacion/poblar.js')
//
// De donde salen los datos:
//   Por defecto carga mongo/poblacion/datos_prueba.js, los datos de prueba del grupo:
//   12 conductores, 30 pasajeros y 240 recorridos, con 427 resenas y 357 calificaciones
//   entre enero de 2025 y noviembre de 2026. Con ellos se probaron las consultas RFC y RFA.
//   Opcional: para cargar datos sacados de Oracle con exportar_desde_oracle.sql, poner antes
//       var usarOracle = true;
//   y tener participaciones.csv en esta carpeta.
// Como los validadores ya estan puestos, si un documento de prueba estuviera mal
// el insertMany fallaria: que termine bien es otra prueba de que los datos cumplen.
// =====================================================================

// 0. Limpia lo que haya (pruebas viejas) para que los indices unicos se puedan crear
use('ISIS2304B20202620');
for (const c of ['resenas', 'calificaciones']) {
  if (db.getCollectionNames().includes(c)) db[c].deleteMany({});
}

// 1. Colecciones e indices, 2. validadores, 3. datos
// Las rutas salen de la carpeta de este archivo, asi funciona desde cualquier carpeta
// (tambien desde la shell de Compass con la ruta completa del archivo).
const carpetaPoblacion = __dirname;
load(carpetaPoblacion + '/../esquemas/01_crear_colecciones.js');
load(carpetaPoblacion + '/../esquemas/02_esquemas_validacion.js');
const fsPoblar = require('fs');
if (typeof usarOracle !== 'undefined' && usarOracle &&
    fsPoblar.existsSync(carpetaPoblacion + '/participaciones.csv')) {
  print('Fuente de datos: participaciones.csv (Oracle)');
  load(carpetaPoblacion + '/datos_desde_oracle.js');
} else {
  print('Fuente de datos: datos_prueba.js');
  load(carpetaPoblacion + '/datos_prueba.js');
}

use('ISIS2304B20202620');

// --------------------------------------------------------------- resumen de lo cargado
print('\n===== RESUMEN DE LA POBLACION =====');
print('resenas: ' + db.resenas.countDocuments({}) +
      ' | calificaciones: ' + db.calificaciones.countDocuments({}));

print('\nResenas por estado (RF3, RF8, RF9):');
db.resenas.aggregate([
  { $group: { _id: '$estado', total: { $sum: 1 } } },
  { $sort: { _id: 1 } }
]).forEach(d => print('  ' + d._id + ': ' + d.total));

print('\nResenas con respuesta del conductor (RF7): ' +
      db.resenas.countDocuments({ respuesta: { $ne: null } }) +
      ' | destacadas: ' + db.resenas.countDocuments({ destacada: true }));

print('\nCalificaciones con comentario opcional (RF6): ' +
      db.calificaciones.countDocuments({ comentario: { $type: 'string' } }) +
      ' de ' + db.calificaciones.countDocuments({}));

print('\nResenas por mes (RFC2, RFA1 necesitan varios meses):');
db.resenas.aggregate([
  { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$fechaCreacion', timezone: '-05:00' } },
              total: { $sum: 1 } } },
  { $sort: { _id: 1 } }
]).forEach(d => print('  ' + d._id + ': ' + d.total));

print('\nResenas editadas (RF2): ' + db.resenas.countDocuments({ fechaEdicion: { $ne: null } }));

print('\nConductores por universidad y zona (RFC1, RFC3):');
db.resenas.aggregate([
  { $group: { _id: { u: '$conductor.idUniversidad', z: '$conductor.zona' },
              conductores: { $addToSet: '$conductor.id' } } },
  { $sort: { '_id.u': 1, '_id.z': 1 } }
]).forEach(d => print('  universidad ' + d._id.u + ' / ' + d._id.z +
                      ': conductor(es) ' + d.conductores.join(', ')));

print('\nDistintos -> conductores: ' + db.resenas.distinct('conductor.id').length +
      ' | pasajeros: ' + db.resenas.distinct('pasajero.id').length +
      ' | recorridos: ' + db.resenas.distinct('idRecorrido').length);
