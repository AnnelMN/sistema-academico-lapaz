const crypto = require('crypto');
const { Prisma } = require('@prisma/client');
const prisma = require('../lib/prisma');
const { hoyLaPaz } = require('./periodoService');
const { validarPeriodos } = require('./periodosAdminService');
const { notaAnual } = require('./calificacionService');
const { registrarCambios } = require('./auditoriaService');
const { invalidarGestiones, gestionVigente } = require('../lib/gestionVigente');

// ════════════════════════════════════════════════════════════════════
// Gestiones académicas anuales (solo DIRECTOR). Ver prisma/sql/018.
//
// Ciclo de una gestión:  ACTIVA ──finalizar──▶ FINALIZADA
//                        (nueva) PLANIFICADA ──activar──▶ ACTIVA
//   1. FINALIZAR la gestión activa: se calcula el resultado de cada estudiante y
//      queda guardado en su inscripción. No se puede finalizar mientras algún
//      estudiante activo tenga una nota anual pendiente (decisión de la usuaria,
//      2026-12-13). La gestión pasa a solo lectura.
//   2. CREAR la gestión siguiente (PLANIFICADA): sus 3 trimestres, una copia de
//      las asignaciones (docente–materia–curso), horarios, jornadas y la
//      configuración de carga horaria de la gestión anterior, SIN notas, casillas,
//      autoevaluaciones, asistencias ni predicciones; y la PROMOCIÓN de los
//      estudiantes aprobados al nivel siguiente.
//   3. ACTIVAR la gestión nueva: solo una activa a la vez.
//
// Criterio de promoción (confirmado por la usuaria el 2026-12-13): un área se
// aprueba con nota anual ≥ umbral (51); el estudiante es PROMOVIDO con hasta
// MAX_AREAS_REPROBADAS (1) área reprobada; con más, REPROBADO: no pasa a la nueva
// gestión y queda pendiente de que el Director autorice su reinscripción en el
// mismo nivel. 6.º promovido = EGRESADO (no pasa a la nueva gestión). Un
// estudiante desactivado al cierre queda RETIRADO. Nunca se borra una cuenta ni
// un registro: la gestión anterior conserva todo su historial.
// Ningún paso envía correos.
// ════════════════════════════════════════════════════════════════════

const MAX_AREAS_REPROBADAS = 1;
const NIVEL_MAXIMO = 6;
const TIEMPO_TRANSACCION = { timeout: 180_000, maxWait: 20_000 };

class ErrorGestion extends Error {
  constructor(status, mensaje, extra = {}) {
    super(mensaje);
    this.status = status;
    this.extra = extra;
  }
}

const aISO = (f) => new Date(f).toISOString().slice(0, 10);
const nombreCurso = (c) => (c ? `${c.nivel}° ${c.paralelo}` : '—');
const ordenCurso = (a, b) => a.nivel - b.nivel || a.paralelo.localeCompare(b.paralelo);

// Ejecuta fn dentro de una transacción; si `db` ya es una transacción, la usa
// (así las pruebas controladas pueden revertir todo al final).
const enTransaccion = (db, fn) => (typeof db.$transaction === 'function' ? db.$transaction(fn, TIEMPO_TRANSACCION) : fn(db));

async function gestionExistente(db, anio) {
  const g = await db.gestionAcademica.findUnique({ where: { anio: Number(anio) } });
  if (!g) throw new ErrorGestion(404, `La gestión ${anio} no existe`);
  return g;
}

// ── Listado (pantalla Ajustes → Gestiones académicas) ───────────────
async function listarGestiones(db = prisma) {
  const [gestiones, periodos, inscripciones, asignaciones, vigente] = await Promise.all([
    db.gestionAcademica.findMany({ orderBy: { anio: 'desc' } }),
    db.periodoTrimestral.findMany({ orderBy: [{ gestion: 'desc' }, { trimestre: 'asc' }] }),
    db.inscripcion.groupBy({ by: ['gestion', 'estado'], _count: { _all: true } }),
    db.materiaProgramada.groupBy({ by: ['gestion'], _count: { _all: true } }),
    gestionVigente(db),
  ]);
  const hoy = hoyLaPaz();
  const lista = gestiones.map((g) => {
    const trimestres = periodos.filter((p) => p.gestion === g.anio)
      .map((p) => ({ trimestre: p.trimestre, fechaInicio: aISO(p.fechaInicio), fechaFin: aISO(p.fechaFin) }));
    const porEstado = Object.fromEntries(inscripciones.filter((i) => i.gestion === g.anio).map((i) => [i.estado, i._count._all]));
    return {
      anio: g.anio,
      estado: g.estado,
      gestionOrigen: g.gestionOrigen,
      creadoEn: g.creadoEn,
      activadaEn: g.activadaEn,
      finalizadaEn: g.finalizadaEn,
      trimestres,
      trimestreActivo: g.estado === 'ACTIVA' ? (trimestres.find((t) => hoy >= t.fechaInicio && hoy <= t.fechaFin)?.trimestre ?? null) : null,
      inscritos: Object.values(porEstado).reduce((s, n) => s + n, 0),
      resultados: porEstado,
      asignaciones: asignaciones.find((a) => a.gestion === g.anio)?._count._all ?? 0,
    };
  });
  const ultima = lista[0] || null;
  return {
    hoy,
    vigente,
    maxAreasReprobadas: MAX_AREAS_REPROBADAS,
    gestiones: lista,
    acciones: {
      finalizar: lista.find((g) => g.estado === 'ACTIVA')?.anio ?? null,
      crear: ultima && ultima.estado === 'FINALIZADA' ? ultima.anio + 1 : null,
      activar: lista.find((g) => g.estado === 'PLANIFICADA')?.anio ?? null,
    },
    pendientesReinscripcion: await pendientesReinscripcion(db, vigente),
  };
}

// ── Resultado de cada estudiante en una gestión ─────────────────────
/**
 * Evalúa a los estudiantes inscritos en la gestión con sus notas anuales por área.
 * resultado: PROMOVIDO | EGRESADO | REPROBADO | PENDIENTE | RETIRADO
 * En una gestión ya FINALIZADA devuelve también el estado guardado.
 */
async function evaluarCierre(db, anio) {
  const gestion = await gestionExistente(db, anio);
  const [config, inscripciones, asignaciones, notas] = await Promise.all([
    db.configuracion.findFirst({ select: { umbralAprobacion: true } }),
    db.inscripcion.findMany({
      where: { gestion: gestion.anio },
      select: {
        id: true, estado: true, areasReprobadas: true, cursoId: true,
        curso: { select: { nivel: true, paralelo: true } },
        estudiante: { select: { id: true, usuario: { select: { nombre: true, activo: true } } } },
      },
    }),
    db.materiaProgramada.findMany({
      where: { gestion: gestion.anio },
      select: { id: true, cursoId: true, materiaId: true, materia: { select: { nombre: true } }, docente: { select: { usuario: { select: { activo: true } } } } },
    }),
    db.nota.findMany({
      where: { materiaProgramada: { gestion: gestion.anio } },
      select: { estudianteId: true, materiaProgramadaId: true, trimestre: true, total: true },
    }),
  ]);
  const umbral = config?.umbralAprobacion ?? 51;

  const asignacionesDeCurso = new Map();
  for (const a of asignaciones) {
    if (!asignacionesDeCurso.has(a.cursoId)) asignacionesDeCurso.set(a.cursoId, []);
    asignacionesDeCurso.get(a.cursoId).push(a);
  }
  const notasDe = new Map(); // estudianteId → Map(mpId → Map(trimestre → total))
  for (const n of notas) {
    if (!notasDe.has(n.estudianteId)) notasDe.set(n.estudianteId, new Map());
    const porMp = notasDe.get(n.estudianteId);
    if (!porMp.has(n.materiaProgramadaId)) porMp.set(n.materiaProgramadaId, new Map());
    porMp.get(n.materiaProgramadaId).set(n.trimestre, n.total);
  }

  const estudiantes = inscripciones.map((ins) => {
    const propias = notasDe.get(ins.estudiante.id) || new Map();
    // Áreas del curso: una por materia. Cuenta la asignación de un docente activo o
    // aquella en la que el estudiante ya tiene notas (cambio de docente a mitad de año).
    const porMateria = new Map();
    for (const a of asignacionesDeCurso.get(ins.cursoId) || []) {
      if (a.docente?.usuario?.activo === false && !propias.has(a.id)) continue;
      if (!porMateria.has(a.materiaId)) porMateria.set(a.materiaId, { nombre: a.materia.nombre, ids: [] });
      porMateria.get(a.materiaId).ids.push(a.id);
    }
    const areas = [...porMateria.values()].map((m) => {
      const totales = [1, 2, 3].map((t) => {
        const valores = m.ids.map((id) => propias.get(id)?.get(t)).filter((v) => Number.isInteger(v));
        return valores.length ? valores[valores.length - 1] : null;
      });
      const completa = totales.every((v) => v !== null);
      const anual = completa ? notaAnual(totales) : null;
      return { area: m.nombre, t1: totales[0], t2: totales[1], t3: totales[2], anual, reprobada: anual !== null && anual < umbral };
    }).sort((a, b) => a.area.localeCompare(b.area));

    const pendientes = areas.filter((a) => a.anual === null).map((a) => a.area);
    const reprobadas = areas.filter((a) => a.reprobada).map((a) => a.area);
    let resultado;
    if (ins.estudiante.usuario.activo === false) resultado = 'RETIRADO';
    else if (areas.length === 0 || pendientes.length) resultado = 'PENDIENTE';
    else if (reprobadas.length > MAX_AREAS_REPROBADAS) resultado = 'REPROBADO';
    else resultado = ins.curso.nivel >= NIVEL_MAXIMO ? 'EGRESADO' : 'PROMOVIDO';

    return {
      inscripcionId: ins.id,
      estudianteId: ins.estudiante.id,
      nombre: ins.estudiante.usuario.nombre,
      activo: ins.estudiante.usuario.activo,
      cursoId: ins.cursoId,
      curso: nombreCurso(ins.curso),
      nivel: ins.curso.nivel,
      paralelo: ins.curso.paralelo,
      resultado: gestion.estado === 'FINALIZADA' ? ins.estado : resultado,
      areasReprobadas: gestion.estado === 'FINALIZADA' ? (ins.areasReprobadas ?? reprobadas.length) : reprobadas.length,
      reprobadas,
      pendientes,
      areas,
    };
  }).sort((a, b) => a.nivel - b.nivel || a.paralelo.localeCompare(b.paralelo) || a.nombre.localeCompare(b.nombre));

  const resumen = { PROMOVIDO: 0, EGRESADO: 0, REPROBADO: 0, PENDIENTE: 0, RETIRADO: 0, CURSANDO: 0 };
  for (const e of estudiantes) resumen[e.resultado] = (resumen[e.resultado] || 0) + 1;
  return { anio: gestion.anio, estado: gestion.estado, umbral, maxAreasReprobadas: MAX_AREAS_REPROBADAS, resumen, estudiantes };
}

// ── 1. Finalizar ────────────────────────────────────────────────────
async function finalizarGestion(db, anio, { confirmar = false, usuarioId }) {
  const gestion = await gestionExistente(db, anio);
  if (gestion.estado !== 'ACTIVA') throw new ErrorGestion(409, `Solo se puede finalizar la gestión activa (la ${gestion.anio} está ${gestion.estado.toLowerCase()})`);

  const evaluacion = await evaluarCierre(db, gestion.anio);
  const pendientes = evaluacion.estudiantes.filter((e) => e.resultado === 'PENDIENTE');
  if (pendientes.length) {
    throw new ErrorGestion(409, `No se puede finalizar la gestión ${gestion.anio}: ${pendientes.length} estudiante(s) tienen notas anuales pendientes. Complete sus calificaciones primero.`, {
      pendientes: pendientes.map((e) => ({ nombre: e.nombre, curso: e.curso, areas: e.pendientes })),
    });
  }
  if (confirmar !== true) throw new ErrorGestion(400, 'Confirme la finalización de la gestión');

  await enTransaccion(db, async (tx) => {
    // Evita que dos pedidos simultáneos finalicen dos veces
    const n = await tx.gestionAcademica.updateMany({
      where: { anio: gestion.anio, estado: 'ACTIVA' },
      data: { estado: 'FINALIZADA', finalizadaEn: new Date(), finalizadaPorId: usuarioId },
    });
    if (n.count !== 1) throw new ErrorGestion(409, 'La gestión ya no está activa');
    if (evaluacion.estudiantes.length) {
      const valores = evaluacion.estudiantes.map((e) => Prisma.sql`(${e.inscripcionId}, ${e.resultado}, ${e.areasReprobadas}::int)`);
      await tx.$executeRaw`UPDATE "inscripciones" AS i SET "estado" = v.estado, "areasReprobadas" = v.areas, "actualizadoEn" = CURRENT_TIMESTAMP
        FROM (VALUES ${Prisma.join(valores)}) AS v(id, estado, areas) WHERE i."id" = v.id`;
    }
    await registrarCambios(tx, [{
      entidad: 'GESTION_ACADEMICA', accion: 'MODIFICAR', entidadId: String(gestion.anio), usuarioId,
      valorAnterior: { anio: gestion.anio, estado: 'ACTIVA' },
      valorNuevo: { evento: 'FINALIZAR', anio: gestion.anio, estado: 'FINALIZADA', resultados: evaluacion.resumen },
    }]);
  });
  invalidarGestiones();
  return { anio: gestion.anio, resumen: evaluacion.resumen };
}

// ── 2. Crear la gestión siguiente ───────────────────────────────────
async function gestionAnteriorParaCrear(db) {
  const gestiones = await db.gestionAcademica.findMany({ orderBy: { anio: 'desc' } });
  if (!gestiones.length) throw new ErrorGestion(409, 'No hay ninguna gestión registrada');
  if (gestiones.some((g) => g.estado !== 'FINALIZADA')) {
    const abierta = gestiones.find((g) => g.estado !== 'FINALIZADA');
    throw new ErrorGestion(409, `Primero finalice la gestión ${abierta.anio} (está ${abierta.estado.toLowerCase()}): solo puede haber una gestión en curso`);
  }
  return gestiones[0];
}

// Fechas sugeridas: las de la gestión anterior, un año después
const sumarAnio = (iso) => {
  const [a, m, d] = iso.split('-').map(Number);
  const dia = m === 2 && d === 29 ? 28 : d;
  return `${a + 1}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
};

/** Vista previa de la nueva gestión: promoción con el curso de destino sugerido. */
async function prepararNuevaGestion(db = prisma) {
  const anterior = await gestionAnteriorParaCrear(db);
  const anio = anterior.anio + 1;
  const [cursos, inscripciones, periodos, asignaciones, jornadas] = await Promise.all([
    db.curso.findMany({ select: { id: true, nivel: true, paralelo: true } }),
    db.inscripcion.findMany({
      where: { gestion: anterior.anio },
      select: {
        estudianteId: true, estado: true, areasReprobadas: true, cursoId: true,
        curso: { select: { nivel: true, paralelo: true } },
        estudiante: { select: { usuario: { select: { nombre: true, activo: true } } } },
      },
    }),
    db.periodoTrimestral.findMany({ where: { gestion: anterior.anio }, orderBy: { trimestre: 'asc' } }),
    db.materiaProgramada.findMany({
      where: { gestion: anterior.anio, docente: { usuario: { activo: true } } },
      select: { id: true, _count: { select: { bloques: true } } },
    }),
    db.jornadaCurso.count({ where: { gestion: anterior.anio } }),
  ]);
  cursos.sort(ordenCurso);
  const cursoPor = (nivel, paralelo) => cursos.find((c) => c.nivel === nivel && c.paralelo === paralelo) || null;

  const estudiantes = inscripciones.map((i) => {
    const destino = i.estado === 'PROMOVIDO' ? cursoPor(i.curso.nivel + 1, i.curso.paralelo) : null;
    return {
      estudianteId: i.estudianteId,
      nombre: i.estudiante.usuario.nombre,
      activo: i.estudiante.usuario.activo,
      resultado: i.estado,
      areasReprobadas: i.areasReprobadas,
      cursoAnterior: nombreCurso(i.curso),
      nivelAnterior: i.curso.nivel,
      paraleloAnterior: i.curso.paralelo,
      destinoSugerido: destino?.id ?? null,
    };
  }).sort((a, b) => a.nivelAnterior - b.nivelAnterior || a.paraleloAnterior.localeCompare(b.paraleloAnterior) || a.nombre.localeCompare(b.nombre));

  return {
    anio,
    gestionAnterior: anterior.anio,
    trimestresSugeridos: periodos.length === 3
      ? periodos.map((p) => ({ trimestre: p.trimestre, fechaInicio: sumarAnio(aISO(p.fechaInicio)), fechaFin: sumarAnio(aISO(p.fechaFin)) }))
      : [1, 2, 3].map((t) => ({ trimestre: t, fechaInicio: '', fechaFin: '' })),
    copia: { asignaciones: asignaciones.length, bloques: asignaciones.reduce((s, a) => s + a._count.bloques, 0), jornadas },
    cursos,
    estudiantes,
    maxAreasReprobadas: MAX_AREAS_REPROBADAS,
  };
}

/**
 * Crea la gestión siguiente (PLANIFICADA).
 * destinos: { [estudianteId]: cursoId } para cambiar el paralelo sugerido de un promovido.
 */
async function crearGestion(db, { anio, trimestres, destinos = {}, confirmar = false, usuarioId }) {
  const previa = await prepararNuevaGestion(db);
  if (Number(anio) !== previa.anio) throw new ErrorGestion(400, `La nueva gestión debe ser la ${previa.anio} (la siguiente a la ${previa.gestionAnterior})`);
  let periodos;
  try {
    periodos = validarPeriodos(previa.anio, trimestres);
  } catch (e) {
    throw new ErrorGestion(400, e.message);
  }
  if (destinos === null || typeof destinos !== 'object' || Array.isArray(destinos)) throw new ErrorGestion(400, 'Destinos no válidos');

  const cursoDe = new Map(previa.cursos.map((c) => [c.id, c]));
  const promovidos = previa.estudiantes.filter((e) => e.resultado === 'PROMOVIDO');
  const sinDestino = [];
  const promociones = promovidos.map((e) => {
    const cursoId = destinos[e.estudianteId] || e.destinoSugerido;
    const curso = cursoDe.get(cursoId);
    if (!curso) { sinDestino.push(`${e.nombre} (${e.cursoAnterior})`); return null; }
    if (curso.nivel !== e.nivelAnterior + 1) throw new ErrorGestion(400, `${e.nombre} pasa de ${e.nivelAnterior}° a ${e.nivelAnterior + 1}°: elija un paralelo de ${e.nivelAnterior + 1}°`);
    return { estudianteId: e.estudianteId, cursoId: curso.id };
  }).filter(Boolean);
  if (sinDestino.length) {
    throw new ErrorGestion(400, `Elija el curso de destino de ${sinDestino.length} estudiante(s) promovido(s): no existe el mismo paralelo en el nivel siguiente`, { sinDestino });
  }
  if (confirmar !== true) throw new ErrorGestion(400, 'Confirme la creación de la nueva gestión');

  const origen = previa.gestionAnterior;
  const nueva = previa.anio;
  const resultado = await enTransaccion(db, async (tx) => {
    const existe = await tx.gestionAcademica.findUnique({ where: { anio: nueva } });
    if (existe) throw new ErrorGestion(409, `La gestión ${nueva} ya existe`);
    await tx.gestionAcademica.create({ data: { anio: nueva, estado: 'PLANIFICADA', gestionOrigen: origen, creadaPorId: usuarioId } });

    await tx.periodoTrimestral.createMany({
      data: periodos.map((p) => ({ gestion: nueva, trimestre: p.trimestre, fechaInicio: new Date(`${p.fechaInicio}T00:00:00Z`), fechaFin: new Date(`${p.fechaFin}T00:00:00Z`) })),
    });

    // Asignaciones vigentes (docente activo), con sus bloques de horario. Sin notas,
    // casillas ni asistencia: la planilla de la nueva gestión empieza vacía.
    const asignaciones = await tx.materiaProgramada.findMany({
      where: { gestion: origen, docente: { usuario: { activo: true } } },
      select: { id: true, materiaId: true, docenteId: true, cursoId: true, bloques: { select: { dia: true, periodoInicio: true, cantidad: true } } },
    });
    const nuevasAsignaciones = asignaciones.map((a) => ({ antes: a, id: crypto.randomUUID() }));
    if (nuevasAsignaciones.length) {
      await tx.materiaProgramada.createMany({
        data: nuevasAsignaciones.map(({ antes, id }) => ({ id, materiaId: antes.materiaId, docenteId: antes.docenteId, cursoId: antes.cursoId, gestion: nueva, horario: null })),
      });
    }
    const bloques = nuevasAsignaciones.flatMap(({ antes, id }) => antes.bloques.map((b) => ({ materiaProgramadaId: id, ...b })));
    if (bloques.length) await tx.bloqueHorario.createMany({ data: bloques });

    const jornadas = await tx.jornadaCurso.findMany({ where: { gestion: origen }, select: { cursoId: true, dia: true, ultimoPeriodo: true } });
    if (jornadas.length) await tx.jornadaCurso.createMany({ data: jornadas.map((j) => ({ ...j, gestion: nueva })), skipDuplicates: true });

    // Configuración de carga horaria (017): parámetros, carga curricular y designaciones vigentes
    // La carga curricular se copia ANTES que los parámetros: si la de origen está
    // consolidada (020), la nueva hereda el bloqueo y la BD ya no admitiría la copia.
    const curricular = await tx.cargaCurricular.findMany({ where: { gestion: origen }, select: { materiaId: true, nivel: true, periodosSemana: true, normaReferencia: true } });
    if (curricular.length) await tx.cargaCurricular.createMany({ data: curricular.map((c) => ({ ...c, gestion: nueva })), skipDuplicates: true });
    const parametro = await tx.parametroCarga.findUnique({ where: { gestion: origen } });
    if (parametro) {
      const { gestion: _g, actualizadoEn: _a, actualizadoPorId: _p, curricularEdicionHasta: _e, ...valores } = parametro;
      await tx.parametroCarga.create({ data: { ...valores, gestion: nueva, actualizadoPorId: usuarioId, curricularEdicionHasta: null } });
    }
    const designaciones = await tx.cargaDocente.findMany({
      where: { gestion: origen, vigenteHasta: null, docente: { usuario: { activo: true } } },
      select: { docenteId: true, tipo: true, horasMes: true, numeroItem: true, observacion: true },
    });
    if (designaciones.length) await tx.cargaDocente.createMany({ data: designaciones.map((d) => ({ ...d, gestion: nueva, creadoPorId: usuarioId })) });

    // Promoción: inscripción en la nueva gestión y curso actual del estudiante
    if (promociones.length) {
      await tx.inscripcion.createMany({
        data: promociones.map((p) => ({ estudianteId: p.estudianteId, gestion: nueva, cursoId: p.cursoId, estado: 'CURSANDO', origen: 'PROMOCION' })),
      });
      const valores = promociones.map((p) => Prisma.sql`(${p.estudianteId}, ${p.cursoId})`);
      await tx.$executeRaw`UPDATE "estudiantes" AS e SET "cursoId" = v.curso, "gestion" = ${nueva}::int
        FROM (VALUES ${Prisma.join(valores)}) AS v(id, curso) WHERE e."id" = v.id`;
    }

    const resumen = {
      asignaciones: nuevasAsignaciones.length, bloques: bloques.length, jornadas: jornadas.length,
      promovidos: promociones.length,
      egresados: previa.estudiantes.filter((e) => e.resultado === 'EGRESADO').length,
      pendientesReinscripcion: previa.estudiantes.filter((e) => e.resultado === 'REPROBADO' || e.resultado === 'RETIRADO').length,
    };
    await registrarCambios(tx, [{
      entidad: 'GESTION_ACADEMICA', accion: 'CREAR', entidadId: String(nueva), usuarioId,
      valorNuevo: { evento: 'CREAR', anio: nueva, estado: 'PLANIFICADA', gestionOrigen: origen, trimestres: periodos, ...resumen },
    }]);
    return resumen;
  });
  invalidarGestiones();
  return { anio: nueva, ...resultado };
}

// ── 3. Activar ──────────────────────────────────────────────────────
async function activarGestion(db, anio, { confirmar = false, usuarioId }) {
  const gestion = await gestionExistente(db, anio);
  if (gestion.estado !== 'PLANIFICADA') throw new ErrorGestion(409, `Solo se puede activar una gestión planificada (la ${gestion.anio} está ${gestion.estado.toLowerCase()})`);
  const otraActiva = await db.gestionAcademica.findFirst({ where: { estado: 'ACTIVA' } });
  if (otraActiva) throw new ErrorGestion(409, `Primero finalice la gestión ${otraActiva.anio}: solo puede haber una gestión activa`);
  const periodos = await db.periodoTrimestral.count({ where: { gestion: gestion.anio } });
  if (periodos !== 3) throw new ErrorGestion(409, `Configure los tres trimestres de la gestión ${gestion.anio} antes de activarla`);
  if (confirmar !== true) throw new ErrorGestion(400, 'Confirme la activación de la gestión');

  await enTransaccion(db, async (tx) => {
    const n = await tx.gestionAcademica.updateMany({
      where: { anio: gestion.anio, estado: 'PLANIFICADA' },
      data: { estado: 'ACTIVA', activadaEn: new Date(), activadaPorId: usuarioId },
    });
    if (n.count !== 1) throw new ErrorGestion(409, 'La gestión ya no está planificada');
    await tx.configuracion.updateMany({ data: { gestionActual: gestion.anio } });
    await registrarCambios(tx, [{
      entidad: 'GESTION_ACADEMICA', accion: 'MODIFICAR', entidadId: String(gestion.anio), usuarioId,
      valorAnterior: { anio: gestion.anio, estado: 'PLANIFICADA' }, valorNuevo: { evento: 'ACTIVAR', anio: gestion.anio, estado: 'ACTIVA' },
    }]);
  });
  invalidarGestiones();
  return { anio: gestion.anio };
}

// ── Reinscripción de reprobados (o retirados) en el mismo nivel ──────
async function pendientesReinscripcion(db, vigente) {
  if (!vigente || vigente.estado === 'FINALIZADA') return [];
  const anterior = await db.gestionAcademica.findFirst({ where: { anio: { lt: vigente.anio } }, orderBy: { anio: 'desc' } });
  if (!anterior) return [];
  const filas = await db.inscripcion.findMany({
    where: {
      gestion: anterior.anio,
      estado: { in: ['REPROBADO', 'RETIRADO'] },
      estudiante: { inscripciones: { none: { gestion: vigente.anio } } },
    },
    select: {
      estudianteId: true, estado: true, areasReprobadas: true,
      curso: { select: { nivel: true, paralelo: true } },
      estudiante: { select: { usuario: { select: { nombre: true, activo: true } } } },
    },
  });
  return filas.map((f) => ({
    estudianteId: f.estudianteId,
    nombre: f.estudiante.usuario.nombre,
    activo: f.estudiante.usuario.activo,
    resultado: f.estado,
    areasReprobadas: f.areasReprobadas,
    gestionAnterior: anterior.anio,
    cursoAnterior: nombreCurso(f.curso),
    nivel: f.curso.nivel,
    paralelo: f.curso.paralelo,
  })).sort((a, b) => a.nivel - b.nivel || a.paralelo.localeCompare(b.paralelo) || a.nombre.localeCompare(b.nombre));
}

async function reinscribir(db, { estudianteId, cursoId, usuarioId }) {
  if (typeof estudianteId !== 'string' || typeof cursoId !== 'string') throw new ErrorGestion(400, 'Elija el estudiante y el curso');
  const vigente = await gestionVigente(db);
  if (vigente.estado === 'FINALIZADA') throw new ErrorGestion(409, 'No hay una gestión activa ni planificada para reinscribir');
  const pendiente = (await pendientesReinscripcion(db, vigente)).find((p) => p.estudianteId === estudianteId);
  if (!pendiente) throw new ErrorGestion(409, `El estudiante no está pendiente de reinscripción en la gestión ${vigente.anio}`);
  const curso = await db.curso.findUnique({ where: { id: cursoId }, select: { id: true, nivel: true, paralelo: true } });
  if (!curso) throw new ErrorGestion(404, 'El curso no existe');
  if (curso.nivel !== pendiente.nivel) throw new ErrorGestion(400, `La reinscripción es en el mismo nivel: elija un paralelo de ${pendiente.nivel}°`);

  await enTransaccion(db, async (tx) => {
    await tx.inscripcion.create({ data: { estudianteId, gestion: vigente.anio, cursoId: curso.id, estado: 'CURSANDO', origen: 'REINSCRIPCION' } });
    await tx.estudiante.update({ where: { id: estudianteId }, data: { cursoId: curso.id, gestion: vigente.anio } });
    await registrarCambios(tx, [{
      entidad: 'GESTION_ACADEMICA', accion: 'CREAR', entidadId: String(vigente.anio), estudianteId, usuarioId,
      valorAnterior: { gestion: pendiente.gestionAnterior, curso: pendiente.cursoAnterior, resultado: pendiente.resultado },
      valorNuevo: { evento: 'REINSCRIBIR', gestion: vigente.anio, curso: nombreCurso(curso) },
    }]);
  });
  return { estudianteId, gestion: vigente.anio, curso: nombreCurso(curso) };
}

module.exports = {
  ErrorGestion,
  MAX_AREAS_REPROBADAS,
  listarGestiones,
  evaluarCierre,
  finalizarGestion,
  prepararNuevaGestion,
  crearGestion,
  activarGestion,
  pendientesReinscripcion,
  reinscribir,
};
