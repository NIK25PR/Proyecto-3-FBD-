// =====================================================================
// Punto 6.2 - Paso 2 de la poblacion: resenas y calificaciones a partir de Oracle
// Lee mongo/poblacion/participaciones.csv (lo que devuelve exportar_desde_oracle.sql)
// y crea los documentos SOLO para pares reales (viaje completado, pasajero aceptado,
// conductor del vehiculo). Lo llama poblar.js; no hace falta correrlo solo.
//
// Reglas para que los datos sirvan a todas las consultas:
//   - ~85 % de los pasajeros resena el viaje (RF1) y el conductor califica ~80 % (RF6).
//   - Cada conductor tiene un "nivel" fijo, asi el top 10 (RFC1) y el comparativo
//     por universidad (RFC3) muestran diferencias reales entre conductores.
//   - Estados: ~5 % eliminada_pasajero (RF3), ~7 % eliminada_conductor (RF8, mas en
//     resenas malas), ~35 % de las publicadas con respuesta (RF7), destacadas (RF9),
//     ~8 % editadas (RF2), votos de utilidad para ordenar (RF4).
//   - Fechas despues de la llegada del viaje y nunca en el futuro (RFC2, RFA1, RFA2).
//   - Semilla fija: si se vuelve a correr salen los mismos documentos.
// =====================================================================

use('ISIS2304B20202620');

const fs = require('fs');
const rutaCsv = (typeof rutaParticipaciones !== 'undefined')
  ? rutaParticipaciones
  : __dirname + '/participaciones.csv';

// --------------------------------------------------------------- leer el CSV de APEX
function leerCsv(texto) {
  texto = texto.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const sep = texto.split('\n')[0].split(';').length > texto.split('\n')[0].split(',').length ? ';' : ',';
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (comillas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') comillas = false;
      else campo += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) { fila.push(campo); campo = ''; }
    else if (ch === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = ''; }
    else campo += ch;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  const enc = filas.shift().map(h => h.trim().toLowerCase());
  return filas.filter(f => f.length === enc.length && f.some(x => x.trim() !== ''))
              .map(f => Object.fromEntries(enc.map((h, k) => [h, f[k].trim()])));
}

// APEX a veces descarga el CSV en Windows-1252/Latin-1 y no en UTF-8. Si se lee como UTF-8,
// las tildes y la ñ se dañan. Se prueba UTF-8 y, si sale algun caracter invalido, se lee como Latin-1.
const bytes = fs.readFileSync(rutaCsv);
let texto = bytes.toString('utf8');
if (texto.includes('\uFFFD')) {
  texto = bytes.toString('latin1');
  print('participaciones.csv venia en Latin-1: se leyo asi para no dañar tildes ni ñ');
}
const filas = leerCsv(texto);
const faltan = ['id_viaje', 'fecha_llegada', 'id_conductor', 'nombre_conductor', 'zona_conductor',
                'id_universidad', 'id_pasajero', 'nombre_pasajero'].filter(c => !(c in (filas[0] || {})));
if (!filas.length || faltan.length) {
  throw new Error('participaciones.csv no tiene el formato esperado. Faltan columnas: ' + faltan.join(', '));
}

// --------------------------------------------------------------- aleatorio con semilla
let semilla = 2026;
function azar() {                       // mulberry32
  semilla |= 0; semilla = (semilla + 0x6D2B79F5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const entre = (a, b) => a + Math.floor(azar() * (b - a + 1));
const elegir = arr => arr[Math.floor(azar() * arr.length)];
const HORA = 3600 * 1000, DIA = 24 * HORA;
const ahora = new Date();
const antesDeAhora = d => new Date(Math.min(d.getTime(), ahora.getTime() - HORA));

const comentarios = {
  1: ['Llegó muy tarde y no avisó', 'Manejo imprudente, no lo recomiendo', 'Canceló la parada sin avisar'],
  2: ['Impuntual', 'El carro estaba sucio', 'Música muy alta todo el camino', 'No respetó la ruta acordada'],
  3: ['Viaje normal', 'Cumplió, pero salió tarde', 'Bien, aunque manejó algo rápido', 'Aceptable'],
  4: ['Buen viaje', 'Puntual y amable', 'Muy cómodo', 'Recomendado', 'Buena conversación'],
  5: ['Excelente conductor', 'Todo perfecto', 'Súper puntual y amable', 'El mejor viaje a la U', '10/10']
};
const respuestas = {
  bajo: ['Lamento la experiencia, ese día hubo un trancón fuerte', 'Gracias por el comentario, lo voy a mejorar',
         'Disculpa, tuve un imprevisto con el carro'],
  alto: ['¡Gracias por viajar conmigo!', '¡Qué bueno que te gustó!', 'Gracias, te espero en el próximo viaje']
};
const comentariosPasajero = ['Muy amable', 'Puntual en la parada', 'Llegó tarde a la parada',
                             'Buena compañía', 'Respetuoso', 'Canceló a última hora'];

// Nivel fijo por conductor (3.0 a 4.8), para que los promedios sean distintos
const nivel = {};
function nivelDe(id) {
  if (!(id in nivel)) nivel[id] = 3.0 + ((id * 37) % 19) / 10;
  return nivel[id];
}
function estrellas(media) {
  const r = media + (azar() + azar() + azar() - 1.5) * 1.6;
  return Math.max(1, Math.min(5, Math.round(r)));
}

// --------------------------------------------------------------- armar los documentos
const resenas = [], calificaciones = [];
const vistos = new Set();
for (const f of filas) {
  const idViaje = parseInt(f.id_viaje, 10);
  const idCond = parseInt(f.id_conductor, 10);
  const idPas = parseInt(f.id_pasajero, 10);
  const llave = idViaje + '-' + idPas;
  if (vistos.has(llave)) continue;      // por si el CSV trae un pasajero repetido en el viaje
  vistos.add(llave);

  const llegada = new Date(f.fecha_llegada);
  if (isNaN(llegada) || llegada > ahora) continue;
  const conductor = {
    id: idCond,
    nombre: f.nombre_conductor,
    zona: f.zona_conductor || null,
    idUniversidad: f.id_universidad ? parseInt(f.id_universidad, 10) : null
  };
  const pasajero = { id: idPas, nombre: f.nombre_pasajero };

  // ---- resena del pasajero al conductor (RF1)
  if (azar() < 0.85) {
    const cal = estrellas(nivelDe(idCond));
    const creada = antesDeAhora(new Date(llegada.getTime() + entre(1, 72) * HORA));
    const doc = {
      idRecorrido: idViaje, pasajero, conductor,
      calificacion: cal,
      comentario: elegir(comentarios[cal]),
      fechaCreacion: creada,
      fechaEdicion: null,
      estado: 'publicada',
      destacada: false,
      votosUtiles: Math.floor(azar() * azar() * 13),
      respuesta: null,
      fechaEliminacion: null
    };
    const r = azar();
    if (r < 0.05) doc.estado = 'eliminada_pasajero';
    else if (r < 0.05 + (cal <= 2 ? 0.25 : 0.04)) doc.estado = 'eliminada_conductor';
    if (doc.estado !== 'publicada') {
      doc.fechaEliminacion = antesDeAhora(new Date(creada.getTime() + entre(1, 240) * HORA));
    } else {
      if (azar() < (cal <= 2 ? 0.6 : 0.3)) {
        doc.respuesta = {
          texto: elegir(cal <= 3 ? respuestas.bajo : respuestas.alto),
          fecha: antesDeAhora(new Date(creada.getTime() + entre(2, 120) * HORA))
        };
      }
      if (cal === 5 && azar() < 0.25) doc.destacada = true;
      if (azar() < 0.08) doc.fechaEdicion = antesDeAhora(new Date(creada.getTime() + entre(2, 72) * HORA));
    }
    resenas.push(doc);
  }

  // ---- calificacion del conductor al pasajero (RF6)
  if (azar() < 0.8) {
    const c = {
      idRecorrido: idViaje,
      conductor: { id: conductor.id, nombre: conductor.nombre },
      pasajero,
      puntuacion: azar() < 0.75 ? entre(4, 5) : entre(1, 3),
      fecha: antesDeAhora(new Date(llegada.getTime() + entre(1, 48) * HORA))
    };
    if (azar() < 0.6) c.comentario = elegir(comentariosPasajero);   // opcional: a veces no viene
    calificaciones.push(c);
  }
}

db.resenas.deleteMany({});
db.calificaciones.deleteMany({});
if (resenas.length) db.resenas.insertMany(resenas);
if (calificaciones.length) db.calificaciones.insertMany(calificaciones);
print('Datos desde Oracle: ' + filas.length + ' participaciones leidas -> ' +
      resenas.length + ' resenas y ' + calificaciones.length + ' calificaciones insertadas');
