const prisma = require('../lib/prisma');
const perfil = require('../services/perfilService');
const correos = require('../services/correo/correosCuenta');
const { ErrorImagen } = require('../lib/imagen');

// Perfil del propio usuario (cualquier rol autenticado). El usuario sale SIEMPRE
// del token (req.user.id): nadie puede ver ni cambiar el perfil de otra persona.

const responder = (fn, contexto) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    if (error instanceof perfil.ErrorPerfil || error instanceof ErrorImagen) return res.status(error.status).json({ error: error.message });
    console.error(`Error en ${contexto}:`, error.message);
    return res.status(500).json({ error: 'No se pudo completar la operación' });
  }
};

exports.obtener = responder(async (req, res) => {
  res.json(await perfil.obtenerPerfil(req.user.id));
}, 'obtenerPerfil');

exports.actualizar = responder(async (req, res) => {
  await perfil.actualizarDatos(req.user.id, req.body || {});
  res.json({ ok: true, mensaje: 'Datos guardados', perfil: await perfil.obtenerPerfil(req.user.id) });
}, 'actualizarPerfil');

// GET /api/perfil/foto → image/jpeg (204 si no tiene foto)
exports.foto = responder(async (req, res) => {
  const foto = await perfil.leerFoto(req.user.id);
  if (!foto) return res.status(204).end();
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline' });
  return res.send(foto);
}, 'fotoPerfil');

exports.subirFoto = responder(async (req, res) => {
  await perfil.guardarFoto(req.user.id, req.body);
  res.json({ ok: true, mensaje: 'Foto actualizada' });
}, 'subirFoto');

exports.quitarFoto = responder(async (req, res) => {
  await perfil.quitarFoto(req.user.id);
  res.json({ ok: true, mensaje: 'Foto eliminada' });
}, 'quitarFoto');

exports.cambiarContrasena = responder(async (req, res) => {
  const r = await perfil.cambiarContrasena(req.user.id, req.body || {});
  const u = await prisma.usuario.findUnique({ where: { id: req.user.id }, select: { preferencias: true } });
  if (perfil.preferenciasDe(u).avisosSeguridad) {
    correos.avisarCambioContrasena({ usuarioId: req.user.id, nombre: r.user.nombre, email: r.user.email }).catch(() => {});
  }
  res.json({ ok: true, mensaje: 'Contraseña actualizada. Se cerraron las sesiones en otros dispositivos.', token: r.token, user: r.user });
}, 'cambiarContrasena');

exports.solicitarCambioCorreo = responder(async (req, res) => {
  const r = await perfil.solicitarCambioCorreo(req.user.id, req.body || {});
  const envio = await correos.enviarCodigoCorreo({ usuarioId: req.user.id, nombre: r.nombre, email: r.email, codigo: r.codigo });
  if (!envio.creada) {
    await perfil.cancelarCambioCorreo(req.user.id);
    return res.status(502).json({ error: 'No se pudo enviar el código al correo nuevo. Inténtelo más tarde.' });
  }
  return res.json({ ok: true, mensaje: `Enviamos un código de 6 dígitos a ${r.email}. Vence en 15 minutos.`, perfil: await perfil.obtenerPerfil(req.user.id) });
}, 'solicitarCambioCorreo');

exports.confirmarCambioCorreo = responder(async (req, res) => {
  const r = await perfil.confirmarCambioCorreo(req.user.id, req.body || {});
  // Aviso al correo anterior (siempre: es un cambio de seguridad)
  correos.avisarCambioCorreo({ usuarioId: req.user.id, nombre: r.user.nombre, anterior: r.anterior, nuevo: r.user.email }).catch(() => {});
  res.json({ ok: true, mensaje: 'Correo actualizado. Desde ahora inicie sesión con el correo nuevo.', token: r.token, user: r.user });
}, 'confirmarCambioCorreo');

exports.cancelarCambioCorreo = responder(async (req, res) => {
  await perfil.cancelarCambioCorreo(req.user.id);
  res.json({ ok: true });
}, 'cancelarCambioCorreo');
