// ════════════════════════════════════════════════════════════════════
// Configuración del correo (solo backend). Ningún valor secreto se escribe aquí:
// todo sale de variables de entorno (backend/.env en local; Railway en producción).
//
// EMAIL_MODO        desactivado (por defecto) | prueba | real
//   desactivado: no se generan ni se envían notificaciones.
//   prueba:      se generan y se procesan, pero TODOS los correos van solo a
//                EMAIL_DESTINATARIO_PRUEBA (asunto con «[PRUEBA]»). Nunca a los padres.
//   redirigido:  igual que prueba (TODO va solo a EMAIL_DESTINATARIO_PRUEBA, nunca a
//                los padres), pero los correos salen tal como los recibiría el tutor:
//                sin «[PRUEBA]» en el asunto ni el aviso de modo prueba en el cuerpo.
//   real:        se envían a los tutores. Activarlo solo con autorización.
// EMAIL_TRANSPORTE  smtp (por defecto) | gmail_api
//   smtp:      Gmail por SMTP (EMAIL_USER + EMAIL_PASS = contraseña de aplicación).
//              Railway Free/Trial/Hobby bloquea SMTP: úsalo en local.
//   gmail_api: Gmail por HTTPS (GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN).
// EMAIL_LIMITE_DIARIO  máximo de correos en 24 h (por defecto 450; nunca más de 500)
// ════════════════════════════════════════════════════════════════════

const MODOS = ['desactivado', 'prueba', 'redirigido', 'real'];
const TRANSPORTES = ['smtp', 'gmail_api'];
const LIMITE_POR_DEFECTO = 450;
const LIMITE_MAXIMO = 500; // límite de referencia de Gmail para cuentas personales
const NOMBRE_REMITENTE = 'Gestión Académica – Unidad Educativa La Paz A';
const EMAIL_VALIDO = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;

const texto = (nombre) => String(process.env[nombre] ?? '').trim();

function modo() {
  const m = texto('EMAIL_MODO').toLowerCase();
  return MODOS.includes(m) ? m : 'desactivado';
}

// prueba y redirigido: todos los correos van solo a EMAIL_DESTINATARIO_PRUEBA
const redirigeTodo = () => ['prueba', 'redirigido'].includes(modo());
// Solo el modo prueba marca los correos con «[PRUEBA]»
const marcaPrueba = () => modo() === 'prueba';

function transporte() {
  const t = texto('EMAIL_TRANSPORTE').toLowerCase();
  return TRANSPORTES.includes(t) ? t : 'smtp';
}

function limiteDiario() {
  const n = Number(texto('EMAIL_LIMITE_DIARIO'));
  if (!Number.isInteger(n) || n < 1) return LIMITE_POR_DEFECTO;
  return Math.min(n, LIMITE_MAXIMO);
}

const esEmailValido = (email) => typeof email === 'string' && email.length <= 254 && EMAIL_VALIDO.test(email.trim());

function destinatarioPrueba() {
  const d = texto('EMAIL_DESTINATARIO_PRUEBA').toLowerCase();
  return esEmailValido(d) ? d : null;
}

// Dirección remitente: la cuenta de Gmail (EMAIL_USER), también con gmail_api
const cuentaRemitente = () => texto('EMAIL_USER').toLowerCase();
const remitente = () => ({ name: NOMBRE_REMITENTE, address: cuentaRemitente() });

// Hora de La Paz (HH:MM) desde la que se generan los resúmenes del día
function horaResumen() {
  const h = texto('EMAIL_HORA_RESUMEN');
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(h) ? h : '14:00';
}

// Cada cuánto revisa la cola el servidor (segundos, 30–3600)
function intervaloSegundos() {
  const n = Number(texto('EMAIL_INTERVALO_SEGUNDOS'));
  return Number.isInteger(n) && n >= 30 && n <= 3600 ? n : 60;
}

// ¿Están completas las credenciales del transporte elegido? (sin mostrarlas)
function credencialesCompletas() {
  if (!esEmailValido(cuentaRemitente())) return false;
  if (transporte() === 'gmail_api') {
    return ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN'].every((n) => texto(n));
  }
  return Boolean(texto('EMAIL_PASS'));
}

// Problemas de configuración (para el arranque y la pantalla del Director)
function problemasConfiguracion() {
  const problemas = [];
  const m = modo();
  if (m === 'desactivado') return problemas;
  if (!credencialesCompletas()) {
    problemas.push(transporte() === 'gmail_api'
      ? 'Faltan EMAIL_USER, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET o GMAIL_REFRESH_TOKEN'
      : 'Faltan EMAIL_USER o EMAIL_PASS (contraseña de aplicación de Gmail)');
  }
  if (redirigeTodo() && !destinatarioPrueba()) problemas.push(`En modo ${m} falta EMAIL_DESTINATARIO_PRUEBA (un correo válido)`);
  return problemas;
}

// Resumen sin secretos (pantalla del Director)
function resumen() {
  return {
    modo: modo(),
    transporte: transporte(),
    limiteDiario: limiteDiario(),
    remitente: NOMBRE_REMITENTE,
    cuentaConfigurada: esEmailValido(cuentaRemitente()),
    credencialesCompletas: credencialesCompletas(),
    destinatarioPrueba: destinatarioPrueba(),
    horaResumen: horaResumen(),
    problemas: problemasConfiguracion(),
  };
}

module.exports = {
  MODOS, TRANSPORTES, LIMITE_POR_DEFECTO, LIMITE_MAXIMO, NOMBRE_REMITENTE,
  modo, redirigeTodo, marcaPrueba, transporte, limiteDiario, esEmailValido, destinatarioPrueba, cuentaRemitente, remitente,
  horaResumen, intervaloSegundos, credencialesCompletas, problemasConfiguracion, resumen,
};
