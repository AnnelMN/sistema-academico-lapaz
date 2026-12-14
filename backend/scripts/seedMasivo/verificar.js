// ════════════════════════════════════════════════════════════════════
// Verificación de la población masiva (base de datos AISLADA de pruebas).
// Solo LEE. Revisa integridad, reglas de negocio y recalcula CADA nota de forma
// independiente (fórmula del AGENTS.md, sin usar calificacionService) para
// comprobar que lo guardado coincide.
//
// Uso (desde backend/):  node scripts/seedMasivo/verificar.js [--json archivo.json]
// ════════════════════════════════════════════════════════════════════
require('./entornoPrueba'); // ← candado
const fs = require('fs');
const prisma = require('../../src/lib/prisma');
const g = require('./generador');
const { cargarPlan } = require('./plan');
const { resumenDocentes } = require('../../src/services/cargaHorariaService');
const { hoyLaPaz } = require('../../src/services/periodoService');

const D = g.DOMINIO;
const SEED_EST = `SELECT id FROM estudiantes WHERE "usuarioId" IN (SELECT id FROM usuarios WHERE email LIKE '%@${D}')`;
const SEED_MP = `SELECT id FROM materias_programadas WHERE "docenteId" IN (SELECT id FROM docentes WHERE "usuarioId" IN (SELECT id FROM usuarios WHERE email LIKE '%@${D}'))`;
const MAX = { SER: 10, SABER: 45, HACER: 40 };

const resultados = [];
function control(nombre, errores, detalle = '') {
  const ok = errores === 0;
  resultados.push({ control: nombre, resultado: ok ? 'OK' : `${errores} ERROR(ES)`, detalle });
  return ok;
}
const q = (sql) => prisma.$queryRawUnsafe(sql);
const n = async (sql) => Number((await q(sql))[0].n);

// Redondeo del colegio: 0,5 o más sube (con enteros, sin errores de coma flotante)
const redondearFraccion = (num, den) => Math.floor((2 * num + den) / (2 * den));

async function integridad(plan) {
  const hoy = hoyLaPaz();
  control('Asignaciones duplicadas (materia + curso + gestión)', await n(`SELECT count(*)::int n FROM (SELECT 1 FROM materias_programadas WHERE id IN (${SEED_MP}) GROUP BY "materiaId","cursoId",gestion HAVING count(*)>1) x`));
  control('Cursos ficticios con alguna materia habilitada sin docente', await n(`SELECT count(*)::int n FROM cursos c JOIN materias m ON c.nivel = ANY(m.niveles)
    WHERE c.id IN (SELECT "cursoId" FROM estudiantes WHERE id IN (${SEED_EST})) AND NOT EXISTS (SELECT 1 FROM materias_programadas mp WHERE mp."cursoId"=c.id AND mp."materiaId"=m.id AND mp.gestion=${g.GESTION})`));
  const choque = (lado) => `SELECT count(*)::int n FROM bloques_horario a JOIN materias_programadas ma ON ma.id=a."materiaProgramadaId"
    JOIN bloques_horario b ON b.id > a.id AND b.dia=a.dia JOIN materias_programadas mb ON mb.id=b."materiaProgramadaId"
    WHERE ma.${lado}=mb.${lado} AND ma.gestion=mb.gestion AND a."periodoInicio" < b."periodoInicio"+b.cantidad AND b."periodoInicio" < a."periodoInicio"+a.cantidad
      AND a."materiaProgramadaId" IN (${SEED_MP})`;
  control('Cruces de horario del CURSO', await n(choque('"cursoId"')));
  control('Cruces de horario del DOCENTE', await n(choque('"docenteId"')));
  control('Bloques fuera de 1.º–8.º o que cruzan el recreo', await n(`SELECT count(*)::int n FROM bloques_horario WHERE "materiaProgramadaId" IN (${SEED_MP})
    AND ("periodoInicio" < 1 OR "periodoInicio"+cantidad-1 > 8 OR cantidad NOT BETWEEN 1 AND 4 OR ("periodoInicio" <= 4 AND "periodoInicio"+cantidad-1 >= 5))`));
  control('Períodos programados ≠ carga curricular del paralelo', await n(`SELECT count(*)::int n FROM (
    SELECT mp.id, coalesce(sum(b.cantidad),0) prog, cc."periodosSemana" req FROM materias_programadas mp
      JOIN cursos c ON c.id=mp."cursoId" JOIN cargas_curriculares cc ON cc."materiaId"=mp."materiaId" AND cc.nivel=c.nivel AND cc.gestion=mp.gestion
      LEFT JOIN bloques_horario b ON b."materiaProgramadaId"=mp.id WHERE mp.id IN (${SEED_MP}) GROUP BY mp.id, cc."periodosSemana") x WHERE prog<>req`));
  control('Casillas: no exactamente 1 de asistencia en SER por materia y trimestre', await n(`SELECT count(*)::int n FROM (
    SELECT 1 FROM casillas WHERE "materiaProgramadaId" IN (${SEED_MP}) GROUP BY "materiaProgramadaId", trimestre
    HAVING count(*) FILTER (WHERE "esAsistencia" AND dimension='SER') <> 1) x`));
  control('Casillas fuera del límite del registro oficial (SER 2–4 con asistencia, SABER 2–10, HACER 2–13)', await n(`SELECT count(*)::int n FROM (
    SELECT dimension, count(*) k FROM casillas WHERE "materiaProgramadaId" IN (${SEED_MP}) GROUP BY "materiaProgramadaId", trimestre, dimension) x
    WHERE k < 2 OR (dimension='SER' AND k > 4) OR (dimension='SABER' AND k > 10) OR k > 13`));
  control('Calificaciones fuera de la escala de su dimensión', await n(`SELECT count(*)::int n FROM calificaciones_casilla cc JOIN casillas c ON c.id=cc."casillaId"
    WHERE cc."estudianteId" IN (${SEED_EST}) AND (cc.valor < 0 OR cc.valor > CASE c.dimension WHEN 'SER' THEN 10 WHEN 'SABER' THEN 45 ELSE 40 END
      OR (cc."noPresentado" AND cc.valor <> 0) OR c."esAsistencia")`));
  control('Calificaciones de estudiantes que no son del curso de la materia', await n(`SELECT count(*)::int n FROM calificaciones_casilla cc
    JOIN casillas c ON c.id=cc."casillaId" JOIN materias_programadas mp ON mp.id=c."materiaProgramadaId" JOIN estudiantes e ON e.id=cc."estudianteId"
    WHERE e.id IN (${SEED_EST}) AND e."cursoId" <> mp."cursoId"`));
  control('Calificaciones registradas por alguien que no es el docente de la materia', await n(`SELECT count(*)::int n FROM calificaciones_casilla cc
    JOIN casillas c ON c.id=cc."casillaId" JOIN materias_programadas mp ON mp.id=c."materiaProgramadaId" JOIN docentes d ON d.id=mp."docenteId"
    WHERE cc."estudianteId" IN (${SEED_EST}) AND cc."registradoPorId" <> d."usuarioId"`));
  control('Asistencias de estudiantes que no son del curso', await n(`SELECT count(*)::int n FROM asistencias a JOIN materias_programadas mp ON mp.id=a."materiaProgramadaId"
    JOIN estudiantes e ON e.id=a."estudianteId" WHERE e.id IN (${SEED_EST}) AND e."cursoId" <> mp."cursoId"`));
  control('Asistencias en sábado/domingo, futuras o fuera de los trimestres', await n(`SELECT count(*)::int n FROM asistencias a WHERE a."estudianteId" IN (${SEED_EST})
    AND (extract(isodow FROM a.fecha) > 5 OR a.fecha::date > '${hoy}'::date
      OR NOT EXISTS (SELECT 1 FROM periodos_trimestrales p WHERE a.fecha::date BETWEEN p."fechaInicio" AND p."fechaFin"))`));
  control('Asistencias en días sin clase de esa materia según el horario', await n(`SELECT count(*)::int n FROM asistencias a WHERE a."estudianteId" IN (${SEED_EST})
    AND NOT EXISTS (SELECT 1 FROM bloques_horario b WHERE b."materiaProgramadaId"=a."materiaProgramadaId"
      AND b.dia = (ARRAY['Lunes','Martes','Miércoles','Jueves','Viernes'])[extract(isodow FROM a.fecha)::int])`));
  control('Estudiantes ficticios sin curso, sin correo de tutor o con el tutor igual al estudiante', await n(`SELECT count(*)::int n FROM estudiantes e JOIN usuarios u ON u.id=e."usuarioId"
    WHERE e.id IN (${SEED_EST}) AND (e."emailTutor" IS NULL OR e."emailTutor"='' OR e."emailTutor"=u.email)`));
  control('Correos ficticios fuera del dominio reservado .invalid', await n(`SELECT count(*)::int n FROM estudiantes WHERE id IN (${SEED_EST}) AND "emailTutor" NOT LIKE '%@${D}'`));
  control('Notificaciones ENVIADAS a destinatarios ficticios', await n(`SELECT count(*)::int n FROM notificaciones WHERE "estudianteId" IN (${SEED_EST}) AND "estadoEnvio"='ENVIADO'`));
  control('Docentes con un número de materias distinto al planificado', plan.docentes.filter((d) => new Set(d.pares.map((p) => p.materiaId)).size !== d.cantidadMaterias).length);
}

// Recalcula TODAS las notas de forma independiente y las compara con las guardadas
async function notasIndependientes() {
  const mps = (await q(SEED_MP)).map((r) => r.id);
  const periodos = await prisma.periodoTrimestral.findMany({ where: { gestion: g.GESTION } });
  let revisadas = 0; let distintas = 0; const ejemplos = [];
  for (const mpId of mps) {
    const [casillas, notas, asis] = [
      await prisma.casilla.findMany({ where: { materiaProgramadaId: mpId }, include: { calificaciones: true } }),
      await prisma.nota.findMany({ where: { materiaProgramadaId: mpId } }),
      await prisma.asistencia.findMany({ where: { materiaProgramadaId: mpId }, select: { estudianteId: true, estado: true, fecha: true } }),
    ];
    for (const nota of notas) {
      const p = periodos.find((x) => x.trimestre === nota.trimestre);
      const mias = asis.filter((a) => a.estudianteId === nota.estudianteId && a.fecha >= p.fechaInicio && a.fecha <= new Date(p.fechaFin.getTime() + 86399999)
        && a.fecha.getUTCDay() >= 1 && a.fecha.getUTCDay() <= 5);
      const cuenta = (e) => mias.filter((a) => a.estado === e).length;
      const calc = {};
      let pendiente = false;
      for (const dim of ['SER', 'SABER', 'HACER']) {
        const valores = [];
        for (const c of casillas.filter((x) => x.trimestre === nota.trimestre && x.dimension === dim)) {
          if (c.esAsistencia) {
            if (!mias.length) continue; // sin listas: no cuenta
            const num = 3 * (cuenta('PRESENTE') + cuenta('JUSTIFICADO')) + 2 * cuenta('ATRASO');
            valores.push(redondearFraccion(num * 10, 3 * mias.length));
          } else {
            const cal = c.calificaciones.find((x) => x.estudianteId === nota.estudianteId);
            if (!cal) { pendiente = true; continue; }
            valores.push(cal.valor);
          }
        }
        calc[dim.toLowerCase()] = valores.length ? redondearFraccion(valores.reduce((s, v) => s + v, 0), valores.length) : null;
        if (!valores.length) pendiente = true;
      }
      const total = !pendiente && nota.autoevaluacion !== null ? calc.ser + calc.saber + calc.hacer + nota.autoevaluacion : null;
      const esperado = { ...calc, total, aprobado: total === null ? null : total >= 51 };
      revisadas += 1;
      const igual = ['ser', 'saber', 'hacer', 'total', 'aprobado'].every((k) => (esperado[k] ?? null) === (nota[k] ?? null));
      if (!igual) { distintas += 1; if (ejemplos.length < 3) ejemplos.push({ guardado: { ser: nota.ser, saber: nota.saber, hacer: nota.hacer, total: nota.total }, esperado }); }
    }
  }
  control('Notas guardadas = recálculo independiente (SER/SABER/HACER/total/aprobado)', distintas, `${revisadas} notas revisadas`);
  if (ejemplos.length) console.log('Ejemplos de diferencias:', JSON.stringify(ejemplos));
  return { revisadas, distintas };
}

async function estadisticas(plan) {
  const s = {};
  const porK = {};
  for (const d of plan.docentes) { const k = new Set(d.pares.map((p) => p.materiaId)).size; porK[`${k} materia(s)`] = (porK[`${k} materia(s)`] || 0) + 1; }
  s.docentesPorMaterias = porK;
  const cargas = plan.docentes.map((d) => d.carga * 4).sort((a, b) => a - b);
  s.cargaProgramadaHorasMes = { minima: cargas[0], mediana: cargas[Math.floor(cargas.length / 2)], maxima: cargas.at(-1) };
  s.asignacionesPorDocente = { minimo: Math.min(...plan.docentes.map((d) => d.pares.length)), maximo: Math.max(...plan.docentes.map((d) => d.pares.length)) };
  s.casillasPorTrimestre = Object.fromEntries((await q(`SELECT trimestre t, count(*)::int n FROM casillas WHERE "materiaProgramadaId" IN (${SEED_MP}) GROUP BY 1 ORDER BY 1`)).map((r) => [`T${r.t}`, r.n]));
  s.calificacionesPorTrimestre = Object.fromEntries((await q(`SELECT c.trimestre t, count(*)::int n, count(*) FILTER (WHERE cc."noPresentado")::int np FROM calificaciones_casilla cc JOIN casillas c ON c.id=cc."casillaId"
    WHERE cc."estudianteId" IN (${SEED_EST}) GROUP BY 1 ORDER BY 1`)).map((r) => [`T${r.t}`, `${r.n} (NP ${r.np})`]));
  s.asistenciasPorEstado = Object.fromEntries((await q(`SELECT estado e, count(*)::int n FROM asistencias WHERE "estudianteId" IN (${SEED_EST}) GROUP BY 1 ORDER BY 2 DESC`)).map((r) => [r.e, r.n]));
  s.notasPorTrimestre = await q(`SELECT trimestre, count(*)::int notas, count(*) FILTER (WHERE aprobado)::int aprobadas, count(*) FILTER (WHERE aprobado = false)::int reprobadas,
    count(*) FILTER (WHERE total IS NULL)::int pendientes, round(avg(total))::int promedio FROM notas WHERE "estudianteId" IN (${SEED_EST}) GROUP BY 1 ORDER BY 1`);
  s.estudiantesConExcesoDeFaltas = await n(`SELECT count(DISTINCT "estudianteId")::int n FROM (SELECT "estudianteId", "materiaProgramadaId", count(*) f FROM asistencias
    WHERE "estudianteId" IN (${SEED_EST}) AND estado='AUSENTE' GROUP BY 1,2 HAVING count(*) > (SELECT "limiteFaltas" FROM configuracion LIMIT 1)) x`);
  // Predicciones: última por estudiante y trimestre
  const pred = await q(`SELECT DISTINCT ON ("estudianteId", trimestre) "estudianteId" e, trimestre t, "nivelRiesgo" nivel FROM predicciones_riesgo
    WHERE "estudianteId" IN (${SEED_EST}) ORDER BY "estudianteId", trimestre, "generadoEn" DESC`);
  const porNivel = {};
  for (const p of pred) { porNivel[`T${p.t}`] ??= { SIN_RIESGO: 0, RIESGO_MEDIO: 0, RIESGO_ALTO: 0 }; porNivel[`T${p.t}`][p.nivel] += 1; }
  s.prediccionesPorTrimestre = porNivel;
  const perfilDe = new Map(plan.estudiantes.map((e) => [e.id, e.perfil]));
  const cruce = {};
  for (const p of pred.filter((x) => x.t === 3)) { const k = perfilDe.get(p.e); cruce[k] ??= { SIN_RIESGO: 0, RIESGO_MEDIO: 0, RIESGO_ALTO: 0 }; cruce[k][p.nivel] += 1; }
  s.perfilVsRiesgoT3 = cruce;
  const carga = await resumenDocentes(prisma, g.GESTION, { incluirItem: false });
  s.estadosDeCargaDocente = carga.docentes.reduce((acc, d) => { acc[d.estado] = (acc[d.estado] || 0) + 1; return acc; }, {});
  return s;
}

async function main() {
  const plan = await cargarPlan(prisma);
  // El plan se vincula con la base por correo
  const ids = new Map((await prisma.usuario.findMany({ where: { email: { endsWith: `@${D}` } }, select: { id: true, email: true, estudiante: { select: { id: true } } } })).map((u) => [u.email, u]));
  for (const e of plan.estudiantes) e.id = ids.get(e.email)?.estudiante?.id;
  console.log('Verificando los datos ficticios…');
  await integridad(plan);
  await notasIndependientes();
  const s = await estadisticas(plan);
  console.table(resultados);
  console.log(JSON.stringify(s, null, 2));
  const i = process.argv.indexOf('--json');
  if (i > 0) fs.writeFileSync(process.argv[i + 1], JSON.stringify({ resultados, estadisticas: s }, null, 2));
  if (resultados.some((r) => r.resultado !== 'OK')) process.exitCode = 1;
}

main().catch((e) => { console.error('Error:', e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
