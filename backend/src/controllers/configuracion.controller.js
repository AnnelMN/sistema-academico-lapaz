const prisma = require('../lib/prisma');
const { recalcularNotas } = require('../services/calificacionService');
const { evaluarRiesgoEnSegundoPlano } = require('../services/riesgoService');
const { periodoActivo } = require('../services/periodoService');
const { ErrorPeriodos, listarPeriodos, guardarPeriodos, validarPeriodos, impactoCambio } = require('../services/periodosAdminService');
const gestiones = require('../services/gestionAcademicaService');
const { inscritosEn } = require('../lib/inscripciones');

// Ajustes del Director: gestión de trimestres (ver services/periodosAdminService.js)

const responderError = (res, error, contexto) => {
  if (error instanceof ErrorPeriodos || error instanceof gestiones.ErrorGestion) return res.status(error.status).json({ error: error.message, ...error.extra });
  console.error(`Error en ${contexto}:`, error.message);
  return res.status(500).json({ error: 'No se pudo completar la operación' });
};

// Tras cambiar las fechas: recalcula el resumen de notas guardado (la casilla de
// asistencia de SER depende de las clases de cada trimestre) y actualiza la
// predicción del trimestre activo. En segundo plano: el Director no espera.
async function sincronizarTrasCambio(gestion) {
  try {
    const grupos = await prisma.casilla.findMany({
      where: { materiaProgramada: { gestion } },
      select: { materiaProgramadaId: true, trimestre: true },
      distinct: ['materiaProgramadaId', 'trimestre'],
    });
    for (const g of grupos) {
      await recalcularNotas(g.materiaProgramadaId, g.trimestre).catch((e) => console.error('Recalcular notas tras cambiar trimestres:', e.message));
    }
    const activo = await periodoActivo();
    if (activo && activo.gestion === gestion) {
      const cursos = await prisma.materiaProgramada.findMany({ where: { gestion }, select: { id: true, cursoId: true }, distinct: ['cursoId'] });
      for (const c of cursos) {
        const estudiantes = await prisma.estudiante.findMany({ where: { ...inscritosEn(c.cursoId, gestion), usuario: { activo: true } }, select: { id: true } });
        evaluarRiesgoEnSegundoPlano(estudiantes.map((e) => e.id), { materiaProgramadaId: c.id, trimestre: activo.trimestre, origen: 'notas' });
      }
    }
    console.log(`Trimestres ${gestion}: ${grupos.length} resumen(es) de notas recalculados`);
  } catch (error) {
    console.error('Error al sincronizar tras cambiar los trimestres:', error.message);
  }
}

exports.getPeriodos = async (req, res) => {
  try {
    res.json(await listarPeriodos());
  } catch (error) {
    responderError(res, error, 'getPeriodos');
  }
};

// POST /api/configuracion/periodos/revisar — valida y devuelve el impacto, sin guardar
exports.revisarPeriodos = async (req, res) => {
  try {
    const gestion = Number(req.body?.gestion);
    const nuevos = validarPeriodos(gestion, req.body?.trimestres);
    res.json({ ok: true, impacto: await impactoCambio(prisma, gestion, nuevos) });
  } catch (error) {
    responderError(res, error, 'revisarPeriodos');
  }
};

// PUT /api/configuracion/periodos — { gestion, trimestres: [{ trimestre, fechaInicio, fechaFin }], confirmar? }
exports.guardarPeriodos = async (req, res) => {
  try {
    const gestion = Number(req.body?.gestion);
    const r = await guardarPeriodos({
      gestion, trimestres: req.body?.trimestres, confirmar: req.body?.confirmar === true, usuarioId: req.user.id,
    });
    if (r.cambiados.length) setImmediate(() => { sincronizarTrasCambio(gestion); });
    res.json({
      ok: true,
      cambiados: r.cambiados,
      mensaje: r.cambiados.length
        ? 'Fechas guardadas. Las notas, la asistencia, los reportes y la predicción ya usan las nuevas fechas.'
        : 'No hubo cambios en las fechas.',
      ...(await listarPeriodos()),
    });
  } catch (error) {
    responderError(res, error, 'guardarPeriodos');
  }
};

// ════════════════════════════════════════════════════════════════════
// Gestiones académicas (018): ver services/gestionAcademicaService.js.
// Solo el DIRECTOR (router.use(authMiddleware(['DIRECTOR']))). Finalizar, crear y
// activar exigen { confirmar: true }. Ningún paso envía correos.
// ════════════════════════════════════════════════════════════════════
const anioDe = (req) => {
  const anio = Number(req.params.anio);
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) throw new gestiones.ErrorGestion(400, 'Gestión no válida');
  return anio;
};
const responderGestion = (fn, contexto) => async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await fn(req));
  } catch (error) {
    responderError(res, error, contexto);
  }
};

// GET /api/configuracion/gestiones
exports.getGestiones = responderGestion(() => gestiones.listarGestiones(prisma), 'getGestiones');
// GET /api/configuracion/gestiones/:anio/cierre — resultado de cada estudiante (sin guardar)
exports.getCierre = responderGestion((req) => gestiones.evaluarCierre(prisma, anioDe(req)), 'getCierre');
// POST /api/configuracion/gestiones/:anio/finalizar — { confirmar: true }
exports.finalizar = responderGestion(async (req) => {
  const r = await gestiones.finalizarGestion(prisma, anioDe(req), { confirmar: req.body?.confirmar === true, usuarioId: req.user.id });
  return { ok: true, ...r, mensaje: `Gestión ${r.anio} finalizada. Sus registros quedan como historial de solo lectura.` };
}, 'finalizarGestion');
// GET /api/configuracion/gestiones/nueva — vista previa (trimestres sugeridos y promoción)
exports.getNueva = responderGestion(() => gestiones.prepararNuevaGestion(prisma), 'prepararNuevaGestion');
// POST /api/configuracion/gestiones — { anio, trimestres, destinos, confirmar: true }
exports.crear = responderGestion(async (req) => {
  const r = await gestiones.crearGestion(prisma, {
    anio: req.body?.anio, trimestres: req.body?.trimestres, destinos: req.body?.destinos ?? {}, confirmar: req.body?.confirmar === true, usuarioId: req.user.id,
  });
  return { ok: true, ...r, mensaje: `Gestión ${r.anio} creada (planificada). Revise asignaciones y horarios y actívela cuando corresponda.` };
}, 'crearGestion');
// POST /api/configuracion/gestiones/:anio/activar — { confirmar: true }
exports.activar = responderGestion(async (req) => {
  const r = await gestiones.activarGestion(prisma, anioDe(req), { confirmar: req.body?.confirmar === true, usuarioId: req.user.id });
  return { ok: true, ...r, mensaje: `Gestión ${r.anio} activa.` };
}, 'activarGestion');
// POST /api/configuracion/gestiones/reinscripciones — { estudianteId, cursoId }
exports.reinscribir = responderGestion(async (req) => {
  const r = await gestiones.reinscribir(prisma, { estudianteId: req.body?.estudianteId, cursoId: req.body?.cursoId, usuarioId: req.user.id });
  return { ok: true, ...r, mensaje: `Reinscrito en ${r.curso} (gestión ${r.gestion}).` };
}, 'reinscribir');
