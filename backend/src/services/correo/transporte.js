const nodemailer = require('nodemailer');
const config = require('../../config/correo');

// ════════════════════════════════════════════════════════════════════
// Envío real de un correo ya armado. Dos caminos con la MISMA cuenta de Gmail:
//   smtp       → smtp.gmail.com:465 con TLS (contraseña de aplicación).
//   gmail_api  → API de Gmail por HTTPS (Railway Free/Hobby bloquea SMTP).
//                Nodemailer arma el mensaje (MIME) y se envía con fetch: sin
//                dependencias nuevas.
// Los errores se CLASIFICAN para que la cola sepa qué hacer:
//   credenciales → suspender los envíos hasta corregir la configuración
//   limite       → Gmail aplicó un límite: suspender 24 h
//   temporal     → reintentar más tarde (red, servidor ocupado)
//   permanente   → no reintentar (dirección inexistente, mensaje rechazado)
// Nunca se guarda ni se muestra la contraseña ni el token.
// ════════════════════════════════════════════════════════════════════

const TIEMPO_ESPERA_MS = 30 * 1000;

class ErrorCorreo extends Error {
  constructor(tipo, mensaje, codigo = null) {
    super(mensaje);
    this.tipo = tipo;
    this.codigo = codigo;
  }
}

// Quita direcciones de correo de un texto de error (no se guardan datos personales)
const sinCorreos = (t) => String(t || '').replace(/[^\s<>"']+@[^\s<>"']+/g, '***@***').slice(0, 300);

// ── Clasificación de errores SMTP (Nodemailer) ───────────────────────
function clasificarErrorSmtp(error) {
  const codigo = Number(error?.responseCode) || null;
  const texto = `${error?.code || ''} ${error?.response || error?.message || ''}`;
  if (error?.code === 'EAUTH' || codigo === 535 || codigo === 534 || /Username and Password not accepted|Application-specific password/i.test(texto)) {
    return new ErrorCorreo('credenciales', 'Gmail rechazó el usuario o la contraseña de aplicación', codigo);
  }
  // 550 5.4.5 / 421 4.7.0 / 454 4.7.0: límites diarios o de frecuencia de Gmail
  if (/5\.4\.5|Daily user sending limit|quota|rate limit|Too many|4\.7\.0|4\.7\.28/i.test(texto) || codigo === 421 || codigo === 454) {
    return new ErrorCorreo('limite', 'Gmail limitó temporalmente los envíos de la cuenta', codigo);
  }
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND'].includes(error?.code)) {
    return new ErrorCorreo('temporal', `Sin conexión con Gmail (${error.code})`, codigo);
  }
  if (codigo && codigo >= 400 && codigo < 500) return new ErrorCorreo('temporal', `Gmail no aceptó el envío por ahora (${codigo})`, codigo);
  if (codigo && codigo >= 500) return new ErrorCorreo('permanente', `Gmail rechazó el correo (${codigo}): ${sinCorreos(error.response)}`, codigo);
  return new ErrorCorreo('temporal', `Error de envío: ${sinCorreos(error?.message)}`, codigo);
}

// ── SMTP ─────────────────────────────────────────────────────────────
function crearTransporteSmtp() {
  const puerto = Number(process.env.EMAIL_PORT) || 465;
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port: puerto,
    secure: puerto === 465,          // 465: TLS directo; 587: STARTTLS obligatorio
    requireTLS: true,
    auth: { user: config.cuentaRemitente(), pass: process.env.EMAIL_PASS },
    connectionTimeout: TIEMPO_ESPERA_MS,
    greetingTimeout: TIEMPO_ESPERA_MS,
    socketTimeout: TIEMPO_ESPERA_MS,
    tls: { minVersion: 'TLSv1.2' },
  });
}

async function enviarSmtp(mensaje) {
  try {
    const info = await crearTransporteSmtp().sendMail(mensaje);
    return { messageId: info.messageId };
  } catch (error) {
    throw clasificarErrorSmtp(error);
  }
}

async function verificarSmtp() {
  try {
    await crearTransporteSmtp().verify();
  } catch (error) {
    throw clasificarErrorSmtp(error);
  }
}

// ── Gmail API (HTTPS) ────────────────────────────────────────────────
async function fetchConTiempo(url, opciones) {
  try {
    return await fetch(url, { ...opciones, signal: AbortSignal.timeout(TIEMPO_ESPERA_MS) });
  } catch (error) {
    throw new ErrorCorreo('temporal', `Sin conexión con Google (${error.name})`);
  }
}

let tokenEnMemoria = null; // { valor, venceEn } (solo dura minutos; nunca se registra)

async function tokenDeAcceso() {
  if (tokenEnMemoria && tokenEnMemoria.venceEn > Date.now() + 60 * 1000) return tokenEnMemoria.valor;
  const respuesta = await fetchConTiempo('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GMAIL_CLIENT_ID || '',
      client_secret: process.env.GMAIL_CLIENT_SECRET || '',
      refresh_token: process.env.GMAIL_REFRESH_TOKEN || '',
      grant_type: 'refresh_token',
    }),
  });
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok || !datos.access_token) {
    if (respuesta.status >= 500) throw new ErrorCorreo('temporal', `Google no respondió (${respuesta.status})`, respuesta.status);
    throw new ErrorCorreo('credenciales', 'Google rechazó las credenciales de la API de Gmail (revise GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET y GMAIL_REFRESH_TOKEN)', respuesta.status);
  }
  tokenEnMemoria = { valor: datos.access_token, venceEn: Date.now() + (Number(datos.expires_in) || 3000) * 1000 };
  return tokenEnMemoria.valor;
}

function clasificarErrorApi(status, cuerpo) {
  const razon = cuerpo?.error?.errors?.[0]?.reason || cuerpo?.error?.status || '';
  if (status === 401) {
    tokenEnMemoria = null;
    return new ErrorCorreo('credenciales', 'Google rechazó el acceso a la API de Gmail', status);
  }
  if (status === 429 || /rateLimitExceeded|dailyLimitExceeded|userRateLimitExceeded|quotaExceeded/i.test(razon)) {
    return new ErrorCorreo('limite', 'Gmail limitó temporalmente los envíos de la cuenta', status);
  }
  if (status === 403) return new ErrorCorreo('credenciales', `La cuenta no tiene permiso para enviar con la API de Gmail (${sinCorreos(razon)})`, status);
  if (status >= 500) return new ErrorCorreo('temporal', `Gmail no respondió (${status})`, status);
  return new ErrorCorreo('permanente', `Gmail rechazó el correo (${status} ${sinCorreos(razon)})`, status);
}

// Arma el mensaje MIME con Nodemailer (sin enviarlo)
async function armarMime(mensaje) {
  const armador = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });
  const info = await armador.sendMail(mensaje);
  return info.message;
}

async function enviarGmailApi(mensaje) {
  const mime = await armarMime(mensaje);
  const token = await tokenDeAcceso();
  const respuesta = await fetchConTiempo('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: mime.toString('base64url') }),
  });
  const cuerpo = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw clasificarErrorApi(respuesta.status, cuerpo);
  return { messageId: cuerpo.id || null };
}

// Comprueba que el token funciona y que es de la cuenta EMAIL_USER (permiso userinfo.email)
async function verificarGmailApi() {
  const token = await tokenDeAcceso();
  const respuesta = await fetchConTiempo(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`, {});
  const cuerpo = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw clasificarErrorApi(respuesta.status, cuerpo);
  if (!String(cuerpo.scope || '').includes('https://www.googleapis.com/auth/gmail.send')) {
    throw new ErrorCorreo('credenciales', 'El token no tiene permiso para enviar correos (gmail.send). Vuelva a generarlo con scripts/obtenerTokenGmail.js');
  }
  if (cuerpo.email && String(cuerpo.email).toLowerCase() !== config.cuentaRemitente()) {
    throw new ErrorCorreo('credenciales', 'El token de la API de Gmail es de otra cuenta distinta a EMAIL_USER');
  }
}

// ── Interfaz común ───────────────────────────────────────────────────
// Para las pruebas se puede reemplazar el transporte por uno simulado.
let transporteSimulado = null;

async function enviarMensaje(mensaje) {
  if (transporteSimulado) return transporteSimulado.enviar(mensaje);
  if (!config.credencialesCompletas()) throw new ErrorCorreo('credenciales', 'Faltan las credenciales de Gmail en el servidor');
  return config.transporte() === 'gmail_api' ? enviarGmailApi(mensaje) : enviarSmtp(mensaje);
}

async function verificarConexion() {
  if (transporteSimulado) return transporteSimulado.verificar?.();
  if (!config.credencialesCompletas()) throw new ErrorCorreo('credenciales', 'Faltan las credenciales de Gmail en el servidor');
  return config.transporte() === 'gmail_api' ? verificarGmailApi() : verificarSmtp();
}

const usarTransporteSimulado = (simulado) => { transporteSimulado = simulado; };

module.exports = {
  ErrorCorreo, enviarMensaje, verificarConexion, usarTransporteSimulado, armarMime,
  _internos: { clasificarErrorSmtp, clasificarErrorApi, sinCorreos },
};
