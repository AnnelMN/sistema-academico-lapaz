import api from './api';

// Perfil del propio usuario (los 4 roles). El servidor toma el usuario de la sesión.
const obtener = async () => (await api.get('/api/perfil')).data;
const actualizar = async (datos) => (await api.put('/api/perfil', datos)).data;

const cambiarContrasena = async (actual, nueva) => (await api.post('/api/perfil/contrasena', { actual, nueva })).data;
const solicitarCambioCorreo = async (nuevoEmail, password) => (await api.post('/api/perfil/correo/solicitar', { nuevoEmail, password })).data;
const confirmarCambioCorreo = async (codigo) => (await api.post('/api/perfil/correo/confirmar', { codigo })).data;
const cancelarCambioCorreo = async () => (await api.post('/api/perfil/correo/cancelar')).data;
// Carga horaria propia (solo docentes)
const miCargaHoraria = async () => (await api.get('/api/perfil/carga-horaria')).data;

export default {
  obtener, actualizar,
  cambiarContrasena, solicitarCambioCorreo, confirmarCambioCorreo, cancelarCambioCorreo, miCargaHoraria,
};
