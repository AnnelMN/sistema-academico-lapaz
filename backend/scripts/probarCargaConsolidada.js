// Prueba controlada del bloqueo de la carga curricular (020) sobre la BD real,
// dentro de una transacción que SIEMPRE se deshace: no cambia nada.
// Uso (desde backend/): node scripts/probarCargaConsolidada.js
require('dotenv').config({ quiet: true });
const assert = require('node:assert/strict');
const prisma = require('../src/lib/prisma');
const carga = require('../src/services/cargaHorariaService');
const { listarMaterias, actualizarMateria } = require('../src/services/materiaService');

class Deshacer extends Error {}
const G = 2026;
let n = 0;
const ok = (texto) => console.log(`  ✔ ${++n}. ${texto}`);
const falla = async (fn, patron) => {
  try { await fn(); } catch (e) { assert.match(e.message, patron); return e; }
  throw new Error(`Se esperaba un error ${patron}`);
};

(async () => {
  const antes = await prisma.cargaCurricular.findMany({ where: { gestion: G }, orderBy: { id: 'asc' } });
  const paramAntes = await prisma.parametroCarga.findUnique({ where: { gestion: G } });
  const director = await prisma.usuario.findFirst({ where: { rol: 'DIRECTOR', activo: true }, select: { id: true } });
  const fila = antes[0];
  try {
    await prisma.$transaction(async (tx) => {
      // Estado de partida sin consolidar (dentro de la transacción)
      await tx.parametroCarga.update({ where: { gestion: G }, data: { curricularConsolidada: false, curricularEdicionHasta: null } });

      const r = await carga.guardarCurricular(tx, G, [], null, director.id);
      assert.equal(r.curricular.bloqueada, true);
      ok('Guardar consolida la carga curricular (queda bloqueada)');

      await falla(() => carga.guardarCurricular(tx, G, [{ materiaId: fila.materiaId, nivel: fila.nivel, periodosSemana: fila.periodosSemana + 1 }], null, director.id), /consolidada/);
      ok('El servicio rechaza modificar una carga consolidada (409)');

      await falla(() => tx.$executeRawUnsafe('SAVEPOINT s1').then(() => tx.cargaCurricular.update({ where: { id: fila.id }, data: { periodosSemana: fila.periodosSemana + 1 } })), /consolidada/);
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT s1');
      ok('La BD (disparador) rechaza un UPDATE directo, p. ej. desde un script');

      await tx.$executeRawUnsafe('SAVEPOINT s2');
      await falla(() => tx.cargaCurricular.delete({ where: { id: fila.id } }), /consolidada/);
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT s2');
      ok('La BD rechaza un DELETE directo');

      await falla(() => carga.copiarCurricular(tx, G - 1, G, director.id), /consolidada|no tiene carga/);
      ok('Copiar de otra gestión no sobrescribe una carga consolidada');

      const e = await carga.habilitarEdicionCurricular(tx, G, director.id);
      assert.equal(e.curricular.bloqueada, false);
      assert.ok(e.curricular.edicionHasta > new Date());
      ok(`EDITAR abre la edición hasta ${e.curricular.edicionHasta.toISOString().slice(11, 16)} UTC`);

      const g = await carga.guardarCurricular(tx, G, [{ materiaId: fila.materiaId, nivel: fila.nivel, periodosSemana: fila.periodosSemana + 1 }], null, director.id);
      assert.equal(g.cambiados, 1);
      assert.equal(g.curricular.bloqueada, true);
      ok('Con EDITAR se guarda un cambio y vuelve a quedar bloqueada');

      await carga.habilitarEdicionCurricular(tx, G, director.id);
      const todos = antes.filter((f) => f.nivel === 3).map((f) => ({ materiaId: f.materiaId, nivel: 3, periodosSemana: f.periodosSemana * 4 }));
      await tx.$executeRawUnsafe('SAVEPOINT s3');
      await falla(() => carga.guardarCurricular(tx, G, todos, null, director.id), /una semana tiene 40/);
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT s3');
      ok('Escribir horas/mes como períodos (3.º > 40 por semana) se rechaza sin guardar');

      // Edición vencida: vuelve a bloquear sola
      await tx.parametroCarga.update({ where: { gestion: G }, data: { curricularEdicionHasta: new Date(Date.now() - 60000) } });
      await falla(() => carga.guardarCurricular(tx, G, [{ materiaId: fila.materiaId, nivel: fila.nivel, periodosSemana: fila.periodosSemana }], null, director.id), /consolidada/);
      ok('Si EDITAR vence (30 min) sin guardar, vuelve a quedar bloqueada');

      const m = (await listarMaterias(tx, { gestion: G })).find((x) => x.id === fila.materiaId);
      await falla(async () => {
        const res = await actualizarMateria(tx, m.id, { nombre: m.nombre, niveles: m.niveles, cargaHoraria: m.cargaHoraria === 40 ? 39 : m.cargaHoraria + 1 }, { gestion: G });
        if (res.status !== 200) throw new Error(res.body.error);
      }, /consolidada/);
      ok('Con la carga consolidada no se cambian niveles ni horas de una materia');

      for (const nivel of [1, 2, 3, 4, 5, 6]) {
        const lista = await listarMaterias(tx, { nivel, gestion: G });
        assert.ok(lista.length > 0 && lista.every((x) => x.niveles.includes(nivel)));
        assert.ok(lista.every((x) => x.cargaOficial.porNivel[nivel].oficial));
      }
      const todas = await listarMaterias(tx, { gestion: G });
      ok(`Filtro por nivel en la BD: ${[1, 2, 3, 4, 5, 6].map((x) => `${x}.º`).join(' ')} solo devuelven sus materias; «Todas» devuelve ${todas.length}`);

      throw new Deshacer();
    }, { timeout: 120000, maxWait: 30000 });
  } catch (e) {
    if (!(e instanceof Deshacer)) throw e;
  }
  const despues = await prisma.cargaCurricular.findMany({ where: { gestion: G }, orderBy: { id: 'asc' } });
  const paramDespues = await prisma.parametroCarga.findUnique({ where: { gestion: G } });
  assert.deepEqual(despues.map((f) => [f.id, f.periodosSemana]), antes.map((f) => [f.id, f.periodosSemana]));
  assert.equal(paramDespues.curricularConsolidada, paramAntes.curricularConsolidada);
  ok('Todo se deshizo: la BD quedó igual que antes');
  console.log(`\n${n} comprobaciones superadas.`);
})()
  .catch((e) => { console.error('FALLÓ:', e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
