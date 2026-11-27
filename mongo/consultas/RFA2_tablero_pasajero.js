// RFA2 - Tablero de reputacion del pasajero.
// Parametros de ejemplo: pasajero 110, rango ene-2025 a dic-2026.
// Ejecutar en mongosh o en Compass (pestana Aggregations).
use('ISIS2304B20202620');

db.resenas.aggregate([
  {
    $match: {
      "pasajero.id": 110,
      fechaCreacion: {
        $gte: ISODate("2025-01-01T00:00:00Z"),
        $lt: ISODate("2026-12-01T00:00:00Z")
      }
    }
  },
  {
    $group: {
      _id: "$pasajero.id",
      totalResenasEscritas: { $sum: 1 },
      promedioOtorgado: { $avg: "$calificacion" },
      resenasConRespuesta: {
        $sum: { $cond: [{ $ne: [{ $ifNull: ["$respuesta", null] }, null] }, 1, 0] }
      }
    }
  },
  {
    $lookup: {
      from: "calificaciones",
      let: { idPasajero: "$_id" },
      pipeline: [
        {
          $match: {
            fecha: {
              $gte: ISODate("2025-01-01T00:00:00Z"),
              $lt: ISODate("2026-12-01T00:00:00Z")
            },
            $expr: { $eq: ["$pasajero.id", "$$idPasajero"] }
          }
        },
        {
          $group: { _id: null, promedio: { $avg: "$puntuacion" }, total: { $sum: 1 } }
        }
      ],
      as: "recibidas"
    }
  },
  { $unwind: { path: "$recibidas", preserveNullAndEmptyArrays: true } },
  {
    $project: {
      _id: 0,
      idPasajero: "$_id",
      totalResenasEscritas: 1,
      promedioOtorgado: { $round: ["$promedioOtorgado", 2] },
      resenasConRespuesta: 1,
      calificacionesRecibidas: { $ifNull: ["$recibidas.total", 0] },
      promedioRecibido: { $round: ["$recibidas.promedio", 2] }
    }
  }
]);
