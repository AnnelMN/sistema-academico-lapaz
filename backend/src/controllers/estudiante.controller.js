const prisma = require('../lib/prisma');
const { iaHabilitada, PREDICCION_NO_DISPONIBLE, filtroModeloVigente } = require('../services/iaService');
const { periodoActivo } = require('../services/periodoService');
const { gestionVigente } = require('../lib/gestionVigente');
const { DIMENSIONES, cargarContexto, calcularDesdeContexto, valorAsistencia, notaAnual } = require('../services/calificacionService');
const QRCode = require('qrcode');
const qrAsistencia = require('../services/qrAsistenciaService');
const { soloLectivas, periodosLectivos } = require('../lib/fechasLectivas');

// Obtener el perfil del estudiante autenticado
const getEstudiantePerfil = async (usuarioId) => {
  const estudiante = await prisma.estudiante.findUnique({
    where: { usuarioId }
  });
  if (!estudiante) {
    throw new Error('Perfil de estudiante no encontrado');
  }
  return estudiante;
};

// Gestión que consulta el estudiante (018). Con ?gestion=AAAA, solo una en la que
// estuvo inscrito (su historial); por defecto, la vigente si está inscrito en ella
// o, si no (egresado o pendiente de reinscripción), su última inscripción.
// Devuelve { gestion, cursoId, curso, estado } o { status, error }.
async function inscripcionConsultada(req, estudiante) {
  const inscripciones = await prisma.inscripcion.findMany({
    where: { estudianteId: estudiante.id },
    orderBy: { gestion: 'desc' },
    select: { gestion: true, cursoId: true, estado: true, curso: { select: { nivel: true, paralelo: true } } },
  });
  const pedida = req.query?.gestion;
  if (pedida !== undefined && pedida !== '') {
    const ins = inscripciones.find((i) => i.gestion === Number(pedida));
    return ins || { status: 404, error: 'No estuviste inscrito en esa gestión' };
  }
  const vigente = await gestionVigente();
  return inscripciones.find((i) => i.gestion === vigente.anio) || inscripciones[0]
    || { gestion: estudiante.gestion, cursoId: estudiante.cursoId, estado: 'CURSANDO', curso: null };
}

// Gestiones en las que estuvo inscrito el estudiante (selector de historial).
//    GET /api/estudiante/gestiones → { vigente, gestiones: [{ gestion, curso, estado }] }
exports.getMisGestiones = async (req, res) => {
  try {
    const estudiante = await getEstudiantePerfil(req.user.id);
    const [inscripciones, vigente, actual] = await Promise.all([
      prisma.inscripcion.findMany({
        where: { estudianteId: estudiante.id },
        orderBy: { gestion: 'desc' },
        select: { gestion: true, estado: true, curso: { select: { nivel: true, paralelo: true } } },
      }),
      gestionVigente(),
      inscripcionConsultada({ query: {} }, estudiante),
    ]);
    res.json({
      vigente: vigente.anio,
      predeterminada: actual.gestion,
      gestiones: inscripciones.map((i) => ({ gestion: i.gestion, curso: `${i.curso.nivel}° ${i.curso.paralelo}`, estado: i.estado })),
    });
  } catch (error) {
    console.error('Error en getMisGestiones:', error?.message);
    res.status(500).json({ error: 'Error al obtener tus gestiones' });
  }
};

// 1. Mis notas por materia: las 4 dimensiones del trimestre, el detalle de MIS
//    casillas (nunca las notas de compañeros), los totales de cada trimestre y la
//    nota anual. GET /api/estudiante/notas?trimestre=1|2|3&gestion=AAAA (por defecto,
//    el trimestre activo de la gestión vigente)
exports.getMisNotas = async (req, res) => {
  try {
    const estudiante = await getEstudiantePerfil(req.user.id);
    const [activo, inscripcion] = await Promise.all([periodoActivo(), inscripcionConsultada(req, estudiante)]);
    if (inscripcion.error) return res.status(inscripcion.status).json({ error: inscripcion.error });
    const gestion = inscripcion.gestion;
    const enCurso = activo && activo.gestion === gestion;

    let trimestre = enCurso ? activo.trimestre : 1;
    if (req.query.trimestre !== undefined) {
      trimestre = Number(req.query.trimestre);
      if (![1, 2, 3].includes(trimestre)) {
        return res.status(400).json({ error: 'El trimestre debe ser 1, 2 o 3' });
      }
    }

    const programaciones = await prisma.materiaProgramada.findMany({
      where: { cursoId: inscripcion.cursoId, gestion },
      select: {
        id: true,
        cursoId: true,
        gestion: true,
        materia: { select: { nombre: true } },
        docente: { select: { usuario: { select: { nombre: true, activo: true } } } },
      },
      orderBy: { materia: { nombre: 'asc' } },
    });

    const [notasDelAnio, config] = await Promise.all([
      prisma.nota.findMany({
        where: { estudianteId: estudiante.id, materiaProgramadaId: { in: programaciones.map((p) => p.id) } },
      }),
      prisma.configuracion.findFirst(),
    ]);

    // La clase de un docente desactivado solo se muestra si el estudiante tiene
    // notas en ella (historial); si no, es una clase vacía que confunde.
    const conNotas = new Set(notasDelAnio.map((n) => n.materiaProgramadaId));
    const visibles = programaciones.filter((p) => p.docente?.usuario?.activo !== false || conNotas.has(p.id));

    // Las materias se cargan en paralelo (antes, una tras otra)
    const contextos = await Promise.all(visibles.map((p) => cargarContexto(p.id, trimestre, undefined, p)));

    const materias = [];
    for (const [i, p] of visibles.entries()) {
      const ctx = contextos[i];
      const calculo = calcularDesdeContexto(ctx, estudiante.id);
      const misValores = ctx.valoresPorEstudiante.get(estudiante.id) || new Map();
      const miAsistencia = ctx.asistenciaPorEstudiante.get(estudiante.id) || { presentes: 0, justificados: 0, atrasos: 0, ausentes: 0, total: 0 };
      const valorAsis = valorAsistencia(miAsistencia);

      // Detalle de MIS casillas: cuenta = si entra al promedio
      const detalle = {};
      for (const dimension of DIMENSIONES) {
        detalle[dimension] = ctx.casillas
          .filter((c) => c.dimension === dimension)
          .map((c) => {
            if (c.esAsistencia) {
              return { nombre: 'Asistencia', esAsistencia: true, valor: valorAsis, cuenta: valorAsis !== null, asistencia: miAsistencia };
            }
            // Vacía = aún no calificada (deja el componente pendiente); un 0 sí cuenta
            const propio = misValores.get(c.id);
            const calificada = Number.isInteger(propio);
            const noPresentado = Boolean(ctx.noPresentadosPorEstudiante?.get(estudiante.id)?.has(c.id));
            return { nombre: c.nombre, orden: c.orden, esAsistencia: false, valor: calificada ? propio : null, cuenta: calificada, noPresentado };
          });
      }

      const nota = ctx.notasPorEstudiante.get(estudiante.id);
      const porTrimestre = { 1: null, 2: null, 3: null };
      const trimestresPendientes = [];
      for (const n of notasDelAnio.filter((x) => x.materiaProgramadaId === p.id)) {
        porTrimestre[n.trimestre] = n.total;
        if (n.total === null) trimestresPendientes.push(n.trimestre);
      }
      const totales = Object.values(porTrimestre).filter((t) => t !== null);

      materias.push({
        materiaProgramadaId: p.id,
        materia: p.materia.nombre,
        docente: p.docente?.usuario?.nombre || null,
        nota: nota ? {
          ser: nota.ser, saber: nota.saber, hacer: nota.hacer,
          autoevaluacion: nota.autoevaluacion, total: nota.total, aprobado: nota.aprobado,
          pendiente: nota.total === null,
          pendientes: calculo.pendientes,
        } : null,
        detalle,
        trimestres: porTrimestre,
        trimestresPendientes,
        // Si algún trimestre registrado está pendiente, la nota anual también
        anual: trimestresPendientes.length
          ? { nota: null, pendiente: true, trimestresConNota: totales.length, parcial: true }
          : { nota: notaAnual(totales), pendiente: false, trimestresConNota: totales.length, parcial: totales.length < 3 },
      });
    }

    res.json({
      gestion,
      trimestre,
      trimestreActivo: enCurso ? activo.trimestre : null,
      estadoInscripcion: inscripcion.estado,
      umbralAprobacion: config?.umbralAprobacion || 51,
      materias,
    });
  } catch (error) {
    console.error('Error en getMisNotas:', error?.message);
    res.status(500).json({ error: 'Error al obtener notas' });
  }
};

// 2. Obtener horario semanal
exports.getMiHorario = async (req, res) => {
  try {
    const estudiante = await getEstudiantePerfil(req.user.id);
    // Mismo criterio que «Mis notas»: la gestión vigente (o la pedida, de su historial)
    const inscripcion = await inscripcionConsultada(req, estudiante);
    if (inscripcion.error) return res.status(inscripcion.status).json({ error: inscripcion.error });
    const gestion = inscripcion.gestion;

    const todas = await prisma.materiaProgramada.findMany({
      where: { cursoId: inscripcion.cursoId, gestion },
      include: {
        materia: true,
        // Solo el nombre del docente: nunca devolver el objeto usuario completo
        // (contiene password y twoFactorSecret).
        docente: {
          select: {
            // activo: para mostrar "Docente por asignar" si el docente fue desactivado
            usuario: { select: { nombre: true, activo: true } }
          }
        },
        // Horas de clase por períodos
        bloques: { select: { id: true, dia: true, periodoInicio: true, cantidad: true } },
      }
    });

    // La asignación de un docente desactivado solo se muestra si tiene períodos
    // (aparece como «Docente por asignar»); sin períodos es historial y se omite,
    // igual que en «Mis notas».
    const programaciones = todas.filter((p) => p.docente?.usuario?.activo !== false || p.bloques.length > 0);
    res.json(programaciones);
  } catch (error) {
    console.error('Error en getMiHorario:', error?.message);
    res.status(500).json({ error: 'Error al obtener horario' });
  }
};

// 3. Obtener resumen de asistencia
exports.getMiAsistencia = async (req, res) => {
  try {
    const estudiante = await getEstudiantePerfil(req.user.id);

    // Solo la gestión en curso, igual que sus notas y su horario (antes se sumaban
    // las asistencias de todas las gestiones)
    const inscripcion = await inscripcionConsultada(req, estudiante);
    if (inscripcion.error) return res.status(inscripcion.status).json({ error: inscripcion.error });
    const gestion = inscripcion.gestion;
    const asistencias = await prisma.asistencia.findMany({
      where: { estudianteId: estudiante.id, materiaProgramada: { gestion } },
      select: { fecha: true, estado: true, materiaProgramada: { select: { materia: { select: { nombre: true } } } } },
    });

    // Agrupar por materia (solo fechas lectivas: lo demás es historial)
    const resumen = {};
    soloLectivas(asistencias, await periodosLectivos(prisma, gestion)).forEach(a => {
      const materiaNombre = a.materiaProgramada.materia.nombre;
      if (!resumen[materiaNombre]) {
        resumen[materiaNombre] = { presentes: 0, ausentes: 0, justificados: 0, atrasos: 0, total: 0 };
      }
      resumen[materiaNombre].total++;
      if (a.estado === 'PRESENTE') resumen[materiaNombre].presentes++;
      if (a.estado === 'AUSENTE') resumen[materiaNombre].ausentes++;
      if (a.estado === 'JUSTIFICADO') resumen[materiaNombre].justificados++;
      if (a.estado === 'ATRASO') resumen[materiaNombre].atrasos++;
    });

    // Formatear a array
    const data = Object.keys(resumen).map(materia => {
      const stats = resumen[materia];
      // Solo la falta resta: licencia (JUSTIFICADO) y atraso cuentan como asistencia.
      // El % es sobre el total de clases registradas.
      const porcentaje = stats.total > 0 ? Math.round(((stats.presentes + stats.justificados + stats.atrasos) / stats.total) * 100) : 0;
      return {
        materia,
        faltas: stats.ausentes,
        porcentaje,
        total: stats.total
      };
    });

    res.json(data);
  } catch (error) {
    console.error('Error en getMiAsistencia:', error.message);
    res.status(500).json({ error: 'Error al obtener asistencia' });
  }
};

// 4. Obtener última predicción de riesgo IA
exports.getMiPrediccion = async (req, res) => {
  try {
    // Predicciones pausadas: no se envían datos de riesgo
    if (!iaHabilitada()) {
      return res.json({ ...PREDICCION_NO_DISPONIBLE, nivelRiesgo: 'NO_DISPONIBLE' });
    }

    const estudiante = await getEstudiantePerfil(req.user.id);
    const inscripcion = await inscripcionConsultada(req, estudiante);
    if (inscripcion.error) return res.status(inscripcion.status).json({ error: inscripcion.error });

    const prediccion = await prisma.prediccionRiesgo.findFirst({
      // solo del modelo vigente y de la gestión consultada (018)
      where: { estudianteId: estudiante.id, gestion: inscripcion.gestion, ...filtroModeloVigente() },
      orderBy: { generadoEn: 'desc' }
    });

    // Si no hay predicción todavía, devolver un estado por defecto
    if (!prediccion) {
      return res.json({
        nivelRiesgo: 'SIN_EVALUAR',
        probabilidad: 0,
        promedioNotas: 0,
        porcentajeAsistencia: 0,
        trimestre: 1
      });
    }

    res.json(prediccion);
  } catch (error) {
    console.error('Error en getMiPrediccion:', error?.message);
    res.status(500).json({ error: 'Error al obtener predicción IA' });
  }
};

// 6. Mi código QR de asistencia (dinámico: cambia cada 30 s).
//    GET /api/estudiante/qr → { imagen (PNG en data URL), segundosRestantes, expiraEn }
//    El QR solo contiene un código aleatorio firmado por el servidor; ningún dato personal.
exports.getMiQR = async (req, res) => {
  try {
    if (!qrAsistencia.qrConfigurado()) {
      return res.status(503).json({ error: 'El código QR de asistencia no está disponible por ahora' });
    }
    const estudiante = await getEstudiantePerfil(req.user.id);
    const { contenido, segundosRestantes, expiraEn } = qrAsistencia.generarContenido(estudiante.id);
    const imagen = await QRCode.toDataURL(contenido, { errorCorrectionLevel: 'M', margin: 2, width: 320 });
    res.set('Cache-Control', 'no-store');
    res.json({ imagen, segundosRestantes, expiraEn });
  } catch (error) {
    if (error.message === 'Perfil de estudiante no encontrado') {
      return res.status(404).json({ error: error.message });
    }
    console.error('Error en getMiQR:', error?.message);
    res.status(500).json({ error: 'No se pudo generar tu código QR' });
  }
};

// 6. Datos del encabezado del boletín imprimible (solo los del propio estudiante).
//    GET /api/estudiante/datos-boletin
exports.getDatosBoletin = async (req, res) => {
  try {
    const { datosCaratula, anioEscolaridad } = require('../lib/caratulaRegistro');
    const [estudiante, director] = await Promise.all([
      prisma.estudiante.findUnique({
        where: { usuarioId: req.user.id },
        select: { id: true, cursoId: true, gestion: true, usuario: { select: { nombre: true } }, curso: { select: { nivel: true, paralelo: true } } },
      }),
      prisma.usuario.findFirst({ where: { rol: 'DIRECTOR', activo: true }, select: { nombre: true }, orderBy: { creadoEn: 'asc' } }),
    ]);
    if (!estudiante) return res.status(404).json({ error: 'Perfil de estudiante no encontrado' });
    // Curso y gestión del boletín: los de la gestión consultada (018)
    const inscripcion = await inscripcionConsultada(req, estudiante);
    if (inscripcion.error) return res.status(inscripcion.status).json({ error: inscripcion.error });
    const curso = inscripcion.curso || estudiante.curso;
    const caratula = datosCaratula();
    res.json({
      unidadEducativa: caratula.nombreUE,
      estudiante: estudiante.usuario.nombre.toUpperCase(),
      director: (director?.nombre || '').toUpperCase(),
      anio: anioEscolaridad(curso.nivel),
      paralelo: curso.paralelo,
      gestion: inscripcion.gestion,
    });
  } catch (error) {
    console.error('Error al obtener los datos del boletín:', error?.message);
    res.status(500).json({ error: 'No se pudieron obtener los datos del boletín' });
  }
};
