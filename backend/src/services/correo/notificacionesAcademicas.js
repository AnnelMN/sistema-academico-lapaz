const prisma = require('../../lib/prisma');
const config = require('../../config/correo');
const iaService = require('../iaService');
const { hoyLaPaz, periodoActivo } = require('../periodoService');
const { cargarContexto, calcularDesdeContexto } = require('../calificacionService');
const { esFechaLectiva, periodosLectivos } = require('../../lib/fechasLectivas');
const { encolar } = require('./colaCorreos');
const { descifrar } = require('../../lib/cifrado');
const { origenesPermitidos } = require('../../config/entorno');
const { estadoGestion } = require('../../lib/gestionVigente');

// Dirección pública del sistema (la primera de FRONTEND_URL) para los enlaces de los correos
const urlFrontend = () => String(origenesPermitidos()[0] || 'http://localhost:5173').replace(/\/+$/, '');

// ════════════════════════════════════════════════════════════════════
// Qué se avisa a los tutores, cuándo, y la comprobación justo antes de enviar.
//
// PLANIFICADOR (cada 10 min, solo si EMAIL_MODO no es «desactivado»):
//   · INASISTENCIA: resumen diario de las FALTAS (no licencias ni atrasos) de cada
//     estudiante, desde la hora EMAIL_HORA_RESUMEN de La Paz (hoy y ayer). También las
//     faltas REGISTRADAS TARDE: las cargadas o cambiadas a F en los últimos
//     DIAS_REGISTRO_TARDIO días, de clases de hasta DIAS_ANTIGUEDAD_FALTA días atrás
//     (p. ej., la del viernes registrada el lunes). Un solo correo por estudiante y día.
//   · COMPLEMENTO (tipo INASISTENCIA, datos.complemento): faltas de un día cuyo aviso
//     YA se envió, registradas después (últimos 14 días). Nunca repite una materia
//     ya avisada; varias faltas nuevas a la vez salen en un solo complemento.
//   · CORRECCION_ASISTENCIA: una falta ya avisada se corrigió (últimos 14 días).
//   · TAREA_NO_PRESENTADA: casillas marcadas «NP» aún no avisadas (resumen diario).
//   · BAJO_RENDIMIENTO: nota del trimestre COMPLETA y menor al umbral (51).
//     Una nota «pendiente» nunca genera aviso.
//   · SEGUIMIENTO_MITAD / SEGUIMIENTO_FIN: a mitad y al cierre de cada trimestre
//     según las fechas de periodos_trimestrales.
// EVENTOS (al guardar): RIESGO_ALTO (predicción) y EXCESO_FALTAS (asistencia).
// Cada situación tiene una CLAVE única: nunca se generan dos correos iguales.
//
// PREPARAR (justo antes de cada envío): se vuelve a comprobar que la notificación
// siga siendo válida (estudiante activo, correo del tutor registrado, la falta no
// se corrigió, la NP sigue, la nota sigue baja, el riesgo sigue alto…). Si ya no
// corresponde, se CANCELA. El destinatario es siempre el emailTutor ACTUAL del
// estudiante (el único tutor autorizado que registra la institución).
// ════════════════════════════════════════════════════════════════════

const DIA_MS = 24 * 60 * 60 * 1000;
const CADA_PLANIFICACION_MS = 10 * 60 * 1000;
const DIAS_CORRECCION = 14;
const DIAS_REGISTRO_TARDIO = 3; // cubre un fin de semana o el servidor apagado
const DIAS_ANTIGUEDAD_FALTA = 14; // no se avisa una falta de hace más de dos semanas

const diaDe = (fecha) => new Date(fecha).toISOString().slice(0, 10);
const sumarDias = (dia, n) => diaDe(new Date(new Date(`${dia}T12:00:00Z`).getTime() + n * DIA_MS));
const horaLaPaz = (ahora = new Date()) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/La_Paz', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(ahora);
const rangoDia = (dia) => ({ gte: new Date(`${dia}T00:00:00.000Z`), lte: new Date(`${dia}T23:59:59.999Z`) });
const nombreActividad = (c) => (c.nombre && c.nombre.trim()) || `${c.dimension} – casilla ${c.orden}`;

async function umbralAprobacion(db) {
  const conf = await db.configuracion.findFirst({ select: { umbralAprobacion: true } });
  return conf?.umbralAprobacion || 51;
}

// Estudiantes que pueden recibir avisos: activos y con correo de tutor válido
const estudianteAvisable = (e) => e && e.usuario?.activo && config.esEmailValido(e.emailTutor);

// ── Faltas de un día ─────────────────────────────────────────────────
async function faltasDelDia(db, estudianteId, dia) {
  const filas = await db.asistencia.findMany({
    where: { estudianteId, estado: 'AUSENTE', fecha: rangoDia(dia) },
    select: { materiaProgramadaId: true, materiaProgramada: { select: { materia: { select: { nombre: true } } } } },
  });
  const porId = new Map(filas.map((f) => [f.materiaProgramadaId, f.materiaProgramada.materia.nombre]));
  return [...porId].map(([mp, materia]) => ({ mp, materia })).sort((a, b) => a.materia.localeCompare(b.materia));
}

// ── Seguimiento: notas y asistencia de todas las materias del estudiante ──
const cacheContextos = new Map(); // `${mp}|${trimestre}` → { ctx, hasta }
async function contextoCacheado(mp, trimestre, db) {
  const clave = `${mp.id}|${trimestre}`;
  const guardado = cacheContextos.get(clave);
  if (guardado && guardado.hasta > Date.now()) return guardado.ctx;
  const ctx = await cargarContexto(mp.id, trimestre, db, mp);
  cacheContextos.set(clave, { ctx, hasta: Date.now() + 5 * 60 * 1000 });
  return ctx;
}

async function datosSeguimiento(db, estudiante, gestion, trimestre) {
  // Curso del estudiante EN esa gestión (018); si no tiene inscripción, el actual
  const inscripcion = db.inscripcion
    ? await db.inscripcion.findUnique({ where: { estudianteId_gestion: { estudianteId: estudiante.id, gestion } }, select: { cursoId: true } })
    : null;
  const programaciones = await db.materiaProgramada.findMany({
    where: { cursoId: inscripcion?.cursoId ?? estudiante.cursoId, gestion },
    select: { id: true, cursoId: true, gestion: true, materia: { select: { nombre: true } }, docente: { select: { usuario: { select: { activo: true } } } } },
    orderBy: { materia: { nombre: 'asc' } },
  });
  const visibles = programaciones.filter((p) => p.docente?.usuario?.activo !== false);
  const contextos = await Promise.all(visibles.map((p) => contextoCacheado(p, trimestre, db)));
  const materias = visibles.map((p, i) => {
    const ctx = contextos[i];
    const calculo = ctx ? calcularDesdeContexto(ctx, estudiante.id) : null;
    const a = ctx?.asistenciaPorEstudiante.get(estudiante.id);
    const asistio = a ? a.presentes + a.justificados + a.atrasos : 0;
    return {
      materia: p.materia.nombre,
      nota: Number.isInteger(calculo?.total) ? calculo.total : null,
      asistencia: a && a.total ? Math.round((asistio / a.total) * 100) : null,
      faltas: a ? a.ausentes : 0,
    };
  });
  return { gestion, trimestre, umbral: await umbralAprobacion(db), materias };
}

// ── PREPARAR: comprobación antes de enviar ───────────────────────────
async function prepararEnvio(n, db = prisma) {
  if (n.tipo === 'PRUEBA') return { destino: config.destinatarioPrueba(), estudiante: '', datos: n.datos || {} };
  if (n.tipo === 'CUENTA') return prepararCorreoCuenta(n, db);

  const estudiante = n.estudianteId
    ? await db.estudiante.findUnique({
      where: { id: n.estudianteId },
      select: { id: true, cursoId: true, emailTutor: true, usuario: { select: { nombre: true, activo: true } } },
    })
    : null;
  if (!estudiante) return { cancelar: 'El estudiante ya no existe' };
  if (!estudiante.usuario.activo) return { cancelar: 'El estudiante está desactivado' };
  if (!config.esEmailValido(estudiante.emailTutor)) return { cancelar: 'El estudiante no tiene un correo de tutor válido' };
  const base = { destino: estudiante.emailTutor.trim().toLowerCase(), estudiante: estudiante.usuario.nombre };
  const datos = { ...(n.datos || {}) };
  if (datos.manual) return { ...base, datos };
  // Transición de gestión (018): un aviso académico de una gestión ya finalizada no se envía
  const gestionAviso = Number.isInteger(n.gestion) ? n.gestion : (Number.isInteger(datos.gestion) ? datos.gestion : null);
  if (gestionAviso && (await estadoGestion(gestionAviso, db)) === 'FINALIZADA') {
    return { cancelar: `La gestión ${gestionAviso} está finalizada` };
  }

  switch (n.tipo) {
    case 'INASISTENCIA': {
      const faltas = await faltasDelDia(db, estudiante.id, datos.fecha);
      if (datos.complemento) {
        const actuales = new Set(faltas.map((f) => f.mp));
        const siguen = (datos.items || []).filter((i) => actuales.has(i.mp));
        if (!siguen.length) return { cancelar: 'Las faltas agregadas fueron corregidas antes del envío' };
        return { ...base, datos: { fecha: datos.fecha, complemento: true, items: siguen, materias: siguen.map((f) => f.materia), todas: faltas.map((f) => f.materia) } };
      }
      if (!faltas.length) return { cancelar: 'Las faltas de ese día fueron corregidas antes del envío' };
      return { ...base, datos: { fecha: datos.fecha, items: faltas, materias: faltas.map((f) => f.materia) } };
    }
    case 'CORRECCION_ASISTENCIA': {
      const vigentes = await faltasDelDia(db, estudiante.id, datos.fecha);
      return { ...base, datos: { ...datos, vigentes: vigentes.map((f) => f.materia) } };
    }
    case 'TAREA_NO_PRESENTADA': {
      const siguen = await db.calificacionCasilla.findMany({
        where: { estudianteId: estudiante.id, noPresentado: true, casillaId: { in: (datos.actividades || []).map((a) => a.casillaId) } },
        select: { casillaId: true },
      });
      const ids = new Set(siguen.map((s) => s.casillaId));
      const actividades = (datos.actividades || []).filter((a) => ids.has(a.casillaId));
      if (!actividades.length) return { cancelar: 'El docente ya no marca esas actividades como no presentadas' };
      return { ...base, datos: { ...datos, actividades } };
    }
    case 'BAJO_RENDIMIENTO': {
      const nota = await db.nota.findFirst({
        where: { estudianteId: estudiante.id, materiaProgramadaId: datos.materiaProgramadaId, trimestre: datos.trimestre },
        select: { total: true },
      });
      const umbral = await umbralAprobacion(db);
      if (!Number.isInteger(nota?.total)) return { cancelar: 'La nota volvió a quedar pendiente' };
      if (nota.total >= umbral) return { cancelar: 'La nota ya alcanza el mínimo de aprobación' };
      return { ...base, datos: { ...datos, total: nota.total, umbral } };
    }
    case 'RIESGO_ALTO': {
      if (!iaService.iaHabilitada()) return { cancelar: 'La predicción con IA está desactivada' };
      const ultima = await db.prediccionRiesgo.findFirst({
        where: { estudianteId: estudiante.id, trimestre: datos.trimestre, ...iaService.filtroModeloVigente() },
        orderBy: { generadoEn: 'desc' },
        select: { nivelRiesgo: true },
      });
      if (ultima?.nivelRiesgo !== 'RIESGO_ALTO') return { cancelar: 'La predicción más reciente ya no es Riesgo Alto' };
      return { ...base, datos };
    }
    case 'EXCESO_FALTAS':
      return { ...base, datos };
    case 'SEGUIMIENTO_MITAD':
    case 'SEGUIMIENTO_FIN':
      return { ...base, datos: await datosSeguimiento(db, estudiante, datos.gestion, datos.trimestre) };
    default:
      return { ...base, datos };
  }
}

// Correos al propio usuario: el código se guarda CIFRADO y se descifra solo para
// enviarlo; en el historial queda sin el código.
async function prepararCorreoCuenta(n, db) {
  const datos = { ...(n.datos || {}) };
  const { codigoCifrado, ...historial } = datos;
  const { tokenCifrado, ...sinToken } = historial;
  const vigente = (proposito) => db.codigoVerificacion.findFirst({
    where: { usuarioId: datos.usuarioId, proposito, usado: false, expiraEn: { gt: new Date() } }, select: { id: true },
  });
  if (datos.subtipo === 'CODIGO_CORREO') {
    if (!(await vigente('CAMBIO_CORREO')) || !codigoCifrado) return { cancelar: 'El código ya venció o fue reemplazado por otro' };
    return { destino: n.emailDestino, estudiante: datos.nombre, datos: { ...historial, codigo: descifrar(codigoCifrado) }, datosHistorial: historial };
  }
  if (datos.subtipo === 'INVITACION') {
    // El enlace se arma recién al enviar (el token nunca queda en el historial)
    if (!(await vigente('INVITACION')) || !tokenCifrado) return { cancelar: 'La invitación ya se usó, venció o fue reemplazada' };
    const enlace = `${urlFrontend()}/activar#token=${descifrar(tokenCifrado)}`;
    return { destino: n.emailDestino, estudiante: datos.nombre, datos: { ...sinToken, enlace }, datosHistorial: sinToken };
  }
  return { destino: n.emailDestino, estudiante: datos.nombre, datos: historial, datosHistorial: historial };
}

// ── EVENTOS ──────────────────────────────────────────────────────────
// Riesgo Alto: máximo uno por estudiante y trimestre (la clave lo garantiza)
async function avisarRiesgoAlto({ estudianteId, gestion, trimestre }, db = prisma) {
  const e = await db.estudiante.findUnique({ where: { id: estudianteId }, select: { emailTutor: true, usuario: { select: { nombre: true, activo: true } } } });
  if (!estudianteAvisable(e)) return { creada: false };
  return encolar({
    tipo: 'RIESGO_ALTO', estudianteId, emailDestino: e.emailTutor, estudiante: e.usuario.nombre,
    clave: `RIESGO_ALTO:${estudianteId}:${gestion}:${trimestre}`, datos: { gestion, trimestre },
  }, db);
}

// Exceso de faltas: uno por estudiante, materia y gestión
async function avisarExcesoFaltas({ estudianteId, materiaProgramadaId, gestion, materia, faltas, limite }, db = prisma) {
  const e = await db.estudiante.findUnique({ where: { id: estudianteId }, select: { emailTutor: true, usuario: { select: { nombre: true, activo: true } } } });
  if (!estudianteAvisable(e)) return { creada: false };
  return encolar({
    tipo: 'EXCESO_FALTAS', estudianteId, emailDestino: e.emailTutor, estudiante: e.usuario.nombre,
    clave: `EXCESO_FALTAS:${estudianteId}:${materiaProgramadaId}:${gestion}`,
    datos: { materiaProgramadaId, materia, faltas, limite },
  }, db);
}

// ── PLANIFICADOR ─────────────────────────────────────────────────────
const SELECT_FALTA = {
  estudianteId: true, fecha: true,
  estudiante: { select: { emailTutor: true, usuario: { select: { nombre: true, activo: true } } } },
};

// Faltas de días ANTERIORES a ayer registradas (o cambiadas a F) recientemente.
// Fuentes: la auditoría (registro manual, cambios P→F) y la fecha de creación de la fila.
async function faltasRegistradasTarde(db, hoy, ahora, periodos) {
  const desde = new Date(ahora.getTime() - DIAS_REGISTRO_TARDIO * DIA_MS);
  const minimo = sumarDias(hoy, -DIAS_ANTIGUEDAD_FALTA);
  const limite = sumarDias(hoy, -1); // hoy y ayer ya los cubre el resumen normal
  const valido = (dia) => dia >= minimo && dia < limite && esFechaLectiva(new Date(`${dia}T12:00:00Z`), periodos);

  const pares = new Map(); // «estudianteId:dia» → { estudianteId, dia }
  const agregar = (estudianteId, dia) => { if (estudianteId && valido(dia)) pares.set(`${estudianteId}:${dia}`, { estudianteId, dia }); };
  const auditadas = await db.auditoriaCambio.findMany({
    where: { entidad: 'ASISTENCIA', creadoEn: { gte: desde }, valorNuevo: { path: ['estado'], equals: 'AUSENTE' } },
    select: { estudianteId: true, valorNuevo: true },
  });
  for (const a of auditadas) agregar(a.estudianteId, String(a.valorNuevo?.fecha ?? '').slice(0, 10));
  const creadas = await db.asistencia.findMany({
    where: { estado: 'AUSENTE', creadoEn: { gte: desde }, fecha: { gte: new Date(`${minimo}T00:00:00.000Z`), lt: new Date(`${limite}T00:00:00.000Z`) } },
    select: { estudianteId: true, fecha: true },
  });
  for (const f of creadas) agregar(f.estudianteId, diaDe(f.fecha));
  if (!pares.size) return [];

  // Solo las que SIGUEN siendo falta hoy (si se corrigió, no se avisa)
  const vigentes = [];
  for (const { estudianteId, dia } of pares.values()) {
    const f = await db.asistencia.findFirst({ where: { estudianteId, estado: 'AUSENTE', fecha: rangoDia(dia), estudiante: { usuario: { activo: true } } }, select: SELECT_FALTA });
    if (f) vigentes.push({ ...f, dia });
  }
  return vigentes;
}

async function generarInasistencias(db, hoy, despuesDeHora, periodos, ahora = new Date()) {
  // Hoy (después de la hora del resumen) y ayer (por si el servidor estuvo apagado)
  const dias = [sumarDias(hoy, -1), ...(despuesDeHora ? [hoy] : [])].filter((d) => esFechaLectiva(new Date(`${d}T12:00:00Z`), periodos));
  const faltas = [];
  for (const dia of dias) {
    const delDia = await db.asistencia.findMany({
      where: { estado: 'AUSENTE', fecha: rangoDia(dia), estudiante: { usuario: { activo: true } } },
      select: SELECT_FALTA,
      distinct: ['estudianteId'],
    });
    faltas.push(...delDia.map((f) => ({ ...f, dia })));
  }
  // Registradas tarde: salen a la misma hora que el resumen del día
  if (despuesDeHora) faltas.push(...await faltasRegistradasTarde(db, hoy, ahora, periodos));

  let creadas = 0;
  for (const f of faltas) {
    if (!estudianteAvisable(f.estudiante)) continue;
    // La clave única garantiza un solo correo por estudiante y día (aunque esté enviado o cancelado)
    const r = await encolar({
      tipo: 'INASISTENCIA', estudianteId: f.estudianteId, emailDestino: f.estudiante.emailTutor, estudiante: f.estudiante.usuario.nombre,
      clave: `INASISTENCIA:${f.estudianteId}:${f.dia}`, datos: { fecha: f.dia },
    }, db);
    if (r.creada) creadas += 1;
  }
  return creadas;
}

// Estados de un aviso que ya cuenta como «avisado» (enviado o por enviarse)
const VIGENTES = ['ENVIADO', 'PENDIENTE', 'PROCESANDO', 'REPROGRAMADO'];

async function generarComplementos(db, ahora) {
  const desde = new Date(ahora.getTime() - DIAS_CORRECCION * DIA_MS);
  // Días cuyo aviso ORIGINAL ya se envió (si sigue en cola, se arma con todas las faltas al enviarse)
  const originales = await db.notificacion.findMany({
    where: { tipo: 'INASISTENCIA', estadoEnvio: 'ENVIADO', enviadoEn: { gte: desde } },
    select: { clave: true, estudianteId: true, datos: true, estudiante: { select: { emailTutor: true, usuario: { select: { nombre: true, activo: true } } } } },
  });
  let creadas = 0;
  for (const n of originales) {
    const base = `INASISTENCIA:${n.estudianteId}:${n.datos?.fecha}`;
    if (n.clave !== base || !n.datos?.fecha || !estudianteAvisable(n.estudiante)) continue; // solo el original de cada día
    if (!(n.datos.items || []).length) continue; // sin el detalle de lo avisado no se puede evitar repetir
    const actuales = await faltasDelDia(db, n.estudianteId, n.datos.fecha);
    if (!actuales.length) continue;
    // Todo lo avisado ese día: el original y los complementos enviados o por enviarse
    const avisos = await db.notificacion.findMany({
      where: { tipo: 'INASISTENCIA', estudianteId: n.estudianteId, clave: { startsWith: base }, estadoEnvio: { in: VIGENTES } },
      select: { datos: true },
    });
    const avisadas = new Set(avisos.flatMap((a) => (a.datos?.items || []).map((i) => i.mp)));
    const nuevas = actuales.filter((f) => !avisadas.has(f.mp));
    if (!nuevas.length) continue;
    const r = await encolar({
      tipo: 'INASISTENCIA', estudianteId: n.estudianteId, emailDestino: n.estudiante.emailTutor, estudiante: n.estudiante.usuario.nombre,
      clave: `${base}:+${nuevas.map((f) => f.mp).sort().join(',')}`,
      datos: { fecha: n.datos.fecha, complemento: true, items: nuevas, materias: nuevas.map((f) => f.materia), todas: actuales.map((f) => f.materia) },
    }, db);
    if (r.creada) creadas += 1;
  }
  return creadas;
}

async function generarCorrecciones(db, ahora) {
  const enviadas = await db.notificacion.findMany({
    where: { tipo: 'INASISTENCIA', estadoEnvio: 'ENVIADO', enviadoEn: { gte: new Date(ahora.getTime() - DIAS_CORRECCION * DIA_MS) } },
    select: { estudianteId: true, datos: true, emailDestino: true, estudiante: { select: { emailTutor: true, usuario: { select: { nombre: true, activo: true } } } } },
  });
  let creadas = 0;
  for (const n of enviadas) {
    const avisadas = n.datos?.items || [];
    if (!avisadas.length || !estudianteAvisable(n.estudiante)) continue;
    const actuales = new Set((await faltasDelDia(db, n.estudianteId, n.datos.fecha)).map((f) => f.mp));
    const corregidas = avisadas.filter((a) => !actuales.has(a.mp));
    if (!corregidas.length) continue;
    const r = await encolar({
      tipo: 'CORRECCION_ASISTENCIA', estudianteId: n.estudianteId, emailDestino: n.estudiante.emailTutor, estudiante: n.estudiante.usuario.nombre,
      clave: `CORRECCION_ASISTENCIA:${n.estudianteId}:${n.datos.fecha}:${corregidas.map((c) => c.mp).sort().join(',')}`,
      datos: { fecha: n.datos.fecha, corregidas: corregidas.map((c) => c.materia) },
    }, db);
    if (r.creada) creadas += 1;
  }
  return creadas;
}

async function generarNoPresentadas(db, hoy, activo) {
  const desde = new Date(`${sumarDias(hoy, -2)}T00:00:00.000Z`);
  const marcas = await db.calificacionCasilla.findMany({
    where: {
      noPresentado: true,
      actualizadoEn: { gte: desde },
      casilla: { trimestre: activo.trimestre, materiaProgramada: { gestion: activo.gestion } },
      estudiante: { usuario: { activo: true } },
    },
    select: {
      casillaId: true, estudianteId: true, actualizadoEn: true,
      casilla: { select: { nombre: true, orden: true, dimension: true, materiaProgramada: { select: { materia: { select: { nombre: true } } } } } },
      estudiante: { select: { emailTutor: true, usuario: { select: { nombre: true, activo: true } } } },
    },
  });
  if (!marcas.length) return 0;
  // Casillas ya avisadas (en avisos no cancelados) para no repetir
  const previas = await db.notificacion.findMany({
    where: { tipo: 'TAREA_NO_PRESENTADA', estadoEnvio: { not: 'CANCELADO' }, estudianteId: { in: [...new Set(marcas.map((m) => m.estudianteId))] } },
    select: { estudianteId: true, datos: true },
  });
  const avisadas = new Set(previas.flatMap((p) => (p.datos?.actividades || []).map((a) => `${p.estudianteId}|${a.casillaId}`)));
  const porEstudiante = new Map();
  for (const m of marcas) {
    if (avisadas.has(`${m.estudianteId}|${m.casillaId}`) || !estudianteAvisable(m.estudiante)) continue;
    if (!porEstudiante.has(m.estudianteId)) porEstudiante.set(m.estudianteId, { e: m.estudiante, actividades: [] });
    porEstudiante.get(m.estudianteId).actividades.push({
      casillaId: m.casillaId, actividad: nombreActividad(m.casilla), materia: m.casilla.materiaProgramada.materia.nombre, fecha: diaDe(m.actualizadoEn),
    });
  }
  let creadas = 0;
  for (const [estudianteId, { e, actividades }] of porEstudiante) {
    const r = await encolar({
      tipo: 'TAREA_NO_PRESENTADA', estudianteId, emailDestino: e.emailTutor, estudiante: e.usuario.nombre,
      clave: `TAREA_NO_PRESENTADA:${estudianteId}:${actividades.map((a) => a.casillaId).sort().join(',')}`,
      datos: { trimestre: activo.trimestre, actividades },
    }, db);
    if (r.creada) creadas += 1;
  }
  return creadas;
}

async function generarBajoRendimiento(db, activo) {
  const umbral = await umbralAprobacion(db);
  const notas = await db.nota.findMany({
    where: {
      trimestre: activo.trimestre, total: { not: null, lt: umbral },
      materiaProgramada: { gestion: activo.gestion },
      estudiante: { usuario: { activo: true } },
    },
    select: {
      estudianteId: true, materiaProgramadaId: true, total: true,
      materiaProgramada: { select: { materia: { select: { nombre: true } } } },
      estudiante: { select: { emailTutor: true, usuario: { select: { nombre: true, activo: true } } } },
    },
  });
  let creadas = 0;
  for (const n of notas) {
    if (!estudianteAvisable(n.estudiante)) continue;
    const r = await encolar({
      tipo: 'BAJO_RENDIMIENTO', estudianteId: n.estudianteId, emailDestino: n.estudiante.emailTutor, estudiante: n.estudiante.usuario.nombre,
      clave: `BAJO_RENDIMIENTO:${n.estudianteId}:${n.materiaProgramadaId}:${activo.gestion}:${activo.trimestre}`,
      datos: { materiaProgramadaId: n.materiaProgramadaId, materia: n.materiaProgramada.materia.nombre, gestion: activo.gestion, trimestre: activo.trimestre, total: n.total, umbral },
    }, db);
    if (r.creada) creadas += 1;
  }
  return creadas;
}

// Mitad: día medio del trimestre (y hasta 3 días después). Fin: último día (y hasta 3 días después).
function momentoSeguimiento(hoy, periodo) {
  const inicio = diaDe(periodo.fechaInicio);
  const fin = diaDe(periodo.fechaFin);
  const duracion = Math.round((new Date(`${fin}T12:00:00Z`) - new Date(`${inicio}T12:00:00Z`)) / DIA_MS);
  const mitad = sumarDias(inicio, Math.floor(duracion / 2));
  if (hoy >= mitad && hoy <= sumarDias(mitad, 3) && hoy < fin) return 'SEGUIMIENTO_MITAD';
  if (hoy >= fin && hoy <= sumarDias(fin, 3)) return 'SEGUIMIENTO_FIN';
  return null;
}

async function generarSeguimientos(db, hoy, despuesDeHora) {
  if (!despuesDeHora) return 0;
  const gestion = Number(hoy.slice(0, 4));
  // Solo en una gestión ACTIVA (018): nunca durante la transición entre gestiones
  if ((await estadoGestion(gestion, db)) !== 'ACTIVA') return 0;
  const periodos = await db.periodoTrimestral.findMany({ where: { gestion } });
  let creadas = 0;
  for (const p of periodos) {
    const tipo = momentoSeguimiento(hoy, p);
    if (!tipo) continue;
    const estudiantes = await db.estudiante.findMany({
      // Inscritos y cursando esa gestión (no egresados ni reprobados pendientes)
      where: { usuario: { activo: true }, inscripciones: { some: { gestion, estado: 'CURSANDO', curso: { horarios: { some: { gestion } } } } } },
      select: { id: true, emailTutor: true, usuario: { select: { nombre: true, activo: true } } },
    });
    for (const e of estudiantes) {
      if (!estudianteAvisable(e)) continue;
      const r = await encolar({
        tipo, estudianteId: e.id, emailDestino: e.emailTutor, estudiante: e.usuario.nombre,
        clave: `${tipo}:${e.id}:${gestion}:${p.trimestre}`, datos: { gestion, trimestre: p.trimestre },
      }, db);
      if (r.creada) creadas += 1;
    }
  }
  return creadas;
}

let ultimaPlanificacion = 0;
async function planificar({ db = prisma, ahora = new Date(), forzar = false } = {}) {
  if (config.modo() === 'desactivado') return null;
  if (!forzar && Date.now() - ultimaPlanificacion < CADA_PLANIFICACION_MS) return null;
  ultimaPlanificacion = Date.now();
  const hoy = hoyLaPaz();
  const despuesDeHora = horaLaPaz(ahora) >= config.horaResumen();
  const [activo, periodos] = await Promise.all([periodoActivo(db), periodosLectivos(db)]);
  const r = {};
  const tarea = async (nombre, fn) => {
    try { r[nombre] = await fn(); } catch (error) { r[nombre] = 'error'; console.error(`Planificador de correos (${nombre}):`, error.message); }
  };
  await tarea('inasistencias', () => generarInasistencias(db, hoy, despuesDeHora, periodos, ahora));
  await tarea('correcciones', () => generarCorrecciones(db, ahora));
  // Faltas agregadas a un día ya avisado: a la misma hora que el resumen (14:00)
  if (despuesDeHora) await tarea('complementos', () => generarComplementos(db, ahora));
  if (activo && despuesDeHora) {
    await tarea('noPresentadas', () => generarNoPresentadas(db, hoy, activo));
    await tarea('bajoRendimiento', () => generarBajoRendimiento(db, activo));
  }
  await tarea('seguimientos', () => generarSeguimientos(db, hoy, despuesDeHora));
  return r;
}

module.exports = {
  prepararEnvio, planificar, avisarRiesgoAlto, avisarExcesoFaltas,
  _internos: { momentoSeguimiento, faltasDelDia, sumarDias, horaLaPaz, nombreActividad, faltasRegistradasTarde, generarInasistencias, generarComplementos },
};
