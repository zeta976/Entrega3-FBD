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

@app.get("/calificaciones")
def consultar_calificaciones(clave=Security(verificar_clave)):
    return {
        "items": list(calificaciones.find({}, {"_id": 0}))
    }


@app.get("/historial-pasajero")
def historial_pasajero(clave=Security(verificar_clave)):
    return {
        "items": list(resenas.find({}, {"_id": 0}).sort("fecha_creacion", -1))
    }


@app.get("/historial-conductor")
def historial_conductor(clave=Security(verificar_clave)):
    return {
        "items": list(resenas.find({}, {"_id": 0}).sort("fecha_creacion", -1))
    }


@app.get("/rfc1")
def top_conductores(clave=Security(verificar_clave)):
    datos = list(resenas.aggregate([
        {"$match": {"estado": {"$in": ["publicada", "destacada"]}}},
        {"$group": {
            "_id": "$conductor.id",
            "conductor": {"$first": "$conductor.nombre"},
            "zona": {"$first": "$conductor.zona_origen"},
            "promedio": {"$avg": "$calificacion"},
            "total_resenas": {"$sum": 1}
        }},
        {"$sort": {"promedio": -1}},
        {"$limit": 10}
    ]))
    return {"items": datos}


@app.get("/rfc2")
def evolucion_reputacion(clave=Security(verificar_clave)):
    datos = list(resenas.aggregate([
        {"$match": {"estado": {"$in": ["publicada", "destacada"]}}},
        {"$group": {
            "_id": {
                "conductor": "$conductor.nombre",
                "anio": {"$year": "$fecha_creacion"},
                "mes": {"$month": "$fecha_creacion"}
            },
            "promedio": {"$avg": "$calificacion"},
            "total_resenas": {"$sum": 1}
        }},
        {"$sort": {"_id.anio": 1, "_id.mes": 1}}
    ]))
    return {"items": datos}


@app.get("/rfc3")
def comparativo_universidades(clave=Security(verificar_clave)):
    datos = list(resenas.aggregate([
        {"$match": {"estado": {"$in": ["publicada", "destacada"]}}},
        {"$group": {
            "_id": "$conductor.id",
            "conductor": {"$first": "$conductor.nombre"},
            "universidad": {"$first": "$conductor.universidad"},
            "promedio": {"$avg": "$calificacion"},
            "total_resenas": {"$sum": 1},
            "respondidas": {"$sum": {
                "$cond": [
                    {"$ifNull": ["$respuesta.texto", False]},
                    1, 0
                ]
            }}
        }},
        {"$addFields": {
            "porcentaje_respuestas": {
                "$multiply": [
                    {"$divide": ["$respondidas", "$total_resenas"]},
                    100
                ]
            }
        }},
        {"$sort": {"universidad": 1, "promedio": -1}}
    ]))
    return {"items": datos}
