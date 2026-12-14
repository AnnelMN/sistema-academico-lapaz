const express = require('express');
const router = express.Router();
const academicoController = require('../controllers/academico.controller');
const programacionesController = require('../controllers/programaciones.controller');
const authMiddleware = require('../middleware/authMiddleware');
const cargaHoraria = require('../controllers/cargaHoraria.controller');

// Solo el rol ADMINISTRATIVO puede modificar la malla curricular, pero DIRECTOR también podría ver. 
// Dejamos ADMINISTRATIVO por el requerimiento.
router.use(authMiddleware(['ADMINISTRATIVO', 'DIRECTOR']));

// Materias
// El Administrativo CONSULTA las materias y su carga oficial (?nivel=1..6); la
// configuración académica (nombre, niveles y horas) es del Director (2026-12-13).
router.get('/materias', academicoController.getMaterias);
router.post('/materias', authMiddleware(['DIRECTOR']), academicoController.createMateria);
router.put('/materias/:id', authMiddleware(['DIRECTOR']), academicoController.updateMateria);

// Cursos
router.get('/cursos', academicoController.getCursos);
router.post('/cursos', academicoController.createCurso);
router.put('/cursos/:id', academicoController.updateCurso);
router.get('/cursos/:id/estudiantes', academicoController.getEstudiantesCurso);

// Docentes (lista filtrada)
router.get('/docentes', academicoController.getDocentes);

// Dashboard del Director (datos reales)
router.get('/director/dashboard', authMiddleware(['DIRECTOR']), academicoController.getDirectorDashboard);

// Programaciones (Horarios)
router.get('/gestiones', programacionesController.getGestiones);
router.get('/programaciones', programacionesController.getProgramaciones);
router.post('/programaciones', programacionesController.createProgramacion);

// Horario por períodos (bloques) y jornada por curso
router.get('/horarios/curso/:cursoId', programacionesController.getHorarioCurso);
router.post('/horarios/bloques', programacionesController.createBloque);
router.put('/horarios/bloques/:id', programacionesController.updateBloque);
router.delete('/horarios/bloques/:id', programacionesController.deleteBloque);
router.put('/horarios/jornada', programacionesController.updateJornada);

// Carga horaria de los docentes activos (programada, autorizada, disponible; sin n.º de ítem)
router.get('/carga-docentes', cargaHoraria.getCargaDocentes);

module.exports = router;
