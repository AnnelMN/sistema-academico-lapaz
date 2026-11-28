// Pruebas del registro y la edición de materias (services/materiaService.js).
// Ejecutar: npm test   (desde backend/). Usa una BD simulada en memoria: no toca Supabase.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validarDatosMateria, listarMaterias, crearMateria, actualizarMateria,
} = require('../src/services/materiaService');

function bdSimulada(materias = [], programaciones = []) {
  const datos = { materias: materias.map((m) => ({ ...m })), programaciones };
  let siguiente = 1;
  const conConteo = (m) => ({ ...m, _count: { programaciones: datos.programaciones.filter((p) => p.materiaId === m.id).length } });
  return {
    datos,
    materia: {
      findMany: async ({ where } = {}) => datos.materias
        .filter((m) => !where || m.nivel === where.nivel)
        .sort((a, b) => a.nombre.localeCompare(b.nombre))
        .map(conConteo),
      findUnique: async ({ where }) => {
        const m = datos.materias.find((x) => x.id === where.id);
        return m ? conConteo(m) : null;
      },
      create: async ({ data }) => {
        const m = { id: `m${siguiente++}`, ...data };
        datos.materias.push(m);
        return conConteo(m);
      },
      update: async ({ where, data }) => {
        const m = datos.materias.find((x) => x.id === where.id);
        Object.assign(m, data);
        return conConteo(m);
      },
    },
  };
}

test('validación: nombre, nivel 1–6 y carga horaria entera 1–40', () => {
  assert.deepEqual(
    validarDatosMateria({ nombre: '  Ciencias   Sociales ', nivel: '4', cargaHoraria: '3' }).datos,
    { nombre: 'Ciencias Sociales', nivel: 4, cargaHoraria: 3 },
  );
  for (const malo of [
    { nombre: '', nivel: 1, cargaHoraria: 4 },
    { nombre: '   ', nivel: 1, cargaHoraria: 4 },
    { nombre: 'X', nivel: 1, cargaHoraria: 4 },
    { nombre: 'a'.repeat(81), nivel: 1, cargaHoraria: 4 },
    { nombre: 'Física', nivel: 0, cargaHoraria: 4 },
    { nombre: 'Física', nivel: 7, cargaHoraria: 4 },
    { nombre: 'Física', nivel: 2, cargaHoraria: 0 },
    { nombre: 'Física', nivel: 2, cargaHoraria: 41 },
    { nombre: 'Física', nivel: 2, cargaHoraria: '2.5' },
    { nombre: 'Física', nivel: 2, cargaHoraria: -3 },
  ]) {
    assert.ok(validarDatosMateria(malo).error, JSON.stringify(malo));
  }
});

test('registro: guarda la materia y no repite el mismo nombre en el mismo nivel', async () => {
  const db = bdSimulada([{ id: 'm0', nombre: 'Matemáticas', nivel: 3, cargaHoraria: 4 }]);
  const r1 = await crearMateria(db, { nombre: 'Química', nivel: 4, cargaHoraria: 3 });
  assert.equal(r1.status, 201);
  assert.equal(r1.body.programaciones, 0);

  // Mismo nombre sin tildes ni mayúsculas en el mismo nivel → 409
  const r2 = await crearMateria(db, { nombre: '  matematicas ', nivel: 3, cargaHoraria: 5 });
  assert.equal(r2.status, 409);
  assert.match(r2.body.error, /Matemáticas.*3°.*ya está registrada/);

  // La misma materia en otro nivel sí se permite
  assert.equal((await crearMateria(db, { nombre: 'Matemáticas', nivel: 4, cargaHoraria: 4 })).status, 201);
  assert.equal(db.datos.materias.length, 3);
  assert.equal((await crearMateria(db, { nombre: 'Física', nivel: 9, cargaHoraria: 4 })).status, 400);
});

test('listado: incluye las programaciones y ya no inventa un campo «estado»', async () => {
  const db = bdSimulada([{ id: 'm1', nombre: 'Biología', nivel: 2, cargaHoraria: 3 }], [{ materiaId: 'm1' }, { materiaId: 'm1' }]);
  const [m] = await listarMaterias(db);
  assert.deepEqual(m, { id: 'm1', nombre: 'Biología', nivel: 2, cargaHoraria: 3, programaciones: 2 });
});

test('edición: cambia nombre y carga horaria conservando el id', async () => {
  const db = bdSimulada([{ id: 'm1', nombre: 'Lenguaje', nivel: 1, cargaHoraria: 4 }], [{ materiaId: 'm1' }]);
  const r = await actualizarMateria(db, 'm1', { nombre: 'Lenguaje y Comunicación', nivel: 1, cargaHoraria: 5 });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.id, r.body.nombre, r.body.cargaHoraria], ['m1', 'Lenguaje y Comunicación', 5]);
  // Guardarla con su propio nombre no cuenta como duplicada
  assert.equal((await actualizarMateria(db, 'm1', { nombre: 'lenguaje y comunicacion', nivel: 1, cargaHoraria: 5 })).status, 200);
});

test('edición: no cambia el nivel si la materia está programada; sin programar sí', async () => {
  const db = bdSimulada(
    [{ id: 'm1', nombre: 'Física', nivel: 5, cargaHoraria: 4 }, { id: 'm2', nombre: 'Química', nivel: 4, cargaHoraria: 3 }],
    [{ materiaId: 'm1' }],
  );
  const r1 = await actualizarMateria(db, 'm1', { nombre: 'Física', nivel: 6, cargaHoraria: 4 });
  assert.equal(r1.status, 409);
  assert.match(r1.body.error, /programada/);
  assert.equal(db.datos.materias[0].nivel, 5);

  const r2 = await actualizarMateria(db, 'm2', { nombre: 'Química', nivel: 5, cargaHoraria: 3 });
  assert.equal(r2.status, 200);
  assert.equal(r2.body.nivel, 5);
});

test('edición: no puede quedar igual a otra materia del nivel; inexistente → 404', async () => {
  const db = bdSimulada([
    { id: 'm1', nombre: 'Física', nivel: 5, cargaHoraria: 4 },
    { id: 'm2', nombre: 'Química', nivel: 5, cargaHoraria: 3 },
  ]);
  assert.equal((await actualizarMateria(db, 'm2', { nombre: 'FISICA', nivel: 5, cargaHoraria: 3 })).status, 409);
  assert.equal(db.datos.materias[1].nombre, 'Química');
  assert.equal((await actualizarMateria(db, 'no-existe', { nombre: 'Arte', nivel: 5, cargaHoraria: 2 })).status, 404);
  assert.equal((await actualizarMateria(db, 'm1', { nombre: 'Física', nivel: 5, cargaHoraria: 99 })).status, 400);
});
