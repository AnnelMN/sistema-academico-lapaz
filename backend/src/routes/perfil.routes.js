const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { limitePerfil } = require('../middleware/limites');
const c = require('../controllers/perfil.controller');

// Perfil propio: los 4 roles (el usuario sale del token, nunca de la solicitud)
router.use(authMiddleware());

router.get('/', c.obtener);
router.put('/', c.actualizar);

// Foto: el navegador la reduce a 256 px (JPEG); el servidor valida y quita metadatos
router.get('/foto', c.foto);
router.put('/foto', express.raw({ type: 'image/jpeg', limit: '300kb' }), c.subirFoto);
router.delete('/foto', c.quitarFoto);

// Acciones sensibles: con límite por usuario
router.post('/contrasena', limitePerfil, c.cambiarContrasena);
router.post('/correo/solicitar', limitePerfil, c.solicitarCambioCorreo);
router.post('/correo/confirmar', limitePerfil, c.confirmarCambioCorreo);
router.post('/correo/cancelar', c.cancelarCambioCorreo);

module.exports = router;
