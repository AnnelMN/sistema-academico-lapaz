// Gestión de trimestres del Director: validación e impacto. Ejecutar: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { validarPeriodos, impactoCambio, guardarPeriodos, ErrorPeriodos } = require('../src/services/periodosAdminService');

const T2026 = [
  { trimestre: 1, fechaInicio: '2026-02-03', fechaFin: '2026-05-09' },
  { trimestre: 2, fechaInicio: '2026-05-12', fechaFin: '2026-08-29' },
  { trimestre: 3, fechaInicio: '2026-09-01', fechaFin: '2026-12-02' },
];
const con = (cambios) => T2026.map((p) => ({ ...p, ...(cambios[p.trimestre] || {}) }));
const falla = (fn, patron) => assert.throws(fn, (e) => e instanceof ErrorPeriodos && e.status === 400 && patron.test(e.message));

test('fechas oficiales 2026 son válidas', () => {
  assert.equal(validarPeriodos(2026, T2026).length, 3);
});

test('no se permiten trimestres superpuestos ni desordenados', () => {
  falla(() => validarPeriodos(2026, con({ 2: { fechaInicio: '2026-05-09' } })), /superponerse/);
  falla(() => validarPeriodos(2026, con({ 3: { fechaInicio: '2026-08-15' } })), /superponerse/);
});

test('inicio posterior al fin, fuera de la gestión, fechas inválidas o incompletas', () => {
  falla(() => validarPeriodos(2026, con({ 1: { fechaInicio: '2026-05-20' } })), /posterior/);
  falla(() => validarPeriodos(2026, con({ 3: { fechaFin: '2027-01-10' } })), /dentro de la gestión 2026/);
  falla(() => validarPeriodos(2026, con({ 2: { fechaFin: '2026-02-30' } })), /no son válidas/);
  falla(() => validarPeriodos(2026, T2026.slice(0, 2)), /tres trimestres/);
  falla(() => validarPeriodos(2026, con({ 1: { fechaInicio: '2026-02-07', fechaFin: '2026-02-08' } })), /lunes a viernes/);
});

// BD simulada: trimestres actuales y asistencias agrupadas por fecha
const bd = (asistencias) => ({
  periodoTrimestral: { findMany: async () => T2026.map((p) => ({ ...p, fechaInicio: new Date(`${p.fechaInicio}T00:00:00Z`), fechaFin: new Date(`${p.fechaFin}T00:00:00Z`) })) },
  asistencia: { groupBy: async () => Object.entries(asistencias).map(([d, n]) => ({ fecha: new Date(`${d}T12:00:00Z`), _count: { _all: n } })) },
});

test('impacto: detecta asistencias que quedarían fuera o cambiarían de trimestre', async () => {
  const datos = bd({ '2026-05-08': 10, '2026-05-14': 6, '2026-09-02': 4 });
  // T1 termina antes (el 08/05 queda fuera); T2 empieza el 13/05 (el 14/05 sigue en T2)
  const i = await impactoCambio(datos, 2026, con({ 1: { fechaFin: '2026-05-07' }, 2: { fechaInicio: '2026-05-13' } }));
  assert.equal(i.quedanFuera, 10);
  assert.equal(i.cambianDeTrimestre, 0);
  assert.deepEqual(i.diasFuera, ['2026-05-08']);
  // T2 termina el 01/09 y T3 empieza el 02/09: nada cambia; si T2 incluye el 02/09, pasa de T3 a T2
  const j = await impactoCambio(datos, 2026, con({ 2: { fechaFin: '2026-09-02' }, 3: { fechaInicio: '2026-09-03' } }));
  assert.equal(j.cambianDeTrimestre, 4);
  const k = await impactoCambio(datos, 2026, T2026);
  assert.equal(k.hayCambios, false);
});

test('guardar: exige confirmar si afecta asistencias y no permite gestiones pasadas', async () => {
  const datos = bd({ '2026-05-08': 10 });
  await assert.rejects(
    guardarPeriodos({ gestion: 2026, trimestres: con({ 1: { fechaFin: '2026-05-07' } }), usuarioId: 'u' }, datos),
    (e) => e.status === 409 && e.extra.impacto.quedanFuera === 10,
  );
  await assert.rejects(
    guardarPeriodos({ gestion: 2020, trimestres: T2026, usuarioId: 'u' }, datos),
    (e) => e.status === 403,
  );
});
