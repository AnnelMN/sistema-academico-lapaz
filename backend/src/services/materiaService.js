// Materias: validación, listado, registro y edición.
// Las funciones reciben el cliente de Prisma (`db`) para poder probarlas sin la BD.
//
// Reglas:
// - Nombre de 2 a 80 caracteres (se quitan espacios sobrantes); carga horaria entera
//   de 1 a 40 horas por semana.
// - Una materia se habilita para UNO O VARIOS niveles (1° a 6°): `niveles`. El campo
//   `nivel` se mantiene como nivel principal (el menor) por compatibilidad (009).
// - El nombre es único (sin distinguir mayúsculas ni tildes): para usar «Lenguaje» en
//   otro nivel se le agrega ese nivel, no se crea otro registro.
// - Editar conserva el id: asignaciones (horarios), notas y asistencia siguen enlazadas.
//   No se puede quitar un nivel en el que la materia ya tiene horarios asignados.

const NIVELES = [1, 2, 3, 4, 5, 6];
const CARGA_MIN = 1;
const CARGA_MAX = 40;

const limpiarNombre = (t) => (typeof t === 'string' ? t.trim().replace(/\s+/g, ' ') : '');
const claveNombre = (t) => limpiarNombre(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const textoNiveles = (lista) => lista.map((n) => `${n}°`).join(', ');

const entero = (valor) => {
  const texto = String(valor ?? '').trim();
  return /^\d+$/.test(texto) ? Number(texto) : NaN;
};

// Niveles de una materia guardada (las anteriores a 009 solo tenían `nivel`)
const nivelesDe = (m) => (Array.isArray(m.niveles) && m.niveles.length ? [...m.niveles].sort((a, b) => a - b) : [m.nivel]);

// Normaliza y valida { nombre, niveles (o nivel), cargaHoraria }. Devuelve { datos } o { error }.
function validarDatosMateria(body = {}) {
  const nombre = limpiarNombre(body.nombre);
  if (nombre.length < 2 || nombre.length > 80) {
    return { error: 'Escribe el nombre de la materia (de 2 a 80 caracteres).' };
  }
  const entrada = Array.isArray(body.niveles) ? body.niveles : [body.nivel];
  const niveles = [...new Set(entrada.map(entero))].sort((a, b) => a - b);
  if (!niveles.length || niveles.some((n) => !NIVELES.includes(n))) {
    return { error: 'Elige al menos un nivel válido: de 1° a 6° de secundaria.' };
  }
  const cargaHoraria = entero(body.cargaHoraria);
  if (!Number.isInteger(cargaHoraria) || cargaHoraria < CARGA_MIN || cargaHoraria > CARGA_MAX) {
    return { error: `La carga horaria debe ser un número entero de ${CARGA_MIN} a ${CARGA_MAX} horas por semana.` };
  }
  return { datos: { nombre, niveles, nivel: niveles[0], cargaHoraria } };
}

// Niveles de los cursos en los que la materia ya tiene asignaciones (horarios)
const nivelesConHorario = (m) => [...new Set((m.programaciones || []).map((p) => p.curso?.nivel).filter(Boolean))].sort((a, b) => a - b);

const formatear = (m) => ({
  id: m.id,
  nombre: m.nombre,
  nivel: nivelesDe(m)[0],
  niveles: nivelesDe(m),
  cargaHoraria: m.cargaHoraria,
  programaciones: m._count?.programaciones ?? 0,
  nivelesConHorario: nivelesConHorario(m),
});

const INCLUIR = {
  _count: { select: { programaciones: true } },
  programaciones: { select: { curso: { select: { nivel: true } } } },
};

// Carga oficial de cada materia por nivel en la gestión: la que fija el Director en
// Ajustes → Carga horaria (cargas_curriculares, 017). Si un nivel aún no tiene fila,
// se usa materias.cargaHoraria marcada como «oficial: false».
async function cargaOficial(db, gestion) {
  if (!db.cargaCurricular || !db.parametroCarga) return null; // clientes simulados de pruebas
  const [filas, parametros] = await Promise.all([
    db.cargaCurricular.findMany({ where: { gestion }, select: { materiaId: true, nivel: true, periodosSemana: true } }),
    db.parametroCarga.findUnique({ where: { gestion } }),
  ]);
  return {
    gestion,
    semanasPorMes: parametros?.semanasPorMes ?? 4,
    consolidada: Boolean(parametros?.curricularConsolidada),
    filas: new Map(filas.map((f) => [`${f.materiaId}:${f.nivel}`, f.periodosSemana])),
  };
}

const conCargaOficial = (m, oficial) => {
  const base = formatear(m);
  if (!oficial) return base;
  return {
    ...base,
    cargaOficial: {
      gestion: oficial.gestion,
      semanasPorMes: oficial.semanasPorMes,
      consolidada: oficial.consolidada,
      porNivel: Object.fromEntries(base.niveles.map((n) => {
        const fila = oficial.filas.get(`${m.id}:${n}`);
        const periodosSemana = fila ?? m.cargaHoraria;
        return [n, { periodosSemana, horasMes: periodosSemana * oficial.semanasPorMes, oficial: fila !== undefined }];
      })),
    },
  };
};

// opciones: { nivel?: 1–6 (solo las habilitadas para ese nivel), gestion?: año (agrega la carga oficial) }
async function listarMaterias(db, opciones = {}) {
  const { nivel = null, gestion = null } = opciones;
  const where = nivel ? { OR: [{ niveles: { has: nivel } }, { niveles: { isEmpty: true }, nivel }] } : undefined;
  const materias = await db.materia.findMany({ ...(where ? { where } : {}), orderBy: { nombre: 'asc' }, include: INCLUIR });
  const oficial = gestion ? await cargaOficial(db, gestion) : null;
  // Filtro también en memoria (clientes simulados que ignoran `where`)
  return materias.filter((m) => !nivel || nivelesDe(m).includes(nivel)).map((m) => conCargaOficial(m, oficial));
}

// ¿La carga curricular de la gestión está consolidada y cerrada (020)?
async function curricularBloqueada(db, gestion) {
  if (!gestion || !db.parametroCarga) return false;
  const p = await db.parametroCarga.findUnique({ where: { gestion } });
  if (!p?.curricularConsolidada) return false;
  return !(p.curricularEdicionHasta && new Date(p.curricularEdicionHasta) > new Date());
}

// ¿Hay otra materia con el mismo nombre (sin mayúsculas ni tildes)?
async function buscarDuplicada(db, nombre, excluirId) {
  const todas = await db.materia.findMany({ select: { id: true, nombre: true, nivel: true, niveles: true } });
  const clave = claveNombre(nombre);
  return todas.find((m) => m.id !== excluirId && claveNombre(m.nombre) === clave) ?? null;
}

const mensajeDuplicada = (d) => `La materia «${d.nombre}» ya está registrada (habilitada para ${textoNiveles(nivelesDe(d))}). `
  + 'Para usarla en otro nivel, edítala y agrega ese nivel: no hace falta otro registro.';

async function crearMateria(db, body) {
  const { datos, error } = validarDatosMateria(body);
  if (error) return { status: 400, body: { error } };
  const duplicada = await buscarDuplicada(db, datos.nombre);
  if (duplicada) return { status: 409, body: { error: mensajeDuplicada(duplicada) } };
  const materia = await db.materia.create({ data: datos, include: INCLUIR });
  return { status: 201, body: formatear(materia) };
}

// opciones.gestion: con la carga curricular consolidada no se cambian niveles ni carga base
async function actualizarMateria(db, id, body, opciones = {}) {
  if (typeof id !== 'string' || !id) return { status: 400, body: { error: 'Materia no válida.' } };
  const { datos, error } = validarDatosMateria(body);
  if (error) return { status: 400, body: { error } };

  const actual = await db.materia.findUnique({ where: { id }, include: INCLUIR });
  if (!actual) return { status: 404, body: { error: 'La materia no existe.' } };

  // No se quita un nivel en el que la materia ya tiene horarios (asignaciones)
  const conHorario = nivelesConHorario(actual);
  const quitados = conHorario.filter((n) => !datos.niveles.includes(n));
  if (quitados.length) {
    return {
      status: 409,
      body: {
        error: `No se puede quitar ${textoNiveles(quitados)} de «${actual.nombre}»: ya tiene horarios asignados en cursos de ese nivel. `
          + 'Puedes agregar niveles y cambiar el nombre o la carga horaria.',
      },
    };
  }

  const duplicada = await buscarDuplicada(db, datos.nombre, id);
  if (duplicada) return { status: 409, body: { error: mensajeDuplicada(duplicada) } };

  const cambiaConfiguracion = datos.cargaHoraria !== actual.cargaHoraria || datos.niveles.join(',') !== nivelesDe(actual).join(',');
  if (cambiaConfiguracion && await curricularBloqueada(db, opciones.gestion)) {
    return {
      status: 409,
      body: { error: `La carga horaria oficial de ${opciones.gestion} está consolidada: los niveles y las horas de «${actual.nombre}» no se pueden cambiar.` },
    };
  }

  const materia = await db.materia.update({ where: { id }, data: datos, include: INCLUIR });
  return { status: 200, body: formatear(materia) };
}

module.exports = {
  NIVELES, CARGA_MIN, CARGA_MAX, nivelesDe, validarDatosMateria, listarMaterias, crearMateria, actualizarMateria,
};
