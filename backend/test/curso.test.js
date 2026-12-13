// Pruebas del registro y la edición de cursos (services/cursoService.js).
// Ejecutar: npm test   (desde backend/). Usa una BD simulada en memoria: no toca Supabase.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validarDatosCurso, listarCursos, crearCurso, actualizarCurso, listarEstudiantesCurso,
} = require('../src/services/cursoService');

// BD simulada con lo que usa el servicio (incluye el índice único nivel + paralelo)
function bdSimulada({ cursos = [], estudiantes = [], horarios = [] } = {}) {
  const datos = { cursos: cursos.map((c) => ({ ...c })), estudiantes, horarios };
  let siguiente = 1;
  const coincide = (c, where = {}) => Object.entries(where).every(([k, v]) => {
    if (k === 'NOT') return !coincide(c, v);
    return c[k] === v;
  });
  const conConteo = (c) => ({
    ...c,
    _count: {
      estudiantes: datos.estudiantes.filter((e) => e.cursoId === c.id).length,
      horarios: datos.horarios.filter((h) => h.cursoId === c.id).length,
    },
  });
  const duplicado = () => Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
  return {
    datos,
    curso: {
      findMany: async () => [...datos.cursos]
        .sort((a, b) => a.nivel - b.nivel || a.paralelo.localeCompare(b.paralelo))
        .map(conConteo),
      findUnique: async ({ where }) => {
        const c = datos.cursos.find((x) => x.id === where.id);
        return c ? conConteo(c) : null;
      },
      findFirst: async ({ where }) => datos.cursos.find((c) => coincide(c, where)) ?? null,
      create: async ({ data }) => {
        if (datos.cursos.some((c) => c.nivel === data.nivel && c.paralelo === data.paralelo)) throw duplicado();
        const nuevo = { id: `c${siguiente++}`, ...data };
        datos.cursos.push(nuevo);
        return nuevo;
      },
      update: async ({ where, data }) => {
        if (datos.cursos.some((c) => c.id !== where.id && c.nivel === data.nivel && c.paralelo === data.paralelo)) throw duplicado();
        const c = datos.cursos.find((x) => x.id === where.id);
        Object.assign(c, data);
        return c;
      },
    },
    estudiante: {
      // groupBy por curso de los estudiantes con usuario activo
      groupBy: async ({ where }) => {
        const ids = new Set(where.cursoId.in);
        const porCurso = new Map();
        datos.estudiantes
          .filter((e) => ids.has(e.cursoId) && e.activo === where.usuario.activo)
          .forEach((e) => porCurso.set(e.cursoId, (porCurso.get(e.cursoId) || 0) + 1));
        return [...porCurso].map(([cursoId, n]) => ({ cursoId, _count: { _all: n } }));
      },
    },
  };
}

test('validación: niveles 1 a 6 y paralelos A a F (incluido F)', () => {
  assert.deepEqual(validarDatosCurso({ nivel: '6', paralelo: 'F' }).datos, { nivel: 6, paralelo: 'F' });
  assert.deepEqual(validarDatosCurso({ nivel: 1, paralelo: ' b ' }).datos, { nivel: 1, paralelo: 'B' });
  for (const malo of [{ nivel: 0, paralelo: 'A' }, { nivel: 7, paralelo: 'A' }, { nivel: '2.5', paralelo: 'A' }, { nivel: 'x', paralelo: 'A' }, {}]) {
    assert.ok(validarDatosCurso(malo).error, JSON.stringify(malo));
  }
  for (const malo of ['G', 'Z', 'AB', '', 1, null]) {
    assert.ok(validarDatosCurso({ nivel: 3, paralelo: malo }).error, String(malo));
  }
});

test('registro: crea un curso con paralelo F y lo devuelve con 0 estudiantes', async () => {
  const db = bdSimulada();
  const r = await crearCurso(db, { nivel: 6, paralelo: 'f' });
  assert.equal(r.status, 201);
  assert.equal(r.body.nivel, 6);
  assert.equal(r.body.paralelo, 'F');
  assert.equal(r.body.estudiantesActivos, 0);
  assert.equal(db.datos.cursos.length, 1);
});

test('registro: rechaza duplicados con un mensaje claro (409), también si llegan a la vez', async () => {
  const db = bdSimulada({ cursos: [{ id: 'c1', nivel: 3, paralelo: 'A' }] });
  const r = await crearCurso(db, { nivel: 3, paralelo: 'a' });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /3° A ya está registrado/);

  // Carrera: la verificación previa no lo ve, pero el índice único sí
  const db2 = bdSimulada({ cursos: [{ id: 'c1', nivel: 3, paralelo: 'A' }] });
  db2.curso.findFirst = async () => null;
  const r2 = await crearCurso(db2, { nivel: 3, paralelo: 'A' });
  assert.equal(r2.status, 409);
  assert.equal(db2.datos.cursos.length, 1);
});

test('registro: datos inválidos → 400 y no se guarda nada', async () => {
  const db = bdSimulada();
  assert.equal((await crearCurso(db, { nivel: 7, paralelo: 'A' })).status, 400);
  assert.equal((await crearCurso(db, { nivel: 1, paralelo: 'G' })).status, 400);
  assert.equal(db.datos.cursos.length, 0);
});

test('listado: cuenta solo estudiantes activos de cada curso (0 si no hay)', async () => {
  const db = bdSimulada({
    cursos: [{ id: 'c1', nivel: 1, paralelo: 'A' }, { id: 'c2', nivel: 2, paralelo: 'B' }],
    estudiantes: [
      { cursoId: 'c1', activo: true }, { cursoId: 'c1', activo: true }, { cursoId: 'c1', activo: false },
    ],
  });
  const lista = await listarCursos(db);
  assert.deepEqual(lista.map((c) => [c.nivel, c.paralelo, c.estudiantesActivos, c.estudiantesTotales]), [
    [1, 'A', 2, 3],
    [2, 'B', 0, 0],
  ]);
});

test('edición: cambia el paralelo conservando el mismo id (las relaciones no se tocan)', async () => {
  const db = bdSimulada({
    cursos: [{ id: 'c1', nivel: 4, paralelo: 'A' }],
    estudiantes: [{ cursoId: 'c1', activo: true }],
    horarios: [{ cursoId: 'c1' }],
  });
  const r = await actualizarCurso(db, 'c1', { nivel: 4, paralelo: 'F' });
  assert.equal(r.status, 200);
  assert.equal(r.body.id, 'c1');
  assert.equal(r.body.paralelo, 'F');
  assert.equal(r.body.estudiantesActivos, 1);
});

test('edición: no cambia el nivel si el curso tiene estudiantes o materias', async () => {
  const conEstudiantes = bdSimulada({ cursos: [{ id: 'c1', nivel: 3, paralelo: 'A' }], estudiantes: [{ cursoId: 'c1', activo: false }] });
  const r1 = await actualizarCurso(conEstudiantes, 'c1', { nivel: 4, paralelo: 'A' });
  assert.equal(r1.status, 409);
  assert.match(r1.body.error, /Solo puedes cambiar el paralelo/);
  assert.equal(conEstudiantes.datos.cursos[0].nivel, 3);

  const conMaterias = bdSimulada({ cursos: [{ id: 'c1', nivel: 3, paralelo: 'A' }], horarios: [{ cursoId: 'c1' }] });
  assert.equal((await actualizarCurso(conMaterias, 'c1', { nivel: 2, paralelo: 'A' })).status, 409);

  const vacio = bdSimulada({ cursos: [{ id: 'c1', nivel: 3, paralelo: 'A' }] });
  const r3 = await actualizarCurso(vacio, 'c1', { nivel: 2, paralelo: 'C' });
  assert.equal(r3.status, 200);
  assert.deepEqual([r3.body.nivel, r3.body.paralelo], [2, 'C']);
});

test('edición: no permite quedar igual a otro curso; curso inexistente → 404', async () => {
  const db = bdSimulada({ cursos: [{ id: 'c1', nivel: 5, paralelo: 'A' }, { id: 'c2', nivel: 5, paralelo: 'B' }] });
  const r = await actualizarCurso(db, 'c1', { nivel: 5, paralelo: 'B' });
  assert.equal(r.status, 409);
  assert.equal(db.datos.cursos.find((c) => c.id === 'c1').paralelo, 'A');
  assert.equal((await actualizarCurso(db, 'no-existe', { nivel: 5, paralelo: 'C' })).status, 404);
  assert.equal((await actualizarCurso(db, 'c1', { nivel: 9, paralelo: 'C' })).status, 400);
});

test('estudiantes del curso: solo activos, ordenados y solo con id y nombre', async () => {
  const consultas = [];
  const db = {
    curso: { findUnique: async ({ where }) => (where.id === 'c1' ? { id: 'c1', nivel: 3, paralelo: 'A' } : null) },
    estudiante: {
      findMany: async (args) => {
        consultas.push(args);
        const filas = [
          { id: 'e2', cursoId: 'c1', activo: true, usuario: { nombre: 'Zoe Quispe', email: 'z@x.bo' }, emailTutor: 't@x.bo' },
          { id: 'e1', cursoId: 'c1', activo: true, usuario: { nombre: 'Ana Mamani', email: 'a@x.bo' }, emailTutor: 't@x.bo' },
          { id: 'e3', cursoId: 'c1', activo: false, usuario: { nombre: 'Luis Inactivo', email: 'l@x.bo' }, emailTutor: 't@x.bo' },
          { id: 'e4', cursoId: 'c2', activo: true, usuario: { nombre: 'Otro Curso', email: 'o@x.bo' }, emailTutor: 't@x.bo' },
        ];
        return filas
          .filter((e) => e.cursoId === args.where.cursoId && e.activo === args.where.usuario.activo)
          .sort((a, b) => a.usuario.nombre.localeCompare(b.usuario.nombre))
          .map((e) => ({ id: e.id, usuario: { nombre: e.usuario.nombre } }));
      },
    },
  };
  const r = await listarEstudiantesCurso(db, 'c1');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.curso, { id: 'c1', nivel: 3, paralelo: 'A' });
  assert.deepEqual(r.body.estudiantes, [{ id: 'e1', nombre: 'Ana Mamani' }, { id: 'e2', nombre: 'Zoe Quispe' }]);
  // La consulta pide solo activos de la gestión vigente (BD simulada sin tabla de
  // gestiones: el año calendario) y solo el nombre (nunca correos, tutor, notas ni asistencia)
  const { anioCalendario } = require('../src/lib/gestionVigente');
  assert.deepEqual(consultas[0].where, { cursoId: 'c1', gestion: anioCalendario(), usuario: { activo: true } });
  assert.deepEqual(consultas[0].select, { id: true, usuario: { select: { nombre: true } } });
  assert.equal((await listarEstudiantesCurso(db, 'no-existe')).status, 404);
  assert.equal((await listarEstudiantesCurso(db, '')).status, 400);
});
