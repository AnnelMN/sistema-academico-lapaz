const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { getReporteConsolidado, getReporteCursoMateria } = require('../controllers/reportes.controller');

router.use(authMiddleware(['DIRECTOR']));

router.get('/consolidado', getReporteConsolidado);
router.get('/curso', getReporteCursoMateria);

module.exports = router;
