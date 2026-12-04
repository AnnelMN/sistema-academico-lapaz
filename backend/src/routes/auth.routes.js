const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const twoFactorController = require('../controllers/twoFactor.controller');
const authMiddleware = require('../middleware/authMiddleware');

router.post('/login', authController.login);
router.post('/2fa/authenticate', authController.authenticate);
router.post('/2fa/setup-authenticate', authController.setupAuthenticate);
router.post('/forgot-password', authController.forgotPassword);
router.post('/reset-password', authController.resetPassword);
// Acceso inicial: contraseña personal tras una temporal, e invitaciones por correo
router.post('/primer-ingreso', authController.primerIngreso);
router.post('/invitacion/verificar', authController.verificarInvitacion);
router.post('/invitacion/aceptar', authController.aceptarInvitacion);
router.get('/me', authMiddleware(), authController.getMe);
router.post('/cerrar-sesiones', authMiddleware(), authController.cerrarSesiones);
// Dispositivos de confianza (15 días sin el código; solo Director, Administrativo y Docente)
router.get('/dispositivos', authMiddleware(), authController.listarDispositivos);
router.delete('/dispositivos', authMiddleware(), authController.quitarDispositivos);
router.delete('/dispositivos/:id', authMiddleware(), authController.quitarDispositivos);
router.post('/2fa/setup', authMiddleware(), twoFactorController.setup);
router.post('/2fa/verify-setup', authMiddleware(), twoFactorController.verifySetup);
router.post('/2fa/disable', authMiddleware(), twoFactorController.disable);

module.exports = router;
