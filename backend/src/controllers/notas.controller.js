const prisma = require('../lib/prisma');
const { verificarAccesoProgramacion, verificarEstudiantesEnCurso, esIdValido } = require('../lib/acceso');
const { periodoActivo } = require('../services/periodoService');
const { leerGestionOpcional, gestionesConAsignaciones } = require('../lib/gestiones');
const {
  PESOS, MAX_CASILLA, DIMENSIONES, MAX_AUTOEVALUACION, MAX_CASILLAS,
  cargarContexto, calcularDesdeContexto, recalcularNotas, valorAsistencia,
} = require('../services/calificacionService');
const { evaluarRiesgoEnSegundoPlano } = require('../services/riesgoService');
const { registrarCambios } = require('../services/auditoriaService');
const registroExcel = require('../services/registroExcelService');
const importacion = require('../services/importacionExcelService');
const { escribirCalificaciones } = require('../services/guardadoNotasService');

// ════════════════════════════════════════════════════════════════════
// Notas por casillas (escala SER 10 · SABER 45 · HACER 40 · AUTOEVALUACIÓN 5)
//   GET  /api/notas/mis-materias      PROFESOR (las suyas) · DIRECTOR (todas); ?gestion= opcional
//   GET  /api/notas/gestiones         PROFESOR · DIRECTOR: gestiones con asignaciones + la actual
//   GET  /api/notas/periodo-actual    PROFESOR · DIRECTOR
//   GET  /api/notas/planilla          PROFESOR (las suyas) · DIRECTOR (solo ver)
//   PUT  /api/notas/casillas          solo PROFESOR, trimestre activo
//   PUT  /api/notas/calificaciones    solo PROFESOR, trimestre activo
//   GET  /api/notas/registro-excel    PROFESOR (las suyas) · DIRECTOR: registro oficial .xlsm
//   POST /api/notas/importar-excel/vista-previa   solo PROFESOR, trimestre activo (no guarda)
//   POST /api/notas/importar-excel/confirmar      solo PROFESOR, trimestre activo
// ════════════════════════════════════════════════════════════════════

const MAX_NOMBRE_CASILLA = 60;
const MAX_CALIFICACIONES_POR_ENVIO = 5000;
const MAX_AUTOEVALUACIONES_POR_ENVIO = 500;
const OPCIONES_TRANSACCION = { maxWait: 10000, timeout: 30000 };

class ErrorValidacion extends Error {
  constructor(status, mensaje, extra = {}) {
    super(mensaje);
    this.status = status;
    this.extra = extra;
  }
}

const responderError = (res, error, contexto) => {
  if (error instanceof ErrorValidacion) {
    return res.status(error.status).json({ error: error.message, ...error.extra });
  }
  console.error(`Error en ${contexto}:`, error?.message);
  return res.status(500).json({ error: 'Error interno del servidor' });
};

const esEnteroEnRango = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// Verifica acceso a la programación y, para escribir, que estemos en su trimestre activo
async function prepararAcceso(user, materiaProgramadaId, { paraEscribir }) {
  // En paralelo: cada consulta a la BD remota tarda ~0,4 s
  const [acceso, activo] = await Promise.all([
    verificarAccesoProgramacion(user, materiaProgramadaId),
    periodoActivo(),
  ]);
  if (acceso.error) throw new ErrorValidacion(acceso.status, acceso.error);

  const { id, cursoId, gestion } = acceso.programacion;
  const programacion = { id, cursoId, gestion };
  const trimestreActivo = activo && activo.gestion === programacion.gestion ? activo.trimestre : null;

  if (paraEscribir && !trimestreActivo) {
    throw new ErrorValidacion(403, 'Hoy no hay un trimestre activo para esta gestión: no se pueden registrar notas');
  }
  return { programacion, activo, trimestreActivo };
}

// Valores de las casillas para la planilla: «NP» si el docente marcó «no presentó»
const valoresParaPlanilla = (ctx, estudianteId) => {
  const np = ctx.noPresentadosPorEstudiante?.get(estudianteId);
  return Object.fromEntries([...(ctx.valoresPorEstudiante.get(estudianteId) || [])]
    .map(([casillaId, valor]) => [casillaId, np?.has(casillaId) ? 'NP' : valor]));
};

// Fila de un estudiante DESACTIVADO (solo la ve el Director): su nota guardada,
// congelada como historial, sin recalcular.
const filaHistorica = (ctx, e) => {
  const nota = ctx.notasPorEstudiante.get(e.id);
  const asistencia = ctx.asistenciaPorEstudiante.get(e.id) || { presentes: 0, justificados: 0, atrasos: 0, ausentes: 0, total: 0 };
  return {
    id: e.id,
    nombre: e.usuario.nombre,
    activo: false,
    valores: valoresParaPlanilla(ctx, e.id),
    asistencia: { ...asistencia, valor: valorAsistencia(asistencia) },
    autoevaluacion: nota?.autoevaluacion ?? null,
    // null = pendiente (o sin nota): nunca se inventa un 0
    ser: nota?.ser ?? null,
    saber: nota?.saber ?? null,
    hacer: nota?.hacer ?? null,
    total: nota?.total ?? null,
    aprobado: nota?.aprobado ?? null,
    tieneNota: Boolean(nota),
  };
};

// Arma la respuesta de la planilla (casillas + estudiantes con sus cálculos).
// El docente solo ve a los estudiantes ACTIVOS; el Director (incluirInactivos)
// ve también a los desactivados, marcados con activo: false.
async function construirPlanilla(materiaProgramadaId, trimestre, { editable, motivoNoEditable, incluirInactivos = false, programacion = null }) {
  const ctx = await cargarContexto(materiaProgramadaId, trimestre, undefined, programacion);
  return {
    materiaProgramadaId,
    gestion: ctx.programacion.gestion,
    trimestre,
    periodo: ctx.periodo,
    editable,
    ...(editable ? {} : { motivoNoEditable }),
    pesos: { ...PESOS, AUTOEVALUACION: MAX_AUTOEVALUACION },
    maxCasillas: MAX_CASILLAS,
    umbralAprobacion: ctx.umbral,
    casillas: ctx.casillas.map((c) => ({
      id: c.id,
      dimension: c.dimension,
      orden: c.orden,
      nombre: c.nombre,
      esAsistencia: c.esAsistencia,
      calificada: c.esAsistencia || ctx.casillasCalificadas.has(c.id),
    })),
    estudiantes: ctx.estudiantes.filter((e) => incluirInactivos || e.usuario.activo).map((e) => {
      if (!e.usuario.activo) return filaHistorica(ctx, e);
      const calculo = calcularDesdeContexto(ctx, e.id);
      const asistencia = ctx.asistenciaPorEstudiante.get(e.id) || { presentes: 0, justificados: 0, atrasos: 0, ausentes: 0, total: 0 };
      return {
        id: e.id,
        nombre: e.usuario.nombre,
        activo: true,
        valores: valoresParaPlanilla(ctx, e.id),
        asistencia: { ...asistencia, valor: calculo.asistencia },
        autoevaluacion: calculo.autoevaluacion,
        ser: calculo.ser,
        saber: calculo.saber,
        hacer: calculo.hacer,
        total: calculo.total,
        aprobado: calculo.aprobado,
        pendientes: calculo.pendientes,
        tieneNota: ctx.notasPorEstudiante.has(e.id),
      };
    }),
  };
}

// ── GET /api/notas/mis-materias ──────────────────────────────────────
// Filtro opcional ?gestion=AAAA (sin él: todas las gestiones, como antes)
const leerGestion = (valor) => leerGestionOpcional(valor, (m) => new ErrorValidacion(400, m));

// Asignaciones que puede ver quien consulta: el Director todas; el docente solo las suyas
const alcanceProgramaciones = async (usuario) => {
  if (usuario.rol === 'DIRECTOR') return {};
  const docente = await prisma.docente.findUnique({ where: { usuarioId: usuario.id }, select: { id: true } });
  if (!docente) throw new ErrorValidacion(404, 'Perfil de docente no encontrado');
  return { docenteId: docente.id };
};

exports.getMisMaterias = async (req, res) => {
  try {
    const gestion = leerGestion(req.query.gestion);
    const alcance = await alcanceProgramaciones(req.user);

    const materiasProgramadas = await prisma.materiaProgramada.findMany({
      where: { ...alcance, ...(gestion ? { gestion } : {}) },
      include: {
        materia: true,
        curso: true,
        // activo: el Director distingue las asignaciones vigentes de las históricas
        // (docente desactivado), que conservan la asistencia y las notas de antes
        docente: { include: { usuario: { select: { nombre: true, activo: true } } } },
        // Horas de clase por períodos (para «Mi horario» y el panel del profesor)
        bloques: { select: { id: true, dia: true, periodoInicio: true, cantidad: true } },
      },
      // Orden estable: curso (nivel, paralelo) y materia
      orderBy: [{ curso: { nivel: 'asc' } }, { curso: { paralelo: 'asc' } }, { materia: { nombre: 'asc' } }],
    });

    res.json(materiasProgramadas);
  } catch (error) {
    if (error instanceof ErrorValidacion) return res.status(error.status).json({ error: error.message });
    console.error('Error en getMisMaterias:', error.message);
    res.status(500).json({ error: 'Error al obtener materias' });
  }
};

// ── GET /api/notas/gestiones ─────────────────────────────────────────
// Gestiones con asignaciones (del docente o de todo el colegio) y la gestión actual,
// para que los selectores carguen una gestión a la vez.
exports.getGestiones = async (req, res) => {
  try {
    res.json(await gestionesConAsignaciones(prisma, await alcanceProgramaciones(req.user)));
  } catch (error) {
    if (error instanceof ErrorValidacion) return res.status(error.status).json({ error: error.message });
    console.error('Error en getGestiones:', error.message);
    res.status(500).json({ error: 'Error al obtener las gestiones' });
  }
};

// ── GET /api/notas/periodo-actual ────────────────────────────────────
exports.getPeriodoActual = async (req, res) => {
  try {
    const activo = await periodoActivo();
    res.json(activo || { trimestre: null, mensaje: 'Hoy no hay un trimestre activo (vacaciones o descanso)' });
  } catch (error) {
    responderError(res, error, 'getPeriodoActual');
  }
};

// ── GET /api/notas/planilla?materiaProgramadaId=&trimestre= ──────────
exports.getPlanilla = async (req, res) => {
  try {
    const { materiaProgramadaId } = req.query;
    const { programacion, trimestreActivo } = await prepararAcceso(req.user, materiaProgramadaId, { paraEscribir: false });

    let trimestre = trimestreActivo || 1;
    if (req.query.trimestre !== undefined) {
      trimestre = Number(req.query.trimestre);
      if (!esEnteroEnRango(trimestre, 1, 3)) throw new ErrorValidacion(400, 'El trimestre debe ser 1, 2 o 3');
    }

    let motivoNoEditable;
    if (req.user.rol !== 'PROFESOR') motivoNoEditable = 'El Director solo puede ver las notas';
    else if (!trimestreActivo) motivoNoEditable = 'Hoy no hay un trimestre activo';
    else if (trimestre !== trimestreActivo) motivoNoEditable = `Solo se editan notas del trimestre activo (${trimestreActivo})`;

    const planilla = await construirPlanilla(materiaProgramadaId, trimestre, {
      editable: !motivoNoEditable,
      motivoNoEditable,
      incluirInactivos: req.user.rol === 'DIRECTOR',
      programacion,
    });
    res.json(planilla);
  } catch (error) {
    responderError(res, error, 'getPlanilla');
  }
};

// ── GET /api/notas/registro-excel?materiaProgramadaId= ───────────────
// Registro oficial de la materia (los 3 trimestres) en .xlsm, con el formato
// del registro pedagógico de la institución. Mismos permisos que la planilla.
exports.exportarRegistro = async (req, res) => {
  try {
    const { materiaProgramadaId } = req.query;
    await prepararAcceso(req.user, materiaProgramadaId, { paraEscribir: false });
    const { buffer, nombreArchivo } = await registroExcel.generarRegistroMateria(materiaProgramadaId);
    res.set({
      'Content-Type': registroExcel.TIPO_MIME,
      'Content-Disposition': `attachment; filename="${nombreArchivo}"`,
      'Cache-Control': 'no-store',
    });
    res.send(buffer);
  } catch (error) {
    if (error instanceof registroExcel.ErrorRegistro) return res.status(error.status).json({ error: error.message });
    responderError(res, error, 'exportarRegistro');
  }
};

// ── Importación del registro oficial llenado en Excel ────────────────
// El cuerpo es el archivo (application/octet-stream, máx. 5 MB); los parámetros
// van en la URL. Solo el docente de la materia y en el trimestre activo.
const responderErrorImportacion = (res, error, contexto) => {
  if (error instanceof importacion.ErrorImportacion) return res.status(error.status).json({ error: error.message });
  return responderError(res, error, contexto);
};

async function leerArchivoImportado(req) {
  const { materiaProgramadaId } = req.query;
  const acceso = await prepararAcceso(req.user, materiaProgramadaId, { paraEscribir: true });
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new ErrorValidacion(400, 'No se recibió ningún archivo');
  const extraido = importacion.extraerRegistro(importacion.leerLibro(req.body), acceso.trimestreActivo);
  return { materiaProgramadaId, ...acceso, extraido };
}

// POST /api/notas/importar-excel/vista-previa?materiaProgramadaId=
// Lee y valida el archivo y lo compara con lo guardado. NO guarda nada.
exports.vistaPreviaImportacion = async (req, res) => {
  try {
    const { materiaProgramadaId, programacion, trimestreActivo, extraido } = await leerArchivoImportado(req);
    const estado = await importacion.cargarEstado(materiaProgramadaId, trimestreActivo, programacion);
    res.json(importacion.analizar(extraido, estado));
  } catch (error) {
    responderErrorImportacion(res, error, 'vistaPreviaImportacion');
  }
};

// POST /api/notas/importar-excel/confirmar?materiaProgramadaId=&huella=&importarAutoevaluacion=true|false
// Vuelve a validar el MISMO archivo y guarda. Si alguien cambió las notas después
// de la vista previa (la huella no coincide), no guarda y pide repetirla.
exports.confirmarImportacion = async (req, res) => {
  try {
    const { huella } = req.query;
    const importarAutoevaluacion = req.query.importarAutoevaluacion === 'true';
    if (typeof huella !== 'string' || !/^[a-f0-9]{64}$/.test(huella)) {
      throw new ErrorValidacion(400, 'Falta la vista previa: vuelva a revisar el archivo antes de confirmar');
    }
    const { materiaProgramadaId, programacion, trimestreActivo, extraido } = await leerArchivoImportado(req);

    let resultado;
    await prisma.$transaction(async (tx) => {
      const estado = await importacion.cargarEstado(materiaProgramadaId, trimestreActivo, programacion, tx);
      if (estado.huella !== huella) {
        throw new ErrorValidacion(409, 'Las notas de esta materia cambiaron después de la vista previa. Revise el archivo otra vez antes de importar.');
      }
      const plan = importacion.analizar(extraido, estado);
      const bloquean = importacion.erroresQueBloquean(plan, importarAutoevaluacion);
      if (bloquean.length) {
        throw new ErrorValidacion(422, `El archivo tiene ${bloquean.length} error(es); corríjalos y vuelva a intentarlo.`, { errores: bloquean });
      }
      if (!importacion.hayCambios(plan, importarAutoevaluacion)) {
        throw new ErrorValidacion(400, 'El archivo no tiene notas nuevas ni cambios respecto a lo guardado');
      }
      resultado = await importacion.aplicarPlan(tx, plan, estado, {
        materiaProgramadaId, programacion, usuarioId: req.user.id, importarAutoevaluacion,
      });
    }, OPCIONES_TRANSACCION);

    evaluarRiesgoEnSegundoPlano(resultado.afectados.filter((id) => resultado.resultados.get(id)),
      { materiaProgramadaId, trimestre: trimestreActivo, origen: 'notas' });

    res.json({
      guardadas: resultado.guardadas,
      planilla: await construirPlanilla(materiaProgramadaId, trimestreActivo, { editable: true, programacion }),
    });
  } catch (error) {
    responderErrorImportacion(res, error, 'confirmarImportacion');
  }
};

// ── PUT /api/notas/casillas ──────────────────────────────────────────
// Body: { materiaProgramadaId, casillas: { SER: [{ id?, nombre? }], SABER: [...], HACER: [...] },
//         confirmarEliminacion?: true }
// Cada lista es la lista COMPLETA deseada de esa dimensión (las dimensiones que no
// se envían no cambian). En SER no se envía la casilla de asistencia: el sistema
// la crea y la mantiene siempre como la primera.
exports.guardarCasillas = async (req, res) => {
  try {
    const { materiaProgramadaId, casillas, confirmarEliminacion } = req.body || {};
    const { programacion, trimestreActivo: trimestre } = await prepararAcceso(req.user, materiaProgramadaId, { paraEscribir: true });

    if (!casillas || typeof casillas !== 'object' || Array.isArray(casillas)) {
      throw new ErrorValidacion(400, 'Formato inválido: se espera { casillas: { SER: [], SABER: [], HACER: [] } }');
    }
    const dimensionesEnviadas = Object.keys(casillas);
    if (!dimensionesEnviadas.length || dimensionesEnviadas.some((d) => !DIMENSIONES.includes(d))) {
      throw new ErrorValidacion(400, 'Dimensiones válidas: SER, SABER y HACER');
    }

    const existentes = await prisma.casilla.findMany({
      where: { materiaProgramadaId, trimestre },
      include: { _count: { select: { calificaciones: true } } },
      orderBy: { orden: 'asc' },
    });

    const plan = {};
    const eliminar = [];
    for (const dimension of dimensionesEnviadas) {
      const lista = casillas[dimension];
      const maximo = dimension === 'SER' ? MAX_CASILLAS - 1 : MAX_CASILLAS;
      if (!Array.isArray(lista) || lista.length > maximo) {
        throw new ErrorValidacion(400, `${dimension}: máximo ${maximo} casillas${dimension === 'SER' ? ' (más la de asistencia)' : ''}`);
      }

      const actuales = existentes.filter((c) => c.dimension === dimension && !c.esAsistencia);
      const idsActuales = new Map(actuales.map((c) => [c.id, c]));
      const vistos = new Set();
      const items = lista.map((item) => {
        if (!item || typeof item !== 'object') throw new ErrorValidacion(400, 'Cada casilla debe ser un objeto');
        if (item.nombre !== undefined && item.nombre !== null && typeof item.nombre !== 'string') {
          throw new ErrorValidacion(400, 'El nombre de la casilla debe ser texto');
        }
        const nombre = (item.nombre || '').trim().slice(0, MAX_NOMBRE_CASILLA) || null;
        if (item.id !== undefined) {
          if (!idsActuales.has(item.id) || vistos.has(item.id)) {
            throw new ErrorValidacion(400, `Casilla inválida en ${dimension}`);
          }
          vistos.add(item.id);
        }
        return { id: item.id, nombre };
      });

      for (const c of actuales) if (!vistos.has(c.id)) eliminar.push(c);
      plan[dimension] = { items, conservar: actuales.filter((c) => vistos.has(c.id)) };
    }

    // Una casilla con notas de estudiantes DESACTIVADOS no se puede eliminar:
    // borrarla borraría su historial (las calificaciones se eliminan en cascada).
    if (eliminar.length) {
      const conHistorial = await prisma.calificacionCasilla.findMany({
        where: { casillaId: { in: eliminar.map((c) => c.id) }, estudiante: { usuario: { activo: false } } },
        select: { casillaId: true },
        distinct: ['casillaId'],
      });
      if (conHistorial.length) {
        const bloqueadas = new Set(conHistorial.map((c) => c.casillaId));
        throw new ErrorValidacion(409, 'No se puede eliminar una casilla que tiene notas de estudiantes desactivados: forman parte de su historial académico.', {
          casillasConHistorial: eliminar.filter((c) => bloqueadas.has(c.id)).map((c) => ({
            id: c.id, dimension: c.dimension, nombre: c.nombre,
          })),
        });
      }
    }

    const conNotas = eliminar.filter((c) => c._count.calificaciones > 0);
    if (conNotas.length && confirmarEliminacion !== true) {
      throw new ErrorValidacion(409, 'Se eliminarían casillas que ya tienen notas. Envíe confirmarEliminacion: true para continuar.', {
        casillasConNotas: conNotas.map((c) => ({
          id: c.id, dimension: c.dimension, nombre: c.nombre, notasRegistradas: c._count.calificaciones,
        })),
      });
    }

    await prisma.$transaction(async (tx) => {
      const cambios = [];
      const auditar = (accion, casilla, valorAnterior, valorNuevo) => cambios.push({
        entidad: 'CASILLA', accion, entidadId: casilla.id, materiaProgramadaId, usuarioId: req.user.id, valorAnterior, valorNuevo,
      });

      // La casilla de asistencia de SER existe siempre y es la primera
      const asistencia = existentes.find((c) => c.esAsistencia);
      if (!asistencia) {
        const creada = await tx.casilla.create({
          data: { materiaProgramadaId, trimestre, dimension: 'SER', orden: 1, nombre: 'Asistencia', esAsistencia: true },
        });
        auditar('CREAR', creada, null, { trimestre, dimension: 'SER', nombre: 'Asistencia', esAsistencia: true });
      }

      if (eliminar.length) {
        await tx.casilla.deleteMany({ where: { id: { in: eliminar.map((c) => c.id) } } });
        for (const c of eliminar) {
          auditar('ELIMINAR', c, { trimestre, dimension: c.dimension, nombre: c.nombre, notasRegistradas: c._count.calificaciones }, null);
        }
      }

      for (const dimension of Object.keys(plan)) {
        const inicio = dimension === 'SER' ? 2 : 1;
        // Compacta las que se conservan (en orden ascendente nunca hay choques)
        const nombres = new Map(plan[dimension].items.filter((i) => i.id).map((i) => [i.id, i.nombre]));
        let orden = inicio;
        for (const c of plan[dimension].conservar) {
          const cambiaNombre = (c.nombre ?? null) !== (nombres.get(c.id) ?? null);
          // Solo se escribe la casilla que cambia de nombre o de posición
          if (cambiaNombre || c.orden !== orden) {
            await tx.casilla.update({ where: { id: c.id }, data: { orden, nombre: nombres.get(c.id) } });
          }
          if (cambiaNombre) {
            auditar('MODIFICAR', c, { trimestre, dimension, nombre: c.nombre }, { trimestre, dimension, nombre: nombres.get(c.id) });
          }
          orden += 1;
        }
        // Agrega las nuevas al final
        for (const item of plan[dimension].items.filter((i) => !i.id)) {
          const creada = await tx.casilla.create({ data: { materiaProgramadaId, trimestre, dimension, orden, nombre: item.nombre } });
          auditar('CREAR', creada, null, { trimestre, dimension, nombre: item.nombre });
          orden += 1;
        }
      }

      // Crear o quitar casillas cambia las notas (una casilla nueva vacía deja el
      // componente PENDIENTE); solo renombrar o reordenar no las cambia
      const hayNuevas = Object.values(plan).some((p) => p.items.some((i) => !i.id));
      if (eliminar.length || hayNuevas || !asistencia) {
        await recalcularNotas(materiaProgramadaId, trimestre, { cliente: tx, programacion });
      }
      await registrarCambios(tx, cambios);
    }, OPCIONES_TRANSACCION);

    res.json(await construirPlanilla(materiaProgramadaId, trimestre, { editable: true, programacion }));
  } catch (error) {
    responderError(res, error, 'guardarCasillas');
  }
};

// ── PUT /api/notas/calificaciones ────────────────────────────────────
// Body: { materiaProgramadaId,
//         calificaciones:   [{ estudianteId, casillaId, valor }],  valor: entero de 0 al máximo de su
//                                                                  dimensión (SER 10, SABER 45, HACER 40) o null (borrar)
//         autoevaluaciones: [{ estudianteId, valor }] }             valor: entero 0–5 o null
exports.guardarCalificaciones = async (req, res) => {
  try {
    const { materiaProgramadaId } = req.body || {};
    const calificaciones = req.body?.calificaciones ?? [];
    const autoevaluaciones = req.body?.autoevaluaciones ?? [];
    const { programacion, trimestreActivo: trimestre } = await prepararAcceso(req.user, materiaProgramadaId, { paraEscribir: true });

    if (!Array.isArray(calificaciones) || !Array.isArray(autoevaluaciones)) {
      throw new ErrorValidacion(400, 'calificaciones y autoevaluaciones deben ser listas');
    }
    if (calificaciones.length > MAX_CALIFICACIONES_POR_ENVIO || autoevaluaciones.length > MAX_AUTOEVALUACIONES_POR_ENVIO) {
      throw new ErrorValidacion(400, 'Demasiados datos en un solo envío');
    }
    if (!calificaciones.length && !autoevaluaciones.length) {
      throw new ErrorValidacion(400, 'No hay cambios para guardar');
    }

    const afectados = [...new Set([
      ...calificaciones.map((c) => c?.estudianteId),
      ...autoevaluaciones.map((a) => a?.estudianteId),
    ])];
    // En paralelo: las casillas de la materia y que los estudiantes sean del curso y estén activos
    const [casillas, pertenencia] = await Promise.all([
      prisma.casilla.findMany({
        where: { materiaProgramadaId, trimestre },
        select: { id: true, esAsistencia: true, dimension: true },
      }),
      verificarEstudiantesEnCurso(afectados, programacion.cursoId, { gestion: programacion.gestion }),
    ]);
    const casillasPorId = new Map(casillas.map((c) => [c.id, c]));

    const pares = new Set();
    for (const c of calificaciones) {
      if (!c || !esIdValido(c.estudianteId) || !esIdValido(c.casillaId)) {
        throw new ErrorValidacion(400, 'Cada calificación necesita estudianteId y casillaId');
      }
      const casilla = casillasPorId.get(c.casillaId);
      if (!casilla) throw new ErrorValidacion(400, 'La casilla no pertenece a esta materia y trimestre');
      if (casilla.esAsistencia) throw new ErrorValidacion(400, 'La casilla de asistencia se calcula automáticamente y no se puede editar');
      const maximo = MAX_CASILLA[casilla.dimension];
      // «NP» = no presentó (cuenta como 0 y avisa al tutor)
      if (c.valor !== null && c.valor !== 'NP' && !esEnteroEnRango(c.valor, 0, maximo)) {
        throw new ErrorValidacion(400, `Las casillas de ${casilla.dimension} deben ser números enteros entre 0 y ${maximo}, o NP (no presentó)`);
      }
      const par = `${c.estudianteId}|${c.casillaId}`;
      if (pares.has(par)) throw new ErrorValidacion(400, 'Hay calificaciones repetidas para el mismo estudiante y casilla');
      pares.add(par);
    }

    const autoPorEstudiante = new Map();
    for (const a of autoevaluaciones) {
      if (!a || !esIdValido(a.estudianteId)) throw new ErrorValidacion(400, 'Cada autoevaluación necesita estudianteId');
      if (a.valor !== null && !esEnteroEnRango(a.valor, 0, MAX_AUTOEVALUACION)) {
        throw new ErrorValidacion(400, `La autoevaluación debe ser un número entero entre 0 y ${MAX_AUTOEVALUACION}`);
      }
      if (autoPorEstudiante.has(a.estudianteId)) throw new ErrorValidacion(400, 'Autoevaluación repetida para un estudiante');
      autoPorEstudiante.set(a.estudianteId, a.valor);
    }

    if (pertenencia.error) throw new ErrorValidacion(pertenencia.status, pertenencia.error);

    let resultados;
    await prisma.$transaction(async (tx) => {
      ({ resultados } = await escribirCalificaciones(tx, {
        materiaProgramadaId, trimestre, programacion, usuarioId: req.user.id,
        calificaciones, autoPorEstudiante, afectados,
      }));
    }, OPCIONES_TRANSACCION);

    // Riesgo (pausado mientras IA_HABILITADA no sea "true"): usa todas las materias
    // del estudiante y se calcula en segundo plano, sin hacer esperar al docente (R-02)
    evaluarRiesgoEnSegundoPlano([...afectados].filter((id) => resultados.get(id)),
      { materiaProgramadaId, trimestre, origen: 'notas' });

    res.json(await construirPlanilla(materiaProgramadaId, trimestre, { editable: true, programacion }));
  } catch (error) {
    responderError(res, error, 'guardarCalificaciones');
  }
};

// ── Datos institucionales para imprimir el centralizador trimestral (PDF) ──
// GET /api/notas/datos-centralizador?materiaProgramadaId=  (solo lectura; mismo acceso que la planilla)
// Encabezado igual al del registro oficial: datos fijos leídos de la CARÁTULA de la plantilla.
const { datosCaratula, anioEscolaridad } = require('../lib/caratulaRegistro');

exports.getDatosCentralizador = async (req, res) => {
  try {
    const { materiaProgramadaId } = req.query;
    await prepararAcceso(req.user, materiaProgramadaId, { paraEscribir: false });
    const [mp, director] = await Promise.all([
      prisma.materiaProgramada.findUnique({
        where: { id: materiaProgramadaId },
        select: { gestion: true, materia: { select: { nombre: true } }, curso: { select: { nivel: true, paralelo: true } }, docente: { select: { usuario: { select: { nombre: true } } } } },
      }),
      prisma.usuario.findFirst({ where: { rol: 'DIRECTOR', activo: true }, select: { nombre: true }, orderBy: { creadoEn: 'asc' } }),
    ]);
    res.json({
      ...datosCaratula(),
      director: (director?.nombre || '').toUpperCase(),
      docente: (mp.docente?.usuario?.nombre || '').toUpperCase(),
      area: (mp.materia?.nombre || '').toUpperCase(),
      anio: anioEscolaridad(mp.curso.nivel),
      paralelo: mp.curso.paralelo,
      gestion: mp.gestion,
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('Error al obtener los datos del centralizador:', error?.message);
    res.status(500).json({ error: 'No se pudieron obtener los datos del centralizador' });
  }
};
