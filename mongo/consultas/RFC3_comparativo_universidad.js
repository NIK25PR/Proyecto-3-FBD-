// RFC3 - Conductores de una universidad comparados con el promedio de su zona.
// Parametro de ejemplo: universidad 1.
// Ejecutar en mongosh o en Compass (pestana Aggregations).
use('ISIS2304B20202620');

db.resenas.aggregate([
  { $match: { "conductor.idUniversidad": 1, estado: "publicada" } },
  {
    $group: {
      _id: "$conductor.id",
      nombre: { $first: "$conductor.nombre" },
      zona: { $first: "$conductor.zona" },
      calificacionPromedio: { $avg: "$calificacion" },
      totalResenas: { $sum: 1 },
      resenasConRespuesta: {
        $sum: { $cond: [{ $ne: [{ $ifNull: ["$respuesta", null] }, null] }, 1, 0] }
      }
    }
  },
  {
    $lookup: {
      from: "resenas",
      let: { zonaConductor: "$zona" },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ["$conductor.zona", "$$zonaConductor"] },
                { $eq: ["$estado", "publicada"] }
              ]
            }
          }
        },
        { $group: { _id: null, promedio: { $avg: "$calificacion" } } }
      ],
      as: "zonal"
    }
  },
  { $addFields: { promedioZonal: { $first: "$zonal.promedio" } } },
  {
    $project: {
      _id: 0,
      idConductor: "$_id",
      nombre: 1,
      zona: 1,
      calificacionPromedio: { $round: ["$calificacionPromedio", 2] },
      totalResenas: 1,
      porcentajeConRespuesta: {
        $round: [
          {
            $multiply: [{ $divide: ["$resenasConRespuesta", "$totalResenas"] }, 100]
          },
          1
        ]
      },
      promedioZonal: { $round: ["$promedioZonal", 2] },
      debajoPromedioZonal: { $lt: ["$calificacionPromedio", "$promedioZonal"] }
    }
  },
  { $sort: { calificacionPromedio: -1 } }
]);
