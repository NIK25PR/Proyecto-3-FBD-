// RFC2 - Evolucion mensual de la calificacion promedio de un conductor en un anio.
// Parametros de ejemplo: conductor 1, anio 2025.
// Ejecutar en mongosh o en Compass (pestana Aggregations).
use('ISIS2304B20202620');

db.resenas.aggregate([
  {
    $match: {
      "conductor.id": 1,
      estado: "publicada",
      fechaCreacion: {
        $gte: ISODate("2025-01-01T00:00:00Z"),
        $lt: ISODate("2026-01-01T00:00:00Z")
      }
    }
  },
  {
    $group: {
      _id: { $month: "$fechaCreacion" },
      calificacionPromedio: { $avg: "$calificacion" },
      totalResenas: { $sum: 1 }
    }
  },
  { $sort: { _id: 1 } },
  {
    $project: {
      _id: 0,
      mes: "$_id",
      calificacionPromedio: { $round: ["$calificacionPromedio", 2] },
      totalResenas: 1
    }
  }
]);
