// Wheels Alpes - Entrega 3 NoSQL
// Punto 6: Escenarios de prueba

const bd = db.getSiblingDB("ISIS2304A22202620");

// PRUEBA 1: Reseña con calificación inválida
print("===== PRUEBA 1 =====");

try {
    bd.resenas.insertOne({
        id_recorrido: 999999,
        conductor: {
            id: 1010000001,
            nombre: "Conductor prueba",
            universidad: "Universidad de los Andes",
            zona_origen: "Chapinero"
        },
        pasajero: {
            id: 1020000001,
            nombre: "Pasajero prueba"
        },
        calificacion: NumberInt(8),
        comentario: "Prueba de validacion",
        estado: "publicada",
        votos_utiles: NumberInt(0),
        fecha_creacion: new Date()
    });

    print("FALLO: Se aceptó una reseña inválida");
} catch (e) {
    print("Error obtenido: " + e.message);
    print("Código: " + e.code);
}

// PRUEBA 2: Reseña duplicada
print("===== PRUEBA 2 =====");

try {
    var pruebaDuplicado = bd.resenas.findOne();
    delete pruebaDuplicado._id;

    bd.resenas.insertOne(pruebaDuplicado);

    print("FALLO: Se aceptó una reseña duplicada");
} catch (e) {
    print("Error obtenido: " + e.message);
    print("Código: " + e.code);
}

// PRUEBA 3: Calificación fuera del rango permitido
print("===== PRUEBA 3 =====");

try {
    var pruebaCal = bd.calificaciones.findOne();
    delete pruebaCal._id;

    pruebaCal.id_recorrido = 999999;
    pruebaCal.puntuacion = NumberInt(7);

    bd.calificaciones.insertOne(pruebaCal);

    print("FALLO: Se aceptó una puntuación inválida");
} catch (e) {
    print("Error obtenido: " + e.message);
    print("Código: " + e.code);
}

// PRUEBA 4: Verificación de población de datos
print("===== PRUEBA 4 =====");

print("Reseñas: " + bd.resenas.countDocuments({}));
print("Calificaciones: " + bd.calificaciones.countDocuments({}));

print("===== FIN DE LAS PRUEBAS =====");