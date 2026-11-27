// RFA1 - Tablero de reputacion del conductor (dos consultas: indicadores + evolucion).
// Parametros de ejemplo: conductor 1, rango ene-2025 a dic-2026.
// Ejecutar en mongosh o en Compass (pestana Aggregations).
use('ISIS2304B20202620');

// 1) Indicadores: promedio, total, % respondidas, eliminadas
db.resenas.aggregate([
  {
    $match: {
      "conductor.id": 1,
      fechaCreacion: {
        $gte: ISODate("2025-01-01T00:00:00Z"),
        $lt: ISODate("2026-12-01T00:00:00Z")
      }
    }
  },
  {
    $group: {
      _id: "$conductor.id",
      totalResenas: { $sum: 1 },
      publicadas: { $sum: { $cond: [{ $eq: ["$estado", "publicada"] }, 1, 0] } },
      eliminadas: { $sum: { $cond: [{ $ne: ["$estado", "publicada"] }, 1, 0] } },
      respondidas: {
        $sum: {
          $cond: [
            {
              $and: [
                { $eq: ["$estado", "publicada"] },
                { $ne: [{ $ifNull: ["$respuesta", null] }, null] }
              ]
            },
            1,
            0
          ]
        }
      },
      calificacionPromedio: {
        $avg: { $cond: [{ $eq: ["$estado", "publicada"] }, "$calificacion", null] }
      }
    }
  },
  {
    $project: {
      _id: 0,
      idConductor: "$_id",
      totalResenas: 1,
      eliminadas: 1,
      calificacionPromedio: { $round: ["$calificacionPromedio", 2] },
      porcentajeRespondidas: {
        $cond: [
          { $eq: ["$publicadas", 0] },
          0,
          {
            $round: [
              { $multiply: [{ $divide: ["$respondidas", "$publicadas"] }, 100] },
              1
            ]
          }
        ]
      }
    }
  }
]);

// 2) Evolucion del promedio mes a mes (para la grafica)
db.resenas.aggregate([
  {
    $match: {
      "conductor.id": 1,
      estado: "publicada",
      fechaCreacion: {
        $gte: ISODate("2025-01-01T00:00:00Z"),
        $lt: ISODate("2026-12-01T00:00:00Z")
      }
    }
  },
  {
    $group: {
      _id: {
        anio: { $year: "$fechaCreacion" },
        mes: { $month: "$fechaCreacion" }
      },
      calificacionPromedio: { $avg: "$calificacion" }
    }
  },
  { $sort: { "_id.anio": 1, "_id.mes": 1 } },
  {
    $project: {
      _id: 0,
      anio: "$_id.anio",
      mes: "$_id.mes",
      calificacionPromedio: { $round: ["$calificacionPromedio", 2] }
    }
  }
]);
