const express = require('express');
const router = express.Router();
const notasController = require('../controllers/notas.controller');
const authMiddleware = require('../middleware/authMiddleware');
const { limiteImportacion } = require('../middleware/limites');

// Consultas: PROFESOR (solo sus materias) y DIRECTOR (todas, solo lectura)
router.get('/mis-materias', authMiddleware(['PROFESOR', 'DIRECTOR']), notasController.getMisMaterias);
router.get('/gestiones', authMiddleware(['PROFESOR', 'DIRECTOR']), notasController.getGestiones);
router.get('/periodo-actual', authMiddleware(['PROFESOR', 'DIRECTOR']), notasController.getPeriodoActual);
router.get('/planilla', authMiddleware(['PROFESOR', 'DIRECTOR']), notasController.getPlanilla);
router.get('/datos-centralizador', authMiddleware(['PROFESOR', 'DIRECTOR']), notasController.getDatosCentralizador);
// Registro oficial (.xlsm) de la materia: mismo acceso que la planilla
router.get('/registro-excel', authMiddleware(['PROFESOR', 'DIRECTOR']), notasController.exportarRegistro);

// Registro de notas: solo el PROFESOR de la materia (el Director solo ve)
router.put('/casillas', authMiddleware(['PROFESOR']), notasController.guardarCasillas);
router.put('/calificaciones', authMiddleware(['PROFESOR']), notasController.guardarCalificaciones);

// Importar el registro oficial llenado en Excel: el cuerpo es el archivo (max. 5 MB).
// Primero se autentica, luego se aplica el límite por docente (C-01) y después se lee
// el archivo; nunca se ejecutan sus macros.
const recibirExcel = express.raw({ type: 'application/octet-stream', limit: '5mb' });
router.post('/importar-excel/vista-previa', authMiddleware(['PROFESOR']), limiteImportacion, recibirExcel, notasController.vistaPreviaImportacion);
router.post('/importar-excel/confirmar', authMiddleware(['PROFESOR']), limiteImportacion, recibirExcel, notasController.confirmarImportacion);

module.exports = router;
