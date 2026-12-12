// Corrige la carga curricular de una gestión guardada en HORAS/MES en vez de
// PERÍODOS/SEMANA (divide entre semanasPorMes). Pedido de la usuaria (2026-12-12).
// Usa el mismo servicio que Ajustes → Carga horaria (queda en la auditoría).
// Uso (desde backend/): node scripts/corregirCurricularUnidades.js [gestion] [--aplicar]
//   sin --aplicar: ensayo (hace el cambio en una transacción y lo deshace).
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const prisma = require('../src/lib/prisma');
const { guardarCurricular, obtenerParametros } = require('../src/services/cargaHorariaService');

const gestion = Number(process.argv.find((a) => /^\d{4}$/.test(a)) || 2026);
const aplicar = process.argv.includes('--aplicar');
class Ensayo extends Error {}

(async () => {
  const filas = await prisma.cargaCurricular.findMany({ where: { gestion }, include: { materia: { select: { nombre: true } } } });
  const { semanasPorMes } = await obtenerParametros(prisma, gestion);
  const totales = {};
  for (const f of filas) totales[f.nivel] = (totales[f.nivel] || 0) + f.periodosSemana;
  console.log(`Gestión ${gestion} · ${filas.length} valores · semanas por mes ${semanasPorMes} · totales por grado:`, totales);
  if (!Object.values(totales).some((t) => t > 40)) { console.log('Ningún grado supera 40 períodos/semana: no hay nada que corregir.'); return; }
  const noDivisibles = filas.filter((f) => f.periodosSemana % semanasPorMes !== 0);
  if (noDivisibles.length) throw new Error(`Valores no divisibles entre ${semanasPorMes}: ${noDivisibles.map((f) => `${f.materia.nombre} ${f.nivel}° = ${f.periodosSemana}`).join(', ')}`);

  const respaldo = path.join(__dirname, '..', 'respaldos', `carga_curricular_${gestion}_antes_${new Date().toISOString().slice(0, 10)}.json`);
  if (aplicar) {
    fs.mkdirSync(path.dirname(respaldo), { recursive: true });
    fs.writeFileSync(respaldo, JSON.stringify(filas.map((f) => ({ materia: f.materia.nombre, materiaId: f.materiaId, nivel: f.nivel, periodosSemana: f.periodosSemana, normaReferencia: f.normaReferencia })), null, 2));
    console.log('Respaldo:', path.relative(process.cwd(), respaldo));
  }
  const director = await prisma.usuario.findFirst({ where: { rol: 'DIRECTOR', activo: true, email: { not: { endsWith: '.invalid' } } }, select: { id: true } });
  const valores = filas.map((f) => ({ materiaId: f.materiaId, nivel: f.nivel, periodosSemana: f.periodosSemana / semanasPorMes }));
  try {
    await prisma.$transaction(async (tx) => {
      const r = await guardarCurricular(tx, gestion, valores, null, director.id);
      const despues = await tx.cargaCurricular.findMany({ where: { gestion } });
      const t2 = {};
      for (const f of despues) t2[f.nivel] = (t2[f.nivel] || 0) + f.periodosSemana;
      console.log(`${r.cambiados} valores corregidos · totales por grado ahora:`, t2);
      if (Object.values(t2).some((t) => t > 40)) throw new Error('Algún grado sigue superando 40: se deshace.');
      if (!aplicar) throw new Ensayo();
    }, { timeout: 60000, maxWait: 30000 });
    console.log('Aplicado.');
  } catch (e) {
    if (e instanceof Ensayo) { console.log('ENSAYO: se deshizo, no se cambió nada. Para aplicar: --aplicar'); return; }
    throw e;
  }
})()
  .catch((e) => { console.error('Error:', e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
