import api from './api';

// Ajustes institucionales (solo Director)
const getPeriodos = async () => (await api.get('/api/configuracion/periodos')).data;
const revisarPeriodos = async (gestion, trimestres) => (await api.post('/api/configuracion/periodos/revisar', { gestion, trimestres })).data;
const guardarPeriodos = async (gestion, trimestres, confirmar = false) =>
  (await api.put('/api/configuracion/periodos', { gestion, trimestres, confirmar })).data;

export default { getPeriodos, revisarPeriodos, guardarPeriodos };
