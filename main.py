from fastapi import FastAPI, HTTPException, Security
from fastapi.security import APIKeyHeader
from pymongo import MongoClient
from datetime import datetime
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
        "items": list(
            resenas.find({}, {"_id": 0})
            .sort("fecha_creacion", -1)
        )
    }


@app.get("/historial-conductor")
def historial_conductor(clave=Security(verificar_clave)):
    return {
        "items": list(
            resenas.find({}, {"_id": 0})
            .sort("fecha_creacion", -1)
        )
    }


@app.get("/rfc1")
def top_conductores(clave=Security(verificar_clave)):
    datos = list(resenas.aggregate([
        {"$match": {
            "estado": {"$in": ["publicada", "destacada"]}
        }},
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
        {"$match": {
            "estado": {"$in": ["publicada", "destacada"]}
        }},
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
        {"$match": {
            "estado": {"$in": ["publicada", "destacada"]}
        }},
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


@app.get("/rfa1")
def tablero_conductor(
    conductor_id: int = 1010000001,
    fecha_ini: datetime = datetime(2025, 1, 1),
    fecha_fin: datetime = datetime(2027, 1, 1),
    clave=Security(verificar_clave)
):
    visible = {
        "$in": ["$estado", ["publicada", "destacada"]]
    }

    datos = list(resenas.aggregate([
        {"$match": {
            "conductor.id": conductor_id,
            "fecha_creacion": {
                "$gte": fecha_ini,
                "$lt": fecha_fin
            }
        }},
        {"$group": {
            "_id": "$conductor.id",
            "conductor": {"$first": "$conductor.nombre"},
            "total_recibidas": {"$sum": 1},
            "visibles": {
                "$sum": {"$cond": [visible, 1, 0]}
            },
            "eliminadas": {"$sum": {"$cond": [
                {"$eq": ["$estado", "eliminada"]},
                1, 0
            ]}},
            "destacadas": {"$sum": {"$cond": [
                {"$eq": ["$estado", "destacada"]},
                1, 0
            ]}},
            "promedio": {"$avg": {"$cond": [
                visible, "$calificacion", None
            ]}},
            "respondidas": {"$sum": {"$cond": [
                {"$and": [
                    visible,
                    {"$eq": [
                        {"$type": "$respuesta"},
                        "object"
                    ]}
                ]},
                1, 0
            ]}}
        }},
        {"$addFields": {
            "promedio": {"$round": ["$promedio", 2]},
            "porcentaje_respuestas": {"$cond": [
                {"$eq": ["$visibles", 0]},
                0,
                {"$round": [
                    {"$multiply": [
                        {"$divide": [
                            "$respondidas", "$visibles"
                        ]},
                        100
                    ]},
                    2
                ]}
            ]}
        }}
    ]))

    return {"items": datos}


@app.get("/rfa2")
def tablero_pasajero(
    pasajero_id: int = 1020000001,
    fecha_ini: datetime = datetime(2025, 1, 1),
    fecha_fin: datetime = datetime(2027, 1, 1),
    clave=Security(verificar_clave)
):
    filtro = {
        "pasajero.id": pasajero_id,
        "fecha_creacion": {
            "$gte": fecha_ini,
            "$lt": fecha_fin
        }
    }

    escritas = list(resenas.find(filtro))
    recibidas = list(calificaciones.find(filtro))

    vigentes = [
        r for r in escritas
        if r["estado"] in ["publicada", "destacada"]
    ]

    return {"items": [{
        "pasajero_id": pasajero_id,
        "total_resenas_escritas": len(escritas),
        "resenas_vigentes": len(vigentes),
        "resenas_con_respuesta": sum(
            1 for r in escritas if r.get("respuesta")
        ),
        "calificaciones_recibidas": len(recibidas),
        "promedio_otorgado": round(
            sum(r["calificacion"] for r in vigentes)
            / len(vigentes), 2
        ) if vigentes else None,
        "promedio_recibido": round(
            sum(r["puntuacion"] for r in recibidas)
            / len(recibidas), 2
        ) if recibidas else None
    }]}

@app.post("/calificaciones", status_code=201)
def registrar_calificacion(
    datos: dict,
    clave=Security(verificar_clave)
):
    from pymongo.errors import DuplicateKeyError, WriteError

    try:
        datos["fecha_creacion"] = datetime.utcnow()

        resultado = calificaciones.insert_one(datos)

        return {
            "mensaje": "Calificacion registrada exitosamente",
            "id": str(resultado.inserted_id)
        }

    except DuplicateKeyError:
        raise HTTPException(
            status_code=409,
            detail="Ya existe una calificacion para este recorrido"
        )

    except WriteError:
        raise HTTPException(
            status_code=400,
            detail="La calificacion no cumple el esquema de validacion"
        )

@app.post("/resenas", status_code=201)
def registrar_resena(
    datos: dict,
    clave=Security(verificar_clave)
):
    from pymongo.errors import DuplicateKeyError, WriteError

    try:
        datos["fecha_creacion"] = datetime.utcnow()
        datos["estado"] = "publicada"
        datos["votos_utiles"] = 0

        resultado = resenas.insert_one(datos)

        return {
            "mensaje": "Resena registrada exitosamente",
            "id": str(resultado.inserted_id)
        }

    except DuplicateKeyError:
        raise HTTPException(
            status_code=409,
            detail="Ya existe una resena para este recorrido y pasajero"
        )

    except WriteError:
        raise HTTPException(
            status_code=400,
            detail="La resena no cumple el esquema de validacion"
        )

@app.put("/resenas")
def editar_resena(
    datos: dict,
    clave=Security(verificar_clave)
):
    from pymongo.errors import WriteError

    try:
        resultado = resenas.update_one(
            {
                "id_recorrido": datos["id_recorrido"],
                "pasajero.id": datos["pasajero_id"],
                "estado": {
                    "$in": ["publicada", "destacada"]
                }
            },
            {
                "$set": {
                    "calificacion": datos["calificacion"],
                    "comentario": datos["comentario"],
                    "fecha_edicion": datetime.utcnow()
                }
            }
        )

        if resultado.matched_count == 0:
            raise HTTPException(
                status_code=404,
                detail="Resena no encontrada"
            )

        return {
            "mensaje": "Resena actualizada exitosamente"
        }

    except KeyError:
        raise HTTPException(
            status_code=400,
            detail="Faltan datos obligatorios"
        )

    except WriteError:
        raise HTTPException(
            status_code=400,
            detail="Los datos no cumplen el esquema de validacion"
        )


@app.put("/resenas/eliminar-pasajero")
def eliminar_resena_pasajero(datos: dict, clave=Security(verificar_clave)):
    return eliminar_resena_logica(datos, "pasajero")


@app.put("/resenas/eliminar-conductor")
def eliminar_resena_conductor(datos: dict, clave=Security(verificar_clave)):
    return eliminar_resena_logica(datos, "conductor")


def eliminar_resena_logica(datos: dict, actor: str):
    from pymongo.errors import WriteError

    try:
        filtro = {
            "id_recorrido": datos["id_recorrido"],
            "pasajero.id": datos["pasajero_id"],
            "estado": {"$in": ["publicada", "destacada"]}
        }
        if actor == "conductor":
            filtro["conductor.id"] = datos["conductor_id"]

        resultado = resenas.update_one(
            filtro,
            {"$set": {
                "estado": "eliminada",
                "fecha_eliminacion": datetime.utcnow(),
                "eliminada_por": actor
            }}
        )
        if resultado.matched_count == 0:
            raise HTTPException(status_code=404, detail="Resena no encontrada")
        return {"mensaje": "Resena eliminada exitosamente"}
    except KeyError:
        raise HTTPException(status_code=400, detail="Faltan datos obligatorios")
    except WriteError:
        raise HTTPException(status_code=400, detail="Los datos no cumplen el esquema de validacion")

@app.put("/resenas/responder")
def responder_resena(datos: dict, clave=Security(verificar_clave)):
    from pymongo.errors import WriteError

    try:
        filtro = {
            "id_recorrido": datos["id_recorrido"],
            "conductor.id": datos["conductor_id"],
            "pasajero.id": datos["pasajero_id"],
            "estado": {"$in": ["publicada", "destacada"]}
        }
        resultado = resenas.update_one(
            {**filtro, "respuesta": {"$exists": False}},
            {"$set": {"respuesta": {
                "texto": datos["texto"],
                "fecha_creacion": datetime.utcnow()
            }}}
        )
        if resultado.matched_count > 0:
            return {"mensaje": "Respuesta registrada exitosamente"}

        resultado = resenas.update_one(
            {**filtro, "respuesta": {"$type": "object"}},
            {"$set": {
                "respuesta.texto": datos["texto"],
                "respuesta.fecha_edicion": datetime.utcnow()
            }}
        )
        if resultado.matched_count == 0:
            raise HTTPException(status_code=404, detail="Resena no disponible")
        return {"mensaje": "Respuesta editada exitosamente"}
    except KeyError:
        raise HTTPException(status_code=400, detail="Faltan datos obligatorios")
    except WriteError:
        raise HTTPException(status_code=400, detail="Respuesta no valida")
