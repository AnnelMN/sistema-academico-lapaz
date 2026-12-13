// Períodos de clase de la U.E. La Paz "A". Copia de backend/src/lib/periodos.js (mantener idénticas).
//   1 08:00–08:40 · 2 08:40–09:20 · 3 09:20–10:00 · 4 10:00–10:40 · recreo 10:40–10:55
//   5 10:55–11:30 · 6 11:30–12:05 · 7 12:05–12:40 · 8 12:40–13:15
import { DIAS_SEMANA } from './horario';

export const PERIODOS = [
  { numero: 1, inicio: '08:00', fin: '08:40' },
  { numero: 2, inicio: '08:40', fin: '09:20' },
  { numero: 3, inicio: '09:20', fin: '10:00' },
  { numero: 4, inicio: '10:00', fin: '10:40' },
  { numero: 5, inicio: '10:55', fin: '11:30' },
  { numero: 6, inicio: '11:30', fin: '12:05' },
  { numero: 7, inicio: '12:05', fin: '12:40' },
  { numero: 8, inicio: '12:40', fin: '13:15' },
];
export const RECREO = { despuesDe: 4, inicio: '10:40', fin: '10:55' };
// La jornada de cada curso y día termina en el 6.º (12:05), 7.º (12:40) o 8.º (13:15) período
export const ULTIMOS_PERIODOS = [6, 7, 8];
export const JORNADA_POR_DEFECTO = 8;
export const MAX_PERIODOS_BLOQUE = 4;

export const finDe = (inicio, cantidad) => inicio + cantidad - 1;
export const cruzaRecreo = (inicio, cantidad) => inicio <= RECREO.despuesDe && finDe(inicio, cantidad) > RECREO.despuesDe;
export const seSolapan = (a, b) => a.periodoInicio <= finDe(b.periodoInicio, b.cantidad) && b.periodoInicio <= finDe(a.periodoInicio, a.cantidad);
export const ordinal = (n) => `${n}.º`;
export const horasDe = (inicio, cantidad) => `${PERIODOS[inicio - 1].inicio}–${PERIODOS[finDe(inicio, cantidad) - 1].fin}`;
export const textoPeriodos = (inicio, cantidad) => (cantidad === 1
  ? `${ordinal(inicio)} período`
  : `${ordinal(inicio)}–${ordinal(finDe(inicio, cantidad))} período`);

const ABREV = { Lunes: 'Lun', Martes: 'Mar', Miércoles: 'Mié', Jueves: 'Jue', Viernes: 'Vie' };

// Resumen corto del horario de una asignación: «Lun 1.º–2.º · Mié 5.º»
export function resumenBloques(bloques = []) {
  return [...bloques]
    .sort((a, b) => DIAS_SEMANA.indexOf(a.dia) - DIAS_SEMANA.indexOf(b.dia) || a.periodoInicio - b.periodoInicio)
    .map((b) => `${ABREV[b.dia] || b.dia} ${b.cantidad === 1 ? ordinal(b.periodoInicio) : `${ordinal(b.periodoInicio)}–${ordinal(finDe(b.periodoInicio, b.cantidad))}`}`)
    .join(' · ');
}

// Convierte asignaciones (con `bloques`) en elementos de la cuadrícula semanal.
// datos(asignación) → { titulo, detalle, clave, inactivo, aviso }
export function itemsDeAsignaciones(asignaciones = [], datos) {
  return asignaciones.flatMap((a) => (a.bloques || []).map((b) => ({
    id: b.id,
    asignacionId: a.id,
    dia: b.dia,
    periodoInicio: b.periodoInicio,
    cantidad: b.cantidad,
    hora: PERIODOS[b.periodoInicio - 1]?.inicio,
    horaFin: PERIODOS[finDe(b.periodoInicio, b.cantidad) - 1]?.fin,
    ...datos(a),
  })));
}
