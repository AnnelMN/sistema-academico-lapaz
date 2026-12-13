// Gestiones (años) con asignaciones y la gestión actual. Los selectores cargan UNA
// gestión a la vez: con el paso de los años el colegio acumula miles de asignaciones.
const { gestionActual } = require('../services/horarioService');

// Lee ?gestion=AAAA; undefined si no viene. Si no es válida lanza lo que devuelva
// `crearError(mensaje)` (o devuelve null cuando crearError devuelve null).
function leerGestionOpcional(valor, crearError) {
  if (valor === undefined || valor === '') return undefined;
  const g = Number(valor);
  if (!Number.isInteger(g) || g < 2000 || g > 2100) {
    const error = crearError('La gestión no es válida');
    if (error === null) return null;
    throw error;
  }
  return g;
}

async function gestionesConAsignaciones(db, where = {}) {
  const filas = await db.materiaProgramada.findMany({
    where, distinct: ['gestion'], select: { gestion: true }, orderBy: { gestion: 'desc' },
  });
  return { gestiones: filas.map((f) => f.gestion), actual: await gestionActual() };
}

module.exports = { leerGestionOpcional, gestionesConAsignaciones };
