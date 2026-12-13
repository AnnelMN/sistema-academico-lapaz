// Períodos de clase de la Unidad Educativa La Paz "A" (iguales para todos los cursos).
// Copia en el frontend: frontend/src/utils/periodos.js (mantener idénticas).
//
//   1 08:00–08:40 · 2 08:40–09:20 · 3 09:20–10:00 · 4 10:00–10:40
//   recreo 10:40–10:55
//   5 10:55–11:30 · 6 11:30–12:05 · 7 12:05–12:40 · 8 12:40–13:15
//
// Todos los cursos tienen los períodos 1–4. Después del recreo, según el curso y el
// día, la jornada termina en el 6.º (12:05), en el 7.º (12:40) o en el 8.º (13:15). Un bloque de clase
// son de 1 a 4 períodos consecutivos y nunca cruza el recreo.

const { DIAS } = require('./horario');

const PERIODOS = Object.freeze([
  { numero: 1, inicio: '08:00', fin: '08:40' },
  { numero: 2, inicio: '08:40', fin: '09:20' },
  { numero: 3, inicio: '09:20', fin: '10:00' },
  { numero: 4, inicio: '10:00', fin: '10:40' },
  { numero: 5, inicio: '10:55', fin: '11:30' },
  { numero: 6, inicio: '11:30', fin: '12:05' },
  { numero: 7, inicio: '12:05', fin: '12:40' },
  { numero: 8, inicio: '12:40', fin: '13:15' },
]);
const RECREO = Object.freeze({ despuesDe: 4, inicio: '10:40', fin: '10:55' });
const ULTIMOS_PERIODOS = Object.freeze([6, 7, 8]);
const JORNADA_POR_DEFECTO = 8;
const MAX_PERIODOS_BLOQUE = 4;

const finDe = (inicio, cantidad) => inicio + cantidad - 1;
const cruzaRecreo = (inicio, cantidad) => inicio <= RECREO.despuesDe && finDe(inicio, cantidad) > RECREO.despuesDe;
const seSolapan = (a, b) => a.periodoInicio <= finDe(b.periodoInicio, b.cantidad) && b.periodoInicio <= finDe(a.periodoInicio, a.cantidad);
const ordinal = (n) => `${n}.º`;

// «períodos 1.º–2.º (08:00–09:20)» o «período 3.º (09:20–10:00)»
function textoPeriodos(inicio, cantidad) {
  const fin = finDe(inicio, cantidad);
  const horas = `${PERIODOS[inicio - 1].inicio}–${PERIODOS[fin - 1].fin}`;
  return cantidad === 1
    ? `período ${ordinal(inicio)} (${horas})`
    : `períodos ${ordinal(inicio)}–${ordinal(fin)} (${horas})`;
}

module.exports = {
  DIAS, PERIODOS, RECREO, ULTIMOS_PERIODOS, JORNADA_POR_DEFECTO, MAX_PERIODOS_BLOQUE,
  finDe, cruzaRecreo, seSolapan, textoPeriodos,
};
