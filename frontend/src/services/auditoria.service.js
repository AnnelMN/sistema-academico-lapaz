import api from './api';

// Historial de cambios en notas, casillas y asistencia (solo DIRECTOR)
// params: { entidad?, materiaProgramadaId?, estudianteId?, limite? (1–200) }
export const getAuditoria = async (params = {}) => {
  const response = await api.get('/api/auditoria', { params });
  return response.data;
};
