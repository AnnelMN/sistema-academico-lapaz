// Códigos del registro oficial: P presente, F falta, A atraso, L licencia.
// En la BD la falta es AUSENTE y la licencia es JUSTIFICADO.
export const ESTADOS_ASISTENCIA = {
  PRESENTE:    { codigo: 'P', nombre: 'Presente', plural: 'Presentes', color: 'var(--ios-green)' },
  AUSENTE:     { codigo: 'F', nombre: 'Falta',    plural: 'Faltas',    color: 'var(--ios-red)' },
  ATRASO:      { codigo: 'A', nombre: 'Atraso',   plural: 'Atrasos',   color: 'var(--ios-orange)' },
  JUSTIFICADO: { codigo: 'L', nombre: 'Licencia', plural: 'Licencias', color: 'var(--ios-blue)' },
};

export const SIN_MARCAR = { codigo: '—', nombre: 'Sin marcar', plural: 'Sin marcar', color: 'var(--ios-tertiary)' };

// Límite de faltas para resaltar a un estudiante (el mismo que se usaba en estas pantallas)
export const LIMITE_FALTAS = 5;
