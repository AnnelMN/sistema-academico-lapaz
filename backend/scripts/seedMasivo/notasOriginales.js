// ════════════════════════════════════════════════════════════════════
// NOTAS SIMULADAS para los estudiantes ORIGINALES (no ficticios) de 3.º A.
// Pedido de la usuaria (2026-12-12): completar T1, T2 y T3 de todas sus materias
// para probar paneles, reportes y la predicción IA, SIN tocar notas auténticas.
//
// Decisiones acordadas:
//   · Solo estudiantes ACTIVOS (a un inactivo no se le registran notas).
//   · 3.º A solo tenía Matemáticas: se crean las demás materias de 3.er grado como
//     asignaciones SIMULADAS, con el docente ficticio que dicta esa materia en 3.º B
//     y SIN horario (para no generar cruces).
//   · Solo se llenan materia-trimestres SIN casillas: lo que ya existe (p. ej. el T3
//     de Matemáticas, registrado por el docente real) no se modifica.
//
// Identificación de lo simulado:
//   · Auditoría: valorNuevo.origen = 'NOTAS_SIMULADAS_ORIGINALES' (casillas, calificaciones, autoevaluación).
//   · Manifiesto: backend/respaldos/notas_simuladas_originales.json (asignaciones, casillas y predicciones creadas).
//
// Uso (desde backend/), siempre con --base-actual:
//   node scripts/seedMasivo/notasOriginales.js --base-actual                     → carga (idempotente)
//   node scripts/seedMasivo/notasOriginales.js --base-actual --estado            → resumen
//   node scripts/seedMasivo/notasOriginales.js --base-actual --limpiar --ensayo  → simula la limpieza y la deshace
//   node scripts/seedMasivo/notasOriginales.js --base-actual --limpiar           → borra SOLO lo simulado
// IMPORTANTE: ejecutar --limpiar de ESTE script ANTES que seed.js --limpiar (sus
// asignaciones simuladas usan docentes ficticios).
// Ningún correo sale: EMAIL_MODO=desactivado en este proceso y las predicciones no encolan avisos.
// ════════════════════════════════════════════════════════════════════
if (!process.argv.includes('--base-actual')) {
  console.error('⛔ Este script trabaja sobre la base ACTUAL: agrega --base-actual para confirmarlo. No se hizo ningún cambio.');
  process.exit(1);
}
require('./entornoPrueba'); // carga backend/.env y fuerza EMAIL_MODO=desactivado
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const prisma = require('../../src/lib/prisma');
const g = require('./generador');
const { registrarCambios } = require('../../src/services/auditoriaService');
const { escribirCalificaciones } = require('../../src/services/guardadoNotasService');
const { hoyLaPaz } = require('../../src/services/periodoService');

const ARG = new Set(process.argv.slice(2));
const ORIGEN = 'NOTAS_SIMULADAS_ORIGINALES';
const GESTION = g.GESTION;
const DOMINIO = g.DOMINIO;
const MANIFIESTO = path.join(__dirname, '..', '..', 'respaldos', 'notas_simuladas_originales.json');
const CURSO = { nivel: 3, paralelo: 'A' };

// Perfiles variados (uno por estudiante activo, en orden estable por id)
const PERFILES = ['SOBRESALIENTE', 'BUENO', 'AL_LIMITE', 'REPRUEBA_UNA', 'REPRUEBA_VARIAS', 'EMPEORA', 'MEJORA', 'REGULAR'];

const fechaSimulada = (iso, hora = '20:00') => new Date(`${iso}T${hora}:00.000Z`);
const diasAntes = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

const leerManifiesto = () => (fs.existsSync(MANIFIESTO) ? JSON.parse(fs.readFileSync(MANIFIESTO, 'utf8')) : null);
function guardarManifiesto(m) {
  fs.mkdirSync(path.dirname(MANIFIESTO), { recursive: true });
  fs.writeFileSync(MANIFIESTO, `${JSON.stringify(m, null, 2)}\n`);
}

async function contexto() {
  const curso = await prisma.curso.findFirst({ where: CURSO });
  if (!curso) throw new Error('No existe 3.º A');
  const estudiantes = await prisma.estudiante.findMany({
    where: { cursoId: curso.id, usuario: { email: { not: { endsWith: `@${DOMINIO}` } } } },
    select: { id: true, usuario: { select: { activo: true } } }, orderBy: { id: 'asc' },
  });
  const periodosBD = await prisma.periodoTrimestral.findMany({ where: { gestion: GESTION }, orderBy: { trimestre: 'asc' } });
  const periodos = periodosBD.map((p) => ({ trimestre: p.trimestre, inicio: p.fechaInicio.toISOString().slice(0, 10), fin: p.fechaFin.toISOString().slice(0, 10) }));
  return { curso, estudiantes, activos: estudiantes.filter((e) => e.usuario.activo), periodos };
}

// ── Carga ──────────────────────────────────────────────────────────
async function cargar() {
  const inicio = new Date();
  const { curso, estudiantes, activos, periodos } = await contexto();
  if (periodos.length !== 3) throw new Error('Faltan los 3 trimestres de la gestión');
  console.log(`3.º A: ${estudiantes.length} estudiantes originales · ${activos.length} activos (los únicos que reciben notas)`);
  const manifiesto = leerManifiesto() || { creado: inicio.toISOString(), cursoId: curso.id, asignaciones: [], pares: [], casillas: [], predicciones: [] };

  // 1) Asignaciones: las de 3.º A que ya existen (docente activo) + las simuladas que falten
  const materias = (await prisma.materia.findMany({ where: { niveles: { has: CURSO.nivel } }, orderBy: { nombre: 'asc' } }));
  const existentes = await prisma.materiaProgramada.findMany({
    where: { cursoId: curso.id, gestion: GESTION },
    include: { docente: { include: { usuario: { select: { id: true, activo: true, email: true } } } } },
  });
  const asignaciones = [];
  for (const m of materias) {
    const propia = existentes.find((x) => x.materiaId === m.id && x.docente.usuario.activo);
    if (propia) { asignaciones.push({ id: propia.id, materiaId: m.id, codigo: g.codigoDe(m.nombre), docenteUsuarioId: propia.docente.usuario.id, simulada: manifiesto.asignaciones.includes(propia.id) }); continue; }
    // Docente ficticio que dicta la materia en otro paralelo de 3.er grado (3.º B primero)
    const modelo = await prisma.materiaProgramada.findFirst({
      where: { materiaId: m.id, gestion: GESTION, curso: { nivel: CURSO.nivel }, docente: { usuario: { email: { endsWith: `@${DOMINIO}` }, activo: true } } },
      include: { curso: true, docente: { include: { usuario: { select: { id: true } } } } }, orderBy: { curso: { paralelo: 'asc' } },
    });
    if (!modelo) throw new Error(`No hay docente ficticio de ${m.nombre} en 3.er grado`);
    const nueva = await prisma.materiaProgramada.create({ data: { materiaId: m.id, cursoId: curso.id, docenteId: modelo.docenteId, gestion: GESTION } });
    manifiesto.asignaciones.push(nueva.id);
    guardarManifiesto(manifiesto);
    asignaciones.push({ id: nueva.id, materiaId: m.id, codigo: g.codigoDe(m.nombre), docenteUsuarioId: modelo.docente.usuario.id, simulada: true });
    console.log(`   + asignación simulada: ${m.nombre} (docente ficticio de 3.º ${modelo.curso.paralelo})`);
  }

  // 1b) Docentes ORIGINALES activos: reciben las materias simuladas de 3.º A que ya dictan en otro curso
  await asignarDocentesOriginales(asignaciones, curso.id, manifiesto);

  // 2) Perfil de cada estudiante activo (datos para el generador determinista)
  const ids = materias.map((m) => m.id);
  const ests = activos.map((e, i) => {
    const perfil = PERFILES[i % PERFILES.length];
    const p = g.PERFILES[perfil];
    const clave = `ORIG-${e.id}`;
    const r = g.generadorDe('estudiante', clave);
    const base = p.base[0] + Math.floor(r() * (p.base[1] - p.base[0] + 1));
    const debiles = p.debiles ? [...ids].sort(() => r() - 0.5).slice(0, p.debiles[0] + Math.floor(r() * (p.debiles[1] - p.debiles[0] + 1))) : [];
    return { id: e.id, clave, perfil, base, debiles };
  });
  manifiesto.perfiles = Object.fromEntries(ests.map((e) => [e.id, e.perfil]));
  guardarManifiesto(manifiesto);

  // 3) Casillas y calificaciones de cada materia-trimestre VACÍO
  const hoy = hoyLaPaz();
  let llenados = 0; let omitidos = 0;
  for (const a of asignaciones) {
    for (const p of periodos) {
      if (await prisma.casilla.count({ where: { materiaProgramadaId: a.id, trimestre: p.trimestre } })) { omitidos += 1; continue; }
      const finReal = p.fin < hoy ? p.fin : hoy;
      const alta = fechaSimulada(diasAntes(p.inicio, -10));
      const registro = fechaSimulada(diasAntes(finReal, 2));
      await prisma.$transaction(async (tx) => {
        const creadas = g.planCasillas({ docenteClave: `ORIG-${a.docenteUsuarioId}`, materiaCodigo: a.codigo, asignacionClave: `ORIG-${a.id}`, trimestre: p.trimestre })
          .map((c) => ({ id: crypto.randomUUID(), materiaProgramadaId: a.id, trimestre: p.trimestre, ...c, creadoEn: alta, actualizadoEn: alta }));
        await tx.casilla.createMany({ data: creadas });
        await registrarCambios(tx, creadas.map((c) => ({
          entidad: 'CASILLA', accion: 'CREAR', entidadId: c.id, materiaProgramadaId: a.id, usuarioId: a.docenteUsuarioId,
          valorNuevo: { trimestre: p.trimestre, dimension: c.dimension, nombre: c.nombre, ...(c.esAsistencia ? { esAsistencia: true } : {}), origen: ORIGEN },
        })));
        const calificaciones = [];
        for (const e of ests) {
          for (const c of creadas.filter((x) => !x.esAsistencia)) {
            const r = g.calificacion(e, a.materiaId, p.trimestre, c, `ORIG-${a.id}:${p.trimestre}:${c.dimension}:${c.orden}`);
            calificaciones.push({ estudianteId: e.id, casillaId: c.id, valor: r.noPresentado ? 'NP' : r.valor });
          }
        }
        await escribirCalificaciones(tx, {
          materiaProgramadaId: a.id, trimestre: p.trimestre, programacion: { cursoId: curso.id, gestion: GESTION },
          usuarioId: a.docenteUsuarioId, calificaciones,
          autoPorEstudiante: new Map(ests.map((e) => [e.id, g.autoevaluacion(e, p.trimestre)])),
          afectados: ests.map((e) => e.id), origen: ORIGEN,
        });
        // Fechas como si se hubieran registrado al cierre del trimestre
        await tx.calificacionCasilla.updateMany({ where: { casillaId: { in: creadas.map((c) => c.id) } }, data: { creadoEn: registro, actualizadoEn: registro } });
        await tx.nota.updateMany({ where: { materiaProgramadaId: a.id, trimestre: p.trimestre }, data: { creadoEn: registro, actualizadoEn: registro } });
        await tx.$executeRaw`UPDATE auditoria_cambios SET "creadoEn" = ${registro}
          WHERE "materiaProgramadaId" = ${a.id} AND entidad IN ('CALIFICACION_CASILLA', 'AUTOEVALUACION')
            AND ("valorNuevo"->>'trimestre')::int = ${p.trimestre} AND "valorNuevo"->>'origen' = ${ORIGEN}`;
        await tx.$executeRaw`UPDATE auditoria_cambios SET "creadoEn" = ${alta}
          WHERE "materiaProgramadaId" = ${a.id} AND entidad = 'CASILLA' AND ("valorNuevo"->>'trimestre')::int = ${p.trimestre} AND "valorNuevo"->>'origen' = ${ORIGEN}`;
        manifiesto.casillas.push(...creadas.map((c) => c.id));
      }, { timeout: 120000, maxWait: 60000 });
      manifiesto.pares.push({ materiaProgramadaId: a.id, trimestre: p.trimestre });
      guardarManifiesto(manifiesto);
      llenados += 1;
      process.stdout.write(`\r   materia-trimestres llenados: ${llenados}   `);
    }
  }
  console.log(`\n   ${llenados} materia-trimestres llenados · ${omitidos} ya tenían casillas (no se tocaron)`);

  // 4) Predicciones con el modelo REAL (sin encolar avisos). Siempre filas NUEVAS:
  //    así las predicciones anteriores no se modifican y vuelven a ser las vigentes al limpiar.
  await predicciones(ests, asignaciones[0].id, manifiesto);

  // 5) Ningún aviso nuevo para estos estudiantes (si el planificador encoló algo, se cancela)
  const nuevos = await prisma.notificacion.findMany({
    where: { estudianteId: { in: ests.map((e) => e.id) }, creadoEn: { gte: inicio }, estadoEnvio: { in: ['PENDIENTE', 'REPROGRAMADO', 'PROCESANDO'] } }, select: { id: true },
  });
  if (nuevos.length) {
    await prisma.notificacion.updateMany({ where: { id: { in: nuevos.map((n) => n.id) } }, data: { estadoEnvio: 'CANCELADO' } });
    console.log(`   ⚠ ${nuevos.length} avisos encolados durante la carga: CANCELADOS (no se envían)`);
  } else console.log('   Avisos nuevos a tutores: 0');
  await estado();
}

// Pedido de la usuaria (2026-12-12): los docentes originales activos ven en su panel 3.º A
// con las notas simuladas de SUS materias (las que ya dictan en otro curso). Solo se
// traspasan asignaciones SIMULADAS (las borra --limpiar); el historial simulado de
// esas materias (calificaciones y auditoría) pasa a nombre del docente original.
async function asignarDocentesOriginales(asignaciones, cursoId, manifiesto) {
  const originales = await prisma.materiaProgramada.findMany({
    where: { gestion: GESTION, cursoId: { not: cursoId }, docente: { usuario: { activo: true, email: { not: { endsWith: `@${DOMINIO}` } } } } },
    select: { materiaId: true, docenteId: true, docente: { select: { usuario: { select: { id: true, nombre: true } } } } },
    orderBy: { id: 'asc' },
  });
  const porMateria = new Map();
  for (const o of originales) if (!porMateria.has(o.materiaId)) porMateria.set(o.materiaId, o);
  manifiesto.docentesOriginales = manifiesto.docentesOriginales || {};
  for (const a of asignaciones.filter((x) => x.simulada)) {
    const o = porMateria.get(a.materiaId);
    if (!o || o.docente.usuario.id === a.docenteUsuarioId) continue;
    const anterior = a.docenteUsuarioId;
    await prisma.$transaction(async (tx) => {
      await tx.materiaProgramada.update({ where: { id: a.id }, data: { docenteId: o.docenteId } });
      await tx.calificacionCasilla.updateMany({ where: { casilla: { materiaProgramadaId: a.id }, registradoPorId: anterior }, data: { registradoPorId: o.docente.usuario.id } });
      await tx.$executeRaw`UPDATE auditoria_cambios SET "usuarioId" = ${o.docente.usuario.id}
        WHERE "materiaProgramadaId" = ${a.id} AND "usuarioId" = ${anterior} AND "valorNuevo"->>'origen' = ${ORIGEN}`;
    });
    a.docenteUsuarioId = o.docente.usuario.id;
    manifiesto.docentesOriginales[a.id] = o.docenteId;
    guardarManifiesto(manifiesto);
    console.log(`   → ${a.codigo} de 3.º A asignada al docente original ${o.docente.usuario.nombre.split(' ')[0].slice(0, 3)}…`);
  }
}

async function predicciones(ests, materiaProgramadaId, manifiesto) {
  const ia = require('../../src/services/iaService');
  const { calcularVariablesRiesgo } = require('../../src/services/variablesRiesgoService');
  if (!ia.iaHabilitada()) { console.log('   IA_HABILITADA no es "true": se omiten las predicciones.'); return; }
  const hechas = new Set(manifiesto.prediccionesHechas || []);
  let n = 0;
  for (const e of ests) {
    for (const t of [1, 2, 3]) {
      if (hechas.has(`${e.id}:${t}`)) continue;
      const variables = await calcularVariablesRiesgo({ estudianteId: e.id, materiaProgramadaId, trimestre: t });
      if (!variables) continue;
      const pred = await ia.predecirRiesgo(variables);
      if (!pred) continue;
      const fila = await prisma.prediccionRiesgo.create({
        data: { estudianteId: e.id, nivelRiesgo: pred.nivel_riesgo, trimestre: t, gestion: variables.gestion, probabilidad: pred.probabilidad, promedioNotas: variables.promedio_notas, porcentajeAsistencia: variables.porcentaje_asistencia, generadoEn: new Date() },
      });
      manifiesto.predicciones.push(fila.id);
      manifiesto.prediccionesHechas = [...hechas.add(`${e.id}:${t}`)];
      guardarManifiesto(manifiesto);
      n += 1;
    }
  }
  console.log(`   ${n} predicciones nuevas (modelo real, sin avisos)`);
}

// ── Estado ─────────────────────────────────────────────────────────
async function estado() {
  const m = leerManifiesto();
  const { activos, estudiantes } = await contexto();
  const asigs = await prisma.materiaProgramada.findMany({
    where: { cursoId: (await prisma.curso.findFirst({ where: CURSO })).id, gestion: GESTION, docente: { usuario: { activo: true } } },
    include: { materia: { select: { nombre: true } } }, orderBy: { materia: { nombre: 'asc' } },
  });
  console.log(`\nEstudiantes originales: ${estudiantes.length} (activos ${activos.length}) · asignaciones simuladas: ${m?.asignaciones.length ?? 0} · casillas simuladas: ${m?.casillas.length ?? 0} · predicciones simuladas: ${m?.predicciones.length ?? 0}`);
  const filas = [];
  for (const e of activos) {
    const notas = await prisma.nota.findMany({ where: { estudianteId: e.id, materiaProgramadaId: { in: asigs.map((a) => a.id) } }, select: { materiaProgramadaId: true, trimestre: true, total: true } });
    const fila = { estudiante: e.id.slice(0, 8), perfil: m?.perfiles?.[e.id] ?? '—' };
    for (const t of [1, 2, 3]) {
      const del = notas.filter((n) => n.trimestre === t);
      const completas = del.filter((n) => n.total !== null);
      fila[`T${t}`] = `${completas.length}/${asigs.length}`;
      fila[`prom T${t}`] = completas.length ? Math.round(completas.reduce((s, n) => s + n.total, 0) / completas.length) : '—';
      fila[`<51 T${t}`] = completas.filter((n) => n.total < 51).length;
    }
    const pred = await prisma.prediccionRiesgo.findFirst({ where: { estudianteId: e.id, trimestre: 3 }, orderBy: { generadoEn: 'desc' }, select: { nivelRiesgo: true } });
    fila['riesgo T3'] = pred?.nivelRiesgo ?? '—';
    filas.push(fila);
  }
  console.table(filas);
}

// ── Limpieza: borra SOLO lo simulado ───────────────────────────────
async function limpiar() {
  const m = leerManifiesto();
  if (!m) { console.log('No hay manifiesto: no hay datos simulados registrados.'); return; }
  // Casillas simuladas según la AUDITORÍA (no depende solo del manifiesto)
  const casillasAud = (await prisma.auditoriaCambio.findMany({
    where: { entidad: 'CASILLA', accion: 'CREAR', valorNuevo: { path: ['origen'], equals: ORIGEN } }, select: { entidadId: true },
  })).map((x) => x.entidadId);
  const casillaIds = [...new Set([...casillasAud, ...m.casillas])];
  const simuladas = m.asignaciones;
  const paresReales = m.pares.filter((p) => !simuladas.includes(p.materiaProgramadaId)); // p. ej. Matemáticas T1/T2

  class Ensayo extends Error {}
  const paresClave = paresReales.map((p) => `${p.materiaProgramadaId}|${p.trimestre}`);
  const fotoReal = (tx) => tx.$queryRaw`SELECT
      (SELECT count(*) FROM notas WHERE "materiaProgramadaId" <> ALL(${simuladas}::text[])
         AND ("materiaProgramadaId" || '|' || trimestre) <> ALL(${paresClave}::text[]))::int notas,
      (SELECT count(*) FROM casillas WHERE id <> ALL(${casillaIds}::text[]))::int casillas,
      (SELECT count(*) FROM calificaciones_casilla WHERE "casillaId" <> ALL(${casillaIds}::text[]))::int calificaciones,
      (SELECT count(*) FROM predicciones_riesgo WHERE id <> ALL(${m.predicciones}::text[]))::int predicciones,
      (SELECT count(*) FROM asistencias)::int asistencias, (SELECT count(*) FROM usuarios)::int usuarios`.then((r) => JSON.stringify(r[0]));
  try {
    await prisma.$transaction(async (tx) => {
      const antes = await fotoReal(tx);
      // Un materia-trimestre "real" solo se limpia si TODAS sus casillas son simuladas
      for (const p of paresReales) {
        const otras = await tx.casilla.count({ where: { materiaProgramadaId: p.materiaProgramadaId, trimestre: p.trimestre, id: { notIn: casillaIds } } });
        if (otras) throw new Error(`El T${p.trimestre} de ${p.materiaProgramadaId} tiene casillas que no son simuladas: se deshace todo.`);
      }
      const r = {};
      r.predicciones = (await tx.prediccionRiesgo.deleteMany({ where: { id: { in: m.predicciones } } })).count;
      r.notas = (await tx.nota.deleteMany({ where: { OR: [{ materiaProgramadaId: { in: simuladas } }, ...paresReales.map((p) => ({ materiaProgramadaId: p.materiaProgramadaId, trimestre: p.trimestre }))] } })).count;
      r.calificaciones = (await tx.calificacionCasilla.deleteMany({ where: { OR: [{ casillaId: { in: casillaIds } }, { casilla: { materiaProgramadaId: { in: simuladas } } }] } })).count;
      r.casillas = (await tx.casilla.deleteMany({ where: { OR: [{ id: { in: casillaIds } }, { materiaProgramadaId: { in: simuladas } }] } })).count;
      // Lo que se haya registrado durante las pruebas en las asignaciones simuladas
      r.asistencias = (await tx.asistencia.deleteMany({ where: { materiaProgramadaId: { in: simuladas } } })).count;
      r.bloques = (await tx.bloqueHorario.deleteMany({ where: { materiaProgramadaId: { in: simuladas } } })).count;
      r.auditoria = (await tx.auditoriaCambio.deleteMany({ where: { OR: [{ valorNuevo: { path: ['origen'], equals: ORIGEN } }, { materiaProgramadaId: { in: simuladas } }] } })).count;
      r.asignaciones = (await tx.materiaProgramada.deleteMany({ where: { id: { in: simuladas } } })).count;
      console.table(r);
      const despues = await fotoReal(tx);
      const asisAntes = JSON.parse(antes).asistencias - r.asistencias;
      const ok = JSON.stringify({ ...JSON.parse(antes), asistencias: asisAntes }) === despues;
      console.log(`Datos no simulados antes:   ${antes}\nDatos no simulados después: ${despues}\n${ok ? '✔ intactos' : '✖ CAMBIARON'}`);
      if (!ok) throw new Error('La limpieza afectaría datos no simulados: se deshace.');
      if (ARG.has('--ensayo')) throw new Ensayo();
    }, { timeout: 300000, maxWait: 60000 });
  } catch (e) {
    if (e instanceof Ensayo) { console.log('ENSAYO: todo se deshizo, no se borró nada.'); return; }
    throw e;
  }
  fs.renameSync(MANIFIESTO, MANIFIESTO.replace(/\.json$/, `_limpiado_${Date.now()}.json`));
  console.log('Listo: datos simulados eliminados (el manifiesto se renombró como _limpiado_).');
}

const main = () => (ARG.has('--limpiar') ? limpiar() : ARG.has('--estado') ? estado() : cargar());
main()
  .catch((e) => { console.error('\nError:', e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
