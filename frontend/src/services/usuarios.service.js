import api from './api';

// Listado paginado: { pagina, porPagina, q, rol, estado, cursoId } → { usuarios, total, pagina, porPagina, conteos }
export const getUsuarios = async (filtros = {}) => {
  const response = await api.get('/api/usuarios', { params: filtros });
  return response.data;
};

export const createUsuario = async (userData) => {
  const response = await api.post('/api/usuarios', userData);
  return response.data;
};

export const updateUsuario = async (id, userData) => {
  const response = await api.put(`/api/usuarios/${id}`, userData);
  return response.data;
};

export const toggleEstadoUsuario = async (id) => {
  const response = await api.patch(`/api/usuarios/${id}/estado`);
  return response.data;
};

// Acceso de la cuenta (el Director nunca escribe ni ve contraseñas personales)
export const getOpcionesAcceso = async () => (await api.get('/api/usuarios/opciones-acceso')).data;
export const reenviarInvitacion = async (id) => (await api.post(`/api/usuarios/${id}/invitacion`)).data;
export const generarContrasenaTemporal = async (id) => (await api.post(`/api/usuarios/${id}/contrasena-temporal`)).data;

// Carga horaria autorizada de un docente (designaciones: ítem, interino, contrato…)
export const getCargaDocente = async (id, gestion) =>
  (await api.get(`/api/usuarios/${encodeURIComponent(id)}/carga-horaria`, { params: gestion ? { gestion } : {} })).data;
export const guardarCargaDocente = async (id, designaciones, gestion) =>
  (await api.put(`/api/usuarios/${encodeURIComponent(id)}/carga-horaria`, { designaciones, ...(gestion ? { gestion } : {}) })).data;
