// Wheels Alpes - Entrega NoSQL - puntos 1.c (colecciones) y 1.d (esquemas de validación)
// Uso desde terminal:  mongosh "<cadena de conexión>" --file crear_colecciones.js
// Uso desde Compass:   pegar todo el contenido en el panel MONGOSH (parte inferior) y presionar Enter.
// El script es idempotente: si una colección ya existe (por ejemplo, creada desde Compass),
// solo le aplica el validador con collMod.

const wa = db.getSiblingDB('wheels_alpes');

// ---------------------------------------------------------------- Validadores
const validadorResenas = {
  "$jsonSchema": {
    "bsonType": "object",
    "title": "Reseña de pasajero a conductor",
    "required": ["id_recorrido", "conductor", "pasajero", "calificacion", "comentario", "estado", "votos_utiles", "fecha_creacion"],
    "additionalProperties": false,
    "properties": {
      "_id": { "bsonType": ["string", "objectId"] },
      "id_recorrido": {
        "bsonType": "number",
        "minimum": 1,
        "description": "id_viaje del recorrido completado (tabla VIAJE en Oracle)"
      },
      "conductor": {
        "bsonType": "object",
        "required": ["id", "nombre", "universidad", "zona_origen"],
        "additionalProperties": false,
        "properties": {
          "id": { "bsonType": "number", "minimum": 1, "description": "documento_identidad del conductor (ESTUDIANTE en Oracle)" },
          "nombre": { "bsonType": "string", "minLength": 1 },
          "universidad": { "bsonType": "string", "minLength": 1 },
          "zona_origen": { "bsonType": "string", "minLength": 1 }
        }
      },
      "pasajero": {
        "bsonType": "object",
        "required": ["id", "nombre"],
        "additionalProperties": false,
        "properties": {
          "id": { "bsonType": "number", "minimum": 1, "description": "documento_identidad del pasajero (ESTUDIANTE en Oracle)" },
          "nombre": { "bsonType": "string", "minLength": 1 }
        }
      },
      "calificacion": { "bsonType": "int", "minimum": 1, "maximum": 5, "description": "Estrellas de 1 a 5 (RF1)" },
      "comentario": { "bsonType": "string", "minLength": 1, "maxLength": 1000 },
      "estado": { "enum": ["publicada", "eliminada", "destacada"] },
      "votos_utiles": { "bsonType": "int", "minimum": 0 },
      "fecha_creacion": { "bsonType": "date" },
      "fecha_edicion": { "bsonType": ["date", "null"] },
      "fecha_eliminacion": { "bsonType": ["date", "null"] },
      "eliminada_por": { "bsonType": ["string", "null"], "enum": ["pasajero", "conductor", null] },
      "respuesta": {
        "bsonType": "object",
        "required": ["texto", "fecha_creacion"],
        "additionalProperties": false,
        "properties": {
          "texto": { "bsonType": "string", "minLength": 1, "maxLength": 500 },
          "fecha_creacion": { "bsonType": "date" },
          "fecha_edicion": { "bsonType": ["date", "null"] }
        }
      }
    },
    "anyOf": [
      { "properties": { "estado": { "enum": ["publicada", "destacada"] } } },
      {
        "properties": {
          "estado": { "enum": ["eliminada"] },
          "fecha_eliminacion": { "bsonType": "date" },
          "eliminada_por": { "enum": ["pasajero", "conductor"] }
        },
        "required": ["fecha_eliminacion", "eliminada_por"]
      }
    ]
  }
};

const validadorCalificaciones = {
  "$jsonSchema": {
    "bsonType": "object",
    "title": "Calificación de conductor a pasajero",
    "required": ["id_recorrido", "conductor", "pasajero", "puntuacion", "fecha_creacion"],
    "additionalProperties": false,
    "properties": {
      "_id": { "bsonType": ["string", "objectId"] },
      "id_recorrido": {
        "bsonType": "number",
        "minimum": 1,
        "description": "id_viaje del recorrido completado (tabla VIAJE en Oracle)"
      },
      "conductor": {
        "bsonType": "object",
        "required": ["id", "nombre"],
        "additionalProperties": false,
        "properties": {
          "id": { "bsonType": "number", "minimum": 1, "description": "documento_identidad del conductor (ESTUDIANTE en Oracle)" },
          "nombre": { "bsonType": "string", "minLength": 1 }
        }
      },
      "pasajero": {
        "bsonType": "object",
        "required": ["id"],
        "additionalProperties": false,
        "properties": {
          "id": { "bsonType": "number", "minimum": 1, "description": "documento_identidad del pasajero (ESTUDIANTE en Oracle)" }
        }
      },
      "puntuacion": { "bsonType": "int", "minimum": 1, "maximum": 5, "description": "Estrellas de 1 a 5 (RF6)" },
      "comentario": { "bsonType": "string", "minLength": 1, "maxLength": 280 },
      "fecha_creacion": { "bsonType": "date" }
    }
  }
};

// ---------------------------------------------------------------- Colecciones (1.c) + validación (1.d)
function crearConValidador(nombre, validador) {
  if (!wa.getCollectionNames().includes(nombre)) {
    wa.createCollection(nombre, { validator: validador, validationLevel: 'strict', validationAction: 'error' });
  } else {
    wa.runCommand({ collMod: nombre, validator: validador, validationLevel: 'strict', validationAction: 'error' });
  }
}

crearConValidador('resenas', validadorResenas);
crearConValidador('calificaciones', validadorCalificaciones);

// ---------------------------------------------------------------- Índices
// Únicos: una reseña por pasajero y recorrido (RF1); una calificación por par conductor-pasajero y recorrido (RF6).
wa.resenas.createIndex({ id_recorrido: 1, 'pasajero.id': 1 }, { unique: true, name: 'uq_resena_recorrido_pasajero' });
wa.calificaciones.createIndex({ id_recorrido: 1, 'conductor.id': 1, 'pasajero.id': 1 }, { unique: true, name: 'uq_calificacion_recorrido_par' });
// De consulta: reseñas por conductor (RF4, RF9, RFA1), reseñas por pasajero (RF5) y calificaciones por pasajero (perfil, RFA2).
wa.resenas.createIndex({ 'conductor.id': 1, estado: 1, fecha_creacion: -1 }, { name: 'ix_resenas_conductor' });
wa.resenas.createIndex({ 'pasajero.id': 1, fecha_creacion: -1 }, { name: 'ix_resenas_pasajero' });
wa.calificaciones.createIndex({ 'pasajero.id': 1, fecha_creacion: -1 }, { name: 'ix_calificaciones_pasajero' });

print('Colecciones: ' + wa.getCollectionNames().join(', '));
