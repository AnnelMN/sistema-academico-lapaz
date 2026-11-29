import api from './api';

// Perfil del propio usuario (los 4 roles). El servidor toma el usuario de la sesión.
const obtener = async () => (await api.get('/api/perfil')).data;
const actualizar = async (datos) => (await api.put('/api/perfil', datos)).data;

// Foto: Blob JPEG ya reducido en el navegador
const obtenerFoto = async () => {
  const r = await api.get('/api/perfil/foto', { responseType: 'blob', validateStatus: (s) => s === 200 || s === 204 });
  return r.status === 200 ? r.data : null;
};
const subirFoto = async (blob) => (await api.put('/api/perfil/foto', blob, { headers: { 'Content-Type': 'image/jpeg' } })).data;
const quitarFoto = async () => (await api.delete('/api/perfil/foto')).data;

const cambiarContrasena = async (actual, nueva) => (await api.post('/api/perfil/contrasena', { actual, nueva })).data;
const solicitarCambioCorreo = async (nuevoEmail, password) => (await api.post('/api/perfil/correo/solicitar', { nuevoEmail, password })).data;
const confirmarCambioCorreo = async (codigo) => (await api.post('/api/perfil/correo/confirmar', { codigo })).data;
const cancelarCambioCorreo = async () => (await api.post('/api/perfil/correo/cancelar')).data;

export default {
  obtener, actualizar, obtenerFoto, subirFoto, quitarFoto,
  cambiarContrasena, solicitarCambioCorreo, confirmarCambioCorreo, cancelarCambioCorreo,
};
