const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const speakeasy = require('speakeasy');
const QRCode = require('qrcode');
const prisma = require('../lib/prisma');
const { cifrar, descifrar } = require('../lib/cifrado');
const { esContrasenaRobusta, MENSAJE_CONTRASENA, COSTO_BCRYPT } = require('../lib/validaciones');
const acceso = require('../services/accesoService');
const dispositivos = require('../services/dispositivosConfianzaService');
const { registrarEventoCuenta } = require('../services/auditoriaService');

// Sesión final (tras la verificación en dos pasos o con un dispositivo de confianza)
const sesionFinal = (user) => ({
  token: jwt.sign(
    { id: user.id, rol: user.rol, email: user.email, tv: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '4h' }
  ),
  user: {
    id: user.id,
    nombre: user.nombre,
    email: user.email,
    rol: user.rol,
    estudianteId: user.estudiante?.id,
    docenteId: user.docente?.id,
  },
});

// Tras un código correcto: si el usuario lo pidió y su rol lo permite, este
// navegador queda de confianza 15 días. Si falla (p. ej. script 016 sin aplicar),
// el ingreso sigue normal y solo se informa que no se recordó el dispositivo.
async function recordarDispositivo(req, user) {
  if (req.body?.confiarDispositivo !== true || !dispositivos.puedeConfiar(user.rol)) return {};
  try {
    const d = await dispositivos.confiar(user, req.get('user-agent'));
    await registrarEventoCuenta(prisma, {
      usuarioAfectadoId: user.id, realizadoPorId: user.id, evento: 'DISPOSITIVO_CONFIANZA',
      detalle: { dispositivo: req.get('user-agent') ? dispositivos._internos.nombreDispositivo(req.get('user-agent')) : null, vence: d.expiraEn.toISOString() },
    });
    return { dispositivo: d };
  } catch (error) {
    console.error('No se pudo recordar el dispositivo:', error.message);
    return { dispositivoNoRecordado: true };
  }
}

// Huella del hash de la contraseña para el token de recuperación: un HMAC que
// no revela nada del hash (antes se enviaban sus primeros 16 caracteres) y que
// deja de servir en cuanto la contraseña cambia (token de un solo uso).
const claveHuella = () => crypto.createHash('sha256').update(`password-reset:${process.env.JWT_SECRET}`).digest();
const huellaDe = (hashContrasena) => crypto.createHmac('sha256', claveHuella()).update(hashContrasena).digest('base64url');
const huellasIguales = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

const loginAttempts = new Map();
const twoFactorAttempts = new Map();
const passwordResetAttempts = new Map();
const MAX_ATTEMPTS = 5;
const LOCK_TIME_MS = 15 * 60 * 1000;

const isRateLimited = (attempts, key) => {
  const attempt = attempts.get(key);
  return Boolean(attempt && attempt.blockedUntil > Date.now());
};

const recordFailure = (attempts, key) => {
  const attempt = attempts.get(key) || { count: 0, blockedUntil: 0, ultimo: 0 };
  attempt.count += 1;
  attempt.ultimo = Date.now();
  if (attempt.count >= MAX_ATTEMPTS) {
    attempt.blockedUntil = Date.now() + LOCK_TIME_MS;
    attempt.count = 0;
  }
  attempts.set(key, attempt);
};

const clearFailures = (attempts, key) => {
  attempts.delete(key);
};

// Clave de intentos por IP + cuenta (LB-09): quien falla desde una red no
// bloquea a la misma cuenta cuando entra desde otra (evita el bloqueo dirigido,
// p. ej. contra el Director). El límite por IP está en middleware/limites.js.
const claveIntentos = (req, cuenta) => `${req.ip}|${cuenta}`;

// Limpieza periódica: los registros vencidos se borran para que la memoria no crezca
const limpiarIntentos = () => {
  const ahora = Date.now();
  for (const mapa of [loginAttempts, twoFactorAttempts, passwordResetAttempts]) {
    for (const [clave, intento] of mapa) {
      if (intento.blockedUntil < ahora && intento.ultimo < ahora - LOCK_TIME_MS) mapa.delete(clave);
    }
  }
};
setInterval(limpiarIntentos, 10 * 60 * 1000).unref();

// Segundo paso del inicio de sesión (verificación en dos pasos obligatoria):
// pide el código TOTP o, si aún no la activó, entrega el QR para activarla.
async function pasoDosFactores(user, { dispositivo } = {}) {
  const puedeConfiar = dispositivos.puedeConfiar(user.rol);
  // PASO 1 de 2FA: si tiene 2FA activo, emitir pre-token corto y pedir código TOTP,
  // salvo en un dispositivo de confianza vigente (solo Director, Administrativo y Docente).
  if (user.twoFactorEnabled) {
    if (dispositivo && await dispositivos.esDeConfianza(user, dispositivo)) {
      try {
        await registrarEventoCuenta(prisma, {
          usuarioAfectadoId: user.id, realizadoPorId: user.id, evento: 'INGRESO_DISPOSITIVO_CONFIANZA',
        });
      } catch (error) {
        console.error('Auditoría del ingreso con dispositivo de confianza:', error.message);
      }
      return { ...sesionFinal(user), dispositivoDeConfianza: true };
    }
    const tempToken = jwt.sign(
      { id: user.id, purpose: '2fa-pending' },
      process.env.JWT_SECRET,
      { expiresIn: '5m' }
    );
    return { requires2FA: true, tempToken, puedeConfiar };
  }

  const secret = speakeasy.generateSecret({
    name: `UE La Paz A (${user.email})`,
    issuer: 'UE La Paz A',
    length: 32,
  });

  await prisma.usuario.update({
    where: { id: user.id },
    data: { twoFactorSecret: cifrar(secret.base32), twoFactorEnabled: false },
  });

  const qrDataUrl = await QRCode.toDataURL(secret.otpauth_url);
  const tempToken = jwt.sign(
    { id: user.id, purpose: '2fa-setup-pending' },
    process.env.JWT_SECRET,
    { expiresIn: '10m' }
  );

  return {
    requiresSetup2FA: true,
    puedeConfiar,
    tempToken,
    qrDataUrl,
    manualKey: secret.base32,
  };

}

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email y contraseña requeridos' });
    }

    const emailKey = String(email).trim().toLowerCase();
    if (isRateLimited(loginAttempts, claveIntentos(req, emailKey))) {
      return res.status(429).json({ error: 'Demasiados intentos. Intente en 15 minutos.' });
    }

    const user = await prisma.usuario.findUnique({
      where: { email: emailKey },
      include: {
        estudiante: true,
        docente: true,
      }
    });

    if (!user || !user.activo) {
      recordFailure(loginAttempts, claveIntentos(req, emailKey));
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      recordFailure(loginAttempts, claveIntentos(req, emailKey));
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    clearFailures(loginAttempts, claveIntentos(req, emailKey));

    // Hash antiguo con costo menor al actual: se vuelve a calcular con la
    // contraseña recién verificada (nunca se guarda en texto plano). Si falla,
    // el inicio de sesión sigue igual.
    try {
      if (bcrypt.getRounds(user.password) < COSTO_BCRYPT) {
        await prisma.usuario.update({
          where: { id: user.id },
          data: { password: await bcrypt.hash(password, COSTO_BCRYPT) },
        });
      }
    } catch (err) {
      console.error('No se pudo actualizar el costo del hash:', err.message);
    }

    // Contraseña temporal (creada por la Dirección): antes de la verificación en
    // dos pasos, la persona debe crear su contraseña personal
    if (user.debeCambiarPassword) {
      if (user.passwordTemporalExpira && user.passwordTemporalExpira < new Date()) {
        return res.status(401).json({ error: 'La contraseña temporal venció. Pida una nueva a la Dirección.' });
      }
      const tempToken = jwt.sign(
        { id: user.id, purpose: 'password-change-pending', tv: user.tokenVersion },
        process.env.JWT_SECRET,
        { expiresIn: '10m' }
      );
      return res.json({ requiresPasswordChange: true, tempToken });
    }

    return res.json(await pasoDosFactores(user, { dispositivo: req.body.dispositivo }));
  } catch (error) {
    console.error('Login error:', error?.message);
    res.status(500).json({ error: 'Server error during login' });
  }
};

// POST /api/auth/primer-ingreso — { tempToken, nuevaPassword }
// Primer inicio de sesión con contraseña temporal: crea la contraseña personal y
// continúa con la verificación en dos pasos.
const primerIngreso = async (req, res) => {
  try {
    const { tempToken, nuevaPassword } = req.body || {};
    let decoded;
    try {
      decoded = jwt.verify(String(tempToken || ''), process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
      return res.status(401).json({ error: 'La sesión para crear la contraseña venció. Inicie sesión otra vez.' });
    }
    if (decoded.purpose !== 'password-change-pending' || !decoded.id) return res.status(401).json({ error: 'Solicitud no válida' });
    const actual = await prisma.usuario.findUnique({ where: { id: decoded.id }, select: { tokenVersion: true } });
    if (!actual || actual.tokenVersion !== decoded.tv) return res.status(401).json({ error: 'La solicitud ya no es válida. Inicie sesión otra vez.' });
    const user = await acceso.cambiarContrasenaInicial(decoded.id, nuevaPassword);
    return res.json(await pasoDosFactores(user));
  } catch (error) {
    if (error instanceof acceso.ErrorAcceso) return res.status(error.status).json({ error: error.message });
    console.error('Error en el primer ingreso:', error.message);
    return res.status(500).json({ error: 'No se pudo guardar la contraseña' });
  }
};

// POST /api/auth/invitacion/verificar — { token } → nombre y correo de la cuenta
const verificarInvitacion = async (req, res) => {
  try {
    res.json(await acceso.verificarInvitacion(req.body?.token));
  } catch (error) {
    if (error instanceof acceso.ErrorAcceso) return res.status(error.status).json({ error: error.message });
    console.error('Error al verificar la invitación:', error.message);
    return res.status(500).json({ error: 'No se pudo verificar la invitación' });
  }
};

// POST /api/auth/invitacion/aceptar — { token, password } (un solo uso)
const aceptarInvitacion = async (req, res) => {
  try {
    const r = await acceso.aceptarInvitacion(req.body?.token, req.body?.password);
    res.json({ ok: true, email: r.email, mensaje: 'Contraseña creada. Ya puede iniciar sesión.' });
  } catch (error) {
    if (error instanceof acceso.ErrorAcceso) return res.status(error.status).json({ error: error.message });
    console.error('Error al aceptar la invitación:', error.message);
    return res.status(500).json({ error: 'No se pudo crear la contraseña' });
  }
};

// POST /api/auth/2fa/authenticate — valida tempToken + TOTP y emite JWT final.
const authenticate = async (req, res) => {
  try {
    const { tempToken, code } = req.body;
    if (!tempToken || !/^\d{6}$/.test(String(code || '').trim())) {
      return res.status(400).json({ error: 'Token temporal y código de 6 dígitos requeridos' });
    }

    let decoded;
    try {
      decoded = jwt.verify(tempToken, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
      return res.status(401).json({ error: 'Sesión 2FA expirada, inicia de nuevo' });
    }

    if (decoded.purpose !== '2fa-pending') {
      return res.status(401).json({ error: 'Token no válido para 2FA' });
    }

    const attemptKey = `2fa:${decoded.id}`;
    if (isRateLimited(twoFactorAttempts, attemptKey)) {
      return res.status(429).json({ error: 'Demasiados códigos incorrectos. Espere 15 minutos.' });
    }

    const user = await prisma.usuario.findUnique({
      where: { id: decoded.id },
      include: { estudiante: true, docente: true },
    });

    if (!user || !user.activo || !user.twoFactorEnabled || !user.twoFactorSecret) {
      return res.status(401).json({ error: 'No autorizado' });
    }

    const valido = speakeasy.totp.verify({
      secret: descifrar(user.twoFactorSecret),
      encoding: 'base32',
      token: String(code).trim(),
      window: 1,
    });

    if (!valido) {
      recordFailure(twoFactorAttempts, attemptKey);
      return res.status(401).json({ error: 'Código 2FA inválido' });
    }

    clearFailures(twoFactorAttempts, attemptKey);

    res.json({ ...sesionFinal(user), ...(await recordarDispositivo(req, user)) });
  } catch (error) {
    console.error('2FA authenticate error:', error?.message);
    res.status(500).json({ error: 'Error al verificar 2FA' });
  }
};

const setupAuthenticate = async (req, res) => {
  try {
    const { tempToken, code } = req.body;
    if (!tempToken || !/^\d{6}$/.test(String(code || '').trim())) {
      return res.status(400).json({ error: 'Token y código de 6 dígitos requeridos' });
    }

    let decoded;
    try {
      decoded = jwt.verify(tempToken, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
      return res.status(401).json({ error: 'Sesión expirada, ingrese de nuevo' });
    }

    if (decoded.purpose !== '2fa-setup-pending') {
      return res.status(401).json({ error: 'Token no válido para activar 2FA' });
    }

    const attemptKey = `setup:${decoded.id}`;
    if (isRateLimited(twoFactorAttempts, attemptKey)) {
      return res.status(429).json({ error: 'Demasiados códigos incorrectos. Espere 15 minutos.' });
    }

    const user = await prisma.usuario.findUnique({
      where: { id: decoded.id },
      include: { estudiante: true, docente: true },
    });

    if (!user || !user.activo || !user.twoFactorSecret) {
      return res.status(401).json({ error: 'No autorizado' });
    }

    const valido = speakeasy.totp.verify({
      secret: descifrar(user.twoFactorSecret),
      encoding: 'base32',
      token: String(code).trim(),
      window: 1,
    });

    if (!valido) {
      recordFailure(twoFactorAttempts, attemptKey);
      return res.status(401).json({ error: 'Código 2FA inválido' });
    }

    await prisma.usuario.update({
      where: { id: user.id },
      data: { twoFactorEnabled: true },
    });
    clearFailures(twoFactorAttempts, attemptKey);

    res.json({ ...sesionFinal(user), ...(await recordarDispositivo(req, user)) });
  } catch (error) {
    console.error('2FA setup authenticate error:', error?.message);
    res.status(500).json({ error: 'No se pudo activar 2FA' });
  }
};

const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || !String(email).includes('@')) {
      return res.status(400).json({ error: 'Correo requerido' });
    }

    const emailKey = String(email).trim().toLowerCase();
    const user = await prisma.usuario.findUnique({ where: { email: emailKey } });
    // Cuenta válida → HMAC del hash; si no, un valor aleatorio del mismo tamaño:
    // la respuesta es indistinguible y no permite saber si la cuenta existe.
    const fingerprint = user?.activo && user?.twoFactorEnabled && user?.twoFactorSecret
      ? huellaDe(user.password)
      : crypto.randomBytes(32).toString('base64url');

    const tempToken = jwt.sign(
      { email: emailKey, purpose: 'password-reset-pending', fingerprint },
      process.env.JWT_SECRET,
      { expiresIn: '5m' }
    );

    res.json({
      ok: true,
      message: 'Si la cuenta existe y tiene 2FA, ingrese el código de su app.',
      tempToken,
    });
  } catch (error) {
    console.error('Forgot password error:', error?.message);
    res.status(500).json({ error: 'No se pudo iniciar la recuperación' });
  }
};

const resetPassword = async (req, res) => {
  try {
    const { tempToken, code, newPassword } = req.body;
    if (!tempToken || !/^\d{6}$/.test(String(code || '').trim()) || !newPassword) {
      return res.status(400).json({ error: 'Token, código de 6 dígitos y nueva contraseña requeridos' });
    }
    if (!esContrasenaRobusta(newPassword)) {
      return res.status(400).json({ error: MENSAJE_CONTRASENA });
    }

    let decoded;
    try {
      decoded = jwt.verify(tempToken, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
      return res.status(401).json({ error: 'Sesión expirada, solicite recuperación de nuevo' });
    }

    if (decoded.purpose !== 'password-reset-pending' || !decoded.email) {
      return res.status(401).json({ error: 'Token no válido para recuperación' });
    }

    const resetKey = claveIntentos(req, `reset:${decoded.email}`);
    if (isRateLimited(passwordResetAttempts, resetKey)) {
      return res.status(429).json({ error: 'Demasiados intentos. Intente en 15 minutos.' });
    }

    const user = await prisma.usuario.findUnique({ where: { email: decoded.email } });
    const validFingerprint = Boolean(user?.password) && huellasIguales(huellaDe(user.password), decoded.fingerprint);

    if (!user || !user.activo || !user.twoFactorEnabled || !user.twoFactorSecret || !validFingerprint) {
      recordFailure(passwordResetAttempts, resetKey);
      return res.status(401).json({ error: 'No se pudo restablecer la contraseña' });
    }

    const valido = speakeasy.totp.verify({
      secret: descifrar(user.twoFactorSecret),
      encoding: 'base32',
      token: String(code).trim(),
      window: 1,
    });

    if (!valido) {
      recordFailure(passwordResetAttempts, resetKey);
      return res.status(401).json({ error: 'Código 2FA inválido' });
    }

    await prisma.usuario.update({
      where: { id: user.id },
      // Nueva contraseña → se cierran todas las sesiones abiertas
      data: { password: await bcrypt.hash(newPassword, COSTO_BCRYPT), tokenVersion: { increment: 1 }, debeCambiarPassword: false, passwordTemporalExpira: null },
    });

    clearFailures(passwordResetAttempts, resetKey);
    res.json({ ok: true, message: 'Contraseña actualizada correctamente' });
  } catch (error) {
    console.error('Reset password error:', error?.message);
    res.status(500).json({ error: 'No se pudo restablecer la contraseña' });
  }
};

const getMe = async (req, res) => {
  try {
    const user = await prisma.usuario.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        nombre: true,
        email: true,
        rol: true,
        activo: true,
        twoFactorEnabled: true,
      }
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(user);
  } catch (error) {
    console.error('Get user info error:', error?.message);
    res.status(500).json({ error: 'Server error fetching user info' });
  }
};

// POST /api/auth/cerrar-sesiones — cierra TODAS las sesiones del usuario
// (en cualquier dispositivo), incluida la actual.
const cerrarSesiones = async (req, res) => {
  try {
    await prisma.usuario.update({
      where: { id: req.user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    res.json({ ok: true, message: 'Se cerraron todas tus sesiones' });
  } catch (error) {
    console.error('Cerrar sesiones error:', error.message);
    res.status(500).json({ error: 'No se pudieron cerrar las sesiones' });
  }
};

// GET /api/auth/dispositivos — dispositivos de confianza vigentes del usuario
const listarDispositivos = async (req, res) => {
  try {
    if (!dispositivos.puedeConfiar(req.user.rol)) return res.json({ disponible: false, dias: dispositivos.DIAS_CONFIANZA, dispositivos: [] });
    const user = await prisma.usuario.findUnique({ where: { id: req.user.id }, select: { id: true, tokenVersion: true } });
    res.json({ disponible: true, dias: dispositivos.DIAS_CONFIANZA, dispositivos: await dispositivos.listar(user) });
  } catch (error) {
    console.error('Listar dispositivos de confianza:', error.message);
    res.status(500).json({ error: 'No se pudieron cargar los dispositivos de confianza' });
  }
};

// DELETE /api/auth/dispositivos/:id  ·  DELETE /api/auth/dispositivos (todos)
const quitarDispositivos = async (req, res) => {
  try {
    const id = req.params.id ?? null;
    if (id !== null && !/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'Dispositivo no válido' });
    const n = await dispositivos.quitar(req.user.id, id);
    if (id && !n) return res.status(404).json({ error: 'Dispositivo no encontrado' });
    if (n) {
      await registrarEventoCuenta(prisma, {
        usuarioAfectadoId: req.user.id, realizadoPorId: req.user.id, evento: 'DISPOSITIVO_CONFIANZA_QUITADO', detalle: { cantidad: n },
      });
    }
    res.json({ ok: true, quitados: n });
  } catch (error) {
    console.error('Quitar dispositivos de confianza:', error.message);
    res.status(500).json({ error: 'No se pudo quitar el dispositivo' });
  }
};

module.exports = {
  listarDispositivos,
  quitarDispositivos,
  primerIngreso,
  verificarInvitacion,
  aceptarInvitacion,
  cerrarSesiones,
  login,
  authenticate,
  setupAuthenticate,
  forgotPassword,
  resetPassword,
  getMe,
};
