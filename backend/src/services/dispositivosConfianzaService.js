const crypto = require('crypto');
const prisma = require('../lib/prisma');

// ════════════════════════════════════════════════════════════════════
// «Confiar en este dispositivo durante 15 días» (decisión de la usuaria, 2026-12-04).
// El código de 6 dígitos sigue siendo OBLIGATORIO para todos; lo único que cambia
// es que un DIRECTOR, ADMINISTRATIVO o PROFESOR puede marcar un navegador como de
// confianza tras escribir un código correcto. En ese navegador, durante 15 días,
// basta con correo + contraseña. Los ESTUDIANTES escriben el código siempre.
//
// - El navegador guarda un token aleatorio de 256 bits; la BD guarda solo su sha256.
// - Deja de valer al vencer, si el usuario cambia de rol, si se desactiva su 2FA o si
//   cambia su tokenVersion (cambio de contraseña o de rol, desactivación de la
//   cuenta, «cerrar todas las sesiones»). El usuario también puede quitarlo.
// - Si la tabla aún no existe (script 016 sin aplicar), todo falla CERRADO: se pide
//   el código como siempre.
// ════════════════════════════════════════════════════════════════════

const ROLES_CON_CONFIANZA = Object.freeze(['DIRECTOR', 'ADMINISTRATIVO', 'PROFESOR']);
const DIAS_CONFIANZA = 15;
const MAX_POR_USUARIO = 10;
const FORMATO_TOKEN = /^[A-Za-z0-9_-]{43}$/; // 32 bytes en base64url

const puedeConfiar = (rol) => ROLES_CON_CONFIANZA.includes(rol);
const huella = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

// Nombre legible del navegador (solo para que el usuario reconozca sus dispositivos)
function nombreDispositivo(userAgent = '') {
  const ua = String(userAgent);
  const navegador = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  const sistema = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'otro sistema';
  return `${navegador} en ${sistema}`;
}

/**
 * Registra el navegador como de confianza. Devuelve { token, expiraEn } (el token
 * en claro SOLO aquí, para el navegador) o null si el rol no lo permite.
 */
async function confiar(usuario, userAgent, db = prisma) {
  if (!usuario || !puedeConfiar(usuario.rol)) return null;
  const token = crypto.randomBytes(32).toString('base64url');
  const ahora = new Date();
  const expiraEn = new Date(ahora.getTime() + DIAS_CONFIANZA * 24 * 60 * 60 * 1000);
  await db.dispositivoConfianza.deleteMany({ where: { usuarioId: usuario.id, expiraEn: { lt: ahora } } });
  await db.dispositivoConfianza.create({
    data: {
      usuarioId: usuario.id, tokenHash: huella(token), nombre: nombreDispositivo(userAgent),
      tokenVersion: usuario.tokenVersion, expiraEn,
    },
  });
  // Como máximo MAX_POR_USUARIO: se quitan los más antiguos
  const sobrantes = await db.dispositivoConfianza.findMany({
    where: { usuarioId: usuario.id }, orderBy: { creadoEn: 'desc' }, skip: MAX_POR_USUARIO, select: { id: true },
  });
  if (sobrantes.length) await db.dispositivoConfianza.deleteMany({ where: { id: { in: sobrantes.map((d) => d.id) } } });
  return { token, expiraEn };
}

/**
 * ¿Este navegador puede saltarse el código? Exige: rol permitido, 2FA activo, token
 * con formato válido, del mismo usuario, vigente y con el mismo tokenVersion.
 * Ante cualquier error devuelve false (se pide el código).
 */
async function esDeConfianza(usuario, token, db = prisma) {
  if (!usuario || !puedeConfiar(usuario.rol) || !usuario.twoFactorEnabled) return false;
  if (typeof token !== 'string' || !FORMATO_TOKEN.test(token)) return false;
  try {
    const d = await db.dispositivoConfianza.findUnique({ where: { tokenHash: huella(token) } });
    if (!d || d.usuarioId !== usuario.id || d.expiraEn <= new Date() || d.tokenVersion !== usuario.tokenVersion) return false;
    await db.dispositivoConfianza.update({ where: { id: d.id }, data: { ultimoUsoEn: new Date() } });
    return true;
  } catch (error) {
    console.error('Dispositivos de confianza no disponibles:', error.message);
    return false;
  }
}

// Dispositivos vigentes del usuario (sin huellas)
async function listar(usuario, db = prisma) {
  return db.dispositivoConfianza.findMany({
    where: { usuarioId: usuario.id, expiraEn: { gt: new Date() }, tokenVersion: usuario.tokenVersion },
    select: { id: true, nombre: true, creadoEn: true, ultimoUsoEn: true, expiraEn: true },
    orderBy: { creadoEn: 'desc' },
  });
}

// Quita uno (solo si es del usuario) o todos. Devuelve cuántos se quitaron.
async function quitar(usuarioId, id = null, db = prisma) {
  const r = await db.dispositivoConfianza.deleteMany({ where: { usuarioId, ...(id ? { id } : {}) } });
  return r.count;
}

module.exports = {
  ROLES_CON_CONFIANZA, DIAS_CONFIANZA, puedeConfiar, confiar, esDeConfianza, listar, quitar,
  _internos: { huella, nombreDispositivo, FORMATO_TOKEN },
};
