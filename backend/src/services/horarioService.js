// Horario por períodos (rol ADMINISTRATIVO / DIRECTOR).
// Las funciones reciben el cliente de Prisma (`db`) para poder probarlas sin la BD.
//
// Modelo:
// - MateriaProgramada = ASIGNACIÓN ACADÉMICA (materia + docente + curso + gestión).
//   A ella se enlazan notas, casillas y asistencia. Hay UNA por materia y curso en
//   la gestión, aunque la materia tenga varios períodos a la semana.
// - BloqueHorario = horas de clase de esa asignación: día + período inicial + cantidad.
// - JornadaCurso = por curso y día, si la jornada termina en el 6.º, 7.º o 8.º período.
//
// Validaciones: período 1–8 y cantidad 1–4; no cruza el recreo; no excede la jornada;
// la materia es del nivel del curso; el docente es un docente activo; el curso no tiene
// otra materia en esos períodos; el docente no tiene otra clase en esos períodos.
// Las clases de un docente desactivado no ocupan el espacio del curso (historial).
// Carga horaria (017): tras guardar se devuelven ALERTAS (exceso de carga autorizada
// o del máximo, carga curricular superada); nunca bloquean el guardado.

const {
  DIAS, PERIODOS, ULTIMOS_PERIODOS, JORNADA_POR_DEFECTO, MAX_PERIODOS_BLOQUE,
  finDe, cruzaRecreo, seSolapan, textoPeriodos,
} = require('../lib/periodos');
const { nivelesDe } = require('./materiaService');
const cargaHoraria = require('./cargaHorariaService');
const { anioVigente, gestionEditable, MENSAJE_SOLO_LECTURA } = require('../lib/gestionVigente');

const esId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64;
const nombreCurso = (c) => `${c.nivel}° ${c.paralelo}`;
const diaMinuscula = (d) => d.toLowerCase();
const entero = (v) => {
  const t = String(v ?? '').trim();
  return /^\d+$/.test(t) ? Number(t) : NaN;
};

// Gestión vigente (018): la ACTIVA o, si no hay, la PLANIFICADA en preparación
const gestionActual = (db) => anioVigente(db);

const error = (status, mensaje) => ({ status, body: { error: mensaje } });

function validarPosicion(body = {}) {
  const dia = DIAS.find((d) => d === body.dia);
  if (!dia) return { error: 'Elige un día de lunes a viernes.' };
  const periodoInicio = entero(body.periodoInicio);
  if (!(periodoInicio >= 1 && periodoInicio <= PERIODOS.length)) return { error: 'Elige un período inicial del 1.º al 8.º.' };
  const cantidad = entero(body.cantidad);
  if (!(cantidad >= 1 && cantidad <= MAX_PERIODOS_BLOQUE)) return { error: `La cantidad de períodos consecutivos debe ser de 1 a ${MAX_PERIODOS_BLOQUE}.` };
  if (finDe(periodoInicio, cantidad) > PERIODOS.length) return { error: 'El bloque termina después del 8.º período (13:15).' };
  if (cruzaRecreo(periodoInicio, cantidad)) {
    return { error: `El bloque cruza el recreo (10:40–10:55): ${textoPeriodos(periodoInicio, cantidad)}. Divídelo en dos bloques: uno hasta el 4.º período y otro desde el 5.º.` };
  }
  return { datos: { dia, periodoInicio, cantidad } };
}

async function jornadaDe(db, cursoId, gestion, dia) {
  const j = await db.jornadaCurso.findUnique({ where: { cursoId_gestion_dia: { cursoId, gestion, dia } } });
  return j?.ultimoPeriodo ?? JORNADA_POR_DEFECTO;
}

const INCLUIR_BLOQUE = {
  materiaProgramada: {
    select: {
      id: true, cursoId: true, docenteId: true, gestion: true,
      materia: { select: { id: true, nombre: true } },
      curso: { select: { id: true, nivel: true, paralelo: true } },
      docente: { select: { id: true, usuario: { select: { nombre: true, activo: true } } } },
    },
  },
};

const formatearBloque = (b) => ({
  id: b.id,
  dia: b.dia,
  periodoInicio: b.periodoInicio,
  cantidad: b.cantidad,
  asignacionId: b.materiaProgramada.id,
  materia: b.materiaProgramada.materia,
  docente: {
    id: b.materiaProgramada.docente.id,
    nombre: b.materiaProgramada.docente.usuario.nombre,
    activo: b.materiaProgramada.docente.usuario.activo,
  },
});

// Devuelve el mensaje del primer conflicto (curso o docente) o null
async function buscarConflicto(db, { curso, docenteId, gestion, dia, periodoInicio, cantidad, excluirBloqueIds = [] }) {
  const pos = { periodoInicio, cantidad };
  const delCurso = await db.bloqueHorario.findMany({
    where: {
      dia,
      id: { notIn: excluirBloqueIds },
      materiaProgramada: { cursoId: curso.id, gestion, docente: { usuario: { activo: true } } },
    },
    include: INCLUIR_BLOQUE,
  });
  const choqueCurso = delCurso.find((b) => seSolapan(b, pos));
  if (choqueCurso) {
    const mp = choqueCurso.materiaProgramada;
    return `Conflicto en ${nombreCurso(curso)}: el ${diaMinuscula(dia)}, ${textoPeriodos(choqueCurso.periodoInicio, choqueCurso.cantidad)} ya tiene ${mp.materia.nombre} (Prof. ${mp.docente.usuario.nombre}).`;
  }

  const delDocente = await db.bloqueHorario.findMany({
    where: { dia, id: { notIn: excluirBloqueIds }, materiaProgramada: { docenteId, gestion } },
    include: INCLUIR_BLOQUE,
  });
  const choqueDocente = delDocente.find((b) => seSolapan(b, pos));
  if (choqueDocente) {
    const mp = choqueDocente.materiaProgramada;
    return `Conflicto de docente: Prof. ${mp.docente.usuario.nombre} ya tiene ${mp.materia.nombre} en ${nombreCurso(mp.curso)} el ${diaMinuscula(dia)}, ${textoPeriodos(choqueDocente.periodoInicio, choqueDocente.cantidad)}.`;
  }
  return null;
}

async function verificarJornada(db, curso, gestion, dia, periodoInicio, cantidad) {
  const ultimo = await jornadaDe(db, curso.id, gestion, dia);
  if (finDe(periodoInicio, cantidad) > ultimo) {
    return `La jornada de ${nombreCurso(curso)} el ${diaMinuscula(dia)} termina en el ${ultimo}.º período (${PERIODOS[ultimo - 1].fin}): el bloque (${textoPeriodos(periodoInicio, cantidad)}) la excede.`;
  }
  return null;
}

async function docenteValido(db, docenteId) {
  if (!esId(docenteId)) return { error: 'Elige un docente.' };
  const docente = await db.docente.findUnique({
    where: { id: docenteId },
    select: { id: true, usuario: { select: { nombre: true, activo: true, rol: true } } },
  });
  if (!docente || docente.usuario.rol !== 'PROFESOR') return { error: 'El docente no existe.' };
  if (!docente.usuario.activo) return { error: `Prof. ${docente.usuario.nombre} está desactivado: no se le pueden asignar clases.` };
  return { docente };
}

// Ejecuta en una transacción SERIALIZABLE: si dos personas guardan a la vez en el
// mismo espacio, una de las dos recibe un aviso en lugar de duplicar la clase.
async function enTransaccion(db, fn) {
  if (typeof db.$transaction !== 'function') return fn(db); // BD simulada en pruebas
  try {
    return await db.$transaction(fn, { isolationLevel: 'Serializable' });
  } catch (err) {
    if (err?.code === 'P2034') return error(409, 'Otra persona modificó el horario al mismo tiempo. Vuelve a intentarlo.');
    throw err;
  }
}

// Agrega las alertas de carga a una respuesta correcta. Se calculan FUERA de la
// transacción y, si fallan, se omiten: son informativas y nunca impiden guardar.
async function conAlertas(db, respuesta, gestion) {
  if (respuesta.status >= 300) return respuesta;
  let alertas = [];
  try {
    alertas = await cargaHoraria.alertasTrasBloque(db, {
      docenteId: respuesta.body.docente.id, asignacionId: respuesta.body.asignacionId, gestion,
    });
  } catch (err) {
    console.error('Alertas de carga horaria:', err.message);
  }
  return { ...respuesta, body: { ...respuesta.body, alertas } };
}

async function crearBloque(dbRaiz, body = {}) {
  const { cursoId, materiaId, docenteId, asignacionId } = body;
  if (!esId(cursoId)) return error(400, 'Elige el curso.');
  if (!esId(materiaId)) return error(400, 'Elige la materia.');
  const { datos, error: errPos } = validarPosicion(body);
  if (errPos) return error(400, errPos);
  const gestion = await gestionActual(dbRaiz);
  if (!(await gestionEditable(gestion, dbRaiz))) return error(403, MENSAJE_SOLO_LECTURA(gestion));

  const r = await enTransaccion(dbRaiz, async (db) => {
    const curso = await db.curso.findUnique({ where: { id: cursoId } });
    if (!curso) return error(404, 'El curso no existe.');
    const materia = await db.materia.findUnique({ where: { id: materiaId } });
    if (!materia) return error(404, 'La materia no existe.');
    const niveles = nivelesDe(materia);
    if (!niveles.includes(curso.nivel)) {
      return error(400, `${materia.nombre} no está habilitada para ${curso.nivel}° (está habilitada para ${niveles.map((n) => `${n}°`).join(', ')}). `
        + `Para asignarla en ${nombreCurso(curso)}, agrégale el nivel ${curso.nivel}° en Materias.`);
    }
    const { docente, error: errDoc } = await docenteValido(db, docenteId);
    if (errDoc) return error(400, errDoc);

    const errJornada = await verificarJornada(db, curso, gestion, datos.dia, datos.periodoInicio, datos.cantidad);
    if (errJornada) return error(409, errJornada);

    // Asignación académica a la que se agrega el bloque
    let asignacion = null;
    if (asignacionId) {
      if (!esId(asignacionId)) return error(400, 'Asignación no válida.');
      asignacion = await db.materiaProgramada.findUnique({ where: { id: asignacionId } });
      if (!asignacion || asignacion.cursoId !== curso.id || asignacion.materiaId !== materia.id || asignacion.gestion !== gestion) {
        return error(400, 'La asignación no corresponde a ese curso, materia y gestión.');
      }
      if (asignacion.docenteId !== docente.id) return error(400, 'La asignación pertenece a otro docente.');
    } else {
      const existentes = await db.materiaProgramada.findMany({
        where: { cursoId: curso.id, materiaId: materia.id, gestion, docente: { usuario: { activo: true } } },
        include: {
          docente: { select: { usuario: { select: { nombre: true } } } },
          _count: { select: { bloques: true, casillas: true, notas: true, asistencias: true } },
        },
      });
      const deOtro = existentes.find((e) => e.docenteId !== docente.id);
      if (deOtro) {
        return error(409, `${materia.nombre} en ${nombreCurso(curso)} ya está asignada a Prof. ${deOtro.docente.usuario.nombre}. `
          + 'Una materia tiene un solo docente por curso: agrega los períodos con ese docente o edita la asignación.');
      }
      // Reutiliza la asignación del mismo docente (la que ya tiene períodos o más registros)
      const peso = (e) => e._count.bloques * 1000 + e._count.casillas + e._count.notas + e._count.asistencias;
      asignacion = existentes.sort((a, b) => peso(b) - peso(a))[0] ?? null;
    }

    const conflicto = await buscarConflicto(db, { curso, docenteId: docente.id, gestion, ...datos });
    if (conflicto) return error(409, conflicto);

    if (!asignacion) {
      asignacion = await db.materiaProgramada.create({
        data: { materiaId: materia.id, docenteId: docente.id, cursoId: curso.id, gestion, horario: null },
      });
    }
    const bloque = await db.bloqueHorario.create({
      data: { materiaProgramadaId: asignacion.id, ...datos },
      include: INCLUIR_BLOQUE,
    });
    return { status: 201, body: formatearBloque(bloque) };
  });
  return conAlertas(dbRaiz, r, gestion);
}

async function actualizarBloque(dbRaiz, id, body = {}) {
  if (!esId(id)) return error(400, 'Bloque no válido.');
  const { datos, error: errPos } = validarPosicion(body);
  if (errPos) return error(400, errPos);

  let gestion = null;
  const r = await enTransaccion(dbRaiz, async (db) => {
    const actual = await db.bloqueHorario.findUnique({ where: { id }, include: INCLUIR_BLOQUE });
    if (!actual) return error(404, 'El bloque no existe.');
    const mp = actual.materiaProgramada;
    const curso = mp.curso;
    gestion = mp.gestion;
    if (!(await gestionEditable(mp.gestion, db))) return error(403, MENSAJE_SOLO_LECTURA(mp.gestion));

    // Cambio de docente: afecta a TODA la asignación (todos sus períodos y su planilla)
    let docenteId = mp.docenteId;
    const cambiaDocente = esId(body.docenteId) && body.docenteId !== mp.docenteId;
    if (cambiaDocente) {
      const { docente, error: errDoc } = await docenteValido(db, body.docenteId);
      if (errDoc) return error(400, errDoc);
      const registros = await db.materiaProgramada.findUnique({
        where: { id: mp.id },
        select: { _count: { select: { notas: true, casillas: true, asistencias: true } } },
      });
      const c = registros._count;
      if (c.notas + c.casillas + c.asistencias > 0) {
        return error(409, `No se puede cambiar el docente de ${mp.materia.nombre} en ${nombreCurso(curso)} porque ya tiene notas o asistencia registradas por Prof. ${mp.docente.usuario.nombre}. `
          + 'Para conservar ese historial, desactiva al docente anterior desde Usuarios y asigna los períodos al nuevo.');
      }
      docenteId = docente.id;
    }

    const errJornada = await verificarJornada(db, curso, mp.gestion, datos.dia, datos.periodoInicio, datos.cantidad);
    if (errJornada) return error(409, errJornada);

    const conflicto = await buscarConflicto(db, { curso, docenteId, gestion: mp.gestion, ...datos, excluirBloqueIds: [id] });
    if (conflicto) return error(409, conflicto);

    if (cambiaDocente) {
      // Los demás períodos de la asignación pasan al nuevo docente: no deben chocar con sus clases
      const otros = await db.bloqueHorario.findMany({ where: { materiaProgramadaId: mp.id, id: { not: id } } });
      for (const b of otros) {
        const choque = await buscarConflicto(db, {
          curso, docenteId, gestion: mp.gestion, dia: b.dia, periodoInicio: b.periodoInicio, cantidad: b.cantidad,
          excluirBloqueIds: [b.id, id, ...otros.map((o) => o.id)],
        });
        if (choque) return error(409, choque);
      }
      await db.materiaProgramada.update({ where: { id: mp.id }, data: { docenteId } });
    }

    const bloque = await db.bloqueHorario.update({ where: { id }, data: datos, include: INCLUIR_BLOQUE });
    return { status: 200, body: formatearBloque(bloque) };
  });
  return conAlertas(dbRaiz, r, gestion);
}

// Quita un bloque de horario. La asignación (y sus notas y asistencia) se conserva.
async function eliminarBloque(db, id) {
  if (!esId(id)) return error(400, 'Bloque no válido.');
  const actual = await db.bloqueHorario.findUnique({ where: { id }, include: { materiaProgramada: { select: { gestion: true } } } });
  if (!actual) return error(404, 'El bloque no existe.');
  const gestionBloque = actual.materiaProgramada?.gestion;
  if (gestionBloque && !(await gestionEditable(gestionBloque, db))) return error(403, MENSAJE_SOLO_LECTURA(gestionBloque));
  await db.bloqueHorario.delete({ where: { id } });
  return { status: 200, body: { id } };
}

async function guardarJornada(dbRaiz, body = {}) {
  const { cursoId } = body;
  if (!esId(cursoId)) return error(400, 'Elige el curso.');
  const dia = DIAS.find((d) => d === body.dia);
  if (!dia) return error(400, 'Elige un día de lunes a viernes.');
  const ultimoPeriodo = entero(body.ultimoPeriodo);
  if (!ULTIMOS_PERIODOS.includes(ultimoPeriodo)) return error(400, 'La jornada termina en el 6.º, en el 7.º o en el 8.º período.');
  const gestion = await gestionActual(dbRaiz);
  if (!(await gestionEditable(gestion, dbRaiz))) return error(403, MENSAJE_SOLO_LECTURA(gestion));

  return enTransaccion(dbRaiz, async (db) => {
    const curso = await db.curso.findUnique({ where: { id: cursoId } });
    if (!curso) return error(404, 'El curso no existe.');
    if (ultimoPeriodo < JORNADA_POR_DEFECTO) {
      const fuera = (await db.bloqueHorario.findMany({
        where: { dia, materiaProgramada: { cursoId, gestion, docente: { usuario: { activo: true } } } },
        include: INCLUIR_BLOQUE,
      })).filter((b) => finDe(b.periodoInicio, b.cantidad) > ultimoPeriodo);
      if (fuera.length) {
        const b = fuera[0];
        return error(409, `No se puede terminar la jornada del ${diaMinuscula(dia)} en el ${ultimoPeriodo}.º período: ${b.materiaProgramada.materia.nombre} ocupa el ${finDe(b.periodoInicio, b.cantidad)}.º (${textoPeriodos(b.periodoInicio, b.cantidad)}). Muévela o acórtala primero.`);
      }
    }
    await db.jornadaCurso.upsert({
      where: { cursoId_gestion_dia: { cursoId, gestion, dia } },
      create: { cursoId, gestion, dia, ultimoPeriodo },
      update: { ultimoPeriodo },
    });
    return { status: 200, body: { cursoId, gestion, dia, ultimoPeriodo } };
  });
}

// Horario completo de un curso en la gestión: jornada por día, bloques y
// asignaciones antiguas (con el texto "Día-HH:MM" y sin períodos).
async function horarioDeCurso(db, cursoId) {
  if (!esId(cursoId)) return error(400, 'Elige el curso.');
  const gestion = await gestionActual(db);
  const curso = await db.curso.findUnique({ where: { id: cursoId } });
  if (!curso) return error(404, 'El curso no existe.');

  const jornadas = await db.jornadaCurso.findMany({ where: { cursoId, gestion } });
  const jornada = Object.fromEntries(DIAS.map((d) => [d, jornadas.find((j) => j.dia === d)?.ultimoPeriodo ?? JORNADA_POR_DEFECTO]));

  const bloques = await db.bloqueHorario.findMany({
    where: { materiaProgramada: { cursoId, gestion } },
    include: INCLUIR_BLOQUE,
    orderBy: [{ dia: 'asc' }, { periodoInicio: 'asc' }],
  });

  const antiguas = await db.materiaProgramada.findMany({
    where: { cursoId, gestion, bloques: { none: {} } },
    include: {
      materia: { select: { id: true, nombre: true, nivel: true, niveles: true } },
      docente: { select: { id: true, usuario: { select: { nombre: true, activo: true } } } },
      _count: { select: { notas: true, casillas: true, asistencias: true } },
    },
  });

  // Carga curricular del curso: períodos requeridos, programados y pendientes por materia
  let cargaCurricular = null;
  try {
    cargaCurricular = await cargaHoraria.pendientesCurso(db, curso, gestion);
  } catch (err) {
    console.error('Carga curricular del curso:', err.message);
  }

  return {
    status: 200,
    body: {
      curso: { id: curso.id, nivel: curso.nivel, paralelo: curso.paralelo },
      cargaCurricular,
      gestion,
      periodos: PERIODOS,
      jornada,
      bloques: bloques.map(formatearBloque),
      sinPeriodos: antiguas.map((a) => ({
        asignacionId: a.id,
        horarioAntiguo: a.horario,
        materia: a.materia,
        docente: { id: a.docente.id, nombre: a.docente.usuario.nombre, activo: a.docente.usuario.activo },
        registros: a._count,
      })),
    },
  };
}

module.exports = {
  gestionActual, validarPosicion, crearBloque, actualizarBloque, eliminarBloque, guardarJornada, horarioDeCurso,
};
