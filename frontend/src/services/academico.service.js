import api from './api';

export const getDirectorDashboard = async () => {
  const response = await api.get('/api/academico/director/dashboard');
  return response.data;
};

// nivel (1–6) opcional: solo las materias habilitadas para ese nivel (filtro en el servidor)
export const getMaterias = async (nivel) => {
  const response = await api.get('/api/academico/materias', { params: nivel ? { nivel } : {} });
  return response.data;
};

export const createMateria = async (materiaData) => {
  const response = await api.post('/api/academico/materias', materiaData);
  return response.data;
};

export const updateMateria = async (id, materiaData) => {
  const response = await api.put(`/api/academico/materias/${encodeURIComponent(id)}`, materiaData);
  return response.data;
};

export const getCursos = async () => {
  const response = await api.get('/api/academico/cursos');
  return response.data;
};

export const createCurso = async (cursoData) => {
  const response = await api.post('/api/academico/cursos', cursoData);
  return response.data;
};

// Estudiantes activos del curso (solo id y nombre)
export const getEstudiantesCurso = async (id) => {
  const response = await api.get(`/api/academico/cursos/${encodeURIComponent(id)}/estudiantes`);
  return response.data;
};

export const updateCurso = async (id, cursoData) => {
  const response = await api.put(`/api/academico/cursos/${encodeURIComponent(id)}`, cursoData);
  return response.data;
};

export const getDocentes = async () => {
  const response = await api.get('/api/academico/docentes');
  return response.data;
};

// Asignaciones con sus bloques; `gestion` evita traer las de todos los años
export const getProgramaciones = async (cursoId = null, gestion = null) => {
  const params = { ...(cursoId ? { cursoId } : {}), ...(gestion ? { gestion } : {}) };
  const response = await api.get('/api/academico/programaciones', { params });
  return response.data;
};

// ── Horario por períodos ─────────────────────────────────────────────
export const getHorarioCurso = async (cursoId) => {
  const response = await api.get(`/api/academico/horarios/curso/${encodeURIComponent(cursoId)}`);
  return response.data;
};

export const crearBloqueHorario = async (datos) => {
  const response = await api.post('/api/academico/horarios/bloques', datos);
  return response.data;
};

export const actualizarBloqueHorario = async (id, datos) => {
  const response = await api.put(`/api/academico/horarios/bloques/${encodeURIComponent(id)}`, datos);
  return response.data;
};

export const eliminarBloqueHorario = async (id) => {
  const response = await api.delete(`/api/academico/horarios/bloques/${encodeURIComponent(id)}`);
  return response.data;
};

export const guardarJornadaCurso = async (datos) => {
  const response = await api.put('/api/academico/horarios/jornada', datos);
  return response.data;
};

// Carga horaria de los docentes activos (programada, autorizada y disponible)
export const getCargaDocentes = async () => (await api.get('/api/academico/carga-docentes')).data;

// Gestiones con asignaciones y la gestión actual: { gestiones, actual }
export const getGestionesAcademicas = async () => {
  const response = await api.get('/api/academico/gestiones');
  return response.data;
};
