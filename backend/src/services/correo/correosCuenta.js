const { cifrar } = require('../../lib/cifrado');
const cola = require('./colaCorreos');

// Correos al propio usuario (perfil): código para verificar un correo nuevo y
// avisos de seguridad. Pasan por la cola (límite diario, reintentos, modo prueba).

const ocultar = (email) => {
  const [u, d] = String(email).split('@');
  return `${u.slice(0, 2)}${'*'.repeat(Math.max(1, u.length - 2))}@${d}`;
};

// Encola y procesa enseguida (sin hacer esperar más de unos segundos)
async function encolarYEnviar(datosCola) {
  const r = await cola.encolar({ tipo: 'CUENTA', ...datosCola });
  if (r.creada) await Promise.race([cola.ejecutarCiclo(), new Promise((ok) => setTimeout(ok, 8000))]);
  return r;
}

const enviarCodigoCorreo = ({ usuarioId, nombre, email, codigo, minutos = 15 }) => encolarYEnviar({
  emailDestino: email,
  datos: { subtipo: 'CODIGO_CORREO', usuarioId, nombre, minutos, codigoCifrado: cifrar(codigo) },
});

// Invitación para crear la contraseña (el enlace se arma al enviar; aquí va cifrado)
const enviarInvitacion = ({ usuarioId, nombre, email, rol, token, horas = 72 }) => encolarYEnviar({
  emailDestino: email,
  datos: { subtipo: 'INVITACION', usuarioId, nombre, email, rol, horas, tokenCifrado: cifrar(token) },
});

// Aviso al correo ANTERIOR cuando cambia el correo de inicio de sesión (siempre)
const avisarCambioCorreo = ({ usuarioId, nombre, anterior, nuevo }) => encolarYEnviar({
  emailDestino: anterior,
  datos: { subtipo: 'CAMBIO_CORREO', usuarioId, nombre, nuevoOculto: ocultar(nuevo) },
});

// Aviso de cambio de contraseña (si el usuario no lo desactivó en sus preferencias)
const avisarCambioContrasena = ({ usuarioId, nombre, email }) => encolarYEnviar({
  emailDestino: email,
  datos: { subtipo: 'CAMBIO_CONTRASENA', usuarioId, nombre },
});

module.exports = { enviarInvitacion, enviarCodigoCorreo, avisarCambioCorreo, avisarCambioContrasena, _internos: { ocultar } };
