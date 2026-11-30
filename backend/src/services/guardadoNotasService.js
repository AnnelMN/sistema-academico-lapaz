const { recalcularNotas } = require('./calificacionService');
const { accionDe, registrarCambios } = require('./auditoriaService');

// ════════════════════════════════════════════════════════════════════
// Escritura de calificaciones de casillas y autoevaluaciones, COMPARTIDA por el
// registro habitual (PUT /api/notas/calificaciones) y la importación del Excel
// institucional: misma escritura en lote, mismo recálculo y misma auditoría.
// Los datos deben llegar YA VALIDADOS (casillas de la materia y del trimestre,
// estudiantes activos del curso, enteros en la escala de cada dimensión).
// ════════════════════════════════════════════════════════════════════

/**
 * tx: transacción en curso.
 * calificaciones: [{ estudianteId, casillaId, valor }]  (valor null = borrar; 'NP' = no presentó → 0)
 * autoPorEstudiante: Map(estudianteId → valor | null)
 * afectados: ids de los estudiantes que aparecen en los cambios
 * origen: opcional ('EXCEL'); queda en la auditoría junto al valor nuevo
 * Devuelve el resultado de recalcularNotas (Map estudianteId → nota calculada).
 */
async function escribirCalificaciones(tx, {
  materiaProgramadaId, trimestre, programacion, usuarioId,
  calificaciones, autoPorEstudiante, afectados, origen = null,
}) {
  // Valores anteriores, para la auditoría (quién cambió qué y desde qué valor)
  const [previas, notasPrevias] = await Promise.all([
    calificaciones.length
      ? tx.calificacionCasilla.findMany({
        where: { casillaId: { in: [...new Set(calificaciones.map((c) => c.casillaId))] }, estudianteId: { in: afectados } },
        select: { casillaId: true, estudianteId: true, valor: true, noPresentado: true },
      })
      : [],
    autoPorEstudiante.size
      ? tx.nota.findMany({
        where: { materiaProgramadaId, trimestre, estudianteId: { in: [...autoPorEstudiante.keys()] } },
        select: { estudianteId: true, autoevaluacion: true },
      })
      : [],
  ]);
  const valorPrevio = new Map(previas.map((p) => [`${p.estudianteId}|${p.casillaId}`, p.noPresentado ? 'NP' : p.valor]));
  const autoPrevias = new Map(notasPrevias.map((n) => [n.estudianteId, n.autoevaluacion]));
  const extra = origen ? { origen } : {};

  const cambios = [];
  const aGuardar = [];
  const aBorrar = [];
  for (const c of calificaciones) {
    const anterior = valorPrevio.get(`${c.estudianteId}|${c.casillaId}`) ?? null;
    if (anterior === c.valor) continue;
    if (c.valor === null) aBorrar.push(c);
    else aGuardar.push(c);
    cambios.push({
      entidad: 'CALIFICACION_CASILLA', accion: accionDe(anterior, c.valor), entidadId: c.casillaId,
      materiaProgramadaId, estudianteId: c.estudianteId, usuarioId,
      valorAnterior: anterior === null ? null : { valor: anterior, trimestre },
      valorNuevo: c.valor === null ? null : { valor: c.valor, trimestre, ...extra },
    });
  }
  for (const [estudianteId, valor] of autoPorEstudiante) {
    const anterior = autoPrevias.get(estudianteId) ?? null;
    if (anterior === valor) continue;
    cambios.push({
      entidad: 'AUTOEVALUACION', accion: accionDe(anterior, valor),
      materiaProgramadaId, estudianteId, usuarioId,
      valorAnterior: anterior === null ? null : { valor: anterior, trimestre },
      valorNuevo: valor === null ? null : { valor, trimestre, ...extra },
    });
  }

  // Todas las casillas en 1 o 2 consultas (antes, una por casilla: muy lento con la BD remota)
  if (aBorrar.length) {
    await tx.calificacionCasilla.deleteMany({
      where: { OR: aBorrar.map((c) => ({ casillaId: c.casillaId, estudianteId: c.estudianteId })) },
    });
  }
  if (aGuardar.length) {
    await tx.$executeRaw`
      INSERT INTO calificaciones_casilla (id, "casillaId", "estudianteId", valor, "noPresentado", "registradoPorId", "creadoEn", "actualizadoEn")
      SELECT gen_random_uuid()::text, t.c, t.e, t.v, t.np, ${usuarioId}, now(), now()
      FROM unnest(${aGuardar.map((c) => c.casillaId)}::text[], ${aGuardar.map((c) => c.estudianteId)}::text[],
        ${aGuardar.map((c) => (c.valor === 'NP' ? 0 : c.valor))}::int[], ${aGuardar.map((c) => c.valor === 'NP')}::boolean[]) AS t(c, e, v, np)
      ON CONFLICT ("casillaId", "estudianteId") DO UPDATE SET
        valor = EXCLUDED.valor, "noPresentado" = EXCLUDED."noPresentado",
        "registradoPorId" = EXCLUDED."registradoPorId", "actualizadoEn" = now()`;
  }
  // Se recalcula a TODO el curso: calificar por primera vez una casilla hace
  // que cuente también para quienes aún no tienen nota en ella (quedan pendientes).
  const resultados = await recalcularNotas(materiaProgramadaId, trimestre, {
    autoevaluaciones: autoPorEstudiante,
    cliente: tx,
    programacion,
  });
  await registrarCambios(tx, cambios);
  return { resultados, cambios: cambios.length };
}

module.exports = { escribirCalificaciones };
