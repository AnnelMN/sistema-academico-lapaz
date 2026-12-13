import api from './api';

// Notificaciones a tutores (solo Director). Todo correo pasa por la cola del servidor.
// Historial de UNA gestión (por defecto, la vigente)
const getNotificaciones = async (gestion = null) => (await api.get('/api/notificaciones', { params: gestion ? { gestion } : {} })).data;

const enviarNotificacionManual = async ({ estudianteId, tipo, mensaje }) =>
  (await api.post('/api/notificaciones/manual', { estudianteId, tipo, mensaje })).data;

// Correo de prueba: solo al destinatario de prueba configurado en el servidor
const enviarPrueba = async () => (await api.post('/api/notificaciones/prueba')).data;

// Comprueba la conexión con Gmail sin enviar nada
const verificarConexion = async () => (await api.post('/api/notificaciones/verificar')).data;

const cancelar = async (id) => (await api.post(`/api/notificaciones/${id}/cancelar`)).data;
const reintentar = async (id) => (await api.post(`/api/notificaciones/${id}/reintentar`)).data;

export default {
  getNotificaciones, enviarNotificacionManual, enviarPrueba, verificarConexion, cancelar, reintentar,
};
