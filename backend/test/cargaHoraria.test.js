// Carga horaria docente (services/cargaHorariaService.js). BD simulada: no toca Supabase.
// Ejecutar: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const c = require('../src/services/cargaHorariaService');

const G = 2026;
const P = { horasReglamentarias: 72, horasMaximas: 160, semanasPorMes: 4 };

// ── Cálculo puro ──────────────────────────────────────────────────────────

test('conversión: horas/mes = períodos/semana × 4 (mes de lunes a viernes)', () => {
  assert.equal(c.horasMes(18, 4), 72);
  assert.equal(c.horasMes(40, 4), 160);
  assert.equal(c.sumaPeriodos([{ cantidad: 2 }, { cantidad: 3 }, { cantidad: 1 }]), 6);
});

test('dentro de la carga autorizada: disponible positivo y sin alertas', () => {
  const r = c.evaluarCarga({ periodosSemana: 15, autorizadaMes: 72, parametros: P });
  assert.equal(r.programadaMes, 60);
  assert.equal(r.disponibleMes, 12);
  assert.equal(r.estado, 'DENTRO');
  assert.equal(r.alertas.length, 0);
});

test('carga completa: 18 períodos = 72 h/mes', () => {
  const r = c.evaluarCarga({ periodosSemana: 18, autorizadaMes: 72, parametros: P });
  assert.equal(r.estado, 'COMPLETA');
  assert.equal(r.disponibleMes, 0);
});

test('exceso de la carga autorizada: alerta (no bloqueo) con las horas de más', () => {
  const r = c.evaluarCarga({ periodosSemana: 20, autorizadaMes: 72, parametros: P });
  assert.equal(r.estado, 'EXCEDE_AUTORIZADA');
  assert.equal(r.disponibleMes, -8);
  assert.equal(r.alertas[0].nivel, 'peligro');
  assert.match(r.alertas[0].mensaje, /8 h\/mes/);
});

test('con excepción vigente el exceso queda como autorizado (info) hasta su máximo', () => {
  const exc = { horasMaximas: 100 };
  const r = c.evaluarCarga({ periodosSemana: 20, autorizadaMes: 72, parametros: P, excepcion: exc });
  assert.equal(r.estado, 'EXCEDE_CON_EXCEPCION');
  assert.equal(r.alertas[0].nivel, 'info');
  const pasado = c.evaluarCarga({ periodosSemana: 26, autorizadaMes: 72, parametros: P, excepcion: exc });
  assert.equal(pasado.estado, 'EXCEDE_MAXIMO');
  assert.match(pasado.alertas[0].mensaje, /excepción/);
});

test('más de 160 h/mes: alerta de máximo; los límites son configurables', () => {
  assert.equal(c.evaluarCarga({ periodosSemana: 41, autorizadaMes: 160, parametros: P }).estado, 'EXCEDE_MAXIMO');
  const otro = c.evaluarCarga({ periodosSemana: 41, autorizadaMes: 180, parametros: { ...P, horasMaximas: 200 } });
  assert.equal(otro.estado, 'DENTRO');
});

test('sin carga autorizada registrada: aviso solo si ya tiene clases', () => {
  assert.equal(c.evaluarCarga({ periodosSemana: 0, autorizadaMes: null, parametros: P }).alertas.length, 0);
  const r = c.evaluarCarga({ periodosSemana: 3, autorizadaMes: null, parametros: P });
  assert.equal(r.estado, 'SIN_AUTORIZADA');
  assert.equal(r.disponibleMes, null);
  assert.equal(r.alertas[0].nivel, 'aviso');
});

test('excepción vigente: no anulada y dentro de sus fechas', () => {
  const lista = [
    { id: 'a', horasMaximas: 90, desde: new Date('2026-02-01'), hasta: new Date('2026-06-30') },
    { id: 'b', horasMaximas: 120, desde: new Date('2026-02-01'), hasta: new Date('2026-12-31'), anuladaEn: new Date() },
    { id: 'c', horasMaximas: 80, desde: new Date('2026-07-01'), hasta: new Date('2026-12-31') },
  ];
  assert.equal(c.excepcionVigente(lista, '2026-03-10').id, 'a');
  assert.equal(c.excepcionVigente(lista, '2026-08-10').id, 'c');
  assert.equal(c.excepcionVigente(lista, '2027-01-10'), null);
});

test('asignación: pendientes, completa o excede la carga curricular', () => {
  assert.deepEqual(c.evaluarAsignacion({ requeridos: 6, programados: 4 }), { requeridos: 6, programados: 4, pendientes: 2, estado: 'PENDIENTE' });
  assert.equal(c.evaluarAsignacion({ requeridos: 6, programados: 6 }).estado, 'COMPLETA');
  assert.equal(c.evaluarAsignacion({ requeridos: 6, programados: 7 }).estado, 'EXCEDE');
});

// ── BD simulada ───────────────────────────────────────────────────────────
function bd() {
  const d = {
    parametros: [{ gestion: G, ...P, normaReferencia: 'DS 23968', vigenciaVerificada: false }],
    materias: [
      { id: 'mat', nombre: 'Matemáticas', nivel: 1, niveles: [1, 2, 3, 4, 5, 6], cargaHoraria: 5 },
      { id: 'fis', nombre: 'Física', nivel: 5, niveles: [5, 6], cargaHoraria: 4 },
    ],
    curricular: [{ id: 'cc1', materiaId: 'mat', nivel: 3, gestion: G, periodosSemana: 6, normaReferencia: null }],
    docentes: [
      { id: 'dAna', especialidad: 'Matemáticas', usuario: { nombre: 'Ana', activo: true, rol: 'PROFESOR' } },
      { id: 'dRosa', especialidad: 'Física', usuario: { nombre: 'Rosa', activo: false, rol: 'PROFESOR' } },
    ],
    // Ana dicta Matemáticas en 3°A, 3°B y 3°C (varios paralelos) y Física en 5°A
    asignaciones: [
      { id: 'a3A', docenteId: 'dAna', gestion: G, materia: { id: 'mat', nombre: 'Matemáticas' }, curso: { id: 'c3A', nivel: 3, paralelo: 'A' }, bloques: [{ cantidad: 2 }, { cantidad: 2 }, { cantidad: 2 }] },
      { id: 'a3B', docenteId: 'dAna', gestion: G, materia: { id: 'mat', nombre: 'Matemáticas' }, curso: { id: 'c3B', nivel: 3, paralelo: 'B' }, bloques: [{ cantidad: 2 }, { cantidad: 2 }] },
      { id: 'a3C', docenteId: 'dAna', gestion: G, materia: { id: 'mat', nombre: 'Matemáticas' }, curso: { id: 'c3C', nivel: 3, paralelo: 'C' }, bloques: [{ cantidad: 4 }, { cantidad: 3 }] },
      { id: 'a5A', docenteId: 'dAna', gestion: G, materia: { id: 'fis', nombre: 'Física' }, curso: { id: 'c5A', nivel: 5, paralelo: 'A' }, bloques: [{ cantidad: 2 }] },
    ],
    cargas: [],
    excepciones: [],
    auditoria: [],
  };
  let n = 1;
  return {
    d,
    parametroCarga: {
      findUnique: async ({ where }) => d.parametros.find((p) => p.gestion === where.gestion) ?? null,
      findMany: async () => d.parametros.map((p) => ({ gestion: p.gestion })),
      update: async ({ where, data }) => Object.assign(d.parametros.find((x) => x.gestion === where.gestion), data),
      upsert: async ({ where, create, update }) => {
        const p = d.parametros.find((x) => x.gestion === where.gestion);
        if (p) return Object.assign(p, update);
        d.parametros.push({ ...create });
        return create;
      },
    },
    cargaCurricular: {
      findMany: async ({ where = {} } = {}) => d.curricular.filter((f) => where.gestion === undefined || f.gestion === where.gestion),
      upsert: async ({ where, create, update }) => {
        const k = where.materiaId_nivel_gestion;
        const f = d.curricular.find((x) => x.materiaId === k.materiaId && x.nivel === k.nivel && x.gestion === k.gestion);
        if (f) return Object.assign(f, update);
        const nueva = { id: `cc${++n}`, ...create };
        d.curricular.push(nueva);
        return nueva;
      },
      createMany: async ({ data }) => { d.curricular.push(...data.map((x) => ({ id: `cc${++n}`, ...x }))); return { count: data.length }; },
      updateMany: async ({ where, data }) => {
        const filas = d.curricular.filter((x) => where.id.in.includes(x.id));
        filas.forEach((x) => Object.assign(x, data));
        return { count: filas.length };
      },
    },
    materia: { findMany: async () => d.materias },
    docente: {
      findUnique: async ({ where }) => d.docentes.find((x) => x.id === where.id) ?? null,
      findMany: async ({ where }) => d.docentes
        .filter((x) => (!where.id || where.id.in.includes(x.id)) && (where.usuario.activo === undefined || x.usuario.activo === where.usuario.activo))
        .map((x) => ({
          ...x,
          cargas: d.cargas.filter((k) => k.docenteId === x.id && k.gestion === G && !k.vigenteHasta),
          excepciones: d.excepciones.filter((e) => e.docenteId === x.id && e.gestion === G && !e.anuladaEn),
          materias: d.asignaciones.filter((a) => a.docenteId === x.id && a.gestion === G),
        })),
    },
    cargaDocente: {
      findMany: async ({ where }) => d.cargas.filter((k) => k.docenteId === where.docenteId
        && (where.gestion === undefined || k.gestion === where.gestion)
        && (where.vigenteHasta === undefined || (where.vigenteHasta === null ? !k.vigenteHasta : true))),
      updateMany: async ({ where, data }) => { d.cargas.filter((k) => where.id.in.includes(k.id)).forEach((k) => Object.assign(k, data)); },
      create: async ({ data }) => { const k = { id: `k${++n}`, vigenteHasta: null, ...data }; d.cargas.push(k); return k; },
    },
    excepcionCarga: {
      create: async ({ data }) => { const e = { id: `e${++n}`, anuladaEn: null, ...data }; d.excepciones.push(e); return e; },
      findUnique: async ({ where }) => d.excepciones.find((e) => e.id === where.id) ?? null,
      update: async ({ where, data }) => Object.assign(d.excepciones.find((e) => e.id === where.id), data),
    },
    auditoriaCambio: { createMany: async ({ data }) => { d.auditoria.push(...data); } },
  };
}

test('NO suma la carga curricular de 1.º a 6.º: la carga del docente son SUS bloques en todos sus paralelos', async () => {
  const db = bd();
  const r = await c.resumenDocente(db, 'dAna', G);
  // 6 + 4 + 7 (3°A, 3°B, 3°C) + 2 (5°A) = 19 períodos/semana → 76 h/mes
  assert.equal(r.programadaSemana, 19);
  assert.equal(r.programadaMes, 76);
  const porCurso = Object.fromEntries(r.asignaciones.map((a) => [`${a.curso.nivel}${a.curso.paralelo}`, a]));
  // Matemáticas 3° requiere 6 por paralelo (fila de la gestión), no 6 × paralelos
  assert.equal(porCurso['3A'].estado, 'COMPLETA');
  assert.equal(porCurso['3B'].pendientes, 2);
  assert.equal(porCurso['3C'].estado, 'EXCEDE');
  // Física 5° no tiene fila de la gestión: usa la carga base de la materia (4)
  assert.equal(porCurso['5A'].requeridos, 4);
  assert.equal(porCurso['5A'].pendientes, 2);
  assert.ok(r.alertas.some((a) => a.tipo === 'PERIODOS_PENDIENTES'));
});

test('carga autorizada: suma de designaciones (ítem + interino) y disponible', async () => {
  const db = bd();
  await c.guardarCargasDocente(db, 'dAna', G, [{ tipo: 'ITEM', horasMes: 72, numeroItem: '12345' }, { tipo: 'INTERINO', horasMes: 16 }], 'dir');
  const r = await c.resumenDocente(db, 'dAna', G, { incluirItem: true });
  assert.equal(r.autorizadaMes, 88);
  assert.equal(r.disponibleMes, 12);
  assert.equal(r.designaciones[0].numeroItem, '12345');
  // Sin incluirItem (Administrativo, docente) no se expone el número de ítem
  const sinItem = await c.resumenDocente(db, 'dAna', G);
  assert.equal(sinItem.designaciones[0].numeroItem, undefined);
});

test('historial: cambiar la designación cierra la anterior (no la borra) y queda en la auditoría', async () => {
  const db = bd();
  await c.guardarCargasDocente(db, 'dAna', G, [{ tipo: 'ITEM', horasMes: 72 }], 'dir');
  const sinCambio = await c.guardarCargasDocente(db, 'dAna', G, [{ tipo: 'ITEM', horasMes: 72 }], 'dir');
  assert.equal(sinCambio.cambios, 0);
  await c.guardarCargasDocente(db, 'dAna', G, [{ tipo: 'ITEM', horasMes: 80 }], 'dir');
  assert.equal(db.d.cargas.length, 2);
  assert.ok(db.d.cargas[0].vigenteHasta instanceof Date);
  assert.equal(db.d.cargas[1].vigenteHasta, null);
  const h = await c.cargasDeDocente(db, 'dAna', G);
  assert.equal(h.vigentes.length, 1);
  assert.equal(h.historial.length, 1);
  assert.equal(db.d.auditoria.length, 2);
  assert.ok(db.d.auditoria.every((a) => a.entidad === 'CARGA_HORARIA'));
});

test('validación de designaciones: tipo, horas y número de ítem', () => {
  assert.throws(() => c.validarDesignaciones([{ tipo: 'JEFE', horasMes: 72 }]), /tipo/);
  assert.throws(() => c.validarDesignaciones([{ tipo: 'ITEM', horasMes: 0 }]), /horas/);
  assert.throws(() => c.validarDesignaciones([{ tipo: 'ITEM', horasMes: 72, numeroItem: '<script>' }]), /ítem/);
  assert.deepEqual(c.validarDesignaciones([]), []);
});

test('excepción del Director: con motivo y fechas de la gestión; se anula sin borrarse', async () => {
  const db = bd();
  await assert.rejects(c.crearExcepcion(db, { docenteId: 'dAna', gestion: G, horasMaximas: 100, motivo: 'x', desde: '2026-02-01', hasta: '2026-12-01' }, 'dir'), /motivo/);
  await assert.rejects(c.crearExcepcion(db, { docenteId: 'dAna', gestion: G, horasMaximas: 100, motivo: 'Reemplazo de licencia', desde: '2026-05-01', hasta: '2027-01-01' }, 'dir'), /gestión/);
  const e = await c.crearExcepcion(db, { docenteId: 'dAna', gestion: G, horasMaximas: 100, motivo: 'Reemplazo de licencia', documento: 'Memo 12/2026', desde: '2026-01-01', hasta: '2026-12-31' }, 'dir');
  await c.guardarCargasDocente(db, 'dAna', G, [{ tipo: 'ITEM', horasMes: 72 }], 'dir');
  const r = await c.resumenDocente(db, 'dAna', G);
  assert.equal(r.estado, 'EXCEDE_CON_EXCEPCION');
  await c.anularExcepcion(db, e.id, 'dir');
  assert.ok(db.d.excepciones[0].anuladaEn);
  assert.equal((await c.resumenDocente(db, 'dAna', G)).estado, 'EXCEDE_AUTORIZADA');
});

test('alertas tras guardar un bloque: exceso de carga y de la carga curricular de esa asignación', async () => {
  const db = bd();
  await c.guardarCargasDocente(db, 'dAna', G, [{ tipo: 'ITEM', horasMes: 72 }], 'dir');
  const alertas = await c.alertasTrasBloque(db, { docenteId: 'dAna', asignacionId: 'a3C', gestion: G });
  assert.ok(alertas.some((a) => a.tipo === 'EXCEDE_AUTORIZADA'));
  assert.ok(alertas.some((a) => a.tipo === 'EXCEDE_CURRICULAR' && /3° C/.test(a.mensaje)));
  assert.ok(alertas.every((a) => a.docente === 'Ana'));
});

test('carga curricular: por grado habilitado y 0–40; el resumen solo lista docentes activos', async () => {
  const db = bd();
  await assert.rejects(c.guardarCurricular(db, G, [{ materiaId: 'fis', nivel: 2, periodosSemana: 4 }], null, 'dir'), /habilitada/);
  await assert.rejects(c.guardarCurricular(db, G, [{ materiaId: 'mat', nivel: 2, periodosSemana: 41 }], null, 'dir'), /0 a 40/);
  const r = await c.guardarCurricular(db, G, [{ materiaId: 'mat', nivel: 3, periodosSemana: 6 }, { materiaId: 'fis', nivel: 5, periodosSemana: 3 }], 'RM 0001/2026', 'dir');
  assert.equal(r.cambiados, 1); // Matemáticas 3° no cambió
  // Guardar consolida (020): sin EDITAR se rechaza cualquier cambio
  assert.equal(r.curricular.bloqueada, true);
  await assert.rejects(c.guardarCurricular(db, G, [{ materiaId: 'mat', nivel: 3, periodosSemana: 5 }], null, 'dir'), /consolidada/);
  await assert.rejects(c.copiarCurricular(db, G - 1, G, 'dir'), /consolidada/);
  const ed = await c.habilitarEdicionCurricular(db, G, 'dir');
  assert.equal(ed.curricular.bloqueada, false);
  // Más de 40 períodos por semana en un grado (horas/mes escritas como períodos): se rechaza
  // (en una BD aparte: la simulada no deshace la transacción)
  await assert.rejects(c.guardarCurricular(bd(), G, [{ materiaId: 'mat', nivel: 5, periodosSemana: 40 }, { materiaId: 'fis', nivel: 5, periodosSemana: 40 }], null, 'dir'), /una semana tiene 40/);
  // cambiar valores existentes agrupa por valor y conserva lo demás
  const r2 = await c.guardarCurricular(db, G, [{ materiaId: 'mat', nivel: 3, periodosSemana: 5 }, { materiaId: 'fis', nivel: 5, periodosSemana: 5 }], null, 'dir');
  assert.equal(r2.cambiados, 2);
  assert.equal(r2.curricular.bloqueada, true); // vuelve a quedar bloqueada
  // EDITAR vencido: bloqueada otra vez
  assert.equal(c.estadoCurricular({ curricularConsolidada: true, curricularEdicionHasta: new Date(Date.now() - 1000) }).bloqueada, true);
  assert.equal(c.estadoCurricular({ curricularConsolidada: false }).bloqueada, false);
  const filas = (await db.cargaCurricular.findMany({ where: { gestion: G } }));
  assert.equal(filas.find((x) => x.materiaId === 'mat' && x.nivel === 3).periodosSemana, 5);
  assert.equal(filas.find((x) => x.materiaId === 'fis' && x.nivel === 5).periodosSemana, 5);
  assert.equal(filas.find((x) => x.materiaId === 'fis' && x.nivel === 5).normaReferencia, 'RM 0001/2026');
  const lista = await c.resumenDocentes(db, G);
  assert.deepEqual(lista.docentes.map((x) => x.nombre), ['Ana']);
});

test('parámetros: máximas ≥ reglamentarias y semanas de 1 a 5', () => {
  assert.throws(() => c.validarParametros({ horasReglamentarias: 72, horasMaximas: 60, semanasPorMes: 4 }), /menores/);
  assert.throws(() => c.validarParametros({ horasReglamentarias: 72, horasMaximas: 160, semanasPorMes: 6 }), /semanas/);
  assert.equal(c.validarParametros({ horasReglamentarias: '72', horasMaximas: '160', semanasPorMes: '4' }).horasMaximas, 160);
});
