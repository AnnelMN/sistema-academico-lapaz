const prisma = require('../lib/prisma');
const { esIdConFormato } = require('../lib/acceso');
const { iaHabilitada, PREDICCION_NO_DISPONIBLE } = require('../services/iaService');
const { idsUltimasPredicciones } = require('../services/prediccionesService');
const { asistenciaMedia } = require('../services/indicadoresService');
const { anioVigente } = require('../lib/gestionVigente');
const { inscritosEn } = require('../lib/inscripciones');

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
    const f = leerFiltros(req.query, await anioVigente());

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
            id: { in: await idsUltimasPredicciones({ gestion: f.gestion, estudianteId: { in: ids }, ...(f.trimestre ? { trimestre: f.trimestre } : {}) }) },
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

// ════════════════════════════════════════════════════════════════════
// GET /api/reportes/curso?gestion=&cursoId=&materiaId=&periodo=1|2|3|anual
// Reporte de UNA materia en UN curso (filtros obligatorios): una fila por estudiante.
//   · Trimestre: SER, SABER, HACER, autoevaluación y total guardados (calificacionService).
//   · Anual: T1, T2, T3 y nota anual = promedio de los 3 trimestres, redondeado
//     (notaAnual); si falta o está pendiente alguno, la anual queda «pendiente».
// Indicadores (solo de las filas mostradas):
//   · Estudiantes: activos del curso + inactivos que tienen nota en esa materia.
//   · Calificaciones pendientes: estudiantes sin nota completa en el período.
//   · Promedio del curso: promedio de las notas COMPLETAS (las pendientes no cuentan).
// ════════════════════════════════════════════════════════════════════
const { notaAnual } = require('../services/calificacionService');

const getReporteCursoMateria = async (req, res) => {
  try {
    const q = req.query;
    const gestion = Number(q.gestion);
    if (!Number.isInteger(gestion) || gestion < 2000 || gestion > 2100) throw new ErrorReporte('Elija una gestión válida');
    if (!q.cursoId || !esIdConFormato(q.cursoId)) throw new ErrorReporte('Elija un curso');
    if (!q.materiaId || !esIdConFormato(q.materiaId)) throw new ErrorReporte('Elija una materia');
    const periodo = String(q.periodo || '');
    if (!['1', '2', '3', 'anual'].includes(periodo)) throw new ErrorReporte('Elija un trimestre o «Anual»');
    const anual = periodo === 'anual';
    const trimestres = anual ? [1, 2, 3] : [Number(periodo)];

    const config = await prisma.configuracion.findFirst({ select: { umbralAprobacion: true } });
    const umbral = config?.umbralAprobacion || 51;

    const asignaciones = await prisma.materiaProgramada.findMany({
      where: { gestion, cursoId: q.cursoId, materiaId: q.materiaId },
      select: { id: true, docente: { select: { usuario: { select: { nombre: true, activo: true } } } } },
    });
    const curso = await prisma.curso.findUnique({ where: { id: q.cursoId }, select: { nivel: true, paralelo: true } });
    const materia = await prisma.materia.findUnique({ where: { id: q.materiaId }, select: { nombre: true } });
    if (!curso || !materia) throw new ErrorReporte('Curso o materia inexistente');
    const base = {
      filtros: { gestion, curso: `${curso.nivel}° ${curso.paralelo}`, materia: materia.nombre, periodo },
      docentes: [...new Set(asignaciones.filter((a) => a.docente.usuario.activo !== false).map((a) => a.docente.usuario.nombre))],
      umbralAprobacion: umbral,
    };
    if (!asignaciones.length) {
      return res.json({ ...base, asignada: false, resumen: null, filas: [] });
    }
    const ids = asignaciones.map((a) => a.id);

    const [notas, estudiantes] = await Promise.all([
      prisma.nota.findMany({
        where: { materiaProgramadaId: { in: ids }, trimestre: { in: trimestres } },
        select: { estudianteId: true, trimestre: true, ser: true, saber: true, hacer: true, autoevaluacion: true, total: true },
      }),
      prisma.estudiante.findMany({
        where: {
          // Inscritos en el curso EN esa gestión (018): activos, o inactivos con notas
          ...inscritosEn(q.cursoId, gestion),
          OR: [{ usuario: { activo: true } }, { notas: { some: { materiaProgramadaId: { in: ids } } } }],
        },
        select: { id: true, usuario: { select: { nombre: true, activo: true } } },
        orderBy: { usuario: { nombre: 'asc' } },
      }),
    ]);
    const notaDe = new Map(notas.map((n) => [`${n.estudianteId}:${n.trimestre}`, n]));

    // Riesgo: última predicción (modelo vigente) de cada estudiante
    let riesgoDe = new Map();
    const prediccionesDisponibles = iaHabilitada();
    if (prediccionesDisponibles && estudiantes.length) {
      const ultimas = await prisma.prediccionRiesgo.findMany({
        where: { id: { in: await idsUltimasPredicciones({ gestion, estudianteId: { in: estudiantes.map((e) => e.id) }, ...(anual ? {} : { trimestre: trimestres[0] }) }) } },
        select: { estudianteId: true, nivelRiesgo: true },
      });
      riesgoDe = new Map(ultimas.map((p) => [p.estudianteId, p.nivelRiesgo]));
    }

    const filas = estudiantes.map((e) => {
      const fila = { estudianteId: e.id, estudiante: e.usuario.nombre, activo: e.usuario.activo, riesgo: riesgoDe.get(e.id) ?? null };
      if (anual) {
        const t = [1, 2, 3].map((tr) => notaDe.get(`${e.id}:${tr}`)?.total ?? null);
        Object.assign(fila, { t1: t[0], t2: t[1], t3: t[2] });
        fila.nota = t.every((v) => v !== null) ? notaAnual(t) : null;
      } else {
        const n = notaDe.get(`${e.id}:${trimestres[0]}`);
        Object.assign(fila, { ser: n?.ser ?? null, saber: n?.saber ?? null, hacer: n?.hacer ?? null, autoevaluacion: n?.autoevaluacion ?? null });
        fila.nota = n?.total ?? null;
      }
      fila.pendiente = fila.nota === null;
      fila.aprobado = fila.pendiente ? null : fila.nota >= umbral;
      return fila;
    });

    const completas = filas.filter((f) => !f.pendiente);
    const asistencia = await asistenciaMedia({ gestion, trimestre: anual ? null : trimestres[0], cursoId: q.cursoId, materiaId: q.materiaId });
    const resumen = {
      estudiantes: filas.length,
      inactivos: filas.filter((f) => !f.activo).length,
      pendientes: filas.length - completas.length,
      conNota: completas.length,
      promedio: completas.length ? redondear2(completas.reduce((s, f) => s + f.nota, 0) / completas.length) : null,
      aprobados: completas.filter((f) => f.aprobado).length,
      reprobados: completas.filter((f) => !f.aprobado).length,
      asistenciaPromedio: asistencia.total ? redondear2((asistencia.asistio * 100) / asistencia.total) : null,
      asistenciaRegistros: asistencia.total,
      riesgoAlto: prediccionesDisponibles ? filas.filter((f) => f.riesgo === 'RIESGO_ALTO').length : null,
      prediccionesDisponibles,
    };
    res.json({ ...base, asignada: true, resumen, filas });
  } catch (error) {
    if (error instanceof ErrorReporte) return res.status(400).json({ error: error.message });
    console.error('Error al generar el reporte del curso:', error.message);
    res.status(500).json({ error: 'No se pudo generar el reporte' });
  }
};

module.exports = {
  getReporteConsolidado,
  getReporteCursoMateria,
};
