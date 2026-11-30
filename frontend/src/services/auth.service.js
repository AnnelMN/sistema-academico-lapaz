import api from './api';

const login = async (email, password) => {
  const response = await api.post('/api/auth/login', { email, password });
  if (response.data.token) {
    localStorage.setItem('token', response.data.token);
  }
  return response.data;
};

const authenticate2FA = async (tempToken, code) => {
  const response = await api.post('/api/auth/2fa/authenticate', { tempToken, code });
  if (response.data.token) {
    localStorage.setItem('token', response.data.token);
  }
  return response.data;
};

const activate2FA = async (tempToken, code) => {
  const response = await api.post('/api/auth/2fa/setup-authenticate', { tempToken, code });
  if (response.data.token) {
    localStorage.setItem('token', response.data.token);
  }
  return response.data;
};

// Primer ingreso con contraseña temporal: crea la personal y devuelve el paso de 2FA
const primerIngreso = async (tempToken, nuevaPassword) => (await api.post('/api/auth/primer-ingreso', { tempToken, nuevaPassword })).data;

// Invitación por correo (página /activar)
const verificarInvitacion = async (token) => (await api.post('/api/auth/invitacion/verificar', { token })).data;
const aceptarInvitacion = async (token, password) => (await api.post('/api/auth/invitacion/aceptar', { token, password })).data;

const forgotPassword = async (email) => {
  const response = await api.post('/api/auth/forgot-password', { email });
  return response.data;
};

const resetPassword = async (tempToken, code, newPassword) => {
  const response = await api.post('/api/auth/reset-password', { tempToken, code, newPassword });
  return response.data;
};

const setup2FA = async () => {
  const response = await api.post('/api/auth/2fa/setup');
  return response.data; // { qrDataUrl, manualKey }
};

const verify2FASetup = async (code) => {
  const response = await api.post('/api/auth/2fa/verify-setup', { code });
  return response.data;
};

const disable2FA = async (password) => {
  const response = await api.post('/api/auth/2fa/disable', { password });
  return response.data;
};

const getMe = async () => {
  const response = await api.get('/api/auth/me');
  return response.data;
};

const logout = () => {
  localStorage.removeItem('token');
};

// Invalida TODAS las sesiones del usuario (en todos los dispositivos)
const cerrarSesiones = async () => {
  const response = await api.post('/api/auth/cerrar-sesiones');
  return response.data;
};

const authService = {
  login,
  authenticate2FA,
  activate2FA,
  forgotPassword,
  resetPassword,
  setup2FA,
  verify2FASetup,
  disable2FA,
  getMe,
  logout,
  cerrarSesiones,
  primerIngreso,
  verificarInvitacion,
  aceptarInvitacion,
};

export default authService;
