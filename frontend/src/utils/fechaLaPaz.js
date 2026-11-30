// Fecha de hoy en La Paz como 'AAAA-MM-DD' (no la de UTC: después de las 20:00
// de La Paz, UTC ya es el día siguiente y la asistencia no acepta fechas futuras).
export const hoyLaPaz = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/La_Paz', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

// 'AAAA-MM-DD' → «viernes, 28 de noviembre de 2026»
export const fechaLarga = (iso) => {
  if (!iso) return '';
  const fecha = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(fecha.getTime())) return iso;
  return fecha.toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

// Día de la semana de hoy en La Paz con el mismo nombre que DIAS_SEMANA
// ('Lunes'…'Viernes'); null en fin de semana.
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
const sinTildes = (texto) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const diaHoyLaPaz = () => {
  const nombre = new Intl.DateTimeFormat('es-BO', { weekday: 'long', timeZone: 'America/La_Paz' }).format(new Date());
  return DIAS.find((d) => sinTildes(d) === sinTildes(nombre)) ?? null;
};

// Hora actual en La Paz como 'HH:MM'
export const horaActualLaPaz = () => new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/La_Paz',
}).format(new Date());
