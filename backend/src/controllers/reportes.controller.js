const prisma = require('../lib/prisma');
const { esIdConFormato } = require('../lib/acceso');
const { iaHabilitada, PREDICCION_NO_DISPONIBLE } = require('../services/iaService');
const { idsUltimasPredicciones } = require('../services/prediccionesService');
const { asistenciaMedia } = require('../services/indicadoresService');

// ════════════════════════════════════════════════════════════════════
// GET /api/reportes/consolidado?gestion=&trimestre=&cursoId=&materiaId=[&exportar=1]
// Reporte consolidado del Director. Los totales se calculan EN LA BASE DE DATOS
// (con 1.156 estudiantes la asistencia de una gestión supera las 800.000 filas:
// antes se cargaban todas en memoria).
//
// Reglas (iguales en todas las cifras del reporte):
// - Curso y materia salen de la ASIGNACIÓN (materia programada) de cada nota, también
//   al agrupar, así que coinciden con los filtros y con gestiones pasadas.
// - Promedios y aprobados solo con notas COMPLETAS; las pendientes se cuentan aparte.
// - Asistencia: solo fechas lectivas (lunes a viernes dentro de un trimestre) y, si se
//   filtra un trimestre, solo las de ese trimestre. Licencia y atraso cuentan como asistió.
// - «Riesgo alto» cuenta ESTUDIANTES distintos (antes, en las tablas, contaba notas).
// ════════════════════════════════════════════════════════════════════

class ErrorReporte extends Error {
  constructor(mensaje) { super(mensaje); this.status = 400; }
}

function leerFiltros(query, gestionPorDefecto) {
  const gestion = query.gestion ? Number(query.gestion) : gestionPorDefecto;
  if (!Number.isInteger(gestion) || gestion < 2000 || gestion > 2100) throw new ErrorReporte('Gestión no válida');
  const trimestre = query.trimestre ? Number(query.trimestre) : null;
  if (trimestre !== null && ![1, 2, 3].includes(trimestre)) throw new ErrorReporte('El trimestre debe ser 1, 2 o 3');
  const cursoId = query.cursoId || null;
  if (cursoId && !esIdConFormato(cursoId)) throw new ErrorReporte('Curso no válido');
  const materiaId = query.materiaId || null;
  if (materiaId && !esIdConFormato(materiaId)) throw new ErrorReporte('Materia no válida');
  return { gestion, trimestre, cursoId, materiaId };
}

const redondear2 = (v) => (v === null || v === undefined ? 0 : Math.round(Number(v) * 100) / 100);

async function resumenNotas(f, umbral) {
  const [fila] = await prisma.$queryRaw`
    SELECT count(*) FILTER (WHERE n.total IS NOT NULL)::int AS completas,
           count(*) FILTER (WHERE n.total IS NULL)::int AS pendientes,
           avg(n.total)::float AS promedio,
           count(*) FILTER (WHERE n.total >= ${umbral})::int AS aprobados,
           count(DISTINCT n."estudianteId")::int AS estudiantes
    FROM notas n
    JOIN materias_programadas mp ON mp.id = n."materiaProgramadaId"
    WHERE mp.gestion = ${f.gestion}
      AND (${f.trimestre}::int IS NULL OR n.trimestre = ${f.trimestre}::int)
      AND (${f.cursoId}::text IS NULL OR mp."cursoId" = ${f.cursoId}::text)
      AND (${f.materiaId}::text IS NULL OR mp."materiaId" = ${f.materiaId}::text)`;
  return fila;
}

// Agrupado por curso o por materia, solo notas completas
async function agrupado(f, umbral, por, riesgoIds) {
  const riesgo = [...riesgoIds];
  const filas = por === 'curso'
    ? await prisma.$queryRaw`
      SELECT c.id, (c.nivel || '° ' || c.paralelo) AS label, c.nivel, c.paralelo,
             count(DISTINCT n."estudianteId")::int AS estudiantes,
             count(*)::int AS notas, avg(n.total)::float AS promedio,
             count(*) FILTER (WHERE n.total >= ${umbral})::int AS aprobados,
             count(DISTINCT n."estudianteId") FILTER (WHERE n."estudianteId" = ANY(${riesgo}::text[]))::int AS "riesgoAlto"
      FROM notas n
      JOIN materias_programadas mp ON mp.id = n."materiaProgramadaId"
      JOIN cursos c ON c.id = mp."cursoId"
      WHERE n.total IS NOT NULL AND mp.gestion = ${f.gestion}
        AND (${f.trimestre}::int IS NULL OR n.trimestre = ${f.trimestre}::int)
        AND (${f.cursoId}::text IS NULL OR mp."cursoId" = ${f.cursoId}::text)
        AND (${f.materiaId}::text IS NULL OR mp."materiaId" = ${f.materiaId}::text)
      GROUP BY c.id, c.nivel, c.paralelo
      ORDER BY c.nivel, c.paralelo`
    : await prisma.$queryRaw`
      SELECT m.id, m.nombre AS label,
             count(DISTINCT n."estudianteId")::int AS estudiantes,
             count(*)::int AS notas, avg(n.total)::float AS promedio,
             count(*) FILTER (WHERE n.total >= ${umbral})::int AS aprobados,
             count(DISTINCT n."estudianteId") FILTER (WHERE n."estudianteId" = ANY(${riesgo}::text[]))::int AS "riesgoAlto"
      FROM notas n
      JOIN materias_programadas mp ON mp.id = n."materiaProgramadaId"
      JOIN materias m ON m.id = mp."materiaId"
      WHERE n.total IS NOT NULL AND mp.gestion = ${f.gestion}
        AND (${f.trimestre}::int IS NULL OR n.trimestre = ${f.trimestre}::int)
        AND (${f.cursoId}::text IS NULL OR mp."cursoId" = ${f.cursoId}::text)
        AND (${f.materiaId}::text IS NULL OR mp."materiaId" = ${f.materiaId}::text)
      GROUP BY m.id, m.nombre
      ORDER BY m.nombre`;
  return filas.map((g) => ({
    id: g.id,
    label: g.label,
    estudiantes: g.estudiantes,
    notasRegistradas: g.notas,
    promedio: redondear2(g.promedio),
    aprobados: g.aprobados,
    reprobados: g.notas - g.aprobados,
    riesgoAlto: g.riesgoAlto,
  }));
}

const getReporteConsolidado = async (req, res) => {
  try {
    const config = await prisma.configuracion.findFirst({ select: { umbralAprobacion: true, gestionActual: true } });
    const umbralAprobacion = config?.umbralAprobacion || 51;
    const f = leerFiltros(req.query, config?.gestionActual || new Date().getFullYear());

    const whereNotas = {
      ...(f.trimestre ? { trimestre: f.trimestre } : {}),
      materiaProgramada: {
        gestion: f.gestion,
        ...(f.cursoId ? { cursoId: f.cursoId } : {}),
        ...(f.materiaId ? { materiaId: f.materiaId } : {}),
      },
    };

    // Riesgo alto: última predicción (modelo vigente) de cada estudiante del filtro
    const prediccionesDisponibles = iaHabilitada();
    let riesgoAltoIds = new Set();
    if (prediccionesDisponibles) {
      const estudiantes = await prisma.nota.findMany({ where: whereNotas, distinct: ['estudianteId'], select: { estudianteId: true } });
      const ids = estudiantes.map((e) => e.estudianteId);
      if (ids.length) {
        const ultimas = await prisma.prediccionRiesgo.findMany({
          where: {
            id: { in: await idsUltimasPredicciones({ estudianteId: { in: ids }, ...(f.trimestre ? { trimestre: f.trimestre } : {}) }) },
            nivelRiesgo: 'RIESGO_ALTO',
          },
          select: { estudianteId: true },
        });
        riesgoAltoIds = new Set(ultimas.map((p) => p.estudianteId));
      }
    }

    const [notas, porCurso, porMateria, asistencia] = await Promise.all([
      resumenNotas(f, umbralAprobacion),
      agrupado(f, umbralAprobacion, 'curso', riesgoAltoIds),
      agrupado(f, umbralAprobacion, 'materia', riesgoAltoIds),
      asistenciaMedia(f),
    ]);

    const conRiesgo = (filas) => filas.map((g) => ({ ...g, riesgoAlto: prediccionesDisponibles ? g.riesgoAlto : null }));

    const resumen = {
      totalEstudiantesConNotas: notas.estudiantes,
      totalNotas: notas.completas,
      notasPendientes: notas.pendientes,
      promedioNotas: redondear2(notas.promedio),
      aprobados: notas.aprobados,
      reprobados: notas.completas - notas.aprobados,
      asistenciaPromedio: asistencia.total ? redondear2((asistencia.asistio * 100) / asistencia.total) : 0,
      asistenciaRegistros: asistencia.total,
      riesgoAlto: prediccionesDisponibles ? riesgoAltoIds.size : null,
      prediccionesDisponibles,
      ...(prediccionesDisponibles ? {} : { mensajePredicciones: PREDICCION_NO_DISPONIBLE.mensaje }),
      umbralAprobacion,
      gestion: f.gestion,
      trimestre: f.trimestre,
    };

    // Filas de detalle: curso y materia de la ASIGNACIÓN (igual que los totales)
    const incluir = {
      estudiante: { select: { usuario: { select: { nombre: true, activo: true } } } },
      materiaProgramada: { select: { materia: { select: { nombre: true } }, curso: { select: { nivel: true, paralelo: true } } } },
    };
    const aFila = (n) => ({
      id: n.id,
      estudiante: n.estudiante.usuario.nombre,
      activo: n.estudiante.usuario.activo,
      curso: `${n.materiaProgramada.curso.nivel}° ${n.materiaProgramada.curso.paralelo}`,
      materia: n.materiaProgramada.materia.nombre,
      trimestre: n.trimestre,
      ser: n.ser,
      saber: n.saber,
      hacer: n.hacer,
      autoevaluacion: n.autoevaluacion,
      total: n.total,
      aprobado: n.total === null ? null : n.total >= umbralAprobacion,
      pendiente: n.total === null,
      creadoEn: n.creadoEn,
    });
    const exportar = req.query.exportar === '1';
    // Pantalla: las 30 más recientes. Exportar: todas las del filtro (ordenadas por curso y estudiante).
    const recientes = await prisma.nota.findMany({ where: whereNotas, include: incluir, orderBy: { creadoEn: 'desc' }, take: 30 });
    const todas = exportar
      ? await prisma.nota.findMany({
        where: whereNotas,
        include: incluir,
        orderBy: [
          { materiaProgramada: { curso: { nivel: 'asc' } } },
          { materiaProgramada: { curso: { paralelo: 'asc' } } },
          { estudiante: { usuario: { nombre: 'asc' } } },
          { trimestre: 'asc' },
        ],
      })
      : null;

    res.json({
      resumen,
      porCurso: conRiesgo(porCurso),
      porMateria: conRiesgo(porMateria),
      recientes: recientes.map(aFila),
      totalNotasFiltro: notas.completas + notas.pendientes,
      ...(exportar ? { todas: todas.map(aFila) } : {}),
    });
  } catch (error) {
    if (error instanceof ErrorReporte) return res.status(400).json({ error: error.message });
    console.error('Error al generar el reporte:', error.message);
    res.status(500).json({ error: 'No se pudo generar el reporte' });
  }
};

module.exports = {
  getReporteConsolidado,
};
