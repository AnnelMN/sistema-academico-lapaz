const prisma = require('../lib/prisma');
const { iaHabilitada, PREDICCION_NO_DISPONIBLE } = require('../services/iaService');
const { idsUltimasPredicciones } = require('../services/prediccionesService');
const { periodoActivo } = require('../services/periodoService');
const cursoService = require('../services/cursoService');
const materiaService = require('../services/materiaService');
const { soloLectivas, periodosLectivos } = require('../lib/fechasLectivas');

// MATERIAS
// Materias con su número de programaciones (services/materiaService.js)
const getMaterias = async (req, res) => {
  try {
    res.json(await materiaService.listarMaterias(prisma));
  } catch (error) {
    console.error('Error fetching materias:', error);
    res.status(500).json({ error: 'No se pudieron cargar las materias' });
  }
};

const createMateria = async (req, res) => {
  try {
    const { status, body } = await materiaService.crearMateria(prisma, req.body);
    res.status(status).json(body);
  } catch (error) {
    console.error('Error creating materia:', error);
    res.status(500).json({ error: 'No se pudo registrar la materia. Inténtalo de nuevo.' });
  }
};

const updateMateria = async (req, res) => {
  try {
    const { status, body } = await materiaService.actualizarMateria(prisma, req.params.id, req.body);
    res.status(status).json(body);
  } catch (error) {
    console.error('Error updating materia:', error);
    res.status(500).json({ error: 'No se pudo guardar la materia. Inténtalo de nuevo.' });
  }
};

// CURSOS
// Lista de cursos con estudiantes activos y materias programadas (services/cursoService.js)
const getCursos = async (req, res) => {
  try {
    res.json(await cursoService.listarCursos(prisma));
  } catch (error) {
    console.error('Error fetching cursos:', error);
    res.status(500).json({ error: 'No se pudieron cargar los cursos' });
  }
};

const createCurso = async (req, res) => {
  try {
    const { status, body } = await cursoService.crearCurso(prisma, req.body);
    res.status(status).json(body);
  } catch (error) {
    console.error('Error creating curso:', error);
    res.status(500).json({ error: 'No se pudo registrar el curso. Inténtalo de nuevo.' });
  }
};

// Estudiantes activos del curso: solo nombre (services/cursoService.js)
const getEstudiantesCurso = async (req, res) => {
  try {
    const { status, body } = await cursoService.listarEstudiantesCurso(prisma, req.params.id);
    res.status(status).json(body);
  } catch (error) {
    console.error('Error fetching estudiantes del curso:', error);
    res.status(500).json({ error: 'No se pudo cargar la lista de estudiantes' });
  }
};

const updateCurso = async (req, res) => {
  try {
    const { status, body } = await cursoService.actualizarCurso(prisma, req.params.id, req.body);
    res.status(status).json(body);
  } catch (error) {
    console.error('Error updating curso:', error);
    res.status(500).json({ error: 'No se pudo guardar el curso. Inténtalo de nuevo.' });
  }
};

// DOCENTES
const getDocentes = async (req, res) => {
  try {
    // Obtenemos los docentes junto con sus datos de usuario
    const docentes = await prisma.docente.findMany({
      include: {
        usuario: {
          select: {
            nombre: true,
            email: true,
            activo: true
          }
        }
      }
    });
    // Filtramos solo los activos
    const docentesActivos = docentes.filter(d => d.usuario.activo);
    res.json(docentesActivos);
  } catch (error) {
    console.error('Error fetching docentes:', error);
    res.status(500).json({ error: 'Server error' });
  }
};

// DASHBOARD DIRECTOR
const getDirectorDashboard = async (req, res) => {
  try {
    const config = await prisma.configuracion.findFirst();
    const gestion = config?.gestionActual || new Date().getFullYear();
    // Trimestre activo según las fechas configuradas (null si hoy no hay trimestre)
    const activo = await periodoActivo();
    const trimestre = activo?.trimestre ?? null;
    const umbral = config?.umbralAprobacion || 51;
    const prediccionesDisponibles = iaHabilitada();

    const [totalEstudiantes, cursos, notas, asistencias, predicciones] = await Promise.all([
      prisma.estudiante.count({ where: { usuario: { activo: true } } }),
      prisma.curso.findMany({
        orderBy: [{ nivel: 'asc' }, { paralelo: 'asc' }],
      }),
      // Solo notas completas: una "Calificación pendiente" no se promedia ni aprueba
      prisma.nota.findMany({
        where: { materiaProgramada: { gestion }, total: { not: null } },
        select: {
          estudianteId: true,
          total: true,
          estudiante: {
            select: {
              cursoId: true,
              curso: { select: { nivel: true, paralelo: true } },
            },
          },
        },
      }),
      // Solo fechas lectivas (los registros en fin de semana o descanso son historial)
      Promise.all([prisma.asistencia.findMany({ select: { estado: true, fecha: true } }), periodosLectivos(prisma)])
        .then(([lista, periodos]) => soloLectivas(lista, periodos)),
      // Predicciones pausadas: no se consultan ni se envían datos de riesgo
      !prediccionesDisponibles ? Promise.resolve([]) : idsUltimasPredicciones().then((ids) => prisma.prediccionRiesgo.findMany({
        where: { id: { in: ids } },   // solo la última del modelo vigente por estudiante (R-05)
        orderBy: { generadoEn: 'desc' },
        select: {
          estudianteId: true,
          nivelRiesgo: true,
          probabilidad: true,
          promedioNotas: true,
          porcentajeAsistencia: true,
          estudiante: {
            select: {
              usuario: { select: { nombre: true, activo: true } },
              curso: { select: { nivel: true, paralelo: true } },
            },
          },
        },
      })),
    ]);

    const acumuladoPorEstudiante = new Map();
    const acumuladoPorCurso = new Map();

    for (const nota of notas) {
      const actual = acumuladoPorEstudiante.get(nota.estudianteId) || { suma: 0, cantidad: 0 };
      actual.suma += nota.total;
      actual.cantidad += 1;
      acumuladoPorEstudiante.set(nota.estudianteId, actual);

      const studentNote = { suma: 0, cantidad: 0 };
      const cursoActual = acumuladoPorCurso.get(nota.estudiante.cursoId) || new Map();
      const cursoEstudiante = cursoActual.get(nota.estudianteId) || studentNote;
      cursoEstudiante.suma += nota.total;
      cursoEstudiante.cantidad += 1;
      cursoActual.set(nota.estudianteId, cursoEstudiante);
      acumuladoPorCurso.set(nota.estudiante.cursoId, cursoActual);
    }

    const aprobados = [...acumuladoPorEstudiante.values()].filter(
      ({ suma, cantidad }) => suma / cantidad >= umbral
    ).length;
    const estudiantesConNotas = acumuladoPorEstudiante.size;
    const tasaAprobacion = estudiantesConNotas
      ? Math.round((aprobados / estudiantesConNotas) * 100)
      : 0;

    const asistenciasValidas = asistencias.filter(
      (asistencia) => asistencia.estado !== 'AUSENTE'   // presente, licencia y atraso cuentan como asistió
    ).length;
    const asistenciaMedia = asistencias.length
      ? Math.round((asistenciasValidas / asistencias.length) * 100)
      : 0;

    const latestPredictions = new Map();
    for (const prediccion of predicciones) {
      if (prediccion.estudiante.usuario.activo && !latestPredictions.has(prediccion.estudianteId)) {
        latestPredictions.set(prediccion.estudianteId, prediccion);
      }
    }

    const latest = [...latestPredictions.values()];
    const riesgoAlto = prediccionesDisponibles
      ? latest.filter((prediccion) => prediccion.nivelRiesgo === 'RIESGO_ALTO').length
      : null;

    const estudiantesRiesgo = latest
      .filter((prediccion) => prediccion.nivelRiesgo !== 'SIN_RIESGO')
      .slice(0, 6)
      .map((prediccion) => {
        const curso = prediccion.estudiante.curso;
        const nivel = prediccion.nivelRiesgo;
        return {
          id: prediccion.estudianteId,
          name: prediccion.estudiante.usuario.nombre,
          info: `${curso.nivel}° ${curso.paralelo} · Promedio ${prediccion.promedioNotas.toFixed(1)} · Asistencia ${Math.round(prediccion.porcentajeAsistencia)}%`,
          risk: nivel === 'RIESGO_ALTO' ? 'Alto' : 'Medio',
          nivelRiesgo: nivel,
        };
      });

    const cursosDashboard = cursos
      .filter((curso) => acumuladoPorCurso.has(curso.id))
      .map((curso) => {
      const estudiantesCurso = acumuladoPorCurso.get(curso.id);
      const estudiantes = estudiantesCurso ? [...estudiantesCurso.values()] : [];
      const aprobadosCurso = estudiantes.filter(
        ({ suma, cantidad }) => suma / cantidad >= umbral
      ).length;
      const val = estudiantes.length
        ? Math.round((aprobadosCurso / estudiantes.length) * 100)
        : 0;
      return { id: curso.id, label: `${curso.nivel}° ${curso.paralelo}`, val };
    });

    res.json({
      gestion,
      trimestreActivo: trimestre,
      totalEstudiantes,
      tasaAprobacion,
      asistenciaMedia,
      riesgoAlto,
      cursos: cursosDashboard,
      estudiantesRiesgo,
      prediccionesDisponibles,
      ...(prediccionesDisponibles ? {} : { mensajePredicciones: PREDICCION_NO_DISPONIBLE.mensaje }),
    });
  } catch (error) {
    console.error('Error fetching director dashboard:', error);
    res.status(500).json({ error: 'Server error' });
  }
};

module.exports = {
  getMaterias,
  createMateria,
  updateMateria,
  getCursos,
  createCurso,
  updateCurso,
  getEstudiantesCurso,
  getDocentes,
  getDirectorDashboard,
};
