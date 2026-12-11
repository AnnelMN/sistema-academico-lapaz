const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const c = require('../controllers/configuracion.controller');
const cargaHoraria = require('../controllers/cargaHoraria.controller');

// Ajustes institucionales: solo el Director
router.use(authMiddleware(['DIRECTOR']));

router.get('/periodos', c.getPeriodos);
router.post('/periodos/revisar', c.revisarPeriodos);
router.put('/periodos', c.guardarPeriodos);

// Carga horaria docente: parámetros, carga curricular y excepciones (017)
router.get('/carga-horaria', cargaHoraria.getAjustes);
router.put('/carga-horaria/parametros', cargaHoraria.putParametros);
router.put('/carga-horaria/curricular', cargaHoraria.putCurricular);
router.post('/carga-horaria/curricular/copiar', cargaHoraria.postCopiarCurricular);
router.post('/carga-horaria/excepciones', cargaHoraria.postExcepcion);
router.patch('/carga-horaria/excepciones/:id/anular', cargaHoraria.anularExcepcion);

module.exports = router;
