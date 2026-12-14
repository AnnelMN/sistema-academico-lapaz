// ════════════════════════════════════════════════════════════════════
// Prueba CONTROLADA del ciclo de gestiones académicas (018) sobre la base real,
// dentro de UNA transacción que se REVIERTE al final: no queda nada guardado.
//   finalizar 2026 → crear 2027 (promoción + copia de asignaciones) → activar 2027
//   → reinscribir a un reprobado, y verificaciones en cada paso.
// Para poder finalizar, completa (solo dentro de la transacción) las notas anuales
// pendientes de los estudiantes activos. Ningún correo se envía: EMAIL_MODO se
// fuerza a «desactivado» y la cola no se procesa.
//
// Uso (desde backend/):  node scripts/probarGestiones.js
// ════════════════════════════════════════════════════════════════════
process.env.EMAIL_MODO = 'desactivado';
require('dotenv').config({ quiet: true });
const prisma = require('../src/lib/prisma');
const g = require('../src/services/gestionAcademicaService');
const { periodoActivo } = require('../src/services/periodoService');
const { cargarContexto } = require('../src/services/calificacionService');
const horario = require('../src/services/horarioService');
const { guardarPeriodos } = require('../src/services/periodosAdminService');
const { gestionVigente, estadoGestion, invalidarGestiones } = require('../src/lib/gestionVigente');

const ORIGEN = 2026;
const NUEVA = 2027;
const REVERTIR = 'REVERTIR_PRUEBA';
let fallas = 0;
const ok = (condicion, texto) => {
  console.log(`${condicion ? '  ✔' : '  ✖'} ${texto}`);
  if (!condicion) fallas += 1;
};
const rechaza = async (promesa, estado, texto) => {
  try {
    const r = await promesa;
    ok(r?.status === estado, `${texto} (${r?.status ?? 'sin error'})`);
  } catch (e) {
    ok(e.status === estado, `${texto} (${e.status}: ${e.message})`);
  }
};

async function conteosHistoricos(db) {
  const deGestion = { materiaProgramada: { gestion: ORIGEN } };
  return {
    usuarios: await db.usuario.count(),
    estudiantes: await db.estudiante.count(),
    notas: await db.nota.count({ where: deGestion }),
    casillas: await db.casilla.count({ where: deGestion }),
    calificaciones: await db.calificacionCasilla.count({ where: { casilla: deGestion } }),
    asistencias: await db.asistencia.count({ where: deGestion }),
    predicciones: await db.prediccionRiesgo.count({ where: { gestion: ORIGEN } }),
    notificaciones: await db.notificacion.count({ where: { gestion: ORIGEN } }),
    asignaciones: await db.materiaProgramada.count({ where: { gestion: ORIGEN } }),
    bloques: await db.bloqueHorario.count({ where: deGestion }),
    inscripciones: await db.inscripcion.count({ where: { gestion: ORIGEN } }),
  };
}

async function main() {
  const antesFuera = await conteosHistoricos(prisma);
  const sumaNotasAntes = await prisma.nota.aggregate({ where: { materiaProgramada: { gestion: ORIGEN } }, _sum: { total: true } });

  try {
    await prisma.$transaction(async (tx) => {
      console.log('\n1. Estado inicial');
      ok((await gestionVigente(tx)).anio === ORIGEN, `gestión vigente ${ORIGEN}`);
      const directorId = (await tx.usuario.findFirst({ where: { rol: 'DIRECTOR' }, select: { id: true } })).id;

      // Lista de 3.º A en 2026 antes de todo (para comparar después de la promoción)
      const mp3A = await tx.materiaProgramada.findFirst({ where: { gestion: ORIGEN, curso: { nivel: 3, paralelo: 'A' } }, select: { id: true, cursoId: true, gestion: true } });
      const lista3AAntes = (await cargarContexto(mp3A.id, 1, tx, mp3A)).estudiantes.map((e) => e.id).sort();

      console.log('\n2. Finalizar con notas pendientes → bloqueado');
      const evaluacion = await g.evaluarCierre(tx, ORIGEN);
      console.log('   ', evaluacion.resumen);
      await rechaza(g.finalizarGestion(tx, ORIGEN, { confirmar: true, usuarioId: directorId }), 409, 'no finaliza con pendientes');
      await rechaza(g.prepararNuevaGestion(tx), 409, 'no se crea 2027 sin finalizar 2026');

      // Completa (solo en la prueba) las notas faltantes de los pendientes
      const pendientes = evaluacion.estudiantes.filter((e) => e.resultado === 'PENDIENTE');
      for (const e of pendientes) {
        const mps = await tx.materiaProgramada.findMany({ where: { gestion: ORIGEN, cursoId: e.cursoId, docente: { usuario: { activo: true } } }, select: { id: true } });
        for (const mp of mps) {
          for (const t of [1, 2, 3]) {
            await tx.nota.upsert({
              where: { estudianteId_materiaProgramadaId_trimestre: { estudianteId: e.estudianteId, materiaProgramadaId: mp.id, trimestre: t } },
              update: {},
              create: { estudianteId: e.estudianteId, materiaProgramadaId: mp.id, trimestre: t, ser: 6, saber: 30, hacer: 25, autoevaluacion: 4, total: 65, aprobado: true },
            });
            await tx.nota.updateMany({ where: { estudianteId: e.estudianteId, materiaProgramadaId: mp.id, trimestre: t, total: null }, data: { ser: 6, saber: 30, hacer: 25, autoevaluacion: 4, total: 65, aprobado: true } });
          }
        }
      }
      const completo = await g.evaluarCierre(tx, ORIGEN);
      ok(completo.resumen.PENDIENTE === 0, `sin pendientes tras completar (${pendientes.length} estudiantes)`);

      console.log('\n3. Finalizar 2026');
      await rechaza(g.finalizarGestion(tx, ORIGEN, { confirmar: false, usuarioId: directorId }), 400, 'exige confirmación');
      const fin = await g.finalizarGestion(tx, ORIGEN, { confirmar: true, usuarioId: directorId });
      console.log('   ', fin.resumen);
      ok((await estadoGestion(ORIGEN, tx)) === 'FINALIZADA', '2026 queda FINALIZADA');
      ok((await periodoActivo(tx)) === null, 'sin trimestre activo: no se registran notas ni asistencia');
      const porEstado = await tx.inscripcion.groupBy({ by: ['estado'], where: { gestion: ORIGEN }, _count: { _all: true } });
      ok(!porEstado.some((p) => p.estado === 'CURSANDO'), `resultados guardados: ${porEstado.map((p) => `${p.estado} ${p._count._all}`).join(', ')}`);
      await rechaza(guardarPeriodos({ gestion: ORIGEN, trimestres: [], usuarioId: directorId }, tx), 403, 'trimestres de 2026 en solo lectura');
      const bloque = await tx.bloqueHorario.findFirst({ where: { materiaProgramada: { gestion: ORIGEN } }, select: { id: true } });
      await rechaza(horario.eliminarBloque(tx, bloque.id), 403, 'horario de 2026 en solo lectura');
      await rechaza(g.activarGestion(tx, ORIGEN, { confirmar: true, usuarioId: directorId }), 409, 'no se reactiva una gestión finalizada');

      console.log('\n4. Crear 2027 (planificada)');
      const previa = await g.prepararNuevaGestion(tx);
      ok(previa.anio === NUEVA, `siguiente gestión: ${previa.anio}`);
      const destinos = {};
      for (const e of previa.estudiantes.filter((x) => x.resultado === 'PROMOVIDO' && !x.destinoSugerido)) {
        destinos[e.estudianteId] = previa.cursos.find((c) => c.nivel === e.nivelAnterior + 1)?.id;
      }
      console.log(`    promovidos sin el mismo paralelo en el nivel siguiente: ${Object.keys(destinos).length}`);
      const trimestres = [
        { trimestre: 1, fechaInicio: '2027-02-02', fechaFin: '2027-05-08' },
        { trimestre: 2, fechaInicio: '2027-05-11', fechaFin: '2027-08-28' },
        { trimestre: 3, fechaInicio: '2027-08-31', fechaFin: '2027-12-01' },
      ];
      await rechaza(g.crearGestion(tx, { anio: 2028, trimestres, destinos, confirmar: true, usuarioId: directorId }), 400, 'no se salta años');
      const creada = await g.crearGestion(tx, { anio: NUEVA, trimestres, destinos, confirmar: true, usuarioId: directorId });
      console.log('   ', creada);
      await rechaza(g.crearGestion(tx, { anio: NUEVA, trimestres, destinos, confirmar: true, usuarioId: directorId }), 409, 'no se duplica la gestión 2027');
      ok((await estadoGestion(NUEVA, tx)) === 'PLANIFICADA', '2027 PLANIFICADA');
      ok((await tx.periodoTrimestral.count({ where: { gestion: NUEVA } })) === 3, '2027 tiene sus 3 trimestres');
      const mps2027 = await tx.materiaProgramada.count({ where: { gestion: NUEVA } });
      ok(mps2027 === previa.copia.asignaciones, `asignaciones copiadas: ${mps2027}`);
      const cc2026 = await tx.cargaCurricular.findMany({ where: { gestion: ORIGEN }, select: { materiaId: true, nivel: true, periodosSemana: true } });
      const cc2027 = await tx.cargaCurricular.findMany({ where: { gestion: NUEVA }, select: { materiaId: true, nivel: true, periodosSemana: true } });
      const clave = (l) => JSON.stringify(l.map((c) => `${c.materiaId}:${c.nivel}:${c.periodosSemana}`).sort());
      ok(cc2027.length === cc2026.length && clave(cc2027) === clave(cc2026), `carga curricular copiada igual: ${cc2027.length} valores`);
      const p26 = await tx.parametroCarga.findUnique({ where: { gestion: ORIGEN } });
      const p27 = await tx.parametroCarga.findUnique({ where: { gestion: NUEVA } });
      ok(Boolean(p27) && p27.curricularConsolidada === Boolean(p26?.curricularConsolidada) && !p27.curricularEdicionHasta,
        `2027 hereda la consolidación de la carga curricular (${p27?.curricularConsolidada ? 'solo lectura' : 'editable'})`);
      const vacio = {
        notas: await tx.nota.count({ where: { materiaProgramada: { gestion: NUEVA } } }),
        casillas: await tx.casilla.count({ where: { materiaProgramada: { gestion: NUEVA } } }),
        asistencias: await tx.asistencia.count({ where: { materiaProgramada: { gestion: NUEVA } } }),
        predicciones: await tx.prediccionRiesgo.count({ where: { gestion: NUEVA } }),
      };
      ok(Object.values(vacio).every((n) => n === 0), `2027 empieza sin notas, casillas, autoevaluaciones, asistencias ni predicciones ${JSON.stringify(vacio)}`);
      const inscritos2027 = await tx.inscripcion.count({ where: { gestion: NUEVA } });
      ok(inscritos2027 === fin.resumen.PROMOVIDO, `inscritos en 2027 = promovidos (${inscritos2027})`);
      const noPasan = await tx.inscripcion.findMany({ where: { gestion: ORIGEN, estado: { in: ['REPROBADO', 'EGRESADO', 'RETIRADO'] } }, select: { estudianteId: true } });
      const colados = await tx.inscripcion.count({ where: { gestion: NUEVA, estudianteId: { in: noPasan.map((n) => n.estudianteId) } } });
      ok(colados === 0, `reprobados, egresados y retirados no están en 2027 (${noPasan.length} revisados)`);
      const promovido = await tx.inscripcion.findFirst({ where: { gestion: NUEVA }, select: { estudianteId: true, curso: { select: { nivel: true } } } });
      const antes = await tx.inscripcion.findUnique({ where: { estudianteId_gestion: { estudianteId: promovido.estudianteId, gestion: ORIGEN } }, select: { curso: { select: { nivel: true } } } });
      ok(promovido.curso.nivel === antes.curso.nivel + 1, `promoción al nivel siguiente (${antes.curso.nivel}° → ${promovido.curso.nivel}°)`);

      console.log('\n5. Listas por gestión (sin mezclar años)');
      const lista3ADespues = (await cargarContexto(mp3A.id, 1, tx, mp3A)).estudiantes.map((e) => e.id).sort();
      ok(JSON.stringify(lista3ADespues) === JSON.stringify(lista3AAntes), `la planilla de 3.º A 2026 conserva sus ${lista3AAntes.length} estudiantes`);
      const mp3A2027 = await tx.materiaProgramada.findFirst({ where: { gestion: NUEVA, cursoId: mp3A.cursoId }, select: { id: true, cursoId: true, gestion: true } });
      if (mp3A2027) {
        const ctx = await cargarContexto(mp3A2027.id, 1, tx, mp3A2027);
        const inscritos = await tx.inscripcion.count({ where: { gestion: NUEVA, cursoId: mp3A.cursoId } });
        ok(ctx.estudiantes.length === inscritos, `la planilla de 3.º A 2027 muestra solo a sus inscritos de 2027 (${inscritos})`);
        ok(ctx.estudiantes.every((e) => !lista3AAntes.includes(e.id)), 'ningún estudiante de 3.º A 2026 aparece en 3.º A 2027 (todos promovidos o pendientes)');
        ok(ctx.casillas.length === 0 && ctx.notasPorEstudiante.size === 0, 'planilla 2027 vacía (sin casillas ni notas)');
      }

      console.log('\n6. Activar 2027');
      await rechaza(g.activarGestion(tx, NUEVA, { confirmar: false, usuarioId: directorId }), 400, 'exige confirmación');
      await g.activarGestion(tx, NUEVA, { confirmar: true, usuarioId: directorId });
      const activas = await tx.gestionAcademica.count({ where: { estado: 'ACTIVA' } });
      ok(activas === 1 && (await estadoGestion(NUEVA, tx)) === 'ACTIVA', 'una sola gestión activa: 2027');
      ok((await tx.configuracion.findFirst()).gestionActual === NUEVA, 'configuración: gestión actual 2027');
      let duplicada = false;
      await tx.$executeRawUnsafe('SAVEPOINT p');
      try {
        await tx.$executeRawUnsafe(`UPDATE gestiones_academicas SET estado = 'ACTIVA' WHERE anio = ${ORIGEN}`);
      } catch {
        duplicada = true;
      }
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT p');
      ok(duplicada, 'la base de datos impide dos gestiones activas');

      console.log('\n7. Reinscripción de un reprobado (mismo nivel)');
      const pendientesRe = await g.pendientesReinscripcion(tx, await gestionVigente(tx));
      ok(pendientesRe.length === fin.resumen.REPROBADO + fin.resumen.RETIRADO, `pendientes de reinscripción: ${pendientesRe.length}`);
      const rep = pendientesRe.find((p) => p.resultado === 'REPROBADO');
      if (rep) {
        const otroNivel = await tx.curso.findFirst({ where: { nivel: { not: rep.nivel } }, select: { id: true } });
        await rechaza(g.reinscribir(tx, { estudianteId: rep.estudianteId, cursoId: otroNivel.id, usuarioId: directorId }), 400, 'solo en el mismo nivel');
        const mismo = await tx.curso.findFirst({ where: { nivel: rep.nivel }, select: { id: true } });
        const r = await g.reinscribir(tx, { estudianteId: rep.estudianteId, cursoId: mismo.id, usuarioId: directorId });
        ok(r.gestion === NUEVA, `reinscrito en ${r.curso} (${r.gestion})`);
        const hist = await tx.inscripcion.findUnique({ where: { estudianteId_gestion: { estudianteId: rep.estudianteId, gestion: ORIGEN } } });
        ok(hist.estado === 'REPROBADO', 'su inscripción 2026 conserva el resultado REPROBADO');
        await rechaza(g.reinscribir(tx, { estudianteId: rep.estudianteId, cursoId: mismo.id, usuarioId: directorId }), 409, 'no se reinscribe dos veces');
      }

      console.log('\n8. Historial 2026 intacto');
      const despues = await conteosHistoricos(tx);
      const notasPrueba = await tx.nota.count({ where: { materiaProgramada: { gestion: ORIGEN } } }) - antesFuera.notas;
      for (const k of Object.keys(antesFuera)) {
        if (k === 'notas') continue;
        ok(despues[k] === antesFuera[k], `${k}: ${antesFuera[k]} → ${despues[k]}`);
      }
      ok(notasPrueba >= 0, `notas de 2026: ${antesFuera.notas} (+${notasPrueba} completadas solo para esta prueba)`);
      const otrosIds = await tx.usuario.count();
      ok(otrosIds === antesFuera.usuarios, 'no se crearon ni borraron cuentas');

      throw new Error(REVERTIR);
    }, { timeout: 900_000, maxWait: 30_000 });
  } catch (e) {
    if (e.message !== REVERTIR) throw e;
  }
  invalidarGestiones();

  console.log('\n9. Después de revertir: la base quedó como estaba');
  const final = await conteosHistoricos(prisma);
  ok(JSON.stringify(final) === JSON.stringify(antesFuera), 'mismos conteos que antes de la prueba');
  const sumaNotasDespues = await prisma.nota.aggregate({ where: { materiaProgramada: { gestion: ORIGEN } }, _sum: { total: true } });
  ok(sumaNotasDespues._sum.total === sumaNotasAntes._sum.total, 'mismas notas (suma de totales idéntica)');
  const gestiones = await prisma.gestionAcademica.findMany({ select: { anio: true, estado: true } });
  ok(gestiones.length === 1 && gestiones[0].estado === 'ACTIVA', `gestiones: ${JSON.stringify(gestiones)}`);

  console.log(fallas ? `\n✖ ${fallas} verificación(es) fallida(s)` : '\n✔ Todas las verificaciones pasaron (nada quedó guardado)');
  process.exitCode = fallas ? 1 : 0;
}

main().catch((e) => { console.error('Error:', e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
