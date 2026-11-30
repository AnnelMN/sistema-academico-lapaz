import { Clock, CalendarCheck, Sun } from 'lucide-react';
import { diaHoyLaPaz, horaActualLaPaz } from '../../utils/fechaLaPaz';

// Tarjeta «Hoy»: la siguiente clase del día según la hora de La Paz.
// items: [{ id, dia, hora, titulo, detalle }]
export default function ProximaClase({ items }) {
  const hoy = diaHoyLaPaz();
  const ahora = horaActualLaPaz();
  const deHoy = hoy ? items.filter((i) => i.dia === hoy && !i.inactivo).sort((a, b) => a.hora.localeCompare(b.hora)) : [];
  const siguiente = deHoy.find((i) => i.hora >= ahora);

  let icono = CalendarCheck;
  let titulo;
  let texto;
  if (!hoy) {
    icono = Sun;
    titulo = 'Hoy no hay clases';
    texto = 'Es fin de semana.';
  } else if (deHoy.length === 0) {
    icono = Sun;
    titulo = `${hoy}: sin clases`;
    texto = 'No tienes clases programadas hoy.';
  } else if (siguiente) {
    icono = Clock;
    titulo = `Próxima clase · ${siguiente.hora}`;
    texto = `${siguiente.titulo}${siguiente.detalle ? ` · ${siguiente.detalle}` : ''}`;
  } else {
    titulo = 'Clases de hoy terminadas';
    texto = `Hoy tuviste ${deHoy.length} clase${deHoy.length === 1 ? '' : 's'}.`;
  }
  const Icono = icono;

  return (
    <div className="ios-card p-4 flex items-center gap-3">
      <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
        <Icono size={19} />
      </span>
      <div className="min-w-0">
        <div className="text-[13px] font-bold" style={{ color: 'var(--ios-label)' }}>{titulo}</div>
        <div className="text-[12px] truncate" style={{ color: 'var(--ios-secondary)' }}>{texto}</div>
      </div>
    </div>
  );
}
