const prisma = require('../lib/prisma');
const { esIdValido, esIdConFormato } = require('../lib/acceso');
const { idsUsuariosQueCoinciden, MAX_CONSULTA } = require('../lib/busqueda');
const {
  normalizarEmail, normalizarNombre, esRolGestionable,
} = require('../lib/validaciones');
const {
  ErrorEspecialidad, materiasElegidas, datosCrearDocente, datosActualizarDocente,
} = require('../services/especialidadService');
const acceso = require('../services/accesoService');
const { enviarInvitacion } = require('../services/correo/correosCuenta');
const config = require('../config/correo');
const { gestionVigente } = require('../lib/gestionVigente');

// Gestión de usuarios (solo DIRECTOR; ver usuarios.routes.js).
// - El Director crea Docentes (PROFESOR), Administrativos y Estudiantes; no puede
//   crear otro Director ni asignar ese rol.
// - El Director NO escribe contraseñas: al crear una cuenta elige enviar una
//   INVITACIÓN por correo (la persona crea su contraseña con un enlace de un solo
//   uso, 72 h) o generar una CONTRASEÑA TEMPORAL única (se muestra una sola vez,
//   vence en 72 h y obliga a crear una personal al primer ingreso). Las contraseñas
//   se guardan SOLO como hash bcrypt y nunca se devuelven (ver accesoService.js).
// - Estudiante: curso y correo del tutor obligatorios.
// - Docente: su especialidad son las materias que dicta (una o varias), elegidas de
//   las materias registradas (`materiasIds`). El texto `especialidad` se completa
//   con sus nombres. Por compatibilidad se acepta aún `especialidad` como texto.
// - No se cambia el rol de un Estudiante o Docente (sus notas, asistencia o
//   materias dependen de ese perfil): se crea un usuario nuevo.
// - Desactivar no borra nada: el usuario no puede ingresar, deja de aparecer en
//   las listas del docente y su historial académico se conserva.
// El Director no puede cambiar su propio rol ni desactivar su propia cuenta.

// Género (lo registra la Dirección; para el estudiante es la columna SEXO del registro oficial)
const GENEROS = ['FEMENINO', 'MASCULINO', 'OTRO', 'PREFIERO_NO_DECIR'];
const generoValido = (valor) => {
  if (valor === undefined) return undefined;
  if (valor === null || valor === '') return null;
  if (!GENEROS.includes(valor)) throw new ErrorUsuario(400, 'Género no válido');
  return valor;
};

const ETIQUETA_ROL = { PROFESOR: 'Docente', ADMINISTRATIVO: 'Administrativo', ESTUDIANTE: 'Estudiante', DIRECTOR: 'Director' };

const SELECT_USUARIO = {
  id: true,
  nombre: true,
  email: true,
  rol: true,
  activo: true,
  genero: true,
  estudiante: {
    select: {
      emailTutor: true,
      curso: { select: { id: true, nivel: true, paralelo: true } },
    },
  },
  docente: {
    select: {
      especialidad: true,
      especialidades: { select: { materia: { select: { id: true, nombre: true, nivel: true, niveles: true } } } },
    },
  },
};

const esEmailDuplicado = (error) => error?.code === 'P2002';

class ErrorUsuario extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

// Especialidad del docente: texto de 1 a 100 caracteres
const normalizarEspecialidad = (valor) => normalizarNombre(valor);

// Curso existente a partir del id recibido
async function cursoValido(cursoId) {
  if (!esIdValido(cursoId)) throw new ErrorUsuario(400, 'Seleccione un curso válido para el estudiante');
  const curso = await prisma.curso.findUnique({ where: { id: cursoId }, select: { id: true } });
  if (!curso) throw new ErrorUsuario(404, 'Curso no encontrado');
  return curso;
}

// Correo del tutor (obligatorio para estudiantes: recibe los avisos de riesgo y faltas)
function emailTutorValido(valor, emailEstudiante) {
  const emailTutor = normalizarEmail(valor);
  if (!emailTutor) throw new ErrorUsuario(400, 'El correo del tutor no es válido');
  if (emailTutor === emailEstudiante) {
    throw new ErrorUsuario(400, 'El correo del tutor debe ser distinto del correo del estudiante');
  }
  return emailTutor;
}

const responderError = (res, error, contexto, mensaje) => {
  if (error instanceof ErrorUsuario || error instanceof ErrorEspecialidad) return res.status(error.status).json({ error: error.message });
  if (esEmailDuplicado(error)) return res.status(409).json({ error: 'Ya existe un usuario con ese correo' });
  console.error(`Error en ${contexto}:`, error?.message);
  return res.status(500).json({ error: mensaje });
};

// GET /api/usuarios?pagina=1&porPagina=25&q=&rol=&estado=&cursoId=
// Paginado en el servidor (el colegio tiene más de mil usuarios): devuelve solo la
// página pedida y los totales por rol para las pestañas e indicadores.
const POR_PAGINA = [10, 25, 50, 100];
const ROLES = ['DIRECTOR', 'PROFESOR', 'ADMINISTRATIVO', 'ESTUDIANTE'];

function filtrosListado(query) {
  const pagina = query.pagina === undefined ? 1 : Number(query.pagina);
  if (!Number.isInteger(pagina) || pagina < 1 || pagina > 100000) throw new ErrorUsuario(400, 'Página no válida');
  const porPagina = query.porPagina === undefined ? 25 : Number(query.porPagina);
  if (!POR_PAGINA.includes(porPagina)) throw new ErrorUsuario(400, 'Cantidad por página no válida');
  const rol = query.rol || undefined;
  if (rol && !ROLES.includes(rol)) throw new ErrorUsuario(400, 'Rol no válido');
  const estado = query.estado || undefined;
  if (estado && !['ACTIVO', 'INACTIVO'].includes(estado)) throw new ErrorUsuario(400, 'Estado no válido');
  const cursoId = query.cursoId || undefined;
  if (cursoId && !esIdConFormato(cursoId)) throw new ErrorUsuario(400, 'Curso no válido');
  const q = typeof query.q === 'string' ? query.q.slice(0, MAX_CONSULTA) : '';
  return { pagina, porPagina, rol, estado, cursoId, q };
}

const getUsuarios = async (req, res) => {
  try {
    const f = filtrosListado(req.query);
    const ids = await idsUsuariosQueCoinciden(prisma, f.q);
    const where = {
      ...(f.rol ? { rol: f.rol } : {}),
      ...(f.estado ? { activo: f.estado === 'ACTIVO' } : {}),
      // Estudiantes del curso en la gestión vigente (018)
      ...(f.cursoId ? { estudiante: { cursoId: f.cursoId, gestion: (await gestionVigente()).anio } } : {}),
      ...(ids ? { id: { in: ids } } : {}),
    };
    const [total, usuarios, porRol, inactivos] = await Promise.all([
      prisma.usuario.count({ where }),
      prisma.usuario.findMany({
        where,
        select: { ...SELECT_USUARIO, creadoEn: true, debeCambiarPassword: true, passwordTemporalExpira: true },
        orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
        skip: (f.pagina - 1) * f.porPagina,
        take: f.porPagina,
      }),
      prisma.usuario.groupBy({ by: ['rol'], _count: { _all: true } }),
      prisma.usuario.count({ where: { activo: false } }),
    ]);
    const estados = await acceso.estadosDeAcceso(usuarios);
    const conteos = Object.fromEntries(ROLES.map((r) => [r, porRol.find((g) => g.rol === r)?._count._all || 0]));
    res.json({
      usuarios: usuarios.map(({ debeCambiarPassword, passwordTemporalExpira, ...u }) => ({ ...u, acceso: estados.get(u.id) })),
      total,
      pagina: f.pagina,
      porPagina: f.porPagina,
      conteos: { ...conteos, total: Object.values(conteos).reduce((a, b) => a + b, 0), inactivos },
    });
  } catch (error) {
    responderError(res, error, 'getUsuarios', 'Error al obtener los usuarios');
  }
};

// POST /api/usuarios
const createUsuario = async (req, res) => {
  try {
    const body = req.body || {};
    const nombre = normalizarNombre(body.nombre);
    const email = normalizarEmail(body.email);
    const { rol } = body;
    const metodo = body.acceso === 'TEMPORAL' ? 'TEMPORAL' : 'INVITACION';

    if (!nombre) throw new ErrorUsuario(400, 'El nombre es obligatorio (máximo 100 caracteres)');
    if (!email) throw new ErrorUsuario(400, 'El correo electrónico no es válido');
    if (!esRolGestionable(rol)) throw new ErrorUsuario(400, 'Rol inválido: puede crear Docentes, Administrativos o Estudiantes');
    if (body.password !== undefined) throw new ErrorUsuario(400, 'La contraseña no se escribe al crear la cuenta: elija enviar una invitación o generar una contraseña temporal');
    if (metodo === 'INVITACION' && config.modo() === 'desactivado') {
      throw new ErrorUsuario(409, 'El envío de correos está desactivado: no se puede enviar la invitación. Elija «Contraseña temporal».');
    }

    const existente = await prisma.usuario.findUnique({ where: { email }, select: { id: true } });
    if (existente) throw new ErrorUsuario(409, 'Ya existe un usuario con ese correo');

    const data = {
      nombre,
      email,
      // Contraseña aleatoria que nadie conoce hasta que la persona cree la suya
      password: await acceso.contrasenaInutilizable(),
      rol,
    };
    const genero = generoValido(body.genero);
    if (genero) data.genero = genero;

    if (rol === 'ESTUDIANTE') {
      const curso = await cursoValido(body.cursoId);
      // Se inscribe en la gestión vigente (018; el trigger crea su inscripción)
      const vigente = await gestionVigente();
      if (vigente.estado === 'FINALIZADA') {
        throw new ErrorUsuario(409, `La gestión ${vigente.anio} está finalizada: cree la nueva gestión académica antes de registrar estudiantes`);
      }
      data.estudiante = {
        create: {
          cursoId: curso.id,
          gestion: vigente.anio,
          emailTutor: emailTutorValido(body.emailTutor, email),
        },
      };
    } else if (rol === 'PROFESOR') {
      if (body.materiasIds !== undefined) {
        data.docente = { create: datosCrearDocente(await materiasElegidas(prisma, body.materiasIds)) };
      } else {
        // Compatibilidad: especialidad como texto (scripts y seeds anteriores)
        const especialidad = normalizarEspecialidad(body.especialidad);
        if (!especialidad) throw new ErrorUsuario(400, 'Elige al menos una materia que dicte el docente.');
        data.docente = { create: { especialidad } };
      }
    }

    const nuevo = await prisma.usuario.create({ data, select: SELECT_USUARIO });
    res.set('Cache-Control', 'no-store');
    res.status(201).json({ ...nuevo, acceso: await darAcceso(nuevo, metodo, req.user.id) });
  } catch (error) {
    responderError(res, error, 'createUsuario', 'Error al crear el usuario');
  }
};

// PUT /api/usuarios/:id
const updateUsuario = async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body || {};
    if (!esIdValido(id)) throw new ErrorUsuario(400, 'Usuario inválido');

    const actual = await prisma.usuario.findUnique({
      where: { id },
      select: {
        id: true, email: true, rol: true,
        estudiante: { select: { id: true, gestion: true, cursoId: true } },
        docente: { select: { id: true } },
      },
    });
    if (!actual) throw new ErrorUsuario(404, 'Usuario no encontrado');

    const updateData = {};
    const genero = generoValido(body.genero);
    if (genero !== undefined) updateData.genero = genero;

    if (body.nombre !== undefined && body.nombre !== '') {
      const nombre = normalizarNombre(body.nombre);
      if (!nombre) throw new ErrorUsuario(400, 'El nombre no es válido (máximo 100 caracteres)');
      updateData.nombre = nombre;
    }

    if (body.email !== undefined && body.email !== '') {
      const email = normalizarEmail(body.email);
      if (!email) throw new ErrorUsuario(400, 'El correo electrónico no es válido');
      if (email !== actual.email) {
        const ocupado = await prisma.usuario.findUnique({ where: { email }, select: { id: true } });
        if (ocupado) throw new ErrorUsuario(409, 'Ya existe un usuario con ese correo');
      }
      updateData.email = email;
    }

    // Rol: solo se permite pasar de Administrativo a Docente (se crea su perfil).
    // El rol de un Estudiante o Docente no cambia, ni se asigna el de Director.
    let crearDocente = false;
    if (body.rol !== undefined && body.rol !== '' && body.rol !== actual.rol) {
      if (id === req.user.id) throw new ErrorUsuario(403, 'No puedes cambiar tu propio rol');
      if (!esRolGestionable(body.rol)) throw new ErrorUsuario(400, 'Rol inválido: puede asignar Docente, Administrativo o Estudiante');
      if (actual.rol === 'DIRECTOR') throw new ErrorUsuario(403, 'No se puede cambiar el rol del Director');
      if (actual.estudiante || actual.docente) {
        throw new ErrorUsuario(409, `No se puede cambiar el rol de un ${ETIQUETA_ROL[actual.rol]}: su historial depende de ese perfil. Cree un usuario nuevo con el rol correcto.`);
      }
      if (body.rol === 'ESTUDIANTE') {
        throw new ErrorUsuario(409, 'Para registrar un estudiante cree un usuario nuevo con su curso y el correo del tutor.');
      }
      crearDocente = body.rol === 'PROFESOR';
      updateData.rol = body.rol;
    }

    // El Director ya no asigna contraseñas: usa «Contraseña temporal» o «Reenviar invitación»
    if (body.password !== undefined && body.password !== '') {
      throw new ErrorUsuario(400, 'Las contraseñas no se asignan manualmente: use «Contraseña temporal» o «Reenviar invitación»');
    }

    // Cambio de contraseña o de rol → se cierran todas las sesiones de ese usuario
    if (updateData.password || updateData.rol) {
      updateData.tokenVersion = { increment: 1 };
    }

    // Datos del perfil de estudiante: curso y correo del tutor
    if (actual.estudiante) {
      const cambios = {};
      if (body.cursoId !== undefined && body.cursoId !== '' && body.cursoId !== actual.estudiante.cursoId) {
        // Solo se cambia el curso dentro de la gestión vigente (018): el de una gestión
        // finalizada es historial; la promoción y la reinscripción se hacen en Gestiones académicas
        const vigente = await gestionVigente();
        if (vigente.estado === 'FINALIZADA' || actual.estudiante.gestion !== vigente.anio) {
          throw new ErrorUsuario(409, `El estudiante no está inscrito en la gestión ${vigente.anio}: su curso se asigna en Ajustes → Gestiones académicas (promoción o reinscripción)`);
        }
        cambios.cursoId = (await cursoValido(body.cursoId)).id;
      }
      if (body.emailTutor !== undefined && body.emailTutor !== '') {
        cambios.emailTutor = emailTutorValido(body.emailTutor, updateData.email || actual.email);
      }
      if (Object.keys(cambios).length) updateData.estudiante = { update: cambios };
    }

    // Perfil de docente: materias que dicta (obligatorias al pasar de Administrativo a Docente)
    if (actual.docente || crearDocente) {
      if (body.materiasIds !== undefined) {
        const materias = await materiasElegidas(prisma, body.materiasIds);
        updateData.docente = crearDocente
          ? { create: datosCrearDocente(materias) }
          : { update: datosActualizarDocente(materias) };
      } else {
        // Compatibilidad: especialidad como texto
        let especialidad;
        if (body.especialidad !== undefined && body.especialidad !== '') {
          especialidad = normalizarEspecialidad(body.especialidad);
          if (!especialidad) throw new ErrorUsuario(400, 'La especialidad no es válida (máximo 100 caracteres)');
        }
        if (crearDocente) {
          if (!especialidad) throw new ErrorUsuario(400, 'Elige al menos una materia que dicte el docente.');
          updateData.docente = { create: { especialidad } };
        } else if (especialidad) {
          updateData.docente = { update: { especialidad } };
        }
      }
    }

    const actualizado = await prisma.usuario.update({
      where: { id },
      data: updateData,
      select: SELECT_USUARIO,
    });

    res.json(actualizado);
  } catch (error) {
    responderError(res, error, 'updateUsuario', 'Error al actualizar el usuario');
  }
};

// PATCH /api/usuarios/:id/estado — activar o desactivar (no borra nada)
const toggleEstado = async (req, res) => {
  try {
    const { id } = req.params;
    if (!esIdValido(id)) throw new ErrorUsuario(400, 'Usuario inválido');

    if (id === req.user.id) {
      throw new ErrorUsuario(403, 'No puedes desactivar tu propia cuenta');
    }

    const usuario = await prisma.usuario.findUnique({ where: { id }, select: { activo: true, rol: true } });
    if (!usuario) throw new ErrorUsuario(404, 'Usuario no encontrado');
    if (usuario.rol === 'DIRECTOR') throw new ErrorUsuario(403, 'No se puede desactivar la cuenta del Director');

    const actualizado = await prisma.usuario.update({
      where: { id },
      // Activar o desactivar → las sesiones anteriores dejan de valer
      data: { activo: !usuario.activo, tokenVersion: { increment: 1 } },
      select: SELECT_USUARIO,
    });

    res.json(actualizado);
  } catch (error) {
    responderError(res, error, 'toggleEstado', 'Error al cambiar el estado del usuario');
  }
};

// Entrega el acceso a una cuenta: invitación por correo o contraseña temporal
// realizadoPorId: el Director (queda en la auditoría, sin contraseñas ni enlaces)
async function darAcceso(usuario, metodo, realizadoPorId) {
  if (metodo === 'TEMPORAL') {
    const t = await acceso.asignarTemporal(usuario.id, undefined, realizadoPorId);
    // Se muestra UNA sola vez al Director para que la entregue en persona
    return { metodo, contrasenaTemporal: t.temporal, expiraEn: t.expiraEn };
  }
  const inv = await acceso.crearInvitacion(usuario.id, undefined, realizadoPorId);
  const envio = await enviarInvitacion({ usuarioId: usuario.id, nombre: usuario.nombre, email: usuario.email, rol: usuario.rol, token: inv.token });
  return {
    metodo,
    expiraEn: inv.expiraEn,
    enviada: Boolean(envio.creada),
    mensaje: envio.creada
      ? (config.redirigeTodo()
        ? `Invitación generada. Modo ${config.modo()}: el correo llega al destinatario de prueba, no a ${usuario.email}.`
        : `Se envió la invitación a ${usuario.email}. Vence en 72 horas.`)
      : 'La cuenta quedó creada, pero no se pudo enviar la invitación. Use «Reenviar invitación» o genere una contraseña temporal.',
  };
}

// Cuenta a la que el Director puede dar acceso (no a otro Director ni a cuentas desactivadas)
async function cuentaGestionable(id) {
  if (!esIdValido(id)) throw new ErrorUsuario(400, 'Usuario no válido');
  const u = await prisma.usuario.findUnique({ where: { id }, select: { id: true, nombre: true, email: true, rol: true, activo: true } });
  if (!u) throw new ErrorUsuario(404, 'Usuario no encontrado');
  if (!esRolGestionable(u.rol)) throw new ErrorUsuario(403, 'No se puede gestionar el acceso de una cuenta de Director');
  if (!u.activo) throw new ErrorUsuario(409, 'La cuenta está desactivada: actívela primero');
  return u;
}

// POST /api/usuarios/:id/invitacion — envía (o reenvía) la invitación
const reenviarInvitacion = async (req, res) => {
  try {
    if (config.modo() === 'desactivado') throw new ErrorUsuario(409, 'El envío de correos está desactivado: genere una contraseña temporal.');
    const u = await cuentaGestionable(req.params.id);
    const r = await darAcceso(u, 'INVITACION', req.user.id);
    res.status(r.enviada ? 200 : 502).json({ ok: r.enviada, ...r });
  } catch (error) {
    responderError(res, error, 'reenviarInvitacion', 'No se pudo enviar la invitación');
  }
};

// POST /api/usuarios/:id/contrasena-temporal — genera una nueva (cierra sus sesiones)
const generarTemporal = async (req, res) => {
  try {
    const u = await cuentaGestionable(req.params.id);
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, ...(await darAcceso(u, 'TEMPORAL', req.user.id)) });
  } catch (error) {
    responderError(res, error, 'generarTemporal', 'No se pudo generar la contraseña temporal');
  }
};

// GET /api/usuarios/opciones-acceso — ¿se pueden enviar invitaciones por correo?
const opcionesAcceso = (req, res) => {
  res.json({ envioCorreos: config.modo(), invitacionDisponible: config.modo() !== 'desactivado', vigenciaHoras: acceso.VIGENCIA_MS / 3600000 });
};

module.exports = {
  reenviarInvitacion,
  generarTemporal,
  opcionesAcceso,
  getUsuarios,
  createUsuario,
  updateUsuario,
  toggleEstado,
};
