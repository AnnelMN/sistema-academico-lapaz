const prisma = require('../lib/prisma');
const horarioService = require('../services/horarioService');

// Asignaciones académicas (materia + docente + curso + gestión) con sus bloques de horario
const getProgramaciones = async (req, res) => {
  try {
    const { cursoId } = req.query;
    const whereClause = {};
    if (typeof cursoId === 'string' && cursoId) whereClause.cursoId = cursoId;

    const programaciones = await prisma.materiaProgramada.findMany({
      where: whereClause,
      include: {
        materia: true,
        docente: {
          include: {
            usuario: { select: { nombre: true, activo: true } }
          }
        },
        curso: true,
        bloques: { select: { id: true, dia: true, periodoInicio: true, cantidad: true } },
      }
    });
    res.json(programaciones);
  } catch (error) {
    console.error('Error fetching programaciones:', error);
    res.status(500).json({ error: 'No se pudieron cargar los horarios' });
  }
};

// El registro de una clase por hora ("Lunes-07:30") se reemplazó por bloques de
// períodos: cada hora creaba una asignación distinta y repartía notas y asistencia.
const createProgramacion = (req, res) => {
  res.status(410).json({ error: 'Esta forma de registrar horarios ya no se usa. Usa POST /api/academico/horarios/bloques (períodos 1.º a 8.º).' });
};

// Envuelve una función del servicio que devuelve { status, body }
const responder = (fn, nombre) => async (req, res) => {
  try {
    const { status, body } = await fn(req);
    res.status(status).json(body);
  } catch (error) {
    console.error(`Error en ${nombre}:`, error);
    res.status(500).json({ error: 'No se pudo completar la operación de horario. Inténtalo de nuevo.' });
  }
};

const getHorarioCurso = responder((req) => horarioService.horarioDeCurso(prisma, req.params.cursoId), 'getHorarioCurso');
const createBloque = responder((req) => horarioService.crearBloque(prisma, req.body), 'createBloque');
const updateBloque = responder((req) => horarioService.actualizarBloque(prisma, req.params.id, req.body), 'updateBloque');
const deleteBloque = responder((req) => horarioService.eliminarBloque(prisma, req.params.id), 'deleteBloque');
const updateJornada = responder((req) => horarioService.guardarJornada(prisma, req.body), 'updateJornada');

module.exports = {
  getProgramaciones,
  createProgramacion,
  getHorarioCurso,
  createBloque,
  updateBloque,
  deleteBloque,
  updateJornada,
};
