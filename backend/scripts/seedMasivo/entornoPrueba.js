// ════════════════════════════════════════════════════════════════════
// Candado de la población masiva: carga backend/.env.prueba (base de datos
// AISLADA de pruebas) y se NIEGA a continuar si apunta a la base real
// (la de backend/.env). Debe requerirse ANTES que cualquier otro módulo
// (dotenv no sobrescribe variables ya definidas, así el resto del sistema usa
// la base de pruebas).
//
// Además fuerza, solo para este proceso:
//   · EMAIL_MODO=desactivado → ningún correo sale, pase lo que pase.
// Nunca imprime direcciones, usuarios ni contraseñas.
// ════════════════════════════════════════════════════════════════════
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const RAIZ = path.join(__dirname, '..', '..');
const ARCHIVO_REAL = path.join(RAIZ, '.env');
const ARCHIVO_PRUEBA = path.join(RAIZ, '.env.prueba');
const MARCA_CONTRASENA = '[PEGA-AQUI-LA-CONTRASENA]';

function fallar(mensaje) {
  console.error(`\n⛔ ${mensaje}\n   No se hizo ningún cambio.\n`);
  process.exit(1);
}

// Identidad de una conexión: proyecto de Supabase (usuario postgres.<ref> o host db.<ref>) + base
function identidad(url) {
  const u = new URL(url);
  const ref = u.username.includes('.') ? u.username.split('.').slice(1).join('.') : '';
  const refHost = /^db\.([^.]+)\.supabase\.co$/.exec(u.hostname)?.[1] || '';
  return { ref: ref || refHost, host: u.hostname, puerto: u.port, base: u.pathname, usuario: u.username };
}

function mismaBase(a, b) {
  if (a.ref && b.ref) return a.ref === b.ref;
  return a.host === b.host && a.puerto === b.puerto && a.base === b.base && a.usuario === b.usuario;
}

function cargarEntornoPrueba() {
  if (!fs.existsSync(ARCHIVO_PRUEBA)) fallar('No existe backend/.env.prueba (la base de datos aislada de pruebas).');
  const real = fs.existsSync(ARCHIVO_REAL) ? dotenv.parse(fs.readFileSync(ARCHIVO_REAL)) : {};
  const prueba = dotenv.parse(fs.readFileSync(ARCHIVO_PRUEBA));

  for (const clave of ['DATABASE_URL', 'DIRECT_URL']) {
    const valor = prueba[clave];
    if (!valor) fallar(`backend/.env.prueba no tiene ${clave}.`);
    if (valor.includes(MARCA_CONTRASENA)) fallar(`Falta pegar la contraseña de la base de pruebas en ${clave} de backend/.env.prueba.`);
    let id;
    try { id = identidad(valor); } catch { fallar(`${clave} de backend/.env.prueba no es una dirección válida.`); }
    for (const claveReal of ['DATABASE_URL', 'DIRECT_URL']) {
      if (!real[claveReal]) continue;
      if (valor === real[claveReal] || mismaBase(id, identidad(real[claveReal]))) {
        fallar(`${clave} de backend/.env.prueba apunta a la BASE REAL del sistema.`);
      }
    }
  }

  // El proceso usa SOLO lo de .env.prueba (y lo que falte, de .env)
  for (const [k, v] of Object.entries({ ...real, ...prueba })) process.env[k] = v;
  process.env.EMAIL_MODO = 'desactivado';
  process.env.EMAIL_DESTINATARIO_PRUEBA = '';
  process.env.SEED_BD_PRUEBA = 'si';
  return identidad(prueba.DATABASE_URL);
}

// Base ACTUAL del sistema: solo con la opción explícita --base-actual (autorizada por
// la usuaria el 2026-12-11). Los datos quedan identificados por el dominio .invalid
// y se borran con --limpiar. Nunca se envía ningún correo.
function cargarEntornoActual() {
  const real = dotenv.parse(fs.readFileSync(ARCHIVO_REAL));
  for (const [k, v] of Object.entries(real)) process.env[k] = v;
  process.env.EMAIL_MODO = 'desactivado';
  process.env.EMAIL_DESTINATARIO_PRUEBA = '';
  console.log('⚠ Base de datos ACTUAL del sistema (--base-actual). Correos desactivados en este proceso.');
  return identidad(real.DATABASE_URL);
}

const conexion = process.argv.includes('--base-actual') ? cargarEntornoActual() : cargarEntornoPrueba();
module.exports = { conexion, MARCA_CONTRASENA, ARCHIVO_PRUEBA };
