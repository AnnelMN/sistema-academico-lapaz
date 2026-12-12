const prisma = require('../lib/prisma');

// Indicadores calculados EN LA BASE DE DATOS (con 1.156 estudiantes la asistencia de
// una gestión supera las 800.000 filas: nunca se cargan en memoria).

/**
 * Asistencia de una gestión en fechas lectivas: lunes a viernes dentro de un trimestre
 * configurado (o, sin trimestres configurados, solo se descartan los fines de semana).
 * Licencia y atraso cuentan como asistió; solo la falta resta.
 * Filtros opcionales: trimestre, cursoId, materiaId. Devuelve { total, asistio, porcentaje }.
 */
async function asistenciaMedia({ gestion, trimestre = null, cursoId = null, materiaId = null }, db = prisma) {
  const periodos = await db.periodoTrimestral.findMany({
    where: { gestion, ...(trimestre ? { trimestre } : {}) },
    select: { fechaInicio: true, fechaFin: true },
  });
  // Se pidió un trimestre sin fechas configuradas: no hay asistencia que medir
  if (trimestre && !periodos.length) return { total: 0, asistio: 0, porcentaje: null };
  const inicios = periodos.map((p) => p.fechaInicio.toISOString().slice(0, 10));
  const fines = periodos.map((p) => p.fechaFin.toISOString().slice(0, 10));
  const [fila] = await db.$queryRaw`
    SELECT count(*)::int AS total, count(*) FILTER (WHERE a.estado <> 'AUSENTE')::int AS asistio
    FROM asistencias a
    JOIN materias_programadas mp ON mp.id = a."materiaProgramadaId"
    WHERE mp.gestion = ${gestion}
      AND (${cursoId}::text IS NULL OR mp."cursoId" = ${cursoId}::text)
      AND (${materiaId}::text IS NULL OR mp."materiaId" = ${materiaId}::text)
      AND extract(isodow FROM a.fecha) BETWEEN 1 AND 5
      AND (cardinality(${inicios}::date[]) = 0 OR EXISTS (
        SELECT 1 FROM unnest(${inicios}::date[], ${fines}::date[]) AS r(inicio, fin)
        WHERE a.fecha::date BETWEEN r.inicio AND r.fin))`;
  return { ...fila, porcentaje: fila.total ? (fila.asistio * 100) / fila.total : null };
}

module.exports = { asistenciaMedia };
