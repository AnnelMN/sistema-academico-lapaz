const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const {
  getNotificaciones, enviarManual, enviarPrueba, verificar, cancelar, reintentar,
} = require('../controllers/notificaciones.controller');
const { limiteCorreos } = require('../middleware/limites');

// Solo el Director: historial, estado de la cola y acciones sobre los correos
router.use(authMiddleware(['DIRECTOR']));

router.get('/', getNotificaciones);
// Máximo 30 correos manuales (o de prueba) por hora por usuario (evita spam a los padres)
router.post('/manual', limiteCorreos, enviarManual);
router.post('/prueba', limiteCorreos, enviarPrueba);
// Comprueba la conexión con Gmail sin enviar nada
router.post('/verificar', limiteCorreos, verificar);
router.post('/:id/cancelar', cancelar);
router.post('/:id/reintentar', reintentar);

module.exports = router;
