const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../lib/prisma');
const { cifrar, descifrar, obtenerClave } = require('../lib/cifrado');
const { esContrasenaRobusta, MENSAJE_CONTRASENA, COSTO_BCRYPT, normalizarEmail } = require('../lib/validaciones');
const { registrarEventoCuenta } = require('./auditoriaService');
const { periodoActivo } = require('./periodoService');
const { anioVigente } = require('../lib/gestionVigente');
const config = require('../config/correo');

// ════════════════════════════════════════════════════════════════════
// Perfil del propio usuario (los 4 roles). Regla de la usuaria (2026-11-29):
//   · Estudiante, docente y administrativo: solo pueden cambiar su CONTRASEÑA; ven su
//     correo y sus datos institucionales en solo lectura.
//   · Director: además su género, teléfono, preferencias y su correo de inicio de
//     sesión (verificando un código enviado al correo NUEVO).
// Sin fotografía de perfil (se retiró a pedido de la usuaria).
// Cada cambio de contraseña o de correo queda en la auditoría (sin valores secretos).
// El id del usuario SIEMPRE sale del token (nunca del cuerpo de la solicitud).
// ════════════════════════════════════════════════════════════════════

const GENEROS = Object.freeze(['FEMENINO', 'MASCULINO', 'OTRO', 'PREFIERO_NO_DECIR']);
// Roles que pueden editar sus datos personales y su correo desde el perfil
const EDITA_DATOS = Object.freeze(['DIRECTOR']);
const puedeEditarDatos = (rol) => EDITA_DATOS.includes(rol);
const VIGENCIA_CODIGO_MS = 15 * 60 * 1000;
const MAX_INTENTOS_CODIGO = 5;

class ErrorPerfil extends Error {
  constructor(status, mensaje) { super(mensaje); this.status = status; }
}

const preferenciasDe = (u) => ({ avisosSeguridad: u?.preferencias?.avisosSeguridad !== false });

// Teléfono: dígitos, espacios, guiones, paréntesis y un + inicial; 7 a 15 dígitos
function normalizarTelefono(valor) {
  if (valor === null || valor === undefined || String(valor).trim() === '') return null;
  const texto = String(valor).trim();
  if (!/^\+?[\d\s()-]{7,25}$/.test(texto)) throw new ErrorPerfil(400, 'El teléfono no es válido (solo números, espacios, guiones y + al inicio)');
  const digitos = texto.replace(/\D/g, '').length;
  if (digitos < 7 || digitos > 15) throw new ErrorPerfil(400, 'El teléfono debe tener entre 7 y 15 dígitos');
  return texto.replace(/\s+/g, ' ');
}

// Token de sesión (mismo formato que auth.controller.js)
const emitirToken = (u) => jwt.sign(
  { id: u.id, rol: u.rol, email: u.email, tv: u.tokenVersion },
  process.env.JWT_SECRET,
  { expiresIn: process.env.JWT_EXPIRES_IN || '4h' },
);
const usuarioSesion = (u) => ({
  id: u.id, nombre: u.nombre, email: u.email, rol: u.rol,
  estudianteId: u.estudiante?.id, docenteId: u.docente?.id,
});
const SELECT_SESION = { id: true, nombre: true, email: true, rol: true, tokenVersion: true, estudiante: { select: { id: true } }, docente: { select: { id: true } } };

// a***@dominio: en la auditoría no hace falta el correo completo
const ocultarCorreo = (email) => {
  const [u, d] = String(email || '').split('@');
  return d ? `${u.slice(0, 2)}${'*'.repeat(Math.max(1, u.length - 2))}@${d}` : '';
};

const hashCodigo = (codigo) => crypto.createHmac('sha256', obtenerClave()).update(`perfil:${codigo}`).digest('hex');

// ── Información según el rol (solo lectura) ──────────────────────────
const FUNCIONES = {
  DIRECTOR: [
    'Gestionar usuarios (crear, editar, activar y desactivar).',
    'Ver notas, asistencia, predicciones y reportes de toda la unidad educativa.',
    'Configurar los trimestres y revisar la auditoría de cambios.',
    'Enviar y supervisar las notificaciones a los tutores.',
  ],
  ADMINISTRATIVO: [
    'Registrar y editar materias, cursos y paralelos.',
    'Asignar docentes a las materias de cada curso.',
    'Organizar los horarios por períodos y resolver conflictos de horario.',
    'Consultar las listas de estudiantes por curso.',
  ],
};
const SIN_PERMISO = {
  ADMINISTRATIVO: [
    'Ver o modificar notas individuales.',
    'Ver predicciones de riesgo académico.',
    'Gestionar usuarios o enviar notificaciones a los tutores.',
  ],
};

async function infoRol(u, db) {
  const gestion = await anioVigente(db);
  const activo = await periodoActivo(db);
  const trimestreActivo = activo ? { gestion: activo.gestion, trimestre: activo.trimestre, fechaInicio: activo.fechaInicio, fechaFin: activo.fechaFin } : null;

  if (u.rol === 'PROFESOR' && u.docente) {
    const [docente, asignaciones] = await Promise.all([
      db.docente.findUnique({ where: { id: u.docente.id }, select: { especialidad: true, especialidades: { select: { materia: { select: { nombre: true } } } } } }),
      db.materiaProgramada.findMany({
        where: { docenteId: u.docente.id, gestion },
        select: {
          id: true, materia: { select: { nombre: true } }, curso: { select: { id: true, nivel: true, paralelo: true } },
          bloques: { select: { cantidad: true } },
        },
        orderBy: [{ curso: { nivel: 'asc' } }, { materia: { nombre: 'asc' } }],
      }),
    ]);
    const conteos = await db.estudiante.groupBy({
      by: ['cursoId'], where: { cursoId: { in: [...new Set(asignaciones.map((a) => a.curso.id))] }, gestion, usuario: { activo: true } }, _count: { _all: true },
    });
    const porCurso = new Map(conteos.map((c) => [c.cursoId, c._count._all]));
    return {
      trimestreActivo,
      especialidades: docente?.especialidades?.length ? docente.especialidades.map((e) => e.materia.nombre) : (docente?.especialidad ? [docente.especialidad] : []),
      asignaciones: asignaciones.map((a) => ({
        materia: a.materia.nombre, curso: `${a.curso.nivel}° ${a.curso.paralelo}`,
        estudiantes: porCurso.get(a.curso.id) || 0, periodosSemana: a.bloques.reduce((s, b) => s + b.cantidad, 0),
      })),
    };
  }
  if (u.rol === 'ESTUDIANTE' && u.estudiante) {
    // Su curso y gestión: los de su última inscripción (018)
    const est = await db.estudiante.findUnique({ where: { id: u.estudiante.id }, select: { cursoId: true, gestion: true, curso: { select: { nivel: true, paralelo: true } } } });
    const materias = await db.materiaProgramada.findMany({
      where: { cursoId: est.cursoId, gestion: est.gestion ?? gestion },
      select: {
        materia: { select: { nombre: true } }, docente: { select: { usuario: { select: { nombre: true, activo: true } } } },
        bloques: { select: { id: true }, take: 1 },
      },
      orderBy: { materia: { nombre: 'asc' } },
    });
    // Mismo criterio que «Mi horario»: la asignación de un docente desactivado sin
    // períodos es historial y no se muestra
    const vigentes = materias.filter((m) => m.docente?.usuario?.activo !== false || m.bloques.length > 0);
    return {
      trimestreActivo,
      curso: `${est.curso.nivel}° ${est.curso.paralelo}`,
      gestion: est.gestion ?? gestion,
      materias: vigentes.map((m) => ({ materia: m.materia.nombre, docente: m.docente?.usuario?.activo ? m.docente.usuario.nombre : 'Docente por asignar' })),
    };
  }
  return { trimestreActivo, funciones: FUNCIONES[u.rol] || [], sinPermiso: SIN_PERMISO[u.rol] || [] };
}

// ── Lectura ──────────────────────────────────────────────────────────
async function obtenerPerfil(usuarioId, db = prisma) {
  const u = await db.usuario.findUnique({
    where: { id: usuarioId },
    select: {
      id: true, nombre: true, email: true, rol: true, genero: true, telefono: true, preferencias: true,
      twoFactorEnabled: true, creadoEn: true,
      estudiante: { select: { id: true } }, docente: { select: { id: true } },
    },
  });
  if (!u) throw new ErrorPerfil(404, 'Usuario no encontrado');
  const cambioPendiente = await db.codigoVerificacion.findFirst({
    where: { usuarioId, proposito: 'CAMBIO_CORREO', usado: false, expiraEn: { gt: new Date() } },
    orderBy: { creadoEn: 'desc' }, select: { dato: true, expiraEn: true },
  });
  let correoPendiente = null;
  try { correoPendiente = cambioPendiente?.dato ? descifrar(cambioPendiente.dato) : null; } catch { correoPendiente = null; }
  return {
    nombre: u.nombre, email: u.email, rol: u.rol, genero: u.genero, telefono: u.telefono,
    preferencias: preferenciasDe(u),
    puedeEditarDatos: puedeEditarDatos(u.rol),
    twoFactorEnabled: u.twoFactorEnabled, creadoEn: u.creadoEn,
    cambioCorreoPendiente: correoPendiente ? { email: correoPendiente, expiraEn: cambioPendiente.expiraEn } : null,
    envioCorreos: config.modo(),
    info: await infoRol(u, db),
  };
}

// ── Datos editables: género, teléfono, preferencias ──────────────────
async function actualizarDatos(usuarioId, body = {}, db = prisma) {
  const u = await db.usuario.findUnique({ where: { id: usuarioId }, select: { rol: true } });
  if (!u || !puedeEditarDatos(u.rol)) throw new ErrorPerfil(403, 'Sus datos los administra la Dirección. Desde su perfil solo puede cambiar su contraseña.');
  const data = {};
  if (body.genero !== undefined) {
    if (body.genero !== null && body.genero !== '' && !GENEROS.includes(body.genero)) throw new ErrorPerfil(400, 'Género no válido');
    data.genero = body.genero || null;
  }
  if (body.telefono !== undefined) data.telefono = normalizarTelefono(body.telefono);
  if (body.preferencias !== undefined) {
    if (typeof body.preferencias !== 'object' || body.preferencias === null) throw new ErrorPerfil(400, 'Preferencias no válidas');
    if (typeof body.preferencias.avisosSeguridad !== 'boolean') throw new ErrorPerfil(400, 'Preferencias no válidas');
    data.preferencias = { avisosSeguridad: body.preferencias.avisosSeguridad };
  }
  if (!Object.keys(data).length) throw new ErrorPerfil(400, 'No hay datos para actualizar');
  await db.usuario.update({ where: { id: usuarioId }, data });
}

// ── Contraseña ───────────────────────────────────────────────────────
// Exige la contraseña actual; cierra las demás sesiones (tokenVersion) y devuelve
// un token nuevo para la sesión actual.
async function cambiarContrasena(usuarioId, { actual, nueva }, db = prisma) {
  if (typeof actual !== 'string' || !actual) throw new ErrorPerfil(400, 'Escriba su contraseña actual');
  if (!esContrasenaRobusta(nueva)) throw new ErrorPerfil(400, MENSAJE_CONTRASENA);
  const u = await db.usuario.findUnique({ where: { id: usuarioId }, select: { password: true } });
  if (!u || !(await bcrypt.compare(actual, u.password))) throw new ErrorPerfil(401, 'La contraseña actual no es correcta');
  if (await bcrypt.compare(nueva, u.password)) throw new ErrorPerfil(400, 'La nueva contraseña debe ser distinta de la actual');
  const hash = await bcrypt.hash(nueva, COSTO_BCRYPT);
  const actualizado = await db.$transaction(async (tx) => {
    const r = await tx.usuario.update({
      where: { id: usuarioId },
      data: { password: hash, tokenVersion: { increment: 1 } },
      select: SELECT_SESION,
    });
    await registrarEventoCuenta(tx, { usuarioAfectadoId: usuarioId, realizadoPorId: usuarioId, evento: 'CONTRASENA_CAMBIADA' });
    return r;
  });
  return { token: emitirToken(actualizado), user: usuarioSesion(actualizado) };
}

// ── Correo de inicio de sesión ───────────────────────────────────────
// Paso 1: contraseña actual + correo nuevo → código de 6 dígitos al correo NUEVO.
async function solicitarCambioCorreo(usuarioId, { nuevoEmail, password }, db = prisma) {
  if (config.modo() === 'desactivado') throw new ErrorPerfil(409, 'El envío de correos está desactivado en el servidor: por ahora no se puede verificar un correo nuevo. Pida el cambio a la Dirección.');
  const email = normalizarEmail(nuevoEmail);
  if (!email) throw new ErrorPerfil(400, 'El correo nuevo no es válido');
  const u = await db.usuario.findUnique({ where: { id: usuarioId }, select: { email: true, password: true, nombre: true, rol: true } });
  if (!u || !puedeEditarDatos(u.rol)) throw new ErrorPerfil(403, 'El correo de inicio de sesión lo administra la Dirección.');
  if (typeof password !== 'string' || !(await bcrypt.compare(password, u.password))) throw new ErrorPerfil(401, 'La contraseña actual no es correcta');
  if (email === u.email) throw new ErrorPerfil(400, 'Ese ya es su correo actual');
  if (await db.usuario.findUnique({ where: { email }, select: { id: true } })) throw new ErrorPerfil(409, 'Ese correo ya está registrado en el sistema');

  const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const expiraEn = new Date(Date.now() + VIGENCIA_CODIGO_MS);
  await db.$transaction([
    // Un solo código vigente por usuario: los anteriores quedan anulados
    db.codigoVerificacion.updateMany({ where: { usuarioId, proposito: 'CAMBIO_CORREO', usado: false }, data: { usado: true } }),
    db.codigoVerificacion.create({ data: { usuarioId, proposito: 'CAMBIO_CORREO', codigoHash: hashCodigo(codigo), dato: cifrar(email), expiraEn } }),
  ]);
  return { email, codigo, nombre: u.nombre, expiraEn };
}

// Paso 2: código correcto → se cambia el correo y se cierran las demás sesiones
async function confirmarCambioCorreo(usuarioId, { codigo }, db = prisma) {
  if (typeof codigo !== 'string' || !/^\d{6}$/.test(codigo)) throw new ErrorPerfil(400, 'Escriba el código de 6 dígitos');
  const registro = await db.codigoVerificacion.findFirst({
    where: { usuarioId, proposito: 'CAMBIO_CORREO', usado: false },
    orderBy: { creadoEn: 'desc' },
  });
  if (!registro || registro.expiraEn < new Date()) throw new ErrorPerfil(400, 'El código venció o no existe. Solicite uno nuevo.');
  if (registro.intentos >= MAX_INTENTOS_CODIGO) throw new ErrorPerfil(429, 'Demasiados intentos. Solicite un código nuevo.');
  const esperado = Buffer.from(registro.codigoHash, 'hex');
  const recibido = Buffer.from(hashCodigo(codigo), 'hex');
  if (esperado.length !== recibido.length || !crypto.timingSafeEqual(esperado, recibido)) {
    await db.codigoVerificacion.update({ where: { id: registro.id }, data: { intentos: { increment: 1 } } });
    throw new ErrorPerfil(400, 'El código no es correcto');
  }
  const email = descifrar(registro.dato);
  const anterior = await db.usuario.findUnique({ where: { id: usuarioId }, select: { email: true, rol: true } });
  if (!anterior || !puedeEditarDatos(anterior.rol)) throw new ErrorPerfil(403, 'El correo de inicio de sesión lo administra la Dirección.');
  try {
    const actualizado = await db.$transaction(async (tx) => {
      await tx.codigoVerificacion.update({ where: { id: registro.id }, data: { usado: true } });
      const r = await tx.usuario.update({ where: { id: usuarioId }, data: { email, tokenVersion: { increment: 1 } }, select: SELECT_SESION });
      await registrarEventoCuenta(tx, {
        usuarioAfectadoId: usuarioId, realizadoPorId: usuarioId, evento: 'CORREO_CAMBIADO',
        detalle: { correoAnterior: ocultarCorreo(anterior.email), correoNuevo: ocultarCorreo(email) },
      });
      return r;
    });
    return { token: emitirToken(actualizado), user: usuarioSesion(actualizado), anterior: anterior.email };
  } catch (error) {
    if (error.code === 'P2002') throw new ErrorPerfil(409, 'Ese correo ya está registrado en el sistema');
    throw error;
  }
}

async function cancelarCambioCorreo(usuarioId, db = prisma) {
  await db.codigoVerificacion.updateMany({ where: { usuarioId, proposito: 'CAMBIO_CORREO', usado: false }, data: { usado: true } });
}

// ¿El código sigue vigente? (para no enviar un correo con un código ya anulado)
async function codigoVigente(usuarioId, db = prisma) {
  return Boolean(await db.codigoVerificacion.findFirst({
    where: { usuarioId, proposito: 'CAMBIO_CORREO', usado: false, expiraEn: { gt: new Date() } }, select: { id: true },
  }));
}

module.exports = {
  GENEROS, ErrorPerfil, puedeEditarDatos, obtenerPerfil, actualizarDatos,
  cambiarContrasena, solicitarCambioCorreo, confirmarCambioCorreo, cancelarCambioCorreo, codigoVigente,
  preferenciasDe, _internos: { normalizarTelefono, hashCodigo },
};
