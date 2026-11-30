"""
API Wheels Alpes - Entrega 3 (ISIS1511)
Modulo de resenas y calificaciones en MongoDB, consumido desde APEX.

Colecciones:
  resenas         -> pasajero califica/comenta al conductor (RF1-RF5, RF7-RF9)
  calificaciones  -> conductor califica al pasajero (RF6)

NOTA: la verificacion "existe un recorrido COMPLETADO en el que ambos participaron"
vive en Oracle. APEX la valida (PL/SQL) ANTES de llamar a RF1 / RF6.
"""
from datetime import datetime, timezone
from typing import Literal, Optional
import os

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from pymongo import DESCENDING, MongoClient

import pipelines as pl

app = FastAPI(title="API Wheels Alpes - Resenas")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Local (PowerShell):  $env:MONGO_URI="mongodb://<usuario>:<contrasena>@157.253.236.88:8087"
# Render:              Environment -> MONGO_URI
client = MongoClient(os.environ["MONGO_URI"])
db = client[os.environ.get("MONGO_DB", "ISIS2304B20202620")]
resenas = db["resenas"]
calificaciones = db["calificaciones"]


# ---------------------------------------------------------------- utilidades
def ahora():
    return datetime.now(timezone.utc)


def oid(id_texto: str) -> ObjectId:
    try:
        return ObjectId(id_texto)
    except (InvalidId, TypeError):
        raise HTTPException(400, "Id invalido")


def limpiar(doc: dict) -> dict:
    """Convierte el ObjectId a texto para que APEX pueda usarlo (editar/eliminar)."""
    doc["_id"] = str(doc["_id"])
    return doc


def buscar_resena(id_resena: str) -> dict:
    doc = resenas.find_one({"_id": oid(id_resena)})
    if not doc:
        raise HTTPException(404, "Resena no encontrada")
    return doc


# ---------------------------------------------------------------- modelos
class Persona(BaseModel):
    id: int
    nombre: str


class ConductorInfo(Persona):
    zona: Optional[str] = None
    idUniversidad: Optional[int] = None


class ResenaNueva(BaseModel):          # RF1
    idRecorrido: int
    pasajero: Persona
    conductor: ConductorInfo
    calificacion: int = Field(ge=1, le=5)
    comentario: str = Field(min_length=1)


class ResenaEdicion(BaseModel):        # RF2
    calificacion: int = Field(ge=1, le=5)
    comentario: str = Field(min_length=1)


class CalificacionNueva(BaseModel):    # RF6
    idRecorrido: int
    conductor: Persona
    pasajero: Persona
    puntuacion: int = Field(ge=1, le=5)
    comentario: Optional[str] = None


class Respuesta(BaseModel):            # RF7
    texto: str = Field(min_length=1)


# ---------------------------------------------------------------- inicio
@app.get("/")
def inicio():
    return {"estado": "API Wheels Alpes funcionando"}


# ================================================================ PASAJERO
# RF1 - Crear resena asociada al conductor
@app.post("/resenas", status_code=201)
def crear_resena(datos: ResenaNueva):
    doc = datos.model_dump()
    doc.update({
        "fechaCreacion": ahora(),
        "fechaEdicion": None,
        "estado": "publicada",           # publicada | eliminada_pasajero | eliminada_conductor
        "destacada": False,
        "votosUtiles": 0,
        "respuesta": None,
        "fechaEliminacion": None,
    })
    # Regla RF1: el pasajero no puede resenar dos veces el mismo recorrido
    if resenas.count_documents({"idRecorrido": datos.idRecorrido,
                                "pasajero.id": datos.pasajero.id}) > 0:
        raise HTTPException(409, "El pasajero ya reseno este recorrido")
    res = resenas.insert_one(doc)
    return {"mensaje": "Resena creada", "_id": str(res.inserted_id)}


# RF2 - Editar resena (solo si el conductor no la elimino)
@app.put("/resenas/{id_resena}")
def editar_resena(id_resena: str, datos: ResenaEdicion):
    doc = buscar_resena(id_resena)
    if doc["estado"] != "publicada":
        raise HTTPException(403, "La resena fue eliminada y no se puede editar")
    resenas.update_one(
        {"_id": doc["_id"]},
        {"$set": {**datos.model_dump(), "fechaEdicion": ahora()}},
    )
    return {"mensaje": "Resena actualizada"}


# RF3 - Eliminar resena propia (borrado logico: RF5 debe mostrarla como eliminada)
@app.delete("/resenas/{id_resena}")
def eliminar_resena_pasajero(id_resena: str):
    doc = buscar_resena(id_resena)
    if doc["estado"] != "publicada":
        raise HTTPException(409, "La resena ya estaba eliminada")
    resenas.update_one(
        {"_id": doc["_id"]},
        {"$set": {"estado": "eliminada_pasajero", "fechaEliminacion": ahora()}},
    )
    return {"mensaje": "Resena eliminada"}


# RF4 - Resenas publicadas de un conductor (publico), ordenadas y paginadas
@app.get("/conductores/{id_conductor}/resenas")
def resenas_publicas(
    id_conductor: int,
    orden: Literal["fecha", "utilidad"] = "fecha",
    pagina: int = Query(1, ge=1),
    tam: int = Query(10, ge=1, le=100),
):
    campo = "fechaCreacion" if orden == "fecha" else "votosUtiles"
    cursor = (
        resenas.find(
            {"conductor.id": id_conductor, "estado": "publicada"},
            {"fechaCreacion": 1, "calificacion": 1, "comentario": 1,
             "pasajero.nombre": 1, "respuesta": 1, "votosUtiles": 1},
        )
        .sort(campo, DESCENDING)
        .skip((pagina - 1) * tam)
        .limit(tam)
    )
    return [limpiar(d) for d in cursor]


# RF5 - Historial de resenas escritas por el pasajero
@app.get("/pasajeros/{id_pasajero}/resenas")
def historial_pasajero(id_pasajero: int):
    cursor = resenas.find({"pasajero.id": id_pasajero}).sort("fechaCreacion", DESCENDING)
    salida = []
    for d in cursor:
        d = limpiar(d)
        d["recibioRespuesta"] = d.get("respuesta") is not None
        salida.append(d)
    return salida


# ================================================================ CONDUCTOR
# RF6 - Calificar pasajero
@app.post("/calificaciones", status_code=201)
def calificar_pasajero(datos: CalificacionNueva):
    doc = datos.model_dump()
    doc["fecha"] = ahora()
    # Regla RF6: una sola calificacion por pasajero en cada recorrido
    if calificaciones.count_documents({"idRecorrido": datos.idRecorrido,
                                       "conductor.id": datos.conductor.id,
                                       "pasajero.id": datos.pasajero.id}) > 0:
        raise HTTPException(409, "El conductor ya califico a este pasajero en este recorrido")
    res = calificaciones.insert_one(doc)
    return {"mensaje": "Calificacion registrada", "_id": str(res.inserted_id)}


# RF6 - Perfil publico del pasajero: calificaciones que ha recibido de los conductores
@app.get("/pasajeros/{id_pasajero}/calificaciones")
def perfil_publico_pasajero(id_pasajero: int):
    cursor = calificaciones.find(
        {"pasajero.id": id_pasajero},
        {"idRecorrido": 1, "conductor.nombre": 1, "puntuacion": 1, "comentario": 1, "fecha": 1},
    ).sort("fecha", DESCENDING)
    lista = [limpiar(d) for d in cursor]
    promedio = round(sum(d["puntuacion"] for d in lista) / len(lista), 2) if lista else None
    return {"idPasajero": id_pasajero, "totalCalificaciones": len(lista),
            "promedio": promedio, "calificaciones": lista}


# RF7 - Agregar o editar respuesta publica
@app.put("/resenas/{id_resena}/respuesta")
def responder_resena(id_resena: str, datos: Respuesta):
    doc = buscar_resena(id_resena)
    if doc["estado"] != "publicada":
        raise HTTPException(403, "No se puede responder una resena eliminada")
    resenas.update_one(
        {"_id": doc["_id"]},
        {"$set": {"respuesta": {"texto": datos.texto, "fecha": ahora()}}},
    )
    return {"mensaje": "Respuesta guardada"}


# RF8 - Conductor elimina resena de su perfil (queda con marca de tiempo)
@app.patch("/resenas/{id_resena}/eliminar")
def eliminar_resena_conductor(id_resena: str):
    doc = buscar_resena(id_resena)
    if doc["estado"] != "publicada":
        raise HTTPException(409, "La resena ya estaba eliminada")
    resenas.update_one(
        {"_id": doc["_id"]},
        {"$set": {"estado": "eliminada_conductor", "fechaEliminacion": ahora()}},
    )
    return {"mensaje": "Resena eliminada por el conductor"}


# RF9 - Historial de resenas recibidas por el conductor
@app.get("/conductores/{id_conductor}/resenas-recibidas")
def historial_conductor(
    id_conductor: int,
    orden: Literal["fecha", "calificacion"] = "fecha",
):
    campo = "fechaCreacion" if orden == "fecha" else "calificacion"
    cursor = resenas.find({"conductor.id": id_conductor}).sort(campo, DESCENDING)
    salida = []
    for d in cursor:
        d = limpiar(d)
        d["respondida"] = d.get("respuesta") is not None
        salida.append(d)
    return salida


# ================================================================ CONSULTAS Y ANALITICA
# Los pipelines estan en pipelines.py (y en sintaxis mongosh en mongo/consultas/).

@app.get("/consultas/top-conductores")              # RFC1
def top_conductores(inicio: datetime, fin: datetime, zona: Optional[str] = None):
    return list(resenas.aggregate(pl.rfc1_top_conductores(inicio, fin, zona)))


@app.get("/consultas/evolucion/{id_conductor}")     # RFC2
def evolucion_conductor(id_conductor: int, anio: int):
    return list(resenas.aggregate(pl.rfc2_evolucion_conductor(id_conductor, anio)))


@app.get("/consultas/universidad/{id_universidad}") # RFC3
def comparativo_universidad(id_universidad: int):
    return list(resenas.aggregate(pl.rfc3_comparativo_universidad(id_universidad)))


@app.get("/tableros/conductor/{id_conductor}")      # RFA1
def tablero_conductor(id_conductor: int, inicio: Optional[datetime] = None,
                      fin: Optional[datetime] = None):
    indicadores = list(resenas.aggregate(pl.rfa1_indicadores_conductor(id_conductor, inicio, fin)))
    evolucion = list(resenas.aggregate(pl.rfa1_evolucion_conductor(id_conductor, inicio, fin)))
    base = {"idConductor": id_conductor, "totalResenas": 0, "eliminadas": 0,
            "calificacionPromedio": None, "porcentajeRespondidas": 0}
    return {**(indicadores[0] if indicadores else base), "evolucion": evolucion}


@app.get("/tableros/pasajero/{id_pasajero}")        # RFA2
def tablero_pasajero(id_pasajero: int, inicio: Optional[datetime] = None,
                     fin: Optional[datetime] = None):
    res = list(resenas.aggregate(pl.rfa2_tablero_pasajero(id_pasajero, inicio, fin)))
    if res:
        return res[0]
    # El pasajero no ha escrito resenas: solo se calcula lo que ha recibido
    recibidas = list(calificaciones.aggregate([
        {"$match": {"pasajero.id": id_pasajero, **pl.rango_fechas("fecha", inicio, fin)}},
        {"$group": {"_id": None, "promedio": {"$avg": "$puntuacion"}, "total": {"$sum": 1}}},
    ]))
    rec = recibidas[0] if recibidas else {}
    promedio = rec.get("promedio")
    return {
        "idPasajero": id_pasajero, "totalResenasEscritas": 0, "promedioOtorgado": None,
        "resenasConRespuesta": 0,
        "calificacionesRecibidas": rec.get("total", 0),
        "promedioRecibido": round(promedio, 2) if promedio is not None else None,
    }
