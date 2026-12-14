const prisma = require('../lib/prisma');
const carga = require('../services/cargaHorariaService');
const { gestionActual } = require('../services/horarioService');
const { gestionEditable, MENSAJE_SOLO_LECTURA } = require('../lib/gestionVigente');

// Carga horaria docente (ver services/cargaHorariaService.js):
// - Director: parámetros, carga curricular, excepciones y carga autorizada de cada docente.
// - Administrativo y Director: resumen de carga de los docentes (sin número de ítem).
// - Docente: solo su propia carga (el docente sale del token).

const responder = (fn, contexto) => async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await fn(req));
  } catch (error) {
    if (error instanceof carga.ErrorCarga) return res.status(error.status).json({ error: error.message });
    // Disparador de la BD (020): carga curricular consolidada
    if (/está consolidada/.test(error?.message || '')) return res.status(409).json({ error: 'La carga curricular está consolidada: use EDITAR en Ajustes → Carga horaria.' });
    console.error(`Error en ${contexto}:`, error.message);
    return res.status(500).json({ error: 'No se pudo completar la operación' });
  }
};

// ?gestion= opcional (por defecto, la gestión vigente)
const gestionDe = async (req) => {
  const g = req.query?.gestion ?? req.body?.gestion;
  return g === undefined || g === '' ? gestionActual() : Number(g);
};

// Para guardar: una gestión finalizada es de solo lectura (018)
const gestionParaGuardar = async (req) => {
  const gestion = await gestionDe(req);
  if (Number.isInteger(gestion) && !(await gestionEditable(gestion))) throw new carga.ErrorCarga(403, MENSAJE_SOLO_LECTURA(gestion));
  return gestion;
};

const enTransaccion = (fn) => prisma.$transaction(fn);

async function docenteDeUsuario(usuarioId) {
  if (typeof usuarioId !== 'string' || !usuarioId || usuarioId.length > 64) throw new carga.ErrorCarga(400, 'Usuario inválido.');
  const d = await prisma.docente.findUnique({ where: { usuarioId }, select: { id: true } });
  if (!d) throw new carga.ErrorCarga(404, 'El usuario no es docente.');
  return d.id;
}

// ── Director: Ajustes → Carga horaria ──
exports.getAjustes = responder(async (req) => {
  const gestion = await gestionDe(req);
  if (!Number.isInteger(gestion)) throw new carga.ErrorCarga(400, 'La gestión no es válida.');
  const ajustes = await carga.datosAjustes(prisma, gestion);
  const resumen = await carga.resumenDocentes(prisma, gestion, { incluirItem: true, detalle: false });
  return { ...ajustes, gestionActual: await gestionActual(), docentes: resumen.docentes };
}, 'getAjustesCarga');

exports.putParametros = responder(async (req) => {
  const gestion = await gestionParaGuardar(req);
  return enTransaccion((tx) => carga.guardarParametros(tx, gestion, req.body, req.user.id));
}, 'putParametrosCarga');

exports.putCurricular = responder(async (req) => {
  const gestion = await gestionParaGuardar(req);
  const r = await enTransaccion((tx) => carga.guardarCurricular(tx, gestion, req.body?.valores, req.body?.normaReferencia, req.user.id));
  return { ok: true, ...r };
}, 'putCurricular');

// Botón EDITAR: abre por un tiempo la carga curricular consolidada (020)
exports.postEditarCurricular = responder(async (req) => {
  const gestion = await gestionParaGuardar(req);
  const r = await enTransaccion((tx) => carga.habilitarEdicionCurricular(tx, gestion, req.user.id));
  return { ok: true, ...r };
}, 'postEditarCurricular');

exports.postCopiarCurricular = responder(async (req) => {
  const hacia = Number(req.body?.hacia);
  if (Number.isInteger(hacia) && !(await gestionEditable(hacia))) throw new carga.ErrorCarga(403, MENSAJE_SOLO_LECTURA(hacia));
  const r = await enTransaccion((tx) => carga.copiarCurricular(tx, req.body?.desde, req.body?.hacia, req.user.id));
  return { ok: true, ...r };
}, 'postCopiarCurricular');

exports.postExcepcion = responder(async (req) => {
  const e = await enTransaccion((tx) => carga.crearExcepcion(tx, req.body, req.user.id));
  return { ok: true, id: e.id };
}, 'postExcepcion');

exports.anularExcepcion = responder(async (req) => {
  const r = await enTransaccion((tx) => carga.anularExcepcion(tx, req.params.id, req.user.id));
  return { ok: true, ...r };
}, 'anularExcepcion');

// ── Director: Usuarios → carga autorizada de un docente (:id = usuario) ──
exports.getCargaUsuario = responder(async (req) => {
  const docenteId = await docenteDeUsuario(req.params.id);
  const gestion = await gestionDe(req);
  const cargas = await carga.cargasDeDocente(prisma, docenteId, gestion);
  const resumen = await carga.resumenDocente(prisma, docenteId, gestion, { incluirItem: true, detalle: false });
  return { ...cargas, resumen, tipos: carga.TIPOS };
}, 'getCargaUsuario');

exports.putCargaUsuario = responder(async (req) => {
  const docenteId = await docenteDeUsuario(req.params.id);
  const gestion = await gestionParaGuardar(req);
  const r = await enTransaccion((tx) => carga.guardarCargasDocente(tx, docenteId, gestion, req.body?.designaciones, req.user.id));
  return { ok: true, ...r };
}, 'putCargaUsuario');

// ── Administrativo y Director: resumen de carga de los docentes activos ──
exports.getCargaDocentes = responder(async () => carga.resumenDocentes(prisma, await gestionActual(), { incluirItem: false, detalle: true }), 'getCargaDocentes');

// ── Docente: su propia carga ──
exports.getMiCarga = responder(async (req) => {
  if (req.user.rol !== 'PROFESOR') throw new carga.ErrorCarga(403, 'Solo los docentes tienen carga horaria.');
  const docenteId = await docenteDeUsuario(req.user.id);
  const r = await carga.resumenDocente(prisma, docenteId, await gestionActual(), { incluirItem: false, detalle: true });
  return { ...r, tipos: carga.TIPOS };
}, 'getMiCarga');
