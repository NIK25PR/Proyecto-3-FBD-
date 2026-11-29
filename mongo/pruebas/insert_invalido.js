// =====================================================================
// Punto 6.1 - Escenario de prueba: documentos que NO cumplen el esquema
// Para RF1 (crear resena) y RF2 (editar resena), mas un caso de RF6.
// Ejecutar en mongosh, parado en la raiz del repo, con la base ya poblada:
//     load('mongo/pruebas/insert_invalido.js')
// Cada caso debe ser RECHAZADO. Codigo 121 = falla el $jsonSchema,
// codigo 11000 = viola el indice unico (regla de negocio de RF1).
// =====================================================================

use('ISIS2304B20202620');

// Resena valida de base; cada caso le cambia UNA cosa para que no cumpla
function resenaValida() {
  return {
    idRecorrido: 9001,
    pasajero: { id: 101, nombre: 'Pasajero de prueba' },
    conductor: { id: 1, nombre: 'Conductor de prueba', zona: 'Norte', idUniversidad: 1 },
    calificacion: 5,
    comentario: 'Muy buen viaje',
    fechaCreacion: new Date(),
    fechaEdicion: null,
    estado: 'publicada',
    destacada: false,
    votosUtiles: 0,
    respuesta: null,
    fechaEliminacion: null
  };
}

// Saca de errInfo solo el campo y la regla que fallaron, para que el reporte sea corto
function motivos(e) {
  const salida = [];
  (function recorrer(n, campo) {
    if (Array.isArray(n)) { n.forEach(x => recorrer(x, campo)); return; }
    if (!n || typeof n !== 'object') return;
    const c = n.propertyName || campo;
    if (n.operatorName === 'oneOf') { salida.push('oneOf -> no cumple la regla estado/fechaEliminacion (publicada sin fecha, eliminada con fecha)'); return; }
    if (n.operatorName && n.reason) salida.push((c ? c + ': ' : '') + n.operatorName + ' -> ' + n.reason);
    if (n.operatorName === 'required' && n.missingProperties) salida.push('faltan: ' + n.missingProperties.join(', '));
    if (n.operatorName === 'additionalProperties' && n.additionalProperties) salida.push('sobran: ' + n.additionalProperties.join(', '));
    for (const k of ['details', 'schemaRulesNotSatisfied', 'propertiesNotSatisfied']) {
      if (n[k]) recorrer(n[k], c);
    }
  })(e.errInfo, null);
  return [...new Set(salida)].join(' | ');
}

let rechazados = 0, total = 0;
function probar(nombre, operacion) {
  total++;
  print('\n--- ' + nombre);
  try {
    operacion();
    print('    !! SE ACEPTO (no deberia)');
  } catch (e) {
    rechazados++;
    print('    RECHAZADO  codigo ' + e.code + ': ' + (e.code === 11000 ? 'llave duplicada' : 'Document failed validation'));
    const m = motivos(e);
    if (m) print('    motivo: ' + m);
  }
}

// ============================================================ RF1 - crear resena
print('\n========== RF1: insertOne en resenas que no cumple el esquema ==========');

probar('RF1.1 calificacion fuera de rango (7 estrellas)', () => {
  const d = resenaValida(); d.calificacion = 7;
  db.resenas.insertOne(d);
});

probar('RF1.2 calificacion con decimales (4.5, debe ser entero)', () => {
  const d = resenaValida(); d.calificacion = 4.5;
  db.resenas.insertOne(d);
});

probar('RF1.3 sin comentario (es obligatorio)', () => {
  const d = resenaValida(); delete d.comentario;
  db.resenas.insertOne(d);
});

probar('RF1.4 fecha como texto en vez de tipo date', () => {
  const d = resenaValida(); d.fechaCreacion = '2026-11-20';
  db.resenas.insertOne(d);
});

probar('RF1.5 estado que no existe ("borrada")', () => {
  const d = resenaValida(); d.estado = 'borrada';
  db.resenas.insertOne(d);
});

probar('RF1.6 pasajero sin id (no se puede ligar con Oracle)', () => {
  const d = resenaValida(); d.pasajero = { nombre: 'Pasajero de prueba' };
  db.resenas.insertOne(d);
});

probar('RF1.7 campo que no esta en el modelo (telefono)', () => {
  const d = resenaValida(); d.telefono = '3001234567';
  db.resenas.insertOne(d);
});

probar('RF1.8 eliminada pero sin fecha de eliminacion (regla de consistencia)', () => {
  const d = resenaValida(); d.estado = 'eliminada_conductor';
  db.resenas.insertOne(d);
});

const existente = db.resenas.findOne({}, { idRecorrido: 1, pasajero: 1, conductor: 1 });
probar('RF1.9 segunda resena del mismo pasajero al mismo viaje (viaje ' + existente.idRecorrido +
       ', pasajero ' + existente.pasajero.id + ')', () => {
  const d = resenaValida();
  d.idRecorrido = existente.idRecorrido; d.pasajero = existente.pasajero; d.conductor = existente.conductor;
  db.resenas.insertOne(d);
});

// ============================================================ RF2 - editar resena
print('\n========== RF2: updateOne en resenas que deja el documento invalido ==========');
const r = db.resenas.findOne({ estado: 'publicada' }, { _id: 1, calificacion: 1, comentario: 1 });
print('Resena usada: ' + r._id + ' (calificacion ' + r.calificacion + ', "' + r.comentario + '")');

probar('RF2.1 editar la calificacion a 0', () => {
  db.resenas.updateOne({ _id: r._id }, { $set: { calificacion: 0, fechaEdicion: new Date() } });
});

probar('RF2.2 editar la calificacion a texto ("cinco")', () => {
  db.resenas.updateOne({ _id: r._id }, { $set: { calificacion: 'cinco', fechaEdicion: new Date() } });
});

probar('RF2.3 editar el comentario a texto vacio', () => {
  db.resenas.updateOne({ _id: r._id }, { $set: { comentario: '', fechaEdicion: new Date() } });
});

probar('RF2.4 quitar el comentario con $unset', () => {
  db.resenas.updateOne({ _id: r._id }, { $unset: { comentario: '' } });
});

const despues = db.resenas.findOne({ _id: r._id }, { calificacion: 1, comentario: 1 });
print('\nLa resena quedo igual: calificacion ' + despues.calificacion + ', "' + despues.comentario + '"');

// ============================================================ RF6 (extra)
print('\n========== RF6 (extra): insertOne en calificaciones que no cumple ==========');
probar('RF6.1 puntuacion 6', () => {
  db.calificaciones.insertOne({
    idRecorrido: 9001, conductor: { id: 1, nombre: 'Conductor de prueba' },
    pasajero: { id: 101, nombre: 'Pasajero de prueba' }, puntuacion: 6, fecha: new Date()
  });
});

// ============================================================ control
print('\n========== Control: el mismo documento base SI se acepta ==========');
const ok = db.resenas.insertOne(resenaValida());
print('Insertado ' + ok.insertedId + ' -> se borra para no ensuciar los datos de prueba');
db.resenas.deleteOne({ _id: ok.insertedId });

print('\nRESULTADO: ' + rechazados + ' de ' + total + ' documentos invalidos fueron rechazados');
