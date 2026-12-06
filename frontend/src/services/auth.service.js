import api from './api';
import { tokenDispositivo, guardarTokenDispositivo, olvidarTokenDispositivo } from '../utils/dispositivoConfianza';

// Si este navegador es de confianza para la cuenta, se envía su token: el servidor
// decide si se salta el código de 6 dígitos (15 días; nunca para estudiantes).
const login = async (email, password) => {
  const dispositivo = tokenDispositivo(email);
  const response = await api.post('/api/auth/login', { email, password, ...(dispositivo ? { dispositivo } : {}) });
  if (response.data.token) {
    localStorage.setItem('token', response.data.token);
  }
  // Pidió el código aunque había token: venció o fue anulado, se olvida
  if (dispositivo && (response.data.requires2FA || response.data.requiresSetup2FA)) olvidarTokenDispositivo(email);
  return response.data;
};

// Tras el código: guarda el token si el servidor marcó este navegador como de confianza
const guardarSiConfia = (email, data) => {
  if (data.dispositivo?.token) guardarTokenDispositivo(email, data.dispositivo.token);
};

const authenticate2FA = async (tempToken, code, { confiar = false, email } = {}) => {
  const response = await api.post('/api/auth/2fa/authenticate', { tempToken, code, confiarDispositivo: confiar === true });
  if (response.data.token) {
    localStorage.setItem('token', response.data.token);
  }
  guardarSiConfia(email, response.data);
  return response.data;
};

const activate2FA = async (tempToken, code, { confiar = false, email } = {}) => {
  const response = await api.post('/api/auth/2fa/setup-authenticate', { tempToken, code, confiarDispositivo: confiar === true });
  if (response.data.token) {
    localStorage.setItem('token', response.data.token);
  }
  guardarSiConfia(email, response.data);
  return response.data;
};

// Dispositivos de confianza de la cuenta: { disponible, dias, dispositivos: [...] }
const listarDispositivos = async () => (await api.get('/api/auth/dispositivos')).data;
const quitarDispositivo = async (id) => (await api.delete(`/api/auth/dispositivos/${encodeURIComponent(id)}`)).data;
const quitarDispositivos = async (email) => {
  const data = (await api.delete('/api/auth/dispositivos')).data;
  olvidarTokenDispositivo(email);
  return data;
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
  listarDispositivos,
  quitarDispositivo,
  quitarDispositivos,
  primerIngreso,
  verificarInvitacion,
  aceptarInvitacion,
};

export default authService;
