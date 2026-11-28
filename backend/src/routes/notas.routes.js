const express = require('express');
const router = express.Router();
const notasController = require('../controllers/notas.controller');
const authMiddleware = require('../middleware/authMiddleware');

// Consultas: PROFESOR (solo sus materias) y DIRECTOR (todas, solo lectura)
router.get('/mis-materias', authMiddleware(['PROFESOR', 'DIRECTOR']), notasController.getMisMaterias);
router.get('/periodo-actual', authMiddleware(['PROFESOR', 'DIRECTOR']), notasController.getPeriodoActual);
router.get('/planilla', authMiddleware(['PROFESOR', 'DIRECTOR']), notasController.getPlanilla);
// Registro oficial (.xlsm) de la materia: mismo acceso que la planilla
router.get('/registro-excel', authMiddleware(['PROFESOR', 'DIRECTOR']), notasController.exportarRegistro);

// Registro de notas: solo el PROFESOR de la materia (el Director solo ve)
router.put('/casillas', authMiddleware(['PROFESOR']), notasController.guardarCasillas);
router.put('/calificaciones', authMiddleware(['PROFESOR']), notasController.guardarCalificaciones);

// Importar el registro oficial llenado en Excel: el cuerpo es el archivo (max. 5 MB).
// Primero se autentica y despues se lee el archivo; nunca se ejecutan sus macros.
const recibirExcel = express.raw({ type: 'application/octet-stream', limit: '5mb' });
router.post('/importar-excel/vista-previa', authMiddleware(['PROFESOR']), recibirExcel, notasController.vistaPreviaImportacion);
router.post('/importar-excel/confirmar', authMiddleware(['PROFESOR']), recibirExcel, notasController.confirmarImportacion);

module.exports = router;
