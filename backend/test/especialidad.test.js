// Pruebas de la especialidad del docente como lista de materias (services/especialidadService.js).
// Ejecutar: npm test   (desde backend/). Usa una BD simulada: no toca Supabase.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ErrorEspecialidad, textoEspecialidad, materiasElegidas, datosCrearDocente, datosActualizarDocente,
} = require('../src/services/especialidadService');

const bd = {
  materia: {
    findMany: async ({ where }) => [
      { id: 'mat', nombre: 'Matemáticas' }, { id: 'soc', nombre: 'Ciencias Sociales' }, { id: 'len', nombre: 'Lenguaje' },
    ].filter((m) => where.id.in.includes(m.id)),
  },
};

test('varias materias: se validan, se ordenan y se guardan una por una', async () => {
  const materias = await materiasElegidas(bd, ['mat', 'soc', 'len', 'mat']);
  assert.deepEqual(materias.map((m) => m.nombre), ['Ciencias Sociales', 'Lenguaje', 'Matemáticas']);
  const crear = datosCrearDocente(materias);
  assert.equal(crear.especialidad, 'Ciencias Sociales, Lenguaje, Matemáticas');
  assert.deepEqual(crear.especialidades.create, [{ materiaId: 'soc' }, { materiaId: 'len' }, { materiaId: 'mat' }]);
  const actualizar = datosActualizarDocente(materias.slice(0, 1));
  assert.deepEqual(actualizar.especialidades.deleteMany, {});
  assert.equal(actualizar.especialidad, 'Ciencias Sociales');
});

test('al menos una materia, y todas deben existir', async () => {
  await assert.rejects(materiasElegidas(bd, []), (e) => e instanceof ErrorEspecialidad && /al menos una/.test(e.message));
  await assert.rejects(materiasElegidas(bd, ['mat', 'no-existe']), /ya no existe/);
  await assert.rejects(materiasElegidas(bd, 'mat'), ErrorEspecialidad);
  await assert.rejects(materiasElegidas(bd, [123]), /no es válida/);
});

test('el texto de especialidad no pasa de 100 caracteres', () => {
  const largo = textoEspecialidad(Array.from({ length: 12 }, (_, i) => `Materia número ${i + 1}`));
  assert.ok(largo.length <= 100);
  assert.ok(largo.endsWith('…'));
});
