import { BookOpen, CalendarRange, Lock, Eye, PencilLine, UserRound } from 'lucide-react';
import EscalaNotas from './EscalaNotas';

const ETIQUETA_TRIMESTRE = { 1: '1.er', 2: '2.º', 3: '3.er' };
const fechaCorta = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

// Cabecera de la planilla de notas (Profesor y Director):
// materia y curso, trimestre con sus fechas, estado y, abajo, los filtros y acciones.
// modo: 'edicion' (profesor), 'lectura' (director)
const CabeceraPlanilla = ({
  materia, planilla, cargando, modo = 'edicion', docente, children, filtros,
}) => {
  const listo = planilla && !cargando;

  let estado = null;
  if (listo) {
    if (modo === 'lectura') {
      estado = { icon: Eye, texto: 'Solo lectura', color: 'var(--ios-blue)' };
    } else if (planilla.editable) {
      estado = { icon: PencilLine, texto: 'Puedes registrar notas', color: 'var(--ios-green)' };
    } else {
      estado = { icon: Lock, texto: planilla.motivoNoEditable || 'Solo lectura', color: 'var(--ios-orange)' };
    }
  }
  const IconoEstado = estado?.icon;

  return (
    <div className="ios-card overflow-hidden">
      <div className="p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <span
            className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}
          >
            <BookOpen size={20} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>
                {materia?.materia?.nombre || 'Notas'}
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
              {docente && (
                <span className="flex items-center gap-1.5"><UserRound size={13} /> {docente}</span>
              )}
              {listo && (
                <span className="flex items-center gap-1.5">
                  <CalendarRange size={13} />
                  {ETIQUETA_TRIMESTRE[planilla.trimestre]} trimestre
                  {planilla.periodo
                    ? ` · ${fechaCorta(planilla.periodo.fechaInicio)} al ${fechaCorta(planilla.periodo.fechaFin)}`
                    : ' · sin fechas configuradas'}
                </span>
              )}
            </div>
          </div>
        </div>
        {estado && (
          <span
            className="flex items-center gap-1.5 text-[12px] font-semibold px-3 py-1.5 rounded-full"
            style={{ color: estado.color, backgroundColor: `color-mix(in srgb, ${estado.color} 12%, transparent)` }}
          >
            <IconoEstado size={14} /> {estado.texto}
          </span>
        )}
      </div>

      <div className="px-5 pb-4">
        <EscalaNotas umbral={planilla?.umbralAprobacion ?? 51} />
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
};

export default CabeceraPlanilla;
