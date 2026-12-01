from fastapi import FastAPI, HTTPException
from pymongo import MongoClient
from bson import json_util
import json
import os

app = FastAPI(title="Wheels Alpes API")

MONGO_URI = os.environ["MONGO_URI"]

cliente = MongoClient(
    MONGO_URI,
    serverSelectionTimeoutMS=10000
)

db = cliente["ISIS2304A22202620"]

resenas = db["resenas"]
calificaciones = db["calificaciones"]


@app.get("/")
def inicio():
    return {"mensaje": "API Wheels Alpes funcionando"}


@app.get("/conexion")
def verificar_conexion():
    try:
        cliente.admin.command("ping")

        return {
            "estado": "Conexion exitosa",
            "resenas": resenas.count_documents({}),
            "calificaciones": calificaciones.count_documents({})
        }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Error de conexion con MongoDB"
        )