import { CalendarCheck, CalendarDays, UserRound } from 'lucide-react';
import { ESTADOS_ASISTENCIA } from '../../constants/estadosAsistencia';
import { fechaLarga } from '../../utils/fechaLaPaz';

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// Cabecera de las páginas de asistencia (Profesor y Director):
// materia y curso, la fecha elegida, la leyenda de códigos y los filtros/acciones.
const CabeceraAsistencia = ({ materia, fecha, docente, estado, filtros, children }) => (
  <div className="ios-card overflow-hidden">
    <div className="p-5 flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-start gap-3 min-w-0">
        <span
          className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: 'var(--ios-green-light)', color: 'var(--ios-green)' }}
        >
          <CalendarCheck size={20} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>
              {materia?.materia?.nombre || 'Asistencia'}
            </h2>
            {materia?.curso && (
              <span
                className="text-[12px] font-bold px-2.5 py-0.5 rounded-lg"
                style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}
              >
                {materia.curso.nivel}° {materia.curso.paralelo}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-[12px] font-medium" style={{ color: 'var(--ios-secondary)' }}>
            {docente && <span className="flex items-center gap-1.5"><UserRound size={13} /> {docente}</span>}
            {fecha && <span className="flex items-center gap-1.5 capitalize"><CalendarDays size={13} /> {fechaLarga(fecha)}</span>}
          </div>
        </div>
      </div>
      {estado}
    </div>

    <div className="px-5 pb-4 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
      {Object.values(ESTADOS_ASISTENCIA).map(({ codigo, nombre, color }) => (
        <span key={codigo} className="px-2 py-0.5 rounded-md" style={{ color, backgroundColor: tinte(color) }}>
          {codigo} · {nombre}
        </span>
      ))}
      <span className="font-semibold ml-1" style={{ color: 'var(--ios-secondary)' }}>
        · licencia y atraso cuentan como asistencia; solo la falta resta
      </span>
    </div>

    <div
      className="px-5 py-4 flex flex-wrap gap-3 items-end border-t"
      style={{ borderColor: 'var(--ios-separator-2)', backgroundColor: 'var(--ios-surface-2)' }}
    >
      {filtros}
      {children && <div className="flex flex-wrap items-end gap-2 ml-auto">{children}</div>}
    </div>
  </div>
);

export default CabeceraAsistencia;
