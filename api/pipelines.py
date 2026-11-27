"""
Pipelines de agregacion para los requerimientos de consulta (RFC) y analitica (RFA).

Cada funcion devuelve la lista de etapas que se le pasa a collection.aggregate(...).
Las mismas consultas estan en sintaxis de mongosh en mongo/consultas/ (para el informe).

Solo se usan etapas vistas en clase: $match, $group, $lookup (con let/pipeline),
$unwind, $addFields, $project, $sort y $limit.
"""
from datetime import datetime
from typing import Optional


def rango_fechas(campo: str, inicio: Optional[datetime], fin: Optional[datetime]) -> dict:
    """Filtro {campo: {$gte: inicio, $lt: fin}} solo con los extremos que lleguen."""
    cond = {}
    if inicio:
        cond["$gte"] = inicio
    if fin:
        cond["$lt"] = fin
    return {campo: cond} if cond else {}


def _cuenta_si(condicion) -> dict:
    """Suma 1 cuando la condicion se cumple (para contar dentro de un $group)."""
    return {"$sum": {"$cond": [condicion, 1, 0]}}


# --------------------------------------------------------------------------- RFC1
def rfc1_top_conductores(inicio: datetime, fin: datetime, zona: Optional[str] = None) -> list:
    """Top 10 conductores por calificacion promedio en un periodo (filtro opcional por zona)."""
    filtro = {"estado": "publicada", **rango_fechas("fechaCreacion", inicio, fin)}
    if zona:
        filtro["conductor.zona"] = zona

    return [
        {"$match": filtro},
        {"$group": {
            "_id": "$conductor.id",
            "nombre": {"$first": "$conductor.nombre"},
            "zona": {"$first": "$conductor.zona"},
            "calificacionPromedio": {"$avg": "$calificacion"},
            "totalResenas": {"$sum": 1},
            "recorridosResenas": {"$addToSet": "$idRecorrido"},
        }},
        # Recorridos del conductor en el periodo segun las calificaciones que el hizo
        {"$lookup": {
            "from": "calificaciones",
            "let": {"idConductor": "$_id"},
            "pipeline": [
                {"$match": {
                    **rango_fechas("fecha", inicio, fin),
                    "$expr": {"$eq": ["$conductor.id", "$$idConductor"]},
                }},
                {"$group": {"_id": None, "recorridos": {"$addToSet": "$idRecorrido"}}},
            ],
            "as": "cal",
        }},
        {"$addFields": {
            "recorridosCalificaciones": {"$ifNull": [{"$first": "$cal.recorridos"}, []]},
        }},
        {"$addFields": {
            "viajesCompletados": {"$size": {
                "$setUnion": ["$recorridosResenas", "$recorridosCalificaciones"],
            }},
        }},
        {"$sort": {"calificacionPromedio": -1, "totalResenas": -1}},
        {"$limit": 10},
        {"$project": {
            "_id": 0,
            "idConductor": "$_id",
            "nombre": 1,
            "zona": 1,
            "calificacionPromedio": {"$round": ["$calificacionPromedio", 2]},
            "totalResenas": 1,
            "viajesCompletados": 1,
        }},
    ]


# --------------------------------------------------------------------------- RFC2
def rfc2_evolucion_conductor(id_conductor: int, anio: int) -> list:
    """Calificacion promedio mes a mes de un conductor durante un anio."""
    return [
        {"$match": {
            "conductor.id": id_conductor,
            "estado": "publicada",
            "fechaCreacion": {"$gte": datetime(anio, 1, 1), "$lt": datetime(anio + 1, 1, 1)},
        }},
        {"$group": {
            "_id": {"$month": "$fechaCreacion"},
            "calificacionPromedio": {"$avg": "$calificacion"},
            "totalResenas": {"$sum": 1},
        }},
        {"$sort": {"_id": 1}},
        {"$project": {
            "_id": 0,
            "mes": "$_id",
            "calificacionPromedio": {"$round": ["$calificacionPromedio", 2]},
            "totalResenas": 1,
        }},
    ]


# --------------------------------------------------------------------------- RFC3
def rfc3_comparativo_universidad(id_universidad: int) -> list:
    """Conductores de una universidad vs. el promedio de su zona."""
    return [
        {"$match": {"conductor.idUniversidad": id_universidad, "estado": "publicada"}},
        {"$group": {
            "_id": "$conductor.id",
            "nombre": {"$first": "$conductor.nombre"},
            "zona": {"$first": "$conductor.zona"},
            "calificacionPromedio": {"$avg": "$calificacion"},
            "totalResenas": {"$sum": 1},
            "resenasConRespuesta": _cuenta_si({"$ne": [{"$ifNull": ["$respuesta", None]}, None]}),
        }},
        # Promedio de la zona del conductor (todas las universidades), como el
        # ejemplo de clase de "buckets con mas transacciones que el promedio"
        {"$lookup": {
            "from": "resenas",
            "let": {"zonaConductor": "$zona"},
            "pipeline": [
                {"$match": {"$expr": {"$and": [
                    {"$eq": ["$conductor.zona", "$$zonaConductor"]},
                    {"$eq": ["$estado", "publicada"]},
                ]}}},
                {"$group": {"_id": None, "promedio": {"$avg": "$calificacion"}}},
            ],
            "as": "zonal",
        }},
        {"$addFields": {"promedioZonal": {"$first": "$zonal.promedio"}}},
        {"$project": {
            "_id": 0,
            "idConductor": "$_id",
            "nombre": 1,
            "zona": 1,
            "calificacionPromedio": {"$round": ["$calificacionPromedio", 2]},
            "totalResenas": 1,
            "porcentajeConRespuesta": {"$round": [
                {"$multiply": [{"$divide": ["$resenasConRespuesta", "$totalResenas"]}, 100]}, 1]},
            "promedioZonal": {"$round": ["$promedioZonal", 2]},
            "debajoPromedioZonal": {"$lt": ["$calificacionPromedio", "$promedioZonal"]},
        }},
        {"$sort": {"calificacionPromedio": -1}},
    ]


# --------------------------------------------------------------------------- RFA1
def rfa1_indicadores_conductor(id_conductor: int, inicio=None, fin=None) -> list:
    """Indicadores del tablero del conductor (un solo documento)."""
    publicada = {"$eq": ["$estado", "publicada"]}
    return [
        {"$match": {"conductor.id": id_conductor, **rango_fechas("fechaCreacion", inicio, fin)}},
        {"$group": {
            "_id": "$conductor.id",
            "totalResenas": {"$sum": 1},
            "publicadas": _cuenta_si(publicada),
            "eliminadas": _cuenta_si({"$ne": ["$estado", "publicada"]}),
            "respondidas": _cuenta_si({"$and": [
                publicada, {"$ne": [{"$ifNull": ["$respuesta", None]}, None]}]}),
            # $avg ignora los null: solo promedia las publicadas
            "calificacionPromedio": {"$avg": {"$cond": [publicada, "$calificacion", None]}},
        }},
        {"$project": {
            "_id": 0,
            "idConductor": "$_id",
            "totalResenas": 1,
            "eliminadas": 1,
            "calificacionPromedio": {"$round": ["$calificacionPromedio", 2]},
            "porcentajeRespondidas": {"$cond": [
                {"$eq": ["$publicadas", 0]}, 0,
                {"$round": [{"$multiply": [{"$divide": ["$respondidas", "$publicadas"]}, 100]}, 1]},
            ]},
        }},
    ]


def rfa1_evolucion_conductor(id_conductor: int, inicio=None, fin=None) -> list:
    """Evolucion mensual del promedio para la grafica del tablero del conductor."""
    return [
        {"$match": {
            "conductor.id": id_conductor,
            "estado": "publicada",
            **rango_fechas("fechaCreacion", inicio, fin),
        }},
        {"$group": {
            "_id": {"anio": {"$year": "$fechaCreacion"}, "mes": {"$month": "$fechaCreacion"}},
            "calificacionPromedio": {"$avg": "$calificacion"},
        }},
        {"$sort": {"_id.anio": 1, "_id.mes": 1}},
        {"$project": {
            "_id": 0,
            "anio": "$_id.anio",
            "mes": "$_id.mes",
            "calificacionPromedio": {"$round": ["$calificacionPromedio", 2]},
        }},
    ]


# --------------------------------------------------------------------------- RFA2
def rfa2_tablero_pasajero(id_pasajero: int, inicio=None, fin=None) -> list:
    """Indicadores del tablero del pasajero: lo que escribio (resenas) y lo que recibio (calificaciones)."""
    return [
        {"$match": {"pasajero.id": id_pasajero, **rango_fechas("fechaCreacion", inicio, fin)}},
        {"$group": {
            "_id": "$pasajero.id",
            "totalResenasEscritas": {"$sum": 1},
            "promedioOtorgado": {"$avg": "$calificacion"},
            "resenasConRespuesta": _cuenta_si({"$ne": [{"$ifNull": ["$respuesta", None]}, None]}),
        }},
        {"$lookup": {
            "from": "calificaciones",
            "let": {"idPasajero": "$_id"},
            "pipeline": [
                {"$match": {
                    **rango_fechas("fecha", inicio, fin),
                    "$expr": {"$eq": ["$pasajero.id", "$$idPasajero"]},
                }},
                {"$group": {"_id": None, "promedio": {"$avg": "$puntuacion"}, "total": {"$sum": 1}}},
            ],
            "as": "recibidas",
        }},
        {"$unwind": {"path": "$recibidas", "preserveNullAndEmptyArrays": True}},
        {"$project": {
            "_id": 0,
            "idPasajero": "$_id",
            "totalResenasEscritas": 1,
            "promedioOtorgado": {"$round": ["$promedioOtorgado", 2]},
            "resenasConRespuesta": 1,
            "calificacionesRecibidas": {"$ifNull": ["$recibidas.total", 0]},
            "promedioRecibido": {"$round": ["$recibidas.promedio", 2]},
        }},
    ]
