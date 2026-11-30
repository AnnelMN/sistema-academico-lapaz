// Perfil de usuario: validaciones, contraseña, cambio de correo con código y fotos.
// Base de datos simulada. Ejecutar: npm test
process.env.JWT_SECRET = process.env.JWT_SECRET || 'secreto-de-prueba-'.repeat(5);
process.env.TOTP_ENC_KEY = process.env.TOTP_ENC_KEY || 'a'.repeat(64);
process.env.EMAIL_MODO = 'prueba';
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const perfil = require('../src/services/perfilService');

// Contraseñas generadas al azar en cada ejecución (nunca escritas en el código)
const claveAzar = () => `Pr${crypto.randomBytes(5).toString('hex')}9`;
const ACTUAL = claveAzar();
const NUEVA = claveAzar();
const MALA = claveAzar();

// BD simulada mínima
function bd(usuario) {
  const codigos = [];
  const auditoria = [];
  const otros = new Set(['ocupado@example.com']);
  const db = {
    codigos,
    auditoria,
    auditoriaCambio: { createMany: async ({ data }) => { auditoria.push(...data); return { count: data.length }; } },
    usuario: {
      findUnique: async ({ where }) => {
        if (where.email) return otros.has(where.email) ? { id: 'otro' } : (where.email === usuario.email ? { id: usuario.id } : null);
        return { ...usuario, estudiante: null, docente: null };
      },
      update: async ({ data }) => {
        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === 'object' && 'increment' in v) usuario[k] += v.increment; else usuario[k] = v;
        }
        return { ...usuario, estudiante: null, docente: null };
      },
    },
    codigoVerificacion: {
      updateMany: async ({ where, data }) => { codigos.filter((c) => c.usuarioId === where.usuarioId && !c.usado).forEach((c) => Object.assign(c, data)); return {}; },
      create: async ({ data }) => { const c = { id: `c${codigos.length}`, intentos: 0, usado: false, creadoEn: new Date(), ...data }; codigos.push(c); return c; },
      findFirst: async ({ where }) => codigos.filter((c) => c.usuarioId === where.usuarioId && !c.usado).slice(-1)[0] || null,
      update: async ({ where, data }) => { const c = codigos.find((x) => x.id === where.id); for (const [k, v] of Object.entries(data)) c[k] = (v && v.increment) ? c[k] + v.increment : v; return c; },
    },
    $transaction: async (arg) => (typeof arg === 'function' ? arg(db) : Promise.all(arg)),
  };
  return db;
}
const nuevoUsuario = async (rol = 'DIRECTOR') => ({ id: 'u1', nombre: 'Usuario Ficticio', email: 'docente@example.com', rol, tokenVersion: 3, password: await bcrypt.hash(ACTUAL, 4) });

test('teléfono y género: se validan en el servidor', async () => {
  const { normalizarTelefono } = perfil._internos;
  assert.equal(normalizarTelefono('+591 7123 4567'), '+591 7123 4567');
  assert.equal(normalizarTelefono(''), null);
  assert.throws(() => normalizarTelefono('abc123'), /no es válido/);
  assert.throws(() => normalizarTelefono('12345'), /no es válido|entre 7 y 15/);
  const u = await nuevoUsuario();
  await assert.rejects(perfil.actualizarDatos('u1', { genero: 'ROBOT' }, bd(u)), /Género no válido/);
  await assert.rejects(perfil.actualizarDatos('u1', { rol: 'DIRECTOR', nombre: 'X' }, bd(u)), /No hay datos/);
  await perfil.actualizarDatos('u1', { genero: 'FEMENINO', telefono: '71234567', preferencias: { avisosSeguridad: false } }, bd(u));
  assert.equal(u.genero, 'FEMENINO');
  assert.deepEqual(u.preferencias, { avisosSeguridad: false });
  assert.equal(u.rol, 'DIRECTOR', 'no se puede cambiar el rol desde el perfil');
});

test('contraseña: exige la actual, la política y cierra las demás sesiones', async () => {
  const u = await nuevoUsuario();
  const db = bd(u);
  await assert.rejects(perfil.cambiarContrasena('u1', { actual: MALA, nueva: NUEVA }, db), (e) => e.status === 401);
  await assert.rejects(perfil.cambiarContrasena('u1', { actual: ACTUAL, nueva: 'corta1' }, db), /al menos 10/);
  await assert.rejects(perfil.cambiarContrasena('u1', { actual: ACTUAL, nueva: ACTUAL }, db), /distinta/);
  const r = await perfil.cambiarContrasena('u1', { actual: ACTUAL, nueva: NUEVA }, db);
  assert.equal(u.tokenVersion, 4, 'las sesiones anteriores dejan de valer');
  assert.equal(jwt.verify(r.token, process.env.JWT_SECRET).tv, 4, 'la sesión actual recibe un token nuevo');
  assert.ok(await bcrypt.compare(NUEVA, u.password));
  assert.equal(db.auditoria.at(-1).valorNuevo.evento, 'CONTRASENA_CAMBIADA');
  assert.ok(!JSON.stringify(db.auditoria).includes(NUEVA), 'la auditoría nunca guarda la contraseña');
});

test('cambio de correo: código de 6 dígitos al correo nuevo, un solo uso, vence y limita intentos', async () => {
  const u = await nuevoUsuario();
  const db = bd(u);
  await assert.rejects(perfil.solicitarCambioCorreo('u1', { nuevoEmail: 'nuevo@example.com', password: MALA }, db), (e) => e.status === 401);
  await assert.rejects(perfil.solicitarCambioCorreo('u1', { nuevoEmail: 'ocupado@example.com', password: ACTUAL }, db), /ya está registrado/);
  await assert.rejects(perfil.solicitarCambioCorreo('u1', { nuevoEmail: 'no-es-correo', password: ACTUAL }, db), /no es válido/);
  const s = await perfil.solicitarCambioCorreo('u1', { nuevoEmail: ' Nuevo@Example.com ', password: ACTUAL }, db);
  assert.match(s.codigo, /^\d{6}$/);
  assert.equal(s.email, 'nuevo@example.com');
  assert.ok(!db.codigos[0].dato.includes('nuevo@'), 'el correo nuevo se guarda cifrado');
  assert.ok(!db.codigos[0].codigoHash.includes(s.codigo), 'el código no se guarda en claro');
  assert.equal(u.email, 'docente@example.com', 'el correo NO cambia hasta verificar');
  const malo = s.codigo === '000000' ? '111111' : '000000';
  await assert.rejects(perfil.confirmarCambioCorreo('u1', { codigo: malo }, db), /no es correcto/);
  const r = await perfil.confirmarCambioCorreo('u1', { codigo: s.codigo }, db);
  assert.equal(u.email, 'nuevo@example.com');
  assert.equal(r.anterior, 'docente@example.com');
  assert.equal(jwt.verify(r.token, process.env.JWT_SECRET).email, 'nuevo@example.com');
  const evento = db.auditoria.at(-1).valorNuevo;
  assert.equal(evento.evento, 'CORREO_CAMBIADO');
  assert.ok(!evento.correoNuevo.includes('nuevo@'), 'en la auditoría el correo va oculto');
  await assert.rejects(perfil.confirmarCambioCorreo('u1', { codigo: s.codigo }, db), /venció o no existe/, 'un solo uso');

  // Vencido y demasiados intentos
  const s2 = await perfil.solicitarCambioCorreo('u1', { nuevoEmail: 'otro.nuevo@example.com', password: ACTUAL }, db);
  db.codigos.at(-1).expiraEn = new Date(Date.now() - 1000);
  await assert.rejects(perfil.confirmarCambioCorreo('u1', { codigo: s2.codigo }, db), /venció/);
  await perfil.solicitarCambioCorreo('u1', { nuevoEmail: 'otro.nuevo@example.com', password: ACTUAL }, db);
  db.codigos.at(-1).intentos = 5;
  await assert.rejects(perfil.confirmarCambioCorreo('u1', { codigo: '123456' }, db), (e) => e.status === 429);
});


test('estudiante, docente y administrativo: solo pueden cambiar su contraseña (lo valida el servidor)', async () => {
  for (const rol of ['ESTUDIANTE', 'PROFESOR', 'ADMINISTRATIVO']) {
    const u = await nuevoUsuario(rol);
    const db = bd(u);
    await assert.rejects(perfil.actualizarDatos('u1', { telefono: '71234567' }, db), (e) => e.status === 403, `${rol}: datos`);
    await assert.rejects(perfil.solicitarCambioCorreo('u1', { nuevoEmail: 'otro@example.com', password: ACTUAL }, db), (e) => e.status === 403, `${rol}: correo`);
    const r = await perfil.cambiarContrasena('u1', { actual: ACTUAL, nueva: NUEVA }, db);
    assert.ok(r.token, `${rol}: sí puede cambiar su contraseña`);
    assert.equal(u.email, 'docente@example.com');
  }
  assert.equal(perfil.puedeEditarDatos('DIRECTOR'), true);
});
