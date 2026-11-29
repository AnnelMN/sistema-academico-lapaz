const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const prisma = require('../lib/prisma');
const { esContrasenaRobusta, MENSAJE_CONTRASENA, COSTO_BCRYPT } = require('../lib/validaciones');
const { registrarEventoCuenta } = require('./auditoriaService');

// ════════════════════════════════════════════════════════════════════
// Acceso inicial de las cuentas nuevas (el Director NUNCA escribe ni ve la
// contraseña personal de nadie):
//   · INVITACIÓN: enlace individual por correo para que la persona cree su
//     contraseña. Vence en 72 h, es de un solo uso y solo se guarda su hash.
//   · CONTRASEÑA TEMPORAL (si no se puede usar el correo): aleatoria y distinta
//     para cada cuenta; se muestra UNA vez al Director, vence en 72 h y obliga a
//     crear una contraseña personal en el primer inicio de sesión.
// Mientras tanto la cuenta tiene una contraseña aleatoria que nadie conoce.
// ════════════════════════════════════════════════════════════════════

const VIGENCIA_MS = 72 * 60 * 60 * 1000;
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'; // sin 0/O, 1/l/I

class ErrorAcceso extends Error {
  constructor(status, mensaje) { super(mensaje); this.status = status; }
}

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

// Contraseña que nadie conoce (cuentas aún sin activar)
const contrasenaInutilizable = () => bcrypt.hash(crypto.randomBytes(32).toString('base64url'), COSTO_BCRYPT);

// Contraseña temporal legible: 14 caracteres, siempre con mayúscula, minúscula y número
function generarTemporal() {
  for (;;) {
    let t = '';
    for (let i = 0; i < 14; i += 1) t += ALFABETO[crypto.randomInt(ALFABETO.length)];
    if (/[A-Z]/.test(t) && /[a-z]/.test(t) && /\d/.test(t)) return t;
  }
}

// ── Invitación ───────────────────────────────────────────────────────
// Crea un enlace nuevo (anula los anteriores). Devuelve el token EN CLARO solo
// para enviarlo por correo; en la BD queda su hash.
// realizadoPorId: el Director que la envía (queda en la auditoría)
async function crearInvitacion(usuarioId, db = prisma, realizadoPorId = usuarioId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiraEn = new Date(Date.now() + VIGENCIA_MS);
  await db.$transaction(async (tx) => {
    await tx.codigoVerificacion.updateMany({ where: { usuarioId, proposito: 'INVITACION', usado: false }, data: { usado: true } });
    await tx.codigoVerificacion.create({ data: { usuarioId, proposito: 'INVITACION', codigoHash: hashToken(token), expiraEn } });
    await registrarEventoCuenta(tx, { usuarioAfectadoId: usuarioId, realizadoPorId, evento: 'INVITACION_ENVIADA', detalle: { vence: expiraEn.toISOString() } });
  });
  return { token, expiraEn };
}

async function buscarInvitacion(token, db = prisma) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw new ErrorAcceso(400, 'El enlace no es válido');
  const registro = await db.codigoVerificacion.findFirst({
    where: { proposito: 'INVITACION', codigoHash: hashToken(token) },
    include: { usuario: { select: { id: true, nombre: true, email: true, rol: true, activo: true } } },
  });
  if (!registro || registro.usado) throw new ErrorAcceso(400, 'Este enlace ya se usó o fue reemplazado por uno nuevo. Pida a la Dirección una nueva invitación.');
  if (registro.expiraEn < new Date()) throw new ErrorAcceso(400, 'Este enlace venció. Pida a la Dirección una nueva invitación.');
  if (!registro.usuario.activo) throw new ErrorAcceso(400, 'La cuenta está desactivada. Comuníquese con la Dirección.');
  return registro;
}

// Datos mínimos para la pantalla de activación
async function verificarInvitacion(token, db = prisma) {
  const r = await buscarInvitacion(token, db);
  return { nombre: r.usuario.nombre, email: r.usuario.email, rol: r.usuario.rol, expiraEn: r.expiraEn };
}

// La persona crea su contraseña con el enlace (un solo uso)
async function aceptarInvitacion(token, password, db = prisma) {
  if (!esContrasenaRobusta(password)) throw new ErrorAcceso(400, MENSAJE_CONTRASENA);
  const r = await buscarInvitacion(token, db);
  const hash = await bcrypt.hash(password, COSTO_BCRYPT);
  await db.$transaction(async (tx) => {
    await tx.codigoVerificacion.update({ where: { id: r.id }, data: { usado: true } });
    await tx.usuario.update({
      where: { id: r.usuario.id },
      data: { password: hash, debeCambiarPassword: false, passwordTemporalExpira: null, tokenVersion: { increment: 1 } },
    });
    await registrarEventoCuenta(tx, { usuarioAfectadoId: r.usuario.id, realizadoPorId: r.usuario.id, evento: 'INVITACION_ACEPTADA' });
  });
  return { email: r.usuario.email };
}

// ¿Sigue vigente la invitación? (antes de enviar el correo)
async function invitacionVigente(usuarioId, db = prisma) {
  return Boolean(await db.codigoVerificacion.findFirst({
    where: { usuarioId, proposito: 'INVITACION', usado: false, expiraEn: { gt: new Date() } }, select: { id: true },
  }));
}

// ── Contraseña temporal ──────────────────────────────────────────────
// realizadoPorId: el Director que la genera (queda en la auditoría, sin la contraseña)
async function asignarTemporal(usuarioId, db = prisma, realizadoPorId = usuarioId) {
  const temporal = generarTemporal();
  const expiraEn = new Date(Date.now() + VIGENCIA_MS);
  const hash = await bcrypt.hash(temporal, COSTO_BCRYPT);
  await db.$transaction(async (tx) => {
    // Una contraseña temporal reemplaza a cualquier invitación pendiente
    await tx.codigoVerificacion.updateMany({ where: { usuarioId, proposito: 'INVITACION', usado: false }, data: { usado: true } });
    await tx.usuario.update({
      where: { id: usuarioId },
      data: { password: hash, debeCambiarPassword: true, passwordTemporalExpira: expiraEn, tokenVersion: { increment: 1 } },
    });
    await registrarEventoCuenta(tx, { usuarioAfectadoId: usuarioId, realizadoPorId, evento: 'CONTRASENA_TEMPORAL', detalle: { vence: expiraEn.toISOString() } });
  });
  return { temporal, expiraEn };
}

// Primer inicio de sesión con contraseña temporal: se crea la contraseña personal
async function cambiarContrasenaInicial(usuarioId, nueva, db = prisma) {
  if (!esContrasenaRobusta(nueva)) throw new ErrorAcceso(400, MENSAJE_CONTRASENA);
  const u = await db.usuario.findUnique({ where: { id: usuarioId }, select: { password: true, debeCambiarPassword: true, passwordTemporalExpira: true, activo: true } });
  if (!u || !u.activo || !u.debeCambiarPassword) throw new ErrorAcceso(400, 'Esta cuenta no tiene un cambio de contraseña pendiente');
  if (u.passwordTemporalExpira && u.passwordTemporalExpira < new Date()) throw new ErrorAcceso(400, 'La contraseña temporal venció. Pida una nueva a la Dirección.');
  if (await bcrypt.compare(nueva, u.password)) throw new ErrorAcceso(400, 'La contraseña personal debe ser distinta de la temporal');
  const hash = await bcrypt.hash(nueva, COSTO_BCRYPT);
  return db.$transaction(async (tx) => {
    const r = await tx.usuario.update({
      where: { id: usuarioId },
      data: { password: hash, debeCambiarPassword: false, passwordTemporalExpira: null, tokenVersion: { increment: 1 } },
      include: { estudiante: true, docente: true },
    });
    await registrarEventoCuenta(tx, { usuarioAfectadoId: usuarioId, realizadoPorId: usuarioId, evento: 'CONTRASENA_INICIAL' });
    return r;
  });
}

// ── Estado de acceso (lista de usuarios del Director) ────────────────
// ACTIVO | INVITACION_PENDIENTE | INVITACION_VENCIDA | TEMPORAL_PENDIENTE | TEMPORAL_VENCIDA
async function estadosDeAcceso(usuarios, db = prisma) {
  const ids = usuarios.map((u) => u.id);
  const invitaciones = await db.codigoVerificacion.findMany({
    where: { usuarioId: { in: ids }, proposito: 'INVITACION' },
    orderBy: { creadoEn: 'desc' },
    select: { usuarioId: true, usado: true, expiraEn: true },
  });
  const ultima = new Map();
  for (const i of invitaciones) if (!ultima.has(i.usuarioId)) ultima.set(i.usuarioId, i);
  const ahora = new Date();
  return new Map(usuarios.map((u) => {
    if (u.debeCambiarPassword) {
      const vencida = u.passwordTemporalExpira && u.passwordTemporalExpira < ahora;
      return [u.id, { estado: vencida ? 'TEMPORAL_VENCIDA' : 'TEMPORAL_PENDIENTE', expiraEn: u.passwordTemporalExpira }];
    }
    const inv = ultima.get(u.id);
    if (inv && !inv.usado) return [u.id, { estado: inv.expiraEn < ahora ? 'INVITACION_VENCIDA' : 'INVITACION_PENDIENTE', expiraEn: inv.expiraEn }];
    return [u.id, { estado: 'ACTIVO', expiraEn: null }];
  }));
}

module.exports = {
  VIGENCIA_MS, ErrorAcceso, hashToken, contrasenaInutilizable, generarTemporal,
  crearInvitacion, verificarInvitacion, aceptarInvitacion, invitacionVigente,
  asignarTemporal, cambiarContrasenaInicial, estadosDeAcceso,
};
