from fastapi import FastAPI, HTTPException, Security
from fastapi.security import APIKeyHeader
from pymongo import MongoClient
import secrets
import os

app = FastAPI(title="Wheels Alpes API")

MONGO_URI = os.environ["MONGO_URI"]
API_KEY = os.environ["API_KEY"]

api_key_header = APIKeyHeader(name="X-API-Key")


def verificar_clave(clave: str = Security(api_key_header)):
    if not secrets.compare_digest(clave, API_KEY):
        raise HTTPException(
            status_code=403,
            detail="Acceso no autorizado"
        )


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
def verificar_conexion(clave=Security(verificar_clave)):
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


@app.get("/resenas")
def consultar_resenas(clave=Security(verificar_clave)):
    try:
        datos = list(
            resenas.find(
                {"estado": {"$in": ["publicada", "destacada"]}},
                {"_id": 0}
            ).limit(100)
        )

        return {"items": datos}

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Error al consultar resenas"
        )
