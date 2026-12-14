// ════════════════════════════════════════════════════════════════════
// POBLACIÓN MASIVA DE DATOS FICTICIOS DE PRUEBA — gestión 2026 completa.
// SOLO en la base de datos AISLADA de pruebas (backend/.env.prueba): el candado
// (entornoPrueba.js) se niega a ejecutar sobre la base real. Ningún correo sale
// (EMAIL_MODO=desactivado y todos los correos son @prueba-uelapaz-a.invalid).
//
// Uso (desde backend/):
//   node scripts/seedMasivo/seed.js            → genera o completa lo que falte (idempotente)
//   node scripts/seedMasivo/seed.js --estado   → solo cuenta los datos ficticios
//   node scripts/seedMasivo/seed.js --sin-ia   → todo menos las predicciones del modelo
//   node scripts/seedMasivo/seed.js --limpiar  → borra SOLO los datos ficticios generados (--ensayo: lo simula y lo deshace)
//   Sobre la base ACTUAL del sistema se agrega --base-actual (autorizado por la usuaria el 2026-12-11).
//
// Reutiliza la lógica del sistema: calificaciones con escribirCalificaciones (mismo
// guardado, recálculo y auditoría que el panel del docente), notas con
// calificacionService, designaciones con cargaHorariaService, posiciones de horario
// con validarPosicion y predicciones con riesgoService (el modelo REAL decide el nivel).
// Los trimestres, sus fechas y las reglas de negocio NO se modifican.
// ════════════════════════════════════════════════════════════════════
require('./entornoPrueba'); // ← candado: debe ir PRIMERO
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const prisma = require('../../src/lib/prisma');
const g = require('./generador');
const { cargarPlan: cargarPlanDe } = require('./plan');
const cargarPlan = () => cargarPlanDe(prisma);
const { CANTIDADES: plan_cantidades } = require('./plan');
const { registrarCambios } = require('../../src/services/auditoriaService');
const { escribirCalificaciones } = require('../../src/services/guardadoNotasService');
const { guardarCargasDocente, crearExcepcion } = require('../../src/services/cargaHorariaService');
const { validarPosicion } = require('../../src/services/horarioService');
const { textoEspecialidad } = require('../../src/services/especialidadService');
const { hoyLaPaz } = require('../../src/services/periodoService');

const ARG = new Set(process.argv.slice(2));
const ORIGEN = 'DATOS_FICTICIOS_PRUEBA';
const GESTION = g.GESTION;
const DOMINIO = g.DOMINIO;
const CREDENCIALES = path.join(__dirname, '..', '..', 'respaldos', 'credenciales_seed_masivo.txt');
const PARALELO = 3; // tareas simultáneas (el pooler admite 5 conexiones)

const t0 = Date.now();
const reloj = () => `${Math.round((Date.now() - t0) / 1000)} s`;
const trozos = (lista, n) => Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, i * n + n));

async function enParalelo(lista, n, fn) {
  let i = 0; let hechos = 0;
  const trabajador = async () => {
    while (i < lista.length) {
      const x = lista[i++];
      await fn(x);
      hechos += 1;
      if (hechos % 25 === 0 || hechos === lista.length) process.stdout.write(`\r    ${hechos}/${lista.length} (${reloj()})   `);
    }
  };
  await Promise.all(Array.from({ length: n }, trabajador));
  process.stdout.write('\n');
}

// ── Contraseña de prueba común (se guarda SOLO en respaldos/, que no se sube a Git) ──
function contrasenaDePrueba() {
  if (fs.existsSync(CREDENCIALES)) {
    const m = /^CONTRASENA=(.+)$/m.exec(fs.readFileSync(CREDENCIALES, 'utf8'));
    if (m) return m[1].trim();
  }
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const azar = Array.from(crypto.randomBytes(12), (b) => alfabeto[b % alfabeto.length]).join('');
  return `Prueba-${azar}-26`;
}

// ── Fase 1: usuarios (como si los creara el Director) ───────────────
async function faseUsuarios(plan, contrasena) {
  console.log('1) Usuarios');
  const hash = await bcrypt.hash(contrasena, 12);
  const personas = [
    { ...plan.director, rol: 'DIRECTOR' }, { ...plan.administrativo, rol: 'ADMINISTRATIVO' },
    ...plan.docentes.map((d) => ({ ...d, rol: 'PROFESOR' })), ...plan.estudiantes.map((e) => ({ ...e, rol: 'ESTUDIANTE' })),
  ];
  const antes = new Set((await prisma.usuario.findMany({ where: { email: { endsWith: `@${DOMINIO}` } }, select: { email: true } })).map((u) => u.email));
  for (const lote of trozos(personas.filter((p) => !antes.has(p.email)), 500)) {
    await prisma.usuario.createMany({
      data: lote.map((p) => ({ nombre: p.nombre, email: p.email, password: hash, rol: p.rol, genero: p.genero, activo: true, debeCambiarPassword: false })),
      skipDuplicates: true,
    });
  }
  const ids = new Map((await prisma.usuario.findMany({ where: { email: { endsWith: `@${DOMINIO}` } }, select: { id: true, email: true } })).map((u) => [u.email, u.id]));
  const directorId = ids.get(plan.director.email);

  // Perfiles de docente (con sus materias) y de estudiante (curso y correo del tutor)
  const nombreMateria = new Map(plan.materias.map((m) => [m.id, m.nombre]));
  await prisma.docente.createMany({
    data: plan.docentes.map((d) => ({ usuarioId: ids.get(d.email), especialidad: textoEspecialidad(d.materiasIds.map((m) => nombreMateria.get(m))) })),
    skipDuplicates: true,
  });
  const docenteDe = new Map((await prisma.docente.findMany({ where: { usuarioId: { in: plan.docentes.map((d) => ids.get(d.email)) } }, select: { id: true, usuarioId: true } })).map((d) => [d.usuarioId, d.id]));
  await prisma.docenteMateria.createMany({
    data: plan.docentes.flatMap((d) => d.materiasIds.map((materiaId) => ({ docenteId: docenteDe.get(ids.get(d.email)), materiaId }))),
    skipDuplicates: true,
  });
  for (const lote of trozos(plan.estudiantes, 500)) {
    await prisma.estudiante.createMany({
      data: lote.map((e) => ({ usuarioId: ids.get(e.email), cursoId: e.cursoId, gestion: GESTION, emailTutor: e.emailTutor })),
      skipDuplicates: true,
    });
  }
  const estudianteDe = new Map((await prisma.estudiante.findMany({ where: { usuarioId: { in: plan.estudiantes.map((e) => ids.get(e.email)) } }, select: { id: true, usuarioId: true } })).map((e) => [e.usuarioId, e.id]));

  // Auditoría del alta de cada cuenta nueva (sin contraseñas)
  const nuevos = personas.filter((p) => !antes.has(p.email));
  for (const lote of trozos(nuevos, 500)) {
    await registrarCambios(prisma, lote.map((p) => ({
      entidad: 'CUENTA_USUARIO', accion: 'CREAR', entidadId: ids.get(p.email), usuarioId: directorId,
      valorNuevo: { evento: 'CUENTA_CREADA', rol: p.rol, origen: ORIGEN },
    })));
  }
  console.log(`    ${nuevos.length} cuentas nuevas · ${antes.size} ya existían (${reloj()})`);
  for (const d of plan.docentes) { d.usuarioId = ids.get(d.email); d.docenteId = docenteDe.get(d.usuarioId); }
  for (const e of plan.estudiantes) { e.usuarioId = ids.get(e.email); e.id = estudianteDe.get(e.usuarioId); }
  return { directorId };
}

// ── Fase 2: asignaciones, horario y carga autorizada ───────────────
async function faseAsignaciones(plan, { directorId }) {
  console.log('2) Asignaciones, horario y carga autorizada');
  const docentePorClave = new Map(plan.docentes.map((d) => [d.clave, d]));
  const existentes = await prisma.materiaProgramada.findMany({ where: { gestion: GESTION, docenteId: { in: plan.docentes.map((d) => d.docenteId) } } });
  const porPar = new Map(existentes.map((m) => [`${m.materiaId}:${m.cursoId}`, m]));
  const nuevas = [];
  for (const a of plan.asignaciones) {
    const ya = porPar.get(a.clave);
    if (ya) { a.id = ya.id; continue; }
    a.id = crypto.randomUUID();
    nuevas.push({ id: a.id, materiaId: a.materiaId, cursoId: a.cursoId, docenteId: docentePorClave.get(a.docenteClave).docenteId, gestion: GESTION });
  }
  if (nuevas.length) await prisma.materiaProgramada.createMany({ data: nuevas });

  const conBloques = new Set((await prisma.bloqueHorario.findMany({ where: { materiaProgramadaId: { in: plan.asignaciones.map((a) => a.id) } }, select: { materiaProgramadaId: true }, distinct: ['materiaProgramadaId'] })).map((b) => b.materiaProgramadaId));
  const bloques = [];
  for (const b of plan.horario.bloques) {
    if (conBloques.has(b.asignacion.id)) continue;
    const { datos, error } = validarPosicion({ dia: b.dia, periodoInicio: b.periodoInicio, cantidad: b.cantidad });
    if (error) throw new Error(`Bloque inválido para el sistema: ${error}`);
    bloques.push({ materiaProgramadaId: b.asignacion.id, ...datos });
  }
  for (const lote of trozos(bloques, 1000)) await prisma.bloqueHorario.createMany({ data: lote });
  console.log(`    ${nuevas.length} asignaciones nuevas (de ${plan.asignaciones.length}) · ${bloques.length} bloques nuevos (${reloj()})`);

  // Carga autorizada: casos variados (completa, con disponible, excedida y sin registrar)
  const conCarga = new Set((await prisma.cargaDocente.findMany({ where: { gestion: GESTION, docenteId: { in: plan.docentes.map((d) => d.docenteId) } }, select: { docenteId: true }, distinct: ['docenteId'] })).map((c) => c.docenteId));
  let cargas = 0;
  for (const d of plan.docentes) {
    if (conCarga.has(d.docenteId)) continue;
    const horasMes = d.carga * 4;
    const x = g.azar('designacion', d.clave);
    const arriba8 = (h) => Math.ceil(h / 8) * 8;
    let lista;
    if (x < 0.5) lista = horasMes <= 72 ? [{ tipo: 'ITEM', horasMes: 72 }] : [{ tipo: 'ITEM', horasMes: 72 }, { tipo: 'INTERINO', horasMes: arriba8(horasMes - 72) }];
    else if (x < 0.7) lista = [{ tipo: 'ITEM', horasMes: 72 }]; // si dicta más de 72 h → alerta de exceso
    else if (x < 0.85) lista = [{ tipo: 'CONTRATO', horasMes }];
    else if (x < 0.95) lista = [{ tipo: 'ITEM', horasMes: 96 }];
    else continue; // sin carga autorizada registrada
    lista = lista.map((l, i) => ({ ...l, numeroItem: l.tipo === 'ITEM' ? `PRUEBA-${d.clave}-${i + 1}` : null, observacion: 'Dato ficticio de prueba' }));
    await prisma.$transaction((tx) => guardarCargasDocente(tx, d.docenteId, GESTION, lista, directorId), { timeout: 30000 });
    cargas += 1;
  }
  // Una excepción autorizada (para ver esa función en Ajustes → Carga horaria)
  const yaExcepcion = await prisma.excepcionCarga.count({ where: { docenteId: { in: plan.docentes.map((d) => d.docenteId) } } });
  if (!yaExcepcion) {
    const masCargado = [...plan.docentes].sort((a, b) => b.carga - a.carga)[0];
    await prisma.$transaction((tx) => crearExcepcion(tx, {
      docenteId: masCargado.docenteId, gestion: GESTION, horasMaximas: 180, motivo: 'Dato ficticio de prueba: cobertura temporal de un paralelo',
      documento: 'MEMO-PRUEBA-001', desde: `${GESTION}-02-03`, hasta: `${GESTION}-12-30`,
    }, directorId));
  }
  console.log(`    ${cargas} docentes con carga autorizada nueva (${reloj()})`);
}

// ── Fase 3: asistencia, casillas, calificaciones y notas ───────────
function fechaSimulada(iso, hora = '20:00') { return new Date(`${iso}T${hora}:00.000Z`); } // 16:00 de La Paz
const diasAntes = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

async function faseAcademica(plan) {
  console.log('3) Asistencia, casillas, calificaciones y notas (por asignación)');
  const hoy = hoyLaPaz();
  const codigo = new Map(plan.materias.map((m) => [m.id, g.codigoDe(m.nombre)]));
  const docentePorClave = new Map(plan.docentes.map((d) => [d.clave, d]));
  const estudiantesPorCurso = new Map();
  for (const e of plan.estudiantes) {
    if (!estudiantesPorCurso.has(e.cursoId)) estudiantesPorCurso.set(e.cursoId, []);
    estudiantesPorCurso.get(e.cursoId).push(e);
  }
  const hechas = new Set((await prisma.casilla.groupBy({
    by: ['materiaProgramadaId'], where: { materiaProgramadaId: { in: plan.asignaciones.map((a) => a.id) } }, _count: { trimestre: true },
  })).map((x) => x.materiaProgramadaId));
  // Una asignación está completa si tiene casillas en los 3 trimestres
  const completas = new Set();
  for (const id of hechas) {
    const t = await prisma.casilla.findMany({ where: { materiaProgramadaId: id }, select: { trimestre: true }, distinct: ['trimestre'] });
    if (t.length === 3) completas.add(id);
  }
  const pendientes = plan.asignaciones.filter((a) => !completas.has(a.id));
  console.log(`    ${completas.size} asignaciones ya completas · ${pendientes.length} por generar`);

  await enParalelo(pendientes, PARALELO, async (a) => {
    const docente = docentePorClave.get(a.docenteClave);
    const estudiantes = estudiantesPorCurso.get(a.cursoId) || [];
    const bloques = await prisma.bloqueHorario.findMany({ where: { materiaProgramadaId: a.id }, select: { dia: true } });
    const fechas = g.fechasDeClase([...new Set(bloques.map((b) => b.dia))], plan.periodos, hoy);
    await prisma.$transaction(async (tx) => {
      // Asistencia (P / F / A / L) de cada clase, registrada por el docente ese mismo día
      const asistencias = [];
      for (const f of fechas) {
        for (const e of estudiantes) {
          asistencias.push({
            estudianteId: e.id, materiaProgramadaId: a.id, fecha: new Date(`${f.fecha}T12:00:00.000Z`),
            estado: g.estadoAsistencia(e, a.clave, f.fecha, f.trimestre), creadoEn: fechaSimulada(f.fecha, '19:30'),
          });
        }
      }
      for (const lote of trozos(asistencias, 5000)) await tx.asistencia.createMany({ data: lote, skipDuplicates: true });

      for (const p of plan.periodos) {
        if (await tx.casilla.count({ where: { materiaProgramadaId: a.id, trimestre: p.trimestre } })) continue;
        const finReal = p.fin < hoy ? p.fin : hoy;
        const creadas = g.planCasillas({ docenteClave: a.docenteClave, materiaCodigo: codigo.get(a.materiaId), asignacionClave: a.clave, trimestre: p.trimestre })
          .map((c) => ({ id: crypto.randomUUID(), materiaProgramadaId: a.id, trimestre: p.trimestre, ...c, creadoEn: fechaSimulada(diasAntes(p.inicio, -10)), actualizadoEn: fechaSimulada(diasAntes(p.inicio, -10)) }));
        await tx.casilla.createMany({ data: creadas });
        await registrarCambios(tx, creadas.map((c) => ({
          entidad: 'CASILLA', accion: 'CREAR', entidadId: c.id, materiaProgramadaId: a.id, usuarioId: docente.usuarioId,
          valorNuevo: { trimestre: p.trimestre, dimension: c.dimension, nombre: c.nombre, ...(c.esAsistencia ? { esAsistencia: true } : {}), origen: ORIGEN },
        })));
        // Calificaciones casilla por casilla + autoevaluación, con el MISMO guardado que usa el docente
        const calificaciones = [];
        for (const e of estudiantes) {
          for (const c of creadas.filter((x) => !x.esAsistencia)) {
            const r = g.calificacion(e, a.materiaId, p.trimestre, c, `${a.clave}:${p.trimestre}:${c.dimension}:${c.orden}`);
            calificaciones.push({ estudianteId: e.id, casillaId: c.id, valor: r.noPresentado ? 'NP' : r.valor });
          }
        }
        const autoPorEstudiante = new Map(estudiantes.map((e) => [e.id, g.autoevaluacion(e, p.trimestre)]));
        await escribirCalificaciones(tx, {
          materiaProgramadaId: a.id, trimestre: p.trimestre, programacion: { cursoId: a.cursoId, gestion: GESTION },
          usuarioId: docente.usuarioId, calificaciones, autoPorEstudiante, afectados: estudiantes.map((e) => e.id), origen: ORIGEN,
        });
        // Fechas como si se hubieran registrado al cierre del trimestre (los trimestres NO se modifican)
        const registro = fechaSimulada(diasAntes(finReal, 2));
        await tx.calificacionCasilla.updateMany({ where: { casillaId: { in: creadas.map((c) => c.id) } }, data: { creadoEn: registro, actualizadoEn: registro } });
        await tx.nota.updateMany({ where: { materiaProgramadaId: a.id, trimestre: p.trimestre }, data: { creadoEn: registro, actualizadoEn: registro } });
        await tx.$executeRaw`UPDATE auditoria_cambios SET "creadoEn" = ${registro}
          WHERE "materiaProgramadaId" = ${a.id} AND entidad IN ('CALIFICACION_CASILLA', 'AUTOEVALUACION')
            AND ("valorNuevo"->>'trimestre')::int = ${p.trimestre} AND "valorNuevo"->>'origen' = ${ORIGEN}`;
        await tx.$executeRaw`UPDATE auditoria_cambios SET "creadoEn" = ${fechaSimulada(diasAntes(p.inicio, -10))}
          WHERE "materiaProgramadaId" = ${a.id} AND entidad = 'CASILLA' AND ("valorNuevo"->>'trimestre')::int = ${p.trimestre}`;
      }
    }, { timeout: 180000, maxWait: 60000 });
  });
  console.log(`    listo (${reloj()})`);
}

// ── Ajuste al registro oficial .xlsm: SER admite 3 casillas + la de asistencia ──
// (versiones anteriores del generador creaban hasta 6). Idempotente: si no hay nada que ajustar, no hace nada.
async function ajustarFormatoOficial(plan) {
  const { recalcularNotas } = require('../../src/services/calificacionService');
  const ids = plan.asignaciones.map((a) => a.id);
  const sobrantes = await prisma.casilla.findMany({ where: { materiaProgramadaId: { in: ids }, dimension: 'SER', orden: { gt: 4 } }, select: { id: true, materiaProgramadaId: true, trimestre: true } });
  if (!sobrantes.length) return [];
  console.log(`3b) Ajuste al registro oficial: ${sobrantes.length} casillas de SER sobrantes`);
  const grupos = new Map(sobrantes.map((c) => [`${c.materiaProgramadaId}|${c.trimestre}`, c]));
  const casillaIds = sobrantes.map((c) => c.id);
  const afectados = new Set();
  await prisma.$transaction(async (tx) => {
    await tx.auditoriaCambio.deleteMany({ where: { entidadId: { in: casillaIds }, entidad: { in: ['CASILLA', 'CALIFICACION_CASILLA'] } } });
    await tx.casilla.deleteMany({ where: { id: { in: casillaIds } } }); // sus calificaciones se borran en cascada
  }, { timeout: 300000, maxWait: 60000 });
  await enParalelo([...grupos.values()], PARALELO, async (c) => {
    const curso = plan.asignaciones.find((a) => a.id === c.materiaProgramadaId).cursoId;
    await prisma.$transaction(async (tx) => {
      const r = await recalcularNotas(c.materiaProgramadaId, c.trimestre, { cliente: tx, programacion: { cursoId: curso, gestion: GESTION } });
      for (const id of r.keys()) afectados.add(id);
    }, { timeout: 120000, maxWait: 60000 });
  });
  // Sus predicciones se recalculan (las notas de SER cambiaron)
  await prisma.prediccionRiesgo.deleteMany({ where: { estudianteId: { in: [...afectados] } } });
  console.log(`    notas recalculadas en ${grupos.size} materia-trimestre · ${afectados.size} estudiantes con predicción por recalcular (${reloj()})`);
  return [...afectados];
}

// ── Fase 4: predicciones del modelo REAL ───────────────────────────
async function fasePredicciones(plan) {
  console.log('4) Predicciones de riesgo (modelo real del microservicio IA)');
  const ia = require('../../src/services/iaService');
  const { calcularVariablesRiesgo } = require('../../src/services/variablesRiesgoService');
  // Misma secuencia que riesgoService.evaluarRiesgo (variables del sistema → modelo REAL →
  // mismo guardado de la predicción), pero SIN encolar el aviso de Riesgo Alto al tutor:
  // con datos ficticios no debe generarse ninguna notificación.
  const evaluarSinAviso = async ({ estudianteId, materiaProgramadaId, trimestre }) => {
    const variables = await calcularVariablesRiesgo({ estudianteId, materiaProgramadaId, trimestre });
    if (!variables) return;
    const pred = await ia.predecirRiesgo(variables);
    if (!pred) return;
    const anterior = await prisma.prediccionRiesgo.findFirst({
      where: { estudianteId, trimestre, gestion: variables.gestion, ...ia.filtroModeloVigente() }, orderBy: { generadoEn: 'desc' }, select: { id: true, nivelRiesgo: true },
    });
    const datos = { probabilidad: pred.probabilidad, promedioNotas: variables.promedio_notas, porcentajeAsistencia: variables.porcentaje_asistencia, generadoEn: new Date() };
    if (anterior && anterior.nivelRiesgo === pred.nivel_riesgo) await prisma.prediccionRiesgo.update({ where: { id: anterior.id }, data: datos });
    else await prisma.prediccionRiesgo.create({ data: { estudianteId, nivelRiesgo: pred.nivel_riesgo, trimestre, gestion: variables.gestion, ...datos } });
  };
  if (!ia.iaHabilitada()) { console.log('    IA_HABILITADA no es "true": se omiten las predicciones.'); return; }
  const url = process.env.IA_SERVICE_URL || 'http://localhost:8000';
  try {
    const r = await fetch(`${url.replace(/\/$/, '')}/health`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  } catch (e) {
    console.log(`    El microservicio IA no responde (${e.message}). Inícialo y vuelve a ejecutar el script: se completarán solo las predicciones.`);
    return;
  }
  const mpPorCurso = new Map();
  for (const a of plan.asignaciones) if (!mpPorCurso.has(a.cursoId)) mpPorCurso.set(a.cursoId, a.id);
  const ya = new Set((await prisma.prediccionRiesgo.findMany({ where: { estudianteId: { in: plan.estudiantes.map((e) => e.id) } }, select: { estudianteId: true, trimestre: true } })).map((p) => `${p.estudianteId}:${p.trimestre}`));
  const tareas = [];
  for (const e of plan.estudiantes) for (const t of [1, 2, 3]) if (!ya.has(`${e.id}:${t}`)) tareas.push({ e, t });
  console.log(`    ${tareas.length} predicciones por calcular`);
  let fallos = 0;
  await enParalelo(tareas, PARALELO, async ({ e, t }) => {
    try { await evaluarSinAviso({ estudianteId: e.id, materiaProgramadaId: mpPorCurso.get(e.cursoId), trimestre: t }); } catch { fallos += 1; }
  });
  if (fallos) console.log(`    ⚠ ${fallos} predicciones fallaron (IA no disponible): vuelve a ejecutar el script para completarlas.`);
}

// ── Credenciales de ejemplo (archivo local, no se sube a Git) ──────
async function guardarCredenciales(plan, contrasena) {
  const docentesPorK = {};
  for (const d of plan.docentes) {
    const k = new Set(d.pares.map((p) => p.materiaId)).size;
    (docentesPorK[k] ??= []).push(d);
  }
  const lineas = [
    '# Credenciales de las cuentas FICTICIAS de prueba (correos @prueba-uelapaz-a.invalid; se borran con seed.js --limpiar).',
    '# NO subir a Git (la carpeta respaldos/ está en .gitignore). Al primer ingreso cada cuenta configura su 2FA.',
    `CONTRASENA=${contrasena}`, '',
    `Director:        ${plan.director.email}`, `Administrativo:  ${plan.administrativo.email}`, '', 'Docentes por cantidad de materias distintas:',
  ];
  for (const k of Object.keys(docentesPorK).sort()) {
    for (const d of docentesPorK[k].slice(0, 2)) lineas.push(`  ${k} materia(s): ${d.email}`);
  }
  lineas.push('', 'Estudiantes por perfil de rendimiento (perfil de asistencia entre paréntesis):');
  for (const perfil of Object.keys(g.PERFILES)) {
    for (const e of plan.estudiantes.filter((x) => x.perfil === perfil).slice(0, 2)) lineas.push(`  ${perfil.padEnd(16)} ${e.email} (${e.asistencia})`);
  }
  fs.mkdirSync(path.dirname(CREDENCIALES), { recursive: true });
  fs.writeFileSync(CREDENCIALES, `${lineas.join('\n')}\n`);
  console.log(`Credenciales de ejemplo: respaldos/${path.basename(CREDENCIALES)} (no se sube a Git)`);
}

// ── Estado y limpieza ──────────────────────────────────────────────
const SQL_IDS = {
  usuarios: `SELECT id FROM usuarios WHERE email LIKE '%@${DOMINIO}'`,
  estudiantes: `SELECT id FROM estudiantes WHERE "usuarioId" IN (SELECT id FROM usuarios WHERE email LIKE '%@${DOMINIO}')`,
  docentes: `SELECT id FROM docentes WHERE "usuarioId" IN (SELECT id FROM usuarios WHERE email LIKE '%@${DOMINIO}')`,
};
SQL_IDS.mps = `SELECT id FROM materias_programadas WHERE "docenteId" IN (${SQL_IDS.docentes})`;

async function estado() {
  const q = async (sql) => (await prisma.$queryRawUnsafe(sql))[0].n;
  const c = {
    usuarios: await q(`SELECT count(*)::int n FROM usuarios WHERE email LIKE '%@${DOMINIO}'`),
    docentes: await q(`SELECT count(*)::int n FROM (${SQL_IDS.docentes}) x`),
    estudiantes: await q(`SELECT count(*)::int n FROM (${SQL_IDS.estudiantes}) x`),
    asignaciones: await q(`SELECT count(*)::int n FROM (${SQL_IDS.mps}) x`),
    bloques: await q(`SELECT count(*)::int n FROM bloques_horario WHERE "materiaProgramadaId" IN (${SQL_IDS.mps})`),
    casillas: await q(`SELECT count(*)::int n FROM casillas WHERE "materiaProgramadaId" IN (${SQL_IDS.mps})`),
    calificaciones: await q(`SELECT count(*)::int n FROM calificaciones_casilla WHERE "estudianteId" IN (${SQL_IDS.estudiantes})`),
    notas: await q(`SELECT count(*)::int n FROM notas WHERE "estudianteId" IN (${SQL_IDS.estudiantes})`),
    asistencias: await q(`SELECT count(*)::int n FROM asistencias WHERE "estudianteId" IN (${SQL_IDS.estudiantes})`),
    predicciones: await q(`SELECT count(*)::int n FROM predicciones_riesgo WHERE "estudianteId" IN (${SQL_IDS.estudiantes})`),
    notificaciones: await q(`SELECT count(*)::int n FROM notificaciones WHERE "estudianteId" IN (${SQL_IDS.estudiantes})`),
    auditoria: await q(`SELECT count(*)::int n FROM auditoria_cambios WHERE "usuarioId" IN (${SQL_IDS.usuarios})`),
    tamanoBD: (await prisma.$queryRawUnsafe('SELECT pg_size_pretty(pg_database_size(current_database())) n'))[0].n,
  };
  console.table(c);
  return c;
}

async function limpiar() {
  console.log('Borrando SOLO los datos ficticios (correos @' + DOMINIO + ' y todo lo que depende de ellos)…');
  const pasos = [
    ['correo_envios', `DELETE FROM correo_envios WHERE "notificacionId" IN (SELECT id FROM notificaciones WHERE "estudianteId" IN (${SQL_IDS.estudiantes}))`],
    ['notificaciones', `DELETE FROM notificaciones WHERE "estudianteId" IN (${SQL_IDS.estudiantes}) OR "emailDestino" LIKE '%@${DOMINIO}'`],
    ['predicciones', `DELETE FROM predicciones_riesgo WHERE "estudianteId" IN (${SQL_IDS.estudiantes})`],
    ['notas', `DELETE FROM notas WHERE "estudianteId" IN (${SQL_IDS.estudiantes}) OR "materiaProgramadaId" IN (${SQL_IDS.mps})`],
    ['asistencias', `DELETE FROM asistencias WHERE "estudianteId" IN (${SQL_IDS.estudiantes}) OR "materiaProgramadaId" IN (${SQL_IDS.mps})`],
    ['calificaciones', `DELETE FROM calificaciones_casilla WHERE "estudianteId" IN (${SQL_IDS.estudiantes}) OR "casillaId" IN (SELECT id FROM casillas WHERE "materiaProgramadaId" IN (${SQL_IDS.mps}))`],
    ['casillas', `DELETE FROM casillas WHERE "materiaProgramadaId" IN (${SQL_IDS.mps})`],
    ['bloques', `DELETE FROM bloques_horario WHERE "materiaProgramadaId" IN (${SQL_IDS.mps})`],
    ['auditoría', `DELETE FROM auditoria_cambios WHERE "usuarioId" IN (${SQL_IDS.usuarios}) OR "entidadId" IN (${SQL_IDS.usuarios})
       OR "estudianteId" IN (${SQL_IDS.estudiantes}) OR "materiaProgramadaId" IN (${SQL_IDS.mps})`],
    ['asignaciones', `DELETE FROM materias_programadas WHERE id IN (${SQL_IDS.mps})`],
    ['excepciones', `DELETE FROM excepciones_carga WHERE "docenteId" IN (${SQL_IDS.docentes})`],
    ['cargas docentes', `DELETE FROM cargas_docentes WHERE "docenteId" IN (${SQL_IDS.docentes})`],
    ['usuarios (y sus perfiles en cascada)', `DELETE FROM usuarios WHERE email LIKE '%@${DOMINIO}'`],
  ];
  const ensayo = ARG.has('--ensayo');
  const contarReales = (tx) => tx.$queryRawUnsafe(`SELECT (SELECT count(*) FROM usuarios WHERE email NOT LIKE '%@${DOMINIO}')::int usuarios,
    (SELECT count(*) FROM materias_programadas WHERE id NOT IN (${SQL_IDS.mps}))::int asignaciones,
    (SELECT count(*) FROM notas WHERE "estudianteId" NOT IN (${SQL_IDS.estudiantes}))::int notas,
    (SELECT count(*) FROM asistencias WHERE "estudianteId" NOT IN (${SQL_IDS.estudiantes}))::int asistencias,
    (SELECT count(*) FROM cursos)::int cursos, (SELECT count(*) FROM materias)::int materias`).then((r) => JSON.stringify(r[0]));
  class Ensayo extends Error {}
  try {
    await prisma.$transaction(async (tx) => {
      const antes = await contarReales(tx);
      for (const [nombre, sql] of pasos) {
        const n = await tx.$executeRawUnsafe(sql);
        console.log(`  ${nombre}: ${n}`);
      }
      const despues = await contarReales(tx);
      const quedan = (await tx.$queryRawUnsafe(`SELECT count(*)::int n FROM usuarios WHERE email LIKE '%@${DOMINIO}'`))[0].n;
      console.log(`  Datos reales antes: ${antes}
  Datos reales después: ${despues}
  ${antes === despues ? '✔ intactos' : '✖ CAMBIARON'} · ficticios que quedan: ${quedan}`);
      if (antes !== despues) throw new Error('La limpieza afectaría datos reales: se deshace.');
      if (ensayo) throw new Ensayo();
    }, { timeout: 600000, maxWait: 60000 });
  } catch (e) {
    if (e instanceof Ensayo) { console.log('ENSAYO: todo se deshizo, no se borró nada.'); return; }
    throw e;
  }
  console.log('Listo: datos ficticios eliminados. Los catálogos y cualquier otro dato quedan intactos.');
}

async function main() {
  if (ARG.has('--limpiar')) return limpiar();
  if (ARG.has('--estado')) return estado();
  const contrasena = contrasenaDePrueba();
  console.log(`Generando datos ficticios (gestión ${GESTION}, ${plan_cantidades.estudiantes} estudiantes)…`);
  const plan = await cargarPlan();
  const ctx = await faseUsuarios(plan, contrasena);
  await guardarCredenciales(plan, contrasena);
  await faseAsignaciones(plan, ctx);
  await faseAcademica(plan);
  await ajustarFormatoOficial(plan);
  if (!ARG.has('--sin-ia')) await fasePredicciones(plan);
  const avisos = await prisma.notificacion.count({ where: { estadoEnvio: { not: 'CANCELADO' }, OR: [{ estudianteId: { in: plan.estudiantes.map((e) => e.id) } }, { emailDestino: { endsWith: `@${DOMINIO}` } }] } });
  console.log(`Notificaciones de los ficticios SIN cancelar: ${avisos} (deben ser 0)`);
  if (avisos) throw new Error('Se generaron notificaciones para datos ficticios: revisar antes de continuar.');
  await estado();
  console.log(`Terminado en ${reloj()}.`);
}

main()
  .catch((e) => { console.error('\nError:', e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
