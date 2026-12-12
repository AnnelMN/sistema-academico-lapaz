// ════════════════════════════════════════════════════════════════════
// Recalcula las predicciones de riesgo de TODOS los estudiantes activos con el
// modelo vigente del microservicio IA (p. ej., después de reentrenarlo).
//
//   · Trimestres anteriores al activo: se recalculan SIN aviso al tutor (ya pasaron).
//   · Trimestre activo: mismo flujo que al guardar una nota (riesgoService.evaluarRiesgo),
//     que encola el correo de Riesgo Alto (máximo 1 por estudiante y trimestre). La cola
//     del backend lo envía según EMAIL_MODO.
//   · Las predicciones de estudiantes con notas SIMULADAS (respaldos/notas_simuladas_originales.json)
//     se agregan a ese manifiesto para que notasOriginales.js --limpiar también las borre.
//
// Antes de usarlo tras un reentrenamiento, actualizar IA_MODELO_DESDE en backend/.env
// para que las predicciones del modelo anterior se ignoren (no se borran).
//
// Uso (desde backend/, con el microservicio IA en marcha):
//   node scripts/recalcularPredicciones.js              → recalcula todo
//   node scripts/recalcularPredicciones.js --sin-avisos → también el trimestre activo sin avisos
// ════════════════════════════════════════════════════════════════════
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const prisma = require('../src/lib/prisma');
const ia = require('../src/services/iaService');
const { calcularVariablesRiesgo } = require('../src/services/variablesRiesgoService');
const { evaluarRiesgo } = require('../src/services/riesgoService');
const { periodoActivo } = require('../src/services/periodoService');

const SIN_AVISOS = process.argv.includes('--sin-avisos');
const MANIFIESTO = path.join(__dirname, '..', 'respaldos', 'notas_simuladas_originales.json');
const PARALELO = 3;

// Igual que riesgoService.evaluarRiesgo (actualiza la fila si el nivel no cambió), sin aviso
async function evaluarSinAviso({ estudianteId, materiaProgramadaId, trimestre }) {
  const variables = await calcularVariablesRiesgo({ estudianteId, materiaProgramadaId, trimestre });
  if (!variables) return null;
  const pred = await ia.predecirRiesgo(variables);
  if (!pred) return null;
  const anterior = await prisma.prediccionRiesgo.findFirst({
    where: { estudianteId, trimestre, ...ia.filtroModeloVigente() }, orderBy: { generadoEn: 'desc' }, select: { id: true, nivelRiesgo: true },
  });
  const datos = { probabilidad: pred.probabilidad, promedioNotas: variables.promedio_notas, porcentajeAsistencia: variables.porcentaje_asistencia, generadoEn: new Date() };
  if (anterior && anterior.nivelRiesgo === pred.nivel_riesgo) await prisma.prediccionRiesgo.update({ where: { id: anterior.id }, data: datos });
  else await prisma.prediccionRiesgo.create({ data: { estudianteId, nivelRiesgo: pred.nivel_riesgo, trimestre, ...datos } });
  return pred;
}

async function main() {
  if (!ia.iaHabilitada()) throw new Error('IA_HABILITADA no es "true"');
  const inicio = new Date();
  const config = await prisma.configuracion.findFirst({ select: { gestionActual: true } }).catch(() => null);
  const gestion = config?.gestionActual ?? inicio.getFullYear();
  const activo = (await periodoActivo())?.trimestre ?? null;
  console.log(`Gestión ${gestion} · trimestre activo: ${activo ?? 'ninguno'} · IA_MODELO_DESDE=${process.env.IA_MODELO_DESDE} · avisos ${SIN_AVISOS ? 'NO' : `solo T${activo}`} · EMAIL_MODO=${process.env.EMAIL_MODO || 'desactivado'}`);

  const estudiantes = await prisma.estudiante.findMany({ where: { usuario: { activo: true }, gestion }, select: { id: true, cursoId: true } });
  const mpPorCurso = new Map((await prisma.materiaProgramada.findMany({ where: { gestion }, select: { id: true, cursoId: true }, orderBy: { id: 'asc' } })).map((m) => [m.cursoId, m.id]));
  const tareas = [];
  for (const e of estudiantes) for (const t of [1, 2, 3]) if (mpPorCurso.has(e.cursoId)) tareas.push({ e, t });
  console.log(`${estudiantes.length} estudiantes activos · ${tareas.length} predicciones por calcular`);

  const resumen = {}; let fallos = 0; let hechas = 0;
  let i = 0;
  const trabajador = async () => {
    while (i < tareas.length) {
      const { e, t } = tareas[i++];
      try {
        const params = { estudianteId: e.id, materiaProgramadaId: mpPorCurso.get(e.cursoId), trimestre: t };
        const pred = (t === activo && !SIN_AVISOS) ? await evaluarRiesgo({ ...params, origen: 'notas' }) : await evaluarSinAviso(params);
        if (pred) { resumen[`T${t}`] ??= {}; resumen[`T${t}`][pred.nivel_riesgo] = (resumen[`T${t}`][pred.nivel_riesgo] || 0) + 1; }
      } catch (err) { fallos += 1; if (fallos <= 3) console.error('  fallo:', err.message); }
      hechas += 1;
      if (hechas % 50 === 0 || hechas === tareas.length) process.stdout.write(`\r  ${hechas}/${tareas.length}   `);
    }
  };
  await Promise.all(Array.from({ length: PARALELO }, trabajador));
  console.log('\nPredicciones por trimestre y nivel:');
  console.table(resumen);
  if (fallos) console.log(`⚠ ${fallos} fallaron (¿IA apagada?): vuelve a ejecutar el script.`);

  // Predicciones de estudiantes con notas simuladas → al manifiesto (las borra notasOriginales.js --limpiar)
  if (fs.existsSync(MANIFIESTO)) {
    const m = JSON.parse(fs.readFileSync(MANIFIESTO, 'utf8'));
    const nuevas = await prisma.prediccionRiesgo.findMany({ where: { estudianteId: { in: Object.keys(m.perfiles || {}) }, generadoEn: { gte: inicio } }, select: { id: true } });
    m.predicciones = [...new Set([...m.predicciones, ...nuevas.map((p) => p.id)])];
    fs.writeFileSync(MANIFIESTO, `${JSON.stringify(m, null, 2)}\n`);
    console.log(`Manifiesto de notas simuladas: ${nuevas.length} predicciones agregadas`);
  }
  const avisos = await prisma.notificacion.count({ where: { tipo: 'RIESGO_ALTO', creadoEn: { gte: inicio } } });
  console.log(`Avisos de Riesgo Alto encolados: ${avisos}`);
}

main()
  .catch((e) => { console.error('Error:', e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
