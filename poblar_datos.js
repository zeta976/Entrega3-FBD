// Wheels Alpes - Entrega NoSQL - Escenario de prueba 2 (datos para RFC1-RFC3, RFA1-RFA2)
// Uso:  mongosh "<cadena de conexión>" --file poblar_datos.js
//       o pegarlo en el panel MONGOSH de Compass.
// Requiere haber corrido antes crear_colecciones.js (validadores e índices).
// Es idempotente: borra solo los documentos cuyo _id empieza por "seed-" y los vuelve a crear.
// Los datos son pseudoaleatorios pero deterministas (misma semilla => mismos documentos),
// así los resultados de las consultas son reproducibles.

(function poblarDatos() {   // función para no chocar con variables de otros scripts en la misma sesión
const wa = db.getSiblingDB('ISIS2304A22202620');
const toInt = (typeof NumberInt === 'function') ? NumberInt : (x) => x; // calificacion y votos deben ser int

// ---------------------------------------------------------------- Generador determinista
let semilla = 20261129;
function rnd() { semilla = (semilla * 1103515245 + 12345) % 2147483648; return semilla / 2147483648; }
function entre(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }
function elegir(arr) { return arr[Math.floor(rnd() * arr.length)]; }
function acotar(x) { return Math.max(1, Math.min(5, Math.round(x))); }

// ---------------------------------------------------------------- Usuarios (copias de ESTUDIANTE en Oracle)
// calidad = calificación base que recibe el conductor; resp = probabilidad de responder reseñas
const conductores = [
  { id: 1010000001, nombre: 'Julian Rojas Perez',       universidad: 'Universidad de los Andes',         zona_origen: 'Chapinero',   calidad: 3.4, resp: 0.85, tendencia: true },
  { id: 1010000002, nombre: 'Mariana Lopez Cruz',       universidad: 'Universidad de los Andes',         zona_origen: 'Chapinero',   calidad: 4.7, resp: 0.70 },
  { id: 1010000003, nombre: 'Santiago Herrera Diaz',    universidad: 'Universidad de los Andes',         zona_origen: 'Usaquén',     calidad: 3.1, resp: 0.20 },
  { id: 1010000004, nombre: 'Laura Martinez Gil',       universidad: 'Universidad de los Andes',         zona_origen: 'Suba',        calidad: 4.3, resp: 0.55 },
  { id: 1010000005, nombre: 'Andres Castro Rueda',      universidad: 'Pontificia Universidad Javeriana', zona_origen: 'Chapinero',   calidad: 4.0, resp: 0.40 },
  { id: 1010000006, nombre: 'Valeria Gomez Pardo',      universidad: 'Pontificia Universidad Javeriana', zona_origen: 'Usaquén',     calidad: 4.5, resp: 0.90 },
  { id: 1010000007, nombre: 'Felipe Ramirez Ortiz',     universidad: 'Pontificia Universidad Javeriana', zona_origen: 'Suba',        calidad: 2.9, resp: 0.30 },
  { id: 1010000008, nombre: 'Daniela Vargas Mejia',     universidad: 'Universidad del Rosario',          zona_origen: 'Teusaquillo', calidad: 4.6, resp: 0.60 },
  { id: 1010000009, nombre: 'Nicolas Torres Salazar',   universidad: 'Universidad del Rosario',          zona_origen: 'Teusaquillo', calidad: 3.7, resp: 0.50 },
  { id: 1010000010, nombre: 'Sofia Moreno Arias',       universidad: 'Universidad del Rosario',          zona_origen: 'Chapinero',   calidad: 4.2, resp: 0.75 }
];

const nombresPasajeros = [
  'Camila Torres Gómez', 'Sebastian Ruiz Peña', 'Isabella Cardenas Leon', 'Mateo Suarez Rincon',
  'Gabriela Nieto Franco', 'Tomas Aguilar Bernal', 'Paula Restrepo Vega', 'Juan David Ospina Rey',
  'Natalia Quintero Lara', 'Samuel Pineda Rojas', 'Antonia Bermudez Sanz', 'Emilio Cifuentes Mora',
  'Lucia Fajardo Ibarra', 'Martin Zapata Duque', 'Valentina Rios Acosta', 'Daniel Becerra Pinto',
  'Sara Montoya Galvis', 'Alejandro Prieto Vela', 'Manuela Osorio Cano', 'Simon Leal Hoyos'
];
const pasajeros = nombresPasajeros.map((nombre, i) => ({ id: 1020000001 + i, nombre, calidad: 3.2 + rnd() * 1.7 }));

const comentariosBuenos = [
  'Viaje puntual y tranquilo, llegué a tiempo a clase.', 'Excelente conductor, muy amable y prudente.',
  'Carro limpio y buena música, lo recomiendo.', 'Muy buena ruta, evitó los trancones de la séptima.',
  'Súper cumplido con la hora de recogida.'];
const comentariosRegulares = [
  'Llegó unos minutos tarde pero el viaje estuvo bien.', 'Buen viaje, aunque manejó un poco rápido.',
  'Todo normal, nada que destacar.', 'El carro estaba algo desordenado.'];
const comentariosMalos = [
  'Llegó 20 minutos tarde y no avisó.', 'Manejo brusco, no me sentí seguro.',
  'Canceló la parada acordada a última hora.', 'Fue grosero durante el recorrido.'];
const respuestas = [
  'Gracias por el comentario, fue un gusto llevarte.', 'Mil gracias, nos vemos en el próximo viaje.',
  'Lamento el retraso, el tráfico estaba pesado. Trabajaré en eso.', 'Gracias por la retroalimentación, la tendré en cuenta.'];
const comentariosPasajero = ['Puntual en el punto de recogida.', 'Muy buena conversación.', 'Llegó tarde al punto de encuentro.', 'Respetuoso y amable.'];

// ---------------------------------------------------------------- Recorridos, reseñas y calificaciones
const resenas = [];
const calificaciones = [];
const inicio = new Date('2025-01-06T00:00:00Z');
const fin = new Date('2026-11-27T00:00:00Z');
const dias = Math.floor((fin - inicio) / 86400000);
const N_RECORRIDOS = 420;
let nRes = 0, nCal = 0;

for (let r = 0; r < N_RECORRIDOS; r++) {
  const c = elegir(conductores);
  const fechaViaje = new Date(inicio.getTime() + entre(0, dias) * 86400000 + entre(6, 19) * 3600000);
  const ymd = fechaViaje.toISOString().slice(0, 10).replace(/-/g, '');
  const idRecorrido = Number(ymd) * 10000 + r + 1;   // p. ej. 202504180001 (id_viaje en Oracle)

  // calidad del conductor; el conductor 1 mejora mes a mes durante 2026 (tendencia para RFC2)
  let calidad = c.calidad;
  if (c.tendencia && fechaViaje.getUTCFullYear() === 2026) calidad = 2.6 + fechaViaje.getUTCMonth() * 0.22;

  // 1 a 3 pasajeros distintos por recorrido
  const cupos = entre(1, 3);
  const enViaje = [];
  while (enViaje.length < cupos) { const p = elegir(pasajeros); if (!enViaje.includes(p)) enViaje.push(p); }

  for (const p of enViaje) {
    // RF1: ~90 % de los pasajeros reseñan al conductor
    if (rnd() < 0.9) {
      const cal = acotar(calidad + (rnd() - 0.5) * 2.2);
      const creada = new Date(fechaViaje.getTime() + entre(1, 30) * 3600000);
      const doc = {
        _id: 'seed-rsn-' + String(++nRes).padStart(4, '0'),
        id_recorrido: idRecorrido,
        conductor: { id: c.id, nombre: c.nombre, universidad: c.universidad, zona_origen: c.zona_origen },
        pasajero: { id: p.id, nombre: p.nombre },
        calificacion: toInt(cal),
        comentario: cal >= 4 ? elegir(comentariosBuenos) : (cal === 3 ? elegir(comentariosRegulares) : elegir(comentariosMalos)),
        estado: 'publicada',
        votos_utiles: toInt(entre(0, 8)),
        fecha_creacion: creada,
        fecha_edicion: null,
        fecha_eliminacion: null,
        eliminada_por: null
      };
      if (rnd() < 0.08) doc.fecha_edicion = new Date(creada.getTime() + entre(1, 72) * 3600000);            // RF2
      if (rnd() < c.resp) {                                                                                  // RF7
        doc.respuesta = { texto: elegir(respuestas), fecha_creacion: new Date(creada.getTime() + entre(1, 48) * 3600000), fecha_edicion: null };
      }
      const u = rnd();
      if (cal <= 2 && u < 0.25) {                                                                            // RF8
        doc.estado = 'eliminada'; doc.eliminada_por = 'conductor';
        doc.fecha_eliminacion = new Date(creada.getTime() + entre(2, 96) * 3600000);
      } else if (u > 0.97) {                                                                                 // RF3
        doc.estado = 'eliminada'; doc.eliminada_por = 'pasajero';
        doc.fecha_eliminacion = new Date(creada.getTime() + entre(2, 200) * 3600000);
      } else if (cal === 5 && u < 0.15) {
        doc.estado = 'destacada';
      }
      resenas.push(doc);
    }
    // RF6: ~80 % de las veces el conductor califica al pasajero
    if (rnd() < 0.8) {
      const pun = acotar(p.calidad + (rnd() - 0.5) * 2);
      const doc = {
        _id: 'seed-cal-' + String(++nCal).padStart(4, '0'),
        id_recorrido: idRecorrido,
        conductor: { id: c.id, nombre: c.nombre },
        pasajero: { id: p.id },
        puntuacion: toInt(pun),
        fecha_creacion: new Date(fechaViaje.getTime() + entre(1, 20) * 3600000)
      };
      if (rnd() < 0.5) doc.comentario = elegir(comentariosPasajero);   // comentario opcional
      calificaciones.push(doc);
    }
  }
}

// ---------------------------------------------------------------- Inserción
wa.resenas.deleteMany({ _id: { $regex: /^seed-/ } });
wa.calificaciones.deleteMany({ _id: { $regex: /^seed-/ } });
wa.resenas.insertMany(resenas);
wa.calificaciones.insertMany(calificaciones);

print('Reseñas insertadas: ' + resenas.length);
print('Calificaciones insertadas: ' + calificaciones.length);
})();
