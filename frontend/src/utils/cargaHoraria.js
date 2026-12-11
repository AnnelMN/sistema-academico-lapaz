// Carga horaria docente: textos y colores compartidos (cálculo en el servidor:
// backend/src/services/cargaHorariaService.js).
// 1 período (40 o 35 min) = 1 hora pedagógica; horas/mes = períodos/semana × semanas por mes.

export const TIPOS_DESIGNACION = {
  ITEM: 'Ítem (titular)',
  INTERINO: 'Interino',
  CONTRATO: 'Contrato / horas de la U.E.',
  OTRO: 'Otro',
};

export const ESTADOS_CARGA = {
  SIN_AUTORIZADA: { texto: 'Sin carga autorizada', color: 'var(--ios-secondary)' },
  DENTRO: { texto: 'Dentro de lo autorizado', color: 'var(--ios-green)' },
  COMPLETA: { texto: 'Carga completa', color: 'var(--ios-blue)' },
  EXCEDE_CON_EXCEPCION: { texto: 'Excede (con excepción)', color: '#8B5CF6' },
  EXCEDE_AUTORIZADA: { texto: 'Excede lo autorizado', color: 'var(--ios-red)' },
  EXCEDE_MAXIMO: { texto: 'Supera el máximo', color: 'var(--ios-red)' },
};

export const NIVELES_ALERTA = {
  info: { color: '#8B5CF6' },
  aviso: { color: 'var(--ios-orange)' },
  peligro: { color: 'var(--ios-red)' },
};

export const ESTADOS_ASIGNACION = {
  PENDIENTE: { texto: 'pendiente', color: 'var(--ios-orange)' },
  COMPLETA: { texto: 'completa', color: 'var(--ios-green)' },
  EXCEDE: { texto: 'excede', color: 'var(--ios-red)' },
  SIN_CURRICULAR: { texto: 'sin dato', color: 'var(--ios-secondary)' },
};

export const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// ── Designaciones del docente (formulario de Usuarios) ──
export const DESIGNACION_VACIA = { tipo: 'ITEM', horasMes: '', numeroItem: '', observacion: '' };

// Valida en el navegador (el servidor vuelve a validar). Devuelve el mensaje o ''.
export function errorDesignaciones(lista) {
  for (const d of lista) {
    const h = Number(d.horasMes);
    if (!Number.isInteger(h) || h < 1 || h > 400) return 'Las horas autorizadas deben ser un número entero de 1 a 400 al mes.';
    if (d.numeroItem && !/^[A-Za-z0-9\-/. ]+$/.test(d.numeroItem)) return 'El número de ítem solo puede tener letras, números, guiones, puntos o barras.';
  }
  return '';
}

export const normalizarDesignaciones = (lista) => lista.map((d) => ({
  tipo: d.tipo,
  horasMes: Number(d.horasMes),
  numeroItem: d.numeroItem?.trim() || null,
  observacion: d.observacion?.trim() || null,
}));
