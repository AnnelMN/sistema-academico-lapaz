import api from './api';

// Materias del docente autenticado (o todas, para el Director); `gestion` opcional
export const getMisMaterias = async (gestion) => {
  const response = await api.get('/api/notas/mis-materias', { params: gestion ? { gestion } : {} });
  return response.data;
};

// Asignaciones de la gestión en curso (o, en vacaciones, la más reciente con clases) + trimestre activo
export const getAsignacionesVigentes = async () => {
  const [g, periodo] = await Promise.all([getGestiones(), getPeriodoActual()]);
  const lista = g.gestiones || [];
  const gestion = periodo?.gestion ?? (lista.includes(g.actual) ? g.actual : (lista[0] ?? g.actual));
  return { gestion, periodo, asignaciones: await getMisMaterias(gestion) };
};

// Gestiones con asignaciones (del docente o del colegio) y la gestión actual: { gestiones, actual }
export const getGestiones = async () => {
  const response = await api.get('/api/notas/gestiones');
  return response.data;
};

// Trimestre activo según las fechas configuradas: { gestion, trimestre, fechaInicio, fechaFin } o { trimestre: null }
export const getPeriodoActual = async () => {
  const response = await api.get('/api/notas/periodo-actual');
  return response.data;
};

// Planilla de una materia y trimestre: casillas + estudiantes con sus cálculos
export const getPlanilla = async (materiaProgramadaId, trimestre) => {
  const response = await api.get('/api/notas/planilla', {
    params: { materiaProgramadaId, ...(trimestre ? { trimestre } : {}) },
  });
  return response.data;
};

// Configura las casillas: { materiaProgramadaId, casillas: { SER: [{ id?, nombre }], SABER: [...], HACER: [...] }, confirmarEliminacion? }
export const guardarCasillas = async (datos) => {
  const response = await api.put('/api/notas/casillas', datos);
  return response.data;
};

// Guarda notas: { materiaProgramadaId, calificaciones: [{ estudianteId, casillaId, valor }], autoevaluaciones: [{ estudianteId, valor }] }
export const guardarCalificaciones = async (datos) => {
  const response = await api.put('/api/notas/calificaciones', datos);
  return response.data;
};

// Registro oficial de la materia (los 3 trimestres) en .xlsm, con el formato del
// registro pedagógico de la institución. Devuelve el archivo como Blob.
export const descargarRegistroExcel = async (materiaProgramadaId) => {
  try {
    const response = await api.get('/api/notas/registro-excel', {
      params: { materiaProgramadaId },
      responseType: 'blob',
    });
    return response.data;
  } catch (err) {
    // Con responseType 'blob' el mensaje de error del servidor también llega como Blob
    const datos = err.response?.data;
    if (datos instanceof Blob) {
      try {
        const { error } = JSON.parse(await datos.text());
        if (error) err.response.data = { error };
      } catch { /* respuesta sin JSON: se deja el error original */ }
    }
    throw err;
  }
};

// ── Importación del registro oficial llenado en Excel ──────────────────
// El archivo viaja tal cual (application/octet-stream); el servidor lo lee sin
// ejecutar macros. La vista previa NO guarda nada.
const enviarArchivo = (ruta, archivo, params) => api.post(ruta, archivo, {
  params,
  headers: { 'Content-Type': 'application/octet-stream' },
  timeout: 60000,
});

// Devuelve { hoja, trimestre, caratula, casillas, filas, resumen, errores, avisos, huella }
export const vistaPreviaImportacion = async (materiaProgramadaId, archivo) => {
  const response = await enviarArchivo('/api/notas/importar-excel/vista-previa', archivo, { materiaProgramadaId });
  return response.data;
};

// Guarda lo revisado en la vista previa. Devuelve { guardadas, planilla }
export const confirmarImportacion = async (materiaProgramadaId, archivo, { huella, importarAutoevaluacion }) => {
  const response = await enviarArchivo('/api/notas/importar-excel/confirmar', archivo, {
    materiaProgramadaId, huella, importarAutoevaluacion: importarAutoevaluacion ? 'true' : 'false',
  });
  return response.data;
};

// Encabezado institucional del centralizador trimestral imprimible (solo lectura)
export const getDatosCentralizador = async (materiaProgramadaId) => {
  const response = await api.get('/api/notas/datos-centralizador', { params: { materiaProgramadaId } });
  return response.data;
};
