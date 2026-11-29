// Acceso inicial: invitaciones, contraseñas temporales y primer ingreso.
// Base de datos simulada. Ejecutar: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const acceso = require('../src/services/accesoService');

const claveAzar = () => `Pr${crypto.randomBytes(5).toString('hex')}9`;

function bd() {
  const usuario = { id: 'u1', nombre: 'Estudiante Ficticio', email: 'estudiante@example.com', rol: 'ESTUDIANTE', activo: true, tokenVersion: 0, password: 'x', debeCambiarPassword: false, passwordTemporalExpira: null };
  const codigos = [];
  const auditoria = [];
  const aplicar = (obj, data) => { for (const [k, v] of Object.entries(data)) obj[k] = (v && typeof v === 'object' && 'increment' in v) ? obj[k] + v.increment : v; return obj; };
  return {
    usuario, codigos, auditoria,
    usuario_: usuario,
    auditoriaCambio: { createMany: async ({ data }) => { auditoria.push(...data); return { count: data.length }; } },
    codigoVerificacion: {
      updateMany: async ({ where, data }) => { codigos.filter((c) => c.usuarioId === where.usuarioId && c.proposito === where.proposito && !c.usado).forEach((c) => aplicar(c, data)); return {}; },
      create: async ({ data }) => { const c = { id: `c${codigos.length}`, usado: false, intentos: 0, creadoEn: new Date(), ...data }; codigos.push(c); return c; },
      findFirst: async ({ where }) => {
        const c = codigos.find((x) => x.proposito === where.proposito && (!where.codigoHash || x.codigoHash === where.codigoHash) && (!where.usuarioId || x.usuarioId === where.usuarioId));
        return c ? { ...c, usuario } : null;
      },
      update: async ({ where, data }) => aplicar(codigos.find((c) => c.id === where.id), data),
    },
  };
}
const conUsuario = (base) => {
  const db = { ...base, usuario: { update: async ({ data }) => { for (const [k, v] of Object.entries(data)) base.usuario_[k] = (v && v.increment) ? base.usuario_[k] + v.increment : v; return { ...base.usuario_, estudiante: null, docente: null }; }, findUnique: async () => base.usuario_ } };
  db.$transaction = async (arg) => (typeof arg === 'function' ? arg(db) : Promise.all(arg));
  return db;
};

test('contraseña temporal: única, 14 caracteres, con mayúscula, minúscula y número, sin caracteres confusos', () => {
  const vistas = new Set();
  for (let i = 0; i < 300; i += 1) {
    const t = acceso.generarTemporal();
    assert.equal(t.length, 14);
    assert.ok(/[A-Z]/.test(t) && /[a-z]/.test(t) && /\d/.test(t));
    assert.ok(!/[0O1lI]/.test(t));
    vistas.add(t);
  }
  assert.equal(vistas.size, 300, 'nunca se repite');
});

test('invitación: solo se guarda el hash, un solo uso, vence y la nueva anula a la anterior', async () => {
  const base = bd();
  const db = conUsuario(base);
  const { token } = await acceso.crearInvitacion('u1', db, 'director-1');
  assert.equal(base.auditoria.at(-1).valorNuevo.evento, 'INVITACION_ENVIADA');
  assert.ok(!JSON.stringify(base.auditoria).includes(token), 'la auditoría nunca guarda el enlace');
  assert.ok(!base.codigos[0].codigoHash.includes(token), 'el enlace no se guarda en claro');
  const info = await acceso.verificarInvitacion(token, db);
  assert.equal(info.email, 'estudiante@example.com');
  await assert.rejects(acceso.aceptarInvitacion(token, 'corta', db), /al menos 10/);
  const clave = claveAzar();
  await acceso.aceptarInvitacion(token, clave, db);
  assert.ok(await bcrypt.compare(clave, base.usuario_.password));
  assert.equal(base.usuario_.tokenVersion, 1);
  await assert.rejects(acceso.aceptarInvitacion(token, claveAzar(), db), /ya se usó/);

  const primera = await acceso.crearInvitacion('u1', db);
  const segunda = await acceso.crearInvitacion('u1', db);
  await assert.rejects(acceso.verificarInvitacion(primera.token, db), /ya se usó o fue reemplazado/);
  base.codigos.at(-1).expiraEn = new Date(Date.now() - 1000);
  await assert.rejects(acceso.verificarInvitacion(segunda.token, db), /venció/);
  await assert.rejects(acceso.verificarInvitacion('no-es-un-token', db), /no es válido/);
});

test('contraseña temporal: obliga a cambiarla, vence y debe ser distinta', async () => {
  const base = bd();
  const db = conUsuario(base);
  const { temporal } = await acceso.asignarTemporal('u1', db, 'director-1');
  assert.equal(base.usuario_.debeCambiarPassword, true);
  const evento = base.auditoria.at(-1);
  assert.deepEqual([evento.entidad, evento.entidadId, evento.usuarioId, evento.valorNuevo.evento], ['CUENTA_USUARIO', 'u1', 'director-1', 'CONTRASENA_TEMPORAL']);
  assert.ok(!JSON.stringify(base.auditoria).includes(temporal), 'la auditoría nunca guarda la contraseña temporal');
  assert.ok(base.usuario_.passwordTemporalExpira > new Date());
  assert.ok(await bcrypt.compare(temporal, base.usuario_.password));
  await assert.rejects(acceso.cambiarContrasenaInicial('u1', temporal, db), /distinta de la temporal/);
  const personal = claveAzar();
  await acceso.cambiarContrasenaInicial('u1', personal, db);
  assert.equal(base.usuario_.debeCambiarPassword, false);
  assert.equal(base.usuario_.passwordTemporalExpira, null);
  await assert.rejects(acceso.cambiarContrasenaInicial('u1', claveAzar(), db), /no tiene un cambio de contraseña pendiente/);

  await acceso.asignarTemporal('u1', db);
  base.usuario_.passwordTemporalExpira = new Date(Date.now() - 1000);
  await assert.rejects(acceso.cambiarContrasenaInicial('u1', claveAzar(), db), /venció/);
});

test('estado de acceso para la lista del Director', async () => {
  const ahora = Date.now();
  const db = {
    codigoVerificacion: {
      findMany: async () => [
        { usuarioId: 'a', usado: false, expiraEn: new Date(ahora + 1000) },
        { usuarioId: 'b', usado: false, expiraEn: new Date(ahora - 1000) },
        { usuarioId: 'c', usado: true, expiraEn: new Date(ahora + 1000) },
      ],
    },
  };
  const e = await acceso.estadosDeAcceso([
    { id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' },
    { id: 't', debeCambiarPassword: true, passwordTemporalExpira: new Date(ahora + 1000) },
    { id: 'v', debeCambiarPassword: true, passwordTemporalExpira: new Date(ahora - 1000) },
  ], db);
  assert.deepEqual(['a', 'b', 'c', 'd', 't', 'v'].map((id) => e.get(id).estado),
    ['INVITACION_PENDIENTE', 'INVITACION_VENCIDA', 'ACTIVO', 'ACTIVO', 'TEMPORAL_PENDIENTE', 'TEMPORAL_VENCIDA']);
});
