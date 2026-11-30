// Pruebas de las fechas lectivas (lib/fechasLectivas.js). Ejecutar: npm test (desde backend/).
const test = require('node:test');
const assert = require('node:assert/strict');
const { esDiaHabil, esFechaLectiva, soloLectivas } = require('../src/lib/fechasLectivas');

// Trimestres 2026 del colegio (T1 03/02–09/05, T2 12/05–29/08)
const periodos = [
  { fechaInicio: new Date('2026-02-03T00:00:00Z'), fechaFin: new Date('2026-05-09T00:00:00Z') },
  { fechaInicio: new Date('2026-05-12T00:00:00Z'), fechaFin: new Date('2026-08-29T00:00:00Z') },
];
const d = (iso) => new Date(`${iso}T00:00:00Z`);

test('lunes a viernes sí; sábado y domingo no', () => {
  assert.equal(esDiaHabil(d('2026-05-08')), true);  // viernes
  assert.equal(esDiaHabil(d('2026-05-09')), false); // sábado
  assert.equal(esDiaHabil(d('2026-05-10')), false); // domingo
});

test('fuera de los trimestres no cuenta (lunes de descanso 11/05)', () => {
  assert.equal(esFechaLectiva(d('2026-05-11'), periodos), false);
  assert.equal(esFechaLectiva(d('2026-05-12'), periodos), true);
  assert.equal(esFechaLectiva(d('2026-05-09'), periodos), false); // último día del T1, pero sábado
  // Sin trimestres configurados solo se descartan fines de semana
  assert.equal(esFechaLectiva(d('2026-05-11'), []), true);
});

test('el último día del trimestre cuenta aunque la asistencia se guarde a mediodía', () => {
  // La asistencia se guarda a las 12:00 UTC; el fin del trimestre a las 00:00 UTC
  const t3 = [{ fechaInicio: new Date('2026-09-01T00:00:00Z'), fechaFin: new Date('2026-12-02T00:00:00Z') }];
  assert.equal(esFechaLectiva(new Date('2026-12-02T12:00:00Z'), t3), true);   // martes 02/12, último día
  assert.equal(esFechaLectiva(new Date('2026-09-01T12:00:00Z'), t3), true);   // primer día
  assert.equal(esFechaLectiva(new Date('2026-12-03T12:00:00Z'), t3), false);  // después del cierre
});

test('los registros se conservan; solo se filtran para los cálculos', () => {
  const registros = ['2026-05-08', '2026-05-09', '2026-05-10', '2026-05-11', '2026-05-14'].map((f) => ({ fecha: d(f), estado: 'PRESENTE' }));
  assert.deepEqual(soloLectivas(registros, periodos).map((r) => r.fecha.toISOString().slice(0, 10)), ['2026-05-08', '2026-05-14']);
  assert.equal(registros.length, 5);
});
