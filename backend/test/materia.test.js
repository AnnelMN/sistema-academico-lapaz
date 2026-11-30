// Pruebas del registro y la edición de materias (services/materiaService.js).
// Ejecutar: npm test   (desde backend/). Usa una BD simulada en memoria: no toca Supabase.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validarDatosMateria, listarMaterias, crearMateria, actualizarMateria, nivelesDe,
} = require('../src/services/materiaService');

// programaciones: [{ materiaId, nivelCurso }]
function bdSimulada(materias = [], programaciones = []) {
  const datos = { materias: materias.map((m) => ({ niveles: [m.nivel], ...m })), programaciones };
  let siguiente = 1;
  const completa = (m) => {
    const progs = datos.programaciones.filter((p) => p.materiaId === m.id);
    return { ...m, _count: { programaciones: progs.length }, programaciones: progs.map((p) => ({ curso: { nivel: p.nivelCurso } })) };
  };
  return {
    datos,
    materia: {
      findMany: async () => [...datos.materias].sort((a, b) => a.nombre.localeCompare(b.nombre)).map(completa),
      findUnique: async ({ where }) => {
        const m = datos.materias.find((x) => x.id === where.id);
        return m ? completa(m) : null;
      },
      create: async ({ data }) => {
        const m = { id: `m${siguiente++}`, ...data };
        datos.materias.push(m);
        return completa(m);
      },
      update: async ({ where, data }) => {
        const m = datos.materias.find((x) => x.id === where.id);
        Object.assign(m, data);
        return completa(m);
      },
    },
  };
}

test('validación: nombre, niveles 1–6 (uno o varios) y carga horaria entera 1–40', () => {
  assert.deepEqual(
    validarDatosMateria({ nombre: '  Ciencias   Sociales ', niveles: ['4', 2, 4], cargaHoraria: '3' }).datos,
    { nombre: 'Ciencias Sociales', niveles: [2, 4], nivel: 2, cargaHoraria: 3 },
  );
  // Compatibilidad: un solo `nivel`
  assert.deepEqual(validarDatosMateria({ nombre: 'Física', nivel: 5, cargaHoraria: 4 }).datos.niveles, [5]);
  for (const malo of [
    { nombre: '', niveles: [1], cargaHoraria: 4 },
    { nombre: 'X', niveles: [1], cargaHoraria: 4 },
    { nombre: 'a'.repeat(81), niveles: [1], cargaHoraria: 4 },
    { nombre: 'Física', niveles: [], cargaHoraria: 4 },
    { nombre: 'Física', niveles: [0], cargaHoraria: 4 },
    { nombre: 'Física', niveles: [2, 7], cargaHoraria: 4 },
    { nombre: 'Física', niveles: [2], cargaHoraria: 0 },
    { nombre: 'Física', niveles: [2], cargaHoraria: 41 },
    { nombre: 'Física', niveles: [2], cargaHoraria: '2.5' },
  ]) {
    assert.ok(validarDatosMateria(malo).error, JSON.stringify(malo));
  }
});

test('materias antiguas sin lista de niveles usan su nivel', () => {
  assert.deepEqual(nivelesDe({ nivel: 3, niveles: [] }), [3]);
  assert.deepEqual(nivelesDe({ nivel: 3, niveles: [5, 1] }), [1, 5]);
});

test('registro: una materia para varios niveles es UN registro; el nombre no se repite', async () => {
  const db = bdSimulada([{ id: 'm0', nombre: 'Matemáticas', nivel: 3, cargaHoraria: 4 }]);
  const r1 = await crearMateria(db, { nombre: 'Lenguaje', niveles: [1, 2, 3], cargaHoraria: 4 });
  assert.equal(r1.status, 201);
  assert.deepEqual(r1.body.niveles, [1, 2, 3]);
  assert.equal(r1.body.nivel, 1);

  // Mismo nombre (sin tildes ni mayúsculas), aunque sea para otro nivel → se edita la existente
  const r2 = await crearMateria(db, { nombre: '  matematicas ', niveles: [4], cargaHoraria: 5 });
  assert.equal(r2.status, 409);
  assert.match(r2.body.error, /Matemáticas.*ya está registrada.*3°.*agrega ese nivel/);
  assert.equal(db.datos.materias.length, 2);
  assert.equal((await crearMateria(db, { nombre: 'Física', niveles: [9], cargaHoraria: 4 })).status, 400);
});

test('listado: niveles, programaciones y niveles con horario', async () => {
  const db = bdSimulada(
    [{ id: 'm1', nombre: 'Biología', nivel: 2, niveles: [2, 3], cargaHoraria: 3 }],
    [{ materiaId: 'm1', nivelCurso: 3 }, { materiaId: 'm1', nivelCurso: 3 }],
  );
  const [m] = await listarMaterias(db);
  assert.deepEqual(m, { id: 'm1', nombre: 'Biología', nivel: 2, niveles: [2, 3], cargaHoraria: 3, programaciones: 2, nivelesConHorario: [3] });
});

test('edición: agregar niveles conserva el id; nombre y horas siempre se pueden cambiar', async () => {
  const db = bdSimulada([{ id: 'm1', nombre: 'Lenguaje', nivel: 1, cargaHoraria: 4 }], [{ materiaId: 'm1', nivelCurso: 1 }]);
  const r = await actualizarMateria(db, 'm1', { nombre: 'Lenguaje y Comunicación', niveles: [1, 3, 5], cargaHoraria: 5 });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.id, r.body.nombre, r.body.niveles, r.body.cargaHoraria], ['m1', 'Lenguaje y Comunicación', [1, 3, 5], 5]);
  // Guardarla con su propio nombre no cuenta como duplicada
  assert.equal((await actualizarMateria(db, 'm1', { nombre: 'lenguaje y comunicacion', niveles: [1, 3, 5], cargaHoraria: 5 })).status, 200);
});

test('edición: no se quita un nivel con horarios; sin horarios sí', async () => {
  const db = bdSimulada(
    [{ id: 'm1', nombre: 'Física', nivel: 5, niveles: [4, 5], cargaHoraria: 4 }],
    [{ materiaId: 'm1', nivelCurso: 5 }],
  );
  const r1 = await actualizarMateria(db, 'm1', { nombre: 'Física', niveles: [4], cargaHoraria: 4 });
  assert.equal(r1.status, 409);
  assert.match(r1.body.error, /No se puede quitar 5°.*horarios/);
  assert.deepEqual(db.datos.materias[0].niveles, [4, 5]);
  const r2 = await actualizarMateria(db, 'm1', { nombre: 'Física', niveles: [5, 6], cargaHoraria: 4 });
  assert.equal(r2.status, 200);
  assert.deepEqual(r2.body.niveles, [5, 6]);
  assert.equal(r2.body.nivel, 5);
});

test('edición: no puede quedar con el nombre de otra materia; inexistente → 404', async () => {
  const db = bdSimulada([
    { id: 'm1', nombre: 'Física', nivel: 5, cargaHoraria: 4 },
    { id: 'm2', nombre: 'Química', nivel: 5, cargaHoraria: 3 },
  ]);
  assert.equal((await actualizarMateria(db, 'm2', { nombre: 'FISICA', niveles: [5], cargaHoraria: 3 })).status, 409);
  assert.equal(db.datos.materias[1].nombre, 'Química');
  assert.equal((await actualizarMateria(db, 'no-existe', { nombre: 'Arte', niveles: [5], cargaHoraria: 2 })).status, 404);
  assert.equal((await actualizarMateria(db, 'm1', { nombre: 'Física', niveles: [5], cargaHoraria: 99 })).status, 400);
});
