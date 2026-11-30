const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const c = require('../controllers/configuracion.controller');

// Ajustes institucionales: solo el Director
router.use(authMiddleware(['DIRECTOR']));

router.get('/periodos', c.getPeriodos);
router.post('/periodos/revisar', c.revisarPeriodos);
router.put('/periodos', c.guardarPeriodos);

module.exports = router;
