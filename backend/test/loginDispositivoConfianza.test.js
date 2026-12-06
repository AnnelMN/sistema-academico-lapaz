// Inicio de sesión con «dispositivo de confianza» (controlador real, BD simulada).
// El código de 6 dígitos sigue siendo obligatorio; solo Director, Administrativo y
// Docente pueden saltarlo en un navegador de confianza. Ejecutar: npm test
process.env.JWT_SECRET = process.env.JWT_SECRET || 'secreto-de-prueba-'.repeat(5);
process.env.TOTP_ENC_KEY = process.env.TOTP_ENC_KEY || 'b'.repeat(64);
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const speakeasy = require('speakeasy');
const { cifrar } = require('../src/lib/cifrado');

// ── BD simulada (se inyecta antes de cargar el controlador) ──
const usuarios = new Map();
let dispositivosBD = [];
const auditoria = [];
const fakePrisma = {
  usuario: {
    findUnique: async ({ where }) => {
      const u = where.id ? usuarios.get(where.id) : [...usuarios.values()].find((x) => x.email === where.email);
      return u ? { ...u, estudiante: u.rol === 'ESTUDIANTE' ? { id: 'est-1' } : null, docente: null } : null;
    },
    update: async ({ where, data }) => Object.assign(usuarios.get(where.id), data),
  },
  dispositivoConfianza: {
    create: async ({ data }) => { const f = { id: crypto.randomUUID(), creadoEn: new Date(), ultimoUsoEn: null, ...data }; dispositivosBD.push(f); return f; },
    findUnique: async ({ where }) => dispositivosBD.find((f) => f.tokenHash === where.tokenHash) || null,
    findMany: async () => [],
    update: async ({ where, data }) => Object.assign(dispositivosBD.find((f) => f.id === where.id), data),
    deleteMany: async () => ({ count: 0 }),
  },
  auditoriaCambio: { createMany: async ({ data }) => { auditoria.push(...data); return { count: data.length }; } },
};
require.cache[require.resolve('../src/lib/prisma')] = { id: 'prisma', filename: 'prisma', loaded: true, exports: fakePrisma };
const auth = require('../src/controllers/auth.controller');

const CLAVE = `Pr${crypto.randomBytes(5).toString('hex')}9`; // al azar en cada ejecución
const SECRETO = speakeasy.generateSecret({ length: 20 }).base32;

async function crearUsuario(rol) {
  const id = `u-${rol}`;
  usuarios.set(id, {
    id, rol, nombre: `Prueba ${rol}`, email: `${rol.toLowerCase()}@example.com`, activo: true,
    password: await bcrypt.hash(CLAVE, 12), tokenVersion: 0, debeCambiarPassword: false,
    twoFactorEnabled: true, twoFactorSecret: cifrar(SECRETO),
  });
  return usuarios.get(id);
}

// Ejecuta un controlador con un req/res mínimos
function llamar(controlador, body) {
  return new Promise((ok) => {
    const req = { body, ip: '127.0.0.1', headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537.36' }, get(h) { return this.headers[h.toLowerCase()]; } };
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(d) { ok({ status: this.statusCode, data: d }); } };
    controlador(req, res);
  });
}
const codigo = () => speakeasy.totp({ secret: SECRETO, encoding: 'base32' });

async function ingresarYConfiar(u) {
  const paso1 = await llamar(auth.login, { email: u.email, password: CLAVE });
  assert.equal(paso1.data.requires2FA, true);
  const paso2 = await llamar(auth.authenticate, { tempToken: paso1.data.tempToken, code: codigo(), confiarDispositivo: true });
  assert.equal(paso2.status, 200);
  return { paso1, paso2 };
}

test('Director: tras el código puede confiar en el navegador y luego entra solo con contraseña', async () => {
  const u = await crearUsuario('DIRECTOR');
  const { paso1, paso2 } = await ingresarYConfiar(u);
  assert.equal(paso1.data.puedeConfiar, true);
  assert.ok(paso2.data.token);
  assert.match(paso2.data.dispositivo.token, /^[A-Za-z0-9_-]{43}$/);

  const otraVez = await llamar(auth.login, { email: u.email, password: CLAVE, dispositivo: paso2.data.dispositivo.token });
  assert.equal(otraVez.status, 200);
  assert.ok(otraVez.data.token, 'debe entrar sin código');
  assert.equal(otraVez.data.requires2FA, undefined);
  assert.equal(otraVez.data.dispositivoDeConfianza, true);
  assert.ok(auditoria.some((a) => a.valorNuevo?.evento === 'DISPOSITIVO_CONFIANZA'));
  assert.ok(auditoria.some((a) => a.valorNuevo?.evento === 'INGRESO_DISPOSITIVO_CONFIANZA'));

  // Contraseña incorrecta: el dispositivo de confianza NO reemplaza la contraseña
  const mala = await llamar(auth.login, { email: u.email, password: `${CLAVE}x`, dispositivo: paso2.data.dispositivo.token });
  assert.equal(mala.status, 401);
});

test('si cambia la versión de sesión (contraseña, cerrar sesiones…), se vuelve a pedir el código', async () => {
  const u = await crearUsuario('PROFESOR');
  const { paso2 } = await ingresarYConfiar(u);
  usuarios.get(u.id).tokenVersion += 1;
  const r = await llamar(auth.login, { email: u.email, password: CLAVE, dispositivo: paso2.data.dispositivo.token });
  assert.equal(r.data.requires2FA, true);
  assert.equal(r.data.token, undefined);
});

test('sin marcar «confiar», no se recuerda el dispositivo', async () => {
  const u = await crearUsuario('ADMINISTRATIVO');
  const paso1 = await llamar(auth.login, { email: u.email, password: CLAVE });
  const paso2 = await llamar(auth.authenticate, { tempToken: paso1.data.tempToken, code: codigo() });
  assert.ok(paso2.data.token);
  assert.equal(paso2.data.dispositivo, undefined);
});

test('Estudiante: nunca se ofrece ni se acepta; el código se pide siempre', async () => {
  const u = await crearUsuario('ESTUDIANTE');
  const paso1 = await llamar(auth.login, { email: u.email, password: CLAVE });
  assert.equal(paso1.data.requires2FA, true);
  assert.equal(paso1.data.puedeConfiar, false);
  const paso2 = await llamar(auth.authenticate, { tempToken: paso1.data.tempToken, code: codigo(), confiarDispositivo: true });
  assert.ok(paso2.data.token);
  assert.equal(paso2.data.dispositivo, undefined);

  // Ni con un token de confianza ajeno puede saltarse el código
  const ajeno = dispositivosBD[0];
  assert.ok(ajeno);
  const r = await llamar(auth.login, { email: u.email, password: CLAVE, dispositivo: 'a'.repeat(43) });
  assert.equal(r.data.requires2FA, true);
});
