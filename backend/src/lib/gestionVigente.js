const prisma = require('./prisma');

// ════════════════════════════════════════════════════════════════════
// Gestión académica VIGENTE (tabla gestiones_academicas, prisma/sql/018).
// Antes el sistema usaba el año del calendario; ahora la gestión la abre, activa
// y finaliza el Director:
//   · ACTIVA       → la que usan todos los roles (solo una a la vez).
//   · PLANIFICADA  → creada y en preparación (asignaciones y horarios), aún sin clases.
//   · FINALIZADA   → historial de solo lectura.
// La vigente es la ACTIVA; si no hay (entre el cierre de una y la activación de la
// siguiente), la PLANIFICADA más reciente; si tampoco, la última que exista.
// Se guarda en memoria 10 s para no consultar la BD en cada pedido; cualquier
// cambio de estado llama a invalidarGestiones().
// ════════════════════════════════════════════════════════════════════

const DURACION_CACHE_MS = 10_000;
let cache = null;

const anioCalendario = () => Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz', year: 'numeric' }).format(new Date()));

async function leerGestiones(db = prisma) {
  const usarCache = db === prisma;
  if (usarCache && cache && cache.expira > Date.now()) return cache.filas;
  // Clientes simulados de las pruebas unitarias pueden no tener la tabla
  const filas = db.gestionAcademica
    ? await db.gestionAcademica.findMany({ orderBy: { anio: 'desc' }, select: { anio: true, estado: true } })
    : [];
  if (usarCache) cache = { filas, expira: Date.now() + DURACION_CACHE_MS };
  return filas;
}

function invalidarGestiones() {
  cache = null;
}

/** { anio, estado } de la gestión vigente (sin gestiones registradas: el año calendario). */
async function gestionVigente(db = prisma) {
  const filas = await leerGestiones(db);
  const g = filas.find((f) => f.estado === 'ACTIVA') || filas.find((f) => f.estado === 'PLANIFICADA') || filas[0];
  return g ? { anio: g.anio, estado: g.estado } : { anio: anioCalendario(), estado: 'ACTIVA' };
}

const anioVigente = async (db = prisma) => (await gestionVigente(db)).anio;

/** Estado de una gestión: 'ACTIVA' | 'PLANIFICADA' | 'FINALIZADA' | null (no registrada). */
async function estadoGestion(anio, db = prisma) {
  const filas = await leerGestiones(db);
  if (filas.length === 0) return 'ACTIVA'; // instalación sin la tabla poblada: como antes
  return filas.find((f) => f.anio === Number(anio))?.estado ?? null;
}

/** ¿Se pueden modificar sus datos? Solo una gestión ACTIVA o PLANIFICADA (nunca una FINALIZADA). */
async function gestionEditable(anio, db = prisma) {
  const estado = await estadoGestion(anio, db);
  return estado === 'ACTIVA' || estado === 'PLANIFICADA';
}

const MENSAJE_SOLO_LECTURA = (anio) => `La gestión ${anio} está finalizada: sus registros se conservan como historial de solo lectura.`;

module.exports = {
  leerGestiones, invalidarGestiones, gestionVigente, anioVigente, estadoGestion, gestionEditable, anioCalendario, MENSAJE_SOLO_LECTURA,
};
