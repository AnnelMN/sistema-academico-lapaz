// ════════════════════════════════════════════════════════════════════
// Obtiene el GMAIL_REFRESH_TOKEN para enviar con la API de Gmail por HTTPS
// (EMAIL_TRANSPORTE=gmail_api), necesario en Railway porque sus planes Free,
// Trial y Hobby bloquean SMTP. Se ejecuta UNA vez, en tu computadora.
//
// Antes: en Google Cloud Console (con la cuenta de Gmail remitente)
//   1. Crear un proyecto y habilitar «Gmail API».
//   2. Pantalla de consentimiento de OAuth: tipo «Externo»; agregar tu correo
//      como usuario de prueba y luego PUBLICAR la app («En producción»): si queda
//      «En prueba», Google vence el token a los 7 días.
//   3. Credenciales → Crear ID de cliente de OAuth → tipo «App de escritorio».
//   4. Copiar el ID y el secreto en backend/.env: GMAIL_CLIENT_ID y GMAIL_CLIENT_SECRET.
//
// Uso (desde backend/):  node scripts/obtenerTokenGmail.js
// Abre el enlace que muestra, inicia sesión con la cuenta remitente y acepta.
// El token se muestra UNA vez en la consola: cópialo en GMAIL_REFRESH_TOKEN
// (backend/.env en local y variables de Railway). No lo compartas ni lo subas a Git.
// Solo pide permiso para ENVIAR correos (gmail.send) y ver qué cuenta es (email).
// ════════════════════════════════════════════════════════════════════
require('dotenv').config({ quiet: true });
const http = require('http');
const crypto = require('crypto');

const CLIENTE = process.env.GMAIL_CLIENT_ID;
const SECRETO = process.env.GMAIL_CLIENT_SECRET;
const PERMISOS = ['https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/userinfo.email'];

if (!CLIENTE || !SECRETO) {
  console.error('Faltan GMAIL_CLIENT_ID y GMAIL_CLIENT_SECRET en backend/.env (ver las instrucciones al inicio de este archivo).');
  process.exit(1);
}

const estado = crypto.randomBytes(16).toString('hex');
const verificador = crypto.randomBytes(32).toString('base64url');
const desafio = crypto.createHash('sha256').update(verificador).digest('base64url');

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname !== '/') { res.writeHead(404).end(); return; }
  const redirect = `http://127.0.0.1:${servidor.address().port}/`;
  try {
    if (url.searchParams.get('state') !== estado) throw new Error('La respuesta no corresponde a esta solicitud');
    if (url.searchParams.get('error')) throw new Error(`Google respondió: ${url.searchParams.get('error')}`);
    const respuesta = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: url.searchParams.get('code') || '', client_id: CLIENTE, client_secret: SECRETO,
        redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verificador,
      }),
    });
    const datos = await respuesta.json();
    if (!datos.refresh_token) throw new Error('Google no devolvió un refresh token (revoca el acceso anterior de la app en tu cuenta y repite).');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end('<p>Listo. Vuelve a la consola y cierra esta pestaña.</p>');
    console.log('\nGMAIL_REFRESH_TOKEN obtenido. Cópialo en backend/.env y en las variables de Railway (no lo compartas):\n');
    console.log(datos.refresh_token);
    console.log('\nLuego define EMAIL_TRANSPORTE="gmail_api" y usa «Probar conexión» en Notificaciones.');
  } catch (error) {
    res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' }).end('<p>No se pudo completar. Revisa la consola.</p>');
    console.error('No se pudo obtener el token:', error.message);
  } finally {
    servidor.close();
  }
});

servidor.listen(0, '127.0.0.1', () => {
  const redirect = `http://127.0.0.1:${servidor.address().port}/`;
  const enlace = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: CLIENTE, redirect_uri: redirect, response_type: 'code', scope: PERMISOS.join(' '),
    access_type: 'offline', prompt: 'consent', state: estado, code_challenge: desafio, code_challenge_method: 'S256',
  })}`;
  console.log('Abre este enlace en el navegador e inicia sesión con la cuenta de Gmail remitente:\n');
  console.log(enlace);
  console.log('\nEsperando la autorización...');
});
