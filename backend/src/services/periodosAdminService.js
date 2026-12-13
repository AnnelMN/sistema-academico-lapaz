const prisma = require('../lib/prisma');
const { hoyLaPaz, esFechaISOValida } = require('./periodoService');
const { registrarCambios } = require('./auditoriaService');
const { esDiaHabil } = require('../lib/fechasLectivas');
const { leerGestiones, anioCalendario } = require('../lib/gestionVigente');

// ════════════════════════════════════════════════════════════════════
// Gestión de trimestres (solo DIRECTOR). Las fechas de periodos_trimestrales son
// la ÚNICA fuente del trimestre activo: notas, asistencia, reportes, correos y la
// predicción las leen en cada consulta, así que al guardarlas todo queda
// sincronizado. Lo único guardado que depende de ellas es el resumen de notas
// (la casilla de asistencia de SER usa las clases de cada trimestre): se recalcula.
//
// Reglas:
//   · Tres trimestres por gestión, dentro de ese año, en orden y SIN superponerse.
//   · Cada gestión académica (018) tiene sus propios trimestres. Solo se editan los
//     de una gestión ACTIVA o PLANIFICADA; una FINALIZADA es de solo lectura.
//   · Nunca se borra nada: notas, casillas y asistencias se conservan. Si el cambio
//     deja asistencias fuera de todo trimestre o las pasa a otro, se avisa antes y
//     hay que confirmar.
//   · Cada cambio queda en la auditoría (entidad PERIODO_TRIMESTRAL).
// ════════════════════════════════════════════════════════════════════

class ErrorPeriodos extends Error {
  constructor(status, mensaje, extra = {}) {
    super(mensaje);
    this.status = status;
    this.extra = extra;
  }
}

const aISO = (f) => new Date(f).toISOString().slice(0, 10);

// Gestión vigente y estado de cada gestión (tabla gestiones_academicas). Sin la
// tabla poblada (BD simulada de las pruebas) se usa el año calendario, como antes.
async function estadoGestiones(db) {
  const filas = await leerGestiones(db);
  if (!filas.length) {
    const actual = anioCalendario();
    return { filas, actual, editable: (g) => g >= actual, estado: (g) => (g >= actual ? 'ACTIVA' : 'FINALIZADA') };
  }
  const vigente = filas.find((f) => f.estado === 'ACTIVA') || filas.find((f) => f.estado === 'PLANIFICADA') || filas[0];
  const estado = (g) => filas.find((f) => f.anio === g)?.estado ?? null;
  return { filas, actual: vigente.anio, estado, editable: (g) => ['ACTIVA', 'PLANIFICADA'].includes(estado(g)) };
}
const NOMBRE = { 1: 'Primer trimestre', 2: 'Segundo trimestre', 3: 'Tercer trimestre' };

// ¿Tiene el rango al menos un día de lunes a viernes?
function tieneDiaHabil(inicio, fin) {
  for (let d = new Date(`${inicio}T12:00:00Z`); aISO(d) <= fin; d.setUTCDate(d.getUTCDate() + 1)) {
    if (esDiaHabil(d)) return true;
  }
  return false;
}

/**
 * Valida los 3 trimestres de una gestión. lista: [{ trimestre, fechaInicio, fechaFin }]
 * Devuelve la lista normalizada y ordenada o lanza ErrorPeriodos(400).
 */
function validarPeriodos(gestion, lista) {
  if (!Number.isInteger(gestion) || gestion < 2000 || gestion > 2100) throw new ErrorPeriodos(400, 'Gestión no válida');
  if (!Array.isArray(lista) || lista.length !== 3) throw new ErrorPeriodos(400, 'Se deben enviar los tres trimestres');
  const periodos = lista.map((p) => ({
    trimestre: Number(p?.trimestre),
    fechaInicio: String(p?.fechaInicio || ''),
    fechaFin: String(p?.fechaFin || ''),
  })).sort((a, b) => a.trimestre - b.trimestre);
  if (periodos.map((p) => p.trimestre).join() !== '1,2,3') throw new ErrorPeriodos(400, 'Se deben enviar los trimestres 1, 2 y 3');

  for (const p of periodos) {
    const nombre = NOMBRE[p.trimestre];
    if (!esFechaISOValida(p.fechaInicio) || !esFechaISOValida(p.fechaFin)) throw new ErrorPeriodos(400, `${nombre}: las fechas no son válidas`);
    if (!p.fechaInicio.startsWith(`${gestion}-`) || !p.fechaFin.startsWith(`${gestion}-`)) {
      throw new ErrorPeriodos(400, `${nombre}: las fechas deben estar dentro de la gestión ${gestion}`);
    }
    if (p.fechaInicio > p.fechaFin) throw new ErrorPeriodos(400, `${nombre}: la fecha de inicio es posterior a la de finalización`);
    if (!tieneDiaHabil(p.fechaInicio, p.fechaFin)) throw new ErrorPeriodos(400, `${nombre}: debe incluir al menos un día de lunes a viernes`);
  }
  for (let i = 1; i < 3; i += 1) {
    if (periodos[i].fechaInicio <= periodos[i - 1].fechaFin) {
      throw new ErrorPeriodos(400, `${NOMBRE[i + 1]} empieza antes de que termine el ${NOMBRE[i].toLowerCase()}: las fechas no pueden superponerse`);
    }
  }
  return periodos;
}

// Trimestre al que pertenece una fecha con una lista de periodos (o null)
const trimestreDe = (dia, periodos) => periodos.find((p) => dia >= p.fechaInicio && dia <= p.fechaFin)?.trimestre ?? null;

/**
 * Qué cambia con las fechas nuevas (sin guardar nada): asistencias registradas que
 * quedarían fuera de todo trimestre o pasarían a otro trimestre.
 */
async function impactoCambio(db, gestion, nuevos) {
  const actuales = (await db.periodoTrimestral.findMany({ where: { gestion } }))
    .map((p) => ({ trimestre: p.trimestre, fechaInicio: aISO(p.fechaInicio), fechaFin: aISO(p.fechaFin) }));
  const porFecha = await db.asistencia.groupBy({
    by: ['fecha'],
    where: { fecha: { gte: new Date(`${gestion}-01-01T00:00:00Z`), lte: new Date(`${gestion}-12-31T23:59:59Z`) } },
    _count: { _all: true },
  });
  let quedanFuera = 0;
  let cambianDeTrimestre = 0;
  const diasFuera = [];
  for (const g of porFecha) {
    const dia = aISO(g.fecha);
    if (!esDiaHabil(g.fecha)) continue; // fines de semana: ya no cuentan
    const antes = trimestreDe(dia, actuales);
    const despues = trimestreDe(dia, nuevos);
    if (antes === despues) continue;
    if (despues === null) { quedanFuera += g._count._all; diasFuera.push(dia); } else if (antes !== null) cambianDeTrimestre += g._count._all;
  }
  return { quedanFuera, cambianDeTrimestre, diasFuera: diasFuera.sort().slice(0, 10), hayCambios: quedanFuera + cambianDeTrimestre > 0 };
}

// Lista de gestiones con sus trimestres (para la pantalla)
async function listarPeriodos(db = prisma) {
  const [periodos, info] = await Promise.all([
    db.periodoTrimestral.findMany({ orderBy: [{ gestion: 'desc' }, { trimestre: 'asc' }] }),
    estadoGestiones(db),
  ]);
  const actual = info.actual;
  const gestiones = new Map(info.filas.map((f) => [f.anio, []]));
  for (const p of periodos) {
    if (!gestiones.has(p.gestion)) gestiones.set(p.gestion, []);
    gestiones.get(p.gestion).push({ trimestre: p.trimestre, fechaInicio: aISO(p.fechaInicio), fechaFin: aISO(p.fechaFin), actualizadoEn: p.actualizadoEn });
  }
  if (!gestiones.has(actual)) gestiones.set(actual, []);
  const hoy = hoyLaPaz();
  return {
    hoy,
    gestionActual: actual,
    gestiones: [...gestiones].sort((a, b) => b[0] - a[0]).map(([gestion, lista]) => ({
      gestion,
      estado: info.estado(gestion),
      editable: info.editable(gestion),
      trimestres: lista,
      // Solo una gestión ACTIVA tiene trimestre en curso
      activo: info.estado(gestion) === 'ACTIVA' ? (lista.find((p) => hoy >= p.fechaInicio && hoy <= p.fechaFin)?.trimestre ?? null) : null,
    })),
  };
}

/**
 * Guarda los 3 trimestres de una gestión. Si el cambio mueve asistencias de
 * trimestre o las deja fuera, exige confirmar (409 con el detalle).
 * Devuelve { periodos, impacto, recalcular: [ { materiaProgramadaId, trimestre } ] }.
 */
async function guardarPeriodos({ gestion, trimestres, confirmar = false, usuarioId }, db = prisma) {
  const info = await estadoGestiones(db);
  if (!info.editable(gestion)) {
    throw new ErrorPeriodos(403, info.estado(gestion) === null
      ? `La gestión ${gestion} no existe: créela en Ajustes → Gestiones académicas`
      : `La gestión ${gestion} está finalizada: sus trimestres se conservan como historial y no se pueden modificar`);
  }
  const nuevos = validarPeriodos(gestion, trimestres);
  const impacto = await impactoCambio(db, gestion, nuevos);
  if (impacto.hayCambios && !confirmar) {
    throw new ErrorPeriodos(409, 'El cambio de fechas afecta asistencias ya registradas. Revise el detalle y confirme para guardar.', { impacto });
  }

  const anteriores = new Map((await db.periodoTrimestral.findMany({ where: { gestion } }))
    .map((p) => [p.trimestre, { fechaInicio: aISO(p.fechaInicio), fechaFin: aISO(p.fechaFin) }]));
  const cambiados = nuevos.filter((p) => {
    const a = anteriores.get(p.trimestre);
    return !a || a.fechaInicio !== p.fechaInicio || a.fechaFin !== p.fechaFin;
  });
  if (!cambiados.length) return { periodos: nuevos, impacto, cambiados: [] };

  await db.$transaction(async (tx) => {
    // Para no chocar con el índice único ni dejar superposiciones a medias, se
    // actualizan todos dentro de la misma transacción
    for (const p of cambiados) {
      await tx.periodoTrimestral.upsert({
        where: { gestion_trimestre: { gestion, trimestre: p.trimestre } },
        create: { gestion, trimestre: p.trimestre, fechaInicio: new Date(`${p.fechaInicio}T00:00:00Z`), fechaFin: new Date(`${p.fechaFin}T00:00:00Z`) },
        update: { fechaInicio: new Date(`${p.fechaInicio}T00:00:00Z`), fechaFin: new Date(`${p.fechaFin}T00:00:00Z`) },
      });
    }
    await registrarCambios(tx, cambiados.map((p) => {
      const a = anteriores.get(p.trimestre);
      return {
        entidad: 'PERIODO_TRIMESTRAL', accion: a ? 'MODIFICAR' : 'CREAR', usuarioId,
        valorAnterior: a ? { gestion, trimestre: p.trimestre, ...a } : null,
        valorNuevo: { gestion, trimestre: p.trimestre, fechaInicio: p.fechaInicio, fechaFin: p.fechaFin },
      };
    }));
  });
  return { periodos: nuevos, impacto, cambiados: cambiados.map((p) => p.trimestre) };
}

module.exports = { ErrorPeriodos, validarPeriodos, impactoCambio, listarPeriodos, guardarPeriodos, _internos: { trimestreDe, tieneDiaHabil } };
