import { BookOpenCheck } from 'lucide-react';
import { ESTADOS_ASIGNACION, tinte } from '../../utils/cargaHoraria';

// Carga curricular de un curso: por materia, períodos por semana requeridos
// (para ESTE paralelo), programados y pendientes. Datos de horarioDeCurso.
export default function PendientesCurso({ filas, nombreCurso }) {
  if (!Array.isArray(filas) || !filas.length) return null;
  const pendientes = filas.filter((f) => f.estado === 'PENDIENTE');
  const totalPend = pendientes.reduce((s, f) => s + f.pendientes, 0);
  const requeridos = filas.reduce((s, f) => s + (f.requeridos ?? 0), 0);
  const programados = filas.reduce((s, f) => s + f.programados, 0);

  return (
    <div className="ios-card p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <BookOpenCheck size={16} className="mt-0.5" style={{ color: 'var(--ios-blue)' }} />
          <div>
            <div className="text-[14px] font-bold" style={{ color: 'var(--ios-label)' }}>Carga curricular de {nombreCurso}</div>
            <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--ios-secondary)' }}>
              Períodos por semana que debe recibir este paralelo en cada materia. {programados} de {requeridos} programados.
            </p>
          </div>
        </div>
        <span className="text-[11px] font-bold px-2.5 py-1 rounded-full"
          style={totalPend ? { color: 'var(--ios-orange)', backgroundColor: tinte('var(--ios-orange)') } : { color: 'var(--ios-green)', backgroundColor: tinte('var(--ios-green)') }}>
          {totalPend ? `${totalPend} período(s) pendiente(s)` : 'Sin períodos pendientes'}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
        {filas.map((f) => {
          const e = ESTADOS_ASIGNACION[f.estado] || ESTADOS_ASIGNACION.SIN_CURRICULAR;
          const pct = f.requeridos ? Math.min(100, (f.programados / f.requeridos) * 100) : 0;
          return (
            <div key={f.materia.id} className="p-3 rounded-2xl space-y-1.5" style={{ backgroundColor: 'var(--ios-bg)' }}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-bold truncate" style={{ color: 'var(--ios-label)' }}>{f.materia.nombre}</span>
                <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full flex-shrink-0" style={{ color: e.color, backgroundColor: tinte(e.color) }}>
                  {f.estado === 'PENDIENTE' ? `faltan ${f.pendientes}` : f.estado === 'EXCEDE' ? `+${-f.pendientes} de más` : e.texto}
                </span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--ios-surface)' }} aria-hidden="true">
                <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: e.color }} />
              </div>
              <div className="text-[10.5px]" style={{ color: 'var(--ios-secondary)' }}>
                {f.programados} de {f.requeridos ?? '—'} per./sem{f.valorBase ? ' (valor base de Materias)' : ''}
                {f.docente ? ` · Prof. ${f.docente.nombre}` : ' · sin docente'}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
