// RFC1 - Top 10 conductores por calificacion promedio en un periodo.
// Parametros de ejemplo: periodo 2025, zona Norte (quitar 'conductor.zona' del $match para no filtrar).
// Ejecutar en mongosh o en Compass (pestana Aggregations).
use('ISIS2304B20202620');

db.resenas.aggregate([
  {
    $match: {
      estado: "publicada",
      fechaCreacion: {
        $gte: ISODate("2025-01-01T00:00:00Z"),
        $lt: ISODate("2026-01-01T00:00:00Z")
      },
      "conductor.zona": "Norte"
    }
  },
  {
    $group: {
      _id: "$conductor.id",
      nombre: { $first: "$conductor.nombre" },
      zona: { $first: "$conductor.zona" },
      calificacionPromedio: { $avg: "$calificacion" },
      totalResenas: { $sum: 1 },
      recorridosResenas: { $addToSet: "$idRecorrido" }
    }
  },
  {
    $lookup: {
      from: "calificaciones",
      let: { idConductor: "$_id" },
      pipeline: [
        {
          $match: {
            fecha: {
              $gte: ISODate("2025-01-01T00:00:00Z"),
              $lt: ISODate("2026-01-01T00:00:00Z")
            },
            $expr: { $eq: ["$conductor.id", "$$idConductor"] }
          }
        },
        { $group: { _id: null, recorridos: { $addToSet: "$idRecorrido" } } }
      ],
      as: "cal"
    }
  },
  {
    $addFields: {
      recorridosCalificaciones: { $ifNull: [{ $first: "$cal.recorridos" }, []] }
    }
  },
  {
    $addFields: {
      viajesCompletados: {
        $size: { $setUnion: ["$recorridosResenas", "$recorridosCalificaciones"] }
      }
    }
  },
  { $sort: { calificacionPromedio: -1, totalResenas: -1 } },
  { $limit: 10 },
  {
    $project: {
      _id: 0,
      idConductor: "$_id",
      nombre: 1,
      zona: 1,
      calificacionPromedio: { $round: ["$calificacionPromedio", 2] },
      totalResenas: 1,
      viajesCompletados: 1
    }
  }
]);
