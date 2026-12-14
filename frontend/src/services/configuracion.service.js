import api from './api';

// Ajustes institucionales (solo Director)
const getPeriodos = async () => (await api.get('/api/configuracion/periodos')).data;
const revisarPeriodos = async (gestion, trimestres) => (await api.post('/api/configuracion/periodos/revisar', { gestion, trimestres })).data;
const guardarPeriodos = async (gestion, trimestres, confirmar = false) =>
  (await api.put('/api/configuracion/periodos', { gestion, trimestres, confirmar })).data;

// Carga horaria docente: parámetros por gestión, carga curricular y excepciones
const getCargaHoraria = async (gestion) => (await api.get('/api/configuracion/carga-horaria', { params: gestion ? { gestion } : {} })).data;
const guardarParametrosCarga = async (gestion, datos) => (await api.put('/api/configuracion/carga-horaria/parametros', { ...datos, gestion })).data;
const guardarCargaCurricular = async (gestion, valores, normaReferencia) =>
  (await api.put('/api/configuracion/carga-horaria/curricular', { gestion, valores, normaReferencia })).data;
// Botón EDITAR: abre por 30 min la carga curricular consolidada (020)
const editarCargaCurricular = async (gestion) => (await api.post('/api/configuracion/carga-horaria/curricular/editar', { gestion })).data;
const copiarCargaCurricular = async (desde, hacia) => (await api.post('/api/configuracion/carga-horaria/curricular/copiar', { desde, hacia })).data;
const crearExcepcionCarga = async (datos) => (await api.post('/api/configuracion/carga-horaria/excepciones', datos)).data;
const anularExcepcionCarga = async (id) => (await api.patch(`/api/configuracion/carga-horaria/excepciones/${encodeURIComponent(id)}/anular`)).data;

// Gestiones académicas (018): listado, cierre, nueva gestión, activación y reinscripción
const getGestiones = async () => (await api.get('/api/configuracion/gestiones')).data;
const getCierreGestion = async (anio) => (await api.get(`/api/configuracion/gestiones/${encodeURIComponent(anio)}/cierre`)).data;
const finalizarGestion = async (anio) => (await api.post(`/api/configuracion/gestiones/${encodeURIComponent(anio)}/finalizar`, { confirmar: true })).data;
const getNuevaGestion = async () => (await api.get('/api/configuracion/gestiones/nueva')).data;
const crearGestion = async (datos) => (await api.post('/api/configuracion/gestiones', { ...datos, confirmar: true })).data;
const activarGestion = async (anio) => (await api.post(`/api/configuracion/gestiones/${encodeURIComponent(anio)}/activar`, { confirmar: true })).data;
const reinscribirEstudiante = async (estudianteId, cursoId) => (await api.post('/api/configuracion/gestiones/reinscripciones', { estudianteId, cursoId })).data;

export default {
  getPeriodos, revisarPeriodos, guardarPeriodos,
  getGestiones, getCierreGestion, finalizarGestion, getNuevaGestion, crearGestion, activarGestion, reinscribirEstudiante,
  getCargaHoraria, guardarParametrosCarga, guardarCargaCurricular, editarCargaCurricular, copiarCargaCurricular, crearExcepcionCarga, anularExcepcionCarga,
};
