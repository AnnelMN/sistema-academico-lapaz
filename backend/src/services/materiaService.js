// Materias: validación, listado, registro y edición.
// Las funciones reciben el cliente de Prisma (`db`) para poder probarlas sin la BD.
//
// Reglas:
// - Nombre de 2 a 80 caracteres (se quitan espacios sobrantes); nivel de 1 a 6;
//   carga horaria entera de 1 a 40 horas por semana.
// - No se repite una materia con el mismo nombre en el mismo nivel (sin distinguir
//   mayúsculas ni tildes: «Matemáticas» = «matematicas»). La misma materia sí puede
//   existir en varios niveles (Matemáticas de 1° y de 2° son registros distintos).
// - Editar conserva el id: las programaciones (horarios), notas y asistencia siguen
//   enlazadas. El NIVEL solo se puede cambiar si la materia no está programada en
//   ningún curso; nombre y carga horaria siempre se pueden cambiar.

const NIVELES = [1, 2, 3, 4, 5, 6];
const CARGA_MIN = 1;
const CARGA_MAX = 40;

const limpiarNombre = (t) => (typeof t === 'string' ? t.trim().replace(/\s+/g, ' ') : '');
const claveNombre = (t) => limpiarNombre(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const entero = (valor) => {
  const texto = String(valor ?? '').trim();
  return /^\d+$/.test(texto) ? Number(texto) : NaN;
};

// Normaliza y valida { nombre, nivel, cargaHoraria }. Devuelve { datos } o { error }.
function validarDatosMateria(body = {}) {
  const nombre = limpiarNombre(body.nombre);
  if (nombre.length < 2 || nombre.length > 80) {
    return { error: 'Escribe el nombre de la materia (de 2 a 80 caracteres).' };
  }
  const nivel = entero(body.nivel);
  if (!NIVELES.includes(nivel)) {
    return { error: 'Elige un nivel válido: de 1° a 6° de secundaria.' };
  }
  const cargaHoraria = entero(body.cargaHoraria);
  if (!Number.isInteger(cargaHoraria) || cargaHoraria < CARGA_MIN || cargaHoraria > CARGA_MAX) {
    return { error: `La carga horaria debe ser un número entero de ${CARGA_MIN} a ${CARGA_MAX} horas por semana.` };
  }
  return { datos: { nombre, nivel, cargaHoraria } };
}

const formatear = (m) => ({
  id: m.id,
  nombre: m.nombre,
  nivel: m.nivel,
  cargaHoraria: m.cargaHoraria,
  programaciones: m._count?.programaciones ?? 0,
});

const CONTEO = { _count: { select: { programaciones: true } } };

async function listarMaterias(db) {
  const materias = await db.materia.findMany({ orderBy: { nombre: 'asc' }, include: CONTEO });
  return materias.map(formatear);
}

// ¿Hay otra materia con el mismo nombre (sin mayúsculas ni tildes) en ese nivel?
async function buscarDuplicada(db, { nombre, nivel }, excluirId) {
  const delNivel = await db.materia.findMany({ where: { nivel }, select: { id: true, nombre: true } });
  const clave = claveNombre(nombre);
  return delNivel.find((m) => m.id !== excluirId && claveNombre(m.nombre) === clave) ?? null;
}

const mensajeDuplicada = (d) => `La materia «${d.nombre}» de ${d.nivel}° ya está registrada.`;

async function crearMateria(db, body) {
  const { datos, error } = validarDatosMateria(body);
  if (error) return { status: 400, body: { error } };
  const duplicada = await buscarDuplicada(db, datos);
  if (duplicada) return { status: 409, body: { error: mensajeDuplicada({ ...duplicada, nivel: datos.nivel }) } };
  const materia = await db.materia.create({ data: datos, include: CONTEO });
  return { status: 201, body: formatear(materia) };
}

async function actualizarMateria(db, id, body) {
  if (typeof id !== 'string' || !id) return { status: 400, body: { error: 'Materia no válida.' } };
  const { datos, error } = validarDatosMateria(body);
  if (error) return { status: 400, body: { error } };

  const actual = await db.materia.findUnique({ where: { id }, include: CONTEO });
  if (!actual) return { status: 404, body: { error: 'La materia no existe.' } };

  const programaciones = actual._count?.programaciones ?? 0;
  if (actual.nivel !== datos.nivel && programaciones > 0) {
    return {
      status: 409,
      body: {
        error: `No se puede cambiar el nivel de «${actual.nombre}» porque está programada en ${programaciones} `
          + `horario(s) de cursos de ${actual.nivel}°. Puedes cambiar el nombre y la carga horaria.`,
      },
    };
  }

  const duplicada = await buscarDuplicada(db, datos, id);
  if (duplicada) return { status: 409, body: { error: mensajeDuplicada({ ...duplicada, nivel: datos.nivel }) } };

  const materia = await db.materia.update({ where: { id }, data: datos, include: CONTEO });
  return { status: 200, body: formatear(materia) };
}

module.exports = {
  NIVELES, CARGA_MIN, CARGA_MAX, validarDatosMateria, listarMaterias, crearMateria, actualizarMateria,
};
