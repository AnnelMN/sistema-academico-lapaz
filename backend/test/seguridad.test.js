// Pruebas de las validaciones compartidas y del escapado de correos.
// Ejecutar: npm test   (desde backend/). No envía correos reales.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizarEmail, esContrasenaRobusta, normalizarNombre, esRolValido,
} = require('../src/lib/validaciones');

test('email: se normaliza a minúsculas y se rechaza si no tiene formato', () => {
  assert.equal(normalizarEmail('  Ana.Condori@Colegio.EDU.bo '), 'ana.condori@colegio.edu.bo');
  assert.equal(normalizarEmail('sin-arroba'), null);
  assert.equal(normalizarEmail('a@b'), null);
  assert.equal(normalizarEmail(123), null);
  assert.equal(normalizarEmail(`${'a'.repeat(250)}@x.com`), null);
});

test('contraseña: política única (10+, letra y número, máx. 72 bytes)', () => {
  assert.equal(esContrasenaRobusta('Colegio2026'), true);
  assert.equal(esContrasenaRobusta('corta1'), false);
  assert.equal(esContrasenaRobusta('soloLetrasLargas'), false);
  assert.equal(esContrasenaRobusta('1234567890'), false);
  assert.equal(esContrasenaRobusta(`A1${'x'.repeat(71)}`), false); // 73 bytes
  assert.equal(esContrasenaRobusta(undefined), false);
});

test('nombre y rol', () => {
  assert.equal(normalizarNombre('  Luis Vargas  '), 'Luis Vargas');
  assert.equal(normalizarNombre(''), null);
  assert.equal(normalizarNombre('x'.repeat(101)), null);
  assert.equal(esRolValido('PROFESOR'), true);
  assert.equal(esRolValido('PADRE'), false);
  assert.equal(esRolValido('director'), false);
});

test('correos: los datos se escapan en el HTML y el asunto no tiene saltos de línea', () => {
  // Las plantillas de todos los correos están en services/correo/plantillas.js
  // (prueba completa por tipo en test/plantillasCorreo.test.js)
  const { armarCorreo } = require('../src/services/correo/plantillas');
  const malicioso = 'Ana <a href="http://phishing.example">clic</a>\r\nBcc: otro@example.com';
  for (const tipo of ['RIESGO_ALTO', 'EXCESO_FALTAS', 'INASISTENCIA']) {
    const correo = armarCorreo({ tipo, estudiante: malicioso, datos: { materia: '<script>x</script>', materias: ['<script>x</script>'], fecha: '2026-11-27', trimestre: 3, faltas: 6, limite: 5 } });
    assert.ok(!correo.html.includes('<a href'), 'no debe haber enlaces inyectados');
    assert.ok(!correo.html.includes('<script>'), 'no debe haber scripts inyectados');
    assert.ok(!/[\r\n]/.test(correo.asunto), 'el asunto no debe tener saltos de línea');
    assert.ok(correo.html.includes('&lt;a href='), 'el texto se muestra escapado');
  }
});
