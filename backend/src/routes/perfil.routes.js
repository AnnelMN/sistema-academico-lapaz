const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { limitePerfil } = require('../middleware/limites');
const c = require('../controllers/perfil.controller');
const cargaHoraria = require('../controllers/cargaHoraria.controller');

// Perfil propio: los 4 roles (el usuario sale del token, nunca de la solicitud).
// Estudiante, docente y administrativo solo cambian su contraseña; el Director,
// además, sus datos y su correo (el servicio lo valida con el rol de la BD).
router.use(authMiddleware());

router.get('/', c.obtener);
router.put('/', c.actualizar);
// Carga horaria propia (solo docentes; el controlador lo verifica)
router.get('/carga-horaria', cargaHoraria.getMiCarga);

// Acciones sensibles: con límite por usuario
router.post('/contrasena', limitePerfil, c.cambiarContrasena);
router.post('/correo/solicitar', limitePerfil, c.solicitarCambioCorreo);
router.post('/correo/confirmar', limitePerfil, c.confirmarCambioCorreo);
router.post('/correo/cancelar', c.cancelarCambioCorreo);

module.exports = router;
