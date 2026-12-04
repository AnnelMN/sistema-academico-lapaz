// Dispositivos de confianza («no pedir el código durante 15 días»).
// Base de datos simulada en memoria. Ejecutar: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const d = require('../src/services/dispositivosConfianzaService');

const DIA = 24 * 60 * 60 * 1000;

// BD simulada mínima de la tabla dispositivos_confianza
function bd() {
  let filas = [];
  let n = 0;
  const cumple = (f, where = {}) => Object.entries(where).every(([k, v]) => {
    if (k === 'id' && v && typeof v === 'object' && v.in) return v.in.includes(f.id);
    if (v && typeof v === 'object' && 'lt' in v) return f[k] < v.lt;
    if (v && typeof v === 'object' && 'gt' in v) return f[k] > v.gt;
    return f[k] === v;
  });
  return {
    get filas() { return filas; },
    dispositivoConfianza: {
      create: async ({ data }) => { const f = { id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, creadoEn: new Date(Date.now() + n), ultimoUsoEn: null, ...data }; filas.push(f); return f; },
      findUnique: async ({ where }) => filas.find((f) => f.tokenHash === where.tokenHash) || null,
      findMany: async ({ where, skip = 0, select }) => filas.filter((f) => cumple(f, where)).sort((a, b) => b.creadoEn - a.creadoEn).slice(skip)
        .map((f) => (select ? Object.fromEntries(Object.keys(select).map((k) => [k, f[k]])) : f)),
      update: async ({ where, data }) => Object.assign(filas.find((f) => f.id === where.id), data),
      deleteMany: async ({ where }) => { const antes = filas.length; filas = filas.filter((f) => !cumple(f, where)); return { count: antes - filas.length }; },
    },
  };
}

const usuario = (rol, extra = {}) => ({ id: `u-${rol}`, rol, tokenVersion: 3, twoFactorEnabled: true, ...extra });
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

test('solo Director, Administrativo y Docente pueden confiar en un dispositivo; el Estudiante nunca', async () => {
  assert.deepEqual([...d.ROLES_CON_CONFIANZA].sort(), ['ADMINISTRATIVO', 'DIRECTOR', 'PROFESOR']);
  assert.equal(d.DIAS_CONFIANZA, 15);
  const db = bd();
  assert.equal(await d.confiar(usuario('ESTUDIANTE'), UA, db), null);
  assert.equal(db.filas.length, 0);
  // Aunque un estudiante tuviera un token válido de alguna forma, no se le salta el código
  const r = await d.confiar(usuario('PROFESOR'), UA, db);
  assert.equal(await d.esDeConfianza(usuario('ESTUDIANTE', { id: 'u-PROFESOR' }), r.token, db), false);
});

test('confiar: token aleatorio para el navegador, en la BD solo su huella; vence a los 15 días', async () => {
  const db = bd();
  const u = usuario('DIRECTOR');
  const r = await d.confiar(u, UA, db);
  assert.match(r.token, d._internos.FORMATO_TOKEN);
  assert.equal(db.filas.length, 1);
  assert.notEqual(db.filas[0].tokenHash, r.token);
  assert.equal(db.filas[0].tokenHash, d._internos.huella(r.token));
  assert.equal(JSON.stringify(db.filas).includes(r.token), false);
  assert.equal(db.filas[0].nombre, 'Chrome en Windows');
  assert.equal(db.filas[0].tokenVersion, 3);
  const dias = (r.expiraEn - Date.now()) / DIA;
  assert.ok(dias > 14.99 && dias <= 15, `vence en ${dias} días`);
  assert.equal(await d.esDeConfianza(u, r.token, db), true);
  assert.ok(db.filas[0].ultimoUsoEn instanceof Date);
});

test('deja de valer: vencido, otra versión de sesión, otro usuario, 2FA apagado o token mal formado', async () => {
  const db = bd();
  const u = usuario('ADMINISTRATIVO');
  const { token } = await d.confiar(u, UA, db);
  assert.equal(await d.esDeConfianza({ ...u, tokenVersion: 4 }, token, db), false);   // cambió contraseña / cerró sesiones
  assert.equal(await d.esDeConfianza({ ...u, id: 'otro' }, token, db), false);        // token de otra cuenta
  assert.equal(await d.esDeConfianza({ ...u, twoFactorEnabled: false }, token, db), false);
  assert.equal(await d.esDeConfianza(u, `${token}x`, db), false);
  assert.equal(await d.esDeConfianza(u, null, db), false);
  assert.equal(await d.esDeConfianza(u, 'x'.repeat(43), db), false);                  // formato válido, no existe
  db.filas[0].expiraEn = new Date(Date.now() - 1);
  assert.equal(await d.esDeConfianza(u, token, db), false);
});

test('si la tabla no existe todavía (script 016 sin aplicar), falla cerrado: se pide el código', async () => {
  const roto = { dispositivoConfianza: { findUnique: async () => { throw new Error('relation "dispositivos_confianza" does not exist'); } } };
  const original = console.error;
  console.error = () => {};
  try {
    assert.equal(await d.esDeConfianza(usuario('DIRECTOR'), 'a'.repeat(43), roto), false);
  } finally {
    console.error = original;
  }
});

test('listar y quitar: solo los del usuario y vigentes; como máximo 10 por usuario', async () => {
  const db = bd();
  const u = usuario('PROFESOR');
  for (let i = 0; i < 12; i += 1) await d.confiar(u, UA, db);
  await d.confiar(usuario('DIRECTOR'), UA, db);
  assert.equal(db.filas.filter((f) => f.usuarioId === u.id).length, 10);
  const lista = await d.listar(u, db);
  assert.equal(lista.length, 10);
  assert.equal(lista.some((x) => 'tokenHash' in x), false);
  assert.equal(await d.quitar('u-DIRECTOR', lista[0].id, db), 0);     // no puede quitar uno ajeno
  assert.equal(await d.quitar(u.id, lista[0].id, db), 1);
  assert.equal(await d.quitar(u.id, null, db), 9);
  assert.equal(db.filas.length, 1);                                   // el del Director sigue
});

test('nombre legible del navegador', () => {
  const n = d._internos.nombreDispositivo;
  assert.equal(n('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36'), 'Chrome en Android');
  assert.equal(n('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'), 'Safari en iPhone/iPad');
  assert.equal(n('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/140 Safari/537.36 Edg/140'), 'Edge en Windows');
  assert.equal(n(undefined), 'Navegador en otro sistema');
});
