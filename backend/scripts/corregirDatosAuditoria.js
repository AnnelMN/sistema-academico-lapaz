// Corrección de datos de la auditoría funcional del 2026-11-28 (autorizada por la usuaria).
//
//   node scripts/corregirDatosAuditoria.js --ensayo   → solo muestra lo que haría (no guarda nada)
//   node scripts/corregirDatosAuditoria.js            → aplica los cambios en UNA transacción
//
// Hacer antes una copia: node scripts/respaldarBD.js
//
// 1. 3° A · Matemáticas tenía dos asignaciones ACTIVAS del mismo docente (duplicado del
//    registro por horas). Se conserva la que tiene las notas (destino) y a ella se pasan las
//    asistencias de la duplicada (origen). Las casillas de la duplicada deben estar vacías.
//    Luego la duplicada, ya sin ningún registro, se elimina.
//    La asignación del docente INACTIVO (historial) no se toca.
// 2. Curso «0° S/A» (nivel 0): se elimina con sus asignaciones solo si no tiene estudiantes,
//    notas, casillas, asistencia, bloques ni jornadas.
//
// Cada movimiento o eliminación de asistencia/casilla queda en auditoria_cambios
// (usuario: SCRIPT_MANTENIMIENTO). Si cualquier comprobación falla, no se guarda nada.
require('dotenv').config({ quiet: true });
const prisma = require('../src/lib/prisma');

const ENSAYO = process.argv.includes('--ensayo');
const USUARIO = 'SCRIPT_MANTENIMIENTO';
const MOTIVO = 'Unificación de asignaciones duplicadas (auditoría 2026-11-28)';

class Detener extends Error {}
const detener = (m) => { throw new Detener(m); };

async function unificarMatematicas3A(tx) {
  const curso = await tx.curso.findFirst({ where: { nivel: 3, paralelo: 'A' } });
  if (!curso) detener('No existe el curso 3° A.');
  const activas = await tx.materiaProgramada.findMany({
    where: { cursoId: curso.id, materia: { nombre: 'Matemáticas' }, docente: { usuario: { activo: true } } },
    include: { _count: { select: { notas: true, asistencias: true, casillas: true, bloques: true } } },
  });
  if (activas.length !== 2) {
    console.log(`  3° A Matemáticas: ${activas.length} asignación(es) activa(s): no hay duplicado que unificar.`);
    return;
  }
  const destino = activas.find((a) => a._count.notas > 0);
  const origen = activas.find((a) => a.id !== destino?.id);
  if (!destino || !origen) detener('No se pudo identificar cuál asignación tiene las notas.');
  if (origen._count.notas > 0) detener('La duplicada tiene notas: no se unifica automáticamente.');
  if (origen.docenteId !== destino.docenteId || origen.gestion !== destino.gestion || origen.materiaId !== destino.materiaId) {
    detener('Las dos asignaciones no son del mismo docente, materia y gestión.');
  }

  // Asistencias: sin choques de fecha para el mismo estudiante
  const mover = await tx.asistencia.findMany({ where: { materiaProgramadaId: origen.id } });
  for (const a of mover) {
    const choque = await tx.asistencia.findFirst({ where: { materiaProgramadaId: destino.id, estudianteId: a.estudianteId, fecha: a.fecha } });
    if (choque) detener(`La asistencia del ${a.fecha.toISOString().slice(0, 10)} ya existe en la asignación principal.`);
  }
  // Casillas de la duplicada: deben estar vacías
  const casillas = await tx.casilla.findMany({ where: { materiaProgramadaId: origen.id }, include: { _count: { select: { calificaciones: true } } } });
  if (casillas.some((c) => c._count.calificaciones > 0)) detener('Alguna casilla de la duplicada tiene calificaciones.');

  console.log(`  3° A Matemáticas: se conservan ${destino._count.notas} notas en la principal; se pasan ${mover.length} asistencia(s) de la duplicada; se eliminan ${casillas.length} casilla(s) vacía(s) y la duplicada.`);

  await tx.asistencia.updateMany({ where: { materiaProgramadaId: origen.id }, data: { materiaProgramadaId: destino.id } });
  await tx.casilla.deleteMany({ where: { id: { in: casillas.map((c) => c.id) } } });
  await tx.auditoriaCambio.createMany({
    data: [
      ...mover.map((a) => ({
        entidad: 'ASISTENCIA', accion: 'MODIFICAR', entidadId: a.id, materiaProgramadaId: destino.id, estudianteId: a.estudianteId,
        valorAnterior: { materiaProgramadaId: origen.id, fecha: a.fecha.toISOString().slice(0, 10), estado: a.estado },
        valorNuevo: { materiaProgramadaId: destino.id, motivo: MOTIVO }, usuarioId: USUARIO,
      })),
      ...casillas.map((c) => ({
        entidad: 'CASILLA', accion: 'ELIMINAR', entidadId: c.id, materiaProgramadaId: origen.id,
        valorAnterior: { dimension: c.dimension, trimestre: c.trimestre, esAsistencia: c.esAsistencia, calificaciones: 0 },
        valorNuevo: { motivo: MOTIVO }, usuarioId: USUARIO,
      })),
    ],
  });

  const queda = await tx.materiaProgramada.findUnique({
    where: { id: origen.id }, include: { _count: { select: { notas: true, asistencias: true, casillas: true, bloques: true } } },
  });
  const c = queda._count;
  if (c.notas + c.asistencias + c.casillas + c.bloques > 0) detener('La duplicada todavía tiene registros: no se elimina.');
  await tx.materiaProgramada.delete({ where: { id: origen.id } });
}

async function eliminarCursoInvalido(tx) {
  const cursos = await tx.curso.findMany({ where: { nivel: { notIn: [1, 2, 3, 4, 5, 6] } } });
  for (const curso of cursos) {
    const nombre = `${curso.nivel}° ${curso.paralelo}`;
    const estudiantes = await tx.estudiante.count({ where: { cursoId: curso.id } });
    const jornadas = await tx.jornadaCurso.count({ where: { cursoId: curso.id } });
    const asignaciones = await tx.materiaProgramada.findMany({
      where: { cursoId: curso.id }, include: { _count: { select: { notas: true, asistencias: true, casillas: true, bloques: true } } },
    });
    const conDatos = asignaciones.filter((a) => a._count.notas + a._count.asistencias + a._count.casillas + a._count.bloques > 0);
    if (estudiantes || jornadas || conDatos.length) {
      console.log(`  Curso «${nombre}»: tiene datos (estudiantes ${estudiantes}, jornadas ${jornadas}, asignaciones con registros ${conDatos.length}): no se elimina.`);
      continue;
    }
    console.log(`  Curso «${nombre}»: sin estudiantes ni registros; se eliminan sus ${asignaciones.length} asignación(es) vacía(s) y el curso.`);
    await tx.materiaProgramada.deleteMany({ where: { id: { in: asignaciones.map((a) => a.id) } } });
    await tx.curso.delete({ where: { id: curso.id } });
  }
}

const CANCELAR_ENSAYO = new Error('ensayo');

(async () => {
  console.log(ENSAYO ? 'MODO ENSAYO: no se guardará nada.\n' : 'Aplicando cambios…\n');
  try {
    await prisma.$transaction(async (tx) => {
      await unificarMatematicas3A(tx);
      await eliminarCursoInvalido(tx);
      if (ENSAYO) throw CANCELAR_ENSAYO;
    }, { timeout: 60000 });
    console.log('\nListo: cambios guardados.');
  } catch (e) {
    if (e === CANCELAR_ENSAYO) console.log('\nEnsayo terminado: no se guardó nada.');
    else if (e instanceof Detener) { console.log(`\nDetenido, no se guardó nada: ${e.message}`); process.exitCode = 1; }
    else throw e;
  } finally {
    await prisma.$disconnect();
  }
})();
