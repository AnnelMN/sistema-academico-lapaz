// Pruebas del horario por períodos (services/horarioService.js y lib/periodos.js).
// Ejecutar: npm test   (desde backend/). Usa una BD simulada en memoria: no toca Supabase.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cruzaRecreo, seSolapan, textoPeriodos } = require('../src/lib/periodos');
const svc = require('../src/services/horarioService');

// BD simulada sin tabla de gestiones: la gestión vigente es el año calendario
const G = require('../src/lib/gestionVigente').anioCalendario();

// ── BD simulada ─────────────────────────────────────────────────────
function bd() {
  const d = {
    cursos: [
      { id: 'c3A', nivel: 3, paralelo: 'A' },
      { id: 'c5A', nivel: 5, paralelo: 'A' },
    ],
    materias: [
      { id: 'bio3', nombre: 'Biología', nivel: 3, niveles: [3] },
      { id: 'mat3', nombre: 'Matemáticas', nivel: 3, niveles: [3] },
      { id: 'fis5', nombre: 'Física', nivel: 5, niveles: [5] },
      { id: 'bio2', nombre: 'Biología', nivel: 2, niveles: [2] },
      { id: 'len', nombre: 'Lenguaje', nivel: 1, niveles: [1, 3, 5] },
    ],
    docentes: [
      { id: 'dAna', usuario: { nombre: 'Ana Quispe', activo: true, rol: 'PROFESOR' } },
      { id: 'dLuis', usuario: { nombre: 'Luis Mamani', activo: true, rol: 'PROFESOR' } },
      { id: 'dInac', usuario: { nombre: 'Rosa Inactiva', activo: false, rol: 'PROFESOR' } },
    ],
    mps: [], // materias programadas
    bloques: [],
    jornadas: [],
    registros: {}, // mpId → { notas, casillas, asistencias }
  };
  let n = 1;
  const nuevoId = (p) => `${p}${n++}`;
  const docente = (id) => d.docentes.find((x) => x.id === id);
  const conMp = (b) => {
    const mp = d.mps.find((m) => m.id === b.materiaProgramadaId);
    return {
      ...b,
      materiaProgramada: {
        ...mp,
        materia: d.materias.find((m) => m.id === mp.materiaId),
        curso: d.cursos.find((c) => c.id === mp.cursoId),
        docente: { id: mp.docenteId, usuario: docente(mp.docenteId).usuario },
      },
    };
  };
  const cumpleMp = (mp, w = {}) => (w.cursoId === undefined || mp.cursoId === w.cursoId)
    && (w.materiaId === undefined || mp.materiaId === w.materiaId)
    && (w.gestion === undefined || mp.gestion === w.gestion)
    && (w.docenteId === undefined || mp.docenteId === w.docenteId)
    && (w.docente?.usuario?.activo === undefined || docente(mp.docenteId).usuario.activo === w.docente.usuario.activo)
    && (w.bloques?.none === undefined || !d.bloques.some((b) => b.materiaProgramadaId === mp.id));
  const cumpleBloque = (b, w = {}) => (w.dia === undefined || b.dia === w.dia)
    && (!w.id?.notIn || !w.id.notIn.includes(b.id))
    && (!w.id?.not || b.id !== w.id.not)
    && (w.materiaProgramadaId === undefined || b.materiaProgramadaId === w.materiaProgramadaId)
    && (!w.materiaProgramada || cumpleMp(d.mps.find((m) => m.id === b.materiaProgramadaId), w.materiaProgramada));
  const conteos = (mp) => ({
    bloques: d.bloques.filter((b) => b.materiaProgramadaId === mp.id).length,
    ...{ notas: 0, casillas: 0, asistencias: 0, ...d.registros[mp.id] },
  });

  return {
    d,
    curso: { findUnique: async ({ where }) => d.cursos.find((c) => c.id === where.id) ?? null },
    materia: { findUnique: async ({ where }) => d.materias.find((m) => m.id === where.id) ?? null },
    docente: { findUnique: async ({ where }) => docente(where.id) ?? null },
    jornadaCurso: {
      findUnique: async ({ where }) => {
        const k = where.cursoId_gestion_dia;
        return d.jornadas.find((j) => j.cursoId === k.cursoId && j.gestion === k.gestion && j.dia === k.dia) ?? null;
      },
      findMany: async ({ where }) => d.jornadas.filter((j) => j.cursoId === where.cursoId && j.gestion === where.gestion),
      upsert: async ({ where, create, update }) => {
        const k = where.cursoId_gestion_dia;
        const j = d.jornadas.find((x) => x.cursoId === k.cursoId && x.gestion === k.gestion && x.dia === k.dia);
        if (j) Object.assign(j, update); else d.jornadas.push({ id: nuevoId('j'), ...create });
      },
    },
    materiaProgramada: {
      findMany: async ({ where }) => d.mps.filter((m) => cumpleMp(m, where)).map((m) => ({
        ...m,
        materia: d.materias.find((x) => x.id === m.materiaId),
        docente: { id: m.docenteId, usuario: docente(m.docenteId).usuario },
        _count: conteos(m),
      })),
      findUnique: async ({ where }) => {
        const m = d.mps.find((x) => x.id === where.id);
        return m ? { ...m, _count: conteos(m) } : null;
      },
      create: async ({ data }) => { const m = { id: nuevoId('mp'), ...data }; d.mps.push(m); return m; },
      update: async ({ where, data }) => Object.assign(d.mps.find((m) => m.id === where.id), data),
    },
    bloqueHorario: {
      findMany: async ({ where } = {}) => d.bloques.filter((b) => cumpleBloque(b, where)).map(conMp),
      findUnique: async ({ where }) => { const b = d.bloques.find((x) => x.id === where.id); return b ? conMp(b) : null; },
      create: async ({ data }) => { const b = { id: nuevoId('b'), ...data }; d.bloques.push(b); return conMp(b); },
      update: async ({ where, data }) => { const b = d.bloques.find((x) => x.id === where.id); Object.assign(b, data); return conMp(b); },
      delete: async ({ where }) => { d.bloques = d.bloques.filter((b) => b.id !== where.id); },
    },
  };
}

const bio = (extra = {}) => ({ cursoId: 'c3A', materiaId: 'bio3', docenteId: 'dAna', dia: 'Lunes', periodoInicio: 1, cantidad: 2, ...extra });

// ── Períodos ───────────────────────────────────────────────────────
test('períodos: recreo, solapamiento y texto con horas', () => {
  assert.equal(cruzaRecreo(3, 2), false); // 3.º–4.º
  assert.equal(cruzaRecreo(4, 2), true);  // 4.º–5.º cruza el recreo
  assert.equal(cruzaRecreo(5, 4), false); // 5.º–8.º
  assert.equal(seSolapan({ periodoInicio: 1, cantidad: 2 }, { periodoInicio: 2, cantidad: 1 }), true);
  assert.equal(seSolapan({ periodoInicio: 1, cantidad: 2 }, { periodoInicio: 3, cantidad: 2 }), false);
  assert.equal(textoPeriodos(1, 2), 'períodos 1.º–2.º (08:00–09:20)');
  assert.equal(textoPeriodos(8, 1), 'período 8.º (12:40–13:15)');
});

test('registro: Biología lunes 1.º–2.º es UN bloque en UNA asignación', async () => {
  const db = bd();
  const r = await svc.crearBloque(db, bio());
  assert.equal(r.status, 201);
  assert.equal(db.d.mps.length, 1);
  assert.equal(db.d.bloques.length, 1);
  assert.deepEqual([r.body.dia, r.body.periodoInicio, r.body.cantidad], ['Lunes', 1, 2]);
  assert.equal(db.d.mps[0].horario, null);
  assert.equal(db.d.mps[0].gestion, G);
});

test('registro: de 1 a 4 períodos; más períodos de la misma materia reutilizan la asignación (sin duplicar notas)', async () => {
  const db = bd();
  for (const [dia, inicio, cantidad] of [['Lunes', 1, 1], ['Martes', 1, 2], ['Miércoles', 1, 3], ['Jueves', 1, 4]]) {
    assert.equal((await svc.crearBloque(db, bio({ dia, periodoInicio: inicio, cantidad }))).status, 201, `${dia} ${cantidad}`);
  }
  assert.equal(db.d.mps.length, 1, 'una sola asignación académica para Biología de 3° A');
  assert.equal(db.d.bloques.length, 4);
  assert.equal((await svc.crearBloque(db, bio({ dia: 'Viernes', cantidad: 5 }))).status, 400);
  assert.equal((await svc.crearBloque(db, bio({ dia: 'Viernes', cantidad: 0 }))).status, 400);
});

test('validaciones: recreo, 8.º período, día y período', async () => {
  const db = bd();
  const recreo = await svc.crearBloque(db, bio({ periodoInicio: 4, cantidad: 2 }));
  assert.equal(recreo.status, 400);
  assert.match(recreo.body.error, /cruza el recreo/);
  assert.equal((await svc.crearBloque(db, bio({ periodoInicio: 7, cantidad: 3 }))).status, 400);
  assert.equal((await svc.crearBloque(db, bio({ dia: 'Sábado' }))).status, 400);
  assert.equal((await svc.crearBloque(db, bio({ periodoInicio: 9, cantidad: 1 }))).status, 400);
  assert.equal(db.d.bloques.length, 0);
});

test('conflictos: dos materias en el mismo curso y período (mensaje con día, período y materia)', async () => {
  const db = bd();
  await svc.crearBloque(db, bio());
  const r = await svc.crearBloque(db, bio({ materiaId: 'mat3', docenteId: 'dLuis', periodoInicio: 2, cantidad: 1 }));
  assert.equal(r.status, 409);
  assert.match(r.body.error, /3° A.*lunes.*períodos 1\.º–2\.º.*Biología.*Ana Quispe/);
  // Duplicado exacto de la misma clase también se rechaza
  assert.equal((await svc.crearBloque(db, bio())).status, 409);
  assert.equal(db.d.bloques.length, 1);
});

test('conflictos: un docente no puede estar en dos cursos a la vez', async () => {
  const db = bd();
  await svc.crearBloque(db, bio());
  const r = await svc.crearBloque(db, { cursoId: 'c5A', materiaId: 'fis5', docenteId: 'dAna', dia: 'Lunes', periodoInicio: 2, cantidad: 2 });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /Ana Quispe ya tiene Biología en 3° A el lunes/);
  // Otro día u otro período sí
  assert.equal((await svc.crearBloque(db, { cursoId: 'c5A', materiaId: 'fis5', docenteId: 'dAna', dia: 'Lunes', periodoInicio: 3, cantidad: 2 })).status, 201);
});

test('correspondencia: materia de otro nivel, docente inactivo o con otra asignación', async () => {
  const db = bd();
  const nivel = await svc.crearBloque(db, bio({ materiaId: 'bio2' }));
  assert.equal(nivel.status, 400);
  assert.match(nivel.body.error, /Biología no está habilitada para 3° \(está habilitada para 2°\)/);
  // Una materia habilitada para varios niveles se asigna en todos ellos (un solo registro)
  assert.equal((await svc.crearBloque(db, bio({ materiaId: 'len', dia: 'Viernes' }))).status, 201);
  assert.equal((await svc.crearBloque(db, { cursoId: 'c5A', materiaId: 'len', docenteId: 'dLuis', dia: 'Viernes', periodoInicio: 1, cantidad: 1 })).status, 201);
  assert.equal((await svc.crearBloque(db, bio({ docenteId: 'dInac' }))).status, 400);
  await svc.crearBloque(db, bio());
  const otro = await svc.crearBloque(db, bio({ docenteId: 'dLuis', dia: 'Martes' }));
  assert.equal(otro.status, 409);
  assert.match(otro.body.error, /ya está asignada a Prof\. Ana Quispe/);
});

test('jornada: 6, 7 u 8 períodos por curso y día; no se acorta si hay clase después del último', async () => {
  const db = bd();
  assert.equal((await svc.guardarJornada(db, { cursoId: 'c3A', dia: 'Lunes', ultimoPeriodo: 7 })).status, 200);
  const excede = await svc.crearBloque(db, bio({ periodoInicio: 7, cantidad: 2 }));
  assert.equal(excede.status, 409);
  assert.match(excede.body.error, /termina en el 7\.º período \(12:40\)/);
  assert.equal((await svc.crearBloque(db, bio({ dia: 'Martes', periodoInicio: 7, cantidad: 2 }))).status, 201);
  const acortar = await svc.guardarJornada(db, { cursoId: 'c3A', dia: 'Martes', ultimoPeriodo: 7 });
  assert.equal(acortar.status, 409);
  assert.match(acortar.body.error, /ocupa el 8\.º/);
  assert.equal((await svc.guardarJornada(db, { cursoId: 'c3A', dia: 'Lunes', ultimoPeriodo: 5 })).status, 400);
  assert.equal((await svc.guardarJornada(db, { cursoId: 'c3A', dia: 'Lunes', ultimoPeriodo: 9 })).status, 400);
  // Jornada de 6 períodos (termina a las 12:05)
  assert.equal((await svc.guardarJornada(db, { cursoId: 'c3A', dia: 'Miércoles', ultimoPeriodo: 6 })).status, 200);
  const excede6 = await svc.crearBloque(db, bio({ dia: 'Miércoles', periodoInicio: 6, cantidad: 2 }));
  assert.equal(excede6.status, 409);
  assert.match(excede6.body.error, /termina en el 6\.º período \(12:05\)/);
  assert.equal((await svc.crearBloque(db, bio({ dia: 'Miércoles', periodoInicio: 5, cantidad: 2 }))).status, 201);
  // No se acorta a 6 si hay clase en el 7.º
  assert.equal((await svc.crearBloque(db, bio({ dia: 'Jueves', periodoInicio: 7, cantidad: 1 }))).status, 201);
  const acortar6 = await svc.guardarJornada(db, { cursoId: 'c3A', dia: 'Jueves', ultimoPeriodo: 6 });
  assert.equal(acortar6.status, 409);
  assert.match(acortar6.body.error, /ocupa el 7\.º/);
  // De 6 se puede volver a 7 u 8
  assert.equal((await svc.guardarJornada(db, { cursoId: 'c3A', dia: 'Miércoles', ultimoPeriodo: 8 })).status, 200);
  assert.equal((await svc.guardarJornada(db, { cursoId: 'c3A', dia: 'Viernes', ultimoPeriodo: 6 })).status, 200);
  const h = await svc.horarioDeCurso(db, 'c3A');
  assert.equal(h.body.jornada.Lunes, 7);
  assert.equal(h.body.jornada.Martes, 8);
  assert.equal(h.body.jornada.Miércoles, 8);
  assert.equal(h.body.jornada.Jueves, 8);
  assert.equal(h.body.jornada.Viernes, 6);
});

test('edición: mover un bloque valida conflictos sin chocar consigo mismo', async () => {
  const db = bd();
  const a = await svc.crearBloque(db, bio());
  await svc.crearBloque(db, bio({ materiaId: 'mat3', docenteId: 'dLuis', periodoInicio: 3, cantidad: 2 }));
  assert.equal((await svc.actualizarBloque(db, a.body.id, { dia: 'Lunes', periodoInicio: 1, cantidad: 1 })).status, 200);
  assert.equal((await svc.actualizarBloque(db, a.body.id, { dia: 'Lunes', periodoInicio: 2, cantidad: 2 })).status, 409);
  assert.equal((await svc.actualizarBloque(db, a.body.id, { dia: 'Lunes', periodoInicio: 4, cantidad: 2 })).status, 400);
  const movido = await svc.actualizarBloque(db, a.body.id, { dia: 'Viernes', periodoInicio: 5, cantidad: 3 });
  assert.equal(movido.status, 200);
  assert.deepEqual([movido.body.dia, movido.body.periodoInicio, movido.body.cantidad], ['Viernes', 5, 3]);
  assert.equal(db.d.mps.length, 2, 'la edición no crea asignaciones');
});

test('edición: cambiar docente solo si la asignación no tiene notas ni asistencia', async () => {
  const db = bd();
  const a = await svc.crearBloque(db, bio());
  const cambio = await svc.actualizarBloque(db, a.body.id, { dia: 'Lunes', periodoInicio: 1, cantidad: 2, docenteId: 'dLuis' });
  assert.equal(cambio.status, 200);
  assert.equal(cambio.body.docente.id, 'dLuis');
  db.d.registros[a.body.asignacionId] = { notas: 3 };
  const conNotas = await svc.actualizarBloque(db, a.body.id, { dia: 'Lunes', periodoInicio: 1, cantidad: 2, docenteId: 'dAna' });
  assert.equal(conNotas.status, 409);
  assert.match(conNotas.body.error, /ya tiene notas o asistencia/);
});

test('asignación antigua sin períodos: se le agregan períodos conservando su id (y sus notas)', async () => {
  const db = bd();
  db.d.mps.push({ id: 'viejo', materiaId: 'mat3', docenteId: 'dLuis', cursoId: 'c3A', gestion: G, horario: 'Lunes-07:30' });
  db.d.registros.viejo = { notas: 5, casillas: 4 };
  const h = await svc.horarioDeCurso(db, 'c3A');
  assert.equal(h.body.sinPeriodos.length, 1);
  assert.equal(h.body.sinPeriodos[0].horarioAntiguo, 'Lunes-07:30');
  const r = await svc.crearBloque(db, { cursoId: 'c3A', materiaId: 'mat3', docenteId: 'dLuis', dia: 'Lunes', periodoInicio: 3, cantidad: 2, asignacionId: 'viejo' });
  assert.equal(r.status, 201);
  assert.equal(r.body.asignacionId, 'viejo');
  assert.equal(db.d.mps.length, 1);
  assert.equal(db.d.mps[0].horario, 'Lunes-07:30', 'el texto antiguo se conserva como historial');
  assert.equal((await svc.horarioDeCurso(db, 'c3A')).body.sinPeriodos.length, 0);
});

test('clases de un docente desactivado no ocupan el espacio del curso', async () => {
  const db = bd();
  db.d.mps.push({ id: 'mpInac', materiaId: 'bio3', docenteId: 'dInac', cursoId: 'c3A', gestion: G, horario: null });
  db.d.bloques.push({ id: 'bInac', materiaProgramadaId: 'mpInac', dia: 'Lunes', periodoInicio: 1, cantidad: 2 });
  assert.equal((await svc.crearBloque(db, bio({ docenteId: 'dLuis' }))).status, 201);
});

test('eliminar un bloque conserva la asignación', async () => {
  const db = bd();
  const a = await svc.crearBloque(db, bio());
  assert.equal((await svc.eliminarBloque(db, a.body.id)).status, 200);
  assert.equal(db.d.bloques.length, 0);
  assert.equal(db.d.mps.length, 1);
  assert.equal((await svc.eliminarBloque(db, 'no-existe')).status, 404);
});
