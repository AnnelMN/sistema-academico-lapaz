import api from './api';

const estudianteService = {
  // Encabezado del boletín imprimible (solo los datos del propio estudiante)
  getDatosBoletin: async (gestion = null) => {
    const response = await api.get('/api/estudiante/datos-boletin', { params: gestion ? { gestion } : {} });
    return response.data;
  },
  // Gestiones en las que estuvo inscrito: { vigente, predeterminada, gestiones: [{ gestion, curso, estado }] }
  getMisGestiones: async () => {
    const response = await api.get('/api/estudiante/gestiones');
    return response.data;
  },
  // { gestion, trimestre, trimestreActivo, umbralAprobacion, materias: [...] }
  // Sin trimestre: el servidor usa el trimestre activo; sin gestión, la vigente
  getMisNotas: async (trimestre = null, gestion = null) => {
    const params = {};
    if (trimestre) params.trimestre = trimestre;
    if (gestion) params.gestion = gestion;
    const response = await api.get('/api/estudiante/notas', { params });
    return response.data;
  },

  getMiHorario: async () => {
    const response = await api.get('/api/estudiante/horario');
    return response.data;
  },

  getMiAsistencia: async () => {
    const response = await api.get('/api/estudiante/asistencia');
    return response.data;
  },

  getMiPrediccion: async (gestion = null) => {
    const response = await api.get('/api/estudiante/prediccion', { params: gestion ? { gestion } : {} });
    return response.data;
  },

  // QR dinámico de asistencia: { imagen (data URL), segundosRestantes, expiraEn }
  getMiQR: async () => {
    const response = await api.get('/api/estudiante/qr');
    return response.data;
  }
};

export default estudianteService;
