from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pymongo import MongoClient
from datetime import datetime
import os

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"]
)

# La URI (con usuario y contraseña) se lee de la variable de entorno MONGO_URI,
# asi la contraseña nunca queda en GitHub.
#   Local (PowerShell):  $env:MONGO_URI="mongodb://<usuario>:<contraseña>@157.253.236.88:8087"
#   Render:              Environment -> MONGO_URI
client = MongoClient(os.environ["MONGO_URI"])
db = client["ISIS2304B20202620"]


@app.get("/")
def inicio():
    return {"estado": "API funcionando correctamente"}


# 3. GET comentarios de un bar
@app.get('/bares/{bar_id}/comentarios')
def get_comentarios(bar_id: int):
    # {"_id": 0} quita el ObjectId, que no se puede convertir a JSON
    comentarios = list(db["comentarios_bares"].find({"bar_id": bar_id}, {"_id": 0}))
    return comentarios


# 4. POST comentario
@app.post('/bares/{bar_id}/comentarios')
def post_comentario(bar_id: int, datos: dict):
    datos['bar_id'] = bar_id
    datos['fecha']  = datetime.now().isoformat()
    db["comentarios_bares"].insert_one(datos)
    return {'mensaje': 'Comentario guardado'}


# 5. GET eventos de un bar
@app.get('/bares/{bar_id}/eventos')
def get_eventos(bar_id: int):
    eventos = list(db["eventos"].find({"bar_id": bar_id}, {"_id": 0}))
    return eventos


# 6. POST evento
@app.post('/bares/{bar_id}/eventos')
def post_evento(bar_id: int, datos: dict):
    datos['bar_id'] = bar_id
    datos['fecha_creacion'] = datetime.now().isoformat()
    db["eventos"].insert_one(datos)
    return {'mensaje': 'Evento guardado'}
