// ════════════════════════════════════════════════════════════════════
// Genera el horario por períodos de 3.º A (gestión vigente) para las asignaciones
// que aún no tienen bloques (las creó scripts/seedMasivo/notasOriginales.js).
// Solo AGREGA bloques: no toca notas, asistencia ni otros cursos. Cada bloque se
// crea con horarioService.crearBloque (mismas validaciones que la pantalla:
// jornada, recreo, choque del curso y del docente en cualquier curso).
// Respeta la carga curricular (períodos/semana) de cada materia en 3.º.
// Manifiesto con los bloques creados: respaldos/horario_3A_generado.json
//
//   node scripts/horario3A.js --ensayo   → solo muestra el plan
//   node scripts/horario3A.js            → crea los bloques
//   node scripts/horario3A.js --revertir → borra SOLO los bloques del manifiesto
// ════════════════════════════════════════════════════════════════════
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const prisma = require('../src/lib/prisma');
const horario = require('../src/services/horarioService');
const { DIAS } = require('../src/lib/horario');
const { anioVigente } = require('../src/lib/gestionVigente');

const ENSAYO = process.argv.includes('--ensayo');
const REVERTIR = process.argv.includes('--revertir');
const MANIFIESTO = path.join(__dirname, '..', 'respaldos', 'horario_3A_generado.json');
const TRAMOS = [[1, 4], [5, 8]]; // antes y después del recreo

const fin = (b) => b.periodoInicio + b.cantidad - 1;
const choca = (a, b) => a.dia === b.dia && a.periodoInicio <= fin(b) && b.periodoInicio <= fin(a);

async function main() {
  if (REVERTIR) {
    const m = JSON.parse(fs.readFileSync(MANIFIESTO, 'utf8'));
    const r = await prisma.bloqueHorario.deleteMany({ where: { id: { in: m.bloques } } });
    console.log(`Bloques borrados: ${r.count}`);
    return;
  }
  const gestion = await anioVigente();
  const curso = await prisma.curso.findFirst({ where: { nivel: 3, paralelo: 'A' } });
  const jornadas = await prisma.jornadaCurso.findMany({ where: { cursoId: curso.id, gestion } });
  const ultimo = (dia) => jornadas.find((j) => j.dia === dia)?.ultimoPeriodo ?? 8;
  const asignaciones = await prisma.materiaProgramada.findMany({
    where: { gestion, cursoId: curso.id, docente: { usuario: { activo: true } } },
    select: { id: true, materiaId: true, docenteId: true, materia: { select: { nombre: true, cargaHoraria: true } }, bloques: true },
  });
  const curricular = await prisma.cargaCurricular.findMany({ where: { gestion, nivel: 3 } });

  // Ocupación actual: del curso y de cada docente (en todos sus cursos)
  const delCurso = asignaciones.flatMap((a) => a.bloques);
  const docentes = [...new Set(asignaciones.map((a) => a.docenteId))];
  const ocupDocente = new Map(docentes.map((d) => [d, []]));
  for (const b of await prisma.bloqueHorario.findMany({
    where: { materiaProgramada: { gestion, docenteId: { in: docentes } } },
    select: { dia: true, periodoInicio: true, cantidad: true, materiaProgramada: { select: { docenteId: true } } },
  })) ocupDocente.get(b.materiaProgramada.docenteId).push(b);

  // Pendientes: períodos que faltan por materia; las de más períodos primero
  const pendientes = asignaciones.map((a) => {
    const requeridos = curricular.find((c) => c.materiaId === a.materiaId)?.periodosSemana ?? a.materia.cargaHoraria;
    const tiene = a.bloques.reduce((s, b) => s + b.cantidad, 0);
    return { a, faltan: Math.max(0, requeridos - tiene), dias: new Set(a.bloques.map((b) => b.dia)) };
  }).filter((x) => x.faltan > 0)
    // Primero los docentes con más clases en otros cursos (menos huecos libres)
    .sort((x, y) => ocupDocente.get(y.a.docenteId).length - ocupDocente.get(x.a.docenteId).length || y.faltan - x.faltan);

  const plan = [];
  const libre = (cand, docenteId) => cand.periodoInicio >= 1 && fin(cand) <= ultimo(cand.dia)
    && TRAMOS.some(([i, f]) => cand.periodoInicio >= i && fin(cand) <= f)
    && !delCurso.some((b) => choca(b, cand)) && !ocupDocente.get(docenteId).some((b) => choca(b, cand));
  const sinUbicar = [];
  for (const x of pendientes) {
    while (x.faltan > 0) {
      const cantidad = x.faltan >= 2 ? 2 : 1;
      let elegido = null;
      // Primero días en que la materia aún no tiene clase; luego cualquiera
      for (const preferirNuevo of [true, false]) {
        for (const dia of [...DIAS].sort((d1, d2) => delCurso.filter((b) => b.dia === d1).length - delCurso.filter((b) => b.dia === d2).length)) {
          if (preferirNuevo && x.dias.has(dia)) continue;
          for (let inicio = 1; inicio <= 8 && !elegido; inicio += 1) {
            const cand = { dia, periodoInicio: inicio, cantidad };
            if (libre(cand, x.a.docenteId)) elegido = cand;
          }
          if (elegido) break;
        }
        if (elegido) break;
      }
      if (!elegido) {
        // sin espacio para 2 seguidos: probar de a 1
        if (cantidad === 2) {
          for (const dia of DIAS) for (let inicio = 1; inicio <= 8 && !elegido; inicio += 1) {
            const cand = { dia, periodoInicio: inicio, cantidad: 1 };
            if (libre(cand, x.a.docenteId)) elegido = cand;
          }
        }
        if (!elegido) { sinUbicar.push(`${x.a.materia.nombre} (${x.faltan})`); break; }
      }
      plan.push({ asignacion: x.a, ...elegido });
      delCurso.push(elegido);
      ocupDocente.get(x.a.docenteId).push(elegido);
      x.dias.add(elegido.dia);
      x.faltan -= elegido.cantidad;
    }
  }

  for (const dia of DIAS) {
    const fila = plan.filter((b) => b.dia === dia).sort((a, b) => a.periodoInicio - b.periodoInicio)
      .map((b) => `${b.periodoInicio}-${fin(b)} ${b.asignacion.materia.nombre}`);
    console.log(`${dia.padEnd(10)} ${fila.join(' · ')}`);
  }
  console.log(`Bloques a crear: ${plan.length} (${plan.reduce((s, b) => s + b.cantidad, 0)} períodos)`);
  if (sinUbicar.length) console.log(`Sin espacio: ${sinUbicar.join(', ')}`);
  if (ENSAYO) return;

  const creados = [];
  for (const b of plan) {
    const r = await horario.crearBloque(prisma, {
      cursoId: curso.id, materiaId: b.asignacion.materiaId, docenteId: b.asignacion.docenteId, asignacionId: b.asignacion.id,
      dia: b.dia, periodoInicio: b.periodoInicio, cantidad: b.cantidad,
    });
    if (r.status !== 201) { console.error(`✖ ${b.asignacion.materia.nombre} ${b.dia} ${b.periodoInicio}: ${r.body.error}`); continue; }
    creados.push(r.body.id);
    fs.writeFileSync(MANIFIESTO, JSON.stringify({ creado: new Date().toISOString(), cursoId: curso.id, gestion, bloques: creados }, null, 2));
  }
  console.log(`✔ Bloques creados: ${creados.length} de ${plan.length} (manifiesto: respaldos/horario_3A_generado.json)`);
}

main().catch((e) => { console.error('Error:', e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
