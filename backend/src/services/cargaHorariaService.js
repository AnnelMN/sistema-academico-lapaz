// Carga horaria docente (prisma/sql/017). Las funciones reciben el cliente de
// Prisma (`db`) para poder probarlas sin la BD.
//
// Conceptos (no confundirlos):
// - Carga CURRICULAR: períodos por semana que recibe CADA PARALELO de un grado en
//   una materia (cargas_curriculares; si falta, materias.cargaHoraria). Nunca se
//   suma de 1.º a 6.º: un docente puede tener varios paralelos.
// - Carga PROGRAMADA del docente: suma de los períodos de SUS bloques de horario
//   (todas sus asignaciones de la gestión, en todos los cursos y paralelos).
// - Carga AUTORIZADA: suma de sus designaciones vigentes (ítem, interino…) en h/mes.
// - Disponible = autorizada − programada.
// - Conversión: 1 período (40 o 35 min) = 1 hora pedagógica;
//   horas/mes = períodos/semana × semanasPorMes (4: mes de lunes a viernes).
// Los límites (72 reglamentarias, 160 máximas) son CONFIGURABLES por gestión
// (parametros_carga) y un exceso NUNCA bloquea: solo genera alertas.

const { randomUUID } = require('crypto');
const { registrarCambios } = require('./auditoriaService');
const { nivelesDe } = require('./materiaService');

const TIPOS = Object.freeze({
  ITEM: 'Ítem (titular)',
  INTERINO: 'Interino',
  CONTRATO: 'Contrato / horas de la U.E.',
  OTRO: 'Otro',
});
const NIVELES = [1, 2, 3, 4, 5, 6];
const MAX_HORAS = 400;
const MAX_PERIODOS_CURRICULARES = 40;
const MAX_DESIGNACIONES = 5;
// 020: tras guardar, la carga curricular queda consolidada (solo lectura); EDITAR la abre por este tiempo
const MINUTOS_EDICION = 30;

const PARAMETROS_POR_DEFECTO = Object.freeze({
  horasReglamentarias: 72,
  horasMaximas: 160,
  semanasPorMes: 4,
  normaReferencia: 'DS 23968 (72 h/mes reglamentarias, hasta 160 h/mes)',
  vigenciaVerificada: false,
  observacion: null,
});

class ErrorCarga extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

const esId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64;
const entero = (v) => {
  const t = String(v ?? '').trim();
  return /^\d+$/.test(t) ? Number(t) : NaN;
};
const texto = (v, max) => {
  if (v === undefined || v === null) return null;
  const t = String(v).trim().replace(/\s+/g, ' ');
  if (!t) return null;
  if (t.length > max) throw new ErrorCarga(400, `El texto «${t.slice(0, 30)}…» es demasiado largo (máximo ${max} caracteres).`);
  return t;
};
const nombreCurso = (c) => `${c.nivel}° ${c.paralelo}`;

// Fecha de hoy en La Paz (AAAA-MM-DD) y de un campo @db.Date
const hoyLaPaz = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date());
const fechaISO = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d ?? '').slice(0, 10));
const esFecha = (t) => typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(`${t}T00:00:00Z`));

// ── Cálculo puro ──────────────────────────────────────────────────────────

const horasMes = (periodosSemana, semanasPorMes) => periodosSemana * semanasPorMes;
const sumaPeriodos = (bloques = []) => bloques.reduce((s, b) => s + (b.cantidad || 0), 0);

// Excepción vigente hoy (no anulada y dentro de sus fechas); la de mayor máximo
function excepcionVigente(excepciones = [], hoy = hoyLaPaz()) {
  return excepciones
    .filter((e) => !e.anuladaEn && fechaISO(e.desde) <= hoy && hoy <= fechaISO(e.hasta))
    .sort((a, b) => b.horasMaximas - a.horasMaximas)[0] ?? null;
}

/**
 * Evalúa la carga de un docente. No bloquea nada: devuelve estado y alertas.
 * estado: SIN_AUTORIZADA | DENTRO | COMPLETA | EXCEDE_CON_EXCEPCION | EXCEDE_AUTORIZADA | EXCEDE_MAXIMO
 * alertas: [{ tipo, nivel: 'info' | 'aviso' | 'peligro', mensaje }]
 */
function evaluarCarga({ periodosSemana, autorizadaMes, parametros = PARAMETROS_POR_DEFECTO, excepcion = null }) {
  const p = { ...PARAMETROS_POR_DEFECTO, ...parametros };
  const programadaMes = horasMes(periodosSemana, p.semanasPorMes);
  const autorizada = Number.isInteger(autorizadaMes) && autorizadaMes > 0 ? autorizadaMes : null;
  const maximoMes = excepcion ? excepcion.horasMaximas : p.horasMaximas;
  const alertas = [];
  let estado;

  if (programadaMes > maximoMes) {
    estado = 'EXCEDE_MAXIMO';
    alertas.push({
      tipo: 'EXCEDE_MAXIMO',
      nivel: 'peligro',
      mensaje: excepcion
        ? `Programadas ${programadaMes} h/mes: supera el máximo autorizado por excepción (${maximoMes} h/mes).`
        : `Programadas ${programadaMes} h/mes: supera el máximo de ${maximoMes} h/mes configurado para la gestión.`,
    });
  } else if (autorizada === null) {
    estado = 'SIN_AUTORIZADA';
    if (programadaMes > 0) {
      alertas.push({ tipo: 'SIN_AUTORIZADA', nivel: 'aviso', mensaje: 'El docente no tiene carga autorizada registrada: el Director puede registrarla en Usuarios.' });
    }
  } else if (programadaMes > autorizada) {
    if (excepcion) {
      estado = 'EXCEDE_CON_EXCEPCION';
      alertas.push({
        tipo: 'EXCEDE_CON_EXCEPCION',
        nivel: 'info',
        mensaje: `Programadas ${programadaMes} h/mes, más que su carga autorizada (${autorizada} h/mes), con una excepción autorizada hasta ${maximoMes} h/mes.`,
      });
    } else {
      estado = 'EXCEDE_AUTORIZADA';
      alertas.push({
        tipo: 'EXCEDE_AUTORIZADA',
        nivel: 'peligro',
        mensaje: `Programadas ${programadaMes} h/mes: supera su carga autorizada (${autorizada} h/mes) en ${programadaMes - autorizada} h/mes.`,
      });
    }
  } else {
    estado = programadaMes === autorizada ? 'COMPLETA' : 'DENTRO';
  }

  return {
    programadaSemana: periodosSemana,
    programadaMes,
    autorizadaMes: autorizada,
    disponibleMes: autorizada === null ? null : autorizada - programadaMes,
    maximoMes,
    reglamentariasMes: p.horasReglamentarias,
    estado,
    alertas,
  };
}

// Pendiente de una asignación respecto de su carga curricular (en períodos/semana)
function evaluarAsignacion({ requeridos, programados }) {
  if (requeridos === null || requeridos === undefined) return { requeridos: null, programados, pendientes: null, estado: 'SIN_CURRICULAR' };
  const pendientes = requeridos - programados;
  return {
    requeridos,
    programados,
    pendientes,
    estado: pendientes > 0 ? 'PENDIENTE' : pendientes === 0 ? 'COMPLETA' : 'EXCEDE',
  };
}

// ── Lecturas ──────────────────────────────────────────────────────────────

async function obtenerParametros(db, gestion) {
  const fila = await db.parametroCarga.findUnique({ where: { gestion } });
  return fila
    ? { ...fila, configurado: true }
    : { gestion, ...PARAMETROS_POR_DEFECTO, configurado: false };
}

// Mapa «materiaId:nivel» → períodos/semana de la gestión (con el valor base de
// la materia cuando no hay fila para ese grado y gestión)
async function mapaCurricular(db, gestion) {
  const filas = await db.cargaCurricular.findMany({ where: { gestion } });
  const materias = await db.materia.findMany({ select: { id: true, nivel: true, niveles: true, cargaHoraria: true } });
  const mapa = new Map();
  for (const m of materias) for (const n of nivelesDe(m)) mapa.set(`${m.id}:${n}`, { periodos: m.cargaHoraria, base: true });
  for (const f of filas) mapa.set(`${f.materiaId}:${f.nivel}`, { periodos: f.periodosSemana, base: false });
  return mapa;
}

const SELECT_ASIGNACION = {
  id: true,
  materia: { select: { id: true, nombre: true } },
  curso: { select: { id: true, nivel: true, paralelo: true } },
  bloques: { select: { cantidad: true } },
};

/**
 * Resumen de carga de los docentes de la gestión.
 * opciones: { docenteIds?, incluirInactivos?, incluirItem? (solo Director), detalle? }
 */
async function resumenDocentes(db, gestion, opciones = {}) {
  const { docenteIds, incluirInactivos = false, incluirItem = false, detalle = true } = opciones;
  const where = { usuario: { rol: 'PROFESOR', ...(incluirInactivos ? {} : { activo: true }) } };
  if (docenteIds) where.id = { in: docenteIds };

  const parametros = await obtenerParametros(db, gestion);
  const curricular = await mapaCurricular(db, gestion);
  const docentes = await db.docente.findMany({
      where,
      select: {
        id: true,
        especialidad: true,
        usuario: { select: { nombre: true, activo: true } },
        cargas: { where: { gestion, vigenteHasta: null }, orderBy: { vigenteDesde: 'asc' } },
        excepciones: { where: { gestion, anuladaEn: null } },
        materias: { where: { gestion }, select: SELECT_ASIGNACION },
      },
    });

  const hoy = hoyLaPaz();
  const resultado = docentes.map((d) => {
    const asignaciones = d.materias
      .map((a) => {
        const programados = sumaPeriodos(a.bloques);
        const req = curricular.get(`${a.materia.id}:${a.curso.nivel}`);
        return {
          asignacionId: a.id,
          materia: a.materia,
          curso: a.curso,
          ...evaluarAsignacion({ requeridos: req ? req.periodos : null, programados }),
        };
      })
      .sort((x, y) => x.curso.nivel - y.curso.nivel || x.curso.paralelo.localeCompare(y.curso.paralelo) || x.materia.nombre.localeCompare(y.materia.nombre));
    const periodosSemana = asignaciones.reduce((s, a) => s + a.programados, 0);
    const autorizadaMes = d.cargas.length ? d.cargas.reduce((s, c) => s + c.horasMes, 0) : null;
    const excepcion = excepcionVigente(d.excepciones, hoy);
    const carga = evaluarCarga({ periodosSemana, autorizadaMes, parametros, excepcion });

    const pendientes = asignaciones.filter((a) => a.estado === 'PENDIENTE');
    if (pendientes.length) {
      const total = pendientes.reduce((s, a) => s + a.pendientes, 0);
      carga.alertas.push({
        tipo: 'PERIODOS_PENDIENTES',
        nivel: 'aviso',
        mensaje: `Faltan ${total} período(s) por semana para completar la carga curricular de ${pendientes.length} asignación(es).`,
      });
    }

    return {
      docenteId: d.id,
      nombre: d.usuario.nombre,
      activo: d.usuario.activo,
      especialidad: d.especialidad,
      designaciones: d.cargas.map((c) => ({
        id: c.id,
        tipo: c.tipo,
        tipoTexto: TIPOS[c.tipo] ?? c.tipo,
        horasMes: c.horasMes,
        ...(incluirItem ? { numeroItem: c.numeroItem, observacion: c.observacion } : {}),
        vigenteDesde: c.vigenteDesde,
      })),
      excepcion: excepcion ? { id: excepcion.id, horasMaximas: excepcion.horasMaximas, hasta: fechaISO(excepcion.hasta) } : null,
      ...carga,
      ...(detalle ? { asignaciones } : { asignaciones: asignaciones.length }),
    };
  });

  return {
    gestion,
    parametros: publicarParametros(parametros),
    docentes: resultado.sort((a, b) => a.nombre.localeCompare(b.nombre)),
  };
}

// Estado de la carga curricular de la gestión (020). `bloqueada`: no se puede modificar ahora.
function estadoCurricular(p, ahora = new Date()) {
  const consolidada = Boolean(p?.curricularConsolidada);
  const hasta = p?.curricularEdicionHasta ? new Date(p.curricularEdicionHasta) : null;
  const edicionAbierta = consolidada && hasta !== null && hasta > ahora;
  return {
    consolidada,
    bloqueada: consolidada && !edicionAbierta,
    edicionHasta: edicionAbierta ? hasta : null,
    consolidadaEn: p?.curricularConsolidadaEn ?? null,
  };
}

const MENSAJE_CONSOLIDADA = (gestion) => `La carga curricular de ${gestion} ya está guardada y consolidada: es de solo lectura. `
  + 'Para cambiarla, el Director debe presionar EDITAR en Ajustes → Carga horaria.';

const publicarParametros = (p) => ({
  gestion: p.gestion,
  horasReglamentarias: p.horasReglamentarias,
  horasMaximas: p.horasMaximas,
  semanasPorMes: p.semanasPorMes,
  normaReferencia: p.normaReferencia ?? null,
  vigenciaVerificada: Boolean(p.vigenciaVerificada),
  observacion: p.observacion ?? null,
  configurado: Boolean(p.configurado),
  actualizadoEn: p.actualizadoEn ?? null,
  curricular: estadoCurricular(p),
});

async function resumenDocente(db, docenteId, gestion, opciones = {}) {
  const r = await resumenDocentes(db, gestion, { ...opciones, docenteIds: [docenteId], incluirInactivos: true });
  return r.docentes[0] ? { parametros: r.parametros, gestion, ...r.docentes[0] } : null;
}

// Carga curricular de un curso: por cada materia habilitada para su grado, cuántos
// períodos requiere y cuántos ya tiene en el horario (solo docentes activos)
async function pendientesCurso(db, curso, gestion) {
  const curricular = await mapaCurricular(db, gestion);
  const materias = await db.materia.findMany({ select: { id: true, nombre: true, nivel: true, niveles: true } });
  const asignaciones = await db.materiaProgramada.findMany({
    where: { cursoId: curso.id, gestion, docente: { usuario: { activo: true } } },
    select: { materiaId: true, bloques: { select: { cantidad: true } }, docente: { select: { id: true, usuario: { select: { nombre: true } } } } },
  });
  return materias
    .filter((m) => nivelesDe(m).includes(curso.nivel))
    .map((m) => {
      const propias = asignaciones.filter((a) => a.materiaId === m.id);
      const programados = propias.reduce((s, a) => s + sumaPeriodos(a.bloques), 0);
      const req = curricular.get(`${m.id}:${curso.nivel}`);
      return {
        materia: { id: m.id, nombre: m.nombre },
        docente: propias[0] ? { id: propias[0].docente.id, nombre: propias[0].docente.usuario.nombre } : null,
        valorBase: req ? req.base : true,
        ...evaluarAsignacion({ requeridos: req ? req.periodos : null, programados }),
      };
    })
    .sort((a, b) => a.materia.nombre.localeCompare(b.materia.nombre));
}

// Alertas tras guardar un bloque: carga del docente + carga curricular de la asignación
async function alertasTrasBloque(db, { docenteId, asignacionId, gestion }) {
  const r = await resumenDocente(db, docenteId, gestion);
  if (!r) return [];
  const alertas = r.alertas.filter((a) => a.tipo !== 'PERIODOS_PENDIENTES');
  const a = Array.isArray(r.asignaciones) ? r.asignaciones.find((x) => x.asignacionId === asignacionId) : null;
  if (a && a.estado === 'EXCEDE') {
    alertas.push({
      tipo: 'EXCEDE_CURRICULAR',
      nivel: 'aviso',
      mensaje: `${a.materia.nombre} en ${nombreCurso(a.curso)} tiene ${a.programados} períodos por semana; su carga curricular es ${a.requeridos}.`,
    });
  }
  return alertas.map((x) => ({ ...x, docente: r.nombre }));
}

// ── Ajustes del Director ──────────────────────────────────────────────────

async function datosAjustes(db, gestion) {
  const parametros = await obtenerParametros(db, gestion);
  const filas = await db.cargaCurricular.findMany({ where: { gestion } });
  const materias = await db.materia.findMany({ orderBy: { nombre: 'asc' }, select: { id: true, nombre: true, nivel: true, niveles: true, cargaHoraria: true } });
  const excepciones = await db.excepcionCarga.findMany({
    where: { gestion },
    orderBy: { creadoEn: 'desc' },
    include: { docente: { select: { usuario: { select: { nombre: true } } } } },
  });
  const gestionesCurr = await db.cargaCurricular.findMany({ distinct: ['gestion'], select: { gestion: true } });
  const gestionesParam = await db.parametroCarga.findMany({ select: { gestion: true } });
  const hoy = hoyLaPaz();
  return {
    gestion,
    gestiones: [...new Set([gestion, ...gestionesCurr.map((g) => g.gestion), ...gestionesParam.map((g) => g.gestion)])].sort((a, b) => b - a),
    parametros: publicarParametros(parametros),
    materias: materias.map((m) => {
      const niveles = nivelesDe(m);
      return {
        id: m.id,
        nombre: m.nombre,
        niveles,
        cargaBase: m.cargaHoraria,
        porNivel: Object.fromEntries(niveles.map((n) => {
          const f = filas.find((x) => x.materiaId === m.id && x.nivel === n);
          return [n, f ? { periodosSemana: f.periodosSemana, normaReferencia: f.normaReferencia, base: false } : { periodosSemana: m.cargaHoraria, normaReferencia: null, base: true }];
        })),
      };
    }),
    excepciones: excepciones.map((e) => ({
      id: e.id,
      docenteId: e.docenteId,
      docente: e.docente.usuario.nombre,
      horasMaximas: e.horasMaximas,
      motivo: e.motivo,
      documento: e.documento,
      desde: fechaISO(e.desde),
      hasta: fechaISO(e.hasta),
      creadoEn: e.creadoEn,
      anulada: Boolean(e.anuladaEn),
      vigente: !e.anuladaEn && fechaISO(e.desde) <= hoy && hoy <= fechaISO(e.hasta),
    })),
  };
}

const auditar = (db, usuarioId, accion, entidadId, valorAnterior, valorNuevo) => registrarCambios(db, [{
  entidad: 'CARGA_HORARIA', accion, entidadId, usuarioId, valorAnterior, valorNuevo,
}]);

const validarGestion = (g) => {
  const gestion = entero(g);
  if (!(gestion >= 2020 && gestion <= 2100)) throw new ErrorCarga(400, 'La gestión no es válida.');
  return gestion;
};

function validarParametros(body = {}) {
  const horasReglamentarias = entero(body.horasReglamentarias);
  const horasMaximas = entero(body.horasMaximas);
  const semanasPorMes = entero(body.semanasPorMes);
  if (!(horasReglamentarias >= 1 && horasReglamentarias <= MAX_HORAS)) throw new ErrorCarga(400, `Las horas reglamentarias deben ser un entero de 1 a ${MAX_HORAS}.`);
  if (!(horasMaximas >= 1 && horasMaximas <= MAX_HORAS)) throw new ErrorCarga(400, `Las horas máximas deben ser un entero de 1 a ${MAX_HORAS}.`);
  if (horasMaximas < horasReglamentarias) throw new ErrorCarga(400, 'Las horas máximas no pueden ser menores que las reglamentarias.');
  if (!(semanasPorMes >= 1 && semanasPorMes <= 5)) throw new ErrorCarga(400, 'Las semanas por mes deben ser de 1 a 5.');
  return {
    horasReglamentarias,
    horasMaximas,
    semanasPorMes,
    normaReferencia: texto(body.normaReferencia, 200),
    vigenciaVerificada: body.vigenciaVerificada === true,
    observacion: texto(body.observacion, 500),
  };
}

async function guardarParametros(db, gestionEntrada, body, usuarioId) {
  const gestion = validarGestion(gestionEntrada);
  const datos = validarParametros(body);
  const anterior = await db.parametroCarga.findUnique({ where: { gestion } });
  const guardado = await db.parametroCarga.upsert({
    where: { gestion },
    create: { gestion, ...datos, actualizadoPorId: usuarioId },
    update: { ...datos, actualizadoPorId: usuarioId },
  });
  const limpiar = (p) => (p ? { gestion: p.gestion, horasReglamentarias: p.horasReglamentarias, horasMaximas: p.horasMaximas, semanasPorMes: p.semanasPorMes, normaReferencia: p.normaReferencia, vigenciaVerificada: p.vigenciaVerificada } : null);
  await auditar(db, usuarioId, anterior ? 'MODIFICAR' : 'CREAR', `parametros:${gestion}`, limpiar(anterior), { tipo: 'PARAMETROS', ...limpiar(guardado) });
  return publicarParametros({ ...guardado, configurado: true });
}

// valores: [{ materiaId, nivel, periodosSemana }]; solo guarda los que cambian
// Al terminar, la carga curricular de la gestión queda CONSOLIDADA (solo lectura, 020).
// Con la gestión consolidada y sin EDITAR, se rechaza (también lo impide la BD).
// `valores` vacío solo consolida (confirma los valores ya guardados).
async function guardarCurricular(db, gestionEntrada, valores, normaEntrada, usuarioId) {
  const gestion = validarGestion(gestionEntrada);
  if (!Array.isArray(valores) || valores.length > 400) throw new ErrorCarga(400, 'No hay valores para guardar.');
  const parametros = await obtenerParametros(db, gestion);
  if (estadoCurricular(parametros).bloqueada) throw new ErrorCarga(409, MENSAJE_CONSOLIDADA(gestion));
  const normaReferencia = texto(normaEntrada, 200);
  const materias = await db.materia.findMany({ select: { id: true, nombre: true, nivel: true, niveles: true, cargaHoraria: true } });
  const porId = new Map(materias.map((m) => [m.id, m]));
  const limpios = valores.map((v) => {
    const m = esId(v?.materiaId) ? porId.get(v.materiaId) : null;
    if (!m) throw new ErrorCarga(400, 'Alguna materia ya no existe. Actualiza la página.');
    const nivel = entero(v.nivel);
    if (!NIVELES.includes(nivel) || !nivelesDe(m).includes(nivel)) throw new ErrorCarga(400, `${m.nombre} no está habilitada para ${v.nivel}°.`);
    const periodosSemana = entero(v.periodosSemana);
    if (!(periodosSemana >= 0 && periodosSemana <= MAX_PERIODOS_CURRICULARES)) {
      throw new ErrorCarga(400, `${m.nombre} ${nivel}°: los períodos por semana deben ser un entero de 0 a ${MAX_PERIODOS_CURRICULARES}.`);
    }
    return { materia: m, nivel, periodosSemana };
  });

  // Pocas consultas agrupadas (no 2 por fila): con ~70 filas y la latencia del pooler,
  // una consulta por fila superaba el límite de 5 s de la transacción.
  const actuales = await db.cargaCurricular.findMany({ where: { gestion } });
  const porClave = new Map(actuales.map((x) => [`${x.materiaId}:${x.nivel}`, x]));
  const nuevas = [];
  const porValor = new Map(); // periodosSemana → ids de filas existentes que cambian
  const soloNorma = [];
  const cambios = [];
  for (const v of limpios) {
    const f = porClave.get(`${v.materia.id}:${v.nivel}`);
    const detalle = { tipo: 'CURRICULAR', materia: v.materia.nombre, nivel: v.nivel, gestion, periodosSemana: v.periodosSemana };
    if (!f) {
      const id = randomUUID();
      nuevas.push({ id, materiaId: v.materia.id, nivel: v.nivel, gestion, periodosSemana: v.periodosSemana, normaReferencia });
      cambios.push({ entidad: 'CARGA_HORARIA', accion: 'CREAR', entidadId: id, usuarioId, valorAnterior: null, valorNuevo: detalle });
      porClave.set(`${v.materia.id}:${v.nivel}`, { ...nuevas.at(-1) }); // por si viene repetida
    } else if (f.periodosSemana !== v.periodosSemana) {
      if (!porValor.has(v.periodosSemana)) porValor.set(v.periodosSemana, []);
      porValor.get(v.periodosSemana).push(f.id);
      cambios.push({ entidad: 'CARGA_HORARIA', accion: 'MODIFICAR', entidadId: f.id, usuarioId, valorAnterior: { periodosSemana: f.periodosSemana }, valorNuevo: detalle });
      f.periodosSemana = v.periodosSemana;
    } else if (normaReferencia !== null && f.normaReferencia !== normaReferencia) {
      soloNorma.push(f.id);
    }
  }
  const conNorma = normaReferencia !== null ? { normaReferencia } : {};
  if (nuevas.length) await db.cargaCurricular.createMany({ data: nuevas, skipDuplicates: true });
  for (const [periodosSemana, ids] of porValor) {
    await db.cargaCurricular.updateMany({ where: { id: { in: ids } }, data: { periodosSemana, ...conNorma } });
  }
  if (soloNorma.length) await db.cargaCurricular.updateMany({ where: { id: { in: soloNorma } }, data: conNorma });

  // Una semana tiene a lo sumo 40 períodos: un grado que supere eso indica horas/mes
  // escritas como períodos (lo que pasó el 2026-12-11). Se rechaza y no se guarda nada.
  const niveles = [...new Set(limpios.map((v) => v.nivel))];
  if (niveles.length) {
    const mapa = await mapaCurricular(db, gestion);
    const totales = {};
    for (const [clave, v] of mapa) {
      const n = Number(clave.split(':')[1]);
      totales[n] = (totales[n] || 0) + v.periodos;
    }
    const excedidos = niveles.filter((n) => totales[n] > MAX_PERIODOS_CURRICULARES).sort((a, b) => a - b);
    if (excedidos.length) {
      throw new ErrorCarga(400, `${excedidos.map((n) => `${n}.º suma ${totales[n]}`).join(', ')} períodos por semana y una semana tiene ${MAX_PERIODOS_CURRICULARES}. `
        + 'Revise los valores: no se guardó nada.');
    }
  }

  await registrarCambios(db, cambios);
  const ahora = new Date();
  const consolidar = { curricularConsolidada: true, curricularConsolidadaEn: ahora, curricularConsolidadaPorId: usuarioId, curricularEdicionHasta: null };
  await db.parametroCarga.upsert({
    where: { gestion },
    create: { gestion, ...PARAMETROS_POR_DEFECTO, ...consolidar },
    update: consolidar,
  });
  await auditar(db, usuarioId, 'MODIFICAR', `curricular:${gestion}`, { consolidada: Boolean(parametros.curricularConsolidada) },
    { tipo: 'CONSOLIDAR_CURRICULAR', gestion, cambiados: cambios.length, consolidada: true });
  return { cambiados: cambios.length, curricular: estadoCurricular(consolidar, ahora) };
}

// Botón EDITAR (solo Director): abre la carga curricular consolidada por MINUTOS_EDICION
// minutos; al guardar se vuelve a consolidar. Queda en la auditoría.
async function habilitarEdicionCurricular(db, gestionEntrada, usuarioId) {
  const gestion = validarGestion(gestionEntrada);
  const parametros = await obtenerParametros(db, gestion);
  const estado = estadoCurricular(parametros);
  if (!estado.consolidada) return { curricular: estado };
  const hasta = new Date(Date.now() + MINUTOS_EDICION * 60 * 1000);
  await db.parametroCarga.update({ where: { gestion }, data: { curricularEdicionHasta: hasta } });
  await auditar(db, usuarioId, 'MODIFICAR', `curricular:${gestion}`, { bloqueada: estado.bloqueada },
    { tipo: 'EDITAR_CURRICULAR', gestion, edicionHasta: hasta.toISOString() });
  return { curricular: estadoCurricular({ ...parametros, curricularEdicionHasta: hasta }) };
}

// Copia la carga curricular de una gestión a otra (solo lo que aún no existe)
async function copiarCurricular(db, desdeEntrada, haciaEntrada, usuarioId) {
  const desde = validarGestion(desdeEntrada);
  const hacia = validarGestion(haciaEntrada);
  if (desde === hacia) throw new ErrorCarga(400, 'Elige dos gestiones distintas.');
  if (estadoCurricular(await obtenerParametros(db, hacia)).bloqueada) throw new ErrorCarga(409, MENSAJE_CONSOLIDADA(hacia));
  const origen = await db.cargaCurricular.findMany({ where: { gestion: desde } });
  if (!origen.length) throw new ErrorCarga(404, `La gestión ${desde} no tiene carga curricular registrada.`);
  const existentes = await db.cargaCurricular.findMany({ where: { gestion: hacia }, select: { materiaId: true, nivel: true } });
  const ya = new Set(existentes.map((e) => `${e.materiaId}:${e.nivel}`));
  const nuevas = origen.filter((o) => !ya.has(`${o.materiaId}:${o.nivel}`));
  if (nuevas.length) {
    await db.cargaCurricular.createMany({
      data: nuevas.map((o) => ({ materiaId: o.materiaId, nivel: o.nivel, gestion: hacia, periodosSemana: o.periodosSemana, normaReferencia: o.normaReferencia })),
      skipDuplicates: true,
    });
  }
  await auditar(db, usuarioId, 'CREAR', `curricular:${hacia}`, null, { tipo: 'COPIA_CURRICULAR', desde, hacia, filas: nuevas.length });
  return { copiadas: nuevas.length, omitidas: origen.length - nuevas.length };
}

async function docenteExistente(db, docenteId) {
  if (!esId(docenteId)) throw new ErrorCarga(400, 'Elige un docente.');
  const d = await db.docente.findUnique({ where: { id: docenteId }, select: { id: true, usuario: { select: { nombre: true, rol: true } } } });
  if (!d || d.usuario.rol !== 'PROFESOR') throw new ErrorCarga(404, 'El docente no existe.');
  return d;
}

async function crearExcepcion(db, body = {}, usuarioId) {
  const docente = await docenteExistente(db, body.docenteId);
  const gestion = validarGestion(body.gestion);
  const horasMaximas = entero(body.horasMaximas);
  if (!(horasMaximas >= 1 && horasMaximas <= MAX_HORAS)) throw new ErrorCarga(400, `Las horas máximas deben ser un entero de 1 a ${MAX_HORAS}.`);
  const motivo = texto(body.motivo, 300);
  if (!motivo || motivo.length < 5) throw new ErrorCarga(400, 'Escribe el motivo de la excepción (al menos 5 caracteres).');
  const documento = texto(body.documento, 120);
  if (!esFecha(body.desde) || !esFecha(body.hasta)) throw new ErrorCarga(400, 'Indica las fechas de vigencia (desde y hasta).');
  if (body.hasta < body.desde) throw new ErrorCarga(400, 'La fecha «hasta» no puede ser anterior a «desde».');
  if (Number(body.desde.slice(0, 4)) !== gestion || Number(body.hasta.slice(0, 4)) !== gestion) {
    throw new ErrorCarga(400, `Las fechas deben estar dentro de la gestión ${gestion}.`);
  }
  const creada = await db.excepcionCarga.create({
    data: {
      docenteId: docente.id, gestion, horasMaximas, motivo, documento,
      desde: new Date(`${body.desde}T00:00:00Z`), hasta: new Date(`${body.hasta}T00:00:00Z`), autorizadoPorId: usuarioId,
    },
  });
  await auditar(db, usuarioId, 'CREAR', creada.id, null, {
    tipo: 'EXCEPCION', docente: docente.usuario.nombre, gestion, horasMaximas, motivo, documento, desde: body.desde, hasta: body.hasta,
  });
  return creada;
}

async function anularExcepcion(db, id, usuarioId) {
  if (!esId(id)) throw new ErrorCarga(400, 'Excepción no válida.');
  const e = await db.excepcionCarga.findUnique({ where: { id } });
  if (!e) throw new ErrorCarga(404, 'La excepción no existe.');
  if (e.anuladaEn) throw new ErrorCarga(409, 'La excepción ya estaba anulada.');
  await db.excepcionCarga.update({ where: { id }, data: { anuladaEn: new Date(), anuladaPorId: usuarioId } });
  await auditar(db, usuarioId, 'MODIFICAR', id, { anulada: false }, { tipo: 'EXCEPCION', anulada: true });
  return { id };
}

// ── Designaciones del docente (Director → Usuarios) ───────────────────────

function validarDesignaciones(lista) {
  if (!Array.isArray(lista)) throw new ErrorCarga(400, 'La carga autorizada no es válida.');
  if (lista.length > MAX_DESIGNACIONES) throw new ErrorCarga(400, `Registra como máximo ${MAX_DESIGNACIONES} designaciones.`);
  return lista.map((d) => {
    const tipo = Object.keys(TIPOS).find((t) => t === d?.tipo);
    if (!tipo) throw new ErrorCarga(400, 'Elige el tipo de designación (ítem, interino, contrato u otro).');
    const horas = entero(d.horasMes);
    if (!(horas >= 1 && horas <= MAX_HORAS)) throw new ErrorCarga(400, `Las horas autorizadas deben ser un entero de 1 a ${MAX_HORAS} al mes.`);
    const numeroItem = texto(d.numeroItem, 30);
    if (numeroItem && !/^[A-Za-z0-9\-/. ]+$/.test(numeroItem)) throw new ErrorCarga(400, 'El número de ítem solo puede tener letras, números, guiones, puntos o barras.');
    return { tipo, horasMes: horas, numeroItem, observacion: texto(d.observacion, 200) };
  });
}

const claveDesignacion = (d) => [d.tipo, d.horasMes, d.numeroItem ?? '', d.observacion ?? ''].join('|');

async function cargasDeDocente(db, docenteId, gestionEntrada) {
  const docente = await docenteExistente(db, docenteId);
  const gestion = validarGestion(gestionEntrada);
  const filas = await db.cargaDocente.findMany({ where: { docenteId: docente.id }, orderBy: [{ gestion: 'desc' }, { vigenteDesde: 'desc' }] });
  const formatear = (c) => ({
    id: c.id, gestion: c.gestion, tipo: c.tipo, tipoTexto: TIPOS[c.tipo] ?? c.tipo, horasMes: c.horasMes,
    numeroItem: c.numeroItem, observacion: c.observacion, vigenteDesde: c.vigenteDesde, vigenteHasta: c.vigenteHasta,
  });
  return {
    docenteId: docente.id,
    gestion,
    vigentes: filas.filter((c) => c.gestion === gestion && !c.vigenteHasta).map(formatear),
    historial: filas.filter((c) => c.gestion !== gestion || c.vigenteHasta).map(formatear),
  };
}

// Reemplaza las designaciones vigentes: las que no cambian se conservan; las
// demás se cierran (vigenteHasta) y se crean las nuevas. Nada se borra.
async function guardarCargasDocente(db, docenteId, gestionEntrada, lista, usuarioId) {
  const docente = await docenteExistente(db, docenteId);
  const gestion = validarGestion(gestionEntrada);
  const nuevas = validarDesignaciones(lista);
  const vigentes = await db.cargaDocente.findMany({ where: { docenteId: docente.id, gestion, vigenteHasta: null } });

  const pendientes = [...nuevas];
  const cerrar = [];
  for (const v of vigentes) {
    const i = pendientes.findIndex((n) => claveDesignacion(n) === claveDesignacion(v));
    if (i >= 0) pendientes.splice(i, 1);
    else cerrar.push(v);
  }
  if (!cerrar.length && !pendientes.length) return { cambios: 0 };

  const ahora = new Date();
  if (cerrar.length) await db.cargaDocente.updateMany({ where: { id: { in: cerrar.map((c) => c.id) } }, data: { vigenteHasta: ahora } });
  for (const n of pendientes) {
    await db.cargaDocente.create({ data: { docenteId: docente.id, gestion, ...n, vigenteDesde: ahora, creadoPorId: usuarioId } });
  }
  const resumen = (arr) => arr.map((d) => `${TIPOS[d.tipo] ?? d.tipo} ${d.horasMes} h/mes${d.numeroItem ? ` (ítem ${d.numeroItem})` : ''}`).join(' + ') || 'ninguna';
  await auditar(db, usuarioId, vigentes.length ? 'MODIFICAR' : 'CREAR', docente.id,
    vigentes.length ? { designaciones: resumen(vigentes) } : null,
    { tipo: 'CARGA_AUTORIZADA', docente: docente.usuario.nombre, gestion, designaciones: resumen(nuevas), totalMes: nuevas.reduce((s, d) => s + d.horasMes, 0) });
  return { cambios: cerrar.length + pendientes.length };
}

module.exports = {
  TIPOS, PARAMETROS_POR_DEFECTO, ErrorCarga,
  horasMes, sumaPeriodos, excepcionVigente, evaluarCarga, evaluarAsignacion,
  obtenerParametros, mapaCurricular, resumenDocentes, resumenDocente, pendientesCurso, alertasTrasBloque,
  datosAjustes, validarParametros, guardarParametros, guardarCurricular, copiarCurricular,
  estadoCurricular, habilitarEdicionCurricular, MINUTOS_EDICION,
  crearExcepcion, anularExcepcion, validarDesignaciones, cargasDeDocente, guardarCargasDocente,
};
