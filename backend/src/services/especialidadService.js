// Especialidad del docente = materias que dicta, elegidas de las registradas (010).
// Las funciones reciben el cliente de Prisma (`db`) para poder probarlas sin la BD.

const MAX_TEXTO = 100; // docentes.especialidad: texto de hasta 100 caracteres

class ErrorEspecialidad extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

const esId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64;

// Texto de especialidad a partir de los nombres: «Matemáticas, Ciencias Sociales, Lenguaje»
function textoEspecialidad(nombres) {
  const texto = nombres.join(', ');
  return texto.length <= MAX_TEXTO ? texto : `${texto.slice(0, MAX_TEXTO - 1).trimEnd()}…`;
}

// Valida la lista de ids y devuelve las materias (id, nombre) en orden alfabético.
// Exige al menos una (la especialidad del docente es obligatoria).
async function materiasElegidas(db, materiasIds) {
  if (!Array.isArray(materiasIds)) throw new ErrorEspecialidad(400, 'Elige las materias que dicta el docente.');
  const ids = [...new Set(materiasIds)];
  if (!ids.length) throw new ErrorEspecialidad(400, 'Elige al menos una materia que dicte el docente.');
  if (ids.length > 50 || !ids.every(esId)) throw new ErrorEspecialidad(400, 'La lista de materias no es válida.');
  const materias = await db.materia.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } });
  if (materias.length !== ids.length) throw new ErrorEspecialidad(400, 'Alguna de las materias elegidas ya no existe. Actualiza la página e inténtalo de nuevo.');
  return materias.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

// Datos para crear el perfil de docente con sus materias
const datosCrearDocente = (materias) => ({
  especialidad: textoEspecialidad(materias.map((m) => m.nombre)),
  especialidades: { create: materias.map((m) => ({ materiaId: m.id })) },
});

// Datos para reemplazar las materias de un docente existente
const datosActualizarDocente = (materias) => ({
  especialidad: textoEspecialidad(materias.map((m) => m.nombre)),
  especialidades: { deleteMany: {}, create: materias.map((m) => ({ materiaId: m.id })) },
});

module.exports = {
  ErrorEspecialidad, textoEspecialidad, materiasElegidas, datosCrearDocente, datosActualizarDocente,
};
