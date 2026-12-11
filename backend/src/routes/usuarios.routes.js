const express = require('express');
const router = express.Router();
const {
  getUsuarios, createUsuario, updateUsuario, toggleEstado, reenviarInvitacion, generarTemporal, opcionesAcceso,
} = require('../controllers/usuarios.controller');
const { limiteCorreos } = require('../middleware/limites');
const authMiddleware = require('../middleware/authMiddleware');
const cargaHoraria = require('../controllers/cargaHoraria.controller');

// Protect all routes - only DIRECTOR can access
router.use(authMiddleware(['DIRECTOR']));

router.get('/', getUsuarios);
router.post('/', createUsuario);
router.put('/:id', updateUsuario);
router.patch('/:id/estado', toggleEstado);
// Acceso de la cuenta: el Director nunca escribe ni ve contraseñas personales
router.get('/opciones-acceso', opcionesAcceso);
router.post('/:id/invitacion', limiteCorreos, reenviarInvitacion);
router.post('/:id/contrasena-temporal', generarTemporal);
// Carga horaria autorizada de un docente (designaciones: ítem, interino…; 017)
router.get('/:id/carga-horaria', cargaHoraria.getCargaUsuario);
router.put('/:id/carga-horaria', cargaHoraria.putCargaUsuario);

module.exports = router;
