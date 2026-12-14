// Plan determinista de la población masiva (compartido por seed.js y verificar.js).
// Lee los catálogos y lo que YA existe en el sistema (datos que no son ficticios)
// para no tocarlo; el resto lo genera generador.js.
//   · Cursos con estudiantes reales → quedan FUERA (sus notas no deben cambiar).
//   · Materia + curso ya asignada a un docente real → no se duplica.
//   · Períodos ya usados por bloques reales → el horario ficticio no los ocupa.
const g = require('./generador');

const GESTION = g.GESTION;
const DOMINIO = g.DOMINIO;

// Cantidades acordadas con la usuaria (2026-12-11): 200 usuarios en total
const CANTIDADES = {
  docentesPorMaterias: { 1: 14, 2: 12, 3: 9, 4: 6, 5: 4 }, // 45 docentes
  estudiantes: 153,                                          // + 45 + Director + Administrativo = 200
};

async function cargarPlan(prisma) {
  const noFicticio = { usuario: { email: { not: { endsWith: `@${DOMINIO}` } } } };
  const [materias, cursos, curricularBD, jornadasBD, periodosBD, estReales, mpReales] = [
    await prisma.materia.findMany({ orderBy: { nombre: 'asc' } }),
    await prisma.curso.findMany({ orderBy: [{ nivel: 'asc' }, { paralelo: 'asc' }] }),
    await prisma.cargaCurricular.findMany({ where: { gestion: GESTION } }),
    await prisma.jornadaCurso.findMany({ where: { gestion: GESTION } }),
    await prisma.periodoTrimestral.findMany({ where: { gestion: GESTION }, orderBy: { trimestre: 'asc' } }),
    await prisma.estudiante.findMany({ where: noFicticio, select: { cursoId: true }, distinct: ['cursoId'] }),
    await prisma.materiaProgramada.findMany({
      where: { gestion: GESTION, docente: noFicticio },
      select: { materiaId: true, cursoId: true, bloques: { select: { dia: true, periodoInicio: true, cantidad: true } } },
    }),
  ];
  if (!cursos.length || !materias.length || periodosBD.length !== 3) {
    throw new Error('Faltan catálogos (cursos, materias y los 3 trimestres de la gestión).');
  }
  // La carga curricular debe estar en períodos por semana (una semana tiene 40)
  const porNivel = {};
  for (const c of curricularBD) porNivel[c.nivel] = (porNivel[c.nivel] || 0) + c.periodosSemana;
  if (Object.values(porNivel).some((t) => t > 40)) {
    throw new Error('La carga curricular parece estar en horas/mes (más de 40 períodos semanales por curso). Ejecuta antes: node scripts/seedMasivo/convertirCurricular.js');
  }

  const cursosConReales = new Set(estReales.map((e) => e.cursoId));
  const cursosFicticios = cursos.filter((c) => !cursosConReales.has(c.id));
  const paresTomados = new Set(mpReales.map((m) => `${m.materiaId}:${m.cursoId}`));
  const ocupadas = new Map();
  for (const m of mpReales) {
    if (!ocupadas.has(m.cursoId)) ocupadas.set(m.cursoId, new Set());
    for (const b of m.bloques) for (let p = b.periodoInicio; p < b.periodoInicio + b.cantidad; p++) ocupadas.get(m.cursoId).add(`${b.dia}:${p}`);
  }

  const curricular = new Map(curricularBD.map((c) => [`${c.materiaId}:${c.nivel}`, c.periodosSemana]));
  const nombre = g.crearGeneradorNombres();
  const director = { clave: 'DIR', ...nombre('DIR', 'director'), email: `director@${DOMINIO}` };
  const administrativo = { clave: 'ADM', ...nombre('ADM', 'administrativo'), email: `administrativo@${DOMINIO}` };
  const { docentes, asignaciones } = g.planDocentes({
    materias, cursos: cursosFicticios, curricular, docentesPorMaterias: CANTIDADES.docentesPorMaterias, paresTomados,
  }, nombre);
  const jornadas = new Map(jornadasBD.map((j) => [`${j.cursoId}:${j.dia}`, j.ultimoPeriodo]));
  const horario = g.planHorario(asignaciones, jornadas, ocupadas);
  if (horario.pendientes.length) throw new Error(`El horario generado tiene ${horario.pendientes.length} períodos sin lugar o con choques.`);
  const estudiantes = g.planEstudiantes(cursosFicticios, materias, nombre, CANTIDADES.estudiantes);
  const periodos = periodosBD.map((p) => ({
    trimestre: p.trimestre, inicio: p.fechaInicio.toISOString().slice(0, 10), fin: p.fechaFin.toISOString().slice(0, 10),
  }));
  return {
    materias, cursos: cursosFicticios, cursosExcluidos: cursos.filter((c) => cursosConReales.has(c.id)),
    paresTomados, director, administrativo, docentes, asignaciones, horario, estudiantes, periodos,
  };
}

module.exports = { cargarPlan, CANTIDADES };
