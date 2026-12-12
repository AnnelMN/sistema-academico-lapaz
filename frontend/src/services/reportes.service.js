import api from './api';

export const getReporteConsolidado = async (params = {}) => {
  const response = await api.get('/api/reportes/consolidado', { params });
  return response.data;
};

// Reporte de una materia en un curso (gestion, cursoId, materiaId y periodo 1|2|3|anual obligatorios)
export const getReporteCurso = async (params) => {
  const response = await api.get('/api/reportes/curso', { params });
  return response.data;
};
