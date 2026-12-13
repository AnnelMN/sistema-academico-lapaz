// Cursos: validación, listado con estudiantes activos, registro y edición.
// Las funciones reciben el cliente de Prisma (`db`) para poder probarlas sin la BD.
//
// Reglas:
// - Nivel entero de 1 a 6 (1° a 6° de secundaria); paralelo una letra de la A a la F.
// - Un curso (nivel + paralelo) es único: el curso es permanente y sirve para todas las
//   gestiones (las gestiones están en Estudiante y MateriaProgramada), por lo que no puede
//   repetirse en ninguna gestión. Lo garantiza también el índice único de la BD.
// - Editar no cambia el id del curso: estudiantes, horarios, notas y asistencia siguen
//   enlazados. El NIVEL solo se puede cambiar si el curso no tiene estudiantes (activos o
//   no) ni materias programadas; el paralelo siempre se puede cambiar.

const { anioVigente } = require('../lib/gestionVigente');
const NIVELES = [1, 2, 3, 4, 5, 6];
const PARALELOS = ['A', 'B', 'C', 'D', 'E', 'F'];

const nombreCurso = (nivel, paralelo) => `${nivel}° ${paralelo}`;

// Normaliza y valida { nivel, paralelo }. Devuelve { datos } o { error }.
function validarDatosCurso(body = {}) {
  const textoNivel = String(body.nivel ?? '').trim();
  const nivel = /^\d+$/.test(textoNivel) ? Number(textoNivel) : NaN;
  if (!NIVELES.includes(nivel)) {
    return { error: 'Elige un nivel válido: de 1° a 6° de secundaria.' };
  }
  const paralelo = typeof body.paralelo === 'string' ? body.paralelo.trim().toUpperCase() : '';
  if (!PARALELOS.includes(paralelo)) {
    return { error: 'Elige un paralelo válido: A, B, C, D, E o F.' };
  }
  return { datos: { nivel, paralelo } };
}

const esDuplicado = (error) => error?.code === 'P2002';

// Formato de salida: los campos de siempre (id, nivel, paralelo) más los conteos
function formatearCurso(curso) {
  return {
    id: curso.id,
    nivel: curso.nivel,
    paralelo: curso.paralelo,
    estudiantesActivos: curso._count?.estudiantesActivos ?? 0,
    estudiantesTotales: curso._count?.estudiantes ?? 0,
    materiasProgramadas: curso._count?.horarios ?? 0,
  };
}

// Conteos: estudiantes activos (usuario activo, mismo criterio que el panel del Director),
// todos los estudiantes del curso y materias programadas (horarios).
const CONTEOS = {
  _count: {
    select: {
      estudiantes: true,
      horarios: true,
    },
  },
};

async function conConteos(db, cursos) {
  if (!cursos.length) return [];
  // Conteo de estudiantes activos por curso en una sola consulta, solo los de la
  // gestión vigente (018): no cuenta egresados ni reprobados pendientes de reinscripción
  const gestion = await anioVigente(db);
  const activos = await db.estudiante.groupBy({
    by: ['cursoId'],
    where: { cursoId: { in: cursos.map((c) => c.id) }, gestion, usuario: { activo: true } },
    _count: { _all: true },
  });
  const porCurso = new Map(activos.map((a) => [a.cursoId, a._count._all]));
  return cursos.map((c) => formatearCurso({
    ...c,
    _count: { ...c._count, estudiantesActivos: porCurso.get(c.id) ?? 0 },
  }));
}

async function listarCursos(db) {
  const cursos = await db.curso.findMany({
    orderBy: [{ nivel: 'asc' }, { paralelo: 'asc' }],
    include: CONTEOS,
  });
  return conConteos(db, cursos);
}

async function obtenerCurso(db, id) {
  const curso = await db.curso.findUnique({ where: { id }, include: CONTEOS });
  if (!curso) return null;
  const [formateado] = await conConteos(db, [curso]);
  return formateado;
}

// Devuelve { status, body } para que el controlador solo responda
async function crearCurso(db, body) {
  const { datos, error } = validarDatosCurso(body);
  if (error) return { status: 400, body: { error } };

  const existente = await db.curso.findFirst({ where: datos });
  if (existente) {
    return { status: 409, body: { error: `El curso ${nombreCurso(datos.nivel, datos.paralelo)} ya está registrado.` } };
  }
  try {
    const curso = await db.curso.create({ data: datos });
    return { status: 201, body: await obtenerCurso(db, curso.id) };
  } catch (err) {
    // Dos registros al mismo tiempo: el índice único de la BD frena el segundo
    if (esDuplicado(err)) {
      return { status: 409, body: { error: `El curso ${nombreCurso(datos.nivel, datos.paralelo)} ya está registrado.` } };
    }
    throw err;
  }
}

async function actualizarCurso(db, id, body) {
  if (typeof id !== 'string' || !id) return { status: 400, body: { error: 'Curso no válido.' } };
  const { datos, error } = validarDatosCurso(body);
  if (error) return { status: 400, body: { error } };

  const actual = await obtenerCurso(db, id);
  if (!actual) return { status: 404, body: { error: 'El curso no existe.' } };

  if (actual.nivel === datos.nivel && actual.paralelo === datos.paralelo) {
    return { status: 200, body: actual }; // sin cambios
  }

  if (actual.nivel !== datos.nivel && (actual.estudiantesTotales > 0 || actual.materiasProgramadas > 0)) {
    const partes = [];
    if (actual.estudiantesTotales > 0) partes.push(`${actual.estudiantesTotales} estudiante(s)`);
    if (actual.materiasProgramadas > 0) partes.push(`${actual.materiasProgramadas} materia(s) programada(s)`);
    return {
      status: 409,
      body: {
        error: `No se puede cambiar el nivel de ${nombreCurso(actual.nivel, actual.paralelo)} porque tiene ${partes.join(' y ')}: `
          + 'sus notas, asistencia y horarios son de ese nivel. Solo puedes cambiar el paralelo.',
      },
    };
  }

  const otro = await db.curso.findFirst({ where: { ...datos, NOT: { id } } });
  if (otro) {
    return { status: 409, body: { error: `El curso ${nombreCurso(datos.nivel, datos.paralelo)} ya está registrado.` } };
  }

  try {
    await db.curso.update({ where: { id }, data: datos });
    return { status: 200, body: await obtenerCurso(db, id) };
  } catch (err) {
    if (esDuplicado(err)) {
      return { status: 409, body: { error: `El curso ${nombreCurso(datos.nivel, datos.paralelo)} ya está registrado.` } };
    }
    throw err;
  }
}

// Estudiantes ACTIVOS de un curso: solo id y nombre (ni correos, ni notas, ni asistencia).
// Lo usa la pantalla de Cursos del Administrativo para saber quiénes están en el curso.
async function listarEstudiantesCurso(db, id) {
  if (typeof id !== 'string' || !id) return { status: 400, body: { error: 'Curso no válido.' } };
  const curso = await db.curso.findUnique({ where: { id }, select: { id: true, nivel: true, paralelo: true } });
  if (!curso) return { status: 404, body: { error: 'El curso no existe.' } };
  const filas = await db.estudiante.findMany({
    where: { cursoId: id, gestion: await anioVigente(db), usuario: { activo: true } },
    select: { id: true, usuario: { select: { nombre: true } } },
    orderBy: { usuario: { nombre: 'asc' } },
  });
  return {
    status: 200,
    body: {
      curso: { id: curso.id, nivel: curso.nivel, paralelo: curso.paralelo },
      estudiantes: filas.map((e) => ({ id: e.id, nombre: e.usuario.nombre })),
    },
  };
}

module.exports = {
  NIVELES, PARALELOS, validarDatosCurso, listarCursos, crearCurso, actualizarCurso, listarEstudiantesCurso,
};
