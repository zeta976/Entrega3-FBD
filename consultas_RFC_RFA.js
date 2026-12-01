// Wheels Alpes - Entrega NoSQL - Punto 4: sentencias para RFC1, RFC2, RFC3, RFA1 y RFA2
// Uso:  mongosh "<cadena de conexión>" --file consultas_RFC_RFA.js
//       o pegar cada bloque en el panel MONGOSH de Compass.
// Cada requerimiento está como función que devuelve el pipeline, para poder cambiar los
// parámetros (conductor, fechas, zona, universidad...) sin tocar la lógica.

const wheels = db.getSiblingDB('ISIS2304A22202620');

// Estados que cuentan como "visibles" en el perfil público (RF3 y RF8 retiran la reseña)
const VISIBLES = ['publicada', 'destacada'];

// ============================================================================ RFC1
// Top 10 conductores por calificación promedio en un período, con filtro opcional de zona.
function pipelineRFC1(fechaIni, fechaFin, zona) {
  const pipeline = [
    // 1. Reseñas del período (todas: las eliminadas también prueban que hubo un recorrido)
    { $match: { fecha_creacion: { $gte: fechaIni, $lt: fechaFin } } },
    { $project: {
        _id: 0, conductor_id: '$conductor.id', nombre: '$conductor.nombre', zona: '$conductor.zona_origen',
        id_recorrido: 1, calificacion: 1, visible: { $in: ['$estado', VISIBLES] } } },
    // 2. Se suman las calificaciones conductor->pasajero del período: un recorrido puede tener
    //    calificación aunque nadie haya reseñado, y así el conteo de viajes es más completo
    { $unionWith: {
        coll: 'calificaciones',
        pipeline: [
          { $match: { fecha_creacion: { $gte: fechaIni, $lt: fechaFin } } },
          { $project: { _id: 0, conductor_id: '$conductor.id', id_recorrido: 1, visible: { $literal: false } } }
        ] } },
    // 3. Un documento por conductor
    { $group: {
        _id: '$conductor_id',
        nombre: { $max: '$nombre' },
        zona: { $max: '$zona' },
        promedio: { $avg: { $cond: ['$visible', '$calificacion', null] } },   // $avg ignora los null
        total_resenas: { $sum: { $cond: ['$visible', 1, 0] } },
        recorridos: { $addToSet: '$id_recorrido' } } },
    { $match: { total_resenas: { $gt: 0 } } }
  ];
  if (zona) pipeline.push({ $match: { zona: zona } });                          // filtro por zona tarifaria
  pipeline.push(
    { $project: {
        _id: 0, conductor_id: '$_id', nombre: 1, zona: 1,
        calificacion_promedio: { $round: ['$promedio', 2] },
        total_resenas: 1,
        viajes_completados: { $size: '$recorridos' } } },
    { $sort: { calificacion_promedio: -1, total_resenas: -1 } },
    { $limit: 10 }
  );
  return pipeline;
}

// ============================================================================ RFC2
// Evolución mes a mes de la calificación promedio de un conductor durante un año.
function pipelineRFC2(conductorId, anio) {
  return [
    { $match: {
        'conductor.id': conductorId,
        estado: { $in: VISIBLES },
        fecha_creacion: { $gte: new Date(Date.UTC(anio, 0, 1)), $lt: new Date(Date.UTC(anio + 1, 0, 1)) } } },
    { $group: {
        _id: { $month: '$fecha_creacion' },
        promedio: { $avg: '$calificacion' },
        suma: { $sum: '$calificacion' },
        total_resenas: { $sum: 1 } } },
    // Ventanas ordenadas por mes: mes anterior y promedio acumulado del año
    { $setWindowFields: {
        sortBy: { _id: 1 },
        output: {
          promedio_mes_anterior: { $shift: { output: '$promedio', by: -1 } },
          suma_acum: { $sum: '$suma', window: { documents: ['unbounded', 'current'] } },
          total_acum: { $sum: '$total_resenas', window: { documents: ['unbounded', 'current'] } } } } },
    { $project: {
        _id: 0,
        mes: '$_id',
        calificacion_promedio: { $round: ['$promedio', 2] },
        total_resenas: 1,
        variacion: { $cond: [{ $eq: ['$promedio_mes_anterior', null] }, null,
          { $round: [{ $subtract: ['$promedio', '$promedio_mes_anterior'] }, 2] }] },
        promedio_acumulado: { $round: [{ $divide: ['$suma_acum', '$total_acum'] }, 2] },
        tendencia: { $switch: { branches: [
          { case: { $eq: ['$promedio_mes_anterior', null] }, then: 'inicio' },
          { case: { $gt: ['$promedio', '$promedio_mes_anterior'] }, then: 'sube' },
          { case: { $lt: ['$promedio', '$promedio_mes_anterior'] }, then: 'baja' } ], default: 'estable' } } } },
    { $sort: { mes: 1 } }
  ];
}

// ============================================================================ RFC3
// Tabla comparativa de los conductores de una universidad frente al promedio de su zona.
function pipelineRFC3(universidad) {
  return [
    { $match: { estado: { $in: VISIBLES } } },
    // 1. Indicadores por conductor (de TODAS las universidades, para poder sacar el promedio zonal)
    { $group: {
        _id: '$conductor.id',
        nombre: { $first: '$conductor.nombre' },
        universidad: { $first: '$conductor.universidad' },
        zona: { $first: '$conductor.zona_origen' },
        suma: { $sum: '$calificacion' },
        total_resenas: { $sum: 1 },
        con_respuesta: { $sum: { $cond: [{ $eq: [{ $type: '$respuesta' }, 'object'] }, 1, 0] } } } },
    // 2. Promedio zonal = suma de calificaciones de la zona / reseñas de la zona
    { $setWindowFields: {
        partitionBy: '$zona',
        output: {
          suma_zona: { $sum: '$suma', window: { documents: ['unbounded', 'unbounded'] } },
          total_zona: { $sum: '$total_resenas', window: { documents: ['unbounded', 'unbounded'] } } } } },
    // 3. Ahora sí se filtra la universidad pedida
    { $match: { universidad: universidad } },
    { $project: {
        _id: 0, conductor_id: '$_id', nombre: 1, zona: 1, total_resenas: 1,
        calificacion_promedio: { $round: [{ $divide: ['$suma', '$total_resenas'] }, 2] },
        pct_con_respuesta: { $round: [{ $multiply: [{ $divide: ['$con_respuesta', '$total_resenas'] }, 100] }, 1] },
        promedio_zonal: { $round: [{ $divide: ['$suma_zona', '$total_zona'] }, 2] } } },
    { $addFields: {
        diferencia_vs_zona: { $round: [{ $subtract: ['$calificacion_promedio', '$promedio_zonal'] }, 2] },
        debajo_promedio_zonal: { $lt: ['$calificacion_promedio', '$promedio_zonal'] } } },
    { $sort: { calificacion_promedio: -1 } }
  ];
}

// ============================================================================ RFA1
// Tablero de reputación de un conductor, filtrable por rango de fechas.
function pipelineRFA1(conductorId, fechaIni, fechaFin) {
  const esVisible = { $in: ['$estado', VISIBLES] };
  return [
    { $match: { 'conductor.id': conductorId, fecha_creacion: { $gte: fechaIni, $lt: fechaFin } } },
    { $facet: {
        indicadores: [
          { $group: {
              _id: null,
              total_recibidas: { $sum: 1 },
              visibles: { $sum: { $cond: [esVisible, 1, 0] } },
              eliminadas: { $sum: { $cond: [{ $eq: ['$estado', 'eliminada'] }, 1, 0] } },
              destacadas: { $sum: { $cond: [{ $eq: ['$estado', 'destacada'] }, 1, 0] } },
              promedio: { $avg: { $cond: [esVisible, '$calificacion', null] } },
              respondidas: { $sum: { $cond: [{ $and: [esVisible, { $eq: [{ $type: '$respuesta' }, 'object'] }] }, 1, 0] } } } },
          { $project: {
              _id: 0, total_recibidas: 1, visibles: 1, eliminadas: 1, destacadas: 1,
              calificacion_promedio: { $round: ['$promedio', 2] },
              pct_respondidas: { $cond: [{ $eq: ['$visibles', 0] }, 0,
                { $round: [{ $multiply: [{ $divide: ['$respondidas', '$visibles'] }, 100] }, 1] }] } } }
        ],
        eliminadas_por: [
          { $match: { estado: 'eliminada' } },
          { $group: { _id: '$eliminada_por', cantidad: { $sum: 1 } } },
          { $project: { _id: 0, eliminada_por: '$_id', cantidad: 1 } }
        ],
        evolucion_mensual: [
          { $match: { estado: { $in: VISIBLES } } },
          { $group: {
              _id: { $dateToString: { format: '%Y-%m', date: '$fecha_creacion' } },
              promedio: { $avg: '$calificacion' }, total: { $sum: 1 } } },
          { $sort: { _id: 1 } },
          { $project: { _id: 0, mes: '$_id', calificacion_promedio: { $round: ['$promedio', 2] }, total: 1 } }
        ],
        distribucion_estrellas: [
          { $match: { estado: { $in: VISIBLES } } },
          { $group: { _id: '$calificacion', cantidad: { $sum: 1 } } },
          { $sort: { _id: -1 } },
          { $project: { _id: 0, estrellas: '$_id', cantidad: 1 } }
        ]
    } }
  ];
}

// ============================================================================ RFA2
// Tablero de reputación de un pasajero: lo que escribió (resenas) y lo que recibió (calificaciones).
function pipelineRFA2(pasajeroId, fechaIni, fechaFin) {
  return [
    { $match: { 'pasajero.id': pasajeroId, fecha_creacion: { $gte: fechaIni, $lt: fechaFin } } },
    { $project: {
        _id: 0, origen: 'escrita', calificacion: 1,
        visible: { $in: ['$estado', VISIBLES] },
        con_respuesta: { $eq: [{ $type: '$respuesta' }, 'object'] } } },
    { $unionWith: {
        coll: 'calificaciones',
        pipeline: [
          { $match: { 'pasajero.id': pasajeroId, fecha_creacion: { $gte: fechaIni, $lt: fechaFin } } },
          { $project: { _id: 0, origen: 'recibida', calificacion: '$puntuacion' } }
        ] } },
    { $group: {
        _id: null,
        total_resenas_escritas: { $sum: { $cond: [{ $eq: ['$origen', 'escrita'] }, 1, 0] } },
        resenas_vigentes: { $sum: { $cond: [{ $and: [{ $eq: ['$origen', 'escrita'] }, '$visible'] }, 1, 0] } },
        promedio_otorgado: { $avg: { $cond: [{ $and: [{ $eq: ['$origen', 'escrita'] }, '$visible'] }, '$calificacion', null] } },
        resenas_con_respuesta: { $sum: { $cond: [{ $and: [{ $eq: ['$origen', 'escrita'] }, '$con_respuesta'] }, 1, 0] } },
        calificaciones_recibidas: { $sum: { $cond: [{ $eq: ['$origen', 'recibida'] }, 1, 0] } },
        promedio_recibido: { $avg: { $cond: [{ $eq: ['$origen', 'recibida'] }, '$calificacion', null] } } } },
    { $project: {
        _id: 0, total_resenas_escritas: 1, resenas_vigentes: 1, resenas_con_respuesta: 1, calificaciones_recibidas: 1,
        promedio_otorgado: { $round: ['$promedio_otorgado', 2] },
        promedio_recibido: { $round: ['$promedio_recibido', 2] } } }
  ];
}

// ============================================================================ Ejecución con parámetros de prueba
const P = {
  fechaIni: new Date('2026-01-01T00:00:00Z'),
  fechaFin: new Date('2027-01-01T00:00:00Z'),
  zona: null,                                   // p. ej. 'Chapinero' para filtrar RFC1
  conductor: 1010000001,                        // Julian Rojas Perez
  anio: 2026,
  universidad: 'Universidad de los Andes',
  pasajero: 1020000001                          // Camila Torres Gómez
};

print('\n===== RFC1 - Top 10 conductores (' + P.fechaIni.toISOString().slice(0, 10) + ' a ' + P.fechaFin.toISOString().slice(0, 10) + ', zona: ' + (P.zona || 'todas') + ')');
printjson(wheels.resenas.aggregate(pipelineRFC1(P.fechaIni, P.fechaFin, P.zona)).toArray());

print('\n===== RFC1 - filtrado por zona Chapinero');
printjson(wheels.resenas.aggregate(pipelineRFC1(P.fechaIni, P.fechaFin, 'Chapinero')).toArray());

print('\n===== RFC2 - Evolución mensual del conductor ' + P.conductor + ' en ' + P.anio);
printjson(wheels.resenas.aggregate(pipelineRFC2(P.conductor, P.anio)).toArray());

print('\n===== RFC3 - Conductores de ' + P.universidad);
printjson(wheels.resenas.aggregate(pipelineRFC3(P.universidad)).toArray());

print('\n===== RFA1 - Tablero del conductor ' + P.conductor);
printjson(wheels.resenas.aggregate(pipelineRFA1(P.conductor, P.fechaIni, P.fechaFin)).toArray());

print('\n===== RFA2 - Tablero del pasajero ' + P.pasajero);
printjson(wheels.resenas.aggregate(pipelineRFA2(P.pasajero, P.fechaIni, P.fechaFin)).toArray());
