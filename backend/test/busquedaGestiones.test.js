const test = require('node:test');
const assert = require('node:assert/strict');
const { palabrasDe } = require('../src/lib/busqueda');
const { leerGestionOpcional } = require('../src/lib/gestiones');

test('búsqueda: sin tildes ni mayúsculas y por palabras', () => {
  assert.deepEqual(palabrasDe('  María  JOSÉ '), ['%maria%', '%jose%']);
  assert.deepEqual(palabrasDe(''), []);
  assert.deepEqual(palabrasDe(undefined), []);
});

test('búsqueda: % y _ se buscan como texto, no como comodines', () => {
  assert.deepEqual(palabrasDe('50%'), ['%50\\%%']);
  assert.deepEqual(palabrasDe('a\\b'), ['%a\\\\b%']);
  assert.deepEqual(palabrasDe('a_b'), ['%a\\_b%']);
});

test('búsqueda: consulta acotada (máx. 6 palabras y 100 caracteres)', () => {
  assert.equal(palabrasDe('a b c d e f g h').length, 6);
  assert.ok(palabrasDe('x'.repeat(500))[0].length <= 102);
});

test('gestión opcional: vacía → undefined; válida → número; inválida → error', () => {
  const crear = (m) => new Error(m);
  assert.equal(leerGestionOpcional(undefined, crear), undefined);
  assert.equal(leerGestionOpcional('', crear), undefined);
  assert.equal(leerGestionOpcional('2026', crear), 2026);
  assert.throws(() => leerGestionOpcional('20x6', crear), /gestión no es válida/);
  assert.throws(() => leerGestionOpcional('1999', crear), /gestión no es válida/);
  assert.equal(leerGestionOpcional('abc', () => null), null);
});
