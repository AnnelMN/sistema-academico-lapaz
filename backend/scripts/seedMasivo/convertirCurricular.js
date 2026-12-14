// ════════════════════════════════════════════════════════════════════
// Convierte la carga curricular de la gestión de HORAS/MES a PERÍODOS POR SEMANA
// (÷4, mes de 4 semanas). La usuaria cargó la tabla RM 001 en horas/mes en un campo
// que es de períodos por semana y pidió convertirla (2026-12-11).
// Usa el servicio del sistema (cargaHorariaService.guardarCurricular): queda en la
// auditoría a nombre del Director. Solo actúa si los valores siguen en horas/mes
// (todos múltiplos de 4 y algún grado con más de 40 períodos semanales): repetirlo no hace nada.
//
// Uso (desde backend/):  node scripts/seedMasivo/convertirCurricular.js --base-actual [--ensayo]
// ════════════════════════════════════════════════════════════════════
require('./entornoPrueba');
const prisma = require('../../src/lib/prisma');
const { guardarCurricular } = require('../../src/services/cargaHorariaService');

const GESTION = 2026;
const ENSAYO = process.argv.includes('--ensayo');

async function main() {
  const filas = await prisma.cargaCurricular.findMany({ where: { gestion: GESTION }, include: { materia: { select: { nombre: true } } } });
  const porNivel = {};
  for (const f of filas) porNivel[f.nivel] = (porNivel[f.nivel] || 0) + f.periodosSemana;
  const enHorasMes = filas.length && filas.every((f) => f.periodosSemana % 4 === 0) && Object.values(porNivel).some((t) => t > 40);
  console.log('Períodos semanales por curso, por grado (antes):', porNivel);
  if (!enHorasMes) { console.log('La carga curricular ya está en períodos por semana: no se cambia nada.'); return; }
  const director = await prisma.usuario.findFirst({ where: { rol: 'DIRECTOR', activo: true, email: { not: { endsWith: '.invalid' } } }, select: { id: true } });
  if (!director) throw new Error('No se encontró al Director del sistema.');
  const valores = filas.map((f) => ({ materiaId: f.materiaId, nivel: f.nivel, periodosSemana: f.periodosSemana / 4 }));
  const despues = {};
  for (const v of valores) despues[v.nivel] = (despues[v.nivel] || 0) + v.periodosSemana;
  console.log('Después (períodos semanales por curso):', despues);
  if (ENSAYO) { console.log('ENSAYO: no se guardó nada.'); return; }
  const r = await prisma.$transaction((tx) => guardarCurricular(tx, GESTION, valores, null, director.id), { timeout: 60000 });
  console.log(`Listo: ${r.cambiados} valores convertidos (quedan en la auditoría).`);
}

main().catch((e) => { console.error('Error:', e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
